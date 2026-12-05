let articles = [];

const IOS_APP_LINK_HOSTS = [
  "drive.google.com",
  "notebooklm.google.com",
  "note.com",
  "x.com"
];

const DESTINATION_ICONS = {
  globe: { src: "assets/icons/globe.svg", className: "is-globe" },
  note: { src: "assets/brands/note.png", className: "is-note" },
  x: { src: "assets/brands/x.png", className: "is-x" },
  youtube: { src: "assets/brands/youtube.png", className: "is-youtube" },
  slides: { src: "assets/brands/google-slides.png", className: "is-google-slides" },
  notebookLm: { src: "assets/brands/notebooklm.png", className: "is-notebooklm" },
  video: { src: "assets/icons/video.svg", className: "is-video" }
};

const SWIPE_ACTION_WIDTH = 88;
const SWIPE_OPEN_THRESHOLD = 44;

const AUTH_WATCHDOG_TIMEOUT_MS = 8000;
const AUTH_RECOVERY_FLAG_KEY = "mmvAuthRecoveryRequested";
// Firebase SDKが作るIndexedDB。firebaseLocalStorageDbの破損でauth初期化が
// 完了しなくなる事象があるため、復旧時はこれらを削除する。
const FIREBASE_INDEXED_DB_NAMES = ["firebaseLocalStorageDb", "firebase-heartbeat-database"];

const state = {
  activeKind: "all",
  query: "",
  selectedId: null,
  currentSlideIndex: 0,
  viewerPages: [],
  currentPresentationId: "",
  pageCount: 0,
  pageWindowRequests: {},
  fullscreenRequestId: 0,
  controlsIdleTimer: null,
  viewerTouchStartX: null,
  viewerTouchStartY: null,
  viewerTouchStartTarget: null,
  isAutoImmersive: false,
  articlesRef: null,
  articlesValueHandler: null,
  editorAccessRef: null,
  editorAccessHandler: null,
  isEditor: false,
  readFilter: "all",
  readState: {},
  readStateRef: null,
  readStateHandler: null,
  detailMode: "view",
  saveStatusTimer: null,
  authWatchdogTimer: null,
  authSettled: false,
  openSwipeArticleId: null,
  openSwipeSide: null,
  isFilterPanelOpen: false,
  // articleId -> 保存済み本文の有無(undefined=未確認)。タップ時の遷移分岐に使う
  articleSourceExists: {},
  pendingReaderArticleId: null,
  sourceChoiceReturnFocus: null,
  settingsOpen: false,
  sessionStatusRef: null,
  sessionStatusHandler: null,
  pendingDeletedIds: new Set(),
  operationPanel: {
    type: null,
    articleId: null,
    value: "",
    submitting: false,
    dirty: false,
    error: "",
    diagnostic: null,
    diagnosticLoading: false,
    returnFocus: null
  },
  isSearchOpen: false,
  generationPanel: {
    open: false,
    submitting: false,
    error: "",
    sourceContext: "list",
    mode: "url"
  },
  sharedUrl: {
    value: "",
    consumed: false
  }
};

const apiClient = {
  getConfig() {
    return window.MULTIMODAL_VIEWER_CONFIG || {};
  },

  hasApiUrl() {
    return Boolean(this.getConfig().GAS_API_URL);
  },

  async post(action, payload = {}) {
    try {
      return await this.postOnce(action, payload, false);
    } catch (error) {
      if (!error || error.code !== "unauthorized") throw error;
    }
    // トークン失効の可能性があるため、強制リフレッシュで1回だけ再試行する
    try {
      return await this.postOnce(action, payload, true);
    } catch (retryError) {
      if (retryError && retryError.code === "unauthorized") {
        throw new Error("認可に失敗しました。再ログインしてください");
      }
      throw retryError;
    }
  },

  async postOnce(action, payload, forceTokenRefresh) {
    const config = this.getConfig();
    const user = window.firebase ? firebase.auth().currentUser : null;
    // トークンはURLに載せずPOSTボディでのみ送る
    const idToken = user ? await user.getIdToken(forceTokenRefresh) : "";
    const response = await fetch(config.GAS_API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        ...payload,
        action,
        clientKey: config.CLIENT_KEY || "",
        idToken
      })
    });
    return parseApiResponse(response);
  }
};

const els = {
  articleCount: document.getElementById("articleCount"),
  articleList: document.getElementById("articleList"),
  searchInput: document.getElementById("searchInput"),
  listSearchInput: document.getElementById("listSearchInput"),
  listTitle: document.getElementById("listTitle"),
  railToggleButton: document.getElementById("railToggleButton"),
  railGenerationButton: document.getElementById("railGenerationButton"),
  railSettingsButton: document.getElementById("railSettingsButton"),
  viewerHeader: document.getElementById("viewerHeader"),
  detailSummary: document.getElementById("detailSummary"),
  detailSummaryList: document.getElementById("detailSummaryList"),
  segments:Array.from(document.querySelectorAll(".segment[data-kind]")),
  readSegments: Array.from(document.querySelectorAll(".segment[data-read-filter]")),
  filterToggleButton: document.getElementById("filterToggleButton"),
  filterCountBadge: document.getElementById("filterCountBadge"),
  filterChips: document.getElementById("filterChips"),
  filterPanel: document.getElementById("filterPanel"),
  detailTriage: document.getElementById("detailTriage"),
  readerViewer: document.getElementById("readerViewer"),
  readerBackButton: document.getElementById("readerBackButton"),
  readerTitle: document.getElementById("readerTitle"),
  readerSourceLink: document.getElementById("readerSourceLink"),
  readerBody: document.getElementById("readerBody"),
  workspacePane: document.getElementById("workspacePane"),
  emptyWorkspace: document.getElementById("emptyWorkspace"),
  detailPanel: document.getElementById("detailPanel"),
  detailMeta: document.getElementById("detailMeta"),
  detailTitle: document.getElementById("detailTitle"),
  detailHeadline: document.getElementById("detailHeadline"),
  detailHeadlineToggle: document.getElementById("detailHeadlineToggle"),
  detailActionsKicker: document.getElementById("detailActionsKicker"),
  detailActions: document.getElementById("detailActions"),
  sourceChoiceBackdrop: document.getElementById("sourceChoiceBackdrop"),
  sourceChoiceSheet: document.getElementById("sourceChoiceSheet"),
  editModeControl: document.getElementById("editModeControl"),
  editModeToggle: document.getElementById("editModeToggle"),
  detailOperationBackdrop: document.getElementById("detailOperationBackdrop"),
  detailOperationPanel: document.getElementById("detailOperationPanel"),
  closeDetailButton: document.getElementById("closeDetailButton"),
  sheetBackdrop: document.getElementById("sheetBackdrop"),
  slidesViewer: document.getElementById("slidesViewer"),
  videoViewer: document.getElementById("videoViewer"),
  videoViewerBackdrop: document.getElementById("videoViewerBackdrop"),
  videoViewerCloseButton: document.getElementById("videoViewerCloseButton"),
  videoViewerTitle: document.getElementById("videoViewerTitle"),
  videoPlaybackNotice: document.getElementById("videoPlaybackNotice"),
  videoFrameWrap: document.getElementById("videoFrameWrap"),
  nextVideoButton: document.getElementById("nextVideoButton"),
  videoFrame: document.getElementById("videoFrame"),
  openVideoExternal: document.getElementById("openVideoExternal"),
  slidesTitle: document.getElementById("slidesTitle"),
  openSlidesExternal: document.getElementById("openSlidesExternal"),
  notesToggleButton: document.getElementById("notesToggleButton"),
  fullscreenButton: document.getElementById("fullscreenButton"),
  slideFrame: document.getElementById("slideFrame"),
  slideCounter: document.getElementById("slideCounter"),
  prevSlideButton: document.getElementById("prevSlideButton"),
  nextSlideButton: document.getElementById("nextSlideButton"),
  backToDetailButton: document.getElementById("backToDetailButton"),
  speakerNoteContent: document.getElementById("speakerNoteContent"),
  thumbnailStrip: document.getElementById("thumbnailStrip"),
  authGate: document.getElementById("authGate"),
  loginForm: document.getElementById("loginForm"),
  loginEmail: document.getElementById("loginEmail"),
  loginPassword: document.getElementById("loginPassword"),
  loginButton: document.getElementById("loginButton"),
  authError: document.getElementById("authError"),
  signOutButton: document.getElementById("signOutButton"),
  settingsButton: document.getElementById("settingsButton"),
  settingsCloseButton: document.getElementById("settingsCloseButton"),
  settingsBackdrop: document.getElementById("settingsBackdrop"),
  settingsPanel: document.getElementById("settingsPanel"),
  sessionStatusList: document.getElementById("sessionStatusList"),
  authWatchdogPanel: document.getElementById("authWatchdogPanel"),
  watchdogReloadButton: document.getElementById("watchdogReloadButton"),
  watchdogResetButton: document.getElementById("watchdogResetButton"),
  saveStatus: document.getElementById("saveStatus"),
  floatingActions: document.getElementById("floatingActions"),
  generationFab: document.getElementById("generationFab"),
  searchFab: document.getElementById("searchFab"),
  bottomSearchBar: document.getElementById("bottomSearchBar"),
  searchCloseButton: document.getElementById("searchCloseButton"),
  generationBackdrop: document.getElementById("generationBackdrop"),
  generationPanel: document.getElementById("generationPanel"),
  generationForm: document.getElementById("generationForm"),
  generationCloseButton: document.getElementById("generationCloseButton"),
  generationModeSegments: Array.from(document.querySelectorAll(".segment[data-generation-mode]")),
  generationUrlField: document.getElementById("generationUrlField"),
  generationTextFields: document.getElementById("generationTextFields"),
  generationTitleInput: document.getElementById("generationTitleInput"),
  generationTextInput: document.getElementById("generationTextInput"),
  generationTextCount: document.getElementById("generationTextCount"),
  generationUrlInput: document.getElementById("generationUrlInput"),
  generationSlidesToggle: document.getElementById("generationSlidesToggle"),
  generationAudienceInput: document.getElementById("generationAudienceInput"),
  generationFocusInput: document.getElementById("generationFocusInput"),
  generationMangaToggle: document.getElementById("generationMangaToggle"),
  generationVideoToggle: document.getElementById("generationVideoToggle"),
  generationMangaFields: document.getElementById("generationMangaFields"),
  generationMangaArtStyleSelect: document.getElementById("generationMangaArtStyleSelect"),
  generationMangaTreatmentSelect: document.getElementById("generationMangaTreatmentSelect"),
  generationMangaGenreSelect: document.getElementById("generationMangaGenreSelect"),
  generationMessage: document.getElementById("generationMessage"),
  generationSubmitButton: document.getElementById("generationSubmitButton")
};

function wireUiEvents() {
  [els.searchInput, els.listSearchInput].forEach((input) => {
    input.addEventListener("input", (event) => {
      state.query = event.target.value.trim().toLowerCase();
      state.openSwipeArticleId = null;
      const other = input === els.searchInput ? els.listSearchInput : els.searchInput;
      other.value = event.target.value;
      renderList();
    });
  });
  els.railGenerationButton.addEventListener("click", () => openGenerationPanel());
  els.railSettingsButton.addEventListener("click", openSettings);
  els.railToggleButton.addEventListener("click", () => setRailCollapsed(!document.body.classList.contains("rail-collapsed")));
  window.addEventListener("scroll", () => closeOpenSwipeRow(), { passive: true });
  els.bottomSearchBar.addEventListener("submit", (event) => event.preventDefault());
  els.searchFab.addEventListener("click", openSearchBar);
  // クリア専用ボタンは廃止。×は「絞り込みを解除して閉じる」1動作に統合する
  els.searchCloseButton.addEventListener("click", () => {
    clearSearchQuery();
    closeSearchBar();
  });
  els.generationFab.addEventListener("click", () => openGenerationPanel());
  els.generationBackdrop.addEventListener("click", closeGenerationPanel);
  els.generationCloseButton.addEventListener("click", closeGenerationPanel);
  els.generationMangaToggle.addEventListener("change", () => {
    syncGenerationTargetFields();
  });
  els.generationModeSegments.forEach((button) => {
    button.addEventListener("click", () => setGenerationMode(button.dataset.generationMode));
  });
  els.generationTextInput.addEventListener("input", updateGenerationTextCount);
  els.generationForm.addEventListener("submit", submitGenerationRequest);
  els.watchdogReloadButton.addEventListener("click", () => window.location.reload());
  els.watchdogResetButton.addEventListener("click", requestAuthRecovery);

  els.filterToggleButton.addEventListener("click", () => toggleFilterPanel());
  els.segments.forEach((button) => {
    button.addEventListener("click", () => setKindFilter(button.dataset.kind));
  });
  els.readSegments.forEach((button) => {
    button.addEventListener("click", () => setReadFilter(button.dataset.readFilter));
  });

  els.closeDetailButton.addEventListener("click", closeMobileWorkspace);
  els.detailHeadlineToggle.addEventListener("click", toggleDetailHeadline);
  els.sheetBackdrop.addEventListener("click", closeMobileWorkspace);
  els.readerBackButton.addEventListener("click", closeReaderView);
  els.readerBody.addEventListener("scroll", syncReaderTocActive, { passive: true });
  els.sourceChoiceBackdrop.addEventListener("click", () => closeSourceChoiceSheet());
  els.settingsButton.addEventListener("click", openSettings);
  els.settingsCloseButton.addEventListener("click", closeSettings);
  els.settingsBackdrop.addEventListener("click", closeSettings);
  els.editModeToggle.addEventListener("change", () => {
    state.detailMode = state.isEditor && els.editModeToggle.checked ? "edit" : "view";
    closeOperationPanel({ force: true, render: false });
    const article = getSelectedArticle();
    if (article && !els.detailPanel.hidden) renderDetailContent(article);
  });
  els.detailOperationBackdrop.addEventListener("click", () => closeOperationPanel());
  els.backToDetailButton.addEventListener("click", returnFromSlidesViewer);
  els.videoViewerCloseButton.addEventListener("click", closeVideoViewer);
  els.nextVideoButton.addEventListener("click", openNextArticleVideo);
  els.videoViewerBackdrop.addEventListener("click", closeVideoViewer);
  els.fullscreenButton.addEventListener("click", toggleViewerFullscreen);
  els.notesToggleButton.addEventListener("click", () => toggleSlideNotes());
  els.prevSlideButton.addEventListener("click", () => setSlideIndex(state.currentSlideIndex - 1));
  els.nextSlideButton.addEventListener("click", () => setSlideIndex(state.currentSlideIndex + 1));
  els.slidesViewer.addEventListener("touchstart", handleViewerTouchStart, { passive: true });
  els.slidesViewer.addEventListener("touchend", handleViewerTouchEnd, { passive: true });
  ["click", "mousemove"].forEach((eventName) => {
    els.slidesViewer.addEventListener(eventName, () => {
      if (eventName === "click" && isCoarsePointer()) return;
      wakeViewerControls();
    }, { passive: true });
  });

  document.addEventListener("fullscreenchange", handleFullscreenChange);
  document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
  document.addEventListener("fullscreenerror", handleFullscreenError);
  document.addEventListener("webkitfullscreenerror", handleFullscreenError);
  window.addEventListener("orientationchange", handleViewportChange);
  window.addEventListener("resize", handleViewportChange);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", handleViewportChange);
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Tab" && !els.detailOperationPanel.hidden) {
      trapOperationPanelFocus(event);
      return;
    }
    if (event.key === "Escape" && !els.detailOperationPanel.hidden) {
      closeOperationPanel();
      return;
    }
    if (event.key === "Escape" && state.generationPanel.open) {
      closeGenerationPanel();
      return;
    }
    if (event.key === "Escape" && state.isSearchOpen) {
      closeSearchBar();
      return;
    }
    if (event.key === "Escape" && state.isFilterPanelOpen) {
      toggleFilterPanel(false);
      return;
    }
    if (event.key === "Escape" && !els.sourceChoiceSheet.hidden) {
      closeSourceChoiceSheet();
      return;
    }
    if (event.key === "Escape" && state.settingsOpen) {
      closeSettings();
      return;
    }
    if (event.key === "Escape" && !els.readerViewer.hidden) {
      closeReaderView();
      return;
    }
    if (event.key === "Escape" && !els.videoViewer.hidden) {
      closeVideoViewer();
      return;
    }
    if (handleDesktopShortcut(event)) return;
    if (els.slidesViewer.hidden) return;
    if (event.key === "ArrowRight") setSlideIndex(state.currentSlideIndex + 1);
    if (event.key === "ArrowLeft") setSlideIndex(state.currentSlideIndex - 1);
    if (event.key === "Escape") {
      if (isViewerImmersive()) {
        exitViewerFullscreen();
      } else {
        returnFromSlidesViewer();
      }
    }
    wakeViewerControls();
  });

}

