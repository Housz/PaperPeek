import { getReadingSession, sessionMatchesTab, sessionForTab, sessionForWorkspace, type ReadingSession, type ReadingSelection, type ReadingPosition, type PdfAnchor } from "./lib/reading-loop";
import { openReader, selectionKey, loopMessage, type SelectionRequest } from "./lib/reader-bridge";
import { DEFAULT_READER_SETTINGS, loadReaderSettings, saveReaderSettings, type ReaderSettings } from "./lib/reader-settings";
import { translationPrompt } from "./lib/translation";
import type { ChatMessage, Digest, Paper, Provider, ReasoningEffort } from "./types";
import { DEFAULT_MODELS } from "./types";
import { fetchPdf, parsePdf, readPdfFile } from "./lib/document";
import { generateText, listModels, type AvailableModel } from "./lib/provider";
import { EFFORT_LABELS, reasoningOptions, validEffort } from "./lib/reasoning";
import { askPrompt, overviewPrompt, PROMPT_PRESETS } from "./lib/prompts";
import { parseDigest } from "./lib/digest";
import { markdownFilename, toMarkdown } from "./lib/markdown";
import { renderMarkdownInto, attachPdfPageHints } from "./lib/markdown-view";
import {
  allowedPdfSource, candidatePdfUrl, isArxivUrl, permissionOrigin, sourcePageUrl
} from "./lib/urls";
import {
  collectDocumentCandidates, sanitizeDetectedCandidates, probePdfContentType
} from "./lib/detection";
import {
  forgetProviderKey, loadCredentials, saveCredentials, type Credentials
} from "./lib/storage";
import {
  TabWorkspaceManager, blankWorkspace, workspaceMatchesTab,
  documentIdentity, type TabWorkspace, type ReadingView
} from "./lib/tab-workspace";

const byId = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error("Missing UI element: " + id);
  return element as T;
};
const paperTitle = byId("paperTitle");
const paperSubtitle = byId("paperSubtitle");
const paperState = byId("paperState");
const modelStatus = byId("modelStatus");
const primaryTabs = byId("primaryTabs");
const settingsToggle = byId<HTMLButtonElement>("settingsToggle");
const settingsBack = byId<HTMLButtonElement>("settingsBack");
const detectBtn = byId<HTMLButtonElement>("detectBtn");
const sourceChooser = byId("sourceChooser");
const sourceSelect = byId<HTMLSelectElement>("sourceSelect");
const sourceChooseBtn = byId<HTMLButtonElement>("sourceChooseBtn");
const pasteUrlForm = byId<HTMLFormElement>("pasteUrlForm");
const pasteUrlInput = byId<HTMLInputElement>("pasteUrlInput");
const emptyTitle = byId("emptyTitle");
const emptyDescription = byId("emptyDescription");
const emptyAction = byId<HTMLButtonElement>("emptyAction");
const emptyHint = byId("emptyHint");
const fileAccessHint = byId("fileAccessHint");
const fileAccessBtn = byId<HTMLButtonElement>("fileAccessBtn");
const promptSuggestions = byId("promptSuggestions");
const presetList = byId("presetList");
const status = byId("status");
const analyzeBtn = byId<HTMLButtonElement>("analyzeBtn");
const uploadBtn = byId<HTMLButtonElement>("uploadBtn");
const fileInput = byId<HTMLInputElement>("fileInput");
const overviewEmpty = byId("overviewEmpty");
const overviewContent = byId("overviewContent");
const chatHistory = byId("chatHistory");
const askForm = byId<HTMLFormElement>("askForm");
const askInput = byId<HTMLTextAreaElement>("askInput");
const askBtn = byId<HTMLButtonElement>("askBtn");
const cardText = byId<HTMLTextAreaElement>("cardText");
const cardPreview = byId("cardPreview");
const cardModeBtn = byId<HTMLButtonElement>("cardModeBtn");
const providerInput = byId<HTMLSelectElement>("providerInput");
const modelSelect = byId<HTMLSelectElement>("modelSelect");
const modelInput = byId<HTMLInputElement>("modelInput");
const customModelLabel = byId("customModelLabel");
const refreshModelsBtn = byId<HTMLButtonElement>("refreshModelsBtn");
const modelHint = byId("modelHint");
const reasoningEffort = byId<HTMLSelectElement>("reasoningEffort");
const keyInput = byId<HTMLInputElement>("keyInput");
const rememberInput = byId<HTMLInputElement>("rememberInput");
const settingsForm = byId<HTMLFormElement>("settingsForm");
const testBtn = byId<HTMLButtonElement>("testBtn");
const clearKeyBtn = byId<HTMLButtonElement>("clearKeyBtn");

const openReaderBtn = byId<HTMLButtonElement>("openReaderBtn");
const selectionDraft = byId("selectionDraft");
const pendingSelection = byId("pendingSelection");
let draftSelections: ReadingSelection[] = [];
let readerSettings: ReaderSettings = { ...DEFAULT_READER_SETTINGS };
let activeReadingSession: ReadingSession | null = null;
let visibleTabId: number | undefined;
let visibleTabUrl = "";
let handledSelection = '';
// Keep at most three file references in this live panel. Chrome releases URLs on unload.
const localPdfUrls = new Map<string, string>();
const workspaces = new TabWorkspaceManager();
const pendingTabs = new Set<number>();
let activeTabId: number | undefined;
let tabUrl = "";
let restoringWorkspace = false;
let draftSaveTimer: ReturnType<typeof setTimeout> | undefined;
let activePdfUrl: string | null = null;
let candidates: string[] = [];
let scanPerformed = false;
let scanGeneration = 0;
let filePermissionBlocked = false;
let paper: Paper | null = null;
let digest: Digest | null = null;
let conversation: ChatMessage[] = [];
let busy = false;
let currentView = "overview";
let cardSourceMode = false;
let lastRenderedCard = "";
let lastReadingView = "overview";
let credentials: Credentials = {
  provider: "deepseek", model: DEFAULT_MODELS.deepseek,
  rememberKey: false, apiKey: ""
};
const modelCatalogs: Partial<Record<Provider, AvailableModel[]>> = {};
const credentialDrafts: Partial<Record<Provider, Credentials>> = {};
let modelRequestSerial = 0;
let previousFormProvider: Provider = "deepseek";

function showStatus(message: string, error = false): void {
  status.hidden = !message;
  status.textContent = message;
  status.className = error ? "status status-error" : "status";
}
function setBusy(value: boolean, tabId = activeTabId): void {
  if (tabId !== undefined) {
    if (value) pendingTabs.add(tabId);
    else pendingTabs.delete(tabId);
  }
  if (tabId !== activeTabId) return;
  busy = value;
  analyzeBtn.disabled = value;
  openReaderBtn.disabled = value;
  detectBtn.disabled = value;
  askBtn.disabled = value || !paper;
  askInput.disabled = value || !paper;
  testBtn.disabled = value;
  uploadBtn.disabled = value;
  emptyAction.disabled = value;
  sourceChooseBtn.disabled = value;
  renderPaperState();
  if (!value) void consumeReaderSelection();
}
function setView(view: string): void {
  currentView = view;
  const settings = view === "settings";
  if (!settings) lastReadingView = view;
  primaryTabs.hidden = settings;
  settingsToggle.setAttribute("aria-pressed", String(settings));
  document.querySelectorAll<HTMLElement>(".view").forEach(el => {
    el.hidden = el.dataset.view !== view;
  });
  document.querySelectorAll<HTMLButtonElement>(".tab").forEach(el => {
    const selected = el.dataset.tab === view;
    el.classList.toggle("active", selected);
    el.setAttribute("aria-selected", String(selected));
    el.tabIndex = selected ? 0 : -1;
  });
  renderSourceChooser();
  renderPaperState();
  checkpointWorkspace();
}
function create<K extends keyof HTMLElementTagNameMap>(
  tag: K, className = "", text = ""
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}


