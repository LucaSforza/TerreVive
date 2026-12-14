// 3D scene of Terre Vive: a hexagonal board as an archipelago of islets
// floating inside an elliptical stadium, in a cartoon storybook style.
// Three.js primitives, procedural canvas textures. Creatures, gods and
// the stadium are real 3D models (modelled Three.js geometries).
//
// Layout: engine/ (renderer, camera input, loop, tweens, diff sync),
// shared/ (constants, math, materials, textures, grass, sprites),
// environment/ (sky, water, decor, pollen), stadium/, and models/
// (land, well, god, creatures). Shared mutable state lives in an
// explicit SceneContext passed to every builder.
import * as THREE from 'three';
import { COLS, ROWS } from '../engine';
import type { SceneContext } from './shared/context';
import type { BoardScene, Quality, SceneEvents } from './shared/types';
import { cellPos } from './shared/math';
import { createMaterials } from './shared/materials';
import { createTextures } from './shared/textures';
import { createGrass } from './shared/grass';
import { buildAtmosphere } from './environment/atmosphere';
import { buildWater } from './environment/water';
import { buildDecor } from './environment/decor';
import { buildPollen } from './environment/pollen';
import { buildArena } from './stadium/arena';
import { createFx } from './engine/tweens';
import { createElixirFx } from './engine/elixirFx';
import { createSync } from './engine/sync';
import { createInput } from './engine/input';
import { createRenderer, createViewport } from './engine/renderer';
import { createLoop } from './engine/loop';

export type { BoardScene, Quality, SceneEvents, SceneHighlight } from './shared/types';
export { preloadSceneAssets } from './shared/assets';

export function createBoardScene(
  container: HTMLElement,
  onCell: (col: number, row: number) => void,
  quality: Quality,
  events: SceneEvents = {},
): BoardScene | null {
  const renderer = createRenderer(container);
  if (!renderer) return null;
  const canvas = renderer.domElement;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  const camTarget = new THREE.Vector3(0, 0.3, 0);

  const ctx = {
    container,
    onCell,
    renderer,
    canvas,
    scene,
    camera,
    camTarget,
    currentQuality: quality,
    animationsEnabled: true,
    disposed: false,
    firstUpdate: true,
    flipped: false,
    prevGodHp: null,
    prevWinner: null,
    cheerLevel: 0, // crowd cheer 0..~1.6, decays each tick
    cameraShake: 0, // camera shake amplitude, decays each tick
    azimuthBase: 0, // 0 = player 0 at the bottom, PI = flipped
    azimuthCurrent: 0,
    userYaw: 0,
    userPitch: 0,
    polarCurrent: 0.85,
    distTarget: 20,
    distCurrent: 20,
    stadiumYawCurrent: 0,
    events,
    introT: 0,
    insetTop: 0,
    insetBottom: 0,
  } as SceneContext;

  Object.assign(ctx, createMaterials(ctx));
  Object.assign(ctx, createTextures(ctx));
  Object.assign(ctx, createGrass(ctx));

  // ----- board layers -----
  const boardGroup = new THREE.Group();
  scene.add(boardGroup);
  const emptyLayer = new THREE.Group();
  const landLayer = new THREE.Group();
  const creatureLayer = new THREE.Group();
  const highlightLayer = new THREE.Group();
  const fxLayer = new THREE.Group();
  boardGroup.add(emptyLayer, landLayer, creatureLayer, highlightLayer, fxLayer);

  const hitMeshes: THREE.Mesh[] = [];
  {
    const emptySandMat = new THREE.MeshBasicMaterial({
      color: 0xf2dfae,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const emptyAquaMat = new THREE.MeshBasicMaterial({
      color: 0x9fe0e8,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    const ringMat = new THREE.LineBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0.5 });
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const pos = cellPos(col, row);
        const disc = new THREE.Mesh(ctx.hexDiscGeo, (col + row) % 2 === 0 ? emptySandMat : emptyAquaMat);
        disc.position.set(pos.x, 0.015, pos.z);
        disc.raycast = () => undefined;
        emptyLayer.add(disc);
        const ring = new THREE.LineLoop(ctx.hexLineGeo, ringMat);
        ring.position.set(pos.x, 0.03, pos.z);
        emptyLayer.add(ring);
        const hit = new THREE.Mesh(ctx.GEO.hit, hitMat);
        hit.position.set(pos.x, 0.32, pos.z);
        hit.userData.cell = { col, row };
        emptyLayer.add(hit);
        hitMeshes.push(hit);
      }
    }
  }
  Object.assign(ctx, { boardGroup, emptyLayer, landLayer, creatureLayer, highlightLayer, fxLayer, hitMeshes });

  Object.assign(ctx, buildAtmosphere(ctx));
  Object.assign(ctx, buildWater(ctx));
  Object.assign(ctx, buildDecor(ctx));
  Object.assign(ctx, buildPollen(ctx));
  Object.assign(ctx, buildArena(ctx));
  Object.assign(ctx, createFx(ctx));
  Object.assign(ctx, createElixirFx(ctx));
  Object.assign(ctx, createSync(ctx));
  Object.assign(ctx, createInput(ctx));
  Object.assign(ctx, createViewport(ctx));
  Object.assign(ctx, createLoop(ctx));

  function dispose(): void {
    if (ctx.disposed) return;
    ctx.disposed = true;
    ctx.stop();
    ctx.resizeObserver?.disconnect();
    window.removeEventListener('resize', ctx.resize);
    canvas.removeEventListener('pointerdown', ctx.onPointerDown);
    canvas.removeEventListener('pointermove', ctx.onPointerMove);
    canvas.removeEventListener('pointerup', ctx.onPointerUp);
    canvas.removeEventListener('pointercancel', ctx.onPointerCancel);
    canvas.removeEventListener('contextmenu', ctx.onContextMenu);
    ctx.tweens.length = 0;
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) geos.add(mesh.geometry);
      const material = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) for (const m of material) mats.add(m);
      else if (material) mats.add(material);
    });
    for (const g of geos) g.dispose();
    for (const m of mats) {
      (m as { map?: THREE.Texture | null }).map?.dispose();
      m.dispose();
    }
    ctx.gradientMap.dispose();
    for (const texture of ctx.ownedTextures) texture.dispose();
    for (const m of ctx.ownedMaterials) m.dispose();
    for (const m of ctx.matCache.values()) m.dispose();
    for (const m of ctx.particleMats.values()) m.dispose();
    scene.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
    });
    ctx.disposeAtmosphere();
    ctx.renderer.dispose();
    canvas.remove();
  }

  // Dev-only handle for visual QA (camera angles, timings). Stripped in builds.
  if (import.meta.env.DEV) (window as unknown as { __tvScene?: SceneContext }).__tvScene = ctx;

  ctx.setQuality(quality);
  ctx.resize();
  ctx.distCurrent = ctx.distTarget;
  ctx.start();

  return {
    update: ctx.update,
    setQuality: ctx.setQuality,
    pickCell: ctx.pickCell,
    resize: ctx.resize,
    setInsets: ctx.setInsets,
    dispose,
  };
}