function trapOperationPanelFocus(event) {
  const focusable = Array.from(
    els.detailOperationPanel.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')
  );
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function startArticlesSubscription() {
  stopArticlesSubscription();
  const ref = firebase.database().ref("/articles");
  const valueHandler = (snapshot) => applyArticlesSnapshot(snapshot.val() || {});
  const errorHandler = (error) => {
    if (!articles.length) showDataError(error);
  };
  state.articlesRef = ref;
  state.articlesValueHandler = valueHandler;
  ref.on("value", valueHandler, errorHandler);
}

function stopArticlesSubscription() {
  if (state.articlesRef && state.articlesValueHandler) {
    state.articlesRef.off("value", state.articlesValueHandler);
  }
  state.articlesRef = null;
  state.articlesValueHandler = null;
}

function startEditorAccessSubscription(uid) {
  stopEditorAccessSubscription();
  const ref = firebase.database().ref(`/access/editors/${uid}`);
  const valueHandler = (snapshot) => {
    state.isEditor = snapshot.val() === true;
    if (!state.isEditor) resetDetailEditing();
    if (!state.isEditor) state.openSwipeArticleId = null;
    renderList();
    const article = getSelectedArticle();
    if (article && !els.detailPanel.hidden) renderDetailContent(article);
  };
  const errorHandler = () => {
    state.isEditor = false;
    resetDetailEditing();
    state.openSwipeArticleId = null;
    renderList();
    const article = getSelectedArticle();
    if (article && !els.detailPanel.hidden) renderDetailContent(article);
  };
  state.editorAccessRef = ref;
  state.editorAccessHandler = valueHandler;
  ref.on("value", valueHandler, errorHandler);
}

function stopEditorAccessSubscription() {
  if (state.editorAccessRef && state.editorAccessHandler) {
    state.editorAccessRef.off("value", state.editorAccessHandler);
  }
  state.editorAccessRef = null;
  state.editorAccessHandler = null;
}

function startReadStateSubscription(uid) {
  stopReadStateSubscription();
  const ref = firebase.database().ref(`/readState/${uid}`);
  const valueHandler = (snapshot) => {
    state.readState = snapshot.val() || {};
    renderList();
    const article = getSelectedArticle();
    if (article && !els.detailPanel.hidden) renderTriageBar(article);
  };
  const errorHandler = () => {
    state.readState = {};
  };
  state.readStateRef = ref;
  state.readStateHandler = valueHandler;
  ref.on("value", valueHandler, errorHandler);
}

function stopReadStateSubscription() {
  if (state.readStateRef && state.readStateHandler) {
    state.readStateRef.off("value", state.readStateHandler);
  }
  state.readStateRef = null;
  state.readStateHandler = null;
}

function readStateOf(articleId) {
  const entry = state.readState[articleId];
  return entry && (entry.state === "read" || entry.state === "later") ? entry.state : "unread";
}

function markReadState(articleId, value) {
  const user = firebase.auth().currentUser;
  if (!user || !articleId) return;
  const ref = firebase.database().ref(`/readState/${user.uid}/${articleId}`);
  const operation = value
    ? ref.set({ state: value, updatedAt: new Date().toISOString() })
    : ref.remove();
  operation.catch(() => showSaveStatus("既読状態の保存に失敗しました"));
}

function applyArticlesSnapshot(value) {
  const previousSelectedId = state.selectedId;
  const scrollTop = els.articleList.scrollTop;
  articles = Object.values(value)
    .map(normalizeArticle)
    .filter((article) => !article.deletedAt)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  if (!articles.some((article) => article.articleId === previousSelectedId)) {
    resetDetailEditing();
    state.selectedId = defaultSelectionCandidates()[0]?.articleId || null;
  }

  renderList();
  els.articleList.scrollTop = scrollTop;

  if (state.pendingReaderArticleId) {
    const requested = articles.find((article) => article.articleId === state.pendingReaderArticleId);
    state.pendingReaderArticleId = null;
    if (requested) {
      state.selectedId = requested.articleId;
      renderList();
      openReaderView(requested, { updateUrl: false });
      return;
    }
    clearReaderQueryParam();
    showSaveStatus("指定された保存済み本文が見つかりませんでした");
  }

  const selected = getSelectedArticle();
  if (!selected) {
    els.detailPanel.hidden = true;
    els.emptyWorkspace.hidden = false;
    return;
  }

  if (!els.detailPanel.hidden) {
    renderDetailContent(selected);
  } else if (!previousSelectedId && els.slidesViewer.hidden) {
    showDetail(selected, { openSheet: false });
  }
}

function normalizeArticle(raw) {
  const article = raw || {};
  const source = article.source || {};
  const slides = article.slides || {};
  const manga = article.manga || {};
  const video = article.video || {};
  const audio = article.audio || {};
  return {
    articleId: article.articleId || article.canonicalUrl || article.originalUrl || "",
    canonicalUrl: article.canonicalUrl || article.originalUrl || "",
    originalUrl: article.originalUrl || article.canonicalUrl || "",
    title: article.title || "",
    source: {
      kind: ["youtube", "text", "bundle", "research"].includes(source.kind) ? source.kind : "web",
      headline: source.headline || ""
    },
    tldr: article.tldr || "",
    slides: normalizeArtifact(slides),
    manga: normalizeArtifact(manga),
    video: normalizeArtifact(video),
    audio: {
      status: audio.status === "completed" || audio.status === "expired" ? audio.status : "",
      durationSec: Number(audio.durationSec) || 0
    },
    isDigest: article.registeredFrom === "daily-digest",
    // 束の作成状況(作成中はいま何をしているか、失敗時は理由)
    bundleStatus: normalizeBundleStatus(article.bundle),
    // 深掘りレポートの作成状況・出典・元の記事(表示は research-view.js)
    researchStatus: normalizeBundleStatus(
      article.research,
      "作成が途中で止まりました。元の記事の「この記事を深掘りする」から作り直してください",
      RESEARCH_STALE_MS
    ),
    researchSources: window.ArticleResearchView
      ? window.ArticleResearchView.normalizeSources((article.research || {}).sources)
      : [],
    researchBaseId: /^(url|yt|txt)_[0-9a-f]+$/.test(String((article.research || {}).baseArticleId || ""))
      ? article.research.baseArticleId
      : "",
    // 束(複数記事のまとめ)に含めた記事・含められなかった記事
    bundleMembers: Array.isArray((article.bundle || {}).members)
      ? article.bundle.members.map((member) => ({
        articleId: String((member || {}).articleId || ""),
        title: String((member || {}).title || ""),
        status: (member || {}).status === "missing" ? "missing" : "included",
        reason: String((member || {}).reason || "")
      }))
      : [],
    ingest: {
      verdict: ["full", "partial", "failed"].includes((article.ingest || {}).verdict) ? article.ingest.verdict : "",
      chars: Number((article.ingest || {}).chars) || 0,
      message: String((article.ingest || {}).message || "")
    },
    // 受信箱の3行要約づくりの状況(inbox-row.js が表示に使う)
    triage: { summaryStatus: String((article.triage || {}).summaryStatus || "") },
    registeredAt: article.registeredAt || "",
    deletedAt: article.deletedAt || "",
    updatedAt: article.updatedAt || article.registeredAt || ""
  };
}

// 「作成中」のまま30分以上更新がない束は、途中で止まったものとして失敗扱いにする
const BUNDLE_STALE_MS = 30 * 60 * 1000;
// 深掘りは1件20分まで。出典の確認に時間がかかるため、止まったとみなすのは45分後
const RESEARCH_STALE_MS = 45 * 60 * 1000;

function normalizeBundleStatus(
  bundle,
  staleMessage = "作成が途中で止まりました。もう一度「束ねる」から作り直してください",
  staleMs = BUNDLE_STALE_MS
) {
  const value = bundle || {};
  const status = ["processing", "completed", "failed"].includes(value.status) ? value.status : "";
  const updatedAt = Date.parse(value.updatedAt || "");
  if (status === "processing" && Number.isFinite(updatedAt) && Date.now() - updatedAt > staleMs) {
    return { status: "failed", stage: "", message: staleMessage };
  }
  return { status, stage: String(value.stage || ""), message: String(value.statusMessage || "") };
}

function normalizeArtifact(artifact) {
  const value = artifact || {};
  return {
    exists: Object.keys(value).length > 0,
    status: value.status || "pending",
    stage: value.stage || "",
    statusMessage: value.statusMessage || "",
    url: value.url || "",
    fileId: value.fileId || "",
    origin: value.origin || "",
    locked: Boolean(value.locked),
    updatedAt: value.updatedAt || ""
  };
}

function showDataError(error) {
  const message = /permission_denied/i.test(String(error && error.message))
    ? "閲覧権限がありません。管理者に viewer 登録（/access/viewers）を依頼してください。"
    : "記事の取得に失敗しました。時間をおいて再読み込みしてください。";
  els.articleCount.textContent = "0件";
  els.articleList.innerHTML = `<p class="empty-list">${escapeHtml(message)}</p>`;
}

function renderList() {
  const filtered = getFilteredArticles();
  if (!filtered.some((article) => article.articleId === state.openSwipeArticleId)) {
    state.openSwipeArticleId = null;
    state.openSwipeSide = null;
  }
  els.articleCount.textContent = `${filtered.length}件`;
  els.articleList.innerHTML = "";
  syncChromeState();
  // 画面下のタブ(shelf-nav.js)の件数を更新する
  if (window.ShelfNav) {
    window.ShelfNav.update(articles.filter((article) => !state.pendingDeletedIds.has(article.articleId)), readStateOf);
  }
  const shelf = currentShelf();

  if (!filtered.length) {
    els.articleList.innerHTML = `<p class="empty-list">${escapeHtml(emptyShelfMessage(shelf))}</p>`;
    return;
  }

  let currentGroup = null;
  filtered.forEach((article) => {
    const groupLabel = listGroupLabel(article.updatedAt);
    if (groupLabel !== currentGroup) {
      currentGroup = groupLabel;
      const heading = document.createElement("p");
      heading.className = "list-group-label";
      heading.textContent = groupLabel;
      els.articleList.appendChild(heading);
    }
    const readState = readStateOf(article.articleId);
    const openSide = state.openSwipeArticleId === article.articleId ? state.openSwipeSide : null;
    const shell = document.createElement("div");
    shell.className = "article-swipe-shell";
    if (state.isEditor) shell.classList.add("has-delete");
    if (openSide === "left") shell.classList.add("is-open-left");
    if (openSide === "right") shell.classList.add("is-open-right");
    shell.dataset.articleId = article.articleId;

    // 右スワイプで露出する左側アクション: あとでトグル
    const laterButton = document.createElement("button");
    laterButton.type = "button";
    laterButton.className = "swipe-action swipe-action--later";
    laterButton.textContent = readState === "later" ? "解除" : "あとで";
    laterButton.setAttribute("aria-label", `${article.title || "記事"}を${readState === "later" ? "「あとで」から解除" : "あとで読む"}`);
    laterButton.addEventListener("focus", () => setSwipeRowOpen(shell, "left"));
    laterButton.addEventListener("click", (event) => {
      event.stopPropagation();
      markReadState(article.articleId, readState === "later" ? null : "later");
      closeOpenSwipeRow();
    });

    // 左スワイプで露出する右側アクション: 既読トグル + (editor)削除
    const rightActions = document.createElement("div");
    rightActions.className = "swipe-actions-right";
    const readButton = document.createElement("button");
    readButton.type = "button";
    readButton.className = "swipe-action swipe-action--read";
    readButton.textContent = readState === "read" ? "未読へ" : "既読";
    readButton.setAttribute("aria-label", `${article.title || "記事"}を${readState === "read" ? "未読に戻す" : "既読にする"}`);
    readButton.addEventListener("focus", () => setSwipeRowOpen(shell, "right"));
    readButton.addEventListener("click", (event) => {
      event.stopPropagation();
      markReadState(article.articleId, readState === "read" ? null : "read");
      closeOpenSwipeRow();
    });
    rightActions.appendChild(readButton);
    if (state.isEditor) {
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "swipe-action swipe-action--delete";
      deleteButton.textContent = "削除";
      deleteButton.setAttribute("aria-label", `${article.title || "記事"}を削除`);
      deleteButton.addEventListener("focus", () => setSwipeRowOpen(shell, "right"));
      deleteButton.addEventListener("click", (event) => {
        event.stopPropagation();
        deleteArticle(article);
      });
      rightActions.appendChild(deleteButton);
    }
    const row = document.createElement("button");
    row.type = "button";
    row.className = `article-row is-source-${escapeHtml(article.source.kind)}${article.articleId === state.selectedId ? " is-selected" : ""}${readState === "unread" ? " is-unread" : ""}`;
    row.addEventListener("click", () => {
      if (row.dataset.suppressClick === "true") {
        row.dataset.suppressClick = "false";
        return;
      }
      // 束ねる記事を選んでいる間は、タップで選択を切り替える(詳細は開かない)
      if (window.ArticleBundleSelect && window.ArticleBundleSelect.handleRowClick(article, row)) return;
      if (state.openSwipeArticleId === article.articleId) {
        setSwipeRowOpen(shell, null);
        return;
      }
      closeOpenSwipeRow();
      selectArticle(article.articleId, { openSheet: true });
    });
    row.innerHTML = shelf === "inbox" && window.InboxRow ? window.InboxRow.renderRowContent(article, sourceChip) : `
      <div class="row-main">
        <p class="row-title">${escapeHtml(article.title)}</p>
        <p class="row-headline">${escapeHtml(article.source.headline)}</p>
        <div class="row-status">
          ${article.isDigest ? '<span class="chip is-digest">まとめ</span>' : sourceChip(article.source.kind)}
          ${bundleStatusChip(article)}
          ${!isGeneratedKind(article) || article.slides.exists ? statusChip("Slide", article.slides.status) : ""}
          ${!isGeneratedKind(article) || article.manga.exists ? statusChip("漫画", article.manga.status) : ""}
          ${article.video.exists ? statusChip("動画", article.video.status) : ""}
          ${readState === "later" ? '<span class="chip is-later">あとで</span>' : ""}
        </div>
      </div>
      <span class="row-cue" aria-hidden="true">›</span>
    `;
    if (window.ArticleBundleSelect) window.ArticleBundleSelect.decorateRow(row, article);
    shell.appendChild(row);
    shell.appendChild(laterButton);
    shell.appendChild(rightActions);
    attachSwipeHandlers(shell, row, article.articleId);
    // 受信箱では行の下に「生成する／深掘り／削除」を置く(行の中は button なので、操作ボタンは外に出す)
    const actions = shelf === "inbox" && window.InboxRow
      ? window.InboxRow.renderActions(article, {
        generate: (item) => openGenerationPanel({ sourceUrl: item.canonicalUrl || item.originalUrl }),
        research: window.ResearchAsk ? (item) => window.ResearchAsk.open(item) : null,
        remove: (item) => deleteArticle(item),
        canRemove: state.isEditor
      })
      : null;
    if (actions) {
      const item = document.createElement("div");
      item.className = "inbox-item";
      item.append(shell, actions);
      els.articleList.appendChild(item);
    } else {
      els.articleList.appendChild(shell);
    }
  });
}

// 画面下のタブ(shelf-nav.js)。部品が無いときは今までどおり全件を記事一覧として出す
function currentShelf() {
  return window.ShelfNav ? window.ShelfNav.current() : "list";
}

function emptyShelfMessage(shelf) {
  if (state.query || state.readFilter !== "all" || (shelf === "list" && state.activeKind !== "all")) {
    return "該当する記事がありません。";
  }
  if (shelf === "inbox") return "保存した記事はここに入ります。共有メニューやブックマークバーの「Viewerに保存」から保存できます。";
  if (shelf === "subscription") return "毎朝のまとめはここに入ります。";
  if (shelf === "research") return "記事の「深掘り」から依頼したレポートはここに入ります。";
  return "該当する記事がありません。";
}

function getFilteredArticles() {
  const shelf = currentShelf();
  return articles.filter((article) => {
    if (state.pendingDeletedIds.has(article.articleId)) return false;
    if (window.ShelfNav && window.ShelfNav.shelfOf(article) !== shelf) return false;
    // 種別の絞り込み(Web / YouTube / 束)は記事一覧のタブでだけ効かせる
    const kindMatches = shelf !== "list" || state.activeKind === "all" || article.source.kind === state.activeKind;
    const readMatches =
      state.readFilter === "all" || readStateOf(article.articleId) === state.readFilter;
    const haystack = `${article.title} ${article.source.headline}`.toLowerCase();
    return kindMatches && readMatches && (!state.query || haystack.includes(state.query));
  });
}

function setKindFilter(kind) {
  state.activeKind = kind;
  state.openSwipeArticleId = null;
  syncFilterControls();
  renderList();
}

function setReadFilter(value) {
  state.readFilter = value;
  state.openSwipeArticleId = null;
  syncFilterControls();
  renderList();
}

function syncFilterControls() {
  els.segments.forEach((segment) => {
    const active = segment.dataset.kind === state.activeKind;
    segment.classList.toggle("is-active", active);
    segment.setAttribute("aria-selected", active ? "true" : "false");
  });
  els.readSegments.forEach((segment) => {
    const active = segment.dataset.readFilter === state.readFilter;
    segment.classList.toggle("is-active", active);
    segment.setAttribute("aria-selected", active ? "true" : "false");
  });
  renderFilterChips();
}

function renderFilterChips() {
  const chips = [];
  if (state.activeKind !== "all" && currentShelf() === "list") {
    chips.push({ label: sourceLabel(state.activeKind), clear: () => setKindFilter("all") });
  }
  if (state.readFilter !== "all") {
    chips.push({ label: state.readFilter === "unread" ? "未読" : "あとで", clear: () => setReadFilter("all") });
  }
  els.filterChips.replaceChildren();
  chips.forEach((chip) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "filter-chip";
    button.innerHTML = `${escapeHtml(chip.label)}<span aria-hidden="true">×</span>`;
    button.setAttribute("aria-label", `絞り込み「${chip.label}」を解除`);
    button.addEventListener("click", chip.clear);
    els.filterChips.appendChild(button);
  });
  els.filterCountBadge.hidden = chips.length === 0;
  els.filterCountBadge.textContent = chips.length ? String(chips.length) : "";
}

function toggleFilterPanel(force) {
  state.isFilterPanelOpen = typeof force === "boolean" ? force : !state.isFilterPanelOpen;
  els.filterPanel.hidden = !state.isFilterPanelOpen;
  els.filterToggleButton.setAttribute("aria-expanded", state.isFilterPanelOpen ? "true" : "false");
  els.filterToggleButton.classList.toggle("is-active", state.isFilterPanelOpen);
}

function selectArticle(articleId, options = {}) {
  resetDetailEditing();
  closeSearchBar({ keepQuery: true });
  state.selectedId = articleId;
  // 開いたら既読。「あとで」は明示操作のみで解除する
  if (readStateOf(articleId) === "unread") markReadState(articleId, "read");
  renderList();
  showDetail(getSelectedArticle(), { keepSheet: options.openSheet });
}

