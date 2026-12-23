import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState, useRef } from "react";
import * as THREE from "three";
import {
  CAMERA_FORWARD,
  CAMERA_POSITION,
  CAMERA_UP,
  CARD_H,
  CARD_W,
  EXTENT,
  FOCAL,
  PICTURE,
  type ArenaView,
} from "./camera";
import { MAX_CARDS, MAX_LIGHTS, MAX_STRIKES, type ArenaLighting } from "./lighting";
import { noiseTexture } from "./noise";
import type { Arena } from "./scene";

const f = (n: number) => n.toFixed(5),
  v3 = (v: readonly number[]) => `vec3(${v.map(f).join(",")})`;
const vertexShader = /* glsl */ `
  varying vec2 vPixel;
  uniform vec2 uStage;
  void main() {
    vPixel = (position.xy * vec2(0.5, -0.5) + 0.5) * uStage;
    gl_Position = vec4(position.xy, 1.0, 1.0); // on the far plane, behind every card
  }
`;
const fragmentShader = /* glsl */ `
  precision highp float;
  varying vec2 vPixel;
  uniform sampler2D tGround, tRelief, tMasks, tNoise;
  uniform vec3 uView; // optical centre, scale
  uniform float uTime, uReveal, uFocus, uMist, uDim;
  uniform vec3 uSun, uDust;
  uniform vec2 uStage;
  uniform vec4 uCards[${MAX_CARDS}];
  uniform vec3 uTurns[${MAX_CARDS}];
  uniform vec4 uLights[${MAX_LIGHTS}];
  uniform vec3 uColors[${MAX_LIGHTS}];
  uniform vec4 uStrikes[${MAX_STRIKES}];

  const vec3 EYE = ${v3(CAMERA_POSITION)};

  vec4 tile(vec2 p) { return texture2D(tNoise, p); }
  /** Distance from a point on the ground to card i's outline. */
  float card(int i, vec2 p) {
    vec2 q = p - uCards[i].xy;
    q = vec2(uTurns[i].x * q.x + uTurns[i].y * q.y, -uTurns[i].y * q.x + uTurns[i].x * q.y) / uTurns[i].z;
    vec2 d = abs(q) - vec2(${f(CARD_W / 2)}, ${f(CARD_H / 2)});
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  }
  void main() {
    vec2 q = (vPixel - uView.xy) / uView.z;
    vec2 uv = vec2((q.x + ${f(EXTENT.left)}) / ${f(PICTURE.width)}, 1.0 - (q.y + ${f(EXTENT.up)}) / ${f(PICTURE.height)});
    vec4 relief = texture2D(tRelief, uv);
    vec4 masks = texture2D(tMasks, uv);
    float height = relief.b * 5.0 - 2.0;
    vec3 ray = ${v3(CAMERA_FORWARD)} * ${f(FOCAL)} + vec3(q.x, 0.0, 0.0) + ${v3(CAMERA_UP)} * -q.y;
    vec3 p = EYE + ray * ((height - EYE.y) / ray.y);
    vec3 n = vec3(relief.r * 2.0 - 1.0, 0.0, relief.g * 2.0 - 1.0);
    n.y = sqrt(max(0.0, 1.0 - dot(n.xz, n.xz)));

    // A light wind in the undergrowth.
    if (masks.g > 0.02) {
      float gust = 0.35 + smoothstep(0.42, 0.75, tile(p.xz * vec2(0.022, 0.05) + vec2(-uTime * 0.02, uTime * 0.004)).r);
      uv -= vec2(0.0008, 0.0002) * gust * (tile(p.xz * 0.21 + vec2(-uTime * 0.08, uTime * 0.02)).rg * 2.0 - 0.9) * masks.g;
    }
    vec3 base = texture2D(tGround, uv).rgb, color = base;
    // Shade drifts over the field: branches, clouds, smoke.
    float shade = smoothstep(0.36, 0.68, tile(p.xz * 0.026 + uTime * vec2(0.0024, 0.001)).g);
    color *= mix(vec3(1.06, 1.03, 0.98), vec3(0.76, 0.8, 0.86), shade);
    // Coals breathe.
    if (masks.r > 0.02) {
      float glow = 0.55 + 0.45 * tile(p.xz * 0.4 + vec2(uTime * 0.05, -uTime * 0.07)).r;
      color = mix(color, mix(vec3(0.6, 0.045, 0.004), vec3(1.0, 0.36, 0.04), glow), smoothstep(0.05, 0.6, masks.r));
    }

    // Shadows of the cards: a tight contact shadow, and the sun's, softer the higher the card is held.
    float lit = 1.0, near = 0.0;
    for (int i = 0; i < ${MAX_CARDS}; i++) {
      float a = uCards[i].w;
      if (a <= 0.0) continue;
      if (uCards[i].z < p.y - 0.12) continue;
      float rise = max(0.0, uCards[i].z - p.y), soft = 0.05 + rise * 0.3;
      lit *= 1.0 - 0.7 * a * (1.0 - smoothstep(-soft, soft, card(i, p.xz + uSun.xz / uSun.y * rise)));
      float d = max(0.0, card(i, p.xz));
      near = max(near, a * exp(-d * (12.0 / (1.0 + rise * 7.0))) / (1.0 + rise * 1.6));
    }
    color *= mix(vec3(0.18, 0.2, 0.23), vec3(1.0), lit) * (1.0 - 0.5 * near);

    // The field falls into shade around something greater than itself.
    vec3 full = color;
    color *= mix(vec3(1.0), vec3(0.3, 0.33, 0.39), uDim);

    // Light from cards that can act, from the fire and from spells, over the relief of the ground.
    vec3 glow = vec3(0.0);
    for (int i = 0; i < ${MAX_LIGHTS}; i++) {
      vec3 c = uColors[i];
      if (c.r + c.g + c.b <= 0.002) continue;
      vec3 l = uLights[i].xyz - p;
      float reach = uLights[i].w, d2 = dot(l, l);
      if (i < ${MAX_CARDS}) {
        // A slot's light comes from the whole rim of its card.
        float rim = max(0.0, card(i, p.xz));
        d2 = rim * rim + 0.02;
        l = vec3(uLights[i].x - p.x, 0.45, uLights[i].z - p.z);
      }
      float fall = 1.0 / (1.0 + d2 / (reach * reach) * 6.0);
      glow += c * fall * fall * (0.3 + 0.7 * max(0.0, dot(n, normalize(l))));
    }
    color += (full * 1.6 + 0.02) * glow;

    // A blow pushes a ring of dust outwards.
    for (int i = 0; i < ${MAX_STRIKES}; i++) {
      float age = uStrikes[i].z;
      if (age > 1.6) continue;
      float r = length((p.xz - uStrikes[i].xy) * vec2(1.0, 0.8));
      float front = 0.9 + 1.5 * (1.0 - exp(-age * 2.6)), k = (r - front) / (0.16 + 0.34 * age);
      float puff = exp(-k * k) * uStrikes[i].w * exp(-age * 2.6) * smoothstep(0.25, 0.75, tile(p.xz * 0.16 + age * 0.03).r);
      color = mix(color, uDust, clamp(puff * 0.55, 0.0, 0.6));
    }
    // Thin ground mist, only out at the edges.
    vec2 e = vPixel / uStage;
    float rim = length((e - vec2(0.5, 0.42)) * vec2(1.0, 0.85));
    float mist = tile(q * 0.0006 + vec2(-uTime * 0.0035, uTime * 0.001)).r * 0.65 + tile(q * 0.0015 - vec2(uTime * 0.006, 0.0)).g * 0.35;
    color = mix(color, vec3(0.05, 0.057, 0.058), smoothstep(0.45, 0.8, mist) * smoothstep(0.3, 0.55, rim) * uMist);

    // Quieten the edges, where the hand and the players sit; a fight draws the eye in further.
    color *= 1.0 - 0.36 * smoothstep(0.7, 1.05, e.y);
    color *= 1.0 - (0.42 + 0.2 * uFocus) * smoothstep(0.42 - 0.06 * uFocus, 0.78, rim);
    gl_FragColor = vec4(color, uReveal);
    #include <colorspace_fragment>
  }
`;

