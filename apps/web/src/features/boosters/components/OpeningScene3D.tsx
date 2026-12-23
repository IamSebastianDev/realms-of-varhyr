import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  packMaterials,
  PackLighting,
  packRenderer,
  SIZE,
  THIN,
  usePackArt,
  type CarouselPack,
} from "./BoosterPack3D";
import { packModel } from "../lib/packModel";
import { glowMap, LightFlare, rayMap, type LightBurst } from "./LightFlare";

/** Where a card comes to rest: its middle and width in the scene's own pixels, from the top left. */
export type Place = { x: number; y: number; width: number };

/** Seconds from the seal giving way until the last card has landed. */
const AFTER = 1.75,
  /** The strip comes off just before that. */
  TEARING = 0.55,
  RISE = 0.42,
  FLIGHT = 0.8,
  BETWEEN = 0.085;
/** The pack hangs a little above the middle, larger than on its shelf. */
const LIFT = 0.12,
  PACK = 1.18;
/** The light that seeps out of the pack tells what is inside. */
const LIGHT = { rare: "#a878ff", legendary: "#ffb547" };
/** Where the foil gives way, as a share of the pack's height, right below the crimped seal. */
const CUT = 0.915;
const CARD = { w: 1.16, h: (1.16 * 217) / 154, deep: 0.024 };
const FLAKES = 80,
  SPARKS = 150,
  BEAMS = 9;

const clamp = (k: number) => Math.min(1, Math.max(0, k)),
  smooth = (k: number) => k * k * (3 - 2 * k),
  easeOut = (k: number) => 1 - Math.pow(1 - k, 3);

type Foil = Record<"uReach" | "uTear" | "uOpen" | "uSwell" | "uHeat", { value: number }> & {
  uGlow: { value: THREE.Color };
  uCut: { value: number };
  uHalf: { value: THREE.Vector2 };
};

