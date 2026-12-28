// Fuzzy ranking with frecency. Product-agnostic: works on any titled item list.
const DIACRITICS = /[\u0300-\u036f]/g;

export function normalize(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(DIACRITICS, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Score one token against one normalized haystack. Returns null when the token
// is not a subsequence. Bonuses: word-start, consecutive run, whole prefix.
export function scoreToken(token, haystack) {
  if (!token) return null;
  let ti = 0;
  let prev = -2;
  let gaps = 0;
  let score = 0;
  for (let i = 0; i < haystack.length && ti < token.length; i += 1) {
    if (haystack[i] !== token[ti]) continue;
    let step = 1;
    const atWordStart = i === 0 || /[\s\-_/.]/.test(haystack[i - 1]);
    if (atWordStart) step += 2;
    if (i === prev + 1) step += 3;
    else if (prev >= 0) gaps += i - prev - 1;
    score += step;
    prev = i;
    ti += 1;
  }
  if (ti < token.length) return null;
  if (haystack.startsWith(token)) score += 5;
  return score - Math.min(gaps, 20) * 0.5;
}

// Every whitespace-separated token must match. Sum of token scores.
export function score(query, text) {
  const q = normalize(query);
  if (!q) return null;
  const t = normalize(text);
  let total = 0;
  for (const token of q.split(' ')) {
    const part = scoreToken(token, t);
    if (part === null) return null;
    total += part;
  }
  return total;
}

// Exponential decay, half-life of seven days. Count alone never wins.
export function frecency(record, now, halfLifeDays = 7) {
  const count = Number(record?.count ?? 0);
  if (!count) return 0;
  const last = Number(record?.lastUsedAt ?? 0);
  const ageDays = Math.max(0, (now - last) / 86_400_000);
  return count * 0.5 ** (ageDays / halfLifeDays);
}

// Deterministic ordering: score, then frecency, then title. Empty query falls
// back to frecency, which is what a launcher shows before anyone types.
export function rank(items, query, options = {}) {
  const now = options.now ?? Date.now();
  const limit = options.limit ?? 0;
  const q = normalize(query);
  const scored = [];
  for (const item of items) {
    const base = { item, f: frecency(item, now) };
    if (!q) {
      scored.push({ ...base, s: 0 });
      continue;
    }
    const s = score(q, `${item.title} ${item.keywords ?? ''}`);
    if (s !== null) scored.push({ ...base, s });
  }
  scored.sort((a, b) => {
    if (b.s !== a.s) return b.s - a.s;
    if (b.f !== a.f) return b.f - a.f;
    if (a.item.title < b.item.title) return -1;
    if (a.item.title > b.item.title) return 1;
    return 0;
  });
  const out = scored.map((entry) => entry.item);
  return limit > 0 ? out.slice(0, limit) : out;
}
