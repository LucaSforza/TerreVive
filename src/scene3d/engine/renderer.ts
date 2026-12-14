import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { clamp } from '../shared/math';
import type { Quality } from '../shared/types';

/** Creates the WebGL renderer, or returns null when WebGL is unavailable. */
export function createRenderer(container: HTMLElement): THREE.WebGLRenderer | null {
  const renderer = ((): THREE.WebGLRenderer | null => {
    try {
      const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      if (!r.getContext()) return null;
      return r;
    } catch {
      return null;
    }
  })();
  if (!renderer) return null;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.touchAction = 'none';
  canvas.style.cursor = 'grab';
  container.appendChild(canvas);
  return renderer;
}

/**
 * User zoom (mouse wheel / pinch): a factor on top of the framing distance
 * computed by resize(). Kept in a WeakMap keyed by the scene context so the
 * shared SceneContext shape does not need a new field; resize() re-applies
 * the factor, so zooming survives window resizes, HUD inset changes and
 * quality switches (all of which call resize()).
 * factor < 1 = closer to the board, factor > 1 = farther away.
 */
export const ZOOM_MIN = 0.55;
export const ZOOM_MAX = 1.55;

interface ZoomState {
  /** Framing distance from the last resize(), before the user factor. */
  base: number;
  factor: number;
}
const zoomStates = new WeakMap<SceneContext, ZoomState>();
function zoomState(ctx: SceneContext): ZoomState {
  let state = zoomStates.get(ctx);
  if (!state) {
    state = { base: ctx.distTarget, factor: 1 };
    zoomStates.set(ctx, state);
  }
  return state;
}

export function getZoomFactor(ctx: SceneContext): number {
  return zoomState(ctx).factor;
}

/** Sets the absolute zoom factor (clamped) and the resulting camera distance. */
export function setZoomFactor(ctx: SceneContext, factor: number): void {
  const state = zoomState(ctx);
  state.factor = clamp(factor, ZOOM_MIN, ZOOM_MAX);
  ctx.distTarget = state.base * state.factor;
}

/** Multiplies the current zoom factor (wheel steps, pinch ratio). */
export function zoomBy(ctx: SceneContext, multiplier: number): void {
  setZoomFactor(ctx, zoomState(ctx).factor * multiplier);
}

/** Resize handling and graphics-quality application. */
export function createViewport(ctx: SceneContext) {
  const { renderer, scene, camera, container, sun, instancedRecs, inScene, pollenGeo, pollenCount, waterUniforms } = ctx;
  function resize(): void {
    if (ctx.disposed) return;
    const w = Math.max(1, container.clientWidth || 800);
    const h = Math.max(1, container.clientHeight || 600);
    renderer.setSize(w, h, false);
    // Frame the board in the free band between the HUD insets: the camera is
    // set up for that band, then its frustum is extended over the whole canvas.
    const top = clamp(ctx.insetTop, 0, h * 0.45);
    const bottom = clamp(ctx.insetBottom, 0, h * 0.45);
    const band = Math.max(1, h - top - bottom);
    camera.aspect = w / band;
    if (top > 0 || bottom > 0) camera.setViewOffset(w, band, 0, -top, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    const state = zoomState(ctx);
    state.base = clamp(Math.max(19.5, 22.4 / camera.aspect), 19.5, 44);
    ctx.distTarget = state.base * state.factor;
  }
  function setInsets(top: number, bottom: number): void {
    if (Math.abs(top - ctx.insetTop) < 1 && Math.abs(bottom - ctx.insetBottom) < 1) return;
    ctx.insetTop = top;
    ctx.insetBottom = bottom;
    resize();
  }
  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  resizeObserver?.observe(container);
  window.addEventListener('resize', resize);

  function setQuality(q: Quality): void {
    if (ctx.disposed) return;
    ctx.currentQuality = q;
    const cap = q === 'bassa' ? 1 : q === 'media' ? 1.5 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    sun.castShadow = q !== 'bassa';
    const shadowSize = q === 'alta' ? 2048 : 1024;
    if (sun.shadow.mapSize.x !== shadowSize) {
      sun.shadow.mapSize.set(shadowSize, shadowSize);
      if (sun.shadow.map) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
    }
    scene.traverse((obj) => {
      if (obj.userData.detail) obj.visible = q !== 'bassa';
      if (obj.userData.highOnly) obj.visible = q === 'alta';
    });
    for (let i = instancedRecs.length - 1; i >= 0; i--) {
      const rec = instancedRecs[i];
      if (!inScene(rec.mesh)) {
        instancedRecs.splice(i, 1);
        continue;
      }
      rec.mesh.count = Math.max(0, Math.round(rec.max * rec.ratios[q]));
    }
    ctx.setAtmosphereQuality(q);
    pollenGeo.setDrawRange(0, q === 'bassa' ? 0 : q === 'media' ? 36 : pollenCount);
    waterUniforms.uDetail.value = q === 'bassa' ? 0 : q === 'media' ? 0.6 : 1;
    resize();
  }

  return { resize, setInsets, setQuality, resizeObserver };
}