const loader = new THREE.TextureLoader();
async function loadArt(url: string, color: boolean, anisotropy = 1) {
  const map = await loader.loadAsync(url);
  map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  map.anisotropy = anisotropy;
  return map;
}

/** The rendered battlefield, relit every frame. It fills the canvas behind everything. */
export function Ground({
  arena,
  view,
  lighting,
  reduced,
  fighting,
  onShown,
}: {
  arena: Arena;
  view: ArenaView;
  lighting: ArenaLighting;
  reduced: boolean;
  fighting: boolean;
  /** The field has been drawn for the first time; what loads and compiles for it is over. */
  onShown?: () => void;
}) {
  const size = useThree((s) => s.size),
    gl = useThree((s) => s.gl);
  const [ready, setReady] = useState(false),
    drawn = useRef(0);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        depthWrite: false,
        transparent: true,
        toneMapped: false,
        uniforms: {
          tGround: { value: null },
          tRelief: { value: null },
          tMasks: { value: null },
          tNoise: { value: noiseTexture() },
          uTime: { value: 0 },
          uReveal: { value: 0 },
          uFocus: { value: 0 },
          uMist: { value: arena.mist },
          uDim: { value: 0 },
          uSun: { value: new THREE.Vector3(...arena.sun) },
          uDust: { value: new THREE.Vector3(...arena.dust) },
          uView: { value: new THREE.Vector3() },
          uStage: { value: new THREE.Vector2(1, 1) },
          uCards: { value: lighting.cards },
          uTurns: { value: lighting.turns },
          uLights: { value: lighting.lights },
          uColors: { value: lighting.colors },
          uStrikes: { value: lighting.strikes },
        },
      }),
    [lighting, arena],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    let alive = true;
    const maps: THREE.Texture[] = [];
    Promise.all([
      loadArt(arena.art.ground, true, gl.capabilities.getMaxAnisotropy()),
      loadArt(arena.art.relief, false),
      loadArt(arena.art.masks, false),
    ]).then(
      (loaded) => {
        maps.push(...loaded);
        if (!alive) return maps.forEach((map) => map.dispose());
        (["tGround", "tRelief", "tMasks"] as const).forEach(
          (name, i) => (material.uniforms[name].value = maps[i]),
        );
        setReady(true);
      },
      () => {
        /* The still picture behind the canvas stays visible. */
      },
    );
    return () => {
      alive = false;
      maps.forEach((map) => map.dispose());
    };
  }, [gl, material, arena]);
  useFrame(({ clock }, delta) => {
    const u = material.uniforms;
    lighting.tick(delta);
    u.uTime.value = reduced ? 12 : clock.elapsedTime;
    u.uReveal.value = reduced ? 1 : Math.min(1, u.uReveal.value + delta * 2.2);
    u.uDim.value = lighting.dim;
    u.uFocus.value = THREE.MathUtils.damp(u.uFocus.value, fighting ? 1 : 0, 2.5, delta);
    u.uView.value.set(view.x, view.y, view.scale);
    u.uStage.value.set(size.width, size.height);
    if (ready && ++drawn.current === 3) onShown?.();
  });
  if (!ready) return null;
  return (
    <mesh frustumCulled={false} renderOrder={-10} raycast={() => {}} material={material}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}
