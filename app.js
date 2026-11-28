import { SAMPLE_DATASETS } from './sample-data.js';
import {
  DEFAULT_MODEL,
  AGENT_IDS,
  PULSE_AGENT_IDS,
  AGENT_STATUS,
  resolveActiveModel,
  migrateStoredModelId,
  runMultiAgentPipeline,
  runPulsePipeline,
} from './agents.js';

const STORAGE_KEYS = {
  API_KEY: 'adma_gemini_api_key',
  MODEL_NAME: 'adma_gemini_model',
};

const MAX_PREVIEW_ROWS = 10;

const PROXY_BUSY_MESSAGE =
  'Server gratis lagi rame banget nih. Tunggu sebentar, atau pakai Gemini API Key gratismu sendiri di Settings biar langsung lancar!';

// Studio Chart Palette
const STUDIO_PALETTE = ['#6366f1', '#2dd4bf', '#fbbf24', '#fb7185', '#60a5fa', '#94a3b8'];

// Pulse Cobalt & Acid Lime Chart Palette
const PULSE_PALETTE = ['#2546F0', '#0D9488', '#111827', '#F43F5E', '#38BDF8', '#D9F99D'];
const PULSE_LINE_STYLES = [
  { border: '#2546F0', fillTop: 'rgba(37, 70, 240, 0.14)', pointBg: '#2546F0', dash: [] },
  { border: '#111827', fillTop: 'rgba(17, 24, 39, 0.05)', pointBg: '#D9F99D', dash: [] },
  { border: '#0D9488', fillTop: 'rgba(13, 148, 136, 0.08)', pointBg: '#0D9488', dash: [5, 4] },
  { border: '#F43F5E', fillTop: 'rgba(244, 63, 94, 0.08)', pointBg: '#F43F5E', dash: [3, 3] },
];

const state = {
  appMode: 'pulse', // 'pulse' | 'studio'
  apiKey: '',
  modelName: DEFAULT_MODEL,

  pulse: {
    isRunning: false,
    logsOpen: false,
    deepDiveOpen: false,
    activeTab: 'segments',
    logCount: 0,
    agentPayloads: {
      [PULSE_AGENT_IDS.SCOUT]: null,
      [PULSE_AGENT_IDS.STRATEGIST]: null,
      [PULSE_AGENT_IDS.STORYTELLER]: null,
    },
    lastReport: null,
    charts: { primary: null, secondary: null },
  },

  studio: {
    dataset: null,
    isRunning: false,
    logsOpen: false,
    workbenchOpen: false,
    activeWbTab: 'sql',
    logCount: 0,
    agentPayloads: {
      [AGENT_IDS.ARCHITECT]: null,
      [AGENT_IDS.STRATEGIST]: null,
      [AGENT_IDS.VISUALIZER]: null,
    },
    agentStatuses: {
      [AGENT_IDS.ARCHITECT]: AGENT_STATUS.IDLE,
      [AGENT_IDS.STRATEGIST]: AGENT_STATUS.IDLE,
      [AGENT_IDS.VISUALIZER]: AGENT_STATUS.IDLE,
    },
    lastReport: null,
    charts: { primary: null, secondary: null },
  },
};

const dom = {};
let scrollRevealObserver = null;
let readingProgressRaf = null;
let activeAbortController = null;
let activeRunToken = 0;
let pushedResultsHistoryDepth = 0;
let suppressNextPopState = false;

function abortActivePipeline() {
  activeRunToken += 1;
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  if (state.pulse.isRunning) {
    state.pulse.isRunning = false;
    if (dom.btnPulseLaunch) dom.btnPulseLaunch.disabled = false;
    if (dom.btnPulseRerun) dom.btnPulseRerun.disabled = false;
    if (dom.btnPulseNew) dom.btnPulseNew.disabled = false;
    if (dom.pulseLaunchLabel) dom.pulseLaunchLabel.textContent = 'Cek Radar →';
  }
  if (state.studio.isRunning) {
    state.studio.isRunning = false;
    if (dom.btnLaunchPipeline) dom.btnLaunchPipeline.disabled = false;
    if (dom.btnRerunPipeline) dom.btnRerunPipeline.disabled = false;
    if (dom.btnNewAnalysis) dom.btnNewAnalysis.disabled = false;
    if (dom.launchBtnText) dom.launchBtnText.textContent = 'Jalankan Lab →';
  }
}

function pushResultsHistory(appMode) {
  const cur = window.history.state;
  if (cur?.view === 'results' && cur?.appMode === appMode) {
    window.history.replaceState({ appMode, view: 'results' }, '');
    return;
  }
  pushedResultsHistoryDepth += 1;
  window.history.pushState({ appMode, view: 'results' }, '');
}

function syncBackToEntryHistory(appMode) {
  if (pushedResultsHistoryDepth > 0 && window.history.state?.view === 'results') {
    pushedResultsHistoryDepth = Math.max(0, pushedResultsHistoryDepth - 1);
    suppressNextPopState = true;
    window.history.back();
  } else {
    window.history.replaceState({ appMode, view: 'entry' }, '');
  }
}

function revealElement(el) {
  if (!el || el.classList.contains('is-revealed')) return;
  el.classList.add('is-revealed');
  if (scrollRevealObserver) {
    scrollRevealObserver.unobserve(el);
  }
}

function initScrollRevealObserver() {
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion || typeof window.IntersectionObserver !== 'function') {
    document
      .querySelectorAll('[data-scroll-reveal], .scroll-reveal')
      .forEach((el) => el.classList.add('is-revealed'));
    return;
  }

  scrollRevealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-revealed');
        observer.unobserve(entry.target);
      });
    },
    {
      threshold: 0.06,
      rootMargin: '0px 0px -18px 0px',
    }
  );
}

function observeReveals(rootEl = document) {
  if (!rootEl) return;
  const scope = rootEl instanceof Element || rootEl instanceof Document ? rootEl : document;
  const targets = [];
  if (scope instanceof Element && scope.matches('[data-scroll-reveal], .scroll-reveal')) {
    targets.push(scope);
  }
  scope.querySelectorAll('[data-scroll-reveal], .scroll-reveal').forEach((el) => {
    targets.push(el);
  });

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const queued = [];

  targets.forEach((el) => {
    if (el.classList.contains('is-revealed')) return;
    if (el.classList.contains('hidden') || el.closest('.hidden')) return;

    if (reducedMotion || !scrollRevealObserver) {
      revealElement(el);
      return;
    }

    if (el.dataset.revealObserved !== '1') {
      el.dataset.revealObserved = '1';
      scrollRevealObserver.observe(el);
    }
    queued.push(el);
  });

  if (queued.length > 0) {
    // Failsafe timeout so dynamically rendered cards in/near viewport never stay stuck at opacity: 0
    setTimeout(() => {
      const vh = window.innerHeight || document.documentElement.clientHeight || 800;
      queued.forEach((el) => {
        if (el.classList.contains('is-revealed') || el.closest('.hidden')) return;
        const rect = el.getBoundingClientRect();
        if (rect.top <= vh + 64 || rect.height === 0 || document.visibilityState === 'hidden') {
          revealElement(el);
        }
      });
    }, 700);
  }
}

function resetSectionReveals(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll('[data-scroll-reveal], .scroll-reveal').forEach((el) => {
    if (scrollRevealObserver) scrollRevealObserver.unobserve(el);
    el.classList.remove('is-revealed');
    delete el.dataset.revealObserved;
    delete el.dataset.scrollFailsafe;
  });
}

function triggerViewCrossfade(targetEl) {
  if (!targetEl) return;
  document.body.classList.remove('is-initial-load');
  targetEl.classList.remove('view-crossfade');
  void targetEl.offsetWidth;
  targetEl.classList.add('view-crossfade');
  const cleanup = () => targetEl.classList.remove('view-crossfade');
  targetEl.addEventListener('animationend', cleanup, { once: true });
  setTimeout(cleanup, 400);
}

function isResultsViewActive() {
  if (state.appMode === 'pulse') {
    return Boolean(dom.pulseViewResults && !dom.pulseViewResults.classList.contains('hidden'));
  }
  return Boolean(dom.viewResults && !dom.viewResults.classList.contains('hidden'));
}

function syncReadingProgress() {
  if (!dom.readingProgressTrack || !dom.readingProgressBar) return;
  if (!isResultsViewActive()) {
    dom.readingProgressTrack.classList.remove('is-active');
    dom.readingProgressBar.style.transform = 'scaleX(0)';
    return;
  }

  dom.readingProgressTrack.classList.add('is-active');
  const docEl = document.documentElement;
  const maxScroll = docEl.scrollHeight - window.innerHeight;
  const ratio = maxScroll > 8 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
  dom.readingProgressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;

  // Scroll failsafe so scrolled-to cards never stay stuck at opacity: 0
  const activeRoot = state.appMode === 'pulse' ? dom.pulseViewResults : dom.viewResults;
  if (activeRoot) {
    const vh = window.innerHeight || docEl.clientHeight || 800;
    activeRoot
      .querySelectorAll('[data-scroll-reveal]:not(.is-revealed), .scroll-reveal:not(.is-revealed)')
      .forEach((el) => {
        if (el.closest('.hidden') || el.dataset.scrollFailsafe === '1') return;
        const rect = el.getBoundingClientRect();
        if (rect.top <= vh + 16) {
          el.dataset.scrollFailsafe = '1';
          setTimeout(() => revealElement(el), 320);
        }
      });
  }
}

function scheduleReadingProgressSync() {
  if (readingProgressRaf !== null) return;
  readingProgressRaf = requestAnimationFrame(() => {
    readingProgressRaf = null;
    syncReadingProgress();
  });
}

