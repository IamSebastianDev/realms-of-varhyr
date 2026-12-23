import type { BoardEffects, BoardGlow } from "@realms/renderer/Board";

export type Point = { x: number; y: number };
/** One painted speck. Lengths are stage pixels, times are seconds. */
export type Speck = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  /** How much of its size it gains over its life. */
  grow: number;
  rot: number;
  spin: number;
  /** Share of its speed lost per second. */
  drag: number;
  gravity: number;
  alpha: number;
  /** Adds light instead of covering what is under it. */
  light: boolean;
  /** Points along its way, drawn this much longer than high. */
  along: number;
  picture: CanvasImageSource & { width: number; height: number };
  /** Drawn to a place, arriving as its life ends. */
  home?: Point & { from?: Point; bend: number };
};
export type Moment = { t: number; dt: number; ctx: CanvasRenderingContext2D; field: FxField };
/** Something that plays out over time: it paints, throws specks and lights the ground until it returns false. */
export type Script = (moment: Moment) => boolean;

const speck: Omit<Speck, "x" | "y" | "picture"> = {
  vx: 0,
  vy: 0,
  age: 0,
  life: 0.6,
  size: 20,
  grow: 0,
  rot: 0,
  spin: 0,
  drag: 0,
  gravity: 0,
  alpha: 1,
  light: true,
  along: 0,
};
const LIMIT = 900;

/**
 * Everything the match paints over the table: spells, sparks, burning cards. One canvas over the page, awake only while
 * something plays. It also tells the battlefield which lights to cast on the ground (`board`).
 */
export class FxField {
  readonly board: { current: BoardEffects } = { current: { glows: [], dim: 0 } };
  private specks: Speck[] = [];
  private scripts: { script: Script; t: number }[] = [];
  private canvas: HTMLCanvasElement | null = null;
  private frame = 0;
  private last = 0;
  private glows: BoardGlow[] = [];
  private dim = 0;

  attach(canvas: HTMLCanvasElement | null) {
    this.canvas = canvas;
    if (!canvas) this.clear();
  }
  get busy() {
    return this.scripts.length > 0 || this.specks.length > 0;
  }
  run(script: Script, delay = 0) {
    if (!this.canvas) return;
    this.scripts.push({ script, t: -delay });
    this.wake();
  }
  throw(s: Partial<Speck> & Pick<Speck, "x" | "y" | "picture">) {
    if (this.specks.length < LIMIT) this.specks.push({ ...speck, ...s });
  }
  /** Lights the ground under a point for this frame. */
  shine(glow: BoardGlow) {
    this.glows.push(glow);
  }
  darken(amount: number) {
    this.dim = Math.max(this.dim, amount);
  }
  clear() {
    this.specks = [];
    this.scripts = [];
    this.board.current = { glows: [], dim: 0 };
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const ctx = this.canvas?.getContext("2d");
    if (ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    }
  }
  private wake() {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }
  private tick = (now: number) => {
    const canvas = this.canvas,
      ctx = canvas?.getContext("2d");
    this.frame = 0;
    if (!canvas || !ctx) return;
    // A stalled frame slows the effect down instead of skipping through it.
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const scale = canvas.width / Math.max(1, canvas.offsetWidth);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    this.glows = [];
    this.dim = 0;
    this.scripts = this.scripts.filter((entry) => {
      entry.t += dt;
      if (entry.t < 0) return true;
      ctx.save();
      const alive = entry.script({ t: entry.t, dt, ctx, field: this });
      ctx.restore();
      return alive;
    });
    this.paint(ctx, dt, scale);
    // The board has room for a few lights: the strongest win.
    this.board.current = {
      glows: this.glows.sort((a, b) => b.power - a.power).slice(0, 4),
      dim: this.dim,
    };
    if (this.busy) this.frame = requestAnimationFrame(this.tick);
    else this.clear();
  };
  private paint(ctx: CanvasRenderingContext2D, dt: number, scale: number) {
    let light: boolean | null = null;
    this.specks = this.specks.filter((s) => {
      s.age += dt;
      const p = s.age / s.life;
      if (p >= 1) return false;
      let angle = s.rot;
      if (s.home) {
        // Along a bent path, slow at first and quick at the end.
        s.home.from ??= { x: s.x, y: s.y };
        const { from, bend } = s.home,
          k = p * p * (1.6 - 0.6 * p),
          dx = s.home.x - from.x,
          dy = s.home.y - from.y,
          side = Math.sin(Math.PI * k) * bend,
          x = from.x + dx * k - dy * side,
          y = from.y + dy * k + dx * side;
        angle = Math.atan2(y - s.y, x - s.x);
        s.x = x;
        s.y = y;
      } else {
        const keep = Math.exp(-s.drag * dt);
        s.vx *= keep;
        s.vy = s.vy * keep + s.gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.spin * dt;
        angle = s.along ? Math.atan2(s.vy, s.vx) : s.rot;
      }
      if (light !== s.light) {
        light = s.light;
        ctx.globalCompositeOperation = light ? "lighter" : "source-over";
      }
      ctx.globalAlpha =
        s.alpha * Math.min(1, s.age / 0.05) * (s.home ? Math.min(1, (1 - p) * 6) : 1 - p * p);
      const size = s.size * (1 + s.grow * p),
        width = s.along ? size * s.along : size,
        cos = Math.cos(angle) * scale,
        sin = Math.sin(angle) * scale;
      ctx.setTransform(cos, sin, -sin, cos, s.x * scale, s.y * scale);
      ctx.drawImage(s.picture, s.along ? -width * 0.8 : -width / 2, -size / 2, width, size);
      return true;
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
}
export const fxField = new FxField();
