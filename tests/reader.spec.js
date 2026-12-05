import { test, expect } from "@playwright/test";

const article = {
  articleId: "reader-article",
  title: "夜に読む保存済み記事",
  canonicalUrl: "https://example.com/original",
  source: { kind: "web", headline: "Reader E2E" },
  tldr: "- 要点その1\n- 要点その2\n- 要点その3",
  updatedAt: "2026-09-06T22:00:00+09:00"
};

const articleSource = {
  markdown: "# 最初の章\n\n本文です。\n\n- 項目A\n- 項目B\n\n1. 手順A\n2. 手順B\n\n> 引用1\n> 引用2\n\n<script>alert('xss')</script>",
  extractedAt: "2026-09-06T21:55:00+09:00"
};

async function openReaderFixture(page) {
  await page.addInitScript(({ fixtureArticle, fixtureSource }) => {
    window.MULTIMODAL_VIEWER_TEST_FIXTURE = {
      isEditor: false,
      articles: { [fixtureArticle.articleId]: fixtureArticle },
      articleSources: { [fixtureArticle.articleId]: fixtureSource }
    };
  }, { fixtureArticle: article, fixtureSource: articleSource });
  await page.goto(`/?reader=${article.articleId}`);
}

test("認証付きreaderパーマリンクから保存本文を直接開く", async ({ page }) => {
  await openReaderFixture(page);

  await expect(page.locator("#readerViewer")).toBeVisible();
  await expect(page.locator("#readerTitle")).toHaveText(article.title);
  await expect(page.locator(".reader-summary")).toContainText("要点その3");
  await expect(page.locator(".reader-content h2")).toHaveText("最初の章");
  await expect(page.locator(".reader-content ul li")).toHaveCount(2);
  await expect(page.locator(".reader-content ol li")).toHaveCount(2);
  await expect(page.locator(".reader-content blockquote")).toContainText("引用2");
  await expect(page.locator(".reader-source a")).toHaveAttribute("href", article.canonicalUrl);
  await expect(page).toHaveURL(new RegExp(`reader=${article.articleId}`));
});

test("Readerは本文HTMLを実行せず、Kobo向け文字サイズで表示する", async ({ page }) => {
  await openReaderFixture(page);

  await expect(page.locator("#readerViewer")).toBeVisible();
  await expect(page.locator(".reader-content")).toBeVisible();
  await expect(page.locator(".reader-content script")).toHaveCount(0);
  await expect(page.locator(".reader-content")).toContainText("<script>alert('xss')</script>");
  const fontSize = await page.locator("#readerBody").evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).fontSize)
  );
  expect(fontSize).toBeGreaterThanOrEqual(19);
});

test("Readerを閉じるとパーマリンクを解除して記事詳細へ戻る", async ({ page }) => {
  await openReaderFixture(page);

  // 既定の画面幅(1280px)は PC 版なので、上のヘッダーの「一覧」で戻る
  await page.locator("#viewerHeader .viewer-header-back").click();
  await expect(page.locator("#readerViewer")).toBeHidden();
  await expect(page.locator("#detailPanel")).toBeVisible();
  await expect(page).not.toHaveURL(/reader=/);
});

test("PC幅の本文は右に要約・目次・別の形式を出す", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openReaderFixture(page);

  const aside = page.locator(".reader-aside");
  await expect(aside).toBeVisible();
  await expect(aside.locator(".reader-aside-summary li")).toHaveCount(3);
  // 本文の頭の要約は右の欄と重なるので出さない
  await expect(page.locator(".reader-article .reader-summary")).toBeHidden();
  await expect(aside.locator(".reader-toc-item")).toHaveText(["最初の章"]);
  await expect(aside.locator(".reader-toc-item.is-active")).toHaveCount(1);
  await expect(aside.locator(".reader-format")).toHaveCount(2);
  await expect(aside.locator(".reader-format").first()).toBeDisabled();
  // 見出しは本文より大きい
  const sizes = await page.evaluate(() => ({
    heading: parseFloat(getComputedStyle(document.querySelector(".reader-content h2")).fontSize),
    body: parseFloat(getComputedStyle(document.querySelector(".reader-content p")).fontSize)
  }));
  expect(sizes.heading).toBeGreaterThan(sizes.body);
});

test("スマホ幅の本文には右の欄を出さない", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openReaderFixture(page);
  await expect(page.locator(".reader-summary")).toBeVisible();
  await expect(page.locator(".reader-aside")).toBeHidden();
});

test("スマホ幅ではReaderの戻るボタンで記事詳細へ戻る", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openReaderFixture(page);

  await expect(page.locator("#viewerHeader")).toBeHidden();
  await page.locator("#readerBackButton").click();
  await expect(page.locator("#readerViewer")).toBeHidden();
  await expect(page).not.toHaveURL(/reader=/);
});

test("Readerはhttp/https以外の元記事リンクを表示しない", async ({ page }) => {
  await openReaderFixture(page);
  await expect(page.locator("#readerViewer")).toBeVisible();
  await page.evaluate(() => {
    const selected = getSelectedArticle();
    selected.canonicalUrl = "javascript:alert('xss')";
    selected.originalUrl = "";
    openReaderView(selected, { updateUrl: false });
  });

  await expect(page.locator("#readerViewer")).toBeVisible();
  await expect(page.locator("#readerSourceLink")).toBeHidden();
  await expect(page.locator(".reader-source")).toHaveCount(0);
});

test("本文をコピーすると、出どころの3行と本文をそのままクリップボードに入れる", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openReaderFixture(page);
  const button = page.locator("#readerCopyButton");
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.locator("#readerCopyStatus")).toContainText("コピーしました");
  // Windows のクリップボードは改行を CRLF にするので LF にそろえてから比べる
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
  // 保存日時は実行環境のタイムゾーンで表示されるので、形だけを確かめる
  const [title, blank, source, saved, gap] = copied.split("\n");
  expect([title, blank, source, gap]).toEqual([`# ${article.title}`, "", `元記事: ${article.canonicalUrl}`, ""]);
  expect(saved).toMatch(/^保存日時: 2026\/09\/0[56] \d{2}:\d{2}$/);
  expect(copied).toContain(articleSource.markdown.trim());
  await expect(page.locator("#readerCopyStatus")).toContainText(`${copied.length.toLocaleString("ja-JP")}字`);
});

test("保存済み本文が無い記事ではコピーを押せない", async ({ page }) => {
  await page.addInitScript(({ fixtureArticle }) => {
    window.MULTIMODAL_VIEWER_TEST_FIXTURE = {
      isEditor: false,
      articles: { [fixtureArticle.articleId]: fixtureArticle },
      articleSources: { [fixtureArticle.articleId]: { markdown: "" } }
    };
  }, { fixtureArticle: article });
  await page.goto(`/?reader=${article.articleId}`);
  await expect(page.locator(".reader-message")).toContainText("保存済み本文はまだありません");
  await expect(page.locator("#readerCopyButton")).toBeDisabled();
});

test("スマホ幅でもコピーのボタンを本文の上に出す", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openReaderFixture(page);
  const button = page.locator("#readerCopyButton");
  await expect(button).toBeVisible();
  const head = await page.locator(".reader-head").boundingBox();
  const box = await button.boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(head.x + head.width);
});