function cacheDom() {
  dom.navBrandReset = document.getElementById('nav-brand-reset');
  dom.appModePulse = document.getElementById('app-mode-pulse');
  dom.appModeStudio = document.getElementById('app-mode-studio');
  dom.connectionStatusPill = document.getElementById('connection-status-pill');
  dom.connectionStatusDot = document.getElementById('connection-status-dot');
  dom.connectionStatusText = document.getElementById('connection-status-text');
  dom.btnExportMd = document.getElementById('btn-export-md');
  dom.btnOpenSettings = document.getElementById('btn-open-settings');
  dom.activeModelPill = document.getElementById('active-model-pill');
  dom.readingProgressTrack = document.getElementById('reading-progress-track');
  dom.readingProgressBar = document.getElementById('reading-progress-bar');

  dom.modePulseShell = document.getElementById('mode-pulse-shell');
  dom.modeStudioShell = document.getElementById('mode-studio-shell');

  // Pulse DOM
  dom.pulseViewEntry = document.getElementById('pulse-view-entry');
  dom.pulseViewResults = document.getElementById('pulse-view-results');
  dom.pulseQuestionInput = document.getElementById('pulse-question-input');
  dom.btnPulseLaunch = document.getElementById('btn-pulse-launch');
  dom.pulseLaunchLabel = document.getElementById('pulse-launch-label');
  dom.pulseActiveQuestion = document.getElementById('pulse-active-question');
  dom.btnPulseBack = document.getElementById('btn-pulse-back');
  dom.pulsePipelineBadge = document.getElementById('pulse-pipeline-badge');
  dom.btnPulseLogs = document.getElementById('btn-pulse-logs');
  dom.pulseLogsLabel = document.getElementById('pulse-logs-label');
  dom.pulseLogCount = document.getElementById('pulse-log-count');
  dom.btnPulseRerun = document.getElementById('btn-pulse-rerun');
  dom.btnPulseNew = document.getElementById('btn-pulse-new');
  dom.pulseLogsDrawer = document.getElementById('pulse-logs-drawer');
  dom.pulseLogStream = document.getElementById('pulse-log-stream');
  dom.pulseErrorBanner = document.getElementById('pulse-error-banner');
  dom.pulseErrorMessage = document.getElementById('pulse-error-message');
  dom.btnPulseErrorSettings = document.getElementById('btn-pulse-error-settings');
  dom.pulseLoadingState = document.getElementById('pulse-loading-state');
  dom.pulseLoadingHint = document.getElementById('pulse-loading-hint');

  dom.pulseSectionVibe = document.getElementById('pulse-section-vibe');
  dom.pulseMarketStatus = document.getElementById('pulse-market-status');
  dom.pulseTldrText = document.getElementById('pulse-tldr-text');
  dom.pulseStatsGrid = document.getElementById('pulse-stats-grid');

  dom.pulseSectionCharts = document.getElementById('pulse-section-charts');
  dom.pulseChartPrimaryTitle = document.getElementById('pulse-chart-primary-title');
  dom.pulseChartPrimaryCaption = document.getElementById('pulse-chart-primary-caption');
  dom.pulseChartPrimaryCanvas = document.getElementById('pulse-chart-primary');
  dom.pulseChartSecondaryTitle = document.getElementById('pulse-chart-secondary-title');
  dom.pulseChartSecondaryCaption = document.getElementById('pulse-chart-secondary-caption');
  dom.pulseChartSecondaryCanvas = document.getElementById('pulse-chart-secondary');

  dom.pulseSectionReality = document.getElementById('pulse-section-reality');
  dom.pulseOpportunitiesList = document.getElementById('pulse-opportunities-list');
  dom.pulseChallengesList = document.getElementById('pulse-challenges-list');

  dom.btnPulseDeepdive = document.getElementById('btn-pulse-deepdive');
  dom.pulseDeepdiveMeta = document.getElementById('pulse-deepdive-meta');
  dom.pulseDeepdiveLabel = document.getElementById('pulse-deepdive-label');
  dom.pulseDeepdiveChevron = document.getElementById('pulse-deepdive-chevron');
  dom.pulseDeepdiveBody = document.getElementById('pulse-deepdive-body');
  dom.pulseSegmentTableBody = document.getElementById('pulse-segment-table-body');
  dom.pulsePlayersList = document.getElementById('pulse-players-list');
  dom.pulseMethodologyList = document.getElementById('pulse-methodology-list');
  dom.pulseJson1 = document.getElementById('pulse-json-1');
  dom.pulseJson2 = document.getElementById('pulse-json-2');
  dom.pulseJson3 = document.getElementById('pulse-json-3');

  // Lab (Studio) DOM
  dom.viewEntry = document.getElementById('view-entry');
  dom.viewResults = document.getElementById('view-results');
  dom.csvDropzone = document.getElementById('csv-dropzone');
  dom.csvFileInput = document.getElementById('csv-file-input');
  dom.labRawDataInput = document.getElementById('lab-raw-data-input');
  dom.btnAttachCsv = document.getElementById('btn-attach-csv');
  dom.datasetStatusChip = document.getElementById('dataset-status-chip');
  dom.datasetChipName = document.getElementById('dataset-chip-name');
  dom.btnClearDataset = document.getElementById('btn-clear-dataset');
  dom.dropHintText = document.getElementById('drop-hint-text');
  dom.businessGoalInput = document.getElementById('business-goal-input');
  dom.btnResetLab = document.getElementById('btn-reset-lab');
  dom.btnLaunchPipeline = document.getElementById('btn-launch-pipeline');
  dom.launchBtnText = document.getElementById('launch-btn-text');

  dom.activeDatasetLabel = document.getElementById('active-dataset-label');
  dom.btnStudioBack = document.getElementById('btn-studio-back');
  dom.activeGoalLabel = document.getElementById('active-goal-label');
  dom.btnRerunPipeline = document.getElementById('btn-rerun-pipeline');
  dom.btnNewAnalysis = document.getElementById('btn-new-analysis');
  dom.pipelineOverallBadge = document.getElementById('pipeline-overall-badge');
  dom.btnToggleLogs = document.getElementById('btn-toggle-logs');
  dom.toggleLogsLabel = document.getElementById('toggle-logs-label');
  dom.totalLogCount = document.getElementById('total-log-count');
  dom.agentLogsDrawer = document.getElementById('agent-logs-drawer');
  dom.unifiedLogStream = document.getElementById('unified-log-stream');
  dom.connector12 = document.getElementById('connector-1-2');
  dom.connector23 = document.getElementById('connector-2-3');

  dom.studioErrorBanner = document.getElementById('studio-error-banner');
  dom.studioErrorMessage = document.getElementById('studio-error-message');
  dom.btnStudioErrorSettings = document.getElementById('btn-studio-error-settings');
  dom.analysisLoadingState = document.getElementById('analysis-loading-state');
  dom.loadingStageHint = document.getElementById('loading-stage-hint');
  dom.sectionVerdict = document.getElementById('section-verdict');
  dom.verdictModeBadge = document.getElementById('verdict-mode-badge');
  dom.executiveSummaryText = document.getElementById('executive-summary-text');
  dom.kpiGrid = document.getElementById('kpi-grid');

  dom.sectionCharts = document.getElementById('section-charts');
  dom.chartRecommendationNote = document.getElementById('chart-recommendation-note');
  dom.chartPrimaryTitle = document.getElementById('chart-primary-title');
  dom.chartPrimarySubtitle = document.getElementById('chart-primary-subtitle');
  dom.chartPrimaryCanvas = document.getElementById('chart-primary');
  dom.chartSecondaryTitle = document.getElementById('chart-secondary-title');
  dom.chartSecondarySubtitle = document.getElementById('chart-secondary-subtitle');
  dom.chartSecondaryCanvas = document.getElementById('chart-secondary');

  dom.sectionInsights = document.getElementById('section-insights');
  dom.insightsList = document.getElementById('insights-list');

  dom.btnToggleWorkbench = document.getElementById('btn-toggle-workbench');
  dom.workbenchMetaPill = document.getElementById('workbench-meta-pill');
  dom.workbenchToggleLabel = document.getElementById('workbench-toggle-label');
  dom.workbenchChevron = document.getElementById('workbench-chevron');
  dom.workbenchBody = document.getElementById('workbench-body');

  dom.healthScoreValue = document.getElementById('health-score-value');
  dom.healthScoreBar = document.getElementById('health-score-bar');
  dom.auditSummaryPill = document.getElementById('audit-summary-pill');
  dom.auditNotesContainer = document.getElementById('audit-notes-container');
  dom.cleaningSqlOutput = document.getElementById('cleaning-sql-output');
  dom.analysisSqlOutput = document.getElementById('analysis-sql-output');
  dom.btnCopyCleaningSql = document.getElementById('btn-copy-cleaning-sql');
  dom.btnCopyAnalysisSql = document.getElementById('btn-copy-analysis-sql');
  dom.dataAuditBody = document.getElementById('data-audit-body');

  dom.jsonView1 = document.getElementById('json-view-agent-1');
  dom.jsonView2 = document.getElementById('json-view-agent-2');
  dom.jsonView3 = document.getElementById('json-view-agent-3');

  dom.previewMetaBadge = document.getElementById('preview-meta-badge');
  dom.previewTableHead = document.getElementById('preview-table-head');
  dom.previewTableBody = document.getElementById('preview-table-body');

  // Settings Modal & Toast
  dom.settingsModal = document.getElementById('settings-modal');
  dom.settingsForm = document.getElementById('settings-form');
  dom.inputApiKey = document.getElementById('input-api-key');
  dom.inputModelName = document.getElementById('input-model-name');
  dom.btnToggleKeyVisibility = document.getElementById('btn-toggle-key-visibility');
  dom.btnCloseSettings = document.getElementById('btn-close-settings');
  dom.btnCancelSettings = document.getElementById('btn-cancel-settings');
  dom.btnClearSettings = document.getElementById('btn-clear-settings');
  dom.toastContainer = document.getElementById('toast-container');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatScannableSummary(rawText) {
  const escaped = escapeHtml(rawText || '');
  return escaped.replace(
    /(&quot;[^&]+&quot;|[+-]?\d[\d,]*(?:\.\d+)?(?:%|\/100))/g,
    '<strong class="font-semibold text-zinc-50 tabular-nums">$1</strong>'
  );
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast-item pointer-events-auto rounded-lg px-3.5 py-2.5 text-xs shadow-xl';
  toast.textContent = message;
  dom.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.16s ease';
    setTimeout(() => toast.remove(), 180);
  }, 2600);
}

async function copyText(text, toastMessage = 'Copied') {
  if (!text || !text.trim()) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  showToast(toastMessage);
}

function getRouteBadgeText() {
  return state.apiKey.trim().length > 0 ? 'Live · Your Key' : 'Live · Free';
}

function syncNavbarButtons() {
  const isPulse = state.appMode === 'pulse';

  if (isPulse) {
    dom.appModePulse.className =
      'px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors bg-[#111827] text-[#D9F99D]';
    dom.appModeStudio.className =
      'px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors text-[#4B5563] hover:text-[#111827]';
  } else {
    dom.appModeStudio.className =
      'px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors bg-indigo-500 text-white';
    dom.appModePulse.className =
      'px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors text-zinc-400 hover:text-zinc-200';
  }

  const hasKey = state.apiKey.trim().length > 0;
  dom.connectionStatusText.textContent = getRouteBadgeText();
  dom.connectionStatusDot.className = hasKey
    ? 'w-1.5 h-1.5 rounded-full bg-[#2546F0]'
    : 'w-1.5 h-1.5 rounded-full bg-emerald-500';
  dom.connectionStatusPill.title = hasKey
    ? 'Using your personal Gemini API key (Direct BYOK)'
    : 'Using Hnfz Analyst free Cloudflare Worker server';

  const activeReport = isPulse ? state.pulse.lastReport : state.studio.lastReport;
  dom.btnExportMd.disabled = !activeReport;
}

function setAppMode(nextMode, { fromPopState = false, initialLoad = false } = {}) {
  const targetMode = nextMode === 'studio' ? 'studio' : 'pulse';
  const modeChanged = state.appMode !== targetMode;

  if (modeChanged && (state.pulse.isRunning || state.studio.isRunning)) {
    const pulseWasRunning = state.pulse.isRunning;
    const studioWasRunning = state.studio.isRunning;
    abortActivePipeline();
    if (pulseWasRunning) {
      showPulseEntryView({ syncHistory: false, skipTransition: true });
    }
    if (studioWasRunning) {
      showEntryView({ syncHistory: false, skipTransition: true });
    }
  }

  state.appMode = targetMode;
  document.body.dataset.mode = state.appMode;

  const isPulse = state.appMode === 'pulse';
  dom.modePulseShell.classList.toggle('hidden', !isPulse);
  dom.modeStudioShell.classList.toggle('hidden', isPulse);

  // Ensure Lab entry starts clean with zero auto-fill when switching from Radar to Lab
  if (!isPulse && modeChanged && !state.studio.lastReport && !state.studio.isRunning) {
    resetLabInputs({ silent: true });
  }

  if (!fromPopState) {
    const activeView = isPulse
      ? dom.pulseViewResults.classList.contains('hidden')
        ? 'entry'
        : 'results'
      : dom.viewResults.classList.contains('hidden')
        ? 'entry'
        : 'results';
    window.history.replaceState({ appMode: state.appMode, view: activeView }, '');
  }

  syncNavbarButtons();
  syncReadingProgress();

  const activeScreen = isPulse
    ? dom.pulseViewResults.classList.contains('hidden')
      ? dom.pulseViewEntry
      : dom.pulseViewResults
    : dom.viewResults.classList.contains('hidden')
      ? dom.viewEntry
      : dom.viewResults;

  if (!initialLoad && modeChanged) {
    triggerViewCrossfade(activeScreen);
  }

  requestAnimationFrame(() => {
    if (isPulse) {
      if (!dom.pulseViewResults.classList.contains('hidden')) {
        observeReveals(dom.pulseViewResults);
      }
      state.pulse.charts.primary?.resize();
      state.pulse.charts.secondary?.resize();
    } else {
      if (!dom.viewResults.classList.contains('hidden')) {
        observeReveals(dom.viewResults);
      }
      state.studio.charts.primary?.resize();
      state.studio.charts.secondary?.resize();
    }
    syncReadingProgress();
  });
}

