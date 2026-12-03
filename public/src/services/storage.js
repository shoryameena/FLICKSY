export const STORAGE_KEY = 'flicksy.library.v1';
export const CURRENT_SCHEMA_VERSION = 1;

function createEmptyLibrary() {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    savedItems: {},
    reactions: {},
  };
}

function getDefaultStorage() {
  return typeof window !== 'undefined' ? window.localStorage : null;
}

function buildItemKey(item) {
  if (!item) return null;
  if (typeof item.key === 'string' && /^(movie|tv):\d+$/.test(item.key)) {
    return item.key;
  }
  if ((item.mediaType === 'movie' || item.mediaType === 'tv') && Number.isInteger(Number(item.id))) {
    return `${item.mediaType}:${Number(item.id)}`;
  }
  return null;
}

function sanitizeSavedEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const key = buildItemKey(raw);
  if (!key) return null;
  const [mediaType, idStr] = key.split(':');
  const id = Number(idStr);

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    key,
    mediaType,
    id,
    titleSnapshot: String(raw.titleSnapshot || raw.title || 'Untitled').slice(0, 160),
    posterPath: typeof raw.posterPath === 'string' ? raw.posterPath : null,
    releaseDate: typeof raw.releaseDate === 'string' ? raw.releaseDate : null,
    overview: typeof raw.overview === 'string' ? raw.overview.slice(0, 600) : null,
    originalLanguage: typeof raw.originalLanguage === 'string' ? raw.originalLanguage : null,
    voteAverage: typeof raw.voteAverage === 'number' ? raw.voteAverage : null,
    genreIds: Array.isArray(raw.genreIds) ? raw.genreIds.filter((g) => Number.isInteger(g)).slice(0, 10) : [],
    genreNames: Array.isArray(raw.genreNames) ? raw.genreNames.map(String).slice(0, 6) : [],
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : new Date().toISOString(),
  };
}

function sanitizeReactionEntry(raw, fallbackKey = null) {
  if (!raw || typeof raw !== 'object') return null;
  const key = buildItemKey({ key: raw.key || fallbackKey });
  if (!key) return null;
  if (raw.action !== 'like' && raw.action !== 'dislike') return null;
  return {
    key,
    action: raw.action,
    genreIds: Array.isArray(raw.genreIds) ? raw.genreIds.filter((g) => Number.isInteger(g)).slice(0, 10) : [],
    originalLanguage: typeof raw.originalLanguage === 'string' ? raw.originalLanguage : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

/**
 * Loads, migrates, and validates Flicksy's browser library.
 * Recovers gracefully from corrupt JSON or legacy shapes without throwing.
 */
export function loadLibrary(storage = getDefaultStorage()) {
  if (!storage) return createEmptyLibrary();

  let rawText = null;
  try {
    rawText = storage.getItem(STORAGE_KEY);
  } catch {
    return createEmptyLibrary();
  }

  if (!rawText) return createEmptyLibrary();

  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createEmptyLibrary();
    }

    const next = createEmptyLibrary();

    // Migrate array-based legacy saved lists if encountered
    if (Array.isArray(parsed.savedItems)) {
      for (const entry of parsed.savedItems) {
        const clean = sanitizeSavedEntry(entry);
        if (clean) next.savedItems[clean.key] = clean;
      }
    } else if (parsed.savedItems && typeof parsed.savedItems === 'object') {
      for (const [key, entry] of Object.entries(parsed.savedItems)) {
        const clean = sanitizeSavedEntry({ key, ...entry });
        if (clean) next.savedItems[clean.key] = clean;
      }
    }

    if (parsed.reactions && typeof parsed.reactions === 'object' && !Array.isArray(parsed.reactions)) {
      for (const [key, entry] of Object.entries(parsed.reactions)) {
        const clean = sanitizeReactionEntry(entry, key);
        if (clean) next.reactions[clean.key] = clean;
      }
    }

    return next;
  } catch {
    // Corrupt JSON: reset safely so UI remains usable
    saveLibrary(createEmptyLibrary(), storage);
    return createEmptyLibrary();
  }
}

export function saveLibrary(library, storage = getDefaultStorage()) {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(library));
  } catch {
    // Ignore quota exceeded gracefully
  }
}

