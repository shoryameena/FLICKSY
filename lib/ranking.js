import { LIMITS, RANKING_WEIGHTS } from './config.js';
import { getGenreDisplayLabel, mapGenreLabelsToTmdbIds } from './genres.js';

const MOOD_SYNONYMS = Object.freeze({
  uplifting: ['uplifting', 'hope', 'hopeful', 'heartwarming', 'joy', 'inspiring', 'warm', 'friendship', 'triumph'],
  clever: ['clever', 'witty', 'smart', 'twist', 'puzzle', 'detective', 'brilliant', 'conspiracy', 'mind'],
  cozy: ['cozy', 'warm', 'gentle', 'charming', 'small town', 'comfort', 'slice of life', 'autumn', 'rainy'],
  dark: ['dark', 'gritty', 'bleak', 'noir', 'sinister', 'shadow', 'murder', 'haunting'],
  tense: ['tense', 'thrilling', 'suspense', 'race against time', 'survival', 'edge', 'hostage'],
  funny: ['funny', 'hilarious', 'comedy', 'absurd', 'satire', 'laughs', 'quirky'],
  emotional: ['emotional', 'moving', 'grief', 'family', 'love', 'tear', 'poignant'],
  'mind-bending': ['reality', 'time', 'memory', 'dream', 'parallel', 'dimension', 'simulation', 'twist'],
  epic: ['epic', 'journey', 'kingdom', 'war', 'quest', 'galaxy', 'empire'],
  chill: ['relax', 'calm', 'slow', 'gentle', 'easy', 'friendship'],
});

const LANGUAGE_LABELS = Object.freeze({
  en: 'English',
  ko: 'Korean',
  ja: 'Japanese',
  fr: 'French',
  es: 'Spanish',
  hi: 'Hindi',
  de: 'German',
  it: 'Italian',
  zh: 'Chinese',
  pt: 'Portuguese',
});

function formatLanguageLabel(code) {
  if (!code) return null;
  return LANGUAGE_LABELS[code.toLowerCase()] || code.toUpperCase();
}

function getMoodTerms(moods) {
  const terms = new Set();
  for (const mood of moods || []) {
    terms.add(mood.toLowerCase());
    const expanded = MOOD_SYNONYMS[mood.toLowerCase()];
    if (expanded) {
      for (const word of expanded) terms.add(word);
    }
  }
  return [...terms];
}

function getTitleRoot(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[:\-–—].*$/, '')
    .replace(/\b(ii|iii|iv|v|part\s*\d+|\d+)\b/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .trim();
}

function matchesHardConstraints(item, criteria, excludedKeys) {
  if (!criteria.mediaTypes.includes(item.mediaType)) return false;
  if (excludedKeys && excludedKeys.has(item.key)) return false;

  if (criteria.yearMin && item.year && item.year < criteria.yearMin) return false;
  if (criteria.yearMax && item.year && item.year > criteria.yearMax) return false;
  if (criteria.language && item.originalLanguage && item.originalLanguage !== criteria.language) {
    return false;
  }
  if (criteria.runtimeMaxMinutes && item.runtimeMinutes && item.runtimeMinutes > criteria.runtimeMaxMinutes) {
    return false;
  }

  // Hard avoid check against mapped genres or explicit overview keywords
  if (criteria.mustAvoid.length > 0) {
    const avoidGenreIds = new Set([
      ...mapGenreLabelsToTmdbIds(criteria.mustAvoid, item.mediaType),
    ]);
    if (item.genreIds.some((id) => avoidGenreIds.has(id))) {
      return false;
    }
    const haystack = `${item.title} ${item.overview || ''}`.toLowerCase();
    for (const term of criteria.mustAvoid) {
      if (term.length >= 4 && haystack.includes(term)) {
        return false;
      }
    }
  }

  return true;
}

