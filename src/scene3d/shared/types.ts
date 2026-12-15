import type * as THREE from 'three';
import type { GameState, LandType } from '../../model/engine';
import type { Badge } from './sprites';
import type { WellVisual } from '../models/well';

export type Quality = 'bassa' | 'media' | 'alta';

export interface SceneHighlight {
  col: number;
  row: number;
  kind: 'land' | 'summon' | 'move' | 'attack' | 'event' | 'selected';
}

export interface SceneElixirHarvest {
  col: number;
  row: number;
  targetCol: number;
  targetRow: number;
  owner: number;
}

export interface BoardScene {
  update(
    state: GameState,
    opts: {
      highlights: SceneHighlight[];
      flipped: boolean;
      animations: boolean;
      elixirHarvests?: SceneElixirHarvest[];
    },
  ): void;
  setQuality(q: Quality): void;
  /** Cell under a screen point (exact raycasting), or null. */
  pickCell(clientX: number, clientY: number): { col: number; row: number } | null;
  resize(): void;
  /**
   * Screen area covered by the HUD (CSS px from the top and bottom edges).
   * The canvas stays full-screen; the board is framed in the free band
   * between the insets (camera view offset).
   */
  setInsets(top: number, bottom: number): void;
  dispose(): void;
}

/** Scene → UI notifications (for HUD animations). */
export interface SceneEvents {
  /** Elixir absorbed by a creature at this screen point (CSS px). */
  onElixir?(e: { x: number; y: number; owner: number }): void;
}

export interface Tween {
  elapsed: number;
  delay: number;
  dur: number;
  tag: string;
  step: (k: number) => void;
  done?: () => void;
}

export interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  accelY: number;
  life: number;
  maxLife: number;
  size: number;
}

export interface FloatText {
  sprite: THREE.Sprite;
  life: number;
  maxLife: number;
  baseScale: number;
}

export interface FlashMat {
  mat: THREE.MeshToonMaterial;
  emissive: THREE.Color;
  intensity: number;
}

export interface CreatureRec {
  uid: number;
  defId: string;
  owner: number;
  col: number;
  row: number;
  group: THREE.Group;
  body: THREE.Group;
  badge: Badge;
  bubble: THREE.Mesh;
  atkShown: number;
  hp: number;
  maxHp: number;
  shieldUp: boolean;
  attacksLeft: number;
  flash: number;
  shake: number;
  mats: FlashMat[];
  wings: THREE.Object3D[];
  tail: THREE.Object3D | null;
  phase: number;
  baseScale: number;
  visualScale: number;
  squash: number;
  hover: boolean;
  idleAmp: number;
  lunge: THREE.Vector3;
  dead: boolean;
}

export interface LandRec {
  key: string;
  kind: LandType | 'well' | 'god';
  owner: number | null;
  col: number;
  row: number;
  group: THREE.Group;
  baseY: number;
  phase: number;
  /** Elixir well dome (wells only). */
  well?: WellVisual;
  /** Charge state read from the engine (undefined = first update). */
  charged?: boolean;
  orb?: THREE.Object3D;
  halo?: THREE.Object3D;
  badge?: Badge;
  shake: number;
}

export interface HighlightRec {
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  discMat: THREE.MeshBasicMaterial;
  kind: SceneHighlight['kind'];
}

export type V3 = [number, number, number];
