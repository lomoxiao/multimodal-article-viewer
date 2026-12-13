import { test, expect } from "@playwright/test";

// PC幅(1024px以上)の表示。iPhone幅の回帰は mobile-layout.spec.js が見る
const ARTICLES = {
  url_generated: {
    articleId: "url_generated",
    title: "スライドを作った記事",
    canonicalUrl: "https://example.com/generated",
    source: { kind: "web", headline: "生成済み" },
    slides: { status: "completed", url: "https://docs.google.com/presentation/d/x", updatedAt: "2026-11-21T09:00:00+09:00" },
    updatedAt: "2026-11-21T09:00:00+09:00"
  },
  url_other: {
    articleId: "url_other",
    title: "量子アニーリングの実証",
    canonicalUrl: "https://example.com/quantum",
    source: { kind: "web", headline: "古典ソルバーとの比較" },
    slides: { status: "processing", updatedAt: "2026-11-20T09:00:00+09:00" },
    updatedAt: "2026-11-20T09:00:00+09:00"
  },
  url_saved: {
    articleId: "url_saved",
    title: "保存しただけの記事",
    canonicalUrl: "https://example.com/saved",
    source: { kind: "web", headline: "" },
    tldr: "- 一\n- 二\n- 三",
    updatedAt: "2026-11-22T07:00:00+09:00"
  },
  txt_digest: {
    articleId: "txt_digest",
    title: "今日のまとめ",
    canonicalUrl: "text:txt_0123456789ab",
    source: { kind: "text", headline: "" },
    registeredFrom: "daily-digest",
    updatedAt: "2026-11-23T06:30:00+09:00"
  }
};

const FIREBASE_STUB = `
  (function(){
    if (window.firebase) return;
    function snap(v){ return { val: function(){ return v; }, exists: function(){ return v !== null; } }; }
    window.__writes = [];
    function ref(path){ return {
      once: function(){ return Promise.resolve(snap(null)); },
      on: function(){}, off: function(){},
      set: function(value){ window.__writes.push([path, value && value.state]); return Promise.resolve(); },
      update: function(){ return Promise.resolve(); },
      remove: function(){ window.__writes.push([path, null]); return Promise.resolve(); }
    }; }
    window.firebase = {
      initializeApp: function(){}, apps: [{}],
      auth: function(){ return { currentUser: { uid: "u" }, onAuthStateChanged: function(){}, signOut: function(){ return Promise.resolve(); } }; },
      database: function(){ return { ref: ref }; }
    };
  })();
`;

async function open(page, { shelf, width = 1440, height = 900, articles = ARTICLES, articleAudio } = {}) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(({ articles, shelf, articleAudio }) => {
    window.MULTIMODAL_VIEWER_TEST_FIXTURE = { isEditor: false, articles, articleAudio };
    if (shelf) window.localStorage.setItem("viewer.shelf", shelf);
  }, { articles, shelf, articleAudio });
  await page.route("https://www.gstatic.com/firebasejs/**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: FIREBASE_STUB }));
  await page.route("https://docs.google.com/**", (route) => route.abort());
  await page.route("https://drive.google.com/**", (route) => route.abort());
  await page.goto("/");
}

test("起動時の詳細は、開いているタブの記事になる", async ({ page }) => {
  await open(page, { shelf: "inbox" });
  // 全記事で一番新しいのは定期購読のまとめだが、受信箱を開いているので受信箱の記事を出す
  await expect(page.locator("#detailTitle")).toHaveText("保存しただけの記事");
});

test("タブを切り替えると、詳細もそのタブの記事に切り替わる", async ({ page }) => {
  await open(page);
  await expect(page.locator("#detailTitle")).toHaveText("スライドを作った記事");

  await page.locator('nav.shelf-nav [data-shelf="subscription"]').click();
  await expect(page.locator("#detailTitle")).toHaveText("今日のまとめ");

  await page.locator('nav.shelf-nav [data-shelf="research"]').click();
  await expect(page.locator("#detailPanel")).toBeHidden();
  await expect(page.locator("#emptyWorkspace")).toBeVisible();

  await page.locator('nav.shelf-nav [data-shelf="list"]').click();
  await expect(page.locator("#detailTitle")).toHaveText("スライドを作った記事");
});