function buildGroundedReasons(item, criteria, matchedGenreLabels, matchedMoodTerms, prefMatch) {
  const reasons = [];

  if (matchedGenreLabels.length > 0) {
    reasons.push(`Matches ${matchedGenreLabels.join(' & ')}`);
  } else if (item.genreNames.length > 0) {
    reasons.push(item.genreNames.slice(0, 2).join(' · '));
  }

  if (item.year) {
    if (criteria.yearMin && criteria.yearMax && item.year >= criteria.yearMin && item.year <= criteria.yearMax) {
      reasons.push(`Released ${item.year} (fits ${criteria.yearMin}–${criteria.yearMax})`);
    } else if (criteria.yearMin && item.year >= criteria.yearMin) {
      reasons.push(`Released ${item.year} (${criteria.yearMin}+)`);
    } else if (criteria.yearMax && item.year <= criteria.yearMax) {
      reasons.push(`Released ${item.year} (through ${criteria.yearMax})`);
    } else {
      reasons.push(`${item.mediaType === 'tv' ? 'Series' : 'Film'} · ${item.year}`);
    }
  }

  if (item.runtimeMinutes) {
    if (criteria.runtimeMaxMinutes && item.runtimeMinutes <= criteria.runtimeMaxMinutes) {
      reasons.push(`${item.runtimeMinutes} min (under ${criteria.runtimeMaxMinutes} min)`);
    } else {
      reasons.push(`${item.runtimeMinutes} min`);
    }
  }

  if (criteria.language && item.originalLanguage === criteria.language) {
    reasons.push(`Original language: ${formatLanguageLabel(item.originalLanguage)}`);
  }

  if (item.voteAverage !== null && item.voteCount >= 25) {
    const votesLabel = item.voteCount >= 1000
      ? `${(item.voteCount / 1000).toFixed(1)}k`
      : `${item.voteCount}`;
    reasons.push(`${item.voteAverage.toFixed(1)}★ TMDB (${votesLabel} votes)`);
  }

  if (matchedMoodTerms.length > 0) {
    reasons.push(`Overview reflects "${matchedMoodTerms[0]}" tone`);
  }

  if (prefMatch) {
    reasons.push(prefMatch);
  }

  return reasons.slice(0, 4);
}

/**
 * Deterministically ranks TMDB candidates against parsed criteria and optional browser preferences.
 * Guarantees every item includes evidence-grounded reasons derived strictly from TMDB fields.
 */
export function rankCandidates(candidates, criteria, preferences = null) {
  const excludedKeys = new Set(preferences?.excludedKeys || []);
  const moodTerms = getMoodTerms(criteria.moods);

  const valid = candidates.filter((item) => matchesHardConstraints(item, criteria, excludedKeys));

  const scored = valid.map((item) => {
    let score = 0;

    // 1. Genre alignment
    const targetGenreIds = mapGenreLabelsToTmdbIds(criteria.genres, item.mediaType);
    const matchedGenreLabels = [];
    if (criteria.genres.length > 0) {
      let matches = 0;
      for (const slug of criteria.genres) {
        const ids = mapGenreLabelsToTmdbIds([slug], item.mediaType);
        if (ids.some((id) => item.genreIds.includes(id))) {
          matches += 1;
          matchedGenreLabels.push(getGenreDisplayLabel(slug));
        }
      }
      if (matches > 0) {
        score += (matches / criteria.genres.length) * RANKING_WEIGHTS.GENRE_MATCH;
        if (matches === criteria.genres.length && criteria.genres.length > 1) {
          score += RANKING_WEIGHTS.ALL_GENRES_BONUS;
        }
      } else if (targetGenreIds.length > 0) {
        score -= 8;
      }
    }

    // 2. Era alignment
    if ((criteria.yearMin || criteria.yearMax) && item.year) {
      const withinMin = !criteria.yearMin || item.year >= criteria.yearMin;
      const withinMax = !criteria.yearMax || item.year <= criteria.yearMax;
      if (withinMin && withinMax) {
        score += RANKING_WEIGHTS.ERA_MATCH;
      } else {
        score += RANKING_WEIGHTS.ERA_NEAR_MISS;
      }
    } else if (criteria.sortIntent === 'newest' && item.year) {
      score += Math.max(0, (item.year - 1990) * 0.45);
    }

    // 3. Language & rating & runtime alignment
    if (criteria.language && item.originalLanguage === criteria.language) {
      score += RANKING_WEIGHTS.LANGUAGE_MATCH;
    }

    if (criteria.minimumRating && item.voteAverage !== null) {
      if (item.voteAverage >= criteria.minimumRating) {
        score += RANKING_WEIGHTS.RATING_MATCH;
      } else {
        score -= 10;
      }
    }

    if (criteria.runtimeMaxMinutes && item.runtimeMinutes && item.runtimeMinutes <= criteria.runtimeMaxMinutes) {
      score += RANKING_WEIGHTS.RUNTIME_MATCH;
    }

    // 4. Mood alignment strictly against TMDB overview text
    const matchedMoodTerms = [];
    if (moodTerms.length > 0 && item.overview) {
      const overviewLower = item.overview.toLowerCase();
      for (const term of moodTerms) {
        if (overviewLower.includes(term)) {
          matchedMoodTerms.push(term);
        }
      }
      if (matchedMoodTerms.length > 0) {
        score += Math.min(RANKING_WEIGHTS.MOOD_KEYWORD_MATCH, matchedMoodTerms.length * 3.5);
      }
    }

    // 5. Mild Bayesian rating prior + capped popularity prior
    const v = item.voteCount || 0;
    const r = item.voteAverage ?? 6.2;
    const m = 180;
    const bayesian = (v / (v + m)) * r + (m / (v + m)) * 6.4;
    const bayesianWeight = criteria.sortIntent === 'top_rated' ? 1.5 : 1.0;
    score += Math.min(RANKING_WEIGHTS.BAYESIAN_PRIOR_MAX, Math.max(0, (bayesian - 5.0) * 2.4 * bayesianWeight));

    const popPrior = Math.min(
      RANKING_WEIGHTS.POPULARITY_PRIOR_MAX,
      Math.log10((item.popularity || 0) + 1) * (criteria.sortIntent === 'popular' ? 2.4 : 1.3)
    );
    score += popPrior;

    // 6. Optional mild local preference nudge (strictly small modifier)
    let prefMatch = null;
    if (preferences) {
      let prefDelta = 0;
      const likedSet = new Set(preferences.likedGenres || []);
      const dislikedSet = new Set(preferences.dislikedGenres || []);
      const likedHits = item.genreIds.filter((id) => likedSet.has(id)).length;
      const dislikedHits = item.genreIds.filter((id) => dislikedSet.has(id)).length;

      prefDelta += Math.min(5, likedHits * 2.5);
      prefDelta -= Math.min(6, dislikedHits * 3);

      if (preferences.preferredMediaTypes?.includes(item.mediaType)) {
        prefDelta += 1.5;
      }
      if (item.originalLanguage && preferences.preferredLanguages?.includes(item.originalLanguage)) {
        prefDelta += 1.5;
      }
      const clampedDelta = Math.max(-RANKING_WEIGHTS.LOCAL_PREF_MAX, Math.min(RANKING_WEIGHTS.LOCAL_PREF_MAX, prefDelta));
      score += clampedDelta;
      if (likedHits > 0 && clampedDelta >= 2.5) {
        prefMatch = 'Aligns with your local taste';
      }
    }

    return {
      item,
      baseScore: score,
      reasons: buildGroundedReasons(item, criteria, matchedGenreLabels, matchedMoodTerms, prefMatch),
    };
  });

  // Sort by baseScore first, then apply light diversity pass across franchise roots & years
  scored.sort((a, b) => b.baseScore - a.baseScore || (b.item.voteAverage ?? 0) - (a.item.voteAverage ?? 0));

  const seenRoots = new Map();
  const seenYears = new Map();
  const diversified = scored.map((entry) => {
    let adjusted = entry.baseScore;
    const root = getTitleRoot(entry.item.title);
    if (root) {
      const rootCount = seenRoots.get(root) || 0;
      if (rootCount > 0) adjusted += RANKING_WEIGHTS.DUPLICATE_COLLECTION_PENALTY * rootCount;
      seenRoots.set(root, rootCount + 1);
    }
    if (entry.item.year) {
      const yearCount = seenYears.get(entry.item.year) || 0;
      if (yearCount >= 2) adjusted += RANKING_WEIGHTS.DUPLICATE_YEAR_PENALTY;
      seenYears.set(entry.item.year, yearCount + 1);
    }
    return {
      ...entry.item,
      matchScore: Number(adjusted.toFixed(2)),
      reasons: entry.reasons,
    };
  });

  diversified.sort((a, b) => b.matchScore - a.matchScore);
  return diversified.slice(0, LIMITS.MAX_RECOMMEND_RESULTS);
}

