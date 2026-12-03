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
import { searchTitles } from '../lib/tmdb.js';

const ALLOWED_SEARCH_MEDIA = new Set(['multi', 'movie', 'tv']);

export function createSearchHandler(deps = {}) {
  return async function searchHandler(req, res) {
    const requestId = createRequestId();
    const startedAt = Date.now();

    try {
      assertMethod(req, ['GET']);
      const params = getQueryParams(req);

      const query = (params.get('q') || '').trim();
      if (!query) {
        throw new ApiError(400, 'EMPTY_QUERY', 'Search query "q" is required.');
      }
      if (query.length > LIMITS.MAX_QUERY_LENGTH) {
        throw new ApiError(
          400,
          'QUERY_TOO_LONG',
          `Search query must be ${LIMITS.MAX_QUERY_LENGTH} characters or fewer.`
        );
      }

      const media = (params.get('media') || 'multi').trim().toLowerCase();
      if (!ALLOWED_SEARCH_MEDIA.has(media)) {
        throw new ApiError(400, 'INVALID_MEDIA', 'Media must be multi, movie, or tv.');
      }

      const pageRaw = params.get('page') || '1';
      if (!/^\d+$/.test(pageRaw)) {
        throw new ApiError(400, 'INVALID_PAGE', 'Page must be a positive integer.');
      }
      const page = Number(pageRaw);
      if (page < 1 || page > LIMITS.MAX_PAGE) {
        throw new ApiError(400, 'INVALID_PAGE', `Page must be between 1 and ${LIMITS.MAX_PAGE}.`);
      }

      const result = await searchTitles({ query, media, page }, { fetchImpl: deps.fetchImpl });

      sendJson(res, 200, { requestId, ...result });
      logRouteEvent({ requestId, route: '/api/search', status: 200, startedAt });
    } catch (err) {
      sendError(res, err, requestId);
      logRouteEvent({
        requestId,
        route: '/api/search',
        status: err?.status || 500,
        startedAt,
        category: err?.code || 'error',
      });
    }
  };
}

export default createSearchHandler();
