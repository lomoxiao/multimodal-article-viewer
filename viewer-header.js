// PC(1024px 以上)で本文・スライドなどを開いている間だけ出すヘッダー。
// 一覧へ戻る・どのタブの何件目か・タイトル・形式の切り替え・既読にする、を1行にまとめる。
// app.js とは init / render の2点だけでつながる独立した部品。
(function () {
  "use strict";

  const state = { root: null, hooks: null };

  const BACK_ICON = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>';
  const EXTERNAL_ICON = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7M9 7h8v8"/></svg>';

  function init(root, hooks) {
    state.root = root;
    state.hooks = hooks;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /**
   * view: {
   *   context: "記事一覧 ・ 1 / 5", title,
   *   modes: [{ id, label, current, enabled, externalUrl }],
   *   isRead
   * }
   */
  function render(view) {
    const root = state.root;
    if (!root) return;
    if (!view) {
      root.replaceChildren();
      return;
    }

    const back = el("button", "viewer-header-back");
    back.type = "button";
    back.innerHTML = `${BACK_ICON}<span>一覧</span>`;
    back.setAttribute("aria-label", "一覧へ戻る");
    back.addEventListener("click", () => state.hooks.onBack());

    const copy = el("div", "viewer-header-copy");
    copy.append(el("p", "viewer-header-context", view.context), el("h2", "viewer-header-title", view.title));
    copy.lastChild.title = view.title;

    const tabs = el("nav", "viewer-header-tabs");
    tabs.setAttribute("aria-label", "読み方の切り替え");
    view.modes.forEach((mode) => {
      let tab;
      if (mode.externalUrl && mode.enabled) {
        tab = el("a", "viewer-header-tab");
        tab.href = mode.externalUrl;
        tab.target = "_blank";
        tab.rel = "noopener noreferrer";
        tab.innerHTML = EXTERNAL_ICON;
        tab.prepend(el("span", "", mode.label));
        tab.setAttribute("aria-label", `${mode.label}（新しいタブで開く）`);
      } else {
        tab = el("button", "viewer-header-tab", mode.label);
        tab.type = "button";
        tab.disabled = !mode.enabled;
        if (mode.enabled && !mode.current) tab.addEventListener("click", () => state.hooks.onMode(mode.id));
      }
      tab.dataset.mode = mode.id;
      if (mode.current) tab.setAttribute("aria-current", "page");
      tabs.appendChild(tab);
    });

    const read = el("button", `viewer-header-read${view.isRead ? " is-active" : ""}`, view.isRead ? "未読に戻す" : "既読にする");
    read.type = "button";
    read.addEventListener("click", () => state.hooks.onToggleRead());

    root.replaceChildren(back, copy, tabs, read);
  }

  window.ViewerHeader = { init, render };
})();
