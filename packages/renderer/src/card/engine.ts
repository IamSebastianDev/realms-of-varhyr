import * as THREE from "three";
import { finishIndex, type CardFinish } from "../cardFinishes";
import { cardGeometry, RATIO } from "./model";
import {
  cardFragmentShader,
  cardVertexShader,
  shadowFragmentShader,
  shadowVertexShader,
} from "./shader";

/**
 * Every card in the game is a solid thing in the light of the hall. One hidden renderer draws them all and hands each picture
 * to a plain canvas in the page, so a card can lie anywhere among the page's own elements, scroll and fade with them, and
 * costs nothing while it rests. Only what moves is drawn again.
 */

/** What a card looks like. The painter belongs to packages/ui, which knows words and rules. */
export type Face = {
  /** Two faces with the same key look the same. */
  key: string;
  art: string;
  /** Shown until the full painting is there. */
  small?: string | null;
  film?: string;
  finish: CardFinish | null;
  /** Legendary: gilt edges, and a light that runs over it now and then. */
  gilt: boolean;
  /** Paints the print and what it is made of, `width` pixels wide. */
  paint: (ink: CanvasRenderingContext2D, relief: CanvasRenderingContext2D, width: number) => void;
};
/** Where a hand wants the card: -1 to 1 each way, a turn around the upright axis in radians, and how much it sways by itself. */
export type Pose = {
  x: number;
  y: number;
  spin?: number;
  sway?: number;
  /** The hand is on it right now: it follows at once instead of turning with its own weight. */
  gripped?: boolean;
};
export type CardOptions = {
  face: Face;
  /** It never moves. */
  still: boolean;
  /** Looked at closely: it sways a little and follows the pointer wherever that is. */
  live: boolean;
  /** Somebody holds it: the card goes wherever this says. Call `wake` after changing it. */
  hand?: { current: Pose };
  /** Shown when it is turned over. */
  back?: string;
};

/** Room around the card in its picture, in card widths, for its shadow and for corners that come nearer. */
export const MARGIN = 0.13;
const DISTANCE = 4.4,
  ACROSS = 1 + 2 * MARGIN,
  DOWN = RATIO + 2 * MARGIN,
  SHEET = 2048,
  /** Widths a face is painted in. */
  WIDTHS = [256, 384, 512, 768, 1024],
  REACH = { x: 0.24, y: 0.3 };

const phone = () => Math.min(screen.width, screen.height) < 500;
/** Graphics memory for faces and paintings, and the pictures of cards just gone. */
const budget = () => (phone() ? { bytes: 70e6, stills: 14 } : { bytes: 240e6, stills: 60 });

type Painted = { ink: THREE.Texture; relief: THREE.Texture; width: number; used: number };
type Art = {
  map?: THREE.Texture;
  loading: Promise<void>;
  width: number;
  used: number;
  bytes: number;
};
/** A running film. Everybody who shows the same card watches the same one, so a card growing out of its place plays on. */
type Reel = {
  video: HTMLVideoElement;
  map?: THREE.VideoTexture;
  cut: THREE.Vector4;
  viewers: number;
};
class Card {
  readonly canvas = document.createElement("canvas");
  options: CardOptions;
  inSight = false;
  /** Pixels of the picture: 0 while it is not laid out. */
  width = 0;
  height = 0;
  dirty = true;
  drawn = "";
  attended = false;
  pose = { x: 0, y: 0, spin: 0, whirl: 0, lift: 0 };
  glint = -1;
  phase = Math.random() * 20;
  /** `shown` is how far it has faded in over the painting. */
  film?: { reel: Reel; url: string; shown: number };
  constructor(options: CardOptions) {
    this.options = options;
    this.pose.spin = options.hand?.current.spin ?? 0;
    this.canvas.className = "card-picture";
    this.canvas.ariaHidden = "true";
  }
  /** It is looked at or held, so it stands a little above what it lies on. */
  get near() {
    return this.options.live || this.attended || !!this.options.hand?.current.sway;
  }
  get moving() {
    const { pose: p } = this,
      hand = this.options.hand?.current,
      turning = Math.abs((hand?.spin ?? 0) - p.spin) + Math.abs(p.whirl) > 0.002;
    if (this.options.still) return turning;
    return (
      turning ||
      this.near ||
      this.glint >= 0 ||
      !!this.film ||
      Math.abs((hand?.x ?? 0) - p.x) + Math.abs((hand?.y ?? 0) - p.y) + p.lift > 0.004
    );
  }
}

