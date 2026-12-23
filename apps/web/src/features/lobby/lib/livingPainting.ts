/**
 * A painting that lives: near things move further than distant ones when one looks from the side, cloth stirs, mist
 * drifts, the light breathes. What does which is written in a map per painting (see tools/living-art).
 */
const VERTEX = `attribute vec2 at; varying vec2 uv;
void main() { uv = vec2(at.x * 0.5 + 0.5, 0.5 - at.y * 0.5); gl_Position = vec4(at, 0.0, 1.0); }`;

const FRAGMENT = `precision highp float;
varying vec2 uv;
uniform sampler2D art, map;
uniform vec2 look, crop, lift;
uniform vec4 glow;
uniform float time;
float hash(vec2 p) { p = fract(p * vec2(127.34, 311.7)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
/** Dust in the light: one mote per cell, slowly rising. */
float motes(vec2 p, float cells, float speed) {
  p = p * cells + vec2(sin(time * 0.17 + p.y * 3.0) * 0.4, time * speed);
  vec2 cell = floor(p), at = fract(p) - 0.5;
  float r = hash(cell);
  vec2 off = (vec2(hash(cell + 7.1), hash(cell + 3.7)) - 0.5) * 0.7;
  float d = length(at - off);
  return step(0.62, r) * smoothstep(0.05 + 0.03 * r, 0.0, d) * (0.45 + 0.55 * sin(time * (0.6 + r) + r * 40.0));
}
void main() {
  vec2 p = lift + uv * crop;
  // Look up how near the point is that ends up here; twice is enough for so small a step.
  vec2 q = p;
  for (int i = 0; i < 3; i++) q = p + look * (texture2D(map, q).r - 0.42);
  vec3 m = texture2D(map, q).rgb;
  float wind = q.y * 21.0 + q.x * 13.0 - time * 1.9;
  q += m.g * vec2(sin(wind) + 0.5 * sin(wind * 1.7 + 1.3), 0.5 * cos(wind * 0.8)) * 0.0042;
  vec3 colour = texture2D(art, q).rgb;
  if (m.b > 0.02) {
    // Two copies drift along and take turns, so the mist never jumps back.
    vec2 way = vec2(0.075, -0.008) * m.b;
    float a = fract(time * 0.045), b = fract(a + 0.5);
    vec3 drift = mix(texture2D(art, q - way * (a - 0.5)).rgb, texture2D(art, q - way * (b - 0.5)).rgb, abs(a * 2.0 - 1.0));
    colour = mix(colour, drift, min(1.0, m.b * 2.4));
  }
  float far = length((q - glow.xy) * vec2(0.68, 1.0));
  float breath = 0.5 + 0.28 * sin(time * 0.7) + 0.22 * sin(time * 1.9 + 1.0);
  colour += glow.w * vec3(1.0, 0.72, 0.36) * breath * exp(-far * far / (glow.z * glow.z));
  float dust = motes(p + look * 0.4, 7.0, 0.09) + 0.6 * motes(p + look * 0.9 + 4.0, 11.0, 0.13);
  colour += vec3(1.0, 0.78, 0.45) * dust * 0.5;
  gl_FragColor = vec4(colour, 1.0);
}`;

export type Painting = {
  /** The card whose painting it is; its map lies in /art/menu. */
  id: string;
  /** Where its light comes from: x and y in the painting, how far it reaches, how strong it is. */
  glow: [number, number, number, number];
};

/** How far the nearest thing moves against the farthest, as a share of the painting. */
const REACH = 0.03;
/** The painting is drawn a little larger than its frame, so that nothing beyond its border comes into view. */
const MARGIN = 1.05;

const load = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => image.decode().then(() => resolve(image), reject);
    image.onerror = reject;
    image.src = src;
  });

/** Draws the painting into the canvas; the answer draws a moment of it, or undefined where the browser cannot. */
export async function livingPainting(
  canvas: HTMLCanvasElement,
  art: string,
  painting: Painting,
): Promise<{ draw: (time: number, x: number, y: number) => void; end: () => void } | undefined> {
  const [picture, map] = await Promise.all([load(art), load(`/art/menu/${painting.id}.webp`)]);
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false });
  if (!gl) return;
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, "at");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  [picture, map].forEach((image, unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    for (const size of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, size, gl.LINEAR);
  });
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform1i(uniform("art"), 0);
  gl.uniform1i(uniform("map"), 1);
  gl.uniform4f(uniform("glow"), ...painting.glow);
  const look = uniform("look"),
    crop = uniform("crop"),
    lift = uniform("lift"),
    time = uniform("time");
  let width = 0,
    height = 0;
  return {
    draw(now, x, y) {
      // The canvas is measured in the pixels of the scaled stage; sharper than the painting itself is no use.
      const box = canvas.getBoundingClientRect(),
        dpr = Math.min(window.devicePixelRatio || 1, 2),
        w = Math.round(Math.min(box.width * dpr, picture.naturalWidth)),
        h = Math.round((w * box.height) / box.width);
      if (!w || !h) return;
      if (Math.abs(w - width) > 2 || Math.abs(h - height) > 2) {
        canvas.width = width = w;
        canvas.height = height = h;
        gl.viewport(0, 0, w, h);
        // The same cut as "center 30% / cover".
        const frame = w / h / (picture.naturalWidth / picture.naturalHeight),
          cx = Math.min(1, frame) / MARGIN,
          cy = Math.min(1, 1 / frame) / MARGIN;
        gl.uniform2f(crop, cx, cy);
        gl.uniform2f(lift, (1 - cx) / 2, (1 - cy) * 0.3);
      }
      gl.uniform2f(look, x * REACH, y * REACH * 0.6);
      gl.uniform1f(time, now);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    end() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
