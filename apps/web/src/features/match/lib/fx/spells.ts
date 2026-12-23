import { elementColor, SPELL_LEAVES, SPELL_STRIKES, type Cast, type Element } from "./elements";
import type { Moment, Point, Script } from "./field";
import { burst, clamp, flightOf, gather, light, path, rate, ring, rnd } from "./paint";
import { curse, pillar, steel, stone } from "./rites";
import { glow, puff, shard, streak } from "./sprites";

function fire(cast: Cast): Script {
  const ways = cast.to.map((to, i) => path(cast.from, to, i));
  let struck = false,
    smoked = false;
  return (m) => {
    const { t, dt, field } = m;
    gather(m, cast);
    const u = flightOf(t),
      k = u ** 1.5;
    if (u > 0 && u < 1)
      for (const way of ways) {
        const p = way(k),
          q = way(Math.max(0, k - 0.05)),
          bx = (q.x - p.x) * 3,
          by = (q.y - p.y) * 3;
        for (let i = rate(150 / Math.sqrt(ways.length), dt); i--;)
          field.throw({
            x: p.x + rnd(-9, 9),
            y: p.y + rnd(-9, 9),
            vx: bx + rnd(-40, 40),
            vy: by + rnd(-60, 20),
            life: rnd(0.25, 0.55),
            size: rnd(26, 52),
            grow: -0.6,
            spin: rnd(-4, 4),
            picture: puff(Math.random() < 0.55 ? "#ff6a1c" : "#ffb347", i % 3),
          });
        for (let i = rate(34, dt); i--;)
          field.throw({
            ...p,
            vx: bx * 1.4 + rnd(-90, 90),
            vy: by + rnd(-120, 30),
            gravity: 260,
            life: rnd(0.4, 0.9),
            size: 3,
            along: 7,
            picture: streak("#ffa040"),
          });
        light(m, p, 104, "#ff8a3c", 0.95);
        field.shine({
          ...p,
          height: 0.7,
          reach: 2.2,
          color: "#ff7a2a",
          power: 1.7 * rnd(0.8, 1.1),
        });
      }
    const s = t - SPELL_STRIKES;
    if (s < 0) return true;
    for (const to of cast.to) {
      if (!struck) {
        const share = 1 / Math.sqrt(cast.to.length);
        burst(Math.round(44 * share), (a) => {
          const v = rnd(50, 330);
          field.throw({
            ...to,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v * 0.8 - 50,
            drag: 4.5,
            gravity: -120,
            life: rnd(0.4, 0.95),
            size: rnd(44, 100),
            grow: 0.3,
            alpha: 0.5,
            spin: rnd(-3, 3),
            picture: puff(
              ["#f0420c", "#ff6a1c", "#ff9a34"][Math.floor(rnd(0, 3))],
              Math.round(v) % 3,
            ),
          });
        });
        burst(Math.round(30 * share), (a) => {
          const v = rnd(180, 560);
          field.throw({
            ...to,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v * 0.8 - 160,
            drag: 1.4,
            gravity: 620,
            life: rnd(0.5, 1.2),
            size: rnd(3, 5),
            along: 8,
            picture: streak("#ffb04a"),
          });
        });
      }
      // Smoke stands where the flames have been.
      if (!smoked && s > 0.3)
        burst(Math.round(10 / Math.sqrt(cast.to.length)), (a, i) =>
          field.throw({
            x: to.x + Math.cos(a) * 34,
            y: to.y + Math.sin(a) * 26,
            vx: Math.cos(a) * 40,
            vy: rnd(-110, -40),
            drag: 1.2,
            life: rnd(0.9, 1.6),
            size: rnd(60, 110),
            grow: 1.1,
            alpha: 0.34,
            spin: rnd(-1, 1),
            light: false,
            picture: puff("#1c1714", i % 3),
          }),
        );
      light(m, to, 330, "#ff8a3c", 0.9 - s * 4.5);
      ring(m, to, 40 + 200 * (1 - Math.exp(-s * 5)), "#ff9a4a", 0.9 - s * 1.7);
      field.shine({
        ...to,
        height: 0.8,
        reach: 3.4,
        color: "#ff6a20",
        power: 4.2 * Math.exp(-s * 3) * rnd(0.82, 1.1),
      });
    }
    struck = true;
    smoked = s > 0.3;
    return s < 1.4;
  };
}

