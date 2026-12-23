/** A painting that breathes: it drifts by a hair, light moves over it, and dust, embers or rain pass through the air.
    One full-screen shader without a library, because it also stands behind scenes that hold a 3D canvas of their own. */

/** A flame in the picture: across and down as parts of it, and its size as a part of its height. */
export type Fire = readonly [x: number, y: number, size: number];
export type Air = "dust" | "embers" | "rain";
/** A picture larger than the stage, where cards are laid on one spot of it: its size in stage heights (at 16:9), and
    where that spot lies, down the picture and down the stage. */
export type Room = { wide: number; high: number; spot: number; at: number };
export type Picture = { url: string; fires?: readonly Fire[]; air?: Air; room?: Room };

/** How a picture lies on a stage of these proportions: its size in parts of the stage, and how far down it starts. */
export function layPicture(aspect: number, stage: number, room?: Room): [number, number, number] {
  if (room) {
    // The cards shrink with a stage that is narrower than 16:9, and the ground under them with them.
    const size = Math.min(1, stage / (16 / 9));
    return [(room.wide * size) / stage, room.high * size, room.at - room.spot * room.high * size];
  }
  // Wider than the stage: it keeps its whole width and hangs from the top; the text goes below.
  if (aspect >= stage) return [1, stage / aspect, 0];
  // Narrower: it grows, and gives up a little of its sky and more of its ground, but never more than a quarter.
  const size = Math.min(1.34, stage / aspect);
  return [(aspect * size) / stage, size, (1 - size) * 0.3];
}

const MAX_FIRES = 6;
const vertex = `#version 300 es
in vec2 at;
out vec2 vAt;
void main() { vAt = vec2(at.x, -at.y) * 0.5 + 0.5; gl_Position = vec4(at, 0.0, 1.0); }`;
const fragment = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 color;
uniform sampler2D uOld, uNew;
uniform vec2 uSize;
uniform vec4 uOldAt, uNewAt; // how the pictures lie on the stage, and their proportions
uniform vec2 uTime; // how far the new one has come, and the time
uniform vec3 uFires[${MAX_FIRES}];
uniform vec3 uAir; // dust, embers, rain
uniform float uDrift;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
float cloud(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.3 + 3.0) * 0.15; }

