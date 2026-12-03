import { getEnvConfig } from '../lib/config.js';
import { assertMethod, createRequestId, logRouteEvent, sendError, sendJson } from '../lib/http.js';

export async function handler(req, res) {
  const requestId = createRequestId();
  const startedAt = Date.now();

  try {
    assertMethod(req, ['GET']);
    const env = getEnvConfig();

    sendJson(res, 200, {
      ok: true,
      status: 'ok',
      timestamp: new Date().toISOString(),
      capabilities: {
        tmdbConfigured: env.tmdbConfigured,
        aiConfigured: env.aiConfigured,
        aiProvider: env.aiProvider,
      },
    });
    logRouteEvent({ requestId, route: '/api/health', status: 200, startedAt });
  } catch (err) {
    sendError(res, err, requestId);
    logRouteEvent({
      requestId,
      route: '/api/health',
      status: err?.status || 500,
      startedAt,
      category: err?.code || 'error',
    });
  }
}

export default handler;
