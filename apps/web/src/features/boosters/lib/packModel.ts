import * as THREE from "three";

/**
 * The booster as a body: two sheets of foil, pressed together above and below and folded at the sides, stretched over a
 * stack of cards. It is computed once and shared by every scene, so no file has to be loaded and unpacked for it.
 */

/** Half of its width and height; scenes scale it. */
const HALF = { x: 0.588, y: 0.95 },
  /** Where the crimped seals begin, as a share of half the height. The print paints them at the same place. */
  SEAL = 0.85,
  /** How far the cards push the foil out, and how far the air above them does. */
  STACK = 0.135,
  AIR = 0.095,
  COLUMNS = 72;
/** From the middle to the edge; closest together where the folds run in from the seal and the pack tears. */
const STEPS = [
  0, 0.1, 0.2, 0.3, 0.38, 0.46, 0.53, 0.59, 0.64, 0.69, 0.73, 0.765, 0.795, 0.82, 0.838, 0.856, 0.9,
  0.95, 1,
];
const ROWS = [
  ...STEPS.slice(1)
    .reverse()
    .map((y) => -y),
  ...STEPS,
];

export type SealStyle = "ribs" | "zigzag" | "teeth";
/** How deep the outer edge is cut. */
const TEETH: Record<SealStyle, number> = { ribs: 0.007, zigzag: 0.014, teeth: 0.02 };