function getSelectedArticle() {
  const activeArticles = articles.filter((article) => !state.pendingDeletedIds.has(article.articleId));
  return activeArticles.find((article) => article.articleId === state.selectedId) ||
    (isTabletLayout() ? getFilteredArticles()[0] : activeArticles[0]);
}

// 768px 以上は詳細が常に見えているので、開いているタブの記事から選ぶ。
// スマホは詳細が隠れているため、一覧の選択表示を変えないよう全記事の先頭のままにする
function defaultSelectionCandidates() {
  return isTabletLayout() ? getFilteredArticles() : articles;
}

// 768px 以上は詳細が常に見えているので、タブを切り替えたら詳細もそのタブの記事にそろえる。
// 自動で選んだだけでは既読にしない
function syncDetailToShelf() {
  if (!isTabletLayout() || !els.slidesViewer.hidden || !els.readerViewer.hidden) return;
  const visible = getFilteredArticles();
  if (visible.some((article) => article.articleId === state.selectedId)) return;
  resetDetailEditing();
  state.selectedId = visible[0]?.articleId || null;
  renderList();
  if (!visible.length) {
    els.detailPanel.hidden = true;
    els.emptyWorkspace.hidden = false;
    syncChromeState();
    return;
  }
  showDetail(visible[0], { openSheet: false });
}

function attachSwipeHandlers(shell, row, articleId) {
  let startX = 0;
  let startY = 0;
  let currentOffset = 0;
  let startOffset = 0;
  let direction = null;
  let pointerId = null;

  const rightWidth = () => (state.isEditor ? SWIPE_ACTION_WIDTH * 2 : SWIPE_ACTION_WIDTH);

  row.addEventListener("pointerdown", (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    if (state.openSwipeArticleId === articleId && state.openSwipeSide === "left") {
      startOffset = SWIPE_ACTION_WIDTH;
    } else if (state.openSwipeArticleId === articleId && state.openSwipeSide === "right") {
      startOffset = -rightWidth();
    } else {
      startOffset = 0;
    }
    currentOffset = startOffset;
    direction = null;
    row.dataset.suppressClick = "false";
    row.setPointerCapture?.(pointerId);
  });

  row.addEventListener("pointermove", (event) => {
    if (pointerId !== event.pointerId) return;
    const deltaX = event.clientX - startX;
    const deltaY = event.clientY - startY;
    if (!direction && Math.max(Math.abs(deltaX), Math.abs(deltaY)) > 8) {
      direction = Math.abs(deltaX) > Math.abs(deltaY) ? "horizontal" : "vertical";
      if (direction === "horizontal") {
        closeOpenSwipeRow(articleId);
        shell.classList.add("is-dragging");
      }
    }
    if (direction !== "horizontal") return;
    event.preventDefault();
    currentOffset = Math.max(-rightWidth(), Math.min(SWIPE_ACTION_WIDTH, startOffset + deltaX));
    row.style.transform = `translateX(${currentOffset}px)`;
    row.dataset.suppressClick = "true";
  });

  const finishSwipe = (event) => {
    if (pointerId !== event.pointerId) return;
    if (row.hasPointerCapture?.(pointerId)) row.releasePointerCapture(pointerId);
    pointerId = null;
    shell.classList.remove("is-dragging");
    if (direction === "horizontal") {
      let side = null;
      if (currentOffset >= SWIPE_OPEN_THRESHOLD) side = "left";
      else if (currentOffset <= -SWIPE_OPEN_THRESHOLD) side = "right";
      setSwipeRowOpen(shell, side);
    } else {
      row.style.removeProperty("transform");
    }
    direction = null;
  };

  row.addEventListener("pointerup", finishSwipe);
  row.addEventListener("pointercancel", finishSwipe);
}

function closeOpenSwipeRow(exceptArticleId = null) {
  if (!state.openSwipeArticleId || state.openSwipeArticleId === exceptArticleId) return;
  const openShell = els.articleList.querySelector(".article-swipe-shell.is-open-left, .article-swipe-shell.is-open-right");
  if (openShell) {
    setSwipeRowOpen(openShell, null);
  } else {
    state.openSwipeArticleId = null;
    state.openSwipeSide = null;
  }
}

function setSwipeRowOpen(shell, side) {
  const articleId = shell.dataset.articleId;
  if (side) closeOpenSwipeRow(articleId);
  shell.classList.toggle("is-open-left", side === "left");
  shell.classList.toggle("is-open-right", side === "right");
  shell.querySelector(".article-row")?.style.removeProperty("transform");
  state.openSwipeArticleId = side ? articleId : null;
  state.openSwipeSide = side || null;
}

async function deleteArticle(article) {
  const user = firebase.auth().currentUser;
  if (!state.isEditor || !user || state.pendingDeletedIds.has(article.articleId)) return;

  const visibleBeforeDelete = getFilteredArticles();
  const deletedIndex = visibleBeforeDelete.findIndex((item) => item.articleId === article.articleId);
  const previousSelectedId = state.selectedId;
  state.pendingDeletedIds.add(article.articleId);
  state.openSwipeArticleId = null;

  if (state.selectedId === article.articleId) {
    const replacement = visibleBeforeDelete[deletedIndex + 1] || visibleBeforeDelete[deletedIndex - 1] || null;
    state.selectedId = replacement?.articleId || null;
    resetDetailEditing();
  }

  renderList();
  syncDetailAfterArticleRemoval();

  try {
    await firebase.database().ref(`articles/${article.articleId}`).update({
      deletedAt: new Date().toISOString(),
      deletedBy: user.uid
    });
    state.pendingDeletedIds.delete(article.articleId);
    showSaveStatus(`「${article.title || "記事"}」を削除しました`, {
      duration: 6000,
      actionLabel: "元に戻す",
      action: () => restoreDeletedArticle(article)
    });
  } catch (error) {
    state.pendingDeletedIds.delete(article.articleId);
    state.selectedId = previousSelectedId;
    renderList();
    syncDetailAfterArticleRemoval();
    showSaveStatus(/permission_denied/i.test(String(error && error.message))
      ? "削除権限がありません"
      : "記事を削除できませんでした。もう一度お試しください");
  }
}

async function restoreDeletedArticle(article) {
  if (!state.isEditor) return;
  try {
    await firebase.database().ref(`articles/${article.articleId}`).update({
      deletedAt: null,
      deletedBy: null
    });
    showSaveStatus(`「${article.title || "記事"}」を元に戻しました`);
  } catch (error) {
    showSaveStatus(/permission_denied/i.test(String(error && error.message))
      ? "復元権限がありません"
      : "記事を元に戻せませんでした。もう一度お試しください");
  }
}

function syncDetailAfterArticleRemoval() {
  const selected = getSelectedArticle();
  if (!selected) {
    els.detailPanel.hidden = true;
    els.emptyWorkspace.hidden = false;
    closeMobileWorkspace();
    return;
  }
  if (!els.detailPanel.hidden) renderDetailContent(selected);
}

function showDetail(article, options = {}) {
  if (!article) return;
  clearReaderQueryParam();
  closeSearchBar({ keepQuery: true });
  exitViewerFullscreen();
  document.body.classList.remove("slides-viewer-open");
  els.emptyWorkspace.hidden = true;
  els.slidesViewer.hidden = true;
  els.readerViewer.hidden = true;
  els.detailPanel.hidden = false;
  els.workspacePane.classList.toggle("has-mobile-detail", Boolean(options.keepSheet));
  document.body.classList.toggle("sheet-open", Boolean(options.keepSheet));
  els.sheetBackdrop.hidden = !options.keepSheet || isTabletLayout();

  renderDetailContent(article);
  syncChromeState();
}

function renderDetailContent(article) {
  els.detailMeta.textContent = `${sourceLabel(article.source.kind)} · ${formatDate(article.updatedAt)} · ${article.articleId}`;
  els.detailTitle.textContent = article.title;
  els.detailHeadline.textContent = article.source.headline;
  renderDetailSummary(article);
  renderTriageBar(article);
  els.editModeControl.hidden = !state.isEditor;
  els.editModeToggle.checked = state.isEditor && state.detailMode === "edit";
  syncDetailHeadlineToggle();
  els.detailActions.innerHTML = "";

  els.detailActions.appendChild(createSourceDestination(article));

  if (state.detailMode === "edit" && state.isEditor) {
    els.detailActions.appendChild(renderEditableArtifactDestination(article, "slides"));
    els.detailActions.appendChild(renderEditableArtifactDestination(article, "manga"));
    els.detailActions.appendChild(renderEditableArtifactDestination(article, "video"));
  } else {
    // 束・深掘りの既定の出力は3行要約・本文・音声。スライド・漫画は作ったときだけ出す
    const isBundle = article.source.kind === "bundle" || article.source.kind === "research";
    if (!isBundle || article.slides.exists) els.detailActions.appendChild(renderViewArtifactDestination(article, "slides"));
    if (!isBundle || article.manga.exists) els.detailActions.appendChild(renderViewArtifactDestination(article, "manga"));
    if (article.video.exists) els.detailActions.appendChild(renderViewArtifactDestination(article, "video"));
  }
  renderIngestNote(article);
  // 束に含まれる記事の一覧(部品は bundle-view.js。束でない記事では何も出さない)
  if (window.ArticleBundleView) {
    window.ArticleBundleView.render(els.detailActions, article, {
      findArticle: (articleId) => articles.find((item) => item.articleId === articleId && !item.deletedAt),
      openArticle: (articleId) => selectArticle(articleId, { openSheet: true }),
      readStateOf,
      markRead: (articleId) => markReadState(articleId, "read"),
      showStatus: showSaveStatus
    });
  }
  // 深掘り(部品は research-view.js)。レポートなら出典の一覧、通常の記事なら「深掘りする」
  if (window.ArticleResearchView) {
    window.ArticleResearchView.render(els.detailActions, article, {
      findArticle: (articleId) => articles.find((item) => item.articleId === articleId && !item.deletedAt),
      findReports: (articleId) => articles.filter(
        (item) => item.source.kind === "research" && item.researchBaseId === articleId && !item.deletedAt
      ),
      openArticle: (articleId) => selectArticle(articleId, { openSheet: true }),
      showStatus: showSaveStatus
    });
  }
  // 音声(1日のまとめの読み上げ)。部品は audio-player.js にあり、音声の無い記事には何も足さない
  if (window.ArticleAudioPlayer) window.ArticleAudioPlayer.appendDestination(els.detailActions, article);
  els.detailActionsKicker.textContent = `${els.detailActions.childElementCount}つの読み方`;
}

// 取り込み状態の注記。全文が取れている記事には出さない(一部のみ・取れていないときだけ知らせる)
function renderIngestNote(article) {
  const parent = els.detailActions.parentNode;
  parent.querySelector(".ingest-note")?.remove();
  const ingest = article.ingest || {};
  if (ingest.verdict !== "partial" && ingest.verdict !== "failed") return;
  const note = document.createElement("p");
  note.className = `ingest-note is-${ingest.verdict}`;
  note.textContent = ingest.verdict === "failed"
    ? ingest.message || "本文が取れていません"
    : `本文は一部のみ取得できています（${ingest.chars.toLocaleString("ja-JP")}文字）。要約が不完全な場合があります`;
  parent.insertBefore(note, els.detailActions);
}

// ヘッドラインは3行で切り、続きはシート内で展開する(遷移先カードを押し出さないため)
function syncDetailHeadlineToggle() {
  els.detailHeadline.classList.remove("is-expanded");
  els.detailHeadlineToggle.textContent = "続きを読む";
  els.detailHeadlineToggle.hidden = true;
  window.requestAnimationFrame(() => {
    if (els.detailPanel.hidden) return;
    els.detailHeadlineToggle.hidden = els.detailHeadline.scrollHeight <= els.detailHeadline.clientHeight + 1;
  });
}

function toggleDetailHeadline() {
  const expanded = els.detailHeadline.classList.toggle("is-expanded");
  els.detailHeadlineToggle.textContent = expanded ? "閉じる" : "続きを読む";
}

// 元記事メニュー: テキスト記事はリーダー直行、Web/YouTubeは外部URL。
// 保存済み本文が存在するWeb/YouTube記事だけ、タップでボトムシート2択を出す。
function createSourceDestination(article) {
  const externalUrl = article.canonicalUrl || article.originalUrl;
  const isBundle = article.source.kind === "bundle";
  const isResearch = article.source.kind === "research";
  const isTextSource = article.source.kind === "text" || isBundle || isResearch;
  const icon = getSourceDestinationIcon(article);

  if (isTextSource) {
    return createDestinationButton({
      icon,
      title: isResearch ? "レポートを読む" : isBundle ? "まとめを読む" : "元記事",
      note: isResearch ? "3行要約と出典つきの本文" : isBundle ? "3行要約と本文" : "テキスト投入・リーダーで読む",
      enabled: true,
      action: () => openReaderView(article)
    });
  }

  const hasSource = state.articleSourceExists[article.articleId];
  if (hasSource === undefined) {
    // 未確認: 安全側で外部リンクとして描画し、判明したら再描画で2択へ差し替える
    checkArticleSourceExists(article);
  }

  if (hasSource === true) {
    return createDestinationButton({
      icon,
      title: "元記事",
      note: "開き方を選択",
      enabled: true,
      action: () => openSourceChoiceSheet(article)
    });
  }

  return createDestinationButton({
    icon,
    title: "元記事",
    note: getUrlHost(externalUrl),
    enabled: Boolean(externalUrl),
    externalUrl
  });
}

