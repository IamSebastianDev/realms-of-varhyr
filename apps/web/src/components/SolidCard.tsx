import { useCallback, useEffect, useRef, type PointerEvent } from "react";
import type { Pose } from "@realms/renderer/card/engine";
import { useCardEngine } from "@realms/renderer/card/ready";
import "./solid-card.css";

/** How far a card leans at most, in degrees. */
const LEAN = { x: 11, y: 15 };

/** How the player holds a card: `packages/renderer/src/card` draws it that way. Null while cards are drawn by the page. */
export function useHand(sway: number, still: boolean, reach = 1, start = 0) {
  const engine = useCardEngine(),
    hand = useRef<Pose>({ x: 0, y: 0, spin: start, sway: 0 }),
    held = useRef<{ x: number; spin: number; last: number; speed: number } | null>(null);
  useEffect(() => {
    hand.current.sway = still ? 0 : sway;
    engine?.wake();
  }, [engine, sway, still]);
  const lean = useCallback(
      (event: PointerEvent<HTMLElement>) => {
        const box = event.currentTarget.getBoundingClientRect();
        if (still || !box.width) return;
        const unit = (at: number, from: number, length: number) =>
            Math.max(-1, Math.min(1, ((at - from) / length) * 2 - 1)) * reach,
          grip = held.current;
        hand.current.y = -unit(event.clientY, box.top, box.height);
        if (grip) {
          // Dragged across its own width it shows its other side.
          const spin = grip.spin + ((event.clientX - grip.x) / box.width) * Math.PI;
          grip.speed = grip.speed * 0.6 + (spin - grip.last) * 0.4;
          grip.last = hand.current.spin = spin;
          hand.current.x = 0;
        } else hand.current.x = unit(event.clientX, box.left, box.width);
        engine?.wake();
      },
      [engine, still, reach],
    ),
    release = useCallback(() => {
      const grip = held.current;
      held.current = null;
      hand.current.gripped = false;
      hand.current.x = hand.current.y = 0;
      // It settles on the side it was going to.
      if (grip) hand.current.spin = Math.round((grip.last + grip.speed * 7) / Math.PI) * Math.PI;
      engine?.wake();
    }, [engine]),
    grab = useCallback(
      (event: PointerEvent<HTMLElement>) => {
        if (still) return;
        const spin = hand.current.spin ?? 0;
        held.current = { x: event.clientX, spin, last: spin, speed: 0 };
        hand.current.gripped = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      [still],
    ),
    /** Turns it to a side: 0 is the face, half a turn its back. */
    turn = useCallback(
      (spin: number) => {
        hand.current.spin = spin;
        engine?.wake();
      },
      [engine],
    );
  return engine && { hand, lean, release, grab, turn };
}

/**
 * Lets a card lean towards the pointer and, while it waits, sway on its own; the gloss on it follows.
 * It runs only while something moves.
 */
export function useLean(
  sway: number,
  still: boolean,
  /** A card held in the hand leans further than one lying in a row, and the layers of its picture shift with it. */
  held: { reach?: { x: number; y: number }; layers?: boolean } = {},
) {
  const body = useRef<HTMLDivElement>(null),
    now = useRef({ x: 0, y: 0, toX: 0, toY: 0, held: false, frame: 0, last: 0 }),
    wish = useRef({ sway, still, reach: held.reach ?? LEAN, layers: held.layers });
  /** How it leans right now, for the light on a foil. */
  const leaning = useRef({ x: 0, y: 0 });
  wish.current = { sway, still, reach: held.reach ?? LEAN, layers: held.layers };
  const step = useCallback((time: number) => {
    const s = now.current,
      el = body.current;
    s.frame = 0;
    if (!el) return;
    const dt = Math.min(0.05, (time - (s.last || time)) / 1000),
      phase = (Number(el.dataset.lean) || 0) * 1.7,
      { reach, layers } = wish.current,
      held = s.held && !wish.current.still,
      amount = wish.current.still ? 0 : wish.current.sway,
      toX = held ? s.toX : Math.sin(time / 820 + phase) * amount,
      toY = held ? s.toY : Math.cos(time / 1130 + phase) * amount * 0.6,
      ease = 1 - Math.exp(-dt * 7);
    s.last = time;
    s.x += (toX - s.x) * ease;
    s.y += (toY - s.y) * ease;
    leaning.current = { x: s.x, y: s.y };
    const rest = !held && !amount && Math.abs(s.x) + Math.abs(s.y) < 0.004;
    if (rest) s.x = s.y = s.last = 0;
    el.style.transform = rest
      ? ""
      : `rotateX(${(-s.y * reach.x).toFixed(2)}deg) rotateY(${(s.x * reach.y).toFixed(2)}deg)`;
    if (layers)
      for (const [name, value] of [
        ["--card-art-x", s.x * -2.6],
        ["--card-art-y", s.y * 2.6],
        ["--card-box-x", s.x * 1.3],
        ["--card-box-y", s.y * -1.3],
        ["--card-cost-x", s.x * 6],
        ["--card-cost-y", s.y * -6],
      ] as const)
        el.style.setProperty(name, `${value.toFixed(2)}%`);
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
  return { body, lean, release, leaning };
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