function loadSettings() {
  state.apiKey = localStorage.getItem(STORAGE_KEYS.API_KEY) || '';
  state.modelName = migrateStoredModelId();
  syncSettingsUi();
}

function syncSettingsUi() {
  dom.inputApiKey.value = state.apiKey;
  dom.inputModelName.value = state.modelName;
  dom.activeModelPill.textContent = state.modelName;
  syncNavbarButtons();
}

function openSettingsModal() {
  syncSettingsUi();
  dom.settingsModal.classList.remove('hidden');
  dom.inputApiKey.focus();
}

function closeSettingsModal() {
  dom.settingsModal.classList.add('hidden');
}

/* =========================================================
   MODE 1: PULSE CONTROLLER
   ========================================================= */
function destroyPulseCharts() {
  if (state.pulse.charts.primary) {
    state.pulse.charts.primary.destroy();
    state.pulse.charts.primary = null;
  }
  if (state.pulse.charts.secondary) {
    state.pulse.charts.secondary.destroy();
    state.pulse.charts.secondary = null;
  }
}

function setPulseLogsOpen(open) {
  state.pulse.logsOpen = open;
  dom.pulseLogsDrawer.classList.toggle('hidden', !open);
  dom.btnPulseLogs.setAttribute('aria-expanded', String(open));
  dom.pulseLogsLabel.textContent = open ? 'Tutup Log' : 'Log Agen';
}

function setPulseDeepDiveOpen(open) {
  state.pulse.deepDiveOpen = open;
  dom.pulseDeepdiveBody.classList.toggle('hidden', !open);
  dom.btnPulseDeepdive.setAttribute('aria-expanded', String(open));
  dom.pulseDeepdiveLabel.textContent = open ? 'Tutup Detail' : 'Buka Detail';
  dom.pulseDeepdiveChevron.style.transform = open ? 'rotate(180deg)' : 'rotate(0deg)';
}

function switchPulseDeepDiveTab(tabId) {
  state.pulse.activeTab = tabId;
  document.querySelectorAll('.pulse-dd-tab').forEach((btn) => {
    const active = btn.dataset.pulseTab === tabId;
    btn.setAttribute('aria-selected', String(active));
    btn.className = active
      ? 'pulse-dd-tab py-3 text-xs font-bold whitespace-nowrap border-b-2 border-[#2546F0] text-[#111827]'
      : 'pulse-dd-tab py-3 text-xs font-semibold whitespace-nowrap border-b-2 border-transparent text-[#4B5563] hover:text-[#111827]';
  });

  document.querySelectorAll('.pulse-dd-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== `pulse-dd-${tabId}`);
  });
}

function setPulseAgentStatus(agentId, status) {
  const stepEl = document.querySelector(`.pulse-step[data-pulse-agent="${agentId}"]`);
  if (stepEl) {
    stepEl.dataset.status = status;
    const badge = stepEl.querySelector('.pulse-step-status');
    if (badge) badge.textContent = status;
  }

  if (status === AGENT_STATUS.THINKING) {
    if (agentId === PULSE_AGENT_IDS.SCOUT) {
      dom.pulseLoadingHint.textContent = 'Trend Scout lagi memetakan segmen dan pemain utamanya...';
    } else if (agentId === PULSE_AGENT_IDS.STRATEGIST) {
      dom.pulseLoadingHint.textContent = 'Vibe Strategist lagi merangkum TL;DR dan peluang utama...';
    } else if (agentId === PULSE_AGENT_IDS.STORYTELLER) {
      dom.pulseLoadingHint.textContent = 'Visual Storyteller lagi meracik grafik perbandingan...';
    }
  } else if (status === AGENT_STATUS.ERROR) {
    setPulseLogsOpen(true);
  }
}

function setPulseBadge(text) {
  dom.pulsePipelineBadge.textContent = text;
}

function hidePulseErrorBanner() {
  dom.pulseErrorBanner.classList.add('hidden');
  dom.pulseErrorMessage.textContent = '';
}

function showPulseErrorBanner(err) {
  const msg = err?.isProxyOverload ? PROXY_BUSY_MESSAGE : err?.message || 'Gagal menjalankan analisis.';
  dom.pulseErrorMessage.textContent = msg;
  dom.pulseErrorBanner.classList.remove('hidden');
  dom.pulseLoadingState.classList.add('hidden');
}

function resetPulseStepper() {
  Object.values(PULSE_AGENT_IDS).forEach((id) => setPulseAgentStatus(id, AGENT_STATUS.IDLE));
  state.pulse.logCount = 0;
  dom.pulseLogCount.textContent = '(0)';
  dom.pulseLogStream.innerHTML = '';
  state.pulse.agentPayloads = {
    [PULSE_AGENT_IDS.SCOUT]: null,
    [PULSE_AGENT_IDS.STRATEGIST]: null,
    [PULSE_AGENT_IDS.STORYTELLER]: null,
  };
  dom.pulseJson1.textContent = '// Pending';
  dom.pulseJson2.textContent = '// Pending';
  dom.pulseJson3.textContent = '// Pending';
  hidePulseErrorBanner();
  setPulseBadge('READY');
}

function appendPulseLog(agentId, level, message) {
  const tag =
    agentId === PULSE_AGENT_IDS.SCOUT
      ? 'SCOUT'
      : agentId === PULSE_AGENT_IDS.STRATEGIST
        ? 'STRATEGIST'
        : 'STORYTELLER';

  const colorMap = {
    info: 'text-slate-200',
    thought: 'text-slate-400',
    handoff: 'text-[#D9F99D]',
    success: 'text-[#2dd4bf]',
    error: 'text-rose-400',
  };

  const now = new Date().toTimeString().slice(0, 8);
  const row = document.createElement('div');
  row.innerHTML = `<span class="text-zinc-500">${now}</span> <span class="text-zinc-400">[${tag}]</span> <span class="${
    colorMap[level] || 'text-zinc-200'
  }">${escapeHtml(message)}</span>`;

  dom.pulseLogStream.appendChild(row);
  dom.pulseLogStream.scrollTop = dom.pulseLogStream.scrollHeight;
  state.pulse.logCount += 1;
  dom.pulseLogCount.textContent = `(${state.pulse.logCount})`;
}

function showPulseEntryView({ syncHistory = true, skipTransition = false } = {}) {
  const wasInResults = !dom.pulseViewResults.classList.contains('hidden');
  abortActivePipeline();
  destroyPulseCharts();
  state.pulse.lastReport = null;
  syncNavbarButtons();
  dom.pulseViewResults.classList.add('hidden');
  dom.pulseViewEntry.classList.remove('hidden');
  if (!skipTransition && wasInResults) {
    triggerViewCrossfade(dom.pulseViewEntry);
  }
  resetPulseStepper();
  setPulseDeepDiveOpen(false);
  syncReadingProgress();
  if (syncHistory) {
    syncBackToEntryHistory('pulse');
  }
}

