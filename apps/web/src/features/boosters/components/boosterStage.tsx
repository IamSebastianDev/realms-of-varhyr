import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  PackLighting,
  packMaterials,
  packRenderer,
  usePackArt,
  usePackModels,
  type CarouselPack,
} from "./BoosterPack3D";
import { SceneBoundary } from "./packScene";

/**
 * The one canvas that the shelf and the store draw their boosters on. It is made once, while the game loads, and moves to
 * whichever screen is open: its light, foil and shaders are ready then, and the packs stand there from the first frame.
 */
type Showing = { scene: ReactNode; color: string; resting: boolean };
let showing: Showing | null = null,
  warm = false,
  failed = false;
const listeners = new Set<() => void>(),
  changed = () => listeners.forEach((listener) => listener()),
  subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };

const box = document.createElement("div");
box.className = "booster-stage";
/** Where the canvas waits, unseen but laid out, while no screen shows it. */
const wings = document.createElement("div");
wings.className = "booster-wings";
wings.ariaHidden = "true";

let ready: Promise<void> | null = null;
/** Builds the stage and has the graphics card prepare everything on it. */
export function prepareBoosterStage(packs: CarouselPack[], tagline: string): Promise<void> {
  ready ??= new Promise<void>((resolve) => {
    const settle = (ok: boolean) => {
      if (ok) warm = true;
      else failed = true;
      changed();
      resolve();
    };
    wings.appendChild(box);
    document.body.appendChild(wings);
    createRoot(box).render(
      <SceneBoundary fallback={null} onError={() => settle(false)}>
        <Stage packs={packs} tagline={tagline} done={() => settle(true)} />
      </SceneBoundary>,
    );
  });
  return ready;
}

function Stage({
  packs,
  tagline,
  done,
}: {
  packs: CarouselPack[];
  tagline: string;
  done: () => void;
}) {
  const now = useSyncExternalStore(subscribe, () => showing);
  return (
    <Canvas
      shadows
      frameloop={!now ? "never" : now.resting ? "demand" : "always"}
      resize={{ offsetSize: true }}
      dpr={[1, 2]}
      camera={{ position: [0, 0, 5.8], fov: 28 }}
      gl={packRenderer}
      style={{ touchAction: "pan-y" }}
    >
      <PackLighting color={now?.color ?? packs[0].color} shadows />
      <Warm packs={packs} tagline={tagline} done={done} />
      <Wake key={String(!now)} />
      {now?.scene}
    </Canvas>
  );
}
/** Draws again as soon as a screen has taken the canvas, and shows it once it is drawn in the size it has there. */
function Wake() {
  const invalidate = useThree((state) => state.invalidate),
    width = useThree((state) => state.size.width),
    drawn = useRef(0);
  useEffect(() => {
    drawn.current = 0;
    invalidate();
  }, [invalidate, width]);
  useFrame(() => {
    if (box.dataset.placed || box.offsetWidth !== width) return;
    if (++drawn.current > 1) box.dataset.placed = "true";
    else invalidate();
  });
  return null;
}
/** Keeps one of each kind of foil on the stage, unseen: as long as it is there, no shader has to be made again. */
function Warm({
  packs,
  tagline,
  done,
}: {
  packs: CarouselPack[];
  tagline: string;
  done: () => void;
}) {
  const { gl, scene, camera } = useThree(),
    art = usePackArt(packs, tagline),
    models = usePackModels(packs.map((pack) => pack.variant.seal));
  const foils = useMemo(
    () =>
      [false, true].map((transparent) => {
        const materials = packMaterials(art[0], packs[0].variant.finish);
        for (const material of materials) material.transparent = transparent;
        return materials;
      }),
    [art, packs],
  );
  const told = useRef(false);
  useEffect(() => {
    if (told.current) return;
    told.current = true;
    for (const { map, relief, metal } of art)
      for (const texture of [map, relief, metal]) gl.initTexture(texture);
    void gl.compileAsync(scene, camera).then(done, done);
  }, [gl, scene, camera, art, done]);
  const geometry = models.get(packs[0].variant.seal)!;
  return (
    <group visible={false}>
      {foils.map((materials, i) => (
        <mesh key={i} geometry={geometry} material={materials} />
      ))}
    </group>
  );
}

/** The place on a screen where the boosters stand. What is given as children is a three-dimensional scene. */
export function BoosterStage({
  color,
  resting = false,
  children,
}: {
  color: string;
  /** Something lies over the whole stage: it stands still and leaves the graphics card alone. */
  resting?: boolean;
  children: ReactNode;
}) {
  const place = useRef<HTMLDivElement>(null),
    state = useSyncExternalStore(subscribe, () => (failed ? "failed" : warm ? "warm" : "cold"));
  // The nearest SceneBoundary shows its flat pack then.
  if (state === "failed") throw new Error("The booster stage could not be built.");
  useLayoutEffect(() => {
    const here = place.current!;
    delete box.dataset.placed;
    here.appendChild(box);
    return () => {
      // The next screen may already have taken it.
      if (box.parentNode !== here) return;
      wings.appendChild(box);
      showing = null;
      const canvas = box.querySelector("canvas");
      if (canvas) canvas.style.cursor = "";
      changed();
    };
  }, []);
  useLayoutEffect(() => {
    showing = { scene: children, color, resting };
    changed();
  }, [children, color, resting]);
  return <div ref={place} className="booster-place" data-state={state} />;
}
