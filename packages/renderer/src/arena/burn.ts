import * as THREE from "three";
import { noiseTexture } from "./noise";

/** What has become of a card's picture: how spent it looks, and how far it has burned away, and in what colour. */
export type Burn = {
  uSpent: THREE.IUniform<number>;
  uDull: THREE.IUniform<number>;
  uBurn: THREE.IUniform<number>;
  uGlow: THREE.IUniform<THREE.Color>;
  uSeed: THREE.IUniform<number>;
  tNoise: THREE.IUniform<THREE.Texture>;
};
export const makeBurn = (seed: number): Burn => ({
  uSpent: { value: 0 },
  uDull: { value: 1 },
  uBurn: { value: 0 },
  uGlow: { value: new THREE.Color("#ff7a26") },
  uSeed: { value: seed },
  tNoise: { value: noiseTexture() },
});
/**
 * Where the fire has got to, as a share of the card's height, for the text face that lies over the picture:
 * it cannot follow the ragged edge, so it fades just ahead of it.
 */
export const burnFront = (burn: number) => burn * 1.45 - 0.2;

/**
 * Lets a card's picture grow pale and cold while the card is spent, and burn away from its foot upwards when it falls:
 * charred before the edge, glowing at it, gone behind it.
 */
export const burnShader =
  (burn: Burn) =>
  (shader: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }) => {
    Object.assign(shader.uniforms, burn);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        /* glsl */ `uniform float uBurn, uSeed, uSpent, uDull;
        uniform vec3 uGlow;
        uniform sampler2D tNoise;
        void main() {`,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `#include <map_fragment>
        #ifdef USE_MAP
        if (uSpent > 0.0) {
          vec3 c = min(vec3(1.0), pow(diffuseColor.rgb, vec3(1.0 / 2.2)) * uDull);
          c = mix(vec3(dot(c, vec3(0.213, 0.715, 0.072))), c, 0.5);
          c = mix(c, vec3(0.051, 0.11, 0.173), 0.16);
          diffuseColor.rgb = mix(diffuseColor.rgb, pow(c, vec3(2.2)), uSpent);
        }
        if (uBurn > 0.0) {
          float high = 1.0 - vMapUv.y; // the rows of a picture run downwards
          vec2 q = vec2(vMapUv.x, high) * vec2(0.42, 0.58) + uSeed;
          float ragged = texture2D(tNoise, q).r * 0.6 + texture2D(tNoise, q * 3.1).g * 0.28 + texture2D(tNoise, q * 2.0).b * 0.12;
          float left = high * 0.62 + ragged * 0.85 - (uBurn * 1.62 - 0.12);
          if (left < 0.0) discard;
          diffuseColor.rgb *= smoothstep(0.02, 0.2, left);
          diffuseColor.rgb += (uGlow * 2.6 * smoothstep(0.045, 0.0, left) + uGlow * 0.55 * smoothstep(0.13, 0.02, left)) * smoothstep(0.0, 0.08, uBurn);
        }
        #endif`,
      );
  };
