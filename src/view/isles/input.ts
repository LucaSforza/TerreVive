// Pointer and keyboard gestures of the isles view, map-style:
// - drag (mouse or one finger): the grabbed point stays under the pointer;
// - wheel / pinch: zoom towards the pointer or the midpoint of the fingers;
// - right or middle drag, or a two-finger twist: rotate; right drag also tilts;
// - arrows pan, Z / X rotate (E is the shell's "end turn" key).
// A press that does not move is a tap.
import { dragTo, hitPlane, limit, screenRay, zoomAt, type CameraState, type Viewport } from './camera';

const TAP_MAX_PX = 7;
const TAP_MAX_MS = 700;
const TURN_PER_PX = 0.006;
const TILT_PER_PX = 0.004;

export interface CameraRig {
  viewport(): Viewport;
  homeDist(): number;
  /** Camera the user is steering towards. */
  goal(): CameraState;
  /** `snap`: follow the hand exactly instead of easing. */
  steer(next: CameraState, snap: boolean): void;
}

export function attachInput(
  canvas: HTMLCanvasElement,
  rig: CameraRig,
  onTap: (clientX: number, clientY: number) => void,
): () => void {
  const pointers = new Map<number, { x: number; y: number }>();
  let mode: 'none' | 'press' | 'pan' | 'turn' | 'pinch' = 'none';
  let start = { x: 0, y: 0, time: 0 };
  let startCam: CameraState | null = null;
  let grabbed: { x: number; z: number } | null = null;
  let pinch = { dist: 1, angle: 0 };

  const local = (e: { clientX: number; clientY: number }): { x: number; y: number } => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const grab = (x: number, y: number): void => {
    // Exact under the hand: start from the goal, dropping any easing left.
    const cam = rig.goal();
    rig.steer(cam, true);
    startCam = { ...cam };
    grabbed = hitPlane(screenRay(cam, rig.viewport(), x, y));
  };
  const fingers = () => {
    const [a, b] = [...pointers.values()];
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  };

  const down = (e: PointerEvent): void => {
    if (pointers.size >= 2) return;
    pointers.set(e.pointerId, local(e));
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Capture unavailable: gestures still work inside the canvas.
    }
    if (pointers.size === 2) {
      const f = fingers();
      pinch = { dist: f.dist, angle: f.angle };
      grab(f.x, f.y);
      mode = 'pinch';
      return;
    }
    const p = local(e);
    start = { ...p, time: performance.now() };
    grab(p.x, p.y);
    mode = e.button === 1 || e.button === 2 ? 'turn' : 'press';
  };

  const move = (e: PointerEvent): void => {
    if (!pointers.has(e.pointerId) || !startCam) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    const vp = rig.viewport();
    if (mode === 'press' && Math.hypot(p.x - start.x, p.y - start.y) > TAP_MAX_PX) {
      mode = 'pan';
      canvas.style.cursor = 'grabbing';
    }
    if (mode === 'pan' && grabbed) {
      rig.steer(limit(dragTo(rig.goal(), vp, grabbed, p.x, p.y), rig.homeDist()), true);
    } else if (mode === 'turn') {
      rig.steer(
        limit(
          {
            ...startCam,
            yaw: startCam.yaw - (p.x - start.x) * TURN_PER_PX,
            tilt: startCam.tilt - (p.y - start.y) * TILT_PER_PX,
          },
          rig.homeDist(),
        ),
        true,
      );
    } else if (mode === 'pinch' && pointers.size === 2) {
      const f = fingers();
      let twist = f.angle - pinch.angle;
      twist = Math.atan2(Math.sin(twist), Math.cos(twist));
      const turned = limit(
        { ...startCam, dist: (startCam.dist * pinch.dist) / f.dist, yaw: startCam.yaw + twist },
        rig.homeDist(),
      );
      rig.steer(grabbed ? limit(dragTo(turned, vp, grabbed, f.x, f.y), rig.homeDist()) : turned, true);
    }
  };

  const end = (e: PointerEvent): void => {
    if (!pointers.delete(e.pointerId)) return;
    canvas.style.cursor = '';
    if (pointers.size === 1) {
      // Two fingers -> one: keep panning with the finger left, never a tap.
      const [p] = [...pointers.values()];
      grab(p.x, p.y);
      mode = 'pan';
      return;
    }
    const tapped =
      mode === 'press' && e.type === 'pointerup' && performance.now() - start.time <= TAP_MAX_MS;
    mode = 'none';
    if (tapped) onTap(e.clientX, e.clientY);
  };

  const wheel = (e: WheelEvent): void => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight || 600 : 1;
    const delta = Math.max(-240, Math.min(240, e.deltaY * unit));
    const p = local(e);
    // Trackpad pinches arrive as ctrl+wheel with much smaller deltas.
    const factor = Math.exp(delta * (e.ctrlKey ? 0.01 : 0.0018));
    rig.steer(zoomAt(rig.goal(), rig.viewport(), factor, p.x, p.y, rig.homeDist()), false);
  };

  const key = (e: KeyboardEvent): void => {
    if (!canvas.isConnected || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLElement && e.target.closest('input, select, textarea, .overlay')) return;
    const cam = rig.goal();
    const step = cam.dist * 0.06;
    const pan = (right: number, fwd: number): CameraState => ({
      ...cam,
      x: cam.x + (Math.cos(cam.yaw) * right - Math.sin(cam.yaw) * fwd) * step,
      z: cam.z + (-Math.sin(cam.yaw) * right - Math.cos(cam.yaw) * fwd) * step,
    });
    let next: CameraState | null = null;
    if (e.key === 'ArrowLeft') next = pan(-1, 0);
    else if (e.key === 'ArrowRight') next = pan(1, 0);
    else if (e.key === 'ArrowUp') next = pan(0, 1);
    else if (e.key === 'ArrowDown') next = pan(0, -1);
    else if (e.key === 'z' || e.key === 'Z') next = { ...cam, yaw: cam.yaw - 0.2 };
    else if (e.key === 'x' || e.key === 'X') next = { ...cam, yaw: cam.yaw + 0.2 };
    if (!next) return;
    e.preventDefault();
    rig.steer(limit(next, rig.homeDist()), false);
  };
  const menu = (e: Event): void => e.preventDefault();

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('contextmenu', menu);
  canvas.addEventListener('wheel', wheel, { passive: false });
  window.addEventListener('keydown', key);
  // Canvas listeners die with the canvas; the window one must be removed.
  return () => window.removeEventListener('keydown', key);
}