async function checkArticleSourceExists(article) {
  if (!/^[^.#$\[\]\/]+$/.test(article.articleId)) {
    state.articleSourceExists[article.articleId] = false;
    return;
  }
  try {
    // 本文全体(最大150KB)ではなく extractedAt だけ読んで存在判定する
    const snapshot = await firebase.database().ref(`articleSources/${article.articleId}/extractedAt`).once("value");
    state.articleSourceExists[article.articleId] = snapshot.exists();
  } catch {
    state.articleSourceExists[article.articleId] = false;
  }
  const selected = getSelectedArticle();
  if (selected && selected.articleId === article.articleId && !els.detailPanel.hidden) {
    renderDetailContent(selected);
  }
}

function openSourceChoiceSheet(article) {
  const externalUrl = article.canonicalUrl || article.originalUrl;
  state.sourceChoiceReturnFocus = document.activeElement;
  els.sourceChoiceSheet.replaceChildren();

  const external = document.createElement("a");
  external.className = "source-choice-button";
  configureExternalLink(external, externalUrl);
  external.innerHTML = `<strong>元記事を開く</strong><small>${escapeHtml(getUrlHost(externalUrl))}</small>`;
  external.addEventListener("click", () => closeSourceChoiceSheet({ skipFocus: true }));

  const reader = document.createElement("button");
  reader.type = "button";
  reader.className = "source-choice-button";
  reader.innerHTML = "<strong>保存済み本文を読む</strong><small>リーダーで表示</small>";
  reader.addEventListener("click", () => {
    closeSourceChoiceSheet({ skipFocus: true });
    openReaderView(article);
  });

  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "source-choice-button is-cancel";
  cancel.textContent = "キャンセル";
  cancel.addEventListener("click", () => closeSourceChoiceSheet());

  els.sourceChoiceSheet.append(external, reader, cancel);
  els.sourceChoiceBackdrop.hidden = false;
  els.sourceChoiceSheet.hidden = false;
  document.body.classList.add("source-choice-open");
  window.requestAnimationFrame(() => external.focus());
}

function closeSourceChoiceSheet(options = {}) {
  if (els.sourceChoiceSheet.hidden) return;
  els.sourceChoiceBackdrop.hidden = true;
  els.sourceChoiceSheet.hidden = true;
  els.sourceChoiceSheet.replaceChildren();
  document.body.classList.remove("source-choice-open");
  const returnFocus = state.sourceChoiceReturnFocus;
  state.sourceChoiceReturnFocus = null;
  if (!options.skipFocus && returnFocus?.isConnected) returnFocus.focus();
}

function openReaderView(article, options = {}) {
  closeSearchBar({ keepQuery: true });
  closeGenerationPanel();
  state.selectedId = article.articleId;
  els.detailPanel.hidden = true;
  els.emptyWorkspace.hidden = true;
  els.slidesViewer.hidden = true;
  els.readerViewer.hidden = false;
  els.workspacePane.classList.add("has-mobile-detail");
  document.body.classList.add("sheet-open");
  els.sheetBackdrop.hidden = true;
  els.readerTitle.textContent = article.title;
  const sourceUrl = normalizeHttpUrl(article.canonicalUrl || article.originalUrl || "");
  els.readerSourceLink.hidden = !sourceUrl;
  if (sourceUrl) configureExternalLink(els.readerSourceLink, sourceUrl);
  else els.readerSourceLink.removeAttribute("href");
  if (options.updateUrl !== false) setReaderQueryParam(article.articleId);
  renderReaderMessage("保存済み本文を読み込んでいます...");
  loadReaderContent(article);
  syncChromeState();
}

function closeReaderView() {
  if (els.readerViewer.hidden) return;
  els.readerViewer.hidden = true;
  clearReaderQueryParam();
  showDetail(getSelectedArticle(), { keepSheet: true });
}

async function loadReaderContent(article) {
  if (!/^[^.#$\[\]\/]+$/.test(article.articleId)) {
    renderReaderMessage("記事IDが不正なため表示できません");
    return;
  }
  try {
    const fixtureSource = window.MULTIMODAL_VIEWER_TEST_FIXTURE?.articleSources?.[article.articleId];
    const snapshot = fixtureSource
      ? { val: () => fixtureSource }
      : await firebase.database().ref(`articleSources/${article.articleId}`).once("value");
    if (els.readerViewer.hidden) return;
    const value = snapshot.val();
    if (!value || !value.markdown) {
      renderReaderMessage("この記事の保存済み本文はまだありません（次回の生成時に保存されます）");
      return;
    }
    renderReaderMarkdown(value.markdown, value.extractedAt, article);
  } catch (error) {
    renderReaderMessage(
      /permission_denied/i.test(String(error && error.message))
        ? "保存済み本文の閲覧権限がありません"
        : "保存済み本文を取得できませんでした"
    );
  }
}

function renderReaderMessage(message) {
  els.readerBody.replaceChildren();
  const paragraph = document.createElement("p");
  paragraph.className = "reader-message";
  paragraph.textContent = message;
  els.readerBody.appendChild(paragraph);
}

// 生HTMLは一切通さず、すべてtextContent経由でDOMを組む(XSS防止)
function renderReaderMarkdown(markdown, extractedAt, article) {
  els.readerBody.replaceChildren();
  const readingArticle = document.createElement("article");
  readingArticle.className = "reader-article";
  if (extractedAt) {
    const meta = document.createElement("p");
    meta.className = "reader-meta";
    meta.textContent = `保存日時: ${formatDate(extractedAt)}`;
    readingArticle.appendChild(meta);
  }
  const tldrLines = String(article?.tldr || "")
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-*・•]\s*/, ""))
    .filter(Boolean)
    .slice(0, 3);
  if (tldrLines.length) {
    const summary = document.createElement("section");
    summary.className = "reader-summary";
    const summaryTitle = document.createElement("h2");
    summaryTitle.textContent = "3行要約";
    const list = document.createElement("ul");
    tldrLines.forEach((line) => {
      const item = document.createElement("li");
      item.textContent = line;
      list.appendChild(item);
    });
    summary.append(summaryTitle, list);
    readingArticle.appendChild(summary);
  }
  const content = document.createElement("main");
  content.className = "reader-content";
  markdown.split(/\n{2,}/).forEach((block) => {
    const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
    if (!lines.length) return;
    const headingMatch = lines[0].match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const heading = document.createElement(`h${Math.min(headingMatch[1].length + 1, 4)}`);
      heading.textContent = headingMatch[2];
      content.appendChild(heading);
      lines.shift();
      if (!lines.length) return;
    }
    const isUnorderedList = lines.every((line) => /^[-・•*+]\s+/.test(line));
    const isOrderedList = lines.every((line) => /^\d+[.)]\s+/.test(line));
    if (isUnorderedList || isOrderedList) {
      const list = document.createElement(isOrderedList ? "ol" : "ul");
      lines.forEach((line) => {
        const item = document.createElement("li");
        item.textContent = line.replace(
          isOrderedList ? /^\d+[.)]\s+/ : /^[-・•*+]\s+/,
          ""
        );
        list.appendChild(item);
      });
      content.appendChild(list);
      return;
    }
    if (lines.every((line) => /^>\s?/.test(line))) {
      const quote = document.createElement("blockquote");
      lines.forEach((line, index) => {
        if (index > 0) quote.appendChild(document.createElement("br"));
        quote.appendChild(document.createTextNode(line.replace(/^>\s?/, "")));
      });
      content.appendChild(quote);
      return;
    }
    if (lines.length === 1 && /^([-*_])(?:\s*\1){2,}$/.test(lines[0])) {
      content.appendChild(document.createElement("hr"));
      return;
    }
    if (
      lines.length >= 2 &&
      lines[0].startsWith("```") &&
      lines[lines.length - 1] === "```"
    ) {
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = lines.slice(1, -1).join("\n");
      pre.appendChild(code);
      content.appendChild(pre);
      return;
    }
    const paragraph = document.createElement("p");
    lines.forEach((line, index) => {
      if (index > 0) paragraph.appendChild(document.createElement("br"));
      paragraph.appendChild(document.createTextNode(line));
    });
    content.appendChild(paragraph);
  });
  readingArticle.appendChild(content);
  const sourceUrl = normalizeHttpUrl(article?.canonicalUrl || article?.originalUrl || "");
  if (sourceUrl) {
    const footer = document.createElement("footer");
    footer.className = "reader-source";
    const link = document.createElement("a");
    link.textContent = "元記事を開く";
    configureExternalLink(link, sourceUrl);
    footer.appendChild(link);
    readingArticle.appendChild(footer);
  }
  els.readerBody.appendChild(readingArticle);
  els.readerBody.appendChild(createReaderAside(article, tldrLines, content));
  els.readerBody.scrollTop = 0;
  syncReaderTocActive();
}

// 右の欄は 1024px 以上だけ表示する(styles.css)。スマホは要約が本文の上にある今のまま
function createReaderAside(article, tldrLines, content) {
  const aside = document.createElement("aside");
  aside.className = "reader-aside";
  aside.setAttribute("aria-label", "要約と目次");
  if (tldrLines.length) {
    const summary = document.createElement("section");
    summary.className = "reader-aside-section";
    const title = document.createElement("h3");
    title.textContent = "3行要約";
    const list = document.createElement("ul");
    list.className = "reader-aside-summary";
    tldrLines.forEach((line) => {
      const item = document.createElement("li");
      item.textContent = line;
      list.appendChild(item);
    });
    summary.append(title, list);
    aside.appendChild(summary);
  }
  const headings = [...content.querySelectorAll("h2, h3, h4")];
  if (headings.length) {
    const toc = document.createElement("nav");
    toc.className = "reader-aside-section reader-toc";
    toc.setAttribute("aria-label", "目次");
    const title = document.createElement("h3");
    title.textContent = "目次";
    toc.appendChild(title);
    headings.forEach((heading, index) => {
      heading.id = `reader-heading-${index}`;
      const button = document.createElement("button");
      button.type = "button";
      button.className = `reader-toc-item is-level-${heading.tagName.toLowerCase()}`;
      button.dataset.target = heading.id;
      button.textContent = heading.textContent;
      button.addEventListener("click", () => heading.scrollIntoView({ block: "start" }));
      toc.appendChild(button);
    });
    aside.appendChild(toc);
  }
  if (article) {
    const formats = document.createElement("section");
    formats.className = "reader-aside-section";
    const title = document.createElement("h3");
    title.textContent = "同じ記事を別の形で";
    formats.appendChild(title);
    ["slides", "video"].forEach((type) => {
      const artifact = article[type];
      const ready = artifact.status === "completed" && Boolean(artifact.url);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "reader-format";
      button.disabled = !ready;
      button.innerHTML = `
        <span class="reader-format-title">${type === "slides" ? "スライド" : "動画"}</span>
        <span class="artifact-status is-${escapeHtml(artifact.status)}">${escapeHtml(statusLabel(artifact.status))}</span>
      `;
      button.addEventListener("click", () => switchViewerMode(type));
      formats.appendChild(button);
    });
    aside.appendChild(formats);
  }
  return aside;
}

function syncReaderTocActive() {
  const items = els.readerBody.querySelectorAll(".reader-toc-item");
  if (!items.length) return;
  const top = els.readerBody.getBoundingClientRect().top + 96;
  let activeId = items[0].dataset.target;
  items.forEach((item) => {
    const heading = document.getElementById(item.dataset.target);
    if (heading && heading.getBoundingClientRect().top <= top) activeId = item.dataset.target;
  });
  items.forEach((item) => item.classList.toggle("is-active", item.dataset.target === activeId));
}

// 表示するのは 1024px 以上だけ(styles.css)。スマホの詳細シートは今のまま
function renderDetailSummary(article) {
  const lines = String(article?.tldr || "")
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-*・•]\s*/, ""))
    .filter(Boolean)
    .slice(0, 3);
  els.detailSummaryList.replaceChildren(...lines.map((line) => {
    const item = document.createElement("li");
    item.textContent = line;
    return item;
  }));
  els.detailSummary.hidden = !lines.length;
}

function renderTriageBar(article) {
  els.detailTriage.innerHTML = "";
  const current = readStateOf(article.articleId);
  [
    {
      label: current === "read" ? "未読に戻す" : "既読にする",
      active: current === "read",
      next: current === "read" ? null : "read"
    },
    {
      label: current === "later" ? "「あとで」を解除" : "あとで読む",
      active: current === "later",
      next: current === "later" ? null : "later"
    }
  ].forEach((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `triage-button${item.active ? " is-active" : ""}`;
    button.textContent = item.label;
    button.addEventListener("click", () => markReadState(article.articleId, item.next));
    els.detailTriage.appendChild(button);
  });
  // 浮遊＋のための空きスロット。矩形を確保することで重なりを構造的に防ぐ
  const fabSlot = document.createElement("span");
  fabSlot.className = "triage-fab-slot";
  fabSlot.setAttribute("aria-hidden", "true");
  els.detailTriage.appendChild(fabSlot);
}

function createDestinationButton(item) {
  const isExternalLink = item.enabled && Boolean(item.externalUrl);
  const hasPrimaryAction = item.enabled && typeof item.action === "function";
  const control = document.createElement(isExternalLink ? "a" : hasPrimaryAction ? "button" : "div");
  control.className = "destination";
  control.setAttribute("aria-disabled", item.enabled || item.statusInteractive ? "false" : "true");
  if (isExternalLink) {
    configureExternalLink(control, item.externalUrl);
  } else if (hasPrimaryAction) {
    control.type = "button";
  }
  const statusMarkup = item.status
    ? item.statusInteractive
      ? `<button class="artifact-status is-${escapeHtml(item.status)} is-interactive" type="button" aria-haspopup="dialog">${escapeHtml(statusLabel(item.status))}<span aria-hidden="true">›</span></button>`
      : `<span class="artifact-status is-${escapeHtml(item.status)}">${escapeHtml(statusLabel(item.status))}</span>`
    : "";
  control.innerHTML = `
    ${createDestinationIconMarkup(item.icon)}
    <span class="destination-copy">
      <span class="destination-title">${escapeHtml(item.title)}</span>
      <span class="destination-note">${escapeHtml(item.note || "URL未設定")}</span>
    </span>
    <span class="destination-trailing">
      ${statusMarkup}
      <span class="destination-cue" aria-hidden="true">${item.enabled ? (isExternalLink ? "↗" : "›") : ""}</span>
    </span>
  `;
  if (hasPrimaryAction) {
    control.addEventListener("click", () => {
      item.action();
    });
  }
  const statusButton = control.querySelector(".artifact-status.is-interactive");
  statusButton?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    item.statusAction(statusButton);
  });
  return control;
}

function renderViewArtifactDestination(article, artifactType) {
  const artifact = article[artifactType];
  const completed = artifact.status === "completed" && Boolean(artifact.url);
  const item = {
    icon: artifactIcon(artifactType),
    title: artifactTitle(artifactType),
    note: artifactViewNote(artifactType, artifact),
    status: artifact.status,
    statusInteractive: hasStatusDetails(artifact.status),
    statusAction: (trigger) => openStatusDetailPanel(article, artifactType, trigger),
    enabled: completed
  };
  if (artifactType === "slides") item.action = () => openSlidesViewer(article);
  if (artifactType === "manga" && completed) item.externalUrl = artifact.url;
  if (artifactType === "video" && completed) {
    item.action = () => isIphoneOrIpod() ? openVideoInDriveApp(article) : openVideoViewer(article);
  }
  const control = createDestinationButton(item);
  if (artifactType === "manga" && artifact.status === "processing") {
    control.appendChild(createMangaStepper(artifact.stage));
  }
  return control;
}

const MANGA_STEPS = [
  { stage: "drive_registration", label: "Drive登録" },
  { stage: "source_registration", label: "ソース登録" },
  { stage: "deck_generation", label: "デッキ生成" },
  { stage: "url_retrieval", label: "URL取得" }
];

// 工程の段階表示は 1024px 以上だけ(styles.css)。スマホは今の「生成中」表示のまま
function createMangaStepper(stage) {
  const currentIndex = MANGA_STEPS.findIndex((step) => step.stage === stage);
  const list = document.createElement("ol");
  list.className = "destination-steps";
  list.setAttribute("aria-label", "漫画の生成工程");
  MANGA_STEPS.forEach((step, index) => {
    const item = document.createElement("li");
    item.className = index < currentIndex ? "is-done" : index === currentIndex ? "is-current" : "";
    if (index === currentIndex) item.setAttribute("aria-current", "step");
    item.textContent = step.label;
    list.appendChild(item);
  });
  return list;
}

function renderEditableArtifactDestination(article, artifactType) {
  const artifact = article[artifactType];
  const row = document.createElement("div");
  row.className = "destination artifact-edit-destination";
  row.innerHTML = `
    ${createDestinationIconMarkup(artifactIcon(artifactType))}
    <span class="destination-copy">
      <span class="destination-title">${escapeHtml(artifactTitle(artifactType))}</span>
      <span class="destination-note">${escapeHtml(artifact.url ? "既存URLあり" : "URL未登録")}</span>
    </span>
    <span class="destination-trailing">
      <button class="artifact-action-button" type="button">${escapeHtml(artifact.url ? "URL編集" : "URL登録")}</button>
      ${hasStatusDetails(artifact.status)
        ? `<button class="artifact-status is-${escapeHtml(artifact.status)} is-interactive" type="button" aria-haspopup="dialog">${escapeHtml(statusLabel(artifact.status))}<span aria-hidden="true">›</span></button>`
        : `<span class="artifact-status is-${escapeHtml(artifact.status)}">${escapeHtml(statusLabel(artifact.status))}</span>`}
    </span>
  `;
  const urlButton = row.querySelector(".artifact-action-button");
  urlButton.addEventListener("click", () => openArtifactUrlPanel(article, artifactType));
  const statusButton = row.querySelector(".artifact-status.is-interactive");
  statusButton?.addEventListener("click", () => openStatusDetailPanel(article, artifactType, statusButton));
  return row;
}

function artifactIcon(artifactType) {
  if (artifactType === "slides") return DESTINATION_ICONS.slides;
  if (artifactType === "video") return DESTINATION_ICONS.video;
  return DESTINATION_ICONS.notebookLm;
}

function artifactTitle(artifactType) {
  if (artifactType === "slides") return "Google Slides";
  if (artifactType === "video") return "60秒解説動画";
  return "漫画 / NotebookLM";
}

function artifactViewNote(artifactType, artifact) {
  if (artifact.status === "completed" && artifact.url) {
    if (artifactType === "slides") return "ビューアで開く";
    if (artifactType === "video") return isIphoneOrIpod() ? "Google Driveアプリで再生" : "Viewer内で再生";
    return "NotebookLMを外部で開く";
  }
  if (artifact.status === "processing") return "生成中";
  if (artifact.status === "action_required") return artifact.statusMessage || "手動での確認が必要です";
  if (artifact.status === "failed") return "生成に失敗しました";
  return artifact.status === "pending" ? "未着手" : "URL未登録";
}

function hasStatusDetails(status) {
  return status === "processing" || status === "action_required" || status === "failed";
}

function getSourceDestinationIcon(article) {
  const url = article.canonicalUrl || article.originalUrl || "";
  let hostname = "";
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    // Unknown and non-URL sources use the generic globe icon.
  }

  if (article.source.kind === "youtube" || hostname === "youtu.be" || matchesHostname(hostname, "youtube.com")) {
    return DESTINATION_ICONS.youtube;
  }
  if (matchesHostname(hostname, "note.com")) return DESTINATION_ICONS.note;
  if (matchesHostname(hostname, "x.com") || matchesHostname(hostname, "twitter.com")) return DESTINATION_ICONS.x;
  return DESTINATION_ICONS.globe;
}

function matchesHostname(hostname, expected) {
  return hostname === expected || hostname.endsWith(`.${expected}`);
}

function createDestinationIconMarkup(icon) {
  return `
    <span class="destination-icon ${escapeHtml(icon.className)}" aria-hidden="true">
      <img src="${escapeHtml(icon.src)}" alt="">
    </span>
  `;
}

function validateNotebookLmUrl(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return { error: "NotebookLMのURLを入力してください" };
  if (trimmed.length > 2048) return { error: "URLは2,048文字以内で入力してください" };
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "notebooklm.google.com" || url.pathname === "/") {
      return { error: "このURLはNotebookLMのURLではありません" };
    }
    return { url: url.toString() };
  } catch {
    return { error: "このURLはNotebookLMのURLではありません" };
  }
}

function validateGoogleSlidesUrl(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return { error: "Google SlidesのURLを入力してください" };
  if (trimmed.length > 2048) return { error: "URLは2,048文字以内で入力してください" };
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "docs.google.com" || !url.pathname.startsWith("/presentation/")) {
      return { error: "このURLはGoogle SlidesのURLではありません" };
    }
    return { url: url.toString() };
  } catch {
    return { error: "このURLはGoogle SlidesのURLではありません" };
  }
}

function validateGoogleDriveVideoUrl(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return { error: "Google Driveの動画URLを入力してください" };
  if (trimmed.length > 2048) return { error: "URLは2,048文字以内で入力してください" };
  try {
    const url = new URL(trimmed);
    const match = url.pathname.match(/^\/file\/d\/([^/]+)/);
    if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "drive.google.com" || !match) {
      return { error: "このURLはGoogle DriveのファイルURLではありません" };
    }
    return { url: `https://drive.google.com/file/d/${match[1]}/view`, fileId: match[1] };
  } catch {
    return { error: "このURLはGoogle DriveのファイルURLではありません" };
  }
}

function openVideoInDriveApp(article) {
  const fileId = article.video.fileId || validateGoogleDriveVideoUrl(article.video.url).fileId;
  if (!fileId) return;
  const webUrl = article.video.url || `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
  const appUrl = `googledrive://${webUrl}`;
  let fallbackTimer;
  const cleanup = () => {
    if (fallbackTimer) window.clearTimeout(fallbackTimer);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
  };
  const handleVisibilityChange = () => {
    if (document.hidden) cleanup();
  };
  document.addEventListener("visibilitychange", handleVisibilityChange);
  fallbackTimer = window.setTimeout(() => {
    cleanup();
    if (!document.hidden) navigateVideoUrl(webUrl);
  }, 1200);
  try {
    navigateVideoUrl(appUrl);
  } catch {
    cleanup();
    navigateVideoUrl(webUrl);
  }
}

