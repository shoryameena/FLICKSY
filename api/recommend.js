import { LIMITS } from '../lib/config.js';
import {
  ApiError,
  assertMethod,
  createRequestId,
  enforceRateLimit,
  getClientIp,
  logRouteEvent,
  readJsonBody,
  sendError,
  sendJson,
} from '../lib/http.js';
import { sanitizeClientPreferences, validateAndSanitizeIntent } from '../lib/intent.js';
import { parsePromptToIntent } from '../lib/llm.js';
import { buildRelaxationSuggestions, rankCandidates } from '../lib/ranking.js';
import { discoverForCriteria } from '../lib/tmdb.js';

export function createRecommendHandler(deps = {}) {
  return async function recommendHandler(req, res) {
    const requestId = createRequestId();
    const startedAt = Date.now();

    try {
      assertMethod(req, ['POST']);
      const clientIp = getClientIp(req);
      enforceRateLimit(`recommend:${clientIp}`);

      const body = await readJsonBody(req);
      const hasOverride = body.criteriaOverride && typeof body.criteriaOverride === 'object';
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';

      if (!hasOverride) {
        if (!prompt) {
          throw new ApiError(400, 'EMPTY_PROMPT', 'Describe what you are in the mood for first.');
        }
        if (prompt.length > LIMITS.MAX_PROMPT_LENGTH) {
          throw new ApiError(
            400,
            'PROMPT_TOO_LONG',
            `Please keep your request under ${LIMITS.MAX_PROMPT_LENGTH} characters.`
          );
        }
      }

      const preferences = sanitizeClientPreferences(body.preferences);

      let criteria;
      let aiProvider = null;

      if (hasOverride) {
        criteria = validateAndSanitizeIntent(body.criteriaOverride);
      } else {
        const parsed = await parsePromptToIntent(prompt, { fetchImpl: deps.fetchImpl });
        criteria = parsed.criteria;
        aiProvider = parsed.provider;
      }

      // If the LLM explicitly requests clarification and parsed zero concrete constraints,
      // return the clarification question cleanly before querying TMDB.
      if (
        criteria.clarificationNeeded &&
        criteria.genres.length === 0 &&
        criteria.moods.length === 0 &&
        !criteria.yearMin &&
        !criteria.yearMax &&
        !criteria.language &&
        !criteria.runtimeMaxMinutes
      ) {
        sendJson(res, 200, {
          requestId,
          aiProvider,
          criteria,
          items: [],
          totalCandidates: 0,
          relaxationSuggestions: [],
        });
        logRouteEvent({ requestId, route: '/api/recommend', status: 200, startedAt, category: 'clarify' });
        return;
      }

      const { imageConfig, candidates } = await discoverForCriteria(criteria, {
        fetchImpl: deps.fetchImpl,
      });

      const ranked = rankCandidates(candidates, criteria, preferences);
      const relaxationSuggestions = buildRelaxationSuggestions(criteria, ranked.length);

      sendJson(res, 200, {
        requestId,
        aiProvider,
        criteria,
        imageConfig,
        items: ranked,
        totalCandidates: candidates.length,
        relaxationSuggestions,
      });
      logRouteEvent({ requestId, route: '/api/recommend', status: 200, startedAt });
    } catch (err) {
      sendError(res, err, requestId);
      logRouteEvent({
        requestId,
        route: '/api/recommend',
        status: err?.status || 500,
        startedAt,
        category: err?.code || 'error',
      });
    }
  };
}

export default createRecommendHandler();
