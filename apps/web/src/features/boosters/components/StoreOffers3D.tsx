import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  PackLighting,
  packMaterials,
  packRenderer,
  SIZE,
  THIN,
  usePackArt,
  usePackModels,
  type Art,
  type CarouselPack,
} from "./BoosterPack3D";

type Placed = {
  at: [number, number, number];
  turn: [number, number, number];
  /** Something lies on it: hardly any light finds its way in there. */
  buried?: boolean;
};

/** From one offer to the next. */
const SPACING = 3.7,
  /** How high a pack lying on another one comes to rest. */
  LAYER = 0.196;

/** One booster stands alone. Of several, one leans in front and the rest lie piled up behind it, none quite straight. */
function arrange(count: number): Placed[] {
  if (count === 1) return [{ at: [0, 0, 0], turn: [0, 0, 0] }];
  let seed = 11;
  const loose = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2,
    pile = count - 1;
  return [
    { at: [0.72, 0, 0.75], turn: [-0.07, -0.16, -0.045] },
    ...Array.from({ length: pile }, (_, i): Placed => ({
      at: [-0.7 + loose() * 0.06, -1.06 + i * LAYER, -0.45 + loose() * 0.06],
      turn: [-Math.PI / 2, 0, Math.PI / 2 + 0.16 + loose() * 0.1],
      buried: i < pile - 1,
    })),
  ];
}

function Offer({
  pack,
  count,
  geometry,
  art,
  index,
  current,
  reduced,
  pick,
}: {
  pack: CarouselPack;
  count: number;
  geometry: THREE.BufferGeometry;
  art: Art;
  index: number;
  current: { value: number };
  reduced: boolean;
  pick: (index: number) => void;
}) {
  const group = useRef<THREE.Group>(null),
    gl = useThree((state) => state.gl),
    { variant } = pack;
  const [open, buried] = useMemo(
      () => [packMaterials(art, variant.finish), packMaterials(art, variant.finish)],
      [art, variant.finish],
    ),
    packs = useMemo(() => arrange(count), [count]);
  useEffect(() => {
    for (const material of [...open, ...buried]) material.transparent = false;
    return () => [...open, ...buried].forEach((material) => material.dispose());
  }, [open, buried]);
  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    const rel = index - current.value,
      near = Math.min(1, Math.abs(rel)),
      focus = 1 - near,
      t = state.clock.elapsedTime,
      { x, y } = state.pointer,
      /** A pile is heavier than a single booster. */
      light = count === 1 ? 1 : 0.4;
    g.position.set(
      rel * SPACING,
      focus * light * (reduced ? 0 : Math.sin(t * 1.1) * 0.05),
      -near * 0.9,
    );
    g.scale.setScalar((count === 1 ? 1 : 0.86) * (1 - near * 0.2));
    const sway = ((reduced ? 0.28 : Math.sin(t * 0.6) * 0.32) + x * 0.55) * light;
    g.rotation.y = THREE.MathUtils.damp(
      g.rotation.y,
      focus * sway - near * Math.sign(rel) * 0.35,
      5,
      delta,
    );
    g.rotation.x = THREE.MathUtils.damp(
      g.rotation.x,
      (count === 1 ? 0.06 : 0.34) - focus * y * 0.22 * light,
      5,
      delta,
    );
    // The offer that waits stands in the shade. It stays solid: packs that lie on each other must not shine through.
    const lit = 1 - near * 0.6;
    for (const [materials, share] of [
      [open, 1],
      [buried, 0.42],
    ] as const)
      for (const material of materials) {
        material.color.setScalar(lit * (0.35 + 0.65 * share));
        material.envMapIntensity = 0.8 * lit * share;
        material.clearcoat = 0.35 * lit * share;
      }
  });
  const side = () => Math.round(current.value) !== index;
  return (
    <group
      ref={group}
      onClick={(event) => {
        if (!side()) return;
        event.stopPropagation();
        pick(index);
      }}
      onPointerOver={() => {
        if (side()) gl.domElement.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        gl.domElement.style.cursor = "";
      }}
    >
      {packs.map(({ at, turn, buried: under }, i) => (
        <mesh
          key={i}
          geometry={geometry}
          material={under ? buried : open}
          position={at}
          rotation={turn}
          castShadow
          receiveShadow
          scale={[SIZE * variant.width, SIZE * variant.height, SIZE * THIN * variant.thin]}
        />
      ))}
    </group>
  );
}

function Offers({
  pack,
  counts,
  tagline,
  position,
  pick,
  reduced,
}: {
  pack: CarouselPack;
  counts: number[];
  tagline: string;
  position: number;
  pick: (index: number) => void;
  reduced: boolean;
}) {
  const art = usePackArt([pack], tagline)[0],
    geometry = usePackModels([pack.variant.seal]).get(pack.variant.seal)!,
    current = useRef({ value: position });
  useFrame((_, delta) => {
    current.current.value = THREE.MathUtils.damp(
      current.current.value,
      position,
      reduced ? 16 : 5,
      delta,
    );
  });
  return counts.map((count, index) => (
    <Offer
      key={count}
      pack={pack}
      count={count}
      geometry={geometry}
      art={art}
      index={index}
      current={current.current}
      reduced={reduced}
      pick={pick}
    />
  ));
}

/** The store's offers, made of the very packs that are opened later: the one at `position` in the middle, the others beside it. */
export default function StoreOffers3D(props: Parameters<typeof Offers>[0]) {
  return (
    <Canvas
      shadows
      resize={{ offsetSize: true }}
      dpr={[1, 2]}
      camera={{ position: [0, 0, 5.8], fov: 28 }}
      gl={packRenderer}
      style={{ touchAction: "pan-y" }}
    >
      <PackLighting color={props.pack.color} shadows />
      <Offers {...props} />
    </Canvas>
  );
}
