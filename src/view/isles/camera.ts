// Camera of the isles view as pure math: a table-top camera looking at a
// point of the board. Map-like gestures (grab, zoom at the pointer, turn)
// are functions from one CameraState to the next, so they can be tested
// without WebGL.

export interface CameraState {
  /** Point of the ground at the centre of the free screen band. */
  x: number;
  z: number;
  dist: number;
  /** Rotation around the vertical axis; PI = player 2's side. */
  yaw: number;
  /** Angle from the vertical: 0 = straight down. */
  tilt: number;
}

/** Canvas size and the bands covered by the HUD, in CSS px. */
export interface Viewport {
  w: number;
  h: number;
  top: number;
  bottom: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Ray {
  origin: Vec3;
  dir: Vec3;
}

export const FOV = 22; // vertical degrees, for the free band
const TAN = Math.tan((FOV * Math.PI) / 360);
export const HOME_TILT = 0.74;
export const TILT_MIN = 0.12;
export const TILT_MAX = 1.12;
/** Zoom range as a fraction of the home distance. */
const ZOOM_IN = 0.32;
const ZOOM_OUT = 1.35;
/** The look-at point stays over the board, so the board stays on screen. */
const PAN_X = 5.6;
const PAN_Z = 6.2;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Free band between the HUD insets: never less than 40% of the height. */
export function band(vp: Viewport): { top: number; height: number } {
  const room = vp.h * 0.6;
  const k = Math.min(1, room / Math.max(1, vp.top + vp.bottom));
  return { top: vp.top * k, height: Math.max(1, vp.h - (vp.top + vp.bottom) * k) };
}

/** Eye position and the camera's right/up/forward axes. */
export function cameraBasis(cam: CameraState): { eye: Vec3; right: Vec3; up: Vec3; forward: Vec3 } {
  const st = Math.sin(cam.tilt);
  const ct = Math.cos(cam.tilt);
  const sy = Math.sin(cam.yaw);
  const cy = Math.cos(cam.yaw);
  return {
    eye: { x: cam.x + cam.dist * st * sy, y: cam.dist * ct, z: cam.z + cam.dist * st * cy },
    right: { x: cy, y: 0, z: -sy },
    up: { x: -ct * sy, y: st, z: -ct * cy },
    forward: { x: -st * sy, y: -ct, z: -st * cy },
  };
}

/** Ray through a canvas point (CSS px from its top-left corner). */
export function screenRay(cam: CameraState, vp: Viewport, px: number, py: number): Ray {
  const b = band(vp);
  const nx = ((px / vp.w) * 2 - 1) * TAN * (vp.w / b.height);
  const ny = (1 - ((py - b.top) / b.height) * 2) * TAN;
  const { eye, right, up, forward } = cameraBasis(cam);
  const dir = {
    x: forward.x + right.x * nx + up.x * ny,
    y: forward.y + right.y * nx + up.y * ny,
    z: forward.z + right.z * nx + up.z * ny,
  };
  const len = Math.hypot(dir.x, dir.y, dir.z);
  return { origin: eye, dir: { x: dir.x / len, y: dir.y / len, z: dir.z / len } };
}

/** Where a ray meets the horizontal plane at `y`; null at or above the horizon. */
export function hitPlane(ray: Ray, y = 0): { x: number; z: number } | null {
  if (ray.dir.y > -0.02) return null;
  const t = (y - ray.origin.y) / ray.dir.y;
  return t > 0 ? { x: ray.origin.x + ray.dir.x * t, z: ray.origin.z + ray.dir.z * t } : null;
}

/** Canvas position (CSS px) of a world point. */
export function project(cam: CameraState, vp: Viewport, p: Vec3): { x: number; y: number } {
  const b = band(vp);
  const { eye, right, up, forward } = cameraBasis(cam);
  const d = { x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z };
  const depth = Math.max(0.01, d.x * forward.x + d.y * forward.y + d.z * forward.z);
  const nx = (d.x * right.x + d.y * right.y + d.z * right.z) / (depth * TAN * (vp.w / b.height));
  const ny = (d.x * up.x + d.y * up.y + d.z * up.z) / (depth * TAN);
  return { x: ((nx + 1) / 2) * vp.w, y: b.top + ((1 - ny) / 2) * b.height };
}

export function limit(cam: CameraState, homeDist: number): CameraState {
  return {
    ...cam,
    x: clamp(cam.x, -PAN_X, PAN_X),
    z: clamp(cam.z, -PAN_Z, PAN_Z),
    dist: clamp(cam.dist, homeDist * ZOOM_IN, homeDist * ZOOM_OUT),
    tilt: clamp(cam.tilt, TILT_MIN, TILT_MAX),
  };
}

/** Moves the camera so that ground point `grabbed` is under the pointer. */
export function dragTo(
  cam: CameraState, vp: Viewport, grabbed: { x: number; z: number }, px: number, py: number,
): CameraState {
  const now = hitPlane(screenRay(cam, vp, px, py));
  if (!now) return cam;
  return { ...cam, x: cam.x + grabbed.x - now.x, z: cam.z + grabbed.z - now.z };
}

/** Zooms by `factor` (< 1 = closer) keeping the ground under the pointer fixed. */
export function zoomAt(
  cam: CameraState, vp: Viewport, factor: number, px: number, py: number, homeDist: number,
): CameraState {
  const grabbed = hitPlane(screenRay(cam, vp, px, py));
  const next = limit({ ...cam, dist: cam.dist * factor }, homeDist);
  return grabbed ? limit(dragTo(next, vp, grabbed, px, py), homeDist) : next;
}

/** What the opening framing must contain: board corners, god statues, wells. */
const FRAME: Vec3[] = [
  ...[-6.55, 6.55].flatMap((x) => [-6.7, 6.7].map((z) => ({ x, y: 0.3, z }))),
  { x: 0, y: 2.9, z: -6.1 },
  { x: 0, y: 1.2, z: 6.1 },
];

/** Closest framing that shows the whole board, centred in the free band. */
export function homeCamera(vp: Viewport, yaw: number): CameraState {
  const b = band(vp);
  const cam: CameraState = { x: 0, z: 0, dist: 30, yaw, tilt: HOME_TILT };
  let lo = 6;
  let hi = 200;
  for (let i = 0; i < 26; i++) {
    cam.dist = (lo + hi) / 2;
    cam.x = 0;
    cam.z = 0;
    let fits = false;
    // Perspective shifts the board off centre: re-centre, then measure.
    for (let j = 0; j < 5; j++) {
      const pts = FRAME.map((p) => project(cam, vp, p));
      const ys = pts.map((p) => p.y);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const half = Math.max(...pts.map((p) => Math.abs(p.x - vp.w / 2)));
      fits = maxY - minY <= b.height * 0.98 && half <= vp.w * 0.49;
      const off = ((minY + maxY) / 2 - (b.top + b.height / 2)) / b.height;
      const shift = (off * 2 * TAN * cam.dist) / Math.cos(cam.tilt);
      cam.x += Math.sin(yaw) * shift;
      cam.z += Math.cos(yaw) * shift;
    }
    if (fits) hi = cam.dist;
    else lo = cam.dist;
  }
  cam.dist = hi;
  return cam;
}
