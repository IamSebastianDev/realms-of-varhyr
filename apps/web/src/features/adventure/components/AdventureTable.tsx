import { Suspense, useEffect, useMemo, useRef, type RefObject } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { AdventureDef, NodeDef } from "@realms/adventure";
import { mapLength, mapWidth, nodePosition, roadAt, walk } from "../lib/mapLayout";
import { mapPicture, tableModels, tablePictures } from "../lib/adventureMedia";
import {
  far,
  flames,
  gearNames,
  left,
  ModelLoader,
  near,
  pieceNames,
  right,
  type Models,
} from "./table/models";
import {
  flameMaterial,
  groundMaterial,
  makeLight,
  pieceMaterial,
  placeMaterial,
  roadMaterial,
  veilMaterial,
  type Light,
} from "./table/materials";

/** Where a place stands in the journey: here, been there, next, later, or no longer on any road ahead. */
export type PlaceState = "current" | "visited" | "open" | "ahead" | "lost";
/** The figure on its way to the next place, since `start` on the clock of the page. */
export type Journey = { from: NodeDef; to: NodeDef; start: number };
type Props = {
  def: AdventureDef;
  states: Map<string, PlaceState>;
  highlighted: string | null;
  journey: Journey | null;
  target: RefObject<number>;
  wake: RefObject<() => void>;
  labels: RefObject<Map<string, HTMLButtonElement>>;
  reduced: boolean;
  active: boolean;
  ready: () => void;
  failed: () => void;
};
/** Warm the same loader cache used by the table while the game is loading. */
export function preloadAdventureTable(definitions: AdventureDef[]) {
  for (const def of definitions)
    useLoader.preload(THREE.TextureLoader, [...tablePictures, mapPicture(def)]);
  useLoader.preload(ModelLoader, tableModels);
}

/** One renderer for the entire table. HTML controls are projected from these exact world coordinates. */
export default function AdventureTable(props: Props) {
  return (
    <Canvas
      className="adv-canvas"
      style={{ position: "absolute", inset: 0 }}
      resize={{ offsetSize: true }}
      frameloop={props.active && !props.reduced ? "always" : "demand"}
      camera={{ position: [0, 24, 18], near: 1, far: 80, fov: 30 }}
      dpr={[1, 2]}
      flat
      fallback={null}
      gl={{ antialias: true, alpha: false }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x050403);
        gl.domElement.addEventListener("webglcontextlost", props.failed, { once: true });
      }}
    >
      <Suspense fallback={null}>
        <Tabletop {...props} />
      </Suspense>
    </Canvas>
  );
}

function useMade<T extends { dispose: () => void }>(make: () => T, uses: unknown[]) {
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- the caller names what it is made from
  const made = useMemo(make, uses);
  useEffect(() => () => made.dispose(), [made]);
  return made;
}

/** The loader keeps the pictures for as long as the game runs; they are set up once. */
function dressed(pictures: THREE.Texture[]) {
  const [ground, sheet, , map] = pictures;
  if (ground.anisotropy !== 8 || map.anisotropy !== 8) {
    ground.colorSpace = map.colorSpace = THREE.SRGBColorSpace;
    for (const texture of [ground, sheet, map]) {
      texture.anisotropy = 8;
      texture.needsUpdate = true;
    }
  }
  return pictures;
}

/** What the traveller knows of the land, drawn small: bright around the places they saw or can see from here. */
const KNOWN_W = 48,
  KNOWN_H = 72;
