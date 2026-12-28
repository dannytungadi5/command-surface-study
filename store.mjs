// Undo with coalescing plus versioned persistence over an injected storage.
// Storage failures never lose the in-memory state; they are reported instead.
export function createStore(options = {}) {
  const key = options.key ?? 'clone:state:v1';
  const version = options.version ?? 1;
  const now = options.now ?? (() => Date.now());
  const coalesceMs = options.coalesceMs ?? 400;
  const storage = options.storage ?? { getItem: () => null, setItem: () => {} };

  const state = { items: [], undo: [], redo: [] };
  const clone = (value) => JSON.parse(JSON.stringify(value));

  function commit(op) {
    const at = now();
    state.items = op.apply(state.items);
    const last = state.undo[state.undo.length - 1];
    if (last && last.kind === op.kind && at - last.at <= coalesceMs) {
      last.after = clone(state.items);
      last.at = at;
    } else {
      state.undo.push({
        kind: op.kind,
        before: last ? last.after : [],
        after: clone(state.items),
        at,
      });
    }
    state.redo.length = 0;
    return state.items;
  }

  function undo() {
    const entry = state.undo.pop();
    if (!entry) return false;
    state.items = clone(entry.before);
    state.redo.push(entry);
    return true;
  }

  function redo() {
    const entry = state.redo.pop();
    if (!entry) return false;
    state.items = clone(entry.after);
    state.undo.push(entry);
    return true;
  }

  function persist() {
    try {
      storage.setItem(key, JSON.stringify({ version, items: state.items }));
      return { persisted: true };
    } catch (error) {
      return { persisted: false, error: error?.name ?? 'Error' };
    }
  }

  function load() {
    let raw = null;
    try {
      raw = storage.getItem(key);
    } catch {
      return { ok: false, reason: 'unreadable' };
    }
    if (!raw) return { ok: false, reason: 'empty' };
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, reason: 'corrupt' };
    }
    if (!parsed || typeof parsed !== 'object') return { ok: false, reason: 'corrupt' };
    if (parsed.version !== version) return { ok: false, reason: 'version', found: parsed.version };
    if (!Array.isArray(parsed.items)) return { ok: false, reason: 'corrupt' };
    state.items = clone(parsed.items);
    state.undo.length = 0;
    state.redo.length = 0;
    return { ok: true, count: state.items.length };
  }

  return {
    get items() { return state.items; },
    get undoDepth() { return state.undo.length; },
    get redoDepth() { return state.redo.length; },
    commit, undo, redo, persist, load,
  };
}
