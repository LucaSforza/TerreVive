import type * as THREE from 'three';
import type { GameState, LandType } from '../../model/engine';
import type {
  Quality, SceneEvents, SceneHighlight, V3, Tween, Particle, FloatText,
  LandRec, CreatureRec, HighlightRec,
} from './types';
import type { GroundKind } from './textures';
import type { InstancedRec, FoamFx, RippleFx, PulseFx } from './grass';
import type { Flock, Butterfly } from '../environment/decor';

type Uniform<T> = { value: T };

/**
 * Explicit shared state for one board scene: renderer/camera, mutable
 * scene state, shared materials/textures, environment and stadium
 * registries, board layers, FX helpers and diff state. Model builders
 * receive this object instead of capturing closure variables.
 */
export interface SceneContext {
  container: HTMLElement;
  onCell: (col: number, row: number) => void;
  renderer: THREE.WebGLRenderer;
  canvas: HTMLCanvasElement;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  camTarget: THREE.Vector3;
  // mutable scene state
  currentQuality: Quality;
  animationsEnabled: boolean;
  disposed: boolean;
  firstUpdate: boolean;
  flipped: boolean;
  prevGodHp: [number, number] | null;
  prevWinner: number | null;
  cheerLevel: number;
  cameraShake: number;
  azimuthBase: number;
  azimuthCurrent: number;
  userYaw: number;
  userPitch: number;
  polarCurrent: number;
  distTarget: number;
  distCurrent: number;
  stadiumYawCurrent: number;
  /** HUD-covered screen bands (CSS px), see BoardScene.setInsets. */
  events: SceneEvents;
  playHarvest: (from: THREE.Vector3, to: THREE.Vector3, owner: number, tag: string) => void;
  /** Seconds into the opening camera shot. */
  introT: number;
  insetTop: number;
  insetBottom: number;
  // shared materials and geometries
  gradientMap: THREE.DataTexture;
  matCache: Map<string, THREE.MeshToonMaterial>;
  mat: (color: number, emissive?: number, emissiveIntensity?: number, opacity?: number, flat?: boolean) => THREE.MeshToonMaterial;
  GEO: Record<string, THREE.BufferGeometry>;
  outlineMat: THREE.MeshBasicMaterial;
  hexDiscGeo: THREE.BufferGeometry;
  hexRingGeo: THREE.BufferGeometry;
  hexLineGeo: THREE.BufferGeometry;
  add: (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
    p?: V3,
    s?: V3,
    r?: V3,
    shadow?: boolean,
  ) => THREE.Mesh;
  detail: <T extends THREE.Object3D>(obj: T) => T;
  highOnly: <T extends THREE.Object3D>(obj: T) => T;
  // procedural textures
  ownedTextures: Set<THREE.Texture>;
  ownedMaterials: Set<THREE.Material>;
  canvasTexture: (
    size: number,
    draw: (ctx: CanvasRenderingContext2D, rng: () => number) => void,
    seed?: number,
  ) => THREE.CanvasTexture;
  groundTextures: Record<GroundKind, THREE.CanvasTexture>;
  groundPbr: (kind: GroundKind) => THREE.MeshStandardMaterial;
  groundMat: (kind: GroundKind, tint?: number) => THREE.MeshToonMaterial;
  LAND_GROUND: Record<LandType | 'well' | 'god', GroundKind>;
  // instanced grass and ambient FX registries
  windUniform: Uniform<number>;
  grassGeo: THREE.BufferGeometry;
  dryGrassGeo: THREE.BufferGeometry;
  reedGeo: THREE.BufferGeometry;
  grassMat: THREE.MeshToonMaterial;
  instancedRecs: InstancedRec[];
  inScene: (obj: THREE.Object3D) => boolean;
  makeInstanced: (
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    count: number,
    place: (i: number, matrix: THREE.Matrix4, color: THREE.Color) => void,
    ratios?: Record<Quality, number>,
  ) => THREE.InstancedMesh;
  foamFx: FoamFx[];
  rippleFx: RippleFx[];
  pulseFx: PulseFx[];
  ownedBasic: (color: number, opacity: number) => THREE.MeshBasicMaterial;
  // board layers
  boardGroup: THREE.Group;
  emptyLayer: THREE.Group;
  landLayer: THREE.Group;
  creatureLayer: THREE.Group;
  highlightLayer: THREE.Group;
  fxLayer: THREE.Group;
  hitMeshes: THREE.Mesh[];
  // environment
  sun: THREE.DirectionalLight;
  haloTexture: THREE.CanvasTexture;
  skyUniforms: Record<string, Uniform<unknown>>;
  hemi: THREE.HemisphereLight;
  updateAtmosphere: (dt: number, time: number) => void;
  setAtmosphereQuality: (q: Quality) => void;
  disposeAtmosphere: () => void;
  waterUniforms: {
    uTime: Uniform<number>;
    uDetail: Uniform<number>;
    [key: string]: Uniform<number | THREE.Color | THREE.Vector3>;
  };
  decor: THREE.Group;
  clouds: THREE.Group[];
  flocks: Flock[];
  butterflies: Butterfly[];
  distantIsles: { group: THREE.Group; baseY: number; phase: number }[];
  pollenUniforms: { uTime: Uniform<number> };
  pollenGeo: THREE.BufferGeometry;
  pollen: THREE.Points;
  pollenCount: number;
  // stadium
  stadium: THREE.Group;
  crowdUniforms: { uCrowdTime: Uniform<number>; uCheer: Uniform<number> };
  stadiumFlames: { mesh: THREE.Mesh; phase: number; baseScale: THREE.Vector3 }[];
  stadiumBanners: { mesh: THREE.Mesh; phase: number; baseRotY: number }[];
  stadiumFlags: { mesh: THREE.Mesh; phase: number; baseRotY: number }[];
  // tweens / particles / floating texts
  tweens: Tween[];
  particles: Particle[];
  particleMats: Map<number, THREE.MeshBasicMaterial>;
  floatTexts: FloatText[];
  addTween: (tag: string, dur: number, step: (k: number) => void, done?: () => void, delay?: number) => void;
  cancelTweens: (tag: string) => void;
  finishAllTweens: () => void;
  stepTweens: (dt: number) => void;
  spawnParticles: (
    pos: THREE.Vector3, color: number, count: number, speed: number,
    up: number, size: number, life: number, accelY?: number,
  ) => void;
  spawnFloatText: (pos: THREE.Vector3, text: string, color: string, scaleMul?: number) => void;
  cheer: (strength: number) => void;
  shakeCamera: (amount: number) => void;
  disposeFloatText: (ft: FloatText) => void;
  // diff state
  update: (
    state: GameState,
    opts: { highlights: SceneHighlight[]; flipped: boolean; animations: boolean },
  ) => void;
  lands: Map<string, LandRec>;
  creatures: Map<number, CreatureRec>;
  dying: CreatureRec[];
  highlights: Map<string, HighlightRec>;
  wellActive: Map<string, number | null>;
  sharedGeos: Set<THREE.BufferGeometry>;
  // input
  pickCell: (clientX: number, clientY: number) => { col: number; row: number } | null;
  onPointerDown: (e: PointerEvent) => void;
  onPointerMove: (e: PointerEvent) => void;
  onPointerUp: (e: PointerEvent) => void;
  onPointerCancel: (e: PointerEvent) => void;
  onContextMenu: (e: Event) => void;
  // viewport
  resize: () => void;
  setInsets: (top: number, bottom: number) => void;
  setQuality: (q: Quality) => void;
  resizeObserver: ResizeObserver | null;
  // loop
  start: () => void;
  stop: () => void;
}