function drawKnown(def: AdventureDef, states: Props["states"], out: Float32Array) {
  const spots: [x: number, z: number, reach: number, full: number][] = [];
  const byId = new Map(def.nodes.map((node) => [node.id, node]));
  for (const node of def.nodes) {
    const state = states.get(node.id)!,
      [x, , z] = nodePosition(node);
    if (state === "current") spots.push([x, z, 5.2, 1]);
    else if (state === "visited") spots.push([x, z, 3.6, 0.95]);
    else if (state === "open") spots.push([x, z, 3.4, 1]);
    else spots.push([x, z, 1.5, state === "ahead" ? 0.42 : 0.2]);
    if (state === "current" || state === "visited")
      for (const id of node.next) {
        const to = byId.get(id),
          next = states.get(id);
        if (to && next !== "ahead" && next !== "lost")
          for (const t of [0.25, 0.5, 0.75]) spots.push([...roadAt(node, to, t), 2.6, 1]);
      }
  }
  for (let j = 0; j < KNOWN_H; j++)
    for (let i = 0; i < KNOWN_W; i++) {
      const x = ((i + 0.5) / KNOWN_W - 0.5) * mapWidth,
        z = ((j + 0.5) / KNOWN_H - 0.5) * mapLength;
      let best = 0;
      for (const [sx, sz, reach, full] of spots) {
        const d = Math.max(0, 1 - Math.hypot(x - sx, z - sz) / reach);
        best = Math.max(best, full * Math.min(1, d * 1.9));
      }
      out[j * KNOWN_W + i] = best;
    }
}