test("自動で選んだだけの記事は既読にしない", async ({ page }) => {
  await open(page);
  await page.locator('nav.shelf-nav [data-shelf="subscription"]').click();
  await expect(page.locator("#detailTitle")).toHaveText("今日のまとめ");
  await expect(page.locator('nav.shelf-nav [data-shelf="subscription"] .shelf-nav-badge')).toHaveText("1");
});

test("PC幅では一覧の上の検索欄で絞り込める", async ({ page }) => {
  await open(page);
  // 浮いている＋・検索ボタンは出さない
  await expect(page.locator("#floatingActions")).toBeHidden();
  await page.locator("#listSearchInput").fill("量子");
  await expect(page.locator(".article-row")).toHaveCount(1);
  await expect(page.locator(".article-row")).toContainText("量子アニーリングの実証");
  await page.locator("#listSearchInput").fill("");
  await expect(page.locator(".article-row")).toHaveCount(2);
});

test("PC幅ではタブが左のレールに縦に並び、レールは畳める", async ({ page }) => {
  await open(page);
  const rail = page.locator("#desktopRail");
  await expect(rail.locator("nav.shelf-nav .shelf-nav-button")).toHaveCount(4);
  await expect(page.locator("#listTitle")).toHaveText("記事一覧");
  await rail.locator('[data-shelf="inbox"]').click();
  await expect(page.locator("#listTitle")).toHaveText("受信箱");

  const wide = await rail.boundingBox();
  await page.locator("#railToggleButton").click();
  await expect(page.locator("#railToggleButton")).toHaveAttribute("aria-expanded", "false");
  const narrow = await rail.boundingBox();
  expect(narrow.width).toBeLessThan(wide.width);
  await expect(rail.locator(".shelf-nav-label").first()).toBeHidden();

  // 畳んだ状態は開き直しても保たれる
  await page.reload();
  await expect(page.locator("#railToggleButton")).toHaveAttribute("aria-expanded", "false");
});

test("PC幅の生成依頼は画面中央のダイアログで開き、Escで閉じる", async ({ page }) => {
  await open(page);
  await page.locator("#railGenerationButton").click();
  const panel = page.locator("#generationPanel");
  await expect(panel).toBeVisible();
  await page.waitForTimeout(250);
  const box = await panel.boundingBox();
  // 画面下に貼り付かず、左右と上下の余白がほぼ等しい
  expect(Math.abs(box.x - (1440 - box.x - box.width))).toBeLessThan(2);
  expect(Math.abs(box.y - (900 - box.y - box.height))).toBeLessThan(2);
  expect(box.width).toBeLessThanOrEqual(640);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
});

test("PC幅の詳細に3行要約を出し、スマホ幅では出さない", async ({ page }) => {
  await open(page, { shelf: "inbox" });
  await expect(page.locator("#detailSummary li")).toHaveCount(3);
  await expect(page.locator("#detailSummary")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#detailSummary")).toBeHidden();
  await expect(page.locator("#desktopRail")).toBeHidden();
  // スマホ幅に戻すと、タブは画面下に戻る
  const nav = await page.locator("nav.shelf-nav").boundingBox();
  expect(nav.y + nav.height).toBeGreaterThan(800);
});

test("PC幅でスライドを開くと一覧を畳み、ヘッダーから一覧へ戻れる", async ({ page }) => {
  await open(page);
  await page.locator(".destination", { hasText: "Google Slides" }).click();
  await expect(page.locator("#slidesViewer")).toBeVisible();
  await expect(page.locator(".library-pane")).toBeHidden();
  const header = page.locator("#viewerHeader");
  await expect(header).toBeVisible();
  await expect(header.locator(".viewer-header-context")).toHaveText("記事一覧 ・ 1 / 2");
  await expect(header.locator(".viewer-header-title")).toHaveText("スライドを作った記事");
  await expect(header.locator('[aria-current="page"]')).toHaveText("スライド");
  // 保存済み本文も動画も無い記事なので、本文・動画は押せない
  await expect(header.locator('[data-mode="reader"]')).toBeDisabled();
  await expect(header.locator('[data-mode="video"]')).toBeDisabled();
  // レールはアイコンだけになるが、保存している開閉の設定は変えない
  await expect(page.locator("#desktopRail .shelf-nav-label").first()).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("viewer.railCollapsed"))).toBeNull();

  await header.locator(".viewer-header-back").click();
  await expect(page.locator("#slidesViewer")).toBeHidden();
  await expect(page.locator("#detailPanel")).toBeVisible();
  await expect(page.locator(".library-pane")).toBeVisible();
  await expect(header).toBeHidden();
});