function ice(cast: Cast): Script {
  const each = cast.to.length > 2 ? 3 : cast.to.length > 1 ? 4 : 7;
  const splinters = cast.to.flatMap((to, j) =>
    Array.from({ length: each }, (_, i) => {
      const aim = { x: to.x + rnd(-34, 34), y: to.y + rnd(-44, 44) };
      return {
        to,
        way: path(
          { x: cast.from.x + rnd(-46, 46), y: cast.from.y + rnd(-60, 60) },
          aim,
          (i + j) % 5,
        ),
        late: (i / each) * 0.2,
        size: rnd(15, 25),
        kind: i % 3,
        done: false,
      };
    }),
  );
  const spikes = cast.to.map(() =>
    Array.from({ length: 13 }, (_, i) => ({
      a: (i / 13) * Math.PI * 2 + rnd(-0.16, 0.16),
      length: rnd(46, 98),
      size: rnd(13, 23),
      kind: i % 3,
    })),
  );
  let struck = false;
  return (m) => {
    const { t, dt, ctx, field } = m;
    gather(m, cast);
    for (const s of splinters) {
      const u = clamp((t - SPELL_LEAVES + 0.12 - s.late) / (SPELL_STRIKES - SPELL_LEAVES - 0.12));
      if (s.done || t < SPELL_LEAVES - 0.25 + s.late) continue;
      const k = u ** 2.1,
        p = s.way(k),
        q = s.way(Math.min(1, k + 0.02)),
        angle = Math.atan2(q.y - p.y, q.x - p.x);
      ctx.save();
      ctx.globalAlpha = clamp((t - (SPELL_LEAVES - 0.25 + s.late)) / 0.12);
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.drawImage(shard("#8cc8f5", s.kind), -s.size * 3, -s.size / 2, s.size * 4.2, s.size);
      ctx.restore();
      if (u > 0)
        for (let i = rate(26, dt); i--;)
          field.throw({
            x: p.x + rnd(-6, 6),
            y: p.y + rnd(-6, 6),
            vy: rnd(8, 40),
            life: rnd(0.3, 0.7),
            size: rnd(5, 11),
            picture: glow("#bfe4ff", true),
          });
      if (u >= 1) {
        s.done = true;
        burst(5, (a, i) =>
          field.throw({
            ...p,
            vx: Math.cos(a) * rnd(90, 300),
            vy: Math.sin(a) * rnd(90, 260) - 70,
            gravity: 560,
            spin: rnd(-9, 9),
            rot: a,
            life: rnd(0.4, 0.8),
            size: rnd(7, 12),
            along: 3.2,
            light: false,
            picture: shard("#a8d8fa", i % 3),
          }),
        );
      }
    }
    const u = flightOf(t);
    if (u > 0 && u < 1)
      for (const [i, to] of cast.to.entries())
        field.shine({
          ...path(cast.from, to, i)(u ** 2),
          height: 0.6,
          reach: 1.8,
          color: "#7fbcff",
          power: 1,
        });
    const s = t - SPELL_STRIKES;
    if (s < 0) return true;
    for (const [j, to] of cast.to.entries()) {
      if (!struck)
        burst(14, (a, i) =>
          field.throw({
            ...to,
            vx: Math.cos(a) * rnd(40, 130),
            vy: Math.sin(a) * rnd(30, 100),
            drag: 1.6,
            life: rnd(1, 1.7),
            size: rnd(70, 130),
            grow: 0.9,
            alpha: 0.42,
            picture: puff("#6f9fc4", i % 3),
          }),
        );
      // Frost shoots up around the card, stands for a moment and melts back.
      const out = 1 - (1 - clamp(s / 0.14)) ** 3,
        a = clamp((1.15 - s) / 0.5);
      for (const spike of spikes[j]) {
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(to.x + Math.cos(spike.a) * 58, to.y + Math.sin(spike.a) * 62);
        ctx.rotate(spike.a);
        ctx.drawImage(
          shard("#8cc8f5", spike.kind),
          0,
          -spike.size / 2,
          spike.length * out,
          spike.size,
        );
        ctx.restore();
      }
      light(m, to, 260, "#a9dcff", 0.9 - s * 4);
      ring(m, to, 50 + 170 * (1 - Math.exp(-s * 4)), "#a9dcff", 0.8 - s * 1.2);
      field.shine({
        ...to,
        height: 0.9,
        reach: 3,
        color: "#6fb2ff",
        power: 3 * Math.exp(-s * 1.9),
      });
    }
    struck = true;
    return s < 1.5;
  };
}

