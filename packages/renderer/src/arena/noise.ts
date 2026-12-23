import * as THREE from "three";

const SIZE = 256;
/** Every moving surface reads the same tile: two cloudy noises in red and green, a fine one in blue, cells in alpha. */
function build() {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const layer = (cells: number, octaves: number) => {
    const out = new Float32Array(SIZE * SIZE);
    for (let o = 0, n = cells, amp = 1; o < octaves; o++, n *= 2, amp *= 0.5) {
      const grid = Float32Array.from({ length: n * n }, random);
      for (let y = 0; y < SIZE; y++) {
        const v = (y / SIZE) * n,
          j = Math.floor(v),
          fy = (v - j) ** 2 * (3 - 2 * (v - j)),
          a = j * n,
          b = ((j + 1) % n) * n;
        for (let x = 0; x < SIZE; x++) {
          const u = (x / SIZE) * n,
            i = Math.floor(u),
            k = (i + 1) % n,
            fx = (u - i) ** 2 * (3 - 2 * (u - i)),
            top = grid[a + i] + (grid[a + k] - grid[a + i]) * fx,
            low = grid[b + i] + (grid[b + k] - grid[b + i]) * fx;
          out[y * SIZE + x] += amp * (top + (low - top) * fy);
        }
      }
    }
    return out;
  };
  const cells = () => {
    const n = 14,
      px = Float32Array.from({ length: n * n }, random),
      py = Float32Array.from({ length: n * n }, random),
      out = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const u = (x / SIZE) * n,
          v = (y / SIZE) * n,
          i = Math.floor(u),
          j = Math.floor(v);
        let near = 9,
          second = 9;
        for (let dj = -1; dj < 2; dj++)
          for (let di = -1; di < 2; di++) {
            const c = ((j + dj + n) % n) * n + ((i + di + n) % n),
              d = Math.hypot(i + di + px[c] - u, j + dj + py[c] - v);
            if (d < near) [near, second] = [d, near];
            else if (d < second) second = d;
          }
        out[y * SIZE + x] = second - near;
      }
    return out;
  };
  const data = new Uint8Array(SIZE * SIZE * 4);
  [layer(8, 4), layer(8, 4), layer(32, 3), cells()].forEach((values, c) => {
    let lo = Infinity,
      hi = -Infinity;
    for (const v of values) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    values.forEach((v, i) => (data[i * 4 + c] = Math.round((255 * (v - lo)) / (hi - lo))));
  });
  const map = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
let cache: THREE.DataTexture | null = null;
export const noiseTexture = () => (cache ??= build());