test("PC幅のスライドは左にページ一覧、スライドの下にノートを出し、ノートを隠せる", async ({ page }) => {
  await open(page);
  await page.locator(".destination", { hasText: "Google Slides" }).click();
  await expect(page.locator("#slidesViewer")).toBeVisible();
  const thumbs = await page.locator("#thumbnailStrip").boundingBox();
  const slide = await page.locator("#slideFrame").boundingBox();
  const notes = await page.locator(".speaker-notes").boundingBox();
  expect(thumbs.x + thumbs.width).toBeLessThanOrEqual(slide.x);
  expect(notes.y).toBeGreaterThan(slide.y + slide.height);
  await expect(page.locator("#openSlidesExternal .slides-external-long")).toBeVisible();

  await page.locator("#notesToggleButton").click();
  await expect(page.locator(".speaker-notes")).toBeHidden();
  await expect(page.locator("#notesToggleButton")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#notesToggleButton").click();
  await expect(page.locator(".speaker-notes")).toBeVisible();
});

test("スマホ幅のスライドにはPC用のボタンを出さない", async ({ page }) => {
  await open(page, { width: 390, height: 844 });
  await page.locator(".article-row").first().click();
  await page.locator(".destination", { hasText: "Google Slides" }).click();
  await expect(page.locator("#slidesViewer")).toBeVisible();
  await expect(page.locator("#notesToggleButton")).toBeHidden();
  await expect(page.locator(".slides-key-hint")).toBeHidden();
  await expect(page.locator("#openSlidesExternal .slides-external-short")).toBeVisible();
  await expect(page.locator("#openSlidesExternal .slides-external-long")).toBeHidden();
});

test("PC幅で本文を開いたままタブを選ぶと、一覧に戻って切り替わる", async ({ page }) => {
  await open(page, { shelf: "subscription" });
  await page.locator(".destination", { hasText: "元記事" }).click();
  await expect(page.locator("#readerViewer")).toBeVisible();
  const header = page.locator("#viewerHeader");
  await expect(header.locator('[aria-current="page"]')).toHaveText("本文");
  await expect(header.locator(".viewer-header-context")).toHaveText("定期購読 ・ 1 / 1");

  await header.locator('[data-mode="overview"]').click();
  await expect(page.locator("#readerViewer")).toBeHidden();
  await expect(page.locator("#detailTitle")).toHaveText("今日のまとめ");

  await page.locator(".destination", { hasText: "元記事" }).click();
  await expect(page.locator("#readerViewer")).toBeVisible();
  await page.locator('#desktopRail [data-shelf="list"]').click();
  await expect(page.locator("#readerViewer")).toBeHidden();
  await expect(page.locator(".library-pane")).toBeVisible();
  await expect(page.locator("#detailTitle")).toHaveText("スライドを作った記事");
});
const video = (fileId) => ({ status: "completed", url: `https://drive.google.com/file/d/${fileId}/view`, fileId, updatedAt: "2026-11-21T09:00:00+09:00" });
const WITH_VIDEOS = {
  ...ARTICLES,
  url_generated: { ...ARTICLES.url_generated, video: video("aaa") },
  url_other: { ...ARTICLES.url_other, video: video("bbb") }
};

test("PC幅の動画は作業欄に埋め込み、次の記事の動画へ進める", async ({ page }) => {
  await open(page, { articles: WITH_VIDEOS });
  await page.locator(".destination", { hasText: "60秒解説動画" }).click();
  const viewer = page.locator("#videoViewer");
  await expect(viewer).toBeVisible();
  await expect(page.locator("#workspacePane #videoViewer")).toHaveCount(1);
  await expect(page.locator("#videoViewerBackdrop")).toBeHidden();
  await expect(page.locator(".library-pane")).toBeHidden();
  const header = page.locator("#viewerHeader");
  await expect(header.locator('[aria-current="page"]')).toHaveText("動画");
  await expect(page.locator("#videoFrame")).toHaveAttribute("src", /\/d\/aaa\/preview/);

  await page.locator("#nextVideoButton").click();
  await expect(header.locator(".viewer-header-title")).toHaveText("量子アニーリングの実証");
  await expect(page.locator("#videoFrame")).toHaveAttribute("src", /\/d\/bbb\/preview/);
  await expect(page.locator("#nextVideoButton")).toBeHidden();

  // 本文の無い記事なのでスライドへ切り替えられないが、一覧へは戻れる
  await header.locator(".viewer-header-back").click();
  await expect(viewer).toBeHidden();
  await expect(page.locator("#detailTitle")).toHaveText("量子アニーリングの実証");
  await expect(page.locator("body > #videoViewer")).toHaveCount(1);
});

test("PC幅の動画からスライドへ切り替えると動画を止める", async ({ page }) => {
  await open(page, { articles: WITH_VIDEOS });
  await page.locator(".destination", { hasText: "60秒解説動画" }).click();
  await page.locator('#viewerHeader [data-mode="slides"]').click();
  await expect(page.locator("#slidesViewer")).toBeVisible();
  await expect(page.locator("#videoViewer")).toBeHidden();
  await expect(page.locator("#videoFrame")).toHaveAttribute("src", "about:blank");
});

test("スマホ幅の動画は今までどおり重ねて表示する", async ({ page }) => {
  await open(page, { articles: WITH_VIDEOS, width: 390, height: 844 });
  await page.locator(".article-row").first().click();
  await page.locator(".destination", { hasText: "60秒解説動画" }).click();
  await expect(page.locator("#videoViewer")).toBeVisible();
  await expect(page.locator("#videoViewerBackdrop")).toBeVisible();
  await expect(page.locator("body > #videoViewer")).toHaveCount(1);
  await expect(page.locator("#nextVideoButton")).toBeHidden();
});

test("PC幅の漫画は生成中の工程を段階で出し、スマホ幅では出さない", async ({ page }) => {
  const articles = {
    ...ARTICLES,
    url_generated: { ...ARTICLES.url_generated, manga: { status: "processing", stage: "deck_generation", updatedAt: "2026-11-21T09:00:00+09:00" } }
  };
  await open(page, { articles });
  const steps = page.locator(".destination-steps li");
  await expect(steps).toHaveCount(4);
  await expect(page.locator(".destination-steps")).toBeVisible();
  await expect(page.locator('.destination-steps [aria-current="step"]')).toHaveText("デッキ生成");
  await expect(page.locator(".destination-steps li.is-done")).toHaveCount(2);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".destination-steps")).toBeHidden();
});