/** Snapshot only the active tab's reading data. No provider credentials. */
function currentWorkspaceSnapshot(): TabWorkspace | null {
  if (activeTabId === undefined) return null;
  const existing = workspaces.get(activeTabId) || blankWorkspace(activeTabId, tabUrl);
  return {
    ...existing,
    tabUrl,
    selectedPdfUrl: activePdfUrl,
    candidates: [...candidates],
    scanPerformed,
    paper,
    digest,
    conversation: conversation.map(message => ({ ...message })),
    draft: askInput.value,
    selection: undefined,
    selections: structuredClone(draftSelections),
    view: lastReadingView === "ask" || lastReadingView === "card"
      ? lastReadingView : "overview"
  };
}

/** Updates are queued in storage.session; switching tabs never discards a snapshot. */
function checkpointWorkspace(): void {
  if (restoringWorkspace || activeTabId === undefined) return;
  const snapshot = currentWorkspaceSnapshot();
  if (!snapshot) return;
  void (async () => {
    if (snapshot.tabId >= 1e12 && !(await sessionForWorkspace(snapshot.tabId))) return;
    await workspaces.save(snapshot);
    if (snapshot.tabId >= 1e12 && !(await sessionForWorkspace(snapshot.tabId))) await workspaces.close(snapshot.tabId);
  })().catch(() => {
    if (activeTabId === snapshot.tabId)
      showStatus("临时会话保存失败。请复制重要结果，或关闭其他论文标签后重试。", true);
  });
}

function restoreWorkspace(state: TabWorkspace): void {
  const keepSettings = currentView === "settings";
  restoringWorkspace = true;
  try {
    activePdfUrl = state.selectedPdfUrl;
    candidates = [...state.candidates];
    scanPerformed = state.scanPerformed;
    paper = state.paper;
    digest = state.digest;
    conversation = state.conversation.map(item => ({ ...item }));
    askInput.value = state.draft;
    draftSelections = paper ? paperCitations(state.selections || (state.selection ? [state.selection] : []), paper) : [];
    renderSelectionDraft();
    pendingSelection.hidden = true;
    cardText.value = paper && digest ? toMarkdown(paper, digest) : "";
    lastReadingView = state.view;
    renderSourceChooser();
    renderOverview();
    renderChat();
    setView(keepSettings ? "settings" : state.view);
    setBusy(pendingTabs.has(state.tabId), state.tabId);
  } finally {
    restoringWorkspace = false;
  }
}

function isCurrentPaper(tabId: number, paperId: string): boolean {
  return activeTabId === tabId && paper?.id === paperId;
}

/** When an AI call finishes after a tab switch, keep its result in its original tab. */
async function updatePaperResult(
  tabId: number, paperId: string, update: (workspace: TabWorkspace) => void
): Promise<boolean> {
  if (tabId >= 1e12 && !(await sessionForWorkspace(tabId))) return false;
  // The cache changes synchronously. Update the visible view BEFORE awaiting
  // storage: otherwise a tab-switch checkpoint could overwrite this new result.
  const pendingSave = workspaces.updatePaper(tabId, paperId, update);
  const saved = workspaces.get(tabId);
  if (saved?.paper?.id === paperId && isCurrentPaper(tabId, paperId)) {
    digest = saved.digest;
    conversation = [...saved.conversation];
    cardText.value = paper && digest ? toMarkdown(paper, digest) : "";
    renderOverview();
    renderChat();
    renderPaperState();
  }
  return pendingSave;
}

function renderSourceChooser(): void {
  sourceChooser.hidden = candidates.length < 2 || currentView === "settings";
  sourceSelect.replaceChildren();
  if (candidates.length < 2) return;
  for (const url of candidates) {
    const option = create("option");
    option.value = url;
    const u = new URL(url);
    option.textContent = u.host + u.pathname.slice(0, 90) + (u.search ? "…" : "");
    sourceSelect.append(option);
  }
}

function renderEmptyState(): void {
  fileAccessHint.hidden = !filePermissionBlocked;
  if (filePermissionBlocked) {
    emptyTitle.textContent = "需要授权访问本地 PDF";
    emptyDescription.textContent = "Chrome 默认可能阻止扩展读取 file:// 文件。开启文件访问权限后，返回这里重新检测。";
    emptyAction.textContent = "打开扩展权限";
    emptyAction.dataset.action = "file-access";
    emptyAction.hidden = false;
    emptyHint.textContent = "仅在用户明确开启权限后读取当前文件。";
  } else if (candidates.length >= 2 && !activePdfUrl) {
    emptyTitle.textContent = "找到了多个 PDF";
    emptyDescription.textContent = "在上方选择需要分析的文件，避免误将网页里的其他附件当作当前论文。";
    emptyAction.hidden = true;
    emptyHint.textContent = "无法确定时，可粘贴论文的直接地址。";
  } else if (!activePdfUrl && !paper) {
    emptyTitle.textContent = scanPerformed ? "未找到可读取的 PDF" : "打开一篇论文";
    emptyDescription.textContent = scanPerformed
      ? "可以重新检测当前网页、粘贴 PDF 地址，或者选择本地文件。部分受保护的 PDF 无法自动获取。"
      : "打开 PDF 后可以一键检测。支持 arXiv、出版社网页中的 PDF 链接及本地文件。";
    emptyAction.textContent = "检测当前页面";
    emptyAction.dataset.action = "detect";
    emptyAction.hidden = false;
    emptyHint.textContent = "也可以使用顶部的文件按钮选择 PDF。";
  } else if (!credentials.apiKey.trim()) {
    emptyTitle.textContent = "先配置模型";
    emptyDescription.textContent = "论文已经识别。请配置自己的 API Key，再生成论文概览。";
    emptyAction.textContent = "设置模型";
    emptyAction.dataset.action = "settings";
    emptyAction.hidden = false;
    emptyHint.textContent = "正文仅在点击“分析”或主动提问后发送到所选模型。";
  } else {
    emptyTitle.textContent = "论文准备就绪";
    emptyDescription.textContent = "点击右上角“分析”，提取研究问题、方法和关键结果。";
    emptyAction.hidden = true;
    emptyHint.textContent = "完成后可复制或下载 Markdown 论文卡片。";
  }
}

function documentLabel(raw: string): string {
  try {
    const url = new URL(raw);
    const filename = decodeURIComponent(url.pathname.split("/").pop() || "");
    if (url.protocol === "file:") return filename || "本地 PDF";
    return filename && filename.length <= 55 ? filename : url.hostname + " · PDF";
  } catch { return "当前 PDF"; }
}