/**
 * Suggests explicit one-tap constraint relaxations when results are empty or sparse.
 * Never alters intent silently — client applies a relaxation only if the user clicks it.
 */
export function buildRelaxationSuggestions(criteria, resultCount) {
  if (resultCount >= 3) return [];
  const suggestions = [];

  if (criteria.runtimeMaxMinutes) {
    suggestions.push({
      id: 'relax-runtime',
      label: `Remove ${criteria.runtimeMaxMinutes}-min runtime cap`,
      patch: { runtimeMaxMinutes: null },
    });
  }
  if (criteria.yearMin || criteria.yearMax) {
    suggestions.push({
      id: 'relax-era',
      label: 'Widen release era to all years',
      patch: { yearMin: null, yearMax: null },
    });
  }
  if (criteria.minimumRating && criteria.minimumRating >= 7) {
    suggestions.push({
      id: 'relax-rating',
      label: 'Lower minimum rating to 6.0+',
      patch: { minimumRating: 6.0 },
    });
  }
  if (criteria.language) {
    suggestions.push({
      id: 'relax-language',
      label: 'Include all languages',
      patch: { language: null },
    });
  }
  if (criteria.mediaTypes.length === 1) {
    suggestions.push({
      id: 'relax-media',
      label: 'Include both Movies & TV Series',
      patch: { mediaTypes: ['movie', 'tv'] },
    });
  }
  if (criteria.genres.length > 1) {
    suggestions.push({
      id: 'relax-genres',
      label: `Broaden to ${getGenreDisplayLabel(criteria.genres[0])} only`,
      patch: { genres: [criteria.genres[0]] },
    });
  }
  return suggestions.slice(0, 4);
}