type Stream = { deep: string; body: string; crest: string; drop: string; after: string };
const SEA: Stream = {
  deep: "#2f9d98",
  body: "#6fdccf",
  crest: "#eafffb",
  drop: "#8fe8dc",
  after: "#a8f0c8",
};
/** The druids' magic flows the same way, green and gold. */
const WILD: Stream = {
  deep: "#6f9a2c",
  body: "#b7d65a",
  crest: "#fbffe0",
  drop: "#d3e87c",
  after: "#e6d36a",
};
function water(cast: Cast, tint = SEA): Script {
  const ways = cast.to.map((to, i) => path(cast.from, to, i));
  let struck = false;
  return (m) => {
    const { t, ctx, dt, field } = m;
    gather(m, cast);
    const u = flightOf(t),
      k = u ** 1.35;
    if (u > 0 && t < SPELL_STRIKES + 0.22)
      for (const way of ways) {
        // Two strands wind around each other and thin out towards their tail.
        for (const strand of [0, Math.PI]) {
          ctx.globalCompositeOperation = "lighter";
          let old: Point | null = null;
          for (let i = 0; i <= 22; i++) {
            const at = k - 0.42 * (1 - i / 22) + clamp((t - SPELL_STRIKES) / 0.22) * 0.42;
            if (at < 0 || at > 1) {
              old = null;
              continue;
            }
            const p = way(at),
              q = way(Math.min(1, at + 0.01)),
              d = Math.hypot(q.x - p.x, q.y - p.y) || 1,
              w =
                Math.sin(at * 17 + strand + t * 5) *
                17 *
                Math.sin(Math.PI * Math.min(1, at + 0.08)),
              here = { x: p.x - ((q.y - p.y) / d) * w, y: p.y + ((q.x - p.x) / d) * w };
            if (old) {
              for (const [width, color, a] of [
                [15, tint.deep, 0.22],
                [6, tint.body, 0.55],
                [2, tint.crest, 0.9],
              ] as const) {
                ctx.globalAlpha = (a * i) / 22;
                ctx.lineWidth = (width * (6 + i)) / 28;
                ctx.lineCap = "round";
                ctx.strokeStyle = color;
                ctx.beginPath();
                ctx.moveTo(old.x, old.y);
                ctx.lineTo(here.x, here.y);
                ctx.stroke();
              }
            }
            old = here;
          }
        }
        ctx.globalAlpha = 1;
        const p = way(Math.min(1, k));
        if (u < 1) {
          for (let i = rate(46, dt); i--;)
            field.throw({
              x: p.x + rnd(-14, 14),
              y: p.y + rnd(-14, 14),
              vx: rnd(-50, 50),
              vy: rnd(-70, 20),
              gravity: 420,
              life: rnd(0.3, 0.7),
              size: rnd(5, 10),
              picture: glow(tint.drop, true),
            });
          light(m, p, 78, tint.body, 0.85);
          field.shine({ ...p, height: 0.6, reach: 1.9, color: tint.body, power: 1.3 });
        }
      }
    const s = t - SPELL_STRIKES;
    if (s < 0) return true;
    for (const to of cast.to) {
      if (!struck)
        burst(30, (a) => {
          const v = rnd(90, 320);
          field.throw({
            ...to,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v * 0.6 - rnd(120, 320),
            gravity: 900,
            life: rnd(0.45, 0.85),
            size: rnd(6, 13),
            picture: glow(tint.drop, true),
          });
        });
      // What it leaves behind rises gently.
      if (s < 0.8)
        for (let i = rate(34 / cast.to.length, dt); i--;)
          field.throw({
            x: to.x + rnd(-66, 66),
            y: to.y + rnd(-10, 84),
            vy: rnd(-95, -40),
            life: rnd(0.7, 1.3),
            size: rnd(5, 12),
            picture: glow(tint.after, true),
          });
      for (const late of [0, 0.16, 0.32]) {
        const r = s - late;
        if (r > 0) ring(m, to, 30 + 190 * (1 - Math.exp(-r * 2.8)), tint.body, 0.8 - r);
      }
      light(m, to, 240, tint.body, 0.8 - s * 2.6);
      field.shine({
        ...to,
        height: 0.8,
        reach: 2.8,
        color: tint.body,
        power: 2.6 * Math.exp(-s * 1.7),
      });
    }
    struck = true;
    return s < 1.4;
  };
}

