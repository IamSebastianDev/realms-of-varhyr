import { useSyncExternalStore } from "react";
import { sceneTransition } from "./sceneTransition";

let shown = false,
  latest = 0;
const listeners = new Set<() => void>();
const show = (next: boolean) => {
  if (shown === next) return;
  shown = next;
  listeners.forEach((listener) => listener());
};
export const useVeil = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => shown,
  );

/** A short wait passes unseen; a longer one is covered. No wait is longer than the last. */
const UNSEEN = 160,
  LONGEST = 12_000;

/** Changes the scene once what it shows has arrived. The last one asked for wins. */
export function enterScene(needs: Promise<unknown> | null, update: () => void) {
  const mine = ++latest;
  if (!needs) {
    show(false);
    sceneTransition(update);
    return;
  }
  const cover = setTimeout(() => show(true), UNSEEN),
    go = () => {
      clearTimeout(cover);
      clearTimeout(limit);
      if (mine !== latest) return;
      latest++;
      sceneTransition(() => {
        show(false);
        update();
      });
    },
    limit = setTimeout(go, LONGEST);
  needs.then(go, go);
}