function isVisibleReader(): boolean {
  try {
    const url = new URL(visibleTabUrl);
    return url.href.split(/[?#]/)[0] === chrome.runtime.getURL('reader.html');
  } catch { return false; }
}

function renderReaderEntry(hasPaper: boolean): void {
  // The workspace retains the source URL even while its Reader is active.
  // Inspect the actual visible tab URL, not workspace identity or tab ID alone:
  // same-tab Back uses the same ID for the native/source page and the Reader.
  const hidden = !hasPaper || currentView === 'settings' || isVisibleReader();
  byId('readerEntryRow').hidden = hidden;
  openReaderBtn.disabled = hidden || busy;
  for (const id of ['openReaderHere', 'openReaderNew']) byId<HTMLButtonElement>(id).disabled = hidden || busy;
  if (hidden) document.querySelectorAll<HTMLDetailsElement>('.reader-open-options').forEach(menu => { menu.open = false; });
}

function renderPaperState(): void {
  const hasPaper = !!paper || !!activePdfUrl;
  renderReaderEntry(hasPaper);
  paperTitle.textContent = currentView === "settings" ? "模型与 API Key" :
    paper?.title || (activePdfUrl ? documentLabel(activePdfUrl) : "未选择论文");
  paperTitle.title = paperTitle.textContent || "";
  paperSubtitle.textContent = paper
    ? paper.totalPages + " 页" + (paper.truncated ? " · 文本已截断" : "")
    : activePdfUrl || "";
  paperState.hidden = !hasPaper || currentView === "settings";
  paperState.textContent = busy ? "处理中" : digest ? "已分析" : paper ? "已读取" : "待分析";
  const providerNames: Record<Provider, string> = {
    deepseek: "DeepSeek", openai: "OpenAI", gemini: "Gemini"
  };
  const effort = credentials.reasoningEffort;
  modelStatus.textContent = (credentials.model || "未选模型") + (effort ? " · " + EFFORT_LABELS[effort] : "");
  const label = providerNames[credentials.provider] + " · " + modelStatus.textContent;
  const providerMark = byId("providerMark");
  providerMark.replaceChildren();
  providerMark.dataset.provider = credentials.provider;
  providerMark.title = providerNames[credentials.provider] || "AI";
  if (['openai', 'deepseek', 'gemini'].includes(credentials.provider)) {
    const logo = create('img');
    logo.src = chrome.runtime.getURL(`provider-icons/${credentials.provider}.svg`);
    logo.alt = providerNames[credentials.provider];
    logo.width = 22; logo.height = 22;
    logo.onerror = () => { providerMark.textContent = 'AI'; };
    providerMark.append(logo);
  } else providerMark.textContent = 'AI';
  modelStatus.title = "当前用于新请求的模型：" + label +
    (credentials.apiKey.trim() ? "" : "（尚未配置 API Key）");
  analyzeBtn.hidden = currentView === "settings" || !hasPaper;
  analyzeBtn.textContent = !credentials.apiKey.trim() ? "设置" :
    digest ? "重新分析" : "分析";
  askBtn.disabled = busy || !paper;
  askInput.disabled = busy || !paper;
  byId<HTMLButtonElement>("copyBtn").disabled = !cardText.value;
  byId<HTMLButtonElement>("downloadBtn").disabled = !cardText.value;
  renderEmptyState();
  renderCard();
}

function resetPaper(): void {
  paper = null; digest = null; conversation = [];
  draftSelections = []; renderSelectionDraft();
  cardSourceMode = false;
  cardText.value = "";
  askInput.value = "";
  overviewContent.replaceChildren();
  renderOverview(); renderChat(); renderPaperState();
  checkpointWorkspace();
}

function makeCard(title: string, text: string | string[], lead = false): HTMLElement {
  const section = create("section", lead ? "digest-section lead" : "digest-section");
  section.append(create("h3", "", title));
  if (typeof text === "string") {
    const content = create("div", "markdown-prose");
    renderMarkdownInto(content, text || "论文未提供足够信息。");
    section.append(content);
  } else {
    const list = create("ul");
    for (const item of text) {
      const entry = create("li", "markdown-prose");
      renderMarkdownInto(entry, item);
      list.append(entry);
    }
    section.append(list);
  }
  return section;
}
function renderOverview(): void {
  const exists = !!digest && !!paper;
  overviewEmpty.hidden = exists;
  overviewContent.hidden = !exists;
  renderEmptyState();
  overviewContent.replaceChildren();
  if (!digest || !paper) return;
  overviewContent.append(makeCard("这篇论文做了什么", digest.tldr, true),
    makeCard("研究问题", digest.problem),
    makeCard("核心方法", digest.approach));
  const findingsCard = create("section", "digest-section");
  findingsCard.append(create("h3", "", "关键结果"));
  const list = create("ul");
  for (const finding of digest.findings) {
    const item = create("li");
    const findingText = create("div", "markdown-prose");
    renderMarkdownInto(findingText, finding.text);
    item.append(findingText);
    if (finding.verified && finding.page) {
      const page = finding.page;
      const badge = create("button", "page-link", "PDF p." + page + " ↗");
      badge.type = "button";
      badge.addEventListener("click", () => void navigateToPage(page, finding.quote));
      item.append(badge);
    } else {
      item.append(create("small", "unverified", "原文位置未验证"));
    }
    list.append(item);
  }
  findingsCard.append(list);
  overviewContent.append(findingsCard,
    makeCard("局限与注意", digest.limitations),
    makeCard("关键词", digest.keywords.join(" · ")));
}
function renderChat(): void {
  chatHistory.replaceChildren();
  promptSuggestions.hidden = !!conversation.length || !paper;
  if (!conversation.length) {
    chatHistory.append(create("div", "chat-empty", paper
      ? "针对方法、实验或某个难懂的概念继续提问。" : "先分析当前论文，再提问。"));
    return;
  }
  for (const message of conversation) {
    const bubble = create("article", "message " + message.role);
    bubble.append(create("div", "message-role",
      message.role === "user" ? "YOU" : "PAPERPEEK"));
    const body = create("div", "message-text");
    if (message.role === "assistant") {
      body.classList.add("markdown-prose");
      renderMarkdownInto(body, message.text);
      if (paper)
        attachPdfPageHints(body, paper.totalPages, page => void navigateToPage(page));
    } else {
      // Use the same safe Markdown/math renderer for user-authored equations;
      // raw HTML remains escaped and unsafe links remain rejected.
      body.classList.add("markdown-prose");
      renderMarkdownInto(body, message.text);
    }
    bubble.append(body);
    for (const citation of message.citations || []) {
      bubble.append(citationCard(citation));
    }
    chatHistory.append(bubble);
  }
  chatHistory.scrollTop = chatHistory.scrollHeight;
}

function renderCard(): void {
  const raw = cardText.value;
  if (raw !== lastRenderedCard) {
    if (raw) renderMarkdownInto(cardPreview, raw);
    else cardPreview.replaceChildren(create("p", "card-placeholder",
      "论文概览生成后，将显示排版后的 Markdown 卡片。"));
    lastRenderedCard = raw;
  }
  cardPreview.hidden = cardSourceMode;
  cardText.hidden = !cardSourceMode;
  cardModeBtn.disabled = !raw;
  cardModeBtn.textContent = cardSourceMode ? "显示预览" : "查看源码";
  cardModeBtn.setAttribute("aria-pressed", String(cardSourceMode));
}
async function navigateToPage(page: number, quote?: string): Promise<void> {
  await readInPaperPeek(page, quote);
}
function tabIdentity(raw?: string): string {
  if (!raw) return "";
  try { const u = new URL(raw); u.hash = ""; return u.href; }
  catch { return raw; }
}

async function fileAccessAllowed(): Promise<boolean> {
  try { return await chrome.extension.isAllowedFileSchemeAccess(); }
  catch { return false; }
}

async function requestHostAccess(raw: string): Promise<boolean> {
  if (raw.startsWith("file:")) return fileAccessAllowed();
  if (isArxivUrl(raw)) return true;
  const origin = permissionOrigin(raw);
  if (await chrome.permissions.contains({ origins: [origin] })) return true;
  // Only called from user-triggered Detect/Analyze actions.
  return chrome.permissions.request({ origins: [origin] });
}

async function inspectPage(tabId: number): Promise<string[]> {
  try {
    const result = await chrome.scripting.executeScript({
      target: { tabId }, func: collectDocumentCandidates
    });
    const values = result.flatMap(item => Array.isArray(item.result) ? item.result : []);
    return sanitizeDetectedCandidates(values);
  } catch {
    // Protected Chrome PDF viewer and cross-origin iframes may not be scriptable.
    return [];
  }
}

/** Automatically scans current tab and DOM; explicit Detect may also use HEAD. */
async function refreshActiveTab(thorough = false, rescan = false): Promise<void> {
  // Ignore previous asynchronous tab scans when the user changes tabs or chooses a file.
  const generation = ++scanGeneration;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (generation !== scanGeneration) return;
  let related = tab?.id !== undefined ? await sessionForTab(tab.id) : null;
  if (related && tab?.id !== undefined && !sessionMatchesTab(related, tab.id, tab?.url || '')) {
    await loopMessage({ type: 'reader-detach', tabId: tab.id }); related = null;
  }
  if (generation !== scanGeneration) return;
  activeReadingSession = related;
  visibleTabId = tab?.id;
  visibleTabUrl = tab?.url || "";
  const url = related ? related.sourceTabUrl : tabIdentity(tab?.url);
  const id = related ? related.workspaceTabId : tab?.id;
  const changed = id !== activeTabId || url !== tabUrl;

  if (changed) {
    // Preserve the outgoing workspace *before* replacing active tab identity.
    if (draftSaveTimer) clearTimeout(draftSaveTimer);
    checkpointWorkspace();
    showStatus("");
    if (id !== undefined) {
      const restored = await workspaces.open(id, url);
      if (generation !== scanGeneration) return;
      activeTabId = id;
      tabUrl = url;
      restoreWorkspace(restored);
    } else {
      activeTabId = undefined;
      tabUrl = url;
      // No user tab: show a neutral empty state, never another paper's content.
      restoringWorkspace = true;
      try {
        activePdfUrl = null;
        candidates = [];
        scanPerformed = false;
        paper = null;
        digest = null;
        conversation = [];
        askInput.value = "";
        cardText.value = "";
        lastReadingView = "overview";
        renderOverview();
        renderChat();
        setView("overview");
      } finally {
        restoringWorkspace = false;
      }
    }
  }

  // Source/Reader switches can share the exact same workspace: refresh view-only controls too.
  renderPaperState();
  if (related) { await consumeReaderSelection(); return; }
  const stillCurrent = () =>
    generation === scanGeneration && activeTabId === id && tabUrl === url;
  const allowed = await fileAccessAllowed();
  if (!stillCurrent()) return;
  filePermissionBlocked = !!activePdfUrl?.startsWith("file:") && !allowed;

  if (id !== undefined && !filePermissionBlocked && (changed || thorough || rescan) && !paper) {
    let found = await inspectPage(id);
    if (!stillCurrent()) return;
    if (!found.length && thorough && url.startsWith("https:")) {
      try {
        const access = await requestHostAccess(url);
        if (!stillCurrent()) return;
        if (access) found = await inspectPage(id);
        if (!stillCurrent()) return;
      } catch { /* Manual source selection stays available. */ }
    }
    if (!activePdfUrl && found.length === 1) {
      activePdfUrl = found[0];
      candidates = found;
    } else if (found.length >= 2) {
      candidates = found;
    }
  }

  if (thorough && !paper && !activePdfUrl && candidates.length < 2 && url.startsWith("https:")) {
    try {
      const access = await requestHostAccess(url);
      if (!stillCurrent()) return;
      if (access) {
        const pdf = await probePdfContentType(url);
        if (!stillCurrent()) return;
        if (pdf) activePdfUrl = url;
      }
    } catch { /* Not a directly accessible PDF. */ }
  }
  if (!stillCurrent()) return;
  if (thorough) scanPerformed = true;
  renderSourceChooser();
  renderOverview();
  renderPaperState();
  checkpointWorkspace();
  if (thorough) {
    if (filePermissionBlocked) showStatus("需要启用“允许访问文件网址”后才能读取本地 PDF。", true);
    else if (paper || activePdfUrl) showStatus(paper
      ? "已恢复当前论文，可以继续提问或查看卡片。"
      : "已找到 PDF。可以点击“分析”开始阅读。");
    else if (candidates.length > 1) showStatus("找到 " + candidates.length + " 个候选 PDF，请选择。");
    else showStatus("未找到可直接获取的 PDF，可粘贴链接或选择本地文件。", true);
  }
}

function usePdfSource(url: string): void {
  if (!allowedPdfSource(url) ||
      (url.startsWith("file:") && !candidatePdfUrl(url))) {
    showStatus("仅支持 HTTPS PDF 地址或以 .pdf 结尾的本地文件。", true);
    return;
  }
  // An earlier asynchronous scan must not replace the explicit user choice.
  scanGeneration++;
  const parsed = new URL(url);
  parsed.hash = "";
  const next = parsed.href;
  if (next !== activePdfUrl) resetPaper();
  activePdfUrl = next;
  candidates = [];
  filePermissionBlocked = false;
  scanPerformed = true;
  renderSourceChooser(); renderPaperState(); renderOverview();
  checkpointWorkspace();
  showStatus("已选择 PDF。点击“分析”读取正文。");
}

function currentRequest(prompt: string, json = false) {
  if (!credentials.apiKey.trim()) throw new Error("请先在设置中配置 API Key。");
  return {
    provider: credentials.provider, model: credentials.model, apiKey: credentials.apiKey,
    reasoningEffort: credentials.reasoningEffort,
    prompt, json
  };
}
async function summarizePaper(tabId: number, targetPaper: Paper): Promise<void> {
  if (pendingTabs.has(tabId) || !workspaces.get(tabId)) return;
  setBusy(true, tabId);
  if (isCurrentPaper(tabId, targetPaper.id))
    showStatus("正在整理研究问题、方法与证据……");
  try {
    // Capture the request before awaiting; provider changes in another tab
    // must not redirect a running job or mix paper content.
    const request = currentRequest(overviewPrompt(targetPaper), true);
    const raw = await generateText(request);
    const next = parseDigest(raw, targetPaper.pages);
    const updated = await updatePaperResult(tabId, targetPaper.id, ws => {
      ws.digest = next;
      ws.view = "overview";
    });
    if (updated && isCurrentPaper(tabId, targetPaper.id)) {
      setView("overview");
      showStatus(next.findings.some(f => !f.verified)
        ? "分析完成。部分原文位置未验证，请人工核查。"
        : "分析完成。");
    }
  } catch (error) {
    if (isCurrentPaper(tabId, targetPaper.id))
      showStatus(error instanceof Error ? error.message : "分析失败，请重试。", true);
  } finally {
    setBusy(false, tabId);
  }
}

async function summarize(): Promise<void> {
  if (!paper || activeTabId === undefined) return;
  await summarizePaper(activeTabId, paper);
}

/** Store a loaded PDF in the originating tab, even if another tab is now active. */
async function acceptParsedPaper(
  tabId: number, loaded: Paper, expectedSource: string | null
): Promise<boolean> {
  const target = workspaces.get(tabId);
  if (!target || (expectedSource !== null && target.selectedPdfUrl !== expectedSource))
    return false;
  target.selectedPdfUrl = expectedSource;
  target.paper = loaded;
  target.digest = null;
  target.conversation = [];
  target.draft = "";
  target.selection = undefined;
  target.selections = [];
  target.view = "overview";
  const pendingSave = workspaces.save(target);
  if (activeTabId === tabId && (expectedSource === null || activePdfUrl === expectedSource)) {
    activePdfUrl = expectedSource;
    paper = loaded;
    draftSelections = []; renderSelectionDraft();
    digest = null;
    conversation = [];
    askInput.value = "";
    cardText.value = "";
    renderSourceChooser();
    renderOverview();
    renderChat();
    renderPaperState();
  }
  await pendingSave;
  return true;
}

async function analyzeCurrent(): Promise<void> {
  if (busy || activeTabId === undefined) return;
  const tabId = activeTabId;
  if (!credentials.apiKey.trim()) {
    setView("settings");
    showStatus("先配置当前服务商的 API Key。");
    return;
  }
  if (paper) {
    await summarize();
    return;
  }
  if (!activePdfUrl) {
    showStatus("尚未选择 PDF。请重新检测、粘贴链接或打开本地文件。", true);
    return;
  }
  const source = activePdfUrl;
  let loaded: Paper | null = null;
  setBusy(true, tabId);
  try {
    if (!(await requestHostAccess(source))) {
      if (activeTabId === tabId) {
        filePermissionBlocked = source.startsWith("file:");
        renderOverview();
      }
      throw new Error(source.startsWith("file:")
        ? "请在 Chrome 扩展详情页启用“允许访问文件网址”，再重新分析。"
        : "需要先授权当前 PDF 网站的读取权限。");
    }
    const target = workspaces.get(tabId);
    if (!target || target.selectedPdfUrl !== source) return;
    if (activeTabId === tabId) showStatus("正在提取 PDF 正文……");
    const bytes = await fetchPdf(source);
    loaded = await parsePdf(bytes, source);
    if (!(await acceptParsedPaper(tabId, loaded, source))) loaded = null;
  } catch (error) {
    if (activeTabId === tabId)
      showStatus(error instanceof Error ? error.message : "无法读取 PDF。可以尝试选择已下载文件。", true);
  } finally {
    setBusy(false, tabId);
  }
  if (loaded) await summarizePaper(tabId, loaded);
}

async function openLocal(file: File): Promise<void> {
  if (busy || activeTabId === undefined) return;
  const tabId = activeTabId;
  let loaded: Paper | null = null;
  setBusy(true, tabId);
  if (activeTabId === tabId) showStatus("正在读取本地 PDF……");
  try {
    const bytes = await readPdfFile(file);
    loaded = await parsePdf(bytes, null);
    if (loaded.documentId) {
      const url = URL.createObjectURL(file);
      const previous = localPdfUrls.get(loaded.documentId);
      if (previous) URL.revokeObjectURL(previous);
      localPdfUrls.delete(loaded.documentId);
      localPdfUrls.set(loaded.documentId, url);
      if (localPdfUrls.size > 3) {
        const [oldest, expired] = localPdfUrls.entries().next().value!;
        URL.revokeObjectURL(expired);
        localPdfUrls.delete(oldest);
      }
    }
    if (!loaded.title || loaded.title === "Untitled paper")
      loaded.title = file.name.replace(/\.pdf$/i, "");
    if (!(await acceptParsedPaper(tabId, loaded, null))) loaded = null;
  } catch (error) {
    if (activeTabId === tabId)
      showStatus(error instanceof Error ? error.message : "本地 PDF 加载失败。", true);
  } finally {
    setBusy(false, tabId);
  }
  if (loaded) await summarizePaper(tabId, loaded);
}

/** Stored references are scoped and bounded again before sending or restoring. */
function paperCitations(items: ReadingSelection[] | undefined, target: Paper): ReadingSelection[] {
  if (!Array.isArray(items)) return [];
  let chars = 0;
  return items.filter(item => {
    if (!item || item.documentId !== target.documentId || item.anchor?.documentId !== target.documentId ||
        typeof item.text !== 'string' || !item.text.trim() || item.text.length > 6000 ||
        !Number.isSafeInteger(item.pageStart) || !Number.isSafeInteger(item.pageEnd) ||
        item.pageStart < 1 || item.pageEnd < item.pageStart || item.pageEnd > target.totalPages) return false;
    chars += item.text.length;
    return chars <= 24000;
  }).slice(0, 8);
}

async function ask(question: string): Promise<void> {
  if (!paper || busy || activeTabId === undefined) {
    showStatus("请先分析或加载当前论文。", true);
    return;
  }
  if (!credentials.apiKey.trim()) { setView('settings'); showStatus('请先配置当前服务商的 API Key。'); return; }
  const tabId = activeTabId;
  const targetPaper = paper;
  askInput.value = '';
  const history = conversation.slice(-6).map(message => ({ ...message,
    text: message.text + paperCitations(message.citations, targetPaper).map(c => `\n[PDF p.${c.pageStart}] ${c.text}`).join('') }));
  const selected = paperCitations(draftSelections, targetPaper);
  const turnIndex = conversation.length;
  conversation.push({ role: "user", text: question, citations: structuredClone(selected) });
  draftSelections = [];
  renderSelectionDraft();
  checkpointWorkspace();
  renderChat();
  setView("ask");
  setBusy(true, tabId);
  showStatus("正在基于当前论文回答……");
  try {
    const prompt = selected.map(c =>
      `\n<selected-passage-untrusted page="${c.pageStart}">\n${JSON.stringify(c.text)}\n</selected-passage-untrusted>`).join('') + "\n" + askPrompt(targetPaper, question, history);
    const request = currentRequest(prompt);
    const answer = await generateText(request);
    const updated = await updatePaperResult(tabId, targetPaper.id, ws => {
      ws.conversation.push({ role: "assistant", text: answer });
    });
    if (updated && isCurrentPaper(tabId, targetPaper.id)) showStatus("");
  } catch (error) {
    // A rejected turn belongs in the draft, not in the history sent on retry.
    const removeRejectedTurn = (messages: ChatMessage[]) => {
      if (messages.length === turnIndex + 1 && messages[turnIndex].role === "user" &&
          messages[turnIndex].text === question) messages.pop();
    };
    if (isCurrentPaper(tabId, targetPaper.id)) {
      if (!askInput.value) {
        removeRejectedTurn(conversation);
        askInput.value = question;
        draftSelections = structuredClone(selected);
        renderChat();
        renderSelectionDraft();
        checkpointWorkspace();
      }
      showStatus((error instanceof Error ? error.message : "提问失败。") + ' 问题与引用已保留，可再次发送。', true);
    } else {
      await workspaces.updatePaper(tabId, targetPaper.id, ws => {
        if (!ws.draft) {
          removeRejectedTurn(ws.conversation);
          ws.draft = question;
          if (!ws.selections?.length) ws.selections = structuredClone(selected);
        }
      });
    }
  } finally {
    setBusy(false, tabId);
    void consumeReaderSelection();
  }
}

function selectedModel(): string {
  return modelSelect.value === "__custom__" ? modelInput.value.trim() : modelSelect.value;
}
function formCredentials(provider: Provider = providerInput.value as Provider): Credentials {
  const model = selectedModel();
  return { provider, model, apiKey: keyInput.value.trim(),
    reasoningEffort: validEffort(provider, model, reasoningEffort.value),
    rememberKey: rememberInput.checked };
}
function renderReasoningOptions(preferred?: ReasoningEffort): void {
  const options = reasoningOptions(providerInput.value as Provider, selectedModel());
  const hidden = !options.length;
  byId("reasoningLabel").hidden = hidden;
  byId("reasoningHint").hidden = hidden;
  reasoningEffort.hidden = hidden;
  reasoningEffort.disabled = hidden;
  const defaultOption = create("option", "", "模型默认");
  defaultOption.value = "";
  reasoningEffort.replaceChildren(defaultOption);
  for (const effort of options) {
    const option = create("option", "", EFFORT_LABELS[effort] + "（" + effort + "）");
    option.value = effort;
    reasoningEffort.append(option);
  }
  reasoningEffort.value = preferred && options.includes(preferred) ? preferred : "";
}
function updateModelInputVisibility(): void {
  const custom = modelSelect.value === "__custom__" || providerInput.value === "gemini";
  modelInput.hidden = !custom;
  customModelLabel.hidden = !custom;
  modelInput.disabled = !custom;
  modelInput.required = custom;
}
function renderModelOptions(provider: Provider, configured: string, keepCustom = false): void {
  modelSelect.replaceChildren();
  const known = modelCatalogs[provider] || [];
  const options = new Map<string, string>();
  if (configured) options.set(configured,
    known.some(m => m.id === configured) ? configured : configured + "（已配置）");
  if (provider !== "gemini") {
    if (!configured) options.set(DEFAULT_MODELS[provider], DEFAULT_MODELS[provider] + "（默认）");
    for (const model of known) {
      const suffix = model.contextWindow
        ? " · " + (model.contextWindow / 1000).toFixed(0) + "k" : "";
      options.set(model.id, model.label + suffix);
    }
  }
  for (const [id, label] of options) {
    const opt = create("option");
    opt.value = id; opt.textContent = label; modelSelect.append(opt);
  }
  const custom = create("option");
  custom.value = "__custom__";
  custom.textContent = "手动填写模型 ID…";
  modelSelect.append(custom);
  modelSelect.value = keepCustom || provider === "gemini" || !options.has(configured)
    ? "__custom__" : configured;
  if (!keepCustom) modelInput.value = configured;
  updateModelInputVisibility();
  refreshModelsBtn.hidden = provider === "gemini";
  modelHint.textContent = provider === "gemini"
    ? "Gemini 暂时通过自定义 ID 配置。"
    : known.length
      ? "已从官方模型接口获取 " + known.length + " 个候选；使用前仍应测试模型兼容性。"
      : "可刷新官方列表。模型 ID 会直接用于实际 API 请求。";
}
function applyCredentials(input: Credentials): void {
  providerInput.value = input.provider;
  previousFormProvider = input.provider;
  keyInput.value = input.apiKey;
  rememberInput.checked = input.rememberKey;
  renderModelOptions(input.provider, input.model);
  renderReasoningOptions(input.reasoningEffort);
}

async function refreshModelCatalog(): Promise<void> {
  const provider = providerInput.value as Provider;
  if (provider === "gemini") return;
  const apiKey = keyInput.value.trim();
  if (!apiKey) {
    modelHint.textContent = "先填写当前服务商的 API Key，才能获取模型列表。";
    return;
  }
  const requestId = ++modelRequestSerial;
  refreshModelsBtn.disabled = true;
  modelHint.textContent = "正在从 " + (provider === "openai" ? "OpenAI" : "DeepSeek") + " 获取模型列表…";
  try {
    const models = await listModels(provider, apiKey);
    if (requestId !== modelRequestSerial || providerInput.value !== provider) return;
    modelCatalogs[provider] = models;
    // A catalog response can arrive after the user edits the model or effort.
    renderModelOptions(provider, selectedModel(), modelSelect.value === "__custom__");
    if (!models.length) modelHint.textContent = "官方列表没有匹配的聊天模型，请手动填写并测试。";
  } catch (error) {
    if (requestId !== modelRequestSerial || providerInput.value !== provider) return;
    modelHint.textContent = error instanceof Error ? error.message : "获取模型列表失败。";
  } finally {
    if (requestId === modelRequestSerial) refreshModelsBtn.disabled = false;
  }
}

async function loadProviderForm(provider: Provider): Promise<void> {
  const requestId = ++modelRequestSerial;
  const stored = credentialDrafts[provider] || await loadCredentials(provider);
  if (requestId !== modelRequestSerial || providerInput.value !== provider) return;
  applyCredentials(stored);
  if (provider !== "gemini" && stored.apiKey)
    await refreshModelCatalog();
}

async function acceptSelection(): Promise<void> {
  const data = await chrome.storage.session.get("paperpeek.selection");
  const selection = data["paperpeek.selection"] as
    { text?: string; tabId?: number; url?: string; at?: number } | undefined;
  if (!selection || !selection.text || !selection.at ||
      Date.now() - selection.at > 5 * 60_000) return;
  if (selection.tabId !== activeTabId ||
      (candidatePdfUrl(selection.url) !== activePdfUrl && tabIdentity(selection.url) !== tabUrl)) return;
  const selectedTabId = activeTabId;
  askInput.value = "请解释论文中选中的这段话，并联系上下文：\n\n“" +
    selection.text.slice(0, 1600) + "”";
  checkpointWorkspace();
  await chrome.storage.session.remove("paperpeek.selection");
  if (activeTabId === selectedTabId) setView("ask");
}
document.querySelectorAll<HTMLButtonElement>(".tab").forEach(tab => {
  tab.addEventListener("click", () => setView(tab.dataset.tab || "overview"));
  tab.addEventListener("keydown", event => {
    const tabs = [...document.querySelectorAll<HTMLButtonElement>(".tab")];
    const index = tabs.indexOf(tab);
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = tabs[(index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
    setView(next.dataset.tab || "overview");
    next.focus();
  });
});
settingsToggle.addEventListener("click", () => {
  const open = currentView !== "settings";
  setView(open ? "settings" : lastReadingView);
  if (open && keyInput.value && providerInput.value !== "gemini")
    void refreshModelCatalog();
});
settingsBack.addEventListener("click", () => setView(lastReadingView));
emptyAction.addEventListener("click", () => {
  if (emptyAction.dataset.action === "settings") setView("settings");
  else if (emptyAction.dataset.action === "file-access") openFileAccessSettings();
  else void refreshActiveTab(true);
});
fileAccessBtn.addEventListener("click", openFileAccessSettings);
function openFileAccessSettings(): void {
  void chrome.tabs.create({ url: "chrome://extensions/?id=" + chrome.runtime.id });
}
analyzeBtn.addEventListener("click", () => void analyzeCurrent());
detectBtn.addEventListener("click", () => void refreshActiveTab(true));
uploadBtn.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (file) void openLocal(file);
  fileInput.value = "";
});
sourceChooseBtn.addEventListener("click", () => {
  if (sourceSelect.value) usePdfSource(sourceSelect.value);
});
pasteUrlForm.addEventListener("submit", event => {
  event.preventDefault();
  const url = pasteUrlInput.value.trim();
  if (!allowedPdfSource(url)) {
    showStatus("请填写 HTTPS PDF 地址，或使用顶部按钮选择本地文件。", true);
    return;
  }
  usePdfSource(url);
  pasteUrlInput.value = "";
});
for (const preset of PROMPT_PRESETS) {
  const button = create("button", "prompt-row");
  button.type = "button";
  button.title = preset.description;
  button.append(create("span", "", preset.label));
  button.append(create("span", "", preset.description + " ↗"));
  button.addEventListener("click", () => {
    askInput.value = preset.prompt;
    setView("ask");
    askInput.focus();
  });
  presetList.append(button);
}
askForm.addEventListener("submit", event => {
  event.preventDefault();
  const question = askInput.value.trim();
  if (!question) return;
  void ask(question);
});
askInput.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault(); askForm.requestSubmit();
  }
});
askInput.addEventListener("input", () => {
  // Persist unsent questions too; tab switches force an immediate checkpoint.
  if (draftSaveTimer) clearTimeout(draftSaveTimer);
  draftSaveTimer = setTimeout(() => checkpointWorkspace(), 350);
});

