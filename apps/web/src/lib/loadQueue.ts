export type LoadTask = () => Promise<unknown>;

/**
 * Loads groups of things a few at a time, in the order they were added. Whoever needs a group now calls `bring`: it goes to
 * the front, and the answer says when all of it has arrived. A task that fails counts as done; its screen has a stand-in.
 */
export function createLoadQueue<Name extends string>(width: number) {
  type Group = {
    waiting: LoadTask[];
    open: number;
    done: number;
    total: number;
    ready: Promise<void>;
    finish: () => void;
  };
  const groups = new Map<Name, Group>();
  let order: Name[] = [],
    running = 0,
    limit = width;
  const listeners = new Set<() => void>();

  const next = (): [Group, LoadTask] | null => {
    for (const name of order) {
      const group = groups.get(name)!,
        task = group.waiting.shift();
      if (task) return [group, task];
    }
    return null;
  };
  const work = () => {
    while (running < limit) {
      const found = next();
      if (!found) return;
      const [group, task] = found;
      running++;
      void Promise.resolve()
        .then(task)
        .catch(() => {})
        .then(() => {
          running--;
          group.done++;
          if (--group.open === 0) group.finish();
          listeners.forEach((listener) => listener());
          work();
        });
    }
  };
  return {
    add(name: Name, tasks: LoadTask[]) {
      let finish = () => {};
      const ready = new Promise<void>((resolve) => (finish = resolve));
      groups.set(name, {
        waiting: [...tasks],
        open: tasks.length,
        done: 0,
        total: tasks.length,
        ready,
        finish,
      });
      order.push(name);
      if (!tasks.length) finish();
    },
    /** Starts the groups added so far. */
    start: work,
    /** How many things load at the same time from now on. */
    setWidth(value: number) {
      limit = value;
      work();
    },
    bring(name: Name): Promise<void> {
      const group = groups.get(name);
      if (!group) return Promise.resolve();
      order = [name, ...order.filter((other) => other !== name)];
      work();
      return group.ready;
    },
    isReady: (name: Name) => {
      const group = groups.get(name);
      return !group || group.open === 0;
    },
    progress(name: Name) {
      const group = groups.get(name);
      return group?.total ? group.done / group.total : 1;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
