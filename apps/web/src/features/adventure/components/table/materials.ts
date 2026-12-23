import * as THREE from "three";
import { noiseTexture } from "@realms/renderer/arena/noise";
import { mapLength, mapWidth } from "../../lib/mapLayout";
import { flames } from "./models";

/** What every surface on the table shares: the time, the light around the player's figure, and the candles. */
export const makeLight = () => ({
  uTime: { value: 0 },
  uHere: { value: new THREE.Vector2() },
  uFlames: { value: flames.map(([x, y, z, size]) => new THREE.Vector4(x, y, z, size)) },
});
export type Light = ReturnType<typeof makeLight>;

const lightChunk = /* glsl */ `
  uniform float uTime;
  uniform vec2 uHere;
  uniform vec4 uFlames[${flames.length}];
  float flicker(float i) {
    return 0.86 + 0.09 * sin(uTime * 6.1 + i * 2.1) + 0.07 * sin(uTime * 13.7 + i * 5.3) * sin(uTime * 2.3 + i);
  }
  vec3 tableLight(vec3 at) {
    vec2 d = at.xz - uHere;
    vec3 light = vec3(0.2, 0.23, 0.29) + vec3(1.0, 0.82, 0.6) * 0.92 * exp(-dot(d, d) / 40.0);
    for (int i = 0; i < ${flames.length}; i++) {
      vec3 to = uFlames[i].xyz - at;
      light += vec3(1.0, 0.48, 0.18) * uFlames[i].w * 0.8 * flicker(float(i)) / (1.0 + dot(to, to) * 0.32);
    }
    return light;
  }
`;
/** Mist lies over what the journey has not come near; it drifts, and thins where the road is known. */
const mistChunk = /* glsl */ `
  uniform sampler2D tKnown, tNoise;
  float mist(vec2 at, float t) {
    vec2 uv = vec2(at.x / ${mapWidth.toFixed(1)} + 0.5, at.y / ${mapLength.toFixed(1)} + 0.5);
    vec2 warp = texture2D(tNoise, at * 0.018 + vec2(t * 0.004, 0.0)).rg - 0.5;
    float known = texture2D(tKnown, uv + warp * 0.12).r;
    float body = texture2D(tNoise, at * 0.03 + warp * 0.35 - vec2(t * 0.006, t * 0.0025)).r * 0.7
      + texture2D(tNoise, at * 0.075 - warp * 0.3 + vec2(t * 0.009, 0.0)).g * 0.3;
    return smoothstep(0.0, 0.75, (1.0 - known) * 1.25 - 0.42 + body * 0.62) * (1.0 - known * known);
  }
`;
const shared = (light: Light, more: Record<string, THREE.IUniform>) => ({
  ...light,
  tNoise: { value: noiseTexture() },
  ...more,
});

/** The table and the map on it. The map keeps its drawing but gives up its yellow. */
export const groundMaterial = (light: Light, more: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: shared(light, more),
    vertexShader: /* glsl */ `
      ${lightChunk}
      varying vec2 vUv, vAt;
      varying vec3 vLight;
      void main() {
        vUv = uv;
        vAt = position.xz;
        vLight = tableLight(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D tGround, tSheet, tMap;
      ${mistChunk}
      varying vec2 vUv, vAt;
      varying vec3 vLight;
      void main() {
        vec3 c = texture2D(tGround, vUv).rgb;
        float sheet = texture2D(tSheet, vUv).r;
        vec3 art = texture2D(tMap, vec2(vAt.x / ${mapWidth.toFixed(1)} + 0.5, 0.5 - vAt.y / ${mapLength.toFixed(1)})).rgb;
        float grey = dot(art, vec3(0.25, 0.65, 0.1));
        art = mix(art, vec3(grey) * vec3(1.06, 0.99, 0.88), 0.5);
        art = pow(art, vec3(1.16)) * 1.08;
        c = mix(c, c * art, sheet) * vLight;
        float fog = mist(vAt, uTime) * sheet;
        c = mix(c, vec3(0.04, 0.0425, 0.046) * (0.45 + 1.0 * texture2D(tNoise, vAt * 0.05 + uTime * 0.004).g), fog * 0.76);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        // A grain finer than the steps of a dark screen.
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5) - 0.5) / 160.0;
      }
    `,
  });

