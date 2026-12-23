import { elementColor, SPELL_LEAVES, SPELL_STRIKES, type Cast } from "./elements";
import type { Moment, Point } from "./field";
import { glow, halo } from "./sprites";

export const rnd = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
export const clamp = (n: number) => Math.min(1, Math.max(0, n));
/** Roughly this many specks per second, whatever the frame rate. */
export const rate = (perSecond: number, dt: number) => {
  const n = perSecond * dt;
  return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
};
export const flightOf = (t: number) => clamp((t - SPELL_LEAVES) / (SPELL_STRIKES - SPELL_LEAVES));
/** A bent path to a target: each target of one spell gets its own bend. */
export function path(from: Point, to: Point, i: number) {
  const side = (i % 2 ? -1 : 1) * (0.16 + 0.05 * i),
    dx = to.x - from.x,
    dy = to.y - from.y,
    cx = (from.x + to.x) / 2 - dy * side,
    cy = (from.y + to.y) / 2 + dx * side - 30;
  return (k: number): Point => ({
    x: (1 - k) ** 2 * from.x + 2 * k * (1 - k) * cx + k * k * to.x,
    y: (1 - k) ** 2 * from.y + 2 * k * (1 - k) * cy + k * k * to.y,
  });
}
/** Specks thrown outwards from a point. */
export function burst(count: number, each: (angle: number, i: number) => void) {
  for (let i = 0; i < count; i++) each((i / count) * Math.PI * 2 + rnd(-0.3, 0.3), i);
}
/** A wave of light running out over the field: wider than high, because the table is seen at an angle. */
export function ring({ ctx }: Moment, at: Point, radius: number, color: string, a: number) {
  if (a <= 0 || radius <= 0) return;
  const w = radius * 2.25,
    h = w * 0.82;
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, a);
  ctx.drawImage(halo(color), at.x - w / 2, at.y - h / 2, w, h);
  ctx.globalAlpha = 1;
}
export function light(
  { ctx }: Moment,
  at: Point,
  size: number,
  color: string,
  a: number,
  core = true,
) {
  if (a <= 0) return;
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, a);
  ctx.drawImage(glow(color, core), at.x - size / 2, at.y - size / 2, size, size);
  ctx.globalAlpha = 1;
}

/** Power gathers around the card before it leaves. */
export function gather(m: Moment, { from, element }: Cast) {
  const { t, dt, field } = m;
  if (t > SPELL_LEAVES) return;
  const color = elementColor[element];
  for (let i = rate(60, dt); i--;) {
    const a = rnd(0, Math.PI * 2),
      r = rnd(110, 170);
    field.throw({
      x: from.x + Math.cos(a) * r,
      y: from.y + Math.sin(a) * r,
      life: rnd(0.25, 0.4),
      size: rnd(7, 14),
      picture: glow(color, true),
      home: { ...from, bend: rnd(-0.5, 0.5) },
    });
  }
  field.shine({ ...from, height: 0.9, reach: 2.4, color, power: 1.1 * clamp(t / SPELL_LEAVES) });
}
