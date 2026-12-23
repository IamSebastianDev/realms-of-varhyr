import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { FIRST_FIRE, MAX_STRIKES, type ArenaLighting } from "./lighting";
import { noiseTexture } from "./noise";
import type { Arena } from "./scene";

function useMaterial(make: () => THREE.ShaderMaterial) {
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- built once from constants
  const material = useMemo(make, []);
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

/* ── dust or snow in the air, and a few sparks off the fire ── */
const MOTES = 60,
  FLAKES = 220,
  SPARKS = 14;
const moteVertex = /* glsl */ `
  attribute vec4 aSeed;
  attribute vec4 aFrom; // where it starts, and how high it climbs; dust does not climb
  uniform float uTime, uScale, uSnow;
  varying float vAlpha, vHot;
  void main() {
    vHot = step(0.01, aFrom.w);
    float life = fract(uTime * mix(0.02 + 0.02 * aSeed.x, 0.16 + 0.12 * aSeed.x, vHot) + aSeed.y);
    float snow = uSnow * (1.0 - vHot);
    if (snow > 0.5) life = fract(uTime * (0.05 + 0.03 * aSeed.x) + aSeed.y);
    vec3 at = aFrom.xyz;
    at.y = mix(at.y, 3.4 * (1.0 - life), snow);
    at.y += aFrom.w * life + 0.12 * sin(uTime * 0.4 + aSeed.x * 30.0);
    at.x += mix(2.4, 0.9, vHot) * life * (0.4 + aSeed.w) + 0.12 * sin(uTime * 0.7 + aSeed.y * 40.0);
    at.z += 0.5 * (aSeed.w - 0.5) * life + 0.1 * cos(uTime * 0.6 + aSeed.x * 50.0);
    vAlpha = smoothstep(0.0, 0.2, life) * smoothstep(1.0, 0.5, life) * mix(mix(0.22, 0.75, snow), 0.8, vHot);
    vec4 view = viewMatrix * vec4(at, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = (1.8 + 2.2 * aSeed.z * aSeed.z) * mix(1.0, 1.35, snow) * uScale * 12.0 / -view.z;
  }
`;
const moteFragment = /* glsl */ `
  uniform float uSnow;
  varying float vAlpha, vHot;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(mix(mix(vec3(0.72, 0.62, 0.45), vec3(0.78, 0.84, 0.88), uSnow), vec3(1.0, 0.36, 0.07), vHot), smoothstep(1.0, 0.1, d) * vAlpha);
    #include <colorspace_fragment>
  }
`;
function Motes({ arena, reduced }: { arena: Arena; reduced: boolean }) {
  const dpr = useThree((s) => s.viewport.dpr);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry(),
      drifting = arena.snow ? FLAKES : MOTES,
      n = drifting + SPARKS,
      seeds = new Float32Array(n * 4),
      from = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      // A fixed low-discrepancy scatter: evenly spread.
      const [a, b, c, d] = [0.7548, 0.5698, 0.3247, 0.8191].map(
        (s, k) => ((i + 1) * s + k * 0.31) % 1,
      );
      seeds.set([a, b, c, d], i * 4);
      const fire = arena.fires[i % Math.max(1, arena.fires.length)];
      from.set(
        i < drifting || !fire
          ? [-11 + 20 * a, 0.3 + 1.6 * c, -4.5 + 9 * b, 0]
          : [fire[0], fire[1] + 0.25, fire[2], 0.7 + 0.8 * d],
        i * 4,
      );
    }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    g.setAttribute("aFrom", new THREE.BufferAttribute(from, 4));
    return g;
  }, [arena]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMaterial(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: moteVertex,
        fragmentShader: moteFragment,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          uTime: { value: 0 },
          uScale: { value: 1 },
          uSnow: { value: arena.snow ? 1 : 0 },
        },
      }),
  );
  useFrame(({ clock }) => {
    material.uniforms.uTime.value = reduced ? 0 : clock.elapsedTime + 40;
    material.uniforms.uScale.value = dpr;
  });
  if (reduced) return null;
  return (
    <points geometry={geometry} material={material} frustumCulled={false} raycast={() => {}} />
  );
}

