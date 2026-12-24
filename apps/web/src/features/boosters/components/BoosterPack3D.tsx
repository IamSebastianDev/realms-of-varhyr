import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { packModel, type SealStyle } from "../lib/packModel";

/** What the pack face is stamped with: SVG path geometry (24 or 64 units wide) or a text glyph. */
export type PackSymbol = { paths: readonly string[]; box: number } | { text: string } | null;
/** Small differences between packs that share one body. */
export type PackVariant = {
  width: number;
  height: number;
  thin: number;
  seal: SealStyle;
  finish: "foil" | "satin" | "matte";
};
export const plainVariant: PackVariant = {
  width: 1,
  height: 1,
  thin: 1,
  seal: "ribs",
  finish: "foil",
};
export type CarouselPack = {
  id: string;
  color: string;
  name: string;
  symbol: PackSymbol;
  /** Printed on the pack front; the generated foil look is used without it. */ art?: string;
  variant: PackVariant;
};

const FACE = { w: 768, h: 1280 },
  /** Height of the crimped seals at both ends. */
  SEAL = 96;
const serif = () =>
  getComputedStyle(document.body).getPropertyValue("--serif").trim() ||
  "'Cormorant Garamond', Georgia, serif";
/** The body is 1.18 wide, 1.9 high and 0.46 deep; it is scaled up and flattened into a slim sachet. */
export const SIZE = 1.3,
  THIN = 0.62;