function navigateVideoUrl(url) {
  if (typeof window.MULTIMODAL_VIEWER_TEST_NAVIGATE === "function") {
    window.MULTIMODAL_VIEWER_TEST_NAVIGATE(url);
    return;
  }
  window.location.assign(url);
}

function openVideoViewer(article) {
  const fileId = article.video.fileId || validateGoogleDriveVideoUrl(article.video.url).fileId;
  if (!fileId) return;
  const externalUrl = article.video.url || `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
  const iphoneExternalOnly = isIphoneOrIpod();
  els.videoViewerTitle.textContent = article.title;
  configureExternalLink(els.openVideoExternal, externalUrl);
  els.openVideoExternal.textContent = iphoneExternalOnly ? "Google Driveアプリで再生" : "Google Driveで開く";
  els.videoFrameWrap.hidden = iphoneExternalOnly;
  els.videoPlaybackNotice.hidden = false;
  if (iphoneExternalOnly) {
    els.videoFrame.src = "about:blank";
    els.videoPlaybackNotice.textContent = "iPhoneでは非公開のDrive動画をViewer内で再生できないため、Google DriveアプリまたはDriveのWeb画面で再生してください。";
  } else {
    els.videoFrame.src = `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
    els.videoPlaybackNotice.textContent = "動画が表示されない場合は「Google Driveで開く」から再生してください。";
  }
  const inline = isDesktopLayout();
  if (inline) showVideoInWorkspace(article);
  els.nextVideoButton.hidden = !inline || !findNextVideoArticle(article);
  els.videoViewerBackdrop.hidden = inline;
  els.videoViewer.hidden = false;
  syncChromeState();
}

// PC では重ねて出さず、一覧を畳んだ作業欄に埋め込む。スマホ・タブレットは今の重ねる表示のまま
function showVideoInWorkspace(article) {
  state.selectedId = article.articleId;
  exitViewerFullscreen();
  document.body.classList.remove("slides-viewer-open");
  if (!els.readerViewer.hidden) {
    els.readerViewer.hidden = true;
    clearReaderQueryParam();
  }
  els.slidesViewer.hidden = true;
  els.detailPanel.hidden = true;
  els.emptyWorkspace.hidden = true;
  els.workspacePane.appendChild(els.videoViewer);
  els.videoViewer.classList.add("is-inline");
  els.videoViewer.setAttribute("aria-modal", "false");
}

function isVideoInWorkspace() {
  return !els.videoViewer.hidden && els.videoViewer.classList.contains("is-inline");
}

function hideVideoViewer() {
  els.videoFrame.src = "about:blank";
  els.videoFrameWrap.hidden = false;
  els.videoPlaybackNotice.hidden = true;
  els.videoViewer.hidden = true;
  els.videoViewerBackdrop.hidden = true;
  els.nextVideoButton.hidden = true;
  if (els.videoViewer.classList.contains("is-inline")) {
    els.videoViewer.classList.remove("is-inline");
    els.videoViewer.setAttribute("aria-modal", "true");
    els.videoViewerBackdrop.after(els.videoViewer);
  }
}

function closeVideoViewer() {
  const wasInline = isVideoInWorkspace();
  hideVideoViewer();
  if (wasInline) {
    showDetail(getSelectedArticle(), { keepSheet: true });
    return;
  }
  syncChromeState();
}

function hasPlayableVideo(article) {
  return article.video.status === "completed" && Boolean(article.video.url);
}

function findNextVideoArticle(article) {
  const visible = getFilteredArticles();
  const index = visible.findIndex((item) => item.articleId === article.articleId);
  return visible.slice(index + 1).find(hasPlayableVideo) || null;
}

function openNextArticleVideo() {
  const current = getSelectedArticle();
  const next = current && findNextVideoArticle(current);
  if (next) openVideoViewer(next);
}

function openArtifactUrlPanel(article, artifactType, options = {}) {
  if (!state.isEditor || (state.detailMode !== "edit" && !options.allowViewMode)) return;
  state.operationPanel = {
    type: `${artifactType}-url`,
    articleId: article.articleId,
    value: article[artifactType].url || "",
    submitting: false,
    dirty: false,
    error: "",
    diagnostic: null,
    diagnosticLoading: false,
    returnFocus: document.activeElement
  };
  renderOperationPanel();
  showOperationPanel();
  window.requestAnimationFrame(() => {
    const input = els.detailOperationPanel.querySelector(".operation-url-input");
    input?.focus();
    if (state.operationPanel.value) input?.select();
  });
}

function openStatusDetailPanel(article, artifactType, trigger) {
  if (!hasStatusDetails(article[artifactType].status)) return;
  state.operationPanel = {
    type: `${artifactType}-status`,
    articleId: article.articleId,
    value: "",
    submitting: false,
    dirty: false,
    error: "",
    diagnostic: null,
    diagnosticLoading: state.isEditor,
    returnFocus: trigger || document.activeElement
  };
  showOperationPanel();
  renderOperationPanel();
  window.requestAnimationFrame(() => els.detailOperationPanel.querySelector(".operation-close-button")?.focus());
  if (state.isEditor) loadArtifactDiagnostic(article, artifactType);
}

function showOperationPanel() {
  els.detailPanel.classList.add("has-operation-panel");
  els.detailOperationBackdrop.hidden = false;
  els.detailOperationPanel.hidden = false;
  els.detailOperationPanel.setAttribute("role", "dialog");
  els.detailOperationPanel.setAttribute("aria-modal", "true");
  syncChromeState();
}

async function loadArtifactDiagnostic(article, artifactType) {
  if (!/^[^.#$\[\]\/]+$/.test(article.articleId)) return;
  try {
    const snapshot = await firebase.database().ref(`artifactDiagnostics/${article.articleId}/${artifactType}`).once("value");
    if (state.operationPanel.type !== `${artifactType}-status` || state.operationPanel.articleId !== article.articleId) return;
    state.operationPanel.diagnostic = snapshot.exists() ? snapshot.val() : null;
  } catch (error) {
    state.operationPanel.error = /permission_denied/i.test(String(error && error.message))
      ? "技術情報の閲覧権限がありません"
      : "技術情報を取得できませんでした";
  } finally {
    if (state.operationPanel.type === `${artifactType}-status` && state.operationPanel.articleId === article.articleId) {
      state.operationPanel.diagnosticLoading = false;
      renderOperationPanel();
    }
  }
}

function renderOperationPanel() {
  const article = articles.find((item) => item.articleId === state.operationPanel.articleId);
  const statusArtifactType = getStatusArtifactType();
  if (article && statusArtifactType) {
    renderStatusDetailPanel(article, statusArtifactType);
    return;
  }
  const artifactType = getOperationArtifactType();
  if (!article || !artifactType) {
    closeOperationPanel({ force: true });
    return;
  }
  const artifact = article[artifactType];
  const isUpdate = Boolean(artifact.url);
  const title = `${artifactTitle(artifactType)} URLを${isUpdate ? "編集" : "登録"}`;
  const description = isUpdate ? "現在のURLを差し替えます" : "成果物をこの記事へ紐付けます";
  const placeholder = artifactType === "slides"
    ? "https://docs.google.com/presentation/d/.../edit"
    : artifactType === "video"
      ? "https://drive.google.com/file/d/.../view"
      : "https://notebooklm.google.com/notebook/...";
  els.detailOperationPanel.innerHTML = `
    <form class="operation-panel-form" novalidate>
      <header class="operation-panel-head">
        <button class="operation-close-button" type="button" aria-label="編集を閉じる">
          <span class="mobile-only" aria-hidden="true">‹</span><span class="desktop-only" aria-hidden="true">×</span>
        </button>
        ${createDestinationIconMarkup(artifactIcon(artifactType))}
        <span class="operation-title-copy">
          <strong>${escapeHtml(title)}</strong>
          <small>${escapeHtml(description)}</small>
        </span>
      </header>
      <div class="operation-panel-body">
        <div class="operation-article-summary">
          <strong>対象記事</strong>
          <span>${escapeHtml(article.title)}</span>
        </div>
        <label class="operation-field-label" for="operationUrlInput">${escapeHtml(artifactTitle(artifactType))} URL</label>
        <textarea
          id="operationUrlInput"
          class="operation-url-input"
          rows="2"
          inputmode="url"
          autocomplete="url"
          spellcheck="false"
          placeholder="${escapeHtml(placeholder)}"
          ${state.operationPanel.submitting ? "disabled" : ""}
        >${escapeHtml(state.operationPanel.value)}</textarea>
        <p class="field-error" role="alert" ${state.operationPanel.error ? "" : "hidden"}>${escapeHtml(state.operationPanel.error)}</p>
        <div class="operation-result-preview">
          ${createDestinationIconMarkup(artifactIcon(artifactType))}
          <span><strong>保存後の表示</strong><small>${escapeHtml(artifactTitle(artifactType))} · 利用可能</small></span>
        </div>
      </div>
      <footer class="operation-panel-footer">
        <button class="operation-button is-secondary" type="button" ${state.operationPanel.submitting ? "disabled" : ""}>キャンセル</button>
        <button class="operation-button is-primary" type="submit" ${state.operationPanel.submitting ? "disabled" : ""}>
          ${state.operationPanel.submitting ? "保存中..." : `URLを${isUpdate ? "更新" : "登録"}`}
        </button>
      </footer>
    </form>
  `;
  const form = els.detailOperationPanel.querySelector("form");
  const input = form.querySelector(".operation-url-input");
  input.addEventListener("input", (event) => {
    // textareaなので改行が混じりうる。URLに空白は含まれないため取り除く
    state.operationPanel.value = event.target.value.replace(/\s+/g, "");
    state.operationPanel.dirty = true;
    state.operationPanel.error = "";
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    submitArtifactUrl(article, artifactType, state.operationPanel.value);
  });
  form.querySelector(".operation-close-button").addEventListener("click", () => closeOperationPanel());
  form.querySelector(".is-secondary").addEventListener("click", () => closeOperationPanel());
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submitArtifactUrl(article, artifactType, state.operationPanel.value);
  });
}

function renderStatusDetailPanel(article, artifactType) {
  const artifact = article[artifactType];
  const diagnostic = state.operationPanel.diagnostic;
  const notebookUrl = (window.MULTIMODAL_VIEWER_CONFIG || {}).NOTEBOOKLM_URL || "https://notebooklm.google.com/";
  const showNotebookAction = artifactType === "manga" &&
    (artifact.stage === "deck_generation" || artifact.stage === "url_retrieval");
  // 本文を取得できなかった記事は、本文を貼り付けるテキスト投入へ直接進めるようにする
  const showTextInputAction = isSourceUnavailableArtifact(artifact);
  const technicalMarkup = state.isEditor
    ? `<section class="status-technical">
        <h3>技術情報</h3>
        ${state.operationPanel.diagnosticLoading
          ? "<p>読み込み中...</p>"
          : diagnostic
            ? `<dl class="status-detail-list">
                <div><dt>コード</dt><dd>${escapeHtml(diagnostic.code || "-")}</dd></div>
                ${diagnostic.jobId ? `<div><dt>Job ID</dt><dd>${escapeHtml(diagnostic.jobId)}</dd></div>` : ""}
                ${diagnostic.projectArchiveFileId ? `<div><dt>Archive ID</dt><dd>${escapeHtml(diagnostic.projectArchiveFileId)}</dd></div>` : ""}
                ${diagnostic.manifestFileId ? `<div><dt>Manifest ID</dt><dd>${escapeHtml(diagnostic.manifestFileId)}</dd></div>` : ""}
              </dl><pre>${escapeHtml(diagnostic.detail || "詳細なし")}</pre>`
            : `<p>${escapeHtml(state.operationPanel.error || "技術情報はありません")}</p>`}
      </section>`
    : "";

  els.detailOperationPanel.innerHTML = `
    <div class="operation-panel-form status-detail-panel">
      <header class="operation-panel-head">
        <button class="operation-close-button" type="button" aria-label="処理状況を閉じる">×</button>
        ${createDestinationIconMarkup(artifactIcon(artifactType))}
        <span class="operation-title-copy"><strong>処理状況</strong><small>${escapeHtml(artifactTitle(artifactType))}</small></span>
      </header>
      <div class="operation-panel-body">
        <dl class="status-detail-list">
          <div><dt>成果物</dt><dd>${escapeHtml(artifactTitle(artifactType))}</dd></div>
          <div><dt>状態</dt><dd><span class="artifact-status is-${escapeHtml(artifact.status)}">${escapeHtml(statusLabel(artifact.status))}</span></dd></div>
          <div><dt>工程</dt><dd>${escapeHtml(stageLabel(artifact.stage))}</dd></div>
        </dl>
        <p class="status-guidance">${escapeHtml(artifact.statusMessage || defaultStatusMessage(artifact))}</p>
        ${artifactType === "video" && (artifact.status === "action_required" || artifact.status === "failed")
          ? '<p class="status-guidance">診断コードの原因を解消後、再生成を依頼してください。pending / processingで中断したジョブはサービス再起動時にcheckpointから自動再開します。</p>'
          : ""}
        ${technicalMarkup}
      </div>
      <footer class="operation-panel-footer status-detail-actions">
        <button class="operation-button is-secondary status-close-button" type="button">閉じる</button>
        ${state.isEditor ? `<button class="operation-button is-secondary manual-url-button" type="button">URLを手動登録</button>` : ""}
        ${showNotebookAction ? `<a class="operation-button is-primary" href="${escapeHtml(notebookUrl)}" target="_blank" rel="noopener noreferrer">NotebookLMを開く</a>` : ""}
        ${showTextInputAction ? `<button class="operation-button is-primary text-input-button" type="button">テキストで投入する</button>` : ""}
      </footer>
    </div>`;
  els.detailOperationPanel.querySelector(".operation-close-button").addEventListener("click", () => closeOperationPanel());
  els.detailOperationPanel.querySelector(".status-close-button").addEventListener("click", () => closeOperationPanel());
  els.detailOperationPanel.querySelector(".manual-url-button")?.addEventListener("click", () => {
    closeOperationPanel({ force: true, render: false });
    openArtifactUrlPanel(article, artifactType, { allowViewMode: true });
  });
  els.detailOperationPanel.querySelector(".text-input-button")?.addEventListener("click", () => {
    closeOperationPanel({ force: true, render: false });
    openGenerationPanel({ mode: "text", title: article.title });
  });
}

// automation側(shared/sourceErrors.ts の SOURCE_UNAVAILABLE_PREFIX)と同じ書き出しで判定する
const SOURCE_UNAVAILABLE_PREFIX = "本文が取れていません";

function isSourceUnavailableArtifact(artifact) {
  return artifact.status === "action_required" &&
    String(artifact.statusMessage || "").startsWith(SOURCE_UNAVAILABLE_PREFIX);
}

function getStatusArtifactType() {
  if (state.operationPanel.type === "slides-status") return "slides";
  if (state.operationPanel.type === "manga-status") return "manga";
  if (state.operationPanel.type === "video-status") return "video";
  return null;
}

function stageLabel(stage) {
  const labels = {
    preparing: "準備中",
    drive_registration: "1/4 Google Drive登録",
    source_registration: "2/4 NotebookLMソース登録",
    deck_generation: "3/4 スライドデック生成",
    url_retrieval: "4/4 URL取得",
    slides_generation: "Google Slides生成",
    video_queued: "動画キュー待機",
    video_planning: "動画構成生成",
    video_tts: "音声生成",
    video_captioning: "字幕生成",
    video_transcribing: "字幕生成",
    video_rendering: "動画レンダリング",
    video_uploading: "Google Drive登録"
  };
  return labels[stage] || "工程情報なし";
}

function defaultStatusMessage(artifact) {
  if (artifact.status === "processing") return "自動処理を実行しています";
  if (artifact.status === "action_required") return "手動での確認が必要です";
  if (artifact.status === "failed") return "自動処理を継続できませんでした";
  return "";
}

function getOperationArtifactType() {
  if (state.operationPanel.type === "slides-url") return "slides";
  if (state.operationPanel.type === "manga-url") return "manga";
  if (state.operationPanel.type === "video-url") return "video";
  return null;
}

function closeOperationPanel(options = {}) {
  if (state.operationPanel.submitting && !options.force) return false;
  if (state.operationPanel.dirty && !options.force && !window.confirm("入力内容を破棄して閉じますか？")) return false;
  const returnFocus = state.operationPanel.returnFocus;
  state.operationPanel = {
    type: null,
    articleId: null,
    value: "",
    submitting: false,
    dirty: false,
    error: "",
    diagnostic: null,
    diagnosticLoading: false,
    returnFocus: null
  };
  els.detailPanel.classList.remove("has-operation-panel");
  els.detailOperationBackdrop.hidden = true;
  els.detailOperationPanel.hidden = true;
  els.detailOperationPanel.removeAttribute("role");
  els.detailOperationPanel.removeAttribute("aria-modal");
  els.detailOperationPanel.innerHTML = "";
  syncChromeState();
  if (options.render !== false) (returnFocus?.isConnected ? returnFocus : els.editModeToggle).focus();
  return true;
}

function resetDetailEditing() {
  state.detailMode = "view";
  if (els.editModeToggle) els.editModeToggle.checked = false;
  closeOperationPanel({ force: true, render: false });
}

