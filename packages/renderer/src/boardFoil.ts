import { foilLight, hallLight } from "./card/foil";

/** The foil of a card lying on the battlefield: what its metal adds to the painting below, and nothing else. */
export const boardFoilVertexShader = /* glsl */ `
  varying vec2 vAt;
  varying vec3 vEye;
  void main() {
    vAt = uv;
    // Seen from the card itself, so a card that leans or lies elsewhere shows other colours.
    vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
export const boardFoilFragmentShader = /* glsl */ `
  varying vec2 vAt;
  varying vec3 vEye;
  uniform sampler2D tArt;
  uniform vec2 uLamp;
  /** The part of the picture the card shows. */
  uniform mat3 uCrop;
  uniform float uFinish, uEdge, uStrength, uFilm;
  ${hallLight}
  ${foilLight}
  /** The picture as light. A still one arrives that way, the frames of a film as they are written. */
  vec3 painted(vec2 at, float soft) {
    vec3 c = texture2D(tArt, (uCrop * vec3(at, 1.0)).xy, soft).rgb;
    return uFilm > 0.5 ? pow(c, vec3(2.2)) : c;
  }
  float shape(vec2 at) { return dot(painted(at, 2.4), vec3(0.3, 0.59, 0.11)); }
  void main() {
    // The board is looked at from the side; the foil is made to be looked at from above.
    vec3 eye = normalize(normalize(vEye) * vec3(1.0, 0.45, 1.0));
    vec3 paint = painted(vAt, 0.0);
    const vec2 o = vec2(0.011, 0.0078);
    vec2 steep = vec2(shape(vAt + vec2(o.x, 0.0)) - shape(vAt - vec2(o.x, 0.0)), shape(vAt + vec2(0.0, o.y)) - shape(vAt - vec2(0.0, o.y)));
    float grey = sqrt(shape(vAt));
    vec3 gate = normalize(vec3(-0.42 + uLamp.x, 0.66 + uLamp.y, 0.62)), fire = normalize(vec3(0.78 + uLamp.x * 0.5, -0.42, 0.46));
    vec3 shine = foilAt(vAt, vec3(0.0, 0.0, 1.0), vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), eye, gate, fire, clamp(steep * 1.3, -0.5, 0.5), grey);
    vec3 lit = paint + uStrength * shine * (paint * 0.95 + mix(0.02, 0.05, uEdge) + mix(0.2, 0.3, uEdge) * grey);
    lit = min(lit, 0.62) + 0.38 * (1.0 - exp(-max(lit - 0.62, 0.0) / 0.38));
    gl_FragColor = vec4(max(vec3(0.0), sRGBTransferOETF(vec4(lit, 1.0)).rgb - sRGBTransferOETF(vec4(paint, 1.0)).rgb), 1.0);
  }
`;
