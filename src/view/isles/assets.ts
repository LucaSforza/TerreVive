// Models of the isles view. Files are fetched once per page and parsed
// into plain merged geometries with baked vertex colours, so every figure
// is one draw call (plus wings and tail, which move on their own).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OWNER_HEX } from './theme';

const FILES = {
  kit: new URL('../../assets/models/isles_kit.glb', import.meta.url).href,
  n: new URL('../../assets/models/units_neutra.glb', import.meta.url).href,
  f: new URL('../../assets/models/units_fuoco.glb', import.meta.url).href,
  a: new URL('../../assets/models/units_acqua.glb', import.meta.url).href,
  v: new URL('../../assets/models/units_natura.glb', import.meta.url).href,
  d: new URL('../../assets/models/units_deserto.glb', import.meta.url).href,
  pozzi: new URL('../../assets/models/units_pozzi.glb', import.meta.url).href,
};
type FileKey = keyof typeof FILES;

const loads = new Map<FileKey, Promise<THREE.Group | null>>();
function load(key: FileKey): Promise<THREE.Group | null> {
  let pending = loads.get(key);
  if (!pending) {
    pending = new GLTFLoader().loadAsync(FILES[key]).then(
      (gltf) => gltf.scene,
      () => {
        loads.delete(key); // offline or broken: allow a retry later
        return null;
      },
    );
    loads.set(key, pending);
  }
  return pending;
}

/** Position, normal and RGBA colour as plain floats, in `space`'s frame. */
function bake(mesh: THREE.Mesh, toSpace: THREE.Matrix4, owner: number): THREE.BufferGeometry {
  const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const count = src.getAttribute('position').count;
  const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
  const paint = material.color?.clone() ?? new THREE.Color(0xffffff);
  let glow = 0;
  if (material.name.startsWith('OwnerAccent')) paint.setHex(OWNER_HEX[owner] ?? OWNER_HEX[0]);
  else if (/^Glow/.test(material.name)) glow = 0.7;
  else if (material.name.startsWith('EyeShine')) glow = 1;
  const authored = src.getAttribute('color');
  const out = new THREE.BufferGeometry();
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const color = new Float32Array(count * 4);
  const p = src.getAttribute('position');
  const n = src.getAttribute('normal');
  for (let i = 0; i < count; i++) {
    position.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
    normal.set([n.getX(i), n.getY(i), n.getZ(i)], i * 3);
    color.set(
      authored
        ? [authored.getX(i), authored.getY(i), authored.getZ(i), authored.itemSize === 4 ? authored.getW(i) : 1]
        : [paint.r, paint.g, paint.b, 1 - glow],
      i * 4,
    );
  }
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.BufferAttribute(color, 4));
  out.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toSpace, mesh.matrixWorld));
  return out;
}

/** Merges the meshes under `node`, skipping the subtrees in `skip`. */
function mergeUnder(node: THREE.Object3D, frame: THREE.Matrix4, owner: number, skip: THREE.Object3D[] = []): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  const visit = (obj: THREE.Object3D): void => {
    if (skip.includes(obj)) return;
    if ((obj as THREE.Mesh).isMesh) parts.push(bake(obj as THREE.Mesh, frame, owner));
    obj.children.forEach(visit);
  };
  visit(node);
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

export type Kit = Map<string, THREE.BufferGeometry>;

/** Board pieces by node name; empty map when the file is unavailable. */
export async function loadKit(): Promise<Kit> {
  const kit: Kit = new Map();
  const scene = await load('kit');
  if (!scene) return kit;
  scene.updateMatrixWorld(true);
  for (const node of scene.children) {
    const geometry = mergeUnder(node, new THREE.Matrix4(), 0);
    if (geometry) kit.set(node.name, geometry);
  }
  return kit;
}

export interface FigurePart {
  geometry: THREE.BufferGeometry;
  pivot: THREE.Vector3;
  kind: 'wingL' | 'wingR' | 'tail';
}

export interface Figure {
  body: THREE.BufferGeometry;
  parts: FigurePart[];
  scale: number;
  /** Height on the board, after scaling. */
  height: number;
}

const FIGURE_SCALE = 1.28;
const MAX_WIDTH = 1.65;
const MAX_WINGSPAN = 2.1;

/** Merged figure of a unit card in its owner's colours, or null. */
export async function loadFigure(cardId: string, owner: number): Promise<Figure | null> {
  // One file per element, plus one with the units of the 0.4.0 cards.
  const inFile = async (key: FileKey): Promise<THREE.Object3D | undefined> =>
    (await load(key))?.children.find((child) => child.name === cardId);
  const root = (await inFile(cardId[0] as FileKey)) ?? (await inFile('pozzi'));
  if (!root) return null;
  root.updateMatrixWorld(true);
  const find = (name: string): THREE.Object3D | null => {
    // GLTFLoader appends _N to names repeated across figures of one file.
    const pattern = new RegExp(`^${name}(_\\d+)?$`);
    let found: THREE.Object3D | null = null;
    root.traverse((obj) => {
      if (!found && pattern.test(obj.name)) found = obj;
    });
    return found;
  };
  const toRoot = root.matrixWorld.clone().invert();
  const moving = (['wingL', 'wingR', 'tail'] as const)
    .map((kind) => ({ kind, node: find({ wingL: 'Wing_L', wingR: 'Wing_R', tail: 'Tail' }[kind]) }))
    .filter((m): m is { kind: FigurePart['kind']; node: THREE.Object3D } => m.node !== null);
  const body = mergeUnder(root, toRoot, owner, moving.map((m) => m.node));
  if (!body) return null;
  const parts: FigurePart[] = [];
  for (const { kind, node } of moving) {
    const pivot = new THREE.Vector3().setFromMatrixPosition(node.matrixWorld).applyMatrix4(toRoot);
    const frame = new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z).multiply(toRoot);
    const geometry = mergeUnder(node, frame, owner);
    if (geometry) parts.push({ kind, pivot, geometry });
  }
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  const winged = parts.some((part) => part.kind !== 'tail');
  const scale = Math.min(
    FIGURE_SCALE,
    winged ? MAX_WINGSPAN / size.x : MAX_WIDTH / Math.max(size.x, size.z),
  );
  return { body, parts, scale, height: size.y * scale };
}
