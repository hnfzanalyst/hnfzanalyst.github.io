/*!
 * Hnfz Analyst™ — Copyright (c) 2026 T. Hanif A. All Rights Reserved.
 * Unauthorized copying, cloning, or redistribution is strictly prohibited.
 * Official site: https://hnfzanalyst.github.io
 */

import { RADAR_TOPIC_CATEGORIES, SAMPLE_DATASETS } from './sample-data.js?v=2.4.1';
import {
  DEFAULT_PROXY_URL,
  DEFAULT_MODEL,
  BYOK_PROVIDERS,
  AGENT_IDS,
  PULSE_AGENT_IDS,
  AGENT_STATUS,
  detectProviderFromApiKey,
  resolveEffectiveProvider,
  normalizeCustomEndpointUrl,
  isModelMatchingProvider,
  resolveActiveModel,
  migrateStoredModelId,
  normalizeSourceId,
  sanitizeExternalUrl,
  runMultiAgentPipeline,
  runPulsePipeline,
} from './agents.js?v=2.4.1';

const STORAGE_KEYS = {
  API_KEY: 'adma_gemini_api_key',
  MODEL_NAME: 'adma_gemini_model',
  PROVIDER: 'hnfz_byok_provider',
  CUSTOM_BASE_URL: 'hnfz_byok_base_url',
};

const ALLOWED_HOSTNAMES = new Set([
  'hnfzanalyst.github.io',
  'hnfzanalyst.pages.dev',
  'localhost',
  '127.0.0.1',
]);

const MAX_PREVIEW_ROWS = 10;

const PROXY_BUSY_MESSAGE =
  'Server gratis lagi rame banget nih. Tunggu sebentar, atau masukkan API Key pribadimu (Gemini / OpenAI / OpenRouter / Claude / Groq) di Settings biar langsung lancar!';

// High-Contrast Chart Palettes (Radar Light & Lab Dark)
const PULSE_BAR_COLORS = ['#2546F0', '#0D9488', '#334155', '#64748B', '#94A3B8'];
const STUDIO_BAR_COLORS = ['#BEF264', '#38BDF8', '#818CF8', '#475569', '#64748B'];

// Dedicated Chart.js Instance Registry Keyed Strictly by Canvas DOM ID
const chartInstances = {};

const state = {
  appMode: 'pulse', // 'pulse' | 'studio'
  apiKey: '',
  provider: 'auto',
  draftProvider: 'auto',
  customBaseUrl: '',
  modelName: DEFAULT_MODEL,

  telemetry: {
    popoverOpen: false,
    checked: false,
    ok: false,
    latencyMs: null,
    geminiReady: true,
    tavilyReady: true,
    isOffline: typeof navigator !== 'undefined' && navigator.onLine === false,
  },

  pulse: {
    isRunning: false,
    lastQuestion: '',
    activeCategory: 'ide-bisnis',
    shownTopicIndices: {},
    lastDisplayedIndices: {},
    stepperCompleted: false,
    stepperDetailsExpanded: false,
    logsOpen: false,
    sourcesOpen: false,
    drawerTab: 'logs',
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
    lastRun: null,
    isRunning: false,
    stepperCompleted: false,
    stepperDetailsExpanded: false,
    logsOpen: false,
    sourcesOpen: false,
    drawerTab: 'logs',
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
let manualQuickTabLockUntil = 0;
let manualQuickTabTargetId = null;
let manualQuickTabUnlockTimer = null;

/* =========================================================
   Real-Time AI Agent Cursor (V2.2 Curved Bezier Flight, Click Ripple, Figma Marquee & Relay)
   ========================================================= */
const AGENT_CURSOR_PERSONAS = {
  pulse: {
    [PULSE_AGENT_IDS.SCOUT]: {
      name: 'Trend Scout',
      theme: 'cobalt',
      ripple: 'cobalt',
      marqueeTag: 'Inspecting · Trend Scout',
      defaultAction: '🔍 Mencari data web terbaru...',
    },
    [PULSE_AGENT_IDS.STRATEGIST]: {
      name: 'Vibe Strategist',
      theme: 'lime',
      ripple: 'lime',
      marqueeTag: 'Scoring · Vibe Strategist',
      defaultAction: '⚡ Mengukur skor & peluang...',
    },
    [PULSE_AGENT_IDS.STORYTELLER]: {
      name: 'Visual Storyteller',
      theme: 'indigo',
      ripple: 'cobalt',
      marqueeTag: 'Building · Storyteller',
      defaultAction: '✨ Merakit grafik & kartu...',
    },
  },
  studio: {
    [AGENT_IDS.ARCHITECT]: {
      name: 'Data Auditor',
      theme: 'cobalt',
      ripple: 'cobalt',
      marqueeTag: 'Inspecting · Data Auditor',
      defaultAction: '🔎 Memindai baris & anomali...',
    },
    [AGENT_IDS.STRATEGIST]: {
      name: 'Pattern Analyst',
      theme: 'lime',
      ripple: 'lime',
      marqueeTag: 'Mapping · Pattern Analyst',
      defaultAction: '📊 Memetakan juara vs waspada...',
    },
    [AGENT_IDS.VISUALIZER]: {
      name: 'Brief Architect',
      theme: 'indigo',
      ripple: 'cobalt',
      marqueeTag: 'Building · Brief Architect',
      defaultAction: '✨ Menyusun laporan & jejak data...',
    },
  },
};

const activeCursorRipples = new Set();

const agentCursorState = {
  active: false,
  mode: 'pulse',
  agentId: null,
  customActionText: '',
  tick: 0,
  rafId: null,
  relayToken: 0,
  relayTimerId: null,
  relayCleanTimerId: null,
  focusedEl: null,
  x: 42,
  y: 124,
  tiltDeg: 0,
  clickPressUntil: 0,
  phase: 'dwell', // 'flight' | 'dwell'
  flight: null,
  dwellStart: 0,
  dwellEnd: 0,
  dwellAnchor: { x: 42, y: 124 },
  floatSeed: 0,
};

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function clearAgentCursorMarquee() {
  if (agentCursorState.focusedEl) {
    agentCursorState.focusedEl.classList.remove('figma-select-active');
    agentCursorState.focusedEl.removeAttribute('data-figma-tag');
    agentCursorState.focusedEl = null;
  }
  document.querySelectorAll('.figma-select-active').forEach((el) => {
    el.classList.remove('figma-select-active');
    el.removeAttribute('data-figma-tag');
  });
}

function clearAllCursorRipples() {
  activeCursorRipples.forEach((entry) => {
    clearTimeout(entry.timeoutId);
    entry.el.remove();
  });
  activeCursorRipples.clear();
  document.querySelectorAll('.cursor-ripple').forEach((el) => el.remove());
}

function spawnCursorClickRipple(x, y, rippleTone = 'cobalt') {
  if (!agentCursorState.active || prefersReducedMotion()) return;
  const ripple = document.createElement('div');
  ripple.className = `cursor-ripple cursor-ripple--${rippleTone === 'lime' ? 'lime' : 'cobalt'}`;
  ripple.style.left = `${Math.round(x + 2)}px`;
  ripple.style.top = `${Math.round(y + 2)}px`;
  ripple.setAttribute('aria-hidden', 'true');

  const entry = { el: ripple, timeoutId: null };
  const cleanup = () => {
    clearTimeout(entry.timeoutId);
    activeCursorRipples.delete(entry);
    ripple.remove();
  };
  entry.timeoutId = window.setTimeout(cleanup, 580);
  ripple.addEventListener('animationend', cleanup, { once: true });

  activeCursorRipples.add(entry);
  document.body.appendChild(ripple);
}

const SCROLL_LOCK_KEYS = new Set([
  ' ',
  'PageUp',
  'PageDown',
  'End',
  'Home',
  'ArrowUp',
  'ArrowDown',
]);

let isAnalysisScrollLocked = false;

function isInsideScrollableOverlay(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('#settings-modal, #pulse-logs-drawer, #agent-logs-drawer'));
}

function preventLockedScrollEvent(e) {
  if (!isAnalysisScrollLocked) return;
  if (isInsideScrollableOverlay(e.target)) return;
  e.preventDefault();
}

function preventLockedScrollKey(e) {
  if (!isAnalysisScrollLocked) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof Element) {
    if (
      e.target.closest('input, textarea, select, [contenteditable="true"]') ||
      isInsideScrollableOverlay(e.target)
    ) {
      return;
    }
  }
  if (SCROLL_LOCK_KEYS.has(e.key)) {
    e.preventDefault();
  }
}

function lockAnalysisScroll() {
  window.scrollTo(0, 0);
  if (isAnalysisScrollLocked) return;

  const scrollbarGap = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
  if (scrollbarGap > 0) {
    document.body.style.paddingRight = `${scrollbarGap}px`;
  }

  isAnalysisScrollLocked = true;
  document.documentElement.classList.add('is-scroll-locked');
  document.body.classList.add('is-scroll-locked');

  window.addEventListener('wheel', preventLockedScrollEvent, { passive: false });
  window.addEventListener('touchmove', preventLockedScrollEvent, { passive: false });
  window.addEventListener('keydown', preventLockedScrollKey);
}

function unlockAnalysisScroll() {
  if (
    !isAnalysisScrollLocked &&
    !document.body.classList.contains('is-scroll-locked') &&
    !document.documentElement.classList.contains('is-scroll-locked')
  ) {
    return;
  }

  isAnalysisScrollLocked = false;
  document.documentElement.classList.remove('is-scroll-locked');
  document.body.classList.remove('is-scroll-locked');
  document.body.style.paddingRight = '';

  window.removeEventListener('wheel', preventLockedScrollEvent);
  window.removeEventListener('touchmove', preventLockedScrollEvent);
  window.removeEventListener('keydown', preventLockedScrollKey);

  requestAnimationFrame(() => {
    const activeRoot = state.appMode === 'pulse' ? dom.pulseViewResults : dom.viewResults;
    if (activeRoot && !activeRoot.classList.contains('hidden')) {
      observeReveals(activeRoot);
    }
    scheduleReadingProgressSync();
  });
}

function stopAgentCursor() {
  unlockAnalysisScroll();
  agentCursorState.active = false;
  agentCursorState.relayToken += 1;
  agentCursorState.customActionText = '';

  if (agentCursorState.rafId !== null) {
    cancelAnimationFrame(agentCursorState.rafId);
    agentCursorState.rafId = null;
  }
  if (agentCursorState.relayTimerId !== null) {
    clearTimeout(agentCursorState.relayTimerId);
    agentCursorState.relayTimerId = null;
  }
  if (agentCursorState.relayCleanTimerId !== null) {
    clearTimeout(agentCursorState.relayCleanTimerId);
    agentCursorState.relayCleanTimerId = null;
  }

  clearAgentCursorMarquee();
  clearAllCursorRipples();

  if (dom.agentCursorBody) {
    dom.agentCursorBody.classList.remove('is-relay-out', 'is-relay-in');
  }
  if (dom.agentCursorArrowWrap) {
    dom.agentCursorArrowWrap.style.transform = '';
  }
  if (dom.agentLiveCursor) {
    dom.agentLiveCursor.classList.remove('is-visible');
  }
}

function getActiveCursorPersona() {
  const group = AGENT_CURSOR_PERSONAS[agentCursorState.mode] || AGENT_CURSOR_PERSONAS.pulse;
  return group[agentCursorState.agentId] || Object.values(group)[0];
}

function syncCursorPersonaDom() {
  if (!dom.agentLiveCursor) return;
  const persona = getActiveCursorPersona();
  if (!persona) return;
  dom.agentLiveCursor.dataset.theme = persona.theme;
  if (dom.agentCursorName) {
    dom.agentCursorName.textContent = persona.name;
  }
  if (dom.agentCursorAction) {
    dom.agentCursorAction.textContent =
      agentCursorState.customActionText || persona.defaultAction;
  }
}

function setAgentCursorActionText(mode, agentId, text) {
  if (!agentCursorState.active || agentCursorState.mode !== mode) return;
  if (agentId && agentCursorState.agentId !== agentId) return;
  agentCursorState.customActionText = String(text || '').trim();
  syncCursorPersonaDom();
}

function clampCursorViewportPoint(rawX, rawY) {
  const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
  const vh = window.innerHeight || document.documentElement.clientHeight || 800;
  const measuredW = dom.agentLiveCursor?.offsetWidth || 240;
  const cursorW = Math.max(185, Math.min(320, measuredW));

  const maxX = Math.max(16, vw - cursorW - 16);
  const maxY = Math.max(80, vh - 60);

  return {
    x: Math.max(16, Math.min(maxX, rawX)),
    y: Math.max(80, Math.min(maxY, rawY)),
    vw,
    vh,
    cursorW,
  };
}

function collectVisibleCursorTargets(mode) {
  const root = mode === 'pulse' ? dom.pulseViewResults : dom.viewResults;
  if (!root || root.classList.contains('hidden')) return [];

  const selectors =
    mode === 'pulse'
      ? [
          '.pulse-step[data-status="THINKING"], .pulse-step[data-status="HANDING OFF"], .pulse-step[data-status="RUNNING"]',
          '#pulse-loading-state',
          '#pulse-section-vibe > .bento-card',
          '#pulse-scorecard-grid > div',
          '#pulse-stats-grid > div',
          '#pulse-section-charts .bento-card',
          '#pulse-section-reality > .bento-card',
          '#pulse-playbook-grid > article',
        ]
      : [
          '.stepper-step[data-status="THINKING"], .stepper-step[data-status="HANDING OFF"], .stepper-step[data-status="RUNNING"]',
          '#lab-data-health-strip',
          '#analysis-loading-state',
          '#section-verdict > .surface-card',
          '#kpi-grid > div',
          '#section-charts .surface-card',
          '#lab-breakdown-card',
          '#insights-list > article',
          '#recommendations-list > article',
        ];

  const vh = window.innerHeight || document.documentElement.clientHeight || 800;
  const matches = [];
  const seen = new Set();

  selectors.forEach((sel) => {
    root.querySelectorAll(sel).forEach((el) => {
      if (seen.has(el)) return;
      seen.add(el);
      if (el.classList.contains('hidden') || el.closest('.hidden')) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      // Strictly visible in-viewport elements only
      if (rect.top >= 76 && rect.bottom <= vh - 24) {
        matches.push({ el, rect });
      }
    });
  });

  return matches;
}

function launchNextCursorFlight(now, preferFirstTarget = false) {
  if (!agentCursorState.active || !dom.agentLiveCursor) return;

  const targets = collectVisibleCursorTargets(agentCursorState.mode);
  let targetEl = null;
  let destX = 0;
  let destY = 0;

  if (targets.length > 0) {
    let pickIdx = 0;
    if (!preferFirstTarget && targets.length > 1) {
      pickIdx = agentCursorState.tick % targets.length;
      if (targets[pickIdx].el === agentCursorState.focusedEl) {
        pickIdx = (pickIdx + 1) % targets.length;
      }
    }
    const chosen = targets[pickIdx];
    targetEl = chosen.el;
    const rect = chosen.rect;
    const xRatios = [0.54, 0.28, 0.68, 0.4];
    const ratio = xRatios[agentCursorState.tick % xRatios.length];
    const rawX = rect.left + Math.min(rect.width - 28, Math.max(20, rect.width * ratio));
    const rawY = Math.max(rect.top + 16, Math.min(rect.top + 44, rect.bottom - 16));
    const clamped = clampCursorViewportPoint(rawX, rawY);
    destX = clamped.x;
    destY = clamped.y;
  } else {
    // Safe top-center viewport fallback if user scrolled away on small mobile (never (0, 0))
    const vw = window.innerWidth || document.documentElement.clientWidth || 390;
    const driftOffsets = [-26, 18, -10, 24];
    const offset = driftOffsets[agentCursorState.tick % driftOffsets.length];
    const fallback = clampCursorViewportPoint(vw * 0.36 + offset, 126 + (agentCursorState.tick % 3) * 20);
    destX = fallback.x;
    destY = fallback.y;
  }

  // Clear previous Figma marquee as cursor lifts off toward next target
  clearAgentCursorMarquee();

  const p0 = { x: agentCursorState.x, y: agentCursorState.y };
  const p1 = { x: destX, y: destY };
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dist = Math.hypot(dx, dy);

  // Build smooth randomized quadratic Bezier control point P_ctrl
  const midX = (p0.x + p1.x) * 0.5;
  const midY = (p0.y + p1.y) * 0.5;
  const normLen = dist > 1 ? dist : 1;
  const perpX = -dy / normLen;
  const perpY = dx / normLen;
  const arcSign = (agentCursorState.tick % 2 === 0 ? 1 : -1) * (Math.random() < 0.25 ? -1 : 1);
  const arcMag = Math.min(68, Math.max(18, dist * (0.18 + Math.random() * 0.14))) * arcSign;
  const ctrlClamped = clampCursorViewportPoint(midX + perpX * arcMag, midY + perpY * arcMag - 12);

  const duration = Math.round(650 + Math.min(170, (dist / 520) * 140 + Math.random() * 45));

  agentCursorState.phase = 'flight';
  agentCursorState.flight = {
    p0,
    pCtrl: { x: ctrlClamped.x, y: ctrlClamped.y },
    p1,
    startTime: now,
    duration,
    targetEl,
  };
  agentCursorState.tick += 1;
}

function runAgentCursorFrame(now) {
  if (!agentCursorState.active || !dom.agentLiveCursor || prefersReducedMotion()) {
    agentCursorState.rafId = null;
    return;
  }

  if (agentCursorState.phase === 'flight' && agentCursorState.flight) {
    const f = agentCursorState.flight;
    const u = Math.min(1, Math.max(0, (now - f.startTime) / f.duration));
    // easeOutCubic
    const t = 1 - Math.pow(1 - u, 3);
    const inv = 1 - t;

    const rawX = inv * inv * f.p0.x + 2 * inv * t * f.pCtrl.x + t * t * f.p1.x;
    const rawY = inv * inv * f.p0.y + 2 * inv * t * f.pCtrl.y + t * t * f.p1.y;
    const clamped = clampCursorViewportPoint(rawX, rawY);

    agentCursorState.x = clamped.x;
    agentCursorState.y = clamped.y;

    // Smooth damped pointer velocity tilt (-10deg..+10deg) easing cleanly to 0deg at start/end
    const tangentX = 2 * inv * (f.pCtrl.x - f.p0.x) + 2 * t * (f.p1.x - f.pCtrl.x);
    const bell = Math.sin(Math.PI * u);
    const targetTilt = Math.max(-10, Math.min(10, (tangentX / 260) * 9.5)) * bell;
    agentCursorState.tiltDeg += (targetTilt - agentCursorState.tiltDeg) * 0.2;

    if (u >= 1) {
      agentCursorState.phase = 'dwell';
      agentCursorState.dwellStart = now;
      agentCursorState.dwellEnd = now + 560 + Math.random() * 320;
      agentCursorState.dwellAnchor = { x: clamped.x, y: clamped.y };
      agentCursorState.floatSeed = Math.random() * Math.PI * 2;
      agentCursorState.clickPressUntil = now + 110;

      const persona = getActiveCursorPersona();
      spawnCursorClickRipple(clamped.x, clamped.y, persona?.ripple || 'cobalt');

      if (
        f.targetEl &&
        f.targetEl.isConnected &&
        !f.targetEl.classList.contains('hidden') &&
        !f.targetEl.closest('.hidden')
      ) {
        clearAgentCursorMarquee();
        f.targetEl.classList.add('figma-select-active');
        f.targetEl.setAttribute('data-figma-tag', persona?.marqueeTag || 'Inspecting');
        agentCursorState.focusedEl = f.targetEl;
      }
      agentCursorState.flight = null;
    }
  } else {
    // Breathing idle micro-float (3–4px organic sin/cos drift while reading/thinking)
    const elapsedSec = (now - agentCursorState.dwellStart) / 1000;
    const driftX = Math.sin(elapsedSec * 2.6 + agentCursorState.floatSeed) * 3.4;
    const driftY = Math.cos(elapsedSec * 2.0 + agentCursorState.floatSeed) * 2.8;
    const clamped = clampCursorViewportPoint(
      agentCursorState.dwellAnchor.x + driftX,
      agentCursorState.dwellAnchor.y + driftY
    );
    agentCursorState.x = clamped.x;
    agentCursorState.y = clamped.y;
    agentCursorState.tiltDeg += (0 - agentCursorState.tiltDeg) * 0.22;

    if (now >= agentCursorState.dwellEnd) {
      launchNextCursorFlight(now, false);
    }
  }

  dom.agentLiveCursor.style.transform = `translate3d(${agentCursorState.x.toFixed(
    1
  )}px, ${agentCursorState.y.toFixed(1)}px, 0)`;

  if (dom.agentCursorArrowWrap) {
    const isPressed = now < agentCursorState.clickPressUntil;
    const pressScale = isPressed ? 0.86 : 1;
    const tilt = Math.abs(agentCursorState.tiltDeg) < 0.08 ? 0 : agentCursorState.tiltDeg;
    dom.agentCursorArrowWrap.style.transform = `rotate(${tilt.toFixed(2)}deg) scale(${pressScale})`;
  }

  agentCursorState.rafId = requestAnimationFrame(runAgentCursorFrame);
}

function startAgentCursor(mode) {
  stopAgentCursor();
  if (prefersReducedMotion() || !dom.agentLiveCursor) return;

  agentCursorState.active = true;
  agentCursorState.mode = mode === 'studio' ? 'studio' : 'pulse';
  agentCursorState.agentId =
    agentCursorState.mode === 'pulse' ? PULSE_AGENT_IDS.SCOUT : AGENT_IDS.ARCHITECT;
  agentCursorState.customActionText = '';
  agentCursorState.tick = 0;
  agentCursorState.tiltDeg = 0;
  agentCursorState.clickPressUntil = 0;

  const startPos = clampCursorViewportPoint(36, 118);
  agentCursorState.x = startPos.x;
  agentCursorState.y = startPos.y;
  agentCursorState.dwellAnchor = { x: startPos.x, y: startPos.y };

  syncCursorPersonaDom();
  dom.agentLiveCursor.style.transform = `translate3d(${startPos.x}px, ${startPos.y}px, 0)`;
  dom.agentLiveCursor.classList.add('is-visible');

  requestAnimationFrame((now) => {
    if (!agentCursorState.active) return;
    launchNextCursorFlight(now, true);
    agentCursorState.rafId = requestAnimationFrame(runAgentCursorFrame);
  });
}