async function submitArtifactUrl(article, artifactType, value) {
  if (state.operationPanel.submitting) return;
  const validation = artifactType === "slides"
    ? validateGoogleSlidesUrl(value)
    : artifactType === "video"
      ? validateGoogleDriveVideoUrl(value)
      : validateNotebookLmUrl(value);
  if (validation.error) {
    state.operationPanel.error = validation.error;
    renderOperationPanel();
    window.requestAnimationFrame(() => els.detailOperationPanel.querySelector(".operation-url-input")?.focus());
    return;
  }
  const artifact = article[artifactType];
  const isUpdate = Boolean(artifact.url);
  if (artifact.url === validation.url) {
    closeOperationPanel({ force: true });
    return;
  }
  if (isUpdate && !window.confirm(`${artifactTitle(artifactType)} URLを更新しますか？`)) {
    return;
  }
  if (!/^[^.#$\[\]\/]+$/.test(article.articleId)) {
    state.operationPanel.error = "記事IDが不正なため更新できません";
    renderOperationPanel();
    return;
  }

  state.operationPanel.submitting = true;
  state.operationPanel.error = "";
  renderOperationPanel();
  const now = new Date().toISOString();
  const artifactValue = {
    status: "completed",
    url: validation.url,
    ...(artifactType === "video" ? { fileId: validation.fileId } : {}),
    origin: "manual",
    locked: true,
    updatedAt: now
  };
  try {
    await firebase.database().ref().update({
      [`articles/${article.articleId}/${artifactType}`]: artifactValue,
      [`articles/${article.articleId}/updatedAt`]: now
    });
    article[artifactType] = normalizeArtifact(artifactValue);
    article.updatedAt = now;
    closeOperationPanel({ force: true, render: false });
    renderList();
    renderDetailContent(article);
    showSaveStatus(`${artifactTitle(artifactType)} URLを${isUpdate ? "更新" : "登録"}しました`);
  } catch (error) {
    state.operationPanel.submitting = false;
    state.operationPanel.error = /permission_denied/i.test(String(error && error.message))
      ? "更新権限がありません"
      : "通信に失敗しました。もう一度お試しください";
    renderOperationPanel();
  }
}

function showSaveStatus(message, options = {}) {
  if (!els.saveStatus) return;
  window.clearTimeout(state.saveStatusTimer);
  els.saveStatus.replaceChildren();
  const messageNode = document.createElement("span");
  messageNode.textContent = message;
  els.saveStatus.appendChild(messageNode);
  if (options.actionLabel && typeof options.action === "function") {
    const actionButton = document.createElement("button");
    actionButton.type = "button";
    actionButton.className = "save-status-action";
    actionButton.textContent = options.actionLabel;
    actionButton.addEventListener("click", () => {
      actionButton.disabled = true;
      options.action();
    }, { once: true });
    els.saveStatus.appendChild(actionButton);
  }
  els.saveStatus.hidden = false;
  state.saveStatusTimer = window.setTimeout(() => {
    els.saveStatus.hidden = true;
  }, options.duration || 3000);
}

function openSearchBar() {
  if (!isListSearchAvailable()) return;
  state.isSearchOpen = true;
  syncChromeState();
  window.requestAnimationFrame(() => els.searchInput.focus());
}

function closeSearchBar(options = {}) {
  state.isSearchOpen = false;
  syncChromeState();
  if (!options.keepQuery) return;
  els.searchInput.value = state.query;
}

function clearSearchQuery() {
  state.query = "";
  els.searchInput.value = "";
  els.listSearchInput.value = "";
  renderList();
  if (state.isSearchOpen) {
    window.requestAnimationFrame(() => els.searchInput.focus());
  }
}

function isDetailContextOpen() {
  return Boolean(
    !els.detailPanel.hidden &&
    (isTabletLayout() || els.workspacePane.classList.contains("has-mobile-detail"))
  );
}

// 768px 以上は詳細が常に開いているので、詳細の有無では検索を止めない
function isListSearchAvailable() {
  return !state.generationPanel.open && els.slidesViewer.hidden && els.readerViewer.hidden && els.videoViewer.hidden &&
    (isTabletLayout() || !isDetailContextOpen());
}

const GENERATION_TEXT_MAX_LENGTH = 100000;
const GENERATION_REQUEST_WATCH_TIMEOUT_MS = 30 * 60 * 1000;

function setGenerationMode(mode) {
  state.generationPanel.mode = mode === "text" ? "text" : "url";
  const isText = state.generationPanel.mode === "text";
  els.generationModeSegments.forEach((segment) => {
    const active = segment.dataset.generationMode === state.generationPanel.mode;
    segment.classList.toggle("is-active", active);
    segment.setAttribute("aria-selected", active ? "true" : "false");
  });
  els.generationUrlField.hidden = isText;
  els.generationTextFields.hidden = !isText;

  syncGenerationSubmitting();
  setGenerationMessage("");
}

function updateGenerationTextCount() {
  const length = els.generationTextInput.value.length;
  els.generationTextCount.textContent = `${length.toLocaleString("ja-JP")} / 100,000字`;
  els.generationTextCount.classList.toggle("is-error", length > GENERATION_TEXT_MAX_LENGTH);
}

function validateTextGenerationPayload() {
  const text = els.generationTextInput.value.replace(/\r\n/g, "\n").trim();
  if (!text) return { error: "本文テキストを貼り付けてください" };
  if (text.length > GENERATION_TEXT_MAX_LENGTH) return { error: "本文は100,000字以内にしてください" };
  const slides = els.generationSlidesToggle.checked;
  const manga = els.generationMangaToggle.checked;
  const video = els.generationVideoToggle.checked;
  if (!slides && !manga && !video) return { error: "生成対象を選択してください" };
  const title = els.generationTitleInput.value.trim();
  const audience = els.generationAudienceInput.value.trim();
  const focus = els.generationFocusInput.value.trim();
  return {
    payload: {
      kind: "text",
      text,
      slides,
      manga,
      video,
      ...(title ? { title } : {}),
      ...(audience ? { audience } : {}),
      ...(focus ? { focus } : {}),
      ...(manga
        ? {
            mangaOptions: {
              artStyle: els.generationMangaArtStyleSelect.value,
              treatment: els.generationMangaTreatmentSelect.value,
              ...(els.generationMangaGenreSelect.value ? { genre: els.generationMangaGenreSelect.value } : {})
            }
          }
        : {})
    }
  };
}

async function submitTextGenerationRequest() {
  const result = validateTextGenerationPayload();
  if (result.error) {
    setGenerationMessage(result.error, true);
    return;
  }
  await submitQueuedGenerationRequest(result.payload, "テキストの生成依頼を登録しました");
}

// テキスト投入・URL投入の共通処理: 依頼キュー(/generationRequests)に書き、処理状況を見守る
async function submitQueuedGenerationRequest(payload, acceptedMessage) {
  const user = firebase.auth().currentUser;
  if (!user) {
    setGenerationMessage("サインインが必要です", true);
    return;
  }
  const result = { payload };
  state.generationPanel.submitting = true;
  setGenerationMessage("");
  syncGenerationSubmitting();
  try {
    const ref = firebase.database().ref("/generationRequests").push();
    await ref.set({
      ownerUid: user.uid,
      ...result.payload,
      status: "queued",
      createdAt: new Date().toISOString(),
      trigger: { provider: "web" }
    });
    watchGenerationRequestStatus(ref, payload.kind);
    closeGenerationPanelAfterSubmit();
    showSaveStatus(acceptedMessage);
  } catch (error) {
    state.generationPanel.submitting = false;
    setGenerationMessage(
      /permission_denied/i.test(String(error && error.message))
        ? "生成依頼の権限がありません"
        : "生成依頼の登録に失敗しました。もう一度お試しください",
      true
    );
    syncGenerationSubmitting();
  }
}

function watchGenerationRequestStatus(ref, kind = "text") {
  let settled = false;
  let timer = null;
  let ingestShown = false;
  const handler = (snapshot) => {
    const value = snapshot.val();
    if (!value || settled) return;
    if (value.status === "done") {
      settle();
      showSaveStatus(kind === "url" ? "URLの生成依頼を処理しました" : "テキスト投入のスライド生成が完了しました");
    } else if (value.status === "failed") {
      settle();
      showSaveStatus(value.statusMessage || (kind === "url" ? "URLの生成に失敗しました" : "テキスト投入の生成に失敗しました"));
    } else if (value.ingest && !ingestShown) {
      // 取り込み結果(本文が取れたか)を、生成の完了を待たずに知らせる
      ingestShown = true;
      showSaveStatus(formatIngestMessage(value.ingest));
    }
  };
  const settle = () => {
    settled = true;
    ref.off("value", handler);
    if (timer) window.clearTimeout(timer);
  };
  timer = window.setTimeout(settle, GENERATION_REQUEST_WATCH_TIMEOUT_MS);
  ref.on("value", handler);
}

function formatIngestMessage(ingest) {
  const chars = Number(ingest && ingest.chars) || 0;
  const count = chars ? `・${chars.toLocaleString("ja-JP")}文字` : "";
  return ingest && ingest.verdict === "partial"
    ? `本文の一部のみ取得できました（一部${count}）。生成を続けます`
    : `本文を取得しました（全文${count}）`;
}

function openGenerationPanel(options = {}) {
  if (!els.slidesViewer.hidden) return;
  closeSearchBar({ keepQuery: true });
  const article = isDetailContextOpen() ? getSelectedArticle() : null;
  state.generationPanel = {
    open: true,
    submitting: false,
    error: "",
    sourceContext: article ? "detail" : "list",
    mode: "url"
  };
  // テキスト投入記事の canonical(text:...) は有効なURLでないためURL欄に入れない
  const articleUrl = article && article.source.kind !== "text"
    ? article.canonicalUrl || article.originalUrl || ""
    : "";
  els.generationUrlInput.value = options.sourceUrl || articleUrl;
  els.generationTitleInput.value = String(options.title || "").slice(0, 200);
  els.generationTextInput.value = "";
  updateGenerationTextCount();
  setGenerationMode(options.mode === "text" ? "text" : "url");
  els.generationSlidesToggle.checked = false;
  els.generationAudienceInput.value = "";
  els.generationFocusInput.value = "";
  els.generationMangaToggle.checked = false;
  els.generationVideoToggle.checked = false;
  els.generationMangaArtStyleSelect.value = "F";
  els.generationMangaTreatmentSelect.value = "B";
  els.generationMangaGenreSelect.value = "";
  syncGenerationTargetFields();
  setGenerationMessage("");
  syncGenerationSubmitting();
  syncChromeState();
  window.requestAnimationFrame(() =>
    (state.generationPanel.mode === "text" ? els.generationTextInput : els.generationUrlInput).focus()
  );
}

function closeGenerationPanel() {
  if (state.generationPanel.submitting) return;
  state.generationPanel.open = false;
  state.generationPanel.error = "";
  setGenerationMessage("");
  syncChromeState();
}

function validateGenerationPayload() {
  const sourceUrl = els.generationUrlInput.value.trim();
  if (!sourceUrl) return { error: "ソースURLを入力してください" };
  if (sourceUrl.length > 2048) return { error: "URLは2,048文字以内で入力してください" };
  try {
    const parsed = new URL(sourceUrl);
    if (!/^https?:$/.test(parsed.protocol)) {
      return { error: "URLは http:// または https:// で入力してください" };
    }
  } catch {
    return { error: "URLの形式を確認してください" };
  }

  const slides = els.generationSlidesToggle.checked;
  const manga = els.generationMangaToggle.checked;
  const video = els.generationVideoToggle.checked;
  if (!slides && !manga && !video) return { error: "生成対象を選択してください" };

  const audience = els.generationAudienceInput.value.trim();
  const focus = els.generationFocusInput.value.trim();
  return {
    // 依頼キュー(/generationRequests)へ書く形。テキスト投入と同じ項目名に揃えている
    queuePayload: {
      kind: "url",
      urls: [sourceUrl],
      slides,
      manga,
      video,
      ...(audience ? { audience } : {}),
      ...(focus ? { focus } : {}),
      ...(manga
        ? {
            mangaOptions: {
              artStyle: els.generationMangaArtStyleSelect.value,
              treatment: els.generationMangaTreatmentSelect.value,
              ...(els.generationMangaGenreSelect.value ? { genre: els.generationMangaGenreSelect.value } : {})
            }
          }
        : {})
    }
  };
}

async function submitGenerationRequest(event) {
  event.preventDefault();
  if (state.generationPanel.submitting) return;
  if (state.generationPanel.mode === "text") {
    await submitTextGenerationRequest();
    return;
  }
  const result = validateGenerationPayload();
  if (result.error) {
    setGenerationMessage(result.error, true);
    return;
  }
  // URL投入もテキスト投入と同じ依頼キュー(/generationRequests)へ書く
  await submitQueuedGenerationRequest(result.queuePayload, "URLの生成依頼を登録しました");
}

function closeGenerationPanelAfterSubmit() {
  state.generationPanel.open = false;
  state.generationPanel.submitting = false;
  state.generationPanel.error = "";
  syncGenerationSubmitting();
  syncChromeState();
}

function setGenerationMessage(message, isError = false) {
  els.generationMessage.textContent = message || "";
  els.generationMessage.classList.toggle("is-error", Boolean(isError));
}

function syncGenerationTargetFields() {
  els.generationMangaFields.hidden = !els.generationMangaToggle.checked;
}

function syncGenerationSubmitting() {
  const submitting = state.generationPanel.submitting;
  [
    els.generationUrlInput,
    els.generationTitleInput,
    els.generationTextInput,
    els.generationAudienceInput,
    els.generationFocusInput,
    els.generationMangaToggle,
    els.generationVideoToggle,
    els.generationMangaArtStyleSelect,
    els.generationMangaTreatmentSelect,
    els.generationMangaGenreSelect,
    els.generationSubmitButton,
    ...els.generationModeSegments
  ].forEach((node) => {
    if (node) node.disabled = submitting;
  });
  els.generationSlidesToggle.disabled = submitting;
  els.generationSubmitButton.textContent = submitting ? "送信中..." : "生成を依頼";
}

// 768px 以上は検索バーを一覧の列の下に置き、右の詳細の操作ボタンを覆わない
function alignSearchBarToList() {
  const bar = els.bottomSearchBar;
  const pane = document.querySelector(".library-pane");
  if (bar.hidden || !pane || !isTabletLayout()) {
    bar.style.left = "";
    bar.style.width = "";
    return;
  }
  const rect = pane.getBoundingClientRect();
  bar.style.left = `${Math.max(0, rect.left)}px`;
  bar.style.width = `${rect.width}px`;
}

function syncChromeState() {
  const slidesOpen = !els.slidesViewer.hidden;
  const readerOpen = !els.readerViewer.hidden;
  const videoOpen = !els.videoViewer.hidden;
  const detailOpen = isDetailContextOpen();
  const generationOpen = state.generationPanel.open;
  const searchAvailable = isListSearchAvailable();
  const searchBarOpen = state.isSearchOpen && searchAvailable;
  // 検索バー・URL編集などのモーダル中は＋の意味が競合するため隠す
  const showGenerationFab = !slidesOpen && !videoOpen && !generationOpen && !readerOpen &&
    !searchBarOpen && els.detailOperationPanel.hidden && !state.settingsOpen;
  const showSearchFab = searchAvailable && !state.isSearchOpen;

  els.floatingActions.hidden = !showGenerationFab && !showSearchFab;
  els.generationFab.hidden = !showGenerationFab;
  els.searchFab.hidden = !showSearchFab;
  els.bottomSearchBar.hidden = !state.isSearchOpen || !searchAvailable;
  alignSearchBarToList();
  els.generationPanel.hidden = !generationOpen;
  els.generationBackdrop.hidden = !generationOpen;
  document.body.classList.toggle("search-bar-open", state.isSearchOpen && searchAvailable);
  document.body.classList.toggle("generation-panel-open", generationOpen);
  document.body.classList.toggle("detail-context-open", detailOpen);
  syncViewerHeader();
}

function openSlidesViewer(article) {
  closeSearchBar({ keepQuery: true });
  closeGenerationPanel();
  const presentationId = extractPresentationId(article.slides.url);
  state.currentPresentationId = presentationId;
  state.viewerPages = createViewerPlaceholders(article, presentationId);
  state.currentSlideIndex = 0;
  state.pageCount = state.viewerPages.length;
  state.pageWindowRequests = {};
  els.detailPanel.hidden = true;
  els.emptyWorkspace.hidden = true;
  els.readerViewer.hidden = true;
  els.slidesViewer.hidden = false;
  els.workspacePane.classList.add("has-mobile-detail");
  document.body.classList.add("sheet-open", "slides-viewer-open");
  els.sheetBackdrop.hidden = true;
  els.slidesTitle.textContent = article.title;
  els.openSlidesExternal.href = article.slides.url;
  renderThumbnails();
  setSlideIndex(0);
  loadSlidePageWindow(0, getInitialPageCount());
  updateViewerViewportHeight();
  applyAutoImmersiveMode();
  syncChromeState();
}

function createViewerPlaceholders(article, presentationId) {
  const previewUrl = presentationId ? createSlidesPreviewUrl(presentationId) : "";
  return Array.from({ length: 1 }, (_, index) => ({
    pageNumber: index + 1,
    title: article.title,
    subtitle: presentationId ? `presentationId: ${presentationId}` : "Google Slides URL",
    speakerNote: presentationId
      ? "ページ画像とspeaker notesを読み込んでいます。"
      : "Google Slides URL から presentationId を抽出できませんでした。外部で開く操作を使ってください。",
    hasSpeakerNote: false,
    imageUrl: "",
    previewUrl,
    isLoaded: false,
    isLoading: Boolean(presentationId)
  }));
}

function setSlideIndex(nextIndex) {
  if (!state.viewerPages.length) return;
  const max = state.viewerPages.length - 1;
  state.currentSlideIndex = Math.max(0, Math.min(max, nextIndex));
  loadSlidePageWindow(state.currentSlideIndex, getInitialPageCount());
  renderSlidesViewer();
}

function renderSlidesViewer() {
  if (!state.viewerPages.length) return;
  const page = state.viewerPages[state.currentSlideIndex];
  if (page.imageUrl) {
    els.slideFrame.innerHTML = `<img class="slide-image" src="${escapeHtml(page.imageUrl)}" alt="${escapeHtml(page.title)} page ${page.pageNumber}">`;
  } else if (page.isLoading) {
    els.slideFrame.innerHTML = `
      <div class="viewer-message">
        <strong>ページを読み込んでいます</strong>
        <span>Google Slides APIからスライド画像とspeaker notesを取得しています。</span>
      </div>
    `;
  } else if (page.previewUrl) {
    els.slideFrame.innerHTML = `<iframe class="slides-embed" src="${escapeHtml(page.previewUrl)}" title="${escapeHtml(page.title)}" allowfullscreen></iframe>`;
  } else {
    els.slideFrame.innerHTML = `
      <div class="slide-card-preview">
        <strong>${escapeHtml(page.title)}</strong>
        <span>${escapeHtml(page.subtitle)}</span>
        <span>Page ${page.pageNumber}</span>
      </div>
    `;
  }

  const total = state.pageCount || state.viewerPages.length;
  els.slideCounter.textContent = `Page ${page.pageNumber} / ${total}`;
  els.speakerNoteContent.textContent = getSpeakerNoteText(page);
  els.prevSlideButton.disabled = state.currentSlideIndex === 0;
  els.nextSlideButton.disabled = state.currentSlideIndex >= total - 1;
  renderThumbnails();
}

function renderThumbnails() {
  els.thumbnailStrip.innerHTML = "";
  state.viewerPages.forEach((page, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `thumbnail-button${index === state.currentSlideIndex ? " is-active" : ""}`;
    button.innerHTML = page.imageUrl
      ? `<img src="${escapeHtml(page.imageUrl)}" alt="Page ${page.pageNumber}">`
      : `<span>Page ${page.pageNumber}</span>`;
    button.setAttribute("aria-label", `Page ${page.pageNumber}`);
    button.addEventListener("click", () => setSlideIndex(index));
    els.thumbnailStrip.appendChild(button);
  });
}

function loadSlidePageWindow(startIndex, count) {
  if (!state.currentPresentationId || !apiClient.hasApiUrl()) return;
  const safeStart = Math.max(0, startIndex);
  const requestKey = `${state.currentPresentationId}:${safeStart}:${count}`;
  if (state.pageWindowRequests[requestKey]) return;
  const alreadyLoaded = state.viewerPages
    .slice(safeStart, safeStart + count)
    .every((page) => page && page.isLoaded);
  if (alreadyLoaded) return;

  markPagesLoading(safeStart, count);
  state.pageWindowRequests[requestKey] = true;
  apiClient.post("getPageWindow", {
    presentationId: state.currentPresentationId,
    startIndex: safeStart,
    count
  })
    .then((result) => {
      delete state.pageWindowRequests[requestKey];
      mergeSlidePageWindow(result);
      renderSlidesViewer();
    })
    .catch(() => {
      delete state.pageWindowRequests[requestKey];
      markPagesLoadFailed(safeStart, count);
      renderSlidesViewer();
    });
}

function mergeSlidePageWindow(result) {
  if (!result || !Array.isArray(result.pages)) return;
  state.pageCount = Number(result.pageCount || state.pageCount || result.pages.length || 0);
  ensureViewerPageCount(state.pageCount);

  result.pages.forEach((incoming, offset) => {
    const index = Number(result.startIndex || 0) + offset;
    state.viewerPages[index] = {
      ...state.viewerPages[index],
      ...incoming,
      isLoaded: true,
      isLoading: false,
      previewUrl: ""
    };
  });
}

function ensureViewerPageCount(count) {
  const total = Math.max(1, Number(count || 0));
  const article = getSelectedArticle();
  while (state.viewerPages.length < total) {
    const index = state.viewerPages.length;
    state.viewerPages.push({
      pageNumber: index + 1,
      title: article.title,
      subtitle: state.currentPresentationId ? `presentationId: ${state.currentPresentationId}` : "Google Slides URL",
      speakerNote: "ページ読み込み後に表示します。",
      hasSpeakerNote: false,
      imageUrl: "",
      previewUrl: "",
      isLoaded: false,
      isLoading: false
    });
  }
}

function markPagesLoading(startIndex, count) {
  ensureViewerPageCount(Math.max(state.viewerPages.length, startIndex + count));
  for (let index = startIndex; index < startIndex + count; index += 1) {
    if (state.viewerPages[index] && !state.viewerPages[index].isLoaded) {
      state.viewerPages[index].isLoading = true;
    }
  }
}

function markPagesLoadFailed(startIndex, count) {
  for (let index = startIndex; index < startIndex + count; index += 1) {
    if (state.viewerPages[index] && !state.viewerPages[index].isLoaded) {
      state.viewerPages[index].isLoading = false;
      state.viewerPages[index].speakerNote = "ページを読み込めなかったため、speaker notesを表示できません。";
    }
  }
}

// ノートを隠すボタンは 1024px 以上だけ表示する(styles.css)
function toggleSlideNotes(hidden = !document.body.classList.contains("slides-notes-hidden")) {
  document.body.classList.toggle("slides-notes-hidden", hidden);
  els.notesToggleButton.textContent = hidden ? "ノートを出す" : "ノートを隠す";
  els.notesToggleButton.setAttribute("aria-pressed", hidden ? "true" : "false");
}

function getSpeakerNoteText(page) {
  if (!page) return "";
  if (page.hasSpeakerNote) return page.speakerNote || "";
  if (page.isLoading) return "ページ読み込み後に表示します。";
  return page.speakerNote || "このページにはspeaker notesがありません。";
}

function getInitialPageCount() {
  const config = apiClient.getConfig();
  return Math.max(1, Number(config.INITIAL_PAGE_COUNT || 3));
}

function parseApiResponse(response) {
  if (!response.ok) {
    throw new Error(`API request failed: HTTP ${response.status}`);
  }
  return response.json().then((result) => {
    if (!result || !result.ok) {
      const message = result && result.error && result.error.message
        ? result.error.message
        : "API request failed.";
      const error = new Error(message);
      if (result && result.error && result.error.code) {
        error.code = result.error.code;
      }
      throw error;
    }
    return result.data;
  });
}

function closeMobileWorkspace() {
  resetDetailEditing();
  els.readerViewer.hidden = true;
  els.workspacePane.classList.remove("has-mobile-detail");
  document.body.classList.remove("sheet-open", "slides-viewer-open");
  els.sheetBackdrop.hidden = true;
  exitViewerFullscreen();
  syncChromeState();
}

function returnFromSlidesViewer() {
  exitViewerFullscreen();
  showDetail(getSelectedArticle(), { keepSheet: true });
  syncChromeState();
}

function toggleViewerFullscreen() {
  if (getFullscreenElement() || isViewerImmersive()) {
    state.isAutoImmersive = false;
    exitViewerFullscreen();
    return;
  }

  state.fullscreenRequestId += 1;
  const requestId = state.fullscreenRequestId;
  enterViewerImmersive({ auto: false, wakeControls: true });

  const requestFullscreen = els.slidesViewer.requestFullscreen ||
    els.slidesViewer.webkitRequestFullscreen ||
    els.slidesViewer.webkitRequestFullScreen ||
    els.slidesViewer.msRequestFullscreen;

  if (!requestFullscreen) {
    markFullscreenUnavailable();
    return;
  }

  try {
    const result = requestFullscreen.call(els.slidesViewer, { navigationUI: "hide" });
    if (result && result.catch) {
      result
        .then(() => {
          if (requestId !== state.fullscreenRequestId) return;
          document.body.classList.add("viewer-native-fullscreen");
          document.body.classList.remove("viewer-fullscreen-unavailable");
          syncFullscreenButton();
        })
        .catch(markFullscreenUnavailable);
    } else {
      window.setTimeout(() => {
        if (requestId !== state.fullscreenRequestId) return;
        if (getFullscreenElement()) {
          document.body.classList.add("viewer-native-fullscreen");
          document.body.classList.remove("viewer-fullscreen-unavailable");
        } else {
          markFullscreenUnavailable();
        }
        syncFullscreenButton();
      }, 350);
    }
  } catch {
    markFullscreenUnavailable();
  }
}

function enterViewerImmersive(options = {}) {
  state.isAutoImmersive = Boolean(options.auto);
  document.body.classList.add("viewer-immersive");
  document.body.classList.remove("viewer-fullscreen-unavailable");
  updateViewerViewportHeight();
  syncFullscreenButton();
  if (options.wakeControls) {
    wakeViewerControls();
  } else {
    document.body.classList.add("viewer-controls-idle");
  }
}

function exitViewerFullscreen() {
  state.fullscreenRequestId += 1;
  state.isAutoImmersive = false;
  clearViewerControlsTimer();
  document.body.classList.remove(
    "viewer-immersive",
    "viewer-native-fullscreen",
    "viewer-fullscreen-unavailable",
    "viewer-controls-idle"
  );

  const fullscreenElement = getFullscreenElement();
  const exitFullscreen = document.exitFullscreen ||
    document.webkitExitFullscreen ||
    document.webkitCancelFullScreen ||
    document.msExitFullscreen;
  if (fullscreenElement && exitFullscreen) {
    try {
      const result = exitFullscreen.call(document);
      if (result && result.catch) result.catch(() => {});
    } catch {}
  }
  syncFullscreenButton();
}

function handleFullscreenChange() {
  const isNativeFullscreen = Boolean(getFullscreenElement());
  document.body.classList.toggle("viewer-native-fullscreen", isNativeFullscreen);
  if (isViewerImmersive() && isNativeFullscreen) {
    document.body.classList.remove("viewer-fullscreen-unavailable");
  }
  updateViewerViewportHeight();
  syncFullscreenButton();
}

function handleFullscreenError() {
  markFullscreenUnavailable();
}

function markFullscreenUnavailable() {
  document.body.classList.add("viewer-fullscreen-unavailable");
  document.body.classList.remove("viewer-native-fullscreen");
  syncFullscreenButton();
}

function handleViewportChange() {
  if (isVideoInWorkspace() && !isDesktopLayout()) closeVideoViewer();
  updateViewerViewportHeight();
  applyAutoImmersiveMode();
  if (document.body.classList.contains("sheet-open")) {
    els.sheetBackdrop.hidden = isTabletLayout() || !els.slidesViewer.hidden;
  }
  syncChromeState();
}

function applyAutoImmersiveMode() {
  if (shouldAutoEnterImmersive()) {
    if (!isViewerImmersive()) {
      enterViewerImmersive({ auto: true, wakeControls: false });
    }
    return;
  }

  if (state.isAutoImmersive && isViewerImmersive()) {
    exitViewerFullscreen();
  }
}

function shouldAutoEnterImmersive() {
  return Boolean(
    !els.slidesViewer.hidden &&
    isCoarsePointer() &&
    isLandscapeViewport() &&
    isMobileViewport()
  );
}

function updateViewerViewportHeight() {
  const height = window.visualViewport && window.visualViewport.height
    ? window.visualViewport.height
    : window.innerHeight;
  document.documentElement.style.setProperty("--viewer-height", `${Math.max(1, Math.round(height))}px`);
}

function getFullscreenElement() {
  return document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.webkitFullScreenElement ||
    document.msFullscreenElement ||
    null;
}

function isViewerImmersive() {
  return document.body.classList.contains("viewer-immersive");
}

function isLandscapeViewport() {
  const width = window.visualViewport && window.visualViewport.width
    ? window.visualViewport.width
    : window.innerWidth;
  const height = window.visualViewport && window.visualViewport.height
    ? window.visualViewport.height
    : window.innerHeight;
  return width > height;
}

function isMobileViewport() {
  return window.matchMedia("(max-width: 767px)").matches;
}

function isCoarsePointer() {
  return window.matchMedia("(hover: none) and (pointer: coarse)").matches;
}

function syncFullscreenButton() {
  const active = isViewerImmersive() || Boolean(getFullscreenElement());
  els.fullscreenButton.textContent = active ? "解除" : "全画面";
  els.fullscreenButton.setAttribute("aria-pressed", active ? "true" : "false");
}

function wakeViewerControls() {
  if (!isViewerImmersive()) return;
  document.body.classList.remove("viewer-controls-idle");
  clearViewerControlsTimer();
  state.controlsIdleTimer = window.setTimeout(() => {
    if (isViewerImmersive()) {
      document.body.classList.add("viewer-controls-idle");
    }
  }, 2200);
}

function clearViewerControlsTimer() {
  if (!state.controlsIdleTimer) return;
  window.clearTimeout(state.controlsIdleTimer);
  state.controlsIdleTimer = null;
}

function handleViewerTouchStart(event) {
  if (els.slidesViewer.hidden || !event.changedTouches.length) return;
  state.viewerTouchStartX = event.changedTouches[0].clientX;
  state.viewerTouchStartY = event.changedTouches[0].clientY;
  state.viewerTouchStartTarget = event.target;
}

function handleViewerTouchEnd(event) {
  if (els.slidesViewer.hidden || state.viewerTouchStartX === null || !event.changedTouches.length) return;
  const startTarget = state.viewerTouchStartTarget;
  const dx = event.changedTouches[0].clientX - state.viewerTouchStartX;
  const dy = event.changedTouches[0].clientY - state.viewerTouchStartY;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  state.viewerTouchStartX = null;
  state.viewerTouchStartY = null;
  state.viewerTouchStartTarget = null;

  if (startTarget && startTarget.closest && startTarget.closest("button, a, .thumbnail-strip, .speaker-notes")) {
    wakeViewerControls();
    return;
  }
  if (dy > 40 && absDy > absDx) {
    wakeViewerControls();
    return;
  }
  if (absDx < 40 || absDx < absDy) return;
  if (dx < 0) setSlideIndex(state.currentSlideIndex + 1);
  if (dx > 0) setSlideIndex(state.currentSlideIndex - 1);
}

function configureExternalLink(link, url) {
  link.href = url;
  link.rel = "noopener noreferrer";
  if (shouldOpenIosAppLinkInSameTab(url)) {
    link.removeAttribute("target");
  } else {
    link.target = "_blank";
  }
}

function shouldOpenIosAppLinkInSameTab(url) {
  if (!isIosOrIpadOs()) return false;
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return IOS_APP_LINK_HOSTS.some((allowedHost) =>
      hostname === allowedHost || hostname.endsWith(`.${allowedHost}`)
    );
  } catch {
    return false;
  }
}

