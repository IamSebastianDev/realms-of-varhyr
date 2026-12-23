import { SPELL_LEAVES, SPELL_STRIKES, type Cast } from "./elements";
import type { Point, Script } from "./field";
import { burst, clamp, flightOf, gather, light, path, rate, ring, rnd } from "./paint";
import { arrow, column, glow, puff, rock, streak } from "./sprites";

/** The Black Host's magic: restless souls find the target, wind around it and drag its life upwards. */
export function curse(cast: Cast): Script {
  const souls = cast.to.flatMap((to, j) =>
    Array.from({ length: cast.to.length > 2 ? 2 : 4 }, (_, i) => ({
      to,
      way: path({ x: cast.from.x + rnd(-30, 30), y: cast.from.y + rnd(-50, 50) }, to, i + j),
      turn: (i / 4) * Math.PI * 2 + rnd(-0.3, 0.3),
      late: i * 0.035,
    })),
  );
  let struck = false;
  return (m) => {
    const { t, dt, field } = m;
    gather(m, cast);
    const s = t - SPELL_STRIKES;
    for (const soul of souls) {
      const k = clamp(flightOf(t - soul.late) ** 1.4 * (1 + soul.late));
      if (t < SPELL_LEAVES + soul.late || s > 0.95) continue;
      // It weaves on its way, circles what it caught, and rises.
      const c = soul.way(k),
        held = clamp(s / 0.95),
        a = soul.turn + t * 7.5,
        wide = k < 1 ? 26 * Math.sin(Math.PI * k) : 74 * (1 - held * 0.75),
        p = { x: c.x + Math.cos(a) * wide, y: c.y + Math.sin(a) * wide * 0.8 - held * held * 150 };
      light(m, p, k < 1 ? 58 : 44, "#5fd68f", (k < 1 ? 0.95 : 0.7) * (1 - held));
      for (let i = rate((k < 1 ? 70 : 34) / Math.sqrt(souls.length / 4), dt); i--;)
        field.throw({
          x: p.x + rnd(-6, 6),
          y: p.y + rnd(-6, 6),
          vx: rnd(-16, 16),
          vy: rnd(-46, -8),
          life: rnd(0.35, 0.75),
          size: rnd(22, 44),
          grow: -0.4,
          spin: rnd(-2, 2),
          alpha: 0.8,
          picture: puff(i % 3 ? "#2f9f63" : "#8ff0b4", i % 3),
        });
      field.shine({
        ...p,
        height: 0.6,
        reach: 2,
        color: "#37c777",
        power: 0.9 * (1 - held) * rnd(0.85, 1.1),
      });
    }
    if (s < 0) return true;
    for (const to of cast.to) {
      if (!struck) {
        burst(12, (a, i) =>
          field.throw({
            x: to.x + Math.cos(a) * 74,
            y: to.y + Math.sin(a) * 80,
            life: rnd(0.8, 1.3),
            vx: -Math.cos(a) * 58,
            vy: -Math.sin(a) * 50 - 34,
            size: rnd(80, 130),
            grow: 0.5,
            alpha: 0.6,
            spin: rnd(-1.4, 1.4),
            light: false,
            picture: puff("#07140d", i % 3),
          }),
        );
        burst(22, (a) =>
          field.throw({
            ...to,
            vx: Math.cos(a) * rnd(50, 210),
            vy: Math.sin(a) * rnd(40, 160) - 60,
            drag: 2.4,
            gravity: -90,
            life: rnd(0.6, 1.2),
            size: rnd(5, 11),
            picture: glow("#7dedab", true),
          }),
        );
      }
      if (s < 0.6)
        for (let i = rate(46 / Math.sqrt(cast.to.length), dt); i--;)
          field.throw({
            x: to.x + rnd(-58, 58),
            y: to.y + rnd(-20, 84),
            vx: rnd(-14, 14),
            vy: rnd(-190, -90),
            life: rnd(0.5, 0.95),
            size: rnd(30, 62),
            grow: -0.5,
            spin: rnd(-2, 2),
            alpha: 0.7,
            picture: puff(i % 2 ? "#238a52" : "#4fd68a", i % 3),
          });
      light(m, to, 270, "#4fd68a", 0.75 - s * 2);
      ring(m, to, 60 + 150 * (1 - Math.exp(-s * 3)), "#4fd68a", 0.6 - s * 0.9);
      field.shine({
        ...to,
        height: 0.9,
        reach: 3.2,
        color: "#2fc270",
        power: 3 * Math.exp(-s * 1.7) * rnd(0.88, 1.08),
      });
    }
    struck = true;
    return s < 1.5;
  };
}