function updateAgentCursorPersona(mode, agentId) {
  if (!agentCursorState.active || agentCursorState.mode !== mode) return;

  if (agentCursorState.agentId === agentId) {
    syncCursorPersonaDom();
    return;
  }

  // 260ms 3-Agent Relay Handoff: outgoing cursor glides/scales out, incoming swoops in
  const myRelayToken = ++agentCursorState.relayToken;
  if (agentCursorState.relayTimerId !== null) {
    clearTimeout(agentCursorState.relayTimerId);
  }
  if (agentCursorState.relayCleanTimerId !== null) {
    clearTimeout(agentCursorState.relayCleanTimerId);
  }

  clearAgentCursorMarquee();
  if (dom.agentCursorBody) {
    dom.agentCursorBody.classList.remove('is-relay-in');
    dom.agentCursorBody.classList.add('is-relay-out');
  }

  agentCursorState.relayTimerId = window.setTimeout(() => {
    agentCursorState.relayTimerId = null;
    if (!agentCursorState.active || myRelayToken !== agentCursorState.relayToken) return;

    agentCursorState.agentId = agentId;
    agentCursorState.customActionText = '';
    syncCursorPersonaDom();

    if (dom.agentCursorBody) {
      dom.agentCursorBody.classList.remove('is-relay-out');
      dom.agentCursorBody.classList.add('is-relay-in');
    }

    launchNextCursorFlight(performance.now(), true);

    agentCursorState.relayCleanTimerId = window.setTimeout(() => {
      agentCursorState.relayCleanTimerId = null;
      dom.agentCursorBody?.classList.remove('is-relay-in');
    }, 165);
  }, 130);
}

function abortActivePipeline() {
  stopAgentCursor();
  activeRunToken += 1;
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  if (state.pulse.isRunning) {
    state.pulse.isRunning = false;
    if (dom.btnPulseLaunch) dom.btnPulseLaunch.disabled = false;
    if (dom.btnPulseRerun) dom.btnPulseRerun.disabled = false;
    if (dom.pulseLaunchLabel) dom.pulseLaunchLabel.textContent = 'Cek Radar →';
  }
  if (state.studio.isRunning) {
    state.studio.isRunning = false;
    if (dom.btnLaunchPipeline) dom.btnLaunchPipeline.disabled = false;
    if (dom.btnRerunPipeline) dom.btnRerunPipeline.disabled = false;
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

function syncNavModeGlider() {
  if (!dom.navModeGroup || !dom.navModeGlider || !dom.appModePulse || !dom.appModeStudio) {
    return;
  }
  const isPulse = state.appMode === 'pulse';
  const activeBtn = isPulse ? dom.appModePulse : dom.appModeStudio;
  const w = activeBtn.offsetWidth;

  if (w <= 0) {
    dom.navModeGroup.classList.remove('has-glider');
    if (isPulse) {
      dom.appModePulse.className =
        'nav-mode-btn relative z-[1] px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer bg-[#111827] text-[#D9F99D]';
      dom.appModeStudio.className =
        'nav-mode-btn relative z-[1] px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer text-[#4B5563] hover:text-[#111827]';
    } else {
      dom.appModeStudio.className =
        'nav-mode-btn relative z-[1] px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer bg-indigo-500 text-white';
      dom.appModePulse.className =
        'nav-mode-btn relative z-[1] px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer text-zinc-400 hover:text-zinc-200';
    }
    requestAnimationFrame(() => {
      if (activeBtn.offsetWidth > 0) syncNavModeGlider();
    });
    return;
  }

  dom.navModeGroup.classList.add('has-glider');
  dom.navModeGlider.style.width = `${w}px`;
  dom.navModeGlider.style.transform = `translate3d(${activeBtn.offsetLeft}px, 0, 0)`;

  if (isPulse) {
    dom.appModePulse.className =
      'nav-mode-btn relative z-[1] px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer text-[#D9F99D]';
    dom.appModeStudio.className =
      'nav-mode-btn relative z-[1] px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer text-[#4B5563] hover:text-[#111827]';
  } else {
    dom.appModeStudio.className =
      'nav-mode-btn relative z-[1] px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer text-white';
    dom.appModePulse.className =
      'nav-mode-btn relative z-[1] px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer text-zinc-400 hover:text-zinc-200';
  }
}

function syncQuickTabGlider(navEl, { scrollIntoStrip = false } = {}) {
  if (!navEl) return;
  const glider = navEl.querySelector('.quick-tab-glider');
  const activeBtn = navEl.querySelector('.quick-jump-btn.is-active');
  if (!glider || !activeBtn || activeBtn.offsetWidth <= 0) {
    navEl.classList.remove('has-glider');
    return;
  }

  navEl.classList.add('has-glider');
  glider.style.width = `${activeBtn.offsetWidth}px`;
  glider.style.transform = `translate3d(${activeBtn.offsetLeft}px, 0, 0)`;

  if (scrollIntoStrip && navEl.scrollWidth > navEl.clientWidth + 4) {
    const targetLeft = Math.max(
      0,
      activeBtn.offsetLeft - (navEl.clientWidth - activeBtn.offsetWidth) / 2
    );
    navEl.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }
}

function syncQuickJumpTabs() {
  if (!dom.resultsQuickTabs) return;
  const wasHidden = dom.resultsQuickTabs.classList.contains('hidden');
  const active = isResultsViewActive();
  dom.resultsQuickTabs.classList.toggle('hidden', !active);
  if (!active) return;

  const isPulse = state.appMode === 'pulse';
  const radarWasHidden = dom.quickTabsRadar?.classList.contains('hidden');
  const labWasHidden = dom.quickTabsLab?.classList.contains('hidden');
  dom.quickTabsRadar?.classList.toggle('hidden', !isPulse);
  dom.quickTabsLab?.classList.toggle('hidden', isPulse);

  const activeStrip = isPulse ? dom.quickTabsRadar : dom.quickTabsLab;
  const stripJustShown = wasHidden || (isPulse ? radarWasHidden : labWasHidden);
  if (stripJustShown && activeStrip) {
    requestAnimationFrame(() => syncQuickTabGlider(activeStrip));
  }
}

function updateActiveQuickTabOnScroll() {
  if (!isResultsViewActive()) return;
  const isPulse = state.appMode === 'pulse';
  const navEl = isPulse ? dom.quickTabsRadar : dom.quickTabsLab;
  if (!navEl) return;

  const buttons = Array.from(navEl.querySelectorAll('.quick-jump-btn'));
  if (!buttons.length) return;

  const prevActiveBtn = buttons.find((btn) => btn.classList.contains('is-active'));
  const prevActiveId = prevActiveBtn?.dataset.jumpTarget || null;

  if (performance.now() < manualQuickTabLockUntil && manualQuickTabTargetId) {
    const lockedTargetEl = document.getElementById(manualQuickTabTargetId);
    if (lockedTargetEl && !lockedTargetEl.classList.contains('hidden')) {
      buttons.forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.jumpTarget === manualQuickTabTargetId);
      });
      syncQuickTabGlider(navEl);
      return;
    }
  }

  let activeId = null;
  const thresholdY = 190;

  buttons.forEach((btn) => {
    const targetId = btn.dataset.jumpTarget;
    const section = targetId ? document.getElementById(targetId) : null;
    if (!section || section.classList.contains('hidden')) return;
    const rect = section.getBoundingClientRect();
    if (rect.top <= thresholdY) {
      activeId = targetId;
    }
  });

  // Keep bottom-most clicked or visible tab active when scrolled to very bottom of page
  const docEl = document.documentElement;
  const maxScroll = docEl.scrollHeight - window.innerHeight;
  if (maxScroll > 24 && window.scrollY >= maxScroll - 18 && manualQuickTabTargetId) {
    const bottomEl = document.getElementById(manualQuickTabTargetId);
    if (bottomEl && !bottomEl.classList.contains('hidden')) {
      const r = bottomEl.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 40) {
        activeId = manualQuickTabTargetId;
      }
    }
  } else if (performance.now() >= manualQuickTabLockUntil) {
    manualQuickTabTargetId = null;
  }

  if (!activeId) {
    const firstVisible = buttons.find((btn) => {
      const sec = document.getElementById(btn.dataset.jumpTarget || '');
      return sec && !sec.classList.contains('hidden');
    });
    activeId = firstVisible?.dataset.jumpTarget || buttons[0]?.dataset.jumpTarget || null;
  }

  buttons.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.jumpTarget === activeId);
  });

  syncQuickTabGlider(navEl, { scrollIntoStrip: Boolean(prevActiveId && prevActiveId !== activeId) });
}

function hideFloatingNextBtn() {
  dom.floatingNextBtn?.classList.remove('is-visible');
}

function updateFloatingNextBtn() {
  if (!dom.floatingNextBtn) return;
  const isPulse = state.appMode === 'pulse';
  if (dom.floatingNextLabel) {
    dom.floatingNextLabel.textContent = isPulse ? 'Tanya Lagi' : 'Analisis Baru';
  }

  if (!isResultsViewActive()) {
    hideFloatingNextBtn();
    return;
  }

  const isComplete = isPulse
    ? !state.pulse.isRunning && Boolean(state.pulse.lastReport)
    : !state.studio.isRunning && Boolean(state.studio.lastReport);

  if (!isComplete || window.scrollY <= 220) {
    hideFloatingNextBtn();
    return;
  }

  const showcaseEl = isPulse ? dom.radarShareShowcase : dom.labShareShowcase;
  if (showcaseEl && !showcaseEl.classList.contains('hidden')) {
    const rect = showcaseEl.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    const isShowcaseInViewport = rect.top < vh - 24 && rect.bottom > 64;
    if (isShowcaseInViewport) {
      hideFloatingNextBtn();
      return;
    }
  }

  dom.floatingNextBtn.classList.add('is-visible');
}

function syncReadingProgress() {
  syncQuickJumpTabs();
  updateFloatingNextBtn();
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
  updateActiveQuickTabOnScroll();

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
  dom.navModeGroup = document.getElementById('nav-mode-group');
  dom.navModeGlider = document.getElementById('nav-mode-glider');
  dom.appModePulse = document.getElementById('app-mode-pulse');
  dom.appModeStudio = document.getElementById('app-mode-studio');
  dom.connectionStatusPill = document.getElementById('connection-status-pill');
  dom.connectionBeacon = document.getElementById('connection-beacon');
  dom.connectionStatusText = document.getElementById('connection-status-text');
  dom.liveStatusPopover = document.getElementById('live-status-popover');
  dom.popoverLatencyBadge = document.getElementById('popover-latency-badge');
  dom.popoverServerDot = document.getElementById('popover-server-dot');
  dom.popoverServerText = document.getElementById('popover-server-text');
  dom.popoverRouteText = document.getElementById('popover-route-text');
  dom.popoverSearchStatus = document.getElementById('popover-search-status');
  dom.popoverModelHint = document.getElementById('popover-model-hint');
  dom.btnPopoverOpenSettings = document.getElementById('btn-popover-open-settings');
  dom.btnOpenSettings = document.getElementById('btn-open-settings');
  dom.settingsModalSubtitle = document.getElementById('settings-modal-subtitle');
  dom.settingsDetectedBadge = document.getElementById('settings-detected-badge');
  dom.settingsProviderPills = document.getElementById('settings-provider-pills');
  dom.settingsKeyHelperLink = document.getElementById('settings-key-helper-link');
  dom.settingsCustomUrlWrap = document.getElementById('settings-custom-url-wrap');
  dom.inputCustomBaseUrl = document.getElementById('input-custom-base-url');
  dom.settingsModelChips = document.getElementById('settings-model-chips');
  dom.settingsActiveModelLabel = document.getElementById('settings-active-model-label');
  dom.resultsQuickTabs = document.getElementById('results-quick-tabs');
  dom.quickTabsRadar = document.getElementById('quick-tabs-radar');
  dom.quickTabsLab = document.getElementById('quick-tabs-lab');
  dom.readingProgressTrack = document.getElementById('reading-progress-track');
  dom.readingProgressBar = document.getElementById('reading-progress-bar');
  dom.floatingNextBtn = document.getElementById('floating-next-btn');
  dom.floatingNextLabel = document.getElementById('floating-next-label');

  dom.modePulseShell = document.getElementById('mode-pulse-shell');
  dom.modeStudioShell = document.getElementById('mode-studio-shell');

  // Radar (Pulse) DOM
  dom.pulseViewEntry = document.getElementById('pulse-view-entry');
  dom.pulseViewResults = document.getElementById('pulse-view-results');
  dom.pulseQuestionInput = document.getElementById('pulse-question-input');
  dom.btnPulseLaunch = document.getElementById('btn-pulse-launch');
  dom.pulseLaunchLabel = document.getElementById('pulse-launch-label');
  dom.radarCategoryPills = document.getElementById('radar-category-pills');
  dom.radarTopicsGrid = document.getElementById('radar-topics-grid');
  dom.pulseActiveQuestion = document.getElementById('pulse-active-question');
  dom.btnPulseBack = document.getElementById('btn-pulse-back');
  dom.pulsePipelineBadge = document.getElementById('pulse-pipeline-badge');
  dom.btnPulseLogs = document.getElementById('btn-pulse-logs');
  dom.pulseLogsLabel = document.getElementById('pulse-logs-label');
  dom.pulseLogCount = document.getElementById('pulse-log-count');
  dom.btnPulseRerun = document.getElementById('btn-pulse-rerun');
  dom.pulseStepperCollapsed = document.getElementById('pulse-stepper-collapsed');
  dom.pulseStepperToggleText = document.getElementById('pulse-stepper-toggle-text');
  dom.pulseStepperRows = document.getElementById('pulse-stepper-rows');
  dom.pulseLogsDrawer = document.getElementById('pulse-logs-drawer');
  dom.pulseDrawerPanelLogs = document.getElementById('pulse-drawer-panel-logs');
  dom.pulseDrawerPanelJson = document.getElementById('pulse-drawer-panel-json');
  dom.pulseLogStream = document.getElementById('pulse-log-stream');
  dom.pulseErrorBanner = document.getElementById('pulse-error-banner');
  dom.pulseErrorMessage = document.getElementById('pulse-error-message');
  dom.btnPulseErrorSettings = document.getElementById('btn-pulse-error-settings');
  dom.pulseLoadingState = document.getElementById('pulse-loading-state');
  dom.pulseLoadingStepLabel = document.getElementById('pulse-loading-step-label');
  dom.pulseLoadingTitle = document.getElementById('pulse-loading-title');
  dom.pulseLoadingHint = document.getElementById('pulse-loading-hint');
  dom.pulseLoadingProgressFill = document.getElementById('pulse-loading-progress-fill');

  dom.pulseSectionVibe = document.getElementById('pulse-section-vibe');
  dom.pulseLiveWebPill = document.getElementById('pulse-live-web-pill');
  dom.pulseMarketStatus = document.getElementById('pulse-market-status');
  dom.pulseTldrText = document.getElementById('pulse-tldr-text');
  dom.pulseScorecardGrid = document.getElementById('pulse-scorecard-grid');
  dom.pulseStatsGrid = document.getElementById('pulse-stats-grid');

  dom.pulseSectionCharts = document.getElementById('pulse-section-charts');
  dom.pulseChartPrimaryPill = document.getElementById('pulse-chart-primary-pill');
  dom.pulseChartPrimaryTitle = document.getElementById('pulse-chart-primary-title');
  dom.pulseChartPrimaryCaption = document.getElementById('pulse-chart-primary-caption');
  dom.pulseChartPrimaryCanvas = document.getElementById('pulse-chart-primary');
  dom.pulseChartSecondaryPill = document.getElementById('pulse-chart-secondary-pill');
  dom.pulseChartSecondaryTitle = document.getElementById('pulse-chart-secondary-title');
  dom.pulseChartSecondaryCaption = document.getElementById('pulse-chart-secondary-caption');
  dom.pulseChartSecondaryCanvas = document.getElementById('pulse-chart-secondary');

  dom.pulseSectionReality = document.getElementById('pulse-section-reality');
  dom.pulseOpportunitiesList = document.getElementById('pulse-opportunities-list');
  dom.pulseChallengesList = document.getElementById('pulse-challenges-list');

  dom.pulseSectionPlaybook = document.getElementById('pulse-section-playbook');
  dom.pulsePlaybookGrid = document.getElementById('pulse-playbook-grid');
  dom.radarShareShowcase = document.getElementById('radar-share-showcase');
  dom.btnRadarShowcasePng = document.getElementById('btn-radar-showcase-png');
  dom.radarShowcasePngLabel = document.getElementById('radar-showcase-png-label');
  dom.btnRadarShowcaseNext = document.getElementById('btn-radar-showcase-next');
  dom.pulseSectionSources = document.getElementById('pulse-section-sources');
  dom.btnPulseSourcesToggle = document.getElementById('btn-pulse-sources-toggle');
  dom.pulseSourcesBadge = document.getElementById('pulse-sources-badge');
  dom.pulseSourcesTitle = document.getElementById('pulse-sources-title');
  dom.pulseSourcesChevron = document.getElementById('pulse-sources-chevron');
  dom.pulseSourcesBody = document.getElementById('pulse-sources-body');
  dom.pulseSourcesNote = document.getElementById('pulse-sources-note');
  dom.pulseSourcesList = document.getElementById('pulse-sources-list');
  dom.pulseDeepdiveMeta = document.getElementById('pulse-deepdive-meta');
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
  dom.pipelineOverallBadge = document.getElementById('pipeline-overall-badge');
  dom.btnToggleLogs = document.getElementById('btn-toggle-logs');
  dom.toggleLogsLabel = document.getElementById('toggle-logs-label');
  dom.totalLogCount = document.getElementById('total-log-count');
  dom.studioStepperCollapsed = document.getElementById('studio-stepper-collapsed');
  dom.studioStepperToggleText = document.getElementById('studio-stepper-toggle-text');
  dom.studioStepperRows = document.getElementById('studio-stepper-rows');
  dom.agentLogsDrawer = document.getElementById('agent-logs-drawer');
  dom.studioDrawerPanelLogs = document.getElementById('studio-drawer-panel-logs');
  dom.studioDrawerPanelSql = document.getElementById('studio-drawer-panel-sql');
  dom.studioDrawerPanelJson = document.getElementById('studio-drawer-panel-json');
  dom.unifiedLogStream = document.getElementById('unified-log-stream');
  dom.connector12 = document.getElementById('connector-1-2');
  dom.connector23 = document.getElementById('connector-2-3');

  dom.studioErrorBanner = document.getElementById('studio-error-banner');
  dom.studioErrorMessage = document.getElementById('studio-error-message');
  dom.btnStudioErrorSettings = document.getElementById('btn-studio-error-settings');
  dom.analysisLoadingState = document.getElementById('analysis-loading-state');
  dom.labLoadingStepLabel = document.getElementById('lab-loading-step-label');
  dom.labLoadingTitle = document.getElementById('lab-loading-title');
  dom.loadingStageHint = document.getElementById('loading-stage-hint');
  dom.labLoadingProgressFill = document.getElementById('lab-loading-progress-fill');
  dom.labDataHealthStrip = document.getElementById('lab-data-health-strip');
  dom.labDataHealthText = document.getElementById('lab-data-health-text');
  dom.labDataHealthBadge = document.getElementById('lab-data-health-badge');
  dom.sectionVerdict = document.getElementById('section-verdict');
  dom.verdictModeBadge = document.getElementById('verdict-mode-badge');
  dom.executiveSummaryText = document.getElementById('executive-summary-text');
  dom.kpiGrid = document.getElementById('kpi-grid');

  dom.sectionCharts = document.getElementById('section-charts');
  dom.chartRecommendationNote = document.getElementById('chart-recommendation-note');
  dom.chartPrimaryPill = document.getElementById('chart-primary-pill');
  dom.chartPrimaryTitle = document.getElementById('chart-primary-title');
  dom.chartPrimarySubtitle = document.getElementById('chart-primary-subtitle');
  dom.chartPrimaryCanvas = document.getElementById('chart-primary');
  dom.chartSecondaryPill = document.getElementById('chart-secondary-pill');
  dom.chartSecondaryTitle = document.getElementById('chart-secondary-title');
  dom.chartSecondarySubtitle = document.getElementById('chart-secondary-subtitle');
  dom.chartSecondaryCanvas = document.getElementById('chart-secondary');
  dom.labBreakdownCard = document.getElementById('lab-breakdown-card');
  dom.labBreakdownTbody = document.getElementById('lab-breakdown-tbody');

  dom.sectionInsights = document.getElementById('section-insights');
  dom.insightsList = document.getElementById('insights-list');

  dom.sectionRecommendations = document.getElementById('section-recommendations');
  dom.recommendationsList = document.getElementById('recommendations-list');
  dom.labShareShowcase = document.getElementById('lab-share-showcase');
  dom.btnLabShowcasePng = document.getElementById('btn-lab-showcase-png');
  dom.labShowcasePngLabel = document.getElementById('lab-showcase-png-label');
  dom.btnLabShowcaseNext = document.getElementById('btn-lab-showcase-next');
  dom.sectionSources = document.getElementById('section-sources');
  dom.btnStudioSourcesToggle = document.getElementById('btn-studio-sources-toggle');
  dom.studioSourcesTitle = document.getElementById('studio-sources-title');
  dom.studioSourcesChevron = document.getElementById('studio-sources-chevron');
  dom.studioSourcesBody = document.getElementById('studio-sources-body');
  dom.studioSourcesList = document.getElementById('studio-sources-list');

  dom.workbenchMetaPill = document.getElementById('workbench-meta-pill');
  dom.healthScoreValue = document.getElementById('health-score-value');
  dom.healthScoreBar = document.getElementById('health-score-bar');
  dom.auditSummaryPill = document.getElementById('audit-summary-pill');
  dom.auditNotesContainer = document.getElementById('audit-notes-container');
  dom.cleaningSqlOutput = document.getElementById('cleaning-sql-output');
  dom.analysisSqlOutput = document.getElementById('analysis-sql-output');
  dom.btnCopyCleaningSql = document.getElementById('btn-copy-cleaning-sql');
  dom.btnCopyAnalysisSql = document.getElementById('btn-copy-analysis-sql');

  dom.jsonView1 = document.getElementById('json-view-agent-1');
  dom.jsonView2 = document.getElementById('json-view-agent-2');
  dom.jsonView3 = document.getElementById('json-view-agent-3');

  // Settings Modal & Toast
  dom.settingsModal = document.getElementById('settings-modal');
  dom.settingsForm = document.getElementById('settings-form');
  dom.inputApiKey = document.getElementById('input-api-key');
  dom.inputModelName = document.getElementById('input-model-name');
  dom.btnToggleKeyVisibility = document.getElementById('btn-toggle-key-visibility');
  dom.btnCloseSettings = document.getElementById('btn-close-settings');
  dom.btnCancelSettings = document.getElementById('btn-cancel-settings');
  dom.btnClearSettings = document.getElementById('btn-clear-settings');
  dom.agentLiveCursor = document.getElementById('agent-live-cursor');
  dom.agentCursorBody = document.getElementById('agent-cursor-body');
  dom.agentCursorArrowWrap = document.getElementById('agent-cursor-arrow-wrap');
  dom.agentCursorName = document.getElementById('agent-cursor-name');
  dom.agentCursorAction = document.getElementById('agent-cursor-action');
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

function getActiveByokProviderMeta() {
  if (!state.apiKey.trim()) return null;
  const effId = resolveEffectiveProvider(state.provider, state.apiKey);
  return BYOK_PROVIDERS[effId] || BYOK_PROVIDERS.gemini;
}

function getRouteBadgeText() {
  if (state.telemetry.isOffline) return 'Demo';
  return state.apiKey.trim().length > 0 ? 'Live · BYOK' : 'Live · Free';
}

function syncTelemetryUi() {
  const isOffline = Boolean(state.telemetry.isOffline);
  const hasKey = state.apiKey.trim().length > 0;
  const provMeta = getActiveByokProviderMeta();
  const badgeText = getRouteBadgeText();

  if (dom.connectionStatusText) {
    dom.connectionStatusText.textContent = badgeText;
  }
  if (dom.connectionBeacon) {
    dom.connectionBeacon.dataset.beacon = isOffline ? 'demo' : 'live';
  }
  if (dom.connectionStatusPill) {
    dom.connectionStatusPill.dataset.statusMode = isOffline ? 'demo' : 'live';
    dom.connectionStatusPill.title = isOffline
      ? 'Mode Demo (Offline) — Klik untuk detail koneksi'
      : hasKey
        ? `Live · BYOK (${provMeta?.shortLabel || 'Personal Key'}) — Klik untuk detail telemetri`
        : 'Live · Free Proxy — Klik untuk detail telemetri';
  }

  if (dom.popoverServerDot && dom.popoverServerText && dom.popoverLatencyBadge) {
    if (isOffline) {
      dom.popoverServerDot.className = 'w-2 h-2 rounded-full bg-amber-400';
      dom.popoverServerText.textContent = 'Mode Demo (Offline)';
      dom.popoverLatencyBadge.textContent = 'Offline';
    } else if (hasKey) {
      dom.popoverServerDot.className = 'w-2 h-2 rounded-full bg-emerald-500';
      dom.popoverServerText.textContent = `BYOK Aktif · ${provMeta?.shortLabel || 'Direct'}`;
      dom.popoverLatencyBadge.textContent = provMeta?.shortLabel || 'BYOK';
    } else if (state.telemetry.checked && state.telemetry.ok && state.telemetry.latencyMs !== null) {
      dom.popoverServerDot.className = 'w-2 h-2 rounded-full bg-emerald-500';
      dom.popoverServerText.textContent = `Server Aktif · ${state.telemetry.latencyMs} ms`;
      dom.popoverLatencyBadge.textContent = `${state.telemetry.latencyMs} ms`;
    } else {
      dom.popoverServerDot.className = 'w-2 h-2 rounded-full bg-emerald-500';
      dom.popoverServerText.textContent = 'Proxy Siap';
      dom.popoverLatencyBadge.textContent = 'Siap';
    }
  }

  if (dom.popoverRouteText) {
    dom.popoverRouteText.textContent = isOffline
      ? 'Demo Offline'
      : hasKey
        ? `BYOK · ${provMeta?.shortLabel || 'AI'} (${state.modelName})`
        : 'Free Proxy · Tanpa API Key';
  }

  if (dom.popoverSearchStatus) {
    if (isOffline) {
      dom.popoverSearchStatus.textContent = 'Live Web Search: Offline';
    } else if (state.telemetry.tavilyReady === false) {
      dom.popoverSearchStatus.textContent = 'Live Web Search: Siap';
    } else {
      dom.popoverSearchStatus.textContent = 'Live Web Search: Aktif';
    }
  }

  if (dom.popoverModelHint) {
    dom.popoverModelHint.textContent = hasKey
      ? `${provMeta?.label || 'BYOK'} · ${state.modelName}`
      : state.modelName;
  }
}

function positionStatusPopover() {
  if (!dom.liveStatusPopover || !dom.connectionStatusPill) return;
  const pillRect = dom.connectionStatusPill.getBoundingClientRect();
  const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
  const topPx = Math.max(52, Math.round(pillRect.bottom + 8));

  dom.liveStatusPopover.style.top = `${topPx}px`;

  if (vw >= 640) {
    const popW = 296;
    const leftPx = Math.max(12, Math.min(vw - popW - 12, Math.round(pillRect.left)));
    dom.liveStatusPopover.style.left = `${leftPx}px`;
    dom.liveStatusPopover.style.right = 'auto';
  } else {
    dom.liveStatusPopover.style.left = '12px';
    dom.liveStatusPopover.style.right = '12px';
  }
}

function setStatusPopoverOpen(open) {
  const nextOpen = Boolean(open);
  state.telemetry.popoverOpen = nextOpen;
  if (dom.connectionStatusPill) {
    dom.connectionStatusPill.setAttribute('aria-expanded', String(nextOpen));
  }
  if (!dom.liveStatusPopover) return;
  if (nextOpen) {
    syncTelemetryUi();
    positionStatusPopover();
    dom.liveStatusPopover.classList.remove('hidden');
  } else {
    dom.liveStatusPopover.classList.add('hidden');
  }
}

async function runProxyHealthCheck() {
  if (!DEFAULT_PROXY_URL) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    state.telemetry.isOffline = true;
    syncTelemetryUi();
    return;
  }

  state.telemetry.isOffline = false;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 4000);
  const startMs = performance.now();

  try {
    const response = await fetch(DEFAULT_PROXY_URL, {
      method: 'GET',
      signal: controller.signal,
      cache: 'no-store',
    });
    const elapsedMs = Math.max(1, Math.round(performance.now() - startMs));
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    state.telemetry.checked = true;
    state.telemetry.ok = response.ok;
    state.telemetry.latencyMs = response.ok ? elapsedMs : null;
    if (data && typeof data === 'object') {
      if (typeof data.geminiReady === 'boolean') {
        state.telemetry.geminiReady = data.geminiReady;
      }
      if (typeof data.tavilyReady === 'boolean') {
        state.telemetry.tavilyReady = data.tavilyReady;
      }
    }
  } catch {
    state.telemetry.checked = true;
    state.telemetry.ok = false;
    state.telemetry.latencyMs = null;
  } finally {
    clearTimeout(timeoutId);
    syncTelemetryUi();
  }
}

