export class ClientApiError extends Error {
  constructor(status, code, message, retryAfter = null) {
    super(message);
    this.name = 'ClientApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

async function requestJson(url, options = {}) {
  const res = await fetch(url, options);
  let data = null;

  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errBody = data?.error || {};
    throw new ClientApiError(
      res.status,
      errBody.code || 'HTTP_ERROR',
      errBody.message || 'Unable to complete request right now.',
      errBody.retryAfter || null
    );
  }

  return data;
}

export function fetchHealth() {
  return requestJson('/api/health');
}

export function fetchCatalog(params = {}, signal = undefined) {
  const query = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== '') {
      query.set(key, String(val));
    }
  }
  return requestJson(`/api/catalog?${query.toString()}`, { signal });
}

export function fetchSearch({ q, media = 'multi', page = 1 }, signal = undefined) {
  const query = new URLSearchParams({
    q: String(q || ''),
    media,
    page: String(page),
  });
  return requestJson(`/api/search?${query.toString()}`, { signal });
}

export function fetchDetails(media, id, signal = undefined) {
  const query = new URLSearchParams({
    media: String(media),
    id: String(id),
  });
  return requestJson(`/api/details?${query.toString()}`, { signal });
}

export function postRecommend(payload, signal = undefined) {
  return requestJson('/api/recommend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
}