let renderer: THREE.WebGLRenderer | null = null,
  lost: (() => void) | null = null,
  scaleOf = () => 1,
  frame = 0,
  last = 0,
  clock = 0;
const cards = new Set<Card>(),
  faces = new Map<string, Painted>(),
  arts = new Map<string, Art>(),
  reels = new Map<string, Reel>(),
  /** Pictures of cards that have left the page. The same card coming back wears its old one at once. */
  stills = new Map<string, { canvas: HTMLCanvasElement; width: number }>(),
  pointer = { x: -1e4, y: -1e4, seen: false };
let fonts: Promise<unknown> | null = null,
  written = false;

const scene = new THREE.Scene(),
  camera = new THREE.PerspectiveCamera(
    (Math.atan(DOWN / 2 / DISTANCE) * 360) / Math.PI,
    ACROSS / DOWN,
    0.5,
    20,
  );
camera.position.z = DISTANCE;
camera.updateMatrixWorld();
const blank = new THREE.DataTexture(new Uint8Array([20, 17, 13, 255]), 1, 1);
blank.needsUpdate = true;
const material = new THREE.ShaderMaterial({
    vertexShader: cardVertexShader,
    fragmentShader: cardFragmentShader,
    toneMapped: false,
    // Solid, but drawn with the see-through things: those come last, and the shadow has to be under the card.
    transparent: true,
    blending: THREE.NoBlending,
    uniforms: {
      tArt: { value: blank },
      tInk: { value: blank },
      tRelief: { value: blank },
      tBack: { value: blank },
      uTexel: { value: new THREE.Vector2() },
      tFilm: { value: blank },
      uFilm: { value: 0 },
      /** The part of a film that shows; a painting is cut when it is loaded. */
      uCut: { value: new THREE.Vector4(1, 1, 0, 0) },
      uLamp: { value: new THREE.Vector2() },
      uShift: { value: 0.03 },
      uHasBack: { value: 0 },
      uFoiled: { value: 0 },
      uGrey: { value: 0 },
      uLift: { value: 0 },
      /** How awake the foil is: quiet on a card that lies there, full in a hand or while the light runs over it. */
      uStir: { value: 1 },
      uEdge: { value: 0 },
      uTime: { value: 0 },
      uFinish: { value: 0 },
    },
  }),
  shade = new THREE.ShaderMaterial({
    vertexShader: shadowVertexShader,
    fragmentShader: shadowFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    uniforms: { uLift: { value: 0 }, uTurn: { value: 1 } },
  }),
  body = new THREE.Mesh(cardGeometry(), material),
  ground = new THREE.Mesh(new THREE.PlaneGeometry(ACROSS, DOWN), shade);
body.frustumCulled = ground.frustumCulled = false;
ground.renderOrder = -1;
scene.add(ground, body);

/** Lets the graphics card build the shaders in its own time, and then goes once through everything the first card needs. */
async function warmUp(gl: THREE.WebGLRenderer) {
  await gl.compileAsync(scene, camera);
  // Asked for with the first painting otherwise, and the page waits for the answer.
  gl.capabilities.getMaxAnisotropy();
  gl.initTexture(blank);
  gl.setViewport(0, 0, 4, 4);
  gl.render(scene, camera);
  gl.clear();
}