/** A thin layer above the pieces, so that the far ones stand in the mist and not on it. */
export const veilMaterial = (light: Light, more: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    uniforms: shared(light, more),
    vertexShader: /* glsl */ `
      varying vec2 vAt;
      void main() {
        vAt = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      ${mistChunk}
      varying vec2 vAt;
      void main() {
        vec2 edge = smoothstep(vec2(${(mapWidth / 2).toFixed(1)}, ${(mapLength / 2).toFixed(1)}), vec2(${(mapWidth / 2 - 2.5).toFixed(1)}, ${(mapLength / 2 - 2.5).toFixed(1)}), abs(vAt));
        float fog = mist(vAt * 1.02 + 0.3, uTime * 1.5 + 60.0) * edge.x * edge.y;
        gl_FragColor = vec4(vec3(0.07, 0.077, 0.086), fog * 0.3);
        #include <colorspace_fragment>
      }
    `,
  });

/** Carved pieces and the gear on the table: their own light is painted on; the table's light goes over it. */
export const pieceMaterial = (light: Light, more: Record<string, THREE.IUniform> = {}) =>
  new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      ...light,
      uTone: { value: new THREE.Vector3(1, 1, 1) },
      uRim: { value: 0 },
      ...more,
    },
    vertexShader: /* glsl */ `
      ${lightChunk}
      attribute vec4 aLight;
      uniform float uRim;
      varying vec3 vColor, vRim;
      void main() {
        vec4 at = modelMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vec3 eye = normalize(cameraPosition - at.xyz);
        vColor = pow(aLight.rgb, vec3(2.2)) * tableLight(at.xyz);
        vRim = vec3(1.0, 0.55, 0.2) * uRim * pow(1.0 - max(0.0, dot(n, eye)), 2.6);
        gl_Position = projectionMatrix * viewMatrix * at;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTone;
      varying vec3 vColor, vRim;
      void main() {
        gl_FragColor = vec4(vColor * uTone + vRim, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });

/** What lies flat under a piece: its shadow, the light around a place that can be chosen, the mark left on one that was. */
export const placeMaterial = (light: Light, shadows: THREE.Texture, cell: number, cells: number) =>
  new THREE.ShaderMaterial({
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: shared(light, {
      tShadows: { value: shadows },
      uCell: { value: new THREE.Vector2(cell, cells) },
      uShadow: { value: 1 },
      uGlow: { value: 0 },
      uMark: { value: 0 },
      uKind: { value: 0 },
    }),
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() {
        vP = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tShadows, tNoise;
      uniform vec2 uCell;
      uniform float uTime, uShadow, uGlow, uMark, uKind;
      varying vec2 vP;
      void main() {
        vec2 q = vec2(vP.x, -vP.y) / 6.0 + 0.5;
        float inside = step(max(abs(vP.x), abs(vP.y)), 2.95);
        float shade = texture2D(tShadows, vec2((uCell.x + clamp(q.x, 0.01, 0.99)) / uCell.y, q.y)).r * uShadow * inside * 0.92;
        float r = length(vP), angle = atan(vP.y, vP.x);
        float rough = texture2D(tNoise, vP * 0.16 + uCell.x * 0.37).r - 0.5;
        // an ember ring around what can be chosen
        float breath = 0.8 + 0.2 * sin(uTime * 2.1);
        float smoke = texture2D(tNoise, vec2(angle * 0.32 + uTime * 0.02, r * 0.3 - uTime * 0.05)).r;
        float ring = exp(-pow((r - 0.86 + rough * 0.05) / 0.045, 2.0)) * 0.7
          + exp(-pow((r - 0.8) / 0.34, 2.0)) * (0.1 + 0.42 * smoke * smoke);
        vec3 glow = vec3(1.0, 0.5, 0.15) * ring * uGlow * breath;
        // ink: a cross where blood was spilled, a ring where the road only passed
        float line = 1.0;
        if (uKind < 0.5) {
          vec2 d = abs(vec2(vP.x + vP.y, vP.x - vP.y)) * 0.7071;
          line = min(max(d.x - 0.07, d.y - 0.42), max(d.y - 0.07, d.x - 0.42));
        } else line = min(abs(r - 0.36) - 0.045, r - 0.11);
        float ink = smoothstep(0.03, -0.03, line + rough * 0.09) * uMark * (0.72 + rough * 0.5);
        vec3 c = vec3(0.115, 0.012, 0.007) * ink * (1.0 - shade) + glow;
        gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0 - (1.0 - shade) * (1.0 - ink));
      }
    `,
  });

