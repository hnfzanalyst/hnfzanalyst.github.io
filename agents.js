/*!
 * Hnfz Analyst™ — Copyright (c) 2026 T. Hanif A. All Rights Reserved.
 * Unauthorized copying, cloning, or redistribution is strictly prohibited.
 * Official site: https://hnfzanalyst.github.io
 */

export const DEFAULT_PROXY_URL = 'https://hnfz-analyst-proxy.tsaqib2007.workers.dev';
export const DEFAULT_MODEL = 'gemini-3-flash-preview';

const MODEL_STORAGE_KEY = 'adma_gemini_model';
const DEPRECATED_MODEL_PATTERN = /^gemini-(?:1\.0|1\.5|2\.0)(?:-|$)/i;

export const BYOK_PROVIDERS = Object.freeze({
  auto: {
    id: 'auto',
    label: 'Auto-Detect',
    shortLabel: 'Auto',
    defaultModel: 'gemini-flash-lite-latest',
    models: ['gemini-flash-lite-latest', 'gemini-2.5-flash'],
    keyUrl: 'https://aistudio.google.com/apikey',
    keyLinkLabel: 'Dapatkan key gratis (Gemini) ↗',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    shortLabel: 'Gemini',
    defaultModel: 'gemini-flash-lite-latest',
    models: ['gemini-flash-lite-latest', 'gemini-2.5-flash'],
    keyUrl: 'https://aistudio.google.com/apikey',
    keyLinkLabel: 'aistudio.google.com ↗',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    shortLabel: 'OpenAI',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4.1-mini'],
    keyUrl: 'https://platform.openai.com/api-keys',
    keyLinkLabel: 'platform.openai.com ↗',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    shortLabel: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    defaultModel: 'google/gemini-2.5-flash',
    models: ['google/gemini-2.5-flash', 'openai/gpt-4o-mini', 'anthropic/claude-3.5-haiku'],
    keyUrl: 'https://openrouter.ai/keys',
    keyLinkLabel: 'openrouter.ai/keys ↗',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    shortLabel: 'Claude',
    endpoint: 'https://api.anthropic.com/v1/messages',
    defaultModel: 'claude-3-5-haiku-latest',
    models: ['claude-3-5-haiku-latest', 'claude-sonnet-4-20250514'],
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyLinkLabel: 'console.anthropic.com ↗',
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    shortLabel: 'Groq',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    keyUrl: 'https://console.groq.com/keys',
    keyLinkLabel: 'console.groq.com ↗',
  },
  custom: {
    id: 'custom',
    label: 'Custom (OpenAI-Compatible)',
    shortLabel: 'Custom',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'mistral-small-latest'],
    keyUrl: 'https://platform.deepseek.com/api_keys',
    keyLinkLabel: 'platform.deepseek.com ↗',
  },
});

export function detectProviderFromApiKey(rawKey) {
  const key = String(rawKey || '').trim();
  if (!key) return null;
  if (/^sk-or-/i.test(key)) return 'openrouter';
  if (/^sk-ant-/i.test(key)) return 'anthropic';
  if (/^gsk_/i.test(key)) return 'groq';
  if (/^AIza/i.test(key)) return 'gemini';
  if (/^sk-/i.test(key)) return 'openai';
  return null;
}

export function normalizeCustomEndpointUrl(rawBaseUrl) {
  const trimmed = String(rawBaseUrl || '').trim();
  if (!/^https?:\/\/[^\s]+$/i.test(trimmed)) return '';
  const noTrailing = trimmed.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(noTrailing)) {
    return noTrailing;
  }
  return `${noTrailing}/chat/completions`;
}

export function isModelMatchingProvider(modelId, providerId) {
  const m = String(modelId || '').trim();
  if (!m) return false;
  if (providerId === 'gemini') return /^gemini-/i.test(m) && !DEPRECATED_MODEL_PATTERN.test(m);
  if (providerId === 'openai') return !/^gemini-|^claude-|^llama-/i.test(m) && !m.includes('/');
  if (providerId === 'openrouter') return m.includes('/');
  if (providerId === 'anthropic') return /^claude-/i.test(m);
  if (providerId === 'groq') return !/^gemini-|^gpt-|^claude-/i.test(m) && !m.includes('/');
  if (providerId === 'custom') return Boolean(m);
  return true;
}

export function resolveEffectiveProvider(providerChoice = 'auto', apiKey = '') {
  const cleanChoice = String(providerChoice || 'auto').toLowerCase().trim();
  if (cleanChoice !== 'auto' && BYOK_PROVIDERS[cleanChoice]) {
    return cleanChoice;
  }
  const detected = detectProviderFromApiKey(apiKey);
  return detected || 'gemini';
}

export function resolveActiveModel(modelId, providerChoice = 'auto', apiKey = '') {
  const trimmed = String(modelId || '').trim();
  const hasKey = String(apiKey || '').trim().length > 0;

  if (!hasKey) {
    if (!trimmed || DEPRECATED_MODEL_PATTERN.test(trimmed)) {
      return DEFAULT_MODEL;
    }
    // Keep non-deprecated Gemini models on Free Server; reset foreign provider model IDs safely
    if (!/^gemini-/i.test(trimmed)) {
      return DEFAULT_MODEL;
    }
    return trimmed;
  }

  const effProvider = resolveEffectiveProvider(providerChoice, apiKey);
  const provSpec = BYOK_PROVIDERS[effProvider] || BYOK_PROVIDERS.gemini;

  if (!trimmed) {
    return provSpec.defaultModel;
  }
  if (effProvider === 'gemini' && DEPRECATED_MODEL_PATTERN.test(trimmed)) {
    return provSpec.defaultModel;
  }
  // If user left the Free Server default Gemini model while pasting a non-Gemini key in Auto mode
  if (
    effProvider !== 'gemini' &&
    effProvider !== 'custom' &&
    !isModelMatchingProvider(trimmed, effProvider)
  ) {
    return provSpec.defaultModel;
  }
  return trimmed;
}

export function migrateStoredModelId() {
  try {
    const saved = localStorage.getItem(MODEL_STORAGE_KEY);
    if (!saved) return DEFAULT_MODEL;
    const trimmed = saved.trim();
    if (!trimmed || DEPRECATED_MODEL_PATTERN.test(trimmed)) {
      localStorage.setItem(MODEL_STORAGE_KEY, DEFAULT_MODEL);
      return DEFAULT_MODEL;
    }
    return trimmed;
  } catch {
    return DEFAULT_MODEL;
  }
}

export const AGENT_IDS = Object.freeze({
  ARCHITECT: 'agent-1',
  STRATEGIST: 'agent-2',
  VISUALIZER: 'agent-3',
});

export const PULSE_AGENT_IDS = Object.freeze({
  SCOUT: 'pulse-1',
  STRATEGIST: 'pulse-2',
  STORYTELLER: 'pulse-3',
});

export const AGENT_STATUS = Object.freeze({
  IDLE: 'IDLE',
  THINKING: 'THINKING',
  HANDING_OFF: 'HANDING OFF',
  DONE: 'DONE',
  ERROR: 'ERROR',
});

const SAMPLE_ROW_LIMIT = 15;

function inferColumnUnit(colName) {
  const c = String(colName || '').toLowerCase();
  if (/persen|pct|percent|rate|share|%/.test(c)) return '%';
  if (/miliar/.test(c)) return 'Rp M';
  if (/juta/.test(c)) return 'Rp jt';
  if (/ribu/.test(c) && !/tayangan/.test(c)) return 'Rp rb';
  if (/tayangan_ribu/.test(c)) return 'rb tayangan';
  if (/harga|omzet|biaya|pendapatan|laba|gaji|revenue|price|cost|spend/.test(c)) return 'Rp';
  if (/rasio|roas|kelipatan/.test(c)) return 'x lipat';
  if (/bintang|rating/.test(c)) return 'bintang';
  if (/hari/.test(c)) return 'hari';
  if (/skor|score|indeks|index/.test(c)) return 'skor';
  if (/unit|pesanan|jumlah|ulasan|klik|transaksi|order/.test(c)) return 'unit';
  return 'nilai';
}

