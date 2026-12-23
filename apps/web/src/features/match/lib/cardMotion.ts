import { useEffect, useLayoutEffect, useRef, type MutableRefObject } from "react";
import type { PlayerId } from "@realms/contracts";
import type { CardPose, SlotLayout } from "@realms/renderer/Board";
import {
  landingTime,
  TOUCHDOWN,
  type ClashStep,
  type Landing,
  type PoseSpec,
} from "./combatReplay";

/** Where a real card is, relative to its resting place, while a fight is replayed. Pixels, degrees and 0..1 opacity. */
export type Pose = CardPose;
export type Poses = Record<string, Pose>;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const out = (p: number) => 1 - (1 - p) ** 3,
  smooth = (p: number) => p * p * (3 - 2 * p);

/** How far a striking card travels: most of the way to a card, about a card's height towards a player. */
export function lungeVector(
  spec: Pick<PoseSpec, "player" | "slot" | "toward">,
  slots: SlotLayout[],
  viewer: PlayerId,
): [number, number] {
  const from = slots.find((s) => s.player === spec.player && s.slot === spec.slot);
  if (!from || !spec.toward) return [0, 0];
  if ("life" in spec.toward) return [0, (spec.player === viewer ? -1 : 1) * from.height * 0.92];
  const toward = spec.toward,
    to = slots.find((s) => s.player === toward.player && s.slot === toward.slot);
  return to
    ? [
        (to.x + to.width / 2 - from.x - from.width / 2) * 0.64,
        (to.y + to.height / 2 - from.y - from.height / 2) * 0.64,
      ]
    : [0, 0];
}

export function poseAt(spec: PoseSpec, t: number, ms: number, [vx, vy]: [number, number]): Pose {
  const rest: Pose = { x: 0, y: 0, s: 1, rot: 0, alpha: 1, lift: false };
  switch (spec.mode) {
    case "lunge": {
      const p = clamp(t / ms);
      // A short pull back, then a hard drive at the target.
      const along = p < 0.34 ? -0.07 * out(p / 0.34) : -0.07 + 1.07 * ((p - 0.34) / 0.66) ** 2.2;
      return {
        ...rest,
        x: vx * along,
        y: vy * along,
        s: 1 + 0.04 * clamp(along + 0.07),
        lift: true,
      };
    }
    case "strike": {
      const u = clamp(t / 520);
      return {
        ...rest,
        x: vx,
        y: vy,
        s: 1.04 + 0.07 * (1 - out(u)),
        rot: 1.4 * Math.sin(u * 18) * (1 - u),
        lift: true,
      };
    }
    case "return": {
      const u = out(clamp(t / ms));
      return { ...rest, x: vx * (1 - u), y: vy * (1 - u), s: 1.04 - 0.04 * u, lift: u < 1 };
    }
    case "hit": {
      const u = clamp(t / 620);
      return { ...rest, x: Math.sin(u * 30) * 10 * (1 - u) ** 2 };
    }
    case "die": {
      // A shudder, and then the fire takes it from the foot upwards.
      const u = clamp(t / ms),
        base = spec.lunged ? 1.04 : 1,
        burn = clamp((u - 0.16) / 0.8);
      return {
        x: (spec.lunged ? vx : 0) + (u < 0.3 ? Math.sin(u * 60) * 7 * (1 - u / 0.3) : 0),
        y: spec.lunged ? vy : 0,
        s: base * (1 - 0.05 * burn),
        rot: 2 * burn,
        alpha: 1,
        lift: !!spec.lunged,
        burn,
        fire: spec.fire,
      };
    }
    case "land":
      return spec.landing ? landAt(spec.landing, t) : rest;
  }
}

/** A card on its way down to its slot: carried over, held for a breath, and dropped with its weight. */
export function landAt(landing: Landing, t: number): Pose {
  const { legend, weight } = landing,
    u = clamp(t / landingTime(landing)),
    carry = smooth(clamp(u / (legend ? 0.3 : 0.5))),
    drop = legend ? 0.07 : 0.17,
    fall = clamp((u - TOUCHDOWN + drop) / drop),
    after = clamp((u - TOUCHDOWN) / (1 - TOUCHDOWN)),
    top = legend ? 2.5 : 1.05,
    start = 0.75,
    height = (start + (top - start) * smooth(clamp(u / 0.4))) * (1 - fall ** 2.2),
    // It rocks once or twice where it lies, more the heavier it is.
    rock = after > 0 ? Math.exp(-5 * after) * Math.sin(after * 17) * 0.045 * weight : 0,
    // A legend turns once around itself in the air and shows its sleeve on the way.
    spin = legend ? Math.PI * 2 * (1 - smooth(clamp(u / 0.46))) : 0,
    sway = legend && after === 0 ? 0.1 * Math.sin(u * 13) * (1 - fall) : 0;
  return {
    x: landing.x * (1 - carry),
    y: landing.y * (1 - carry),
    s: landing.s + (1 + (legend ? 0.1 * (1 - fall) : 0) - landing.s) * carry,
    rot: legend ? -3 * (1 - fall) * smooth(clamp(u / 0.4)) : 0,
    alpha: 1,
    lift: after === 0,
    h: after > 0 ? 0.028 * Math.max(0, Math.sin(after * 9)) * Math.exp(-4 * after) : height,
    weight,
    gilt: legend,
    pitch:
      landing.pitch * (1 - carry) + sway + rock + (legend ? 0.16 : 0.1) * fall * (1 - fall) * 4,
    roll: landing.roll * (1 - carry) + spin + rock * 0.7,
  };
}