/** Lets a pack material tear along the seal: the strip above the line peels off from left to right, the mouth below it opens. */
function tearable(material: THREE.Material, foil: Foil, strip: boolean) {
  material.side = THREE.DoubleSide;
  material.transparent = false;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, foil);
    const head = /* glsl */ `
      uniform float uReach, uTear, uOpen, uSwell, uHeat, uCut;
      uniform vec3 uGlow;
      uniform vec2 uHalf;
      varying vec3 vPack;
      float cutAt(float x) {
        return uCut + 0.012 * sin(x * 31.0) + 0.008 * sin(x * 83.0 + 1.7) + 0.005 * sin(x * 197.0);
      }
    `;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute float side;\n${head}`)
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
        ${
          strip
            ? `float past = mix(-uHalf.x - 0.05, uHalf.x + 1.0, uTear) - position.x, turn = clamp(past / 0.15, 0.0, 3.1416);
        objectNormal = vec3(objectNormal.x * cos(turn) - objectNormal.z * sin(turn), objectNormal.y, objectNormal.z * cos(turn) + objectNormal.x * sin(turn));`
            : ""
        }`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vPack = position;
        vec2 out2 = position.xy / uHalf;
        ${
          strip
            ? `if (past > 0.0) {
          float over = max(0.0, past - 0.15 * 3.1416), front = position.x + past;
          transformed.x = front - 0.15 * sin(turn) + over;
          transformed.z += 0.15 * (1.0 - cos(turn)) + over * 0.12;
        }`
            : `transformed.z *= 1.0 + uSwell * (1.0 - out2.x * out2.x) * (1.0 - out2.y * out2.y);
        float lip = uOpen * smoothstep(0.15, 0.83, out2.y) * (1.0 - pow(abs(out2.x), 4.0));
        transformed.z += (side > 0.0 ? 0.19 : -0.1) * lip;
        transformed.x *= 1.0 - 0.05 * uOpen * smoothstep(0.3, 0.83, out2.y);`
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${head}`)
      .replace(
        "#include <map_fragment>",
        `if (vPack.y ${strip ? "<" : ">"} cutAt(vPack.x)) discard;
        #include <map_fragment>
        if (!gl_FrontFacing) diffuseColor.rgb = vec3(0.5, 0.46, 0.4);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float seam = abs(vPack.y - cutAt(vPack.x)), lit = smoothstep(uReach + 0.12, uReach - 0.12, abs(vPack.x) / uHalf.x);
        totalEmissiveRadiance += uGlow * uHeat * lit * (2.6 * exp(-seam * 70.0) + 0.5 * exp(-seam * 9.0));
        ${strip ? "" : "if (!gl_FrontFacing) totalEmissiveRadiance += uGlow * uHeat * uOpen * 0.9 * smoothstep(-0.4, 0.8, vPack.y / uHalf.y);"}`,
      );
  };
  material.customProgramCacheKey = () => (strip ? "pack-strip" : "pack-torn");
  return material;
}

/** A torn scrap of foil: four uneven corners, bent along the middle. */
function scrap() {
  const flat = new THREE.BufferGeometry();
  flat.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        [-0.045, -0.012, 0.012],
        [0.006, -0.034, 0],
        [0.012, 0.03, 0],
        [0.006, -0.034, 0],
        [0.05, 0.004, 0.016],
        [0.012, 0.03, 0],
      ].flat(),
      3,
    ),
  );
  flat.computeVertexNormals();
  return flat;
}

/** In the air a card takes the light of the scene; at rest it is the plain picture the flat card after it shows. */
function litCard(face: THREE.MeshPhysicalMaterial, rest: number) {
  face.color.setScalar(1 - rest);
  face.emissiveIntensity = 0.12 + 0.88 * rest;
  face.envMapIntensity = 0.45 * (1 - rest);
  face.clearcoat = 0.22 * (1 - rest);
  face.specularIntensity = 0.7 * (1 - rest);
}

type SceneProps = {
  pack: CarouselPack;
  tagline: string;
  /** Picture on the back of the cards. */
  sleeve: string;
  /** Seconds the pack strains before it bursts. */
  charge: number;
  light?: "rare" | "legendary";
  /** Where the cards will lie, first to last. */
  places: () => Place[];
  /** The first frame with the pack in it: what is heard and what shines around it runs from here. */
  began: () => void;
  /** The cards lie in their places. */
  done: () => void;
};

/** Follows mouse and finger over the whole window, since the canvas itself lets every touch through. */
function usePointer() {
  const at = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const move = (event: PointerEvent) => {
      at.current = {
        x: (event.clientX / window.innerWidth) * 2 - 1,
        y: 1 - (event.clientY / window.innerHeight) * 2,
      };
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
  return at;
}

function TornPack({
  pack,
  tagline,
  sleeve,
  charge: burst,
  light: inside,
  places,
  began,
  done,
}: SceneProps) {
  const { size, viewport, gl, scene, camera } = useThree(),
    pointer = usePointer();
  const art = usePackArt([pack], tagline)[0],
    glare = inside ? LIGHT[inside] : "#ffd9a0";
  const count = useMemo(() => places().length || 5, []); // eslint-disable-line react-hooks/exhaustive-deps
  const { geometry, half, cut } = useMemo(() => {
    const geometry = packModel(pack.variant.seal).clone();
    const { width, height, thin } = pack.variant;
    geometry.applyMatrix4(
      new THREE.Matrix4().makeScale(SIZE * width, SIZE * height, SIZE * THIN * thin),
    );
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    return {
      geometry,
      half: new THREE.Vector2((max.x - min.x) / 2, (max.y - min.y) / 2),
      cut: min.y + (max.y - min.y) * CUT,
    };
  }, [pack.variant]);
  const { foil, body, strip } = useMemo(() => {
    const foil: Foil = {
      uReach: { value: 0 },
      uTear: { value: 0 },
      uOpen: { value: 0 },
      uSwell: { value: 0 },
      uHeat: { value: 0 },
      uGlow: { value: new THREE.Color(glare) },
      uCut: { value: cut },
      uHalf: { value: half },
    };
    const made = (top: boolean) =>
      packMaterials(art, pack.variant.finish).map((material) => tearable(material, foil, top));
    return { foil, body: made(false), strip: made(true) };
  }, [art, pack.variant.finish, glare, cut, half]);
  const back = useMemo(() => {
    const map = new THREE.TextureLoader().load(sleeve);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    // The sleeve is a little taller than the card: cropped like the flat card's background.
    const share = 1.5 / (217 / 154);
    map.repeat.set(1, 1 / share);
    map.offset.set(0, (1 - 1 / share) / 2);
    const faces = Array.from(
        { length: count },
        () =>
          new THREE.MeshPhysicalMaterial({
            map,
            emissive: "#ffffff",
            emissiveMap: map,
            roughness: 0.6,
            clearcoat: 0.22,
            clearcoatRoughness: 0.5,
          }),
      ),
      edge = new THREE.MeshStandardMaterial({ color: "#cdb98f", roughness: 0.7 });
    return {
      faces,
      materials: faces.map((face) => [edge, edge, edge, edge, face, face]),
      geometry: new THREE.BoxGeometry(CARD.w, CARD.h, CARD.deep),
      dispose() {
        map.dispose();
        faces.forEach((face) => face.dispose());
        edge.dispose();
        this.geometry.dispose();
      },
    };
  }, [sleeve, count]);
  const air = useMemo(() => {
    const glow = glowMap(),
      ray = rayMap(),
      additive = {
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      } as const;
    const tone = new THREE.Color(glare).lerp(new THREE.Color("#fff2cf"), 0.35);
    const sparks = new THREE.BufferGeometry();
    sparks.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    // Everything leaves through the mouth: upwards, spreading, some of it straight at the viewer.
    const out = (speed: number, spread: number) =>
      new THREE.Vector3(
        (Math.random() - 0.5) * spread,
        0.55 + Math.random(),
        (Math.random() - 0.3) * 0.9,
      )
        .normalize()
        .multiplyScalar(speed * (0.35 + Math.random()));
    return {
      glow,
      ray,
      sparks,
      sparkWays: Array.from({ length: SPARKS }, () => ({
        way: out(3.6, 2.6),
        x: (Math.random() - 0.5) * 1.3,
      })),
      sparkMaterial: new THREE.PointsMaterial({ ...additive, map: glow, color: tone, size: 0.09 }),
      flash: new THREE.SpriteMaterial({ ...additive, map: glow, color: tone }),
      beamGeometry: new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
      beams: Array.from({ length: BEAMS }, (_, i) => ({
        lean: ((i + 0.5) / BEAMS - 0.5) * 1.5 + (Math.random() - 0.5) * 0.12,
        wide: 0.45 + Math.random() * 0.75,
        long: 3.2 + Math.random() * 2.4,
        pace: 0.6 + Math.random() * 1.6,
        material: new THREE.MeshBasicMaterial({ ...additive, map: ray, color: tone }),
      })),
      flakeGeometry: scrap(),
      flakeMaterial: new THREE.MeshStandardMaterial({
        metalness: 0.95,
        roughness: 0.24,
        side: THREE.DoubleSide,
        envMapIntensity: 1.5,
      }),
      flakes: Array.from({ length: FLAKES }, (_, i) => ({
        way: out(4.4, 3),
        x: (Math.random() - 0.5) * 1.4,
        axis: new THREE.Vector3().randomDirection(),
        spin: 5 + Math.random() * 14,
        size: 0.5 + Math.random(),
        color: new THREE.Color(i % 3 ? "#e9c87e" : pack.color),
      })),
    };
  }, [glare, pack.color]);
  useEffect(
    () => () => {
      geometry.dispose();
      [...body, ...strip].forEach((material) => material.dispose());
    },
    [geometry, body, strip],
  );
  useEffect(() => () => back.dispose(), [back]);
  useEffect(
    () => () => {
      for (const part of [
        air.glow,
        air.ray,
        air.sparks,
        air.sparkMaterial,
        air.flash,
        air.beamGeometry,
        air.flakeGeometry,
        air.flakeMaterial,
        ...air.beams.map((beam) => beam.material),
      ])
        part.dispose();
    },
    [air],
  );

  const root = useRef<THREE.Group>(null),
    seal = useRef<THREE.Mesh>(null),
    cards = useRef<(THREE.Mesh | null)[]>([]),
    flakes = useRef<THREE.InstancedMesh>(null),
    mouth = useRef<THREE.Group>(null),
    beams = useRef<(THREE.Mesh | null)[]>([]),
    flash = useRef<THREE.Sprite>(null),
    lamp = useRef<THREE.PointLight>(null);
  const clock = useRef({ start: -1, frames: 0, ready: false, finished: false }),
    goals = useRef<THREE.Vector4[] | null>(null),
    from = useRef<(THREE.Vector3 | null)[]>([]);
  const work = useMemo(
    () => ({
      at: new THREE.Vector3(),
      matrix: new THREE.Matrix4(),
      turn: new THREE.Quaternion(),
      size: new THREE.Vector3(),
    }),
    [],
  );
  useEffect(() => {
    air.flakes.forEach((flake, i) => flakes.current?.setColorAt(i, flake.color));
  }, [air]);

  // The graphics card gets everything ready beside the running page; nothing is drawn until then.
  useEffect(() => {
    const go = () => {
        clock.current.ready = true;
      },
      late = window.setTimeout(go, 1500);
    void gl.compileAsync(scene, camera).then(go, go);
    return () => window.clearTimeout(late);
  }, [gl, scene, camera, body, strip]);
  useFrame(() => {
    if (clock.current.ready) gl.render(scene, camera);
  }, 1);

  useFrame(({ clock: { elapsedTime: now } }) => {
    const g = root.current,
      c = clock.current;
    if (!g || !c.ready) return;
    // The first frames only bring the pictures over, so that nothing stalls once the pack moves.
    if (c.start < 0 && ++c.frames > 3) {
      c.start = now;
      began();
    }
    const t = c.start < 0 ? 0 : now - c.start,
      s = Math.max(0, t - burst),
      strain = clamp(t / burst),
      arrive = easeOut(clamp(t / 0.75));
    // The pack sinks in from above, strains against its seal, kicks back when it gives way and drops out of sight.
    const shake = strain * strain * 0.045 * (s > 0 ? Math.max(0, 1 - s * 6) : 1),
      kick = s > 0 ? Math.sin(Math.min(1, s / 0.34) * Math.PI) * 0.16 : 0,
      sink = smooth(clamp((s - 0.02) / 0.75)),
      fall = Math.max(0, s - 0.62);
    g.position.set(
      Math.sin(t * 61) * shake,
      LIFT + (1 - arrive) * 3.4 + Math.cos(t * 47) * shake - kick - sink * 1.25 - fall * fall * 7,
      0.1,
    );
    g.rotation.set(
      0.05 - pointer.current.y * 0.16 + strain * 0.1 + kick * 0.7 - fall * 0.9,
      (1 - arrive) * -2.4 +
        Math.sin(t * 1.15) * 0.24 * (1 - strain * 0.4) +
        pointer.current.x * 0.3,
      Math.sin(t * 53) * shake * 0.7 + fall * 0.35,
    );
    g.scale.setScalar(PACK * (0.9 + 0.1 * arrive) * (1 + strain * strain * 0.05));
    g.visible = s < 1.6;
    const tear = clamp((t - (burst - TEARING)) / (TEARING + 0.06)),
      pop = clamp((t - burst + 0.1) / 0.26);
    foil.uReach.value = smooth(clamp((t - 0.6) / Math.max(0.1, burst - TEARING - 0.6))) * 1.3;
    foil.uTear.value = Math.pow(tear, 1.5);
    foil.uOpen.value = pop * (1 + 0.35 * Math.sin(pop * Math.PI));
    foil.uSwell.value = strain * strain * 0.4 * (1 - pop * 0.7);
    foil.uHeat.value =
      s > 0 ? Math.max(0.25, 1.5 - s * 1.4) : strain * (0.75 + 0.25 * Math.sin(t * 23));
    // The torn strip whirls away over the viewer's shoulder.
    if (seal.current) {
      const off = Math.max(0, s - 0.03);
      seal.current.position.set(off * 3.6, off * 2.4 - off * off * 2.6, off * 2.2);
      seal.current.rotation.set(off * 3, off * -2.2, off * -4.4);
      seal.current.visible = off < 1.3;
    }
    g.updateMatrixWorld();

    // Five cards slide out of the mouth one after the other, sail through the air and come to rest.
    if (s > 0 && !goals.current)
      goals.current = places().map(
        ({ x, y, width }) =>
          new THREE.Vector4(
            (x / size.width - 0.5) * viewport.width,
            (0.5 - y / size.height) * viewport.height,
            0,
            ((width / size.width) * viewport.width) / CARD.w,
          ),
      );
    for (let i = 0; i < count; i++) {
      const mesh = cards.current[i];
      if (!mesh) continue;
      const late = s - 0.04 - i * BETWEEN,
        rise = clamp(late / RISE),
        goal = goals.current?.[i];
      // Inside the pack and on the way out they move with it.
      if (rise < 1 || !goal) {
        work.at.set(0, easeOut(rise) * 1.75, 0.045 - i * 0.03);
        mesh.position.copy(work.at).applyMatrix4(g.matrixWorld);
        mesh.quaternion.copy(g.quaternion);
        mesh.scale.copy(g.scale);
        mesh.visible = pop > 0 || c.start < 0;
        litCard(back.faces[i], 0);
        continue;
      }
      const start = (from.current[i] ??= mesh.position.clone()),
        way = clamp((late - RISE) / FLIGHT),
        k = smooth(way),
        side = Math.sign(goal.x - start.x) || 1,
        arc = Math.sin(Math.PI * way);
      mesh.position.set(
        THREE.MathUtils.lerp(start.x, goal.x, k),
        THREE.MathUtils.lerp(start.y, goal.y, k) + arc * 0.32,
        THREE.MathUtils.lerp(start.z, 0, k) + arc * 2.1,
      );
      mesh.rotation.set(arc * -0.42, k * Math.PI * 2 * side, arc * -0.2 * side);
      mesh.scale.setScalar(THREE.MathUtils.lerp(PACK, goal.w, k));
      litCard(back.faces[i], smooth(clamp((way - 0.45) / 0.55)));
    }

    // Light, foil and sparks from the mouth.
    if (mouth.current) {
      mouth.current.position.copy(g.localToWorld(work.at.set(0, cut, 0)));
      mouth.current.rotation.z = g.rotation.z;
    }
    const shine = s > 0 ? Math.exp(-s * 1.9) * (1 - clamp((s - 1.2) / 0.4)) : 0;
    air.beams.forEach((beam, i) => {
      const mesh = beams.current[i];
      if (!mesh) return;
      const grow = easeOut(clamp(s / 0.28));
      mesh.rotation.z = beam.lean + Math.sin(now * beam.pace) * 0.05;
      mesh.scale.set(beam.wide * (0.5 + grow), beam.long * grow + 0.001, 1);
      beam.material.opacity = shine * 0.55;
    });
    if (flash.current) {
      flash.current.scale.set(2.6 + s * 6, (s > 0 ? 2.4 : 0.8) + s * 5, 1);
      air.flash.opacity =
        s > 0 ? Math.max(0, 1 - s / 0.55) * 0.95 : strain * strain * (inside ? 0.5 : 0.28);
    }
    if (lamp.current)
      lamp.current.intensity = s > 0 ? 26 * Math.exp(-s * 1.6) : strain * strain * 8;
    const origin = mouth.current?.position ?? work.at;
    const travel = (1 - Math.exp(-1.7 * s)) / 1.7,
      points = air.sparks.attributes.position as THREE.BufferAttribute;
    if (s > 0 && s < AFTER + 0.3) {
      air.sparkWays.forEach(({ way, x }, i) =>
        points.setXYZ(
          i,
          x + way.x * travel,
          LIFT + cut + way.y * travel - s * s * 0.35,
          way.z * travel,
        ),
      );
      points.needsUpdate = true;
    }
    air.sparkMaterial.opacity = s > 0 ? Math.max(0, 1 - s / 1.7) : 0;
    if (flakes.current) {
      flakes.current.visible = s < AFTER;
      air.flakes.forEach((flake, i) => {
        work.at.set(
          flake.x + flake.way.x * travel,
          LIFT + cut + flake.way.y * travel - s * s * 0.95,
          flake.way.z * travel,
        );
        if (s === 0) work.at.copy(origin);
        work.turn.setFromAxisAngle(flake.axis, s * flake.spin);
        work.size.setScalar(s > 0 ? flake.size * (1 - clamp((s - 1) / 0.7)) : 0.0001);
        flakes.current!.setMatrixAt(i, work.matrix.compose(work.at, work.turn, work.size));
      });
      flakes.current.instanceMatrix.needsUpdate = true;
    }
    if (s > AFTER && !clock.current.finished) {
      clock.current.finished = true;
      done();
    }
  });

  return (
    <>
      <pointLight
        ref={lamp}
        position={[0.4, 0.4, 3]}
        intensity={0}
        color={glare}
        distance={8}
        decay={1.6}
      />
      <group ref={root}>
        <mesh geometry={geometry} material={body} />
        <mesh ref={seal} geometry={geometry} material={strip} />
      </group>
      {Array.from({ length: count }, (_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            cards.current[i] = el;
          }}
          geometry={back.geometry}
          material={back.materials[i]}
        />
      ))}
      <group ref={mouth}>
        {air.beams.map((beam, i) => (
          <mesh
            key={i}
            ref={(el) => {
              beams.current[i] = el;
            }}
            position={[beam.lean * -0.55, -0.05, -0.12]}
            geometry={air.beamGeometry}
            material={beam.material}
          />
        ))}
        <sprite ref={flash} position={[0, 0.15, -0.35]} material={air.flash} />
      </group>
      <points geometry={air.sparks} material={air.sparkMaterial} frustumCulled={false} />
      <instancedMesh
        ref={flakes}
        args={[air.flakeGeometry, air.flakeMaterial, FLAKES]}
        frustumCulled={false}
      />
    </>
  );
}

/** One picture behind the whole opening: the pack that tears, the cards that fly out of it and the light behind the ones that turn. */
export default function OpeningScene3D({
  showPack,
  flares,
  flareDone,
  ...scene
}: SceneProps & {
  /** The pack and its cards; once they lie on the table only the flares are left. */
  showPack: boolean;
  flares: LightBurst[];
  flareDone: (id: number) => void;
}) {
  return (
    <Canvas
      resize={{ offsetSize: true }}
      dpr={[1, 2]}
      camera={{ position: [0, 0, 10], fov: 30 }}
      gl={packRenderer}
      frameloop={showPack || flares.length ? "always" : "demand"}
    >
      <PackLighting color={scene.pack.color} />
      {showPack && <TornPack {...scene} />}
      {flares.map((flare) => (
        <LightFlare key={flare.id} burst={flare} onDone={flareDone} />
      ))}
    </Canvas>
  );
}
