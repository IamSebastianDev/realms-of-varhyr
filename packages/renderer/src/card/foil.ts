/** Needs `uLamp`: how far the lamp has moved to the side and up. */
export const hallLight = /* glsl */ `
  /** The hall as a polished thing sees it: the gate up to the left, the fire down to the right, the dark roof between. */
  vec3 hall(vec3 r, float rough) {
    vec3 gate = normalize(vec3(-0.42 + uLamp.x, 0.66 + uLamp.y, 0.62)),
      fire = normalize(vec3(0.78 + uLamp.x * 0.5, -0.42, 0.46));
    float tight = mix(90.0, 5.0, rough), g = max(0.0, dot(r, gate)), f = max(0.0, dot(r, fire));
    vec3 light = mix(vec3(0.075, 0.07, 0.07), vec3(0.34, 0.33, 0.33), smoothstep(-0.7, 0.9, r.y));
    light += vec3(1.0, 0.93, 0.8) * (pow(g, tight) * mix(4.2, 0.9, rough) + pow(g, 5.0) * 0.5);
    light += vec3(1.0, 0.5, 0.2) * (pow(f, tight * 0.6) * mix(1.7, 0.4, rough) + pow(f, 4.0) * 0.16);
    // Beams under the roof give the metal something to mirror.
    light *= 0.86 + 0.26 * smoothstep(0.2, 0.8, 0.5 + 0.5 * sin(r.y * 9.0 + r.x * 3.0)) * (1.0 - rough);
    return light;
  }
`;

/**
 * What lies under the paint of a foiled card. The painting is printed on metal in see-through colours, so its bright places
 * let the metal shine through and its dark ones stay dark, and the metal is embossed along the painted shapes. Nothing here
 * moves by itself: only the card, the eye and the lamp do.
 *
 * Needs `uFinish` (order of `cardFinishes`), `uEdge` (1 on a legendary card) and `hall()`.
 */
