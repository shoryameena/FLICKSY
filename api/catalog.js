import { LIMITS } from '../lib/config.js';
import {
  ApiError,
  assertMethod,
  createRequestId,
  getQueryParams,
  logRouteEvent,
  sendError,
  sendJson,
} from '../lib/http.js';
import { ALLOWED_SORT_INTENTS } from '../lib/intent.js';
import { getCatalog } from '../lib/tmdb.js';

const ALLOWED_SHELVES = new Set(['trending', 'popular', 'top-rated', 'now-playing', 'upcoming', 'discover']);
const ALLOWED_MEDIA = new Set(['movie', 'tv', 'all']);
const SORT_MAP = Object.freeze({
  popular: 'popular',
  popularity: 'popular',
  top_rated: 'top_rated',
  'top-rated': 'top_rated',
  newest: 'newest',
  relevance: 'relevance',
});

function parseBoundedInt(raw, min, max, label) {
  if (raw === null || raw === '') return null;
  if (!/^-?\d+$/.test(raw)) {
    throw new ApiError(400, 'INVALID_PARAM', `${label} must be an integer.`);
  }
  const value = Number(raw);
  if (value < min || value > max) {
    throw new ApiError(400, 'INVALID_PARAM', `${label} must be between ${min} and ${max}.`);
  }
  return value;
}

export function createCatalogHandler(deps = {}) {
  return async function catalogHandler(req, res) {
    const requestId = createRequestId();
    const startedAt = Date.now();

    try {
      assertMethod(req, ['GET']);
      const params = getQueryParams(req);

      const shelf = (params.get('shelf') || 'trending').trim().toLowerCase();
      if (!ALLOWED_SHELVES.has(shelf)) {
        throw new ApiError(400, 'INVALID_SHELF', 'Shelf must be trending, popular, top-rated, now-playing, upcoming, or discover.');
      }

      const media = (params.get('media') || 'movie').trim().toLowerCase();
      if (!ALLOWED_MEDIA.has(media)) {
        throw new ApiError(400, 'INVALID_MEDIA', 'Media must be movie, tv, or all.');
      }

      const pageRaw = params.get('page') || '1';
      const page = parseBoundedInt(pageRaw, 1, LIMITS.MAX_PAGE, 'page') || 1;

      const maxYear = new Date().getUTCFullYear() + 1;
      const genreRaw = params.get('genre') || '';
      const genres = genreRaw
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 4);

      const yearMin = parseBoundedInt(params.get('yearMin'), LIMITS.MIN_YEAR, maxYear, 'yearMin');
      const yearMax = parseBoundedInt(params.get('yearMax'), LIMITS.MIN_YEAR, maxYear, 'yearMax');

      const runtimeMaxMinutes = parseBoundedInt(params.get('runtimeMax'), 15, 360, 'runtimeMax');

      const minRatingRaw = params.get('minRating');
      let minimumRating = null;
      if (minRatingRaw !== null && minRatingRaw !== '') {
        const ratingNum = Number(minRatingRaw);
        if (!Number.isFinite(ratingNum) || ratingNum < 0 || ratingNum > 9.5) {
          throw new ApiError(400, 'INVALID_PARAM', 'minRating must be between 0 and 9.5.');
        }
        minimumRating = ratingNum;
      }

      const langRaw = params.get('language');
      let language = null;
      if (langRaw !== null && langRaw.trim() !== '') {
        const cleaned = langRaw.trim().toLowerCase();
        if (!/^[a-z]{2}$/.test(cleaned)) {
          throw new ApiError(400, 'INVALID_PARAM', 'language must be a 2-letter ISO code.');
        }
        language = cleaned;
      }

      const sortRaw = (params.get('sort') || 'popular').trim().toLowerCase();
      const sortIntent = SORT_MAP[sortRaw] || (ALLOWED_SORT_INTENTS.includes(sortRaw) ? sortRaw : null);
      if (!sortIntent) {
        throw new ApiError(400, 'INVALID_PARAM', 'Unsupported sort value.');
      }

      const result = await getCatalog(
        {
          shelf,
          media: shelf === 'discover' && media === 'all' ? 'movie' : media,
          page,
          filters: {
            genres,
            yearMin: yearMin && yearMax && yearMin > yearMax ? yearMax : yearMin,
            yearMax: yearMin && yearMax && yearMin > yearMax ? yearMin : yearMax,
            runtimeMaxMinutes,
            language,
            minimumRating,
            sortIntent,
          },
        },
        { fetchImpl: deps.fetchImpl }
      );

      sendJson(
        res,
        200,
        { requestId, ...result },
        { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300' }
      );
      logRouteEvent({ requestId, route: '/api/catalog', status: 200, startedAt });
    } catch (err) {
      sendError(res, err, requestId);
      logRouteEvent({
        requestId,
        route: '/api/catalog',
        status: err?.status || 500,
        startedAt,
        category: err?.code || 'error',
      });
    }
  };
}

export default createCatalogHandler();
