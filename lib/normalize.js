import { resolveGenreNames } from './genres.js';

/**
 * Normalizes raw TMDB movie or TV records into Flicksy's unified NormalizedTitle shape.
 * Guarantees every renderable item has an explicit TMDB id, mediaType, key, and source="tmdb".
 */
export function normalizeTitle(raw, forcedMediaType = null) {
  if (!raw || typeof raw !== 'object') return null;

  const detectedType = forcedMediaType || raw.media_type || (raw.first_air_date !== undefined || raw.name !== undefined && raw.title === undefined ? 'tv' : 'movie');
  if (detectedType !== 'movie' && detectedType !== 'tv') {
    return null; // Skip 'person' or unknown records from /search/multi
  }

  const id = Number(raw.id);
  if (!Number.isInteger(id) || id <= 0) return null;

  const title = (detectedType === 'tv' ? raw.name : raw.title) || raw.original_name || raw.original_title || 'Untitled';
  const originalTitle = (detectedType === 'tv' ? raw.original_name : raw.original_title) || null;
  const releaseDate = (detectedType === 'tv' ? raw.first_air_date : raw.release_date) || null;
  const yearMatch = typeof releaseDate === 'string' ? releaseDate.match(/^(\d{4})/) : null;
  const year = yearMatch ? Number(yearMatch[1]) : null;

  const genreIds = Array.isArray(raw.genre_ids)
    ? raw.genre_ids.filter((g) => Number.isInteger(g))
    : Array.isArray(raw.genres)
      ? raw.genres.map((g) => g.id).filter((g) => Number.isInteger(g))
      : [];

  const genreNames = Array.isArray(raw.genres) && raw.genres.length > 0
    ? raw.genres.map((g) => g.name).filter(Boolean)
    : resolveGenreNames(genreIds, detectedType);

  const episodeRuntimeMinutes = Array.isArray(raw.episode_run_time)
    ? raw.episode_run_time.filter((m) => Number.isFinite(m) && m > 0)
    : undefined;

  const runtimeMinutes = Number.isFinite(raw.runtime) && raw.runtime > 0
    ? raw.runtime
    : episodeRuntimeMinutes && episodeRuntimeMinutes.length > 0
      ? episodeRuntimeMinutes[0]
      : null;

  return {
    id,
    mediaType: detectedType,
    key: `${detectedType}:${id}`,
    title: String(title).trim(),
    originalTitle: originalTitle && originalTitle !== title ? String(originalTitle).trim() : null,
    overview: typeof raw.overview === 'string' && raw.overview.trim() ? raw.overview.trim() : null,
    posterPath: typeof raw.poster_path === 'string' && raw.poster_path ? raw.poster_path : null,
    backdropPath: typeof raw.backdrop_path === 'string' && raw.backdrop_path ? raw.backdrop_path : null,
    releaseDate: releaseDate || null,
    year,
    genreIds,
    genreNames,
    originalLanguage: typeof raw.original_language === 'string' && raw.original_language ? raw.original_language : null,
    voteAverage: typeof raw.vote_average === 'number' && Number.isFinite(raw.vote_average) ? Number(raw.vote_average.toFixed(1)) : null,
    voteCount: typeof raw.vote_count === 'number' && Number.isFinite(raw.vote_count) ? raw.vote_count : 0,
    popularity: typeof raw.popularity === 'number' && Number.isFinite(raw.popularity) ? Number(raw.popularity.toFixed(2)) : 0,
    runtimeMinutes,
    ...(episodeRuntimeMinutes ? { episodeRuntimeMinutes } : {}),
    originCountry: Array.isArray(raw.origin_country) ? raw.origin_country : [],
    tmdbUrl: `https://www.themoviedb.org/${detectedType}/${id}`,
    source: 'tmdb',
  };
}

/**
 * Normalizes a TMDB detail response (including videos and credits from append_to_response).
 */
export function normalizeDetails(raw, mediaType) {
  const base = normalizeTitle(raw, mediaType);
  if (!base) return null;

  const rawVideos = Array.isArray(raw.videos?.results) ? raw.videos.results : [];
  const trailers = rawVideos
    .filter((v) => v && v.site === 'YouTube' && typeof v.key === 'string' && (v.type === 'Trailer' || v.type === 'Teaser'))
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === 'Trailer' ? -1 : 1;
      return (b.official ? 1 : 0) - (a.official ? 1 : 0);
    })
    .slice(0, 2)
    .map((v) => ({
      name: v.name || 'Trailer',
      type: v.type,
      site: 'YouTube',
      key: v.key,
      url: `https://www.youtube.com/watch?v=${encodeURIComponent(v.key)}`,
    }));

  const rawCast = Array.isArray(raw.credits?.cast) ? raw.credits.cast : [];
  const cast = rawCast
    .slice(0, 6)
    .map((member) => ({
      name: member.name || '',
      character: member.character || '',
    }))
    .filter((c) => c.name);

  const rawCrew = Array.isArray(raw.credits?.crew) ? raw.credits.crew : [];
  const directors = rawCrew
    .filter((member) => member && member.job === 'Director' && member.name)
    .map((member) => member.name);
  const creators = Array.isArray(raw.created_by)
    ? raw.created_by.map((c) => c?.name).filter(Boolean)
    : [];
  const director = directors.length > 0
    ? directors.slice(0, 2).join(', ')
    : creators.length > 0
      ? creators.slice(0, 2).join(', ')
      : null;

  return {
    ...base,
    tagline: typeof raw.tagline === 'string' && raw.tagline.trim() ? raw.tagline.trim() : null,
    status: typeof raw.status === 'string' && raw.status.trim() ? raw.status.trim() : null,
    numberOfSeasons: Number.isInteger(raw.number_of_seasons) ? raw.number_of_seasons : null,
    numberOfEpisodes: Number.isInteger(raw.number_of_episodes) ? raw.number_of_episodes : null,
    director,
    trailers,
    cast,
  };
}
