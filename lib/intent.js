import { LIMITS } from './config.js';
import { CANONICAL_GENRE_SLUGS, normalizeGenreSlug } from './genres.js';

export const ALLOWED_SORT_INTENTS = Object.freeze([
  'relevance',
  'top_rated',
  'newest',
  'popular',
]);

export const INTENT_JSON_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  properties: {
    mediaTypes: {
      type: 'array',
      items: { type: 'string', enum: ['movie', 'tv'] },
    },
    genres: {
      type: 'array',
      items: { type: 'string' },
    },
    moods: {
      type: 'array',
      items: { type: 'string' },
    },
    yearMin: { type: ['integer', 'null'] },
    yearMax: { type: ['integer', 'null'] },
    runtimeMaxMinutes: { type: ['integer', 'null'] },
    language: { type: ['string', 'null'] },
    minimumRating: { type: ['number', 'null'] },
    region: { type: ['string', 'null'] },
    mustAvoid: {
      type: 'array',
      items: { type: 'string' },
    },
    sortIntent: {
      type: 'string',
      enum: ['relevance', 'top_rated', 'newest', 'popular'],
    },
    clarificationNeeded: { type: 'boolean' },
    clarificationQuestion: { type: ['string', 'null'] },
  },
  required: [
    'mediaTypes',
    'genres',
    'moods',
    'yearMin',
    'yearMax',
    'runtimeMaxMinutes',
    'language',
    'minimumRating',
    'region',
    'mustAvoid',
    'sortIntent',
    'clarificationNeeded',
    'clarificationQuestion',
  ],
});

function clampInt(val, min, max) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (rounded < min || rounded > max) {
    return Math.min(max, Math.max(min, rounded));
  }
  return rounded;
}

function sanitizeSafeToken(value, maxLen = 28) {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, ' ');
  if (!cleaned) return null;
  return cleaned.slice(0, maxLen);
}

/**
 * Validates and normalizes untrusted AI or client criteria JSON into safe server bounds.
 * Unknown fields are stripped. Conflicting year bounds are automatically reconciled.
 */
export function validateAndSanitizeIntent(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const maxYear = new Date().getUTCFullYear() + 1;

  const rawMedia = Array.isArray(input.mediaTypes) ? input.mediaTypes : [];
  const mediaTypes = [...new Set(rawMedia.filter((m) => m === 'movie' || m === 'tv'))];
  if (mediaTypes.length === 0) {
    mediaTypes.push('movie', 'tv');
  }

  const rawGenres = Array.isArray(input.genres) ? input.genres : [];
  const genres = [];
  for (const g of rawGenres) {
    const slug = normalizeGenreSlug(String(g));
    if (slug && CANONICAL_GENRE_SLUGS.includes(slug) && !genres.includes(slug)) {
      genres.push(slug);
      if (genres.length >= 4) break;
    }
  }

  const rawMoods = Array.isArray(input.moods) ? input.moods : [];
  const moods = [];
  for (const m of rawMoods) {
    const token = sanitizeSafeToken(m, 24);
    if (token && !moods.includes(token)) {
      moods.push(token);
      if (moods.length >= 5) break;
    }
  }

  let yearMin = clampInt(input.yearMin, LIMITS.MIN_YEAR, maxYear);
  let yearMax = clampInt(input.yearMax, LIMITS.MIN_YEAR, maxYear);
  if (yearMin !== null && yearMax !== null && yearMin > yearMax) {
    [yearMin, yearMax] = [yearMax, yearMin];
  }

  const runtimeMaxMinutes = clampInt(input.runtimeMaxMinutes, 15, 360);

  let language = null;
  if (typeof input.language === 'string') {
    const lang = input.language.trim().toLowerCase().slice(0, 2);
    if (/^[a-z]{2}$/.test(lang)) {
      language = lang;
    }
  }

  let minimumRating = null;
  if (input.minimumRating !== null && input.minimumRating !== undefined && input.minimumRating !== '') {
    const ratingNum = Number(input.minimumRating);
    if (Number.isFinite(ratingNum)) {
      minimumRating = Number(Math.min(9.5, Math.max(0, ratingNum)).toFixed(1));
    }
  }

  let region = null;
  if (typeof input.region === 'string') {
    const reg = input.region.trim().toUpperCase().slice(0, 2);
    if (/^[A-Z]{2}$/.test(reg)) {
      region = reg;
    }
  }

  const rawAvoid = Array.isArray(input.mustAvoid) ? input.mustAvoid : [];
  const mustAvoid = [];
  for (const item of rawAvoid) {
    const token = sanitizeSafeToken(item, 28);
    if (token && !mustAvoid.includes(token)) {
      mustAvoid.push(token);
      if (mustAvoid.length >= 5) break;
    }
  }

  const sortIntent = ALLOWED_SORT_INTENTS.includes(input.sortIntent)
    ? input.sortIntent
    : 'relevance';

  const clarificationNeeded = Boolean(input.clarificationNeeded);
  const clarificationQuestion =
    clarificationNeeded && typeof input.clarificationQuestion === 'string' && input.clarificationQuestion.trim()
      ? input.clarificationQuestion.trim().slice(0, 180)
      : null;

  return {
    mediaTypes,
    genres,
    moods,
    yearMin,
    yearMax,
    runtimeMaxMinutes,
    language,
    minimumRating,
    region,
    mustAvoid,
    sortIntent,
    clarificationNeeded: Boolean(clarificationNeeded && clarificationQuestion),
    clarificationQuestion,
  };
}

export function sanitizeClientPreferences(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const toIdArray = (arr) =>
    Array.isArray(arr)
      ? [...new Set(arr.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 10)
      : [];
  const toStringArray = (arr, pattern, maxLen) =>
    Array.isArray(arr)
      ? [...new Set(arr.filter((v) => typeof v === 'string' && pattern.test(v.trim())).map((v) => v.trim()))].slice(0, maxLen)
      : [];

  return {
    likedGenres: toIdArray(raw.likedGenres),
    dislikedGenres: toIdArray(raw.dislikedGenres),
    preferredMediaTypes: toStringArray(raw.preferredMediaTypes, /^(movie|tv)$/, 2),
    preferredLanguages: toStringArray(raw.preferredLanguages, /^[a-z]{2}$/, 4),
    excludedKeys: toStringArray(raw.excludedKeys, /^(movie|tv):\d+$/, 50),
  };
}