providerInput.addEventListener("change", () => {
  // Preserve unsaved drafts without copying another provider's key.
  credentialDrafts[previousFormProvider] = formCredentials(previousFormProvider);
  const provider = providerInput.value as Provider;
  void loadProviderForm(provider).catch(() => showStatus("无法读取模型设置。", true));
});
modelSelect.addEventListener("change", () => {
  if (modelSelect.value !== "__custom__") {
    modelInput.value = modelSelect.value;
    renderReasoningOptions();
  }
  updateModelInputVisibility();
});
modelInput.addEventListener("input", () => renderReasoningOptions());
refreshModelsBtn.addEventListener("click", () => void refreshModelCatalog());
keyInput.addEventListener("blur", () => {
  const provider = providerInput.value as Provider;
  if (keyInput.value.trim() && provider !== "gemini")
    void refreshModelCatalog();
});
settingsForm.addEventListener("submit", event => {
  event.preventDefault();
  const next = formCredentials();
  if (!next.model || !next.apiKey) {
    showStatus("请填写模型 ID 和当前服务商的 API Key。", true);
    return;
  }
  void saveCredentials(next).then(() => {
    credentials = next;
    credentialDrafts[next.provider] = next;
    renderPaperState();
    renderOverview();
    setView(lastReadingView);
    showStatus("已保存 " + next.provider + " 的模型与 Key 设置。");
  }).catch(() => showStatus("无法保存设置。", true));
});
testBtn.addEventListener("click", () => {
  if (busy) return;
  const input = formCredentials();
  if (!input.apiKey || !input.model) {
    showStatus("请先提供模型和 API Key。", true);
    return;
  }
  setBusy(true);
  showStatus("正在验证模型是否支持当前请求…");
  void generateText({ ...input, prompt: "Reply with OK only." })
    .then(() => showStatus("模型生成测试通过。"))
    .catch(error => showStatus(error instanceof Error ? error.message : "连接失败。", true))
    .finally(() => setBusy(false));
});
clearKeyBtn.addEventListener("click", () => {
  const provider = providerInput.value as Provider;
  void forgetProviderKey(provider).then(() => {
    keyInput.value = "";
    rememberInput.checked = false;
    if (credentials.provider === provider) credentials.apiKey = "";
    delete credentialDrafts[provider];
    renderPaperState();
    showStatus("已清除 " + provider + " 保存的 API Key。");
  }).catch(() => showStatus("清除 Key 失败。", true));
});
cardModeBtn.addEventListener("click", () => {
  if (!cardText.value) return;
  cardSourceMode = !cardSourceMode;
  renderCard();
});
byId("copyBtn").addEventListener("click", () => {
  if (!cardText.value) { showStatus("请先生成论文概览。", true); return; }
  void navigator.clipboard.writeText(cardText.value)
    .then(() => showStatus("Markdown 已复制到剪贴板。"))
    .catch(() => showStatus("复制失败，可以手动选中文本。", true));
});
byId("downloadBtn").addEventListener("click", () => {
  if (!paper || !cardText.value) { showStatus("请先生成论文概览。", true); return; }
  const blob = new Blob([cardText.value], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = create("a");
  anchor.href = url; anchor.download = markdownFilename(paper.title);
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
chrome.tabs.onActivated.addListener(() => void refreshActiveTab());
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (tabId !== visibleTabId) return;
  if (info.url) void refreshActiveTab();
  else if (info.status === "complete") void refreshActiveTab(false, true);
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && changes["paperpeek.selection"]) void acceptSelection();
  if (area === "session" && activeReadingSession && changes[selectionKey(activeReadingSession.sessionId)]) void consumeReaderSelection();
});
chrome.tabs.onRemoved.addListener(tabId => {
  if (activeReadingSession && (tabId === activeReadingSession.sourceTabId || tabId === activeReadingSession.readerTabId)) {
    const owner = activeReadingSession.workspaceTabId;
    void loopMessage<{ deleteWorkspaceTabId?: number }>({ type: 'reader-detach', tabId }).then(async result => {
      if (!(await sessionForWorkspace(owner))) { pendingTabs.delete(owner); await workspaces.close(owner); }
      await refreshActiveTab();
    }); return;
  }
  pendingTabs.delete(tabId);
  void workspaces.close(tabId).catch(() => undefined);
  if (activeTabId === tabId) {
    // The document was closed: discard the dead tab without checkpointing it.
    if (draftSaveTimer) clearTimeout(draftSaveTimer);
    activeTabId = undefined;
    tabUrl = "";
    activePdfUrl = null;
    paper = null;
    digest = null;
    conversation = [];
    askInput.value = "";
    cardText.value = "";
    void refreshActiveTab();
  }
});