export function isItemSaved(key, library = loadLibrary()) {
  return Boolean(library.savedItems[key]);
}

export function getItemReaction(key, library = loadLibrary()) {
  return library.reactions[key]?.action || null;
}

export function toggleSaveItem(item, storage = getDefaultStorage()) {
  const key = buildItemKey(item);
  if (!key) return { saved: false, library: loadLibrary(storage) };

  const library = loadLibrary(storage);
  let saved = false;
  if (library.savedItems[key]) {
    delete library.savedItems[key];
    saved = false;
  } else {
    library.savedItems[key] = sanitizeSavedEntry({
      ...item,
      key,
      titleSnapshot: item.title || item.titleSnapshot,
      savedAt: new Date().toISOString(),
    });
    saved = true;
  }

  saveLibrary(library, storage);
  return { saved, library };
}

export function setItemReaction(item, action, storage = getDefaultStorage()) {
  const key = buildItemKey(item);
  if (!key) return { action: null, library: loadLibrary(storage) };

  const library = loadLibrary(storage);
  const current = library.reactions[key]?.action || null;
  let nextAction = action;

  if (current === action || !action) {
    delete library.reactions[key];
    nextAction = null;
  } else {
    library.reactions[key] = sanitizeReactionEntry({
      key,
      action,
      genreIds: item.genreIds || [],
      originalLanguage: item.originalLanguage || null,
      createdAt: new Date().toISOString(),
    });
  }

  saveLibrary(library, storage);
  return { action: nextAction, library };
}

export function clearSavedList(storage = getDefaultStorage()) {
  const prev = loadLibrary(storage);
  const next = { ...prev, savedItems: {} };
  saveLibrary(next, storage);
  return { previous: prev, library: next };
}

export function clearReactions(storage = getDefaultStorage()) {
  const prev = loadLibrary(storage);
  const next = { ...prev, reactions: {} };
  saveLibrary(next, storage);
  return { previous: prev, library: next };
}

export function restoreLibrarySnapshot(snapshot, storage = getDefaultStorage()) {
  saveLibrary(snapshot, storage);
  return loadLibrary(storage);
}

/**
 * Computes a transparent, purely heuristic preference profile from local saved & reacted items.
 */
export function computePreferenceProfile(library = loadLibrary()) {
  const genreScores = new Map();
  const mediaCounts = { movie: 0, tv: 0 };
  const langCounts = new Map();
  const excludedKeys = [];

  for (const item of Object.values(library.savedItems)) {
    mediaCounts[item.mediaType] = (mediaCounts[item.mediaType] || 0) + 1;
    if (item.originalLanguage) {
      langCounts.set(item.originalLanguage, (langCounts.get(item.originalLanguage) || 0) + 1);
    }
    for (const gid of item.genreIds || []) {
      genreScores.set(gid, (genreScores.get(gid) || 0) + 1.5);
    }
  }

  for (const reaction of Object.values(library.reactions)) {
    const [mediaType] = reaction.key.split(':');
    const weight = reaction.action === 'like' ? 3 : -3.5;
    if (reaction.action === 'like') {
      mediaCounts[mediaType] = (mediaCounts[mediaType] || 0) + 1.5;
      if (reaction.originalLanguage) {
        langCounts.set(reaction.originalLanguage, (langCounts.get(reaction.originalLanguage) || 0) + 1.5);
      }
    } else {
      excludedKeys.push(reaction.key);
    }
    for (const gid of reaction.genreIds || []) {
      genreScores.set(gid, (genreScores.get(gid) || 0) + weight);
    }
  }

  const sortedGenres = [...genreScores.entries()].sort((a, b) => b[1] - a[1]);
  const likedGenres = sortedGenres.filter(([, score]) => score > 0).slice(0, 5).map(([id]) => id);
  const dislikedGenres = sortedGenres.filter(([, score]) => score < -1).slice(-4).map(([id]) => id);

  const preferredMediaTypes = Object.entries(mediaCounts)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([type]) => type);

  const preferredLanguages = [...langCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([lang]) => lang);

  return {
    likedGenres,
    dislikedGenres,
    preferredMediaTypes,
    preferredLanguages,
    excludedKeys: excludedKeys.slice(0, 50),
    signalCount: Object.keys(library.savedItems).length + Object.keys(library.reactions).length,
  };
}
