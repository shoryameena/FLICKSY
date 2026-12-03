import { DEFAULT_IMAGE_CONFIG, LIMITS, TMDB_BASE_URL, getEnvConfig } from './config.js';
import { mapGenreLabelsToTmdbIds } from './genres.js';
import { ApiError } from './http.js';
import { normalizeDetails, normalizeTitle } from './normalize.js';

const responseCache = new Map();

function getCached(key) {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value, ttlMs) {
  if (ttlMs <= 0) return;
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
  if (responseCache.size > 200) {
    const firstKey = responseCache.keys().next().value;
    if (firstKey) responseCache.delete(firstKey);
  }
}

export function clearTmdbCacheForTest() {
  responseCache.clear();
}

export function buildDiscoverParams(criteria, mediaType, page = 1) {
  const params = new URLSearchParams();
  params.set('page', String(Math.min(LIMITS.MAX_PAGE, Math.max(1, page))));
  params.set('include_adult', 'false');

  const sortMap = {
    relevance: 'popularity.desc',
    popular: 'popularity.desc',
    top_rated: 'vote_average.desc',
    newest: mediaType === 'tv' ? 'first_air_date.desc' : 'primary_release_date.desc',
  };
  params.set('sort_by', sortMap[criteria.sortIntent] || 'popularity.desc');

  // Avoid sparse unknown titles when sorting by rating
  if (criteria.sortIntent === 'top_rated' || criteria.minimumRating) {
    params.set('vote_count.gte', criteria.sortIntent === 'top_rated' ? '150' : '40');
  }

  const genreIds = mapGenreLabelsToTmdbIds(criteria.genres, mediaType);
  if (genreIds.length > 0) {
    // Use OR (|) when >2 genres so multi-genre moods aren't overly empty, AND (,) for 1-2
    params.set('with_genres', genreIds.join(genreIds.length > 2 ? '|' : ','));
  }

  if (criteria.mustAvoid?.length) {
    const avoidIds = mapGenreLabelsToTmdbIds(criteria.mustAvoid, mediaType);
    if (avoidIds.length > 0) {
      params.set('without_genres', avoidIds.join(','));
    }
  }

  if (criteria.yearMin) {
    const key = mediaType === 'tv' ? 'first_air_date.gte' : 'primary_release_date.gte';
    params.set(key, `${criteria.yearMin}-01-01`);
  }
  if (criteria.yearMax) {
    const key = mediaType === 'tv' ? 'first_air_date.lte' : 'primary_release_date.lte';
    params.set(key, `${criteria.yearMax}-12-31`);
  }
  if (criteria.runtimeMaxMinutes) {
    params.set('with_runtime.lte', String(criteria.runtimeMaxMinutes));
  }
  if (criteria.language) {
    params.set('with_original_language', criteria.language);
  }
  if (criteria.minimumRating !== null && criteria.minimumRating !== undefined) {
    params.set('vote_average.gte', String(criteria.minimumRating));
  }

  return params;
}