/** Sets the renderer up. False where the browser cannot; the cards are then drawn by the page itself. */
export function start(options: { scale: () => number; lost: () => void }) {
  scaleOf = options.scale;
  lost = options.lost;
  if (renderer) return true;
  try {
    const canvas = document.createElement("canvas");
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      stencil: false,
      powerPreference: "high-performance",
    });
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      // What is drawn stays on the page; what comes later is drawn the plain way.
      renderer = null;
      lost?.();
    });
  } catch {
    return false;
  }
  renderer.setPixelRatio(1);
  renderer.setSize(SHEET, SHEET, false);
  renderer.autoClear = false;
  renderer.setClearColor(0, 0);
  // A wrong shader shows while it is written; asking for its faults again later would hold up the page.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  fonts ??= Promise.allSettled([
    warmUp(renderer),
    ...[
      "600 100px 'Cormorant Garamond'",
      "600 40px 'Source Serif 4'",
      "700 90px 'Source Serif 4'",
    ].map((font) => document.fonts.load(font)),
  ]).then(() => {
    written = true;
    wake();
  });
  window.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType === "touch") return;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.seen = true;
    },
    { passive: true },
  );
  window.addEventListener("resize", () => {
    for (const card of cards) measure(card);
    wake();
  });
  window.setInterval(glints, 450);
  return true;
}

const seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const card = hosts.get(entry.target);
        if (!card || card.inSight === entry.isIntersecting) continue;
        card.inSight = entry.isIntersecting;
        if (card.inSight) {
          measure(card);
          card.dirty = true;
        } else {
          stopFilm(card);
          if (cards.size > 24) {
            // Out of sight it needs no memory.
            card.canvas.width = card.canvas.height = 1;
            card.drawn = "";
          }
        }
      }
      wake();
    },
    { rootMargin: "500px" },
  ),
  sized = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const card = hosts.get(entry.target);
      if (card) measure(card);
    }
    wake();
  }),
  hosts = new Map<Element, Card>();

function measure(card: Card) {
  const host = card.canvas.parentElement;
  if (!host) return;
  const across = host.offsetWidth * scaleOf() * Math.min(window.devicePixelRatio || 1, 2),
    // A little change, as while a card grows, is not worth a new picture.
    width = Math.min(SHEET - 2, Math.round(across));
  if (!width || Math.abs(width - card.width) < Math.max(2, card.width * 0.02)) return;
  card.width = width;
  card.height = Math.min(SHEET - 2, Math.round((width * DOWN) / ACROSS));
  card.dirty = true;
}

export type CardHandle = {
  update: (options: CardOptions) => void;
  /** The pointer is on the card: it leans towards it. */
  attend: (on: boolean) => void;
  end: () => void;
};
/** Cards of this very moment. A page brings two hundred at once: they are measured together, after all of them are in
    place and still before the page is painted. One by one, each would have the browser lay out the page again. */
const fresh = new Set<Card>();
function settle() {
  const arrived = [...fresh].filter((card) => cards.has(card));
  fresh.clear();
  arrived.forEach(measure);
  arrived.forEach(recall);
}
/** The same card has just been here, or lies somewhere else on the page: it is there at once. */
function recall(card: Card) {
  const { face, live } = card.options,
    twins = [...cards].filter((c) => c !== card && c.drawn === face.key),
    held = twins.find((c) => c.attended),
    old = held ? undefined : stills.get(face.key),
    twin = held ?? old ?? twins[0];
  if (!twin || twin.canvas.width <= 1) return;
  if (held) {
    // It is this very card, growing out of its place: it goes on as it lay there.
    const { x, y, lift } = held.pose;
    Object.assign(card.pose, { x, y, lift });
  }
  card.canvas.width = twin.canvas.width;
  card.canvas.height = twin.canvas.height;
  card.canvas.getContext("2d")!.drawImage(twin.canvas, 0, 0);
  // Fading in, it would leave its place empty for a moment.
  card.canvas.dataset.ready = "at-once";
  card.drawn = face.key;
  if (old && !live && Math.abs(old.width - card.width) < 3) card.dirty = false;
}
/** Shows a card inside `host`, which is as large as the picture: the card and `MARGIN` around it. */
export function showCard(host: HTMLElement, options: CardOptions): CardHandle {
  const card = new Card(options);
  cards.add(card);
  hosts.set(host, card);
  host.append(card.canvas);
  if (!fresh.size) queueMicrotask(settle);
  fresh.add(card);
  seen.observe(host);
  sized.observe(host);
  wake();
  return {
    update(next) {
      if (next.face.key !== card.options.face.key || next.back !== card.options.back)
        card.dirty = true;
      const film = next.still || next.face.film !== card.options.face.film;
      card.options = next;
      if (film) stopFilm(card);
      wake();
    },
    attend(on) {
      if (card.attended === on) return;
      card.attended = on;
      wake();
    },
    end() {
      // A frame of a film is no picture of the card at rest.
      const played = !!card.film;
      stopFilm(card);
      seen.unobserve(host);
      sized.unobserve(host);
      hosts.delete(host);
      cards.delete(card);
      card.canvas.remove();
      if (played || card.drawn !== card.options.face.key || card.canvas.width < 2) return;
      stills.delete(card.drawn);
      stills.set(card.drawn, { canvas: card.canvas, width: card.width });
      for (const key of stills.keys()) {
        if (stills.size <= budget().stills) break;
        stills.delete(key);
      }
    },
  };
}

