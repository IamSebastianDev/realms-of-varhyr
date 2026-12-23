import type { Point, Script } from "./field";
import { ash, glow, halo, puff, shaft, streak } from "./sprites";

const rnd = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Steel on steel: sparks fly on in the direction of the blow. */
export function clang(at: Point, way: Point, power: number): Script {
  const heading = Math.atan2(way.y, way.x);
  let thrown = false;
  return ({ t, ctx, field }) => {
    if (!thrown) {
      thrown = true;
      const n = Math.round(12 + 7 * Math.min(5, power));
      for (let i = 0; i < n; i++) {
        const a = heading + rnd(-1.15, 1.15),
          v = rnd(160, 420 + 60 * Math.min(5, power));
        field.throw({
          ...at,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - 90,
          drag: 2,
          gravity: 760,
          life: rnd(0.25, 0.7),
          size: rnd(2.5, 4.5),
          along: 8,
          picture: streak("#ffb45a"),
        });
      }
    }
    const size = 150 + 26 * Math.min(5, power);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = clamp(1 - t * 6);
    ctx.drawImage(glow("#ffc27a", true), at.x - size / 2, at.y - size / 2, size, size);
    field.shine({
      ...at,
      height: 0.6,
      reach: 2.2,
      color: "#ffb060",
      power: (1.6 + 0.3 * Math.min(5, power)) * Math.exp(-t * 6),
    });
    return t < 0.5;
  };
}

/** The card itself burns on the board; this is what flies off it, and its last sparks going to the discard pile. */
export function pyre(
  box: Point & { w: number; h: number },
  pile: Point | undefined,
  seconds: number,
  color: string,
): Script {
  let gone = false,
    flakes = 0;
  return ({ t, dt, field }) => {
    const u = clamp(t / seconds),
      // The same way up as the burning edge of the card.
      front = box.y + box.h / 2 - box.h * clamp(u * 1.35 - 0.08);
    if (u < 1) {
      for (let i = 0; i < Math.ceil(150 * dt); i++)
        field.throw({
          x: box.x + rnd(-0.5, 0.5) * box.w,
          y: front + rnd(-12, 12),
          vx: rnd(-26, 26),
          vy: rnd(-150, -40),
          drag: 0.8,
          life: rnd(0.35, 0.95),
          size: rnd(5, 13),
          picture: glow(color, true),
        });
      for (flakes += 26 * dt; flakes > 1; flakes--)
        field.throw({
          x: box.x + rnd(-0.5, 0.5) * box.w,
          y: front,
          vx: rnd(-40, 60),
          vy: rnd(-110, -30),
          drag: 0.7,
          spin: rnd(-6, 6),
          life: rnd(0.8, 1.6),
          size: rnd(7, 14),
          light: false,
          picture: ash(Math.floor(rnd(0, 4))),
        });
      if (Math.random() < 14 * dt)
        field.throw({
          x: box.x + rnd(-0.4, 0.4) * box.w,
          y: front,
          vy: rnd(-80, -40),
          life: rnd(0.9, 1.5),
          size: rnd(50, 90),
          grow: 1,
          alpha: 0.3,
          light: false,
          picture: puff("#1a1613", Math.floor(rnd(0, 3))),
        });
    }
    field.shine({
      x: box.x,
      y: front,
      height: 0.4,
      reach: 1.7,
      color,
      power: 1.5 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1)) * rnd(0.85, 1.1),
    });
    if (u > 0.62 && !gone && pile) {
      gone = true;
      for (let i = 0; i < 22; i++)
        field.throw({
          x: box.x + rnd(-0.45, 0.45) * box.w,
          y: box.y + rnd(-0.45, 0.35) * box.h,
          life: 0.55 + i * 0.022,
          size: rnd(9, 18),
          picture: glow(color, true),
          home: { ...pile, bend: rnd(-0.28, 0.28) },
        });
    }
    return u < 1;
  };
}
/** Seconds the last sparks need to reach the pile once they have left (`pyre` lets them go at 62% of its time). */
export const PYRE_LEAVES = 0.62,
  PYRE_FLIGHT = 0.7;