/* ── what a landing card or a blow throws up: dust, sand or snow, and gold from a legend ── */
const GRAINS = 90;
const burstVertex = /* glsl */ `
  attribute vec4 aSeed;
  attribute float aStrike;
  uniform vec4 uStrikes[${MAX_STRIKES}];
  uniform float uGilt[${MAX_STRIKES}];
  uniform float uScale;
  varying float vAlpha, vGold, vGrit;
  void main() {
    int i = int(aStrike + 0.5);
    vec4 strike = uStrikes[i];
    float age = strike.z, power = strike.w;
    vGold = uGilt[i] * step(0.45, aSeed.w);
    vGrit = max(vGold, step(0.62, aSeed.z));
    float span = mix(0.75 + 0.5 * aSeed.y, 0.55 + 0.75 * aSeed.y, vGrit) * mix(1.0, 1.9, vGold);
    if (age > span || power <= 0.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      return;
    }
    float life = age / span, angle = 6.2831853 * aSeed.x;
    vec2 dir = vec2(cos(angle), sin(angle));
    // It comes out from under the whole edge of the card, not from its middle.
    float edge = min(0.8 / max(abs(dir.x), 0.001), 1.1 / max(abs(dir.y), 0.001));
    float push = (0.35 + 1.15 * aSeed.y) * power * mix(1.0, 1.5, vGrit);
    vec2 at = strike.xy + dir * (edge * 0.96 + push * (1.0 - exp(-age * 3.6)));
    float up = mix(0.25 + 0.3 * aSeed.w, 1.3 + 1.7 * aSeed.y, vGrit) * power * mix(1.0, 1.35, vGold);
    float y = max(0.03, 0.03 + up * age - mix(0.12, 2.6, vGrit) * mix(1.0, 0.55, vGold) * age * age);
    vAlpha = smoothstep(0.0, 0.06, age) * (1.0 - life) * min(1.0, power) * mix(0.34, 0.95, vGrit);
    vec4 view = viewMatrix * vec4(at.x, y, at.y, 1.0);
    gl_Position = projectionMatrix * view;
    float size = mix((0.3 + 0.42 * aSeed.w) * (0.55 + 1.5 * life), 0.035 + 0.035 * aSeed.w, vGrit);
    gl_PointSize = size * uScale / -view.z;
  }
`;
const burstFragment = /* glsl */ `
  uniform vec3 uDust;
  varying float vAlpha, vGold, vGrit;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = mix(pow(max(0.0, 1.0 - d), 1.6), smoothstep(1.0, 0.45, d), vGrit) * vAlpha;
    vec3 c = mix(mix(uDust * 1.5 + 0.02, uDust * 2.4 + 0.04, vGrit), vec3(1.0, 0.62, 0.16) * 1.4, vGold);
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - 0.8 * vGold));
  }
`;
function Bursts({ arena, lighting }: { arena: Arena; lighting: ArenaLighting }) {
  const dpr = useThree((s) => s.viewport.dpr),
    height = useThree((s) => s.size.height),
    camera = useThree((s) => s.camera);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry(),
      n = GRAINS * MAX_STRIKES,
      seeds = new Float32Array(n * 4),
      strikes = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      seeds.set(
        [0.7548, 0.5698, 0.3247, 0.8191].map((s, k) => ((i + 1) * s + k * 0.31) % 1),
        i * 4,
      );
      strikes[i] = i % MAX_STRIKES;
    }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    g.setAttribute("aStrike", new THREE.BufferAttribute(strikes, 1));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMaterial(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: burstVertex,
        fragmentShader: burstFragment,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          uStrikes: { value: lighting.strikes },
          uGilt: { value: lighting.gilt },
          uScale: { value: 1 },
          uDust: { value: new THREE.Vector3(...arena.dust) },
        },
      }),
  );
  useFrame(() => {
    // Sizes are given in world units: half the picture's height times the lens.
    material.uniforms.uScale.value = (height * dpr * camera.projectionMatrix.elements[5]) / 2;
  });
  return (
    <points
      geometry={geometry}
      material={material}
      frustumCulled={false}
      raycast={() => {}}
      renderOrder={4}
    />
  );
}

