import { getTodayAiUsage, recordAiDailyUsage } from './db.js';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MINUTE_MS = 60 * 1000;

const EXCLUDED_MODEL_PATTERNS = [
  /tts/i,
  /image/i,
  /audio/i,
  /live/i,
  /embedding/i,
  /aqa/i,
  /robotics/i,
  /computer-use/i,
  /customtools/i,
  /thinking/i,
];

const FALLBACK_MODELS = [
  { id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', rpmLimit: 10, rpdLimit: 250 },
  { id: 'gemini-2.5-flash-lite', displayName: 'Gemini 2.5 Flash-Lite', rpmLimit: 15, rpdLimit: 1000 },
  { id: 'gemini-2.0-flash', displayName: 'Gemini 2.0 Flash', rpmLimit: 15, rpdLimit: 1000 },
  { id: 'gemini-2.0-flash-lite', displayName: 'Gemini 2.0 Flash-Lite', rpmLimit: 15, rpdLimit: 1000 },
];

let cachedModels = [];
let lastDiscoveryAt = 0;

// Per-model usage & health tracking
// Map<modelId, { minuteTimestamps: number[], dayKey: string, dayCount: number, cooldownUntil: number, unavailableUntil: number, lastError: string | null }>
const usageStore = new Map();

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

function getLimitsForModel(modelId) {
  const lower = modelId.toLowerCase();
  if (lower.includes('lite')) {
    return { rpmLimit: 15, rpdLimit: 1000 };
  }
  if (lower.includes('2.5-flash')) {
    return { rpmLimit: 10, rpdLimit: 250 };
  }
  return { rpmLimit: 15, rpdLimit: 1000 };
}

function scoreModelPriority(modelId) {
  const lower = modelId.toLowerCase();
  let score = 0;

  // Prefer newer Gemini versions
  const versionMatch = lower.match(/gemini-(\d+(?:\.\d+)?)/);
  if (versionMatch) {
    score += parseFloat(versionMatch[1]) * 100;
  }

  // Prefer stable over preview/exp
  if (!lower.includes('preview') && !lower.includes('exp')) {
    score += 30;
  }

  // Slightly prefer standard flash over lite for quality, but lite is right behind
  if (!lower.includes('lite')) {
    score += 10;
  }

  // Avoid numbered snapshots like -001 if a clean alias exists
  if (/-\d{3}$/.test(lower)) {
    score -= 5;
  }

  return score;
}

function getOrCreateUsage(modelId) {
  const today = getTodayKey();
  let entry = usageStore.get(modelId);
  if (!entry) {
    entry = {
      minuteTimestamps: [],
      dayKey: today,
      dayCount: 0,
      tokensToday: 0,
      cooldownUntil: 0,
      unavailableUntil: 0,
      lastError: null,
    };
    usageStore.set(modelId, entry);
  }
  if (entry.dayKey !== today) {
    entry.dayKey = today;
    entry.dayCount = 0;
    entry.tokensToday = 0;
  }
  const now = Date.now();
  entry.minuteTimestamps = entry.minuteTimestamps.filter((ts) => now - ts < MINUTE_MS);
  return entry;
}

function recordRequestAttempt(modelId) {
  const entry = getOrCreateUsage(modelId);
  entry.minuteTimestamps.push(Date.now());
  entry.dayCount += 1;
}

function markCooldown(modelId, durationMs, errorMsg, permanentForCache = false) {
  const entry = getOrCreateUsage(modelId);
  const until = Date.now() + durationMs;
  if (permanentForCache) {
    entry.unavailableUntil = until;
  } else {
    entry.cooldownUntil = until;
  }
  entry.lastError = errorMsg;
}

export function isGeminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
}