/** A legend arrives: the field darkens, gold gathers under the card, and it comes down like a hammer. */
export function legend(at: Point & { w: number; h: number }, touch: number): Script {
  let landed = false;
  return ({ t, dt, ctx, field }) => {
    const s = t - touch;
    if (s < 0) {
      const u = clamp(t / touch);
      field.darken(0.9 * clamp(t / 0.35));
      for (let i = 0; i < Math.ceil(110 * dt); i++) {
        const a = rnd(0, Math.PI * 2),
          r = rnd(180, 330);
        field.throw({
          x: at.x + Math.cos(a) * r,
          y: at.y + Math.sin(a) * r * 0.82,
          life: rnd(0.45, 0.8),
          size: rnd(6, 15),
          picture: glow("#f0bf62", true),
          home: { x: at.x, y: at.y + 14, bend: rnd(0.25, 0.6) },
        });
      }
      field.shine({
        x: at.x,
        y: at.y,
        height: 0.5,
        reach: 1.7 + 0.9 * u,
        color: "#ffb545",
        power: 2.7 * u * u,
      });
      return true;
    }
    field.darken(0.9 * clamp(1 - s / 0.5));
    if (!landed) {
      landed = true;
      for (let i = 0; i < 74; i++) {
        const a = (i / 74) * Math.PI * 2 + rnd(-0.1, 0.1),
          v = rnd(220, 760);
        field.throw({
          x: at.x + Math.cos(a) * at.w * 0.5,
          y: at.y + Math.sin(a) * at.h * 0.5,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v * 0.78 - rnd(40, 240),
          drag: 1.9,
          gravity: 560,
          life: rnd(0.6, 1.45),
          size: rnd(3, 6),
          along: 9,
          picture: streak("#ffcf73"),
        });
      }
    }
    if (s < 1)
      for (let i = 0; i < Math.ceil(46 * dt); i++)
        field.throw({
          x: at.x + rnd(-0.75, 0.75) * at.w,
          y: at.y + rnd(-0.1, 0.55) * at.h,
          vx: rnd(-14, 14),
          vy: rnd(-110, -40),
          life: rnd(0.8, 1.5),
          size: rnd(5, 12),
          picture: glow("#f3c875", true),
        });
    // Shafts of light break out from under the card and turn a little as they go out.
    const fade = clamp(1 - s / 0.9) ** 1.5;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.translate(at.x, at.y);
    ctx.scale(1, 0.82);
    ctx.rotate(s * 0.22);
    for (let i = 0; i < 11; i++) {
      ctx.rotate((Math.PI * 2) / 11 + (i % 2 ? 0.09 : -0.09));
      const reach = (270 + 90 * ((i * 5) % 3)) * (1 - Math.exp(-s * 8)),
        wide = 74 + 26 * (i % 3);
      ctx.globalAlpha = fade * (i % 2 ? 0.6 : 0.95);
      ctx.drawImage(shaft("#ffc35e"), 48, -wide / 2, reach, wide);
    }
    ctx.restore();
    ctx.globalCompositeOperation = "lighter";
    const wave = 190 + 640 * (1 - Math.exp(-s * 3.4));
    ctx.globalAlpha = clamp(0.8 - s * 1.25);
    ctx.drawImage(halo("#ffc870"), at.x - wave / 2, at.y - wave * 0.41, wave, wave * 0.82);
    const flash = 560;
    ctx.globalAlpha = clamp(0.75 - s * 5);
    ctx.drawImage(glow("#ffcf7a", true), at.x - flash / 2, at.y - flash / 2, flash, flash);
    field.shine({
      x: at.x,
      y: at.y,
      height: 1.1,
      reach: 5,
      color: "#ffb84a",
      power: 5.2 * Math.exp(-s * 2.7),
    });
    return s < 1.6;
  };
}