function mix(hex: string, other: string, amount: number) {
  const a = new THREE.Color(hex),
    b = new THREE.Color(other);
  return `#${a.lerp(b, amount).getHexString()}`;
}
const rgba = (hex: string, alpha: number) => {
  const c = new THREE.Color(hex);
  return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${alpha})`;
};

function lines(name: string) {
  const out: string[] = [];
  for (const word of name.toUpperCase().split(" ")) {
    const last = out[out.length - 1];
    if (last && (last + " " + word).length <= 12) out[out.length - 1] = last + " " + word;
    else out.push(word);
  }
  return out;
}

function drawFace(
  canvas: HTMLCanvasElement,
  color: string,
  name: string,
  tagline: string,
  symbol: PackSymbol,
  image: HTMLImageElement | null,
  sealStyle: PackVariant["seal"],
) {
  const ctx = canvas.getContext("2d")!,
    { w, h } = FACE;
  ctx.clearRect(0, 0, w, h);
  if (image) {
    // Printed artwork, cropped to fill, with shade behind the lettering.
    const fit = Math.max(w / image.naturalWidth, h / image.naturalHeight),
      iw = image.naturalWidth * fit,
      ih = image.naturalHeight * fit;
    ctx.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih);
    const top = ctx.createLinearGradient(0, 0, 0, 380);
    top.addColorStop(0, "rgba(6,12,9,.82)");
    top.addColorStop(1, "rgba(6,12,9,0)");
    const bottom = ctx.createLinearGradient(0, 640, 0, h);
    bottom.addColorStop(0, "rgba(6,12,9,0)");
    bottom.addColorStop(0.45, "rgba(6,12,9,.72)");
    bottom.addColorStop(1, "rgba(6,12,9,.94)");
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, w, 380);
    ctx.fillStyle = bottom;
    ctx.fillRect(0, 640, w, h - 640);
  } else {
    const base = ctx.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, mix(color, "#050d09", 0.78));
    base.addColorStop(0.45, mix(color, "#07110c", 0.5));
    base.addColorStop(1, mix(color, "#040a07", 0.82));
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(w / 2, h * 0.42, 20, w / 2, h * 0.42, w * 0.8);
    glow.addColorStop(0, rgba(color, 0.55));
    glow.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    // Foil sheen: soft diagonal bands.
    ctx.save();
    ctx.rotate(-0.5);
    for (let i = -3; i < 8; i++) {
      const x = i * 190 + 40;
      const band = ctx.createLinearGradient(x, 0, x + 120, 0);
      band.addColorStop(0, "rgba(255,255,255,0)");
      band.addColorStop(0.5, "rgba(255,255,255,.07)");
      band.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = band;
      ctx.fillRect(x, -200, 120, h + 700);
    }
    ctx.restore();
  }
  // Crimped seals.
  const seal = SEAL;
  for (const y of [0, h - seal]) {
    // Bare foil in the colour of the pack, with a gold hem where the print begins.
    ctx.fillStyle = mix(mix(color, "#9a5f35", 0.78), "#0c0906", 0.7);
    ctx.fillRect(0, y, w, seal);
    ctx.fillStyle = "#c9a45c";
    ctx.fillRect(0, y ? y - 4 : seal, w, 4);
    if (sealStyle === "ribs")
      for (let x = 0; x < w; x += 9) {
        ctx.fillStyle = x % 18 ? "rgba(255,255,255,.09)" : `rgba(0,0,0,${image ? 0.1 : 0.22})`;
        ctx.fillRect(x, y, 4, seal);
      }
    else if (sealStyle === "zigzag") {
      ctx.lineWidth = 5;
      ctx.lineJoin = "miter";
      for (let row = 10; row < seal; row += 18) {
        ctx.strokeStyle = row % 36 < 18 ? "rgba(255,255,255,.13)" : "rgba(0,0,0,.2)";
        ctx.beginPath();
        for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y + row + (x % 32 ? 7 : -7));
        ctx.stroke();
      }
    } else {
      const down = y === 0;
      ctx.fillStyle = `rgba(0,0,0,${image ? 0.22 : 0.32})`;
      for (let x = 0; x < w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, down ? y : y + seal);
        ctx.lineTo(x + 32, down ? y : y + seal);
        ctx.lineTo(x + 16, down ? y + seal * 0.6 : y + seal * 0.4);
        ctx.fill();
      }
    }
  }
  const gold = "#e9d28f";
  stamp(ctx, name, tagline, symbol, !!image, {
    frame: rgba(gold, 0.85),
    line: rgba(gold, 0.35),
    title: "#f3e4b4",
    ring: rgba(color, 0.95),
    symbol: mix(color, "#ffffff", 0.35),
    name: "#fff0c9",
    shade: true,
  });
}

type Inks = Record<"frame" | "line" | "title" | "ring" | "symbol" | "name", string> & {
  shade: boolean;
};
/** What is stamped into the foil: frame, lettering and emblem. Painted once in colour, once as height and once as metal. */
function stamp(
  ctx: CanvasRenderingContext2D,
  name: string,
  tagline: string,
  symbol: PackSymbol,
  image: boolean,
  ink: Inks,
) {
  const { w, h } = FACE,
    seal = SEAL,
    text = ctx as CanvasRenderingContext2D & { letterSpacing: string };
  const shadow = (color: string, blur: number) => {
    ctx.shadowColor = color;
    ctx.shadowBlur = ink.shade ? blur : 0;
  };
  ctx.strokeStyle = ink.frame;
  ctx.lineWidth = 5;
  ctx.strokeRect(46, seal + 36, w - 92, h - 2 * seal - 72);
  ctx.strokeStyle = ink.line;
  ctx.lineWidth = 2;
  ctx.strokeRect(64, seal + 54, w - 128, h - 2 * seal - 108);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ink.title;
  shadow("rgba(0,0,0,.7)", 10);
  ctx.font = `600 34px ${serif()}`;
  text.letterSpacing = "9px";
  ctx.fillText("REALMS OF VARHYR", w / 2 + 4, seal + 104);
  // Emblem.
  const cx = w / 2,
    cy = image ? 690 : 520,
    ring = image ? 84 : 176;
  shadow("transparent", 0);
  ctx.strokeStyle = ink.ring;
  ctx.lineWidth = 6;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.PI / 4);
  ctx.strokeRect(-ring * 0.72, -ring * 0.72, ring * 1.44, ring * 1.44);
  ctx.restore();
  ctx.strokeStyle = ink.frame;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, ring, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = ink.symbol;
  shadow(ink.ring, 26);
  if (symbol && "paths" in symbol) {
    const size = image ? 96 : 200;
    ctx.save();
    ctx.translate(cx - size / 2, cy - size / 2);
    ctx.scale(size / symbol.box, size / symbol.box);
    for (const d of symbol.paths) ctx.fill(new Path2D(d), "evenodd");
    ctx.restore();
  } else if (symbol) {
    ctx.font = `500 ${image ? 90 : 190}px ${serif()}`;
    ctx.fillText(symbol.text, cx, cy + 6);
  }
  // Name.
  shadow("rgba(0,0,0,.85)", 12);
  ctx.fillStyle = ink.name;
  text.letterSpacing = "5px";
  const rows = lines(name),
    size = image ? 62 : rows.some((row) => row.length > 10) ? 66 : 76,
    top = image ? 800 : 820,
    step = image ? 72 : size + 12;
  ctx.font = `700 ${size}px ${serif()}`;
  rows.forEach((row, index) => ctx.fillText(row, cx + 2, top + index * step));
  shadow("transparent", 0);
  ctx.fillStyle = ink.frame;
  ctx.font = `600 30px ${serif()}`;
  text.letterSpacing = "8px";
  ctx.fillText(tagline.toUpperCase(), cx + 4, h - seal - 104);
}

/** The height of the foil: pressed ribs, raised lettering and the creases that run in from the seals. */
function drawRelief(
  canvas: HTMLCanvasElement,
  name: string,
  tagline: string,
  symbol: PackSymbol,
  image: boolean,
) {
  const ctx = canvas.getContext("2d")!,
    { w, h } = FACE;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.fillStyle = "rgb(110,110,110)";
  ctx.fillRect(0, 0, w, h);
  // Creases: a lit and a dark flank side by side, softened by laying ever thinner strokes over each other.
  ctx.lineCap = "round";
  for (let i = 0; i < 46; i++) {
    const down = i % 2 === 0,
      x = random() * w,
      y = down ? SEAL - 8 : h - SEAL + 8,
      length = (90 + random() * 330) * (down ? 1 : -1),
      lean = (w / 2 - x) * (0.1 + random() * 0.35) + (random() - 0.5) * 70,
      width = 9 + random() * 20,
      depth = 0.05 + random() * 0.06;
    for (const [side, tone] of [
      [-1, "255,255,255"],
      [1, "0,0,0"],
    ] as const) {
      const fade = ctx.createLinearGradient(x, y, x + lean, y + length);
      fade.addColorStop(0, `rgba(${tone},${depth})`);
      fade.addColorStop(1, `rgba(${tone},0)`);
      ctx.strokeStyle = fade;
      for (let k = 4; k > 0; k--) {
        ctx.lineWidth = (width * k) / 4;
        ctx.beginPath();
        ctx.moveTo(x + side * width * 0.42, y);
        ctx.quadraticCurveTo(x + side * width * 0.4, y + length * 0.5, x + lean, y + length);
        ctx.stroke();
      }
    }
  }
  for (const y of [0, h - SEAL])
    for (let x = 0; x < w; x += 18) {
      const rib = ctx.createLinearGradient(x, 0, x + 18, 0);
      rib.addColorStop(0, "rgb(60,60,60)");
      rib.addColorStop(0.5, "rgb(170,170,170)");
      rib.addColorStop(1, "rgb(60,60,60)");
      ctx.fillStyle = rib;
      ctx.fillRect(x, y, 18, SEAL);
    }
  const raised = "rgb(215,215,215)";
  stamp(ctx, name, tagline, symbol, image, {
    frame: raised,
    line: "rgb(165,165,165)",
    title: "rgb(160,160,160)",
    ring: raised,
    symbol: raised,
    name: raised,
    shade: false,
  });
}

/** How the foil answers light: green is roughness, blue is metal. The print is satin, seals and stamping are bare metal. */
function drawMetal(
  canvas: HTMLCanvasElement,
  name: string,
  tagline: string,
  symbol: PackSymbol,
  image: boolean,
) {
  const ctx = canvas.getContext("2d")!,
    { w, h } = FACE;
  ctx.fillStyle = "rgb(0,112,70)";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgb(0,92,190)";
  ctx.fillRect(0, 0, w, SEAL + 5);
  ctx.fillRect(0, h - SEAL - 5, w, SEAL + 5);
  const gold = "rgb(0,70,120)";
  stamp(ctx, name, tagline, symbol, image, {
    frame: gold,
    line: gold,
    title: "rgb(0,90,60)",
    ring: gold,
    symbol: "rgb(0,90,60)",
    name: "rgb(0,90,60)",
    shade: false,
  });
}

/** What the foil mirrors: the shaft of light over the altar, the warm sky, cold air from the side and the two fires. */
function altarRoom() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#3a3532");
  const panel = (color: string, strength: number, at: number[], width: number, height: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(strength),
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(at[0], at[1], at[2]);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel("#ffd79a", 16, [0.8, 5.5, 2], 2.6, 2.6);
  panel("#ffeed2", 8, [4.2, 1.6, 3.4], 0.9, 5);
  panel("#9db4d0", 3.2, [-5, 0.8, 2.4], 2.2, 5);
  panel("#8a5a34", 2.4, [0, -5, 2], 9, 7);
  panel("#e8dcc8", 1.1, [-0.5, -0.6, 7], 6, 6);
  panel("#ff9c4c", 7, [-4, -2, -2.5], 1, 1);
  panel("#ff9c4c", 7, [4, -2, -2.5], 1, 1);
  return scene;
}
export function Environment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const generator = new THREE.PMREMGenerator(gl),
      room = altarRoom(),
      target = generator.fromScene(room, 0.02);
    scene.environment = target.texture;
    return () => {
      scene.environment = null;
      target.dispose();
      generator.dispose();
      room.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        part.geometry.dispose();
        (part.material as THREE.Material).dispose();
      });
    };
  }, [gl, scene]);
  return null;
}

const SPACING = 2.9,
  REACH = 3;
const mod = (value: number, size: number) => ((value % size) + size) % size;

/** Pack artwork is loaded once and kept, so a pack is painted with its art from its first frame. */
const artImages = new Map<string, HTMLImageElement>();
export function loadArt(src: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const hit = artImages.get(src);
    if (hit) {
      resolve(hit);
      return;
    }
    const image = new Image();
    image.onload = () => {
      artImages.set(src, image);
      resolve(image);
    };
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

type Print = {
  map: HTMLCanvasElement;
  relief: HTMLCanvasElement;
  metal: HTMLCanvasElement;
  /** Painted with its artwork and in its own typeface; until then it is painted again when they arrive. */
  whole: boolean;
};
/** The last packs painted: the one on the shelf is the one that is opened next. */
const prints = new Map<string, Print>(),
  KEPT = 6;
const printKey = (pack: CarouselPack, tagline: string) =>
  [pack.id, pack.color, pack.name, pack.art, pack.variant.seal, tagline].join("|");

function printOf(pack: CarouselPack, tagline: string): Print {
  const key = printKey(pack, tagline),
    made = prints.get(key),
    image = pack.art ? (artImages.get(pack.art) ?? null) : null,
    canvas = (share: number) => {
      const made = document.createElement("canvas");
      made.width = FACE.w * share;
      made.height = FACE.h * share;
      made.getContext("2d")!.scale(share, share);
      return made;
    };
  if (made?.whole) return made;
  // How it answers light needs no fine detail.
  const print = made ?? { map: canvas(1), relief: canvas(1), metal: canvas(0.5), whole: false };
  drawFace(print.map, pack.color, pack.name, tagline, pack.symbol, image, pack.variant.seal);
  drawRelief(print.relief, pack.name, tagline, pack.symbol, !!pack.art);
  drawMetal(print.metal, pack.name, tagline, pack.symbol, !!pack.art);
  print.whole = (!pack.art || !!image) && document.fonts?.status !== "loading";
  prints.delete(key);
  prints.set(key, print);
  if (prints.size > KEPT) {
    const [oldest, gone] = prints.entries().next().value!;
    const textures = texturesOf.get(gone);
    if (textures) for (const texture of Object.values(textures)) texture.dispose();
    prints.delete(oldest);
  }
  return print;
}

const texturesOf = new WeakMap<Print, Record<"map" | "relief" | "metal", THREE.CanvasTexture>>();
/** Kept as long as the print itself, so a pack that is shown again is already on the graphics card. */
function texturesFor(print: Print) {
  let made = texturesOf.get(print);
  if (!made) {
    const texture = (canvas: HTMLCanvasElement) => {
      const texture = new THREE.CanvasTexture(canvas);
      texture.anisotropy = 8;
      return texture;
    };
    made = { map: texture(print.map), relief: texture(print.relief), metal: texture(print.metal) };
    made.map.colorSpace = THREE.SRGBColorSpace;
    texturesOf.set(print, made);
  }
  return made;
}

/** One painted face per pack; slots of the same pack share it. */
export function usePackArt(packs: CarouselPack[], tagline: string) {
  const invalidate = useThree((state) => state.invalidate);
  const key = packs.map((pack) => printKey(pack, tagline)).join();
  const art = useMemo(
    () =>
      packs.map((pack) => {
        const print = printOf(pack, tagline),
          textures = texturesFor(print);
        const paint = () => {
          printOf(pack, tagline);
          for (const texture of Object.values(textures)) texture.needsUpdate = true;
        };
        return { ...textures, paint, whole: print.whole };
      }),
    [key],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true;
    const paint = () => {
      art.forEach((item) => item.paint());
      invalidate();
    };
    invalidate();
    if (art.every((item) => item.whole)) return;
    // Painted before its typeface or its artwork arrived: once more with them.
    void Promise.all([
      document.fonts?.ready,
      ...packs.flatMap((pack) => (pack.art ? [loadArt(pack.art)] : [])),
    ]).then(() => {
      if (live) paint();
    });
    return () => {
      live = false;
    };
  }, [art, invalidate]); // eslint-disable-line react-hooks/exhaustive-deps
  return art;
}

export type Art = ReturnType<typeof usePackArt>[number];
type SlotProps = {
  variant: PackVariant;
  geometry: THREE.BufferGeometry;
  offset: number;
  art: Art;
  current: { value: number };
  reduced: boolean;
  pick: (offset: number) => void;
};

const finishes = {
  foil: { metalness: 1.2, roughness: 0.75, clearcoat: 0.6 },
  satin: { metalness: 1, roughness: 0.9, clearcoat: 0.45 },
  matte: { metalness: 0.9, roughness: 1, clearcoat: 0.35 },
};
/** The two sheets of a pack, front and back. */
export const packMaterials = (art: Art, finish: PackVariant["finish"]) => {
  const printed = () =>
    new THREE.MeshPhysicalMaterial({
      map: art.map,
      bumpMap: art.relief,
      bumpScale: 3.2,
      roughnessMap: art.metal,
      metalnessMap: art.metal,
      ...finishes[finish],
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.8,
      transparent: true,
    });
  return [printed(), printed()];
};

const models = new Map<SealStyle, THREE.BufferGeometry>();
/** One geometry per kind of seal; every pack of that kind shares it, in every scene. */
export function usePackModels(seals: SealStyle[]) {
  for (const seal of seals) if (!models.has(seal)) models.set(seal, packModel(seal));
  return models;
}

function Slot({ variant, geometry, offset, art, current, reduced, pick }: SlotProps) {
  const group = useRef<THREE.Group>(null),
    gl = useThree((state) => state.gl);
  const materials = useMemo(() => packMaterials(art, variant.finish), [art, variant.finish]);
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials]);
  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    const rel = offset - current.value,
      near = Math.abs(rel),
      focus = Math.max(0, 1 - near),
      t = state.clock.elapsedTime,
      { x: pointerX, y } = state.pointer;
    const x = rel * SPACING;
    g.position.set(x, focus * (reduced ? 0 : Math.sin(t * 1.1) * 0.05), -Math.min(near, 2) * 0.9);
    g.scale.setScalar(1 - Math.min(near, 1) * 0.2);
    const sway = (reduced ? 0.28 : Math.sin(t * 0.6) * 0.32) + pointerX * 0.55;
    const aimY = focus * sway + (1 - focus) * -Math.sign(rel) * 0.45,
      aimX = focus * (0.06 - y * 0.22);
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, aimY, 5, delta);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, aimX, 5, delta);
    const opacity = near < 1 ? 1 - near * 0.4 : Math.max(0, 0.6 - (near - 1) * 0.3);
    for (const material of materials) {
      material.opacity = opacity;
      // Solid while fully shown, so the foil does not blend with what is behind it.
      material.transparent = opacity < 0.995;
      material.depthWrite = !material.transparent;
    }
    g.visible = opacity > 0.01;
  });
  const side = () => Math.round(current.value) !== offset;
  return (
    <>
      <group
        ref={group}
        onClick={(event) => {
          if (side()) {
            event.stopPropagation();
            pick(offset);
          }
        }}
        onPointerOver={() => {
          if (side()) gl.domElement.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          gl.domElement.style.cursor = "";
        }}
      >
        <mesh
          geometry={geometry}
          material={materials}
          scale={[SIZE * variant.width, SIZE * variant.height, SIZE * THIN * variant.thin]}
        />
      </group>
    </>
  );
}

/** An endless row of lit foil boosters; the one at `position` faces front and the rest recede. */
export function BoosterRow({
  packs,
  tagline,
  position,
  pick,
  reduced,
}: {
  packs: CarouselPack[];
  tagline: string;
  position: number;
  pick: (offset: number) => void;
  reduced: boolean;
}) {
  const art = usePackArt(packs, tagline),
    models = usePackModels(packs.map((pack) => pack.variant.seal));
  const current = useRef({ value: position }),
    target = useRef(position);
  target.current = position;
  useFrame((_, delta) => {
    current.current.value = THREE.MathUtils.damp(
      current.current.value,
      target.current,
      reduced ? 16 : 5,
      delta,
    );
  });
  const span = packs.length === 1 ? 0 : REACH;
  const offsets = Array.from({ length: span * 2 + 1 }, (_, index) => position - span + index);
  return (
    <>
      {offsets.map((offset) => {
        const index = mod(offset, packs.length);
        return (
          <Slot
            key={offset}
            variant={packs[index].variant}
            geometry={models.get(packs[index].variant.seal)!}
            offset={offset}
            art={art[index]}
            current={current.current}
            reduced={reduced}
            pick={pick}
          />
        );
      })}
    </>
  );
}

/** One strong light from above and a coloured one from below left: the folds of the foil need shade to be seen. */
export function PackLighting({
  color,
  shadows = false,
}: {
  color: string;
  /** Packs that lie on each other shade each other. */
  shadows?: boolean;
}) {
  return (
    <>
      <Environment />
      <directionalLight
        position={[2.4, 4.6, 3.6]}
        intensity={1.9}
        color="#fff0d8"
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.002}
        shadow-normalBias={0.02}
      />
      <directionalLight position={[-3, -1, 5]} intensity={0.75} color="#dfe6f2" />
      <pointLight position={[-3, -2, 3]} intensity={7} color={color} />
    </>
  );
}
/** Keeps the colours of the print and lets highlights roll off instead of burning out. */
export const packRenderer = {
  antialias: true,
  alpha: true,
  toneMapping: THREE.NeutralToneMapping,
} as const;

/** Its canvas (.scene-arrival) stays unseen until the scene has been drawn, then comes up softly instead of popping in. */
export function Arrival() {
  const { gl, scene, camera, invalidate } = useThree(),
    drawn = useRef(0),
    ready = useRef(false);
  useEffect(() => {
    const go = () => {
      ready.current = true;
      invalidate();
    };
    void gl.compileAsync(scene, camera).then(go, go);
  }, [gl, scene, camera, invalidate]);
  useFrame(() => {
    if (!ready.current || drawn.current > 2) return;
    invalidate();
    if (++drawn.current > 2)
      gl.domElement.closest<HTMLElement>(".scene-arrival")!.dataset.arrived = "true";
  });
  return null;
}

/** A reward bundle uses exactly the shelf's packs and lighting. */
function RewardBundle({
  pack,
  count,
  tagline,
  reduced,
}: {
  pack: CarouselPack;
  count: number;
  tagline: string;
  reduced: boolean;
}) {
  const art = usePackArt([pack], tagline)[0];
  const geometry = usePackModels([pack.variant.seal]).get(pack.variant.seal)!;
  const materials = useMemo(
    () => packMaterials(art, pack.variant.finish),
    [art, pack.variant.finish],
  );
  const root = useRef<THREE.Group>(null);
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials]);
  useFrame((state, delta) => {
    if (!root.current || reduced) return;
    root.current.rotation.y = THREE.MathUtils.damp(
      root.current.rotation.y,
      Math.sin(state.clock.elapsedTime * 0.55) * 0.1 + state.pointer.x * 0.2,
      5,
      delta,
    );
    root.current.rotation.x = THREE.MathUtils.damp(
      root.current.rotation.x,
      -state.pointer.y * 0.1,
      5,
      delta,
    );
  });
  const copies = Math.min(3, Math.max(1, count)),
    { width, height, thin } = pack.variant;
  return (
    <group ref={root}>
      {Array.from({ length: copies }, (_, index) => {
        const offset = index - (copies - 1) / 2;
        return (
          <mesh
            key={index}
            geometry={geometry}
            material={materials}
            position={[offset * 0.83, -Math.abs(offset) * 0.08, -Math.abs(offset) * 0.35]}
            rotation={[0.05, offset * -0.2, offset * -0.14]}
            scale={[SIZE * width, SIZE * height, SIZE * THIN * thin]}
          />
        );
      })}
    </group>
  );
}

export function BoosterReward3D({
  pack,
  count,
  tagline,
  reduced,
}: {
  pack: CarouselPack;
  count: number;
  tagline: string;
  reduced: boolean;
}) {
  return (
    <Canvas
      className="scene-arrival"
      resize={{ offsetSize: true }}
      frameloop={reduced ? "demand" : "always"}
      dpr={[1, 2]}
      camera={{ position: [0, 0, 5.8], fov: 28 }}
      gl={packRenderer}
    >
      <Arrival />
      <PackLighting color={pack.color} />
      <RewardBundle pack={pack} count={count} tagline={tagline} reduced={reduced} />
    </Canvas>
  );
}
