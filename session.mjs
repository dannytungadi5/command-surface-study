// Wires the focus stack to the store so an undo also puts focus somewhere real.
// Pattern: the screen never points at a frame that no longer exists.
export function createSession({ store, focus, onFocus = () => {} }) {
  function commit(op) {
    store.commit(op);
    return { items: store.items, focus: focus.current().focus };
  }

  function undo() {
    const undone = store.undo();
    if (!undone) return { undone: false, focus: focus.current().focus };
    focus.reset();
    onFocus(focus.current().focus);
    return { undone: true, focus: focus.current().focus };
  }

  function redo() {
    const redone = store.redo();
    if (!redone) return { redone: false, focus: focus.current().focus };
    focus.reset();
    onFocus(focus.current().focus);
    return { redone: true, focus: focus.current().focus };
  }

  return { commit, undo, redo };
}