export async function discoverFlashModels(forceRefresh = false) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const now = Date.now();

  if (!forceRefresh && cachedModels.length > 0 && now - lastDiscoveryAt < MODEL_CACHE_TTL_MS) {
    return cachedModels;
  }

  if (!apiKey) {
    return FALLBACK_MODELS;
  }

  try {
    const res = await fetch(`${GEMINI_BASE_URL}/models?key=${encodeURIComponent(apiKey)}`);
    if (!res.ok) {
      throw new Error(`Model discovery failed with HTTP ${res.status}`);
    }
    const data = await res.json();
    const rawModels = Array.isArray(data.models) ? data.models : [];

    const filtered = rawModels
      .filter((m) => {
        const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        if (!methods.includes('generateContent')) return false;
        const shortId = String(m.name || '').replace(/^models\//, '');
        if (!/^gemini-.*-flash/i.test(shortId)) return false;
        if (EXCLUDED_MODEL_PATTERNS.some((pat) => pat.test(shortId))) return false;
        return true;
      })
      .map((m) => {
        const id = String(m.name || '').replace(/^models\//, '');
        const limits = getLimitsForModel(id);
        return {
          id,
          displayName: m.displayName || id,
          ...limits,
        };
      })
      .sort((a, b) => scoreModelPriority(b.id) - scoreModelPriority(a.id));

    if (filtered.length > 0) {
      cachedModels = filtered;
      lastDiscoveryAt = now;
      return cachedModels;
    }
  } catch (err) {
    console.warn('Gemini model discovery error, using fallback list:', err.message);
  }

  if (cachedModels.length === 0) {
    cachedModels = FALLBACK_MODELS;
  }
  return cachedModels;
}

export async function getModelAvailability(forceRefresh = false) {
  const [models, dbRows] = await Promise.all([
    discoverFlashModels(forceRefresh),
    getTodayAiUsage('gemini'),
  ]);
  const dbMap = new Map(dbRows.map((r) => [r.model_id, r]));
  const now = Date.now();

  return models.map((m) => {
    const usage = getOrCreateUsage(m.id);
    const dbRow = dbMap.get(m.id);
    if (dbRow) {
      if (usage.dayCount < Number(dbRow.requests_count)) {
        usage.dayCount = Number(dbRow.requests_count);
      }
      if (usage.tokensToday < Number(dbRow.tokens_used)) {
        usage.tokensToday = Number(dbRow.tokens_used);
      }
    }
    const rpmUsed = usage.minuteTimestamps.length;
    const rpdUsed = usage.dayCount;
    const rpdRemaining = Math.max(0, m.rpdLimit - rpdUsed);
    const proactiveCap = Math.max(1, m.rpmLimit - 1);

    let status = 'available';
    let cooldownSecondsRemaining = 0;

    if (usage.unavailableUntil > now) {
      status = 'unavailable';
      cooldownSecondsRemaining = Math.ceil((usage.unavailableUntil - now) / 1000);
    } else if (usage.cooldownUntil > now) {
      status = 'cooldown';
      cooldownSecondsRemaining = Math.ceil((usage.cooldownUntil - now) / 1000);
    } else if (rpdUsed >= m.rpdLimit) {
      status = 'exhausted';
    } else if (rpmUsed >= proactiveCap) {
      status = 'rotating';
    }

    return {
      id: m.id,
      displayName: m.displayName,
      status,
      rpmUsed,
      rpmLimit: m.rpmLimit,
      rpdUsed,
      rpdLimit: m.rpdLimit,
      rpdRemaining,
      tokensToday: usage.tokensToday,
      cooldownSecondsRemaining,
      lastError: usage.lastError,
    };
  });
}

function selectCandidateOrder(models) {
  const now = Date.now();
  const ready = [];
  const nearLimit = [];
  const cooling = [];

  for (const m of models) {
    const usage = getOrCreateUsage(m.id);
    if (usage.unavailableUntil > now) continue;
    if (usage.dayCount >= m.rpdLimit) continue;

    if (usage.cooldownUntil > now) {
      cooling.push({ model: m, usage });
      continue;
    }

    // Proactively rotate before hitting the free-tier RPM ceiling
    const proactiveCap = Math.max(1, m.rpmLimit - 1);
    if (usage.minuteTimestamps.length >= proactiveCap) {
      nearLimit.push({ model: m, usage });
    } else {
      ready.push({ model: m, usage });
    }
  }

  // Within ready models, prefer higher priority, but if a model has >= 50% RPM used,
  // sort by lowest RPM utilization so we rotate proactively across free-tier models
  ready.sort((a, b) => {
    const ratioA = a.usage.minuteTimestamps.length / a.model.rpmLimit;
    const ratioB = b.usage.minuteTimestamps.length / b.model.rpmLimit;
    if (ratioA >= 0.5 || ratioB >= 0.5) {
      return ratioA - ratioB;
    }
    return scoreModelPriority(b.model.id) - scoreModelPriority(a.model.id);
  });

  nearLimit.sort(
    (a, b) =>
      a.usage.minuteTimestamps.length / a.model.rpmLimit -
      b.usage.minuteTimestamps.length / b.model.rpmLimit
  );
  cooling.sort((a, b) => a.usage.cooldownUntil - b.usage.cooldownUntil);

  return [...ready, ...nearLimit, ...cooling].map((x) => x.model);
}

function isRetryableModelError(status, errBody) {
  const code = errBody?.error?.status || '';
  const msg = String(errBody?.error?.message || '').toLowerCase();

  if (status === 429 || code === 'RESOURCE_EXHAUSTED') {
    return { retry: true, cooldownMs: 65 * 1000, unavailable: false };
  }
  if (status === 503 || status === 500 || code === 'UNAVAILABLE') {
    return { retry: true, cooldownMs: 30 * 1000, unavailable: false };
  }
  if (
    status === 404 ||
    (status === 400 && (msg.includes('not found') || msg.includes('deprecated') || msg.includes('not supported')))
  ) {
    return { retry: true, cooldownMs: 15 * 60 * 1000, unavailable: true };
  }
  return { retry: false, cooldownMs: 0, unavailable: false };
}

export async function generateWithFallback(payload) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured on the server.');
    err.status = 503;
    throw err;
  }

  const models = await discoverFlashModels();
  const candidates = selectCandidateOrder(models);

  if (candidates.length === 0) {
    const err = new Error('All free-tier Gemini models are currently exhausted or unavailable.');
    err.status = 429;
    throw err;
  }

  let lastError = null;

  for (const model of candidates) {
    recordRequestAttempt(model.id);
    const supportsThinkingBudget = /gemini-(2\.5|3)/i.test(model.id);

    const attemptCall = async (useThinkingZero) => {
      const requestBody = useThinkingZero
        ? {
            ...payload,
            generationConfig: {
              ...(payload.generationConfig || {}),
              thinkingConfig: { thinkingBudget: 0 },
            },
          }
        : payload;

      const res = await fetch(
        `${GEMINI_BASE_URL}/models/${encodeURIComponent(model.id)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        }
      );
      const data = await res.json().catch(() => ({}));
      return { res, data };
    };

    try {
      let { res, data } = await attemptCall(supportsThinkingBudget);

      // If a model rejects thinkingConfig with 400, retry once without it
      if (
        !res.ok &&
        res.status === 400 &&
        supportsThinkingBudget &&
        /thinking/i.test(String(data?.error?.message || ''))
      ) {
        ({ res, data } = await attemptCall(false));
      }

      if (!res.ok) {
        const errMsg = data?.error?.message || `HTTP ${res.status}`;
        const decision = isRetryableModelError(res.status, data);
        if (decision.retry) {
          markCooldown(model.id, decision.cooldownMs, errMsg, decision.unavailable);
          lastError = new Error(`${model.id}: ${errMsg}`);
          lastError.status = res.status;
          continue;
        }
        const err = new Error(errMsg);
        err.status = res.status;
        throw err;
      }

      const text =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? '')
          .join('')
          .trim() ?? '';

      if (!text) {
        lastError = new Error(`${model.id}: Empty response from model`);
        continue;
      }

      // Clear any previous error on success & record token usage
      const meta = data?.usageMetadata || {};
      const promptTokens = Number(meta.promptTokenCount) || 0;
      const outputTokens = Number(meta.candidatesTokenCount) || 0;
      const totalTokens = Number(meta.totalTokenCount) || promptTokens + outputTokens;

      const entry = getOrCreateUsage(model.id);
      entry.lastError = null;
      entry.tokensToday += totalTokens;

      await recordAiDailyUsage({
        provider: 'gemini',
        modelId: model.id,
        tokens: totalTokens,
        rpdLimit: getLimitsForModel(model.id).rpdLimit,
        rpdRemaining: Math.max(0, getLimitsForModel(model.id).rpdLimit - entry.dayCount),
      });

      return {
        text,
        modelUsed: model.id,
        usage: { promptTokens, outputTokens, totalTokens },
        raw: data,
      };
    } catch (err) {
      if (err.status && err.status < 500 && err.status !== 429 && err.status !== 404) {
        throw err;
      }
      lastError = err;
    }
  }

  const finalErr = lastError || new Error('Failed to get a response from any Gemini free-tier model.');
  if (!finalErr.status) finalErr.status = 503;
  throw finalErr;
}