/** Every few seconds the light runs over a legendary or foiled card in sight, one here, one there. */
function glints() {
  if (document.hidden) return;
  const now = performance.now() / 1000;
  let running = 0;
  for (const card of cards) if (card.glint >= 0) running++;
  for (const card of cards) {
    const { face, still, live } = card.options;
    if (still || live || !card.inSight || card.glint >= 0 || !(face.gilt || face.finish)) continue;
    if (running >= 2 || (now + card.phase) % 9 > 0.45) continue;
    card.glint = 0;
    running++;
    wake();
  }
}

function startFilm(card: Card) {
  const url = card.options.face.film!;
  let reel = reels.get(url);
  if (!reel) {
    const video = document.createElement("video"),
      made: Reel = { video, cut: new THREE.Vector4(1, 1, 0, 0), viewers: 0 };
    video.muted = video.loop = video.playsInline = true;
    video.onloadeddata = () => {
      const map = new THREE.VideoTexture(video);
      map.colorSpace = THREE.NoColorSpace;
      // Foil is embossed along the large shapes; from the bare frames it would flicker with their grain.
      map.generateMipmaps = true;
      map.minFilter = THREE.LinearMipmapLinearFilter;
      made.map = map;
      made.cut = cutOf(video.videoWidth, video.videoHeight);
    };
    video.src = url;
    // Where it may not play, the painting stays.
    void video.play().catch(() => {});
    reels.set(url, (reel = made));
  }
  reel.viewers++;
  // Whoever joins sees as much of it as the others do.
  let shown = 0;
  for (const { film } of cards) if (film?.reel === reel) shown = Math.max(shown, film.shown);
  card.film = { reel, url, shown };
}
/** Its first frame is there. Before that a film is black. */
const rolling = ({ map, video }: Reel) =>
  !!map && (map.version > 0 || !("requestVideoFrameCallback" in video));
function stopFilm(card: Card) {
  if (!card.film) return;
  const { reel, url } = card.film,
    { video, map } = reel;
  card.film = undefined;
  if (--reel.viewers) return;
  reels.delete(url);
  map?.dispose();
  video.onloadeddata = null;
  video.pause();
  video.removeAttribute("src");
  video.load();
}

/** The middle of a film in the shape of a card. */
function cutOf(width: number, height: number) {
  const across = Math.min(1, height / RATIO / width),
    down = Math.min(1, (width * RATIO) / height);
  return new THREE.Vector4(across, down, (1 - across) / 2, (1 - down) / 2);
}
const HANDS = 6;
let busy = 0;
const waiting: (() => void)[] = [];
/** A few paintings at a time: two dozen decoded at once leave the page no breath. */
async function inTurn<T>(work: () => Promise<T>) {
  if (busy >= HANDS) await new Promise<void>((go) => waiting.push(go));
  busy++;
  try {
    return await work();
  } finally {
    busy--;
    waiting.shift()?.();
  }
}
async function cutArt(url: string, width: number) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const full = await createImageBitmap(await response.blob()),
    down = Math.min(full.height, full.width * RATIO),
    across = Math.min(full.width, full.height / RATIO),
    // Cut and shrunk away from the page's thread, and the right way up for the graphics card.
    cut = await createImageBitmap(
      full,
      (full.width - across) / 2,
      (full.height - down) / 2,
      across,
      down,
      {
        resizeWidth: width,
        resizeHeight: Math.round(width * RATIO),
        resizeQuality: "high",
        imageOrientation: "flipY",
      },
    );
  full.close();
  const map = new THREE.Texture(cut);
  map.flipY = false;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}