test("PC幅の音声バーは詳細欄の幅で、詳細欄の下端と重ならない", async ({ page }) => {
  const articles = {
    ...ARTICLES,
    txt_digest: { ...ARTICLES.txt_digest, audio: { status: "completed", durationSec: 185, sizeBytes: 700000, updatedAt: "2026-11-23T06:30:00+09:00" } }
  };
  await open(page, { shelf: "subscription", articles, articleAudio: { txt_digest: { mimeType: "audio/mp4", base64: "AAAA" } } });
  await page.locator(".audio-destination").click();
  const bar = page.locator(".audio-player-bar");
  await expect(bar).toBeVisible();
  const barBox = await bar.boundingBox();
  const list = await page.locator(".library-pane").boundingBox();
  const detail = await page.locator("#detailPanel").boundingBox();
  expect(barBox.x).toBeGreaterThanOrEqual(list.x + list.width - 1);
  expect(barBox.height).toBeLessThanOrEqual(64);
  expect(detail.y + detail.height).toBeLessThanOrEqual(barBox.y + 1);

  await page.locator(".audio-player-close").click();
  await expect(bar).toBeHidden();
  const restored = await page.locator("#detailPanel").boundingBox();
  expect(restored.y + restored.height).toBeGreaterThan(890);
});

test("PC幅のキーボード: J/K で記事を移り、/ で検索欄、E・L で既読・あとで", async ({ page }) => {
  await open(page);
  await expect(page.locator(".list-key-hint")).toBeVisible();
  await expect(page.locator("#detailTitle")).toHaveText("スライドを作った記事");
  await page.locator("body").press("j");
  await expect(page.locator("#detailTitle")).toHaveText("量子アニーリングの実証");
  await page.keyboard.press("j");
  await expect(page.locator("#detailTitle")).toHaveText("量子アニーリングの実証");
  await page.keyboard.press("k");
  await expect(page.locator("#detailTitle")).toHaveText("スライドを作った記事");

  await page.evaluate(() => { window.__writes.length = 0; });
  await page.keyboard.press("l");
  await page.keyboard.press("e");
  const writes = await page.evaluate(() => window.__writes);
  expect(writes).toEqual([["/readState/u/url_generated", "later"], ["/readState/u/url_generated", "read"]]);

  await page.keyboard.press("/");
  await expect(page.locator("#listSearchInput")).toBeFocused();
  // 入力中の文字はショートカットにしない
  await page.keyboard.type("jk");
  await expect(page.locator("#listSearchInput")).toHaveValue("jk");
  await expect(page.locator("#detailTitle")).toHaveText("スライドを作った記事");
});