function isIosOrIpadOs() {
  const userAgent = navigator.userAgent || "";
  return /iPad|iPhone|iPod/.test(userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isIphoneOrIpod() {
  return /iPhone|iPod/.test(navigator.userAgent || "");
}

function isTabletLayout() {
  return window.matchMedia("(min-width: 768px)").matches;
}

function isDesktopLayout() {
  return window.matchMedia("(min-width: 1024px)").matches;
}

const RAIL_COLLAPSED_KEY = "viewer.railCollapsed";

function setRailCollapsed(collapsed, options = {}) {
  document.body.classList.toggle("rail-collapsed", collapsed);
  els.railToggleButton.setAttribute("aria-expanded", String(!collapsed));
  els.railToggleButton.setAttribute("aria-label", collapsed ? "メニューを開く" : "メニューを閉じる");
  if (options.store === false) return;
  try {
    window.localStorage.setItem(RAIL_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    // 保存できなくても開閉自体は動く
  }
}

function restoreRailCollapsed() {
  let stored = null;
  try {
    stored = window.localStorage.getItem(RAIL_COLLAPSED_KEY);
  } catch {
    stored = null;
  }
  setRailCollapsed(stored === "1", { store: false });
}

function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']"));
}

function isDesktopModalOpen() {
  return state.generationPanel.open || state.settingsOpen || state.isFilterPanelOpen ||
    !els.detailOperationPanel.hidden ||
    Boolean(document.querySelector('[aria-modal="true"]:not([hidden])'));
}

// PC のキーボード操作。処理したら true を返す。入力中・ダイアログ表示中・修飾キー付きは何もしない
function handleDesktopShortcut(event) {
  if (!isDesktopLayout() || event.defaultPrevented || event.isComposing) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (isEditableTarget(event.target) || isDesktopModalOpen()) return false;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const viewerOpen = isViewerContextOpen();
  const slidesOpen = !els.slidesViewer.hidden;
  const article = getSelectedArticle();

  if (key === "/" && !viewerOpen) {
    event.preventDefault();
    els.listSearchInput.focus();
    els.listSearchInput.select();
    return true;
  }
  if ((key === "j" || key === "k") && !viewerOpen) {
    moveSelection(key === "j" ? 1 : -1);
    return true;
  }
  if ((key === "e" || key === "l") && article) {
    const value = key === "e" ? "read" : "later";
    markReadState(article.articleId, readStateOf(article.articleId) === value ? null : value);
    return true;
  }
  if (key === "f" && slidesOpen) {
    toggleViewerFullscreen();
    return true;
  }
  if (key === "n" && slidesOpen) {
    toggleSlideNotes();
    wakeViewerControls();
    return true;
  }
  if (key === " " && !(event.target instanceof Element && event.target.closest("button, a"))) {
    if (window.ArticleAudioPlayer?.togglePlayback()) {
      event.preventDefault();
      return true;
    }
  }
  return false;
}

function moveSelection(step) {
  const visible = getFilteredArticles();
  if (!visible.length) return;
  const index = visible.findIndex((item) => item.articleId === state.selectedId);
  const next = visible[Math.max(0, Math.min(visible.length - 1, index + step))];
  if (!next || next.articleId === state.selectedId) return;
  selectArticle(next.articleId);
  els.articleList.querySelector(`[data-article-id="${CSS.escape(next.articleId)}"]`)
    ?.scrollIntoView({ block: "nearest" });
}

function isViewerContextOpen() {
  return !els.readerViewer.hidden || !els.slidesViewer.hidden || isVideoInWorkspace();
}

// 本文・スライドを開いている間は、PC では一覧を畳んでヘッダーで形式を切り替える(見た目は styles.css)
function syncViewerHeader() {
  const open = isViewerContextOpen();
  document.body.classList.toggle("desktop-viewer-open", open);
  if (!window.ViewerHeader) return;
  const article = open ? getSelectedArticle() : null;
  if (!article) {
    window.ViewerHeader.render(null);
    return;
  }
  const visible = getFilteredArticles();
  const index = visible.findIndex((item) => item.articleId === article.articleId);
  const shelfLabel = els.listTitle.textContent;
  const context = index >= 0 ? `${shelfLabel} ・ ${index + 1} / ${visible.length}` : shelfLabel;
  const isTextSource = ["text", "bundle", "research"].includes(article.source.kind);
  const completed = (type) => article[type].status === "completed" && Boolean(article[type].url);
  const current = !els.readerViewer.hidden ? "reader" : isVideoInWorkspace() ? "video" : "slides";
  const modes = [
    { id: "overview", label: "概要", enabled: true },
    { id: "reader", label: "本文", enabled: isTextSource || state.articleSourceExists[article.articleId] === true },
    { id: "slides", label: "スライド", enabled: completed("slides") },
    { id: "video", label: "動画", enabled: completed("video") },
    { id: "manga", label: "漫画", enabled: completed("manga"), externalUrl: article.manga.url }
  ].map((mode) => ({ ...mode, current: mode.id === current, enabled: mode.enabled || mode.id === current }));
  window.ViewerHeader.render({
    context,
    title: article.title,
    modes,
    isRead: readStateOf(article.articleId) === "read"
  });
}

function returnToOverview() {
  if (isVideoInWorkspace()) closeVideoViewer();
  else if (!els.readerViewer.hidden) closeReaderView();
  else if (!els.slidesViewer.hidden) returnFromSlidesViewer();
}

function switchViewerMode(mode) {
  const article = getSelectedArticle();
  if (!article) return;
  if (mode === "overview") {
    returnToOverview();
    return;
  }
  if (mode === "video") {
    openVideoViewer(article);
    return;
  }
  if (isVideoInWorkspace()) hideVideoViewer();
  if (mode === "reader") {
    exitViewerFullscreen();
    document.body.classList.remove("slides-viewer-open");
    openReaderView(article);
    return;
  }
  if (mode === "slides") {
    clearReaderQueryParam();
    openSlidesViewer(article);
  }
}

function syncListTitle() {
  if (!window.ShelfNav) return;
  const current = window.ShelfNav.current();
  const shelf = window.ShelfNav.shelves().find((item) => item.id === current);
  els.listTitle.textContent = shelf ? shelf.label : "";
}

function sourceChip(kind) {
  return `<span class="chip is-${escapeHtml(kind)}">${sourceLabel(kind)}</span>`;
}

// 媒体名は省略しない。完了は記号だけに圧縮し、判断が要る状態だけ語を出す
function statusChip(label, status) {
  const tokens = {
    completed: '<span class="status-mark">✓</span>',
    processing: '<span class="status-dot" aria-hidden="true"></span><span class="status-word">生成中</span>',
    action_required: '<span class="status-mark">!</span><span class="status-word">要対応</span>',
    failed: '<span class="status-mark">×</span><span class="status-word">失敗</span>',
    pending: '<span class="status-word">未着手</span>'
  };
  const token = tokens[status] || `<span class="status-word">${escapeHtml(statusLabel(status))}</span>`;
  return `<span class="status-chip is-${escapeHtml(status)}"><strong>${escapeHtml(label)}</strong>${token}</span>`;
}

// 束の作成状況。作成中は「いま何をしているか」まで出す(完了後は記号だけ)
// 束・深掘りレポート(他の記事から作ったもの)。スライド・漫画は作ったときだけ出す
function isGeneratedKind(article) {
  return article.source.kind === "bundle" || article.source.kind === "research";
}

function bundleStatusChip(article) {
  const isResearch = article.source.kind === "research";
  if (article.source.kind !== "bundle" && !isResearch) return "";
  const progress = isResearch ? article.researchStatus : article.bundleStatus;
  if (!progress.status) return "";
  const { status, stage } = progress;
  const label = isResearch ? "レポート" : "まとめ";
  if (status === "processing" && stage) {
    return `<span class="status-chip is-processing"><strong>${label}</strong><span class="status-dot" aria-hidden="true"></span><span class="status-word">${escapeHtml(stage)}</span></span>`;
  }
  return statusChip(label, status);
}

// 一覧の日付見出し。無地の連続を切ってスクロール位置を掴みやすくする
function listGroupLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "日付なし";
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000);
  if (days <= 0) return "今日";
  if (days === 1) return "昨日";
  return new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric" }).format(date);
}