function showPulseResultsView(question, { pushHistory = true } = {}) {
  resetSectionReveals(dom.pulseViewResults);
  dom.pulseViewEntry.classList.add('hidden');
  dom.pulseViewResults.classList.remove('hidden');
  triggerViewCrossfade(dom.pulseViewResults);
  dom.pulseActiveQuestion.textContent = question;
  hidePulseErrorBanner();
  dom.pulseLoadingState.classList.remove('hidden');
  dom.pulseSectionVibe.classList.add('hidden');
  dom.pulseSectionCharts.classList.add('hidden');
  dom.pulseSectionReality.classList.add('hidden');
  setPulseDeepDiveOpen(false);
  setPulseLogsOpen(false);
  observeReveals(dom.pulseViewResults);
  syncReadingProgress();
  if (pushHistory) {
    pushResultsHistory('pulse');
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderPulseScoutSection(scout) {
  state.pulse.agentPayloads[PULSE_AGENT_IDS.SCOUT] = scout;
  dom.pulseJson1.textContent = JSON.stringify(scout, null, 2);

  dom.pulseDeepdiveMeta.textContent = `${scout.segments.length} Segmen · ${scout.keyPlayers.length} Pemain · Agent JSON`;

  dom.pulseSegmentTableBody.innerHTML = (scout.segments || [])
    .map(
      (s) => `
      <tr class="hover:bg-[#F4F7FB]">
        <td class="px-4 py-2.5 font-semibold text-[#111827]">${escapeHtml(s.segment)}</td>
        <td class="px-4 py-2.5 font-mono tabular-nums text-[#4B5563]">${escapeHtml(s.priceRange)}</td>
        <td class="px-4 py-2.5 text-[#4B5563]">${escapeHtml(s.targetBuyer)}</td>
        <td class="px-4 py-2.5 font-medium text-[#111827]">${escapeHtml(s.trend)}</td>
        <td class="px-4 py-2.5 text-right font-mono font-bold tabular-nums">${escapeHtml(s.sharePct)}%</td>
      </tr>`
    )
    .join('');

  dom.pulsePlayersList.innerHTML = (scout.keyPlayers || [])
    .map(
      (player) =>
        `<span class="px-2.5 py-1 rounded-lg bg-[#EEF2F8] border border-[#111827] text-xs font-semibold text-[#111827]">${escapeHtml(
          player
        )}</span>`
    )
    .join('');

  dom.pulseMethodologyList.innerHTML = (scout.methodologyNotes || [])
    .map((note) => `<li>${escapeHtml(note)}</li>`)
    .join('');
}

function renderPulseStrategistSection(strategist) {
  state.pulse.agentPayloads[PULSE_AGENT_IDS.STRATEGIST] = strategist;
  dom.pulseJson2.textContent = JSON.stringify(strategist, null, 2);

  dom.pulseMarketStatus.textContent = strategist.marketStatusBadge || 'Active Market';
  dom.pulseTldrText.textContent = strategist.tldrVerdict || '';

  const tileAccents = ['bg-white', 'bg-[#D9F99D]/65', 'bg-[#E0F2FE]/70', 'bg-white'];
  const trendChip = {
    up: { label: '↑ Naik', cls: 'bg-[#D9F99D] text-[#111827] border-[#111827]' },
    down: { label: '↓ Turun', cls: 'bg-[#FFE4E6] text-[#BE123C] border-[#111827]' },
    neutral: { label: '→ Stabil', cls: 'bg-[#E0F2FE] text-[#111827] border-[#111827]' },
  };

  dom.pulseStatsGrid.innerHTML = (strategist.heroStats || [])
    .map((stat, idx) => {
      const chip = trendChip[stat.trend] || trendChip.neutral;
      const delayMs = idx * 65;
      return `
      <div data-scroll-reveal style="--reveal-delay: ${delayMs}ms" class="scroll-reveal bento-card rounded-2xl p-4 ${
        tileAccents[idx % tileAccents.length]
      } flex flex-col justify-between gap-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-[#4B5563] truncate">${escapeHtml(stat.label)}</span>
          <span class="px-2 py-0.5 rounded-full font-mono text-[10px] font-bold border shrink-0 ${chip.cls}">${
            chip.label
          }</span>
        </div>
        <p class="pulse-metric-value text-xl sm:text-2xl font-bold text-[#111827] tabular-nums truncate">${escapeHtml(
          stat.value
        )}</p>
        <p class="text-[11px] text-[#4B5563] leading-snug">
          <strong class="font-semibold text-[#111827]">Artinya:</strong> ${escapeHtml(stat.artinya)}
        </p>
      </div>`;
    })
    .join('');

  const renderRealityRows = (items) =>
    (items || [])
      .map(
        (item) => `
        <div class="p-4 sm:p-5 space-y-1.5">
          <h3 class="text-sm font-bold text-[#111827]">${escapeHtml(item.title)}</h3>
          <p class="text-xs text-[#4B5563] leading-relaxed">${escapeHtml(item.detail)}</p>
          ${
            item.whyItMatters
              ? `<p class="text-[11px] font-medium text-[#4B5563] pt-0.5"><strong class="text-[#111827]">Kenapa ini ngaruh:</strong> ${escapeHtml(
                  item.whyItMatters
                )}</p>`
              : ''
          }
        </div>`
      )
      .join('');

  dom.pulseOpportunitiesList.innerHTML = renderRealityRows(strategist.opportunities);
  dom.pulseChallengesList.innerHTML = renderRealityRows(strategist.challenges);

  dom.pulseLoadingState.classList.add('hidden');
  dom.pulseSectionVibe.classList.remove('hidden');
  dom.pulseSectionReality.classList.remove('hidden');
  observeReveals(dom.pulseViewResults);
  scheduleReadingProgressSync();
}

function renderPulseChartPayload(slotKey, canvasEl, titleEl, captionEl, chartSpec) {
  if (!chartSpec || !window.Chart) return;

  const chartType = chartSpec.type || 'line';
  titleEl.textContent = chartSpec.title || 'Visual Chart';
  captionEl.textContent = chartSpec.caption || chartSpec.quickRead || '';

  const labels = chartSpec.labels || [];
  const rawSeries =
    Array.isArray(chartSpec.datasets) && chartSpec.datasets.length > 0
      ? chartSpec.datasets
      : [{ label: chartSpec.datasetLabel || 'Value', data: chartSpec.data || [] }];

  const ctx = canvasEl.getContext('2d');
  const isMultiSeries = rawSeries.length > 1;

  const datasets = rawSeries.map((series, idx) => {
    const values = series.data || [];

    if (chartType === 'line') {
      const style = PULSE_LINE_STYLES[idx % PULSE_LINE_STYLES.length];
      let bg = 'transparent';
      if (idx === 0) {
        const grad = ctx.createLinearGradient(0, 0, 0, 260);
        grad.addColorStop(0, style.fillTop);
        grad.addColorStop(1, 'rgba(37, 70, 240, 0.0)');
        bg = grad;
      }

      return {
        label: series.label || `Series ${idx + 1}`,
        data: values,
        borderColor: style.border,
        backgroundColor: bg,
        borderDash: style.dash,
        pointBackgroundColor: style.pointBg,
        pointBorderColor: idx === 1 ? '#111827' : '#FFFFFF',
        pointBorderWidth: 2,
        pointStyle: idx === 1 ? 'rectRounded' : 'circle',
        pointRadius: 4.5,
        pointHoverRadius: 6.5,
        borderWidth: 2.5,
        fill: idx === 0,
        tension: 0.34,
      };
    }

    if (chartType === 'doughnut') {
      return {
        label: series.label || 'Share',
        data: values,
        backgroundColor: labels.map((_, i) => PULSE_PALETTE[i % PULSE_PALETTE.length]),
        borderColor: '#111827',
        borderWidth: 1.5,
        hoverOffset: 6,
      };
    }

    const barColor = isMultiSeries
      ? PULSE_PALETTE[idx % PULSE_PALETTE.length]
      : labels.map((_, i) => PULSE_PALETTE[i % PULSE_PALETTE.length]);

    return {
      label: series.label || `Series ${idx + 1}`,
      data: values,
      backgroundColor: barColor,
      borderColor: '#111827',
      borderWidth: 1.5,
      borderRadius: 6,
      maxBarThickness: 46,
    };
  });

  const showLegend = chartType === 'doughnut' || isMultiSeries;

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction:
      chartType === 'doughnut'
        ? { mode: 'nearest', intersect: true }
        : { mode: 'index', intersect: false },
    plugins: {
      legend: {
        display: showLegend,
        position: chartType === 'doughnut' ? 'right' : 'top',
        align: chartType === 'doughnut' ? 'center' : 'start',
        labels: {
          color: '#111827',
          usePointStyle: chartType === 'line',
          pointStyleWidth: 10,
          font: { family: 'Figtree, sans-serif', size: 12, weight: '600' },
          boxWidth: 11,
          padding: 14,
        },
      },
      tooltip: {
        mode: chartType === 'doughnut' ? 'nearest' : 'index',
        intersect: chartType === 'doughnut',
        backgroundColor: '#111827',
        titleColor: '#D9F99D',
        bodyColor: '#F4F7FB',
        borderColor: '#111827',
        borderWidth: 1,
        padding: 11,
        cornerRadius: 8,
        titleFont: { family: 'Outfit, sans-serif', size: 12, weight: '700' },
        bodyFont: { family: 'Space Mono, monospace', size: 11 },
      },
    },
  };

  if (chartType === 'doughnut') {
    options.cutout = '58%';
  } else {
    options.scales = {
      x: {
        ticks: { color: '#4B5563', font: { family: 'Space Mono, monospace', size: 11 } },
        grid: { display: false },
        border: { color: '#111827' },
      },
      y: {
        ticks: { color: '#4B5563', font: { family: 'Space Mono, monospace', size: 11 } },
        grid: { color: 'rgba(17, 24, 39, 0.08)' },
        border: { display: false },
      },
    };
  }

  state.pulse.charts[slotKey] = new window.Chart(ctx, {
    type: chartType,
    data: { labels, datasets },
    options,
  });
}

function renderPulseStorySection(storyteller) {
  state.pulse.agentPayloads[PULSE_AGENT_IDS.STORYTELLER] = storyteller;
  dom.pulseJson3.textContent = JSON.stringify(storyteller, null, 2);

  dom.pulseSectionCharts.classList.remove('hidden');
  observeReveals(dom.pulseViewResults);
  destroyPulseCharts();

  const [c1, c2] = storyteller.charts || [];
  renderPulseChartPayload(
    'primary',
    dom.pulseChartPrimaryCanvas,
    dom.pulseChartPrimaryTitle,
    dom.pulseChartPrimaryCaption,
    c1
  );
  renderPulseChartPayload(
    'secondary',
    dom.pulseChartSecondaryCanvas,
    dom.pulseChartSecondaryTitle,
    dom.pulseChartSecondaryCaption,
    c2
  );
  scheduleReadingProgressSync();
}

async function handlePulseLaunch(overrideQuestion = null) {
  const question = (overrideQuestion ?? dom.pulseQuestionInput.value).trim();
  if (!question) {
    showToast('Tulis dulu topik atau pertanyaan pasar.');
    dom.pulseQuestionInput.focus();
    return;
  }

  abortActivePipeline();
  const controller = new AbortController();
  activeAbortController = controller;
  const runToken = ++activeRunToken;
  const isStale = () => controller.signal.aborted || runToken !== activeRunToken;

  dom.pulseQuestionInput.value = question;

  state.pulse.isRunning = true;
  state.pulse.lastReport = null;
  syncNavbarButtons();
  dom.btnPulseLaunch.disabled = true;
  dom.btnPulseRerun.disabled = true;
  dom.pulseLaunchLabel.textContent = 'Menganalisis...';

  resetPulseStepper();
  showPulseResultsView(question);
  setPulseBadge('RUNNING');

  try {
    const result = await runPulsePipeline(
      {
        question,
        apiKey: state.apiKey,
        modelName: state.modelName,
        signal: controller.signal,
      },
      {
        onStatusChange: (id, st) => {
          if (!isStale()) setPulseAgentStatus(id, st);
        },
        onLog: (id, lvl, msg) => {
          if (!isStale()) appendPulseLog(id, lvl, msg);
        },
        onHandoff: (_from, toId, summary) => {
          if (isStale()) return;
          const preview = summary.length > 96 ? `${summary.slice(0, 96)}...` : summary;
          appendPulseLog(toId, 'handoff', `Handoff diterima: ${preview}`);
        },
        onAgentComplete: (agentId, partial) => {
          if (isStale()) return;
          if (agentId === PULSE_AGENT_IDS.SCOUT && partial.scout) {
            renderPulseScoutSection(partial.scout);
          } else if (agentId === PULSE_AGENT_IDS.STRATEGIST && partial.strategist) {
            renderPulseStrategistSection(partial.strategist);
          } else if (agentId === PULSE_AGENT_IDS.STORYTELLER && partial.storyteller) {
            renderPulseStorySection(partial.storyteller);
          }
        },
      }
    );

    if (isStale()) return;

    state.pulse.lastReport = {
      ...result,
      question,
      routingMode: getRouteBadgeText(),
      modelName: state.modelName,
      completedAt: new Date().toISOString(),
    };
    syncNavbarButtons();
    setPulseBadge('COMPLETE');
  } catch (err) {
    if (err?.name === 'AbortError' || isStale()) return;
    console.error('Pulse error:', err);
    setPulseBadge('ERROR');
    showPulseErrorBanner(err);
  } finally {
    if (runToken === activeRunToken) {
      activeAbortController = null;
      state.pulse.isRunning = false;
      dom.btnPulseLaunch.disabled = false;
      dom.btnPulseRerun.disabled = false;
      dom.pulseLaunchLabel.textContent = 'Cek Radar →';
    }
  }
}

function buildPulseMarkdownReport() {
  if (!state.pulse.lastReport) return null;
  const { question, scout, strategist, routingMode, modelName, completedAt } =
    state.pulse.lastReport;

  const statsLines = (strategist.heroStats || [])
    .map((s) => `| ${s.label} | ${s.value} | ${s.trend.toUpperCase()} | ${s.artinya} |`)
    .join('\n');

  const oppLines = (strategist.opportunities || [])
    .map((o, i) => `${i + 1}. **${o.title}** — ${o.detail} *(Kenapa ngaruh: ${o.whyItMatters})*`)
    .join('\n');

  const chalLines = (strategist.challenges || [])
    .map((c, i) => `${i + 1}. **${c.title}** — ${c.detail} *(Kenapa ngaruh: ${c.whyItMatters})*`)
    .join('\n');

  const segLines = (scout.segments || [])
    .map((s) => `| ${s.segment} | ${s.priceRange} | ${s.targetBuyer} | ${s.trend} | ${s.sharePct}% |`)
    .join('\n');

  return [
    `# Hnfz Analyst (Radar) — Ringkasan Pasar`,
    ``,
    `- **Topik Radar**: ${question}`,
    `- **Status Pasar**: ${strategist.marketStatusBadge}`,
    `- **Mesin AI**: ${routingMode} (${modelName})`,
    `- **Waktu Dibuat**: ${completedAt}`,
    ``,
    `## TL;DR Verdict`,
    ``,
    strategist.tldrVerdict,
    ``,
    `## Metrik Utama Radar`,
    ``,
    `| Metrik | Nilai | Tren | Artinya |`,
    `| :--- | :--- | :--- | :--- |`,
    statsLines,
    ``,
    `## Yang Lagi Naik (Peluang)`,
    ``,
    oppLines,
    ``,
    `## Yang Perlu Diwaspadai (Tantangan)`,
    ``,
    chalLines,
    ``,
    `## Peta Segmen & Rentang Harga`,
    ``,
    `| Segmen | Rentang Harga | Target Pembeli | Tren | Pangsa |`,
    `| :--- | :--- | :--- | :--- | :--- |`,
    segLines,
    ``,
  ].join('\n');
}

/* =========================================================
   MODE 2: LAB CONTROLLER (BAHASA INDONESIA)
   ========================================================= */
const DEFAULT_LAB_GOAL =
  'Identifikasi pendorong utama performa, pola penting, anomali, serta rekomendasi strategis dari data ini.';

const LAB_STATUS_LABELS = {
  [AGENT_STATUS.IDLE]: 'SIAP',
  [AGENT_STATUS.THINKING]: 'MEMPROSES',
  [AGENT_STATUS.HANDING_OFF]: 'OPER DATA',
  [AGENT_STATUS.DONE]: 'SELESAI',
  [AGENT_STATUS.ERROR]: 'GAGAL',
};

function hideStudioErrorBanner() {
  dom.studioErrorBanner.classList.add('hidden');
  dom.studioErrorMessage.textContent = '';
}

function showStudioErrorBanner(err) {
  const msg = err?.isProxyOverload
    ? PROXY_BUSY_MESSAGE
    : err?.message || 'Gagal menjalankan analisis Lab.';
  dom.studioErrorMessage.textContent = msg;
  dom.studioErrorBanner.classList.remove('hidden');
  dom.analysisLoadingState.classList.add('hidden');
}

function showEntryView({ syncHistory = true, skipTransition = false, clearInputs = false } = {}) {
  const wasInResults = !dom.viewResults.classList.contains('hidden');
  abortActivePipeline();
  destroyStudioCharts();
  state.studio.lastReport = null;
  syncNavbarButtons();

  if (clearInputs) {
    resetLabInputs({ silent: true });
  }

  dom.viewResults.classList.add('hidden');
  dom.viewEntry.classList.remove('hidden');
  if (!skipTransition && wasInResults) {
    triggerViewCrossfade(dom.viewEntry);
  }

  resetStepperAndLogs();
  setWorkbenchOpen(false);
  syncLabComposerUi();
  syncReadingProgress();
  if (syncHistory) {
    syncBackToEntryHistory('studio');
  }
}

function showResultsView(goal, { pushHistory = true } = {}) {
  resetSectionReveals(dom.viewResults);
  dom.viewEntry.classList.add('hidden');
  dom.viewResults.classList.remove('hidden');
  triggerViewCrossfade(dom.viewResults);

  if (state.studio.dataset) {
    const labelName = state.studio.dataset.sampleName || state.studio.dataset.filename;
    dom.activeDatasetLabel.textContent = `${labelName} · ${state.studio.dataset.rows.length} baris`;
  }
  dom.activeGoalLabel.textContent = goal;

  hideStudioErrorBanner();
  dom.analysisLoadingState.classList.remove('hidden');
  dom.loadingStageHint.textContent =
    'Agen 01 sedang mengaudit kesehatan skema data dan menyusun kueri SQL...';
  dom.sectionVerdict.classList.add('hidden');
  dom.sectionCharts.classList.add('hidden');
  dom.sectionInsights.classList.add('hidden');

  setWorkbenchOpen(false);
  setLogsOpen(false);
  observeReveals(dom.viewResults);
  syncReadingProgress();
  if (pushHistory) {
    pushResultsHistory('studio');
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function profileDataset(headers, rows) {
  return headers.map((col) => {
    let nullCount = 0;
    let numericCount = 0;
    let minNum = Infinity;
    let maxNum = -Infinity;
    const uniqueSet = new Set();
    const samples = [];

    for (const row of rows) {
      const val = row[col];
      if (val === null || val === undefined || val === '') {
        nullCount += 1;
        continue;
      }
      uniqueSet.add(String(val));
      if (samples.length < 2 && !samples.includes(String(val))) {
        samples.push(String(val));
      }
      if (typeof val === 'number' && Number.isFinite(val)) {
        numericCount += 1;
        if (val < minNum) minNum = val;
        if (val > maxNum) maxNum = val;
      }
    }

    const nonNull = rows.length - nullCount;
    const isNumeric = nonNull > 0 && numericCount === nonNull;
    const completeness = rows.length > 0 ? Math.round((nonNull / rows.length) * 100) : 0;

    return {
      name: col,
      type: isNumeric ? 'number' : 'string',
      nullCount,
      completeness,
      uniqueCount: uniqueSet.size,
      rangeOrSample: isNumeric
        ? `${minNum.toLocaleString()} – ${maxNum.toLocaleString()}`
        : samples.join(', ') || '—',
    };
  });
}

function normalizePipeTableIfPresent(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return text;
  const pipeLines = lines.filter((l) => l.includes('|'));
  if (pipeLines.length < 2 || pipeLines.length < lines.length * 0.7) return text;

  const cleanedRows = lines
    .filter((l) => !/^\|?[\s:-]+\|[\s|:-]*$/.test(l))
    .map((l) =>
      l
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => {
          const val = cell.trim();
          return val.includes(',') || val.includes('"') ? `"${val.replace(/"/g, '""')}"` : val;
        })
        .join(',')
    );
  return cleanedRows.join('\n');
}

function parseFlexibleLabInput(rawInput, filename = 'data_lab.csv') {
  if (!window.Papa) {
    showToast('Pustaka pemroses CSV belum siap.');
    return null;
  }

  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return null;

  const candidateText = normalizePipeTableIfPresent(trimmed);
  const parsed = window.Papa.parse(candidateText, {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
  });

  const headers = (parsed.meta?.fields || []).map((h) => String(h || '').trim()).filter(Boolean);
  const rows = Array.isArray(parsed.data) ? parsed.data : [];

  if (headers.length >= 2 && rows.length >= 1) {
    const canonicalCsv = window.Papa.unparse(rows, { columns: headers });
    const profile = profileDataset(headers, rows);
    return {
      filename,
      rawCsv: canonicalCsv,
      headers,
      rows,
      profile,
    };
  }

  // Fallback for unstructured research notes / customer reviews / raw text lines
  let segments = trimmed
    .split(/\r?\n+/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter(Boolean);

  if (segments.length <= 1) {
    const bySentence = trimmed
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (bySentence.length > 1) segments = bySentence;
  }

  if (!segments.length) return null;

  const noteHeaders = ['no_catatan', 'jenis_input', 'isi_catatan', 'jumlah_kata', 'panjang_karakter'];
  const noteRows = segments.map((line, idx) => ({
    no_catatan: idx + 1,
    jenis_input: 'Catatan / Teks Mentah',
    isi_catatan: line,
    jumlah_kata: line.split(/\s+/).filter(Boolean).length,
    panjang_karakter: line.length,
  }));

  const canonicalCsv = window.Papa.unparse(noteRows, { columns: noteHeaders });
  const noteFilename = filename === 'data_lab.csv' ? 'catatan_riset_lab.csv' : filename;
  const profile = profileDataset(noteHeaders, noteRows);

  return {
    filename: noteFilename,
    rawCsv: canonicalCsv,
    headers: noteHeaders,
    rows: noteRows,
    profile,
  };
}

function highlightSelectedSampleCard(sampleId = null) {
  document.querySelectorAll('.sample-dataset-btn').forEach((card) => {
    card.classList.toggle('is-selected', Boolean(sampleId && card.dataset.sample === sampleId));
  });
}

function syncLabComposerUi() {
  const hasRawText = Boolean(dom.labRawDataInput?.value.trim());
  const hasGoalText = Boolean(dom.businessGoalInput?.value.trim());
  const hasDataset = Boolean(state.studio.dataset);
  if (dom.btnResetLab) {
    dom.btnResetLab.classList.toggle('hidden', !(hasRawText || hasGoalText || hasDataset));
  }
}

function loadCsvText(
  csvText,
  filename,
  suggestedGoal = null,
  { silentToast = false, isSample = false, sampleId = null, sampleName = null, syncTextarea = false } = {}
) {
  const datasetObj = parseFlexibleLabInput(csvText, filename);
  if (!datasetObj) {
    showToast('Data tidak valid atau masih kosong.');
    return false;
  }

  state.studio.dataset = {
    ...datasetObj,
    isSample,
    sampleId,
    sampleName,
    sourceRawText: syncTextarea ? csvText.trim() : null,
  };

  if (syncTextarea && dom.labRawDataInput) {
    dom.labRawDataInput.value = csvText.trim();
  }

  if (suggestedGoal !== null && dom.businessGoalInput) {
    dom.businessGoalInput.value = suggestedGoal;
  }

  highlightSelectedSampleCard(isSample ? sampleId : null);
  renderComposerDatasetChip();
  renderRawDataPreview();
  renderDataAuditTable(datasetObj.profile, [], null);
  syncLabComposerUi();

  if (!silentToast) {
    showToast(`File dimuat: ${datasetObj.filename} (${datasetObj.rows.length} baris)`);
  }
  return true;
}

function clearDataset() {
  const wasSample = Boolean(state.studio.dataset?.isSample);
  state.studio.dataset = null;
  if (dom.csvFileInput) dom.csvFileInput.value = '';
  if (wasSample && dom.labRawDataInput) {
    dom.labRawDataInput.value = '';
  }
  highlightSelectedSampleCard(null);
  renderComposerDatasetChip();
  syncLabComposerUi();
}

function resetLabInputs({ silent = false } = {}) {
  state.studio.dataset = null;
  if (dom.csvFileInput) dom.csvFileInput.value = '';
  if (dom.labRawDataInput) dom.labRawDataInput.value = '';
  if (dom.businessGoalInput) dom.businessGoalInput.value = '';
  highlightSelectedSampleCard(null);
  renderComposerDatasetChip();
  renderRawDataPreview();
  renderDataAuditTable([], [], null);
  syncLabComposerUi();
  if (!silent) {
    showToast('Input Lab telah dibersihkan.');
  }
}

function renderComposerDatasetChip() {
  if (!state.studio.dataset) {
    dom.datasetStatusChip.classList.add('hidden');
    dom.datasetStatusChip.classList.remove('flex');
    dom.dropHintText.classList.remove('hidden');
    return;
  }

  const prefix = state.studio.dataset.isSample ? 'Contoh dimuat: ' : 'File aktif: ';
  const title = state.studio.dataset.sampleName || state.studio.dataset.filename;
  dom.datasetChipName.textContent = `${prefix}${title} · ${state.studio.dataset.rows.length} baris`;
  dom.datasetStatusChip.classList.remove('hidden');
  dom.datasetStatusChip.classList.add('flex');
  dom.dropHintText.classList.add('hidden');
}

function renderRawDataPreview() {
  if (!state.studio.dataset) {
    dom.previewMetaBadge.textContent = '';
    dom.previewTableHead.innerHTML = '';
    dom.previewTableBody.innerHTML = '';
    return;
  }

  const { filename, headers, rows } = state.studio.dataset;
  const previewRows = rows.slice(0, MAX_PREVIEW_ROWS);
  dom.previewMetaBadge.textContent = `${filename} · ${rows.length} baris × ${headers.length} kolom`;

  dom.previewTableHead.innerHTML = `<tr>${headers
    .map((h) => `<th class="px-3.5 py-2 whitespace-nowrap font-medium">${escapeHtml(h)}</th>`)
    .join('')}</tr>`;

  dom.previewTableBody.innerHTML = previewRows
    .map(
      (row) =>
        `<tr class="hover:bg-white/[0.02]">${headers
          .map((h) => {
            const val = row[h];
            const display = val === null || val === undefined || val === '' ? '—' : String(val);
            return `<td class="px-3.5 py-1.5 whitespace-nowrap font-mono text-[11px] tabular-nums">${escapeHtml(
              display
            )}</td>`;
          })
          .join('')}</tr>`
    )
    .join('');
}

function renderDataAuditTable(profile, auditNotes = [], healthScore = null) {
  if (typeof healthScore === 'number') {
    dom.healthScoreValue.textContent = String(healthScore);
    dom.healthScoreBar.style.width = `${Math.max(0, Math.min(100, healthScore))}%`;
  } else {
    dom.healthScoreValue.textContent = '—';
    dom.healthScoreBar.style.width = '0%';
  }

  if (!profile.length) {
    dom.auditSummaryPill.textContent = 'Menunggu audit';
    dom.auditNotesContainer.classList.add('hidden');
    dom.auditNotesContainer.innerHTML = '';
    dom.dataAuditBody.innerHTML = '';
    return;
  }

  const zeroNullCount = profile.filter((c) => c.nullCount === 0).length;
  dom.auditSummaryPill.textContent = `${profile.length} kolom · ${zeroNullCount}/${profile.length} lengkap`;

  if (auditNotes.length) {
    dom.auditNotesContainer.innerHTML = auditNotes
      .map(
        (note) =>
          `<li class="flex items-baseline gap-2"><span class="text-zinc-500 font-mono">&ndash;</span><span>${escapeHtml(
            note
          )}</span></li>`
      )
      .join('');
    dom.auditNotesContainer.classList.remove('hidden');
  } else {
    dom.auditNotesContainer.classList.add('hidden');
    dom.auditNotesContainer.innerHTML = '';
  }

  dom.dataAuditBody.innerHTML = profile
    .map(
      (col) => `
      <tr class="hover:bg-white/[0.02]">
        <td class="px-4 py-2 font-mono text-zinc-100">${escapeHtml(col.name)}</td>
        <td class="px-4 py-2 font-mono text-[11px] text-zinc-400">${escapeHtml(col.type)}</td>
        <td class="px-4 py-2 font-mono tabular-nums text-zinc-200">${col.completeness}%</td>
        <td class="px-4 py-2 font-mono tabular-nums text-zinc-300">${col.uniqueCount}</td>
        <td class="px-4 py-2 font-mono tabular-nums text-zinc-400">${escapeHtml(col.rangeOrSample)}</td>
      </tr>`
    )
    .join('');
}

const STEP_BADGE_STYLES = {
  [AGENT_STATUS.IDLE]: 'bg-white/[0.04] text-zinc-400',
  [AGENT_STATUS.THINKING]: 'bg-indigo-500/15 text-indigo-300',
  [AGENT_STATUS.HANDING_OFF]: 'bg-amber-500/15 text-amber-300',
  [AGENT_STATUS.DONE]: 'bg-emerald-500/15 text-emerald-300',
  [AGENT_STATUS.ERROR]: 'bg-rose-500/15 text-rose-300',
};

function setLogsOpen(open) {
  state.studio.logsOpen = open;
  dom.agentLogsDrawer.classList.toggle('hidden', !open);
  dom.btnToggleLogs.setAttribute('aria-expanded', String(open));
  dom.toggleLogsLabel.textContent = open ? 'Tutup Log' : 'Log Agen';
}

function updateStudioConnectors() {
  const s1 = state.studio.agentStatuses[AGENT_IDS.ARCHITECT];
  const s2 = state.studio.agentStatuses[AGENT_IDS.STRATEGIST];
  const s3 = state.studio.agentStatuses[AGENT_IDS.VISUALIZER];

  dom.connector12.classList.remove('is-active', 'is-complete');
  if (s1 === AGENT_STATUS.HANDING_OFF || s2 === AGENT_STATUS.THINKING) {
    dom.connector12.classList.add('is-active');
  } else if (s2 === AGENT_STATUS.HANDING_OFF || s2 === AGENT_STATUS.DONE) {
    dom.connector12.classList.add('is-complete');
  }

  dom.connector23.classList.remove('is-active', 'is-complete');
  if (s2 === AGENT_STATUS.HANDING_OFF || s3 === AGENT_STATUS.THINKING) {
    dom.connector23.classList.add('is-active');
  } else if (s3 === AGENT_STATUS.HANDING_OFF || s3 === AGENT_STATUS.DONE) {
    dom.connector23.classList.add('is-complete');
  }
}

function setAgentStatus(agentId, status) {
  state.studio.agentStatuses[agentId] = status;
  const stepEl = document.querySelector(`.stepper-step[data-agent="${agentId}"]`);
  if (stepEl) {
    stepEl.dataset.status = status;
    const badgeEl = stepEl.querySelector('.agent-status-badge');
    if (badgeEl) {
      const cls = STEP_BADGE_STYLES[status] || STEP_BADGE_STYLES[AGENT_STATUS.IDLE];
      badgeEl.className = `agent-status-badge inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-medium shrink-0 ${cls}`;
      badgeEl.textContent = LAB_STATUS_LABELS[status] || status;
    }
  }

  if (status === AGENT_STATUS.THINKING) {
    if (agentId === AGENT_IDS.ARCHITECT) {
      dom.loadingStageHint.textContent =
        'Agen 01 sedang mengaudit kesehatan skema data dan menyusun kueri SQL...';
    } else if (agentId === AGENT_IDS.STRATEGIST) {
      dom.loadingStageHint.textContent =
        'Agen 02 sedang merangkum metrik utama, pola risiko, dan temuan strategis...';
    } else if (agentId === AGENT_IDS.VISUALIZER) {
      dom.loadingStageHint.textContent =
        'Agen 03 sedang merancang grafik perbandingan interaktif...';
    }
  } else if (status === AGENT_STATUS.ERROR) {
    setLogsOpen(true);
  }

  updateStudioConnectors();
}

function resetStepperAndLogs() {
  Object.values(AGENT_IDS).forEach((id) => setAgentStatus(id, AGENT_STATUS.IDLE));
  state.studio.logCount = 0;
  dom.totalLogCount.textContent = '(0)';
  dom.unifiedLogStream.innerHTML = '';

  state.studio.agentPayloads = {
    [AGENT_IDS.ARCHITECT]: null,
    [AGENT_IDS.STRATEGIST]: null,
    [AGENT_IDS.VISUALIZER]: null,
  };
  dom.jsonView1.textContent = '// Menunggu eksekusi';
  dom.jsonView2.textContent = '// Menunggu eksekusi';
  dom.jsonView3.textContent = '// Menunggu eksekusi';

  hideStudioErrorBanner();
  setPipelineBadge('SIAP', 'idle');
}

function appendUnifiedLog(agentId, level, message) {
  const agentTag =
    agentId === AGENT_IDS.ARCHITECT
      ? 'AGENT-01'
      : agentId === AGENT_IDS.STRATEGIST
        ? 'AGENT-02'
        : 'AGENT-03';

  const levelColor = {
    info: 'text-zinc-300',
    thought: 'text-zinc-400',
    handoff: 'text-indigo-300',
    success: 'text-emerald-300',
    error: 'text-rose-400',
  };

  const now = new Date().toTimeString().slice(0, 8);
  const line = document.createElement('div');
  line.innerHTML = `<span class="text-zinc-600">${now}</span> <span class="text-zinc-500">[${agentTag}]</span> <span class="${
    levelColor[level] || 'text-zinc-300'
  }">${escapeHtml(message)}</span>`;

  dom.unifiedLogStream.appendChild(line);
  dom.unifiedLogStream.scrollTop = dom.unifiedLogStream.scrollHeight;

  state.studio.logCount += 1;
  dom.totalLogCount.textContent = `(${state.studio.logCount})`;
}

function setPipelineBadge(text, tone = 'idle') {
  const styles = {
    idle: 'bg-white/[0.05] text-zinc-300 border-white/[0.08]',
    running: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/30',
    done: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    error: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  };
  dom.pipelineOverallBadge.className = `text-[11px] font-mono px-2 py-0.5 rounded-md border tabular-nums ${
    styles[tone] || styles.idle
  }`;
  dom.pipelineOverallBadge.textContent = text;
}

function renderArchitectSection(architect) {
  state.studio.agentPayloads[AGENT_IDS.ARCHITECT] = architect;
  dom.jsonView1.textContent = JSON.stringify(architect, null, 2);

  dom.cleaningSqlOutput.textContent = architect.cleaningSQL || '-- Tidak ada kueri SQL pembersihan';
  dom.analysisSqlOutput.textContent = architect.analysisSQL || '-- Tidak ada kueri SQL agregasi';

  if (state.studio.dataset?.profile) {
    renderDataAuditTable(
      state.studio.dataset.profile,
      architect.auditNotes || [],
      architect.healthScore
    );
  }

  dom.workbenchMetaPill.textContent = `Skor Kesehatan ${architect.healthScore}/100 · 2 Kueri SQL · ${state.studio.dataset?.rows.length || 0} Baris`;
}

function renderStrategistSection(strategist) {
  state.studio.agentPayloads[AGENT_IDS.STRATEGIST] = strategist;
  dom.jsonView2.textContent = JSON.stringify(strategist, null, 2);

  dom.verdictModeBadge.textContent = `${getRouteBadgeText()} · ${state.modelName}`;
  dom.executiveSummaryText.innerHTML = formatScannableSummary(strategist.executiveSummary);

  const trendBadge = {
    up: { label: '↑ Naik', cls: 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25' },
    down: { label: '↓ Turun', cls: 'bg-rose-500/12 text-rose-300 border-rose-500/25' },
    neutral: { label: '— Stabil', cls: 'bg-white/[0.05] text-zinc-400 border-white/[0.08]' },
  };

  dom.kpiGrid.innerHTML = (strategist.keyMetrics || [])
    .map((kpi, idx) => {
      const t = trendBadge[kpi.trend] || trendBadge.neutral;
      const delayMs = idx * 60;
      return `
      <div data-scroll-reveal style="--reveal-delay: ${delayMs}ms" class="scroll-reveal surface-card rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-2.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-medium text-zinc-400 truncate">${escapeHtml(kpi.label)}</span>
          <span class="px-2 py-0.5 rounded-full text-[11px] font-medium border shrink-0 ${t.cls}">${t.label}</span>
        </div>
        <p class="text-xl sm:text-2xl font-semibold text-zinc-50 tracking-tight truncate tabular-nums" title="${escapeHtml(
          kpi.value
        )}">${escapeHtml(kpi.value)}</p>
      </div>`;
    })
    .join('');

  dom.insightsList.innerHTML = (strategist.insights || [])
    .map((item, idx) => {
      const isHigh = item.impact === 'High';
      const impactCls = isHigh
        ? 'bg-indigo-500/15 text-indigo-300 border-indigo-400/30'
        : 'bg-amber-500/12 text-amber-300 border-amber-400/25';
      const impactLabel = isHigh ? 'Dampak Tinggi' : 'Dampak Sedang';
      const delayMs = idx * 65;
      return `
      <article data-scroll-reveal style="--reveal-delay: ${delayMs}ms" class="scroll-reveal surface-card rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
        <div class="space-y-2">
          <span class="inline-block text-[10px] font-mono font-medium uppercase px-2 py-0.5 rounded-md border ${impactCls}">
            ${impactLabel}
          </span>
          <h3 class="text-sm font-semibold text-zinc-100 leading-snug">${escapeHtml(item.title)}</h3>
          <p class="text-xs text-zinc-400 leading-relaxed">${escapeHtml(item.detail)}</p>
        </div>
      </article>`;
    })
    .join('');

  dom.chartRecommendationNote.textContent = strategist.chartRecommendation || '';

  dom.analysisLoadingState.classList.add('hidden');
  dom.sectionVerdict.classList.remove('hidden');
  dom.sectionInsights.classList.remove('hidden');
  observeReveals(dom.viewResults);
  scheduleReadingProgressSync();
}

function destroyStudioCharts() {
  if (state.studio.charts.primary) {
    state.studio.charts.primary.destroy();
    state.studio.charts.primary = null;
  }
  if (state.studio.charts.secondary) {
    state.studio.charts.secondary.destroy();
    state.studio.charts.secondary = null;
  }
}

function renderStudioChartPayload(slotKey, canvasEl, titleEl, subtitleEl, chartSpec) {
  if (!chartSpec || !window.Chart) return;

  const chartType = chartSpec.type || 'bar';
  const rawSeries =
    Array.isArray(chartSpec.datasets) && chartSpec.datasets.length > 0
      ? chartSpec.datasets
      : [{ label: chartSpec.datasetLabel || 'Value', data: chartSpec.data || [] }];

  titleEl.textContent = chartSpec.title || 'Chart';
  subtitleEl.textContent = `${chartType.toUpperCase()} · ${rawSeries.map((s) => s.label).join(' vs ')}`;

  const labels = chartSpec.labels || [];
  const ctx = canvasEl.getContext('2d');
  const isMulti = rawSeries.length > 1;

  const datasets = rawSeries.map((series, idx) => {
    const values = series.data || [];
    const color = STUDIO_PALETTE[idx % STUDIO_PALETTE.length];

    if (chartType === 'line') {
      let bg = 'transparent';
      if (idx === 0) {
        const gradient = ctx.createLinearGradient(0, 0, 0, 280);
        gradient.addColorStop(0, 'rgba(99, 102, 241, 0.28)');
        gradient.addColorStop(1, 'rgba(99, 102, 241, 0.0)');
        bg = gradient;
      }
      return {
        label: series.label || `Series ${idx + 1}`,
        data: values,
        borderColor: color,
        backgroundColor: bg,
        pointBackgroundColor: STUDIO_PALETTE[(idx + 1) % STUDIO_PALETTE.length],
        pointBorderColor: '#181a20',
        pointBorderWidth: 2,
        pointRadius: 4,
        pointHoverRadius: 6,
        borderWidth: 2.5,
        fill: idx === 0,
        tension: 0.35,
      };
    }

    if (chartType === 'doughnut') {
      return {
        label: series.label || 'Share',
        data: values,
        backgroundColor: labels.map((_, i) => STUDIO_PALETTE[i % STUDIO_PALETTE.length]),
        borderColor: '#181a20',
        borderWidth: 2,
        hoverOffset: 6,
      };
    }

    return {
      label: series.label || `Series ${idx + 1}`,
      data: values,
      backgroundColor: isMulti
        ? color
        : labels.map((_, i) => STUDIO_PALETTE[i % STUDIO_PALETTE.length]),
      borderWidth: 0,
      borderRadius: 6,
      maxBarThickness: 46,
    };
  });

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction:
      chartType === 'doughnut'
        ? { mode: 'nearest', intersect: true }
        : { mode: 'index', intersect: false },
    plugins: {
      legend: {
        display: chartType === 'doughnut' || isMulti,
        position: chartType === 'doughnut' ? 'right' : 'top',
        align: chartType === 'doughnut' ? 'center' : 'start',
        labels: {
          color: '#a1a1aa',
          font: { family: 'Inter, sans-serif', size: 11 },
          boxWidth: 10,
          padding: 12,
        },
      },
      tooltip: {
        mode: chartType === 'doughnut' ? 'nearest' : 'index',
        intersect: chartType === 'doughnut',
        backgroundColor: '#1f222b',
        titleColor: '#fafafa',
        bodyColor: '#d4d4d8',
        borderColor: 'rgba(255, 255, 255, 0.14)',
        borderWidth: 1,
        padding: 10,
        cornerRadius: 8,
        titleFont: { family: 'Inter, sans-serif', size: 12, weight: '600' },
        bodyFont: { family: 'JetBrains Mono, monospace', size: 11 },
      },
    },
  };

  if (chartType === 'doughnut') {
    options.cutout = '62%';
  } else {
    options.scales = {
      x: {
        ticks: { color: '#71717a', font: { family: 'Inter, sans-serif', size: 11 } },
        grid: { display: false },
        border: { color: 'rgba(255, 255, 255, 0.08)' },
      },
      y: {
        ticks: { color: '#71717a', font: { family: 'JetBrains Mono, monospace', size: 11 } },
        grid: { color: 'rgba(255, 255, 255, 0.06)' },
        border: { display: false },
      },
    };
  }

  state.studio.charts[slotKey] = new window.Chart(ctx, {
    type: chartType,
    data: { labels, datasets },
    options,
  });
}

function renderVisualizerSection(visualizer) {
  state.studio.agentPayloads[AGENT_IDS.VISUALIZER] = visualizer;
  dom.jsonView3.textContent = JSON.stringify(visualizer, null, 2);

  dom.sectionCharts.classList.remove('hidden');
  observeReveals(dom.viewResults);
  destroyStudioCharts();

  const [chart1, chart2] = visualizer.charts || [];
  renderStudioChartPayload(
    'primary',
    dom.chartPrimaryCanvas,
    dom.chartPrimaryTitle,
    dom.chartPrimarySubtitle,
    chart1
  );
  renderStudioChartPayload(
    'secondary',
    dom.chartSecondaryCanvas,
    dom.chartSecondaryTitle,
    dom.chartSecondarySubtitle,
    chart2
  );
  scheduleReadingProgressSync();
}

function setWorkbenchOpen(open) {
  state.studio.workbenchOpen = open;
  dom.workbenchBody.classList.toggle('hidden', !open);
  dom.btnToggleWorkbench.setAttribute('aria-expanded', String(open));
  dom.workbenchToggleLabel.textContent = open ? 'Tutup Detail' : 'Buka Detail';
  dom.workbenchChevron.style.transform = open ? 'rotate(180deg)' : 'rotate(0deg)';
}

function switchWorkbenchTab(tabId) {
  state.studio.activeWbTab = tabId;
  document.querySelectorAll('.workbench-tab').forEach((btn) => {
    const isActive = btn.dataset.wbTab === tabId;
    btn.setAttribute('aria-selected', String(isActive));
    btn.className = isActive
      ? 'workbench-tab py-3 text-xs font-medium whitespace-nowrap border-b-2 border-indigo-500 text-zinc-100 transition-colors'
      : 'workbench-tab py-3 text-xs font-medium whitespace-nowrap border-b-2 border-transparent text-zinc-400 hover:text-zinc-200 transition-colors';
  });

  document.querySelectorAll('.wb-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== `wb-panel-${tabId}`);
  });
}

function buildStudioMarkdownReport() {
  if (!state.studio.lastReport || !state.studio.dataset) return null;

  const { architect, strategist, goal, routingMode, modelName, completedAt } =
    state.studio.lastReport;
  const { filename, rows, headers, profile } = state.studio.dataset;

  const kpiLines = (strategist.keyMetrics || [])
    .map((m) => `| ${m.label} | ${m.value} | ${m.trend.toUpperCase()} |`)
    .join('\n');

  const insightLines = (strategist.insights || [])
    .map((ins, i) => {
      const impactText = ins.impact === 'High' ? 'Dampak Tinggi' : 'Dampak Sedang';
      return `${i + 1}. **[${impactText}] ${ins.title}** — ${ins.detail}`;
    })
    .join('\n');

  const auditNoteLines = (architect.auditNotes || []).map((n) => `- ${n}`).join('\n');

  const profileLines = (profile || [])
    .map(
      (c) =>
        `| \`${c.name}\` | ${c.type} | ${c.completeness}% | ${c.uniqueCount} | ${c.rangeOrSample} |`
    )
    .join('\n');

  return [
    `# Hnfz Analyst (Lab) — Laporan Bedah Data`,
    ``,
    `- **Sumber Data**: \`${filename}\` (${rows.length} baris, ${headers.length} kolom)`,
    `- **Tujuan Analisis**: ${goal}`,
    `- **Mesin AI**: ${routingMode} (${modelName})`,
    `- **Waktu Dibuat**: ${completedAt}`,
    ``,
    `## Ringkasan Eksekutif`,
    ``,
    strategist.executiveSummary,
    ``,
    `## Metrik Utama`,
    ``,
    `| Metrik | Nilai | Tren |`,
    `| :--- | :--- | :--- |`,
    kpiLines,
    ``,
    `## Temuan Kunci & Rekomendasi`,
    ``,
    insightLines,
    ``,
    `## Audit Data (Skor Kesehatan: ${architect.healthScore}/100)`,
    ``,
    auditNoteLines,
    ``,
    `| Kolom | Tipe | Kelengkapan | Nilai Unik | Rentang / Contoh |`,
    `| :--- | :--- | :--- | :--- | :--- |`,
    profileLines,
    ``,
    `## Kueri SQL`,
    ``,
    `### 1. SQL Pembersihan Data`,
    `\`\`\`sql`,
    architect.cleaningSQL,
    `\`\`\``,
    ``,
    `### 2. SQL Agregasi Analitik`,
    `\`\`\`sql`,
    architect.analysisSQL,
    `\`\`\``,
    ``,
  ].join('\n');
}

function handleExportMarkdown() {
  const isPulse = state.appMode === 'pulse';
  const md = isPulse ? buildPulseMarkdownReport() : buildStudioMarkdownReport();

  if (!md) {
    showToast('Jalankan analisis terlebih dahulu sebelum ekspor .md.');
    return;
  }

  const slugSource = isPulse
    ? state.pulse.lastReport?.question?.slice(0, 32) || 'radar-pasar'
    : state.studio.dataset?.filename?.replace(/\.csv$/i, '') || 'lab-data';

  const baseName = slugSource
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  const prefix = isPulse ? 'hnfz-radar' : 'hnfz-lab';

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${prefix}-${baseName}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`Berhasil ekspor ${prefix}-${baseName}.md`);
}

async function handleLaunchStudioPipeline() {
  const rawInputVal = dom.labRawDataInput?.value.trim() || '';

  // Sync manual textarea edits if user pasted/edited text directly
  if (rawInputVal && (!state.studio.dataset || state.studio.dataset.sourceRawText !== rawInputVal)) {
    const fallbackName = state.studio.dataset?.isSample
      ? state.studio.dataset.filename
      : 'data_lab.csv';
    const parsedManual = parseFlexibleLabInput(rawInputVal, fallbackName);
    if (!parsedManual) {
      showToast('Format data belum terbaca. Upload file .csv atau tempel tabel/catatan riset.');
      dom.labRawDataInput?.focus();
      return;
    }
    const stillMatchesSample =
      state.studio.dataset?.isSample && state.studio.dataset.sourceRawText === rawInputVal;
    state.studio.dataset = {
      ...parsedManual,
      isSample: Boolean(stillMatchesSample),
      sampleId: stillMatchesSample ? state.studio.dataset.sampleId : null,
      sampleName: stillMatchesSample ? state.studio.dataset.sampleName : null,
      sourceRawText: rawInputVal,
    };
    renderComposerDatasetChip();
    renderRawDataPreview();
    renderDataAuditTable(parsedManual.profile, [], null);
  }

  if (!state.studio.dataset) {
    showToast('Upload file .csv, tempel data mentah, atau klik salah satu data contoh.');
    dom.labRawDataInput?.focus();
    return;
  }

  abortActivePipeline();
  const controller = new AbortController();
  activeAbortController = controller;
  const runToken = ++activeRunToken;
  const isStale = () => controller.signal.aborted || runToken !== activeRunToken;

  const goal = dom.businessGoalInput.value.trim() || DEFAULT_LAB_GOAL;

  state.studio.isRunning = true;
  state.studio.lastReport = null;
  syncNavbarButtons();
  dom.btnLaunchPipeline.disabled = true;
  dom.btnRerunPipeline.disabled = true;
  dom.launchBtnText.textContent = 'Menganalisis...';

  resetStepperAndLogs();
  showResultsView(goal);
  setPipelineBadge('BERJALAN', 'running');

  try {
    const result = await runMultiAgentPipeline(
      {
        dataset: state.studio.dataset,
        goal,
        apiKey: state.apiKey,
        modelName: state.modelName,
        signal: controller.signal,
      },
      {
        onStatusChange: (agentId, status) => {
          if (!isStale()) setAgentStatus(agentId, status);
        },
        onLog: (agentId, level, msg) => {
          if (!isStale()) appendUnifiedLog(agentId, level, msg);
        },
        onHandoff: (_fromId, toId, summary) => {
          if (isStale()) return;
          const preview = summary.length > 96 ? `${summary.slice(0, 96)}...` : summary;
          appendUnifiedLog(toId, 'handoff', `Oper data diterima: ${preview}`);
        },
        onAgentComplete: (agentId, partial) => {
          if (isStale()) return;
          if (agentId === AGENT_IDS.ARCHITECT && partial.architect) {
            renderArchitectSection(partial.architect);
          } else if (agentId === AGENT_IDS.STRATEGIST && partial.strategist) {
            renderStrategistSection(partial.strategist);
          } else if (agentId === AGENT_IDS.VISUALIZER && partial.visualizer) {
            renderVisualizerSection(partial.visualizer);
          }
        },
      }
    );

    if (isStale()) return;

    state.studio.lastReport = {
      ...result,
      goal,
      routingMode: getRouteBadgeText(),
      modelName: state.modelName,
      completedAt: new Date().toISOString(),
    };
    syncNavbarButtons();
    setPipelineBadge('SELESAI', 'done');
  } catch (err) {
    if (err?.name === 'AbortError' || isStale()) return;
    console.error('Lab pipeline error:', err);
    setPipelineBadge('GANGGUAN', 'error');
    showStudioErrorBanner(err);
  } finally {
    if (runToken === activeRunToken) {
      activeAbortController = null;
      state.studio.isRunning = false;
      dom.btnLaunchPipeline.disabled = false;
      dom.btnRerunPipeline.disabled = false;
      dom.launchBtnText.textContent = 'Jalankan Lab →';
    }
  }
}

function handleFileUpload(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
    showToast('Pilih file berformat .csv yang valid.');
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    const content = String(e.target?.result || '');
    if (dom.labRawDataInput) dom.labRawDataInput.value = '';
    loadCsvText(content, file.name, null, { isSample: false, syncTextarea: false });
  };
  reader.onerror = () => showToast('Gagal membaca file .csv.');
  reader.readAsText(file);
}