export async function fetchTmdb(path, searchParams = new URLSearchParams(), options = {}) {
  const {
    cacheTtlMs = 0,
    fetchImpl = globalThis.fetch,
    timeoutMs = LIMITS.TMDB_TIMEOUT_MS,
  } = options;

  const env = getEnvConfig();
  if (!env.tmdbConfigured) {
    throw new ApiError(
      503,
      'TMDB_UNCONFIGURED',
      'Catalog service is not configured yet. Set TMDB_READ_ACCESS_TOKEN or TMDB_API_KEY on the server.'
    );
  }

  const params = searchParams instanceof URLSearchParams
    ? new URLSearchParams(searchParams)
    : new URLSearchParams(searchParams);

  if (!params.has('language')) {
    params.set('language', env.defaultLanguage || 'en-US');
  }

  const cacheKey = `${path}?${params.toString()}`;
  if (cacheTtlMs > 0) {
    const cached = getCached(cacheKey);
    if (cached) return cached;
  }

  if (!env.tmdbToken && env.tmdbApiKey) {
    params.set('api_key', env.tmdbApiKey);
  }

  const url = `${TMDB_BASE_URL}${path}?${params.toString()}`;
  const headers = { Accept: 'application/json' };
  if (env.tmdbToken) {
    headers.Authorization = `Bearer ${env.tmdbToken}`;
  }

  let res;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      res = await fetchImpl(url, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
      break;
    } catch (err) {
      if (attempt === 0) continue;
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new ApiError(504, 'TMDB_TIMEOUT', 'Catalog provider timed out. Please retry.');
      }
      throw new ApiError(502, 'TMDB_NETWORK_ERROR', 'Unable to reach catalog provider right now.');
    }
  }

  if (res.status === 429) {
    const retryAfterHeader = Number(res.headers?.get?.('retry-after'));
    const retryAfter = Number.isFinite(retryAfterHeader) && retryAfterHeader > 0 ? retryAfterHeader : 3;
    throw new ApiError(
      429,
      'TMDB_RATE_LIMITED',
      'Catalog provider is busy. Please wait a moment and retry.',
      { retryAfter }
    );
  }

  if (res.status === 401 || res.status === 403) {
    throw new ApiError(502, 'TMDB_AUTH_ERROR', 'Catalog provider rejected server credentials.');
  }

  if (res.status === 404) {
    throw new ApiError(404, 'NOT_FOUND', 'Requested title could not be found in TMDB.');
  }

  if (!res.ok) {
    throw new ApiError(502, 'TMDB_UPSTREAM_ERROR', 'Catalog provider returned an unexpected error.');
  }

  let data;
  try {
    data = await res.json();
  } catch {
    throw new ApiError(502, 'TMDB_BAD_JSON', 'Catalog provider returned unreadable data.');
  }

  setCached(cacheKey, data, cacheTtlMs);
  return data;
}

export async function getImageConfig(options = {}) {
  try {
    const data = await fetchTmdb('/configuration', new URLSearchParams(), {
      ...options,
      cacheTtlMs: LIMITS.CONFIG_CACHE_TTL_MS,
    });
    const images = data?.images || {};
    return {
      secureBaseUrl: images.secure_base_url || DEFAULT_IMAGE_CONFIG.secureBaseUrl,
      posterSizes: Array.isArray(images.poster_sizes) && images.poster_sizes.length
        ? images.poster_sizes
        : DEFAULT_IMAGE_CONFIG.posterSizes,
      backdropSizes: Array.isArray(images.backdrop_sizes) && images.backdrop_sizes.length
        ? images.backdrop_sizes
        : DEFAULT_IMAGE_CONFIG.backdropSizes,
    };
  } catch {
    return DEFAULT_IMAGE_CONFIG;
  }
}

export async function getCatalog({ shelf = 'trending', media = 'movie', page = 1, filters = null }, options = {}) {
  const safePage = Math.min(LIMITS.MAX_PAGE, Math.max(1, Number(page) || 1));
  const env = getEnvConfig();
  let path = null;
  let params = new URLSearchParams();
  let forcedMedia = media === 'tv' ? 'tv' : media === 'movie' ? 'movie' : null;
  let note = null;

  if (shelf === 'discover') {
    const targetMedia = media === 'tv' ? 'tv' : 'movie';
    forcedMedia = targetMedia;
    path = `/discover/${targetMedia}`;
    params = buildDiscoverParams(
      {
        genres: filters?.genres || [],
        yearMin: filters?.yearMin || null,
        yearMax: filters?.yearMax || null,
        runtimeMaxMinutes: filters?.runtimeMaxMinutes || null,
        language: filters?.language || null,
        minimumRating: filters?.minimumRating ?? null,
        mustAvoid: [],
        sortIntent: filters?.sortIntent || 'popular',
      },
      targetMedia,
      safePage
    );
  } else if (shelf === 'trending') {
    const mediaPath = media === 'tv' ? 'tv' : media === 'movie' ? 'movie' : 'all';
    path = `/trending/${mediaPath}/day`;
    params.set('page', String(safePage));
  } else if (shelf === 'popular') {
    forcedMedia = media === 'tv' ? 'tv' : 'movie';
    path = `/${forcedMedia}/popular`;
    params.set('page', String(safePage));
  } else if (shelf === 'top-rated') {
    forcedMedia = media === 'tv' ? 'tv' : 'movie';
    path = `/${forcedMedia}/top_rated`;
    params.set('page', String(safePage));
  } else if (shelf === 'now-playing') {
    if (media === 'tv') {
      forcedMedia = 'tv';
      path = '/tv/on_the_air';
      note = 'Showing TV series currently on the air.';
    } else {
      forcedMedia = 'movie';
      path = '/movie/now_playing';
      params.set('region', env.defaultRegion);
    }
    params.set('page', String(safePage));
  } else if (shelf === 'upcoming') {
    if (media === 'tv') {
      forcedMedia = 'tv';
      path = '/tv/airing_today';
      note = 'Showing TV series airing today.';
    } else {
      forcedMedia = 'movie';
      path = '/movie/upcoming';
      params.set('region', env.defaultRegion);
    }
    params.set('page', String(safePage));
  } else {
    throw new ApiError(400, 'INVALID_SHELF', 'Unsupported catalog shelf.');
  }

  const [raw, imageConfig] = await Promise.all([
    fetchTmdb(path, params, { ...options, cacheTtlMs: LIMITS.CATALOG_CACHE_TTL_MS }),
    getImageConfig(options),
  ]);

  const items = (Array.isArray(raw?.results) ? raw.results : [])
    .map((entry) => normalizeTitle(entry, forcedMedia))
    .filter(Boolean);

  return {
    shelf,
    media: forcedMedia || media,
    page: raw?.page || safePage,
    totalPages: Math.min(LIMITS.MAX_PAGE, raw?.total_pages || 1),
    totalResults: raw?.total_results || items.length,
    note,
    imageConfig,
    items,
  };
}

