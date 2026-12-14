import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { clamp } from '../shared/math';
import { getZoomFactor, setZoomFactor, zoomBy } from './renderer';

/**
 * Pointer input:
 * - one finger / mouse: tap to select a cell, drag to orbit the camera;
 * - mouse wheel (and trackpad pinch, which arrives as ctrl+wheel): zoom;
 * - two fingers: pinch to zoom (finger distance), drag the midpoint to
 *   orbit. Going 1 -> 2 -> 1 fingers never fires a tap and never jumps:
 *   the gesture is rebased on the fingers that remain down.
 */
const YAW_LIMIT = 0.35;
const PITCH_MIN = -0.25;
const PITCH_MAX = 0.5;
const YAW_PER_PX = 0.005;
const PITCH_PER_PX = 0.0035;
const TAP_MAX_PX = 7;
const TAP_MAX_MS = 700;

export function createInput(ctx: SceneContext) {
  const { canvas, camera, creatureLayer, landLayer, hitMeshes, onCell } = ctx;
  const raycaster = new THREE.Raycaster();
  function cellAncestor(obj: THREE.Object3D): { col: number; row: number } | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.userData.dead) return null;
      const cell = cur.userData.cell as { col: number; row: number } | undefined;
      if (cell) return cell;
      cur = cur.parent;
    }
    return null;
  }
  function pickCell(clientX: number, clientY: number): { col: number; row: number } | null {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, camera);
    // first visible creatures, lands, gods, wells; then the empty cells
    for (const hit of raycaster.intersectObjects([creatureLayer, landLayer], true)) {
      const cell = cellAncestor(hit.object);
      if (cell) return cell;
    }
    for (const hit of raycaster.intersectObjects(hitMeshes, false)) {
      const cell = cellAncestor(hit.object);
      if (cell) return cell;
    }
    return null;
  }

  const orbitSign = (): number => (Math.cos(ctx.azimuthBase) >= 0 ? 1 : -1);
  function applyOrbit(startYaw: number, startPitch: number, dx: number, dy: number): void {
    ctx.userYaw = clamp(startYaw + orbitSign() * dx * YAW_PER_PX, -YAW_LIMIT, YAW_LIMIT);
    ctx.userPitch = clamp(startPitch + dy * PITCH_PER_PX, PITCH_MIN, PITCH_MAX);
  }

  /** Fingers/mouse buttons currently down on the canvas (max 2 tracked). */
  const pointers = new Map<number, { x: number; y: number }>();
  /** Extra fingers beyond two: tracked only so their release is ignored. */
  const ignoredPointers = new Set<number>();

  // Single-pointer gesture (tap or orbit drag).
  let pointerId: number | null = null;
  let pointerStartX = 0;
  let pointerStartY = 0;
  let pointerStartTime = 0;
  let startYaw = 0;
  let startPitch = 0;
  let dragging = false;
  /** True after a two-finger gesture: the remaining finger must not tap. */
  let tapSuppressed = false;

  // Two-finger gesture (pinch zoom + midpoint orbit), rebased at its start.
  let pinchStartDist = 0;
  let pinchStartMidX = 0;
  let pinchStartMidY = 0;
  let pinchStartZoom = 1;
  let pinchStartYaw = 0;
  let pinchStartPitch = 0;

  function beginSingle(id: number, x: number, y: number, suppressTap: boolean): void {
    pointerId = id;
    pointerStartX = x;
    pointerStartY = y;
    pointerStartTime = performance.now();
    startYaw = ctx.userYaw;
    startPitch = ctx.userPitch;
    dragging = false;
    tapSuppressed = suppressTap;
  }

  function beginPinch(): void {
    const [a, b] = [...pointers.values()];
    pinchStartDist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    pinchStartMidX = (a.x + b.x) / 2;
    pinchStartMidY = (a.y + b.y) / 2;
    pinchStartZoom = getZoomFactor(ctx);
    pinchStartYaw = ctx.userYaw;
    pinchStartPitch = ctx.userPitch;
    pointerId = null;
    dragging = false;
    canvas.style.cursor = 'grabbing';
  }

  const onPointerDown = (e: PointerEvent): void => {
    if (pointers.has(e.pointerId) || ignoredPointers.has(e.pointerId)) return;
    if (pointers.size >= 2) {
      ignoredPointers.add(e.pointerId);
      return;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // capture unavailable: drag still works within the canvas
    }
    if (pointers.size === 2) beginPinch();
    else beginSingle(e.pointerId, e.clientX, e.clientY, false);
  };

  let lastHoverX = -999;
  let lastHoverY = -999;
  const onPointerMove = (e: PointerEvent): void => {
    const tracked = pointers.get(e.pointerId);
    if (tracked) {
      tracked.x = e.clientX;
      tracked.y = e.clientY;
    }
    if (pointers.size === 2) {
      if (!tracked) return;
      const [a, b] = [...pointers.values()];
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      // Fingers spreading apart (dist grows) zoom in: factor shrinks.
      setZoomFactor(ctx, pinchStartZoom * (pinchStartDist / dist));
      applyOrbit(
        pinchStartYaw,
        pinchStartPitch,
        (a.x + b.x) / 2 - pinchStartMidX,
        (a.y + b.y) / 2 - pinchStartMidY,
      );
      return;
    }
    if (pointerId === null) {
      if (
        e.pointerType === 'mouse' &&
        Math.hypot(e.clientX - lastHoverX, e.clientY - lastHoverY) > 5
      ) {
        lastHoverX = e.clientX;
        lastHoverY = e.clientY;
        canvas.style.cursor = pickCell(e.clientX, e.clientY) ? 'pointer' : 'grab';
      }
      return;
    }
    if (e.pointerId !== pointerId) return;
    const dx = e.clientX - pointerStartX;
    const dy = e.clientY - pointerStartY;
    if (!dragging && Math.hypot(dx, dy) > TAP_MAX_PX) dragging = true;
    if (dragging) {
      canvas.style.cursor = 'grabbing';
      applyOrbit(startYaw, startPitch, dx, dy);
    }
  };

  const endPointer = (e: PointerEvent, cancelled: boolean): void => {
    if (ignoredPointers.delete(e.pointerId)) return;
    const wasPinching = pointers.size === 2;
    pointers.delete(e.pointerId);
    const remaining: number = pointers.size;
    if (wasPinching && remaining === 1) {
      // 2 -> 1 fingers: rebase the single-pointer gesture on the finger
      // that is still down, at its current position and the current
      // camera angles, so orbiting continues without a jump and the
      // eventual release cannot become an accidental tap.
      const [[id, pos]] = [...pointers.entries()];
      beginSingle(id, pos.x, pos.y, true);
      canvas.style.cursor = 'grabbing';
      return;
    }
    if (e.pointerId !== pointerId) return;
    const dist = Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY);
    const dtMs = performance.now() - pointerStartTime;
    pointerId = null;
    canvas.style.cursor = 'grab';
    if (!cancelled && !dragging && !tapSuppressed && dist <= TAP_MAX_PX && dtMs <= TAP_MAX_MS) {
      const cell = pickCell(e.clientX, e.clientY);
      if (cell) onCell(cell.col, cell.row);
    }
    dragging = false;
    tapSuppressed = false;
  };
  const onPointerUp = (e: PointerEvent): void => endPointer(e, false);
  const onPointerCancel = (e: PointerEvent): void => endPointer(e, true);
  const onContextMenu = (e: Event): void => e.preventDefault();

  /**
   * Wheel zoom, canvas only: preventDefault stops the page from scrolling
   * (or the browser from page-zooming on trackpad pinch, which arrives as
   * ctrl+wheel) while the pointer is over the board; HUD elements above
   * the canvas keep their own wheel behaviour.
   */
  const onWheel = (e: WheelEvent): void => {
    if (ctx.disposed) return;
    e.preventDefault();
    // Normalize deltaMode: 0 = pixels, 1 = lines, 2 = pages.
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight || 600 : 1;
    const delta = clamp(e.deltaY * unit, -240, 240);
    // Scroll down (delta > 0) zooms out. Trackpad pinch deltas are much
    // smaller per event, hence the larger coefficient with ctrlKey.
    zoomBy(ctx, Math.exp(delta * (e.ctrlKey ? 0.01 : 0.0016)));
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('contextmenu', onContextMenu);
  // passive: false so preventDefault above actually applies.
  canvas.addEventListener('wheel', onWheel, { passive: false });

  return { pickCell, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onContextMenu, onWheel };
}
