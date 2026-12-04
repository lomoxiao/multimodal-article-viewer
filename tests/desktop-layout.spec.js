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
    function ref(){ return {
      once: function(){ return Promise.resolve(snap(null)); },
      on: function(){}, off: function(){},
      set: function(){ return Promise.resolve(); },
      update: function(){ return Promise.resolve(); },
      remove: function(){ return Promise.resolve(); }
    }; }
    window.firebase = {
      initializeApp: function(){}, apps: [{}],
      auth: function(){ return { currentUser: { uid: "u" }, onAuthStateChanged: function(){}, signOut: function(){ return Promise.resolve(); } }; },
      database: function(){ return { ref: ref }; }
    };
  })();
`;

async function open(page, { shelf, width = 1440, height = 900 } = {}) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(({ articles, shelf }) => {
    window.MULTIMODAL_VIEWER_TEST_FIXTURE = { isEditor: false, articles };
    if (shelf) window.localStorage.setItem("viewer.shelf", shelf);
  }, { articles: ARTICLES, shelf });
  await page.route("https://www.gstatic.com/firebasejs/**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: FIREBASE_STUB }));
  await page.route("https://docs.google.com/**", (route) => route.abort());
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

test("PC幅でも検索を開いて一覧を絞り込める", async ({ page }) => {
  await open(page);
  await expect(page.locator("#searchFab")).toBeVisible();
  await page.locator("#searchFab").click();
  await expect(page.locator("#bottomSearchBar")).toBeVisible();

  // 検索バーは一覧の列の下に収まり、右の詳細を覆わない
  const pane = await page.locator(".library-pane").boundingBox();
  const bar = await page.locator("#bottomSearchBar").boundingBox();
  expect(bar.x + bar.width).toBeLessThanOrEqual(pane.x + pane.width + 1);

  await page.locator("#searchInput").fill("量子");
  await expect(page.locator(".article-row")).toHaveCount(1);
  await expect(page.locator(".article-row")).toContainText("量子アニーリングの実証");
});