/** The Crownlands' prayers: light leaves for the sky and comes down as a pillar. */
export function pillar(cast: Cast): Script {
  let struck = false;
  return (m) => {
    const { t, dt, ctx, field } = m;
    gather(m, cast);
    const u = flightOf(t);
    ctx.globalCompositeOperation = "lighter";
    if (u > 0 && u < 1) {
      const top = cast.from.y - 90 - 900 * u ** 1.6;
      ctx.globalAlpha = 0.8 * (1 - u);
      ctx.drawImage(column("#ffd98a"), cast.from.x - 46, top, 92, cast.from.y + 40 - top);
      ctx.globalAlpha = 1;
    }
    const s = t - SPELL_STRIKES + 0.1;
    if (s < 0) return true;
    for (const to of cast.to) {
      const foot = to.y + 74,
        fall = clamp(s / 0.1) ** 2,
        wide = 230 * (0.45 + 0.55 * clamp(s / 0.22)) * (1 - 0.72 * clamp((s - 0.45) / 0.65)),
        a = clamp((1.15 - s) / 0.55);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = a * 0.92;
      ctx.drawImage(column("#ffd98a"), to.x - wide / 2, -60, wide, (foot + 90) * fall);
      ctx.globalAlpha = a * 0.5;
      ctx.drawImage(column("#fff0c8"), to.x - wide * 0.2, -60, wide * 0.4, (foot + 74) * fall);
      ctx.globalAlpha = 1;
      if (s < 0.1) continue;
      if (!struck)
        burst(26, (angle) =>
          field.throw({
            x: to.x,
            y: to.y + 40,
            vx: Math.cos(angle) * rnd(120, 380),
            vy: Math.sin(angle) * rnd(60, 220) - 60,
            drag: 3,
            life: rnd(0.4, 0.9),
            size: rnd(3, 5),
            along: 8,
            picture: streak("#ffd98a"),
          }),
        );
      if (s < 0.85)
        for (let i = rate(54 / Math.sqrt(cast.to.length), dt); i--;)
          field.throw({
            x: to.x + rnd(-80, 80),
            y: to.y + rnd(0, 90),
            vy: rnd(-170, -60),
            life: rnd(0.6, 1.3),
            size: rnd(5, 12),
            picture: glow("#ffe3a0", true),
          });
      light(m, { x: to.x, y: to.y + 30 }, 330, "#ffd98a", 0.9 - s * 1.7);
      ring(m, to, 50 + 210 * (1 - Math.exp(-s * 3.4)), "#ffd98a", 0.8 - s);
      field.shine({
        ...to,
        height: 1.3,
        reach: 4,
        color: "#ffc766",
        power: 3.8 * a * clamp(s / 0.15),
      });
    }
    if (s >= 0.1) struck = true;
    return s < 1.5;
  };
}

/** The mountain comes down: boulders fall out of the sky, throw up dust and roll away as rubble. */
export function stone(cast: Cast): Script {
  type Boulder = {
    x: number;
    y: number;
    size: number;
    at: number;
    lean: number;
    kind: number;
    down: boolean;
  };
  const many = cast.to.length > 2 ? 4 : 8;
  const boulders: Boulder[] = cast.to.flatMap((to) =>
    Array.from({ length: many }, (_, i) => ({
      x: to.x + (i ? rnd(-78, 78) : 0),
      y: to.y + (i ? rnd(-64, 84) : 6),
      // The biggest one lands on the strike, the rest around it.
      size: i ? rnd(42, 84) : 150,
      at: SPELL_STRIKES + (i ? rnd(-0.12, 0.34) : 0),
      lean: rnd(-160, 160),
      kind: i % 4,
      down: false,
    })),
  );
  return (m) => {
    const { t, ctx, field } = m;
    gather(m, cast);
    for (const b of boulders) {
      const k = clamp(1 - (b.at - t) / 0.42);
      if (k <= 0 || b.down) continue;
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.5 * k;
      const shade = b.size * (1.9 - 0.7 * k);
      ctx.drawImage(puff("#000000"), b.x - shade / 2, b.y - shade * 0.35, shade, shade * 0.8);
      const high = 1 - k ** 2,
        x = b.x + b.lean * high,
        y = b.y - (b.y + 160) * high,
        size = b.size * (1 + 0.5 * high);
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.translate(x, y);
      ctx.rotate(b.lean * 0.02 + t * (b.lean > 0 ? 5 : -5));
      ctx.drawImage(rock(b.kind), -size / 2, -size / 2, size, size);
      ctx.restore();
      if (k < 1) continue;
      b.down = true;
      const heavy = b.size / 78;
      burst(Math.round(6 * heavy), (a, i) =>
        field.throw({
          x: b.x,
          y: b.y,
          vx: Math.cos(a) * rnd(60, 190) * heavy ** 0.5,
          vy: Math.sin(a) * rnd(40, 120) * heavy ** 0.5 - 34,
          drag: 2.6,
          life: rnd(0.8, 1.5),
          size: rnd(50, 90) * heavy ** 0.6,
          grow: 0.9,
          alpha: 0.6,
          spin: rnd(-1.2, 1.2),
          light: false,
          picture: puff(i % 2 ? "#a08f76" : "#6d6154", i % 3),
        }),
      );
      burst(Math.round(7 * heavy), (a, i) =>
        field.throw({
          x: b.x,
          y: b.y,
          vx: Math.cos(a) * rnd(90, 340),
          vy: Math.sin(a) * rnd(60, 200) - rnd(120, 300),
          gravity: 980,
          spin: rnd(-14, 14),
          life: rnd(0.5, 0.95),
          size: rnd(7, 19) * heavy ** 0.4,
          light: false,
          picture: rock(i % 4),
        }),
      );
    }
    const s = t - SPELL_STRIKES;
    if (s < 0) return true;
    for (const to of cast.to) {
      light(m, to, 240, "#ffdca0", 0.5 - s * 3.4);
      field.shine({
        ...to,
        height: 1,
        reach: 2.8,
        color: "#d9b27a",
        power: 1.9 * Math.exp(-s * 4),
      });
    }
    return s < 1.2;
  };
}