/** Ink on the map: dashes for roads still to come, a line for the road travelled, embers for the ones open now. */
export const roadMaterial = (light: Light, more: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: shared(light, more),
    vertexShader: /* glsl */ `
      ${lightChunk}
      attribute vec4 aRoad; // how far along, how far aside, how long, what it is: 0 lost, 1 to come, 2 travelled, 3 open
      attribute float aId;
      uniform float uChosen;
      varying vec4 vRoad;
      varying vec2 vAt;
      varying vec3 vLight;
      varying float vChosen;
      void main() {
        vRoad = aRoad;
        vAt = position.xz;
        vChosen = 1.0 - step(0.5, abs(aId - uChosen));
        vLight = tableLight(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      ${mistChunk}
      varying vec4 vRoad;
      varying vec2 vAt;
      varying vec3 vLight;
      varying float vChosen;
      void main() {
        float along = vRoad.x, side = vRoad.y, rough = texture2D(tNoise, vAt * 0.21).r - 0.5;
        float ends = smoothstep(0.62, 0.9, along) * smoothstep(0.62, 0.9, vRoad.z - along);
        float open = step(2.5, vRoad.w), taken = step(1.5, vRoad.w) - open, lost = 1.0 - step(0.5, vRoad.w);
        float width = mix(0.045, 0.06, open) + rough * 0.03;
        float dash = abs(fract((along - uTime * 0.28 * open) / 0.46) - 0.5) * 0.46;
        float line = max(abs(side) - width, mix(dash - 0.13, -1.0, taken));
        float body = smoothstep(0.022, -0.012, line) * ends;
        if (open > 0.5) {
          float halo = exp(-pow(max(0.0, line) / 0.07, 2.0)) * ends;
          vec3 c = vec3(1.0, 0.53, 0.17) * (body + halo * 0.35) * mix(0.72, 1.35, vChosen);
          gl_FragColor = vec4(pow(min(c, 1.0), vec3(1.0 / 2.2)) * max(body, halo * 0.5), max(body, halo * 0.62));
          return;
        }
        float fog = mist(vAt, uTime);
        float a = body * mix(mix(0.62, 0.2, lost), 0.88, taken) * (0.85 + rough * 0.7) * (1.0 - fog * 0.55);
        vec3 c = mix(vec3(0.05, 0.028, 0.016), vec3(0.16, 0.014, 0.008), taken) * (0.4 + vLight * 0.6);
        gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)) * a, a);
      }
    `,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });

/** A candle's flame and the light it hangs in. */
export const flameMaterial = (light: Light) =>
  new THREE.ShaderMaterial({
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: shared(light, {}),
    vertexShader: /* glsl */ `
      attribute vec4 aFlame;
      varying vec2 vP;
      varying float vId;
      void main() {
        vP = position.xy;
        vId = aFlame.x * 3.1 + aFlame.z * 7.3;
        vec4 at = viewMatrix * vec4(aFlame.xyz, 1.0);
        vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, -0.5, 0.0)).xyz);
        at.xyz += (vec3(1.0, 0.0, 0.0) * position.x + up * position.y) * aFlame.w;
        gl_Position = projectionMatrix * at;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D tNoise;
      varying vec2 vP;
      varying float vId;
      void main() {
        float draft = texture2D(tNoise, vec2(vId * 0.13, uTime * 0.11)).r - 0.5;
        float quick = texture2D(tNoise, vec2(vId * 0.31 + vP.y * 0.12, uTime * 0.6 - vP.y * 0.2)).g - 0.5;
        float h = clamp((vP.y + 0.12) / (1.05 + draft * 0.35), 0.0, 1.0);
        float x = vP.x - (draft * 0.5 + quick * 0.24) * h * h;
        float width = 0.2 * pow(1.0 - h, 0.72) * smoothstep(0.0, 0.3, h) + 0.012 * (1.0 - h);
        float body = smoothstep(width, width * 0.25, abs(x)) * step(-0.12, vP.y) * step(h, 0.995);
        vec3 c = mix(vec3(1.0, 0.36, 0.05), vec3(1.0, 0.86, 0.52), smoothstep(0.1, 0.9, body));
        c = mix(vec3(0.16, 0.2, 0.55), c, smoothstep(0.02, 0.26, h));
        float glow = exp(-dot(vP - vec2(0.0, 0.3), vP - vec2(0.0, 0.3)) * 1.15) * (0.9 + quick * 0.5);
        glow *= smoothstep(2.2, 1.2, length(vP - vec2(0.0, 0.3)));
        gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)) * body * 0.96 + vec3(0.42, 0.17, 0.05) * glow * (1.0 - body), body * 0.9);
      }
    `,
  });
