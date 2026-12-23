import type { AdventureDef, NodeDef } from "@realms/adventure";

/** Shared coordinates for the models, paths and accessible HTML hit targets. */
export const mapWidth = 20;
export const mapLength = 30;
type Place = Pick<NodeDef, "x" | "y">;
export function nodePosition(node: Place): [number, number, number] {
  return [((node.x - 50) / 100) * 17.3, 0.05, ((node.y - 50) / 100) * 28];
}
export const clampPan = (value: number) => Math.max(-10.5, Math.min(11, value));
export const focusPosition = (node: Place) => clampPan(nodePosition(node)[2] - 3);

/** The road between two places: it leaves and arrives straight up the map and bends in between. */
export function roadAt(from: Place, to: Place, t: number): [x: number, z: number] {
  const [ax, , az] = nodePosition(from),
    [bx, , bz] = nodePosition(to),
    half = (az + bz) / 2,
    s = 1 - t,
    [a, b, c, d] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
  return [a * ax + b * ax + c * bx + d * bx, a * az + (b + c) * half + d * bz];
}
/** How the player's figure walks such a road: how many steps it takes, and how long. */
export function walk(from: Place, to: Place) {
  const [ax, , az] = nodePosition(from),
    [bx, , bz] = nodePosition(to),
    length = Math.hypot(ax - bx, az - bz),
    steps = Math.max(2, Math.min(6, Math.round(length / 0.8)));
  return { steps, ms: 260 + steps * 215 };
}

/** Every place that can still be reached from where the run stands, near or far. */
export function placesAhead(def: AdventureDef, open: Iterable<string>) {
  const next = new Map(def.nodes.map((node) => [node.id, node.next])),
    found = new Set(open),
    left = [...found];
  for (let id = left.pop(); id; id = left.pop())
    for (const to of next.get(id) ?? [])
      if (!found.has(to)) {
        found.add(to);
        left.push(to);
      }
  return found;
}