/** The small copy is this wide (tools/src/webp-art-plugin.ts). */
const SMALL = 320;
function artOf(url: string, width: number, small?: string | null): Art {
  const known = arts.get(url);
  if (known) {
    known.used = clock;
    if (known.width >= width) return known;
  }
  const entry: Art = known ?? { width, used: clock, bytes: 0, loading: Promise.resolve() },
    show = (map: THREE.Texture, wide: number) => {
      const old = entry.map;
      entry.map = map;
      entry.bytes = wide * wide * RATIO * 5.3;
      if (old) drop(old);
      for (const card of cards)
        if (card.options.face.art === url || card.options.back === url) card.dirty = true;
      wake();
    };
  entry.width = width;
  arts.set(url, entry);
  entry.loading = inTurn(async () => {
    // The small copy lies in the browser's cache: a page of cards is there at once and gets sharper after that.
    const quick =
      small && !entry.map ? await cutArt(small, Math.min(width, SMALL)).catch(() => null) : null;
    if (quick) show(quick, SMALL);
    if (quick && width <= SMALL) return;
    const map = await cutArt(url, width);
    // A larger one was asked for and has come in the meantime.
    if (entry.width > width && entry.map && !quick) drop(map);
    else show(map, width);
  }).catch(() => {
    // The next one to ask tries again.
    if (entry.width === width) {
      entry.width = 0;
      if (!entry.map) arts.delete(url);
    }
  });
  return entry;
}
function drop(map: THREE.Texture) {
  (map.image as ImageBitmap | null)?.close?.();
  map.dispose();
}

/** One sheet to print on and one for the relief, used again for every face. A canvas never forgets whether it is opaque. */
const paper = document.createElement("canvas").getContext("2d")!,
  mould = document.createElement("canvas").getContext("2d", { alpha: false })!;
function paint(face: Face, width: number): Painted {
  for (const { canvas } of [paper, mould]) {
    // Setting the size also wipes it.
    canvas.width = width;
    canvas.height = Math.round(width * RATIO);
  }
  face.paint(paper, mould, width);
  const map = (canvas: HTMLCanvasElement, clear: boolean) => {
    const texture = new THREE.CanvasTexture(canvas);
    texture.premultiplyAlpha = clear;
    texture.anisotropy = 4;
    // Handed over at once, so the canvas can be painted on again.
    renderer!.initTexture(texture);
    return texture;
  };
  const painted = {
      ink: map(paper.canvas, true),
      relief: map(mould.canvas, false),
      width,
      used: clock,
    },
    old = faces.get(face.key);
  old?.ink.dispose();
  old?.relief.dispose();
  faces.set(face.key, painted);
  return painted;
}
const widthFor = (card: Card) => {
  const wanted = card.width / ACROSS;
  return WIDTHS.find((width) => width >= wanted * 0.94) ?? WIDTHS.at(-1)!;
};

function trim() {
  const most = budget().bytes;
  let bytes = 0;
  for (const face of faces.values()) bytes += face.width * face.width * RATIO * 10.6;
  for (const art of arts.values()) bytes += art.bytes;
  if (bytes <= most) return;
  const old = [
    ...[...faces].map(([key, face]) => ({
      used: face.used,
      drop() {
        face.ink.dispose();
        face.relief.dispose();
        faces.delete(key);
        return face.width * face.width * RATIO * 10.6;
      },
    })),
    ...[...arts].flatMap(([url, art]) =>
      art.map
        ? {
            used: art.used,
            drop() {
              drop(art.map!);
              arts.delete(url);
              return art.bytes;
            },
          }
        : [],
    ),
  ].sort((a, b) => a.used - b.used);
  for (const entry of old) {
    if (bytes <= most * 0.85 || entry.used >= clock - 2) return;
    bytes -= entry.drop();
  }
}

