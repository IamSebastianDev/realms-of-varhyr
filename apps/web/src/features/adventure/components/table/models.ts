import * as THREE from "three";
import table from "../../lib/table.json";

export type Models = Record<string, THREE.BufferGeometry>;
type Entry = {
  points: number;
  corners: number;
  low: number[];
  size: number[];
  at: number;
  index: number;
  wide: boolean;
};

/** Reads what tools/adventure-table/bake.py writes: positions within each model's own box, then normals, then baked light. */
export class ModelLoader extends THREE.Loader<Models> {
  load(
    url: string,
    onLoad: (models: Models) => void,
    _progress?: (event: ProgressEvent) => void,
    onError?: (error: unknown) => void,
  ) {
    fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`${url}: ${response.status}`);
        return response.arrayBuffer();
      })
      .then((data) => onLoad(unpack(data)))
      .catch((error) => onError?.(error));
  }
}

function unpack(data: ArrayBuffer): Models {
  const models: Models = {};
  for (const [name, m] of Object.entries(table.models as Record<string, Entry>)) {
    const n = m.points,
      packed = new Uint16Array(data, m.at, n * 4),
      position = new Float32Array(n * 3);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++)
        position[i * 3 + k] = m.low[k] + (packed[i * 4 + k] / 65535) * m.size[k];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setAttribute(
      "normal",
      new THREE.BufferAttribute(new Int8Array(data, m.at + n * 8, n * 4), 4, true),
    );
    geometry.setAttribute(
      "aLight",
      new THREE.BufferAttribute(new Uint8Array(data, m.at + n * 12, n * 4), 4, true),
    );
    geometry.setIndex(
      new THREE.BufferAttribute(
        m.wide
          ? new Uint32Array(data, m.index, m.corners)
          : new Uint16Array(data, m.index, m.corners),
        1,
      ),
    );
    geometry.computeBoundingSphere();
    models[name] = geometry;
  }
  return models;
}

export const pieceNames = table.pieces;
/** Everything that is not a piece stands in its place on the table. */
export const gearNames = Object.keys(table.models).filter((name) => !pieceNames.includes(name));
export const flames = table.flames as [x: number, y: number, z: number, size: number][];
export const [left, far, right, near] = table.ground;
