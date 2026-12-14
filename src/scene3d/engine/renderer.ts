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

/** Resize handling and graphics-quality application. */
export function createViewport(ctx: SceneContext) {
  const { renderer, scene, camera, container, sun, instancedRecs, inScene, pollenGeo, pollenCount, waterUniforms } = ctx;
  function resize(): void {
    if (ctx.disposed) return;
    const w = Math.max(1, container.clientWidth || 800);
    const h = Math.max(1, container.clientHeight || 600);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    ctx.distTarget = clamp(Math.max(20.5, 22.4 / camera.aspect), 20.5, 40);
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
    pollenGeo.setDrawRange(0, q === 'bassa' ? 0 : q === 'media' ? 36 : pollenCount);
    waterUniforms.uDetail.value = q === 'bassa' ? 0 : q === 'media' ? 0.6 : 1;
    resize();
  }

  return { resize, setQuality, resizeObserver };
}