const damp = (from: number, to: number, speed: number, dt: number) =>
  from + (to - from) * (1 - Math.exp(-speed * dt));
/** Moves a card on by one frame. */
function step(card: Card, dt: number, time: number) {
  const { options: o, pose: p } = card,
    hand = o.hand?.current;
  if (o.still) {
    p.spin = hand?.spin ?? 0;
    p.whirl = 0;
    return;
  }
  let x = hand?.x ?? 0,
    y = hand?.y ?? 0;
  if (!x && !y && (o.live || card.attended) && pointer.seen) {
    const box = card.canvas.parentElement!.getBoundingClientRect(),
      reach = o.live ? 1.6 : 0.5;
    x = Math.max(-1, Math.min(1, (pointer.x - box.left - box.width / 2) / (box.width * reach)));
    y = Math.max(-1, Math.min(1, (box.top + box.height / 2 - pointer.y) / (box.height * reach)));
    if (o.live) {
      x *= 0.7;
      y *= 0.7;
    }
  }
  const sway = hand?.sway ?? (o.live ? 0.22 : 0);
  if (sway) {
    x += Math.sin(time * 0.9 + card.phase) * sway;
    y += Math.cos(time * 0.7 + card.phase) * sway * 0.64;
  }
  p.x = damp(p.x, x, 9, dt);
  p.y = damp(p.y, y, 9, dt);
  p.lift = damp(p.lift, card.near ? 1 : 0, 8, dt);
  // A turn has weight: it starts slowly, and comes to rest a little past the middle.
  const spin = hand?.spin ?? 0,
    pull = hand?.gripped ? 420 : 38,
    brake = 1.55 * Math.sqrt(pull);
  for (let left = dt; left > 0; left -= 1 / 240) {
    const part = Math.min(left, 1 / 240);
    p.whirl += ((spin - p.spin) * pull - p.whirl * brake) * part;
    p.spin += p.whirl * part;
  }
  if (Math.abs(spin - p.spin) + Math.abs(p.whirl) < 0.002) {
    p.spin = spin;
    p.whirl = 0;
  }
  if (!card.near && Math.abs(x - p.x) + Math.abs(y - p.y) + p.lift < 0.006) {
    p.x = x;
    p.y = y;
    p.lift = 0;
  }
  if (card.glint >= 0) {
    card.glint += dt / 1.9;
    if (card.glint >= 1) card.glint = -1;
  }
  const wantsFilm = !!o.face.film && (o.live || card.attended);
  if (wantsFilm && !card.film) startFilm(card);
  if (card.film) {
    // It fades in over the painting and out again; a cut from one to the other is seen as a flash.
    if (!wantsFilm) card.film.shown = damp(card.film.shown, 0, 7, dt);
    else if (rolling(card.film.reel)) card.film.shown = damp(card.film.shown, 1, 5, dt);
    if (!wantsFilm && card.film.shown < 0.01) stopFilm(card);
  }
}