async function init(): Promise<void> {
  try {
    credentials = await loadCredentials();
    applyCredentials(credentials);
    try {
      readerSettings = await loadReaderSettings();
      byId<HTMLSelectElement>('readerTrigger').value = readerSettings.trigger;
      byId<HTMLInputElement>('readerTranslationContext').checked = readerSettings.translationContext;
      byId<HTMLSelectElement>('readerOpenMode').value = readerSettings.openMode;
    } catch { /* Defaults remain available if settings cannot be read. */ }
    await refreshActiveTab(false, true);
    await acceptSelection();
  } catch {
    showStatus("浏览器存储或标签页访问失败，请重新打开插件。", true);
  }
  renderOverview();
  renderChat();
  // The last reading destination is scoped to the restored tab.
  setView(lastReadingView);
}
async function readInPaperPeek(page?: number, quote?: string, position?: ReadingPosition, mode = readerSettings.openMode, sourceAnchor?: Omit<PdfAnchor, 'sessionId' | 'documentId'>): Promise<void> {
  if (busy) { showStatus('当前请求还在处理中，请完成后再跳转。'); return; }
  if (activeTabId === undefined || visibleTabId === undefined) return;
  const origin = activeTabId;
  const sourceTab = visibleTabId, sourceUrl = tabUrl;
  const stillHere = () => activeTabId === origin && visibleTabId === sourceTab && sourceUrl === tabUrl;
  setBusy(true, origin);
  document.querySelectorAll<HTMLDetailsElement>('.reader-open-options').forEach(menu => { menu.open = false; });
  try {
    if (!paper) {
      if (!activePdfUrl) throw new Error('请先选择 PDF 或本地文件。');
      const source = activePdfUrl;
      if (!(await requestHostAccess(source))) throw new Error('需要授权此 PDF 网站。');
      if (!stillHere()) return;
      const bytes = await fetchPdf(source);
      const loaded = await parsePdf(bytes, source);
      if (!(await acceptParsedPaper(origin, loaded, source))) return;

      if (!stillHere()) return;
    }
    if (!paper?.documentId) throw new Error('此旧会话尚无内容指纹，请重新加载 PDF 后开启阅读器。');
    const target = paper;
    const sourceId = activeReadingSession?.sourceTabId ?? sourceTab;
    const snapshot = currentWorkspaceSnapshot();
    if (snapshot) await workspaces.save(snapshot);
    if (!stillHere() || paper?.id !== target.id) return;
    await openReader(origin, target.documentId!, target.sourceUrl, sourceUrl, sourceId,
      sourceAnchor || (page === undefined ? undefined : { pageNumber: page, exactQuote: quote, verification: quote ? 'quote-verified' : 'model-hint' }), position, mode);
    // Let refresh load the new owner and its busy state together, even when activation races the reply.
    await refreshActiveTab();
  } catch (error) {
    if (stillHere()) showStatus(error instanceof Error ? error.message : '阅读器打开失败。原网页和分析已保留。', true);
  } finally { setBusy(false, origin); }
}

