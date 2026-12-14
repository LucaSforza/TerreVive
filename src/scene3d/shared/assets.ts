import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Environment models made in Blender (see docs/ENVIRONMENT_ART.md).
// Preloaded at app start; builders read them synchronously from `sceneAssets`
// and fall back to the procedural geometry while a model is not there yet.

const MODEL_URLS = {
  well: new URL('../../assets/models/well_dome.glb', import.meta.url).href,
  islet: new URL('../../assets/models/islet_rock.glb', import.meta.url).href,
  stadium: new URL('../../assets/models/arena_stadium.glb', import.meta.url).href,
  props: new URL('../../assets/models/arena_props.glb', import.meta.url).href,
  landProps: new URL('../../assets/models/land_props.glb', import.meta.url).href,
} as const;

export type ModelKey = keyof typeof MODEL_URLS;

/** Loaded scenes by key (absent until loaded, or if the file is missing). */
export const sceneAssets: Partial<Record<ModelKey, THREE.Group>> = {};

let preload: Promise<void> | null = null;

/** Starts (once) loading every environment model. Never rejects. */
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