export const wake = () => {
  if (!frame && renderer) frame = requestAnimationFrame(tick);
};
function tick(now: number) {
  frame = 0;
  if (!renderer) return;
  const dt = Math.min(0.05, (now - (last || now)) / 1000) || 1 / 60,
    time = now / 1000;
  clock++;
  let again = false,
    spent = 0;
  const jobs: { card: Card; face: Painted; art: Art; x: number; y: number }[] = [];
  let x = 0,
    y = 0,
    row = 0;
  for (const card of cards) {
    if (!card.inSight || !card.width) continue;
    const moving = card.moving;
    if (!moving && !card.dirty) continue;
    if (moving) {
      step(card, dt, time);
      again = true;
    }
    const { face } = card.options,
      width = widthFor(card),
      art = artOf(face.art, width, face.small);
    // The first look waits for the painting; it comes back here when that has arrived.
    if (!art.map || !written) continue;
    let painted = faces.get(face.key);
    if (!painted || painted.width < width) {
      // A page full of cards is painted over several frames.
      if (spent > 7) {
        again = true;
        continue;
      }
      const from = performance.now();
      painted = paint(face, width);
      spent += performance.now() - from;
    }
    painted.used = clock;
    if (x + card.width > SHEET) {
      x = 0;
      y += row;
      row = 0;
    }
    if (y + card.height > SHEET) {
      again = true;
      continue;
    }
    jobs.push({ card, face: painted, art, x, y });
    x += card.width;
    row = Math.max(row, card.height);
    if (!moving) card.dirty = false;
    else card.dirty = true;
  }
  if (jobs.length) {
    const high = Math.min(SHEET, y + row);
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, SHEET, high);
    renderer.setViewport(0, 0, SHEET, high);
    renderer.clear();
    for (const { card, face, art, x, y } of jobs) {
      dress(card, face, art, time);
      renderer.setViewport(x, y, card.width, card.height);
      renderer.setScissor(x, y, card.width, card.height);
      renderer.render(scene, camera);
    }
    const source = renderer.domElement;
    for (const { card, x, y } of jobs) {
      const { canvas, width, height } = card;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const to = canvas.getContext("2d")!;
      to.globalCompositeOperation = "copy";
      to.drawImage(source, x, SHEET - y - height, width, height, 0, 0, width, height);
      card.drawn = card.options.face.key;
      if (!canvas.dataset.ready) canvas.dataset.ready = "true";
    }
    trim();
  }
  last = again ? now : 0;
  if (again) wake();
}

/** Tells the shader what to draw. */
function dress(card: Card, face: Painted, art: Art, time: number) {
  const { options: o, pose: p } = card,
    u = material.uniforms,
    film = card.film?.reel;
  u.tArt.value = art.map;
  u.tFilm.value = film?.map ?? blank;
  u.uFilm.value = film?.map ? card.film!.shown : 0;
  if (film) u.uCut.value = film.cut;
  u.tInk.value = face.ink;
  u.tRelief.value = face.relief;
  u.uTexel.value.set(1 / face.width, 1 / (face.width * RATIO));
  u.uEdge.value = o.face.gilt ? 1 : 0;
  // A legendary painting lies deeper behind its frame.
  u.uShift.value = o.face.gilt ? 0.052 : 0.03;
  u.uTime.value = o.still ? 0 : time % 600;
  u.uFoiled.value = o.face.finish ? 1 : 0;
  u.uFinish.value = o.face.finish ? finishIndex(o.face.finish) : 0;
  const back = o.back ? artOf(o.back, 512) : null;
  u.tBack.value = back?.map ?? blank;
  u.uHasBack.value = back?.map ? 1 : 0;
  // Cards that lie apart mirror different parts of the hall.
  const box = card.canvas.parentElement!.getBoundingClientRect(),
    across = (box.left + box.width / 2) / window.innerWidth - 0.5,
    sweep = card.glint >= 0 ? Math.sin((card.glint - 0.5) * Math.PI) * 1.5 : 0;
  u.uLamp.value.set(-across * 0.5 + (card.glint >= 0 ? sweep + 0.4 : 0), 0);
  u.uLift.value = p.lift;
  u.uStir.value =
    (0.5 + 0.5 * Math.max(p.lift, card.glint >= 0 ? Math.sin(card.glint * Math.PI) : 0)) *
    // While the picture itself moves, the foil steps back.
    (1 - 0.45 * (card.film?.shown ?? 0));
  body.rotation.set(-p.y * REACH.x, p.x * REACH.y + p.spin, 0);
  body.position.z = p.lift * 0.07;
  shade.uniforms.uLift.value = p.lift;
  shade.uniforms.uTurn.value = Math.max(0.12, Math.abs(Math.cos(body.rotation.y)));
}

/** Has faces and paintings ready before their cards come into sight. */
export function prepareFaces(wanted: Face[], width: number) {
  const size = WIDTHS.find((w) => w >= width) ?? WIDTHS.at(-1)!;
  return Promise.allSettled(wanted.map((face) => artOf(face.art, size, face.small).loading));
}
