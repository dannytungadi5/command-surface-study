// Measures the ranking path over a realistic command list. Deterministic seed,
// so the numbers can be reproduced by anyone running this file.
import { performance } from 'node:perf_hooks';
import { rank } from './rank.mjs';

function mulberry32(seed) {
  return function next() {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261229);
const verbs = ['open', 'create', 'search', 'toggle', 'copy', 'rename', 'archive', 'delete', 'pin', 'share', 'export', 'import', 'sync', 'review', 'assign'];
const nouns = ['project', 'invoice', 'workspace', 'document', 'calendar', 'deployment', 'issue', 'contact', 'template', 'report', 'pipeline', 'release', 'customer', 'note', 'dashboard'];
const tails = ['settings', 'preview', 'history', 'shortcut', 'window', 'draft', 'queue', 'archive', 'list', 'detail'];

const items = Array.from({ length: 5000 }, (_, i) => ({
  title: `${verbs[Math.floor(rand() * verbs.length)]} ${nouns[Math.floor(rand() * nouns.length)]} ${tails[Math.floor(rand() * tails.length)]} ${i}`,
  count: Math.floor(rand() * 12),
  lastUsedAt: Date.now() - Math.floor(rand() * 30) * 86_400_000,
}));

const queries = [];
for (let i = 0; i < 160; i += 1) {
  const title = items[Math.floor(rand() * items.length)].title;
  const start = Math.floor(rand() * 6);
  const len = 2 + Math.floor(rand() * 6);
  queries.push(title.slice(start, start + len));
}
for (let i = 0; i < 40; i += 1) {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  queries.push(Array.from({ length: 3 }, () => letters[Math.floor(rand() * letters.length)]).join(''));
}

const times = [];
let matches = 0;
const now = Date.now();
for (const query of queries) {
  const t0 = performance.now();
  const out = rank(items, query, { now, limit: 20 });
  const dt = performance.now() - t0;
  times.push(dt);
  if (out.length > 0) matches += 1;
}

const sorted = [...times].sort((a, b) => a - b);
const pick = (p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
const round = (n) => Math.round(n * 100) / 100;
const stats = {
  items: items.length,
  queries: queries.length,
  matches,
  limit: 20,
  median_ms: round(pick(50)),
  p95_ms: round(pick(95)),
  max_ms: round(sorted[sorted.length - 1]),
  mean_ms: round(times.reduce((a, b) => a + b, 0) / times.length),
  node: process.version,
  ran_at: new Date().toISOString(),
};

console.log(JSON.stringify(stats, null, 2));