function syncNavbarButtons() {
  syncNavModeGlider();
  syncTelemetryUi();
}

function setAppMode(nextMode, { fromPopState = false, initialLoad = false } = {}) {
  const targetMode = nextMode === 'studio' ? 'studio' : 'pulse';
  const modeChanged = state.appMode !== targetMode;

  setStatusPopoverOpen(false);
  hideFloatingNextBtn();

  if (modeChanged) {
    stopAgentCursor();
  }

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
      chartInstances['pulse-chart-primary']?.resize();
      chartInstances['pulse-chart-secondary']?.resize();
    } else {
      if (!dom.viewResults.classList.contains('hidden')) {
        observeReveals(dom.viewResults);
      }
      chartInstances['chart-primary']?.resize();
      chartInstances['chart-secondary']?.resize();
    }
    syncReadingProgress();
  });
}

function renderSettingsModelChips(models = [], currentModelVal = '') {
  if (!dom.settingsModelChips) return;
  const trimmedCurrent = String(currentModelVal || '').trim();
  dom.settingsModelChips.innerHTML = models
    .map((m) => {
      const isActive = m === trimmedCurrent;
      return `<button
        type="button"
        data-model-preset="${escapeHtml(m)}"
        class="model-preset-btn settings-secondary-btn text-[11px] font-mono px-2.5 py-0.5 rounded-md cursor-pointer ${
          isActive ? 'is-active' : ''
        }"
      >${escapeHtml(m)}</button>`;
    })
    .join('');
}

function syncSettingsModalDraftUi({ forceProviderDefaultModel = false } = {}) {
  const draftKey = dom.inputApiKey?.value.trim() || '';
  const detectedId = detectProviderFromApiKey(draftKey);
  const chosenProvider = BYOK_PROVIDERS[state.draftProvider] ? state.draftProvider : 'auto';
  const effectiveId =
    chosenProvider !== 'auto' ? chosenProvider : detectedId || 'gemini';
  const provSpec = BYOK_PROVIDERS[effectiveId] || BYOK_PROVIDERS.gemini;

  // 1. Dynamic Modal Subtitle (reflects saved state)
  if (dom.settingsModalSubtitle) {
    if (state.apiKey.trim()) {
      const savedEff = resolveEffectiveProvider(state.provider, state.apiKey);
      const savedLabel = BYOK_PROVIDERS[savedEff]?.label || 'BYOK';
      dom.settingsModalSubtitle.textContent = `Mode BYOK aktif · ${savedLabel}`;
    } else {
      dom.settingsModalSubtitle.textContent =
        'Server gratis aktif · API Key pribadi bersifat opsional';
    }
  }

  // 2. Highlight active Provider pill
  dom.settingsProviderPills?.querySelectorAll('.provider-pill-btn').forEach((btn) => {
    const active = btn.dataset.provider === chosenProvider;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });

  // 3. Live Detection Badge
  if (dom.settingsDetectedBadge) {
    if (draftKey && detectedId && chosenProvider === 'auto') {
      dom.settingsDetectedBadge.textContent = `✓ Terdeteksi: ${
        BYOK_PROVIDERS[detectedId]?.shortLabel || detectedId
      }`;
      dom.settingsDetectedBadge.classList.remove('hidden');
    } else if (chosenProvider !== 'auto') {
      dom.settingsDetectedBadge.textContent = `Dipilih: ${
        BYOK_PROVIDERS[chosenProvider]?.shortLabel || chosenProvider
      }`;
      dom.settingsDetectedBadge.classList.remove('hidden');
    } else {
      dom.settingsDetectedBadge.classList.add('hidden');
    }
  }

  // 4. Dynamic API Key Helper Link
  if (dom.settingsKeyHelperLink) {
    if (chosenProvider === 'auto' && !detectedId) {
      dom.settingsKeyHelperLink.href = BYOK_PROVIDERS.auto.keyUrl;
      dom.settingsKeyHelperLink.textContent = BYOK_PROVIDERS.auto.keyLinkLabel;
    } else {
      dom.settingsKeyHelperLink.href = provSpec.keyUrl;
      dom.settingsKeyHelperLink.textContent = provSpec.keyLinkLabel;
    }
  }

  // 5. Conditional Custom Base URL Field
  if (dom.settingsCustomUrlWrap) {
    dom.settingsCustomUrlWrap.classList.toggle('hidden', chosenProvider !== 'custom');
  }

  // 6. Auto-align Model Input when switching provider or pasting a foreign-provider key
  if (dom.inputModelName) {
    dom.inputModelName.placeholder =
      !draftKey && chosenProvider === 'auto' ? DEFAULT_MODEL : provSpec.defaultModel;

    if (forceProviderDefaultModel) {
      dom.inputModelName.value =
        chosenProvider === 'auto' && !draftKey ? DEFAULT_MODEL : provSpec.defaultModel;
    } else if (
      draftKey &&
      chosenProvider === 'auto' &&
      detectedId &&
      !isModelMatchingProvider(dom.inputModelName.value, detectedId)
    ) {
      dom.inputModelName.value = provSpec.defaultModel;
    }
  }

  // 7. Quick-Select Model Chips matching active/detected provider
  const chipList =
    !draftKey && chosenProvider === 'auto'
      ? [DEFAULT_MODEL, 'gemini-flash-lite-latest', 'gemini-2.5-flash']
      : provSpec.models;
  renderSettingsModelChips(chipList, dom.inputModelName?.value || state.modelName);
}

function loadSettings() {
  try {
    state.apiKey = (localStorage.getItem(STORAGE_KEYS.API_KEY) || '').trim();
    const storedProv = (localStorage.getItem(STORAGE_KEYS.PROVIDER) || 'auto').toLowerCase().trim();
    state.provider = BYOK_PROVIDERS[storedProv] ? storedProv : 'auto';
    state.draftProvider = state.provider;
    state.customBaseUrl = (localStorage.getItem(STORAGE_KEYS.CUSTOM_BASE_URL) || '').trim();
    const rawSavedModel = migrateStoredModelId();
    state.modelName = resolveActiveModel(rawSavedModel, state.provider, state.apiKey);
  } catch {
    state.apiKey = '';
    state.provider = 'auto';
    state.draftProvider = 'auto';
    state.customBaseUrl = '';
    state.modelName = DEFAULT_MODEL;
  }
  syncSettingsUi();
}

function syncSettingsUi() {
  state.draftProvider = state.provider;
  if (dom.inputApiKey) dom.inputApiKey.value = state.apiKey;
  if (dom.inputCustomBaseUrl) dom.inputCustomBaseUrl.value = state.customBaseUrl;
  if (dom.inputModelName) dom.inputModelName.value = state.modelName;
  if (dom.settingsActiveModelLabel) {
    dom.settingsActiveModelLabel.textContent = state.modelName;
  }
  syncSettingsModalDraftUi();
  syncNavbarButtons();
}

function openSettingsModal() {
  setStatusPopoverOpen(false);
  if (dom.inputApiKey) {
    dom.inputApiKey.type = 'password';
  }
  if (dom.btnToggleKeyVisibility) {
    dom.btnToggleKeyVisibility.textContent = 'Lihat';
  }
  syncSettingsUi();
  dom.settingsModal.classList.remove('hidden');
  dom.inputApiKey?.focus();
}

function closeSettingsModal() {
  if (dom.inputApiKey) {
    dom.inputApiKey.type = 'password';
  }
  if (dom.btnToggleKeyVisibility) {
    dom.btnToggleKeyVisibility.textContent = 'Lihat';
  }
  dom.settingsModal.classList.add('hidden');
}

function resetToNewQuery(targetMode = state.appMode) {
  const mode = targetMode === 'studio' ? 'studio' : 'pulse';
  abortActivePipeline();
  setStatusPopoverOpen(false);
  hideFloatingNextBtn();
  resetShowcasePngButtons();

  if (mode !== state.appMode) {
    setAppMode(mode);
  }

  if (mode === 'pulse') {
    showPulseEntryView({ clearInput: true, focusInput: false });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    requestAnimationFrame(() => {
      dom.pulseQuestionInput?.focus({ preventScroll: true });
    });
  } else {
    showEntryView({ clearInputs: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    requestAnimationFrame(() => {
      dom.labRawDataInput?.focus({ preventScroll: true });
    });
  }
}

/* =========================================================
   Shared Interactive Chart.js v4 Engine (Radar & Lab)
   ========================================================= */
const verticalCrosshairPlugin = {
  id: 'hnfzVerticalCrosshair',
  afterDatasetsDraw(chart) {
    if (chart?.config?.type !== 'line') return;
    const active = chart.tooltip?.getActiveElements?.() || chart.getActiveElements?.() || [];
    if (!active.length || !chart.chartArea) return;
    const x = active[0]?.element?.x;
    if (!Number.isFinite(x)) return;
    const { top, bottom, left, right } = chart.chartArea;
    if (x < left - 1 || x > right + 1) return;

    const isDark = chart.options?.plugins?.hnfzMeta?.mode === 'studio';
    const ctx = chart.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = isDark ? 'rgba(190, 242, 100, 0.38)' : 'rgba(37, 70, 240, 0.34)';
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    ctx.restore();
  },
};

function destroySingleChartInstance(canvasOrId) {
  const canvasEl =
    typeof canvasOrId === 'string' ? document.getElementById(canvasOrId) : canvasOrId;
  const canvasId = typeof canvasOrId === 'string' ? canvasOrId : canvasEl?.id;

  if (canvasId && chartInstances[canvasId]) {
    try {
      chartInstances[canvasId].destroy();
    } catch {
      // Ignore already-disposed instance
    }
    delete chartInstances[canvasId];
  }
  if (canvasEl && window.Chart && typeof window.Chart.getChart === 'function') {
    const orphan = window.Chart.getChart(canvasEl);
    if (orphan) {
      try {
        orphan.destroy();
      } catch {
        // Ignore
      }
    }
  }
}

function coerceSafeChartNumber(rawVal) {
  if (typeof rawVal === 'number') {
    return Number.isFinite(rawVal) ? Number(rawVal.toFixed(2)) : null;
  }
  if (rawVal === null || rawVal === undefined) return null;
  const str = String(rawVal).trim();
  if (!str) return null;

  const rangeMatch = str.match(/(-?\d+(?:[.,]\d+)?)\s*[-–—]\s*(-?\d+(?:[.,]\d+)?)/);
  if (rangeMatch && !/^\d{4}-\d{2}/.test(str)) {
    const a = Number(rangeMatch[1].replace(',', '.'));
    const b = Number(rangeMatch[2].replace(',', '.'));
    if (Number.isFinite(a) && Number.isFinite(b)) {
      return Number(((a + b) / 2).toFixed(2));
    }
  }

  let cleaned = str.replace(/[^\d.,+-]/g, '');
  if (!cleaned) return null;
  if (/^-?\d+,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  } else if (/^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? Number(num.toFixed(2)) : null;
}

function isChronologicalLabels(labels) {
  if (!Array.isArray(labels) || labels.length < 2) return false;
  const timePattern =
    /(?:^(?:19|20)\d{2}$)|(?:\b(?:19|20)\d{2}\b)|(?:^\d{4}[-/]\d{1,2})|(?:^(?:Q[1-4]|Kuartal\s*[1-4]|Tw\s*[1-4]|H[12]|S[12])\b)|(?:\b(?:Jan|Feb|Mar|Apr|Mei|May|Jun|Jul|Agu|Aug|Sep|Okt|Oct|Nov|Des|Dec)[a-z]*\b)|(?:\b(?:Minggu|Mgg|Bulan|Bln|Tahun|Thn|Hari|Periode|Semester|Awal|Akhir)\s*\d*)/i;
  const matchCount = labels.filter((l) => timePattern.test(String(l || '').trim())).length;
  return matchCount >= Math.ceil(labels.length * 0.65);
}

function areLabelsDuplicate(labelsA, labelsB) {
  if (!Array.isArray(labelsA) || !Array.isArray(labelsB) || !labelsA.length || !labelsB.length) {
    return false;
  }
  const norm = (s) => String(s || '').toLowerCase().trim();
  const setB = new Set(labelsB.map(norm));
  const overlap = labelsA.filter((l) => setB.has(norm(l))).length;
  return overlap >= Math.ceil(Math.min(labelsA.length, labelsB.length) * 0.75);
}

function resolveChartUnit(chartSpec, datasets, isHorizontalBar) {
  const rawUnit = String(chartSpec?.unit || '').trim();
  if (rawUnit && rawUnit.toLowerCase() !== 'nilai') {
    return rawUnit;
  }
  const combinedHint = [
    chartSpec?.takeaway_pill,
    chartSpec?.title,
    chartSpec?.insight_headline,
    ...(datasets || []).map((d) => d?.label || ''),
  ]
    .filter(Boolean)
    .join(' ');

  if (/%|persen|porsi|margin|pangsa/i.test(combinedHint)) return '%';
  if (/jt\s*\/\s*bln|juta\s*\/\s*bulan/i.test(combinedHint)) return 'Rp jt/bln';
  if (/\brp\b.*?\bmiliar\b|\brp\s*m\b/i.test(combinedHint)) return 'Rp M';
  if (/\brp\b.*?\b(?:juta|jt)\b|\bomzet\b|\bgaji\b/i.test(combinedHint)) return 'Rp jt';
  if (/\brp\b.*?\b(?:ribu|rb)\b|\bharga\b/i.test(combinedHint)) return 'Rp rb';
  if (/\d+(?:[.,]\d+)?x\b|lipat|rasio/i.test(combinedHint)) return 'x lipat';
  if (/bintang|rating/i.test(combinedHint)) return 'bintang';
  if (/hari/i.test(combinedHint)) return 'hari';
  if (/indeks|minat|momentum/i.test(combinedHint)) return 'Indeks 0–100';
  if (/skor/i.test(combinedHint)) return 'Skor 0–100';
  return isHorizontalBar ? 'Poin / Nilai' : 'Indeks 0–100';
}

function formatUnitDisplayBadge(unit) {
  const u = String(unit || '').trim();
  if (u === '%') return 'Porsi / Persentase (%)';
  if (u === 'x lipat') return 'Kelipatan (x)';
  if (u === 'bintang') return 'Rating (1–5 ★)';
  return u || 'Indeks';
}

function formatChartNumberLocale(num) {
  if (!Number.isFinite(num)) return '—';
  const isInt = Math.abs(num - Math.round(num)) < 0.005;
  return num.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: isInt ? 0 : 2,
  });
}

function formatValueWithUnit(val, unit) {
  if (!Number.isFinite(val)) return '—';
  const numStr = formatChartNumberLocale(val);
  const u = String(unit || '').trim();
  if (!u || /^nilai|poin/i.test(u)) return numStr;
  if (u === '%') return `${numStr}%`;
  if (/^rp\b/i.test(u)) {
    const suffix = u.replace(/^rp\s*/i, '').trim();
    return suffix ? `Rp ${numStr} ${suffix}` : `Rp ${numStr}`;
  }
  if (/^x\b|lipat/i.test(u)) return `${numStr}x`;
  if (/bintang/i.test(u)) return `${numStr} ★`;
  if (/indeks|skor/i.test(u)) return `${numStr}`;
  return `${numStr} ${u}`;
}

function formatAxisTickWithUnit(val, unit) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '';
  const numStr = formatChartNumberLocale(num);
  const u = String(unit || '').trim();
  if (u === '%') return `${numStr}%`;
  if (/^rp\b/i.test(u)) {
    const suffix = u.replace(/^rp\s*/i, '').split('/')[0].trim();
    return suffix ? `Rp ${numStr} ${suffix}` : `Rp ${numStr}`;
  }
  if (/^x\b|lipat/i.test(u)) return `${numStr}x`;
  if (/hari/i.test(u)) return `${numStr} hr`;
  return numStr;
}

function wrapLongCategoryAxisLabel(rawLabel) {
  const clean = String(rawLabel || '').trim();
  if (clean.length <= 22) return clean;

  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    return clean.length > 24 ? `${clean.slice(0, 23)}…` : clean;
  }

  let line1 = words[0];
  let idx = 1;
  while (idx < words.length && `${line1} ${words[idx]}`.length <= 21) {
    line1 = `${line1} ${words[idx]}`;
    idx += 1;
  }
  let line2 = words.slice(idx).join(' ');
  if (!line2) return line1;
  if (line2.length > 22) {
    line2 = `${line2.slice(0, 21).trimEnd()}…`;
  }
  return [line1, line2];
}