test("PC幅のキーボード: スライドで N はノート、F は全画面、Esc で戻る", async ({ page }) => {
  await open(page);
  await page.locator(".destination", { hasText: "Google Slides" }).click();
  await expect(page.locator("#slidesViewer")).toBeVisible();
  await page.locator("#slidesViewer").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("n");
  await expect(page.locator(".speaker-notes")).toBeHidden();
  await page.keyboard.press("n");
  await expect(page.locator(".speaker-notes")).toBeVisible();
  await page.keyboard.press("f");
  await expect(page.locator("body")).toHaveClass(/viewer-immersive/);
  await page.keyboard.press("Escape");
  await expect(page.locator("body")).not.toHaveClass(/viewer-immersive/);
  // 開いている間は J/K で記事を移らない
  await page.keyboard.press("j");
  await expect(page.locator("#viewerHeader .viewer-header-title")).toHaveText("スライドを作った記事");
});

test("PC幅のキーボード: 生成依頼を開いている間はショートカットを使わない", async ({ page }) => {
  await open(page);
  await page.locator("#railGenerationButton").click();
  await expect(page.locator("#generationPanel")).toBeVisible();
  await page.locator("#generationPanel").press("j");
  await page.keyboard.press("Escape");
  await expect(page.locator("#detailTitle")).toHaveText("スライドを作った記事");
});

test("スマホ幅ではキーボード操作と案内を出さない", async ({ page }) => {
  await open(page, { width: 390, height: 844 });
  await expect(page.locator(".list-key-hint")).toBeHidden();
  await page.keyboard.press("/");
  await expect(page.locator("#listSearchInput")).not.toBeFocused();
});

