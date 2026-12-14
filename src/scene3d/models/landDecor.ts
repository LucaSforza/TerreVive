import * as THREE from 'three';
import type { LandType } from '../../model/engine';
import type { SceneContext } from '../shared/context';
import { TOP_Y } from '../shared/constants';
import { seededRng, cellSeed } from '../shared/math';
import { sceneAssets } from '../shared/assets';
import { islandBase } from './land';

// Land islets dressed with the Blender decoration set (land_props.glb, see
// docs/ENVIRONMENT_ART.md §5). Each land type has a small recipe of props,
// placed with a per-cell seed so a tile always looks the same.

interface Piece {
  name: string;
  /** How many (min, max). */
  count: [number, number];
  /** Radius band on the islet top. */
  r: [number, number];
  scale: [number, number];
}

const RECIPES: Record<LandType, Piece[]> = {
  natura: [
    { name: 'Tree_Broadleaf_A', count: [1, 1], r: [0.15, 0.35], scale: [0.85, 1.05] },
    { name: 'Tree_Broadleaf_B', count: [0, 1], r: [0.5, 0.65], scale: [0.8, 1] },
    { name: 'Bush', count: [1, 2], r: [0.45, 0.7], scale: [0.8, 1.2] },
    { name: 'Mushrooms', count: [1, 2], r: [0.35, 0.7], scale: [0.8, 1.2] },
    { name: 'Stump', count: [0, 1], r: [0.5, 0.7], scale: [0.9, 1.1] },
  ],
  neutra: [
    { name: 'Tree_Broadleaf_B', count: [1, 1], r: [0.3, 0.5], scale: [0.75, 0.95] },
    { name: 'Rock_Mossy', count: [1, 2], r: [0.45, 0.7], scale: [0.7, 1.1] },
    { name: 'PathStones', count: [1, 1], r: [0.1, 0.3], scale: [0.9, 1.1] },
  ],
  fuoco: [
    { name: 'Tree_Charred', count: [1, 1], r: [0.2, 0.4], scale: [0.85, 1.05] },
    { name: 'Obsidian', count: [1, 3], r: [0.4, 0.7], scale: [0.7, 1.2] },
    { name: 'EmberCrystal', count: [1, 2], r: [0.35, 0.65], scale: [0.8, 1.1] },
  ],
  acqua: [
    { name: 'Tree_Willow', count: [1, 1], r: [0.35, 0.55], scale: [0.85, 1] },
    { name: 'Reeds', count: [2, 3], r: [0.45, 0.72], scale: [0.8, 1.2] },
    { name: 'LilyPad', count: [2, 3], r: [0.05, 0.4], scale: [0.8, 1.2] },
  ],
  deserto: [
    { name: 'Palm', count: [0, 1], r: [0.35, 0.55], scale: [0.85, 1] },
    { name: 'Cactus_A', count: [1, 1], r: [0.1, 0.4], scale: [0.85, 1.1] },
    { name: 'Cactus_B', count: [0, 2], r: [0.45, 0.7], scale: [0.8, 1.1] },
    { name: 'Bones', count: [0, 1], r: [0.4, 0.65], scale: [0.9, 1.1] },
    { name: 'Rock_Desert', count: [1, 2], r: [0.45, 0.72], scale: [0.7, 1.1] },
  ],
};

let materialsPrepared = false;
/** One-time material tweaks on the shared props: cutouts and emissive embers. */
function prepareMaterials(root: THREE.Object3D): void {
  if (materialsPrepared) return;
  materialsPrepared = true;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats as THREE.MeshStandardMaterial[]) {
      if (m.name.endsWith('_Cutout')) {
        m.alphaTest = 0.5;
        m.transparent = false;
        m.side = THREE.DoubleSide;
      }
      if (m.name === 'Ember') {
        m.emissive = new THREE.Color(0xff6a1a);
        m.emissiveIntensity = 2.2;
      }
    }
  });
}

/** Builds a land islet with Blender decorations, or null if the set is not loaded. */
export function buildDecoratedLand(
  ctx: SceneContext,
  type: LandType,
  owner: number,
  col: number,
  row: number,
): THREE.Group | null {
  const props = sceneAssets.landProps;
  if (!props || !sceneAssets.islet) return null;
  prepareMaterials(props);
  const rng = seededRng(cellSeed(col, row, 3));
  const group = islandBase(ctx, type, owner, 0x8a8478, rng);
  const placed: { x: number; z: number; r: number }[] = [];
  for (const piece of RECIPES[type]) {
    const src = props.getObjectByName(piece.name);
    if (!src) continue;
    const n = piece.count[0] + Math.floor(rng() * (piece.count[1] - piece.count[0] + 1));
    for (let i = 0; i < n; i++) {
      // A few tries to avoid stacking props on each other.
      for (let tries = 0; tries < 6; tries++) {
        const a = rng() * Math.PI * 2;
        const r = piece.r[0] + rng() * (piece.r[1] - piece.r[0]);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const s = piece.scale[0] + rng() * (piece.scale[1] - piece.scale[0]);
        const clearance = 0.18 * s;
        if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + clearance)) continue;
        placed.push({ x, z, r: clearance });
        const obj = src.clone(true);
        obj.position.set(x, TOP_Y, z);
        obj.rotation.y = rng() * Math.PI * 2;
        obj.scale.setScalar(s);
        obj.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.castShadow = true;
            m.receiveShadow = true;
            m.raycast = () => undefined;
          }
        });
        group.add(obj);
        break;
      }
    }
  }
  if (type === 'fuoco') {
    const ember = new THREE.PointLight(0xff7a2a, 1.6, 2.2, 2);
    ember.position.y = TOP_Y + 0.35;
    ember.userData.detail = true;
    group.add(ember);
  }
  return group;
}