/* Where a point of the stage lies in a picture. */
vec2 onPicture(vec2 at, vec4 lies, float t) {
  vec2 q = vec2((at.x - 0.5) / lies.x + 0.5, (at.y - lies.z) / lies.y);
  float zoom = 1.0 + uDrift * (0.035 + 0.03 * sin(t * 0.045 - 1.2));
  vec2 sway = uDrift * 0.012 * vec2(sin(t * 0.06), 0.6 * cos(t * 0.047));
  return (q - vec2(0.5, 0.42)) / zoom + vec2(0.5, 0.42) + sway * (zoom - 1.0) * 12.0;
}
vec3 look(sampler2D picture, vec4 lies, vec2 at, float t) {
  vec2 q = onPicture(at, lies, t);
  vec3 c = texture(picture, clamp(q, 0.001, 0.999)).rgb;
  // Beyond its edge the picture goes on, dark and out of focus.
  float low = lies.y + lies.z < 0.98 ? 0.2 : 0.02, sides = lies.x < 0.98 ? 0.12 : 0.0;
  float inside = smoothstep(1.0, 1.0 - low, q.y);
  if (sides > 0.0) inside *= smoothstep(0.0, sides, q.x) * smoothstep(1.0, 1.0 - sides, q.x);
  vec2 mirrored = vec2(q.x, 1.0 - abs(1.0 - q.y) * 0.6);
  vec3 beyond = textureLod(picture, clamp(mirrored, 0.02, 0.98), 5.5).rgb * 0.34;
  return mix(beyond, c, inside);
}
vec4 flame(vec2 p, float phase, float t) {
  float rise = t * 0.9 + phase;
  float slow = noise(vec2(p.x * 1.6 + phase, p.y * 2.2 - rise * 1.9)), fast = noise(vec2(p.x * 3.6 - phase, p.y * 4.2 - rise * 3.8));
  float turb = slow * 0.62 + fast * 0.38;
  p.x += (turb - 0.5) * 1.1 * p.y + 0.1 * sin(rise * 2.4 + p.y * 4.0) * p.y;
  float width = 0.74 * pow(max(0.0, 1.0 - p.y), 0.62) * smoothstep(-0.03, 0.2, p.y);
  float body = 1.0 - smoothstep(width * 0.12, max(width, 0.001), abs(p.x));
  float heat = body * (1.22 - p.y * 0.95) * smoothstep(0.2, 0.62, turb + 0.42 - p.y * 0.52);
  heat *= mix(1.0, smoothstep(0.28, 0.56, fast), smoothstep(0.3, 0.9, p.y));
  vec3 c = mix(vec3(0.76, 0.2, 0.03), vec3(1.0, 0.49, 0.12), smoothstep(0.06, 0.4, heat));
  c = mix(c, vec3(1.0, 0.75, 0.32), smoothstep(0.38, 0.72, heat));
  c = mix(c, vec3(1.0, 0.94, 0.71), smoothstep(0.75, 1.12, heat));
  float a = smoothstep(0.03, 0.45, heat) * step(0.0, p.y) * step(p.y, 1.0);
  return vec4(c * a, a * 0.85);
}
/* One speck per cell of a grid that moves; a few such layers make air. */
float specks(vec2 p, float size, float t, float seed) {
  vec2 cell = floor(p), f = fract(p) - 0.5;
  float a = hash(cell + seed), b = hash(cell * 1.7 + seed + 3.1);
  vec2 off = vec2(a - 0.5, b - 0.5) * 0.7 + 0.08 * vec2(sin(t * 0.7 + a * 40.0), cos(t * 0.6 + b * 40.0));
  return smoothstep(size, size * 0.2, length(f - off)) * step(0.62, hash(cell + seed * 2.3)) * (0.5 + 0.5 * sin(t * (0.5 + a) + b * 30.0));
}
void main() {
  float t = uTime.y, come = uTime.x, stage = uSize.x / uSize.y;
  vec3 c = look(uNew, uNewAt, vAt, t);
  if (come < 1.0) {
    // The next picture comes through like a stain through cloth.
    float edge = cloud(vAt * vec2(stage, 1.0) * 3.0);
    c = mix(look(uOld, uOldAt, vAt, t), c, smoothstep(edge - 0.35, edge + 0.35, come * 1.7 - 0.35));
  }
  vec2 p = vec2(vAt.x * stage, vAt.y);
  float bright = dot(c, vec3(0.3, 0.6, 0.1));
  c *= 1.0 + uDrift * 0.34 * (cloud(p * 1.3 + vec2(t * 0.035, t * 0.012)) - 0.5) * smoothstep(0.05, 0.6, bright);
  for (int i = 0; i < ${MAX_FIRES}; i++) {
    vec3 fire = uFires[i];
    if (fire.z <= 0.0) continue;
    float phase = float(i) * 2.7;
    vec2 q = onPicture(vAt, uNewAt, t) - fire.xy;
    q = vec2(q.x * uNewAt.w, -q.y) / fire.z;
    float flicker = 0.5 * sin(t * 6.3 + phase) * sin(t * 2.7 + phase) + 0.5 * (noise(vec2(t * 3.1, phase)) - 0.5) * 2.0;
    float reach = exp(-dot(q, q) / 14.0);
    c *= 1.0 + reach * (0.1 + 0.16 * flicker) * come;
    c += vec3(0.42, 0.17, 0.045) * exp(-dot(q - vec2(0.0, 0.35), q - vec2(0.0, 0.35)) * 0.75) * (0.5 + 0.2 * flicker) * come;
    vec4 f = flame(vec2(q.x * 1.45, q.y / 1.05 + 0.08), phase, t) * come;
    c = c * (1.0 - f.a) + f.rgb;
  }
  if (uAir.x > 0.0) {
    vec2 q = p * 9.0 + vec2(-t * 0.06, t * 0.035);
    float s = specks(q, 0.05, t, 1.0) + 0.7 * specks(q * 1.7 + 4.0, 0.06, t, 5.0);
    c += vec3(0.95, 0.8, 0.55) * s * uAir.x * (0.12 + 0.5 * bright);
  }
  if (uAir.y > 0.0) {
    vec2 q = p * 7.0 + vec2(-t * 0.16 + 0.35 * sin(t * 0.5 + p.y * 3.0), t * 0.5);
    float s = specks(q, 0.05, t * 2.0, 2.0) + 0.8 * specks(q * 1.6 + vec2(0.0, t * 0.3), 0.055, t * 2.0, 9.0);
    c += vec3(1.0, 0.46, 0.13) * s * uAir.y * 0.85;
  }
  if (uAir.z > 0.0) {
    vec2 q = mat2(0.97, -0.24, 0.24, 0.97) * p;
    float s = 0.0;
    for (int k = 0; k < 2; k++) {
      vec2 g = q * vec2(70.0, 3.2) * (1.0 + float(k) * 0.55) - vec2(0.0, t * (4.6 + float(k) * 1.3));
      vec2 cell = vec2(floor(g.x), floor(g.y + hash(vec2(floor(g.x), 3.0 + float(k))) * 9.0));
      s += step(0.8, hash(cell + float(k) * 7.0)) * smoothstep(0.5, 0.0, abs(fract(g.x) - 0.5)) * smoothstep(0.0, 0.7, fract(g.y + hash(vec2(floor(g.x), 3.0 + float(k))) * 9.0));
    }
    c += vec3(0.62, 0.72, 0.82) * s * 0.075 * uAir.z;
  }
  c += (hash(gl_FragCoord.xy) - 0.5) / 160.0;
  color = vec4(c, 1.0);
}`;

async function bitmap(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return createImageBitmap(await response.blob());
}
const idle = () =>
  new Promise<void>((resolve) =>
    "requestIdleCallback" in window
      ? requestIdleCallback(() => resolve(), { timeout: 400 })
      : setTimeout(resolve, 30),
  );

const TURN = 1.1; // seconds one picture takes to give way to the next
const KEPT = 6; // pictures that stay on the graphics card
type Hung = { map: WebGLTexture; aspect: number };
type Showing = { picture: Picture; hung: Hung };

/** Everything here hangs on one easel: setting one up takes a moment, so it is made ahead and handed from scene to scene. */
class Easel {
  readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private place: Record<string, WebGLUniformLocation | null> = {};
  private kept = new Map<string, Promise<Hung>>();
  private older: Showing | null = null;
  private newer: Showing | null = null;
  private since = 0;
  private frame = 0;
  private wanted = "";
  private still = false;
  private gone = false;
  private size: [width: number, height: number] | null = null;
  private ready = () => {};
  private resized = new ResizeObserver(() => this.measure());

  constructor() {
    const { canvas } = this,
      gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error("WebGL 2 is not available");
    this.gl = gl;
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program) ?? "The painting's shader did not compile");
    gl.useProgram(program);
    for (const name of ["uOld", "uNew", "uSize", "uOldAt", "uNewAt", "uTime", "uFires", "uAir"])
      this.place[name] = gl.getUniformLocation(program, name);
    this.place.uDrift = gl.getUniformLocation(program, "uDrift");
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1i(this.place.uOld, 0);
    gl.uniform1i(this.place.uNew, 1);
    // The first stroke is the slow one; it is made here, where nobody waits for it.
    canvas.width = canvas.height = 1;
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Brings a picture to the graphics card, and keeps the last few there. */
  prepare(url: string): Promise<Hung> {
    let made = this.kept.get(url);
    if (made) this.kept.delete(url);
    else {
      made = bitmap(url).then(async (image) => {
        if (this.wanted !== url) await idle();
        const { gl } = this,
          map = gl.createTexture()!;
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, map);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const aspect = image.width / image.height;
        image.close();
        return { map, aspect };
      });
      made.catch(() => this.kept.delete(url));
    }
    this.kept.set(url, made);
    for (const [other, hung] of this.kept) {
      if (this.kept.size <= KEPT) break;
      if ([url, this.older?.picture.url, this.newer?.picture.url].includes(other)) continue;
      this.kept.delete(other);
      hung.then(
        ({ map }) => this.gl.deleteTexture(map),
        () => {},
      );
    }
    return made;
  }

  /** Stands in a scene from now on, blank until its picture is there. */
  stand(frame: HTMLElement, still: boolean, ready: () => void) {
    this.rest();
    this.still = still;
    this.ready = ready;
    frame.append(this.canvas);
    this.resized.observe(this.canvas);
    window.addEventListener("resize", this.measure);
  }

  show(picture: Picture) {
    if (picture.url === this.wanted) return;
    this.wanted = picture.url;
    this.prepare(picture.url)
      .then((hung) => {
        if (this.gone || this.wanted !== picture.url) return;
        this.older = this.newer;
        this.newer = { picture, hung };
        this.since = this.older && !this.still ? performance.now() : -Infinity;
        this.next();
      })
      .catch((error) => {
        if (!this.gone) console.error("A painting could not be shown", error);
      });
  }

  private next() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.draw);
  }
  private measure = () => {
    this.size = null;
    this.next();
  };

  /** Draws one frame, and asks for the next unless motion is off. */
  private draw = () => {
    if (this.gone || !this.newer) return;
    const { gl, canvas, place, newer } = this,
      older = this.older ?? newer,
      now = performance.now();
    if (!this.size) {
      // Measured as it appears on the screen, because the stage is scaled to the window.
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5),
        box = canvas.getBoundingClientRect();
      this.size = [
        Math.max(1, Math.round(box.width * dpr)),
        Math.max(1, Math.round(box.height * dpr)),
      ];
      [canvas.width, canvas.height] = this.size;
    }
    const [width, height] = this.size;
    gl.viewport(0, 0, width, height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, older.hung.map);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, newer.hung.map);
    const come = Math.min(1, (now - this.since) / 1000 / TURN),
      fires = new Float32Array(MAX_FIRES * 3);
    newer.picture.fires?.slice(0, MAX_FIRES).forEach((fire, i) => fires.set(fire, i * 3));
    gl.uniform2f(place.uSize, width, height);
    for (const [name, { picture, hung }] of [
      ["uOldAt", older],
      ["uNewAt", newer],
    ] as const)
      gl.uniform4f(
        place[name],
        ...layPicture(hung.aspect, width / height, picture.room),
        hung.aspect,
      );
    gl.uniform2f(place.uTime, come * come * (3 - 2 * come), this.still ? 12 : now / 1000);
    gl.uniform3fv(place.uFires, fires);
    const air = this.still ? "" : (newer.picture.air ?? "dust");
    gl.uniform3f(place.uAir, +(air === "dust"), +(air === "embers"), +(air === "rain"));
    gl.uniform1f(place.uDrift, this.still ? 0 : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.ready();
    if (!this.still) this.next();
  };

  /** Leaves its scene. What it prepared stays with it. */
  rest() {
    cancelAnimationFrame(this.frame);
    this.resized.disconnect();
    window.removeEventListener("resize", this.measure);
    this.canvas.remove();
    this.older = this.newer = this.size = null;
    this.wanted = "";
    this.ready = () => {};
  }
  dispose() {
    this.rest();
    this.gone = true;
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

let shared: Easel | null | undefined;
/** The easel, or null where the browser cannot provide one: pictures hang still then. */
export function easel(): Easel | null {
  if (shared === undefined)
    try {
      const made = new Easel();
      shared = made;
      const lost = () => {
        // One that was put away loses its context too, when another may already stand in its place.
        if (shared === made) shared = null;
      };
      made.canvas.addEventListener("webglcontextlost", lost, { once: true });
    } catch (error) {
      console.warn("Paintings hang still", error);
      shared = null;
    }
  return shared;
}
/** Gives the graphics card back what the paintings took, for a match or the menu. */
export function putEaselAway() {
  const old = shared;
  shared = undefined;
  old?.dispose();
}
/** Has a picture ready before its scene opens. */
export const preparePainting = (url: string) =>
  void easel()
    ?.prepare(url)
    .catch(() => {});
