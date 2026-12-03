import {
  ApiError,
  assertMethod,
  createRequestId,
  getQueryParams,
  logRouteEvent,
  sendError,
  sendJson,
} from '../lib/http.js';
import { getTitleDetails } from '../lib/tmdb.js';

export function createDetailsHandler(deps = {}) {
  return async function detailsHandler(req, res) {
    const requestId = createRequestId();
    const startedAt = Date.now();

    try {
      assertMethod(req, ['GET']);
      const params = getQueryParams(req);

      const media = (params.get('media') || '').trim().toLowerCase();
      if (media !== 'movie' && media !== 'tv') {
        throw new ApiError(400, 'INVALID_MEDIA', 'Media query parameter must be movie or tv.');
      }

      const idRaw = (params.get('id') || '').trim();
      if (!/^\d+$/.test(idRaw) || Number(idRaw) <= 0) {
        throw new ApiError(400, 'INVALID_ID', 'ID query parameter must be a positive integer.');
      }

      const result = await getTitleDetails({ media, id: Number(idRaw) }, { fetchImpl: deps.fetchImpl });

      sendJson(
        res,
        200,
        { requestId, ...result },
        { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' }
      );
      logRouteEvent({ requestId, route: '/api/details', status: 200, startedAt });
    } catch (err) {
      sendError(res, err, requestId);
      logRouteEvent({
        requestId,
        route: '/api/details',
        status: err?.status || 500,
        startedAt,
        category: err?.code || 'error',
      });
    }
  };
}

export default createDetailsHandler();