/* =========================================================
   Event Wiring
   ========================================================= */
function bindEvents() {
  dom.navBrandReset?.addEventListener('click', (e) => {
    e.preventDefault();
    if (state.appMode === 'pulse') {
      showPulseEntryView();
    } else {
      showEntryView();
    }
  });

  dom.appModePulse.addEventListener('click', () => setAppMode('pulse'));
  dom.appModeStudio.addEventListener('click', () => setAppMode('studio'));
  dom.btnExportMd.addEventListener('click', handleExportMarkdown);

  // Settings Modal & Error Banner CTAs
  dom.btnOpenSettings.addEventListener('click', openSettingsModal);
  dom.btnPulseErrorSettings?.addEventListener('click', openSettingsModal);
  dom.btnStudioErrorSettings?.addEventListener('click', openSettingsModal);
  dom.btnCloseSettings.addEventListener('click', closeSettingsModal);
  dom.btnCancelSettings.addEventListener('click', closeSettingsModal);

  dom.settingsModal.addEventListener('click', (e) => {
    if (e.target === dom.settingsModal) closeSettingsModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dom.settingsModal.classList.contains('hidden')) {
      closeSettingsModal();
    }
  });

  dom.btnToggleKeyVisibility.addEventListener('click', () => {
    const isPassword = dom.inputApiKey.type === 'password';
    dom.inputApiKey.type = isPassword ? 'text' : 'password';
    dom.btnToggleKeyVisibility.textContent = isPassword ? 'Hide' : 'Show';
  });

  document.querySelectorAll('.model-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      dom.inputModelName.value = btn.dataset.modelPreset || DEFAULT_MODEL;
    });
  });

  dom.settingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    state.apiKey = dom.inputApiKey.value.trim();
    state.modelName = resolveActiveModel(dom.inputModelName.value);
    if (state.apiKey) {
      localStorage.setItem(STORAGE_KEYS.API_KEY, state.apiKey);
    } else {
      localStorage.removeItem(STORAGE_KEYS.API_KEY);
    }
    localStorage.setItem(STORAGE_KEYS.MODEL_NAME, state.modelName);
    syncSettingsUi();
    closeSettingsModal();
    showToast(`Saved (${getRouteBadgeText()} · ${state.modelName})`);
  });

  dom.btnClearSettings.addEventListener('click', () => {
    state.apiKey = '';
    state.modelName = DEFAULT_MODEL;
    localStorage.removeItem(STORAGE_KEYS.API_KEY);
    localStorage.setItem(STORAGE_KEYS.MODEL_NAME, DEFAULT_MODEL);
    syncSettingsUi();
    showToast('Using Free Server (Live · Free)');
  });

  // Pulse Events
  dom.btnPulseLaunch.addEventListener('click', () => handlePulseLaunch());
  dom.btnPulseRerun.addEventListener('click', () =>
    handlePulseLaunch(dom.pulseActiveQuestion.textContent)
  );
  dom.btnPulseBack?.addEventListener('click', () => showPulseEntryView());
  dom.btnPulseNew.addEventListener('click', () => showPulseEntryView());

  dom.pulseQuestionInput.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handlePulseLaunch();
    }
  });

  document.querySelectorAll('.pulse-prompt-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const promptText = chip.dataset.pulsePrompt || '';
      if (promptText) handlePulseLaunch(promptText);
    });
  });

  dom.btnPulseLogs.addEventListener('click', () => setPulseLogsOpen(!state.pulse.logsOpen));
  dom.btnPulseDeepdive.addEventListener('click', () =>
    setPulseDeepDiveOpen(!state.pulse.deepDiveOpen)
  );

  document.querySelectorAll('.pulse-dd-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      if (tab.dataset.pulseTab) switchPulseDeepDiveTab(tab.dataset.pulseTab);
    });
  });

  document.querySelectorAll('.pulse-copy-json').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.pulseCopy;
      const payload = id ? state.pulse.agentPayloads[id] : null;
      if (!payload) {
        showToast('No JSON payload yet.');
        return;
      }
      copyText(JSON.stringify(payload, null, 2), 'Copied JSON');
    });
  });

  // Studio Events
  dom.btnAttachCsv.addEventListener('click', () => dom.csvFileInput.click());
  dom.csvFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleFileUpload(file);
  });

  ['dragenter', 'dragover'].forEach((evt) => {
    dom.csvDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dom.csvDropzone.classList.add('dropzone-active');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    dom.csvDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dom.csvDropzone.classList.remove('dropzone-active');
    });
  });

  dom.csvDropzone.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFileUpload(file);
  });

  dom.btnClearDataset.addEventListener('click', clearDataset);
  dom.btnResetLab?.addEventListener('click', () => resetLabInputs());

  dom.labRawDataInput?.addEventListener('input', () => {
    if (
      state.studio.dataset?.isSample &&
      dom.labRawDataInput.value.trim() !== state.studio.dataset.sourceRawText
    ) {
      state.studio.dataset = null;
      highlightSelectedSampleCard(null);
      renderComposerDatasetChip();
    }
    syncLabComposerUi();
  });

  dom.businessGoalInput?.addEventListener('input', () => {
    syncLabComposerUi();
  });

  document.querySelectorAll('.sample-dataset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sample = SAMPLE_DATASETS[btn.dataset.sample];
      if (!sample) return;
      const loaded = loadCsvText(sample.csv, sample.filename, sample.suggestedGoal, {
        silentToast: true,
        isSample: true,
        sampleId: sample.id,
        sampleName: sample.name,
        syncTextarea: true,
      });
      if (loaded) {
        dom.csvDropzone?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        showToast(`Contoh "${sample.name}" dimuat — klik Jalankan Lab → untuk mulai.`);
      }
    });
  });

  dom.businessGoalInput.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleLaunchStudioPipeline();
    }
  });

  dom.labRawDataInput?.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleLaunchStudioPipeline();
    }
  });

  dom.btnLaunchPipeline.addEventListener('click', handleLaunchStudioPipeline);
  dom.btnRerunPipeline.addEventListener('click', handleLaunchStudioPipeline);
  dom.btnStudioBack?.addEventListener('click', () => showEntryView());
  dom.btnNewAnalysis.addEventListener('click', () => showEntryView({ clearInputs: true }));

  dom.btnToggleLogs.addEventListener('click', () => setLogsOpen(!state.studio.logsOpen));
  dom.btnToggleWorkbench.addEventListener('click', () =>
    setWorkbenchOpen(!state.studio.workbenchOpen)
  );

  document.querySelectorAll('.workbench-tab').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      if (tabBtn.dataset.wbTab) switchWorkbenchTab(tabBtn.dataset.wbTab);
    });
  });

  dom.btnCopyCleaningSql.addEventListener('click', () =>
    copyText(dom.cleaningSqlOutput.textContent, 'SQL berhasil disalin')
  );
  dom.btnCopyAnalysisSql.addEventListener('click', () =>
    copyText(dom.analysisSqlOutput.textContent, 'SQL berhasil disalin')
  );

  document.querySelectorAll('.copy-json-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const agentId = btn.dataset.agent;
      const payload = agentId ? state.studio.agentPayloads[agentId] : null;
      if (!payload) {
        showToast('Belum ada data JSON agen.');
        return;
      }
      copyText(JSON.stringify(payload, null, 2), 'JSON berhasil disalin');
    });
  });
}

