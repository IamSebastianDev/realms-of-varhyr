import { useEffect, useRef, useState } from "react";
import { cardArtUrl } from "../../../lib/cardArtUrl";
import { livingPainting, type Painting } from "../lib/livingPainting";

type Watcher = (time: number, x: number, y: number) => void;
const watchers = new Set<Watcher>();
let frame = 0,
  started = 0,
  aim = { x: 0, y: 0 },
  eye = { x: 0, y: 0 };

const follow = (event: PointerEvent) => {
  if (event.pointerType !== "touch")
    aim = {
      x: (event.clientX / window.innerWidth) * 2 - 1,
      y: (event.clientY / window.innerHeight) * 2 - 1,
    };
};
/** One clock and one eye for all paintings: it follows the mouse and wanders a little by itself. */
const tick = (now: number) => {
  frame = requestAnimationFrame(tick);
  const time = (now - started) / 1000;
  eye.x += (aim.x - eye.x) * 0.06;
  eye.y += (aim.y - eye.y) * 0.06;
  const x = eye.x * 0.75 + Math.sin(time * 0.31) * 0.42,
    y = eye.y * 0.75 + Math.sin(time * 0.23 + 1) * 0.3;
  for (const watch of watchers) watch(time, x, y);
};
const join = (watch: Watcher) => {
  if (!watchers.size) {
    started ||= performance.now();
    window.addEventListener("pointermove", follow, { passive: true });
    frame = requestAnimationFrame(tick);
  }
  watchers.add(watch);
  return () => {
    watchers.delete(watch);
    if (watchers.size) return;
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", follow);
  };
};

/** The painting of a door in the main menu. Until it is ready, and wherever it cannot live, the still one behind it shows. */
export function LivingPainting({ painting, still }: { painting: Painting; still: boolean }) {
  const frameRef = useRef<HTMLSpanElement>(null),
    [live, setLive] = useState<Awaited<ReturnType<typeof livingPainting>>>();
  useEffect(() => {
    let gone = false,
      end: (() => void) | undefined;
    // A canvas gives its drawing context away only once, so every start gets a new one.
    const canvas = document.createElement("canvas");
    frameRef.current!.append(canvas);
    void livingPainting(canvas, cardArtUrl(painting.id), painting).then(
      (made) => {
        if (gone) made?.end();
        else if (made) {
          end = made.end;
          setLive(made);
        }
      },
      () => undefined,
    );
    return () => {
      gone = true;
      end?.();
      canvas.remove();
      setLive(undefined);
    };
  }, [painting]);
  useEffect(() => {
    if (!live) return;
    if (still) {
      live.draw(0, 0, 0);
      return;
    }
    return join((time, x, y) => {
      live.draw(time, x, y);
      const door = frameRef.current?.parentElement;
      door?.style.setProperty("--look-x", x.toFixed(3));
      door?.style.setProperty("--look-y", y.toFixed(3));
    });
  }, [live, still]);
  return <span ref={frameRef} className="living-painting" data-live={!!live} aria-hidden="true" />;
}
