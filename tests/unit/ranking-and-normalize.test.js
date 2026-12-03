import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateAndSanitizeIntent } from '../../lib/intent.js';
import { normalizeDetails, normalizeTitle } from '../../lib/normalize.js';
import { buildRelaxationSuggestions, rankCandidates } from '../../lib/ranking.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../fixtures/tmdb.json'), 'utf8')
);

test('normalizeTitle skips person records and keeps movie/tv namespaces distinct', () => {
  const normalized = fixture.searchMulti.results
    .map((r) => normalizeTitle(r))
    .filter(Boolean);

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].key, 'movie:123');
  assert.equal(normalized[1].key, 'tv:123');
  assert.equal(normalized[0].source, 'tmdb');
});

test('normalizeDetails extracts trailers, director, and cast safely', () => {
  const details = normalizeDetails(fixture.movieDetails, 'movie');
  assert.equal(details.key, 'movie:546554');
  assert.equal(details.runtimeMinutes, 130);
  assert.equal(details.director, 'Rian Johnson');
  assert.equal(details.trailers.length, 1);
  assert.equal(details.trailers[0].key, 'qGqiHJTsRkQ');
  assert.equal(details.cast.length, 2);
  assert.equal(details.tmdbUrl, 'https://www.themoviedb.org/movie/546554');
});

test('rankCandidates enforces mustAvoid, ranks matched genres/moods first, and emits grounded reasons', () => {
  const candidates = fixture.discoverMovies.results.map((r) => normalizeTitle(r, 'movie'));
  const criteria = validateAndSanitizeIntent({
    mediaTypes: ['movie'],
    genres: ['mystery', 'comedy'],
    moods: ['clever', 'uplifting'],
    yearMin: 2010,
    yearMax: 2019,
    mustAvoid: ['horror'],
    sortIntent: 'relevance',
  });

  const ranked = rankCandidates(candidates, criteria);

  // Horror movie must be excluded
  assert.equal(ranked.some((item) => item.id === 999001), false);
  // Knives Out matches Mystery + Comedy + 2010-2019 + clever/uplifting overview
  assert.equal(ranked[0].id, 546554);
  assert.ok(ranked[0].reasons.length >= 2);
  assert.ok(ranked[0].reasons.some((r) => r.includes('Mystery')));
});

test('buildRelaxationSuggestions emits actionable patches for sparse results', () => {
  const criteria = validateAndSanitizeIntent({
    mediaTypes: ['movie'],
    genres: ['mystery', 'sci-fi'],
    yearMin: 2010,
    yearMax: 2015,
    runtimeMaxMinutes: 90,
    language: 'ko',
    minimumRating: 8.0,
  });

  const suggestions = buildRelaxationSuggestions(criteria, 0);
  assert.ok(suggestions.length >= 3);
  assert.equal(suggestions[0].patch.runtimeMaxMinutes, null);
});
