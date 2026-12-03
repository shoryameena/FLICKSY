import crypto from 'node:crypto';
import { LIMITS } from './config.js';

const rateBuckets = new Map();

export class ApiError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = extra.retryAfter ?? null;
  }
}

export function createRequestId() {
  return crypto.randomUUID();
}

export function logRouteEvent({ requestId, route, status, startedAt, category = 'ok' }) {
  const latencyMs = Math.max(0, Date.now() - startedAt);
  // Deliberately log only operational metadata — never prompts, queries, or secrets.
  console.info(
    JSON.stringify({
      ts: new Date().toISOString(),
      requestId,
      route,
      status,
      latencyMs,
      category,
    })
  );
}

export function sendJson(res, status, payload, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined && v !== null) {
      res.setHeader(k, String(v));
    }
  }
  res.end(JSON.stringify(payload));
}

export function sendError(res, err, requestId) {
  const isApi = err instanceof ApiError;
  const status = isApi ? err.status : 500;
  const code = isApi ? err.code : 'INTERNAL_ERROR';
  const message = isApi
    ? err.message
    : 'Something went wrong on our server. Please try again shortly.';

  const headers = {};
  if (isApi && err.retryAfter) {
    headers['Retry-After'] = String(err.retryAfter);
  }

  sendJson(
    res,
    status,
    {
      error: {
        code,
        message,
        requestId,
        ...(isApi && err.retryAfter ? { retryAfter: err.retryAfter } : {}),
      },
    },
    headers
  );
}

export function assertMethod(req, allowedMethods) {
  const method = (req.method || 'GET').toUpperCase();
  if (!allowedMethods.includes(method)) {
    throw new ApiError(405, 'METHOD_NOT_ALLOWED', `Method ${method} is not allowed.`);
  }
}

export function getQueryParams(req) {
  const rawUrl = req.url || '/';
  const parsed = new URL(rawUrl, 'http://localhost');
  return parsed.searchParams;
}

export async function readJsonBody(req, maxBytes = LIMITS.MAX_BODY_BYTES) {
  // Vercel Node runtime may pre-parse req.body
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      const approx = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
      if (approx > maxBytes) {
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds allowed size.');
      }
      return req.body;
    }
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds allowed size.');
      }
      try {
        return JSON.parse(req.body);
      } catch {
        throw new ApiError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
      }
    }
  }

  const contentType = String(req.headers?.['content-type'] || '').toLowerCase();
  if (contentType && !contentType.includes('application/json')) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json.');
  }

  const chunks = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds allowed size.');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    throw new ApiError(400, 'EMPTY_BODY', 'Request body cannot be empty.');
  }

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ApiError(400, 'INVALID_BODY', 'Request body must be a JSON object.');
    }
    return parsed;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }
}

export function getClientIp(req) {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'local';
}

export function enforceRateLimit(key, max = LIMITS.AI_RATE_LIMIT_MAX, windowMs = LIMITS.AI_RATE_LIMIT_WINDOW_MS) {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= max) {
    const oldest = timestamps[0];
    const retryAfter = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    throw new ApiError(
      429,
      'RATE_LIMITED',
      'Too many AI recommendation requests. Please wait a moment or refine filters manually.',
      { retryAfter }
    );
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);

  // Opportunistic pruning so map stays bounded
  if (rateBuckets.size > 500) {
    for (const [bucketKey, list] of rateBuckets.entries()) {
      if (list.every((ts) => now - ts >= windowMs)) {
        rateBuckets.delete(bucketKey);
      }
    }
  }
}

export function resetRateLimitsForTest() {
  rateBuckets.clear();
}
