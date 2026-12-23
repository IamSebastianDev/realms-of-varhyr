import type * as THREE from "three";

/**
 * The battlefield pictures are rendered in Blender (tools/battlefield) and the live board looks at them through the same
 * camera, so cards land exactly in the hollows. Everything here mirrors render.py and kit.py: change them together.
 * World units: a card is 1.6 x 2.21, x to the right, y up, z towards the player. Pixels are stage pixels (stage height 900).
 */
const ELEVATION = (58 * Math.PI) / 180,
  DISTANCE = 12.5;
export const FOCAL = 1090;
/** How far the picture reaches from the optical centre: left, right, up, down. */
export const EXTENT = { left: 1064, right: 1064, up: 330, down: 600 } as const;
export const PICTURE = { width: EXTENT.left + EXTENT.right, height: EXTENT.up + EXTENT.down };
export const LANE_PITCH = 1.95,
  ROW = 1.5;
export const CARD_W = 1.6,
  CARD_H = 2.21;
/** Height of the face of a card lying in its hollow, just below the field around it. */
export const SEATED = -0.025;

export const CAMERA_POSITION = [
  0,
  DISTANCE * Math.sin(ELEVATION),
  DISTANCE * Math.cos(ELEVATION),
] as const;
export const CAMERA_FORWARD = [0, -Math.sin(ELEVATION), -Math.cos(ELEVATION)] as const;
export const CAMERA_UP = [0, Math.cos(ELEVATION), -Math.sin(ELEVATION)] as const;

export type ArenaView = {
  /** Scale of the picture. */
  scale: number;
  /** The optical centre in stage pixels. */
  x: number;
  y: number;
};
export type Insets = { left: number; top: number; right: number; bottom: number };
const NONE: Insets = { left: 0, top: 0, right: 0, bottom: 0 };
/**
 * The board stands in the middle of the stage, above the hand; the smallest stage still has room for five lanes. `safe` is
 * what a notch takes from the edges: the picture runs on beneath it, the cards keep clear.
 */
export function arenaView(stageWidth: number, stageHeight = 900, safe = NONE): ArenaView {
  const width = stageWidth - safe.left - safe.right,
    height = stageHeight - safe.top - safe.bottom,
    x = safe.left + width / 2;
  // The low stage of a phone: the players stand beside the rows, and the hand gets what is left below them.
  if (height < 700) {
    const scale = Math.min((width - 236) / 930, (height - 118) / 392);
    return { scale, x, y: safe.top + 10 + 174 * scale };
  }
  const scale = Math.min(1, (width - 40) / 980);
  return { scale, x, y: safe.top + 316 * scale };
}

/** Where the whole picture goes on the stage, for a plain CSS background. */
export function pictureRect(view: ArenaView) {
  return {
    left: view.x - EXTENT.left * view.scale,
    top: view.y - EXTENT.up * view.scale,
    width: PICTURE.width * view.scale,
    height: PICTURE.height * view.scale,
  };
}

/** Aim a three.js camera like the Blender camera, off-axis so the optical centre sits where the view puts it. */
export function applyArenaCamera(
  camera: THREE.PerspectiveCamera,
  view: ArenaView,
  width: number,
  height: number,
) {
  const near = 0.5,
    far = 60,
    f = near / (FOCAL * view.scale);
  camera.position.set(...CAMERA_POSITION);
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 0, 0);
  camera.near = near;
  camera.far = far;
  camera.projectionMatrix.makePerspective(
    -view.x * f,
    (width - view.x) * f,
    view.y * f,
    (view.y - height) * f,
    near,
    far,
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld();
}

/** A world point in stage pixels. */
export function project(
  view: ArenaView,
  x: number,
  y: number,
  z: number,
): [x: number, y: number, depth: number] {
  const dx = x - CAMERA_POSITION[0],
    dy = y - CAMERA_POSITION[1],
    dz = z - CAMERA_POSITION[2],
    depth = dy * CAMERA_FORWARD[1] + dz * CAMERA_FORWARD[2],
    up = dy * CAMERA_UP[1] + dz * CAMERA_UP[2],
    k = (FOCAL * view.scale) / depth;
  return [view.x + dx * k, view.y - up * k, depth];
}

/** The world point at height `y` under a stage pixel. */
export function unproject(view: ArenaView, px: number, py: number, y: number): [number, number] {
  const u = (px - view.x) / (FOCAL * view.scale),
    v = (view.y - py) / (FOCAL * view.scale),
    dy = CAMERA_FORWARD[1] + CAMERA_UP[1] * v,
    dz = CAMERA_FORWARD[2] + CAMERA_UP[2] * v,
    t = (y - CAMERA_POSITION[1]) / dy;
  return [CAMERA_POSITION[0] + u * t, CAMERA_POSITION[2] + dz * t];
}

export type Point = readonly [number, number];
/** The CSS matrix3d that lays a w x h box (origin at its top-left corner) onto four points, clockwise from top-left. */
export function quadTransform(w: number, h: number, [a, b, c, d]: readonly Point[]) {
  const dx1 = b[0] - c[0],
    dx2 = d[0] - c[0],
    dx3 = a[0] - b[0] + c[0] - d[0],
    dy1 = b[1] - c[1],
    dy2 = d[1] - c[1],
    dy3 = a[1] - b[1] + c[1] - d[1],
    det = dx1 * dy2 - dx2 * dy1 || 1e-9,
    g = (dx3 * dy2 - dx2 * dy3) / det,
    i = (dx1 * dy3 - dx3 * dy1) / det;
  const m = [
    (b[0] - a[0] + g * b[0]) / w,
    (b[1] - a[1] + g * b[1]) / w,
    0,
    g / w,
    (d[0] - a[0] + i * d[0]) / h,
    (d[1] - a[1] + i * d[1]) / h,
    0,
    i / h,
    0,
    0,
    1,
    0,
    a[0],
    a[1],
    0,
    1,
  ];
  return `matrix3d(${m.map((n) => +n.toFixed(7)).join(",")})`;
}
