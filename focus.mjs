// Keyboard focus stack for a search surface with command modes and an action
// panel. Pure state machine: no DOM, so every transition is testable.
export function createFocusStack(rootFrame = { kind: 'root', count: 0, selection: 0, focus: 'search' }) {
  const stack = [{ ...rootFrame }];

  const current = () => stack[stack.length - 1];
  const depth = () => stack.length;
  const snapshot = () => stack.map((frame) => ({ ...frame }));

  function push(frame) {
    stack.push({ count: 0, selection: 0, ...frame });
    return current();
  }

  function pop() {
    if (stack.length === 1) return null;
    return stack.pop();
  }

  function reset() {
    stack.length = 1;
    return current();
  }

  function setCount(count) {
    const frame = current();
    frame.count = Math.max(0, count);
    frame.selection = Math.min(frame.selection, Math.max(0, frame.count - 1));
    return frame.selection;
  }

  function move(delta) {
    const frame = current();
    const next = frame.selection + delta;
    frame.selection = Math.min(Math.max(next, 0), Math.max(0, frame.count - 1));
    return frame.selection;
  }

  function handleKey(key) {
    const frame = current();
    switch (key) {
      case 'Escape':
        if (stack.length === 1) return { type: 'close' };
        pop();
        return { type: 'pop', focus: current().focus };
      case 'Mod+Escape':
        reset();
        return { type: 'reset', focus: current().focus };
      case 'Mod+k': {
        if (frame.kind === 'actions') {
          pop();
          return { type: 'actions-closed', focus: current().focus };
        }
        if (frame.kind !== 'command') return { type: 'ignored' };
        push({ kind: 'actions', focus: 'actions', count: frame.actionCount ?? 0, actionIndex: 0 });
        return { type: 'actions-open', focus: 'actions' };
      }
      case 'Enter':
        if (frame.kind === 'actions') {
          return { type: 'run-action', actionIndex: frame.actionIndex ?? 0 };
        }
        return { type: 'run', kind: frame.kind, selection: frame.selection };
      case 'Tab':
        if (frame.kind !== 'actions') return { type: 'ignored' };
        frame.actionIndex = ((frame.actionIndex ?? 0) + 1) % Math.max(1, frame.count);
        return { type: 'focus-action', actionIndex: frame.actionIndex };
      case 'ArrowDown':
        return { type: 'move', selection: move(1) };
      case 'ArrowUp':
        return { type: 'move', selection: move(-1) };
      default:
        return { type: 'ignored' };
    }
  }

  return { current, depth, snapshot, push, pop, reset, setCount, move, handleKey };
}