function citationCard(selected: ReadingSelection, removable = false): HTMLElement {
  const card = create('section', 'citation-card');
  card.append(create('span', 'citation-title', `${paper?.title || '当前论文'} · PDF 第 ${selected.pageStart}${selected.pageEnd === selected.pageStart ? '' : '–' + selected.pageEnd} 页`),
    create('blockquote', '', selected.text));
  const back = create('button', 'button button-secondary', '返回原文');
  back.type = 'button';
  back.onclick = () => {
    if (selected.documentId !== paper?.documentId) { showStatus('请先打开此引用对应的 PDF。原文摘录已保留。', true); return; }
    const { pageNumber, exactQuote, prefix, suffix, verification } = selected.anchor;
    void readInPaperPeek(undefined, undefined, undefined, readerSettings.openMode, { pageNumber, exactQuote, prefix, suffix, verification });
  };
  card.append(back);
  if (selected.position) {
    const position = create('button', 'button button-ghost', '返回阅读位置');
    position.type = 'button';
    position.onclick = () => {
      if (selected.documentId !== paper?.documentId) { showStatus('请先打开此引用对应的 PDF。', true); return; }
      void readInPaperPeek(undefined, undefined, selected.position);
    };
    card.append(position);
  }
  if (removable) {
    const remove = create('button', 'button button-ghost', '移除引用');
    remove.type = 'button';
    remove.onclick = () => { draftSelections = draftSelections.filter(item => item !== selected); renderSelectionDraft(); checkpointWorkspace(); void consumeReaderSelection(); };
    card.append(remove);
  }
  return card;
}

