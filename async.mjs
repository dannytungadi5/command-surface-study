// One async command at a time: progress, cancel, failure, and late results that
// arrive after a cancel are ignored instead of overwriting the newer state.
export function createRunner({ onUpdate = () => {} } = {}) {
  let generation = 0;
  let state = { status: 'idle', id: null, progress: 0, result: null, error: null };

  const publish = (patch) => {
    state = { ...state, ...patch };
    onUpdate({ ...state });
  };

  function start(id, task) {
    const mine = ++generation;
    publish({ status: 'running', id, progress: 0, result: null, error: null });
    const emit = (patch) => {
      if (mine !== generation) return false;
      publish(patch);
      return true;
    };
    Promise.resolve()
      .then(() =>
        task({
          progress: (value) => emit({ progress: Math.min(1, Math.max(0, Number(value) || 0)) }),
          isCancelled: () => mine !== generation,
        }),
      )
      .then((result) => emit({ status: 'done', progress: 1, result }))
      .catch((error) => emit({ status: 'failed', error: error?.message ?? 'error' }));
    return mine;
  }

  function cancel() {
    if (state.status !== 'running') return false;
    generation += 1;
    publish({ status: 'cancelled' });
    return true;
  }

  return {
    start,
    cancel,
    get state() {
      return { ...state };
    },
  };
}
