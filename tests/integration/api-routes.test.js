import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import healthHandler from '../../api/health.js';
import { createCatalogHandler } from '../../api/catalog.js';
import { createSearchHandler } from '../../api/search.js';
import { createDetailsHandler } from '../../api/details.js';
import { createRecommendHandler } from '../../api/recommend.js';
import { resetRateLimitsForTest } from '../../lib/http.js';
import { clearTmdbCacheForTest } from '../../lib/tmdb.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../fixtures/tmdb.json'), 'utf8')
);

function createMockRes() {
  const headers = {};
  let body = '';
  return {
    statusCode: 200,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    end(chunk = '') {
      body += chunk;
    },
    get headers() {
      return headers;
    },
    json() {
      return JSON.parse(body);
    },
  };
}

function makeMockJsonResponse(status, data, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (k) => headers[k.toLowerCase()] ?? null,
    },
    async json() {
      return data;
    },
  };
}

function withEnv(vars, fn) {
  const backup = {};
  for (const [k, v] of Object.entries(vars)) {
    backup[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [k, v] of Object.entries(backup)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    });
}

test('GET /api/health returns capabilities without leaking env secrets', async () => {
  await withEnv(
    {
      TMDB_READ_ACCESS_TOKEN: 'secret-tmdb-token',
      GROQ_API_KEY: 'secret-groq-key',
    },
    async () => {
      const res = createMockRes();
      await healthHandler({ method: 'GET', url: '/api/health' }, res);
      assert.equal(res.statusCode, 200);
      const data = res.json();
      assert.equal(data.ok, true);
      assert.equal(data.capabilities.tmdbConfigured, true);
      assert.equal(data.capabilities.aiConfigured, true);
      assert.equal(data.capabilities.aiProvider, 'groq');
      const serialized = JSON.stringify(data);
      assert.equal(serialized.includes('secret-'), false);
    }
  );
});

test('GET /api/catalog validates parameters and handles TMDB 429', async () => {
  clearTmdbCacheForTest();

  const badHandler = createCatalogHandler({ fetchImpl: async () => makeMockJsonResponse(200, {}) });
  const badRes = createMockRes();
  await badHandler({ method: 'GET', url: '/api/catalog?shelf=invalid' }, badRes);
  assert.equal(badRes.statusCode, 400);
  assert.equal(badRes.json().error.code, 'INVALID_SHELF');

  await withEnv({ TMDB_READ_ACCESS_TOKEN: 'test-token' }, async () => {
    const rateLimitedHandler = createCatalogHandler({
      fetchImpl: async (url) => {
        if (url.includes('/configuration')) return makeMockJsonResponse(200, fixture.configuration);
        return makeMockJsonResponse(429, {}, { 'retry-after': '7' });
      },
    });
    const rlRes = createMockRes();
    await rateLimitedHandler({ method: 'GET', url: '/api/catalog?shelf=popular&media=movie&page=1' }, rlRes);
    assert.equal(rlRes.statusCode, 429);
    assert.equal(rlRes.headers['retry-after'], '7');
    assert.equal(rlRes.json().error.code, 'TMDB_RATE_LIMITED');
  });
});

test('GET /api/search validates query and filters out non-media records', async () => {
  clearTmdbCacheForTest();
  await withEnv({ TMDB_READ_ACCESS_TOKEN: 'test-token' }, async () => {
    const handler = createSearchHandler({
      fetchImpl: async (url) => {
        if (url.includes('/configuration')) return makeMockJsonResponse(200, fixture.configuration);
        return makeMockJsonResponse(200, fixture.searchMulti);
      },
    });

    const emptyRes = createMockRes();
    await handler({ method: 'GET', url: '/api/search?q=' }, emptyRes);
    assert.equal(emptyRes.statusCode, 400);

    const longRes = createMockRes();
    await handler({ method: 'GET', url: `/api/search?q=${'a'.repeat(130)}` }, longRes);
    assert.equal(longRes.statusCode, 400);
    assert.equal(longRes.json().error.code, 'QUERY_TOO_LONG');

    const okRes = createMockRes();
    await handler({ method: 'GET', url: '/api/search?q=rings&media=multi&page=1' }, okRes);
    assert.equal(okRes.statusCode, 200);
    const data = okRes.json();
    assert.equal(data.items.length, 2);
    assert.equal(data.items[0].key, 'movie:123');
    assert.equal(data.items[1].key, 'tv:123');
  });
});

test('GET /api/details validates id/media and returns normalized details', async () => {
  clearTmdbCacheForTest();
  await withEnv({ TMDB_READ_ACCESS_TOKEN: 'test-token' }, async () => {
    const handler = createDetailsHandler({
      fetchImpl: async (url) => {
        if (url.includes('/configuration')) return makeMockJsonResponse(200, fixture.configuration);
        return makeMockJsonResponse(200, fixture.movieDetails);
      },
    });

    const badRes = createMockRes();
    await handler({ method: 'GET', url: '/api/details?media=movie&id=-5' }, badRes);
    assert.equal(badRes.statusCode, 400);

    const okRes = createMockRes();
    await handler({ method: 'GET', url: '/api/details?media=movie&id=546554' }, okRes);
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.json().item.title, 'Knives Out');
    assert.equal(okRes.json().item.trailers[0].key, 'qGqiHJTsRkQ');
  });
});

