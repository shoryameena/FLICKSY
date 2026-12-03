import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STORAGE_KEY,
  clearReactions,
  clearSavedList,
  computePreferenceProfile,
  loadLibrary,
  restoreLibrarySnapshot,
  setItemReaction,
  toggleSaveItem,
} from '../../public/src/services/storage.js';

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

test('toggleSaveItem keeps movie and tv IDs distinct and persists across reload', () => {
  const storage = createMemoryStorage();

  toggleSaveItem({ id: 123, mediaType: 'movie', title: 'Movie 123', genreIds: [35] }, storage);
  toggleSaveItem({ id: 123, mediaType: 'tv', title: 'TV 123', genreIds: [9648] }, storage);

  const loaded = loadLibrary(storage);
  assert.equal(Object.keys(loaded.savedItems).length, 2);
  assert.equal(loaded.savedItems['movie:123'].titleSnapshot, 'Movie 123');
  assert.equal(loaded.savedItems['tv:123'].titleSnapshot, 'TV 123');

  // Toggle removes only movie:123
  toggleSaveItem({ id: 123, mediaType: 'movie' }, storage);
  const reloaded = loadLibrary(storage);
  assert.equal(Boolean(reloaded.savedItems['movie:123']), false);
  assert.equal(Boolean(reloaded.savedItems['tv:123']), true);
});

test('loadLibrary recovers safely from corrupt JSON and migrates legacy array savedItems', () => {
  const corruptStorage = createMemoryStorage({ [STORAGE_KEY]: '{not-valid-json' });
  const recovered = loadLibrary(corruptStorage);
  assert.deepEqual(recovered.savedItems, {});
  assert.deepEqual(recovered.reactions, {});

  const legacyStorage = createMemoryStorage({
    [STORAGE_KEY]: JSON.stringify({
      savedItems: [{ id: 550, mediaType: 'movie', titleSnapshot: 'Fight Club', genreIds: [18] }],
    }),
  });
  const migrated = loadLibrary(legacyStorage);
  assert.equal(migrated.savedItems['movie:550'].titleSnapshot, 'Fight Club');
});

test('reactions, clear, restore, and computePreferenceProfile work accurately', () => {
  const storage = createMemoryStorage();
  setItemReaction({ id: 1, mediaType: 'movie', genreIds: [9648, 35], originalLanguage: 'en' }, 'like', storage);
  setItemReaction({ id: 2, mediaType: 'movie', genreIds: [27], originalLanguage: 'en' }, 'dislike', storage);

  const profile = computePreferenceProfile(loadLibrary(storage));
  assert.ok(profile.likedGenres.includes(9648));
  assert.ok(profile.dislikedGenres.includes(27));
  assert.deepEqual(profile.excludedKeys, ['movie:2']);

  const { previous } = clearReactions(storage);
  assert.equal(Object.keys(loadLibrary(storage).reactions).length, 0);

  restoreLibrarySnapshot(previous, storage);
  assert.equal(Object.keys(loadLibrary(storage).reactions).length, 2);

  clearSavedList(storage);
  assert.equal(Object.keys(loadLibrary(storage).savedItems).length, 0);
});