function Tabletop({
  def,
  target,
  wake,
  labels,
  states,
  highlighted,
  journey,
  reduced,
  active,
  ready,
}: Props) {
  const { camera, size, invalidate } = useThree();
  const loaded = useLoader(THREE.TextureLoader, [...tablePictures, mapPicture(def)]);
  const [ground, sheet, shadows, map] = useMemo(() => dressed(loaded), [loaded]);
  const models = useLoader(ModelLoader, tableModels) as Models;
  const light = useMemo(makeLight, []);
  const known = useMemo(() => {
    const goal = new Float32Array(KNOWN_W * KNOWN_H),
      now = new Float32Array(KNOWN_W * KNOWN_H),
      bytes = new Uint8Array(KNOWN_W * KNOWN_H),
      texture = new THREE.DataTexture(bytes, KNOWN_W, KNOWN_H, THREE.RedFormat);
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.unpackAlignment = 1;
    return { goal, now, bytes, texture, settled: false };
  }, []);
  useEffect(() => () => known.texture.dispose(), [known]);
  const uniforms = useMemo(() => ({ tKnown: { value: known.texture } }), [known]);
  const floor = useMade(
    () =>
      groundMaterial(light, {
        ...uniforms,
        tGround: { value: ground },
        tSheet: { value: sheet },
        tMap: { value: map },
      }),
    [light, uniforms, ground, sheet, map],
  );
  const veil = useMade(() => veilMaterial(light, uniforms), [light, uniforms]);
  const gear = useMade(() => pieceMaterial(light), [light]);
  // Light is worked out at the corners of these planes, so they need a few.
  const [floorPlane, veilPlane] = useMemo(() => {
    const plane = (x0: number, z0: number, x1: number, z1: number, step: number) => {
      const g = new THREE.PlaneGeometry(
        x1 - x0,
        z1 - z0,
        Math.round((x1 - x0) / step),
        Math.round((z1 - z0) / step),
      );
      return g.rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    };
    return [
      plane(left, far, right, near, 0.5),
      plane(-mapWidth / 2, -mapLength / 2, mapWidth / 2, mapLength / 2, 5),
    ];
  }, []);
  useEffect(
    () => () => {
      floorPlane.dispose();
      veilPlane.dispose();
    },
    [floorPlane, veilPlane],
  );

  const here = def.nodes.find((node) => states.get(node.id) === "current");
  const figure = useRef<THREE.Group>(null);
  const displayed = useRef(false);
  const revealFrame = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      if (revealFrame.current !== undefined) cancelAnimationFrame(revealFrame.current);
    },
    [],
  );
  const projected = useMemo(() => new THREE.Vector3(), []);
  const last = useRef({ z: Number.NaN, width: 0, height: 0 });
  useEffect(() => {
    drawKnown(def, states, known.goal);
    known.settled = false;
    last.current.z = Number.NaN;
    invalidate();
  }, [def, states, known, invalidate]);
  useEffect(() => {
    camera.position.z = target.current + 18;
    wake.current = invalidate;
    invalidate();
    return () => {
      wake.current = () => {};
    };
  }, [camera, invalidate, ready, target, wake]);
  useFrame(({ clock }, delta) => {
    const step = Math.min(delta, 0.1);
    if (active && !reduced) light.uTime.value = clock.elapsedTime + 20;
    // the player's figure, standing or walking
    if (figure.current && here) {
      let [x, , z] = nodePosition(here),
        y = 0,
        lean = 0;
      if (journey) {
        const { steps, ms } = walk(journey.from, journey.to),
          t = Math.min(1, Math.max(0, (performance.now() - journey.start) / ms)),
          stride = Math.floor(t * steps),
          part = t * steps - stride,
          // Each step is set down for a moment before the next.
          moved = (stride + THREE.MathUtils.smoothstep(part, 0, 0.82)) / steps;
        [x, z] = roadAt(journey.from, journey.to, Math.min(1, moved));
        y = t < 1 ? 0.34 * Math.sin(Math.PI * Math.min(1, part / 0.82)) : 0;
        lean = t < 1 ? 0.1 * Math.sin(2 * Math.PI * Math.min(1, part / 0.82)) : 0;
        invalidate();
      }
      figure.current.position.set(x, y, z);
      figure.current.rotation.x = -lean;
      light.uHere.value.set(x, z);
    }
    // the land it knows
    if (!known.settled) {
      let rest = 0;
      const ease = reduced ? 1 : 1 - Math.exp(-step * 1.9);
      for (let i = 0; i < known.now.length; i++) {
        const gap = known.goal[i] - known.now[i];
        known.now[i] += gap * ease;
        rest = Math.max(rest, Math.abs(gap));
        known.bytes[i] = Math.round(known.now[i] * 255);
      }
      known.texture.needsUpdate = true;
      known.settled = rest < 0.004;
      if (!known.settled) invalidate();
    }
    const z = reduced
      ? target.current
      : THREE.MathUtils.damp(camera.position.z - 18, target.current, journey ? 3 : 7, step);
    // Static camera = static DOM hit targets. Moving every label at animation
    // speed forces WebKit to repeatedly update compositing and hit testing.
    const previous = last.current;
    if (z !== previous.z || size.width !== previous.width || size.height !== previous.height) {
      camera.position.set(0, 24, z + 18);
      camera.lookAt(0, 0, z);
      const cam = camera as THREE.PerspectiveCamera;
      // Fit the same table area at every stage aspect ratio, with a fixed viewing angle.
      const visibleHeight = Math.max(10.5, (24.8 * size.height) / size.width) * 1.1;
      cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(visibleHeight / 60));
      cam.aspect = size.width / size.height;
      cam.updateProjectionMatrix();
      camera.updateMatrixWorld();
      for (const node of def.nodes) {
        const label = labels.current.get(node.id);
        if (!label) continue;
        const [xPos, , zPos] = nodePosition(node);
        projected.set(xPos, 0.45, zPos).project(camera);
        const x = (projected.x * 0.5 + 0.5) * size.width;
        const y = (-projected.y * 0.5 + 0.5) * size.height;
        label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
        label.style.visibility = y < -60 || y > size.height + 60 ? "hidden" : "visible";
      }
      last.current = { z, width: size.width, height: size.height };
    }
    if (!displayed.current) {
      displayed.current = true;
      // useFrame runs before rendering. Wait until the following browser frame before fading in.
      revealFrame.current = requestAnimationFrame(ready);
    }
    if (Math.abs(z - target.current) > 0.001) invalidate();
  });
  return (
    <>
      <mesh geometry={floorPlane} material={floor} raycast={() => {}} />
      <Roads def={def} states={states} light={light} uniforms={uniforms} chosen={highlighted} />
      {gearNames.map((name) => (
        <mesh key={name} geometry={models[name]} material={gear} raycast={() => {}} />
      ))}
      {def.nodes.map((node) => (
        <Place
          key={node.id}
          node={node}
          state={states.get(node.id)!}
          highlighted={highlighted === node.id}
          entered={journey?.to.id === node.id ? journey : null}
          light={light}
          models={models}
          shadows={shadows}
          reduced={reduced}
        />
      ))}
      <Figure group={figure} light={light} models={models} shadows={shadows} />
      <mesh
        geometry={veilPlane}
        material={veil}
        position={[0, 0.85, 0]}
        renderOrder={5}
        raycast={() => {}}
      />
      <Flames light={light} />
    </>
  );
}