test('POST /api/recommend handles missing Groq key, oversized prompt, LLM retry, json_object fallback, and TMDB grounding', async () => {
  clearTmdbCacheForTest();
  resetRateLimitsForTest();

  // 1. Missing AI key -> sanitized 503
  await withEnv(
    { TMDB_READ_ACCESS_TOKEN: 'test-token', GROQ_API_KEY: '' },
    async () => {
      const handler = createRecommendHandler({ fetchImpl: async () => makeMockJsonResponse(200, {}) });
      const res = createMockRes();
      await handler(
        { method: 'POST', url: '/api/recommend', body: { prompt: 'cozy mystery' }, headers: {} },
        res
      );
      assert.equal(res.statusCode, 503);
      assert.equal(res.json().error.code, 'AI_UNCONFIGURED');
    }
  );

  // 2. Oversized prompt -> 400
  await withEnv(
    { TMDB_READ_ACCESS_TOKEN: 'test-token', GROQ_API_KEY: 'gsk_test_key' },
    async () => {
      const handler = createRecommendHandler({ fetchImpl: async () => makeMockJsonResponse(200, {}) });
      const res = createMockRes();
      await handler(
        { method: 'POST', url: '/api/recommend', body: { prompt: 'x'.repeat(550) }, headers: {} },
        res
      );
      assert.equal(res.statusCode, 400);
      assert.equal(res.json().error.code, 'PROMPT_TOO_LONG');
    }
  );

  // 3. Transient Groq 500 retries once and grounds results exclusively in TMDB
  resetRateLimitsForTest();
  let llmCalls = 0;
  await withEnv(
    { TMDB_READ_ACCESS_TOKEN: 'test-token', GROQ_API_KEY: 'gsk_test_key' },
    async () => {
      const handler = createRecommendHandler({
        fetchImpl: async (url) => {
          if (url.includes('api.groq.com')) {
            llmCalls += 1;
            if (llmCalls === 1) {
              return makeMockJsonResponse(500, { error: 'transient' });
            }
            return makeMockJsonResponse(200, {
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      mediaTypes: ['movie'],
                      genres: ['mystery', 'comedy'],
                      moods: ['clever', 'uplifting'],
                      yearMin: 2010,
                      yearMax: 2019,
                      runtimeMaxMinutes: 140,
                      language: 'en',
                      minimumRating: 7.0,
                      region: null,
                      mustAvoid: ['horror'],
                      sortIntent: 'relevance',
                      clarificationNeeded: false,
                      clarificationQuestion: null,
                    }),
                  },
                },
              ],
            });
          }
          if (url.includes('/configuration')) return makeMockJsonResponse(200, fixture.configuration);
          if (url.includes('/discover/movie')) return makeMockJsonResponse(200, fixture.discoverMovies);
          return makeMockJsonResponse(404, {});
        },
      });

      const res = createMockRes();
      await handler(
        {
          method: 'POST',
          url: '/api/recommend',
          body: { prompt: 'A clever uplifting mystery from the 2010s' },
          headers: {},
        },
        res
      );

      assert.equal(res.statusCode, 200);
      assert.equal(llmCalls, 2);
      const data = res.json();
      assert.equal(data.aiProvider, 'groq');
      assert.equal(data.items[0].id, 546554);
      assert.equal(data.items[0].source, 'tmdb');
      assert.equal(data.items.some((i) => i.id === 999001), false);
    }
  );

  // 4. Groq 400 on strict json_schema falls back to json_object seamlessly
  resetRateLimitsForTest();
  const seenFormats = [];
  await withEnv(
    { TMDB_READ_ACCESS_TOKEN: 'test-token', GROQ_API_KEY: 'gsk_test_key', GROQ_MODEL: 'llama-3.3-70b-versatile' },
    async () => {
      const handler = createRecommendHandler({
        fetchImpl: async (url, init) => {
          if (url.includes('api.groq.com')) {
            const parsedBody = JSON.parse(init.body);
            seenFormats.push(parsedBody.response_format?.type);
            if (seenFormats.length === 1) {
              return makeMockJsonResponse(400, { error: { message: 'json_schema not supported' } });
            }
            return makeMockJsonResponse(200, {
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      mediaTypes: ['movie'],
                      genres: ['mystery'],
                      moods: ['clever'],
                      yearMin: 2010,
                      yearMax: 2019,
                      runtimeMaxMinutes: null,
                      language: 'en',
                      minimumRating: null,
                      region: null,
                      mustAvoid: ['horror'],
                      sortIntent: 'relevance',
                      clarificationNeeded: false,
                      clarificationQuestion: null,
                    }),
                  },
                },
              ],
            });
          }
          if (url.includes('/configuration')) return makeMockJsonResponse(200, fixture.configuration);
          if (url.includes('/discover/movie')) return makeMockJsonResponse(200, fixture.discoverMovies);
          return makeMockJsonResponse(404, {});
        },
      });

      const res = createMockRes();
      await handler(
        {
          method: 'POST',
          url: '/api/recommend',
          body: { prompt: 'Clever 2010s mystery' },
          headers: {},
        },
        res
      );

      assert.equal(res.statusCode, 200);
      assert.deepEqual(seenFormats, ['json_schema', 'json_object']);
    }
  );
});
