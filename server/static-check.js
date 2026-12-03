import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const FORBIDDEN_PATTERNS = [
  /TMDB_READ_ACCESS_TOKEN/i,
  /TMDB_API_KEY/i,
  /GROQ_API_KEY/i,
  /api\.themoviedb\.org/i,
  /api\.groq\.com/i,
];

async function walk(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(full)));
    } else {
      files.push(full);
    }
  }
  return files;
}

const publicFiles = await walk(PUBLIC_DIR);
const failures = [];

for (const file of publicFiles) {
  const ext = path.extname(file).toLowerCase();
  if (!['.html', '.js', '.css', '.svg'].includes(ext)) continue;
  const text = await fs.readFile(file, 'utf8');
  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(text)) {
      failures.push(`Secret or direct upstream call leaked in client file ${path.relative(ROOT_DIR, file)}: ${pattern}`);
    }
  }
}

const indexHtml = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
if (!indexHtml.includes('not endorsed or certified by TMDB')) {
  failures.push('Missing mandatory TMDB attribution notice in public/index.html');
}

if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exit(1);
}

console.info(`Static check passed across ${publicFiles.length} client assets.`);