/** The page elements that move with a card. The 3D board moves the text face itself, so there only the flat board's do. */
function overlays(player: PlayerId, slot: number) {
  const face = document.querySelector<HTMLElement>(`[data-battlefield-slot="${player}-${slot}"]`),
    flat = document.querySelector<HTMLElement>(
      `.flat-slot[data-player="${player}"][data-slot="${slot}"]`,
    );
  return [
    { el: face, moves: !!flat },
    { el: flat, moves: true },
  ].filter((o): o is { el: HTMLElement; moves: boolean } => !!o.el);
}
type Style = { transform: string; opacity: string; zIndex: string };
const touched = new Set<HTMLElement>();
const clear = (el: HTMLElement) => {
  el.style.transform = el.style.opacity = el.style.zIndex = "";
};
/** Paint one frame: whatever is not in `frame` goes back to rest. */
function paint(frame: Map<HTMLElement, Style>) {
  for (const [el, style] of frame) {
    el.style.transform = style.transform;
    el.style.opacity = style.opacity;
    el.style.zIndex = style.zIndex;
    touched.add(el);
  }
  for (const el of touched)
    if (!frame.has(el)) {
      clear(el);
      touched.delete(el);
    }
}
const styleOf = (pose: Pose, moves: boolean): Style => ({
  transform: moves
    ? `translate(${pose.x}px,${pose.y}px) scale(${pose.s}) rotate(${pose.rot}deg)`
    : "",
  // The 3D board burns its text face away with the card; the flat board can only fade.
  opacity: moves && pose.burn ? String(1 - pose.burn) : pose.alpha < 1 ? String(pose.alpha) : "",
  zIndex: pose.lift ? "30" : "",
});

/** How much of a slot the card flying over it hides, 0..1. */
function cover(pose: Pose, from: SlotLayout, over: SlotLayout) {
  const size = pose.s * (1 + 0.085 * (pose.h ?? 0)),
    w = Math.min(from.width * size, over.width),
    h = Math.min(from.height * size, over.height),
    dx = Math.abs(from.x + from.width / 2 + pose.x - over.x - over.width / 2),
    dy = Math.abs(from.y + from.height / 2 + pose.y - over.y - over.height / 2),
    ox = Math.min(w, (from.width * size + over.width) / 2 - dx),
    oy = Math.min(h, (from.height * size + over.height) / 2 - dy);
  return ox > 0 && oy > 0 ? (ox * oy) / (over.width * over.height) : 0;
}

/**
 * Drives the real cards of the current step. The same pose moves the card's text face (DOM) and, through `poses`, its
 * 3D body, so there is one card on screen, not a copy standing in for it. A card a striker is standing on has its text
 * face hidden, because the page draws every face above the 3D bodies.
 */
export function useCardMotion(
  step: ClashStep | null,
  slots: SlotLayout[],
  viewer: PlayerId,
  poses: MutableRefObject<Poses>,
) {
  const layout = useRef(slots);
  layout.current = slots;
  // Before the browser paints, so a card is never seen for a frame where it is only about to land.
  useLayoutEffect(() => {
    if (!step) return;
    const t0 = performance.now(),
      specs = step.poses.map((spec) => ({ spec, vec: lungeVector(spec, layout.current, viewer) }));
    let frame = 0;
    const tick = () => {
      const t = Math.max(0, performance.now() - t0),
        next: Poses = {},
        styles = new Map<HTMLElement, Style>();
      for (const { spec, vec } of specs) {
        const pose = poseAt(spec, t, step.ms, vec);
        next[spec.id] = pose;
        for (const { el, moves } of overlays(spec.player, spec.slot))
          styles.set(el, styleOf(pose, moves));
      }
      for (const { spec, vec } of specs) {
        const pose = next[spec.id],
          total = Math.hypot(vec[0], vec[1]);
        if (
          spec.toward &&
          !("life" in spec.toward) &&
          total > 0 &&
          Math.hypot(pose.x, pose.y) > 0.7 * total &&
          ["lunge", "strike", "return"].includes(spec.mode)
        ) {
          for (const { el } of overlays(spec.toward.player, spec.toward.slot))
            styles.set(el, {
              ...(styles.get(el) ?? { transform: "", zIndex: "" }),
              opacity: "0",
            } as Style);
        }
      }
      // A card in the air passes over others: their text, which the page draws on top, makes way for it.
      for (const { spec } of specs) {
        const pose = next[spec.id],
          from = layout.current.find((s) => s.player === spec.player && s.slot === spec.slot);
        if (!from || pose.h === undefined || pose.h < 0.12) continue;
        for (const over of layout.current) {
          if (over === from) continue;
          const hidden = cover(pose, from, over);
          if (hidden < 0.04) continue;
          for (const { el, moves } of overlays(over.player, over.slot))
            if (!moves)
              styles.set(el, {
                ...(styles.get(el) ?? { transform: "", zIndex: "" }),
                opacity: String(clamp(1 - hidden * 4)),
              });
        }
      }
      poses.current = next;
      paint(styles);
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [step, viewer, poses]);
  // When the replay ends, hand every card back to the board.
  useEffect(() => {
    if (step) return;
    poses.current = {};
    paint(new Map());
  }, [step, poses]);
}
