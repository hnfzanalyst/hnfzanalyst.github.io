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
          value: sanitizeJargon(m?.value ?? '—'),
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
  } = preprocessed;

  const topItem = dimensionRollup[0];
  const first =
    dateColumn && timeSeriesRollup.length >= 2
      ? {
          insight_headline: `Pergerakan ${primaryMetric} sepanjang periode ${dateColumn}`,
          takeaway_pill: `${timeSeriesRollup.length} Periode`,
          title: `Pergerakan ${primaryMetric} per ${dateColumn}`,
          chart_type: 'line',
          type: 'line',
          labels: timeSeriesRollup.map((d) => d.label),
          datasetLabel: `Total ${primaryMetric}`,
          data: timeSeriesRollup.map((d) => d.value),
          datasets: [{ label: `Total ${primaryMetric}`, data: timeSeriesRollup.map((d) => d.value) }],
        }
      : {
          insight_headline: topItem
            ? `${topItem.label} memimpin kontribusi ${primaryMetric}`
            : `Perbandingan ${primaryMetric} per ${primaryDimension}`,
          takeaway_pill: topItem ? `Puncak: ${topItem.label}` : 'Perbandingan Segmen',
          title: `${primaryMetric} per ${primaryDimension}`,
          chart_type: 'horizontal_bar',
          type: 'bar',
          labels: dimensionRollup.map((d) => d.label),
          datasetLabel: `Total ${primaryMetric}`,
          data: dimensionRollup.map((d) => d.value),
          datasets: [{ label: `Total ${primaryMetric}`, data: dimensionRollup.map((d) => d.value) }],
        };

  const breakdownSource =
    dateColumn && dimensionRollup.length >= 2
      ? dimensionRollup
      : secondaryRollup.length >= 2
        ? secondaryRollup
        : dimensionRollup;
  const breakdownDim = breakdownSource === dimensionRollup ? primaryDimension : secondaryDimension;
  const breakdownMetric =
    breakdownSource === dimensionRollup ? `Total ${primaryMetric}` : `Rata-rata ${secondaryMetric}`;
  const leadBreak = breakdownSource[0];

  const second = {
    insight_headline: leadBreak
      ? `${leadBreak.label} mencatat ${breakdownMetric.toLowerCase()} tertinggi`
      : `Peringkat ${breakdownMetric} berdasarkan ${breakdownDim}`,
    takeaway_pill: leadBreak ? `Unggul: ${leadBreak.label}` : 'Peringkat Kategori',
    title: `${breakdownMetric} per ${breakdownDim}`,
    chart_type: 'horizontal_bar',
    type: 'bar',
    labels: breakdownSource.slice(0, 6).map((d) => d.label),
    datasetLabel: breakdownMetric,
    data: breakdownSource.slice(0, 6).map((d) => d.value),
    datasets: [
      { label: breakdownMetric, data: breakdownSource.slice(0, 6).map((d) => d.value) },
    ],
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

function normalizeVisualizerOutput(raw, preprocessed) {
  const rawCharts = Array.isArray(raw?.charts) ? raw.charts : [];

  const normalized = rawCharts.slice(0, 2).map((c, index) => {
    const { chart_type, type } = normalizeAdaptiveChartType(c?.chart_type, c?.type, index);
    const labels = Array.isArray(c?.labels) ? c.labels.map((l) => sanitizeJargon(l)) : [];

    let datasets = [];
    if (Array.isArray(c?.datasets) && c.datasets.length > 0) {
      datasets = c.datasets
        .slice(0, 4)
        .map((ds, dsIdx) => ({
          label: sanitizeJargon(ds?.label || `Seri ${dsIdx + 1}`),
          data: Array.isArray(ds?.data)
            ? ds.data.map((n) => (Number.isFinite(Number(n)) ? Number(Number(n).toFixed(2)) : 0))
            : [],
        }))
        .filter((ds) => ds.data.length > 0);
    } else if (Array.isArray(c?.data)) {
      datasets = [
        {
          label: sanitizeJargon(c?.datasetLabel || preprocessed.primaryMetric || 'Nilai'),
          data: c.data.map((n) => (Number.isFinite(Number(n)) ? Number(Number(n).toFixed(2)) : 0)),
        },
      ];
    }

    const pairLen = datasets.length
      ? Math.min(labels.length, ...datasets.map((d) => d.data.length))
      : 0;

    const headline = sanitizeJargon(c?.insight_headline || c?.title || `Visualisasi ${index + 1}`);
    const takeawayPill = sanitizeJargon(
      c?.takeaway_pill || (chart_type === 'line' ? 'Tren Waktu' : 'Perbandingan')
    );

    return {
      insight_headline: headline,
      takeaway_pill: takeawayPill,
      title: headline,
      caption: sanitizeJargon(c?.caption || ''),
      chart_type,
      type,
      labels: labels.slice(0, pairLen),
      datasetLabel: datasets[0]?.label || preprocessed.primaryMetric || 'Nilai',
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
  const { apiKey, signal } = config;
  const modelName = resolveActiveModel(config.modelName);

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
    { "label": "string (plain Bahasa Indonesia, zero jargon)", "value": "string", "trend": "up", "artinya": "string (1 short sentence)" }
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
  const { apiKey, signal } = config;
  const modelName = resolveActiveModel(config.modelName);

  throwIfAborted(signal);
  onStatusChange?.(AGENT_IDS.VISUALIZER, AGENT_STATUS.THINKING);
  onLog?.(AGENT_IDS.VISUALIZER, 'info', `Directive: ${strategistOutput.chartRecommendation}`);
  onLog?.(AGENT_IDS.VISUALIZER, 'thought', `Requesting Chart.js payloads from ${modelName}...`);

  const digest = buildPromptDigest(preprocessed);
  const prompt = `You are Agent 3: Brief Architect (Data Visualizer) for Hnfz Analyst (Lab Mode).
Produce 2 distinct Chart.js payloads using real numbers from the dataset stats.
RULES:
- Write in clear, everyday Bahasa Indonesia by default (matching INSIGHTS).
${ANTI_JARGON_PROMPT_RULES}
- "insight_headline": Write a conclusion-first headline (e.g., "KOL Affiliate mencetak hasil omzet per iklan 2x lipat dibanding Meta Ads"), NOT a generic title.
- "takeaway_pill": Short 2-4 word highlight tag (e.g., "Tertinggi: KOL 7,07x" or "Anomali: Juni 2026").
- "chart_type": Choose ONLY "line" (for time-series / multi-period trends) OR "horizontal_bar" (for rankings, margin comparison, or head-to-head scores).

CHART RECOMMENDATION: "${strategistOutput.chartRecommendation}"
INSIGHTS: ${JSON.stringify(strategistOutput.insights)}
DATASET STATS: ${JSON.stringify(digest, null, 2)}

Return STRICT JSON matching this exact structure:
{
  "charts": [
    {
      "insight_headline": "string",
      "takeaway_pill": "string",
      "caption": "string (1 short sentence)",
      "chart_type": "line",
      "labels": ["string"],
      "datasets": [
        { "label": "string", "data": [100] }
      ]
    }
  ]
}
Provide exactly 2 charts. Allowed "chart_type": "line" or "horizontal_bar". Each dataset's "data" length must match "labels" length.`;

  const rawJson = await callGeminiHybrid({
    apiKey,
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
          value: sanitizeJargon(st?.value ?? '—'),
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

function normalizePulseStoryteller(raw, scoutOutput) {
  const rawCharts = Array.isArray(raw?.charts) ? raw.charts : [];

  const charts = rawCharts.slice(0, 2).map((c, idx) => {
    const { chart_type, type } = normalizeAdaptiveChartType(c?.chart_type, c?.type, idx);
    const labels = Array.isArray(c?.labels) ? c.labels.map((l) => sanitizeJargon(l)) : [];

    let datasets = [];
    if (Array.isArray(c?.datasets) && c.datasets.length > 0) {
      datasets = c.datasets
        .slice(0, 4)
        .map((ds, dsIdx) => {
          const rawVals = Array.isArray(ds?.data)
            ? ds.data.map((n) => (Number.isFinite(Number(n)) ? Number(Number(n).toFixed(2)) : 0))
            : [];
          return {
            label: sanitizeJargon(ds?.label || `Seri ${dsIdx + 1}`),
            data: rawVals.slice(0, labels.length || rawVals.length),
          };
        })
        .filter((ds) => ds.data.length > 0);
    } else if (Array.isArray(c?.data)) {
      const vals = c.data.map((n) => (Number.isFinite(Number(n)) ? Number(Number(n).toFixed(2)) : 0));
      datasets = [
        {
          label: sanitizeJargon(c?.datasetLabel || 'Indeks'),
          data: vals.slice(0, labels.length || vals.length),
        },
      ];
    }

    const minSeriesLen = datasets.length
      ? Math.min(labels.length, ...datasets.map((d) => d.data.length))
      : 0;

    const headline = sanitizeJargon(c?.insight_headline || c?.title || `Grafik ${idx + 1}`);
    const takeawayPill = sanitizeJargon(
      c?.takeaway_pill || (chart_type === 'line' ? 'Momentum Tren' : 'Peta Segmen')
    );

    return {
      insight_headline: headline,
      takeaway_pill: takeawayPill,
      title: headline,
      caption: sanitizeJargon(c?.caption || c?.quickRead || ''),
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
    const segLabels = (scoutOutput.segments || []).map((s) => s.segment);
    const segData = (scoutOutput.segments || []).map((s) => s.sharePct);
    while (charts.length < 2) {
      const isFirst = charts.length === 0;
      charts.push({
        insight_headline: isFirst
          ? 'Tren permintaan pasar terus tumbuh sejak 2024'
          : `${segLabels[0] || 'Segmen Utama'} memimpin porsi pasar saat ini`,
        takeaway_pill: isFirst ? 'Arah Tren' : 'Porsi Segmen (%)',
        title: isFirst ? 'Tren Permintaan Pasar' : 'Porsi Segmen (%)',
        caption: 'Cara baca cepat: bandingkan langsung porsi antar segmen utama.',
        chart_type: isFirst ? 'line' : 'horizontal_bar',
        type: isFirst ? 'line' : 'bar',
        labels: segLabels.length ? segLabels : ['Segmen A', 'Segmen B', 'Segmen C'],
        datasets: [
          {
            label: 'Porsi Pasar (%)',
            data: segData.length ? segData : [45, 35, 20],
          },
        ],
      });
    }
  }

  return { charts };
}

export async function runTrendScoutAgent(question, config, callbacks = {}) {
  const { onStatusChange, onLog, onHandoff, onSearchUpdate } = callbacks;
  const { apiKey, signal, proxyUrl = DEFAULT_PROXY_URL, isDemoMode = false } = config;
  const modelName = resolveActiveModel(config.modelName);
  const routeLabel = apiKey?.trim() ? 'Direct BYOK' : 'Free Proxy';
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
  const { apiKey, signal } = config;
  const modelName = resolveActiveModel(config.modelName);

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
- heroStats: 4 items in plain Bahasa Indonesia (NEVER write YoY, MoM, CAGR, Price Floor, Matcha Share, AOV, ROAS), each with a crisp 1-line "artinya" (max 12 words).
- opportunities & challenges: 3 items each; "detail" MAX 1 short sentence, "whyItMatters" MAX 1 short sentence.
- playbook: 3 concrete tactical steps; each "action" MAX 1–2 short, punchy sentences and "target" a 2–3 word tag.
${sourcesInstruction}
- chartBrief: Ask Agent 3 for 1 multi-series "line" trend comparison chart and 1 "horizontal_bar" segment/margin/head-to-head comparison chart.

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
    { "label": "string (plain Bahasa)", "value": "string (e.g. +18% / tahun)", "trend": "up", "artinya": "string" }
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
  const { apiKey, signal } = config;
  const modelName = resolveActiveModel(config.modelName);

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
Generate 2 engaging Chart.js payloads in clear, everyday Bahasa Indonesia (or matching the user's question language), grounded in the real-time web facts and segments below.
RULES:
${ANTI_JARGON_PROMPT_RULES}
- "insight_headline": Write a conclusion-first headline (e.g., "Minat matcha mulai menyalip pertumbuhan kopi susu sejak ${currentYear - 1}"), NOT a generic label.
- "takeaway_pill": Short 2-4 word highlight tag (e.g., "Titik Balik: Awal ${currentYear}" or "Margin Tertinggi: 45%").
- "chart_type": Choose ONLY "line" (for time-series / multi-year trends up to ${currentYear}; include 2+ series in "datasets" when comparing items) OR "horizontal_bar" (for segment share rankings, margin comparison, or head-to-head scores).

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
      "chart_type": "line",
      "labels": ${JSON.stringify(yearLabelsExample)},
      "datasets": [
        { "label": "Seri A", "data": [100, 125, 155, 190] },
        { "label": "Seri B", "data": [110, 112, 108, 105] }
      ]
    }
  ]
}
Provide exactly 2 distinct charts (ideally Chart 1 "line" and Chart 2 "horizontal_bar", or whichever fits best). Allowed "chart_type": "line" or "horizontal_bar". Each dataset's "data" array must match "labels" length.`;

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
    modelName: resolveActiveModel(modelName),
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
