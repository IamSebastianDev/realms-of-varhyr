import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

/** How far a card leans at most, in degrees. */
const LEAN = { x: 11, y: 15 },
  /** Half of `card-turn` in opening.css: now the card is seen from its edge. */
  HALF_TURN = 380;

/**
 * Lets a card lean towards the pointer and, while it waits, sway on its own; the gloss on it follows.
 * It runs only while something moves.
 */
export function useLean(sway: number, still: boolean) {
  const body = useRef<HTMLDivElement>(null),
    now = useRef({ x: 0, y: 0, toX: 0, toY: 0, held: false, frame: 0, last: 0 }),
    wish = useRef({ sway, still });
  wish.current = { sway, still };
  const step = useCallback((time: number) => {
    const s = now.current,
      el = body.current;
    s.frame = 0;
    if (!el) return;
    const dt = Math.min(0.05, (time - (s.last || time)) / 1000),
      phase = (Number(el.dataset.lean) || 0) * 1.7,
      held = s.held && !wish.current.still,
      amount = wish.current.still ? 0 : wish.current.sway,
      toX = held ? s.toX : Math.sin(time / 820 + phase) * amount,
      toY = held ? s.toY : Math.cos(time / 1130 + phase) * amount * 0.6,
      ease = 1 - Math.exp(-dt * 7);
    s.last = time;
    s.x += (toX - s.x) * ease;
    s.y += (toY - s.y) * ease;
    const rest = !held && !amount && Math.abs(s.x) + Math.abs(s.y) < 0.004;
    if (rest) s.x = s.y = s.last = 0;
    el.style.transform = rest
      ? ""
      : `rotateX(${(-s.y * LEAN.x).toFixed(2)}deg) rotateY(${(s.x * LEAN.y).toFixed(2)}deg)`;
    for (const gloss of el.querySelectorAll<HTMLElement>(".card-gloss > i")) {
      gloss.style.transform = `translate(${(s.x * 42).toFixed(1)}%, ${(s.y * -14).toFixed(1)}%)`;
      // Lying flat a card has no streak of light on it.
      gloss.style.opacity = Math.min(1, Math.abs(s.x) * 2.2 + Math.abs(s.y)).toFixed(2);
    }
    if (!rest) s.frame = requestAnimationFrame(step);
  }, []);
  const wake = useCallback(() => {
    if (!now.current.frame) now.current.frame = requestAnimationFrame(step);
  }, [step]);
  useEffect(() => {
    if (sway && !still) wake();
  }, [sway, still, wake]);
  useEffect(
    () => () => {
      cancelAnimationFrame(now.current.frame);
      now.current.frame = 0;
    },
    [],
  );
  const lean = useCallback(
    (event: PointerEvent) => {
      const box = body.current?.parentElement?.getBoundingClientRect();
      if (still || !box?.width) return;
      const unit = (at: number, from: number, length: number) =>
        Math.max(-1, Math.min(1, ((at - from) / length) * 2 - 1));
      now.current.toX = unit(event.clientX, box.left, box.width);
      now.current.toY = -unit(event.clientY, box.top, box.height);
      now.current.held = true;
      wake();
    },
    [still, wake],
  );
  const release = useCallback(() => {
    now.current.held = false;
  }, []);
  return { body, lean, release };
}

/** The light running over a face. It lies inside the face, so it turns with it. */
export const Gloss = () => (
  <span className="card-gloss" aria-hidden="true">
    <i />
  </span>
);

/** The four sides of a card as thick as good pasteboard. */
export const Edges = () => (
  <>
    {["left", "right", "top", "bottom"].map((side) => (
      <i key={side} className={`card-edge ${side}`} aria-hidden="true" />
    ))}
  </>
);

/** A card with edges, a shadow under it and light on it. `children` are its faces. */
export function CardSlab({
  order = 0,
  sway,
  still,
  turned,
  instant,
  children,
}: {
  /** The face is up, or on its way there. */
  turned: boolean;
  /** Without animation there is no half way. */
  instant: boolean;
  order?: number;
  sway: number;
  still: boolean;
  children: ReactNode;
}) {
  const { body, lean, release } = useLean(sway, still);
  // The faces are swapped by hand: Safari shows the far side of a card through the near one, whatever the styles say.
  const [front, setFront] = useState(turned && instant);
  useEffect(() => {
    if (!turned) return;
    const timer = window.setTimeout(() => setFront(true), instant ? 0 : HALF_TURN);
    return () => window.clearTimeout(timer);
  }, [turned, instant]);
  return (
    <div
      className="card-slab"
      data-side={front ? "front" : "back"}
      onPointerMove={lean}
      onPointerLeave={release}
      onPointerUp={release}
    >
      <span className="card-ground" aria-hidden="true" />
      <div className="card-lean" ref={body} data-lean={order}>
        <div className="booster-flip">
          <Edges />
          {children}
        </div>
      </div>
    </div>
  );
}