function humanizeColumnLabel(colName) {
  return String(colName || 'Nilai')
    .replace(/_(?:persen|pct|juta|ribu|miliar)$/i, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim()
    .slice(0, 24);
}

/* =========================================================
   CSV Pre-Processor (Studio Mode)
   ========================================================= */
export function preprocessCsvData(rawCsv, filename = 'dataset.csv', fallbackDataset = null) {
  let headers = [];
  let rows = [];

  if (typeof rawCsv === 'string' && rawCsv.trim().length > 0 && window.Papa) {
    const parsed = window.Papa.parse(rawCsv.trim(), {
      header: true,
      dynamicTyping: true,
      skipEmptyLines: true,
    });
    headers = (parsed.meta?.fields || []).filter(Boolean);
    rows = Array.isArray(parsed.data) ? parsed.data : [];
  } else if (fallbackDataset) {
    headers = fallbackDataset.headers || [];
    rows = fallbackDataset.rows || [];
  }

  const totalRowCount = rows.length;
  const missingValueCounts = {};
  const numericStats = {};
  const numericColumns = [];
  const categoricalColumns = [];
  let dateColumn = null;

  for (const col of headers) {
    let missing = 0;
    let numCount = 0;
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    let dateLikeCount = 0;

    for (const row of rows) {
      const val = row[col];
      if (val === null || val === undefined || val === '' || Number.isNaN(val)) {
        missing += 1;
        continue;
      }

      if (typeof val === 'number' && Number.isFinite(val)) {
        numCount += 1;
        sum += val;
        if (val < min) min = val;
        if (val > max) max = val;
      } else if (typeof val === 'string' && /^\d{4}[-/]\d{2}([-/]\d{2})?/.test(val.trim())) {
        dateLikeCount += 1;
      }
    }

    missingValueCounts[col] = missing;
    const nonNull = totalRowCount - missing;

    if (nonNull > 0 && numCount === nonNull) {
      numericColumns.push(col);
      numericStats[col] = {
        min: Number(min.toFixed(2)),
        max: Number(max.toFixed(2)),
        avg: Number((sum / numCount).toFixed(2)),
      };
    } else if (
      !dateColumn &&
      nonNull > 0 &&
      (dateLikeCount / nonNull >= 0.7 || /date|month|time|period/i.test(col))
    ) {
      dateColumn = col;
    } else {
      categoricalColumns.push(col);
    }
  }

  const primaryMetric =
    numericColumns.find((c) => /revenue|volume|sales|gmv|amount|total/i.test(c)) ||
    numericColumns.find((c) => /price|spend|units/i.test(c)) ||
    numericColumns[0] ||
    null;

  const secondaryMetric =
    numericColumns.find(
      (c) => c !== primaryMetric && /return|demand|score|price|discount|spend|units|supply/i.test(c)
    ) ||
    numericColumns.find((c) => c !== primaryMetric) ||
    primaryMetric;

  const primaryDimension =
    categoricalColumns.find((c) => /category|marketplace|segment|product/i.test(c)) ||
    categoricalColumns.find((c) => /region|channel|tier/i.test(c)) ||
    categoricalColumns[0] ||
    dateColumn ||
    headers[0];

  const secondaryDimension =
    categoricalColumns.find(
      (c) => c !== primaryDimension && /region|channel|tier|marketplace|category/i.test(c)
    ) ||
    categoricalColumns.find((c) => c !== primaryDimension) ||
    primaryDimension;

  const rollupByDimension = (dimCol, metricCol, aggMode = 'sum') => {
    if (!dimCol || !metricCol) return [];
    const map = new Map();
    for (const row of rows) {
      const key = String(row[dimCol] ?? 'Unknown').trim() || 'Unknown';
      const val = Number(row[metricCol]);
      if (!Number.isFinite(val)) continue;
      const cur = map.get(key) || { sum: 0, count: 0 };
      cur.sum += val;
      cur.count += 1;
      map.set(key, cur);
    }
    return Array.from(map.entries())
      .map(([label, v]) => ({
        label,
        value: Number((aggMode === 'avg' ? v.sum / Math.max(v.count, 1) : v.sum).toFixed(2)),
        count: v.count,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
  };

  const dimensionRollup = rollupByDimension(primaryDimension, primaryMetric, 'sum');
  const secondaryAggMode = /persen|pct|rasio|bintang|rating|hari|skor/i.test(secondaryMetric || '')
    ? 'avg'
    : 'avg';
  const secondaryRollup = rollupByDimension(secondaryDimension, secondaryMetric, secondaryAggMode);

  const timeSeriesRollup = (() => {
    const timeCol = dateColumn || primaryDimension;
    if (!timeCol || !primaryMetric) return [];
    const isAvgMetric = /persen|pct|rasio|bintang|rating|hari|skor/i.test(primaryMetric);
    const map = new Map();
    for (const row of rows) {
      const key = String(row[timeCol] ?? '').trim();
      const val = Number(row[primaryMetric]);
      if (!key || !Number.isFinite(val)) continue;
      const cur = map.get(key) || { sum: 0, count: 0 };
      cur.sum += val;
      cur.count += 1;
      map.set(key, cur);
    }
    const entries = Array.from(map.entries()).map(([label, v]) => ({
      label,
      value: Number((isAvgMetric ? v.sum / Math.max(v.count, 1) : v.sum).toFixed(2)),
    }));
    if (dateColumn) {
      entries.sort((a, b) => a.label.localeCompare(b.label));
    }
    return entries.slice(0, 10);
  })();

  const chronologicalComparisonSeries = (() => {
    if (!dateColumn || timeSeriesRollup.length < 2) return null;
    const periods = timeSeriesRollup.map((d) => d.label);

    // Strategy 1: 2 real numeric columns sharing the exact same unit (e.g. omzet_juta vs biaya_iklan_juta, or beli_ulang_persen vs keluhan_kemasan_persen)
    for (let i = 0; i < numericColumns.length; i += 1) {
      for (let j = i + 1; j < numericColumns.length; j += 1) {
        const colA = numericColumns[i];
        const colB = numericColumns[j];
        const uA = inferColumnUnit(colA);
        const uB = inferColumnUnit(colB);
        if (uA === 'nilai' || uA !== uB) continue;
        const avgA = Math.abs(numericStats[colA]?.avg || 0);
        const avgB = Math.abs(numericStats[colB]?.avg || 0);
        if (avgA <= 0 || avgB <= 0) continue;
        const scaleRatio = Math.max(avgA, avgB) / Math.min(avgA, avgB);
        if (scaleRatio > 15) continue;

        const useAvg = uA === '%' || uA === 'bintang' || uA === 'x lipat' || uA === 'hari';
        const aggColByPeriod = (col) =>
          periods.map((p) => {
            let s = 0;
            let c = 0;
            for (const row of rows) {
              if (String(row[dateColumn] ?? '').trim() !== p) continue;
              const v = Number(row[col]);
              if (Number.isFinite(v)) {
                s += v;
                c += 1;
              }
            }
            if (!c) return null;
            return Number((useAvg ? s / c : s).toFixed(2));
          });

        return {
          unit: uA,
          labels: periods,
          datasets: [
            { label: humanizeColumnLabel(colA), data: aggColByPeriod(colA) },
            { label: humanizeColumnLabel(colB), data: aggColByPeriod(colB) },
          ],
        };
      }
    }

    // Strategy 2: Top 2 real segments in primaryDimension tracked over dateColumn
    if (primaryDimension && primaryDimension !== dateColumn && dimensionRollup.length >= 2 && primaryMetric) {
      const topTwo = dimensionRollup.slice(0, 2).map((d) => d.label);
      const unit = inferColumnUnit(primaryMetric);
      const useAvg = unit === '%' || unit === 'bintang' || unit === 'x lipat' || unit === 'hari';
      const buildSegSeries = (segName) =>
        periods.map((p) => {
          let s = 0;
          let c = 0;
          for (const row of rows) {
            if (String(row[dateColumn] ?? '').trim() !== p) continue;
            if (String(row[primaryDimension] ?? '').trim() !== segName) continue;
            const v = Number(row[primaryMetric]);
            if (Number.isFinite(v)) {
              s += v;
              c += 1;
            }
          }
          return c > 0 ? Number((useAvg ? s / c : s).toFixed(2)) : null;
        });
      const d1 = buildSegSeries(topTwo[0]);
      const d2 = buildSegSeries(topTwo[1]);
      const filled1 = d1.filter((v) => v !== null).length;
      const filled2 = d2.filter((v) => v !== null).length;
      if (filled1 >= Math.ceil(periods.length * 0.65) && filled2 >= Math.ceil(periods.length * 0.65)) {
        return {
          unit,
          labels: periods,
          datasets: [
            { label: topTwo[0].slice(0, 24), data: d1 },
            { label: topTwo[1].slice(0, 24), data: d2 },
          ],
        };
      }
    }

    // Strategy 3: Single real chronological series (UI deterministically computes Rata-rata Periode as Line 2)
    return {
      unit: inferColumnUnit(primaryMetric),
      labels: periods,
      datasets: [
        {
          label: humanizeColumnLabel(primaryMetric),
          data: timeSeriesRollup.map((d) => d.value),
        },
      ],
    };
  })();

  const detectedOutliers = [];
  for (const col of numericColumns) {
    const mean = numericStats[col].avg;
    let varianceSum = 0;
    let n = 0;
    for (const row of rows) {
      const v = row[col];
      if (typeof v === 'number' && Number.isFinite(v)) {
        varianceSum += (v - mean) ** 2;
        n += 1;
      }
    }
    const stdDev = n > 1 ? Math.sqrt(varianceSum / n) : 0;
    if (stdDev === 0) continue;

    for (let idx = 0; idx < rows.length; idx += 1) {
      const val = rows[idx][col];
      if (typeof val === 'number' && Number.isFinite(val)) {
        const z = (val - mean) / stdDev;
        if (Math.abs(z) >= 2.2 && detectedOutliers.length < 5) {
          detectedOutliers.push({
            rowNumber: idx + 1,
            column: col,
            value: val,
            mean,
            zScore: Number(z.toFixed(2)),
            context: primaryDimension ? `${rows[idx][primaryDimension]}` : `Row ${idx + 1}`,
          });
        }
      }
    }
  }

  const tableName =
    (filename || 'dataset')
      .replace(/\.csv$/i, '')
      .replace(/[^a-zA-Z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase() || 'market_data';

  const totalMissingValues = Object.values(missingValueCounts).reduce((a, b) => a + b, 0);

  return {
    filename,
    tableName,
    headers,
    totalRowCount,
    missingValueCounts,
    totalMissingValues,
    numericStats,
    numericColumns,
    categoricalColumns,
    dateColumn,
    primaryDimension,
    secondaryDimension,
    primaryMetric,
    secondaryMetric,
    dimensionRollup,
    secondaryRollup,
    timeSeriesRollup,
    chronologicalComparisonSeries,
    detectedOutliers,
    sampleRows: rows.slice(0, SAMPLE_ROW_LIMIT),
  };
}

function buildPromptDigest(preprocessed) {
  return {
    filename: preprocessed.filename,
    sqlTableName: preprocessed.tableName,
    totalRowCount: preprocessed.totalRowCount,
    columns: preprocessed.headers,
    missingValueCounts: preprocessed.missingValueCounts,
    numericStats: preprocessed.numericStats,
    detectedStatisticalOutliers: preprocessed.detectedOutliers,
    aggregatedTotalsByPrimarySegment: {
      dimension: preprocessed.primaryDimension,
      metric: preprocessed.primaryMetric,
      unit: inferColumnUnit(preprocessed.primaryMetric),
      values: preprocessed.dimensionRollup,
    },
    aggregatedAvgBySecondarySegment: {
      dimension: preprocessed.secondaryDimension,
      metric: preprocessed.secondaryMetric,
      unit: inferColumnUnit(preprocessed.secondaryMetric),
      values: preprocessed.secondaryRollup,
    },
    timeOrSequenceSeries: {
      dimension: preprocessed.dateColumn || null,
      metric: preprocessed.primaryMetric,
      unit: inferColumnUnit(preprocessed.primaryMetric),
      values: preprocessed.dateColumn ? preprocessed.timeSeriesRollup : [],
      realComparisonSeries: preprocessed.chronologicalComparisonSeries,
    },
  };
}

/* =========================================================
   Hybrid Routing Engine & Defensive JSON Parsing
   ========================================================= */

export function parseAgentJSON(rawText, agentLabel = 'Agent') {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error(`${agentLabel} returned an empty response.`);
  }

  let cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      cleaned = cleaned.slice(firstBrace, lastBrace + 1);
      try {
        return JSON.parse(cleaned);
      } catch (innerErr) {
        throw new Error(`${agentLabel} returned malformed JSON (${innerErr.message}).`);
      }
    }
    throw new Error(`${agentLabel} output could not be parsed as JSON.`);
  }
}

export const parseStrictJson = parseAgentJSON;

function extractErrorMessage(data, rawText, status) {
  if (typeof data?.error === 'string' && data.error.trim()) {
    return data.error.trim();
  }
  if (typeof data?.error?.message === 'string' && data.error.message.trim()) {
    return data.error.message.trim();
  }
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message.trim();
  }
  if (data?.error && typeof data.error === 'object') {
    const fallbackStr = data.error.status || data.error.code || JSON.stringify(data.error);
    return String(fallbackStr);
  }
  if (typeof rawText === 'string' && rawText.trim() && !rawText.trim().startsWith('<')) {
    return rawText.trim().slice(0, 220);
  }
  return `HTTP ${status}`;
}

function createApiError(message, { status = 0, usedProxy = false, isProxyOverload = false } = {}) {
  const err = new Error(message);
  err.status = status;
  err.usedProxy = usedProxy;
  err.isProxyOverload = isProxyOverload;
  return err;
}

const FALLBACK_MODELS = ['gemini-3-flash-preview', 'gemini-flash-lite-latest'];
let cachedWorkingFallbackModel = null;

function throwIfAborted(signal) {
  if (signal?.aborted) {
    throw new DOMException('Analysis aborted', 'AbortError');
  }
}

function extractGeminiPayloadParts(geminiPayload, fallbackPrompt = '') {
  let systemText = '';
  const sysInst = geminiPayload?.systemInstruction;
  if (typeof sysInst === 'string') {
    systemText = sysInst.trim();
  } else if (Array.isArray(sysInst?.parts)) {
    systemText = sysInst.parts
      .map((p) => p?.text || '')
      .join('\n')
      .trim();
  }

  const rawContents = Array.isArray(geminiPayload?.contents) ? geminiPayload.contents : [];
  const messages = rawContents
    .map((item) => {
      const role = item?.role === 'model' || item?.role === 'assistant' ? 'assistant' : 'user';
      const content = Array.isArray(item?.parts)
        ? item.parts
            .map((p) => p?.text || '')
            .join('\n')
            .trim()
        : String(item?.content || '').trim();
      return { role, content };
    })
    .filter((m) => m.content.length > 0);

  if (messages.length === 0 && fallbackPrompt) {
    messages.push({ role: 'user', content: String(fallbackPrompt).trim() });
  }

  const expectsJson =
    geminiPayload?.generationConfig?.responseMimeType === 'application/json';
  const temperature =
    typeof geminiPayload?.generationConfig?.temperature === 'number'
      ? geminiPayload.generationConfig.temperature
      : 0.3;

  return { systemText, messages, expectsJson, temperature };
}

async function sendJsonHttpRequest({ endpoint, headers, bodyObj, providerLabel, usingByok, signal }) {
  throwIfAborted(signal);
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyObj),
      signal,
    });
  } catch (networkErr) {
    if (networkErr?.name === 'AbortError' || signal?.aborted) {
      throw new DOMException('Analysis aborted', 'AbortError');
    }
    throw createApiError(
      usingByok
        ? `Gagal terhubung ke endpoint ${providerLabel} (${networkErr.message || 'koneksi gagal'}). Periksa koneksi atau Base URL di Settings.`
        : `Gagal terhubung ke server gratis (${networkErr.message || 'connection error'}).`,
      { status: 0, usedProxy: !usingByok, isProxyOverload: !usingByok }
    );
  }

  let rawBody = '';
  let data = null;
  try {
    rawBody = await response.text();
    throwIfAborted(signal);
    data = rawBody ? JSON.parse(rawBody) : null;
  } catch (parseErr) {
    if (parseErr?.name === 'AbortError' || signal?.aborted) {
      throw new DOMException('Analysis aborted', 'AbortError');
    }
    data = null;
  }

  return { response, rawBody, data };
}

function throwFormattedByokError({ response, data, rawBody, providerLabel, activeModel }) {
  const apiMsg = extractErrorMessage(data, rawBody, response.status);

  if (response.status === 400 && /api[_ -]?key|key not valid|invalid.*key/i.test(apiMsg)) {
    throw createApiError(
      `API Key ${providerLabel} tidak valid. Periksa kembali key kamu di Settings.`,
      { status: response.status, usedProxy: false }
    );
  }
  if (response.status === 401 || response.status === 403) {
    throw createApiError(
      `Otorisasi ${providerLabel} ditolak (${apiMsg}). Pastikan API Key aktif & punya saldo/kuota.`,
      { status: response.status, usedProxy: false }
    );
  }
  if (response.status === 404) {
    throw createApiError(
      `Model "${activeModel}" tidak ditemukan di ${providerLabel} (${apiMsg}). Cek Nama Model di Settings.`,
      { status: response.status, usedProxy: false }
    );
  }
  if (response.status === 429) {
    throw createApiError(
      `Batas kuota / rate limit ${providerLabel} tercapai (HTTP 429). Tunggu sebentar atau ganti model/key di Settings.`,
      { status: response.status, usedProxy: false }
    );
  }
  throw createApiError(`Error ${providerLabel} (${response.status}): ${apiMsg}`, {
    status: response.status,
    usedProxy: false,
  });
}

async function callGeminiDirect({ apiKey, requestedModel, geminiPayload, agentLabel, signal }) {
  const candidateModels = [
    requestedModel,
    ...FALLBACK_MODELS.filter((m) => m !== requestedModel),
  ];

  let response = null;
  let rawBody = '';
  let data = null;
  let activeModel = requestedModel;

  for (let i = 0; i < candidateModels.length; i += 1) {
    throwIfAborted(signal);
    activeModel = candidateModels[i];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      activeModel
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    ({ response, rawBody, data } = await sendJsonHttpRequest({
      endpoint,
      headers: { 'Content-Type': 'application/json' },
      bodyObj: geminiPayload,
      providerLabel: 'Google Gemini',
      usingByok: true,
      signal,
    }));

    if (response.ok) break;

    const errMsg = extractErrorMessage(data, rawBody, response.status);
    const isRetiredModel =
      response.status === 404 && /no longer available|not found for api version/i.test(errMsg);
    const isModelDemandSpike =
      response.status === 503 || response.status === 524 || /high demand|overloaded/i.test(errMsg);
    if (i < candidateModels.length - 1 && (isRetiredModel || isModelDemandSpike)) {
      continue;
    }
    break;
  }

  if (!response.ok) {
    throwFormattedByokError({
      response,
      data,
      rawBody,
      providerLabel: 'Google Gemini',
      activeModel,
    });
  }

  if (data?.error) {
    throw createApiError(extractErrorMessage(data, rawBody, response.status), {
      status: response.status,
      usedProxy: false,
    });
  }

  const parts = data?.candidates?.[0]?.content?.parts || [];
  const candidateText = parts
    .filter((part) => !part?.thought)
    .map((part) => part?.text || '')
    .join('')
    .trim();

  if (!candidateText) {
    const reason = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason;
    throw createApiError(
      `${agentLabel} menerima respons kosong dari Gemini${reason ? ` (${reason})` : ''}.`,
      { status: response.status, usedProxy: false }
    );
  }

  return parseAgentJSON(candidateText, agentLabel);
}