function handlePopState(e) {
  if (suppressNextPopState) {
    suppressNextPopState = false;
    return;
  }

  pushedResultsHistoryDepth = Math.max(0, pushedResultsHistoryDepth - 1);
  abortActivePipeline();

  const targetMode = e.state?.appMode === 'studio' ? 'studio' : state.appMode;
  if (targetMode !== state.appMode) {
    setAppMode(targetMode, { fromPopState: true });
  }

  const targetView = e.state?.view || 'entry';
  if (targetView === 'entry') {
    if (state.appMode === 'pulse') {
      showPulseEntryView({ syncHistory: false });
    } else {
      showEntryView({ syncHistory: false });
    }
  } else if (state.appMode === 'pulse' && state.pulse.lastReport) {
    dom.pulseViewEntry.classList.add('hidden');
    dom.pulseViewResults.classList.remove('hidden');
    triggerViewCrossfade(dom.pulseViewResults);
    observeReveals(dom.pulseViewResults);
    syncReadingProgress();
  } else if (state.appMode === 'studio' && state.studio.lastReport) {
    dom.viewEntry.classList.add('hidden');
    dom.viewResults.classList.remove('hidden');
    triggerViewCrossfade(dom.viewResults);
    observeReveals(dom.viewResults);
    syncReadingProgress();
  } else if (state.appMode === 'pulse') {
    showPulseEntryView({ syncHistory: false });
  } else {
    showEntryView({ syncHistory: false });
  }
}

function init() {
  cacheDom();
  initScrollRevealObserver();
  loadSettings();
  window.history.replaceState({ appMode: 'pulse', view: 'entry' }, '');
  window.addEventListener('popstate', handlePopState);
  window.addEventListener('scroll', scheduleReadingProgressSync, { passive: true });
  window.addEventListener('resize', scheduleReadingProgressSync, { passive: true });
  setAppMode('pulse', { fromPopState: true, initialLoad: true });
  resetLabInputs({ silent: true });
  bindEvents();
  refreshIcons();
  setTimeout(() => {
    document.body.classList.remove('is-initial-load');
  }, 2100);
}

document.addEventListener('DOMContentLoaded', init);
