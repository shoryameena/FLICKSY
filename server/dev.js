import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import healthHandler from '../api/health.js';
import catalogHandler from '../api/catalog.js';
import searchHandler from '../api/search.js';
import detailsHandler from '../api/details.js';
import recommendHandler from '../api/recommend.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
});

const API_ROUTES = Object.freeze({
  '/api/health': healthHandler,
  '/api/catalog': catalogHandler,
  '/api/search': searchHandler,
  '/api/details': detailsHandler,
  '/api/recommend': recommendHandler,
});

const envMtimes = new Map();
const initialEnvKeys = new Set(Object.keys(process.env));

async function syncEnvFile(filePath) {
  try {
    const stat = await fs.stat(filePath);
    if (envMtimes.get(filePath) === stat.mtimeMs) return;
    envMtimes.set(filePath, stat.mtimeMs);

    const raw = await fs.readFile(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      // Always allow .env.local edits to update non-shell-injected keys in dev mode
      if (key && !initialEnvKeys.has(key)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Missing env file is fine when using shell environment variables
  }
}

async function syncLocalEnv() {
  await syncEnvFile(path.join(ROOT_DIR, '.env'));
  await syncEnvFile(path.join(ROOT_DIR, '.env.local'));
}

async function serveStatic(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.normalize(path.join(PUBLIC_DIR, safePath));

  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  let target = resolved;
  try {
    const stat = await fs.stat(target);
    if (stat.isDirectory()) {
      target = path.join(target, 'index.html');
    }
  } catch {
    if (!path.extname(safePath)) {
      target = path.join(PUBLIC_DIR, 'index.html');
    } else {
      res.statusCode = 404;
      res.end('Not Found');
      return;
    }
  }

  try {
    const content = await fs.readFile(target);
    const ext = path.extname(target).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(content);
  } catch {
    res.statusCode = 404;
    res.end('Not Found');
  }
}

await syncLocalEnv();

const port = Number(process.env.PORT) || 3000;

const server = http.createServer(async (req, res) => {
  await syncLocalEnv();
  const url = new URL(req.url || '/', `http://localhost:${port}`);
  const handler = API_ROUTES[url.pathname];

  if (handler) {
    await handler(req, res);
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: { code: 'ROUTE_NOT_FOUND', message: 'API route not found.' } }));
    return;
  }

  await serveStatic(req, res, url.pathname);
});

server.listen(port, '127.0.0.1', () => {
  console.info(`Flicksy local server running at http://127.0.0.1:${port}`);
});
