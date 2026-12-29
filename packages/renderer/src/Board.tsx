import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Component,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { CardArtwork } from "./CardArtwork";
import { useCardAppearance } from "./CardStyles";
import { HolographicFoil } from "./HolographicFoil";
import { finishIndex, type CardFinish } from "./cardFinishes";
import { boardFoilFragmentShader, boardFoilVertexShader } from "./boardFoil";
import { usePresentation } from "./presentation";
import * as THREE from "three";
import { Air } from "./arena/Air";
import {
  applyArenaCamera,
  CARD_H,
  CARD_W,
  LANE_PITCH,
  project,
  quadTransform,
  ROW,
  SEATED,
  unproject,
  type ArenaView,
  type Point,
} from "./arena/camera";
import { Ground } from "./arena/Ground";
import { burnFront, burnShader, makeBurn } from "./arena/burn";
import {
  ArenaLighting,
  FIRST_GLOW,
  MAX_GLOWS,
  socketIndex,
  type BoardEffects,
} from "./arena/lighting";
import { preparePictures, usePicture, waiting } from "./arena/pictures";
import type { Arena } from "./arena/scene";
import { positionName } from "@realms/contracts";
import type { CardInstance, PlayerId, PlayerView, Registry } from "@realms/contracts";
let blobCache: THREE.Texture | null = null;
/** A soft round falloff, used for lifted shadows and sheens. */
function blobTexture() {
  if (blobCache) return blobCache;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  blobCache = new THREE.CanvasTexture(c);
  return blobCache;
}
const backs = new Map<string, THREE.Texture>();
/** The sleeve of a card, seen while it turns over in the air. */
function backTexture(url: string) {
  let map = backs.get(url);
  if (!map) {
    map = new THREE.TextureLoader().load(url);
    map.colorSpace = THREE.SRGBColorSpace;
    backs.set(url, map);
  }
  return map;
}
const positions = (slot: number, own: boolean, attacking = false): [number, number, number] => [
  (slot - 2) * LANE_PITCH,
  0,
  (own ? ROW : -ROW) + (attacking ? (own ? -0.34 : 0.34) : 0),
];
/** The face of a card above its own middle, and how high a card lies on its slab. */
const FACE_Y = 0.031,
  REST_Y = SEATED - FACE_Y,
  /** A spent card lies a little askew, as if let go of. */
  SPENT_TURN = -0.115;