/** Arrows from the caster's own ranks. They rise, tip over, and stay in what they hit for a moment. */
export function steel(cast: Cast): Script {
  const ranks: Point = cast.home ?? cast.from,
    many = cast.to.length > 2 ? 4 : cast.to.length > 1 ? 5 : 7;
  const arrows = cast.to.flatMap((to) =>
    Array.from({ length: many }, (_, i) => {
      const aim = { x: to.x + rnd(-44, 44), y: to.y + rnd(-58, 50) },
        start = { x: ranks.x + rnd(-330, 330), y: ranks.y + Math.sign(ranks.y - to.y) * 90 },
        late = i ? rnd(-0.06, 0.2) : 0;
      return { start, aim, late, high: rnd(120, 210), size: rnd(12, 15), hit: false, angle: 0 };
    }),
  );
  const FLIGHT = 0.44;
  return (m) => {
    const { t, ctx, field } = m;
    gather(m, cast);
    const s = t - SPELL_STRIKES;
    for (const a of arrows) {
      const since = s - a.late,
        k = clamp(1 + since / FLIGHT);
      if (k <= 0) continue;
      const at = (n: number): Point => ({
        x: a.start.x + (a.aim.x - a.start.x) * n,
        y: a.start.y + (a.aim.y - a.start.y) * n - Math.sin(Math.PI * n) * a.high,
      });
      const p = at(k);
      if (k < 1) {
        const q = at(k + 0.02);
        a.angle = Math.atan2(q.y - p.y, q.x - p.x);
      } else if (!a.hit) {
        a.hit = true;
        burst(9, (n) => {
          const back = a.angle + Math.PI + Math.sin(n) * 1.1,
            v = rnd(120, 380);
          field.throw({
            ...a.aim,
            vx: Math.cos(back) * v,
            vy: Math.sin(back) * v - 60,
            drag: 2,
            gravity: 640,
            life: rnd(0.25, 0.6),
            size: rnd(2.5, 4),
            along: 7,
            picture: streak("#ffd9a0"),
          });
        });
      }
      const near = 1 + 0.7 * Math.sin(Math.PI * k),
        high = a.size * near,
        long = high * 6.6 * (k < 1 ? 1 : 0.74);
      if (k < 1) {
        ctx.globalCompositeOperation = "lighter";
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(a.angle);
        ctx.globalAlpha = 0.35 * k;
        ctx.drawImage(streak("#ffe2b8"), -long * 2.4, -high * 0.3, long * 2.2, high * 0.6);
        ctx.restore();
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.save();
      ctx.globalAlpha = clamp((1.05 - since) / 0.35);
      ctx.translate(p.x, p.y);
      // It quivers where it stuck.
      ctx.rotate(a.angle + (k < 1 ? 0 : Math.sin(since * 70) * 0.09 * Math.exp(-since * 9)));
      ctx.drawImage(arrow(), -long, -high / 2, long, high);
      ctx.restore();
    }
    if (s < 0) return true;
    for (const to of cast.to) {
      light(m, to, 190, "#ffdcae", 0.65 - s * 3.4);
      field.shine({
        ...to,
        height: 0.8,
        reach: 2.2,
        color: "#ffc88a",
        power: 1.6 * Math.exp(-s * 5),
      });
    }
    return s < 1.4;
  };
}
