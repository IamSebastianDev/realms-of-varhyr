import { foilLight, hallLight } from "./foil";
import { RATIO } from "./model";

export const cardVertexShader = /* glsl */ `
  attribute float aPart;
  varying vec2 vAt;
  varying vec3 vNormal, vAcross, vUpward, vEye;
  varying float vPart;
  void main() {
    vAt = vec2(position.x + 0.5, position.y / ${RATIO.toFixed(6)} + 0.5);
    vPart = aPart;
    vec4 at = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vAcross = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
    vUpward = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));
    vEye = -at.xyz;
    gl_Position = projectionMatrix * at;
  }
`;

/**
 * A card in the light of the hall. `tInk` is the print (premultiplied), `tRelief` says what it is made of: red is how high it
 * stands, green how much of it is metal, blue how polished it is. The painting lies a little behind the frame.
 */
export const cardFragmentShader = /* glsl */ `
  precision highp float;
  varying vec2 vAt;
  varying vec3 vNormal, vAcross, vUpward, vEye;
  varying float vPart;
  uniform sampler2D tArt, tFilm, tInk, tRelief, tBack;
  uniform vec2 uTexel, uLamp;
  uniform vec4 uCut;
  uniform float uShift, uHasBack, uFoiled, uFinish, uGrey, uLift, uStir, uEdge, uTime, uFilm;

  ${hallLight}
  ${foilLight}
  float raised(vec2 at) { return texture2D(tRelief, at).r; }
  vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
  /** The painting, or its film as far as that has faded in. */
  vec3 seen(vec2 at, float soft) {
    vec3 c = texture2D(tArt, at, soft).rgb;
    return uFilm > 0.0 ? mix(c, texture2D(tFilm, at * uCut.xy + uCut.zw, soft).rgb, uFilm) : c;
  }
  vec3 painted(vec2 at) { return seen(at, 0.0); }
  /** A soft look at the painting, for its large shapes. */
  float shape(vec2 at) { return dot(seen(at, 2.4), vec3(0.3, 0.59, 0.11)); }
  float bright(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }

  void main() {
    vec3 n = normalize(vNormal), eye = normalize(vEye);
    if (vPart > 1.5) {
      // The rim: layered board, or gilt on a legendary card.
      vec3 r = reflect(-eye, n), rim = mix(vec3(0.16, 0.125, 0.085), vec3(0.86, 0.6, 0.26), uEdge);
      gl_FragColor = vec4(pow(rim * hall(r, 0.4) * 1.5, vec3(1.0 / 2.2)), 1.0);
      return;
    }
    vec3 across = normalize(vAcross), upward = normalize(vUpward);
    if (vPart > 0.5) {
      vec3 back = mix(vec3(0.07, 0.05, 0.04), texture2D(tBack, vec2(1.0 - vAt.x, vAt.y)).rgb, uHasBack);
      vec3 lit = toLinear(back) * (0.72 + 0.5 * max(0.0, dot(n, normalize(vec3(-0.42, 0.66, 0.62)))));
      lit += hall(reflect(-eye, n), 0.45) * 0.045;
      gl_FragColor = vec4(pow(lit, vec3(1.0 / 2.2)), 1.0);
      return;
    }
    // How the eye looks at the card, in the card's own directions.
    vec3 look = vec3(dot(eye, across), dot(eye, upward), max(0.25, dot(eye, n)));
    vec2 slide = look.xy / look.z;
    // What stands high moves against what lies low.
    float high = raised(vAt) - 0.5;
    vec2 at = vAt + slide * vec2(1.0, ${(1 / RATIO).toFixed(5)}) * high * -0.012;
    vec4 relief = texture2D(tRelief, at), ink = texture2D(tInk, at);
    vec2 e = uTexel * 1.25;
    vec2 slope = vec2(raised(at - vec2(e.x, 0.0)) - raised(at + vec2(e.x, 0.0)), raised(at - vec2(0.0, e.y)) - raised(at + vec2(0.0, e.y)));

    // The painting behind its frame.
    vec2 q = (vAt - 0.5) * 0.945 + 0.5 - slide * vec2(1.0, ${(1 / RATIO).toFixed(5)}) * uShift;
    vec3 art = painted(q);
    float grey = bright(art);
    art = mix(art, vec3(grey) * 0.62, uGrey);
    art = art * 1.05;
    // The frame throws a shadow on it, away from the gate.
    vec2 d = vec2(0.5, ${(RATIO / 2).toFixed(5)}) - abs((vAt - 0.5) * vec2(1.0, ${RATIO.toFixed(5)}));
    float rim = min(d.x, d.y), thrown = min(vAt.x + slide.x * 0.02, (1.0 - vAt.y) * ${RATIO.toFixed(5)} + slide.y * 0.02);
    float shaded = mix(0.42, 1.0, smoothstep(0.018, 0.062, thrown)) * mix(0.7, 1.0, smoothstep(0.018, 0.05, rim));
    art *= shaded;

    vec3 base = toLinear(ink.rgb + art * (1.0 - ink.a));
    vec3 bent = normalize(n + (across * slope.x + upward * slope.y) * 1.9);
    vec3 r = reflect(-eye, bent), flat_ = reflect(-eye, n);
    vec3 gate = normalize(vec3(-0.42 + uLamp.x, 0.66 + uLamp.y, 0.62));
    float level = dot(normalize(vec3(0.0, 0.0, 1.0)), gate);
    // Paint and print: as bright as they were painted, a touch lighter where they face the gate, under a thin varnish.
    vec3 matte = base * (1.0 + (dot(bent, gate) - level) * 0.95);
    if (uFoiled > 0.5) {
      // Embossed along the painted shapes: light places stand higher than dark ones.
      const vec2 o = vec2(0.011, 0.0078);
      vec2 steep = vec2(shape(q + vec2(o.x, 0.0)) - shape(q - vec2(o.x, 0.0)), shape(q + vec2(0.0, o.y)) - shape(q - vec2(0.0, o.y)));
      vec3 fire = normalize(vec3(0.78 + uLamp.x * 0.5, -0.42, 0.46));
      vec3 shine = foilAt(vAt, n, across, upward, eye, gate, fire, clamp(steep * 1.3, -0.5, 0.5), shape(q));
      vec3 paint = toLinear(art);
      // Through the paint, and a little over it. Paint on metal is deeper than paint on board.
      matte *= mix(1.0, 0.8, uFoiled * (1.0 - ink.a));
      matte += (1.0 - ink.a) * uFoiled * uStir * shaded * (1.0 - 0.7 * uGrey) * shine * (paint * 0.95 + mix(0.02, 0.05, uEdge) + mix(0.2, 0.3, uEdge) * grey);
      // Bright places keep their drawing.
      matte = min(matte, 0.62) + 0.38 * (1.0 - exp(-max(matte - 0.62, 0.0) / 0.38));
    }
    if (uEdge * uLift > 0.01) matte += (1.0 - ink.a) * uLift * motes(vAt, slide, uTime) * vec3(1.0, 0.66, 0.26) * 0.9;
    float graze = pow(1.0 - max(0.0, dot(eye, bent)), 4.0);
    vec3 varnish = hall(flat_, 0.16) * (0.012 + 0.2 * graze) + hall(r, 0.3) * 0.02;
    vec3 metal = base * hall(r, 1.0 - relief.b) * 2.35 + base * 0.16;
    vec3 colour = mix(matte + varnish, metal, relief.g);
    // Deep places stay dark.
    colour *= 0.72 + 0.28 * smoothstep(0.2, 0.5, relief.r);
    gl_FragColor = vec4(pow(max(colour, 0.0), vec3(1.0 / 2.2)), 1.0);
    // A grain finer than the steps of a dark screen.
    gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5) - 0.5) / 200.0;
  }
`;

/** What the card throws on whatever lies below it. */
export const shadowVertexShader = /* glsl */ `
  varying vec2 vP;
  void main() {
    vP = position.xy;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;
export const shadowFragmentShader = /* glsl */ `
  precision highp float;
  varying vec2 vP;
  uniform float uLift, uTurn;
  float box(vec2 p, vec2 half_, float r) {
    vec2 d = abs(p) - half_ + r;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
  }
  void main() {
    vec2 half_ = vec2(0.5 * uTurn, ${(RATIO / 2).toFixed(5)}) * 0.985;
    float close = 1.0 - smoothstep(-0.012, 0.03, box(vP - vec2(0.004, -0.008), half_, 0.04)),
      soft = 0.05 + uLift * 0.07,
      wide = 1.0 - smoothstep(-soft, soft, box(vP - vec2(0.014, -0.03) * (1.0 + uLift), half_, 0.06));
    gl_FragColor = vec4(0.0, 0.0, 0.0, max(close * 0.62, wide * 0.66));
  }
`;
