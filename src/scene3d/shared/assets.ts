import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OWNER_COLORS } from './constants';
import type { FlashMat } from './types';

// Environment and character models made in Blender (see
// docs/ENVIRONMENT_ART.md). Preloaded at app start; builders read them
// synchronously from `sceneAssets` and fall back to the procedural
// geometry while a model is not there yet.

const MODEL_URLS = {
  well: new URL('../../assets/models/well_dome.glb', import.meta.url).href,
  islet: new URL('../../assets/models/islet_rock.glb', import.meta.url).href,
  stadium: new URL('../../assets/models/arena_stadium.glb', import.meta.url).href,
  props: new URL('../../assets/models/arena_props.glb', import.meta.url).href,
  landProps: new URL('../../assets/models/land_props.glb', import.meta.url).href,
  // Character models: one file per element, one named root per unit card
  // (root name = card id, e.g. `n-recluta`, `f-fenice`), plus the two gods
  // (`God_A` / `God_B`, each with an `Orb` node).
  unitsNeutra: new URL('../../assets/models/units_neutra.glb', import.meta.url).href,
  unitsFuoco: new URL('../../assets/models/units_fuoco.glb', import.meta.url).href,
  unitsAcqua: new URL('../../assets/models/units_acqua.glb', import.meta.url).href,
  unitsNatura: new URL('../../assets/models/units_natura.glb', import.meta.url).href,
  unitsDeserto: new URL('../../assets/models/units_deserto.glb', import.meta.url).href,
  gods: new URL('../../assets/models/gods.glb', import.meta.url).href,
} as const;

export type ModelKey = keyof typeof MODEL_URLS;

const UNIT_MODEL_KEYS: ModelKey[] = [
  'unitsNeutra',
  'unitsFuoco',
  'unitsAcqua',
  'unitsNatura',
  'unitsDeserto',
];

/** Loaded scenes by key (absent until loaded, or if the file is missing). */
export const sceneAssets: Partial<Record<ModelKey, THREE.Group>> = {};

let preload: Promise<void> | null = null;

/** Starts (once) loading every model. Never rejects. */
export function preloadSceneAssets(): Promise<void> {
  if (preload) return preload;
  const loader = new GLTFLoader();
  preload = Promise.all(
    (Object.keys(MODEL_URLS) as ModelKey[]).map((key) =>
      loader
        .loadAsync(MODEL_URLS[key])
        .then((gltf: GLTF) => {
          gltf.scene.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.castShadow = true;
              mesh.receiveShadow = true;
            }
          });
          sceneAssets[key] = gltf.scene;
        })
        .catch(() => {
          // Missing or broken model: the procedural fallback stays.
        }),
    ),
  ).then(() => undefined);
  return preload;
}

/** True once preloading finished (successfully or not). */
export function sceneAssetsSettled(): Promise<void> {
  return preloadSceneAssets();
}

/** Deep-clones a named node of a loaded model (materials shared, geometry shared). */
export function cloneNode(key: ModelKey, name: string): THREE.Object3D | null {
  const root = sceneAssets[key];
  const node = root?.getObjectByName(name);
  return node ? node.clone(true) : null;
}

/**
 * Deep-clones the Blender figure for a unit card: the root named after the
 * card id in one of the `units_*` files. Node names repeat across figures
 * (`Body`, `Wing_L`, ...), so callers must look parts up under the returned
 * root with findModelPart(), never in the whole file. Returns null
 * while the models are not loaded yet (procedural fallback).
 */
export function cloneUnitModel(cardId: string): THREE.Object3D | null {
  for (const key of UNIT_MODEL_KEYS) {
    const scene = sceneAssets[key];
    const root = scene?.children.find((child) => child.name === cardId);
    if (root) return root.clone(true);
  }
  return null;
}

