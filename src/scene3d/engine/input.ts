import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { clamp } from '../shared/math';

/** Pointer input: tap to select a cell, drag to orbit the camera. */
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

  let pointerId: number | null = null;
  let pointerStartX = 0;
  let pointerStartY = 0;
  let pointerStartTime = 0;
  let startYaw = 0;
  let startPitch = 0;
  let dragging = false;
  const activePointers = new Set<number>();

  const onPointerDown = (e: PointerEvent): void => {
    activePointers.add(e.pointerId);
    if (activePointers.size > 1) {
      // second finger: cancels tap or drag (pinch not supported)
      pointerId = null;
      dragging = false;
      return;
    }
    pointerId = e.pointerId;
    pointerStartX = e.clientX;
    pointerStartY = e.clientY;
    pointerStartTime = performance.now();
    startYaw = ctx.userYaw;
    startPitch = ctx.userPitch;
    dragging = false;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // capture unavailable: drag still works within the canvas
    }
  };
  let lastHoverX = -999;
  let lastHoverY = -999;
  const onPointerMove = (e: PointerEvent): void => {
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
    if (!dragging && Math.hypot(dx, dy) > 7) dragging = true;
    if (dragging) {
      canvas.style.cursor = 'grabbing';
      const sign = Math.cos(ctx.azimuthBase) >= 0 ? 1 : -1;
      ctx.userYaw = clamp(startYaw + sign * dx * 0.005, -0.35, 0.35);
      ctx.userPitch = clamp(startPitch + dy * 0.0035, -0.25, 0.5);
    }
  };
  const endPointer = (e: PointerEvent, cancelled: boolean): void => {
    activePointers.delete(e.pointerId);
    if (e.pointerId !== pointerId) return;
    const dist = Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY);
    const dtMs = performance.now() - pointerStartTime;
    pointerId = null;
    canvas.style.cursor = 'grab';
    if (!cancelled && !dragging && dist <= 7 && dtMs <= 700) {
      const cell = pickCell(e.clientX, e.clientY);
      if (cell) onCell(cell.col, cell.row);
    }
    dragging = false;
  };
  const onPointerUp = (e: PointerEvent): void => endPointer(e, false);
  const onPointerCancel = (e: PointerEvent): void => endPointer(e, true);
  const onContextMenu = (e: Event): void => e.preventDefault();
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('contextmenu', onContextMenu);

  return { pickCell, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onContextMenu };
}