const SPREAD = 5.96;
const patch = new THREE.PlaneGeometry(SPREAD, SPREAD).rotateX(-Math.PI / 2);

/** A carved piece on its place, and what lies under it. A place that was visited keeps only its mark. */
function Place({
  node,
  state,
  highlighted,
  entered,
  light,
  models,
  shadows,
  reduced,
}: {
  node: NodeDef;
  state: PlaceState;
  highlighted: boolean;
  entered: Journey | null;
  light: Light;
  models: Models;
  shadows: THREE.Texture;
  reduced: boolean;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const piece = useRef<THREE.Mesh>(null);
  const material = useMade(() => pieceMaterial(light), [light]);
  const under = useMade(
    () => placeMaterial(light, shadows, pieceNames.indexOf(node.type), pieceNames.length),
    [light, shadows, node.type],
  );
  const size = node.type === "final" ? 1.34 : node.type === "elite" ? 1.16 : 1.04;
  const here = state === "current" || state === "visited";
  const now = useRef<{ stand: number; tone: number; lift: number; glow: number } | null>(null);
  useEffect(() => invalidate(), [state, highlighted, entered, invalidate]);
  useEffect(() => {
    under.uniforms.uKind.value = node.type === "battle" || node.type === "elite" ? 0 : 1;
  }, [under, node.type]);
  useFrame((_, delta) => {
    const step = Math.min(delta, 0.1);
    // It is taken off the map just before the figure sets foot there.
    const taken =
      entered && performance.now() - entered.start > walk(entered.from, entered.to).ms - 330;
    const goal = {
      stand: here || taken ? 0 : 1,
      tone: state === "open" ? (highlighted ? 1.32 : 1.12) : state === "lost" ? 0.4 : 0.86,
      lift: highlighted && state === "open" && !entered ? 1 : 0,
      glow: state === "open" && !taken ? (highlighted ? 1 : 0.62) : 0,
    };
    const at = (now.current ??= { ...goal });
    let rest = 0;
    for (const key of ["stand", "tone", "lift", "glow"] as const) {
      const gap = goal[key] - at[key];
      at[key] =
        reduced || Math.abs(gap) < 0.002 ? goal[key] : at[key] + gap * (1 - Math.exp(-step * 11));
      rest += Math.abs(goal[key] - at[key]);
    }
    if (rest) invalidate();
    if (piece.current) {
      piece.current.visible = at.stand > 0.02;
      piece.current.scale.setScalar(size * (0.55 + 0.45 * at.stand));
      piece.current.position.y = 0.2 * at.lift + (1 - at.stand) * 0.9;
    }
    // A piece lifted off the map leaves quickly: it fades with its height.
    material.uniforms.uTone.value.setScalar(at.tone * (0.25 + 0.75 * at.stand));
    material.uniforms.uRim.value = at.glow * 0.8 * at.stand;
    under.uniforms.uShadow.value = at.stand * (1 - 0.3 * at.lift);
    under.uniforms.uGlow.value = at.glow;
    under.uniforms.uMark.value = here ? 1 - at.stand : 0;
  });
  const [x, y, z] = nodePosition(node);
  return (
    <group position={[x, 0, z]}>
      <mesh
        geometry={patch}
        material={under}
        position={[0, y, 0]}
        scale={[size, 1, size]}
        renderOrder={2}
        raycast={() => {}}
      />
      <mesh ref={piece} geometry={models[node.type]} material={material} raycast={() => {}} />
    </group>
  );
}

/** The player: an ivory lord, as in the old board games. */
function Figure({
  group,
  light,
  models,
  shadows,
}: {
  group: RefObject<THREE.Group | null>;
  light: Light;
  models: Models;
  shadows: THREE.Texture;
}) {
  const material = useMade(() => {
    const made = pieceMaterial(light);
    made.uniforms.uTone.value.setScalar(1.12);
    made.uniforms.uRim.value = 0.25;
    return made;
  }, [light]);
  const under = useMade(
    () => placeMaterial(light, shadows, pieceNames.indexOf("figure"), pieceNames.length),
    [light, shadows],
  );
  const shadow = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (!group.current || !shadow.current) return;
    const { x, y, z } = group.current.position;
    // Its shadow stays on the map, and falls further off as it is lifted.
    shadow.current.position.set(x + y * 0.75, 0.056, z + y * 0.6);
    under.uniforms.uShadow.value = 1 - y * 1.1;
  });
  return (
    <>
      <group ref={group}>
        <mesh geometry={models.figure} material={material} scale={1.12} raycast={() => {}} />
      </group>
      <mesh
        ref={shadow}
        geometry={patch}
        material={under}
        scale={[1.12, 1, 1.12]}
        renderOrder={3}
        raycast={() => {}}
      />
    </>
  );
}

