/**
 * Centralized server configuration, timeouts, and ranking weights.
 * Reads environment variables dynamically so tests, hot-reloaded .env.local,
 * and serverless cold starts always reflect the current environment.
 */

export const LIMITS = Object.freeze({
  MAX_BODY_BYTES: 16 * 1024,
  MAX_PROMPT_LENGTH: 500,
  MAX_QUERY_LENGTH: 120,
  MAX_PAGE: 20,
  MIN_YEAR: 1900,
  TMDB_TIMEOUT_MS: 8000,
  LLM_TIMEOUT_MS: 10000,
  AI_RATE_LIMIT_MAX: 12,
  AI_RATE_LIMIT_WINDOW_MS: 60 * 1000,
  CATALOG_CACHE_TTL_MS: 5 * 60 * 1000,
  CONFIG_CACHE_TTL_MS: 24 * 60 * 60 * 1000,
  MAX_RECOMMEND_RESULTS: 18,
  MAX_DISCOVER_PAGES_PER_MEDIA: 2,
});

/**
 * Centralized deterministic ranking weights.
 * Hard constraints dominate; popularity is a mild prior so intent wins.
 */
export const RANKING_WEIGHTS = Object.freeze({
  GENRE_MATCH: 34,
  ALL_GENRES_BONUS: 12,
  ERA_MATCH: 18,
  ERA_NEAR_MISS: 6,
  LANGUAGE_MATCH: 12,
  RATING_MATCH: 10,
  RUNTIME_MATCH: 10,
  MOOD_KEYWORD_MATCH: 10,
  BAYESIAN_PRIOR_MAX: 12,
  POPULARITY_PRIOR_MAX: 5,
  LOCAL_PREF_MAX: 8,
  AVOID_PENALTY: -60,
  DUPLICATE_YEAR_PENALTY: -3,
  DUPLICATE_COLLECTION_PENALTY: -14,
});

export const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
export const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';

export const DEFAULT_IMAGE_CONFIG = Object.freeze({
  secureBaseUrl: 'https://image.tmdb.org/t/p/',
  posterSizes: ['w185', 'w342', 'w500', 'w780', 'original'],
  backdropSizes: ['w300', 'w780', 'w1280', 'original'],
});

export function getEnvConfig() {
  const tmdbToken = (process.env.TMDB_READ_ACCESS_TOKEN || '').trim();
  const tmdbApiKey = (process.env.TMDB_API_KEY || '').trim();
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  const groqModel = (process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL).trim() || DEFAULT_GROQ_MODEL;

  return {
    tmdbToken,
    tmdbApiKey,
    tmdbConfigured: Boolean(tmdbToken || tmdbApiKey),
    groqKey,
    groqModel,
    aiProvider: groqKey ? 'groq' : null,
    aiConfigured: Boolean(groqKey),
    defaultRegion: (process.env.FLICKSY_DEFAULT_REGION || 'US').trim().toUpperCase(),
    defaultLanguage: (process.env.FLICKSY_DEFAULT_LANGUAGE || 'en-US').trim(),
  };
}