function sanitizeChartPayload(rawSpec, { slotKey = 'primary', mode = 'pulse', siblingSpec = null } = {}) {
  if (!rawSpec || typeof rawSpec !== 'object') return null;

  let fullLabels = Array.isArray(rawSpec.labels)
    ? rawSpec.labels.map((l) => String(l ?? '').trim()).filter(Boolean)
    : [];

  const rawDatasets =
    Array.isArray(rawSpec.datasets) && rawSpec.datasets.length > 0
      ? rawSpec.datasets
      : Array.isArray(rawSpec.data)
        ? [{ label: rawSpec.datasetLabel || 'Nilai', data: rawSpec.data }]
        : [];

  if (!fullLabels.length || !rawDatasets.length) return null;

  let datasets = rawDatasets
    .slice(0, 3)
    .map((ds, idx) => {
      const rawArr = Array.isArray(ds?.data) ? ds.data : [];
      const aligned = fullLabels.map((_, i) =>
        i < rawArr.length ? coerceSafeChartNumber(rawArr[i]) : null
      );
      return {
        label: String(ds?.label || `Seri ${idx + 1}`).trim().slice(0, 28) || `Seri ${idx + 1}`,
        data: aligned,
      };
    })
    .filter((ds) => ds.data.some((v) => v !== null));

  if (!datasets.length) return null;

  let isHorizontalBar =
    slotKey === 'secondary' ||
    rawSpec.chart_type === 'horizontal_bar' ||
    (rawSpec.type && rawSpec.type !== 'line');

  // Anti-Categorical & Anti-Duplicate Guard on Chart 1:
  // Never plot non-chronological categories or duplicated Chart 2 labels as a misleading downward slope!
  if (!isHorizontalBar) {
    const chrono = isChronologicalLabels(fullLabels);
    const duplicatedWithSibling =
      siblingSpec && areLabelsDuplicate(fullLabels, siblingSpec.labels || []);
    if (!chrono || duplicatedWithSibling) {
      isHorizontalBar = true;
    }
  }

  // Deterministic Baseline Reference Line when Chart 1 has only 1 real chronological series
  if (!isHorizontalBar && datasets.length === 1) {
    const validNums = datasets[0].data.filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (validNums.length >= 2) {
      const meanVal = Number(
        (validNums.reduce((acc, n) => acc + n, 0) / validNums.length).toFixed(2)
      );
      datasets.push({
        label: 'Rata-rata Periode',
        data: fullLabels.map(() => meanVal),
        isBaselineRef: true,
      });
    }
  }

  // Sort single-series Horizontal Bar charts from HIGHEST to LOWEST so leader vs laggard is instant
  if (isHorizontalBar && datasets.length === 1 && fullLabels.length >= 2) {
    const paired = fullLabels.map((lbl, i) => ({
      label: lbl,
      val: datasets[0].data[i],
    }));
    paired.sort((a, b) => {
      const va = typeof a.val === 'number' && Number.isFinite(a.val) ? a.val : -Infinity;
      const vb = typeof b.val === 'number' && Number.isFinite(b.val) ? b.val : -Infinity;
      return vb - va;
    });
    fullLabels = paired.map((p) => p.label);
    datasets[0].data = paired.map((p) => p.val);
  }

  const unit = resolveChartUnit(rawSpec, datasets, isHorizontalBar);
  const axisLabels = isHorizontalBar
    ? fullLabels.map(wrapLongCategoryAxisLabel)
    : fullLabels;

  return {
    isHorizontalBar,
    chartJsType: isHorizontalBar ? 'bar' : 'line',
    mode,
    unit,
    headline: String(rawSpec.insight_headline || rawSpec.title || 'Visualisasi Data').trim(),
    caption: String(rawSpec.caption || rawSpec.quickRead || '').trim(),
    takeawayPill: String(
      rawSpec.takeaway_pill || (isHorizontalBar ? 'Peringkat Kategori' : 'Tren Waktu')
    ).trim(),
    fullLabels,
    axisLabels,
    datasets,
  };
}

function syncChartUnitAndLegendDom({
  cardEl,
  stageEl,
  pillEl,
  sanitized,
  lineMetaList,
  surfaceHex,
  getChart,
}) {
  if (!stageEl) return;

  // 1. Ensure header row next to takeaway pill exists for unit badge on bar charts
  const pillRow = pillEl?.parentElement;
  if (pillRow) {
    pillRow.classList.add('flex', 'flex-wrap', 'items-center', 'justify-between', 'gap-2');
    let headerUnitEl = pillRow.querySelector('.chart-header-unit');
    if (sanitized.isHorizontalBar) {
      if (!headerUnitEl) {
        headerUnitEl = document.createElement('span');
        headerUnitEl.className = 'chart-unit-pill chart-header-unit';
        pillRow.appendChild(headerUnitEl);
      }
      headerUnitEl.textContent = `Satuan: ${formatUnitDisplayBadge(sanitized.unit)}`;
      headerUnitEl.classList.remove('hidden');
    } else if (headerUnitEl) {
      headerUnitEl.classList.add('hidden');
    }
  }

  // 2. Manage Interactive Custom Legend Strip right above Chart 1 (Line chart)
  let legendStrip = cardEl?.querySelector('.chart-custom-legend');
  if (sanitized.isHorizontalBar) {
    if (legendStrip) legendStrip.classList.add('hidden');
    return;
  }

  if (!legendStrip && cardEl) {
    legendStrip = document.createElement('div');
    legendStrip.className = 'chart-custom-legend';
    cardEl.insertBefore(legendStrip, stageEl);
  }
  if (!legendStrip) return;

  legendStrip.classList.remove('hidden');
  const itemsHtml = lineMetaList
    .map((meta, idx) => {
      const swatchSvg = meta.isDashed
        ? `<svg class="chart-legend-swatch" width="24" height="10" viewBox="0 0 24 10" fill="none" aria-hidden="true">
            <line x1="1" y1="5" x2="14" y2="5" stroke="${meta.color}" stroke-width="2.4" stroke-dasharray="4 3" stroke-linecap="round" />
            <circle cx="19" cy="5" r="3" fill="${surfaceHex}" stroke="${meta.color}" stroke-width="2.2" />
          </svg>`
        : `<svg class="chart-legend-swatch" width="24" height="10" viewBox="0 0 24 10" fill="none" aria-hidden="true">
            <line x1="1" y1="5" x2="15" y2="5" stroke="${meta.color}" stroke-width="3" stroke-linecap="round" />
            <circle cx="19" cy="5" r="3.4" fill="${meta.color}" />
          </svg>`;

      return `<button
        type="button"
        data-ds-index="${idx}"
        aria-pressed="true"
        title="Klik untuk tampilkan / sembunyikan garis ${escapeHtml(meta.label)}"
        class="chart-legend-pill"
      >${swatchSvg}<span>${escapeHtml(meta.label)}</span></button>`;
    })
    .join('');

  legendStrip.innerHTML = `
    <div class="chart-legend-items">${itemsHtml}</div>
    <span class="chart-unit-pill">Satuan: ${escapeHtml(formatUnitDisplayBadge(sanitized.unit))}</span>
  `;

  legendStrip.querySelectorAll('.chart-legend-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const chart = getChart();
      if (!chart) return;
      const dsIdx = Number(btn.dataset.dsIndex);
      if (!Number.isInteger(dsIdx)) return;
      const currentlyVisible = chart.isDatasetVisible(dsIdx);
      const nextVisible = !currentlyVisible;
      chart.setDatasetVisibility(dsIdx, nextVisible);
      btn.classList.toggle('is-dimmed', !nextVisible);
      btn.setAttribute('aria-pressed', String(nextVisible));
      chart.update();
    });
  });
}

function renderInteractiveChart({
  mode,
  slotKey,
  canvasEl,
  pillEl,
  titleEl,
  captionEl,
  rawSpec,
  siblingSpec = null,
}) {
  if (!canvasEl || !window.Chart) return null;

  // Destroy ONLY this canvas's previous Chart.js instance
  destroySingleChartInstance(canvasEl);

  const sanitized = sanitizeChartPayload(rawSpec, { slotKey, mode, siblingSpec });
  if (!sanitized) return null;

  const isPulse = mode === 'pulse';
  const isHorizontalBar = sanitized.isHorizontalBar;
  const stageEl = canvasEl.parentElement;
  const cardEl = canvasEl.closest('.bento-card, .surface-card');

  if (stageEl) {
    stageEl.classList.add('chart-canvas-stage');
  }
  // Immediately reveal chart card so CSS translateY(14px) never offsets Chart.js pointer coordinates
  if (cardEl) {
    revealElement(cardEl);
  }

  if (titleEl) titleEl.textContent = sanitized.headline;
  if (captionEl) {
    captionEl.textContent =
      sanitized.caption ||
      (isHorizontalBar
        ? 'Cara baca cepat: arahkan kursor atau ketuk baris kategori untuk melihat angka lengkap.'
        : 'Cara baca cepat: arahkan kursor atau ketuk titik periode untuk membandingkan kedua garis.');
  }
  if (pillEl) {
    pillEl.textContent = sanitized.takeawayPill;
    pillEl.classList.toggle('hidden', !sanitized.takeawayPill);
  }

  const ctx = canvasEl.getContext('2d');
  const surfaceHex = isPulse ? '#FFFFFF' : '#181A20';

  // High-Contrast Unmistakable Line Styles (Line 1 Solid Primary vs Line 2 Dashed Complementary)
  const linePalette = isPulse
    ? [
        { color: '#2546F0', fillRgba: 'rgba(37, 70, 240, 0.13)', isDashed: false, width: 3.2 },
        { color: '#F97316', fillRgba: 'transparent', isDashed: true, dash: [7, 5], width: 2.6 },
        { color: '#0D9488', fillRgba: 'transparent', isDashed: true, dash: [3, 4], width: 2.4 },
      ]
    : [
        { color: '#BEF264', fillRgba: 'rgba(190, 242, 100, 0.15)', isDashed: false, width: 3.2 },
        { color: '#38BDF8', fillRgba: 'transparent', isDashed: true, dash: [7, 5], width: 2.6 },
        { color: '#818CF8', fillRgba: 'transparent', isDashed: true, dash: [3, 4], width: 2.4 },
      ];

  // Anti-Squash Dual-Axis Guard for 2-line charts with >= 10x scale mismatch
  let useDualAxis = false;
  if (!isHorizontalBar && sanitized.datasets.length >= 2) {
    const posMax = (arr) => {
      const positives = arr.filter((v) => typeof v === 'number' && Number.isFinite(v) && v > 0);
      return positives.length ? Math.max(...positives) : 0;
    };
    const max1 = posMax(sanitized.datasets[0].data);
    const max2 = posMax(sanitized.datasets[1].data);
    if (max1 > 0 && max2 > 0 && Math.max(max1, max2) / Math.min(max1, max2) >= 10) {
      useDualAxis = true;
    }
  }

  const lineMetaList = [];
  const barPalette = isPulse ? PULSE_BAR_COLORS : STUDIO_BAR_COLORS;
  const isMultiBar = isHorizontalBar && sanitized.datasets.length > 1;

  const chartJsDatasets = sanitized.datasets.map((series, idx) => {
    if (!isHorizontalBar) {
      const style = linePalette[idx % linePalette.length];
      lineMetaList.push({
        label: series.label,
        color: style.color,
        isDashed: style.isDashed,
      });

      let areaFill = 'transparent';
      if (idx === 0) {
        const grad = ctx.createLinearGradient(0, 0, 0, 280);
        grad.addColorStop(0, style.fillRgba);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        areaFill = grad;
      }

      return {
        label: series.label,
        data: series.data,
        yAxisID: useDualAxis && idx === 1 ? 'y1' : 'y',
        borderColor: style.color,
        backgroundColor: idx === 0 ? areaFill : 'transparent',
        borderDash: style.isDashed ? style.dash : [],
        borderWidth: style.width,
        fill: idx === 0,
        tension: 0.32,
        spanGaps: true,
        pointStyle: 'circle',
        pointBackgroundColor: style.isDashed ? surfaceHex : style.color,
        pointBorderColor: style.isDashed ? style.color : surfaceHex,
        pointBorderWidth: style.isDashed ? 2.6 : 2,
        pointHoverBackgroundColor: style.color,
        pointHoverBorderColor: surfaceHex,
        pointHoverBorderWidth: 2.2,
        pointRadius: 5,
        pointHoverRadius: 8,
        pointHitRadius: 26,
        hnfzColor: style.color,
      };
    }

    const bgColors = isMultiBar
      ? barPalette[idx % barPalette.length]
      : sanitized.axisLabels.map((_, barIdx) => barPalette[barIdx % barPalette.length]);

    return {
      label: series.label,
      data: series.data,
      backgroundColor: bgColors,
      hoverBackgroundColor: bgColors,
      borderColor: isPulse ? '#0F172A' : 'rgba(255, 255, 255, 0.14)',
      borderWidth: isPulse ? 1.4 : 1,
      borderRadius: 6,
      borderSkipped: false,
      maxBarThickness: 30,
      barPercentage: 0.76,
      categoryPercentage: 0.84,
      hnfzColor: Array.isArray(bgColors) ? bgColors : [bgColors],
    };
  });

  const indexAxis = isHorizontalBar ? 'y' : 'x';
  const hitAxis = isHorizontalBar ? 'y' : 'x';
  const tickMonoFont = isPulse
    ? "'Space Mono', ui-monospace, monospace"
    : "'JetBrains Mono', ui-monospace, monospace";
  const categoryFont = isPulse
    ? "'Figtree', system-ui, sans-serif"
    : "'Inter', system-ui, sans-serif";
  const gridColor = isPulse ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.065)';
  const axisBorderColor = isPulse ? 'rgba(15, 23, 42, 0.45)' : 'rgba(255, 255, 255, 0.14)';
  const tickMutedColor = isPulse ? '#475569' : '#94A3B8';
  const tickPrimaryColor = isPulse ? '#0F172A' : '#E2E8F0';

  const scales = isHorizontalBar
    ? {
        x: {
          beginAtZero: true,
          grace: '8%',
          ticks: {
            color: tickMutedColor,
            font: { family: tickMonoFont, size: 10.5 },
            maxTicksLimit: 6,
            callback: (value) => formatAxisTickWithUnit(value, sanitized.unit),
          },
          grid: { color: gridColor },
          border: { display: false },
        },
        y: {
          ticks: {
            color: tickPrimaryColor,
            font: { family: categoryFont, size: 11, weight: isPulse ? '600' : '500' },
            autoSkip: false,
            padding: 6,
          },
          grid: { display: false },
          border: { color: axisBorderColor },
        },
      }
    : {
        x: {
          ticks: {
            color: tickPrimaryColor,
            font: { family: tickMonoFont, size: 11, weight: '600' },
            maxRotation: 0,
            minRotation: 0,
            autoSkip: true,
            padding: 6,
          },
          grid: { display: false },
          border: { color: axisBorderColor },
        },
        y: {
          position: 'left',
          grace: '12%',
          ticks: {
            color: useDualAxis ? linePalette[0].color : tickMutedColor,
            font: { family: tickMonoFont, size: 10.5, weight: useDualAxis ? '700' : '400' },
            maxTicksLimit: 6,
            callback: (value) => formatAxisTickWithUnit(value, sanitized.unit),
          },
          grid: { color: gridColor },
          border: { display: false },
        },
        ...(useDualAxis
          ? {
              y1: {
                position: 'right',
                grace: '12%',
                ticks: {
                  color: linePalette[1].color,
                  font: { family: tickMonoFont, size: 10.5, weight: '700' },
                  maxTicksLimit: 6,
                  callback: (value) => formatAxisTickWithUnit(value, sanitized.unit),
                },
                grid: { drawOnChartArea: false },
                border: { display: false },
              },
            }
          : {}),
      };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis,
    events: ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'],
    interaction: {
      mode: 'index',
      axis: hitAxis,
      intersect: false,
    },
    hover: {
      mode: 'index',
      axis: hitAxis,
      intersect: false,
    },
    layout: {
      padding: { top: 10, right: 18, bottom: 8, left: 10 },
    },
    plugins: {
      hnfzMeta: { mode },
      legend: {
        display: false,
      },
      tooltip: {
        enabled: true,
        mode: 'index',
        axis: hitAxis,
        intersect: false,
        position: 'nearest',
        backgroundColor: isPulse ? '#0F172A' : '#0B1120',
        titleColor: isPulse ? '#D9F99D' : '#BEF264',
        bodyColor: '#F8FAFC',
        footerColor: isPulse ? '#BAE6FD' : '#7DD3FC',
        borderColor: isPulse ? '#1E293B' : '#334155',
        borderWidth: isPulse ? 1.5 : 1,
        padding: 12,
        cornerRadius: 10,
        usePointStyle: true,
        boxWidth: 9,
        boxHeight: 9,
        boxPadding: 6,
        titleFont: {
          family: isPulse ? "'Outfit', 'Figtree', sans-serif" : "'Inter', sans-serif",
          size: 12.5,
          weight: '700',
        },
        bodyFont: {
          family: tickMonoFont,
          size: 11.5,
          weight: '600',
        },
        footerFont: {
          family: tickMonoFont,
          size: 11,
          weight: '700',
        },
        footerMarginTop: 7,
        callbacks: {
          title(items) {
            if (!items?.length) return '';
            const idx = items[0].dataIndex;
            return sanitized.fullLabels[idx] || String(items[0].label || '');
          },
          labelColor(context) {
            const ds = context.dataset;
            const resolvedColor = Array.isArray(ds.hnfzColor)
              ? ds.hnfzColor[context.dataIndex % ds.hnfzColor.length]
              : ds.hnfzColor || ds.borderColor || '#2546F0';
            return {
              borderColor: resolvedColor,
              backgroundColor: resolvedColor,
              borderWidth: 2,
              borderRadius: 4,
            };
          },
          label(context) {
            const seriesName = context.dataset?.label || 'Nilai';
            const rawVal = isHorizontalBar ? context.parsed?.x : context.parsed?.y;
            return ` ${seriesName}: ${formatValueWithUnit(rawVal, sanitized.unit)}`;
          },
          afterBody(items) {
            if (isHorizontalBar || useDualAxis || !items || items.length < 2) return [];
            const v0 = items[0]?.parsed?.y;
            const v1 = items[1]?.parsed?.y;
            if (!Number.isFinite(v0) || !Number.isFinite(v1)) return [];

            const diff = v0 - v1;
            const absDiff = Math.abs(diff);
            const sign = diff > 0 ? '+' : diff < 0 ? '-' : '';
            const formattedAbs = formatValueWithUnit(absDiff, sanitized.unit);
            const signedDiff =
              /^rp\s/i.test(formattedAbs) && sign
                ? formattedAbs.replace(/^Rp\s+/i, `${sign}Rp `)
                : `${sign}${formattedAbs}`;

            const minVal = Math.min(v0, v1);
            const maxVal = Math.max(v0, v1);
            let ratioPart = '';
            if (minVal > 0 && maxVal / minVal >= 1.2) {
              ratioPart = ` (${(maxVal / minVal).toFixed(1)}x lebih tinggi)`;
            }
            return [`Selisih: ${signedDiff}${ratioPart}`];
          },
        },
      },
    },
    scales,
  };

  const chart = new window.Chart(ctx, {
    type: sanitized.chartJsType,
    data: {
      labels: sanitized.axisLabels,
      datasets: chartJsDatasets,
    },
    options,
    plugins: isHorizontalBar ? [] : [verticalCrosshairPlugin],
  });

  if (canvasEl.id) {
    chartInstances[canvasEl.id] = chart;
  }

  syncChartUnitAndLegendDom({
    cardEl,
    stageEl,
    pillEl,
    sanitized,
    lineMetaList,
    surfaceHex,
    getChart: () => (canvasEl.id ? chartInstances[canvasEl.id] : chart),
  });

  return chart;
}

/* =========================================================
   MODE 1: PULSE CONTROLLER
   ========================================================= */
function destroyPulseCharts() {
  destroySingleChartInstance('pulse-chart-primary');
  destroySingleChartInstance('pulse-chart-secondary');
  state.pulse.charts.primary = null;
  state.pulse.charts.secondary = null;
}

function shuffleIndices(indices) {
  const arr = [...indices];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickNonRepeatingCategoryTopics(category, count = 3) {
  const topics = Array.isArray(category?.topics) ? category.topics : [];
  if (topics.length <= count) return topics;

  const catId = category.id;
  if (!state.pulse.shownTopicIndices[catId]) {
    state.pulse.shownTopicIndices[catId] = new Set();
  }
  const seenSet = state.pulse.shownTopicIndices[catId];
  const prevShown = new Set(state.pulse.lastDisplayedIndices[catId] || []);
  const allIndices = topics.map((_, idx) => idx);

  let unseen = allIndices.filter((idx) => !seenSet.has(idx));
  let chosen = [];

  if (unseen.length >= count) {
    chosen = shuffleIndices(unseen).slice(0, count);
  } else {
    chosen = shuffleIndices(unseen);
    seenSet.clear();
    const refillPool = shuffleIndices(
      allIndices.filter((idx) => !chosen.includes(idx) && !prevShown.has(idx))
    );
    const fallbackPool = shuffleIndices(allIndices.filter((idx) => !chosen.includes(idx)));
    const source = refillPool.length >= count - chosen.length ? refillPool : fallbackPool;
    chosen = [...chosen, ...source.slice(0, count - chosen.length)];
  }

  chosen.forEach((idx) => seenSet.add(idx));
  state.pulse.lastDisplayedIndices[catId] = chosen;
  return chosen.map((idx) => topics[idx]);
}

function selectRadarCategory(catId, { initialRender = false } = {}) {
  const category = RADAR_TOPIC_CATEGORIES[catId] || RADAR_TOPIC_CATEGORIES['ide-bisnis'];
  if (!category || !dom.radarTopicsGrid) return;

  const isReshuffleActive = !initialRender && state.pulse.activeCategory === category.id;
  state.pulse.activeCategory = category.id;

  document.querySelectorAll('.radar-cat-pill').forEach((pill) => {
    const active = pill.dataset.radarCat === category.id;
    pill.classList.toggle('is-active', active);
    pill.setAttribute('aria-selected', String(active));

    if (active && isReshuffleActive) {
      const icon = pill.querySelector('.cat-shuffle-icon');
      if (icon) {
        icon.classList.remove('is-spinning');
        void icon.offsetWidth;
        icon.classList.add('is-spinning');
        setTimeout(() => icon.classList.remove('is-spinning'), 440);
      }
    }
  });

  const pickedTopics = pickNonRepeatingCategoryTopics(category, 3);

  dom.radarTopicsGrid.innerHTML = pickedTopics
    .map((item, idx) => {
      const animCls = initialRender ? `hero-seq-card-${idx + 1}` : 'topic-swap-fade';
      return `
      <button
        type="button"
        data-pulse-prompt="${escapeHtml(item.prompt)}"
        class="${animCls} pulse-prompt-chip bento-flat bento-interactive rounded-xl p-3.5 text-left cursor-pointer"
      >
        <span class="inline-block text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
          item.badgeBg || 'bg-[#D9F99D]'
        } border border-[#111827] text-[#111827] mb-2">
          ${escapeHtml(item.badge)}
        </span>
        <p class="text-xs sm:text-[13px] font-semibold text-[#111827] leading-snug">
          ${escapeHtml(item.prompt)}
        </p>
      </button>`;
    })
    .join('');
}

function setPulseSourcesOpen(open) {
  state.pulse.sourcesOpen = Boolean(open);
  if (dom.pulseSourcesBody) {
    dom.pulseSourcesBody.classList.toggle('hidden', !state.pulse.sourcesOpen);
  }
  if (dom.btnPulseSourcesToggle) {
    dom.btnPulseSourcesToggle.setAttribute('aria-expanded', String(state.pulse.sourcesOpen));
  }
  if (dom.pulseSourcesChevron) {
    dom.pulseSourcesChevron.innerHTML = state.pulse.sourcesOpen
      ? 'Tutup detail &#9652;'
      : 'Lihat detail &#9662;';
  }
  scheduleReadingProgressSync();
}

function formatPublishedDatePill(rawDate) {
  const trimmed = String(rawDate || '').trim();
  if (!trimmed) return '';
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    try {
      return parsed.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return trimmed.slice(0, 10);
    }
  }
  return trimmed.slice(0, 16);
}