const step = (from: number, to: number, value: number) => {
  const k = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
const bell = (value: number) => Math.exp(-value * value);

type Fold = { at: number; wide: number; long: number; lean: number; high: number };

function creases(seed: number) {
  let state = seed;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  /** Folds that the seal gathers into the foil: narrow where they start, running out towards the middle. */
  const gathered = (count: number): Fold[] =>
    Array.from({ length: count }, (_, i) => {
      const at = -0.96 + (1.92 * (i + 0.15 + random() * 0.7)) / count,
        long = 0.09 + 0.4 * random() ** 2;
      return {
        at,
        long,
        wide: 0.034 + random() * 0.03,
        lean: -at * (0.05 + random() * 0.3) + (random() - 0.5) * 0.22,
        high: (i % 2 ? -1 : 1) * (0.011 + random() * 0.017) * (0.7 + long),
      };
    });
  return {
    top: gathered(15),
    bottom: gathered(15),
    /** Short dents where the sides are folded. */
    sides: Array.from({ length: 18 }, () => ({
      right: random() > 0.5 ? 1 : -1,
      at: (random() * 2 - 1) * 0.78,
      wide: 0.022 + random() * 0.045,
      reach: 0.07 + random() * 0.14,
      lean: (random() - 0.5) * 0.5,
      high: (random() - 0.5) * 0.034,
    })),
    /** A few long, soft bends across the whole face. */
    bends: Array.from({ length: 4 }, () => ({
      turn: random() * Math.PI,
      off: (random() * 2 - 1) * 0.6,
      wide: 0.09 + random() * 0.12,
      high: (random() - 0.5) * 0.014,
    })),
  };
}

/** How far one sheet stands off the middle of the pack at this point. */
function lift(x: number, y: number, folds: ReturnType<typeof creases>, back: boolean) {
  const across = Math.abs(x),
    along = Math.abs(y) / SEAL;
  if (along >= 1) return 0.004;
  // The cards have corners, the air around them has none.
  const stack = step(1, 0.8, across) * step(1, 0.8, along),
    air = (1 - across ** 2.4) ** 0.6 * (1 - along ** 3) ** 0.6;
  let height = STACK * stack + AIR * air;
  const open = Math.min(1, air * 3),
    down = SEAL - Math.abs(y);
  for (const fold of y > 0 ? folds.top : folds.bottom) {
    const far = down / fold.long;
    if (far < 3)
      height +=
        fold.high *
        bell((x - fold.at - fold.lean * down) / (fold.wide * (1 + far * 0.7))) *
        Math.exp(-far * far * 0.6) *
        step(0, 0.05, down);
  }
  for (const dent of folds.sides)
    if (dent.right * x > 0)
      height +=
        dent.high *
        bell((y - dent.at - dent.lean * (1 - across)) / dent.wide) *
        bell((1 - across - 0.04) / dent.reach);
  for (const bend of folds.bends)
    height +=
      bend.high *
      open *
      bell((x * Math.cos(bend.turn) + y * Math.sin(bend.turn) - bend.off) / bend.wide);
  // The sheet is closed behind: its two ends lie over each other in a flat fin.
  if (back) height += 0.014 * open * step(-0.13, -0.1, x) * step(0.14, 0.05, x);
  return Math.max(0.004 * Math.min(1, (1 - across) * 20), height);
}

function build(seal: SealStyle) {
  const width = COLUMNS + 1,
    sheet = width * ROWS.length,
    position = new Float32Array(sheet * 6),
    normal = new Float32Array(sheet * 6),
    uv = new Float32Array(sheet * 4),
    side = new Float32Array(sheet * 2),
    index: number[] = [],
    folds = [creases(4711), creases(90210)];
  for (let s = 0; s < 2; s++)
    ROWS.forEach((y, row) => {
      const along = Math.min(1, Math.abs(y) / SEAL),
        // What the pack gains in depth it loses in width.
        narrow = 1 - 0.06 * (1 - along ** 4) ** 0.7;
      for (let column = 0; column < width; column++) {
        const x = (column / COLUMNS) * 2 - 1,
          at = s * sheet + row * width + column,
          rim = Math.abs(y) === 1 ? (column % 2 ? 1 : -1) * TEETH[seal] : 0,
          pucker = 0.007 * Math.sin(y * 23 + x * 4) * Math.sin(y * 9.7 + 1) * (1 - along ** 6),
          sway =
            0.014 * Math.sin(x * 2.6 + (y > 0 ? 0.4 : 2.1)) * step(0.8, 1, Math.abs(y)) +
            0.012 * x * y;
        position[at * 3] = HALF.x * x * (narrow + pucker);
        position[at * 3 + 1] = HALF.y * (y + Math.sign(y) * rim);
        position[at * 3 + 2] = sway + (s ? -1 : 1) * lift(x, y, folds[s], s === 1);
        uv[at * 2] = (s ? 1 - column / COLUMNS : column / COLUMNS) * 1;
        uv[at * 2 + 1] = (y + 1) / 2;
        side[at] = s ? -1 : 1;
        if (!row || !column) continue;
        const a = at - width - 1,
          b = at - width,
          c = at,
          d = at - 1;
        index.push(...(s ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
      }
    });
  // Every corner takes the light of the faces around it.
  const p = (i: number, k: number) => position[i * 3 + k];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]],
      u = [0, 1, 2].map((k) => p(b, k) - p(a, k)),
      v = [0, 1, 2].map((k) => p(c, k) - p(a, k)),
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const corner of [a, b, c]) for (let k = 0; k < 3; k++) normal[corner * 3 + k] += n[k];
  }
  // The two sheets are one round fold at the sides, but not where they are pressed flat.
  ROWS.forEach((y, row) => {
    if (Math.abs(y) >= SEAL) return;
    for (const column of [0, COLUMNS]) {
      const front = (row * width + column) * 3,
        behind = front + sheet * 3;
      for (let k = 0; k < 3; k++)
        normal[front + k] = normal[behind + k] = normal[front + k] + normal[behind + k];
    }
  });
  for (let i = 0; i < normal.length; i += 3) {
    const length = Math.hypot(normal[i], normal[i + 1], normal[i + 2]) || 1;
    for (let k = 0; k < 3; k++) normal[i + k] /= length;
  }
  return {
    position: new THREE.BufferAttribute(position, 3),
    normal: new THREE.BufferAttribute(normal, 3),
    uv: new THREE.BufferAttribute(uv, 2),
    side: new THREE.BufferAttribute(side, 1),
    index: new THREE.BufferAttribute(new Uint16Array(index), 1),
  };
}

const built = new Map<SealStyle, ReturnType<typeof build>>();
/** A geometry of its own over shared numbers: group 0 is the printed front, group 1 the back. Clone it before bending it. */
export function packModel(seal: SealStyle) {
  let body = built.get(seal);
  if (!body) built.set(seal, (body = build(seal)));
  const geometry = new THREE.BufferGeometry(),
    { index, ...attributes } = body;
  for (const [name, attribute] of Object.entries(attributes))
    geometry.setAttribute(name, attribute);
  geometry.setIndex(index);
  geometry.addGroup(0, index.count / 2, 0);
  geometry.addGroup(index.count / 2, index.count / 2, 1);
  return geometry;
}
