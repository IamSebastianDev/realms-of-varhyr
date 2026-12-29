import * as THREE from "three";

/** A card is one unit wide. Its corners are cut like those of a real one, and it is as thick as good pasteboard in a metal frame. */
export const RATIO = 720 / 512,
  CORNER = 0.036,
  THICK = 0.022;
/** Which side of the card a point belongs to. */
export const FRONT = 0,
  BACK = 1,
  SIDE = 2;

/** The solid card: a face, a back and the rim between them. `aPart` tells the shader which is which. */
export function cardGeometry() {
  const w = 0.5,
    h = RATIO / 2,
    steps = 7,
    outline: [x: number, y: number, nx: number, ny: number][] = [];
  for (const [cx, cy, from] of [
    [w - CORNER, h - CORNER, 0],
    [-w + CORNER, h - CORNER, 1],
    [-w + CORNER, -h + CORNER, 2],
    [w - CORNER, -h + CORNER, 3],
  ])
    for (let i = 0; i <= steps; i++) {
      const a = (from + i / steps) * (Math.PI / 2),
        nx = Math.cos(a),
        ny = Math.sin(a);
      outline.push([cx + nx * CORNER, cy + ny * CORNER, nx, ny]);
    }
  const position: number[] = [],
    normal: number[] = [],
    part: number[] = [],
    index: number[] = [],
    n = outline.length,
    add = (x: number, y: number, z: number, nx: number, ny: number, nz: number, p: number) => {
      position.push(x, y, z);
      normal.push(nx, ny, nz);
      part.push(p);
    };
  for (const [side, z] of [
    [FRONT, THICK / 2],
    [BACK, -THICK / 2],
  ]) {
    const start = position.length / 3,
      out = side === FRONT ? 1 : -1;
    add(0, 0, z, 0, 0, out, side);
    for (const [x, y] of outline) add(x, y, z, 0, 0, out, side);
    for (let i = 0; i < n; i++) {
      const a = start + 1 + i,
        b = start + 1 + ((i + 1) % n);
      if (side === FRONT) index.push(start, a, b);
      else index.push(start, b, a);
    }
  }
  const start = position.length / 3;
  for (const [x, y, nx, ny] of outline) {
    add(x, y, THICK / 2, nx, ny, 0, SIDE);
    add(x, y, -THICK / 2, nx, ny, 0, SIDE);
  }
  for (let i = 0; i < n; i++) {
    const a = start + i * 2,
      b = start + ((i + 1) % n) * 2;
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 1));
  geometry.setIndex(index);
  return geometry;
}