function renderSelectionDraft(): void {
  selectionDraft.replaceChildren();
  selectionDraft.hidden = !draftSelections.length;
  for (const selected of draftSelections) selectionDraft.append(citationCard(selected, true));
}

function sameCitation(a: ReadingSelection, b: ReadingSelection): boolean {
  return a.documentId === b.documentId && a.pageStart === b.pageStart && a.pageEnd === b.pageEnd && a.text === b.text &&
    a.anchor.pageNumber === b.anchor.pageNumber && a.anchor.exactQuote === b.anchor.exactQuote &&
    a.anchor.prefix === b.anchor.prefix && a.anchor.suffix === b.anchor.suffix && a.anchor.verification === b.anchor.verification;
}

async function consumeReaderSelection(): Promise<void> {
  if (!activeReadingSession || !paper || activeTabId === undefined) return;
  const session = activeReadingSession;
  const owner = activeTabId, target = paper;
  const request = (await chrome.storage.session.get(selectionKey(session.sessionId)))[selectionKey(session.sessionId)] as SelectionRequest | undefined;
  if (!request || request.requestId === handledSelection || activeReadingSession?.sessionId !== session.sessionId || !isCurrentPaper(owner, target.id) ||
      !paperCitations([request.selection], target).length) return;
  if (busy) { showStatus('引用已保留，当前请求完成后加入草稿。'); return; }
  const duplicate = draftSelections.some(s => sameCitation(s, request.selection));
  const addition = request.action === 'cite' ? request.draftText : undefined;
  const append = (draft: string) => addition ? (draft ? draft + '\n\n' : '') + addition : draft;
  const overLimit = append(askInput.value).length > askInput.maxLength;
  if (overLimit || (!duplicate && (draftSelections.length >= 8 || draftSelections.reduce((n, s) => n + s.text.length, 0) + request.selection.text.length > 24000))) {
    setView('ask');
    const retry = create('button', 'button button-secondary', '重新加入');
    retry.onclick = () => void consumeReaderSelection();
    const cancel = create('button', 'button button-ghost', '取消本次加入');
    cancel.onclick = async () => {
      const result = await loopMessage<{ consumed: boolean }>({ type:'reader-consume', sessionId:session.sessionId, requestId:request.requestId });
      if (result.consumed && isCurrentPaper(owner,target.id)) { pendingSelection.hidden = true; showStatus('已取消，原草稿和局部讨论已保留。'); }
    };
    pendingSelection.replaceChildren(create('p','', overLimit
      ? '加入问答会超过 3,000 字符。请先精简草稿再重试。'
      : '草稿最多包含 8 处引用或 24,000 字符。请先移除部分引用再重试。'), retry, cancel);
    pendingSelection.hidden = false;
    return;
  }
  const claim = await loopMessage<{ consumed: boolean }>({ type: 'reader-consume', sessionId: session.sessionId, requestId: request.requestId });
  if (!claim.consumed) return;
  if (activeReadingSession?.sessionId !== session.sessionId || !isCurrentPaper(owner, target.id)) {
    await workspaces.updatePaper(owner, target.id, ws => {
      const refs = ws.selections || (ws.selection ? [ws.selection] : []);
      if (!refs.some(item => sameCitation(item, request.selection))) refs.push(request.selection);
      if (append(ws.draft).length <= askInput.maxLength) ws.draft = append(ws.draft);
      ws.selections = refs; ws.selection = undefined; ws.view = 'ask';
    });
    return;
  }
  handledSelection = request.requestId;
  pendingSelection.hidden = true;
  if (!draftSelections.some(s => sameCitation(s, request.selection))) draftSelections.push(request.selection);
  const nextDraft = append(askInput.value);
  const fits = nextDraft.length <= askInput.maxLength;
  if (fits) askInput.value = nextDraft;
  renderSelectionDraft(); setView('ask'); checkpointWorkspace();
  if (request.action === 'translate') await translateSelection(request.selection);
  else {
    showStatus(!fits ? '仅加入引用。草稿已满，请从局部讨论重新加入问答。' :
      addition ? '已追加所选问答和原文引用，请编辑后发送。' : '引用已加入草稿；原问题已保留，确认后发送。', !fits);
    askInput.focus();
  }
}