async function callOpenAICompatible({
  endpoint,
  apiKey,
  model,
  geminiPayload,
  fallbackPrompt,
  extraHeaders = {},
  providerLabel = 'OpenAI',
  agentLabel,
  signal,
}) {
  const { systemText, messages, expectsJson, temperature } = extractGeminiPayloadParts(
    geminiPayload,
    fallbackPrompt
  );

  const chatMessages = [];
  if (systemText || expectsJson) {
    const jsonGuard = expectsJson
      ? 'You must respond strictly with a single valid JSON object and no markdown prose outside JSON.'
      : '';
    chatMessages.push({
      role: 'system',
      content: [systemText, jsonGuard].filter(Boolean).join('\n'),
    });
  }
  chatMessages.push(...messages);

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
    ...extraHeaders,
  };

  const baseBody = {
    model,
    messages: chatMessages,
    temperature,
  };

  const firstBody = expectsJson
    ? { ...baseBody, response_format: { type: 'json_object' } }
    : baseBody;

  let { response, rawBody, data } = await sendJsonHttpRequest({
    endpoint,
    headers,
    bodyObj: firstBody,
    providerLabel,
    usingByok: true,
    signal,
  });

  // Automatic retry without response_format if the provider/model rejects json_object with HTTP 400
  if (!response.ok && response.status === 400 && expectsJson) {
    const errCheck = extractErrorMessage(data, rawBody, response.status);
    const isAuthKeyError = /api[_ -]?key|invalid.*key|unauthorized/i.test(errCheck);
    if (!isAuthKeyError) {
      ({ response, rawBody, data } = await sendJsonHttpRequest({
        endpoint,
        headers,
        bodyObj: baseBody,
        providerLabel,
        usingByok: true,
        signal,
      }));
    }
  }

  if (!response.ok) {
    throwFormattedByokError({
      response,
      data,
      rawBody,
      providerLabel,
      activeModel: model,
    });
  }

  if (data?.error) {
    throw createApiError(extractErrorMessage(data, rawBody, response.status), {
      status: response.status,
      usedProxy: false,
    });
  }

  const rawContent = data?.choices?.[0]?.message?.content;
  const completionText = Array.isArray(rawContent)
    ? rawContent
        .map((part) => (typeof part === 'string' ? part : part?.text || ''))
        .join('')
        .trim()
    : String(rawContent || '').trim();

  if (!completionText) {
    throw createApiError(`${agentLabel} menerima respons kosong dari ${providerLabel}.`, {
      status: response.status,
      usedProxy: false,
    });
  }

  return parseAgentJSON(completionText, agentLabel);
}

async function callAnthropicDirect({
  apiKey,
  model,
  geminiPayload,
  fallbackPrompt,
  agentLabel,
  signal,
}) {
  const { systemText, messages, expectsJson, temperature } = extractGeminiPayloadParts(
    geminiPayload,
    fallbackPrompt
  );

  const jsonReinforcement = expectsJson
    ? 'CRITICAL OUTPUT FORMAT: Respond ONLY with a single raw, valid JSON object. Do NOT wrap the JSON in ```json code fences and do NOT include any text before or after the JSON object.'
    : '';
  const combinedSystem = [systemText, jsonReinforcement].filter(Boolean).join('\n\n');

  const anthropicBody = {
    model,
    max_tokens: 4096,
    temperature,
    messages,
  };
  if (combinedSystem) {
    anthropicBody.system = combinedSystem;
  }

  const { response, rawBody, data } = await sendJsonHttpRequest({
    endpoint: BYOK_PROVIDERS.anthropic.endpoint,
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    bodyObj: anthropicBody,
    providerLabel: 'Anthropic Claude',
    usingByok: true,
    signal,
  });

  if (!response.ok) {
    throwFormattedByokError({
      response,
      data,
      rawBody,
      providerLabel: 'Anthropic Claude',
      activeModel: model,
    });
  }

  if (data?.error) {
    throw createApiError(extractErrorMessage(data, rawBody, response.status), {
      status: response.status,
      usedProxy: false,
    });
  }

  const contentBlocks = Array.isArray(data?.content) ? data.content : [];
  const completionText = contentBlocks
    .filter((block) => block?.type === 'text' || typeof block?.text === 'string')
    .map((block) => block.text || '')
    .join('')
    .trim();

  if (!completionText) {
    throw createApiError(`${agentLabel} menerima respons kosong dari Anthropic Claude.`, {
      status: response.status,
      usedProxy: false,
    });
  }

  return parseAgentJSON(completionText, agentLabel);
}

async function callGeminiHybrid({
  apiKey,
  provider = 'auto',
  customBaseUrl = '',
  modelName,
  agentLabel,
  prompt,
  systemInstruction = '',
  signal,
}) {
  throwIfAborted(signal);
  const trimmedKey = String(apiKey || '').trim();
  const usingByok = trimmedKey.length > 0;

  const geminiPayload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.3,
      responseMimeType: 'application/json',
    },
  };
  if (systemInstruction) {
    geminiPayload.systemInstruction = { parts: [{ text: String(systemInstruction) }] };
  }

  // PATH A: Universal Direct BYOK Adapter (Gemini, OpenAI, OpenRouter, Anthropic Claude, Groq, Custom)
  if (usingByok) {
    const effectiveProvider = resolveEffectiveProvider(provider, trimmedKey);
    const activeByokModel = resolveActiveModel(modelName, provider, trimmedKey);

    if (effectiveProvider === 'gemini') {
      return callGeminiDirect({
        apiKey: trimmedKey,
        requestedModel: activeByokModel,
        geminiPayload,
        agentLabel,
        signal,
      });
    }

    if (effectiveProvider === 'anthropic') {
      return callAnthropicDirect({
        apiKey: trimmedKey,
        model: activeByokModel,
        geminiPayload,
        fallbackPrompt: prompt,
        agentLabel,
        signal,
      });
    }

    if (effectiveProvider === 'custom') {
      const customEndpoint = normalizeCustomEndpointUrl(customBaseUrl);
      if (!customEndpoint) {
        throw createApiError(
          'Base URL Custom tidak valid. Masukkan URL lengkap diawali https:// atau http:// di Settings (contoh: https://api.deepseek.com/v1).',
          { status: 0, usedProxy: false }
        );
      }
      return callOpenAICompatible({
        endpoint: customEndpoint,
        apiKey: trimmedKey,
        model: activeByokModel,
        geminiPayload,
        fallbackPrompt: prompt,
        providerLabel: 'Custom Endpoint',
        agentLabel,
        signal,
      });
    }

    const provMeta = BYOK_PROVIDERS[effectiveProvider] || BYOK_PROVIDERS.openai;
    const extraHeaders =
      effectiveProvider === 'openrouter'
        ? {
            'HTTP-Referer':
              typeof window !== 'undefined' && window.location?.origin
                ? window.location.origin
                : 'https://hnfzanalyst.github.io',
            'X-Title': 'Hnfz Analyst',
          }
        : {};

    return callOpenAICompatible({
      endpoint: provMeta.endpoint,
      apiKey: trimmedKey,
      model: activeByokModel,
      geminiPayload,
      fallbackPrompt: prompt,
      extraHeaders,
      providerLabel: provMeta.label,
      agentLabel,
      signal,
    });
  }

  // PATH B: Built-In Free Cloudflare Proxy Server (100% Preserved)
  const migratedStored = migrateStoredModelId();
  const requestedModel = resolveActiveModel(modelName || migratedStored, 'auto', '');

  const primaryModel =
    cachedWorkingFallbackModel && requestedModel === DEFAULT_MODEL
      ? cachedWorkingFallbackModel
      : requestedModel;

  const candidateModels = [
    primaryModel,
    ...FALLBACK_MODELS.filter((m) => m !== primaryModel),
  ];

  let response = null;
  let rawBody = '';
  let data = null;
  let activeModel = primaryModel;

  for (let i = 0; i < candidateModels.length; i += 1) {
    throwIfAborted(signal);
    activeModel = candidateModels[i];

    ({ response, rawBody, data } = await sendJsonHttpRequest({
      endpoint: DEFAULT_PROXY_URL,
      headers: { 'Content-Type': 'application/json' },
      bodyObj: { model: activeModel, payload: geminiPayload },
      providerLabel: 'Free Proxy',
      usingByok: false,
      signal,
    }));

    if (response.ok) {
      if (activeModel !== requestedModel && requestedModel === DEFAULT_MODEL) {
        cachedWorkingFallbackModel = activeModel;
      }
      break;
    }

    const errMsg = extractErrorMessage(data, rawBody, response.status);
    const isRetiredModel =
      response.status === 404 && /no longer available|not found for api version/i.test(errMsg);
    const isModelDemandSpike =
      response.status === 503 || response.status === 524 || /high demand|overloaded/i.test(errMsg);

    const hasNextCandidate = i < candidateModels.length - 1;
    if (hasNextCandidate && (isRetiredModel || isModelDemandSpike)) {
      continue;
    }
    break;
  }

  if (!response.ok) {
    const apiMsg = extractErrorMessage(data, rawBody, response.status);

    if (response.status === 429 || response.status === 403 || response.status >= 500) {
      throw createApiError(
        `Free server busy (${response.status}: ${apiMsg}).`,
        { status: response.status, usedProxy: true, isProxyOverload: true }
      );
    }

    throw createApiError(`API error (${response.status}): ${apiMsg}`, {
      status: response.status,
      usedProxy: true,
    });
  }

  // Unwrap response whether proxy returns standard Gemini response directly or under `.data`
  const envelope = data?.candidates ? data : data?.data?.candidates ? data.data : data;

  if (envelope?.error) {
    const errText = extractErrorMessage(envelope, rawBody, response.status);
    throw createApiError(errText, {
      status: response.status,
      usedProxy: true,
      isProxyOverload: /rate|quota|limit|overload|busy/i.test(errText),
    });
  }

  const parts = envelope?.candidates?.[0]?.content?.parts || [];
  const candidateText = parts
    .filter((part) => !part?.thought)
    .map((part) => part?.text || '')
    .join('')
    .trim();

  if (!candidateText) {
    const reason =
      envelope?.promptFeedback?.blockReason || envelope?.candidates?.[0]?.finishReason;
    throw createApiError(
      `${agentLabel} received an empty completion${reason ? ` (${reason})` : ''}.`,
      { status: response.status, usedProxy: true }
    );
  }

  return parseAgentJSON(candidateText, agentLabel);
}

/* =========================================================
   MODE 2: STUDIO (CSV + SQL + TECHNICAL WORKBENCH)
   ========================================================= */

const ANTI_JARGON_PROMPT_RULES = `ANTI-JARGON COPYWRITING RULE (BAHASA MANUSIA — WAJIB):
- DILARANG menulis singkatan/istilah korporat mentah di judul, label KPI, nilai angka, grafik, tabel, maupun kartu skor: YoY, MoM, QoQ, CAGR, Price Floor, Matcha Share, Market Share, AOV, CAC, LTV, Churn Rate, Retention Rate, TAM/SAM/SOM, GMV, ROAS (kecuali dijelaskan singkat dalam tanda kurung biasa).
- WAJIB ganti dengan Bahasa Indonesia sehari-hari yang langsung dipahami siapa saja:
  * "+15% YoY" -> "+15% / tahun" atau "Naik 15% vs thn lalu"
  * "+8% MoM" -> "+8% / bulan"
  * "Price Floor" -> "Harga Termurah"
  * "Matcha Share" / "Market Share" -> "Porsi Pasar Matcha" / "Porsi Pasar"
  * "AOV" -> "Rata-rata Belanja"
  * "ROAS" -> "Hasil Omzet per Rp1 Iklan"
  * "CAC" -> "Biaya Cari Pelanggan"
  * "Retention Rate" / "Churn Rate" -> "Pelanggan Beli Ulang" / "Pelanggan Berhenti"`;

const KPI_CONCISE_VALUE_RULE = `KPI VALUE CONCISENESS RULE (WAJIB RINGKAS AGAR TIDAK TERPOTONG):
- Setiap nilai KPI ("value") WAJIB ringkas (ideal 6–14 karakter) dengan singkatan Indonesia yang rapi:
  * Contoh BENAR: "Rp3–10 jt", "Rp15–35 jt", "Rp40 jt+/bln", "+25% / thn", "62–70%", "Rp85 rb"
  * Contoh DILARANG (terlalu panjang): "Rp15 juta - Rp35 juta per bulan", "Rp 3.000.000 sampai Rp 10.000.000"
- Taruh penjelasan lengkapnya di kolom "artinya", BUKAN di dalam "value".`;