function getSanitizedRadarWebSources(rawWebSources) {
  if (!Array.isArray(rawWebSources)) return [];
  const list = [];
  rawWebSources.forEach((ws, idx) => {
    const safeUrl = sanitizeExternalUrl(ws?.url);
    if (!safeUrl) return;
    let domain = String(ws?.domain || '')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .split('/')[0];
    if (!domain) {
      try {
        domain = new URL(safeUrl).hostname.replace(/^www\./i, '');
      } catch {
        domain = 'web';
      }
    }
    const canonicalId = normalizeSourceId(ws?.id) || `S${idx + 1}`;
    const safeFavicon =
      sanitizeExternalUrl(ws?.favicon) ||
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`;
    list.push({
      id: canonicalId,
      title: String(ws?.title || domain).trim(),
      url: safeUrl,
      domain: domain.toLowerCase(),
      snippet: String(ws?.snippet || '').trim(),
      published_date: formatPublishedDatePill(ws?.published_date || ws?.publishedDate),
      favicon: safeFavicon,
    });
  });
  return list;
}

function renderPulseSources(strategist, scout = null) {
  if (!dom.pulseSectionSources || !dom.pulseSourcesList) return;

  const verifiedWebSources = getSanitizedRadarWebSources(scout?.webSources);
  const rawSources = Array.isArray(strategist?.sources) ? strategist.sources : [];

  // CASE A: Live Web Grounded — Render Verified Clickable Website Source Cards
  if (verifiedWebSources.length > 0) {
    if (dom.pulseSourcesBadge) {
      dom.pulseSourcesBadge.textContent = 'LIVE WEB';
      dom.pulseSourcesBadge.classList.add('is-live-web');
    }
    if (dom.pulseSourcesTitle) {
      dom.pulseSourcesTitle.textContent = `Sumber Web Live (${verifiedWebSources.length} situs terverifikasi)`;
    }
    if (dom.pulseSourcesNote) {
      dom.pulseSourcesNote.textContent =
        'Tautan situs di bawah terverifikasi langsung dari pencarian web real-time dan dipetakan ke angka pada laporan ini.';
    }

    const validIds = new Set(verifiedWebSources.map((ws) => ws.id));
    const mappedBySourceId = new Map();
    verifiedWebSources.forEach((ws) => mappedBySourceId.set(ws.id, []));

    rawSources.slice(0, 8).forEach((src, idx) => {
      const label = String(src?.metric_label || src?.label || '').trim();
      const val = String(src?.metric_value || src?.value || '').trim();
      const detail = String(src?.source_detail || src?.detail || '').trim();
      if (!label && !detail) return;

      const normId = normalizeSourceId(src?.source_id || src?.sourceId || src?.id);
      const targetId = validIds.has(normId)
        ? normId
        : verifiedWebSources[idx % verifiedWebSources.length]?.id;
      if (targetId && mappedBySourceId.has(targetId)) {
        mappedBySourceId.get(targetId).push({
          metric_label: label || 'Temuan Terkait',
          metric_value: val || '',
          source_detail: detail,
        });
      }
    });

    // IMPORTANT: Zero .scroll-reveal / .reveal-item inside accordion body so opening is instant opacity: 1
    dom.pulseSourcesList.innerHTML = verifiedWebSources
      .map((ws) => {
        const mappedItems = mappedBySourceId.get(ws.id) || [];
        const monogram = (ws.domain[0] || 'W').toUpperCase();
        const snippetPreview =
          ws.snippet ||
          mappedItems[0]?.source_detail ||
          'Sumber referensi pasar terverifikasi untuk analisis topik ini.';

        const pillsHtml =
          mappedItems.length > 0
            ? mappedItems
                .map(
                  (m) => `
                <span class="web-source-mapped-pill font-mono text-[10px] font-bold px-2 py-0.5 rounded tabular-nums">
                  ${escapeHtml(m.metric_label)}${m.metric_value ? ` &middot; ${escapeHtml(m.metric_value)}` : ''}
                </span>`
                )
                .join('')
            : `<span class="web-source-context-pill font-mono text-[10px] font-semibold px-2 py-0.5 rounded">
                Konteks Riset
              </span>`;

        return `
        <article class="web-source-card px-4 sm:px-5 py-3.5 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="inline-flex items-center gap-2 min-w-0">
              <img
                src="${escapeHtml(ws.favicon)}"
                alt=""
                loading="lazy"
                referrerpolicy="no-referrer"
                data-favicon-img
                class="web-source-favicon"
              />
              <span data-favicon-fallback class="web-source-monogram hidden" aria-hidden="true">${escapeHtml(
                monogram
              )}</span>
              <span class="font-mono text-xs font-bold text-[#111827] truncate">${escapeHtml(
                ws.domain
              )}</span>
              ${
                ws.published_date
                  ? `<span class="font-mono text-[10px] px-2 py-0.5 rounded bg-[#EEF2F8] border border-[#111827]/20 text-[#4B5563] tabular-nums shrink-0">${escapeHtml(
                      ws.published_date
                    )}</span>`
                  : ''
              }
            </div>
            <span class="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#D9F99D] border border-[#111827] text-[#111827] shrink-0">
              ${escapeHtml(ws.id)}
            </span>
          </div>

          <div>
            <a
              href="${escapeHtml(ws.url)}"
              target="_blank"
              rel="noopener noreferrer"
              class="web-source-link text-xs sm:text-sm font-bold leading-snug inline-flex items-baseline gap-1"
            >
              <span>${escapeHtml(ws.title)}</span>
              <span class="font-mono text-xs text-[#2546F0] shrink-0" aria-hidden="true">&#8599;</span>
            </a>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            ${pillsHtml}
          </div>

          <p class="web-source-snippet text-xs leading-relaxed">
            ${escapeHtml(snippetPreview)}
          </p>
        </article>`;
      })
      .join('');

    // Attach clean favicon fallback handlers without inline JS attributes
    dom.pulseSourcesList.querySelectorAll('img[data-favicon-img]').forEach((imgEl) => {
      const fallbackEl = imgEl.nextElementSibling;
      const swapToMonogram = () => {
        imgEl.classList.add('hidden');
        fallbackEl?.classList.remove('hidden');
      };
      imgEl.addEventListener('error', swapToMonogram, { once: true });
      if (imgEl.complete && imgEl.naturalWidth === 0) {
        swapToMonogram();
      }
    });

    setPulseSourcesOpen(false);
    dom.pulseSectionSources.classList.remove('hidden');
    return;
  }

  // CASE B: Fallback / Offline Benchmark Sources
  if (dom.pulseSourcesBadge) {
    dom.pulseSourcesBadge.textContent = 'Transparansi Data';
    dom.pulseSourcesBadge.classList.remove('is-live-web');
  }
  if (dom.pulseSourcesNote) {
    dom.pulseSourcesNote.textContent =
      'Rincian patokan industri dan estimasi struktur pasar yang dipakai agen untuk menyusun angka di atas (tanpa tautan rekayasa).';
  }

  let sources = rawSources
    .slice(0, 6)
    .map((src, idx) => ({
      metric_label: String(src?.metric_label || src?.label || `Acuan ${idx + 1}`).trim(),
      metric_value: String(src?.metric_value || src?.value || '—').trim(),
      source_detail: String(
        src?.source_detail ||
          src?.detail ||
          'Estimasi struktur harga dan pola permintaan pasar di Indonesia.'
      ).trim(),
      basis_type: /benchmark|pasar|industri/i.test(String(src?.basis_type || ''))
        ? 'Benchmark Pasar'
        : 'Estimasi AI',
    }))
    .filter((s) => s.metric_label && s.source_detail);

  if (sources.length === 0) {
    (strategist?.heroStats || []).slice(0, 3).forEach((st, idx) => {
      sources.push({
        metric_label: st.label || `Indikator ${idx + 1}`,
        metric_value: st.value || '—',
        source_detail:
          idx === 0
            ? 'Rentang patokan harga dan perputaran transaksi umum pelaku usaha di kategori ini.'
            : 'Sintesis pola permintaan konsumen dan struktur biaya rata-rata industri.',
        basis_type: idx === 0 ? 'Benchmark Pasar' : 'Estimasi AI',
      });
    });
    if (scout?.segments?.[0]) {
      const seg = scout.segments[0];
      sources.push({
        metric_label: `Segmen ${seg.segment}`,
        metric_value: `${seg.sharePct}% porsi · ${seg.priceRange}`,
        source_detail: `Pemetaan rentang harga pasar untuk segmen pembeli ${seg.targetBuyer}.`,
        basis_type: 'Benchmark Pasar',
      });
    }
  }

  if (dom.pulseSourcesTitle) {
    dom.pulseSourcesTitle.textContent = `Sumber & Basis Data (${sources.length} acuan)`;
  }

  dom.pulseSourcesList.innerHTML = sources
    .map((src) => {
      const basisCls =
        src.basis_type === 'Benchmark Pasar' ? 'source-basis-benchmark' : 'source-basis-estimate';
      return `
      <div class="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div class="space-y-1 min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <span class="source-metric-pill font-mono text-[11px] font-bold px-2 py-0.5 rounded tabular-nums">
              ${escapeHtml(src.metric_label)} &middot; ${escapeHtml(src.metric_value)}
            </span>
          </div>
          <p class="source-detail-text text-xs leading-relaxed">${escapeHtml(src.source_detail)}</p>
        </div>
        <span class="${basisCls} font-mono text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0 self-start sm:self-center">
          ${escapeHtml(src.basis_type)}
        </span>
      </div>`;
    })
    .join('');

  setPulseSourcesOpen(false);
  dom.pulseSectionSources.classList.remove('hidden');
}

function setPulseLogsOpen(open) {
  state.pulse.logsOpen = open;
  dom.pulseLogsDrawer.classList.toggle('hidden', !open);
  dom.btnPulseLogs.setAttribute('aria-expanded', String(open));
  dom.pulseLogsLabel.textContent = open ? 'Tutup Log' : 'Log Agen';
  scheduleReadingProgressSync();
}

function switchPulseDrawerTab(tabId) {
  state.pulse.drawerTab = tabId === 'json' ? 'json' : 'logs';
  const showJson = state.pulse.drawerTab === 'json';
  dom.pulseDrawerPanelLogs?.classList.toggle('hidden', showJson);
  dom.pulseDrawerPanelJson?.classList.toggle('hidden', !showJson);

  document.querySelectorAll('.pulse-drawer-tab').forEach((btn) => {
    const active = btn.dataset.pulseDrawerTab === state.pulse.drawerTab;
    btn.className = active
      ? 'pulse-drawer-tab px-2.5 py-1 rounded-md text-[11px] font-mono font-bold bg-[#2546F0] text-white cursor-pointer'
      : 'pulse-drawer-tab px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold text-slate-400 hover:text-white cursor-pointer';
  });
}

function syncPulseStepperCollapseUi() {
  if (!dom.pulseStepperCollapsed || !dom.pulseStepperRows) return;
  if (!state.pulse.stepperCompleted) {
    dom.pulseStepperCollapsed.classList.add('hidden');
    dom.pulseStepperRows.classList.remove('hidden');
    return;
  }
  dom.pulseStepperCollapsed.classList.remove('hidden');
  dom.pulseStepperRows.classList.toggle('hidden', !state.pulse.stepperDetailsExpanded);
  if (dom.pulseStepperToggleText) {
    dom.pulseStepperToggleText.innerHTML = state.pulse.stepperDetailsExpanded
      ? 'Tutup Detail &#9652;'
      : 'Lihat Detail &#9662;';
  }
}

function swapLoadingTitleText(el, nextText) {
  if (!el || !nextText) return;
  if (el.textContent === nextText) return;
  el.textContent = nextText;
  el.classList.remove('loading-copy-swap');
  void el.offsetWidth;
  el.classList.add('loading-copy-swap');
}

function updatePulseLoadingStage({ stepText, titleText, hintText, progressPct }) {
  if (stepText && dom.pulseLoadingStepLabel) {
    dom.pulseLoadingStepLabel.textContent = stepText;
  }
  if (titleText && dom.pulseLoadingTitle) {
    swapLoadingTitleText(dom.pulseLoadingTitle, titleText);
  }
  if (hintText && dom.pulseLoadingHint) {
    dom.pulseLoadingHint.textContent = hintText;
  }
  if (typeof progressPct === 'number' && dom.pulseLoadingProgressFill) {
    dom.pulseLoadingProgressFill.style.width = `${Math.max(10, Math.min(100, progressPct))}%`;
  }
}

function updateLabLoadingStage({ stepText, titleText, hintText, progressPct }) {
  if (stepText && dom.labLoadingStepLabel) {
    dom.labLoadingStepLabel.textContent = stepText;
  }
  if (titleText && dom.labLoadingTitle) {
    swapLoadingTitleText(dom.labLoadingTitle, titleText);
  }
  if (hintText && dom.loadingStageHint) {
    dom.loadingStageHint.textContent = hintText;
  }
  if (typeof progressPct === 'number' && dom.labLoadingProgressFill) {
    dom.labLoadingProgressFill.style.width = `${Math.max(10, Math.min(100, progressPct))}%`;
  }
}

function setPulseAgentStatus(agentId, status) {
  const stepEl = document.querySelector(`.pulse-step[data-pulse-agent="${agentId}"]`);
  if (stepEl) {
    stepEl.dataset.status = status;
    const badge = stepEl.querySelector('.pulse-step-status');
    if (badge) badge.textContent = status;
  }

  if (status === AGENT_STATUS.THINKING || status === AGENT_STATUS.HANDING_OFF) {
    updateAgentCursorPersona('pulse', agentId);
  }

  if (status === AGENT_STATUS.THINKING) {
    if (agentId === PULSE_AGENT_IDS.SCOUT) {
      updatePulseLoadingStage({
        stepText: 'Langkah 1/3 · Mencari Data',
        titleText: 'Lagi cari info & berita terbaru',
        hintText: 'Mengecek tren harga & pemain utama di pasar',
        progressPct: 28,
      });
    } else if (agentId === PULSE_AGENT_IDS.STRATEGIST) {
      updatePulseLoadingStage({
        stepText: 'Langkah 2/3 · Hitung Peluang',
        titleText: 'Lagi hitung skor peluang & cuan',
        hintText: 'Menimbang potensi untung dibanding risikonya',
        progressPct: 70,
      });
    } else if (agentId === PULSE_AGENT_IDS.STORYTELLER) {
      updatePulseLoadingStage({
        stepText: 'Langkah 3/3 · Susun Grafik',
        titleText: 'Lagi gambar grafik biar gampang dibaca',
        hintText: 'Merapikan tampilan skor, grafik, dan langkah aksi',
        progressPct: 92,
      });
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
  state.pulse.stepperCompleted = false;
  state.pulse.stepperDetailsExpanded = false;
  syncPulseStepperCollapseUi();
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
  if (dom.pulseDeepdiveMeta) dom.pulseDeepdiveMeta.textContent = '';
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

function showPulseEntryView({
  syncHistory = true,
  skipTransition = false,
  clearInput = false,
  focusInput = false,
} = {}) {
  const wasInResults = !dom.pulseViewResults.classList.contains('hidden');
  abortActivePipeline();
  hideFloatingNextBtn();
  destroyPulseCharts();
  state.pulse.lastReport = null;
  dom.radarShareShowcase?.classList.add('hidden');
  resetShowcasePngButtons();
  if (clearInput) {
    state.pulse.lastQuestion = '';
    if (dom.pulseQuestionInput) {
      dom.pulseQuestionInput.value = '';
      dom.pulseQuestionInput.style.height = '';
    }
  }
  syncNavbarButtons();
  dom.pulseViewResults.classList.add('hidden');
  dom.pulseViewEntry.classList.remove('hidden');
  if (!skipTransition && wasInResults) {
    triggerViewCrossfade(dom.pulseViewEntry);
  }
  resetPulseStepper();
  setPulseLogsOpen(false);
  switchPulseDrawerTab('logs');
  syncReadingProgress();
  if (syncHistory) {
    syncBackToEntryHistory('pulse');
  }
  if (focusInput && dom.pulseQuestionInput) {
    requestAnimationFrame(() => dom.pulseQuestionInput.focus());
  }
}

function showPulseResultsView(question, { pushHistory = true } = {}) {
  resetSectionReveals(dom.pulseViewResults);
  dom.pulseViewEntry.classList.add('hidden');
  dom.pulseViewResults.classList.remove('hidden');
  triggerViewCrossfade(dom.pulseViewResults);
  dom.pulseActiveQuestion.textContent = question;
  hidePulseErrorBanner();
  updatePulseLoadingStage({
    stepText: 'Langkah 1/3 · Mencari Data',
    titleText: 'Lagi cari info & berita terbaru',
    hintText: 'Mengecek sumber berita & patokan harga pasar terkini',
    progressPct: 26,
  });
  dom.pulseLoadingState.classList.remove('hidden');
  dom.pulseLiveWebPill?.classList.add('hidden');
  dom.pulseSectionVibe.classList.add('hidden');
  dom.pulseSectionCharts.classList.add('hidden');
  dom.pulseSectionReality.classList.add('hidden');
  dom.pulseSectionPlaybook?.classList.add('hidden');
  dom.radarShareShowcase?.classList.add('hidden');
  dom.pulseSectionSources?.classList.add('hidden');
  resetShowcasePngButtons();
  hideFloatingNextBtn();
  setPulseSourcesOpen(false);
  setPulseLogsOpen(false);
  switchPulseDrawerTab('logs');
  observeReveals(dom.pulseViewResults);
  syncReadingProgress();
  if (pushHistory) {
    pushResultsHistory('pulse');
  }
  window.scrollTo(0, 0);
}

function renderPulseScoutSection(scout) {
  state.pulse.agentPayloads[PULSE_AGENT_IDS.SCOUT] = scout;
  dom.pulseJson1.textContent = JSON.stringify(scout, null, 2);
  if (dom.pulseDeepdiveMeta) {
    const webPart =
      Array.isArray(scout?.webSources) && scout.webSources.length > 0
        ? ` · ${scout.webSources.length} Situs Live`
        : '';
    dom.pulseDeepdiveMeta.textContent = `${scout.segments.length} Segmen · ${scout.keyPlayers.length} Pemain Utama${webPart}`;
  }
}

function getScorecardMeterColors(key, score) {
  if (key === 'competition') {
    if (score >= 75) return { bar: '#F43F5E', badge: 'bg-[#FFE4E6] text-[#BE123C] border-[#111827]' };
    if (score >= 50) return { bar: '#2546F0', badge: 'bg-[#E0F2FE] text-[#111827] border-[#111827]' };
    return { bar: '#0D9488', badge: 'bg-[#D9F99D] text-[#111827] border-[#111827]' };
  }
  if (score >= 75) return { bar: '#2546F0', badge: 'bg-[#D9F99D] text-[#111827] border-[#111827]' };
  if (score >= 50) return { bar: '#0D9488', badge: 'bg-[#E0F2FE] text-[#111827] border-[#111827]' };
  return { bar: '#F43F5E', badge: 'bg-[#FFE4E6] text-[#BE123C] border-[#111827]' };
}

function renderPulseScorecard(scorecard = {}) {
  if (!dom.pulseScorecardGrid) return;
  const items = [
    { key: 'momentum', label: 'Momentum Tren', data: scorecard.momentum },
    { key: 'competition', label: 'Tingkat Persaingan', data: scorecard.competition },
    { key: 'margin', label: 'Potensi Margin', data: scorecard.margin },
    { key: 'longevity', label: 'Ketahanan Tren', data: scorecard.longevity },
  ];

  dom.pulseScorecardGrid.innerHTML = items
    .map(({ key, label, data }) => {
      const safeScore = Number.isFinite(Number(data?.score))
        ? Math.max(0, Math.min(100, Math.round(Number(data.score))))
        : 72;
      const statusText = String(data?.status || 'Aktif').trim();
      const colors = getScorecardMeterColors(key, safeScore);
      return `
      <div class="rounded-xl p-3.5 bg-[#F4F7FB] border-[1.5px] border-[#111827] space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-[#111827] truncate">${escapeHtml(label)}</span>
          <span class="font-mono text-xs font-bold px-2 py-0.5 rounded-md border tabular-nums shrink-0 ${colors.badge}">
            ${safeScore}/100
          </span>
        </div>
        <div class="score-meter-track">
          <div class="score-meter-fill" style="width: ${safeScore}%; background-color: ${colors.bar};"></div>
        </div>
        <div class="flex items-center justify-between text-[11px]">
          <span class="text-[#4B5563]">Status</span>
          <span class="font-mono font-bold text-[#111827] truncate">${escapeHtml(statusText)}</span>
        </div>
      </div>`;
    })
    .join('');
}

function getKpiValueSizeClass(rawVal) {
  const len = String(rawVal || '').trim().length;
  if (len <= 9) return 'kpi-val--lg';
  if (len <= 15) return 'kpi-val--md';
  return 'kpi-val--sm';
}

function renderPulseStrategistSection(strategist) {
  state.pulse.agentPayloads[PULSE_AGENT_IDS.STRATEGIST] = strategist;
  dom.pulseJson2.textContent = JSON.stringify(strategist, null, 2);

  const scoutPayload = state.pulse.agentPayloads[PULSE_AGENT_IDS.SCOUT];
  const verifiedWebCount = getSanitizedRadarWebSources(scoutPayload?.webSources).length;
  if (dom.pulseLiveWebPill) {
    if (verifiedWebCount > 0) {
      dom.pulseLiveWebPill.textContent = `🌐 Live Web · ${verifiedWebCount} situs`;
      dom.pulseLiveWebPill.classList.remove('hidden');
    } else {
      dom.pulseLiveWebPill.classList.add('hidden');
    }
  }

  dom.pulseMarketStatus.textContent = strategist.marketStatusBadge || 'Pasar Aktif';
  dom.pulseTldrText.textContent = strategist.tldrVerdict || '';
  renderPulseScorecard(strategist.scorecard);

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
      const sizeCls = getKpiValueSizeClass(stat.value);
      return `
      <div data-scroll-reveal style="--reveal-delay: ${delayMs}ms" class="scroll-reveal bento-card kpi-card-box rounded-2xl ${
        tileAccents[idx % tileAccents.length]
      }">
        <div class="kpi-card-header">
          <span class="kpi-card-label text-xs font-semibold text-[#4B5563]">${escapeHtml(
            stat.label
          )}</span>
          <span class="px-2 py-0.5 rounded-full font-mono text-[10px] font-bold border shrink-0 ${
            chip.cls
          }">${chip.label}</span>
        </div>
        <p class="pulse-metric-value kpi-metric-val ${sizeCls} font-bold text-[#111827]">${escapeHtml(
          stat.value
        )}</p>
        <p class="text-[11px] text-[#4B5563] leading-snug m-0">
          <strong class="font-semibold text-[#111827]">Artinya:</strong> ${escapeHtml(stat.artinya)}
        </p>
      </div>`;
    })
    .join('');

  const renderRealityRows = (items) =>
    (items || [])
      .map(
        (item) => `
        <div class="p-4 sm:p-5 space-y-1">
          <h3 class="text-sm font-bold text-[#111827]">${escapeHtml(item.title)}</h3>
          <p class="text-xs text-[#4B5563] leading-relaxed">${escapeHtml(item.detail)}</p>
          ${
            item.whyItMatters
              ? `<p class="text-[11px] font-medium text-[#4B5563] pt-0.5"><strong class="text-[#111827]">Dampak:</strong> ${escapeHtml(
                  item.whyItMatters
                )}</p>`
              : ''
          }
        </div>`
      )
      .join('');

  dom.pulseOpportunitiesList.innerHTML = renderRealityRows(strategist.opportunities);
  dom.pulseChallengesList.innerHTML = renderRealityRows(strategist.challenges);

  if (dom.pulsePlaybookGrid) {
    dom.pulsePlaybookGrid.innerHTML = (strategist.playbook || [])
      .map((step, idx) => {
        const delayMs = idx * 70;
        const stepBadgeBg = idx === 0 ? 'bg-[#D9F99D]' : idx === 1 ? 'bg-[#E0F2FE]' : 'bg-[#CCFBF1]';
        return `
        <article data-scroll-reveal style="--reveal-delay: ${delayMs}ms" class="scroll-reveal bento-card rounded-2xl p-4 sm:p-5 bg-white flex flex-col justify-between gap-3">
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-mono text-[10px] font-bold px-2 py-0.5 rounded border border-[#111827] ${stepBadgeBg} text-[#111827]">
                0${idx + 1} &middot; ${escapeHtml(step.target || 'Eksekusi')}
              </span>
            </div>
            <h3 class="pulse-heading text-sm font-bold text-[#111827] leading-snug">
              ${escapeHtml(step.stepTitle)}
            </h3>
            <p class="text-xs text-[#4B5563] leading-relaxed">
              ${escapeHtml(step.action)}
            </p>
          </div>
        </article>`;
      })
      .join('');
  }

  dom.pulseLoadingState.classList.add('hidden');
  dom.pulseSectionVibe.classList.remove('hidden');
  dom.pulseSectionReality.classList.remove('hidden');
  dom.pulseSectionPlaybook?.classList.remove('hidden');
  renderPulseSources(strategist, state.pulse.agentPayloads[PULSE_AGENT_IDS.SCOUT]);
  observeReveals(dom.pulseViewResults);
  scheduleReadingProgressSync();
}

function renderPulseStorySection(storyteller) {
  state.pulse.agentPayloads[PULSE_AGENT_IDS.STORYTELLER] = storyteller;
  dom.pulseJson3.textContent = JSON.stringify(storyteller, null, 2);

  dom.pulseSectionCharts.classList.remove('hidden');
  observeReveals(dom.pulseViewResults);
  destroyPulseCharts();

  const [c1, c2] = storyteller.charts || [];
  state.pulse.charts.primary = renderInteractiveChart({
    mode: 'pulse',
    slotKey: 'primary',
    canvasEl: dom.pulseChartPrimaryCanvas,
    pillEl: dom.pulseChartPrimaryPill,
    titleEl: dom.pulseChartPrimaryTitle,
    captionEl: dom.pulseChartPrimaryCaption,
    rawSpec: c1,
    siblingSpec: c2,
  });
  state.pulse.charts.secondary = renderInteractiveChart({
    mode: 'pulse',
    slotKey: 'secondary',
    canvasEl: dom.pulseChartSecondaryCanvas,
    pillEl: dom.pulseChartSecondaryPill,
    titleEl: dom.pulseChartSecondaryTitle,
    captionEl: dom.pulseChartSecondaryCaption,
    rawSpec: c2,
    siblingSpec: c1,
  });
  scheduleReadingProgressSync();
}

async function handlePulseLaunch(overrideQuestion = null) {
  if (window.__HNFZ_UNAUTHORIZED_HOST__) return;
  const question = (
    typeof overrideQuestion === 'string' ? overrideQuestion : dom.pulseQuestionInput.value
  ).trim();
  if (!question) {
    showToast('Tulis dulu topik atau pertanyaan pasar.');
    dom.pulseQuestionInput.focus();
    return;
  }

  abortActivePipeline();
  destroyPulseCharts();
  const controller = new AbortController();
  activeAbortController = controller;
  const runToken = ++activeRunToken;
  const isStale = () => controller.signal.aborted || runToken !== activeRunToken;

  state.pulse.lastQuestion = question;
  dom.pulseQuestionInput.value = question;

  state.pulse.isRunning = true;
  state.pulse.lastReport = null;
  syncNavbarButtons();
  dom.btnPulseLaunch.disabled = true;
  dom.btnPulseRerun.disabled = false;
  dom.pulseLaunchLabel.textContent = 'Menganalisis...';

  resetPulseStepper();
  showPulseResultsView(question);
  setPulseBadge('RUNNING');
  lockAnalysisScroll();
  startAgentCursor('pulse');

  try {
    const result = await runPulsePipeline(
      {
        question,
        apiKey: state.apiKey,
        provider: state.provider,
        customBaseUrl: state.customBaseUrl,
        modelName: state.modelName,
        signal: controller.signal,
      },
      {
        onStatusChange: (id, st) => {
          if (!isStale()) setPulseAgentStatus(id, st);
        },
        onSearchUpdate: (searchEvt) => {
          if (isStale()) return;
          if (searchEvt?.status === 'searching') {
            setAgentCursorActionText(
              'pulse',
              PULSE_AGENT_IDS.SCOUT,
              '🔍 Mencari data web terbaru...'
            );
            updatePulseLoadingStage({
              stepText: 'Langkah 1/3 · Mencari Info Web',
              titleText: 'Lagi cari info & berita terbaru',
              hintText: 'Menelusuri artikel & tren pasar terkini',
              progressPct: 30,
            });
          } else if (searchEvt?.status === 'done' && Array.isArray(searchEvt.results)) {
            const count = searchEvt.results.length;
            const firstDomain = searchEvt.results[0]?.domain || 'situs berita';
            const pillText =
              count > 1
                ? `🌐 Membaca ${firstDomain} + ${count - 1} situs...`
                : `🌐 Membaca ${firstDomain}...`;
            setAgentCursorActionText('pulse', PULSE_AGENT_IDS.SCOUT, pillText);
            updatePulseLoadingStage({
              stepText: 'Langkah 1/3 · Membaca Sumber',
              titleText:
                count > 1 ? `Lagi baca ${count} situs berita terkait` : 'Lagi baca sumber berita pasar',
              hintText:
                count > 1
                  ? `Merangkum fakta dari ${firstDomain} + ${count - 1} situs lainnya`
                  : `Merangkum fakta terbaru dari ${firstDomain}`,
              progressPct: 46,
            });
          } else if (searchEvt?.status === 'fallback') {
            setAgentCursorActionText(
              'pulse',
              PULSE_AGENT_IDS.SCOUT,
              '🔎 Memetakan segmen & pemain pasar...'
            );
            updatePulseLoadingStage({
              stepText: 'Langkah 1/3 · Memetakan Pasar',
              titleText: 'Lagi memetakan segmen & harga pasar',
              hintText: 'Menyusun patokan harga & pemain utama kategori ini',
              progressPct: 42,
            });
          }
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
    state.pulse.stepperCompleted = true;
    state.pulse.stepperDetailsExpanded = false;
    syncPulseStepperCollapseUi();
    stopAgentCursor();
    dom.radarShareShowcase?.classList.remove('hidden');
    syncNavbarButtons();
    setPulseBadge('COMPLETE');
    scheduleReadingProgressSync();
  } catch (err) {
    if (err?.name === 'AbortError' || isStale()) return;
    stopAgentCursor();
    dom.radarShareShowcase?.classList.add('hidden');
    hideFloatingNextBtn();
    console.error('Pulse error:', err);
    setPulseBadge('ERROR');
    showPulseErrorBanner(err);
  } finally {
    if (runToken === activeRunToken) {
      stopAgentCursor();
      activeAbortController = null;
      state.pulse.isRunning = false;
      dom.btnPulseLaunch.disabled = false;
      dom.btnPulseRerun.disabled = false;
      dom.pulseLaunchLabel.textContent = 'Cek Radar →';
    }
  }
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
  hideFloatingNextBtn();
  destroyStudioCharts();
  state.studio.lastReport = null;
  dom.labShareShowcase?.classList.add('hidden');
  resetShowcasePngButtons();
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
  setLogsOpen(false);
  switchStudioDrawerTab('logs');
  syncLabComposerUi();
  syncReadingProgress();
  if (syncHistory) {
    syncBackToEntryHistory('studio');
  }
}

function renderLabDataHealthStrip(findingCount = null) {
  if (!dom.labDataHealthStrip || !dom.labDataHealthText) return;
  const ds = state.studio.dataset;
  if (!ds) {
    dom.labDataHealthStrip.classList.add('hidden');
    return;
  }

  if (ds.isUnstructuredNotes) {
    const wordCnt = ds.wordCount || 0;
    const entryCnt = ds.entryCount || ds.rows?.length || 0;
    const patternPart =
      typeof findingCount === 'number' && findingCount > 0
        ? `${findingCount} Pola Utama`
        : 'Memetakan pola utama...';
    dom.labDataHealthText.textContent = `✓ Teks Riset (${wordCnt.toLocaleString('id-ID')} kata · ${entryCnt.toLocaleString('id-ID')} entri) · ${patternPart}`;
    if (dom.labDataHealthBadge) dom.labDataHealthBadge.textContent = 'Catatan Riset';
  } else {
    const rowCnt = ds.rows?.length || 0;
    const colCnt = ds.headers?.length || 0;
    const anomalyCnt = Number.isFinite(ds.anomalyCount) ? ds.anomalyCount : 0;
    dom.labDataHealthText.textContent = `✓ ${rowCnt.toLocaleString('id-ID')} Baris · ${colCnt.toLocaleString('id-ID')} Kolom · ${anomalyCnt.toLocaleString('id-ID')} Anomali Ditemukan`;
    if (dom.labDataHealthBadge) dom.labDataHealthBadge.textContent = 'Audit Deterministik';
  }

  dom.labDataHealthStrip.classList.remove('hidden');
}

function setStudioSourcesOpen(open) {
  state.studio.sourcesOpen = Boolean(open);
  if (dom.studioSourcesBody) {
    dom.studioSourcesBody.classList.toggle('hidden', !state.studio.sourcesOpen);
  }
  if (dom.btnStudioSourcesToggle) {
    dom.btnStudioSourcesToggle.setAttribute('aria-expanded', String(state.studio.sourcesOpen));
  }
  if (dom.studioSourcesChevron) {
    dom.studioSourcesChevron.innerHTML = state.studio.sourcesOpen
      ? 'Tutup detail &#9652;'
      : 'Lihat detail &#9662;';
  }
  scheduleReadingProgressSync();
}

function renderStudioSources(strategist) {
  if (!dom.sectionSources || !dom.studioSourcesList) return;

  const ds = state.studio.dataset;
  const rowCnt = ds?.rows?.length || 0;
  const defaultCol = ds?.headers?.[0] || 'kolom_data';

  const rawSources = Array.isArray(strategist?.sources) ? strategist.sources : [];
  let sources = rawSources
    .slice(0, 6)
    .map((src, idx) => ({
      metric_label: String(src?.metric_label || src?.label || `Rujukan ${idx + 1}`).trim(),
      metric_value: String(src?.metric_value || src?.value || '—').trim(),
      source_detail: String(
        src?.source_detail ||
          src?.detail ||
          `Sumber: Kolom ${defaultCol} · Dihitung dari ${rowCnt} baris data`
      ).trim(),
      basis_type: String(src?.basis_type || 'Data User').trim() || 'Data User',
    }))
    .filter((s) => s.metric_label && s.source_detail);

  if (sources.length === 0) {
    (strategist?.keyMetrics || []).slice(0, 4).forEach((km) => {
      sources.push({
        metric_label: km.label || 'Metrik Data',
        metric_value: km.value || '—',
        source_detail: `Sumber: Kolom ${defaultCol} · Agregasi langsung dari ${rowCnt} baris data`,
        basis_type: 'Data User',
      });
    });
  }

  if (dom.studioSourcesTitle) {
    dom.studioSourcesTitle.textContent = `Sumber & Jejak Data (${sources.length} rujukan)`;
  }

  // IMPORTANT: Never attach .scroll-reveal inside collapsed accordion body so content stays opacity: 1
  dom.studioSourcesList.innerHTML = sources
    .map(
      (src) => `
      <div class="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div class="space-y-1 min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <span class="source-metric-pill font-mono text-[11px] font-semibold px-2 py-0.5 rounded tabular-nums">
              ${escapeHtml(src.metric_label)} &middot; ${escapeHtml(src.metric_value)}
            </span>
          </div>
          <p class="source-detail-text text-xs leading-relaxed">${escapeHtml(src.source_detail)}</p>
        </div>
        <span class="source-basis-user font-mono text-[10px] font-semibold px-2.5 py-0.5 rounded-full shrink-0 self-start sm:self-center">
          ${escapeHtml(src.basis_type)}
        </span>
      </div>`
    )
    .join('');

  setStudioSourcesOpen(false);
  dom.sectionSources.classList.remove('hidden');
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
  renderLabDataHealthStrip(null);
  updateLabLoadingStage({
    stepText: 'Langkah 1/3 · Cek Data',
    titleText: 'Lagi cek baris & merapikan datamu',
    hintText: 'Memastikan semua kolom dan angka terbaca lengkap',
    progressPct: 30,
  });
  dom.analysisLoadingState.classList.remove('hidden');
  dom.sectionVerdict.classList.add('hidden');
  dom.sectionCharts.classList.add('hidden');
  dom.labBreakdownCard?.classList.add('hidden');
  dom.sectionInsights.classList.add('hidden');
  dom.sectionRecommendations?.classList.add('hidden');
  dom.labShareShowcase?.classList.add('hidden');
  dom.sectionSources?.classList.add('hidden');
  resetShowcasePngButtons();
  hideFloatingNextBtn();
  setStudioSourcesOpen(false);

  setLogsOpen(false);
  switchStudioDrawerTab('logs');
  observeReveals(dom.viewResults);
  syncReadingProgress();
  if (pushHistory) {
    pushResultsHistory('studio');
  }
  window.scrollTo(0, 0);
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

function computeDeterministicAnomalyCount(headers, rows) {
  if (!Array.isArray(headers) || !Array.isArray(rows) || rows.length === 0) return 0;
  const flaggedRows = new Set();

  // 1. Flag rows with missing / null / blank cells
  rows.forEach((row, rIdx) => {
    for (const col of headers) {
      const val = row[col];
      if (val === null || val === undefined || val === '') {
        flaggedRows.add(rIdx);
        break;
      }
    }
  });

  // 2. Flag statistical outliers (IQR fence + |z| >= 2.0) across numeric columns
  headers.forEach((col) => {
    const nums = [];
    rows.forEach((row, rIdx) => {
      const v = row[col];
      if (typeof v === 'number' && Number.isFinite(v)) {
        nums.push({ rIdx, v });
      }
    });
    if (nums.length < 4) return;

    const sorted = [...nums].sort((a, b) => a.v - b.v).map((x) => x.v);
    const q1 = sorted[Math.floor((sorted.length - 1) * 0.25)];
    const q3 = sorted[Math.floor((sorted.length - 1) * 0.75)];
    const iqr = q3 - q1;

    const mean = sorted.reduce((acc, n) => acc + n, 0) / sorted.length;
    const variance = sorted.reduce((acc, n) => acc + (n - mean) ** 2, 0) / sorted.length;
    const stdDev = Math.sqrt(variance);

    nums.forEach(({ rIdx, v }) => {
      const iqrOutlier = iqr > 0 && (v < q1 - 1.5 * iqr || v > q3 + 1.5 * iqr);
      const zOutlier = stdDev > 0 && Math.abs((v - mean) / stdDev) >= 2.05;
      if (iqrOutlier || zOutlier) {
        flaggedRows.add(rIdx);
      }
    });
  });

  return flaggedRows.size;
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
    const anomalyCount = computeDeterministicAnomalyCount(headers, rows);
    return {
      filename,
      rawCsv: canonicalCsv,
      headers,
      rows,
      profile,
      isUnstructuredNotes: false,
      anomalyCount,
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
  const totalWords = trimmed.split(/\s+/).filter(Boolean).length;

  return {
    filename: noteFilename,
    rawCsv: canonicalCsv,
    headers: noteHeaders,
    rows: noteRows,
    profile,
    isUnstructuredNotes: true,
    wordCount: totalWords,
    entryCount: noteRows.length,
    anomalyCount: 0,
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
  state.studio.lastRun = null;
  if (dom.csvFileInput) dom.csvFileInput.value = '';
  if (dom.labRawDataInput) {
    dom.labRawDataInput.value = '';
    dom.labRawDataInput.style.height = '';
  }
  if (dom.businessGoalInput) {
    dom.businessGoalInput.value = '';
    dom.businessGoalInput.style.height = '';
  }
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
  // Raw data table removed from main flow in V2; kept as safe no-op
}

function renderDataAuditTable(profile, auditNotes = [], healthScore = null) {
  if (dom.healthScoreValue && dom.healthScoreBar) {
    if (typeof healthScore === 'number') {
      dom.healthScoreValue.textContent = String(healthScore);
      dom.healthScoreBar.style.width = `${Math.max(0, Math.min(100, healthScore))}%`;
    } else {
      dom.healthScoreValue.textContent = '—';
      dom.healthScoreBar.style.width = '0%';
    }
  }

  if (!dom.auditSummaryPill || !dom.auditNotesContainer) return;

  if (!profile.length) {
    dom.auditSummaryPill.textContent = 'Menunggu audit';
    dom.auditNotesContainer.classList.add('hidden');
    dom.auditNotesContainer.innerHTML = '';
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
  scheduleReadingProgressSync();
}

function switchStudioDrawerTab(tabId) {
  const valid = new Set(['logs', 'sql', 'json']);
  state.studio.drawerTab = valid.has(tabId) ? tabId : 'logs';
  dom.studioDrawerPanelLogs?.classList.toggle('hidden', state.studio.drawerTab !== 'logs');
  dom.studioDrawerPanelSql?.classList.toggle('hidden', state.studio.drawerTab !== 'sql');
  dom.studioDrawerPanelJson?.classList.toggle('hidden', state.studio.drawerTab !== 'json');

  document.querySelectorAll('.studio-drawer-tab').forEach((btn) => {
    const active = btn.dataset.studioDrawerTab === state.studio.drawerTab;
    btn.className = active
      ? 'studio-drawer-tab px-2.5 py-1 rounded-md text-[11px] font-mono font-medium bg-indigo-500 text-white cursor-pointer'
      : 'studio-drawer-tab px-2.5 py-1 rounded-md text-[11px] font-mono font-medium text-zinc-400 hover:text-zinc-200 cursor-pointer';
  });
}

function syncStudioStepperCollapseUi() {
  if (!dom.studioStepperCollapsed || !dom.studioStepperRows) return;
  if (!state.studio.stepperCompleted) {
    dom.studioStepperCollapsed.classList.add('hidden');
    dom.studioStepperRows.classList.remove('hidden');
    return;
  }
  dom.studioStepperCollapsed.classList.remove('hidden');
  dom.studioStepperRows.classList.toggle('hidden', !state.studio.stepperDetailsExpanded);
  if (dom.studioStepperToggleText) {
    dom.studioStepperToggleText.innerHTML = state.studio.stepperDetailsExpanded
      ? 'Tutup Detail &#9652;'
      : 'Lihat Detail &#9662;';
  }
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

  if (status === AGENT_STATUS.THINKING || status === AGENT_STATUS.HANDING_OFF) {
    updateAgentCursorPersona('studio', agentId);
  }

  if (status === AGENT_STATUS.THINKING) {
    if (agentId === AGENT_IDS.ARCHITECT) {
      updateLabLoadingStage({
        stepText: 'Langkah 1/3 · Cek Data',
        titleText: 'Lagi cek baris & merapikan datamu',
        hintText: 'Memastikan semua kolom dan angka terbaca lengkap',
        progressPct: 32,
      });
    } else if (agentId === AGENT_IDS.STRATEGIST) {
      updateLabLoadingStage({
        stepText: 'Langkah 2/3 · Cari Pola Penting',
        titleText: 'Lagi cari produk juara & titik rawan',
        hintText: 'Menghitung perbandingan angka langsung dari datamu',
        progressPct: 70,
      });
    } else if (agentId === AGENT_IDS.VISUALIZER) {
      updateLabLoadingStage({
        stepText: 'Langkah 3/3 · Susun Laporan',
        titleText: 'Lagi gambar grafik & kesimpulan akhir',
        hintText: 'Merapikan tabel rincian dan grafik perbandingan',
        progressPct: 92,
      });
    }
  } else if (status === AGENT_STATUS.ERROR) {
    setLogsOpen(true);
  }

  updateStudioConnectors();
}

function resetStepperAndLogs() {
  Object.values(AGENT_IDS).forEach((id) => setAgentStatus(id, AGENT_STATUS.IDLE));
  state.studio.stepperCompleted = false;
  state.studio.stepperDetailsExpanded = false;
  syncStudioStepperCollapseUi();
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
  if (dom.workbenchMetaPill) dom.workbenchMetaPill.textContent = '';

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

function getLabStatusPillClass(statusText) {
  const s = String(statusText || '').toLowerCase();
  if (s.includes('cuan') || s.includes('terbaik') || s.includes('↑')) {
    return 'lab-status-pill lab-status-champion';
  }
  if (s.includes('perlu') || s.includes('waspada') || s.includes('cek') || s.includes('!')) {
    return 'lab-status-pill lab-status-watch';
  }
  return 'lab-status-pill lab-status-stable';
}

function renderLabBreakdownTable(strategist) {
  if (!dom.labBreakdownCard || !dom.labBreakdownTbody) return;
  const rows = Array.isArray(strategist?.breakdown_table)
    ? strategist.breakdown_table.slice(0, 6)
    : [];

  if (rows.length === 0) {
    dom.labBreakdownTbody.innerHTML = '';
    dom.labBreakdownCard.classList.add('hidden');
    return;
  }

  dom.labBreakdownTbody.innerHTML = rows
    .map((row) => {
      const statusText = String(row?.status || '→ Stabil').trim();
      const pillCls = getLabStatusPillClass(statusText);
      return `
      <tr>
        <td class="px-4 sm:px-5 py-3 font-semibold text-zinc-100 whitespace-nowrap">${escapeHtml(
          row.item || '—'
        )}</td>
        <td class="px-4 py-3 font-mono font-semibold text-zinc-100 whitespace-nowrap tabular-nums">${escapeHtml(
          row.metric_value || '—'
        )}</td>
        <td class="px-4 py-3 whitespace-nowrap">
          <span class="${pillCls}">${escapeHtml(statusText)}</span>
        </td>
        <td class="px-4 sm:px-5 py-3 text-zinc-300 leading-snug min-w-[200px]">${escapeHtml(
          row.note || ''
        )}</td>
      </tr>`;
    })
    .join('');

  dom.labBreakdownCard.classList.remove('hidden');
}

function renderStrategistSection(strategist) {
  state.studio.agentPayloads[AGENT_IDS.STRATEGIST] = strategist;
  dom.jsonView2.textContent = JSON.stringify(strategist, null, 2);

  renderLabDataHealthStrip(strategist.insights?.length || 3);
  dom.verdictModeBadge.textContent = `${getRouteBadgeText()}`;
  dom.executiveSummaryText.innerHTML = formatScannableSummary(strategist.executiveSummary);

  const trendBadge = {
    up: { label: '↑ Naik', cls: 'bg-[#D9F99D]/15 text-[#D9F99D] border-[#D9F99D]/40' },
    down: { label: '↓ Turun', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35' },
    neutral: { label: '→ Stabil', cls: 'bg-white/[0.06] text-zinc-300 border-white/[0.12]' },
  };

  dom.kpiGrid.innerHTML = (strategist.keyMetrics || [])
    .map((kpi, idx) => {
      const t = trendBadge[kpi.trend] || trendBadge.neutral;
      const delayMs = idx * 60;
      const sizeCls = getKpiValueSizeClass(kpi.value);
      return `
      <div data-scroll-reveal style="--reveal-delay: ${delayMs}ms" class="scroll-reveal surface-card kpi-card-box rounded-xl">
        <div class="kpi-card-header">
          <span class="kpi-card-label text-xs font-medium text-zinc-300">${escapeHtml(
            kpi.label
          )}</span>
          <span class="px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold border shrink-0 ${
            t.cls
          }">${t.label}</span>
        </div>
        <p class="kpi-metric-val ${sizeCls} font-semibold text-zinc-50">${escapeHtml(kpi.value)}</p>
        ${
          kpi.artinya
            ? `<p class="text-[11px] text-zinc-400 leading-snug m-0"><strong class="text-zinc-200 font-medium">Artinya:</strong> ${escapeHtml(
                kpi.artinya
              )}</p>`
            : ''
        }
      </div>`;
    })
    .join('');

  renderLabBreakdownTable(strategist);

  dom.insightsList.innerHTML = (strategist.insights || [])
    .map((item, idx) => {
      const isHigh = item.impact === 'High';
      const impactCls = isHigh
        ? 'bg-[#2546F0]/25 text-indigo-200 border-[#2546F0]/55'
        : 'bg-amber-500/15 text-amber-300 border-amber-400/30';
      const impactLabel = isHigh ? 'Dampak Tinggi' : 'Dampak Sedang';
      const delayMs = idx * 65;
      return `
      <article data-scroll-reveal style="--reveal-delay: ${delayMs}ms" class="scroll-reveal surface-card rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
        <div class="space-y-2">
          <span class="inline-block text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded-md border ${impactCls}">
            ${impactLabel}
          </span>
          <h3 class="text-sm font-semibold text-zinc-100 leading-snug">${escapeHtml(item.title)}</h3>
          <p class="text-xs text-zinc-300 leading-relaxed">${escapeHtml(item.detail)}</p>
        </div>
      </article>`;
    })
    .join('');

  const actions =
    Array.isArray(strategist?.prioritized_actions) && strategist.prioritized_actions.length > 0
      ? strategist.prioritized_actions
      : strategist?.recommendations || [];

  if (dom.recommendationsList) {
    dom.recommendationsList.innerHTML = actions
      .map((rec, idx) => {
        const delayMs = idx * 70;
        const prioCls = idx === 0 ? 'lab-prio-1' : idx === 1 ? 'lab-prio-2' : 'lab-prio-3';
        const fallbackPrio =
          idx === 0 ? 'PRIORITAS 1 · Minggu Ini' : idx === 1 ? 'PRIORITAS 2' : 'PRIORITAS 3';
        return `
        <article data-scroll-reveal style="--reveal-delay: ${delayMs}ms" class="scroll-reveal surface-card rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div class="space-y-2">
            <span class="inline-block text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md ${prioCls}">
              ${escapeHtml(rec.priority || fallbackPrio)}
            </span>
            <h3 class="text-sm font-semibold text-zinc-100 leading-snug">${escapeHtml(rec.title)}</h3>
            <p class="text-xs text-zinc-300 leading-relaxed">${escapeHtml(rec.action)}</p>
          </div>
        </article>`;
      })
      .join('');
  }

  dom.chartRecommendationNote.textContent = strategist.chartRecommendation || '';

  dom.analysisLoadingState.classList.add('hidden');
  dom.sectionVerdict.classList.remove('hidden');
  dom.sectionInsights.classList.remove('hidden');
  dom.sectionRecommendations?.classList.remove('hidden');
  renderStudioSources(strategist);
  observeReveals(dom.viewResults);
  scheduleReadingProgressSync();
}

function destroyStudioCharts() {
  destroySingleChartInstance('chart-primary');
  destroySingleChartInstance('chart-secondary');
  state.studio.charts.primary = null;
  state.studio.charts.secondary = null;
}

function renderVisualizerSection(visualizer) {
  state.studio.agentPayloads[AGENT_IDS.VISUALIZER] = visualizer;
  dom.jsonView3.textContent = JSON.stringify(visualizer, null, 2);

  dom.sectionCharts.classList.remove('hidden');
  observeReveals(dom.viewResults);
  destroyStudioCharts();

  const [chart1, chart2] = visualizer.charts || [];
  state.studio.charts.primary = renderInteractiveChart({
    mode: 'studio',
    slotKey: 'primary',
    canvasEl: dom.chartPrimaryCanvas,
    pillEl: dom.chartPrimaryPill,
    titleEl: dom.chartPrimaryTitle,
    captionEl: dom.chartPrimarySubtitle,
    rawSpec: chart1,
    siblingSpec: chart2,
  });
  state.studio.charts.secondary = renderInteractiveChart({
    mode: 'studio',
    slotKey: 'secondary',
    canvasEl: dom.chartSecondaryCanvas,
    pillEl: dom.chartSecondaryPill,
    titleEl: dom.chartSecondaryTitle,
    captionEl: dom.chartSecondarySubtitle,
    rawSpec: chart2,
    siblingSpec: chart1,
  });
  scheduleReadingProgressSync();
}

/* =========================================================
   Pure Native HTML5 Canvas 2D Shareable Summary Card (1080x1350)
   ========================================================= */
function drawRoundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillStrokeRoundRect(ctx, x, y, w, h, r, fillStyle, strokeStyle = null, lineWidth = 1.5) {
  drawRoundRectPath(ctx, x, y, w, h, r);
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function wrapCanvasLines(ctx, text, maxWidth, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return ['—'];
  const lines = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let clipped = rest;
        while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
          clipped = clipped.slice(0, -1).trimEnd();
        }
        lines.push(clipped === rest ? rest : `${clipped}…`);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function drawFittedText(ctx, text, x, y, maxWidth, baseSize, minSize, fontWeight, fontFamily, color) {
  let size = baseSize;
  const clean = String(text || '—');
  while (size > minSize) {
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    if (ctx.measureText(clean).width <= maxWidth) break;
    size -= 2;
  }
  ctx.fillStyle = color;
  let output = clean;
  while (output.length > 1 && ctx.measureText(output).width > maxWidth) {
    output = `${output.slice(0, -2)}…`;
  }
  ctx.fillText(output, x, y);
}

function drawAutoFitKpiValue(ctx, text, x, y, maxWidth, fontFamily, color) {
  const clean = String(text || '—').trim() || '—';
  let size = 44;
  const minSingleLineSize = 22;

  while (size >= minSingleLineSize) {
    ctx.font = `700 ${size}px ${fontFamily}`;
    if (ctx.measureText(clean).width <= maxWidth) {
      ctx.fillStyle = color;
      ctx.fillText(clean, x, y);
      return y + size + 16;
    }
    size -= 2;
  }

  // Graceful 2-line wrap fallback if value is still wide (never clips numbers)
  const wrapFontSize = 24;
  ctx.font = `700 ${wrapFontSize}px ${fontFamily}`;
  ctx.fillStyle = color;
  const tokens = clean
    .replace(/([–—/])/g, ' $1 ')
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length <= 1) {
    ctx.fillText(clean, x, y, maxWidth);
    return y + wrapFontSize + 16;
  }

  let line1 = tokens[0];
  let splitIdx = 1;
  for (let i = 1; i < tokens.length; i += 1) {
    const candidate = `${line1} ${tokens[i]}`.replace(/\s*([–—/])\s*/g, ' $1 ');
    if (ctx.measureText(candidate).width <= maxWidth) {
      line1 = candidate;
      splitIdx = i + 1;
    } else {
      break;
    }
  }
  const line2 = tokens
    .slice(splitIdx)
    .join(' ')
    .replace(/\s*([–—/])\s*/g, ' $1 ')
    .trim();

  ctx.fillText(line1, x, y, maxWidth);
  if (line2) {
    ctx.fillText(line2, x, y + 30, maxWidth);
    return y + 66;
  }
  return y + wrapFontSize + 16;
}

function renderShareableCardCanvas() {
  const isPulse = state.appMode === 'pulse';
  const report = isPulse ? state.pulse.lastReport : state.studio.lastReport;
  if (!report) return null;

  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'top';

  const sansFont = isPulse ? "'Outfit', 'Figtree', sans-serif" : "'Inter', system-ui, sans-serif";
  const bodyFont = isPulse ? "'Figtree', sans-serif" : "'Inter', system-ui, sans-serif";
  const monoFont = isPulse ? "'Space Mono', monospace" : "'JetBrains Mono', monospace";

  // 1. Canvas Backdrop & Frame
  if (isPulse) {
    ctx.fillStyle = '#F4F7FB';
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(180, 90, 20, 180, 90, 520);
    glow.addColorStop(0, 'rgba(217, 249, 157, 0.42)');
    glow.addColorStop(1, 'rgba(244, 247, 251, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, 620);
    fillStrokeRoundRect(ctx, 36, 36, W - 72, H - 72, 32, null, '#111827', 3);
  } else {
    ctx.fillStyle = '#111216';
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(200, 80, 20, 200, 80, 560);
    glow.addColorStop(0, 'rgba(99, 102, 241, 0.16)');
    glow.addColorStop(1, 'rgba(17, 18, 22, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, 620);
    fillStrokeRoundRect(ctx, 36, 36, W - 72, H - 72, 32, null, 'rgba(255,255,255,0.14)', 2);
  }

  // 2. Brand Header (y = 74..136)
  fillStrokeRoundRect(ctx, 76, 74, 54, 54, 14, '#2546F0', isPulse ? '#111827' : null, 2.5);
  ctx.strokeStyle = '#D9F99D';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(92, 88);
  ctx.lineTo(92, 114);
  ctx.moveTo(114, 88);
  ctx.lineTo(114, 114);
  ctx.moveTo(92, 101);
  ctx.lineTo(114, 101);
  ctx.stroke();

  ctx.font = `800 28px ${sansFont}`;
  ctx.fillStyle = isPulse ? '#111827' : '#F4F4F5';
  ctx.fillText('HNFZ ANALYST™', 146, 76);

  ctx.font = `500 17px ${monoFont}`;
  ctx.fillStyle = isPulse ? '#4B5563' : '#A1A1AA';
  ctx.fillText('3-Agent Visual Intelligence', 146, 109);

  const modeBadgeText = isPulse ? 'RADAR · MARKET VIBE' : 'LAB · BEDAH DATA';
  ctx.font = `700 17px ${monoFont}`;
  const badgeW = ctx.measureText(modeBadgeText).width + 36;
  const badgeX = W - 76 - badgeW;
  fillStrokeRoundRect(
    ctx,
    badgeX,
    82,
    badgeW,
    40,
    20,
    isPulse ? '#D9F99D' : 'rgba(99, 102, 241, 0.22)',
    isPulse ? '#111827' : 'rgba(129, 140, 248, 0.5)',
    2
  );
  ctx.fillStyle = isPulse ? '#111827' : '#E0E7FF';
  ctx.fillText(modeBadgeText, badgeX + 18, 92);

  // 3. Topic & TL;DR Verdict Card (x = 76, y = 158, w = 928, h = 312)
  if (isPulse) {
    fillStrokeRoundRect(ctx, 82, 164, 928, 312, 24, '#111827', null, 0);
    fillStrokeRoundRect(ctx, 76, 158, 928, 312, 24, '#FFFFFF', '#111827', 2.5);
  } else {
    fillStrokeRoundRect(ctx, 76, 158, 928, 312, 24, '#181A20', 'rgba(255,255,255,0.12)', 1.5);
  }

  const statusPill = isPulse
    ? report.strategist?.marketStatusBadge || 'Pasar Aktif'
    : `${state.studio.dataset?.filename || 'dataset.csv'} · ${state.studio.dataset?.rows?.length || 0} baris`;
  ctx.font = `700 16px ${monoFont}`;
  const spW = Math.min(540, ctx.measureText(statusPill).width + 28);
  fillStrokeRoundRect(
    ctx,
    108,
    186,
    spW,
    34,
    10,
    isPulse ? '#E0F2FE' : 'rgba(99,102,241,0.16)',
    isPulse ? '#111827' : 'rgba(129,140,248,0.35)',
    1.5
  );
  drawFittedText(
    ctx,
    statusPill,
    122,
    194,
    spW - 28,
    16,
    13,
    '700',
    monoFont,
    isPulse ? '#2546F0' : '#C7D2FE'
  );

  const topicText = isPulse ? report.question : report.goal;
  ctx.font = `700 32px ${sansFont}`;
  ctx.fillStyle = isPulse ? '#111827' : '#FAFAFA';
  const topicLines = wrapCanvasLines(ctx, topicText, 864, 2);
  let cursorY = 236;
  topicLines.forEach((line) => {
    ctx.fillText(line, 108, cursorY);
    cursorY += 41;
  });

  const verdictText = isPulse
    ? report.strategist?.tldrVerdict || ''
    : report.strategist?.executiveSummary || '';
  ctx.font = `500 22px ${bodyFont}`;
  ctx.fillStyle = isPulse ? '#374151' : '#D4D4D8';
  const verdictLines = wrapCanvasLines(ctx, verdictText, 864, 3);
  cursorY += 8;
  verdictLines.forEach((line) => {
    if (cursorY <= 430) {
      ctx.fillText(line, 108, cursorY);
      cursorY += 31;
    }
  });

  // 4. 4-Meter Visual Scorecard (Radar) OR Health + Metrics Grid (Lab) (y = 500..872)
  ctx.font = `700 17px ${monoFont}`;
  ctx.fillStyle = isPulse ? '#4B5563' : '#A1A1AA';
  ctx.fillText(
    isPulse ? 'SKOR VISUAL PASAR (0–100)' : 'SKOR KESEHATAN DATA & INDIKATOR KUNCI',
    76,
    500
  );

  const meterItems = isPulse
    ? [
        {
          label: 'Momentum Tren',
          score: report.strategist?.scorecard?.momentum?.score ?? 80,
          tag: report.strategist?.scorecard?.momentum?.status || 'Kuat',
          color: '#2546F0',
        },
        {
          label: 'Tingkat Persaingan',
          score: report.strategist?.scorecard?.competition?.score ?? 65,
          tag: report.strategist?.scorecard?.competition?.status || 'Moderat',
          color: '#F43F5E',
        },
        {
          label: 'Potensi Margin',
          score: report.strategist?.scorecard?.margin?.score ?? 74,
          tag: report.strategist?.scorecard?.margin?.status || 'Sehat',
          color: '#0D9488',
        },
        {
          label: 'Ketahanan Tren',
          score: report.strategist?.scorecard?.longevity?.score ?? 76,
          tag: report.strategist?.scorecard?.longevity?.status || 'Stabil',
          color: '#2546F0',
        },
      ]
    : [
        {
          label: 'Skor Kesehatan Data',
          score: report.architect?.healthScore ?? 92,
          tag: ' Kualitas Skema',
          color: '#6366F1',
        },
        ...(report.strategist?.insights || []).slice(0, 3).map((ins, i) => ({
          label: ins.title || `Temuan ${i + 1}`,
          score: ins.impact === 'High' ? 88 : 68,
          tag: ins.impact === 'High' ? 'Dampak Tinggi' : 'Dampak Sedang',
          color: i === 0 ? '#2DD4BF' : i === 1 ? '#6366F1' : '#FBBF24',
        })),
      ].slice(0, 4);

  meterItems.forEach((m, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cardX = 76 + col * 476;
    const cardY = 536 + row * 164;
    const cardW = 452;
    const cardH = 142;
    const safeScore = Math.max(0, Math.min(100, Math.round(Number(m.score) || 72)));

    fillStrokeRoundRect(
      ctx,
      cardX,
      cardY,
      cardW,
      cardH,
      18,
      isPulse ? '#FFFFFF' : '#181A20',
      isPulse ? '#111827' : 'rgba(255,255,255,0.11)',
      isPulse ? 2 : 1.5
    );

    drawFittedText(
      ctx,
      m.label,
      cardX + 22,
      cardY + 20,
      290,
      20,
      16,
      '700',
      bodyFont,
      isPulse ? '#111827' : '#F4F4F5'
    );

    const scoreBadge = `${safeScore}/100`;
    ctx.font = `700 18px ${monoFont}`;
    const sbW = ctx.measureText(scoreBadge).width + 20;
    fillStrokeRoundRect(
      ctx,
      cardX + cardW - 22 - sbW,
      cardY + 16,
      sbW,
      30,
      8,
      isPulse ? '#D9F99D' : 'rgba(99,102,241,0.2)',
      isPulse ? '#111827' : 'rgba(129,140,248,0.4)',
      1.5
    );
    ctx.fillStyle = isPulse ? '#111827' : '#E0E7FF';
    ctx.fillText(scoreBadge, cardX + cardW - 12 - sbW, cardY + 22);

    // Meter Track & Fill
    const trackX = cardX + 22;
    const trackY = cardY + 66;
    const trackW = cardW - 44;
    fillStrokeRoundRect(
      ctx,
      trackX,
      trackY,
      trackW,
      14,
      7,
      isPulse ? '#E2E8F0' : 'rgba(255,255,255,0.08)',
      isPulse ? '#111827' : null,
      1.2
    );
    const fillW = Math.max(14, Math.round((trackW * safeScore) / 100));
    fillStrokeRoundRect(ctx, trackX, trackY, fillW, 14, 7, m.color, null, 0);

    drawFittedText(
      ctx,
      `Status: ${String(m.tag).trim()}`,
      cardX + 22,
      cardY + 96,
      cardW - 44,
      16,
      14,
      '600',
      monoFont,
      isPulse ? '#4B5563' : '#A1A1AA'
    );
  });

  // 5. 2 Highlight KPI Cards (y = 890..1190)
  const rawKpis = isPulse
    ? report.strategist?.heroStats || []
    : report.strategist?.keyMetrics || [];
  const topTwoKpis = rawKpis.slice(0, 2);

  topTwoKpis.forEach((kpi, idx) => {
    const cardX = 76 + idx * 476;
    const cardY = 890;
    const cardW = 452;
    const cardH = 294;

    if (isPulse) {
      fillStrokeRoundRect(ctx, cardX + 5, cardY + 5, cardW, cardH, 22, '#111827', null, 0);
      fillStrokeRoundRect(
        ctx,
        cardX,
        cardY,
        cardW,
        cardH,
        22,
        idx === 0 ? '#D9F99D' : '#E0F2FE',
        '#111827',
        2.2
      );
    } else {
      fillStrokeRoundRect(
        ctx,
        cardX,
        cardY,
        cardW,
        cardH,
        22,
        '#181A20',
        'rgba(255,255,255,0.12)',
        1.5
      );
    }

    drawFittedText(
      ctx,
      kpi.label || `Metrik ${idx + 1}`,
      cardX + 26,
      cardY + 26,
      cardW - 52,
      20,
      16,
      '700',
      bodyFont,
      isPulse ? '#111827' : '#A1A1AA'
    );

    const nextMeaningY = drawAutoFitKpiValue(
      ctx,
      kpi.value || '—',
      cardX + 26,
      cardY + 68,
      cardW - 52,
      monoFont,
      isPulse ? '#111827' : '#FAFAFA'
    );

    const meaning =
      kpi.artinya ||
      (isPulse
        ? 'Indikator utama pergerakan segmen pasar saat ini.'
        : 'Metrik kuantitatif kunci dari hasil audit dataset.');
    ctx.font = `500 20px ${bodyFont}`;
    ctx.fillStyle = isPulse ? '#1F2937' : '#D4D4D8';
    const meaningLines = wrapCanvasLines(ctx, `Artinya: ${meaning}`, cardW - 52, 4);
    let mY = Math.max(cardY + 144, nextMeaningY);
    meaningLines.forEach((line) => {
      if (mY <= cardY + 252) {
        ctx.fillText(line, cardX + 26, mY);
        mY += 29;
      }
    });
  });

  // 6. Clean Footer Watermark Attribution (y = 1220..1292)
  ctx.strokeStyle = isPulse ? 'rgba(17,24,39,0.2)' : 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(76, 1220);
  ctx.lineTo(W - 76, 1220);
  ctx.stroke();

  const dateLabel = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  ctx.font = `500 17px ${bodyFont}`;
  ctx.fillStyle = isPulse ? '#4B5563' : '#A1A1AA';
  ctx.fillText(`3 Agen AI · ${dateLabel}`, 76, 1246);

  const wm = 'Hnfz Analyst™ · hnfzanalyst.github.io · © 2026 T. Hanif A.';
  let wmFontSize = 15;
  ctx.font = `700 ${wmFontSize}px ${monoFont}`;
  while (wmFontSize > 12 && ctx.measureText(wm).width + 32 > 640) {
    wmFontSize -= 1;
    ctx.font = `700 ${wmFontSize}px ${monoFont}`;
  }
  const wmW = Math.min(650, ctx.measureText(wm).width + 30);
  const wmX = W - 76 - wmW;
  fillStrokeRoundRect(
    ctx,
    wmX,
    1236,
    wmW,
    38,
    10,
    isPulse ? '#111827' : 'rgba(255,255,255,0.08)',
    null,
    0
  );
  drawFittedText(
    ctx,
    wm,
    wmX + 15,
    1246,
    wmW - 30,
    wmFontSize,
    12,
    '700',
    monoFont,
    isPulse ? '#D9F99D' : '#F4F4F5'
  );

  return canvas;
}

const AUTO_SHARE_CAPTION =
  'Baru Selesai Analisis Bersama Hnfz Analyst! Gokil banget data nya!';

let showcaseSavedResetTimer = null;

function resetShowcasePngButtons() {
  if (showcaseSavedResetTimer !== null) {
    clearTimeout(showcaseSavedResetTimer);
    showcaseSavedResetTimer = null;
  }
  if (dom.btnRadarShowcasePng) {
    dom.btnRadarShowcasePng.classList.remove('is-saved');
  }
  if (dom.radarShowcasePngLabel) {
    dom.radarShowcasePngLabel.textContent = 'Share Yuk!';
  }
  if (dom.btnLabShowcasePng) {
    dom.btnLabShowcasePng.classList.remove('is-saved');
  }
  if (dom.labShowcasePngLabel) {
    dom.labShowcasePngLabel.textContent = 'Share Yuk!';
  }
}

function flashShowcasePngSavedState(isPulse, statusLabel = '✓ Berhasil Di-share!') {
  resetShowcasePngButtons();
  const btnEl = isPulse ? dom.btnRadarShowcasePng : dom.btnLabShowcasePng;
  const labelEl = isPulse ? dom.radarShowcasePngLabel : dom.labShowcasePngLabel;
  if (btnEl) btnEl.classList.add('is-saved');
  if (labelEl) labelEl.textContent = statusLabel;
  showcaseSavedResetTimer = window.setTimeout(() => {
    showcaseSavedResetTimer = null;
    resetShowcasePngButtons();
  }, 2200);
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => resolve(blob || null), 'image/png');
      return;
    }
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const parts = dataUrl.split(',');
      const bin = atob(parts[1] || '');
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      resolve(new Blob([bytes], { type: 'image/png' }));
    } catch {
      resolve(null);
    }
  });
}

async function copyShareCaptionSilently(caption) {
  try {
    await navigator.clipboard.writeText(caption);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = caption;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      return true;
    } catch {
      return false;
    }
  }
}

async function handleExportCardPng() {
  const isPulse = state.appMode === 'pulse';
  const report = isPulse ? state.pulse.lastReport : state.studio.lastReport;
  if (!report) {
    showToast('Jalankan analisis terlebih dahulu sebelum share kartu.');
    return;
  }

  try {
    const canvas = renderShareableCardCanvas();
    if (!canvas) {
      resetShowcasePngButtons();
      showToast('Gagal menyiapkan kartu ringkasan.');
      return;
    }

    const slugSource = isPulse
      ? report.question?.slice(0, 28) || 'radar'
      : state.studio.dataset?.filename?.replace(/\.csv$/i, '') || 'lab';
    const slug = slugSource
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase();
    const filename = `${isPulse ? 'hnfz-radar-card' : 'hnfz-lab-card'}-${slug || 'summary'}.png`;

    const blob = await canvasToPngBlob(canvas);

    // 1. Native Web Share API with PNG image + auto-generated caption (e.g., WhatsApp on mobile)
    if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const pngFile = new File([blob], filename, { type: 'image/png' });
        const canShareFiles =
          typeof navigator.canShare === 'function' && navigator.canShare({ files: [pngFile] });

        if (canShareFiles) {
          await navigator.share({
            title: 'Hnfz Analyst',
            text: AUTO_SHARE_CAPTION,
            files: [pngFile],
          });
          flashShowcasePngSavedState(isPulse, '✓ Berhasil Di-share!');
          showToast('Kartu & pesan berhasil dibagikan!');
          return;
        }
      } catch (shareErr) {
        if (shareErr?.name === 'AbortError') {
          return;
        }
        // Fall through cleanly to desktop download + auto-copy caption
      }
    }

    // 2. Smart Desktop Fallback: download PNG + auto-copy caption so user can paste straight into WA
    const href = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (blob) setTimeout(() => URL.revokeObjectURL(href), 500);

    const copied = await copyShareCaptionSilently(AUTO_SHARE_CAPTION);
    flashShowcasePngSavedState(isPulse, '✓ Siap Di-share!');
    showToast(
      copied
        ? 'Kartu diunduh & pesan WA tersalin — tinggal kirim & tempel!'
        : `Kartu disimpan (${filename})`
    );
  } catch (err) {
    console.error('Share card error:', err);
    resetShowcasePngButtons();
    showToast('Gagal menyiapkan kartu untuk dibagikan.');
  }
}

async function handleLaunchStudioPipeline(overrideRun = null) {
  if (window.__HNFZ_UNAUTHORIZED_HOST__) return;
  const hasOverride =
    overrideRun &&
    typeof overrideRun === 'object' &&
    !(overrideRun instanceof Event) &&
    overrideRun.dataset;

  let datasetToRun = hasOverride ? overrideRun.dataset : state.studio.dataset;
  let goalToRun = hasOverride
    ? String(overrideRun.goal || DEFAULT_LAB_GOAL).trim() || DEFAULT_LAB_GOAL
    : dom.businessGoalInput.value.trim() || DEFAULT_LAB_GOAL;

  if (!hasOverride) {
    const rawInputVal = dom.labRawDataInput?.value.trim() || '';

    // Sync manual textarea edits if user pasted/edited text directly
    if (rawInputVal && (!datasetToRun || datasetToRun.sourceRawText !== rawInputVal)) {
      const fallbackName = datasetToRun?.isSample ? datasetToRun.filename : 'data_lab.csv';
      const parsedManual = parseFlexibleLabInput(rawInputVal, fallbackName);
      if (!parsedManual) {
        showToast('Format data belum terbaca. Upload file .csv atau tempel tabel/catatan riset.');
        dom.labRawDataInput?.focus();
        return;
      }
      const stillMatchesSample =
        datasetToRun?.isSample && datasetToRun.sourceRawText === rawInputVal;
      datasetToRun = {
        ...parsedManual,
        isSample: Boolean(stillMatchesSample),
        sampleId: stillMatchesSample ? datasetToRun.sampleId : null,
        sampleName: stillMatchesSample ? datasetToRun.sampleName : null,
        sourceRawText: rawInputVal,
      };
      state.studio.dataset = datasetToRun;
      renderComposerDatasetChip();
      renderRawDataPreview();
      renderDataAuditTable(parsedManual.profile, [], null);
    }
  } else {
    state.studio.dataset = datasetToRun;
  }

  if (!datasetToRun) {
    showToast('Upload file .csv, tempel data mentah, atau klik salah satu data contoh.');
    dom.labRawDataInput?.focus();
    return;
  }

  abortActivePipeline();
  destroyStudioCharts();
  const controller = new AbortController();
  activeAbortController = controller;
  const runToken = ++activeRunToken;
  const isStale = () => controller.signal.aborted || runToken !== activeRunToken;

  state.studio.lastRun = {
    dataset: datasetToRun,
    goal: goalToRun,
  };

  state.studio.isRunning = true;
  state.studio.lastReport = null;
  syncNavbarButtons();
  dom.btnLaunchPipeline.disabled = true;
  dom.btnRerunPipeline.disabled = false;
  dom.launchBtnText.textContent = 'Menganalisis...';

  resetStepperAndLogs();
  showResultsView(goalToRun);
  setPipelineBadge('BERJALAN', 'running');
  lockAnalysisScroll();
  startAgentCursor('studio');

  try {
    const result = await runMultiAgentPipeline(
      {
        dataset: datasetToRun,
        goal: goalToRun,
        apiKey: state.apiKey,
        provider: state.provider,
        customBaseUrl: state.customBaseUrl,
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
      goal: goalToRun,
      routingMode: getRouteBadgeText(),
      modelName: state.modelName,
      completedAt: new Date().toISOString(),
    };
    state.studio.stepperCompleted = true;
    state.studio.stepperDetailsExpanded = false;
    syncStudioStepperCollapseUi();
    stopAgentCursor();
    dom.labShareShowcase?.classList.remove('hidden');
    syncNavbarButtons();
    setPipelineBadge('SELESAI', 'done');
    scheduleReadingProgressSync();
  } catch (err) {
    if (err?.name === 'AbortError' || isStale()) return;
    stopAgentCursor();
    dom.labShareShowcase?.classList.add('hidden');
    hideFloatingNextBtn();
    console.error('Lab pipeline error:', err);
    setPipelineBadge('GANGGUAN', 'error');
    showStudioErrorBanner(err);
  } finally {
    if (runToken === activeRunToken) {
      stopAgentCursor();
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

  dom.appModePulse?.addEventListener('click', () => setAppMode('pulse'));
  dom.appModeStudio?.addEventListener('click', () => setAppMode('studio'));

  document.addEventListener('pointerdown', (e) => {
    if (e.target instanceof Element && e.target.closest('canvas, .chart-custom-legend')) {
      return;
    }
    Object.values(chartInstances).forEach((chart) => {
      if (!chart) return;
      const active = chart.getActiveElements?.() || [];
      const tipActive = chart.tooltip?.getActiveElements?.() || [];
      if (active.length > 0 || tipActive.length > 0) {
        chart.setActiveElements([]);
        chart.tooltip?.setActiveElements?.([], { x: 0, y: 0 });
        chart.update('none');
      }
    });
  });

  // Live Telemetry Status Pill & Popover
  dom.connectionStatusPill?.addEventListener('click', (e) => {
    e.stopPropagation();
    setStatusPopoverOpen(!state.telemetry.popoverOpen);
  });

  dom.btnPopoverOpenSettings?.addEventListener('click', () => {
    setStatusPopoverOpen(false);
    openSettingsModal();
  });

  document.addEventListener('click', (e) => {
    if (!state.telemetry.popoverOpen) return;
    const clickedInsidePopover = dom.liveStatusPopover?.contains(e.target);
    const clickedPill = dom.connectionStatusPill?.contains(e.target);
    if (!clickedInsidePopover && !clickedPill) {
      setStatusPopoverOpen(false);
    }
  });

  window.addEventListener('online', () => {
    state.telemetry.isOffline = false;
    syncTelemetryUi();
    runProxyHealthCheck();
  });
  window.addEventListener('offline', () => {
    state.telemetry.isOffline = true;
    syncTelemetryUi();
  });

  // Share Showcase Cards & Contextual Floating CTA Pill
  dom.btnRadarShowcasePng?.addEventListener('click', () => handleExportCardPng());
  dom.btnLabShowcasePng?.addEventListener('click', () => handleExportCardPng());
  dom.btnRadarShowcaseNext?.addEventListener('click', () => resetToNewQuery('pulse'));
  dom.btnLabShowcaseNext?.addEventListener('click', () => resetToNewQuery('studio'));
  dom.floatingNextBtn?.addEventListener('click', () => resetToNewQuery(state.appMode));

  // Sticky Quick-Jump Tabs (Sumber tab opens collapsed accordion FIRST before smooth scrolling)
  dom.resultsQuickTabs?.addEventListener('click', (e) => {
    if (isAnalysisScrollLocked) return;
    const btn = e.target.closest('.quick-jump-btn');
    if (!btn) return;
    const targetId = btn.dataset.jumpTarget;
    const targetEl = targetId ? document.getElementById(targetId) : null;
    if (!targetEl || targetEl.classList.contains('hidden')) return;

    if (targetId === 'pulse-section-sources') {
      setPulseSourcesOpen(true);
    } else if (targetId === 'section-sources') {
      setStudioSourcesOpen(true);
    }

    btn.parentElement?.querySelectorAll('.quick-jump-btn').forEach((b) => {
      b.classList.toggle('is-active', b === btn);
    });
    manualQuickTabTargetId = targetId;
    manualQuickTabLockUntil = performance.now() + 720;
    if (manualQuickTabUnlockTimer !== null) {
      clearTimeout(manualQuickTabUnlockTimer);
    }
    manualQuickTabUnlockTimer = window.setTimeout(() => {
      manualQuickTabUnlockTimer = null;
      scheduleReadingProgressSync();
    }, 740);
    syncQuickTabGlider(btn.parentElement, { scrollIntoStrip: true });
    requestAnimationFrame(() => {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // Mapped Sources Accordions
  dom.btnPulseSourcesToggle?.addEventListener('click', () => {
    setPulseSourcesOpen(!state.pulse.sourcesOpen);
  });
  dom.btnStudioSourcesToggle?.addEventListener('click', () => {
    setStudioSourcesOpen(!state.studio.sourcesOpen);
  });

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
    if (e.key === 'Escape') {
      if (state.telemetry.popoverOpen) {
        setStatusPopoverOpen(false);
      }
      if (dom.settingsModal && !dom.settingsModal.classList.contains('hidden')) {
        closeSettingsModal();
      }
    }
  });

  dom.btnToggleKeyVisibility?.addEventListener('click', () => {
    const isPassword = dom.inputApiKey.type === 'password';
    dom.inputApiKey.type = isPassword ? 'text' : 'password';
    dom.btnToggleKeyVisibility.textContent = isPassword ? 'Sembunyikan' : 'Lihat';
  });

  dom.settingsProviderPills?.addEventListener('click', (e) => {
    const pill = e.target.closest('.provider-pill-btn');
    if (!pill || !pill.dataset.provider) return;
    const nextProvider = pill.dataset.provider;
    if (!BYOK_PROVIDERS[nextProvider]) return;
    state.draftProvider = nextProvider;
    syncSettingsModalDraftUi({ forceProviderDefaultModel: true });
  });

  dom.inputApiKey?.addEventListener('input', () => {
    syncSettingsModalDraftUi();
  });

  dom.inputModelName?.addEventListener('input', () => {
    const draftKey = dom.inputApiKey?.value.trim() || '';
    const detectedId = detectProviderFromApiKey(draftKey);
    const chosenProvider = BYOK_PROVIDERS[state.draftProvider] ? state.draftProvider : 'auto';
    const effId = chosenProvider !== 'auto' ? chosenProvider : detectedId || 'gemini';
    const provSpec = BYOK_PROVIDERS[effId] || BYOK_PROVIDERS.gemini;
    const chipList =
      !draftKey && chosenProvider === 'auto'
        ? [DEFAULT_MODEL, 'gemini-flash-lite-latest', 'gemini-2.5-flash']
        : provSpec.models;
    renderSettingsModelChips(chipList, dom.inputModelName.value);
  });

  dom.settingsModelChips?.addEventListener('click', (e) => {
    const btn = e.target.closest('.model-preset-btn');
    if (!btn || !dom.inputModelName) return;
    dom.inputModelName.value = btn.dataset.modelPreset || DEFAULT_MODEL;
    dom.settingsModelChips.querySelectorAll('.model-preset-btn').forEach((b) => {
      b.classList.toggle('is-active', b === btn);
    });
  });

  dom.settingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const nextKey = dom.inputApiKey.value.trim();
    const nextProvider = BYOK_PROVIDERS[state.draftProvider] ? state.draftProvider : 'auto';
    const nextCustomUrl = dom.inputCustomBaseUrl?.value.trim() || '';

    if (nextKey && nextProvider === 'custom' && !normalizeCustomEndpointUrl(nextCustomUrl)) {
      showToast('Masukkan Base URL yang valid (diawali https:// atau http://).');
      dom.inputCustomBaseUrl?.focus();
      return;
    }

    state.apiKey = nextKey;
    state.provider = nextKey ? nextProvider : 'auto';
    state.draftProvider = state.provider;
    state.customBaseUrl = nextCustomUrl;
    state.modelName = resolveActiveModel(dom.inputModelName.value, state.provider, state.apiKey);

    try {
      if (state.apiKey) {
        localStorage.setItem(STORAGE_KEYS.API_KEY, state.apiKey);
      } else {
        localStorage.removeItem(STORAGE_KEYS.API_KEY);
      }
      localStorage.setItem(STORAGE_KEYS.PROVIDER, state.provider);
      if (state.customBaseUrl) {
        localStorage.setItem(STORAGE_KEYS.CUSTOM_BASE_URL, state.customBaseUrl);
      } else {
        localStorage.removeItem(STORAGE_KEYS.CUSTOM_BASE_URL);
      }
      localStorage.setItem(STORAGE_KEYS.MODEL_NAME, state.modelName);
    } catch {
      // Ignore storage quota / private browsing errors safely
    }

    syncSettingsUi();
    closeSettingsModal();
    const provMeta = getActiveByokProviderMeta();
    const summaryLabel = provMeta
      ? `Live · BYOK (${provMeta.shortLabel} · ${state.modelName})`
      : `Live · Free (${state.modelName})`;
    showToast(`Pengaturan disimpan: ${summaryLabel}`);
  });

  dom.btnClearSettings.addEventListener('click', () => {
    state.apiKey = '';
    state.provider = 'auto';
    state.draftProvider = 'auto';
    state.customBaseUrl = '';
    state.modelName = DEFAULT_MODEL;
    try {
      localStorage.removeItem(STORAGE_KEYS.API_KEY);
      localStorage.removeItem(STORAGE_KEYS.PROVIDER);
      localStorage.removeItem(STORAGE_KEYS.CUSTOM_BASE_URL);
      localStorage.setItem(STORAGE_KEYS.MODEL_NAME, DEFAULT_MODEL);
    } catch {
      // Ignore storage errors safely
    }
    syncSettingsUi();
    showToast('Kembali memakai Server Gratis (Live · Free)');
  });

  // Pulse (Radar) Events
  dom.btnPulseLaunch?.addEventListener('click', () => handlePulseLaunch());
  dom.btnPulseRerun?.addEventListener('click', () => resetToNewQuery('pulse'));
  dom.btnPulseBack?.addEventListener('click', () => showPulseEntryView());

  dom.pulseQuestionInput.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handlePulseLaunch();
    }
  });

  dom.radarCategoryPills?.addEventListener('click', (e) => {
    const pill = e.target.closest('.radar-cat-pill');
    if (!pill || !pill.dataset.radarCat) return;
    selectRadarCategory(pill.dataset.radarCat);
  });

  dom.radarTopicsGrid?.addEventListener('click', (e) => {
    const chip = e.target.closest('.pulse-prompt-chip');
    if (!chip) return;
    const promptText = chip.dataset.pulsePrompt || '';
    if (promptText) handlePulseLaunch(promptText);
  });

  dom.pulseStepperCollapsed?.addEventListener('click', () => {
    state.pulse.stepperDetailsExpanded = !state.pulse.stepperDetailsExpanded;
    syncPulseStepperCollapseUi();
  });

  dom.btnPulseLogs.addEventListener('click', () => setPulseLogsOpen(!state.pulse.logsOpen));

  document.querySelectorAll('.pulse-drawer-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      if (tab.dataset.pulseDrawerTab) switchPulseDrawerTab(tab.dataset.pulseDrawerTab);
    });
  });

  document.querySelectorAll('.pulse-copy-json').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.pulseCopy;
      const payload = id ? state.pulse.agentPayloads[id] : null;
      if (!payload) {
        showToast('Belum ada data JSON agen.');
        return;
      }
      copyText(JSON.stringify(payload, null, 2), 'JSON berhasil disalin');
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

  dom.btnLaunchPipeline?.addEventListener('click', () => handleLaunchStudioPipeline());
  dom.btnRerunPipeline?.addEventListener('click', () => resetToNewQuery('studio'));
  dom.btnStudioBack?.addEventListener('click', () => showEntryView());

  dom.studioStepperCollapsed?.addEventListener('click', () => {
    state.studio.stepperDetailsExpanded = !state.studio.stepperDetailsExpanded;
    syncStudioStepperCollapseUi();
  });

  dom.btnToggleLogs.addEventListener('click', () => setLogsOpen(!state.studio.logsOpen));

  document.querySelectorAll('.studio-drawer-tab').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      if (tabBtn.dataset.studioDrawerTab) switchStudioDrawerTab(tabBtn.dataset.studioDrawerTab);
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
  setStatusPopoverOpen(false);
  hideFloatingNextBtn();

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
    dom.radarShareShowcase?.classList.remove('hidden');
    triggerViewCrossfade(dom.pulseViewResults);
    observeReveals(dom.pulseViewResults);
    syncReadingProgress();
  } else if (state.appMode === 'studio' && state.studio.lastReport) {
    dom.viewEntry.classList.add('hidden');
    dom.viewResults.classList.remove('hidden');
    dom.labShareShowcase?.classList.remove('hidden');
    triggerViewCrossfade(dom.viewResults);
    observeReveals(dom.viewResults);
    syncReadingProgress();
  } else if (state.appMode === 'pulse') {
    showPulseEntryView({ syncHistory: false });
  } else {
    showEntryView({ syncHistory: false });
  }
}

function printConsoleOwnershipSignature() {
  try {
    console.log(
      '%c Hnfz Analyst™ %c © 2026 T. Hanif A. All Rights Reserved. · https://hnfzanalyst.github.io ',
      'background:#2546F0;color:#D9F99D;font-weight:800;padding:4px 8px;border-radius:6px 0 0 6px;font-family:monospace;',
      'background:#111827;color:#F8FAFC;font-weight:600;padding:4px 10px;border-radius:0 6px 6px 0;font-family:monospace;'
    );
  } catch {
    // No-op if console styling is restricted
  }
}

function renderSecurityGuardOverlay({ title, body, ctaLabel }) {
  if (document.getElementById('hnfz-security-overlay')) return;
  const overlay = document.createElement('div');
  overlay.id = 'hnfz-security-overlay';
  overlay.className = 'hnfz-guard-overlay';
  overlay.setAttribute('role', 'alertdialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="hnfz-guard-card space-y-4">
      <div class="inline-block px-3 py-1 rounded-full bg-[#D9F99D] text-[#111827] font-mono text-xs font-bold">
        Hnfz Analyst&trade; &middot; Official Notice
      </div>
      <h2 class="text-lg sm:text-xl font-bold text-white m-0">${escapeHtml(title)}</h2>
      <p class="text-xs sm:text-sm text-zinc-300 leading-relaxed m-0">${escapeHtml(body)}</p>
      <div class="pt-1">
        <a
          href="https://hnfzanalyst.github.io"
          target="_top"
          rel="noopener noreferrer"
          class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#2546F0] hover:bg-[#1D39C9] text-white text-xs sm:text-sm font-bold no-underline"
        >
          ${escapeHtml(ctaLabel)} &nearr;
        </a>
      </div>
      <p class="text-[11px] font-mono text-zinc-400 m-0">
        &copy; 2026 T. Hanif A. All Rights Reserved.
      </p>
    </div>
  `;
  document.body.appendChild(overlay);
}

