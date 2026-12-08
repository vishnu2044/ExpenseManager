import { getTodayAiUsage, recordAiDailyUsage } from './db.js';

const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
const MODEL_CACHE_TTL_MS = 15 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

const EXCLUDED_GROQ_PATTERNS = [
  /whisper/i,
  /tts/i,
  /orpheus/i,
  /guard/i,
  /safeguard/i,
  /distil-whisper/i,
  /playai/i,
];

const FALLBACK_GROQ_MODELS = [
  { id: 'openai/gpt-oss-20b', displayName: 'openai/gpt-oss-20b', rpmLimit: 30, rpdLimit: 1000, tpmLimit: 8000 },
  { id: 'openai/gpt-oss-120b', displayName: 'openai/gpt-oss-120b', rpmLimit: 30, rpdLimit: 1000, tpmLimit: 8000 },
  { id: 'qwen/qwen3.8-27b', displayName: 'qwen/qwen3.8-27b', rpmLimit: 30, rpdLimit: 1000, tpmLimit: 8000 },
  { id: 'allam-2-7b', displayName: 'allam-2-7b', rpmLimit: 30, rpdLimit: 7000, tpmLimit: 6000 },
  { id: 'llama-3.1-8b-instant', displayName: 'llama-3.1-8b-instant', rpmLimit: 30, rpdLimit: 14400, tpmLimit: 6000 },
  { id: 'llama-3.3-70b-versatile', displayName: 'llama-3.3-70b-versatile', rpmLimit: 30, rpdLimit: 1000, tpmLimit: 12000 },
];

let cachedGroqModels = [];
let lastGroqDiscoveryAt = 0;
const groqUsageStore = new Map();

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

function getGroqDefaultLimits(modelId) {
  const lower = modelId.toLowerCase();
  if (lower.includes('allam-2-7b')) {
    return { rpmLimit: 30, rpdLimit: 7000, tpmLimit: 6000 };
  }
  if (lower.includes('8b-instant')) {
    return { rpmLimit: 30, rpdLimit: 14400, tpmLimit: 6000 };
  }
  return { rpmLimit: 30, rpdLimit: 1000, tpmLimit: 8000 };
}

function scoreGroqPriority(modelId) {
  const lower = modelId.toLowerCase();
  if (lower.includes('gpt-oss-20b')) return 110;
  if (lower.includes('gpt-oss-120b')) return 105;
  if (lower.includes('qwen')) return 100;
  if (lower.includes('llama-3.3-70b')) return 95;
  if (lower.includes('llama-4-scout')) return 90;
  if (lower.includes('llama-3.1-8b-instant')) return 85;
  if (lower.includes('allam-2-7b')) return 80;
  return 50;
}