/** The text faces of the ten slots by `player-slot`: page elements the board lays exactly over the cards. */
export type SlotFaces = MutableRefObject<Record<string, HTMLElement | null>>;
/** Layout size of a text face: a card in the player's row, seen straight on. */
function faceSize(view: ArenaView) {
  const [left] = project(view, -CARD_W / 2, SEATED, ROW),
    [right] = project(view, CARD_W / 2, SEATED, ROW);
  return { width: right - left, height: ((right - left) * CARD_H) / CARD_W };
}
export type { BoardEffects, BoardGlow } from "./arena/lighting";
export type SlotLayout = {
  player: PlayerId;
  slot: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Layout size of the text face, and the transform that lays it onto the empty slot. */
  faceWidth: number;
  faceHeight: number;
  rest: string;
};
type Origin = { x: number; y: number };
function SlotAnchors({
  viewer,
  view,
  attacks,
  arena,
  origin,
  faces,
  onLayout,
}: {
  viewer: PlayerId;
  view: PlayerView;
  attacks: string[];
  arena: ArenaView;
  origin: Origin;
  faces?: SlotFaces;
  onLayout: (slots: SlotLayout[]) => void;
}) {
  const previous = useRef(""),
    layout = useRef<SlotLayout[]>([]);
  useFrame(() => {
    const signature = `${viewer}:${attacks.join(",")}:${arena.x}:${arena.y}:${arena.scale}:${origin.x}:${origin.y}`;
    if (previous.current !== signature) {
      previous.current = signature;
      const face = faceSize(arena),
        slots: SlotLayout[] = [];
      for (const player of ["p1", "p2"] as PlayerId[])
        for (let slot = 0; slot < 5; slot++) {
          const [x, , z] = positions(
            slot,
            player === viewer,
            attacks.includes(view.players[player].board[slot] ?? ""),
          );
          const points = corners.map(([dx, dz]): Point => {
            const [px, py] = project(arena, x + dx, SEATED, z + dz);
            return [px - origin.x, py - origin.y];
          });
          const xs = points.map((p) => p[0]),
            ys = points.map((p) => p[1]),
            left = Math.min(...xs),
            top = Math.min(...ys);
          slots.push({
            player,
            slot,
            x: left,
            y: top,
            width: Math.max(...xs) - left,
            height: Math.max(...ys) - top,
            faceWidth: face.width,
            faceHeight: face.height,
            rest: quadTransform(
              face.width,
              face.height,
              points.map((p): Point => [p[0] - left, p[1] - top]),
            ),
          });
        }
      layout.current = slots;
      onLayout(slots);
    }
    // Cards move their own faces; a slot without one keeps its markers lying on the slab.
    for (const slot of layout.current) {
      const face = faces?.current[`${slot.player}-${slot.slot}`];
      if (face && !view.players[slot.player].board[slot.slot]) face.style.transform = slot.rest;
    }
  });
  return null;
}
/** Corners of a card, clockwise from the far left. */
const corners = [
  [-CARD_W / 2, -CARD_H / 2],
  [CARD_W / 2, -CARD_H / 2],
  [CARD_W / 2, CARD_H / 2],
  [-CARD_W / 2, CARD_H / 2],
] as const;
function ArenaCamera({ arena }: { arena: ArenaView }) {
  const { camera, size } = useThree();
  useLayoutEffect(() => {
    applyArenaCamera(camera as THREE.PerspectiveCamera, arena, size.width, size.height);
  }, [camera, size, arena]);
  return null;
}
/** Lower the resolution when the machine cannot keep up, so play stays fluid. */
function Resolution() {
  const setDpr = useThree((s) => s.setDpr),
    dpr = useThree((s) => s.viewport.dpr),
    slow = useRef({ time: 0, frames: 0, warm: 0, spells: 0 });
  useFrame((_state, delta) => {
    const s = slow.current;
    // Loading, tab switches and the first frames say nothing about the machine.
    if (delta > 0.25 || s.warm++ < 90) return;
    s.time += delta;
    if (++s.frames < 60) return;
    // Something else on the machine may take a moment; only a slowness that lasts is worth a coarser picture.
    s.spells = s.time / s.frames > 0.026 ? s.spells + 1 : 0;
    if (s.spells > 1 && dpr > 1) {
      s.spells = 0;
      setDpr(Math.max(1, dpr * 0.75));
    }
    s.time = s.frames = 0;
  });
  return null;
}
function Frame({
  color,
  opacity = 1,
  width = 1.66,
  height = 2.28,
}: {
  color: string;
  opacity?: number;
  width?: number;
  height?: number;
}) {
  return (
    <group userData={trim}>
      {[
        [0, -height / 2, width, 0.013],
        [0, height / 2, width, 0.013],
        [-width / 2, 0, 0.013, height],
        [width / 2, 0, 0.013, height],
      ].map(([x, z, w, h], i) => (
        <mesh key={i} position={[x, 0.03, z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[w, h]} />
          <meshBasicMaterial color={color} transparent opacity={opacity} />
        </mesh>
      ))}
    </group>
  );
}
const TOUCH = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
/** A finger is less exact than a mouse: on touch screens the ground around a card, halfway to its neighbours, answers too. */
function TouchArea() {
  return TOUCH ? (
    <mesh visible={false} position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[LANE_PITCH, CARD_H + 0.44]} />
    </mesh>
  ) : null;
}
function useHoldToInspect(inspect: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    start = useRef<[number, number]>([0, 0]),
    held = useRef(false),
    callback = useRef(inspect);
  callback.current = inspect;
  const cancel = () => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };
  useEffect(() => cancel, []);
  return {
    onPointerDown: (event: { pointerType: string; clientX: number; clientY: number }) => {
      cancel();
      held.current = false;
      start.current = [event.clientX, event.clientY];
      if (event.pointerType === "touch")
        timer.current = setTimeout(() => {
          held.current = true;
          callback.current();
        }, 450);
    },
    onPointerMove: (event: { clientX: number; clientY: number }) => {
      if (Math.hypot(event.clientX - start.current[0], event.clientY - start.current[1]) > 8)
        cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    suppressClick: () => held.current,
  };
}
function BattlefieldFoil({
  finish,
  legendary,
  art,
  pointer,
  exhausted,
  reduced,
}: {
  finish: CardFinish;
  legendary: boolean;
  /** The painting the foil lies under. Nothing shines before it is there. */
  art: THREE.Texture | null;
  pointer: THREE.Vector2;
  exhausted: boolean;
  reduced: boolean;
}) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: boardFoilVertexShader,
        fragmentShader: boardFoilFragmentShader,
        uniforms: {
          tArt: { value: null },
          uCrop: { value: new THREE.Matrix3() },
          uFilm: { value: 0 },
          uLamp: { value: new THREE.Vector2() },
          uStrength: { value: 0 },
          uFinish: { value: 0 },
          uEdge: { value: 0 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame((_, delta) => {
    const u = material.uniforms,
      lamp = u.uLamp.value as THREE.Vector2,
      near = reduced ? 0 : 1 - Math.exp(-10 * delta),
      touched = !reduced && (pointer.x !== 0.5 || pointer.y !== 0.5);
    const film = !!art && "isVideoTexture" in art;
    u.tArt.value = art;
    u.uFilm.value = film ? 1 : 0;
    if (art) {
      art.updateMatrix();
      u.uCrop.value.copy(art.matrix);
    }
    u.uFinish.value = finishIndex(finish);
    u.uEdge.value = legendary ? 1 : 0;
    lamp.x += ((pointer.x - 0.5) * -0.7 - lamp.x) * near;
    lamp.y += ((pointer.y - 0.5) * -0.5 - lamp.y) * near;
    // While the picture itself moves, the foil steps back.
    const strength = !art ? 0 : (exhausted ? 0.16 : touched ? 0.85 : 0.4) * (film ? 0.55 : 1);
    u.uStrength.value += (strength - u.uStrength.value) * (reduced ? 1 : near);
  });
  return (
    <mesh
      position={[0, 0.031, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      raycast={() => {}}
      material={material}
    >
      <planeGeometry args={[1.54, 2.15]} />
    </mesh>
  );
}
export type BoardDragStart = (
  id: string,
  event: {
    button: number;
    isPrimary: boolean;
    clientX: number;
    clientY: number;
    pointerId: number;
    pointerType: string;
    currentTarget?: EventTarget | null;
  },
) => void;
/** Fade a card body without disturbing the opacities its parts were built with. */
function fade(group: THREE.Object3D, alpha: number, bright = 1) {
  group.traverse((o) => {
    const m = (o as THREE.Mesh).material as
      | (THREE.Material & { map?: THREE.Texture | null; color?: THREE.Color })
      | undefined;
    if (!m || (m as unknown as THREE.ShaderMaterial).isShaderMaterial) return;
    m.userData.base ??= m.opacity;
    m.transparent = alpha < 1 || m.userData.base < 1;
    m.opacity = m.userData.base * alpha;
    // A card in the thick of a fight reads at full brightness even when it is exhausted.
    if (m.map && m.color) {
      m.userData.color ??= m.color.clone();
      m.color.copy(m.userData.color).multiplyScalar(bright);
    }
  });
}
export type CardPose = {
  x: number;
  y: number;
  s: number;
  rot: number;
  alpha: number;
  lift: boolean;
  /** Height above the field in world units, where the pose flies the card itself; coming down to 0 is a landing. */
  h?: number;
  /** How hard it lands, and whether it lands as a legend. */
  weight?: number;
  gilt?: boolean;
  /** Pitch and roll in radians; a full half turn of the roll shows its back. */
  pitch?: number;
  roll?: number;
  /** 0..1 burned away, and the colour of the fire. */
  burn?: number;
  fire?: string;
};

function Card({
  card,
  view,
  registry,
  own,
  highlight,
  selected,
  targeted,
  attacking,
  blocking,
  onSelect,
  onInspect,
  onHover,
  onDragStart,
  reduced,
  pulse,
  poses,
  arena,
  origin,
  lighting,
  faces,
  lane,
  back,
}: {
  /** Picture of the sleeve this card's owner plays with. */
  back?: string;
  arena: ArenaView;
  origin: Origin;
  lighting: ArenaLighting;
  faces?: SlotFaces;
  /** The pointer is over this card's lane. */
  lane: boolean;
  poses?: MutableRefObject<Record<string, CardPose>>;
  card: CardInstance;
  view: PlayerView;
  registry: Registry;
  own: boolean;
  highlight: boolean;
  selected: boolean;
  targeted: boolean;
  attacking: boolean;
  blocking: boolean;
  onSelect: (id: string) => void;
  onInspect: (id: string) => void;
  onHover: (id: string | null) => void;
  onDragStart?: BoardDragStart;
  reduced: boolean;
  pulse?: string;
}) {
  const hold = useHoldToInspect(() => onInspect(card.id));
  const legendary = registry.cards[card.definitionId].legendary;
  const appearance = useCardAppearance(registry.cards[card.definitionId]);
  const foilPointer = useMemo(() => new THREE.Vector2(0.5, 0.5), []);
  const def = registry.cards[card.definitionId],
    picture = usePicture(def.art, reduced ? undefined : def.animation),
    texture = picture?.map ?? null,
    root = useRef<THREE.Group>(null),
    group = useRef<THREE.Group>(null),
    [hovered, setHovered] = useState(false),
    pos = positions(card.slot!, own);
  const fx = useRef<THREE.Group>(null),
    shadow = useRef<THREE.Mesh>(null),
    sheen = useRef<THREE.Mesh>(null);
  const index = socketIndex(own, card.slot!);
  const burn = useMemo(() => makeBurn((card.id.length * 7 + card.slot! * 3) * 0.137), [card.id]); // oxlint-disable-line react-hooks/exhaustive-deps -- one pattern per card
  const ignite = useMemo(() => burnShader(burn), [burn]);
  // The ground forgets a card that has left its slot.
  useEffect(
    () => () => {
      lighting.cards[index].w = 0;
      lighting.colors[index].setRGB(0, 0, 0);
    },
    [lighting, index],
  );
  // The floor answers when a card comes down on it or takes a blow.
  const wounds = useRef(card.damage);
  const settled = useRef(false);
  useEffect(() => {
    settled.current = false;
  }, [card.slot, own]);
  useEffect(() => {
    if (card.damage > wounds.current) {
      const [x, , z] = positions(card.slot!, own);
      lighting.strike(x, z, Math.min(1.3, 0.6 + 0.15 * (card.damage - wounds.current)));
    }
    wounds.current = card.damage;
  }, [lighting, card.damage, card.slot, own]);
  // A pose is a pixel offset from the card's resting place on the page; here it becomes a place on the battlefield.
  useFrame((_state, delta) => {
    const g = fx.current,
      r = root.current;
    if (!g || !r) return;
    const pose = poses?.current[card.id],
      flying = pose?.h !== undefined;
    const spent = card.exhausted ? 1 : 0;
    burn.uSpent.value =
      reduced || !settled.current
        ? spent
        : THREE.MathUtils.damp(burn.uSpent.value, spent, 7, delta);
    burn.uDull.value = picture?.dull ?? 1;
    // A card that simply appears comes down at once; one that is flown in comes down when its flight does.
    if (!settled.current) {
      settled.current = true;
      if (!flying) lighting.strike(r.position.x, r.position.z, 0.75);
    }
    if (g.userData.aloft && (!flying || pose!.h! <= 0.03)) {
      g.userData.aloft = false;
      lighting.strike(
        r.position.x,
        r.position.z,
        (g.userData.weight as number) ?? 0.75,
        !!g.userData.gilt,
      );
    } else if (flying && pose!.h! > 0.2) {
      g.userData.aloft = true;
      g.userData.weight = pose!.weight;
      g.userData.gilt = pose!.gilt;
    }
    burn.uBurn.value = pose?.burn ?? 0;
    if (pose?.fire) burn.uGlow.value.set(pose.fire);
    // Only the picture burns; the thin body and the trim go with the first sparks.
    for (const part of group.current?.children ?? [])
      if (part.userData.trim) part.visible = !burn.uBurn.value;
    if (!pose) {
      if (g.userData.moved) {
        g.position.set(0, 0, 0);
        g.scale.setScalar(1);
        g.rotation.set(0, 0, 0);
        fade(g, 1);
        g.userData.moved = false;
      }
      return;
    }
    const lift = pose.h ?? THREE.MathUtils.damp(g.position.y, pose.lift ? 0.5 : 0, 16, delta),
      { x, z } = r.position,
      [px, py] = project(arena, x, SEATED, z),
      [wx, wz] = unproject(arena, px + pose.x, py + pose.y, SEATED + lift);
    g.position.set(wx - x, lift, wz - z);
    g.scale.setScalar(pose.s);
    g.rotation.set(pose.pitch ?? 0, (-pose.rot * Math.PI) / 180, pose.roll ?? 0, "YXZ");
    fade(g, pose.alpha, pose.lift && card.exhausted ? 1.3 : 1);
    g.userData.moved = true;
  });
  const glow =
    pulse === "damage"
      ? { color: "#ff5630", power: 2.4 }
      : pulse === "energy"
        ? { color: "#ffe6a0", power: 2 }
        : targeted
          ? { color: "#ff6a48", power: 1.7 }
          : blocking
            ? { color: "#58dff0", power: 1.5 }
            : attacking
              ? { color: "#ffa936", power: 1.7 }
              : selected
                ? { color: "#ffd27a", power: 1.5 }
                : highlight
                  ? { color: "#ffd27a", power: 0.62 }
                  : { color: "#ffe2b0", power: 0 };
  useFrame(({ clock }, delta) => {
    if (root.current) {
      const z = positions(card.slot!, own, attacking)[2];
      root.current.position.z = reduced
        ? z
        : THREE.MathUtils.damp(root.current.position.z, z, 12, delta);
    }
    const g = group.current;
    if (g) {
      const height = hovered ? 0.3 : attacking ? 0.16 : REST_Y;
      g.position.y = reduced ? height : THREE.MathUtils.damp(g.position.y, height, 10, delta);
      // Lean toward the pointer, and let a soft light slide under it.
      const k = hovered && !reduced ? 0.14 : 0,
        tx = (0.5 - foilPointer.y) * k,
        tz = -(foilPointer.x - 0.5) * k;
      g.rotation.x = THREE.MathUtils.damp(g.rotation.x, tx, 12, delta);
      g.rotation.z = THREE.MathUtils.damp(g.rotation.z, tz, 12, delta);
      const turn = card.exhausted && !attacking ? SPENT_TURN : 0;
      g.rotation.y = reduced ? turn : THREE.MathUtils.damp(g.rotation.y, turn, 9, delta);
      const sh = sheen.current;
      if (sh) {
        const m = sh.material as THREE.MeshBasicMaterial,
          want = hovered && !reduced ? 0.3 : 0;
        m.opacity = THREE.MathUtils.damp(m.opacity, want, 10, delta);
        sh.visible = m.opacity > 0.01;
        sh.position.set((foilPointer.x - 0.5) * 1.5, 0.035, -(foilPointer.y - 0.5) * 2.1);
      }
    }
    const f = fx.current,
      r = root.current;
    if (!f || !g || !r) return;
    // A card in flight also darkens the cards below it; the ground draws its own shadows.
    const s = shadow.current;
    if (s) {
      const h = f.position.y;
      s.visible = h > 0.04;
      s.scale.setScalar((1 + h * 0.5) * f.scale.x);
      s.position.set(f.position.x + h * 0.4, SEATED + 0.02, f.position.z + h * 0.5);
      (s.material as THREE.MeshBasicMaterial).opacity = Math.min(1, h * 2) * 0.55;
    }
    r.updateWorldMatrix(true, true);
    // Tell the ground where the card is and how it shines.
    const x = r.position.x + f.position.x,
      z = r.position.z + f.position.z,
      y = f.position.y + g.position.y - 0.025,
      pose = poses?.current[card.id],
      alpha = (pose?.alpha ?? 1) * (1 - (pose?.burn ?? 0)),
      turn = -f.rotation.y - g.rotation.y;
    lighting.cards[index].set(x, z, y, alpha);
    lighting.turns[index].set(Math.cos(turn), Math.sin(turn), f.scale.x);
    lighting.lights[index].set(x, y + 0.1, z, 0.62);
    const breath =
        highlight && !selected && !reduced ? 0.8 + 0.2 * Math.sin(clock.elapsedTime * 2.4) : 1,
      want = tone
        .set(glow.color)
        .multiplyScalar((glow.power * breath + (hovered ? 0.55 : lane ? 0.22 : 0)) * alpha);
    if (reduced) lighting.colors[index].copy(want);
    else lighting.colors[index].lerp(want, 1 - Math.exp(-9 * delta));
    // Lay the card's text face over its body, whatever the body is doing.
    const face = faces?.current[`${card.controller}-${card.slot}`];
    if (face?.parentElement) {
      const size = faceSize(arena),
        left = origin.x + parseFloat(face.parentElement.style.left || "0"),
        top = origin.y + parseFloat(face.parentElement.style.top || "0");
      const quad = corners.map(([dx, dz]): Point => {
        const p = corner.set(dx, FACE_Y, dz).applyMatrix4(g.matrixWorld),
          [px, py] = project(arena, p.x, p.y, p.z);
        return [px - left, py - top];
      });
      face.style.transform = quadTransform(size.width, size.height, quad);
      // Turned over, a card shows its sleeve and no text.
      const [a, b, c, d] = quad,
        shown = (c[0] - a[0]) * (d[1] - b[1]) - (d[0] - b[0]) * (c[1] - a[1]) > 0;
      face.style.visibility = shown ? "" : "hidden";
      const front = pose?.burn ? burnFront(pose.burn) * 100 : 0;
      if (face.classList.contains("is-burning") !== !!pose?.burn)
        face.classList.toggle("is-burning", !!pose?.burn);
      face.style.maskImage = pose?.burn
        ? `linear-gradient(to top, transparent ${front.toFixed(1)}%, black ${(front + 16).toFixed(1)}%)`
        : "";
    }
  });
  return (
    <group ref={root} position={pos}>
      <mesh
        ref={shadow}
        visible={false}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={1}
        raycast={() => {}}
      >
        <planeGeometry args={[2.3, 3]} />
        <meshBasicMaterial
          map={blobTexture()}
          color="#000000"
          transparent
          opacity={0.5}
          depthWrite={false}
        />
      </mesh>
      <group ref={fx}>
        <group
          ref={group}
          onPointerDown={(e) => {
            hold.onPointerDown(e);
            if (own) onDragStart?.(card.id, e.nativeEvent);
          }}
          onPointerMove={(e) => {
            hold.onPointerMove(e);
            if (e.uv) foilPointer.copy(e.uv);
          }}
          onPointerUp={hold.onPointerUp}
          onPointerCancel={hold.onPointerCancel}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHovered(true);
            onHover(card.id);
            document.body.style.cursor = "pointer";
          }}
          onPointerOut={() => {
            hold.onPointerCancel();
            foilPointer.set(0.5, 0.5);
            setHovered(false);
            onHover(null);
            document.body.style.cursor = "";
          }}
          onContextMenu={(e) => {
            e.nativeEvent.preventDefault();
            e.stopPropagation();
            onInspect(card.id);
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (hold.suppressClick()) return;
            if (e.shiftKey) onInspect(card.id);
            else onSelect(card.id);
          }}
        >
          <TouchArea />
          <mesh userData={trim}>
            <boxGeometry args={[CARD_W, 0.055, CARD_H]} />
            <meshStandardMaterial
              color={
                blocking
                  ? "#4aaeb5"
                  : attacking
                    ? "#b78a42"
                    : selected
                      ? "#8c713f"
                      : legendary
                        ? "#ae8a48"
                        : "#2e3330"
              }
              roughness={0.42}
              metalness={0.35}
            />
          </mesh>
          <mesh position={[0, 0.029, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[CARD_W, CARD_H]} />
            <meshBasicMaterial
              key={texture?.uuid ?? "loading"}
              map={texture}
              color={texture ? "#ffffff" : "#14110c"}
              toneMapped={false}
              onBeforeCompile={ignite}
              customProgramCacheKey={burning}
            />
          </mesh>
          {back && (
            <mesh
              position={[0, -0.029, 0]}
              rotation={[Math.PI / 2, 0, Math.PI]}
              raycast={() => {}}
              userData={trim}
            >
              <planeGeometry args={[CARD_W, CARD_H]} />
              <meshBasicMaterial map={backTexture(back)} toneMapped={false} />
            </mesh>
          )}
          <mesh ref={sheen} visible={false} rotation={[-Math.PI / 2, 0, 0]} raycast={() => {}}>
            <planeGeometry args={[1.5, 1.5]} />
            <meshBasicMaterial
              map={blobTexture()}
              color="#fff3d0"
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          {appearance !== "original" && (
            <group userData={trim}>
              <BattlefieldFoil
                finish={appearance}
                legendary={!!legendary}
                art={texture}
                pointer={foilPointer}
                exhausted={card.exhausted}
                reduced={reduced}
              />
            </group>
          )}
          <Frame
            width={CARD_W}
            height={CARD_H}
            color={
              pulse === "damage"
                ? "#e9a17e"
                : pulse === "energy"
                  ? "#f3e2b4"
                  : targeted
                    ? "#d58873"
                    : blocking
                      ? "#9df5fa"
                      : attacking
                        ? "#ffe0a0"
                        : selected
                          ? "#efd18b"
                          : highlight
                            ? "#e2c98c"
                            : "#a18a5f"
            }
            opacity={
              highlight || selected || targeted || blocking || attacking || pulse
                ? 1
                : card.exhausted
                  ? 0.34
                  : 0.5
            }
          />
        </group>
      </group>
    </group>
  );
}

const tone = new THREE.Color(),
  corner = new THREE.Vector3(),
  /** Parts of a card that vanish at once when it burns. */
  trim = { trim: true },
  burning = () => "burnable";
/**
 * Holds one of every material a match can bring onto the board, unseen, and has the graphics card prepare them all while
 * the match opens. Otherwise the first card played, lifted or struck would hold up the game while that happens.
 * It also hands over the pictures that have been loaded, one a frame.
 */
function Warm({ back }: { back?: string }) {
  const gl = useThree((s) => s.gl),
    scene = useThree((s) => s.scene),
    camera = useThree((s) => s.camera);
  const [still, film, ignite] = useMemo(() => {
    const film = new THREE.Texture() as THREE.Texture & { isVideoTexture?: boolean };
    film.isVideoTexture = true;
    film.colorSpace = THREE.SRGBColorSpace;
    return [new THREE.Texture(), film, burnShader(makeBurn(0))];
  }, []);
  useEffect(() => void gl.compileAsync(scene, camera).catch(() => {}), [gl, scene, camera, back]);
  useFrame(() => {
    const map = waiting.shift();
    if (map) gl.initTexture(map);
  });
  const picture = { toneMapped: false, onBeforeCompile: ignite, customProgramCacheKey: burning };
  return (
    <group visible={false}>
      {[null, still, film].flatMap((map, i) =>
        [false, true].map((transparent) => (
          <mesh key={`${i}${transparent}`}>
            <meshBasicMaterial map={map} transparent={transparent} {...picture} />
          </mesh>
        )),
      )}
      {[false, true].map((transparent) => (
        <group key={`${transparent}`}>
          <mesh>
            <meshStandardMaterial transparent={transparent} />
          </mesh>
          <mesh>
            <meshBasicMaterial map={still} transparent={transparent} toneMapped={false} />
          </mesh>
          <mesh>
            <meshBasicMaterial transparent={transparent} />
          </mesh>
        </group>
      ))}
      <mesh>
        <meshBasicMaterial map={blobTexture()} transparent depthWrite={false} />
      </mesh>
      <mesh>
        <meshBasicMaterial
          map={blobTexture()}
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <BattlefieldFoil
        finish="foil"
        legendary={false}
        art={null}
        pointer={center}
        exhausted={false}
        reduced
      />
    </group>
  );
}
const center = new THREE.Vector2(0.5, 0.5);
/** Lights cast on the field by what the page draws over it: spells, blows, a legend's entrance. */
function Glows({
  arena,
  lighting,
  effects,
}: {
  arena: ArenaView;
  lighting: ArenaLighting;
  effects?: MutableRefObject<BoardEffects>;
}) {
  useFrame((_state, delta) => {
    const { glows, dim } = effects?.current ?? { glows: [], dim: 0 };
    lighting.dim = THREE.MathUtils.damp(lighting.dim, dim, 6, delta);
    for (let i = 0; i < MAX_GLOWS; i++) {
      const glow = glows[i],
        color = lighting.colors[FIRST_GLOW + i];
      if (!glow) {
        color.setRGB(0, 0, 0);
        continue;
      }
      const [x, z] = unproject(arena, glow.x, glow.y, SEATED);
      lighting.lights[FIRST_GLOW + i].set(x, glow.height, z, glow.reach);
      color.set(glow.color).multiplyScalar(glow.power);
    }
  });
  return null;
}
/** A free slot. The slab is part of the picture; this takes the clicks and lights it up when a card can go there. */
function EmptySlot({
  own,
  slot,
  ready,
  lane,
  reduced,
  lighting,
}: {
  own: boolean;
  slot: number;
  ready: boolean;
  lane: boolean;
  reduced: boolean;
  lighting: ArenaLighting;
}) {
  const [x, , z] = positions(slot, own),
    index = socketIndex(own, slot);
  useEffect(() => () => void lighting.colors[index].setRGB(0, 0, 0), [lighting, index]);
  useFrame(({ clock }, delta) => {
    lighting.cards[index].set(x, z, 0, 0);
    lighting.turns[index].set(1, 0, 1);
    lighting.lights[index].set(x, 0.3, z, 0.55);
    const power = ready
      ? (lane ? 2.1 : 1.25) * (reduced ? 1 : 0.82 + 0.18 * Math.sin(clock.elapsedTime * 3.2))
      : lane
        ? 0.3
        : 0;
    tone.set("#ffd27a").multiplyScalar(power);
    if (reduced) lighting.colors[index].copy(tone);
    else lighting.colors[index].lerp(tone, 1 - Math.exp(-9 * delta));
  });
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <planeGeometry args={[CARD_W + 0.1, CARD_H + 0.1]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {ready && (
        <Frame width={CARD_W + 0.06} height={CARD_H + 0.06} color="#ffe2a0" opacity={0.9} />
      )}
    </>
  );
}
function SceneBoard({
  view,
  viewer,
  registry,
  selected,
  attacks,
  blocks,
  targets,
  onSelect,
  onInspect,
  onSlot,
  onHover,
  onDragStart,
  onLayout,
  onShown,
  reduced,
  poses,
  placementSlots,
  lane = null,
  faces,
  field,
  framing,
  effects,
  sleeves,
  upcoming,
}: {
  effects?: MutableRefObject<BoardEffects>;
  /** Pictures of cards that may be played next; they are made ready in advance. */
  upcoming?: string[];
  /** Pictures of the players' card backs. */
  sleeves?: Partial<Record<PlayerId, string>>;
  /** The battlefield this match is played on. */
  field: Arena;
  /** Where the board stands on the stage. */
  framing: ArenaView;
  placementSlots?: number[];
  /** The lane under the pointer, softly lit. */
  lane?: number | null;
  faces?: SlotFaces;
  poses?: MutableRefObject<Record<string, CardPose>>;
  view: PlayerView;
  viewer: PlayerId;
  registry: Registry;
  selected: string | null;
  attacks: string[];
  blocks: { attacker: string; blocker: string }[];
  targets: string[];
  onSelect: (id: string) => void;
  onInspect: (id: string) => void;
  onSlot: (slot: number) => void;
  onHover: (id: string | null) => void;
  onDragStart?: BoardDragStart;
  onLayout: (slots: SlotLayout[]) => void;
  /** The battlefield itself is on screen. */
  onShown?: () => void;
  reduced: boolean;
}) {
  const own: PlayerId = viewer,
    enemy: PlayerId = viewer === "p1" ? "p2" : "p1";
  const effect = usePresentation(view.events, reduced);
  const soon = upcoming?.join("\n") ?? "";
  useEffect(() => void preparePictures(soon ? soon.split("\n") : []), [soon]);
  const wrapper = useRef<HTMLDivElement>(null),
    [origin, setOrigin] = useState<Origin>({ x: 0, y: 0 });
  const lighting = useMemo(() => new ArenaLighting(), []);
  // A blow against a player lands on that whole side of the field.
  const lives = useRef({ own: view.players[own].life, enemy: view.players[enemy].life });
  const ownLife = view.players[own].life,
    enemyLife = view.players[enemy].life;
  useEffect(() => {
    const lost = Math.max(lives.current.own - ownLife, 0),
      dealt = Math.max(lives.current.enemy - enemyLife, 0);
    lives.current = { own: ownLife, enemy: enemyLife };
    if (lost) lighting.strike(0, 3.4, Math.min(1.8, 0.8 + 0.2 * lost));
    if (dealt) lighting.strike(0, -3.2, Math.min(1.8, 0.8 + 0.2 * dealt));
  }, [lighting, ownLife, enemyLife]);
  // The canvas fills the whole stage, while the page lays its labels out inside the board's own box.
  useLayoutEffect(() => {
    const element = wrapper.current!;
    const measure = () =>
      setOrigin((old) => {
        const x = -element.offsetLeft,
          y = -element.offsetTop;
        return old.x === x && old.y === y ? old : { x, y };
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [framing]);
  return (
    <div ref={wrapper} className="board-stage">
      <Canvas
        camera={{ manual: true, near: 0.5, far: 60 }}
        dpr={[1, 2]}
        flat
        gl={{ antialias: true, alpha: true }}
        resize={{ offsetSize: true }}
        aria-label="Three-dimensional battlefield"
      >
        <ArenaCamera arena={framing} />
        <Resolution />
        <SlotAnchors
          viewer={viewer}
          view={view}
          attacks={attacks}
          arena={framing}
          origin={origin}
          faces={faces}
          onLayout={onLayout}
        />
        <ambientLight intensity={1.1} />
        <directionalLight position={field.sun} intensity={2.4} color="#ffd9a8" />
        <Ground
          key={`ground-${field.id}`}
          arena={field}
          view={framing}
          lighting={lighting}
          reduced={reduced}
          fighting={!!view.combat}
          onShown={onShown}
        />
        {[enemy, own].map((side) =>
          view.players[side].board.map((id, slot) => {
            const isOwn = side === own,
              pos = positions(slot, isOwn);
            return id ? (
              <Card
                key={id}
                card={view.cards[id]}
                view={view}
                registry={registry}
                own={isOwn}
                highlight={
                  view.legal.energy.some((a) => a.cardId === id) ||
                  view.legal.activations.some((a) => a.cardId === id) ||
                  view.legal.attackers.includes(id)
                }
                selected={selected === id}
                attacking={attacks.includes(id)}
                blocking={blocks.some((b) => b.blocker === id)}
                targeted={targets.includes(id)}
                onSelect={onSelect}
                onInspect={onInspect}
                onHover={onHover}
                onDragStart={onDragStart}
                reduced={reduced}
                poses={poses}
                arena={framing}
                origin={origin}
                lighting={lighting}
                faces={faces}
                back={sleeves?.[view.cards[id].owner]}
                lane={lane === slot}
                pulse={effect?.cardId === id || effect?.target === id ? effect.kind : undefined}
              />
            ) : (
              <group
                key={`slot-${side}-${slot}`}
                position={pos}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isOwn) onSlot(slot);
                }}
              >
                <TouchArea />
                <EmptySlot
                  own={isOwn}
                  slot={slot}
                  lane={lane === slot}
                  lighting={lighting}
                  ready={
                    isOwn &&
                    (placementSlots?.includes(slot) ??
                      (!!selected &&
                        !!view.legal.playable
                          .find((p) => p.cardId === selected)
                          ?.slots.includes(slot)))
                  }
                  reduced={reduced}
                />
              </group>
            );
          }),
        )}
        <Warm back={sleeves?.[own]} />
        <Glows arena={framing} lighting={lighting} effects={effects} />
        <Air key={`air-${field.id}`} arena={field} lighting={lighting} reduced={reduced} />
      </Canvas>
    </div>
  );
}

type BoardProps = Parameters<typeof SceneBoard>[0];
function FlatSlot({
  props,
  side,
  slot,
  id,
}: {
  props: BoardProps;
  side: PlayerId;
  slot: number;
  id: string | null;
}) {
  const hold = useHoldToInspect(() => {
    if (id) props.onInspect(id);
  });
  const appearance = useCardAppearance(
    id ? props.registry.cards[props.view.cards[id].definitionId] : undefined,
  );
  return (
    <button
      data-player={side}
      data-slot={slot}
      className={`flat-slot ${id && props.registry.cards[props.view.cards[id].definitionId].legendary ? "legendary-slot" : ""} ${side === props.viewer ? "own-slot" : "enemy-slot"} ${id && props.attacks.includes(id) ? "attacking-slot" : ""} ${props.selected === id || (side === props.viewer && props.placementSlots?.includes(slot)) ? "active" : ""} ${id && props.view.cards[id].exhausted ? "exhausted-slot" : ""}`}
      onPointerDown={(e) => {
        hold.onPointerDown(e);
        if (id && side === props.viewer) props.onDragStart?.(id, e);
      }}
      onPointerMove={hold.onPointerMove}
      onPointerUp={hold.onPointerUp}
      onPointerCancel={hold.onPointerCancel}
      onPointerEnter={() => id && props.onHover(id)}
      onPointerLeave={() => {
        hold.onPointerCancel();
        props.onHover(null);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (id) props.onInspect(id);
      }}
      onClick={(e) => {
        if (hold.suppressClick()) return;
        if (id) {
          if (e.shiftKey) props.onInspect(id);
          else props.onSelect(id);
        } else if (side === props.viewer) props.onSlot(slot);
      }}
      aria-label={`${side === props.viewer ? "Your" : "Opponent"} ${positionName(slot)}${id ? `: ${props.registry.cards[props.view.cards[id].definitionId].name}` : ""}`}
    >
      {id ? (
        <CardArtwork
          art={props.registry.cards[props.view.cards[id].definitionId].art}
          animation={props.registry.cards[props.view.cards[id].definitionId].animation}
          playing
          reduced={props.reduced}
        />
      ) : (
        <span>◇</span>
      )}
      {id && appearance !== "original" && (
        <HolographicFoil
          finish={appearance}
          playing
          reduced={props.reduced}
          dimmed={props.view.cards[id].exhausted}
        />
      )}
    </button>
  );
}
function FlatBoard(props: BoardProps) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const rect = root.current!.getBoundingClientRect();
      props.onLayout(
        Array.from(root.current!.querySelectorAll<HTMLElement>("[data-slot]")).map((element) => {
          const box = element.getBoundingClientRect();
          return {
            player: element.dataset.player as PlayerId,
            slot: Number(element.dataset.slot),
            x: box.left - rect.left,
            y: box.top - rect.top,
            width: box.width,
            height: box.height,
            faceWidth: box.width,
            faceHeight: box.height,
            rest: "none",
          };
        }),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, [props.viewer, props.onLayout, props.attacks.join(",")]);
  return (
    <div ref={root} className="flat-board" aria-label="Battlefield in two-dimensional view">
      {([props.viewer === "p1" ? "p2" : "p1", props.viewer] as PlayerId[]).map((side) => (
        <div className="flat-row" key={side}>
          {props.view.players[side].board.map((id, slot) => (
            <FlatSlot key={slot} props={props} side={side} slot={slot} id={id} />
          ))}
        </div>
      ))}
    </div>
  );
}
class SceneBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
export function Board(props: BoardProps) {
  return (
    <SceneBoundary fallback={<FlatBoard {...props} />}>
      <SceneBoard {...props} />
    </SceneBoundary>
  );
}