function sourceLabel(kind) {
  if (kind === "youtube") return "YouTube";
  if (kind === "web") return "Web";
  if (kind === "text") return "テキスト";
  if (kind === "bundle") return "束";
  if (kind === "research") return "深掘り";
  return kind || "Source";
}

function statusLabel(status) {
  const labels = {
    completed: "完了",
    processing: "生成中",
    action_required: "要対応",
    pending: "未着手",
    failed: "失敗"
  };
  return labels[status] || status || "未設定";
}

function formatDate(value) {
  if (!value) return "更新日時なし";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function getUrlHost(url) {
  if (!url) return "";
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function normalizeHttpUrl(value) {
  if (!value) return "";
  try {
    const parsed = new URL(value);
    return /^https?:$/.test(parsed.protocol) ? parsed.toString() : "";
  } catch {
    return "";
  }
}

function extractPresentationId(url) {
  if (!url) return "";
  const match = url.match(/\/presentation\/d\/([^/]+)/);
  return match ? match[1] : "";
}

function createSlidesPreviewUrl(presentationId) {
  return `https://docs.google.com/presentation/d/${encodeURIComponent(presentationId)}/preview`;
}

function readSharedUrlFromQuery() {
  const value = new URLSearchParams(window.location.search).get("url");
  if (!value || value.length > 2048) return "";
  return normalizeHttpUrl(value);
}

function readReaderArticleIdFromQuery() {
  const value = new URLSearchParams(window.location.search).get("reader");
  if (!value || value.length > 256 || !/^[^.#$\[\]\/]+$/.test(value)) return null;
  return value;
}

function setReaderQueryParam(articleId) {
  if (!articleId || !/^[^.#$\[\]\/]+$/.test(articleId)) return;
  const url = new URL(window.location.href);
  if (url.searchParams.get("reader") === articleId) return;
  url.searchParams.set("reader", articleId);
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}

function clearReaderQueryParam() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("reader")) return;
  url.searchParams.delete("reader");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}

function removeSharedUrlQueryParam() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("url")) return;
  url.searchParams.delete("url");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}

function applySharedUrlIfNeeded() {
  if (!state.sharedUrl.value || state.sharedUrl.consumed) return;
  state.sharedUrl.consumed = true;
  openGenerationPanel({ sourceUrl: state.sharedUrl.value });
  removeSharedUrlQueryParam();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function showAuthGate(message) {
  settleAuthWatchdog();
  closeSettings();
  els.authGate.hidden = false;
  els.signOutButton.hidden = true;
  els.settingsButton.hidden = true;
  els.railSettingsButton.hidden = true;
  if (message) {
    els.authError.textContent = message;
    els.authError.hidden = false;
  }
}

function hideAuthGate() {
  settleAuthWatchdog();
  els.authGate.hidden = true;
  els.authError.hidden = true;
  els.signOutButton.hidden = false;
  els.settingsButton.hidden = false;
  els.railSettingsButton.hidden = false;
}

function openSettings() {
  state.settingsOpen = true;
  els.settingsBackdrop.hidden = false;
  els.settingsPanel.hidden = false;
  document.body.classList.add("settings-open");
  syncChromeState();
  startSessionStatusSubscription();
  window.requestAnimationFrame(() => els.settingsCloseButton.focus());
}

function closeSettings() {
  if (!state.settingsOpen) return;
  state.settingsOpen = false;
  els.settingsBackdrop.hidden = true;
  els.settingsPanel.hidden = true;
  document.body.classList.remove("settings-open");
  syncChromeState();
  stopSessionStatusSubscription();
  (isDesktopLayout() ? els.railSettingsButton : els.settingsButton).focus();
}

function startSessionStatusSubscription() {
  stopSessionStatusSubscription();
  const ref = firebase.database().ref("/sessionStatus");
  const handler = (snapshot) => renderSessionStatusList(snapshot.val() || {});
  const errorHandler = () => {
    els.sessionStatusList.innerHTML = '<p class="session-status-empty">セッション情報を取得できませんでした。</p>';
  };
  state.sessionStatusRef = ref;
  state.sessionStatusHandler = handler;
  ref.on("value", handler, errorHandler);
}

function stopSessionStatusSubscription() {
  if (state.sessionStatusRef && state.sessionStatusHandler) {
    state.sessionStatusRef.off("value", state.sessionStatusHandler);
  }
  state.sessionStatusRef = null;
  state.sessionStatusHandler = null;
}

function renderSessionStatusList(value) {
  const entries = Object.values(value).filter((entry) => entry && entry.domain);
  entries.sort((a, b) => String(a.domain).localeCompare(String(b.domain)));
  els.sessionStatusList.replaceChildren();

  if (!entries.length) {
    els.sessionStatusList.innerHTML = '<p class="session-status-empty">登録済みのセッションはありません。</p>';
    return;
  }

  entries.forEach((entry) => {
    const badge = sessionStatusBadge(entry);
    const row = document.createElement("div");
    row.className = "session-status-row";
    const cookieLine = formatCookieExpiry(entry.cookieExpiresAt);
    row.innerHTML = `
      <div class="session-status-main">
        <span class="session-status-domain">${escapeHtml(entry.domain)}</span>
        <span class="session-status-badge is-${badge.tone}">${escapeHtml(badge.label)}</span>
      </div>
      <div class="session-status-meta">
        <span>取得: ${escapeHtml(entry.capturedAt ? formatDate(entry.capturedAt) : "不明")}</span>
        <span>${escapeHtml(cookieLine)}</span>
      </div>
    `;
    els.sessionStatusList.appendChild(row);
  });
}

function sessionStatusBadge(entry) {
  if (entry.lastResult === "expired") return { tone: "bad", label: "要再取得" };
  if (isCookieExpired(entry.cookieExpiresAt)) return { tone: "bad", label: "期限切れの可能性" };
  if (isCookieExpiringSoon(entry.cookieExpiresAt)) return { tone: "warn", label: "期限が近い" };
  if (entry.lastResult === "ok") return { tone: "good", label: "有効" };
  return { tone: "muted", label: "未確認" };
}

function formatCookieExpiry(cookieExpiresAt) {
  if (!cookieExpiresAt) return "cookie期限: 不明（目安なし）";
  const days = daysUntil(cookieExpiresAt);
  if (days === null) return "cookie期限: 不明（目安なし）";
  if (days < 0) return "cookie期限: 経過";
  return `cookie期限: あと約${days}日（目安）`;
}

function daysUntil(iso) {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return null;
  return Math.floor((time - Date.now()) / 86400000);
}

function isCookieExpired(iso) {
  const days = iso ? daysUntil(iso) : null;
  return days !== null && days < 0;
}

function isCookieExpiringSoon(iso) {
  const days = iso ? daysUntil(iso) : null;
  return days !== null && days >= 0 && days <= 7;
}

function startAuthWatchdog() {
  state.authWatchdogTimer = window.setTimeout(() => {
    if (!state.authSettled) els.authWatchdogPanel.hidden = false;
  }, AUTH_WATCHDOG_TIMEOUT_MS);
}

function settleAuthWatchdog() {
  state.authSettled = true;
  if (state.authWatchdogTimer) {
    window.clearTimeout(state.authWatchdogTimer);
    state.authWatchdogTimer = null;
  }
  els.authWatchdogPanel.hidden = true;
}

function requestAuthRecovery() {
  try {
    window.sessionStorage.setItem(AUTH_RECOVERY_FLAG_KEY, "1");
  } catch {
    // sessionStorage不可時はフラグなし再読み込みにフォールバック
  }
  window.location.reload();
}

function consumeAuthRecoveryFlag() {
  try {
    if (window.sessionStorage.getItem(AUTH_RECOVERY_FLAG_KEY) !== "1") return false;
    window.sessionStorage.removeItem(AUTH_RECOVERY_FLAG_KEY);
    return true;
  } catch {
    return false;
  }
}

function deleteFirebaseIndexedDbs() {
  if (!window.indexedDB) return Promise.resolve();
  const deletions = FIREBASE_INDEXED_DB_NAMES.map((name) => new Promise((resolve) => {
    let request;
    try {
      request = window.indexedDB.deleteDatabase(name);
    } catch {
      resolve();
      return;
    }
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  }));
  // 破損したIndexedDBでは削除要求も返らないことがあるため待ち時間に上限を設ける
  const timeLimit = new Promise((resolve) => window.setTimeout(resolve, 3000));
  return Promise.race([Promise.all(deletions), timeLimit]);
}

function authErrorMessage(error) {
  switch (error && error.code) {
    case "auth/invalid-email":
    case "auth/missing-password":
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "メールアドレスまたはパスワードが正しくありません。";
    case "auth/too-many-requests":
      return "試行回数が多すぎます。しばらくしてから再度お試しください。";
    case "auth/network-request-failed":
      return "ネットワークエラーです。接続を確認してください。";
    default:
      return "ログインに失敗しました。もう一度お試しください。";
  }
}

function setupAuth() {
  const firebaseConfig = (window.MULTIMODAL_VIEWER_CONFIG || {}).FIREBASE_CONFIG;
  if (!window.firebase || !firebaseConfig || /^REPLACE_WITH_/.test(firebaseConfig.apiKey || "")) {
    showAuthGate("Firebase 設定が未完了です。config.js の FIREBASE_CONFIG を設定してください。");
    return;
  }

  firebase.initializeApp(firebaseConfig);
  const auth = firebase.auth();
  auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});

  els.loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    els.authError.hidden = true;
    els.loginButton.disabled = true;
    try {
      await auth.signInWithEmailAndPassword(els.loginEmail.value.trim(), els.loginPassword.value);
      // onAuthStateChanged handles the success path.
    } catch (error) {
      els.authError.textContent = authErrorMessage(error);
      els.authError.hidden = false;
    } finally {
      els.loginButton.disabled = false;
    }
  });

  els.signOutButton.addEventListener("click", () => auth.signOut());

  auth.onAuthStateChanged(async (user) => {
    if (user) {
      hideAuthGate();
      els.loginPassword.value = "";
      startEditorAccessSubscription(user.uid);
      startReadStateSubscription(user.uid);
      startArticlesSubscription();
      applySharedUrlIfNeeded();
      // 保存だけの入口(?save=…)。部品は save-entry.js
      if (window.ViewerSaveEntry) window.ViewerSaveEntry.run(user);
    } else {
      stopArticlesSubscription();
      stopEditorAccessSubscription();
      stopReadStateSubscription();
      articles = [];
      state.selectedId = null;
      state.isEditor = false;
      state.readState = {};
      resetDetailEditing();
      renderList();
      showAuthGate();
    }
  });
}

state.sharedUrl.value = readSharedUrlFromQuery();
state.pendingReaderArticleId = readReaderArticleIdFromQuery();
wireUiEvents();
syncFilterControls();
const videoGenerationEnabled = Boolean((window.MULTIMODAL_VIEWER_CONFIG || {}).VIDEO_GENERATION_ENABLED);
els.generationVideoToggle.closest(".generation-check").hidden = !videoGenerationEnabled;
if (!videoGenerationEnabled) els.generationVideoToggle.checked = false;
const testFixture = window.MULTIMODAL_VIEWER_TEST_FIXTURE;
if (testFixture) {
  state.isEditor = Boolean(testFixture.isEditor);
  hideAuthGate();
  applyArticlesSnapshot(testFixture.articles || {});
} else {
  startAuthWatchdog();
  if (consumeAuthRecoveryFlag()) {
  // firebase初期化前に削除することで、自ページの接続がブロック要因になるのを避ける
    deleteFirebaseIndexedDbs().then(setupAuth);
  } else {
    setupAuth();
  }
}

// 束ねる記事の選択(部品は bundle-select.js)。一覧とは「行のタップ」と「行の飾り」の2点だけでつながる
if (window.ArticleBundleSelect) {
  window.ArticleBundleSelect.init({
    mount: document.querySelector(".filter-bar"),
    rerenderList: renderList,
    showStatus: showSaveStatus
  });
}

// 深掘りの依頼(部品は research-ask.js)。受信箱の「深掘り」と詳細の「この記事を深掘りする」から開く
if (window.ResearchAsk) window.ResearchAsk.init({ showStatus: showSaveStatus });

if (window.ViewerHeader) {
  window.ViewerHeader.init(els.viewerHeader, {
    onBack: returnToOverview,
    onMode: switchViewerMode,
    onToggleRead: () => {
      const article = getSelectedArticle();
      if (article) markReadState(article.articleId, readStateOf(article.articleId) === "read" ? null : "read");
    }
  });
}

// 画面下のタブ(部品は shelf-nav.js)。タブを切り替えたら一覧と絞り込みの表示を描き直す
if (window.ShelfNav) {
  window.ShelfNav.init({
    onChange: () => {
      state.openSwipeArticleId = null;
      // PC で本文・スライドを開いたままタブを選んだら、一覧に戻してから切り替える
      if (isDesktopLayout()) returnToOverview();
      syncListTitle();
      renderFilterChips();
      renderList();
      els.articleList.scrollTop = 0;
      syncDetailToShelf();
    }
  });
  // 起動時の一覧はタブの部品より先に描かれているので、件数とタブの絞り込みを反映し直す
  syncListTitle();
  renderFilterChips();
  renderList();
}
restoreRailCollapsed();