function compactKpiDisplayValue(rawVal) {
  const cleaned = sanitizeJargon(rawVal ?? '—');
  if (!cleaned || cleaned.length <= 13) return cleaned;
  return cleaned
    .replace(/\bRp\s+(\d)/gi, 'Rp$1')
    .replace(/Rp(\d+[.,]?\d*)\s*(?:juta|jt)\s*[-–—]\s*Rp\s*(\d+[.,]?\d*)\s*(?:juta|jt)/gi, 'Rp$1–$2 jt')
    .replace(/Rp(\d+[.,]?\d*)\s*(?:ribu|rb)\s*[-–—]\s*Rp\s*(\d+[.,]?\d*)\s*(?:ribu|rb)/gi, 'Rp$1–$2 rb')
    .replace(/\s+(?:sampai|hingga)\s+/gi, '–')
    .replace(/\s*-\s*(?=(?:Rp|\d))/g, '–')
    .replace(/\bper\s+bulan\b/gi, '/bln')
    .replace(/\bper\s+tahun\b/gi, '/thn')
    .replace(/\bper\s+minggu\b/gi, '/mgg')
    .replace(/\bper\s+hari\b/gi, '/hr')
    .replace(/\/\s*bulan\b/gi, '/bln')
    .replace(/\/\s*tahun\b/gi, '/thn')
    .replace(/\bjuta\b/gi, 'jt')
    .replace(/\bmiliar\b/gi, 'M')
    .replace(/\btriliun\b/gi, 'T')
    .replace(/\bribu\b/gi, 'rb')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function sanitizeJargon(value) {
  const str = String(value ?? '');
  if (!str) return '';
  return str
    .replace(/([+-]?\d+(?:[.,]\d+)?%)\s*\bYoY\b/gi, '$1 / tahun')
    .replace(/\bYoY\b/gi, 'per tahun')
    .replace(/([+-]?\d+(?:[.,]\d+)?%)\s*\bMoM\b/gi, '$1 / bulan')
    .replace(/\bMoM\b/gi, 'per bulan')
    .replace(/([+-]?\d+(?:[.,]\d+)?%)\s*\bQoQ\b/gi, '$1 / kuartal')
    .replace(/\bQoQ\b/gi, 'per kuartal')
    .replace(/\bCAGR\b/gi, 'pertumbuhan tahunan')
    .replace(/\bPrice\s+Floor\b/gi, 'Harga Termurah')
    .replace(/\bMatcha\s+Share\b/gi, 'Porsi Pasar Matcha')
    .replace(/\bMarket\s+Share\b/gi, 'Porsi Pasar')
    .replace(/\bTAM\s*\/\s*SAM\s*\/\s*SOM\b/gi, 'Ukuran & Potensi Pasar')
    .replace(/\bChurn\s+Rate\b/gi, 'Tingkat Pelanggan Berhenti')
    .replace(/\bRetention\s+Rate\b/gi, 'Tingkat Beli Ulang')
    .replace(/\bAOV\b/g, 'Rata-rata Belanja')
    .replace(/\bCAC\b/g, 'Biaya Cari Pelanggan')
    .replace(/\bLTV\b/g, 'Nilai Belanja Pelanggan')
    .replace(/\bGMV\b/g, 'Total Nilai Transaksi')
    .replace(/\bROAS\b/g, 'Hasil Omzet per Iklan')
    .trim();
}

function stripUrls(text) {
  return String(text ?? '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\bwww\.\S+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function normalizeSourceId(rawId) {
  if (rawId === null || rawId === undefined) return '';
  const cleaned = String(rawId)
    .trim()
    .replace(/^[\[#(\s]+|[\])\s]+$/g, '')
    .trim();
  if (!cleaned) return '';
  const match = cleaned.match(/^(?:s(?:ource)?[-_\s]*)?(\d{1,2})$/i);
  if (match) {
    return `S${Number(match[1])}`;
  }
  return '';
}

export function sanitizeExternalUrl(rawUrl) {
  const str = String(rawUrl || '').trim();
  if (!/^https?:\/\/[^\s"'<>]+$/i.test(str)) return '';
  try {
    const parsed = new URL(str);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.href;
  } catch {
    return '';
  }
}

function extractDomainFromUrl(url, rawDomain = '') {
  const cleanRaw = String(rawDomain || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split('/')[0]
    .trim();
  if (cleanRaw && cleanRaw.includes('.')) return cleanRaw.toLowerCase();
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return 'web';
  }
}

export function buildRadarSearchQuery(question) {
  const coreTopic = String(question || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!coreTopic) return '';

  const parts = [coreTopic];
  const currentYear = new Date().getFullYear();

  if (!/\b20\d{2}\b/.test(coreTopic)) {
    parts.push(String(currentYear));
  }

  const hasMarketOrCountry =
    /\b(indonesia|indo|nusantara|lokal|jakarta|bandung|surabaya|bali|medan|jogja|yogyakarta|jepang|japan|korea|usa|amerika|us|uk|inggris|china|tiongkok|singapura|singapore|malaysia|thailand|vietnam|australia|eropa|europe|global|dunia|worldwide)\b/i.test(
      coreTopic
    );

  if (!hasMarketOrCountry) {
    parts.push('Indonesia');
  }

  return parts.join(' ');
}

function formatTodayIndonesian() {
  try {
    return new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

async function fetchLiveWebSearch(
  question,
  { proxyUrl = DEFAULT_PROXY_URL, signal, maxResults = 6, isDemoMode = false } = {}
) {
  const query = buildRadarSearchQuery(question);
  if (!query || isDemoMode || !proxyUrl || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return { ok: false, query, fetchedAt: null, results: [] };
  }

  throwIfAborted(signal);

  const timeoutController = new AbortController();
  const onParentAbort = () => timeoutController.abort();
  if (signal) {
    signal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timeoutId = setTimeout(() => timeoutController.abort(), 11000);

  try {
    const response = await fetch(proxyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'search',
        query,
        maxResults,
        topic: 'general',
      }),
      signal: timeoutController.signal,
    });

    if (signal?.aborted) {
      throw new DOMException('Analysis aborted', 'AbortError');
    }

    if (!response.ok) {
      return { ok: false, query, fetchedAt: null, results: [] };
    }

    const data = await response.json();
    if (signal?.aborted) {
      throw new DOMException('Analysis aborted', 'AbortError');
    }

    const rawResults = Array.isArray(data?.results) ? data.results : [];
    const normalizedResults = [];

    rawResults.forEach((item, idx) => {
      if (normalizedResults.length >= maxResults) return;
      const safeUrl = sanitizeExternalUrl(item?.url);
      if (!safeUrl) return;

      const canonicalId = normalizeSourceId(item?.id) || `S${normalizedResults.length + 1}`;
      const domain = extractDomainFromUrl(safeUrl, item?.domain);
      const title = String(item?.title || domain).replace(/\s+/g, ' ').trim();
      const snippet = String(item?.snippet || item?.content || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 320);
      const publishedDate = String(item?.published_date || item?.publishedDate || '').trim();
      const safeFavicon = sanitizeExternalUrl(item?.favicon);

      normalizedResults.push({
        id: canonicalId,
        title: title || domain,
        url: safeUrl,
        domain,
        snippet,
        published_date: publishedDate,
        favicon: safeFavicon,
        score: Number.isFinite(Number(item?.score)) ? Number(item.score) : idx === 0 ? 1 : 0.8,
      });
    });

    return {
      ok: Boolean(data?.ok !== false && normalizedResults.length > 0),
      provider: String(data?.provider || 'tavily'),
      query: String(data?.query || query),
      fetchedAt: String(data?.fetchedAt || new Date().toISOString()),
      results: normalizedResults,
    };
  } catch (err) {
    if (signal?.aborted) {
      throw new DOMException('Analysis aborted', 'AbortError');
    }
    return { ok: false, query, fetchedAt: null, results: [] };
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onParentAbort);
    }
  }
}

function buildLiveWebPromptBlock(todayFormatted, webSources = []) {
  const dateHeader = `KONTEKS WAKTU NYATA: Tanggal hari ini adalah ${todayFormatted}.`;
  if (!Array.isArray(webSources) || webSources.length === 0) {
    return `${dateHeader}\nGunakan patokan harga & struktur industri terbaru yang paling relevan dengan tahun berjalan.`;
  }

  const evidenceLines = webSources
    .map((src) => {
      const dateTag = src.published_date ? ` | ${src.published_date}` : '';
      return `[${src.id}] ${src.domain} | ${src.title}${dateTag} | ${src.snippet || 'Konteks pasar terkait.'}`;
    })
    .join('\n');

  const validIds = webSources.map((s) => `"${s.id}"`).join(', ');

  return `${dateHeader}
BUKTI WEB REAL-TIME TERVERIFIKASI (TAVILY LIVE SEARCH):
${evidenceLines}

ATURAN GROUNDING WEB REAL-TIME (WAJIB DIPATUHI):
1. Utamakan fakta, angka, harga, nama pemain, dan tren terbaru dari bukti web real-time [${webSources[0].id}]..[${webSources[webSources.length - 1].id}] di atas dibanding memori lama agar analisis benar-benar mutakhir.
2. Jika menyertakan array "sources", rujuk HANYA "source_id" yang valid (${validIds}) sesuai situs yang mendukung angka/temuan tersebut, dan isi "basis_type" dengan "Web Live".
3. DILARANG KERAS mengarang, menebak, atau mengubah URL di bagian mana pun.`;
}

function normalizeBreakdownStatus(rawStatus, idx = 0, total = 1) {
  const s = String(rawStatus || '').trim();
  const lower = s.toLowerCase();
  if (/paling\s*cuan/i.test(s)) return '↑ Paling Cuan';
  if (/terbaik|unggul|juara|tertinggi|top/i.test(lower)) return '↑ Terbaik';
  if (/perlu\s*dicek|waspada|anomali|rendah|turun|bocor|risiko|cek/i.test(lower)) return '! Perlu Dicek';
  if (/stabil|aman|normal|moderat|sehat/i.test(lower)) return '→ Stabil';
  if (s.startsWith('↑') || s.startsWith('→') || s.startsWith('!')) return sanitizeJargon(s);
  if (idx === 0) return '↑ Terbaik';
  if (idx === total - 1 && total >= 3) return '! Perlu Dicek';
  return '→ Stabil';
}

function defaultPriorityTag(idx) {
  if (idx === 0) return 'PRIORITAS 1 · Minggu Ini';
  if (idx === 1) return 'PRIORITAS 2';
  return 'PRIORITAS 3';
}

function normalizeArchitectOutput(raw) {
  const score = Number(raw?.healthScore);
  return {
    healthScore: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 92,
    auditNotes: Array.isArray(raw?.auditNotes)
      ? raw.auditNotes.map((n) => sanitizeJargon(n)).filter(Boolean)
      : ['Skema kolom dan baris berhasil dipetakan.'],
    cleaningSQL: String(raw?.cleaningSQL || '-- Tidak ada SQL pembersihan').trim(),
    analysisSQL: String(raw?.analysisSQL || '-- Tidak ada SQL agregasi').trim(),
    handoffSummary: sanitizeJargon(
      raw?.handoffSummary || 'Skema data telah diaudit dan siap dianalisis lebih lanjut.'
    ),
  };
}

function normalizeStrategistOutput(raw, preprocessed = null) {
  const validTrends = new Set(['up', 'down', 'neutral']);
  const keyMetrics = Array.isArray(raw?.keyMetrics)
    ? raw.keyMetrics.slice(0, 4).map((m) => {
        const rawTrend = String(m?.trend || 'neutral').toLowerCase();
        return {
          label: sanitizeJargon(m?.label || 'Metrik Utama'),
          value: compactKpiDisplayValue(m?.value ?? '—'),
          trend: validTrends.has(rawTrend) ? rawTrend : 'neutral',
          artinya: sanitizeJargon(m?.artinya || ''),
        };
      })
    : [];

  const rawBreakdown = Array.isArray(raw?.breakdown_table)
    ? raw.breakdown_table
    : Array.isArray(raw?.breakdownTable)
      ? raw.breakdownTable
      : [];

  let breakdown_table = rawBreakdown
    .slice(0, 6)
    .map((row, idx, arr) => ({
      item: sanitizeJargon(row?.item || row?.segment || row?.name || `Segmen ${idx + 1}`),
      metric_value: sanitizeJargon(row?.metric_value || row?.value || '—'),
      status: normalizeBreakdownStatus(row?.status, idx, arr.length),
      note: sanitizeJargon(row?.note || row?.catatan || row?.detail || ''),
    }))
    .filter((r) => r.item && r.metric_value);

  if (breakdown_table.length === 0 && preprocessed?.dimensionRollup?.length >= 2) {
    const rollupSlice = preprocessed.dimensionRollup.slice(0, 5);
    const metricCol = preprocessed.primaryMetric || 'Nilai';
    breakdown_table = rollupSlice.map((entry, idx) => ({
      item: sanitizeJargon(entry.label),
      metric_value: `${Number(entry.value).toLocaleString('id-ID')}`,
      status:
        idx === 0
          ? '↑ Terbaik'
          : idx === rollupSlice.length - 1 && rollupSlice.length >= 3
            ? '! Perlu Dicek'
            : '→ Stabil',
      note:
        idx === 0
          ? `Kontribusi tertinggi pada ${metricCol.replace(/_/g, ' ')} (${entry.count} entri).`
          : idx === rollupSlice.length - 1 && rollupSlice.length >= 3
            ? `Kontribusi terendah (${entry.count} entri), perlu evaluasi penyebabnya.`
            : `Kontribusi menengah dari ${entry.count} baris data.`,
    }));
  }

  const insights = Array.isArray(raw?.insights)
    ? raw.insights.slice(0, 4).map((ins) => ({
        title: sanitizeJargon(ins?.title || 'Temuan Data'),
        detail: sanitizeJargon(ins?.detail || ''),
        impact: /^high$/i.test(String(ins?.impact || '')) ? 'High' : 'Medium',
      }))
    : [];

  const rawActions =
    Array.isArray(raw?.prioritized_actions) && raw.prioritized_actions.length > 0
      ? raw.prioritized_actions
      : Array.isArray(raw?.recommendations)
        ? raw.recommendations
        : [];

  const prioritized_actions =
    rawActions.length > 0
      ? rawActions.slice(0, 3).map((rec, idx) => {
          const rawPrio = sanitizeJargon(rec?.priority || '');
          const normalizedPrio = /^prioritas\s*[123]/i.test(rawPrio)
            ? rawPrio
            : defaultPriorityTag(idx);
          return {
            title: sanitizeJargon(rec?.title || `Langkah ${idx + 1}`),
            action: sanitizeJargon(rec?.action || rec?.detail || ''),
            priority: normalizedPrio,
          };
        })
      : insights.slice(0, 3).map((ins, idx) => ({
          title: ins.title,
          action: ins.detail,
          priority: defaultPriorityTag(idx),
        }));

  const rawSources = Array.isArray(raw?.sources) ? raw.sources : [];
  let sources = rawSources
    .slice(0, 6)
    .map((src) => ({
      metric_label: sanitizeJargon(src?.metric_label || src?.label || 'Metrik Data'),
      metric_value: sanitizeJargon(src?.metric_value || src?.value || '—'),
      // Preserve exact raw CSV column names in Lab's source_detail for audit traceability
      source_detail: stripUrls(src?.source_detail || src?.detail || 'Dihitung langsung dari baris data yang dimasukkan.'),
      basis_type: sanitizeJargon(src?.basis_type || 'Data User') || 'Data User',
    }))
    .filter((s) => s.metric_label && s.source_detail);

  if (sources.length === 0) {
    const rowCnt = preprocessed?.totalRowCount || 0;
    const primaryCol = preprocessed?.primaryMetric || preprocessed?.headers?.[0] || 'data_utama';
    const dimCol = preprocessed?.primaryDimension || preprocessed?.headers?.[0] || 'segmen';
    sources = keyMetrics.slice(0, 4).map((km, idx) => ({
      metric_label: km.label,
      metric_value: km.value,
      source_detail:
        idx === 0
          ? `Sumber: Kolom ${primaryCol} · Agregasi langsung dari ${rowCnt} baris data`
          : `Sumber: Kolom ${dimCol} & ${primaryCol} · Perhitungan dari ${rowCnt} baris data`,
      basis_type: 'Data User',
    }));
  }

  return {
    executiveSummary: sanitizeJargon(raw?.executiveSummary || 'Analisis data selesai disusun.'),
    keyMetrics,
    breakdown_table,
    insights,
    prioritized_actions,
    recommendations: prioritized_actions,
    sources,
    chartRecommendation: sanitizeJargon(
      raw?.chartRecommendation ||
        'Tampilkan 1 grafik tren/perbandingan utama dan 1 grafik peringkat segmen.'
    ),
  };
}

function buildPreprocessedFallbackCharts(preprocessed) {
  const {
    dateColumn,
    primaryDimension,
    secondaryDimension,
    primaryMetric,
    secondaryMetric,
    dimensionRollup,
    secondaryRollup,
    timeSeriesRollup,
    chronologicalComparisonSeries,
  } = preprocessed;

  const sortedPrimaryRollup = [...dimensionRollup].sort((a, b) => b.value - a.value).slice(0, 6);
  const sortedSecondaryRollup = [...secondaryRollup].sort((a, b) => b.value - a.value).slice(0, 6);
  const topItem = sortedPrimaryRollup[0];

  const first =
    dateColumn && chronologicalComparisonSeries && chronologicalComparisonSeries.labels.length >= 2
      ? {
          insight_headline:
            chronologicalComparisonSeries.datasets.length >= 2
              ? `Perbandingan tren ${chronologicalComparisonSeries.datasets[0].label} vs ${chronologicalComparisonSeries.datasets[1].label} sepanjang ${dateColumn}`
              : `Pergerakan ${humanizeColumnLabel(primaryMetric)} sepanjang periode ${dateColumn}`,
          takeaway_pill: `${chronologicalComparisonSeries.labels.length} Periode`,
          title: `Tren ${humanizeColumnLabel(primaryMetric)} per ${dateColumn}`,
          caption: 'Cara baca cepat: arahkan kursor atau ketuk titik periode untuk melihat rincian angka.',
          unit: chronologicalComparisonSeries.unit || inferColumnUnit(primaryMetric),
          chart_type: 'line',
          type: 'line',
          labels: chronologicalComparisonSeries.labels,
          datasetLabel: chronologicalComparisonSeries.datasets[0]?.label || humanizeColumnLabel(primaryMetric),
          data: chronologicalComparisonSeries.datasets[0]?.data || timeSeriesRollup.map((d) => d.value),
          datasets: chronologicalComparisonSeries.datasets,
        }
      : {
          insight_headline: topItem
            ? `${topItem.label} memimpin ${humanizeColumnLabel(primaryMetric).toLowerCase()}`
            : `Peringkat ${humanizeColumnLabel(primaryMetric)} per ${humanizeColumnLabel(primaryDimension)}`,
          takeaway_pill: topItem ? `Puncak: ${topItem.label}` : 'Perbandingan Segmen',
          title: `${humanizeColumnLabel(primaryMetric)} per ${humanizeColumnLabel(primaryDimension)}`,
          caption: 'Cara baca cepat: batang teratas menunjukkan kontributor terbesar pada data.',
          unit: inferColumnUnit(primaryMetric),
          chart_type: 'horizontal_bar',
          type: 'bar',
          labels: sortedPrimaryRollup.map((d) => d.label),
          datasetLabel: humanizeColumnLabel(primaryMetric),
          data: sortedPrimaryRollup.map((d) => d.value),
          datasets: [
            { label: humanizeColumnLabel(primaryMetric), data: sortedPrimaryRollup.map((d) => d.value) },
          ],
        };

  const usePrimaryForSecond = Boolean(dateColumn && sortedPrimaryRollup.length >= 2);
  const breakdownSource = usePrimaryForSecond
    ? sortedPrimaryRollup
    : sortedSecondaryRollup.length >= 2 && secondaryDimension !== primaryDimension
      ? sortedSecondaryRollup
      : sortedSecondaryRollup.length >= 2
        ? sortedSecondaryRollup
        : sortedPrimaryRollup;

  const breakdownDim = usePrimaryForSecond ? primaryDimension : secondaryDimension;
  const breakdownCol = usePrimaryForSecond ? primaryMetric : secondaryMetric;
  const breakdownMetric = humanizeColumnLabel(breakdownCol);
  const leadBreak = breakdownSource[0];

  const second = {
    insight_headline: leadBreak
      ? `${leadBreak.label} mencatat ${breakdownMetric.toLowerCase()} tertinggi`
      : `Peringkat ${breakdownMetric} berdasarkan ${humanizeColumnLabel(breakdownDim)}`,
    takeaway_pill: leadBreak ? `Unggul: ${leadBreak.label}` : 'Peringkat Kategori',
    title: `${breakdownMetric} per ${humanizeColumnLabel(breakdownDim)}`,
    caption: 'Cara baca cepat: diurutkan dari tertinggi ke terendah untuk melihat juara vs tertinggal.',
    unit: inferColumnUnit(breakdownCol),
    chart_type: 'horizontal_bar',
    type: 'bar',
    labels: breakdownSource.map((d) => d.label),
    datasetLabel: breakdownMetric,
    data: breakdownSource.map((d) => d.value),
    datasets: [{ label: breakdownMetric, data: breakdownSource.map((d) => d.value) }],
  };

  return [first, second];
}

function normalizeAdaptiveChartType(rawChartType, rawType, fallbackIndex = 0) {
  const combined = String(rawChartType || rawType || '').toLowerCase().trim();
  if (combined === 'line') {
    return { chart_type: 'line', type: 'line' };
  }
  if (
    combined === 'horizontal_bar' ||
    combined === 'horizontal-bar' ||
    combined === 'bar' ||
    combined === 'doughnut'
  ) {
    return { chart_type: 'horizontal_bar', type: 'bar' };
  }
  return fallbackIndex === 0
    ? { chart_type: 'line', type: 'line' }
    : { chart_type: 'horizontal_bar', type: 'bar' };
}

function coerceChartNumericCell(rawVal) {
  if (typeof rawVal === 'number') {
    return Number.isFinite(rawVal) ? Number(rawVal.toFixed(2)) : null;
  }
  if (rawVal === null || rawVal === undefined) return null;
  const str = String(rawVal).trim();
  if (!str) return null;

  // Handle ranges like "15 - 25" or "Rp15–25 jt" by taking midpoint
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
  // Convert Indonesian decimal comma (e.g. 51,6 -> 51.6) vs thousands separators (15.000 -> 15000)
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

function normalizeVisualizerOutput(raw, preprocessed) {
  const rawCharts = Array.isArray(raw?.charts) ? raw.charts : [];
  const fallback = buildPreprocessedFallbackCharts(preprocessed);

  const normalized = rawCharts.slice(0, 2).map((c, index) => {
    const { chart_type, type } = normalizeAdaptiveChartType(c?.chart_type, c?.type, index);
    const labels = Array.isArray(c?.labels)
      ? c.labels.map((l) => sanitizeJargon(l)).filter(Boolean)
      : [];

    let datasets = [];
    if (Array.isArray(c?.datasets) && c.datasets.length > 0) {
      datasets = c.datasets
        .slice(0, 3)
        .map((ds, dsIdx) => ({
          label: sanitizeJargon(ds?.label || `Seri ${dsIdx + 1}`).slice(0, 28),
          data: Array.isArray(ds?.data) ? ds.data.map(coerceChartNumericCell) : [],
        }))
        .filter((ds) => ds.data.some((v) => v !== null));
    } else if (Array.isArray(c?.data)) {
      const coerced = c.data.map(coerceChartNumericCell);
      if (coerced.some((v) => v !== null)) {
        datasets = [
          {
            label: sanitizeJargon(
              c?.datasetLabel || humanizeColumnLabel(preprocessed.primaryMetric) || 'Nilai'
            ).slice(0, 28),
            data: coerced,
          },
        ];
      }
    }

    const pairLen = datasets.length
      ? Math.min(labels.length, ...datasets.map((d) => d.data.length))
      : 0;

    if (pairLen < 2) {
      return fallback[index] || fallback[0];
    }

    const headline = sanitizeJargon(c?.insight_headline || c?.title || `Visualisasi ${index + 1}`);
    const takeawayPill = sanitizeJargon(
      c?.takeaway_pill || (chart_type === 'line' ? 'Tren Waktu' : 'Peringkat Segmen')
    );
    const fallbackUnit =
      fallback[index]?.unit ||
      inferColumnUnit(index === 0 ? preprocessed.primaryMetric : preprocessed.secondaryMetric);
    const unit = sanitizeJargon(c?.unit || '') || fallbackUnit;

    return {
      insight_headline: headline,
      takeaway_pill: takeawayPill,
      title: headline,
      caption: sanitizeJargon(c?.caption || ''),
      unit,
      chart_type,
      type,
      labels: labels.slice(0, pairLen),
      datasetLabel: datasets[0]?.label || humanizeColumnLabel(preprocessed.primaryMetric) || 'Nilai',
      data: (datasets[0]?.data || []).slice(0, pairLen),
      datasets: datasets.map((d) => ({
        label: d.label,
        data: d.data.slice(0, pairLen),
      })),
    };
  });

  if (normalized.length < 2) {
    while (normalized.length < 2) {
      normalized.push(fallback[normalized.length]);
    }
  }

  return { charts: normalized };
}

export async function runDataArchitectAgent(preprocessed, goal, config, callbacks = {}) {
  const { onStatusChange, onLog, onHandoff } = callbacks;
  const { apiKey, provider = 'auto', customBaseUrl = '', signal } = config;
  const modelName = resolveActiveModel(config.modelName, provider, apiKey);
  const effProv = apiKey?.trim() ? resolveEffectiveProvider(provider, apiKey) : null;
  const routeLabel = effProv
    ? `BYOK · ${BYOK_PROVIDERS[effProv]?.shortLabel || effProv}`
    : 'Free Proxy';

  throwIfAborted(signal);
  onStatusChange?.(AGENT_IDS.ARCHITECT, AGENT_STATUS.THINKING);
  onLog?.(
    AGENT_IDS.ARCHITECT,
    'info',
    `Parsed ${preprocessed.totalRowCount} rows, ${preprocessed.headers.length} cols (${SAMPLE_ROW_LIMIT} sample rows staged).`
  );
  onLog?.(
    AGENT_IDS.ARCHITECT,
    'thought',
    `Requesting schema audit & SQL from ${modelName} via ${routeLabel}...`
  );

  const digest = buildPromptDigest(preprocessed);
  const prompt = `You are Agent 1: Data Auditor & SQL Cleaner for Hnfz Analyst (Lab Mode).
Analyze the dataset summary and sample rows against the analysis goal.
LANGUAGE RULE: Write all natural-language fields ("auditNotes" and "handoffSummary") in clear, natural Bahasa Indonesia by default (unless the user's goal is explicitly written in another language, in which case match that language). Keep SQL syntax standard and valid.
${ANTI_JARGON_PROMPT_RULES}

ANALYSIS GOAL: "${goal}"
DATASET SUMMARY: ${JSON.stringify(digest, null, 2)}
SAMPLE ROWS (first ${preprocessed.sampleRows.length}): ${JSON.stringify(preprocessed.sampleRows, null, 2)}

Return STRICT JSON matching this exact structure:
{
  "healthScore": 95,
  "auditNotes": ["string", "string", "string"],
  "cleaningSQL": "SELECT ...",
  "analysisSQL": "SELECT ...",
  "handoffSummary": "string"
}
Use exact column names (${preprocessed.headers.join(', ')}) on table "${preprocessed.tableName}".`;

  const rawJson = await callGeminiHybrid({
    apiKey,
    provider,
    customBaseUrl,
    modelName,
    agentLabel: 'Agent 1 (Data Auditor)',
    prompt,
    signal,
  });
  throwIfAborted(signal);
  const result = normalizeArchitectOutput(rawJson);

  onStatusChange?.(AGENT_IDS.ARCHITECT, AGENT_STATUS.HANDING_OFF);
  onLog?.(AGENT_IDS.ARCHITECT, 'handoff', `Health ${result.healthScore}/100 -> handing off to Agent 02.`);
  onHandoff?.(AGENT_IDS.ARCHITECT, AGENT_IDS.STRATEGIST, result.handoffSummary);

  onStatusChange?.(AGENT_IDS.ARCHITECT, AGENT_STATUS.DONE);
  onLog?.(AGENT_IDS.ARCHITECT, 'success', 'Audit and SQL queries ready.');
  return result;
}

export async function runQuantStrategistAgent(
  preprocessed,
  architectOutput,
  goal,
  config,
  callbacks = {}
) {
  const { onStatusChange, onLog, onHandoff } = callbacks;
  const { apiKey, provider = 'auto', customBaseUrl = '', signal } = config;
  const modelName = resolveActiveModel(config.modelName, provider, apiKey);

  throwIfAborted(signal);
  onStatusChange?.(AGENT_IDS.STRATEGIST, AGENT_STATUS.THINKING);
  onLog?.(
    AGENT_IDS.STRATEGIST,
    'info',
    `Evaluating goal "${goal}" (Health ${architectOutput.healthScore}/100).`
  );
  onLog?.(AGENT_IDS.STRATEGIST, 'thought', `Requesting Pattern Analyst breakdown & sources from ${modelName}...`);

  const digest = buildPromptDigest(preprocessed);
  const prompt = `You are Agent 2: Pattern Analyst for Hnfz Analyst (Lab Focus Mode).
Analyze dataset stats and Agent 1's handoff summary to answer the user's question directly with real numbers from their data.
LANGUAGE & CONCISENESS RULES (ANTI-WALL-OF-TEXT):
- Write all natural-language text in clear, sharp, everyday Bahasa Indonesia by default (unless the user's goal is explicitly in another language).
- STRICT BREVITY: "executiveSummary" MAX 2 short, punchy sentences (max 32 words) directly answering the user's question. Each "artinya", "note", "insights[].detail", and "prioritized_actions[].action" MUST be 1–2 short, scannable sentences.
${ANTI_JARGON_PROMPT_RULES}
${KPI_CONCISE_VALUE_RULE}
- EXCEPTION FOR AUDIT TRACEABILITY: Inside "sources[].source_detail", you ARE explicitly allowed to cite the user's exact raw CSV column headers (e.g., "Sumber: Kolom margin_kotor_persen · Rata-rata dari 18 baris").

ANALYSIS GOAL: "${goal}"
AGENT 1 HANDOFF: "${architectOutput.handoffSummary}"
AGENT 1 AUDIT NOTES: ${JSON.stringify(architectOutput.auditNotes)}
EXACT COLUMN HEADERS: ${JSON.stringify(preprocessed.headers)}
TOTAL ROWS: ${preprocessed.totalRowCount}
DATASET STATS: ${JSON.stringify(digest, null, 2)}

Return STRICT JSON matching this exact structure:
{
  "executiveSummary": "string (max 2 short sentences directly answering goal)",
  "keyMetrics": [
    { "label": "string (plain Bahasa Indonesia, zero jargon)", "value": "string (concise 6-14 chars, e.g. Rp78,4 jt or 51,6%)", "trend": "up", "artinya": "string (1 short sentence)" }
  ],
  "breakdown_table": [
    {
      "item": "string (exact product/channel/segment name from data)",
      "metric_value": "string (e.g. Margin 51,6% · Rp 78,4 jt)",
      "status": "↑ Paling Cuan",
      "note": "string (max 12 words explaining why)"
    }
  ],
  "insights": [
    { "title": "string", "detail": "string (cite exact item/segment/numbers, max 2 short sentences)", "impact": "High" }
  ],
  "prioritized_actions": [
    { "title": "string", "action": "string (max 1-2 concrete sentences)", "priority": "PRIORITAS 1 · Minggu Ini" },
    { "title": "string", "action": "string (max 1-2 concrete sentences)", "priority": "PRIORITAS 2" },
    { "title": "string", "action": "string (max 1-2 concrete sentences)", "priority": "PRIORITAS 3" }
  ],
  "sources": [
    {
      "metric_label": "string (matches a KPI or key finding)",
      "metric_value": "string",
      "source_detail": "Sumber: Kolom nama_kolom · Cara hitung dari N baris",
      "basis_type": "Data User"
    }
  ],
  "chartRecommendation": "string"
}
Provide 4 keyMetrics, 4–6 breakdown_table rows (allowed "status": "↑ Paling Cuan", "↑ Terbaik", "→ Stabil", or "! Perlu Dicek"), 3 insights, 3 prioritized_actions, and 4–5 sources with basis_type "Data User". "trend" must be "up", "down", or "neutral".`;

  const rawJson = await callGeminiHybrid({
    apiKey,
    provider,
    customBaseUrl,
    modelName,
    agentLabel: 'Agent 2 (Pattern Analyst)',
    prompt,
    signal,
  });
  throwIfAborted(signal);
  const result = normalizeStrategistOutput(rawJson, preprocessed);

  onStatusChange?.(AGENT_IDS.STRATEGIST, AGENT_STATUS.HANDING_OFF);
  onLog?.(
    AGENT_IDS.STRATEGIST,
    'handoff',
    `Passing ${result.insights.length} insights, ${result.breakdown_table.length} breakdown rows & chart spec -> Agent 03.`
  );
  onHandoff?.(AGENT_IDS.STRATEGIST, AGENT_IDS.VISUALIZER, result.chartRecommendation);

  onStatusChange?.(AGENT_IDS.STRATEGIST, AGENT_STATUS.DONE);
  onLog?.(AGENT_IDS.STRATEGIST, 'success', 'Executive summary, breakdown table, and audit sources complete.');
  return result;
}

export async function runVisualizerAgent(preprocessed, strategistOutput, config, callbacks = {}) {
  const { onStatusChange, onLog } = callbacks;
  const { apiKey, provider = 'auto', customBaseUrl = '', signal } = config;
  const modelName = resolveActiveModel(config.modelName, provider, apiKey);

  throwIfAborted(signal);
  onStatusChange?.(AGENT_IDS.VISUALIZER, AGENT_STATUS.THINKING);
  onLog?.(AGENT_IDS.VISUALIZER, 'info', `Directive: ${strategistOutput.chartRecommendation}`);
  onLog?.(AGENT_IDS.VISUALIZER, 'thought', `Requesting Chart.js payloads from ${modelName}...`);

  const digest = buildPromptDigest(preprocessed);
  const hasDateSeries = Boolean(
    preprocessed.dateColumn &&
      preprocessed.chronologicalComparisonSeries &&
      preprocessed.chronologicalComparisonSeries.labels.length >= 2
  );
  const prompt = `You are Agent 3: Brief Architect (Data Visualizer) for Hnfz Analyst (Lab Mode).
Produce 2 strictly distinct, accurate Chart.js payloads using ONLY real numbers from DATASET STATS below (ZERO fabricated numbers!).
RULES:
- Write in clear, everyday Bahasa Indonesia by default (matching INSIGHTS).
${ANTI_JARGON_PROMPT_RULES}
- STRICT ROLE SEPARATION BETWEEN CHART 1 AND CHART 2:
  1) Chart 1 (Primary):
     ${
       hasDateSeries
         ? `* MUST use "chart_type": "line" with chronological period labels from timeOrSequenceSeries (${JSON.stringify(
             preprocessed.chronologicalComparisonSeries.labels
           )}).
     * NEVER put non-chronological categories (product names, channels, regions) on a "line" chart!
     * NEVER invent fake numbers for a second line: if timeOrSequenceSeries.realComparisonSeries has 2 real comparable series sharing the same unit, include both in "datasets"; if only 1 real series exists, output ONLY that 1 real dataset (the UI will deterministically add the exact Rata-rata Periode baseline).`
         : `* Because this dataset has NO date/period column, use "chart_type": "horizontal_bar" sorted highest-to-lowest for the primary metric by ${preprocessed.primaryDimension}.`
     }
  2) Chart 2 (Secondary — ALWAYS "horizontal_bar"):
     * MUST represent a COMPLETELY DIFFERENT analytical dimension from Chart 1 (e.g., product/channel/region ranking on ${
       hasDateSeries ? preprocessed.primaryDimension : preprocessed.secondaryDimension
     }, 3–6 items).
     * Sort bars cleanly from HIGHEST to LOWEST so leader vs laggard is immediately obvious.
     * STRICTLY FORBIDDEN: NEVER duplicate Chart 1's labels or numbers into Chart 2!
- Series labels MUST be short, clean, and jargon-free (max 24 chars, e.g., "Omzet" vs "Biaya Iklan").
- ALWAYS fill an explicit "unit" field on every chart (e.g., "Rp jt", "%", "x lipat", "bintang", "unit") and ensure all numbers in "data" are pure numbers (no "Rp" or "%" strings inside data arrays).
- "insight_headline": Write a conclusion-first headline, NOT a generic title.
- "takeaway_pill": Short 2-4 word highlight tag.

CHART RECOMMENDATION: "${strategistOutput.chartRecommendation}"
INSIGHTS: ${JSON.stringify(strategistOutput.insights)}
DATASET STATS: ${JSON.stringify(digest, null, 2)}

Return STRICT JSON matching this exact structure:
{
  "charts": [
    {
      "insight_headline": "string",
      "takeaway_pill": "string",
      "caption": "string (1 short sentence starting with 'Cara baca cepat:')",
      "unit": "Rp jt",
      "chart_type": "${hasDateSeries ? 'line' : 'horizontal_bar'}",
      "labels": ["string"],
      "datasets": [
        { "label": "string (max 24 chars)", "data": [100] }
      ]
    },
    {
      "insight_headline": "string",
      "takeaway_pill": "string",
      "caption": "string (1 short sentence starting with 'Cara baca cepat:')",
      "unit": "%",
      "chart_type": "horizontal_bar",
      "labels": ["Segmen Teratas", "Segmen Kedua", "Segmen Ketiga"],
      "datasets": [
        { "label": "string (max 24 chars)", "data": [48.5, 36.2, 15.3] }
      ]
    }
  ]
}
Provide exactly 2 distinct charts. Allowed "chart_type": "line" or "horizontal_bar". Each dataset's "data" length must match "labels" length.`;

  const rawJson = await callGeminiHybrid({
    apiKey,
    provider,
    customBaseUrl,
    modelName,
    agentLabel: 'Agent 3 (Brief Architect)',
    prompt,
    signal,
  });
  throwIfAborted(signal);
  const result = normalizeVisualizerOutput(rawJson, preprocessed);

  onStatusChange?.(AGENT_IDS.VISUALIZER, AGENT_STATUS.HANDING_OFF);
  onLog?.(
    AGENT_IDS.VISUALIZER,
    'handoff',
    `Publishing "${result.charts[0]?.title}" & "${result.charts[1]?.title}".`
  );

  onStatusChange?.(AGENT_IDS.VISUALIZER, AGENT_STATUS.DONE);
  onLog?.(AGENT_IDS.VISUALIZER, 'success', 'Charts rendered.');
  return result;
}

export async function runMultiAgentPipeline(context, callbacks = {}) {
  const {
    dataset,
    goal,
    apiKey = '',
    provider = 'auto',
    customBaseUrl = '',
    modelName = DEFAULT_MODEL,
    signal,
  } = context;
  const { onStatusChange, onLog, onAgentComplete } = callbacks;

  const config = {
    apiKey,
    provider,
    customBaseUrl,
    modelName: resolveActiveModel(modelName, provider, apiKey),
    signal,
  };
  const preprocessed = preprocessCsvData(dataset?.rawCsv, dataset?.filename, dataset);

  if (!preprocessed.headers.length || !preprocessed.totalRowCount) {
    throw new Error('Dataset contains 0 valid rows or columns.');
  }

  let activeAgent = AGENT_IDS.ARCHITECT;

  try {
    const architect = await runDataArchitectAgent(preprocessed, goal, config, callbacks);
    throwIfAborted(signal);
    onAgentComplete?.(AGENT_IDS.ARCHITECT, { preprocessed, architect });

    activeAgent = AGENT_IDS.STRATEGIST;
    const strategist = await runQuantStrategistAgent(
      preprocessed,
      architect,
      goal,
      config,
      callbacks
    );
    throwIfAborted(signal);
    onAgentComplete?.(AGENT_IDS.STRATEGIST, { preprocessed, architect, strategist });

    activeAgent = AGENT_IDS.VISUALIZER;
    const visualizer = await runVisualizerAgent(preprocessed, strategist, config, callbacks);
    throwIfAborted(signal);
    onAgentComplete?.(AGENT_IDS.VISUALIZER, { preprocessed, architect, strategist, visualizer });

    return { preprocessed, architect, strategist, visualizer };
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      throw err;
    }
    onStatusChange?.(activeAgent, AGENT_STATUS.ERROR);
    onLog?.(activeAgent, 'error', err.message || 'Execution failed.');
    throw err;
  }
}

/* =========================================================
   MODE 1: PULSE (CONVERSATIONAL MARKET INTELLIGENCE ENGINE)
   ========================================================= */

function normalizePulseScout(raw, question) {
  return {
    marketTopic: sanitizeJargon(raw?.marketTopic || question),
    marketStatus: sanitizeJargon(raw?.marketStatus || 'Aktif · Bergeser'),
    demandTrajectory: sanitizeJargon(raw?.demandTrajectory || '+10% / tahun'),
    keyPlayers: Array.isArray(raw?.keyPlayers)
      ? raw.keyPlayers.map((p) => sanitizeJargon(p)).filter(Boolean).slice(0, 6)
      : [],
    segments: Array.isArray(raw?.segments)
      ? raw.segments.slice(0, 6).map((s) => ({
          segment: sanitizeJargon(s?.segment || 'Segmen Pasar'),
          priceRange: sanitizeJargon(s?.priceRange || '—'),
          targetBuyer: sanitizeJargon(s?.targetBuyer || '—'),
          trend: sanitizeJargon(s?.trend || 'Stabil'),
          sharePct: Number.isFinite(Number(s?.sharePct)) ? Number(s.sharePct) : 25,
        }))
      : [],
    methodologyNotes: Array.isArray(raw?.methodologyNotes)
      ? raw.methodologyNotes.map((n) => stripUrls(sanitizeJargon(n))).filter(Boolean)
      : ['Disintesis dari struktur harga segmen dan pola permintaan pasar.'],
    handoffSummary: sanitizeJargon(
      raw?.handoffSummary || 'Peta segmen pasar dan pemain utama siap dianalisis.'
    ),
  };
}

function clampScoreValue(val, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function defaultScoreTag(key, score) {
  if (key === 'competition') {
    if (score >= 75) return 'Sangat Ketat';
    if (score >= 50) return 'Moderat';
    return 'Celah Terbuka';
  }
  if (score >= 78) return 'Sangat Kuat';
  if (score >= 55) return 'Sehat';
  return 'Waspada';
}

function normalizeScorecardEntry(entry, key, fallbackScore) {
  const rawScore =
    typeof entry === 'object' && entry !== null ? entry.score ?? entry.value : entry;
  const score = clampScoreValue(rawScore, fallbackScore);
  const rawTag =
    typeof entry === 'object' && entry !== null
      ? sanitizeJargon(entry.status || entry.tag || entry.label || '')
      : '';
  return {
    score,
    status: rawTag || defaultScoreTag(key, score),
  };
}

function normalizeRadarBasisType(rawBasis, hasWebSource = false) {
  const b = String(rawBasis || '').toLowerCase();
  if (hasWebSource || b.includes('web') || b.includes('live') || b.includes('situs') || b.includes('berita')) {
    return hasWebSource ? 'Web Live' : 'Benchmark Pasar';
  }
  if (b.includes('benchmark') || b.includes('pasar') || b.includes('industri')) {
    return 'Benchmark Pasar';
  }
  return 'Estimasi AI';
}

function normalizePulseStrategist(raw, scoutOutput = null) {
  const validTrends = new Set(['up', 'down', 'neutral']);
  const normalizeItem = (item) => ({
    title: sanitizeJargon(item?.title || 'Sinyal Pasar'),
    detail: sanitizeJargon(item?.detail || ''),
    whyItMatters: sanitizeJargon(item?.whyItMatters || ''),
  });

  const webSources = Array.isArray(scoutOutput?.webSources) ? scoutOutput.webSources : [];
  const validWebSourceIds = new Set(webSources.map((ws) => normalizeSourceId(ws.id)).filter(Boolean));

  const sc = raw?.scorecard || {};
  const scorecard = {
    momentum: normalizeScorecardEntry(sc.momentum, 'momentum', 80),
    competition: normalizeScorecardEntry(sc.competition, 'competition', 65),
    margin: normalizeScorecardEntry(sc.margin, 'margin', 72),
    longevity: normalizeScorecardEntry(sc.longevity, 'longevity', 74),
  };

  const heroStats = Array.isArray(raw?.heroStats)
    ? raw.heroStats.slice(0, 4).map((st) => {
        const t = String(st?.trend || 'neutral').toLowerCase();
        return {
          label: sanitizeJargon(st?.label || 'Metrik Pasar'),
          value: compactKpiDisplayValue(st?.value ?? '—'),
          trend: validTrends.has(t) ? t : 'neutral',
          artinya: sanitizeJargon(st?.artinya || ''),
        };
      })
    : [];

  const opportunities = Array.isArray(raw?.opportunities)
    ? raw.opportunities.slice(0, 3).map(normalizeItem)
    : [];
  const challenges = Array.isArray(raw?.challenges)
    ? raw.challenges.slice(0, 3).map(normalizeItem)
    : [];

  const rawPlaybook = Array.isArray(raw?.playbook) ? raw.playbook : [];
  const playbook =
    rawPlaybook.length > 0
      ? rawPlaybook.slice(0, 3).map((step, idx) => ({
          stepTitle: sanitizeJargon(step?.stepTitle || step?.title || `Langkah ${idx + 1}`),
          action: sanitizeJargon(step?.action || step?.detail || ''),
          target: sanitizeJargon(step?.target || step?.tag || `Fokus 0${idx + 1}`),
        }))
      : opportunities.slice(0, 3).map((opp, idx) => ({
          stepTitle: opp.title,
          action: opp.detail || opp.whyItMatters,
          target: idx === 0 ? 'Langkah Awal' : idx === 1 ? 'Diferensiasi' : 'Skalabilitas',
        }));

  if (playbook.length === 0 && scoutOutput?.segments?.length) {
    scoutOutput.segments.slice(0, 3).forEach((seg) => {
      playbook.push({
        stepTitle: `Fokus Segmen ${seg.segment}`,
        action: `Bidik pembeli ${seg.targetBuyer} di kisaran harga ${seg.priceRange}.`,
        target: `Porsi ${seg.sharePct}%`,
      });
    });
  }

  const rawSources = Array.isArray(raw?.sources) ? raw.sources : [];
  let sources = rawSources
    .slice(0, 6)
    .map((src, idx) => {
      const candidateId = normalizeSourceId(src?.source_id || src?.sourceId || src?.id);
      const matchedId = validWebSourceIds.has(candidateId)
        ? candidateId
        : webSources[idx]
          ? normalizeSourceId(webSources[idx].id)
          : '';
      return {
        source_id: matchedId,
        metric_label: sanitizeJargon(src?.metric_label || src?.label || `Acuan ${idx + 1}`),
        metric_value: sanitizeJargon(src?.metric_value || src?.value || '—'),
        source_detail: stripUrls(
          sanitizeJargon(
            src?.source_detail ||
              src?.detail ||
              'Estimasi struktur harga dan pola konsumsi kategori pasar di Indonesia.'
          )
        ),
        basis_type: normalizeRadarBasisType(src?.basis_type, Boolean(matchedId)),
      };
    })
    .filter((s) => s.metric_label && s.source_detail);

  if (sources.length === 0) {
    heroStats.slice(0, 3).forEach((st, idx) => {
      const ws = webSources[idx] || null;
      sources.push({
        source_id: ws ? normalizeSourceId(ws.id) : '',
        metric_label: st.label,
        metric_value: st.value,
        source_detail: ws
          ? `Disarikan dari temuan artikel ${ws.domain} terkait pergerakan kategori ini.`
          : idx === 0
            ? 'Rentang patokan harga dan perputaran transaksi umum pelaku usaha di kategori ini.'
            : 'Sintesis pola permintaan konsumen dan struktur biaya rata-rata industri.',
        basis_type: ws ? 'Web Live' : idx === 0 ? 'Benchmark Pasar' : 'Estimasi AI',
      });
    });
    if (scoutOutput?.segments?.[0]) {
      const topSeg = scoutOutput.segments[0];
      const wsSeg = webSources[3] || webSources[0] || null;
      sources.push({
        source_id: wsSeg ? normalizeSourceId(wsSeg.id) : '',
        metric_label: `Segmen ${topSeg.segment}`,
        metric_value: `${topSeg.sharePct}% porsi · ${topSeg.priceRange}`,
        source_detail: `Pemetaan rentang harga pasar untuk segmen pembeli ${topSeg.targetBuyer}.`,
        basis_type: wsSeg ? 'Web Live' : 'Benchmark Pasar',
      });
    }
  }

  return {
    tldrVerdict: sanitizeJargon(raw?.tldrVerdict || 'Ringkasan pasar siap dipelajari.'),
    marketStatusBadge: sanitizeJargon(raw?.marketStatusBadge || 'Pasar Aktif'),
    scorecard,
    heroStats,
    opportunities,
    challenges,
    playbook,
    sources,
    chartBrief: sanitizeJargon(
      raw?.chartBrief ||
        'Buat 1 grafik tren waktu (line) dan 1 grafik peringkat segmen (horizontal_bar).'
    ),
  };
}

function buildRadarFallbackCharts(scoutOutput) {
  const curYr = new Date().getFullYear();
  const yrLabels = [String(curYr - 3), String(curYr - 2), String(curYr - 1), String(curYr)];
  const sortedSegs = [...(scoutOutput?.segments || [])].sort(
    (a, b) => (Number(b.sharePct) || 0) - (Number(a.sharePct) || 0)
  );
  const topSegName = (sortedSegs[0]?.segment || 'Segmen Unggulan').slice(0, 22);
  const secSegName = (sortedSegs[1]?.segment || 'Segmen Standar').slice(0, 22);

  const chart1 = {
    insight_headline: `Permintaan ${topSegName} tumbuh jauh lebih kencang dibanding ${secSegName}`,
    takeaway_pill: `Tren ${curYr - 3}–${curYr}`,
    title: `Tren Indeks Permintaan (${curYr - 3}–${curYr})`,
    caption: 'Cara baca cepat: garis utuh menunjukkan segmen yang sedang naik daun, garis putus-putus adalah pembanding.',
    unit: 'Indeks 0–100',
    chart_type: 'line',
    type: 'line',
    labels: yrLabels,
    datasets: [
      { label: topSegName, data: [46, 63, 81, 95] },
      { label: secSegName, data: [58, 56, 53, 49] },
    ],
  };

  const barLabels = sortedSegs.length
    ? sortedSegs.map((s) => s.segment)
    : ['Segmen Utama', 'Segmen Menengah', 'Segmen Ceruk'];
  const barData = sortedSegs.length
    ? sortedSegs.map((s) => (Number.isFinite(Number(s.sharePct)) ? Number(s.sharePct) : 25))
    : [48, 32, 20];

  const chart2 = {
    insight_headline: `${barLabels[0]} menguasai porsi pasar terbesar saat ini`,
    takeaway_pill: `Puncak: ${barData[0]}%`,
    title: 'Porsi Pasar per Segmen',
    caption: 'Cara baca cepat: diurutkan dari segmen terbesar ke terkecil untuk melihat peta penguasaan pasar.',
    unit: '%',
    chart_type: 'horizontal_bar',
    type: 'bar',
    labels: barLabels,
    datasets: [{ label: 'Porsi Pasar', data: barData }],
  };

  return [chart1, chart2];
}

function normalizePulseStoryteller(raw, scoutOutput) {
  const rawCharts = Array.isArray(raw?.charts) ? raw.charts : [];
  const fallback = buildRadarFallbackCharts(scoutOutput);

  const charts = rawCharts.slice(0, 2).map((c, idx) => {
    const { chart_type, type } = normalizeAdaptiveChartType(c?.chart_type, c?.type, idx);
    const labels = Array.isArray(c?.labels)
      ? c.labels.map((l) => sanitizeJargon(l)).filter(Boolean)
      : [];

    let datasets = [];
    if (Array.isArray(c?.datasets) && c.datasets.length > 0) {
      datasets = c.datasets
        .slice(0, 3)
        .map((ds, dsIdx) => ({
          label: sanitizeJargon(ds?.label || `Seri ${dsIdx + 1}`).slice(0, 28),
          data: Array.isArray(ds?.data) ? ds.data.map(coerceChartNumericCell) : [],
        }))
        .filter((ds) => ds.data.some((v) => v !== null));
    } else if (Array.isArray(c?.data)) {
      const vals = c.data.map(coerceChartNumericCell);
      if (vals.some((v) => v !== null)) {
        datasets = [
          {
            label: sanitizeJargon(c?.datasetLabel || 'Indeks').slice(0, 28),
            data: vals,
          },
        ];
      }
    }

    const minSeriesLen = datasets.length
      ? Math.min(labels.length, ...datasets.map((d) => d.data.length))
      : 0;

    if (minSeriesLen < 2) {
      return fallback[idx] || fallback[0];
    }

    const headline = sanitizeJargon(c?.insight_headline || c?.title || `Grafik ${idx + 1}`);
    const takeawayPill = sanitizeJargon(
      c?.takeaway_pill || (chart_type === 'line' ? 'Momentum Tren' : 'Peta Segmen')
    );
    const unit =
      sanitizeJargon(c?.unit || '') || (chart_type === 'line' ? 'Indeks 0–100' : '%');

    return {
      insight_headline: headline,
      takeaway_pill: takeawayPill,
      title: headline,
      caption: sanitizeJargon(c?.caption || c?.quickRead || ''),
      unit,
      chart_type,
      type,
      labels: labels.slice(0, minSeriesLen),
      datasets: datasets.map((d) => ({
        label: d.label,
        data: d.data.slice(0, minSeriesLen),
      })),
    };
  });

  if (charts.length < 2) {
    while (charts.length < 2) {
      charts.push(fallback[charts.length]);
    }
  }

  return { charts };
}

export async function runTrendScoutAgent(question, config, callbacks = {}) {
  const { onStatusChange, onLog, onHandoff, onSearchUpdate } = callbacks;
  const {
    apiKey,
    provider = 'auto',
    customBaseUrl = '',
    signal,
    proxyUrl = DEFAULT_PROXY_URL,
    isDemoMode = false,
  } = config;
  const modelName = resolveActiveModel(config.modelName, provider, apiKey);
  const effProv = apiKey?.trim() ? resolveEffectiveProvider(provider, apiKey) : null;
  const routeLabel = effProv
    ? `BYOK · ${BYOK_PROVIDERS[effProv]?.shortLabel || effProv}`
    : 'Free Proxy';
  const todayFormatted = formatTodayIndonesian();

  throwIfAborted(signal);
  onStatusChange?.(PULSE_AGENT_IDS.SCOUT, AGENT_STATUS.THINKING);
  onLog?.(PULSE_AGENT_IDS.SCOUT, 'info', `Memindai lanskap pasar untuk: "${question}"`);

  // Stage 1a: Call Cloudflare Worker Tavily Live Search ONCE per Radar run
  const plannedQuery = buildRadarSearchQuery(question);
  if (!signal?.aborted) {
    onSearchUpdate?.({ status: 'searching', query: plannedQuery });
  }
  onLog?.(
    PULSE_AGENT_IDS.SCOUT,
    'thought',
    `Mencari referensi web terbaru ("${plannedQuery}")...`
  );

  const searchOutcome = await fetchLiveWebSearch(question, {
    proxyUrl,
    signal,
    maxResults: 6,
    isDemoMode,
  });
  throwIfAborted(signal);

  const liveWebSources = searchOutcome.results || [];
  if (liveWebSources.length > 0) {
    if (!signal?.aborted) {
      onSearchUpdate?.({
        status: 'done',
        query: searchOutcome.query,
        fetchedAt: searchOutcome.fetchedAt,
        results: liveWebSources,
      });
    }
    const domainList = liveWebSources
      .slice(0, 3)
      .map((r) => r.domain)
      .join(', ');
    const extraCount = liveWebSources.length > 3 ? ` +${liveWebSources.length - 3} situs` : '';
    onLog?.(
      PULSE_AGENT_IDS.SCOUT,
      'success',
      `Live Web: membaca ${liveWebSources.length} situs terverifikasi (${domainList}${extraCount}).`
    );
  } else {
    if (!signal?.aborted) {
      onSearchUpdate?.({ status: 'fallback', query: plannedQuery, results: [] });
    }
    onLog?.(
      PULSE_AGENT_IDS.SCOUT,
      'info',
      'Pencarian live tidak tersedia saat ini; melanjutkan dengan patokan struktur pasar.'
    );
  }

  onLog?.(
    PULSE_AGENT_IDS.SCOUT,
    'thought',
    `Menyusun peta segmen & pemain utama via ${modelName} (${routeLabel})...`
  );

  const liveEvidenceBlock = buildLiveWebPromptBlock(todayFormatted, liveWebSources);

  const prompt = `You are Agent 1: Trend Scout for Hnfz Analyst (Radar Mode).
Analyze the user's market question and respond in clear, everyday Bahasa Indonesia by default (or match English if the user explicitly wrote in English).
${ANTI_JARGON_PROMPT_RULES}

${liveEvidenceBlock}

USER QUESTION:
"${question}"

Return STRICT JSON with this exact schema:
{
  "marketTopic": "string",
  "marketStatus": "string (short 2-3 word status)",
  "demandTrajectory": "string (e.g. +14% / tahun or Tumbuh Stabil — NEVER write YoY/MoM/CAGR)",
  "keyPlayers": ["string", "string", "string", "string"],
  "segments": [
    {
      "segment": "string",
      "priceRange": "string",
      "targetBuyer": "string",
      "trend": "string",
      "sharePct": 35
    }
  ],
  "methodologyNotes": ["string", "string"],
  "handoffSummary": "string (2-3 punchy sentences summarizing the latest real-time facts for Agent 2)"
}
Include 3-4 realistic segments whose sharePct values sum near 100.`;

  const raw = await callGeminiHybrid({
    apiKey,
    provider,
    customBaseUrl,
    modelName,
    agentLabel: 'Agent 1 (Trend Scout)',
    prompt,
    signal,
  });
  throwIfAborted(signal);
  const result = normalizePulseScout(raw, question);
  result.webSources = liveWebSources;
  result.liveFetchedAt = searchOutcome.fetchedAt || null;
  result.searchQuery = searchOutcome.query || plannedQuery;
  result.isLiveGrounded = liveWebSources.length > 0;
  result.todayFormatted = todayFormatted;

  onStatusChange?.(PULSE_AGENT_IDS.SCOUT, AGENT_STATUS.HANDING_OFF);
  onLog?.(
    PULSE_AGENT_IDS.SCOUT,
    'handoff',
    `Memetakan ${result.segments.length} segmen${
      result.isLiveGrounded ? ` + ${liveWebSources.length} sumber web` : ''
    } -> oper ke Vibe Strategist.`
  );
  onHandoff?.(PULSE_AGENT_IDS.SCOUT, PULSE_AGENT_IDS.STRATEGIST, result.handoffSummary);

  onStatusChange?.(PULSE_AGENT_IDS.SCOUT, AGENT_STATUS.DONE);
  onLog?.(PULSE_AGENT_IDS.SCOUT, 'success', 'Pemetaan pasar selesai.');
  return result;
}

export async function runVibeStrategistAgent(question, scoutOutput, config, callbacks = {}) {
  const { onStatusChange, onLog, onHandoff } = callbacks;
  const { apiKey, provider = 'auto', customBaseUrl = '', signal } = config;
  const modelName = resolveActiveModel(config.modelName, provider, apiKey);

  throwIfAborted(signal);
  onStatusChange?.(PULSE_AGENT_IDS.STRATEGIST, AGENT_STATUS.THINKING);
  onLog?.(PULSE_AGENT_IDS.STRATEGIST, 'info', 'Mengukur skor pasar, peluang, risiko & memetakan sumber...');
  onLog?.(PULSE_AGENT_IDS.STRATEGIST, 'thought', `Menyintesis kesimpulan tajam via ${modelName}...`);

  const todayFormatted = scoutOutput?.todayFormatted || formatTodayIndonesian();
  const liveWebSources = Array.isArray(scoutOutput?.webSources) ? scoutOutput.webSources : [];
  const liveEvidenceBlock = buildLiveWebPromptBlock(todayFormatted, liveWebSources);
  const scoutDigest = {
    marketTopic: scoutOutput?.marketTopic,
    marketStatus: scoutOutput?.marketStatus,
    demandTrajectory: scoutOutput?.demandTrajectory,
    keyPlayers: scoutOutput?.keyPlayers,
    segments: scoutOutput?.segments,
    handoffSummary: scoutOutput?.handoffSummary,
  };

  const sourcesInstruction =
    liveWebSources.length > 0
      ? `- sources: 4–6 mapped items connecting your exact heroStats/insights to the verified live web sources above. Set "source_id" strictly to one of (${liveWebSources
          .map((s) => `"${s.id}"`)
          .join(', ')}), "basis_type" to "Web Live", and write a concise 1-line "source_detail" explaining what fact from that site supports the metric (NEVER invent or output URLs).`
      : `- sources: 4–5 transparent mapped basis items explaining where the numbers/estimates come from ("source_id": "", allowed "basis_type": ONLY "Benchmark Pasar" or "Estimasi AI", STRICTLY NO URLs).`;

  const prompt = `You are Agent 2: Vibe Strategist for Hnfz Analyst (Radar Mode).
Write sharp, scannable, anti-wall-of-text market intelligence in clear, lively, everyday Bahasa Indonesia by default (or match English if the user's question is in English).
${ANTI_JARGON_PROMPT_RULES}
${KPI_CONCISE_VALUE_RULE}

${liveEvidenceBlock}

USER QUESTION: "${question}"
SCOUT OUTPUT: ${JSON.stringify(scoutDigest, null, 2)}

STRICT BREVITY & TRANSPARENCY RULES:
- tldrVerdict: MAX 2 short, punchy sentences (max 28 words total) reflecting the freshest real-time market reality.
- scorecard: 4 numeric scores (0–100 integer) + 1–2 word status tag for:
  1) momentum (Momentum Tren)
  2) competition (Tingkat Persaingan — higher = fiercer competition)
  3) margin (Potensi Margin)
  4) longevity (Ketahanan Tren — higher = durable long-term, lower = short FOMO)
- heroStats: 4 items in plain Bahasa Indonesia (NEVER write YoY, MoM, CAGR, Price Floor, Matcha Share, AOV, ROAS), with concise "value" (6–14 chars, e.g. "Rp3–10 jt", "Rp40 jt+/bln", "+18% / thn") and a crisp 1-line "artinya" (max 12 words).
- opportunities & challenges: 3 items each; "detail" MAX 1 short sentence, "whyItMatters" MAX 1 short sentence.
- playbook: 3 concrete tactical steps; each "action" MAX 1–2 short, punchy sentences and "target" a 2–3 word tag.
${sourcesInstruction}
- chartBrief: Direct Agent 3 to build (1) a chronological 4–5 period dual-line trend chart ("line", 2 contrasting series in the exact same unit with clear directional separation) AND (2) a completely different categorical breakdown ("horizontal_bar", sorted highest-to-lowest).

Return STRICT JSON with this exact schema:
{
  "tldrVerdict": "string",
  "marketStatusBadge": "string (2-3 words)",
  "scorecard": {
    "momentum": { "score": 84, "status": "Sangat Kuat" },
    "competition": { "score": 68, "status": "Moderat" },
    "margin": { "score": 76, "status": "Sehat" },
    "longevity": { "score": 79, "status": "Tahan Lama" }
  },
  "heroStats": [
    { "label": "string (plain Bahasa)", "value": "string (concise 6-14 chars, e.g. Rp3–10 jt or +18% / thn)", "trend": "up", "artinya": "string" }
  ],
  "opportunities": [
    { "title": "string", "detail": "string", "whyItMatters": "string" }
  ],
  "challenges": [
    { "title": "string", "detail": "string", "whyItMatters": "string" }
  ],
  "playbook": [
    { "stepTitle": "string", "action": "string", "target": "Eksekusi 30 Hari" }
  ],
  "sources": [
    {
      "source_id": "S1",
      "metric_label": "string (matches a heroStat or key figure)",
      "metric_value": "string",
      "source_detail": "string (1-line factual explanation, NO URLs)",
      "basis_type": "${liveWebSources.length > 0 ? 'Web Live' : 'Benchmark Pasar'}"
    }
  ],
  "chartBrief": "string"
}
"trend" must be "up", "down", or "neutral".`;

  const raw = await callGeminiHybrid({
    apiKey,
    provider,
    customBaseUrl,
    modelName,
    agentLabel: 'Agent 2 (Vibe Strategist)',
    prompt,
    signal,
  });
  throwIfAborted(signal);
  const result = normalizePulseStrategist(raw, scoutOutput);

  onStatusChange?.(PULSE_AGENT_IDS.STRATEGIST, AGENT_STATUS.HANDING_OFF);
  onLog?.(PULSE_AGENT_IDS.STRATEGIST, 'handoff', 'Oper skor, kesimpulan & brief grafik -> Visual Storyteller.');
  onHandoff?.(PULSE_AGENT_IDS.STRATEGIST, PULSE_AGENT_IDS.STORYTELLER, result.chartBrief);

  onStatusChange?.(PULSE_AGENT_IDS.STRATEGIST, AGENT_STATUS.DONE);
  onLog?.(PULSE_AGENT_IDS.STRATEGIST, 'success', 'Skor pasar & rekomendasi siap.');
  return result;
}

export async function runVisualStorytellerAgent(
  question,
  scoutOutput,
  strategistOutput,
  config,
  callbacks = {}
) {
  const { onStatusChange, onLog } = callbacks;
  const { apiKey, provider = 'auto', customBaseUrl = '', signal } = config;
  const modelName = resolveActiveModel(config.modelName, provider, apiKey);

  throwIfAborted(signal);
  onStatusChange?.(PULSE_AGENT_IDS.STORYTELLER, AGENT_STATUS.THINKING);
  onLog?.(PULSE_AGENT_IDS.STORYTELLER, 'info', 'Merancang 2 grafik adaptif beserta panduan baca cepat...');
  onLog?.(PULSE_AGENT_IDS.STORYTELLER, 'thought', `Menyusun payload Chart.js via ${modelName}...`);

  const todayFormatted = scoutOutput?.todayFormatted || formatTodayIndonesian();
  const liveWebSources = Array.isArray(scoutOutput?.webSources) ? scoutOutput.webSources : [];
  const liveEvidenceBlock = buildLiveWebPromptBlock(todayFormatted, liveWebSources);
  const currentYear = new Date().getFullYear();
  const yearLabelsExample = [
    String(currentYear - 3),
    String(currentYear - 2),
    String(currentYear - 1),
    String(currentYear),
  ];

  const prompt = `You are Agent 3: Visual Storyteller for Hnfz Analyst (Radar Mode).
Generate 2 crystal-clear, non-overlapping Chart.js payloads in everyday Bahasa Indonesia (or matching the user's question language), grounded in the real-time web facts and segments below.
RULES:
${ANTI_JARGON_PROMPT_RULES}
- STRICT ROLE SEPARATION (CRITICAL — DO NOT VIOLATE):
  1) Chart 1 (Primary — MUST be "chart_type": "line" Chronological Dual-Line Trend):
     * X-axis "labels" MUST be 4–6 sequential chronological time points (e.g., ${JSON.stringify(
       yearLabelsExample
     )} or ["Q1 ${currentYear - 1}", "Q2 ${currentYear - 1}", "Q3 ${currentYear - 1}", "Q4 ${
    currentYear - 1
  }", "Q1 ${currentYear}"]).
     * STRICTLY FORBIDDEN: NEVER put non-chronological categories (such as job levels "Pemula / Senior", brand names, or market segments) on Chart 1!
     * ALWAYS output EXACTLY 2 contrasting series in "datasets" that share the EXACT SAME "unit" (e.g., "Indeks Minat (0–100)", "Rp jt/bln", or "%") and tell a clear market story (e.g., Segmen Naik/Unggulan vs Segmen Standar/Lama, or Permintaan Pasar vs Pasokan Pemain).
     * SIGNIFICANT DIFFERENCE & NO RANDOM ZIG-ZAG: Both lines MUST follow realistic directional trajectories with a clear visible gap, widening divergence, or clean crossover point — NEVER random spaghetti zig-zags or nearly overlapping flat numbers.
     * Keep each dataset "label" short, concrete, and jargon-free (max 24 chars, e.g., "Spesialis AI" vs "Peran IT Umum").
  2) Chart 2 (Secondary — MUST be "chart_type": "horizontal_bar" Sorted Breakdown):
     * MUST represent a COMPLETELY DIFFERENT analytical dimension from Chart 1 (e.g., porsi pasar per segmen, kisaran gaji/harga per level, ranking kanal, atau perbandingan margin antar 3–5 kategori).
     * Sort bars cleanly from HIGHEST to LOWEST so leader vs laggard is obvious in 1 second.
     * STRICTLY FORBIDDEN: NEVER duplicate Chart 1's labels or numbers into Chart 2!
- ALWAYS include an explicit "unit" string on BOTH Chart 1 and Chart 2 (e.g., "Indeks 0–100", "Rp jt/bln", "%", "skor"), and output pure numbers inside "data" arrays (no "Rp" or "%" strings inside data).
- "insight_headline": Write a conclusion-first headline (e.g., "Minat matcha mulai menyalip pertumbuhan kopi susu sejak ${currentYear - 1}"), NOT a generic label.
- "takeaway_pill": Short 2-4 word highlight tag (e.g., "Titik Balik: ${currentYear - 1}" or "Puncak: 45%").

${liveEvidenceBlock}

USER QUESTION: "${question}"
CHART BRIEF: "${strategistOutput.chartBrief}"
HERO STATS: ${JSON.stringify(strategistOutput.heroStats)}
SEGMENTS: ${JSON.stringify(scoutOutput.segments)}

Return STRICT JSON with this exact schema:
{
  "charts": [
    {
      "insight_headline": "string",
      "takeaway_pill": "string",
      "caption": "string (1 short sentence starting with 'Cara baca cepat:')",
      "unit": "Indeks 0–100",
      "chart_type": "line",
      "labels": ${JSON.stringify(yearLabelsExample)},
      "datasets": [
        { "label": "Segmen Unggulan", "data": [48, 66, 84, 98] },
        { "label": "Segmen Standar", "data": [62, 60, 56, 51] }
      ]
    },
    {
      "insight_headline": "string",
      "takeaway_pill": "string",
      "caption": "string (1 short sentence starting with 'Cara baca cepat:')",
      "unit": "%",
      "chart_type": "horizontal_bar",
      "labels": ["Kategori Terbesar", "Kategori Kedua", "Kategori Ketiga", "Kategori Keempat"],
      "datasets": [
        { "label": "Porsi Pasar", "data": [42, 28, 18, 12] }
      ]
    }
  ]
}
Provide exactly 2 distinct charts: Chart 1 "line" (2 series) and Chart 2 "horizontal_bar" (1 sorted series). Each dataset's "data" array must match "labels" length.`;

  const raw = await callGeminiHybrid({
    apiKey,
    provider,
    customBaseUrl,
    modelName,
    agentLabel: 'Agent 3 (Visual Storyteller)',
    prompt,
    signal,
  });
  throwIfAborted(signal);
  const result = normalizePulseStoryteller(raw, scoutOutput);

  onStatusChange?.(PULSE_AGENT_IDS.STORYTELLER, AGENT_STATUS.HANDING_OFF);
  onLog?.(
    PULSE_AGENT_IDS.STORYTELLER,
    'handoff',
    `Menampilkan "${result.charts[0]?.title}" & "${result.charts[1]?.title}".`
  );

  onStatusChange?.(PULSE_AGENT_IDS.STORYTELLER, AGENT_STATUS.DONE);
  onLog?.(PULSE_AGENT_IDS.STORYTELLER, 'success', 'Visualisasi pasar selesai.');
  return result;
}

export async function runPulsePipeline(context, callbacks = {}) {
  const {
    question,
    apiKey = '',
    provider = 'auto',
    customBaseUrl = '',
    modelName = DEFAULT_MODEL,
    proxyUrl = DEFAULT_PROXY_URL,
    isDemoMode = false,
    signal,
  } = context;
  const { onStatusChange, onLog, onAgentComplete } = callbacks;

  const cleanQuestion = (question || '').trim();
  if (!cleanQuestion) {
    throw new Error('Please enter a market question first.');
  }

  const config = {
    apiKey,
    provider,
    customBaseUrl,
    modelName: resolveActiveModel(modelName, provider, apiKey),
    proxyUrl,
    isDemoMode,
    signal,
  };
  let activeAgent = PULSE_AGENT_IDS.SCOUT;

  try {
    const scout = await runTrendScoutAgent(cleanQuestion, config, callbacks);
    throwIfAborted(signal);
    const webSources = Array.isArray(scout.webSources) ? scout.webSources : [];
    const liveFetchedAt = scout.liveFetchedAt || null;
    const isLiveGrounded = Boolean(scout.isLiveGrounded && webSources.length > 0);

    onAgentComplete?.(PULSE_AGENT_IDS.SCOUT, {
      scout,
      webSources,
      liveFetchedAt,
      isLiveGrounded,
    });

    activeAgent = PULSE_AGENT_IDS.STRATEGIST;
    const strategist = await runVibeStrategistAgent(cleanQuestion, scout, config, callbacks);
    throwIfAborted(signal);
    onAgentComplete?.(PULSE_AGENT_IDS.STRATEGIST, {
      scout,
      strategist,
      webSources,
      liveFetchedAt,
      isLiveGrounded,
      sources: strategist.sources,
    });

    activeAgent = PULSE_AGENT_IDS.STORYTELLER;
    const storyteller = await runVisualStorytellerAgent(
      cleanQuestion,
      scout,
      strategist,
      config,
      callbacks
    );
    throwIfAborted(signal);
    onAgentComplete?.(PULSE_AGENT_IDS.STORYTELLER, {
      scout,
      strategist,
      storyteller,
      webSources,
      liveFetchedAt,
      isLiveGrounded,
      sources: strategist.sources,
    });

    return {
      scout,
      strategist,
      storyteller,
      webSources,
      liveFetchedAt,
      isLiveGrounded,
      sources: strategist.sources,
    };
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      throw err;
    }
    onStatusChange?.(activeAgent, AGENT_STATUS.ERROR);
    onLog?.(activeAgent, 'error', err.message || 'Pulse pipeline failed.');
    throw err;
  }
}