/* ── flames and smoke ── */
const plumeVertex = /* glsl */ `
  uniform vec3 uSize; // width, height, lean
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // Upright towards the eye: it leans with the view, so it reads from above.
    vec4 at = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, -0.75, 0.0)).xyz);
    float h = position.y + 0.5;
    at.xyz += vec3(1.0, 0.0, 0.0) * (position.x * uSize.x + uSize.z * h * h) + up * (h - 0.14) * uSize.y;
    gl_Position = projectionMatrix * at;
  }
`;
const flameFragment = /* glsl */ `
  uniform sampler2D tNoise;
  uniform float uTime, uPhase;
  varying vec2 vUv;
  void main() {
    vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
    float t = uTime * 0.5 + uPhase;
    float slow = texture2D(tNoise, vec2(p.x * 0.09 + uPhase, p.y * 0.11 - t * 0.42)).r;
    float fast = texture2D(tNoise, vec2(p.x * 0.2 - uPhase, p.y * 0.2 - t * 0.85)).g;
    float turb = slow * 0.62 + fast * 0.38;
    p.x += (turb - 0.5) * 1.15 * p.y + 0.12 * sin(t * 5.0 + p.y * 4.0) * p.y;
    float width = 0.74 * pow(max(0.0, 1.0 - p.y), 0.62) * smoothstep(-0.03, 0.2, p.y);
    float body = 1.0 - smoothstep(width * 0.12, width, abs(p.x));
    float heat = body * (1.22 - p.y * 0.95) * smoothstep(0.26, 0.66, turb + 0.42 - p.y * 0.52);
    // tongues break away near the top
    heat *= mix(1.0, smoothstep(0.34, 0.6, fast), smoothstep(0.3, 0.9, p.y));
    vec3 c = mix(vec3(0.55, 0.03, 0.002), vec3(1.0, 0.2, 0.012), smoothstep(0.06, 0.4, heat));
    c = mix(c, vec3(1.0, 0.52, 0.08), smoothstep(0.38, 0.72, heat));
    c = mix(c, vec3(1.0, 0.86, 0.46), smoothstep(0.75, 1.12, heat));
    float a = smoothstep(0.03, 0.45, heat) * 0.94;
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.8); // covers what is behind it and still adds light
  }
`;
const smokeFragment = /* glsl */ `
  uniform sampler2D tNoise;
  uniform float uTime, uPhase;
  varying vec2 vUv;
  void main() {
    vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
    float t = uTime * 0.05;
    vec2 q = vec2(p.x * 0.16, p.y * 0.2 - t);
    vec2 warp = texture2D(tNoise, q * 0.6 + 0.2).rg - 0.5;
    float n = texture2D(tNoise, q + warp * 0.24).r * 0.65 + texture2D(tNoise, q * 2.3 + warp * 0.3 - vec2(0.0, t)).g * 0.35;
    p.x += warp.x * 1.3 * p.y;
    float width = 0.2 + 0.72 * p.y;
    float a = smoothstep(0.34, 0.72, n) * (1.0 - smoothstep(width * 0.3, width, abs(p.x)));
    a *= smoothstep(0.0, 0.22, p.y) * (1.0 - smoothstep(0.42, 1.0, p.y));
    vec3 c = mix(vec3(0.14, 0.05, 0.02), vec3(0.05, 0.05, 0.05), smoothstep(0.05, 0.4, p.y)) + vec3(0.1, 0.075, 0.055) * n * (0.5 - 0.5 * p.x);
    gl_FragColor = vec4(c, a * 0.3);
    #include <colorspace_fragment>
  }
`;
function Plume({
  at,
  size,
  smoke = false,
  reduced,
}: {
  at: readonly [number, number, number];
  size: [width: number, height: number, lean: number];
  smoke?: boolean;
  reduced: boolean;
}) {
  const material = useMaterial(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: plumeVertex,
        fragmentShader: smoke ? smokeFragment : flameFragment,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: smoke ? THREE.NormalBlending : THREE.CustomBlending,
        blendSrc: smoke ? THREE.SrcAlphaFactor : THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          tNoise: { value: noiseTexture() },
          uTime: { value: 0 },
          uPhase: { value: Math.abs(at[0] * 7.3 + at[2] * 3.1) },
          uSize: { value: new THREE.Vector3(...size) },
        },
      }),
  );
  useFrame(({ clock }) => {
    material.uniforms.uTime.value = reduced ? 1 : clock.elapsedTime;
  });
  return (
    <mesh
      position={[...at]}
      material={material}
      raycast={() => {}}
      frustumCulled={false}
      renderOrder={smoke ? 2 : 3}
    >
      <planeGeometry args={[1, 1, 1, 10]} />
    </mesh>
  );
}

/** The little that moves above the ground: one fire with its light and smoke, and dust or snow in the air. */
export function Air({
  arena,
  lighting,
  reduced,
}: {
  arena: Arena;
  lighting: ArenaLighting;
  reduced: boolean;
}) {
  const { fires } = arena;
  useFrame(({ clock }) => {
    const t = reduced ? 0 : clock.elapsedTime;
    fires.forEach(([x, y, z, size], i) => {
      const flicker = 0.62 + 0.22 * Math.sin(t * 7 + i * 2.1) + 0.16 * Math.sin(t * 17.3 + i * 5.3);
      lighting.lights[FIRST_FIRE + i].set(x, y + 0.45 * size, z, 2.6 * size);
      lighting.colors[FIRST_FIRE + i].setRGB(1, 0.42, 0.13).multiplyScalar(0.55 * flicker);
    });
  });
  return (
    <>
      {fires.map(([x, y, z, size], i) => (
        <group key={i}>
          <Plume
            at={[x, y + 0.3, z]}
            size={[size * 1.1, size * 2.1, 0.5]}
            smoke
            reduced={reduced}
          />
          <Plume at={[x, y, z]} size={[size * 0.72, size * 0.95, 0.06]} reduced={reduced} />
        </group>
      ))}
      <Motes arena={arena} reduced={reduced} />
      {!reduced && <Bursts arena={arena} lighting={lighting} />}
    </>
  );
}
