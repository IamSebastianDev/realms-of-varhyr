/** Shared foil surface for DOM cards and the R3F battlefield. UV y=0 is the footer. */
export const holographicFragmentShader = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform vec2 uPointer;
uniform float uStrength;
uniform float uFinish;
/** 1 for a card held up close: it answers to the angle it is held at, with a band of light, facets and glitter. */
uniform float uHeld;

float speck(vec2 cell) {
  return fract(sin(dot(cell, vec2(41.3, 289.1))) * 43758.5453);
}
/** Triangular facets, each a mirror at its own angle: x = its seed, y = how near its rim is. */
vec2 facet(vec2 at) {
  vec2 cell = floor(at), local = fract(at);
  float upper = step(1.0, local.x + local.y);
  vec2 inner = mix(local, 1.0 - local, upper);
  float rim = min(min(inner.x, inner.y), 1.0 - inner.x - inner.y);
  return vec2(fract(sin(dot(cell, vec2(127.1, 311.7)) + upper * 74.7) * 43758.5453), rim);
}

void main() {
  vec2 tilt = uPointer - 0.5;
  float sweep = vUv.x * 0.72 + vUv.y * 0.48 + dot(vUv - 0.5, tilt) * 0.8;
  float phase = sweep * 8.0 - uTime * 0.32 + tilt.x * 2.0;
  vec3 spectrum = 0.58 + 0.42 * cos(phase + vec3(0.0, 2.094, 4.188));
  float sheen = pow(0.5 + 0.5 * sin(sweep * 12.0 - uTime * 0.42), 7.0);
  // Fine diffraction lines give the finish a foil texture rather than a flat tint.
  float etching = pow(0.5 + 0.5 * sin((vUv.x - vUv.y) * 520.0), 12.0);
  float edge = pow(abs(vUv.x - 0.5) * 2.0, 3.0);
  float footerMask = smoothstep(0.18, 0.42, vUv.y);
  float alpha = (0.045 + sheen * 0.22 + etching * 0.045 + edge * 0.055)
    * footerMask * uStrength;
  vec3 colour = mix(spectrum, vec3(1.0), sheen * 0.32);
  if (uFinish > 0.5 && uFinish < 1.5) {
    // Broad, low-saturation nacre. No modification of the illustration below the coating.
    float wave = sin(vUv.x * 5.0 + vUv.y * 3.0 + tilt.x * 3.0 - uTime * 0.18)
      + cos(vUv.y * 7.0 - vUv.x * 2.0 + tilt.y * 3.0 + uTime * 0.12);
    vec3 nacre = 0.82 + 0.18 * cos(wave * 1.7 + vec3(0.0, 1.8, 3.8));
    float lustre = pow(0.5 + 0.5 * cos(wave * 2.0 + sweep * 4.0), 3.0);
    colour = mix(nacre, vec3(1.0, 0.97, 0.90), lustre * 0.35);
    alpha = (0.025 + lustre * 0.25 + edge * 0.04) * footerMask * uStrength;
  } else if (uFinish > 1.5 && uFinish < 2.5) {
    // Two directions of hairline tooling in the foil, revealed by a travelling reflection.
    float grooves = pow(0.5 + 0.5 * sin((vUv.x * 0.7 + vUv.y) * 620.0), 18.0);
    float cross = pow(0.5 + 0.5 * sin((vUv.x - vUv.y * 0.6) * 440.0), 24.0);
    float reflection = pow(0.5 + 0.5 * sin(sweep * 9.0 - uTime * 0.35), 5.0);
    colour = mix(vec3(0.76, 0.83, 0.88), vec3(1.0, 0.89, 0.66), reflection);
    colour = mix(colour, spectrum, reflection * 0.14);
    alpha = (0.015 + grooves * (0.065 + reflection * 0.32) + cross * reflection * 0.14
      + reflection * 0.10 + edge * 0.04) * footerMask * uStrength;
  } else if (uFinish > 2.5) {
    // Staggered triangular facets; each reflects the same light at a different angle.
    vec2 grid = vec2(vUv.x * 4.5 - vUv.y * 3.2, vUv.y * 6.4);
    float seed = facet(grid).x;
    float facetPhase = seed * 6.283 + sweep * 3.5 + tilt.x * 4.0 - tilt.y * 3.0 - uTime * 0.3;
    colour = 0.55 + 0.45 * cos(facetPhase + vec3(0.0, 2.094, 4.188));
    float flash = pow(0.5 + 0.5 * cos(facetPhase + seed * 2.0), 10.0);
    colour = mix(colour, vec3(1.0), flash * 0.5);
    alpha = (0.035 + flash * 0.32 + sheen * 0.065) * footerMask * uStrength;
  }
  if (uHeld > 0.5) {
    // Where the light stands over the card: it runs across as the card leans.
    float along = (vUv.x - 0.5) * 0.86 + (vUv.y - 0.5) * 0.5 - tilt.x * 1.5 - tilt.y * 0.7;
    float band = exp(-along * along * 26.0), wide = exp(-along * along * 5.0);
    vec3 bow = 0.55 + 0.45 * cos(along * 15.0 + vec3(0.0, 2.094, 4.188));
    // Glitter: specks that flare only at their own angle.
    vec2 fine = vUv * vec2(150.0, 211.0), cell = floor(fine);
    float own = speck(cell), round = smoothstep(0.42, 0.1, length(fract(fine) - 0.5));
    float glint = pow(0.5 + 0.5 * cos(own * 44.0 + tilt.x * 17.0 + tilt.y * 13.0 + uTime * 0.5), 26.0)
      * step(0.62, speck(cell + 7.0)) * round;
    if (uFinish < 0.5) {
      // Muted, as on aged gold leaf.
      colour = mix(colour, mix(bow, vec3(1.0, 0.92, 0.76), 0.42), wide * 0.85);
      alpha += (band * 0.2 + wide * 0.1 + glint * (0.12 + wide * 0.6)) * footerMask;
    } else if (uFinish < 1.5) {
      vec3 shell = 0.84 + 0.16 * cos(along * 8.0 + vUv.y * 5.0 + vec3(0.0, 1.9, 3.9));
      colour = mix(colour, shell, 0.65);
      alpha += (wide * 0.24 + band * 0.14) * footerMask;
    } else if (uFinish < 2.5) {
      float hair = pow(0.5 + 0.5 * sin((vUv.x * 0.7 + vUv.y) * 470.0), 6.0);
      colour = mix(colour, mix(vec3(1.0, 0.9, 0.68), bow, 0.22), wide);
      alpha += (hair * wide * 0.36 + band * 0.2 + glint * wide * 0.3) * footerMask;
    } else {
      // Cut glass: large facets with bright rims, small ones inside them.
      vec2 at = vec2(vUv.x * 4.5 - vUv.y * 3.2, vUv.y * 6.4);
      vec2 large = facet(at), small = facet(at * 2.0 + 3.0);
      float turn = large.x * 6.283 + tilt.x * 9.0 - tilt.y * 7.0 + along * 3.0;
      float turnSmall = small.x * 6.283 - tilt.x * 11.0 + tilt.y * 6.0 + along * 4.0;
      float lit = pow(0.5 + 0.5 * cos(turn), 7.0), litSmall = pow(0.5 + 0.5 * cos(turnSmall), 12.0);
      float rim = smoothstep(0.035, 0.0, large.y) * 0.8 + smoothstep(0.045, 0.0, small.y) * 0.3;
      vec3 glass = 0.55 + 0.45 * cos(turn * 0.8 + along * 9.0 + vec3(0.0, 2.094, 4.188));
      colour = mix(glass, vec3(1.0), clamp(rim * 0.5 + litSmall * 0.4, 0.0, 0.8));
      alpha = (0.03 + lit * 0.24 + litSmall * 0.16 + rim * (0.05 + wide * 0.2) + band * 0.12) * footerMask;
    }
  }
  gl_FragColor = vec4(colour, alpha);
}
`;

export const holographicVertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