export const foilLight = /* glsl */ `
  float grain(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float cloud(vec2 p) {
    vec2 c = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(grain(c), grain(c + vec2(1.0, 0.0)), f.x), mix(grain(c + vec2(0.0, 1.0)), grain(c + 1.0), f.x), f.y);
  }
  vec3 bump(vec3 x) { return max(vec3(0.0), 1.0 - x * x); }
  /** The colour of light of this wavelength, in thousandths of a millimetre; dark beyond what an eye sees. */
  vec3 spectral(float w) {
    vec3 c = bump((w - vec3(0.61, 0.54, 0.455)) / vec3(0.085, 0.08, 0.07));
    c.r += 0.3 * max(0.0, 1.0 - pow((w - 0.41) / 0.035, 2.0));
    return c;
  }
  /** Grooves \`pitch\` apart, running square to \`over\`: they send each colour its own way, and only along \`over\`. */
  vec3 grating(vec3 h, vec3 n, vec3 over, float pitch, float width) {
    vec3 g = normalize(over - n * dot(over, n));
    float s = abs(dot(h, g)) * pitch, off = dot(h, cross(n, g));
    vec3 c = spectral(s) + spectral(s * 0.5) * 0.85 + spectral(s / 3.0) * 0.6;
    return c * exp(-off * off * width);
  }

  /** The light the metal sends to the eye. \`slope\` is how steep the embossing is there, \`bright\` how light the paint. */
  vec3 foilAt(vec2 at, vec3 n, vec3 across, vec3 upward, vec3 eye, vec3 gate, vec3 fire, vec2 slope, float bright) {
    vec2 p = vec2(at.x, at.y * ${(720 / 512).toFixed(5)});
    vec3 bent = normalize(n - (across * slope.x + upward * slope.y)), one = gate + eye, two = fire + eye;
    vec3 light = vec3(0.0);
    if (uFinish < 0.5) {
      // Foil. On a legendary card the grooves run in rings around the head of the figure, so the light stands in rays.
      if (uEdge > 0.5) {
        vec2 from = p - vec2(0.5, 0.98);
        float round_ = atan(from.y, from.x), out_ = length(from), ray = 0.5 + 0.5 * sin(round_ * 30.0 + sin(round_ * 7.0) * 1.5);
        vec3 over = across * cos(round_) + upward * sin(round_), calm = normalize(mix(n, bent, 0.22));
        vec3 bow = grating(one, calm, over, 1.42 + ray * 0.16, 5.0) * 1.7 + grating(two, calm, over, 1.2, 7.0) * 0.8;
        light = mix(bow, dot(bow, vec3(0.33)) * vec3(1.6, 1.05, 0.44), 0.66) * mix(0.22, 1.75, ray * ray) * smoothstep(0.05, 0.34, out_);
        light += hall(reflect(-eye, bent), 0.5) * vec3(0.2, 0.15, 0.08);
      } else {
        float turn = 2.15 + (cloud(p * 2.3) - 0.5) * 1.7;
        vec3 over = across * cos(turn) + upward * sin(turn);
        vec3 calm = normalize(mix(n, bent, 0.5));
        light = grating(one, calm, over, 1.5, 3.4) * 0.82 + grating(two, calm, over, 1.25, 5.0) * 0.4;
        light = mix(light, vec3(dot(light, vec3(0.33))), 0.24) + hall(reflect(-eye, bent), 0.5) * 0.12;
      }
    } else if (uFinish < 1.5) {
      // Mother-of-pearl: thin layers, uneven like a shell, in which the light meets itself again.
      float layer = cloud(p * 2.2 + 3.0) * 0.6 + cloud(p * 5.0) * 0.25 + p.y * 0.35;
      vec3 silk = normalize(n - (across * slope.x + upward * slope.y) * 0.5 + (across * (cloud(p * 3.0) - 0.5) + upward * (cloud(p * 3.0 + 9.0) - 0.5)) * 0.3);
      float path = (0.62 + layer * 0.42) * max(0.2, dot(eye, silk) * 2.2 - 1.2);
      vec3 film = 0.5 + 0.5 * cos(12.566 * path / vec3(0.62, 0.54, 0.45));
      light = mix(vec3(0.95, 0.92, 0.88), film, 0.34) * (hall(reflect(-eye, silk), 0.62) * 0.85 + 0.12);
    } else if (uFinish < 2.5) {
      // Engraved like a copper plate: one set of strokes everywhere, a second across it where the picture is light.
      vec3 h1 = normalize(one), h2 = normalize(two);
      for (int i = 0; i < 2; i++) {
        vec2 from = p - (i == 0 ? vec2(-0.75, -0.55) : vec2(1.8, -0.35));
        float out_ = length(from) * 78.0, fine = 1.0 - smoothstep(0.28, 0.6, fwidth(out_));
        // The strokes swell in the light and thin out in the dark, as an engraver's do.
        float thick = mix(0.16, 0.6, i == 0 ? bright : smoothstep(0.3, 0.9, bright)), gap = abs(fract(out_) - 0.5) * 2.0;
        float cut = mix(thick, smoothstep(thick + 0.25, thick - 0.15, gap), fine);
        vec3 stroke = normalize(across * -from.y + upward * from.x);
        stroke = normalize(stroke - bent * dot(stroke, bent));
        float a = pow(max(0.0, 1.0 - pow(dot(h1, stroke), 2.0)), 30.0), b = pow(max(0.0, 1.0 - pow(dot(h2, stroke), 2.0)), 30.0);
        light += (vec3(1.0, 0.95, 0.85) * a * 1.5 + vec3(1.0, 0.68, 0.38) * b * 0.9) * mix(thick, cut, 0.72) * (i == 0 ? 1.0 : 0.7);
      }
      // The outlines are cut deepest: bright wires on the side that faces the lamp.
      light += vec3(0.95, 0.98, 1.0) * max(0.0, dot(bent, gate) - dot(n, gate)) * 3.2 + hall(reflect(-eye, bent), 0.4) * 0.1;
    } else {
      // Cut glass: each facet looks another way, and bends every colour a little differently.
      vec2 grid = vec2(p.x * 5.2 - p.y * 3.0, p.y * 5.6), cell = floor(grid), in_ = fract(grid);
      float upper = step(1.0, in_.x + in_.y);
      vec2 inner = mix(in_, 1.0 - in_, upper);
      float rim = min(min(inner.x, inner.y), 1.0 - inner.x - inner.y), id = upper * 74.7;
      vec2 lean = vec2(grain(cell + id), grain(cell + id + 5.3)) - 0.5;
      vec3 cut = normalize(n + (across * lean.x + upward * lean.y) * 0.85 - (across * slope.x + upward * slope.y) * 0.35);
      for (int i = 0; i < 3; i++) {
        vec3 side = normalize(cut + (across * lean.y - upward * lean.x) * (float(i) - 1.0) * 0.16);
        light[i] = hall(reflect(-eye, side), 0.22)[i];
      }
      light = light * 0.62 + grating(one, cut, across * lean.x + upward * (lean.y + 0.01), 1.7, 2.0) * 0.55;
      light *= 0.8 + 1.1 * smoothstep(0.05, 0.0, rim);
    }
    // Dust in the metal: each grain flares at its own angle only.
    vec2 fine = p * 95.0, seat = floor(fine), at_ = fract(fine) - 0.5;
    vec2 tip = vec2(grain(seat + 1.7), grain(seat + 8.1)) - 0.5;
    float flare = pow(max(0.0, dot(normalize(n + (across * tip.x + upward * tip.y) * 1.3), normalize(one))), 900.0);
    flare *= smoothstep(0.34, 0.02, length(at_)) * (1.0 - smoothstep(0.5, 1.1, fwidth(fine.x)));
    return light + flare * (uFinish > 0.5 && uFinish < 1.5 ? 1.2 : 5.0) * mix(vec3(1.0), vec3(1.0, 0.86, 0.6), uEdge);
  }

  /** Gold dust in the space between the painting and its frame, seen while somebody holds the card. */
  float motes(vec2 at, vec2 slide, float time) {
    float sum = 0.0;
    for (int i = 0; i < 3; i++) {
      float deep = float(i), size = 7.0 + deep * 4.0;
      vec2 p = (vec2(at.x, at.y * ${(720 / 512).toFixed(5)}) - slide * (0.05 - deep * 0.045)) * size;
      p.y -= time * (0.22 + deep * 0.05);
      p.x += sin(p.y * 0.9 + deep * 2.0) * 0.35;
      vec2 cell = floor(p), seat = 0.2 + 0.6 * vec2(grain(cell + deep * 17.0), grain(cell + 3.3 + deep * 17.0));
      float own = grain(cell + 11.0 + deep), blink = 0.5 + 0.5 * sin(time * (0.8 + own * 1.6) + own * 40.0);
      sum += step(0.84, own) * blink * exp(-dot(fract(p) - seat, fract(p) - seat) * mix(420.0, 190.0, deep / 2.0));
    }
    return sum;
  }
`;