export async function searchTitles({ query, media = 'multi', page = 1 }, options = {}) {
  const safePage = Math.min(LIMITS.MAX_PAGE, Math.max(1, Number(page) || 1));
  const safeMedia = ['multi', 'movie', 'tv'].includes(media) ? media : 'multi';

  const params = new URLSearchParams({
    query: query.trim(),
    include_adult: 'false',
    page: String(safePage),
  });

  const [raw, imageConfig] = await Promise.all([
    fetchTmdb(`/search/${safeMedia}`, params, { ...options, cacheTtlMs: 60 * 1000 }),
    getImageConfig(options),
  ]);

  const forcedMedia = safeMedia === 'multi' ? null : safeMedia;
  const items = (Array.isArray(raw?.results) ? raw.results : [])
    .map((entry) => normalizeTitle(entry, forcedMedia))
    .filter(Boolean);

  return {
    query: query.trim(),
    media: safeMedia,
    page: raw?.page || safePage,
    totalPages: Math.min(LIMITS.MAX_PAGE, raw?.total_pages || 1),
    totalResults: raw?.total_results || items.length,
    imageConfig,
    items,
  };
}

export async function getTitleDetails({ media, id }, options = {}) {
  if (media !== 'movie' && media !== 'tv') {
    throw new ApiError(400, 'INVALID_MEDIA', 'Media type must be movie or tv.');
  }
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    throw new ApiError(400, 'INVALID_ID', 'Title ID must be a positive integer.');
  }

  const params = new URLSearchParams({
    append_to_response: 'videos,credits',
  });

  const [raw, imageConfig] = await Promise.all([
    fetchTmdb(`/${media}/${numericId}`, params, { ...options, cacheTtlMs: LIMITS.CATALOG_CACHE_TTL_MS }),
    getImageConfig(options),
  ]);

  const item = normalizeDetails(raw, media);
  if (!item) {
    throw new ApiError(404, 'NOT_FOUND', 'Requested title could not be found.');
  }

  return {
    imageConfig,
    item,
  };
}

export async function discoverForCriteria(criteria, options = {}) {
  const imageConfig = await getImageConfig(options);
  const requests = [];

  for (const mediaType of criteria.mediaTypes) {
    for (let page = 1; page <= LIMITS.MAX_DISCOVER_PAGES_PER_MEDIA; page += 1) {
      const params = buildDiscoverParams(criteria, mediaType, page);
      requests.push(
        fetchTmdb(`/discover/${mediaType}`, params, {
          ...options,
          cacheTtlMs: LIMITS.CATALOG_CACHE_TTL_MS,
        }).then((data) =>
          (Array.isArray(data?.results) ? data.results : [])
            .map((raw) => normalizeTitle(raw, mediaType))
            .filter(Boolean)
        )
      );
    }
  }

  const batches = await Promise.all(requests);
  const deduped = new Map();
  for (const batch of batches) {
    for (const item of batch) {
      if (!deduped.has(item.key)) {
        deduped.set(item.key, item);
      }
    }
  }

  return {
    imageConfig,
    candidates: [...deduped.values()],
  };
}
