import { useSyncExternalStore } from "react";

/** The card renderer comes with three.js, so it is fetched on its own. Until it is there, and without WebGL, cards are drawn by the page. */
export type Engine = typeof import("./engine");
let engine: Engine | null = null,
  loading: Promise<void> | null = null;
const listeners = new Set<() => void>(),
  tell = () => listeners.forEach((listener) => listener());

export function prepareCards(scale: () => number): Promise<void> {
  return (loading ??= import("./engine").then(
    (loaded) => {
      const ready = loaded.start({
        scale,
        lost() {
          engine = null;
          tell();
        },
      });
      if (ready) engine = loaded;
      tell();
    },
    () => undefined,
  ));
}
/** The renderer while there is one. */
export const useCardEngine = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => engine,
    () => null,
  );