const ROAD_STEPS = 48,
  ROAD_HALF = 0.24;
function Roads({
  def,
  states,
  light,
  uniforms,
  chosen,
}: {
  def: AdventureDef;
  states: Props["states"];
  light: Light;
  uniforms: Record<string, THREE.IUniform>;
  chosen: string | null;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const { geometry, ids } = useMemo(() => {
    const byId = new Map(def.nodes.map((node) => [node.id, node])),
      position: number[] = [],
      road: number[] = [],
      id: number[] = [],
      index: number[] = [],
      ids: string[] = [];
    const trodden = (state?: PlaceState) => state === "current" || state === "visited";
    for (const node of def.nodes)
      for (const next of node.next) {
        const to = byId.get(next);
        if (!to) continue;
        const from = states.get(node.id),
          then = states.get(next),
          kind =
            trodden(from) && trodden(then)
              ? 2
              : from === "current" && then === "open"
                ? 3
                : (from === "ahead" || from === "open") && then === "ahead"
                  ? 1
                  : 0,
          points = Array.from({ length: ROAD_STEPS + 1 }, (_, i) =>
            roadAt(node, to, i / ROAD_STEPS),
          ),
          start = position.length / 3;
        const along = [0];
        for (let i = 1; i < points.length; i++)
          along.push(
            along[i - 1] +
              Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]),
          );
        points.forEach(([x, z], i) => {
          const a = points[Math.max(0, i - 1)],
            b = points[Math.min(points.length - 1, i + 1)],
            long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
            nx = (-(b[1] - a[1]) / long) * ROAD_HALF,
            nz = ((b[0] - a[0]) / long) * ROAD_HALF;
          position.push(x + nx, 0.03, z + nz, x - nx, 0.03, z - nz);
          for (const side of [ROAD_HALF, -ROAD_HALF]) {
            road.push(along[i], side, along[along.length - 1], kind);
            id.push(ids.length);
          }
          const k = start + i * 2;
          if (i < ROAD_STEPS) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        });
        ids.push(kind === 3 ? next : "");
      }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("aRoad", new THREE.Float32BufferAttribute(road, 4));
    geometry.setAttribute("aId", new THREE.Float32BufferAttribute(id, 1));
    geometry.setIndex(index);
    return { geometry, ids };
  }, [def, states]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMade(
    () => roadMaterial(light, { ...uniforms, uChosen: { value: -1 } }),
    [light, uniforms],
  );
  useEffect(() => {
    material.uniforms.uChosen.value = chosen ? ids.indexOf(chosen) : -1;
    invalidate();
  }, [material, ids, chosen, invalidate]);
  return (
    <mesh
      geometry={geometry}
      material={material}
      renderOrder={1}
      frustumCulled={false}
      raycast={() => {}}
    />
  );
}

function Flames({ light }: { light: Light }) {
  const material = useMade(() => flameMaterial(light), [light]);
  const geometry = useMade(() => {
    const g = new THREE.InstancedBufferGeometry(),
      quad = new THREE.PlaneGeometry(4.4, 4.4).translate(0, 0.3, 0);
    g.index = quad.index;
    g.setAttribute("position", quad.attributes.position);
    g.setAttribute(
      "aFlame",
      new THREE.InstancedBufferAttribute(new Float32Array(flames.flat()), 4),
    );
    return g;
  }, []);
  return (
    <mesh
      geometry={geometry}
      material={material}
      frustumCulled={false}
      renderOrder={6}
      raycast={() => {}}
    />
  );
}
