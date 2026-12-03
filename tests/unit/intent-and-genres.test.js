import test from 'node:test';
import assert from 'node:assert/strict';

import { mapGenreLabelsToTmdbIds, normalizeGenreSlug } from '../../lib/genres.js';
import { sanitizeClientPreferences, validateAndSanitizeIntent } from '../../lib/intent.js';
import { buildDiscoverParams } from '../../lib/tmdb.js';

test('normalizeGenreSlug maps aliases cleanly', () => {
  assert.equal(normalizeGenreSlug('Science Fiction'), 'sci-fi');
  assert.equal(normalizeGenreSlug('scifi'), 'sci-fi');
  assert.equal(normalizeGenreSlug('Anime'), 'animation');
  assert.equal(normalizeGenreSlug('whodunit'), 'mystery');
  assert.equal(normalizeGenreSlug('unknown-made-up'), null);
});

test('mapGenreLabelsToTmdbIds resolves distinct movie vs tv IDs', () => {
  assert.deepEqual(mapGenreLabelsToTmdbIds(['sci-fi', 'mystery'], 'movie'), [878, 9648]);
  assert.deepEqual(mapGenreLabelsToTmdbIds(['sci-fi', 'mystery'], 'tv'), [10765, 9648]);
  assert.deepEqual(mapGenreLabelsToTmdbIds(['romcom'], 'movie'), [10749, 35]);
});

test('validateAndSanitizeIntent strips unknown fields, clamps bounds, and swaps reversed years', () => {
  const result = validateAndSanitizeIntent({
    mediaTypes: ['movie', 'podcast'],
    genres: ['Mystery', 'sci-fi', 'not-a-genre'],
    moods: ['Uplifting!', 'clever'],
    yearMin: 2022,
    yearMax: 2010,
    runtimeMaxMinutes: 999,
    language: 'EN-us',
    minimumRating: 12,
    region: 'us',
    mustAvoid: ['Horror', 'bad$chars'],
    sortIntent: 'top_rated',
    clarificationNeeded: true,
    clarificationQuestion: 'Which decade?',
    inventedTitles: ['Fake Movie 2026'],
  });

  assert.deepEqual(result.mediaTypes, ['movie']);
  assert.deepEqual(result.genres, ['mystery', 'sci-fi']);
  assert.deepEqual(result.moods, ['uplifting', 'clever']);
  assert.equal(result.yearMin, 2010);
  assert.equal(result.yearMax, 2022);
  assert.equal(result.runtimeMaxMinutes, 360);
  assert.equal(result.language, 'en');
  assert.equal(result.minimumRating, 9.5);
  assert.equal(result.region, 'US');
  assert.deepEqual(result.mustAvoid, ['horror', 'badchars']);
  assert.equal(result.sortIntent, 'top_rated');
  assert.equal('inventedTitles' in result, false);
});

test('validateAndSanitizeIntent defaults empty mediaTypes to both movie and tv', () => {
  const result = validateAndSanitizeIntent({ mediaTypes: [] });
  assert.deepEqual(result.mediaTypes, ['movie', 'tv']);
});

test('sanitizeClientPreferences bounds IDs and keys safely', () => {
  const prefs = sanitizeClientPreferences({
    likedGenres: [35, '9648', -1, 'abc'],
    dislikedGenres: [27],
    preferredMediaTypes: ['movie', 'invalid'],
    preferredLanguages: ['en', 'english'],
    excludedKeys: ['movie:550', 'tv:123', 'bad:key'],
  });

  assert.deepEqual(prefs.likedGenres, [35, 9648]);
  assert.deepEqual(prefs.dislikedGenres, [27]);
  assert.deepEqual(prefs.preferredMediaTypes, ['movie']);
  assert.deepEqual(prefs.preferredLanguages, ['en']);
  assert.deepEqual(prefs.excludedKeys, ['movie:550', 'tv:123']);
});

test('buildDiscoverParams constructs valid TMDB discover queries for movie and tv', () => {
  const criteria = validateAndSanitizeIntent({
    mediaTypes: ['movie', 'tv'],
    genres: ['mystery', 'comedy'],
    yearMin: 2010,
    yearMax: 2019,
    runtimeMaxMinutes: 120,
    language: 'en',
    minimumRating: 7.2,
    mustAvoid: ['horror'],
    sortIntent: 'top_rated',
  });

  const movieParams = buildDiscoverParams(criteria, 'movie', 1);
  assert.equal(movieParams.get('with_genres'), '9648,35');
  assert.equal(movieParams.get('without_genres'), '27');
  assert.equal(movieParams.get('primary_release_date.gte'), '2010-01-01');
  assert.equal(movieParams.get('primary_release_date.lte'), '2019-12-31');
  assert.equal(movieParams.get('with_runtime.lte'), '120');
  assert.equal(movieParams.get('with_original_language'), 'en');
  assert.equal(movieParams.get('vote_average.gte'), '7.2');
  assert.equal(movieParams.get('sort_by'), 'vote_average.desc');

  const tvParams = buildDiscoverParams(criteria, 'tv', 2);
  assert.equal(tvParams.get('first_air_date.gte'), '2010-01-01');
  assert.equal(tvParams.get('first_air_date.lte'), '2019-12-31');
  assert.equal(tvParams.get('page'), '2');
});