test("PC幅のキーボード: 音声バーを開いているとき Space で再生・一時停止", async ({ page }) => {
  const articles = {
    ...ARTICLES,
    txt_digest: { ...ARTICLES.txt_digest, audio: { status: "completed", durationSec: 185, sizeBytes: 700000, updatedAt: "2026-11-23T06:30:00+09:00" } }
  };
  await open(page, { shelf: "subscription", articles, articleAudio: { txt_digest: { mimeType: "audio/mp4", base64: "AAAA" } } });
  await page.evaluate(() => {
    window.__media = [];
    let paused = true;
    Object.defineProperty(HTMLMediaElement.prototype, "paused", { configurable: true, get: () => paused });
    HTMLMediaElement.prototype.play = function () { paused = false; window.__media.push("play"); return Promise.resolve(); };
    HTMLMediaElement.prototype.pause = function () { paused = true; window.__media.push("pause"); };
  });
  await page.locator(".audio-destination").click();
  await expect(page.locator(".audio-player-audio")).toHaveAttribute("src", /^blob:/);
  await page.locator("#detailTitle").click();
  await page.evaluate(() => { window.__media.length = 0; });
  await page.keyboard.press(" ");
  await page.keyboard.press(" ");
  expect(await page.evaluate(() => window.__media)).toEqual(["pause", "play"]);
});

test("スマホ幅では起動時の自動選択でタブの先頭の行に選択表示を付けない", async ({ page }) => {
  await open(page, { shelf: "inbox", width: 390, height: 844 });
  await expect(page.locator(".article-row")).toHaveCount(1);
  await expect(page.locator(".article-row.is-selected")).toHaveCount(0);
});

test.describe("iPad(横向き・幅1180px)", () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });

  test("スライドの高さは幅から決まり、下の操作の行に重ならない", async ({ page }) => {
    await open(page, { width: 1180, height: 820 });
    await page.locator(".destination", { hasText: "Google Slides" }).click();
    const slide = await page.locator("#slideFrame").boundingBox();
    const controls = await page.locator(".slides-head").boundingBox();
    expect(Math.abs(slide.height - slide.width * 9 / 16)).toBeLessThan(2);
    expect(slide.y + slide.height).toBeLessThanOrEqual(controls.y + 1);
    // Safari 実機は縦横比から出した高さを行の高さに入れないので、縦横比に頼らず高さを直接指定する
    const sizing = await page.locator("#slideFrame").evaluate((el) => getComputedStyle(el).aspectRatio);
    expect(sizing).toBe("auto");
  });

  test("全画面はノートを右ではなく下に置き、スライドを大きく出す", async ({ page }) => {
    await open(page, { width: 1180, height: 820 });
    await page.locator(".destination", { hasText: "Google Slides" }).click();
    await page.evaluate(() => enterViewerImmersive({ auto: false, wakeControls: true }));
    const slide = await page.locator("#slideFrame").boundingBox();
    const notes = await page.locator(".speaker-notes").boundingBox();
    expect(notes.y).toBeGreaterThan(slide.y + slide.height - 1);
    const stage = await page.locator(".slide-stage").boundingBox();
    expect(slide.width).toBeGreaterThan(1180 * 0.90);
    expect(Math.abs(slide.width - Math.min(stage.width, stage.height * 16 / 9))).toBeLessThan(2);
    expect(Math.abs(slide.height - slide.width * 9 / 16)).toBeLessThan(2);

    await page.locator("#speakerNoteContent").evaluate((element) => {
      element.textContent = "長いスピーカーノートの本文です。".repeat(200);
    });
    const withLongNotes = await page.locator("#slideFrame").boundingBox();
    const longNotes = await page.locator(".speaker-notes").boundingBox();
    expect(longNotes.y).toBeGreaterThanOrEqual(withLongNotes.y + withLongNotes.height - 1);
    expect(withLongNotes.width).toBeLessThan(slide.width);
    expect(await page.locator(".speaker-notes").evaluate(
      (element) => element.scrollHeight > element.clientHeight
    )).toBe(true);
    await page.locator("#notesToggleButton").click();
    const larger = await page.locator("#slideFrame").boundingBox();
    expect(larger.width).toBeGreaterThan(withLongNotes.width);
  });
});

test("PC(マウス)の全画面のスライドは高さ600pxまでのまま", async ({ page }) => {
  await open(page);
  await page.locator(".destination", { hasText: "Google Slides" }).click();
  await page.evaluate(() => enterViewerImmersive({ auto: false, wakeControls: true }));
  const slide = await page.locator("#slideFrame").boundingBox();
  expect(slide.height).toBeLessThanOrEqual(600.5);
});