function parseIntHeader(headers, name) {
  const val = headers.get(name);
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function getOrCreateUsage(modelId) {
  const today = getTodayKey();
  let entry = groqUsageStore.get(modelId);
  if (!entry) {
    const defaults = getGroqDefaultLimits(modelId);
    entry = {
      minuteTimestamps: [],
      dayKey: today,
      dayCount: 0,
      tokensToday: 0,
      rpdLimit: defaults.rpdLimit,
      rpdRemaining: null,
      tpmLimit: defaults.tpmLimit,
      tpmRemaining: null,
      resetRequests: null,
      resetTokens: null,
      cooldownUntil: 0,
      unavailableUntil: 0,
      lastError: null,
    };
    groqUsageStore.set(modelId, entry);
  }
  if (entry.dayKey !== today) {
    entry.dayKey = today;
    entry.dayCount = 0;
    entry.tokensToday = 0;
    entry.rpdRemaining = null;
  }
  const now = Date.now();
  entry.minuteTimestamps = entry.minuteTimestamps.filter((ts) => now - ts < MINUTE_MS);
  return entry;
}

function applyRateLimitHeaders(entry, headers) {
  const rpdLimit = parseIntHeader(headers, 'x-ratelimit-limit-requests');
  const rpdRemaining = parseIntHeader(headers, 'x-ratelimit-remaining-requests');
  const tpmLimit = parseIntHeader(headers, 'x-ratelimit-limit-tokens');
  const tpmRemaining = parseIntHeader(headers, 'x-ratelimit-remaining-tokens');
  const resetRequests = headers.get('x-ratelimit-reset-requests');
  const resetTokens = headers.get('x-ratelimit-reset-tokens');

  if (rpdLimit !== null) entry.rpdLimit = rpdLimit;
  if (rpdRemaining !== null) entry.rpdRemaining = rpdRemaining;
  if (tpmLimit !== null) entry.tpmLimit = tpmLimit;
  if (tpmRemaining !== null) entry.tpmRemaining = tpmRemaining;
  if (resetRequests) entry.resetRequests = resetRequests;
  if (resetTokens) entry.resetTokens = resetTokens;

  return {
    rpdLimit: entry.rpdLimit,
    rpdRemaining: entry.rpdRemaining,
    tpmLimit: entry.tpmLimit,
    tpmRemaining: entry.tpmRemaining,
    resetRequests: entry.resetRequests,
    resetTokens: entry.resetTokens,
  };
}

export function isGroqConfigured() {
  return Boolean(process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim());
}

export async function discoverGroqModels(forceRefresh = false) {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  const now = Date.now();

  if (!forceRefresh && cachedGroqModels.length > 0 && now - lastGroqDiscoveryAt < MODEL_CACHE_TTL_MS) {
    return cachedGroqModels;
  }

  if (!apiKey) {
    return FALLBACK_GROQ_MODELS;
  }

  try {
    const res = await fetch(`${GROQ_BASE_URL}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) {
      throw new Error(`Groq model discovery failed with HTTP ${res.status}`);
    }
    const data = await res.json();
    const rawModels = Array.isArray(data.data) ? data.data : [];

    const filtered = rawModels
      .filter((m) => {
        const id = String(m.id || '');
        if (!id) return false;
        if (m.active === false) return false;
        if (EXCLUDED_GROQ_PATTERNS.some((pat) => pat.test(id))) return false;
        return true;
      })
      .map((m) => {
        const id = String(m.id);
        return {
          id,
          displayName: id,
          ...getGroqDefaultLimits(id),
        };
      })
      .sort((a, b) => scoreGroqPriority(b.id) - scoreGroqPriority(a.id));

    if (filtered.length > 0) {
      cachedGroqModels = filtered;
      lastGroqDiscoveryAt = now;
      return cachedGroqModels;
    }
  } catch (err) {
    console.warn('Groq model discovery error, using fallback list:', err.message);
  }

  if (cachedGroqModels.length === 0) {
    cachedGroqModels = FALLBACK_GROQ_MODELS;
  }
  return cachedGroqModels;
}

export async function getGroqModelAvailability(forceRefresh = false) {
  const [models, dbRows] = await Promise.all([
    discoverGroqModels(forceRefresh),
    getTodayAiUsage('groq'),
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
      if (usage.rpdRemaining === null && dbRow.rpd_remaining !== null) {
        usage.rpdRemaining = Number(dbRow.rpd_remaining);
      }
      if (dbRow.rpd_limit !== null) {
        usage.rpdLimit = Number(dbRow.rpd_limit);
      }
      if (usage.tpmRemaining === null && dbRow.tpm_remaining !== null) {
        usage.tpmRemaining = Number(dbRow.tpm_remaining);
      }
      if (dbRow.tpm_limit !== null) {
        usage.tpmLimit = Number(dbRow.tpm_limit);
      }
    }

    const rpmUsed = usage.minuteTimestamps.length;
    const rpdLimit = usage.rpdLimit || m.rpdLimit;
    const rpdUsed =
      usage.rpdRemaining !== null ? Math.max(0, rpdLimit - usage.rpdRemaining) : usage.dayCount;
    const rpdRemaining =
      usage.rpdRemaining !== null ? usage.rpdRemaining : Math.max(0, rpdLimit - usage.dayCount);
    const proactiveCap = Math.max(1, m.rpmLimit - 2);

    let status = 'available';
    let cooldownSecondsRemaining = 0;

    if (usage.unavailableUntil > now) {
      status = 'unavailable';
      cooldownSecondsRemaining = Math.ceil((usage.unavailableUntil - now) / 1000);
    } else if (usage.cooldownUntil > now) {
      status = 'cooldown';
      cooldownSecondsRemaining = Math.ceil((usage.cooldownUntil - now) / 1000);
    } else if (rpdRemaining <= 0) {
      status = 'exhausted';
    } else if (rpmUsed >= proactiveCap || rpdRemaining <= 5 || (usage.tpmRemaining !== null && usage.tpmRemaining < 600)) {
      status = 'rotating';
    }

    return {
      id: m.id,
      displayName: m.displayName,
      status,
      rpmUsed,
      rpmLimit: m.rpmLimit,
      rpdUsed,
      rpdLimit,
      rpdRemaining,
      tpmLimit: usage.tpmLimit || m.tpmLimit,
      tpmRemaining: usage.tpmRemaining,
      resetRequests: usage.resetRequests,
      resetTokens: usage.resetTokens,
      tokensToday: usage.tokensToday,
      cooldownSecondsRemaining,
      lastError: usage.lastError,
    };
  });
}

function selectGroqCandidates(models) {
  const now = Date.now();
  const ready = [];
  const nearLimit = [];
  const cooling = [];

  for (const m of models) {
    const usage = getOrCreateUsage(m.id);
    if (usage.unavailableUntil > now) continue;
    const rpdLimit = usage.rpdLimit || m.rpdLimit;
    const rpdLeft = usage.rpdRemaining !== null ? usage.rpdRemaining : rpdLimit - usage.dayCount;
    if (rpdLeft <= 0) continue;

    if (usage.cooldownUntil > now) {
      cooling.push({ model: m, usage });
      continue;
    }

    const proactiveCap = Math.max(1, m.rpmLimit - 2);
    const lowRpd = rpdLeft <= 5;
    const lowTpm = usage.tpmRemaining !== null && usage.tpmRemaining < 600;

    if (usage.minuteTimestamps.length >= proactiveCap || lowRpd || lowTpm) {
      nearLimit.push({ model: m, usage });
    } else {
      ready.push({ model: m, usage });
    }
  }

  ready.sort((a, b) => scoreGroqPriority(b.model.id) - scoreGroqPriority(a.model.id));
  nearLimit.sort(
    (a, b) =>
      a.usage.minuteTimestamps.length / a.model.rpmLimit -
      b.usage.minuteTimestamps.length / b.model.rpmLimit
  );
  cooling.sort((a, b) => a.usage.cooldownUntil - b.usage.cooldownUntil);

  return [...ready, ...nearLimit, ...cooling].map((x) => x.model);
}

export async function chatWithGroq({
  systemText,
  messages,
  temperature = 0.35,
  maxTokens = 512,
  jsonMode = false,
}) {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error('GROQ_API_KEY is not configured on the server.');
    err.status = 503;
    throw err;
  }

  const models = await discoverGroqModels();
  const candidates = selectGroqCandidates(models);

  if (candidates.length === 0) {
    const err = new Error('All Groq free-tier models are currently exhausted or on cooldown.');
    err.status = 429;
    throw err;
  }

  const groqMessages = [
    ...(systemText ? [{ role: 'system', content: systemText }] : []),
    ...messages.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content.trim(),
    })),
  ];

  let lastError = null;

  for (const model of candidates) {
    const entry = getOrCreateUsage(model.id);
    entry.minuteTimestamps.push(Date.now());
    entry.dayCount += 1;

    try {
      const res = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: model.id,
          messages: groqMessages,
          temperature,
          max_tokens: maxTokens,
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
        }),
      });

      const liveLimits = applyRateLimitHeaders(entry, res.headers);
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const errMsg = data?.error?.message || `HTTP ${res.status}`;
        if (res.status === 429) {
          const retryAfterSec = parseIntHeader(res.headers, 'retry-after');
          const waitMs = retryAfterSec ? Math.max(5, retryAfterSec) * 1000 : 65 * 1000;
          entry.cooldownUntil = Date.now() + waitMs;
          entry.lastError = errMsg;
          lastError = new Error(`${model.id}: ${errMsg}`);
          lastError.status = 429;
          await recordAiDailyUsage({
            provider: 'groq',
            modelId: model.id,
            tokens: 0,
            ...liveLimits,
          });
          continue;
        }
        if (res.status === 503 || res.status === 500) {
          entry.cooldownUntil = Date.now() + 30 * 1000;
          entry.lastError = errMsg;
          lastError = new Error(`${model.id}: ${errMsg}`);
          lastError.status = res.status;
          continue;
        }
        if (
          res.status === 404 ||
          (res.status === 400 && /decommissioned|not found|not supported|model|json/i.test(errMsg))
        ) {
          entry.unavailableUntil = Date.now() + 15 * 60 * 1000;
          entry.lastError = errMsg;
          lastError = new Error(`${model.id}: ${errMsg}`);
          lastError.status = res.status;
          continue;
        }
        const err = new Error(errMsg);
        err.status = res.status;
        throw err;
      }

      const text = data?.choices?.[0]?.message?.content?.trim() ?? '';
      if (!text) {
        lastError = new Error(`${model.id}: Empty response from model`);
        continue;
      }

      const promptTokens = Number(data?.usage?.prompt_tokens) || 0;
      const outputTokens = Number(data?.usage?.completion_tokens) || 0;
      const totalTokens = Number(data?.usage?.total_tokens) || promptTokens + outputTokens;

      entry.lastError = null;
      entry.tokensToday += totalTokens;

      await recordAiDailyUsage({
        provider: 'groq',
        modelId: model.id,
        tokens: totalTokens,
        ...liveLimits,
      });

      return {
        text,
        modelUsed: model.id,
        usage: { promptTokens, outputTokens, totalTokens },
        rateLimits: liveLimits,
      };
    } catch (err) {
      if (err.status && err.status < 500 && err.status !== 429 && err.status !== 404) {
        throw err;
      }
      lastError = err;
    }
  }

  const finalErr = lastError || new Error('Failed to get a response from any Groq model.');
  if (!finalErr.status) finalErr.status = 503;
  throw finalErr;
}