function enforceRuntimeSecurityGuards() {
  const host = String(window.location?.hostname || '').toLowerCase().trim();
  const isLocalDev = host === 'localhost' || host === '127.0.0.1';

  if (!ALLOWED_HOSTNAMES.has(host)) {
    window.__HNFZ_UNAUTHORIZED_HOST__ = true;
    renderSecurityGuardOverlay({
      title: 'Salinan Tidak Resmi Terdeteksi',
      body: 'Hnfz Analyst™ adalah karya resmi T. Hanif A. Silakan akses langsung melalui situs resmi di hnfzanalyst.github.io.',
      ctaLabel: 'Buka Situs Resmi Hnfz Analyst™',
    });
    return false;
  }

  // Production-only Anti-Iframe Guard (never blocks localhost / 127.0.0.1 preview)
  if (!isLocalDev) {
    let isFramed = false;
    try {
      isFramed = window.self !== window.top;
    } catch {
      isFramed = true;
    }

    if (isFramed) {
      try {
        window.top.location = window.self.location.href;
      } catch {
        // Fallback overlay if parent iframe is sandboxed
      }
      renderSecurityGuardOverlay({
        title: 'Buka Langsung di Tab Penuh',
        body: 'Demi keamanan API Key & kualitas tampilan, Hnfz Analyst™ tidak dapat dijalankan di dalam iframe pihak ketiga.',
        ctaLabel: 'Buka Hnfz Analyst™ Secara Langsung',
      });
    }
  }

  return true;
}

function init() {
  printConsoleOwnershipSignature();
  if (!enforceRuntimeSecurityGuards()) {
    return;
  }
  cacheDom();
  initScrollRevealObserver();
  loadSettings();
  window.history.replaceState({ appMode: 'pulse', view: 'entry' }, '');
  window.addEventListener('popstate', handlePopState);
  window.addEventListener('scroll', scheduleReadingProgressSync, { passive: true });
  window.addEventListener(
    'resize',
    () => {
      if (state.telemetry.popoverOpen) positionStatusPopover();
      syncNavModeGlider();
      scheduleReadingProgressSync();
    },
    { passive: true }
  );
  selectRadarCategory('ide-bisnis', { initialRender: true });
  setAppMode('pulse', { fromPopState: true, initialLoad: true });
  requestAnimationFrame(() => syncNavModeGlider());
  resetLabInputs({ silent: true });
  bindEvents();
  refreshIcons();
  runProxyHealthCheck();
  setTimeout(() => {
    document.body.classList.remove('is-initial-load');
  }, 2100);
}

document.addEventListener('DOMContentLoaded', init);
