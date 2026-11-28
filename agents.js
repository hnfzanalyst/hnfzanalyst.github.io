export const DEFAULT_PROXY_URL = 'https://hnfz-analyst-proxy.tsaqib2007.workers.dev';
export const DEFAULT_MODEL = 'gemini-3-flash-preview';

const MODEL_STORAGE_KEY = 'adma_gemini_model';
const DEPRECATED_MODEL_PATTERN = /^gemini-(?:1\.0|1\.5|2\.0|2\.5)(?:-|$)/i;

export function resolveActiveModel(modelId) {
  const trimmed = String(modelId || '').trim();
  if (!trimmed || DEPRECATED_MODEL_PATTERN.test(trimmed)) {
    return DEFAULT_MODEL;
  }
  return trimmed;
}

export function migrateStoredModelId() {
  try {
    const saved = localStorage.getItem(MODEL_STORAGE_KEY);
    const resolved = resolveActiveModel(saved);
    if (saved !== resolved) {
      localStorage.setItem(MODEL_STORAGE_KEY, resolved);
    }
    return resolved;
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

  const timeSeriesRollup = (() => {
    const timeCol = dateColumn || primaryDimension;
    if (!timeCol || !primaryMetric) return [];
    const map = new Map();
    for (const row of rows) {
      const key = String(row[timeCol] ?? '').trim();
      const val = Number(row[primaryMetric]);
      if (!key || !Number.isFinite(val)) continue;
      map.set(key, (map.get(key) || 0) + val);
    }
    const entries = Array.from(map.entries()).map(([label, value]) => ({
      label,
      value: Number(value.toFixed(2)),
    }));
    if (dateColumn) {
      entries.sort((a, b) => a.label.localeCompare(b.label));
    }
    return entries.slice(0, 10);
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
    dimensionRollup: rollupByDimension(primaryDimension, primaryMetric, 'sum'),
    secondaryRollup: rollupByDimension(secondaryDimension, secondaryMetric, 'avg'),
    timeSeriesRollup,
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
      values: preprocessed.dimensionRollup,
    },
    aggregatedAvgBySecondarySegment: {
      dimension: preprocessed.secondaryDimension,
      metric: preprocessed.secondaryMetric,
      values: preprocessed.secondaryRollup,
    },
    timeOrSequenceSeries: {
      dimension: preprocessed.dateColumn || preprocessed.primaryDimension,
      metric: preprocessed.primaryMetric,
      values: preprocessed.timeSeriesRollup,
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

async function sendSingleGeminiRequest({ endpoint, requestBody, usingByok, signal }) {
  throwIfAborted(signal);
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
      signal,
    });
  } catch (networkErr) {
    if (networkErr?.name === 'AbortError' || signal?.aborted) {
      throw new DOMException('Analysis aborted', 'AbortError');
    }
    throw createApiError(
      usingByok
        ? `Network error reaching Gemini API (${networkErr.message || 'connection failed'}).`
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

async function callGeminiHybrid({ apiKey, modelName, agentLabel, prompt, signal }) {
  throwIfAborted(signal);
  const trimmedKey = (apiKey || '').trim();
  const usingByok = trimmedKey.length > 0;
  const migratedStored = migrateStoredModelId();
  const requestedModel = resolveActiveModel(modelName || migratedStored);

  const geminiPayload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.3,
      responseMimeType: 'application/json',
    },
  };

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
    const endpoint = usingByok
      ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          activeModel
        )}:generateContent?key=${encodeURIComponent(trimmedKey)}`
      : DEFAULT_PROXY_URL;

    const requestBody = usingByok
      ? geminiPayload
      : { model: activeModel, payload: geminiPayload };

    ({ response, rawBody, data } = await sendSingleGeminiRequest({
      endpoint,
      requestBody,
      usingByok,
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

    if (!usingByok && (response.status === 429 || response.status === 403 || response.status >= 500)) {
      throw createApiError(
        `Free server busy (${response.status}: ${apiMsg}).`,
        { status: response.status, usedProxy: true, isProxyOverload: true }
      );
    }

    if (response.status === 400 && /api[_ ]?key|key not valid/i.test(apiMsg)) {
      throw createApiError('Invalid Gemini API key. Check your key in Settings.', {
        status: response.status,
        usedProxy: !usingByok,
      });
    }
    if (response.status === 401 || response.status === 403) {
      throw createApiError(`Authorization failed (${apiMsg}). Verify your API key in Settings.`, {
        status: response.status,
        usedProxy: !usingByok,
      });
    }
    if (response.status === 404) {
      throw createApiError(`Model "${activeModel}" not found (${apiMsg}). Check Model Name in Settings.`, {
        status: response.status,
        usedProxy: !usingByok,
      });
    }
    if (response.status === 429) {
      throw createApiError('Gemini API rate limit exceeded (HTTP 429). Wait briefly or switch keys.', {
        status: response.status,
        usedProxy: !usingByok,
        isProxyOverload: !usingByok,
      });
    }

    throw createApiError(`API error (${response.status}): ${apiMsg}`, {
      status: response.status,
      usedProxy: !usingByok,
    });
  }

  // Unwrap response whether proxy returns standard Gemini response directly or under `.data`
  const envelope = data?.candidates ? data : data?.data?.candidates ? data.data : data;

  if (envelope?.error) {
    const errText = extractErrorMessage(envelope, rawBody, response.status);
    throw createApiError(errText, {
      status: response.status,
      usedProxy: !usingByok,
      isProxyOverload: !usingByok && /rate|quota|limit|overload|busy/i.test(errText),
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
      { status: response.status, usedProxy: !usingByok }
    );
  }

  return parseAgentJSON(candidateText, agentLabel);
}

/* =========================================================
   MODE 2: STUDIO (CSV + SQL + TECHNICAL WORKBENCH)
   ========================================================= */

function normalizeArchitectOutput(raw) {
  const score = Number(raw?.healthScore);
  return {
    healthScore: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 92,
    auditNotes: Array.isArray(raw?.auditNotes)
      ? raw.auditNotes.map((n) => String(n)).filter(Boolean)
      : ['Schema profiled.'],
    cleaningSQL: String(raw?.cleaningSQL || '-- No cleaning SQL returned').trim(),
    analysisSQL: String(raw?.analysisSQL || '-- No analysis SQL returned').trim(),
    handoffSummary: String(
      raw?.handoffSummary || 'Schema audited and SQL queries prepared for quantitative analysis.'
    ).trim(),
  };
}

function normalizeStrategistOutput(raw) {
  const validTrends = new Set(['up', 'down', 'neutral']);
  const keyMetrics = Array.isArray(raw?.keyMetrics)
    ? raw.keyMetrics.slice(0, 4).map((m) => {
        const rawTrend = String(m?.trend || 'neutral').toLowerCase();
        return {
          label: String(m?.label || 'Metric'),
          value: String(m?.value ?? '—'),
          trend: validTrends.has(rawTrend) ? rawTrend : 'neutral',
        };
      })
    : [];

  const insights = Array.isArray(raw?.insights)
    ? raw.insights.slice(0, 4).map((ins) => ({
        title: String(ins?.title || 'Insight'),
        detail: String(ins?.detail || ''),
        impact: /^high$/i.test(String(ins?.impact || '')) ? 'High' : 'Medium',
      }))
    : [];

  return {
    executiveSummary: String(raw?.executiveSummary || 'Quantitative analysis complete.').trim(),
    keyMetrics,
    insights,
    chartRecommendation: String(
      raw?.chartRecommendation ||
        'Render 1 primary trend/comparison chart and 1 segment breakdown chart.'
    ).trim(),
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
  } = preprocessed;

  const first =
    dateColumn && timeSeriesRollup.length >= 2
      ? {
          title: `${primaryMetric} Over ${dateColumn}`,
          type: 'line',
          labels: timeSeriesRollup.map((d) => d.label),
          datasetLabel: `Total ${primaryMetric}`,
          data: timeSeriesRollup.map((d) => d.value),
        }
      : {
          title: `${primaryMetric} by ${primaryDimension}`,
          type: 'bar',
          labels: dimensionRollup.map((d) => d.label),
          datasetLabel: `Total ${primaryMetric}`,
          data: dimensionRollup.map((d) => d.value),
        };

  const breakdownSource =
    dateColumn && dimensionRollup.length >= 2
      ? dimensionRollup
      : secondaryRollup.length >= 2
        ? secondaryRollup
        : dimensionRollup;
  const breakdownDim = breakdownSource === dimensionRollup ? primaryDimension : secondaryDimension;
  const breakdownMetric =
    breakdownSource === dimensionRollup ? `Total ${primaryMetric}` : `Mean ${secondaryMetric}`;

  const second = {
    title: `${breakdownMetric} by ${breakdownDim}`,
    type: 'bar',
    labels: breakdownSource.slice(0, 6).map((d) => d.label),
    datasetLabel: breakdownMetric,
    data: breakdownSource.slice(0, 6).map((d) => d.value),
  };

  return [first, second];
}

function normalizeVisualizerOutput(raw, preprocessed) {
  const validTypes = new Set(['bar', 'line', 'doughnut']);
  const rawCharts = Array.isArray(raw?.charts) ? raw.charts : [];

  const normalized = rawCharts.slice(0, 2).map((c, index) => {
    const candidateType = String(c?.type || (index === 0 ? 'line' : 'bar')).toLowerCase();
    const type = validTypes.has(candidateType) ? candidateType : index === 0 ? 'bar' : 'doughnut';
    const labels = Array.isArray(c?.labels) ? c.labels.map((l) => String(l)) : [];

    let datasets = [];
    if (Array.isArray(c?.datasets) && c.datasets.length > 0) {
      datasets = c.datasets
        .slice(0, 4)
        .map((ds, dsIdx) => ({
          label: String(ds?.label || `Series ${dsIdx + 1}`),
          data: Array.isArray(ds?.data)
            ? ds.data.map((n) => (Number.isFinite(Number(n)) ? Number(Number(n).toFixed(2)) : 0))
            : [],
        }))
        .filter((ds) => ds.data.length > 0);
    } else if (Array.isArray(c?.data)) {
      datasets = [
        {
          label: String(c?.datasetLabel || preprocessed.primaryMetric || 'Value'),
          data: c.data.map((n) => (Number.isFinite(Number(n)) ? Number(Number(n).toFixed(2)) : 0)),
        },
      ];
    }

    const pairLen = datasets.length
      ? Math.min(labels.length, ...datasets.map((d) => d.data.length))
      : 0;

    return {
      title: String(c?.title || `Chart ${index + 1}`),
      type,
      labels: labels.slice(0, pairLen),
      datasetLabel: datasets[0]?.label || preprocessed.primaryMetric || 'Value',
      data: (datasets[0]?.data || []).slice(0, pairLen),
      datasets: datasets.map((d) => ({
        label: d.label,
        data: d.data.slice(0, pairLen),
      })),
    };
  });

  if (normalized.length < 2) {
    const fallback = buildPreprocessedFallbackCharts(preprocessed);
    while (normalized.length < 2) {
      normalized.push(fallback[normalized.length]);
    }
  }

  return { charts: normalized };
}

export async function runDataArchitectAgent(preprocessed, goal, config, callbacks = {}) {
  const { onStatusChange, onLog, onHandoff } = callbacks;
  const { apiKey, signal } = config;
  const modelName = resolveActiveModel(config.modelName);
  const routeLabel = apiKey?.trim() ? 'Direct BYOK' : 'Free Proxy';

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
  const prompt = `You are Agent 1: Data Architect & SQL Cleaner for Hnfz Analyst (Lab Mode).
Analyze the dataset summary and sample rows against the analysis goal.
LANGUAGE RULE: Write all natural-language fields ("auditNotes" and "handoffSummary") in clear, natural, professional Bahasa Indonesia by default (unless the user's goal is explicitly written in another language, in which case match that language). Keep SQL syntax standard and valid.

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
    modelName,
    agentLabel: 'Agent 1 (Data Architect)',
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
  const { apiKey, signal } = config;
  const modelName = resolveActiveModel(config.modelName);

  throwIfAborted(signal);
  onStatusChange?.(AGENT_IDS.STRATEGIST, AGENT_STATUS.THINKING);
  onLog?.(
    AGENT_IDS.STRATEGIST,
    'info',
    `Evaluating goal "${goal}" (Health ${architectOutput.healthScore}/100).`
  );
  onLog?.(AGENT_IDS.STRATEGIST, 'thought', `Requesting quantitative insights from ${modelName}...`);

  const digest = buildPromptDigest(preprocessed);
  const prompt = `You are Agent 2: Quantitative Strategist for Hnfz Analyst (Lab Mode).
Analyze dataset stats and Agent 1's handoff summary.
LANGUAGE RULE: Write "executiveSummary", "keyMetrics[].label", "insights[].title", "insights[].detail", and "chartRecommendation" in clear, natural, professional Bahasa Indonesia by default (unless the user's goal is explicitly written in another language, in which case match that language).

ANALYSIS GOAL: "${goal}"
AGENT 1 HANDOFF: "${architectOutput.handoffSummary}"
AGENT 1 AUDIT NOTES: ${JSON.stringify(architectOutput.auditNotes)}
DATASET STATS: ${JSON.stringify(digest, null, 2)}

Return STRICT JSON matching this exact structure:
{
  "executiveSummary": "string",
  "keyMetrics": [{ "label": "string", "value": "string", "trend": "up" }],
  "insights": [{ "title": "string", "detail": "string", "impact": "High" }],
  "chartRecommendation": "string"
}
"trend" must be "up", "down", or "neutral". "impact" must be "High" or "Medium".`;

  const rawJson = await callGeminiHybrid({
    apiKey,
    modelName,
    agentLabel: 'Agent 2 (Quant Strategist)',
    prompt,
    signal,
  });
  throwIfAborted(signal);
  const result = normalizeStrategistOutput(rawJson);

  onStatusChange?.(AGENT_IDS.STRATEGIST, AGENT_STATUS.HANDING_OFF);
  onLog?.(
    AGENT_IDS.STRATEGIST,
    'handoff',
    `Passing ${result.insights.length} insights & chart spec -> Agent 03.`
  );
  onHandoff?.(AGENT_IDS.STRATEGIST, AGENT_IDS.VISUALIZER, result.chartRecommendation);

  onStatusChange?.(AGENT_IDS.STRATEGIST, AGENT_STATUS.DONE);
  onLog?.(AGENT_IDS.STRATEGIST, 'success', 'Executive summary and KPIs complete.');
  return result;
}

export async function runVisualizerAgent(preprocessed, strategistOutput, config, callbacks = {}) {
  const { onStatusChange, onLog } = callbacks;
  const { apiKey, signal } = config;
  const modelName = resolveActiveModel(config.modelName);

  throwIfAborted(signal);
  onStatusChange?.(AGENT_IDS.VISUALIZER, AGENT_STATUS.THINKING);
  onLog?.(AGENT_IDS.VISUALIZER, 'info', `Directive: ${strategistOutput.chartRecommendation}`);
  onLog?.(AGENT_IDS.VISUALIZER, 'thought', `Requesting Chart.js payloads from ${modelName}...`);

  const digest = buildPromptDigest(preprocessed);
  const prompt = `You are Agent 3: UI/UX Data Visualizer for Hnfz Analyst (Lab Mode).
Produce 2 distinct Chart.js payloads using real numbers from the dataset stats.
Whenever 2+ metrics or cohorts are compared over time or categories, include 2+ series inside "datasets".
LANGUAGE RULE: Write chart "title" and dataset "label" values in clear Bahasa Indonesia by default (matching the language of INSIGHTS / CHART RECOMMENDATION).

CHART RECOMMENDATION: "${strategistOutput.chartRecommendation}"
INSIGHTS: ${JSON.stringify(strategistOutput.insights)}
DATASET STATS: ${JSON.stringify(digest, null, 2)}

Return STRICT JSON matching this exact structure:
{
  "charts": [
    {
      "title": "string",
      "type": "bar",
      "labels": ["string"],
      "datasets": [
        { "label": "string", "data": [100] }
      ]
    }
  ]
}
Provide exactly 2 charts. Allowed "type": "bar", "line", or "doughnut". Each dataset's "data" length must match "labels" length.`;

  const rawJson = await callGeminiHybrid({
    apiKey,
    modelName,
    agentLabel: 'Agent 3 (Visualizer)',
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
  const { dataset, goal, apiKey = '', modelName = DEFAULT_MODEL, signal } = context;
  const { onStatusChange, onLog, onAgentComplete } = callbacks;

  const config = { apiKey, modelName: resolveActiveModel(modelName), signal };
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
    marketTopic: String(raw?.marketTopic || question).trim(),
    marketStatus: String(raw?.marketStatus || 'Active · Shifting').trim(),
    demandTrajectory: String(raw?.demandTrajectory || '+10% YoY').trim(),
    keyPlayers: Array.isArray(raw?.keyPlayers)
      ? raw.keyPlayers.map((p) => String(p)).filter(Boolean).slice(0, 6)
      : [],
    segments: Array.isArray(raw?.segments)
      ? raw.segments.slice(0, 6).map((s) => ({
          segment: String(s?.segment || 'Segment'),
          priceRange: String(s?.priceRange || '—'),
          targetBuyer: String(s?.targetBuyer || '—'),
          trend: String(s?.trend || 'Stable'),
          sharePct: Number.isFinite(Number(s?.sharePct)) ? Number(s.sharePct) : 25,
        }))
      : [],
    methodologyNotes: Array.isArray(raw?.methodologyNotes)
      ? raw.methodologyNotes.map((n) => String(n)).filter(Boolean)
      : ['Synthesized from category structure and market signals.'],
    handoffSummary: String(raw?.handoffSummary || 'Market segments and key players mapped.').trim(),
  };
}

function normalizePulseStrategist(raw) {
  const validTrends = new Set(['up', 'down', 'neutral']);
  const normalizeItem = (item) => ({
    title: String(item?.title || 'Market Signal'),
    detail: String(item?.detail || ''),
    whyItMatters: String(item?.whyItMatters || ''),
  });

  return {
    tldrVerdict: String(raw?.tldrVerdict || 'Market verdict ready.').trim(),
    marketStatusBadge: String(raw?.marketStatusBadge || 'Active Market').trim(),
    heroStats: Array.isArray(raw?.heroStats)
      ? raw.heroStats.slice(0, 4).map((st) => {
          const t = String(st?.trend || 'neutral').toLowerCase();
          return {
            label: String(st?.label || 'Metric'),
            value: String(st?.value ?? '—'),
            trend: validTrends.has(t) ? t : 'neutral',
            artinya: String(st?.artinya || '').trim(),
          };
        })
      : [],
    opportunities: Array.isArray(raw?.opportunities)
      ? raw.opportunities.slice(0, 4).map(normalizeItem)
      : [],
    challenges: Array.isArray(raw?.challenges)
      ? raw.challenges.slice(0, 4).map(normalizeItem)
      : [],
    chartBrief: String(raw?.chartBrief || 'Generate 2 clear market trend & breakdown charts.').trim(),
  };
}

function normalizePulseStoryteller(raw, scoutOutput) {
  const validTypes = new Set(['bar', 'line', 'doughnut']);
  const rawCharts = Array.isArray(raw?.charts) ? raw.charts : [];

  const charts = rawCharts.slice(0, 2).map((c, idx) => {
    const candidateType = String(c?.type || (idx === 0 ? 'line' : 'doughnut')).toLowerCase();
    const type = validTypes.has(candidateType) ? candidateType : idx === 0 ? 'line' : 'doughnut';
    const labels = Array.isArray(c?.labels) ? c.labels.map((l) => String(l)) : [];

    let datasets = [];
    if (Array.isArray(c?.datasets) && c.datasets.length > 0) {
      datasets = c.datasets
        .slice(0, 4)
        .map((ds, dsIdx) => {
          const rawVals = Array.isArray(ds?.data)
            ? ds.data.map((n) => (Number.isFinite(Number(n)) ? Number(Number(n).toFixed(2)) : 0))
            : [];
          return {
            label: String(ds?.label || `Series ${dsIdx + 1}`),
            data: rawVals.slice(0, labels.length || rawVals.length),
          };
        })
        .filter((ds) => ds.data.length > 0);
    } else if (Array.isArray(c?.data)) {
      const vals = c.data.map((n) => (Number.isFinite(Number(n)) ? Number(Number(n).toFixed(2)) : 0));
      datasets = [
        {
          label: String(c?.datasetLabel || 'Value'),
          data: vals.slice(0, labels.length || vals.length),
        },
      ];
    }

    const minSeriesLen = datasets.length
      ? Math.min(labels.length, ...datasets.map((d) => d.data.length))
      : 0;

    return {
      title: String(c?.title || `Chart ${idx + 1}`),
      caption: String(c?.caption || c?.quickRead || '').trim(),
      type,
      labels: labels.slice(0, minSeriesLen),
      datasets: datasets.map((d) => ({
        label: d.label,
        data: d.data.slice(0, minSeriesLen),
      })),
    };
  });

  if (charts.length < 2) {
    const segLabels = (scoutOutput.segments || []).map((s) => s.segment);
    const segData = (scoutOutput.segments || []).map((s) => s.sharePct);
    while (charts.length < 2) {
      charts.push({
        title: charts.length === 0 ? 'Market Demand Trajectory' : 'Segment Share (%)',
        caption: 'Breakdown across active market segments.',
        type: charts.length === 0 ? 'line' : 'doughnut',
        labels: segLabels.length ? segLabels : ['Segment A', 'Segment B', 'Segment C'],
        datasets: [
          {
            label: 'Share (%)',
            data: segData.length ? segData : [45, 35, 20],
          },
        ],
      });
    }
  }

  return { charts };
}

export async function runTrendScoutAgent(question, config, callbacks = {}) {
  const { onStatusChange, onLog, onHandoff } = callbacks;
  const { apiKey, signal } = config;
  const modelName = resolveActiveModel(config.modelName);
  const routeLabel = apiKey?.trim() ? 'Direct BYOK' : 'Free Proxy';

  throwIfAborted(signal);
  onStatusChange?.(PULSE_AGENT_IDS.SCOUT, AGENT_STATUS.THINKING);
  onLog?.(PULSE_AGENT_IDS.SCOUT, 'info', `Scouting market landscape for: "${question}"`);
  onLog?.(
    PULSE_AGENT_IDS.SCOUT,
    'thought',
    `Querying ${modelName} (${routeLabel}) for segment structure & key players...`
  );

  const prompt = `You are Agent 1: Trend Scout for Hnfz Analyst (Pulse Mode).
Analyze the user's market question and respond in the EXACT SAME LANGUAGE as the question (Indonesian if Indonesian, English if English).

USER QUESTION:
"${question}"

Return STRICT JSON with this exact schema:
{
  "marketTopic": "string",
  "marketStatus": "string (short 2-3 word status)",
  "demandTrajectory": "string (e.g. +14% YoY or Shifting)",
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
  "handoffSummary": "string (2-3 punchy sentences for Agent 2)"
}
Include 3-4 realistic segments whose sharePct values sum near 100.`;

  const raw = await callGeminiHybrid({
    apiKey,
    modelName,
    agentLabel: 'Agent 1 (Trend Scout)',
    prompt,
    signal,
  });
  throwIfAborted(signal);
  const result = normalizePulseScout(raw, question);

  onStatusChange?.(PULSE_AGENT_IDS.SCOUT, AGENT_STATUS.HANDING_OFF);
  onLog?.(
    PULSE_AGENT_IDS.SCOUT,
    'handoff',
    `Mapped ${result.segments.length} segments -> passing to Vibe Strategist.`
  );
  onHandoff?.(PULSE_AGENT_IDS.SCOUT, PULSE_AGENT_IDS.STRATEGIST, result.handoffSummary);

  onStatusChange?.(PULSE_AGENT_IDS.SCOUT, AGENT_STATUS.DONE);
  onLog?.(PULSE_AGENT_IDS.SCOUT, 'success', 'Market scan complete.');
  return result;
}

export async function runVibeStrategistAgent(question, scoutOutput, config, callbacks = {}) {
  const { onStatusChange, onLog, onHandoff } = callbacks;
  const { apiKey, signal } = config;
  const modelName = resolveActiveModel(config.modelName);

  throwIfAborted(signal);
  onStatusChange?.(PULSE_AGENT_IDS.STRATEGIST, AGENT_STATUS.THINKING);
  onLog?.(PULSE_AGENT_IDS.STRATEGIST, 'info', 'Distilling TL;DR verdict, opportunities, and risks...');
  onLog?.(PULSE_AGENT_IDS.STRATEGIST, 'thought', `Synthesizing lively takeaways via ${modelName}...`);

  const prompt = `You are Agent 2: Vibe Strategist for Hnfz Analyst (Pulse Mode).
Write sharp, lively, anti-boring market intelligence matching the user's language (natural conversational Indonesian if the question is Indonesian; crisp modern English if English).

USER QUESTION: "${question}"
SCOUT OUTPUT: ${JSON.stringify(scoutOutput, null, 2)}

RULES:
- tldrVerdict: MAX 2 short, punchy sentences.
- heroStats: 4 items, each with a concise 1-line "artinya" micro-explanation.
- opportunities & challenges: 2-3 bite-sized items each, with short bold title, 1 crisp sentence "detail", and 1-line "whyItMatters".
- chartBrief: Explicitly ask Agent 3 to compare at least 2 contrasting sub-trends or segments side-by-side on Chart 1 (e.g., rising niche vs traditional segment, or product A vs product B) plus a segment breakdown on Chart 2.

Return STRICT JSON with this exact schema:
{
  "tldrVerdict": "string",
  "marketStatusBadge": "string",
  "heroStats": [
    { "label": "string", "value": "string", "trend": "up", "artinya": "string" }
  ],
  "opportunities": [
    { "title": "string", "detail": "string", "whyItMatters": "string" }
  ],
  "challenges": [
    { "title": "string", "detail": "string", "whyItMatters": "string" }
  ],
  "chartBrief": "string"
}
"trend" must be "up", "down", or "neutral".`;

  const raw = await callGeminiHybrid({
    apiKey,
    modelName,
    agentLabel: 'Agent 2 (Vibe Strategist)',
    prompt,
    signal,
  });
  throwIfAborted(signal);
  const result = normalizePulseStrategist(raw);

  onStatusChange?.(PULSE_AGENT_IDS.STRATEGIST, AGENT_STATUS.HANDING_OFF);
  onLog?.(PULSE_AGENT_IDS.STRATEGIST, 'handoff', 'Passing verdict & chart brief -> Visual Storyteller.');
  onHandoff?.(PULSE_AGENT_IDS.STRATEGIST, PULSE_AGENT_IDS.STORYTELLER, result.chartBrief);

  onStatusChange?.(PULSE_AGENT_IDS.STRATEGIST, AGENT_STATUS.DONE);
  onLog?.(PULSE_AGENT_IDS.STRATEGIST, 'success', 'Vibe check & insights ready.');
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
  const { apiKey, signal } = config;
  const modelName = resolveActiveModel(config.modelName);

  throwIfAborted(signal);
  onStatusChange?.(PULSE_AGENT_IDS.STORYTELLER, AGENT_STATUS.THINKING);
  onLog?.(PULSE_AGENT_IDS.STORYTELLER, 'info', 'Designing 2 visual charts with quick-read captions...');
  onLog?.(PULSE_AGENT_IDS.STORYTELLER, 'thought', `Generating Chart.js payloads via ${modelName}...`);

  const prompt = `You are Agent 3: Visual Storyteller for Hnfz Analyst (Pulse Mode).
Generate 2 engaging Chart.js payloads in the same language as the user's question.
CRITICAL RULE: Whenever 2 or more items, segments, or contrasting trends are compared (e.g., Matcha vs Kopi Susu, Pensil Kayu vs Mekanik, Rising Niche vs Traditional Segment, Local vs Global), Chart 1 MUST include 2+ distinct series inside "datasets" so users can compare curves side-by-side.

USER QUESTION: "${question}"
CHART BRIEF: "${strategistOutput.chartBrief}"
SEGMENTS: ${JSON.stringify(scoutOutput.segments)}

Return STRICT JSON with this exact schema:
{
  "charts": [
    {
      "title": "string",
      "caption": "string (1 sentence starting with 'Cara baca cepat:' if Indonesian or 'Quick read:' if English)",
      "type": "line",
      "labels": ["2023", "2024", "2025", "2026"],
      "datasets": [
        { "label": "Series A", "data": [100, 120, 145, 175] },
        { "label": "Series B", "data": [110, 108, 104, 101] }
      ]
    }
  ]
}
Provide exactly 2 distinct charts. Allowed "type": "line", "bar", or "doughnut". Each dataset's "data" array must match "labels" length.`;

  const raw = await callGeminiHybrid({
    apiKey,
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
    `Publishing "${result.charts[0]?.title}" & "${result.charts[1]?.title}".`
  );

  onStatusChange?.(PULSE_AGENT_IDS.STORYTELLER, AGENT_STATUS.DONE);
  onLog?.(PULSE_AGENT_IDS.STORYTELLER, 'success', 'Visual story complete.');
  return result;
}

export async function runPulsePipeline(context, callbacks = {}) {
  const { question, apiKey = '', modelName = DEFAULT_MODEL, signal } = context;
  const { onStatusChange, onLog, onAgentComplete } = callbacks;

  const cleanQuestion = (question || '').trim();
  if (!cleanQuestion) {
    throw new Error('Please enter a market question first.');
  }

  const config = { apiKey, modelName: resolveActiveModel(modelName), signal };
  let activeAgent = PULSE_AGENT_IDS.SCOUT;

  try {
    const scout = await runTrendScoutAgent(cleanQuestion, config, callbacks);
    throwIfAborted(signal);
    onAgentComplete?.(PULSE_AGENT_IDS.SCOUT, { scout });

    activeAgent = PULSE_AGENT_IDS.STRATEGIST;
    const strategist = await runVibeStrategistAgent(cleanQuestion, scout, config, callbacks);
    throwIfAborted(signal);
    onAgentComplete?.(PULSE_AGENT_IDS.STRATEGIST, { scout, strategist });

    activeAgent = PULSE_AGENT_IDS.STORYTELLER;
    const storyteller = await runVisualStorytellerAgent(
      cleanQuestion,
      scout,
      strategist,
      config,
      callbacks
    );
    throwIfAborted(signal);
    onAgentComplete?.(PULSE_AGENT_IDS.STORYTELLER, { scout, strategist, storyteller });

    return { scout, strategist, storyteller };
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      throw err;
    }
    onStatusChange?.(activeAgent, AGENT_STATUS.ERROR);
    onLog?.(activeAgent, 'error', err.message || 'Pulse pipeline failed.');
    throw err;
  }
}