/** A jagged line: the middle of every stretch is pushed aside, again and again. */
function jagged(a: Point, b: Point, wild: number) {
  let points = [a, b];
  for (let push = wild; push > 3; push *= 0.52)
    points = points.flatMap((p, i) => {
      const q = points[i + 1];
      if (!q) return [p];
      const dx = q.x - p.x,
        dy = q.y - p.y,
        d = Math.hypot(dx, dy) || 1,
        off = rnd(-push, push);
      return [p, { x: (p.x + q.x) / 2 - (dy / d) * off, y: (p.y + q.y) / 2 + (dx / d) * off }];
    });
  return points;
}
function bolt({ ctx }: Moment, points: Point[], width: number, a: number) {
  ctx.globalCompositeOperation = "lighter";
  ctx.lineJoin = ctx.lineCap = "round";
  for (const [w, color, alpha] of [
    [7, "#3c4cc0", 0.2],
    [3.2, "#8a9cff", 0.5],
    [1, "#fbfcff", 1],
  ] as const) {
    ctx.globalAlpha = a * alpha;
    ctx.lineWidth = width * w;
    ctx.strokeStyle = color;
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function lightning(cast: Cast): Script {
  type Fork = { points: Point[]; width: number };
  let forks: Fork[] = [],
    redraw = 0,
    struck = false,
    smoked = false;
  return (m) => {
    const { t, dt, field } = m;
    gather(m, cast);
    redraw -= dt;
    const s = t - SPELL_STRIKES;
    if (redraw <= 0) {
      redraw = 0.045;
      forks = [];
      if (s < 0) {
        // It crackles over the card, more and more.
        const heat = clamp(t / SPELL_STRIKES);
        for (let i = 0; i < 1 + Math.floor(heat * 4); i++) {
          const a = rnd(0, Math.PI * 2),
            r = rnd(70, 95);
          forks.push({
            points: jagged(
              { x: cast.from.x + Math.cos(a) * r, y: cast.from.y + Math.sin(a) * r * 1.25 },
              {
                x: cast.from.x + Math.cos(a + 1) * (r + 26),
                y: cast.from.y + Math.sin(a + 1) * (r + 22) * 1.25,
              },
              22,
            ),
            width: 0.8,
          });
        }
      } else if (s < 0.4)
        for (const to of cast.to) {
          const trunk = jagged({ x: to.x + rnd(-150, 150), y: -30 }, to, 78);
          forks.push({ points: trunk, width: 2.5 });
          forks.push({ points: jagged(cast.from, to, 46), width: 1.3 });
          for (let i = 0; i < 4; i++) {
            const start = trunk[Math.floor(trunk.length * rnd(0.25, 0.8))];
            forks.push({
              points: jagged(start, { x: start.x + rnd(-150, 150), y: start.y + rnd(50, 150) }, 26),
              width: 0.8,
            });
          }
        }
    }
    const flicker = s < 0 ? 0.75 : clamp(1.15 - s * 2.4) * rnd(0.55, 1.05);
    for (const fork of forks) bolt(m, fork.points, fork.width, flicker);
    if (s < 0) {
      field.shine({
        ...cast.from,
        height: 1,
        reach: 2.6,
        color: "#7f8cff",
        power: 1.2 * clamp(t / SPELL_STRIKES) * rnd(0.4, 1.2),
      });
      return true;
    }
    for (const to of cast.to) {
      if (!struck) {
        burst(34, (a) => {
          const v = rnd(200, 640);
          field.throw({
            ...to,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v * 0.7 - 140,
            drag: 1.8,
            gravity: 760,
            life: rnd(0.35, 0.95),
            size: rnd(3, 5),
            along: 9,
            picture: streak("#aebcff"),
          });
        });
      }
      if (!smoked && s > 0.28)
        burst(8, (a, i) =>
          field.throw({
            ...to,
            vx: Math.cos(a) * 46,
            vy: rnd(-90, -30),
            life: rnd(0.8, 1.4),
            size: rnd(60, 100),
            grow: 1,
            alpha: 0.35,
            light: false,
            picture: puff("#1b1c24", i % 3),
          }),
        );
      light(m, to, 420, "#aab6ff", 1.1 - s * 3.6);
      ring(m, to, 40 + 230 * (1 - Math.exp(-s * 6)), "#b4c0ff", 0.9 - s * 1.8);
      field.shine({
        ...to,
        height: 1.8,
        reach: 5.5,
        color: "#8c9cff",
        power: 6 * Math.exp(-s * 4) * rnd(0.6, 1.15),
      });
    }
    struck = true;
    smoked = s > 0.28;
    return s < 1.2;
  };
}

function arcane(cast: Cast): Script {
  const ways = cast.to.map((to, i) => path(cast.from, to, i));
  let struck = false;
  return (m) => {
    const { t, ctx, dt, field } = m;
    gather(m, cast);
    const u = flightOf(t);
    if (u > 0 && u < 1)
      for (const way of ways)
        for (const lead of [0, 0.07, 0.14]) {
          const k = clamp(u ** 1.4 - lead * (1 - u)),
            c = way(k),
            a = t * 13 + lead * 30,
            p = { x: c.x + Math.cos(a) * 15 * (1 - u), y: c.y + Math.sin(a) * 15 * (1 - u) };
          light(m, p, 46, "#9dbbff", 0.95);
          for (let i = rate(40, dt); i--;)
            field.throw({
              ...p,
              vx: rnd(-22, 22),
              vy: rnd(-22, 22),
              life: rnd(0.3, 0.7),
              size: rnd(5, 10),
              picture: glow("#7f9dff", true),
            });
          field.shine({ ...p, height: 0.6, reach: 1.7, color: "#6f8cff", power: 0.7 });
        }
    const s = t - SPELL_STRIKES;
    if (s < -0.3) return true;
    for (const to of cast.to) {
      // A seal closes around what is chosen.
      const open = clamp((s + 0.3) / 0.4),
        a = clamp((1 - s) / 0.5) * open,
        r = 92 * (1.5 - 0.5 * (1 - (1 - open) ** 3));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = a * 0.85;
      ctx.translate(to.x, to.y);
      ctx.scale(1, 0.86);
      ctx.rotate(t * 0.9);
      ctx.strokeStyle = "#b9ceff";
      ctx.lineWidth = 2;
      for (const [radius, ticks, length] of [
        [r, 16, 9],
        [r * 0.78, 8, 15],
      ] as const) {
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        for (let i = 0; i < ticks; i++) {
          const x = Math.cos((i / ticks) * Math.PI * 2),
            y = Math.sin((i / ticks) * Math.PI * 2);
          ctx.moveTo(x * radius, y * radius);
          ctx.lineTo(x * (radius - length), y * (radius - length));
        }
        ctx.stroke();
        ctx.rotate(-t * 2.1);
      }
      ctx.restore();
      if (s >= 0) {
        if (!struck)
          burst(26, (angle) =>
            field.throw({
              ...to,
              vx: Math.cos(angle) * rnd(60, 230),
              vy: Math.sin(angle) * rnd(60, 200) - 30,
              drag: 2.6,
              life: rnd(0.5, 1.1),
              size: rnd(6, 13),
              picture: glow("#9dbbff", true),
            }),
          );
        light(m, to, 230, "#9dbbff", 0.75 - s * 2.6);
      }
      field.shine({
        ...to,
        height: 0.8,
        reach: 2.6,
        color: "#6f90ff",
        power: 2.2 * open * Math.exp(-Math.max(0, s) * 1.9),
      });
    }
    if (s >= 0) struck = true;
    return s < 1.2;
  };
}

/** A spell that strikes nobody: its light gathers, spreads over the field and goes to the hand that cast it. */
function gift({ element, from, home }: Cast): Script {
  const color = elementColor[element];
  let given = false;
  return (m) => {
    const { t, field } = m;
    gather(m, { element, from, to: [] });
    const s = t - SPELL_LEAVES - 0.2;
    if (s < 0) return true;
    if (!given) {
      given = true;
      burst(34, (a) =>
        field.throw({
          x: from.x + Math.cos(a) * rnd(40, 74),
          y: from.y + Math.sin(a) * rnd(60, 100),
          vx: Math.cos(a) * rnd(20, 90),
          vy: Math.sin(a) * rnd(20, 90),
          drag: 2,
          life: rnd(0.7, 1.15),
          size: rnd(8, 17),
          picture: glow(color, true),
          home: home && { ...home, x: home.x + rnd(-90, 90), bend: rnd(-0.35, 0.35) },
        }),
      );
    }
    ring(m, from, 70 + 280 * (1 - Math.exp(-s * 3)), color, 0.7 - s * 0.9);
    field.shine({ ...from, height: 1.2, reach: 4, color, power: 2.2 * Math.exp(-s * 2.2) });
    return s < 1.1;
  };
}

const scripts: Record<Element, (cast: Cast) => Script> = {
  fire,
  ice,
  water,
  lightning,
  arcane,
  curse,
  light: pillar,
  stone,
  steel,
  wild: (cast) => water(cast, WILD),
};
export const castSpell = (cast: Cast): Script =>
  cast.to.length ? scripts[cast.element](cast) : gift(cast);