/** Deep-clones a god model (`God_A` for owner 0, `God_B` for owner 1). */
export function cloneGodModel(owner: number): THREE.Object3D | null {
  const scene = sceneAssets.gods;
  const root = scene?.children.find((child) => child.name === (owner === 0 ? 'God_A' : 'God_B'));
  return root ? root.clone(true) : null;
}

/**
 * Finds a named part (`Body`, `Wing_L`, `Wing_R`, `Tail`, `Orb`, ...) under
 * a cloned model root. Part names repeat across figures in the same file
 * and GLTFLoader unique-ifies duplicates with a `_N` suffix (`Wing_L_1`,
 * `Orb_1` for God_B), so an exact getObjectByName is not enough.
 */
export function findModelPart(root: THREE.Object3D, name: string): THREE.Object3D | null {
  const pattern = new RegExp(`^${name}(_\\d+)?$`);
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (!found && obj !== root && pattern.test(obj.name)) found = obj;
  });
  return found;
}

export interface ToonConversionOptions {
  /** Per-figure material registry for the damage flash (creatures). */
  flashMats?: FlashMat[];
  /** Mark converted materials for disposal with their group (gods). */
  disposeWithGroup?: boolean;
}

/**
 * Converts every material of a cloned Blender model to a per-figure
 * MeshToonMaterial with the scene gradient map, keeping the authored flat
 * colours. Conventions from the Blender files:
 * - `OwnerAccent` (shared by the whole file) is recoloured with the
 *   owner's colour, with a soft emissive of the same colour;
 * - `Glow` / `Glow_<hex>` keep their authored emissive colour/strength;
 * - `Eye` / `EyeShine` / `Glow*` meshes are marked `noOutline`, like the
 *   eyes and glow details of the procedural figures.
 * Each source material becomes one cloned material for this figure, so the
 * damage flash (and disposal) never leaks into other figures sharing the
 * same source file.
 */
export function convertModelMaterials(
  root: THREE.Object3D,
  gradientMap: THREE.DataTexture,
  owner: number,
  opts: ToonConversionOptions = {},
): void {
  const ownerColor = new THREE.Color(OWNER_COLORS[owner] ?? OWNER_COLORS[0]);
  const converted = new Map<string, THREE.MeshToonMaterial>();

  const convert = (source: THREE.Material): THREE.MeshToonMaterial => {
    let material = converted.get(source.uuid);
    if (material) return material;
    const src = source as THREE.MeshStandardMaterial;
    const name = source.name ?? '';
    const isOwnerAccent = name.startsWith('OwnerAccent');
    const isGlow = name.startsWith('Glow');
    const color = isOwnerAccent
      ? ownerColor.clone()
      : src.color
        ? src.color.clone()
        : new THREE.Color(0xffffff);
    let emissive = isOwnerAccent
      ? ownerColor.clone()
      : src.emissive
        ? src.emissive.clone()
        : new THREE.Color(0x000000);
    let emissiveIntensity = isOwnerAccent ? 0.25 : (src.emissiveIntensity ?? 1);
    if (isGlow && emissive.getHex() === 0) {
      emissive = color.clone();
      emissiveIntensity = Math.max(emissiveIntensity, 1);
    }
    material = new THREE.MeshToonMaterial({
      color,
      emissive,
      emissiveIntensity,
      gradientMap,
      transparent: source.transparent,
      opacity: source.opacity,
      side: source.side,
      vertexColors: src.vertexColors ?? false,
    });
    material.name = name;
    if (opts.disposeWithGroup) material.userData.disposeWithGroup = true;
    converted.set(source.uuid, material);
    opts.flashMats?.push({ mat: material, emissive: emissive.clone(), intensity: emissiveIntensity });
    return material;
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (materials.some((m) => /^(Eye|EyeShine|Glow)/.test(m.name ?? ''))) {
      mesh.userData.noOutline = true;
    }
    mesh.material = Array.isArray(mesh.material)
      ? materials.map(convert)
      : convert(materials[0]);
  });
}