async function translateSelection(selection: ReadingSelection): Promise<void> {
  if (!paper || activeTabId === undefined) return;
  if (!credentials.apiKey.trim()) { setView('settings'); showStatus('请先配置服务商，再在原文点击“译”。选区已保留。'); return; }
  const target = paper, owner = activeTabId;
  conversation.push({ role: 'user', text: `翻译此选区。`, citations: [structuredClone(selection)] });
  checkpointWorkspace(); renderChat(); setBusy(true, owner); showStatus('正在翻译选区……');
  try {
    const answer = await generateText(currentRequest(translationPrompt(target, selection)));
    await updatePaperResult(owner, target.id, ws => { ws.conversation.push({ role: 'assistant', text: answer }); });
    if (isCurrentPaper(owner, target.id)) showStatus('译文已保留，可继续追问或返回原文。');
  } catch (error) {
    if (isCurrentPaper(owner, target.id)) showStatus(error instanceof Error ? error.message : '翻译失败，可重试。', true);
  } finally { setBusy(false, owner); }
}

// Only the registered Reader gets the temporary URL. PDF bytes never enter Chrome messages.
chrome.runtime.onMessage?.addListener((message, sender, respond) => {
  if (message?.type !== 'reader-bytes' || sender.id !== chrome.runtime.id ||
      !sender.url?.startsWith(chrome.runtime.getURL('reader.html'))) return;
  void getReadingSession(message.sessionId).then(session => {
    if (!session || session.documentId !== message.documentId || session.readerTabId !== sender.tab?.id) { respond({}); return; }
    const objectUrl = localPdfUrls.get(session.documentId);
    respond(objectUrl ? { objectUrl } : {});
  }).catch(() => respond({}));
  return true;
});

openReaderBtn.addEventListener("click", () => void readInPaperPeek());
byId('openReaderHere').addEventListener('click', () => void readInPaperPeek(undefined, undefined, undefined, 'current-tab'));
byId('openReaderNew').addEventListener('click', () => void readInPaperPeek(undefined, undefined, undefined, 'new-tab'));
byId('readerSettingsForm').addEventListener('submit', event => {
  event.preventDefault();
  const trigger = byId<HTMLSelectElement>('readerTrigger').value as ReaderSettings['trigger'];
  const openMode = byId<HTMLSelectElement>('readerOpenMode').value as ReaderSettings['openMode'];
  const translationContext = byId<HTMLInputElement>('readerTranslationContext').checked;
  void saveReaderSettings({ trigger, openMode, translationContext }).then(next => {
    readerSettings = next;
    showStatus('阅读设置已保存。');
  }).catch(() => showStatus('阅读设置保存失败，请重试。', true));
});
void init();
