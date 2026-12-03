/**
 * Canonical TMDB Genre registry + deterministic label/slug <-> TMDB ID mapping.
 * Covers both Movie and TV genre IDs, including combined TV genres (e.g. 10765 Sci-Fi & Fantasy).
 */

export const MOVIE_GENRES = Object.freeze({
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Science Fiction',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
});

export const TV_GENRES = Object.freeze({
  10759: 'Action & Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  10762: 'Kids',
  9648: 'Mystery',
  10763: 'News',
  10764: 'Reality',
  10765: 'Sci-Fi & Fantasy',
  10766: 'Soap',
  10767: 'Talk',
  10768: 'War & Politics',
  37: 'Western',
});

export const ALL_GENRE_NAMES = Object.freeze({
  ...MOVIE_GENRES,
  ...TV_GENRES,
});

export const CANONICAL_GENRE_SLUGS = Object.freeze([
  'action',
  'adventure',
  'animation',
  'comedy',
  'crime',
  'documentary',
  'drama',
  'family',
  'fantasy',
  'history',
  'horror',
  'kids',
  'music',
  'mystery',
  'romance',
  'sci-fi',
  'thriller',
  'war',
  'western',
]);

const SLUG_TO_TMDB = Object.freeze({
  action: { movie: [28], tv: [10759], label: 'Action' },
  adventure: { movie: [12], tv: [10759], label: 'Adventure' },
  animation: { movie: [16], tv: [16], label: 'Animation' },
  anime: { movie: [16], tv: [16], label: 'Animation' },
  comedy: { movie: [35], tv: [35], label: 'Comedy' },
  crime: { movie: [80], tv: [80], label: 'Crime' },
  documentary: { movie: [99], tv: [99], label: 'Documentary' },
  drama: { movie: [18], tv: [18], label: 'Drama' },
  family: { movie: [10751], tv: [10751], label: 'Family' },
  fantasy: { movie: [14], tv: [10765], label: 'Fantasy' },
  history: { movie: [36], tv: [10768], label: 'History' },
  horror: { movie: [27], tv: [9648], label: 'Horror' },
  kids: { movie: [10751], tv: [10762], label: 'Kids' },
  music: { movie: [10402], tv: [10402], label: 'Music' },
  musical: { movie: [10402], tv: [10402], label: 'Music' },
  mystery: { movie: [9648], tv: [9648], label: 'Mystery' },
  romance: { movie: [10749], tv: [18], label: 'Romance' },
  romcom: { movie: [10749, 35], tv: [35, 18], label: 'Romance & Comedy' },
  'sci-fi': { movie: [878], tv: [10765], label: 'Sci-Fi' },
  scifi: { movie: [878], tv: [10765], label: 'Sci-Fi' },
  'science fiction': { movie: [878], tv: [10765], label: 'Sci-Fi' },
  'sci-fi & fantasy': { movie: [878, 14], tv: [10765], label: 'Sci-Fi & Fantasy' },
  'action & adventure': { movie: [28, 12], tv: [10759], label: 'Action & Adventure' },
  thriller: { movie: [53], tv: [80, 9648], label: 'Thriller' },
  suspense: { movie: [53, 9648], tv: [9648, 80], label: 'Suspense' },
  war: { movie: [10752], tv: [10768], label: 'War' },
  'war & politics': { movie: [10752], tv: [10768], label: 'War & Politics' },
  western: { movie: [37], tv: [37], label: 'Western' },
});

const ALIAS_TO_CANONICAL = Object.freeze({
  'science fiction': 'sci-fi',
  'science-fiction': 'sci-fi',
  scifi: 'sci-fi',
  'sci fi': 'sci-fi',
  'sci-fi & fantasy': 'sci-fi',
  'action & adventure': 'action',
  'war & politics': 'war',
  anime: 'animation',
  animated: 'animation',
  doc: 'documentary',
  docs: 'documentary',
  documentaries: 'documentary',
  suspense: 'thriller',
  romantic: 'romance',
  musical: 'music',
  historical: 'history',
  mystery: 'mystery',
  whodunit: 'mystery',
  funny: 'comedy',
  scary: 'horror',
  spooky: 'horror',
});

export function normalizeGenreSlug(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  if (ALIAS_TO_CANONICAL[cleaned]) return ALIAS_TO_CANONICAL[cleaned];
  if (SLUG_TO_TMDB[cleaned]) return cleaned;
  return null;
}

const CROSS_MEDIA_ID_BRIDGE = Object.freeze({
  movie: {
    10759: [28, 12],
    10765: [878, 14],
    10768: [10752, 36],
    10762: [10751],
  },
  tv: {
    28: [10759],
    12: [10759],
    878: [10765],
    14: [10765],
    53: [80, 9648],
    27: [9648],
    10749: [18],
    10752: [10768],
    36: [10768],
  },
});

export function mapGenreLabelsToTmdbIds(labels, mediaType = 'movie') {
  const ids = new Set();
  const validTable = mediaType === 'tv' ? TV_GENRES : MOVIE_GENRES;
  const bridge = CROSS_MEDIA_ID_BRIDGE[mediaType] || {};

  for (const label of labels || []) {
    if (
      (typeof label === 'number' && Number.isInteger(label)) ||
      (typeof label === 'string' && /^\d+$/.test(label.trim()))
    ) {
      const numeric = Number(String(label).trim());
      if (validTable[numeric]) {
        ids.add(numeric);
      } else if (bridge[numeric]) {
        for (const mapped of bridge[numeric]) ids.add(mapped);
      }
      continue;
    }
    const slug = normalizeGenreSlug(String(label));
    if (!slug) continue;
    const entry = SLUG_TO_TMDB[slug];
    if (!entry) continue;
    const list = mediaType === 'tv' ? entry.tv : entry.movie;
    for (const id of list) {
      ids.add(id);
    }
  }
  return [...ids];
}

export function resolveGenreNames(genreIds, mediaType = 'movie') {
  const table = mediaType === 'tv' ? { ...MOVIE_GENRES, ...TV_GENRES } : { ...TV_GENRES, ...MOVIE_GENRES };
  const names = [];
  for (const id of genreIds || []) {
    if (table[id]) names.push(table[id]);
  }
  return names;
}

export function getGenreDisplayLabel(slug) {
  const norm = normalizeGenreSlug(slug);
  if (!norm) return slug;
  return SLUG_TO_TMDB[norm]?.label || norm;
}
