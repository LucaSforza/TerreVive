// Scena 3D di Terre Vive: plancia esagonale come arcipelago di isolette
// fluttuanti dentro uno stadio ellittico, in stile cartoon storybook.
// Primitive Three.js, texture procedurali su canvas. Creature, dèi e
// stadio sono modelli 3D veri (geometrie Three.js modellate).
import * as THREE from 'three';
import {
  COLS,
  ROWS,
  GOD_POS,
  WELLS,
  neighbors,
  effectiveAtk,
  type Creature,
  type GameState,
  type LandType,
} from './engine';
import { CARD_BY_ID, type CardDef } from './cards';


export type Quality = 'bassa' | 'media' | 'alta';

export interface SceneHighlight {
  col: number;
  row: number;
  kind: 'land' | 'summon' | 'move' | 'attack' | 'event' | 'selected';
}

export interface BoardScene {
  update(
    state: GameState,
    opts: { highlights: SceneHighlight[]; flipped: boolean; animations: boolean },
  ): void;
  setQuality(q: Quality): void;
  /** Cella sotto un punto schermo (raycasting esatto), o null. */
  pickCell(clientX: number, clientY: number): { col: number; row: number } | null;
  resize(): void;
  dispose(): void;
}

// ---------- costanti di layout ----------

const HEX_R = 1;
const SQRT3 = Math.sqrt(3);
const TOP_Y = 0.46; // quota della superficie di un'isola
const OWNER_COLORS = [0xe8c872, 0xb48ce8]; // oro giocatore 0, viola giocatore 1
const OWNER_CSS = ['#e8c872', '#b48ce8'];

const HIGHLIGHT_COLORS: Record<SceneHighlight['kind'], number> = {
  land: 0x63d95e,
  summon: 0xffc93c,
  move: 0x4fc3e8,
  attack: 0xff5347,
  event: 0xb48ce8,
  selected: 0xffffff,
};
const HIGHLIGHT_PRIORITY: Record<SceneHighlight['kind'], number> = {
  move: 1,
  land: 2,
  summon: 3,
  event: 4,
  attack: 5,
  selected: 6,
};

interface Palette {
  body: number;
  accent: number;
  dark: number;
  light: number;
  glow: number;
}

const ELEMENT_PALETTE: Record<LandType, Palette> = {
  neutra: { body: 0xc9a06b, accent: 0x9c6b3f, dark: 0x5b3d28, light: 0xf2dfba, glow: 0xffd98a },
  fuoco: { body: 0xd95f33, accent: 0xffb347, dark: 0x6e2b1f, light: 0xffd9a8, glow: 0xff7a2a },
  acqua: { body: 0x3d8fc4, accent: 0x8fe3dd, dark: 0x20506e, light: 0xd8f4f2, glow: 0x54e0d2 },
  natura: { body: 0x5da653, accent: 0xa8d86e, dark: 0x2f5d33, light: 0xe4f2c4, glow: 0xb8e986 },
  deserto: { body: 0xd9b36a, accent: 0xb4763b, dark: 0x7a5527, light: 0xf7e7bd, glow: 0xffcf6e },
};

// ---------- utilità ----------

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const easeOutCubic = (k: number): number => 1 - Math.pow(1 - k, 3);
const easeInCubic = (k: number): number => k * k * k;
const easeOutBack = (k: number): number => {
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
};
const easeInOut = (k: number): number => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

/** RNG deterministico (mulberry32) per props stabili tra un update e l'altro. */
function seededRng(seed: number): () => number {
  let t = seed | 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function cellSeed(col: number, row: number, salt: number): number {
  return (Math.imul(col + 1, 73856093) ^ Math.imul(row + 1, 19349663) ^ Math.imul(salt + 7, 83492791)) | 0;
}

/** Coordinate mondo del centro cella (offset odd-r, esagoni pointy-top). */
function cellPos(col: number, row: number): THREE.Vector3 {
  const x = SQRT3 * HEX_R * (col + 0.5 * (row & 1)) - SQRT3 * HEX_R * 3.25;
  const z = 1.5 * HEX_R * row - 1.5 * HEX_R * ((ROWS - 1) / 2);
  return new THREE.Vector3(x, 0, z);
}

const cellKey = (col: number, row: number): string => `${col},${row}`;

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

interface Badge {
  sprite: THREE.Sprite;
  draw(atk: number, hp: number, maxHp: number, structure: boolean, atkBuffed: boolean): void;
  dispose(): void;
}

/** Badge attacco/vita: pillola scura con bordo del proprietario, sempre leggibile. */
function makeBadge(owner: number): Badge {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.08, 0.54, 1);
  sprite.renderOrder = 20;
  sprite.raycast = () => undefined;

  const draw: Badge['draw'] = (atk, hp, maxHp, structure, atkBuffed) => {
    ctx.clearRect(0, 0, 256, 128);
    roundedRect(ctx, 22, 30, 212, 68, 34);
    ctx.fillStyle = 'rgba(43,32,24,0.88)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = OWNER_CSS[owner] ?? '#ffffff';
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    if (structure) {
      ctx.font = '700 40px system-ui, sans-serif';
      ctx.fillStyle = '#ff8a7a';
      ctx.fillText('♥', 96, 66);
      ctx.font = '800 46px system-ui, sans-serif';
      ctx.fillStyle = hp < maxHp ? '#ff9d8a' : '#ffffff';
      ctx.fillText(String(hp), 148, 66);
    } else {
      ctx.font = '700 34px system-ui, sans-serif';
      ctx.fillStyle = '#ffd98a';
      ctx.fillText('⚔', 56, 66);
      ctx.font = '800 46px system-ui, sans-serif';
      ctx.fillStyle = atkBuffed ? '#ffd24d' : '#ffffff';
      ctx.fillText(String(atk), 96, 66);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(126, 44, 3, 40);
      ctx.font = '700 36px system-ui, sans-serif';
      ctx.fillStyle = '#ff8a7a';
      ctx.fillText('♥', 156, 66);
      ctx.font = '800 46px system-ui, sans-serif';
      ctx.fillStyle = hp < maxHp ? '#ff9d8a' : '#ffffff';
      ctx.fillText(String(hp), 198, 66);
    }
    texture.needsUpdate = true;
  };

  return {
    sprite,
    draw,
    dispose() {
      texture.dispose();
      material.dispose();
    },
  };
}

/** Sprite di testo flottante (danni/cure). */
function makeTextSprite(text: string, color: string, scaleMul = 1): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 16;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(43,32,24,0.95)';
  ctx.strokeText(text, 128, 66);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 66);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.4 * scaleMul, 0.7 * scaleMul, 1);
  sprite.renderOrder = 30;
  sprite.raycast = () => undefined;
  return sprite;
}

type Silhouette = 'quadrupede' | 'volatile' | 'umanoide' | 'struttura';

function silhouetteOf(def: CardDef): Silhouette {
  if (def.type === 'struttura' || def.keywords.includes('struttura')) return 'struttura';
  if (def.keywords.includes('volo')) return 'volatile';
  if (/orso|cinghiale|lupo|scorpione|tartaruga|serpente|leviatano|cavaliere|bruto|colosso|golem|albero|cervo|salamandra|kraken|tasso|sciacallo/.test(def.id)) {
    return 'quadrupede';
  }
  if (def.element === 'natura' && def.hp >= 9) return 'quadrupede';
  return 'umanoide';
}

const FALLBACK_DEF: CardDef = {
  id: 'sconosciuta',
  name: 'Creatura',
  element: 'neutra',
  type: 'creatura',
  cost: 1,
  req: 0,
  atk: 1,
  hp: 1,
  keywords: [],
  emoji: '',
  text: '',
};

// ---------- tipi interni ----------

interface Tween {
  elapsed: number;
  delay: number;
  dur: number;
  tag: string;
  step: (k: number) => void;
  done?: () => void;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  accelY: number;
  life: number;
  maxLife: number;
  size: number;
}

interface FloatText {
  sprite: THREE.Sprite;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface FlashMat {
  mat: THREE.MeshToonMaterial;
  emissive: THREE.Color;
  intensity: number;
}

interface CreatureRec {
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

interface LandRec {
  key: string;
  kind: LandType | 'well' | 'god';
  owner: number | null;
  col: number;
  row: number;
  group: THREE.Group;
  baseY: number;
  phase: number;
  crystals?: THREE.Group;
  /** Sfera di elisir sopra il cristallo del pozzo (carica visibile). */
  elixir?: THREE.Group;
  elixirHaloMat?: THREE.SpriteMaterial;
  /** Stato carica letto dal motore (undefined = primo update). */
  charged?: boolean;
  wellGlow?: THREE.PointLight;
  wellCrystalMat?: THREE.MeshToonMaterial;
  orb?: THREE.Object3D;
  halo?: THREE.Object3D;
  badge?: Badge;
  shake: number;
}

interface HighlightRec {
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  discMat: THREE.MeshBasicMaterial;
  kind: SceneHighlight['kind'];
}

type V3 = [number, number, number];

// ---------- creazione scena ----------

export function createBoardScene(
  container: HTMLElement,
  onCell: (col: number, row: number) => void,
  quality: Quality,
): BoardScene | null {
  const rendererOrNull = ((): THREE.WebGLRenderer | null => {
    try {
      const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      if (!r.getContext()) return null;
      return r;
    } catch {
      return null;
    }
  })();
  if (!rendererOrNull) return null;
  const renderer: THREE.WebGLRenderer = rendererOrNull;

  let currentQuality: Quality = quality;
  let animationsEnabled = true;
  let disposed = false;
  let firstUpdate = true;
  let flipped = false;
  let prevGodHp: [number, number] | null = null;
  let prevWinner: number | null = null;
  let cheerLevel = 0; // esultanza pubblico 0..~1.6, decade in tick
  let cameraShake = 0; // ampiezza shake camera, decade in tick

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

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd9edf0, 34, 84);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 220);
  const camTarget = new THREE.Vector3(0, 0.3, 0);
  let azimuthBase = 0; // 0 = giocatore 0 in basso, PI = ribaltata
  let azimuthCurrent = 0;
  let userYaw = 0;
  let userPitch = 0;
  let polarCurrent = 0.85;
  let distTarget = 20;
  let distCurrent = 20;

  // ----- materiali e geometrie condivisi -----
  const gradientData = new Uint8Array([100, 165, 220, 255]);
  const gradientMap = new THREE.DataTexture(gradientData, 4, 1, THREE.RedFormat);
  gradientMap.minFilter = THREE.NearestFilter;
  gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.generateMipmaps = false;
  gradientMap.needsUpdate = true;

  const matCache = new Map<string, THREE.MeshToonMaterial>();
  function mat(color: number, emissive = 0, emissiveIntensity = 0, opacity = 1, flat = false): THREE.MeshToonMaterial {
    const key = `${color}|${emissive}|${emissiveIntensity}|${opacity}|${flat ? 1 : 0}`;
    let m = matCache.get(key);
    if (!m) {
      m = new THREE.MeshToonMaterial({
        color,
        emissive,
        emissiveIntensity,
        gradientMap,
        transparent: opacity < 1,
        opacity,
      });
      void flat; // MeshToonMaterial non supporta flatShading: le rocce usano geometrie non indicizzate
      matCache.set(key, m);
    }
    return m;
  }

  // geometria non indicizzata con normali per-faccia: aspetto roccioso sfaccettato
  const flatGeo = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    g.dispose();
    return flat;
  };

  const GEO = {
    sphere: new THREE.SphereGeometry(1, 18, 14),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 14),
    cone: new THREE.ConeGeometry(1, 1, 12),
    box: new THREE.BoxGeometry(1, 1, 1),
    capsule: new THREE.CapsuleGeometry(0.5, 1, 4, 12),
    octa: new THREE.OctahedronGeometry(1),
    hexTop: new THREE.CylinderGeometry(0.94, 0.86, 0.36, 6),
    hexRock: flatGeo(new THREE.CylinderGeometry(0.86, 0.16, 1.15, 6)),
    hexBand: new THREE.CylinderGeometry(0.955, 0.955, 0.1, 6, 1, true),
    hit: new THREE.CylinderGeometry(0.98, 0.98, 0.3, 6),
    disc: new THREE.CylinderGeometry(1, 1, 1, 24),
    torus: new THREE.TorusGeometry(1, 0.09, 8, 28),
    particle: new THREE.SphereGeometry(1, 8, 6),
    rock: flatGeo(new THREE.IcosahedronGeometry(1, 0)),
    plane: new THREE.PlaneGeometry(1, 1),
    circle: new THREE.CircleGeometry(1, 28),
  };

  // Contorno scuro delle figurine: materiale condiviso (guscio BackSide).
  const outlineMat = new THREE.MeshBasicMaterial({ color: 0x33241a, side: THREE.BackSide });
  outlineMat.userData.shared = true;

  function hexShape(radius: number): THREE.Shape {
    const shape = new THREE.Shape();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 3;
      const x = Math.cos(a) * radius;
      const y = Math.sin(a) * radius;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    return shape;
  }
  const hexDiscGeo = new THREE.ShapeGeometry(hexShape(0.92));
  hexDiscGeo.rotateX(-Math.PI / 2);
  const hexRingShape = hexShape(0.99);
  const hole = new THREE.Path();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 3;
    const x = Math.cos(a) * 0.84;
    const y = Math.sin(a) * 0.84;
    if (i === 0) hole.moveTo(x, y);
    else hole.lineTo(x, y);
  }
  hole.closePath();
  hexRingShape.holes.push(hole);
  const hexRingGeo = new THREE.ShapeGeometry(hexRingShape);
  hexRingGeo.rotateX(-Math.PI / 2);

  const hexLineGeo = ((): THREE.BufferGeometry => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3; // vertice verso +z, come CylinderGeometry a 6 lati
      pts.push(new THREE.Vector3(Math.sin(a) * 0.92, 0, Math.cos(a) * 0.92));
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  })();

  function add(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
    p: V3 = [0, 0, 0],
    s: V3 = [1, 1, 1],
    r: V3 = [0, 0, 0],
    shadow = true,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(p[0], p[1], p[2]);
    mesh.scale.set(s[0], s[1], s[2]);
    mesh.rotation.set(r[0], r[1], r[2]);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    parent.add(mesh);
    return mesh;
  }

  /** Marca un sottoalbero come dettaglio: nascosto in qualità bassa. */
  function detail<T extends THREE.Object3D>(obj: T): T {
    obj.userData.detail = true;
    obj.visible = currentQuality !== 'bassa';
    return obj;
  }

  /** Marca un sottoalbero come extra: visibile solo in qualità alta. */
  function highOnly<T extends THREE.Object3D>(obj: T): T {
    obj.userData.highOnly = true;
    obj.visible = currentQuality === 'alta';
    return obj;
  }

  // ----- texture procedurali su canvas (erba, sabbia, roccia, terra) -----
  const ownedTextures = new Set<THREE.Texture>();
  const ownedMaterials = new Set<THREE.Material>();

  function canvasTexture(
    size: number,
    draw: (ctx: CanvasRenderingContext2D, rng: () => number) => void,
    seed = 7,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    draw(ctx, seededRng(seed));
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    ownedTextures.add(texture);
    return texture;
  }

  function blotches(
    ctx: CanvasRenderingContext2D,
    rng: () => number,
    size: number,
    count: number,
    colors: string[],
    rMin: number,
    rMax: number,
    alpha: number,
  ): void {
    for (let i = 0; i < count; i++) {
      ctx.globalAlpha = alpha * (0.5 + rng() * 0.5);
      ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
      const r = rMin + rng() * (rMax - rMin);
      ctx.beginPath();
      ctx.ellipse(rng() * size, rng() * size, r, r * (0.45 + rng() * 0.5), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function speckles(
    ctx: CanvasRenderingContext2D,
    rng: () => number,
    size: number,
    count: number,
    colors: string[],
    rMin: number,
    rMax: number,
  ): void {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
      ctx.globalAlpha = 0.35 + rng() * 0.6;
      const r = rMin + rng() * (rMax - rMin);
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  type GroundKind = 'erba' | 'erba-scura' | 'erba-acqua' | 'sabbia' | 'roccia' | 'terra' | 'basalto';
  const groundTextures: Record<GroundKind, THREE.CanvasTexture> = {
    erba: canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#7cc45c';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 42, ['#8fd16a', '#6db452', '#a5dd7e', '#5da34a'], 18, 58, 0.5);
      speckles(ctx, rng, 256, 260, ['#ffffff', '#ffe98a', '#ffb7d5'], 0.8, 1.8);
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 900; i++) {
        const x = rng() * 256;
        const y = rng() * 256;
        ctx.strokeStyle = ['#4f9e44', '#93d96f', '#6fbf57', '#b5e88f'][Math.floor(rng() * 4)];
        ctx.globalAlpha = 0.5 + rng() * 0.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 5, y - 4 - rng() * 7);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }, 101),
    'erba-scura': canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#4f9e57';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 46, ['#3e8b4f', '#63b86a', '#2f7d46', '#7cc47a'], 16, 54, 0.55);
      speckles(ctx, rng, 256, 200, ['#d8f2a8', '#ffb7d5', '#ffffff'], 0.8, 1.7);
      ctx.lineWidth = 1.7;
      for (let i = 0; i < 1000; i++) {
        const x = rng() * 256;
        const y = rng() * 256;
        ctx.strokeStyle = ['#2f7d46', '#63b86a', '#8fd16a', '#3e8b4f'][Math.floor(rng() * 4)];
        ctx.globalAlpha = 0.5 + rng() * 0.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 5, y - 4 - rng() * 8);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }, 102),
    'erba-acqua': canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#7fc9a8';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 40, ['#93d8b4', '#63b894', '#b5e8c8', '#e8ddae'], 16, 52, 0.5);
      speckles(ctx, rng, 256, 240, ['#ffffff', '#c8f2e8', '#ffe98a'], 0.8, 1.8);
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 700; i++) {
        const x = rng() * 256;
        const y = rng() * 256;
        ctx.strokeStyle = ['#4fae8b', '#93d8b4', '#63c4a0'][Math.floor(rng() * 3)];
        ctx.globalAlpha = 0.5 + rng() * 0.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 6, y - 5 - rng() * 8);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }, 103),
    sabbia: canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#eccf8a';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 36, ['#f7e3ac', '#e0bd72', '#f2d492'], 20, 62, 0.5);
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 26; i++) {
        const y = rng() * 256;
        ctx.strokeStyle = rng() > 0.5 ? 'rgba(196,152,84,0.55)' : 'rgba(255,244,200,0.7)';
        ctx.beginPath();
        for (let x = -10; x <= 266; x += 14) {
          const yy = y + Math.sin(x * 0.05 + i) * 5;
          if (x === -10) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      speckles(ctx, rng, 256, 700, ['#c9a35e', '#fff2c8', '#b4763b'], 0.6, 1.6);
    }, 104),
    roccia: canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#9a7d63';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 40, ['#8a6f5c', '#b08f6e', '#7a5f4c', '#c2a37e'], 16, 56, 0.55);
      ctx.lineWidth = 2;
      for (let i = 0; i < 34; i++) {
        let x = rng() * 256;
        let y = rng() * 256;
        ctx.strokeStyle = 'rgba(74,54,40,0.5)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x += (rng() - 0.5) * 56;
          y += (rng() - 0.5) * 56;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      speckles(ctx, rng, 256, 420, ['#6e5540', '#cbb08c', '#5d4634'], 0.8, 2.4);
    }, 105),
    terra: canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#c9a86e';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 38, ['#b8945a', '#dcbc84', '#a87f4c', '#8fce62'], 16, 54, 0.45);
      speckles(ctx, rng, 256, 520, ['#8a6a3e', '#f2dfba', '#6db452'], 0.8, 2.2);
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 380; i++) {
        const x = rng() * 256;
        const y = rng() * 256;
        ctx.strokeStyle = rng() > 0.45 ? '#6db452' : '#93d96f';
        ctx.globalAlpha = 0.55 + rng() * 0.45;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 5, y - 3 - rng() * 6);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }, 106),
    basalto: canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#3d2c26';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 42, ['#2e201c', '#4c342c', '#5d4234', '#241a16'], 16, 56, 0.65);
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 22; i++) {
        let x = rng() * 256;
        let y = rng() * 256;
        ctx.strokeStyle = rng() > 0.4 ? 'rgba(255,106,38,0.85)' : 'rgba(255,170,60,0.8)';
        ctx.shadowColor = 'rgba(255,90,26,0.9)';
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x += (rng() - 0.5) * 64;
          y += (rng() - 0.5) * 64;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      speckles(ctx, rng, 256, 360, ['#2e201c', '#8a6550', '#ffb347'], 0.8, 2.2);
    }, 107),
  };

  const groundMatCache = new Map<string, THREE.MeshToonMaterial>();
  function groundMat(kind: GroundKind, tint = 0xffffff): THREE.MeshToonMaterial {
    const key = `${kind}|${tint}`;
    let m = groundMatCache.get(key);
    if (!m) {
      m = new THREE.MeshToonMaterial({ map: groundTextures[kind], color: tint, gradientMap });
      groundMatCache.set(key, m);
      ownedMaterials.add(m);
    }
    return m;
  }

  const LAND_GROUND: Record<LandType | 'well' | 'god', GroundKind> = {
    neutra: 'erba',
    natura: 'erba-scura',
    fuoco: 'basalto',
    acqua: 'erba-acqua',
    deserto: 'sabbia',
    well: 'terra',
    god: 'terra',
  };

  // ----- erba instanced con vento (shader) -----
  const windUniform = { value: 0 };
  function makeBladeGeometry(
    blades: number,
    height: number,
    width: number,
    baseColor: THREE.Color,
    tipColor: THREE.Color,
    seed: number,
  ): THREE.BufferGeometry {
    const rng = seededRng(seed);
    const positions: number[] = [];
    const colors: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    for (let i = 0; i < blades; i++) {
      const a = (i / blades) * Math.PI * 2 + rng() * 0.7;
      const lean = 0.25 + rng() * 0.55;
      const h = height * (0.75 + rng() * 0.55);
      const ox = Math.cos(a) * 0.035 * rng();
      const oz = Math.sin(a) * 0.035 * rng();
      const px = Math.cos(a + Math.PI / 2) * width;
      const pz = Math.sin(a + Math.PI / 2) * width;
      const tipX = ox + Math.cos(a) * lean * h * 0.55;
      const tipZ = oz + Math.sin(a) * lean * h * 0.55;
      positions.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, tipX, h, tipZ);
      colors.push(baseColor.r, baseColor.g, baseColor.b, baseColor.r, baseColor.g, baseColor.b, tipColor.r, tipColor.g, tipColor.b);
      for (let j = 0; j < 3; j++) normals.push(0, 1, 0);
      uvs.push(0, 0, 1, 0, 0.5, 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return geo;
  }

  function windMaterial(): THREE.MeshToonMaterial {
    const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap, side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniform;
      shader.vertexShader = `uniform float uWindTime;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        [
          '#include <begin_vertex>',
          '#ifdef USE_INSTANCING',
          '  float windPhase = instanceMatrix[3][0] * 2.7 + instanceMatrix[3][2] * 3.4;',
          '#else',
          '  float windPhase = 0.0;',
          '#endif',
          '  float windBend = uv.y * uv.y;',
          '  transformed.x += sin(uWindTime * 2.3 + windPhase) * 0.05 * windBend;',
          '  transformed.z += cos(uWindTime * 1.7 + windPhase * 1.3) * 0.035 * windBend;',
        ].join('\n'),
      );
    };
    m.customProgramCacheKey = () => 'terre-vive-wind';
    ownedMaterials.add(m);
    return m;
  }

  const grassGeo = makeBladeGeometry(7, 0.21, 0.032, new THREE.Color(0x3e8b3a), new THREE.Color(0xa8e063), 201);
  const dryGrassGeo = makeBladeGeometry(6, 0.26, 0.022, new THREE.Color(0xb08a3e), new THREE.Color(0xf2d98a), 202);
  const reedGeo = makeBladeGeometry(5, 0.52, 0.026, new THREE.Color(0x2f7d5a), new THREE.Color(0x8fe3a8), 203);
  const grassMat = windMaterial();

  interface InstancedRec {
    mesh: THREE.InstancedMesh;
    max: number;
    ratios: Record<Quality, number>;
  }
  const instancedRecs: InstancedRec[] = [];
  const QUALITY_RATIOS: Record<Quality, number> = { bassa: 0.1, media: 0.45, alta: 1 };

  function inScene(obj: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur === scene) return true;
      cur = cur.parent;
    }
    return false;
  }

  function makeInstanced(
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    count: number,
    place: (i: number, matrix: THREE.Matrix4, color: THREE.Color) => void,
    ratios: Record<Quality, number> = QUALITY_RATIOS,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, material, count);
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color(1, 1, 1);
    let colored = false;
    for (let i = 0; i < count; i++) {
      color.setRGB(1, 1, 1);
      place(i, matrix, color);
      mesh.setMatrixAt(i, matrix);
      if (color.r !== 1 || color.g !== 1 || color.b !== 1) colored = true;
      mesh.setColorAt(i, color);
    }
    if (!colored && mesh.instanceColor) mesh.instanceColor = null;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.raycast = () => undefined;
    mesh.computeBoundingSphere();
    mesh.count = Math.max(0, Math.round(count * ratios[currentQuality]));
    instancedRecs.push({ mesh, max: count, ratios });
    return mesh;
  }

  // ----- effetti ambientali animati registrati (schiuma, lava, increspature) -----
  interface FoamFx { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number; baseScale: number; baseOpacity: number; root: THREE.Object3D }
  interface RippleFx { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number; baseScale: number; root: THREE.Object3D }
  interface PulseFx { mat: THREE.MeshToonMaterial; phase: number; base: number; amp: number; root: THREE.Object3D }
  const foamFx: FoamFx[] = [];
  const rippleFx: RippleFx[] = [];
  const pulseFx: PulseFx[] = [];

  function ownedBasic(color: number, opacity: number): THREE.MeshBasicMaterial {
    const m = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    m.userData.disposeWithGroup = true;
    return m;
  }

  // ----- luci: sole caldo + riempimento cielo -----
  const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x5d8f5a, 1.0);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0ae, 2.35);
  sun.position.set(10, 16, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -11;
  sun.shadow.camera.right = 11;
  sun.shadow.camera.top = 11;
  sun.shadow.camera.bottom = -11;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 46;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0x9fd4ff, 0.45);
  fill.position.set(-12, 9, -10);
  scene.add(fill);

  // ----- cielo: gradiente azzurro -> caldo, sole visibile con alone -----
  const SUN_VISUAL_POS = new THREE.Vector3(34, 17, -58);
  const skyUniforms = {
    top: { value: new THREE.Color(0x2f8fd0) },
    mid: { value: new THREE.Color(0xa8dcf2) },
    horizon: { value: new THREE.Color(0xffe3b0) },
    bottom: { value: new THREE.Color(0x2e7f86) },
    sunDir: { value: SUN_VISUAL_POS.clone().normalize() },
    sunColor: { value: new THREE.Color(0xffd98a) },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(95, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader:
        'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 bottom;',
        'uniform vec3 sunDir; uniform vec3 sunColor; varying vec3 vDir;',
        'void main(){ vec3 dir = normalize(vDir); float h = dir.y;',
        ' vec3 c = h > 0.22 ? mix(mid, top, smoothstep(0.22, 0.75, h))',
        '        : h > 0.0 ? mix(horizon, mid, smoothstep(0.0, 0.22, h))',
        '        : mix(bottom, horizon, smoothstep(-0.5, 0.0, h));',
        ' float s = max(dot(dir, sunDir), 0.0);',
        ' c += sunColor * (pow(s, 220.0) * 0.85 + pow(s, 18.0) * 0.28 + pow(s, 4.0) * 0.10);',
        ' gl_FragColor = vec4(c, 1.0); }',
      ].join('\n'),
    }),
  );
  sky.raycast = () => undefined;
  sky.renderOrder = -10;
  scene.add(sky);

  const sunGroup = new THREE.Group();
  sunGroup.position.copy(SUN_VISUAL_POS);
  sunGroup.lookAt(0, 2, 0);
  const haloTexture = canvasTexture(256, (ctx) => {
    const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
    grad.addColorStop(0, 'rgba(255,244,200,0.95)');
    grad.addColorStop(0.28, 'rgba(255,214,130,0.55)');
    grad.addColorStop(0.62, 'rgba(255,190,110,0.18)');
    grad.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }, 301);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: haloTexture, transparent: true, depthWrite: false, fog: false }),
  );
  halo.scale.set(30, 30, 1);
  halo.raycast = () => undefined;
  sunGroup.add(halo);
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 40),
    new THREE.MeshBasicMaterial({ color: 0xfff0b8, fog: false, toneMapped: false }),
  );
  sunDisc.raycast = () => undefined;
  sunGroup.add(sunDisc);
  const sunCore = new THREE.Mesh(
    new THREE.CircleGeometry(2.55, 40),
    new THREE.MeshBasicMaterial({ color: 0xfffbe8, fog: false, toneMapped: false }),
  );
  sunCore.position.z = 0.05;
  sunCore.raycast = () => undefined;
  sunGroup.add(sunCore);
  scene.add(sunGroup);

  // ----- acqua: shader con onde, riflesso del sole e scintillii -----
  const waterUniforms = {
    uTime: { value: 0 },
    uDetail: { value: currentQuality === 'bassa' ? 0 : currentQuality === 'media' ? 0.6 : 1 },
    uDeep: { value: new THREE.Color(0x14708f) },
    uShallow: { value: new THREE.Color(0x35c4bc) },
    uSky: { value: new THREE.Color(0xbfe8f7) },
    uSunDir: { value: SUN_VISUAL_POS.clone().normalize() },
    uSunColor: { value: new THREE.Color(0xffdf9e) },
    uFogColor: { value: new THREE.Color(0xd9edf0) },
  };
  const waterGeo = new THREE.PlaneGeometry(120, 120, 96, 96);
  const water = new THREE.Mesh(
    waterGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: waterUniforms,
      vertexShader: [
        'uniform float uTime;',
        'varying vec3 vWorld; varying vec3 vNormal;',
        'float waveH(vec2 p, float t){',
        '  return sin(p.x * 0.42 + t * 1.25) * 0.055',
        '       + cos(p.y * 0.5 + t * 0.9) * 0.045',
        '       + sin((p.x + p.y) * 0.23 + t * 0.62) * 0.05; }',
        'void main(){',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  float t = uTime;',
        '  float h = waveH(wp.xz, t);',
        '  float e = 0.55;',
        '  float hx = waveH(wp.xz + vec2(e, 0.0), t) - h;',
        '  float hz = waveH(wp.xz + vec2(0.0, e), t) - h;',
        '  wp.y += h;',
        '  vWorld = wp.xyz;',
        '  vNormal = normalize(vec3(-hx / e * 0.55, 1.0, -hz / e * 0.55));',
        '  gl_Position = projectionMatrix * viewMatrix * wp; }',
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime; uniform float uDetail;',
        'uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky;',
        'uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uFogColor;',
        'varying vec3 vWorld; varying vec3 vNormal;',
        'void main(){',
        '  vec3 viewDir = normalize(cameraPosition - vWorld);',
        '  float fresnel = pow(1.0 - max(dot(viewDir, vNormal), 0.0), 2.2);',
        '  float radial = smoothstep(46.0, 8.0, length(vWorld.xz));',
        '  vec3 col = mix(uDeep, uShallow, radial * 0.75 + 0.18);',
        '  col = mix(col, uSky, 0.16 + fresnel * 0.5);',
        '  float ripple = sin(vWorld.x * 6.3 + uTime * 1.7) * sin(vWorld.z * 5.4 - uTime * 1.35);',
        '  float sparkle = smoothstep(0.965, 0.999, ripple) * (0.03 + uDetail * 0.15);',
        '  col += vec3(1.0, 0.85, 0.5) * sparkle;',
        '  vec3 refl = reflect(-uSunDir, vNormal);',
        '  float spec = pow(max(dot(refl, viewDir), 0.0), 150.0);',
        '  col += uSunColor * spec * 0.8;',
        '  float fleck = sin(vWorld.x * 9.7 + uTime * 0.9) * sin(vWorld.z * 8.6 - uTime * 0.7);',
        '  col += vec3(1.0, 0.92, 0.72) * smoothstep(0.986, 1.0, fleck) * 0.05 * uDetail;',
        '  float dist = length(cameraPosition - vWorld);',
        '  col = mix(col, uFogColor, smoothstep(36.0, 86.0, dist));',
        '  gl_FragColor = vec4(col, 0.96); }',
      ].join('\n'),
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.06;
  water.raycast = () => undefined;
  scene.add(water);
  const deep = new THREE.Mesh(
    new THREE.CircleGeometry(70, 40),
    new THREE.MeshBasicMaterial({ color: 0x1a6a78 }),
  );
  deep.rotation.x = -Math.PI / 2;
  deep.position.y = -0.55;
  deep.raycast = () => undefined;
  scene.add(deep);

  // ----- decorazioni lontane: nuvole, uccelli, isole, montagne, farfalle -----
  const decor = new THREE.Group();
  scene.add(decor);
  const clouds: THREE.Group[] = [];
  interface Bird { group: THREE.Group; left: THREE.Mesh; right: THREE.Mesh; phase: number }
  interface Flock { group: THREE.Group; birds: Bird[]; angle: number; radius: number; height: number; speed: number; center: THREE.Vector3 }
  const flocks: Flock[] = [];
  interface Butterfly { group: THREE.Group; left: THREE.Mesh; right: THREE.Mesh; phase: number; radius: number; height: number; speed: number }
  const butterflies: Butterfly[] = [];
  const distantIsles: { group: THREE.Group; baseY: number; phase: number }[] = [];

  {
    const rng = seededRng(4242);
    const cloudTopMat = mat(0xffffff, 0xffffff, 0.18, 0.88);
    const cloudShadeMat = mat(0xcfe0f2, 0, 0, 0.86);
    for (let i = 0; i < 11; i++) {
      const cloud = new THREE.Group();
      const puffs = 5 + Math.floor(rng() * 4);
      for (let j = 0; j < puffs; j++) {
        const px = (j - puffs / 2) * 0.78 + (rng() - 0.5) * 0.35;
        const py = Math.sin((j / Math.max(1, puffs - 1)) * Math.PI) * 0.42 + rng() * 0.22;
        const s = 0.75 + rng() * 0.75;
        add(cloud, GEO.sphere, cloudTopMat, [px, py, (rng() - 0.5) * 0.7], [s, s * 0.52, s * 0.72], [0, 0, 0], false);
        add(cloud, GEO.sphere, cloudShadeMat, [px + 0.12, py - 0.3, 0.1], [s * 0.88, s * 0.36, s * 0.62], [0, 0, 0], false);
      }
      const angle = rng() * Math.PI * 2;
      const radius = 36 + rng() * 18;
      const y = 15 + rng() * 7;
      cloud.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      cloud.scale.setScalar(0.8 + rng() * 0.7);
      cloud.userData.baseX = cloud.position.x;
      cloud.userData.speed = 0.05 + rng() * 0.07;
      cloud.userData.baseY = y;
      cloud.userData.phase = rng() * Math.PI * 2;
      if (i >= 4) detail(cloud);
      decor.add(cloud);
      clouds.push(cloud);
    }

    // montagne lontane con neve, velate dalla foschia
    const mountainMat = mat(0x6fa8a0);
    const mountainMat2 = mat(0x5d94a8);
    const snowMat = mat(0xffffff, 0xffffff, 0.15);
    for (let i = 0; i < 7; i++) {
      const angle = Math.PI + (i / 6 - 0.5) * 2.1 + (rng() - 0.5) * 0.2;
      const radius = 52 + rng() * 14;
      const h = 7 + rng() * 8;
      const mountain = new THREE.Group();
      mountain.position.set(Math.sin(angle) * radius, -0.4, Math.cos(angle) * radius);
      add(mountain, GEO.cone, i % 2 ? mountainMat : mountainMat2, [0, h / 2, 0], [h * 0.62, h, h * 0.62], [0, rng() * 3, 0], false);
      add(mountain, GEO.cone, snowMat, [0, h * 0.86, 0], [h * 0.2, h * 0.3, h * 0.2], [0, rng() * 3, 0], false);
      detail(mountain);
      decor.add(mountain);
    }

    // isole lontane con alberi (alcune fluttuanti con cascata)
    const isleKinds: LandType[] = ['natura', 'neutra', 'deserto', 'natura', 'acqua', 'neutra', 'natura', 'deserto'];
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + rng() * 0.55;
      const radius = 23 + rng() * 11;
      const floating = i % 3 === 2;
      const isle = islandBase(isleKinds[i], null, 0x8a6f5c, rng, { foam: !floating });
      const s = 1.5 + rng() * 1.7;
      isle.scale.setScalar(s);
      const baseY = floating ? 1.6 + rng() * 1.8 : 0;
      isle.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
      isle.rotation.y = rng() * Math.PI * 2;
      const trees = 1 + Math.floor(rng() * 3);
      for (let j = 0; j < trees; j++) {
        const [tx, tz] = edgePos(rng, 0.18, 0.58);
        addTree(isle, tx, tz, 0.95 + rng() * 0.5, j % 2 ? 0x3e8b4f : 0x5da653, rng);
      }
      add(isle, GEO.rock, mat(0x9a8a7a, 0, 0, 1, true), [0.45, TOP_Y + 0.08, 0.3], [0.2, 0.15, 0.18], [rng(), rng() * 3, 0], false);
      if (floating) {
        const fallMat = ownedBasic(0xbfeaff, 0.34);
        const fall = new THREE.Mesh(GEO.plane, fallMat);
        fall.scale.set(0.34, 2.6, 1);
        fall.position.set(0.55, TOP_Y - 1.25, 0.25);
        fall.rotation.y = rng() * Math.PI;
        fall.raycast = () => undefined;
        isle.add(fall);
      }
      if (i >= 3) detail(isle);
      decor.add(isle);
      distantIsles.push({ group: isle, baseY, phase: rng() * Math.PI * 2 });
    }

    // stormi di uccelli lontani: ali a V che sbattono
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, 0.2, 0.62, 0.06, -0.16, 0.1, 0, -0.2], 3),
    );
    wingGeo.computeVertexNormals();
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x33505e, side: THREE.DoubleSide });
    ownedMaterials.add(birdMat);
    for (let f = 0; f < 3; f++) {
      const flockGroup = new THREE.Group();
      const birds: Bird[] = [];
      const count = 5 + f * 2;
      for (let i = 0; i < count; i++) {
        const bird = new THREE.Group();
        const row = Math.ceil(i / 2);
        const sideSign = i === 0 ? 0 : i % 2 === 0 ? 1 : -1;
        bird.position.set(sideSign * row * 0.85, (rng() - 0.5) * 0.35, row * 0.95);
        bird.scale.setScalar(0.8 + rng() * 0.45);
        const bodyMesh = add(bird, GEO.capsule, birdMat, [0, 0, 0], [0.16, 0.42, 0.16], [Math.PI / 2, 0, 0], false);
        bodyMesh.raycast = () => undefined;
        const left = new THREE.Mesh(wingGeo, birdMat);
        left.scale.x = -1;
        left.raycast = () => undefined;
        const right = new THREE.Mesh(wingGeo, birdMat);
        right.raycast = () => undefined;
        bird.add(left, right);
        flockGroup.add(bird);
        birds.push({ group: bird, left, right, phase: rng() * Math.PI * 2 });
      }
      if (f > 0) detail(flockGroup);
      decor.add(flockGroup);
      flocks.push({
        group: flockGroup,
        birds,
        angle: rng() * Math.PI * 2,
        radius: 24 + f * 6 + rng() * 4,
        height: 10.5 + f * 2.2 + rng() * 1.6,
        speed: (0.028 + rng() * 0.014) * (f % 2 ? -1 : 1),
        center: new THREE.Vector3((rng() - 0.5) * 8, 0, -6 - f * 4),
      });
    }

    // farfalle intorno alla plancia
    const butterflyColors = [0xff8fab, 0xffb347, 0xb48ce8, 0x54c8e8, 0xffe066];
    for (let i = 0; i < 5; i++) {
      const group = new THREE.Group();
      const wingMat = new THREE.MeshBasicMaterial({
        color: butterflyColors[i % butterflyColors.length],
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
      });
      wingMat.userData.disposeWithGroup = true;
      const left = new THREE.Mesh(GEO.plane, wingMat);
      left.scale.set(0.17, 0.13, 1);
      left.position.x = -0.085;
      left.raycast = () => undefined;
      const right = new THREE.Mesh(GEO.plane, wingMat);
      right.scale.set(0.17, 0.13, 1);
      right.position.x = 0.085;
      right.raycast = () => undefined;
      const leftPivot = new THREE.Group();
      leftPivot.add(left);
      const rightPivot = new THREE.Group();
      rightPivot.add(right);
      group.add(leftPivot, rightPivot);
      if (i >= 3) highOnly(group);
      else detail(group);
      decor.add(group);
      butterflies.push({
        group,
        left: leftPivot as unknown as THREE.Mesh,
        right: rightPivot as unknown as THREE.Mesh,
        phase: rng() * Math.PI * 2,
        radius: 4.5 + rng() * 4.5,
        height: 1.15 + rng() * 1.1,
        speed: 0.14 + rng() * 0.12,
      });
    }
  }

  // ----- polline / luci ambientali (punti con shader) -----
  const pollenUniforms = { uTime: { value: 0 } };
  const pollenCount = 90;
  const pollenGeo = new THREE.BufferGeometry();
  {
    const rng = seededRng(909);
    const positions = new Float32Array(pollenCount * 3);
    const seeds = new Float32Array(pollenCount);
    for (let i = 0; i < pollenCount; i++) {
      positions[i * 3] = (rng() - 0.5) * 24;
      positions[i * 3 + 1] = 0.5 + rng() * 2.6;
      positions[i * 3 + 2] = (rng() - 0.5) * 20;
      seeds[i] = rng() * Math.PI * 2;
    }
    pollenGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pollenGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  }
  const pollen = new THREE.Points(
    pollenGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: pollenUniforms,
      vertexShader: [
        'uniform float uTime; attribute float aSeed; varying float vTwinkle;',
        'void main(){ vec3 p = position;',
        ' p.x += sin(uTime * 0.35 + aSeed * 3.1) * 0.55;',
        ' p.y += sin(uTime * 0.5 + aSeed * 5.3) * 0.32;',
        ' p.z += cos(uTime * 0.28 + aSeed * 2.2) * 0.55;',
        ' vTwinkle = 0.55 + 0.45 * sin(uTime * 1.6 + aSeed * 9.0);',
        ' vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        ' gl_PointSize = (1.1 + fract(aSeed) * 1.3) * (120.0 / max(1.0, -mv.z)) * 0.045;',
        ' gl_Position = projectionMatrix * mv; }',
      ].join('\n'),
      fragmentShader: [
        'varying float vTwinkle;',
        'void main(){ vec2 uv = gl_PointCoord - 0.5;',
        ' float d = length(uv);',
        ' float alpha = smoothstep(0.5, 0.08, d) * 0.2 * vTwinkle;',
        ' gl_FragColor = vec4(1.0, 0.93, 0.66, alpha); }',
      ].join('\n'),
    }),
  );
  pollen.raycast = () => undefined;
  pollen.frustumCulled = false;
  pollenGeo.setDrawRange(0, currentQuality === 'bassa' ? 0 : currentQuality === 'media' ? 36 : pollenCount);
  scene.add(pollen);

  // ----- stadio: spalti ellittici, pubblico, bandiere, archi, torce -----
  // Modelli 3D veri intorno all'arena. In coordinate locali il lato +z è
  // quello vicino alla camera: spalti bassi e arco basso, così non coprono
  // plancia, pozzi e dio vicino; il fondo (-z) è più alto e fa da scenografia.
  // Quando il giocatore 2 ribalta la camera, lo stadio ruota di 180° con lei
  // (vedi tick), quindi il lato basso resta sempre quello vicino.
  const stadium = new THREE.Group();
  scene.add(stadium);
  const crowdUniforms = { uCrowdTime: { value: 0 }, uCheer: { value: 0 } };
  const stadiumFlames: { mesh: THREE.Mesh; phase: number; baseScale: THREE.Vector3 }[] = [];
  const stadiumBanners: { mesh: THREE.Mesh; phase: number; baseRotY: number }[] = [];
  const stadiumFlags: { mesh: THREE.Mesh; phase: number; baseRotY: number }[] = [];
  let stadiumYawCurrent = 0;

  {
    const rng = seededRng(20261214);
    const RX = 8.35; // semiasse interno x (pozzi a |x| ~5.6 + raggio)
    const RZ = 10.35; // semiasse interno z (dèi a |z| = 6)
    const TIERS = 5;
    const SEGMENTS = 84;
    const DEPTH = 0.64;
    const farFactor = (a: number): number => (1 - Math.sin(a)) / 2; // 1 fondo, 0 lato camera
    const tierTop = (tier: number, a: number): number => {
      const far = farFactor(a);
      return 0.52 + tier * 0.44 * (0.28 + 0.92 * far) + far * 0.42;
    };
    const ellipsePoint = (rx: number, rz: number, a: number): [number, number] => [
      Math.cos(a) * rx,
      Math.sin(a) * rz,
    ];
    const tangentYaw = (rx: number, rz: number, a: number): number =>
      Math.atan2(-rx * Math.sin(a), rz * Math.cos(a));
    const dummy = new THREE.Object3D();

    const stoneMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap });
    ownedMaterials.add(stoneMat);
    const trimMat = mat(0xc9a24d, 0x8a5a1a, 0.18);
    const darkWoodMat = mat(0x6b4429);
    const goldMat = mat(0xe8c872, 0xa8742a, 0.25);

    // piattaforma anulare in pietra calda sotto gli spalti (il mare resta
    // visibile dentro l'arena e fuori dallo stadio)
    const platformShape = new THREE.Shape();
    platformShape.absellipse(0, 0, RX + TIERS * DEPTH + 0.7, RZ + TIERS * DEPTH + 0.7, 0, Math.PI * 2, false, 0);
    const platformHole = new THREE.Path();
    platformHole.absellipse(0, 0, RX - 0.3, RZ - 0.3, 0, Math.PI * 2, true, 0);
    platformShape.holes.push(platformHole);
    const platformGeo = new THREE.ShapeGeometry(platformShape, 72);
    platformGeo.rotateX(-Math.PI / 2);
    const platform = new THREE.Mesh(platformGeo, groundMat('terra', 0xd8bd93));
    platform.position.y = 0.02;
    platform.receiveShadow = true;
    platform.raycast = () => undefined;
    stadium.add(platform);
    // gonna esterna della piattaforma, immersa nell'acqua
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 0.94, 0.85, 72, 1, true),
      mat(0x9a7a58),
    );
    skirt.scale.set(RX + TIERS * DEPTH + 0.7, 1, RZ + TIERS * DEPTH + 0.7);
    skirt.position.y = -0.4;
    skirt.raycast = () => undefined;
    stadium.add(skirt);

    // gradoni: un unico InstancedMesh di blocchi di pietra sfumata
    const tierColors = [0xd9bd8f, 0xd2b183, 0xcba678, 0xc39a6d, 0xbb8f63];
    const stands = makeInstanced(
      GEO.box,
      stoneMat,
      TIERS * SEGMENTS,
      (i, matrix, color) => {
        const tier = Math.floor(i / SEGMENTS);
        const seg = i % SEGMENTS;
        const a = (seg / SEGMENTS) * Math.PI * 2;
        const rx = RX + tier * DEPTH + DEPTH / 2;
        const rz = RZ + tier * DEPTH + DEPTH / 2;
        const [x, z] = ellipsePoint(rx, rz, a);
        const top = tierTop(tier, a);
        const segLen = (Math.PI * (rx + rz)) / SEGMENTS + 0.06;
        dummy.position.set(x, top / 2 - 0.22, z);
        dummy.rotation.set(0, tangentYaw(rx, rz, a), 0);
        dummy.scale.set(DEPTH + 0.05, top + 0.44, segLen);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(tierColors[tier]).offsetHSL(0, 0, (rng() - 0.5) * 0.045);
      },
      { bassa: 1, media: 1, alta: 1 },
    );
    stands.castShadow = true;
    stadium.add(stands);

    // muro esterno con contrafforti, più alto sul fondo
    const outerWall = makeInstanced(
      GEO.box,
      stoneMat,
      SEGMENTS,
      (i, matrix, color) => {
        const a = (i / SEGMENTS) * Math.PI * 2;
        const rx = RX + TIERS * DEPTH + 0.28;
        const rz = RZ + TIERS * DEPTH + 0.28;
        const [x, z] = ellipsePoint(rx, rz, a);
        const top = tierTop(TIERS - 1, a) + 0.34;
        const segLen = (Math.PI * (rx + rz)) / SEGMENTS + 0.06;
        dummy.position.set(x, top / 2 - 0.3, z);
        dummy.rotation.set(0, tangentYaw(rx, rz, a), 0);
        dummy.scale.set(0.42, top + 0.6, segLen);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(0xb98d5f).offsetHSL(0, 0, (rng() - 0.5) * 0.04);
      },
      { bassa: 1, media: 1, alta: 1 },
    );
    outerWall.castShadow = true;
    stadium.add(outerWall);
    const buttresses = makeInstanced(
      GEO.box,
      stoneMat,
      28,
      (i, matrix, color) => {
        const a = (i / 28) * Math.PI * 2;
        const rx = RX + TIERS * DEPTH + 0.62;
        const rz = RZ + TIERS * DEPTH + 0.62;
        const [x, z] = ellipsePoint(rx, rz, a);
        const top = tierTop(TIERS - 1, a) + 0.5;
        dummy.position.set(x, top / 2 - 0.3, z);
        dummy.rotation.set(0, tangentYaw(rx, rz, a), 0);
        dummy.scale.set(0.55, top + 0.6, 0.7);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(0xa87f55);
      },
      { bassa: 1, media: 1, alta: 1 },
    );
    buttresses.castShadow = true;
    stadium.add(buttresses);

    // bordo dorato ellittico sul muretto interno
    const trimPoints: THREE.Vector3[] = [];
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const [x, z] = ellipsePoint(RX - 0.06, RZ - 0.06, a);
      trimPoints.push(new THREE.Vector3(x, 0.58, z));
    }
    const trim = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trimPoints, true), 160, 0.055, 6, true),
      trimMat,
    );
    trim.raycast = () => undefined;
    stadium.add(trim);

    // pubblico stilizzato: corpi e teste instanced, onda leggera via shader.
    // Le posizioni sono mescolate così anche in qualità bassa (conteggio
    // ridotto) il pubblico resta distribuito su tutto l'anello.
    interface CrowdSpot { x: number; y: number; z: number; yaw: number; scale: number; body: number; head: number }
    const crowdSpots: CrowdSpot[] = [];
    const crowdPalette = [
      0xd95f33, 0x3d8fc4, 0x5da653, 0xd9b36a, 0xb48ce8, 0xe8c872,
      0x54c8e8, 0xff8fab, 0xf2dfba, 0x8a6f5c, 0x2e8b4f, 0xc94f2e,
    ];
    const skinPalette = [0xf2c79b, 0xd9a066, 0xa86b42, 0x7a4a2b, 0xffe0bd];
    for (let tier = 0; tier < TIERS; tier++) {
      const perTier = 210;
      for (let i = 0; i < perTier; i++) {
        const a = rng() * Math.PI * 2;
        // lato camera: pubblico rado e solo sui gradoni bassi (niente teste
        // davanti alla plancia)
        if (Math.sin(a) > 0.55 && (tier > 1 || rng() > 0.35)) continue;
        const rx = RX + tier * DEPTH + DEPTH * (0.3 + rng() * 0.45);
        const rz = RZ + tier * DEPTH + DEPTH * (0.3 + rng() * 0.45);
        const [x, z] = ellipsePoint(rx, rz, a);
        crowdSpots.push({
          x,
          y: tierTop(tier, a),
          z,
          yaw: Math.atan2(-x, -z) + (rng() - 0.5) * 0.5,
          scale: 0.82 + rng() * 0.36,
          body: crowdPalette[Math.floor(rng() * crowdPalette.length)],
          head: skinPalette[Math.floor(rng() * skinPalette.length)],
        });
      }
    }
    for (let i = crowdSpots.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [crowdSpots[i], crowdSpots[j]] = [crowdSpots[j], crowdSpots[i]];
    }
    // Materiale pubblico: onda leggera a riposo; con uCheer>0 salti a onda
    // viaggiante intorno all'ellisse (corpi/teste) e braccia alzate che
    // sventolano (armSide = -1/+1, geometria con origine sulla spalla).
    const crowdMaterial = (armSide = 0): THREE.MeshToonMaterial => {
      const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap });
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uCrowdTime = crowdUniforms.uCrowdTime;
        shader.uniforms.uCheer = crowdUniforms.uCheer;
        shader.vertexShader = `uniform float uCrowdTime;\nuniform float uCheer;\n${shader.vertexShader}`.replace(
          '#include <begin_vertex>',
          [
            '#include <begin_vertex>',
            '#ifdef USE_INSTANCING',
            '  float crowdPhase = instanceMatrix[3][0] * 0.55 + instanceMatrix[3][2] * 0.8;',
            '  float crowdAngle = atan(instanceMatrix[3][2], instanceMatrix[3][0]);',
            '  float cheerWave = 0.5 + 0.5 * sin(uCrowdTime * 7.0 - crowdAngle * 3.0);',
            '  float cheerLocal = uCheer * (0.45 + 0.55 * cheerWave);',
            ...(armSide !== 0
              ? [
                  `  float armAngle = ${armSide > 0 ? '-1.0' : '1.0'} * cheerLocal * (2.05 + sin(uCrowdTime * 10.0 + crowdPhase * 2.0) * 0.38);`,
                  '  float armCos = cos(armAngle);',
                  '  float armSin = sin(armAngle);',
                  '  transformed.xy = vec2(transformed.x * armCos - transformed.y * armSin, transformed.x * armSin + transformed.y * armCos);',
                ]
              : [
                  '  float instScaleY = max(0.05, length(vec3(instanceMatrix[0][1], instanceMatrix[1][1], instanceMatrix[2][1])));',
                  '  float jump = pow(max(0.0, sin(uCrowdTime * 8.5 - crowdAngle * 3.0 + crowdPhase * 0.4)), 1.5);',
                  '  transformed.y += (sin(uCrowdTime * 2.4 + crowdPhase) * 0.012 + cheerLocal * jump * 0.3) / instScaleY;',
                  '  transformed.x += sin(uCrowdTime * 1.7 + crowdPhase * 1.3) * (0.012 + cheerLocal * 0.05) / instScaleY;',
                ]),
            '#endif',
          ].join('\n'),
        );
      };
      m.customProgramCacheKey = () => `terre-vive-crowd-${armSide}`;
      ownedMaterials.add(m);
      return m;
    };
    const crowdRatios: Record<Quality, number> = { bassa: 0.16, media: 0.55, alta: 1 };
    const crowdBodies = makeInstanced(
      GEO.capsule,
      crowdMaterial(),
      crowdSpots.length,
      (i, matrix, color) => {
        const s = crowdSpots[i];
        dummy.position.set(s.x, s.y + 0.24 * s.scale, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.set(0.34 * s.scale, 0.3 * s.scale, 0.34 * s.scale);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(s.body);
      },
      crowdRatios,
    );
    stadium.add(crowdBodies);
    const crowdHeads = makeInstanced(
      GEO.sphere,
      crowdMaterial(),
      crowdSpots.length,
      (i, matrix, color) => {
        const s = crowdSpots[i];
        dummy.position.set(s.x, s.y + 0.58 * s.scale, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.setScalar(0.16 * s.scale);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(s.head);
      },
      crowdRatios,
    );
    stadium.add(crowdHeads);
    // Braccia: capsule con origine sulla spalla, a riposo abbassate ai lati,
    // alzate e sventolanti durante l'esultanza (shader sopra).
    const armGeo = GEO.capsule.clone();
    armGeo.translate(0, 1, 0);
    for (const side of [-1, 1] as const) {
      const arms = makeInstanced(
        armGeo,
        crowdMaterial(side),
        crowdSpots.length,
        (i, matrix, color) => {
          const s = crowdSpots[i];
          const rightX = Math.cos(s.yaw);
          const rightZ = -Math.sin(s.yaw);
          dummy.position.set(
            s.x + rightX * side * 0.19 * s.scale,
            s.y + 0.46 * s.scale,
            s.z + rightZ * side * 0.19 * s.scale,
          );
          dummy.rotation.set(0, s.yaw, side * 2.5, 'YZX');
          dummy.scale.set(0.16 * s.scale, 0.23 * s.scale, 0.16 * s.scale);
          dummy.updateMatrix();
          matrix.copy(dummy.matrix);
          color.setHex(s.head); // braccia color pelle: leggibili contro il corpo
        },
        crowdRatios,
      );
      stadium.add(arms);
    }

    // colonnato leggero sul bordo superiore (fondo e lati, mai davanti)
    const columnSpots: { x: number; y: number; z: number; yaw: number; h: number; a: number }[] = [];
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      if (Math.sin(a) > 0.42) continue; // lato camera libero
      const rx = RX + TIERS * DEPTH + 0.05;
      const rz = RZ + TIERS * DEPTH + 0.05;
      const [x, z] = ellipsePoint(rx, rz, a);
      columnSpots.push({
        x,
        y: tierTop(TIERS - 1, a) + 0.3,
        z,
        yaw: tangentYaw(rx, rz, a),
        h: 1.35 + farFactor(a) * 0.55,
        a,
      });
    }
    const columns = makeInstanced(
      GEO.cylinder,
      stoneMat,
      columnSpots.length,
      (i, matrix, color) => {
        const s = columnSpots[i];
        dummy.position.set(s.x, s.y + s.h / 2, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.set(0.17, s.h, 0.17);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(0xe6d3ae);
      },
      { bassa: 1, media: 1, alta: 1 },
    );
    columns.castShadow = true;
    stadium.add(columns);
    const capitals = makeInstanced(
      GEO.box,
      stoneMat,
      columnSpots.length,
      (i, matrix, color) => {
        const s = columnSpots[i];
        dummy.position.set(s.x, s.y + s.h + 0.09, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.set(0.5, 0.18, 0.5);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(0xd9bd8f);
      },
      { bassa: 1, media: 1, alta: 1 },
    );
    stadium.add(capitals);
    // trabeazione a segmenti sopra le colonne del fondo
    const entablature = makeInstanced(
      GEO.box,
      stoneMat,
      columnSpots.length,
      (i, matrix, color) => {
        const s = columnSpots[i];
        const next = columnSpots[(i + 1) % columnSpots.length];
        const angGap = Math.abs(next.a - s.a);
        if (i === columnSpots.length - 1 || Math.min(angGap, Math.PI * 2 - angGap) > 0.35) {
          // niente trabeazione attraverso il lato aperto verso la camera
          dummy.position.set(0, -20, 0);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          matrix.copy(dummy.matrix);
          color.setHex(0xc9a678);
          return;
        }
        const mx = (s.x + next.x) / 2;
        const mz = (s.z + next.z) / 2;
        const len = Math.hypot(next.x - s.x, next.z - s.z) + 0.1;
        dummy.position.set(mx, Math.max(s.y + s.h, next.y + next.h) + 0.3, mz);
        dummy.rotation.set(0, Math.atan2(next.x - s.x, next.z - s.z), 0);
        dummy.scale.set(0.34, 0.24, len);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(0xc9a678);
      },
      { bassa: 1, media: 1, alta: 1 },
    );
    stadium.add(entablature);

    // striscioni dei 4 elementi sul muretto interno (texture canvas con
    // simbolo, nessun testo) + aste
    const bannerDefs: { element: LandType; bg: string; fg: string }[] = [
      { element: 'fuoco', bg: '#b8451f', fg: '#ffd98a' },
      { element: 'acqua', bg: '#205f8f', fg: '#bfeaff' },
      { element: 'natura', bg: '#2f6d3a', fg: '#d8f2b0' },
      { element: 'deserto', bg: '#a87a28', fg: '#fff0c0' },
    ];
    const bannerMats = bannerDefs.map((def, idx) => {
      const texture = canvasTexture(128, (ctx) => {
        ctx.fillStyle = def.bg;
        ctx.fillRect(0, 0, 128, 128);
        ctx.strokeStyle = '#e8c872';
        ctx.lineWidth = 7;
        ctx.strokeRect(9, 9, 110, 110);
        ctx.fillStyle = def.fg;
        ctx.strokeStyle = def.fg;
        if (def.element === 'fuoco') {
          ctx.beginPath();
          ctx.moveTo(64, 20);
          ctx.bezierCurveTo(84, 46, 96, 58, 96, 78);
          ctx.bezierCurveTo(96, 98, 82, 110, 64, 110);
          ctx.bezierCurveTo(46, 110, 32, 98, 32, 78);
          ctx.bezierCurveTo(32, 58, 48, 46, 64, 20);
          ctx.fill();
        } else if (def.element === 'acqua') {
          ctx.beginPath();
          ctx.moveTo(64, 18);
          ctx.bezierCurveTo(84, 46, 96, 62, 96, 80);
          ctx.bezierCurveTo(96, 100, 82, 112, 64, 112);
          ctx.bezierCurveTo(46, 112, 32, 100, 32, 80);
          ctx.bezierCurveTo(32, 62, 44, 46, 64, 18);
          ctx.fill();
        } else if (def.element === 'natura') {
          ctx.beginPath();
          ctx.moveTo(64, 18);
          ctx.bezierCurveTo(98, 36, 100, 78, 64, 112);
          ctx.bezierCurveTo(28, 78, 30, 36, 64, 18);
          ctx.fill();
          ctx.lineWidth = 6;
          ctx.strokeStyle = def.bg;
          ctx.beginPath();
          ctx.moveTo(64, 28);
          ctx.lineTo(64, 104);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(64, 54, 26, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(18, 110);
          ctx.quadraticCurveTo(50, 88, 82, 106);
          ctx.quadraticCurveTo(98, 98, 112, 108);
          ctx.lineTo(112, 118);
          ctx.lineTo(18, 118);
          ctx.closePath();
          ctx.fill();
        }
      }, 401 + idx);
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      const m = new THREE.MeshToonMaterial({ map: texture, gradientMap, side: THREE.DoubleSide });
      ownedMaterials.add(m);
      return m;
    });
    const bannerGroup = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.PI / 16;
      if (Math.sin(a) > 0.62) continue; // niente striscioni davanti alla camera
      const [x, z] = ellipsePoint(RX - 0.16, RZ - 0.16, a);
      const yaw = Math.atan2(-x, -z);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 1.3, 1, 4), bannerMats[i % 4]);
      banner.position.set(x, 1.32, z);
      banner.rotation.y = yaw;
      banner.castShadow = false;
      banner.raycast = () => undefined;
      bannerGroup.add(banner);
      stadiumBanners.push({ mesh: banner, phase: rng() * Math.PI * 2, baseRotY: yaw });
      const pole = add(
        bannerGroup,
        GEO.cylinder,
        darkWoodMat,
        [x, 2.02, z],
        [0.045, 1.15, 0.045],
        [0, 0, 0],
        false,
      );
      pole.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).normalize(),
      );
      pole.raycast = () => undefined;
    }
    detail(bannerGroup);
    stadium.add(bannerGroup);

    // bandiere elementali su aste alte intorno al bordo
    const flagGroup = new THREE.Group();
    const flagColors = [0xd95f33, 0x3d8fc4, 0x5da653, 0xd9b36a];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      if (Math.sin(a) > 0.5) continue;
      const rx = RX + TIERS * DEPTH + 0.05;
      const rz = RZ + TIERS * DEPTH + 0.05;
      const [x, z] = ellipsePoint(rx, rz, a);
      const baseY = tierTop(TIERS - 1, a) + 0.3;
      const poleH = 2.5 + farFactor(a) * 0.7;
      add(flagGroup, GEO.cylinder, darkWoodMat, [x, baseY + poleH / 2, z], [0.05, poleH, 0.05], [0, 0, 0], false);
      add(flagGroup, GEO.sphere, goldMat, [x, baseY + poleH + 0.08, z], [0.11, 0.11, 0.11], [0, 0, 0], false);
      const flagMat = new THREE.MeshToonMaterial({
        color: flagColors[i % 4],
        emissive: flagColors[i % 4],
        emissiveIntensity: 0.12,
        gradientMap,
        side: THREE.DoubleSide,
      });
      ownedMaterials.add(flagMat);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.52, 6, 1), flagMat);
      const yaw = Math.atan2(-x, -z) + Math.PI / 2;
      flag.position.set(x + Math.cos(yaw) * 0.48, baseY + poleH - 0.34, z - Math.sin(yaw) * 0.48);
      flag.rotation.y = yaw;
      flag.raycast = () => undefined;
      flagGroup.add(flag);
      stadiumFlags.push({ mesh: flag, phase: rng() * Math.PI * 2, baseRotY: yaw });
    }
    detail(flagGroup);
    stadium.add(flagGroup);

    // archi d'ingresso dietro i due dèi: fondo alto e scenografico,
    // lato camera basso e largo per non coprire il dio vicino
    const buildArch = (side: 1 | -1, tall: boolean): void => {
      const arch = new THREE.Group();
      const z = side * (RZ - 1.55);
      const pillarX = tall ? 1.85 : 2.65;
      const pillarH = tall ? 3.5 : 1.5;
      for (const px of [-pillarX, pillarX]) {
        add(arch, GEO.box, mat(0xcbb086), [px, pillarH / 2, z], [0.62, pillarH, 0.72]);
        add(arch, GEO.box, mat(0xb98d5f), [px, 0.28, z], [0.86, 0.56, 0.95]);
        add(arch, GEO.box, goldMat, [px, pillarH + 0.12, z], [0.8, 0.24, 0.9]);
      }
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(pillarX, 0.3, 10, 28, Math.PI),
        mat(0xd9bd8f),
      );
      arc.position.set(0, pillarH + 0.2, z);
      arc.scale.y = tall ? 0.72 : 0.36;
      arc.castShadow = true;
      arc.raycast = () => undefined;
      arch.add(arc);
      add(arch, GEO.octa, goldMat, [0, pillarH + 0.2 + pillarX * (tall ? 0.72 : 0.36) + 0.18, z], [0.3, 0.42, 0.3], [0, Math.PI / 4, 0], false);
      // niente striscione centrale: coprirebbe il dio lontano
      stadium.add(arch);
    };
    buildArch(-1, true);
    buildArch(1, false);

    // torce/braciere con fiamme animate intorno al muretto interno
    const flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff7a2a,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const flameInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffd98a,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    ownedMaterials.add(flameOuterMat);
    ownedMaterials.add(flameInnerMat);
    const torchGroup = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 10;
      const [x, z] = ellipsePoint(RX - 0.55, RZ - 0.55, a);
      const near = Math.sin(a) > 0.55;
      const poleH = near ? 0.85 : 1.35;
      add(torchGroup, GEO.cylinder, mat(0x8a8f96), [x, poleH / 2, z], [0.14, poleH, 0.14]);
      add(torchGroup, GEO.cylinder, mat(0x5b4632), [x, poleH + 0.1, z], [0.34, 0.2, 0.34]);
      const flame = new THREE.Mesh(GEO.cone, flameOuterMat);
      flame.position.set(x, poleH + 0.52, z);
      flame.scale.set(0.24, 0.62, 0.24);
      flame.raycast = () => undefined;
      torchGroup.add(flame);
      stadiumFlames.push({ mesh: flame, phase: rng() * Math.PI * 2, baseScale: flame.scale.clone() });
      const inner = new THREE.Mesh(GEO.cone, flameInnerMat);
      inner.position.set(x, poleH + 0.46, z);
      inner.scale.set(0.13, 0.42, 0.13);
      inner.raycast = () => undefined;
      torchGroup.add(inner);
      stadiumFlames.push({ mesh: inner, phase: rng() * Math.PI * 2, baseScale: inner.scale.clone() });
    }
    stadium.add(torchGroup);
  }

  // ----- strati della plancia -----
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
        const disc = new THREE.Mesh(hexDiscGeo, (col + row) % 2 === 0 ? emptySandMat : emptyAquaMat);
        disc.position.set(pos.x, 0.015, pos.z);
        disc.raycast = () => undefined;
        emptyLayer.add(disc);
        const ring = new THREE.LineLoop(hexLineGeo, ringMat);
        ring.position.set(pos.x, 0.03, pos.z);
        emptyLayer.add(ring);
        const hit = new THREE.Mesh(GEO.hit, hitMat);
        hit.position.set(pos.x, 0.32, pos.z);
        hit.userData.cell = { col, row };
        emptyLayer.add(hit);
        hitMeshes.push(hit);
      }
    }
  }

  // ----- tween / particelle / testi flottanti -----
  const tweens: Tween[] = [];
  function addTween(tag: string, dur: number, step: (k: number) => void, done?: () => void, delay = 0): void {
    tweens.push({ elapsed: 0, delay, dur: Math.max(0.001, dur), tag, step, done });
  }
  function cancelTweens(tag: string): void {
    for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i].tag === tag) tweens.splice(i, 1);
  }
  function finishAllTweens(): void {
    let guard = 0;
    while (tweens.length > 0 && guard++ < 500) {
      const t = tweens.shift()!;
      t.step(1);
      t.done?.();
    }
    tweens.length = 0;
  }
  function stepTweens(dt: number): void {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const t = tweens[i];
      t.elapsed += dt;
      if (t.elapsed < t.delay) continue;
      const k = clamp((t.elapsed - t.delay) / t.dur, 0, 1);
      t.step(k);
      if (k >= 1) {
        tweens.splice(i, 1);
        t.done?.();
      }
    }
  }

  const particles: Particle[] = [];
  const particleMats = new Map<number, THREE.MeshBasicMaterial>();
  function spawnParticles(
    pos: THREE.Vector3,
    color: number,
    count: number,
    speed: number,
    up: number,
    size: number,
    life: number,
    accelY = -2.2,
  ): void {
    if (!animationsEnabled || disposed) return;
    let material = particleMats.get(color);
    if (!material) {
      material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, depthWrite: false });
      particleMats.set(color, material);
    }
    const scaledCount = Math.max(1, Math.round(count * (currentQuality === 'bassa' ? 0.45 : currentQuality === 'media' ? 0.75 : 1)));
    for (let i = 0; i < scaledCount && particles.length < 220; i++) {
      const mesh = new THREE.Mesh(GEO.particle, material);
      mesh.raycast = () => undefined;
      mesh.position.copy(pos);
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * speed;
      const vel = new THREE.Vector3(
        Math.cos(angle) * r,
        up * (0.5 + Math.random() * 0.8),
        Math.sin(angle) * r,
      );
      const s = size * (0.6 + Math.random() * 0.8);
      mesh.scale.setScalar(s);
      fxLayer.add(mesh);
      particles.push({ mesh, vel, accelY, life: 0, maxLife: life * (0.7 + Math.random() * 0.6), size: s });
    }
  }

  const floatTexts: FloatText[] = [];
  function spawnFloatText(pos: THREE.Vector3, text: string, color: string, scaleMul = 1): void {
    if (!animationsEnabled || disposed) return;
    const sprite = makeTextSprite(text, color, scaleMul);
    sprite.position.copy(pos);
    fxLayer.add(sprite);
    floatTexts.push({ sprite, life: 0, maxLife: 1.15, baseScale: scaleMul });
  }

  /** Esultanza del pubblico (onda + salti + braccia via shader). */
  function cheer(strength: number): void {
    if (!animationsEnabled || disposed) return;
    cheerLevel = Math.min(1.7, Math.max(cheerLevel, strength));
  }

  function shakeCamera(amount: number): void {
    if (!animationsEnabled || disposed) return;
    cameraShake = Math.min(0.22, Math.max(cameraShake, amount));
  }

  function disposeFloatText(ft: FloatText): void {
    fxLayer.remove(ft.sprite);
    const m = ft.sprite.material;
    m.map?.dispose();
    m.dispose();
  }

  // ----- isolette -----

  function edgePos(rng: () => number, rMin: number, rMax: number): [number, number] {
    const a = rng() * Math.PI * 2;
    const r = rMin + rng() * (rMax - rMin);
    return [Math.cos(a) * r, Math.sin(a) * r];
  }

  function islandBase(
    kind: LandType | 'well' | 'god',
    owner: number | null,
    rockColor: number,
    rng: () => number,
    opts: { foam?: boolean } = {},
  ): THREE.Group {
    const group = new THREE.Group();
    // superficie con texture procedurale, fianco in terra/roccia
    const topMat = groundMat(LAND_GROUND[kind]);
    const sideMat = groundMat(kind === 'fuoco' ? 'basalto' : 'terra', rockColor);
    const top = add(group, GEO.hexTop, [sideMat, topMat, sideMat], [0, 0.28, 0]);
    top.castShadow = true;
    top.receiveShadow = true;
    add(group, GEO.hexRock, groundMat('roccia', rockColor), [0, -0.38, 0]);
    // bordo colorato del proprietario (o pietra per pozzi/neutri senza padrone)
    const bandColor = owner === null ? 0x9db8a8 : OWNER_COLORS[owner];
    const bandMat = mat(bandColor, owner === null ? 0 : bandColor, owner === null ? 0 : 0.3);
    bandMat.side = THREE.DoubleSide;
    add(group, GEO.hexBand, bandMat, [0, 0.4, 0], [1, 1, 1], [0, 0, 0], false);
    // filo di luce sul bordo superiore: stacca l'isola dall'acqua
    const rimMat = ownedBasic(0xffffff, 0.16);
    const rim = new THREE.Mesh(hexRingGeo, rimMat);
    rim.scale.setScalar(0.97);
    rim.position.y = TOP_Y + 0.008;
    rim.raycast = () => undefined;
    group.add(rim);
    // schegge rocciose sotto l'isola (dettaglio)
    const shards = detail(new THREE.Group());
    for (let i = 0; i < 4; i++) {
      const [x, z] = edgePos(rng, 0.2, 0.55);
      add(
        shards,
        GEO.cone,
        groundMat('roccia', rockColor),
        [x, -0.6 - rng() * 0.35, z],
        [0.11 + rng() * 0.1, 0.42 + rng() * 0.38, 0.11 + rng() * 0.1],
        [Math.PI + (rng() - 0.5) * 0.5, 0, (rng() - 0.5) * 0.5],
        false,
      );
    }
    group.add(shards);
    const spike = add(
      group,
      GEO.cone,
      groundMat('roccia', rockColor),
      [0, -1.12, 0],
      [0.3, 0.85, 0.3],
      [Math.PI, 0, 0],
      false,
    );
    spike.raycast = () => undefined;
    // ciottoli alla linea di galleggiamento
    const pebbles = detail(new THREE.Group());
    for (let i = 0; i < 5; i++) {
      const [x, z] = edgePos(rng, 0.78, 0.9);
      add(pebbles, GEO.rock, mat(0xa89a86, 0, 0, 1, true), [x, 0.1, z], [0.09 + rng() * 0.07, 0.06 + rng() * 0.05, 0.09 + rng() * 0.07], [rng(), rng() * 3, rng()], false);
    }
    group.add(pebbles);
    // schiuma animata intorno all'isoletta (due anelli che pulsano sfalsati)
    if (opts.foam !== false) {
      const phase = rng() * Math.PI * 2;
      for (let i = 0; i < 2; i++) {
        const foamMat = ownedBasic(0xffffff, i === 0 ? 0.5 : 0.3);
        const foam = new THREE.Mesh(hexRingGeo, foamMat);
        const baseScale = i === 0 ? 1.07 : 1.18;
        foam.scale.setScalar(baseScale);
        foam.position.y = 0.045 - i * 0.012;
        foam.renderOrder = 2;
        foam.raycast = () => undefined;
        group.add(foam);
        foamFx.push({ mesh: foam, mat: foamMat, phase: phase + i * 1.9, baseScale, baseOpacity: i === 0 ? 0.5 : 0.3, root: group });
      }
    }
    return group;
  }

  const _dummy = new THREE.Object3D();
  function composeMatrix(x: number, y: number, z: number, rotY: number, sx: number, sy: number, sz: number): THREE.Matrix4 {
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, rotY, 0);
    _dummy.scale.set(sx, sy, sz);
    _dummy.updateMatrix();
    return _dummy.matrix.clone();
  }

  /** Ciuffi d'erba instanced che ondeggiano col vento (qualità: conteggio ridotto). */
  function addGrassPatch(
    parent: THREE.Object3D,
    rng: () => number,
    count: number,
    geo: THREE.BufferGeometry = grassGeo,
    center?: { x: number; z: number; rMin: number; rMax: number },
  ): void {
    const transforms: THREE.Matrix4[] = [];
    const tints: THREE.Color[] = [];
    for (let i = 0; i < count; i++) {
      let x: number;
      let z: number;
      if (center) {
        const a = rng() * Math.PI * 2;
        const r = center.rMin + rng() * (center.rMax - center.rMin);
        x = center.x + Math.cos(a) * r;
        z = center.z + Math.sin(a) * r;
        if (Math.hypot(x, z) > 0.8) {
          x *= 0.8 / Math.hypot(x, z);
          z *= 0.8 / Math.hypot(x, z);
        }
      } else if (rng() < 0.16) {
        [x, z] = edgePos(rng, 0.05, 0.34);
      } else {
        [x, z] = edgePos(rng, 0.36, 0.79);
      }
      const s = 0.75 + rng() * 0.85;
      transforms.push(composeMatrix(x, TOP_Y - 0.01, z, rng() * Math.PI * 2, s, s * (0.85 + rng() * 0.6), s));
      tints.push(new THREE.Color(0.82 + rng() * 0.36, 0.9 + rng() * 0.32, 0.78 + rng() * 0.3));
    }
    const mesh = makeInstanced(geo, grassMat, count, (i, matrix, color) => {
      matrix.copy(transforms[i]);
      color.copy(tints[i]);
    });
    parent.add(mesh);
  }

  const flowerHeadMat = ((): THREE.MeshToonMaterial => {
    const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap });
    ownedMaterials.add(m);
    return m;
  })();
  const FLOWER_COLORS = [0xff8fab, 0xffd24d, 0xffffff, 0xb48ce8, 0xff7a5e, 0x7ac7ff];

  /** Fiori instanced: steli + testoline colorate. */
  function addFlowerPatch(parent: THREE.Object3D, rng: () => number, count: number): void {
    const spots: { x: number; z: number; h: number; color: number; s: number }[] = [];
    for (let i = 0; i < count; i++) {
      const [x, z] = edgePos(rng, 0.34, 0.79);
      spots.push({
        x,
        z,
        h: 0.1 + rng() * 0.09,
        color: FLOWER_COLORS[Math.floor(rng() * FLOWER_COLORS.length)],
        s: 0.75 + rng() * 0.7,
      });
    }
    const ratios: Record<Quality, number> = { bassa: 0.25, media: 0.6, alta: 1 };
    const stems = makeInstanced(GEO.cylinder, mat(0x4f9e57), count, (i, matrix) => {
      const sp = spots[i];
      matrix.copy(composeMatrix(sp.x, TOP_Y + sp.h / 2, sp.z, 0, 0.014, sp.h, 0.014));
    }, ratios);
    const heads = makeInstanced(GEO.particle, flowerHeadMat, count, (i, matrix, color) => {
      const sp = spots[i];
      matrix.copy(composeMatrix(sp.x, TOP_Y + sp.h + 0.03, sp.z, 0, 0.05 * sp.s, 0.042 * sp.s, 0.05 * sp.s));
      color.setHex(sp.color);
    }, ratios);
    parent.add(stems, heads);
  }

  function addRock(parent: THREE.Object3D, x: number, z: number, s: number, rng: () => number, color = 0x9a8a7a): void {
    add(parent, GEO.rock, mat(color, 0, 0, 1, true), [x, TOP_Y + s * 0.32, z], [s, s * 0.72, s * 0.88], [rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6]);
    if (rng() > 0.45) {
      add(parent, GEO.rock, mat(color, 0, 0, 1, true), [x + s * 0.8, TOP_Y + s * 0.18, z + s * 0.3], [s * 0.55, s * 0.4, s * 0.5], [rng(), rng() * 3, 0], false);
    }
  }

  function addMushroom(parent: THREE.Object3D, x: number, z: number, s: number, rng: () => number, glow = false): void {
    const capColor = glow ? 0x54e0d2 : rng() > 0.5 ? 0xd95f4b : 0xe8a34b;
    add(parent, GEO.cylinder, mat(0xf2e3c4), [x, TOP_Y + 0.06 * s, z], [0.04 * s, 0.13 * s, 0.04 * s], [0, 0, (rng() - 0.5) * 0.2], false);
    const capMat = glow ? mat(capColor, capColor, 0.85) : mat(capColor);
    add(parent, GEO.sphere, capMat, [x, TOP_Y + 0.14 * s, z], [0.1 * s, 0.07 * s, 0.1 * s], [0, 0, 0], false);
    for (let i = 0; i < 3; i++) {
      const a = rng() * Math.PI * 2;
      add(parent, GEO.sphere, mat(0xffffff), [x + Math.cos(a) * 0.055 * s, TOP_Y + 0.185 * s, z + Math.sin(a) * 0.055 * s], [0.018 * s, 0.012 * s, 0.018 * s], [0, 0, 0], false);
    }
  }

  function addBush(parent: THREE.Object3D, x: number, z: number, s: number, rng: () => number, leafColor = 0x3e8b4f): void {
    const bush = new THREE.Group();
    bush.position.set(x, TOP_Y, z);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + rng();
      add(bush, GEO.sphere, mat(leafColor), [Math.cos(a) * 0.09 * s, 0.09 * s + rng() * 0.04 * s, Math.sin(a) * 0.09 * s], [0.13 * s, 0.11 * s, 0.13 * s], [0, 0, 0], false);
    }
    add(bush, GEO.sphere, mat(leafColor), [0, 0.16 * s, 0], [0.14 * s, 0.12 * s, 0.14 * s], [0, 0, 0], false);
    for (let i = 0; i < 4; i++) {
      const a = rng() * Math.PI * 2;
      add(bush, GEO.sphere, mat(FLOWER_COLORS[Math.floor(rng() * FLOWER_COLORS.length)]), [Math.cos(a) * 0.16 * s, 0.14 * s + rng() * 0.08 * s, Math.sin(a) * 0.16 * s], [0.03 * s, 0.03 * s, 0.03 * s], [0, 0, 0], false);
    }
    parent.add(bush);
  }

  /** Albero dettagliato: tronco con rami, chioma a più sfere toon, frutti. */
  function addTree(parent: THREE.Object3D, x: number, z: number, s: number, leafColor: number, rng: () => number): void {
    const tree = new THREE.Group();
    tree.position.set(x, TOP_Y, z);
    tree.rotation.y = rng() * Math.PI * 2;
    const trunkMat = groundMat('terra', 0x9a6a42);
    add(tree, new THREE.CylinderGeometry(0.045 * s, 0.085 * s, 0.52 * s, 8), trunkMat, [0, 0.26 * s, 0], [1, 1, 1], [0, 0, (rng() - 0.5) * 0.14]);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + rng();
      add(
        tree,
        GEO.cylinder,
        trunkMat,
        [Math.cos(a) * 0.13 * s, 0.5 * s, Math.sin(a) * 0.13 * s],
        [0.028 * s, 0.34 * s, 0.028 * s],
        [Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75],
        false,
      );
    }
    // radici affioranti
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + rng();
      add(tree, GEO.cone, trunkMat, [Math.cos(a) * 0.1 * s, 0.04 * s, Math.sin(a) * 0.1 * s], [0.045 * s, 0.16 * s, 0.045 * s], [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9], false);
    }
    const leafMats = [mat(leafColor), mat(new THREE.Color(leafColor).offsetHSL(0.015, 0.05, 0.07).getHex()), mat(new THREE.Color(leafColor).offsetHSL(-0.01, 0, -0.06).getHex())];
    const canopy: [number, number, number, number][] = [
      [0, 0.82, 0, 0.34],
      [0.24, 0.68, 0.1, 0.24],
      [-0.23, 0.72, -0.08, 0.25],
      [0.08, 0.66, -0.24, 0.22],
      [-0.1, 0.64, 0.24, 0.21],
      [0.02, 1.02, 0.02, 0.26],
    ];
    canopy.forEach(([cx, cy, cz, cr], i) => {
      add(tree, GEO.sphere, leafMats[i % leafMats.length], [cx * s, cy * s, cz * s], [cr * s, cr * 0.88 * s, cr * s]);
    });
    // frutti
    const fruitMat = mat(rng() > 0.5 ? 0xff6a4b : 0xffb347, 0xff8a3c, 0.25);
    const fruits = detail(new THREE.Group());
    for (let i = 0; i < 7; i++) {
      const a = rng() * Math.PI * 2;
      const y = (0.6 + rng() * 0.42) * s;
      const r = (0.24 + rng() * 0.14) * s;
      add(fruits, GEO.sphere, fruitMat, [Math.cos(a) * r, y, Math.sin(a) * r], [0.038 * s, 0.038 * s, 0.038 * s], [0, 0, 0], false);
    }
    tree.add(fruits);
    parent.add(tree);
  }

  function addPine(parent: THREE.Object3D, x: number, z: number, s: number, rng: () => number): void {
    const pine = new THREE.Group();
    pine.position.set(x, TOP_Y, z);
    pine.rotation.y = rng() * Math.PI * 2;
    add(pine, new THREE.CylinderGeometry(0.04 * s, 0.07 * s, 0.42 * s, 8), groundMat('terra', 0x8a5f3a), [0, 0.21 * s, 0]);
    const greens = [0x2f6d46, 0x35784c, 0x2a6340, 0x3e8b57];
    for (let i = 0; i < 4; i++) {
      const r = (0.34 - i * 0.07) * s;
      const y = (0.48 + i * 0.24) * s;
      add(pine, GEO.cone, mat(greens[i % greens.length]), [0, y, 0], [r, 0.44 * s, r], [0, rng() * 3, 0]);
    }
    add(pine, GEO.sphere, mat(0xffd24d, 0xffc93c, 0.35), [0, 1.42 * s, 0], [0.035 * s, 0.035 * s, 0.035 * s], [0, 0, 0], false);
    parent.add(pine);
  }

  function addPalm(parent: THREE.Object3D, x: number, z: number, s: number, rng: () => number): void {
    const palm = new THREE.Group();
    palm.position.set(x, TOP_Y, z);
    palm.rotation.y = rng() * Math.PI * 2;
    const trunkMat = groundMat('terra', 0xb08a5e);
    let px = 0;
    let py = 0;
    for (let i = 0; i < 4; i++) {
      add(palm, GEO.cylinder, trunkMat, [px, py + 0.14 * s, 0], [0.055 * s, 0.3 * s, 0.055 * s], [0, 0, -0.16 - i * 0.05]);
      px += 0.055 * s;
      py += 0.27 * s;
    }
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rng() * 0.4;
      add(
        palm,
        GEO.cone,
        mat(i % 2 ? 0x4f9e57 : 0x63b86a),
        [px + Math.cos(a) * 0.3 * s, py + 0.16 * s, Math.sin(a) * 0.3 * s],
        [0.09 * s, 0.68 * s, 0.035 * s],
        [Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15],
        false,
      );
    }
    add(palm, GEO.sphere, mat(0x8a6238), [px - 0.06 * s, py - 0.02 * s, 0.06 * s], [0.06 * s, 0.06 * s, 0.06 * s], [0, 0, 0], false);
    add(palm, GEO.sphere, mat(0x8a6238), [px + 0.05 * s, py - 0.04 * s, -0.05 * s], [0.055 * s, 0.055 * s, 0.055 * s], [0, 0, 0], false);
    parent.add(palm);
  }

  function addCactus(parent: THREE.Object3D, x: number, z: number, s: number, rng: () => number): void {
    const cactus = new THREE.Group();
    cactus.position.set(x, TOP_Y, z);
    cactus.rotation.y = rng() * Math.PI * 2;
    const skin = mat(0x4f9e6b);
    const skinDark = mat(0x3e8b57);
    add(cactus, GEO.capsule, skin, [0, 0.34 * s, 0], [0.19 * s, 0.4 * s, 0.19 * s]);
    // costolature
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(cactus, GEO.cylinder, skinDark, [Math.cos(a) * 0.095 * s, 0.36 * s, Math.sin(a) * 0.095 * s], [0.016 * s, 0.52 * s, 0.016 * s], [0, 0, 0], false);
    }
    add(cactus, GEO.capsule, skin, [0.2 * s, 0.42 * s, 0], [0.11 * s, 0.24 * s, 0.11 * s], [0, 0, -0.45]);
    add(cactus, GEO.capsule, skinDark, [-0.19 * s, 0.32 * s, 0], [0.1 * s, 0.19 * s, 0.1 * s], [0, 0, 0.45]);
    // corona di fiori
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(cactus, GEO.sphere, mat(i % 2 ? 0xff8fab : 0xffd24d, 0xff8fab, 0.2), [Math.cos(a) * 0.07 * s, 0.78 * s, Math.sin(a) * 0.07 * s], [0.045 * s, 0.04 * s, 0.045 * s], [0, 0, 0], false);
    }
    add(cactus, GEO.sphere, mat(0xfff2f7), [0, 0.83 * s, 0], [0.05 * s, 0.045 * s, 0.05 * s], [0, 0, 0], false);
    parent.add(cactus);
  }

  function buildLandGroup(type: LandType, owner: number, col: number, row: number): THREE.Group {
    const salt = { neutra: 1, fuoco: 2, acqua: 3, natura: 4, deserto: 5 }[type];
    const rng = seededRng(cellSeed(col, row, salt));
    const rockColor = type === 'fuoco' ? 0x6e4a3a : type === 'deserto' ? 0xc9a06b : 0xa88a6e;
    const group = islandBase(type, owner, rockColor, rng);
    const props = new THREE.Group();
    group.add(props);
    const extra = detail(new THREE.Group());
    group.add(extra);

    if (type === 'neutra') {
      addGrassPatch(group, rng, 200);
      addFlowerPatch(group, rng, 34);
      const [tx, tz] = edgePos(rng, 0.56, 0.68);
      addTree(props, tx, tz, 0.92, 0x6db85a, rng);
      if (rng() > 0.45) {
        const [t2x, t2z] = edgePos(rng, 0.58, 0.7);
        addTree(extra, t2x, t2z, 0.62, 0x8fce62, rng);
      }
      const [bx, bz] = edgePos(rng, 0.55, 0.72);
      addBush(extra, bx, bz, 1, rng, 0x5da653);
      for (let i = 0; i < 3; i++) {
        const [x, z] = edgePos(rng, 0.42, 0.74);
        addMushroom(extra, x, z, 0.8 + rng() * 0.5, rng);
      }
      const [rx, rz] = edgePos(rng, 0.5, 0.7);
      addRock(extra, rx, rz, 0.15, rng);
      // pietre di un sentiero
      const pathAngle = rng() * Math.PI * 2;
      for (let i = 0; i < 5; i++) {
        const r = 0.3 + i * 0.13;
        const a = pathAngle + Math.sin(i * 1.4) * 0.22;
        add(
          extra,
          GEO.disc,
          groundMat('sabbia', 0xf7e8c0),
          [Math.cos(a) * r, TOP_Y + 0.012, Math.sin(a) * r],
          [0.13 - i * 0.012, 0.025, 0.105 - i * 0.01],
          [0, rng() * 3, 0],
          false,
        );
      }
    } else if (type === 'natura') {
      addGrassPatch(group, rng, 260);
      addFlowerPatch(group, rng, 46);
      const trees = 3;
      for (let i = 0; i < trees; i++) {
        const a = (i / trees) * Math.PI * 2 + rng() * 0.7;
        const r = 0.56 + rng() * 0.14;
        if (i < 2) addPine(i === 0 ? props : extra, Math.cos(a) * r, Math.sin(a) * r, 0.9 + rng() * 0.35, rng);
        else addTree(extra, Math.cos(a) * r, Math.sin(a) * r, 0.95 + rng() * 0.4, 0x3e8b4f, rng);
      }
      for (let i = 0; i < 3; i++) {
        const [x, z] = edgePos(rng, 0.48, 0.74);
        addBush(extra, x, z, 0.9 + rng() * 0.4, rng);
      }
      for (let i = 0; i < 5; i++) {
        const [x, z] = edgePos(rng, 0.4, 0.76);
        addMushroom(extra, x, z, 0.9 + rng() * 0.7, rng, i < 2);
      }
      const [rx, rz] = edgePos(rng, 0.52, 0.72);
      addRock(extra, rx, rz, 0.19, rng, 0x8a9a86);
      // ceppo con anelli
      const [sx, sz] = edgePos(rng, 0.5, 0.68);
      add(extra, GEO.cylinder, groundMat('terra', 0xa87a4e), [sx, TOP_Y + 0.09, sz], [0.15, 0.18, 0.15]);
      add(extra, GEO.disc, mat(0xf2dfba), [sx, TOP_Y + 0.185, sz], [0.13, 0.02, 0.13], [0, 0, 0], false);
    } else if (type === 'fuoco') {
      const [vx, vz] = edgePos(rng, 0.44, 0.54);
      const volcano = new THREE.Group();
      volcano.position.set(vx, TOP_Y, vz);
      const lavaMat = new THREE.MeshToonMaterial({
        color: 0xff6a26,
        emissive: 0xff5a1a,
        emissiveIntensity: 1.5,
        gradientMap,
      });
      lavaMat.userData.disposeWithGroup = true;
      pulseFx.push({ mat: lavaMat, phase: rng() * Math.PI * 2, base: 1.5, amp: 0.55, root: group });
      const coneGeo = new THREE.CylinderGeometry(0.16, 0.4, 0.44, 10);
      const coneTop = add(volcano, coneGeo, groundMat('basalto', 0xc9a08a), [0, 0.22, 0]);
      coneTop.castShadow = true;
      add(volcano, GEO.torus, mat(0x4c342c, 0, 0, 1, true), [0, 0.45, 0], [0.17, 0.17, 0.17], [Math.PI / 2, 0, 0], false);
      const lavaPool = add(volcano, GEO.disc, lavaMat, [0, 0.455, 0], [0.155, 0.035, 0.155], [0, 0, 0], false);
      lavaPool.raycast = () => undefined;
      // rivoli di lava lungo i fianchi
      for (let i = 0; i < 4; i++) {
        const a = rng() * Math.PI * 2;
        const stream = new THREE.Mesh(GEO.plane, lavaMat);
        stream.scale.set(0.085, 0.52, 1);
        stream.position.set(Math.cos(a) * 0.27, 0.24, Math.sin(a) * 0.27);
        stream.rotation.set(-0.62, -a + Math.PI / 2, 0, 'YXZ');
        stream.raycast = () => undefined;
        volcano.add(stream);
        const blob = add(volcano, GEO.sphere, lavaMat, [Math.cos(a) * 0.4, 0.03, Math.sin(a) * 0.4], [0.09, 0.035, 0.09], [0, 0, 0], false);
        blob.raycast = () => undefined;
      }
      for (let i = 0; i < 5; i++) {
        const a = rng() * Math.PI * 2;
        const rr = 0.34 + rng() * 0.14;
        add(volcano, GEO.cone, mat(0x2e201c, 0xff5a1a, 0.12, 1, true), [Math.cos(a) * rr, 0.14 + rng() * 0.1, Math.sin(a) * rr], [0.09 + rng() * 0.05, 0.34 + rng() * 0.26, 0.09 + rng() * 0.05], [(rng() - 0.5) * 0.45, 0, (rng() - 0.5) * 0.45]);
      }
      props.add(volcano);
      // crepe incandescenti sul terreno
      for (let i = 0; i < 5; i++) {
        const [x, z] = edgePos(rng, 0.3, 0.76);
        const crack = new THREE.Mesh(GEO.plane, lavaMat);
        crack.scale.set(0.05 + rng() * 0.04, 0.3 + rng() * 0.3, 1);
        crack.position.set(x, TOP_Y + 0.014, z);
        crack.rotation.set(-Math.PI / 2, 0, rng() * Math.PI);
        crack.raycast = () => undefined;
        extra.add(crack);
      }
      // pozza di lava secondaria
      const [lx, lz] = edgePos(rng, 0.52, 0.66);
      const pool = add(extra, GEO.disc, lavaMat, [lx, TOP_Y + 0.016, lz], [0.19, 0.03, 0.16], [0, rng() * 3, 0], false);
      pool.raycast = () => undefined;
      // rocce di ossidiana e cristalli di brace
      for (let i = 0; i < 6; i++) {
        const [x, z] = edgePos(rng, 0.38, 0.78);
        add(extra, GEO.rock, mat(0x3e2a24, 0xff5a1a, rng() > 0.55 ? 0.5 : 0.08, 1, true), [x, TOP_Y + 0.05, z], [0.1 + rng() * 0.06, 0.08 + rng() * 0.05, 0.1], [rng(), rng() * 3, rng()], false);
      }
      for (let i = 0; i < 3; i++) {
        const [x, z] = edgePos(rng, 0.45, 0.72);
        add(extra, GEO.octa, mat(0xffb347, 0xff7a2a, 1.1), [x, TOP_Y + 0.11, z], [0.055, 0.15, 0.055], [(rng() - 0.5) * 0.5, rng() * 3, (rng() - 0.5) * 0.5], false);
      }
      // albero morto
      const [dx, dz] = edgePos(rng, 0.58, 0.7);
      const dead = new THREE.Group();
      dead.position.set(dx, TOP_Y, dz);
      add(dead, new THREE.CylinderGeometry(0.03, 0.07, 0.55, 7), mat(0x4c3833), [0, 0.27, 0], [1, 1, 1], [0, 0, 0.14]);
      add(dead, GEO.cylinder, mat(0x4c3833), [0.14, 0.52, 0], [0.022, 0.34, 0.022], [0, 0, -0.85], false);
      add(dead, GEO.cylinder, mat(0x4c3833), [-0.12, 0.46, 0.05], [0.02, 0.28, 0.02], [0.4, 0, 0.8], false);
      extra.add(dead);
    } else if (type === 'acqua') {
      addGrassPatch(group, rng, 130);
      addFlowerPatch(group, rng, 26);
      const [px, pz] = edgePos(rng, 0.38, 0.46);
      // riva sabbiosa + laghetto
      add(props, GEO.disc, groundMat('sabbia', 0xffffff), [px, TOP_Y + 0.01, pz], [0.44, 0.025, 0.44], [0, 0, 0], false);
      const pondMat = new THREE.MeshToonMaterial({
        color: 0x3db8d8,
        emissive: 0x2e9fc9,
        emissiveIntensity: 0.45,
        gradientMap,
        transparent: true,
        opacity: 0.94,
      });
      pondMat.userData.disposeWithGroup = true;
      pulseFx.push({ mat: pondMat, phase: rng() * Math.PI * 2, base: 0.45, amp: 0.16, root: group });
      const pond = add(props, GEO.disc, pondMat, [px, TOP_Y + 0.028, pz], [0.38, 0.03, 0.38], [0, 0, 0], false);
      pond.raycast = () => undefined;
      // increspature che si allargano
      for (let i = 0; i < 2; i++) {
        const rippleMat = ownedBasic(0xeaffff, 0.5);
        const ripple = new THREE.Mesh(GEO.torus, rippleMat);
        ripple.rotation.x = Math.PI / 2;
        ripple.position.set(px + (rng() - 0.5) * 0.2, TOP_Y + 0.05, pz + (rng() - 0.5) * 0.2);
        ripple.raycast = () => undefined;
        group.add(ripple);
        rippleFx.push({ mesh: ripple, mat: rippleMat, phase: rng(), baseScale: 0.3, root: group });
      }
      // canneti instanced intorno al laghetto + tife
      addGrassPatch(group, rng, 80, reedGeo, { x: px, z: pz, rMin: 0.36, rMax: 0.52 });
      for (let i = 0; i < 6; i++) {
        const a = rng() * Math.PI * 2;
        const x = px + Math.cos(a) * (0.4 + rng() * 0.1);
        const z = pz + Math.sin(a) * (0.4 + rng() * 0.1);
        if (Math.hypot(x, z) > 0.82) continue;
        const h = 0.34 + rng() * 0.2;
        add(extra, GEO.cylinder, mat(0x4f9e6b), [x, TOP_Y + h / 2, z], [0.016, h, 0.016], [(rng() - 0.5) * 0.22, 0, (rng() - 0.5) * 0.22], false);
        add(extra, GEO.capsule, mat(0x8a6238), [x, TOP_Y + h + 0.05, z], [0.07, 0.1, 0.07], [0, 0, 0], false);
      }
      // ninfee con fiori
      for (let i = 0; i < 4; i++) {
        const a = rng() * Math.PI * 2;
        const r = rng() * 0.24;
        const x = px + Math.cos(a) * r;
        const z = pz + Math.sin(a) * r;
        add(extra, GEO.disc, mat(0x4fae6b), [x, TOP_Y + 0.05, z], [0.1 + rng() * 0.04, 0.016, 0.1 + rng() * 0.04], [0, rng() * 3, 0], false);
        if (i < 3) {
          for (let j = 0; j < 5; j++) {
            const pa = (j / 5) * Math.PI * 2;
            add(extra, GEO.sphere, mat(i % 2 ? 0xffffff : 0xffb7d5), [x + Math.cos(pa) * 0.04, TOP_Y + 0.085, z + Math.sin(pa) * 0.04], [0.035, 0.028, 0.035], [0, 0, 0], false);
          }
          add(extra, GEO.sphere, mat(0xffd24d, 0xffc93c, 0.4), [x, TOP_Y + 0.1, z], [0.028, 0.028, 0.028], [0, 0, 0], false);
        }
      }
      // salice piangente stilizzato
      const [tx, tz] = edgePos(rng, 0.6, 0.7);
      const willow = new THREE.Group();
      willow.position.set(tx, TOP_Y, tz);
      add(willow, new THREE.CylinderGeometry(0.04, 0.08, 0.5, 8), groundMat('terra', 0x9a6a42), [0, 0.25, 0], [1, 1, 1], [0, 0, 0.1]);
      add(willow, GEO.sphere, mat(0x63c48a), [0, 0.72, 0], [0.34, 0.3, 0.34]);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + rng() * 0.4;
        add(willow, GEO.capsule, mat(i % 2 ? 0x4fae7a : 0x7ad8a0), [Math.cos(a) * 0.3, 0.48, Math.sin(a) * 0.3], [0.07, 0.34, 0.07], [(rng() - 0.5) * 0.3, 0, (rng() - 0.5) * 0.3], false);
      }
      props.add(willow);
      const [rx, rz] = edgePos(rng, 0.55, 0.72);
      addRock(extra, rx, rz, 0.14, rng, 0x8aa8a0);
    } else {
      // deserto
      addGrassPatch(group, rng, 95, dryGrassGeo);
      // dune morbide
      for (let i = 0; i < 3; i++) {
        const [dx, dz] = edgePos(rng, 0.28, 0.52);
        add(props, GEO.sphere, groundMat('sabbia', 0xfff2d0), [dx, TOP_Y - 0.1 - i * 0.02, dz], [0.5 - i * 0.09, 0.2 - i * 0.03, 0.42 - i * 0.07], [0, rng() * 3, 0]);
      }
      const [cx, cz] = edgePos(rng, 0.54, 0.68);
      addCactus(props, cx, cz, 1, rng);
      const [oax, oaz] = edgePos(rng, 0.46, 0.58);
      const oasis = add(props, GEO.disc, mat(0x3db8d8, 0x2e9fc9, 0.4, 0.95), [oax, TOP_Y + 0.02, oaz], [0.24, 0.03, 0.2], [0, rng() * 3, 0], false);
      oasis.raycast = () => undefined;
      addGrassPatch(group, rng, 36, reedGeo, { x: oax, z: oaz, rMin: 0.2, rMax: 0.32 });
      if (rng() > 0.35) {
        const [plx, plz] = edgePos(rng, 0.52, 0.64);
        addPalm(props, plx, plz, 0.95, rng);
      } else {
        const [c2x, c2z] = edgePos(rng, 0.56, 0.72);
        addCactus(extra, c2x, c2z, 0.62, rng);
      }
      for (let i = 0; i < 4; i++) {
        const [x, z] = edgePos(rng, 0.4, 0.78);
        addRock(extra, x, z, 0.1 + rng() * 0.07, rng, 0xc9a06b);
      }
      // ossa sbiancate
      const [bx, bz] = edgePos(rng, 0.48, 0.66);
      const bones = new THREE.Group();
      bones.position.set(bx, TOP_Y + 0.03, bz);
      bones.rotation.y = rng() * Math.PI * 2;
      add(bones, GEO.cylinder, mat(0xf7efdc), [0, 0, 0], [0.03, 0.34, 0.03], [Math.PI / 2, 0, 0.5], false);
      add(bones, GEO.sphere, mat(0xf7efdc), [-0.09, 0.02, 0.15], [0.055, 0.045, 0.055], [0, 0, 0], false);
      add(bones, GEO.sphere, mat(0xf7efdc), [0.09, 0.02, -0.15], [0.055, 0.045, 0.055], [0, 0, 0], false);
      add(bones, GEO.torus, mat(0xf2e3c4), [0.16, 0.05, 0.1], [0.11, 0.11, 0.11], [0.4, 0.6, 0], false);
      extra.add(bones);
      // fiori del deserto sparsi
      for (let i = 0; i < 6; i++) {
        const [x, z] = edgePos(rng, 0.4, 0.78);
        add(extra, GEO.sphere, mat(FLOWER_COLORS[Math.floor(rng() * FLOWER_COLORS.length)]), [x, TOP_Y + 0.05, z], [0.04, 0.035, 0.04], [0, 0, 0], false);
      }
    }
    return group;
  }

  function buildWellGroup(
    col: number,
    row: number,
  ): { group: THREE.Group; crystals: THREE.Group; elixir: THREE.Group; elixirHaloMat: THREE.SpriteMaterial; glow: THREE.PointLight; crystalMat: THREE.MeshToonMaterial } {
    const rng = seededRng(cellSeed(col, row, 11));
    const group = islandBase('well', null, 0x8a9a7a, rng);
    addGrassPatch(group, rng, 90);
    addFlowerPatch(group, rng, 20);
    add(group, GEO.cylinder, groundMat('roccia', 0xb8c0c4), [0, TOP_Y + 0.06, 0], [0.52, 0.15, 0.52]);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      add(group, GEO.box, mat(i % 2 ? 0x9aa8ac : 0xb8c4c8, 0, 0, 1, true), [Math.cos(a) * 0.5, TOP_Y + 0.15, Math.sin(a) * 0.5], [0.2, 0.13, 0.14], [0, -a, 0], false);
    }
    const basin = add(group, GEO.disc, mat(0x54d8f2, 0x35c4ee, 0.85, 0.96), [0, TOP_Y + 0.145, 0], [0.43, 0.03, 0.43], [0, 0, 0], false);
    basin.raycast = () => undefined;
    const rippleMat = ownedBasic(0xeaffff, 0.55);
    const ripple = new THREE.Mesh(GEO.torus, rippleMat);
    ripple.rotation.x = Math.PI / 2;
    ripple.position.y = TOP_Y + 0.17;
    ripple.raycast = () => undefined;
    group.add(ripple);
    rippleFx.push({ mesh: ripple, mat: rippleMat, phase: rng(), baseScale: 0.36, root: group });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      add(
        group,
        GEO.octa,
        mat(0x8fa89b, 0, 0, 1, true),
        [Math.cos(a) * 0.62, TOP_Y + 0.07, Math.sin(a) * 0.62],
        [0.11, 0.13, 0.11],
        [0, a, 0],
        false,
      );
    }
    const crystals = new THREE.Group();
    crystals.position.y = TOP_Y + 0.62;
    const crystalMat = new THREE.MeshToonMaterial({
      color: 0x6fd4f7,
      emissive: 0x2ea8e8,
      emissiveIntensity: 1.05,
      gradientMap,
      transparent: true,
      opacity: 0.94,
    });
    crystalMat.userData.disposeWithGroup = true;
    pulseFx.push({ mat: crystalMat, phase: rng() * Math.PI * 2, base: 1.05, amp: 0.3, root: group });
    add(crystals, GEO.octa, crystalMat, [0, 0.22, 0], [0.21, 0.72, 0.21], [0, 0.4, 0], false);
    add(crystals, GEO.octa, crystalMat, [0.28, -0.02, 0.12], [0.14, 0.46, 0.14], [0.2, 0, -0.38], false);
    add(crystals, GEO.octa, crystalMat, [-0.27, -0.06, -0.08], [0.12, 0.4, 0.12], [-0.15, 0, 0.42], false);
    add(crystals, GEO.octa, mat(0xbfeaff, 0x7ad4ff, 1.0, 0.95), [0.08, -0.14, -0.24], [0.09, 0.3, 0.09], [0.35, 0, -0.15], false);
    group.add(crystals);
    // Sfera di elisir: la carica del pozzo, sospesa sopra il cristallo.
    // Visibile e pulsante da carico; nascosta (cristallo fioco) da scarico.
    const elixir = new THREE.Group();
    elixir.position.y = TOP_Y + 1.92;
    const orbMat = new THREE.MeshBasicMaterial({ color: 0x9be7f2 });
    orbMat.userData.disposeWithGroup = true;
    const orb = new THREE.Mesh(GEO.sphere, orbMat);
    orb.scale.setScalar(0.145);
    orb.raycast = () => undefined;
    elixir.add(orb);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    coreMat.userData.disposeWithGroup = true;
    const core = new THREE.Mesh(GEO.sphere, coreMat);
    core.scale.setScalar(0.075);
    core.position.set(-0.04, 0.05, -0.08);
    core.raycast = () => undefined;
    elixir.add(core);
    const elixirHaloMat = new THREE.SpriteMaterial({
      map: haloTexture,
      color: 0x8fe3dd,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    elixirHaloMat.userData.disposeWithGroup = true;
    const elixirHalo = new THREE.Sprite(elixirHaloMat);
    elixirHalo.scale.set(0.95, 0.95, 1);
    elixirHalo.raycast = () => undefined;
    elixir.add(elixirHalo);
    group.add(elixir);
    const glow = detail(new THREE.PointLight(0x54e0d2, 5, 4.5, 1.8));
    glow.position.y = TOP_Y + 0.9;
    group.add(glow);
    return { group, crystals, elixir, elixirHaloMat, glow, crystalMat };
  }

  function buildGodGroup(owner: number): { group: THREE.Group; orb: THREE.Object3D; halo: THREE.Object3D; badge: Badge } {
    const rng = seededRng(cellSeed(3, owner === 0 ? 8 : 0, 23));
    const color = OWNER_COLORS[owner];
    const group = islandBase('god', owner, 0xa88a6e, rng);
    addGrassPatch(group, rng, 80);
    addFlowerPatch(group, rng, 22);
    const statue = new THREE.Group();
    statue.position.y = TOP_Y;
    statue.scale.setScalar(1.28);
    group.add(statue);

    const stone = groundMat('roccia', 0xd8cfc0);
    const stoneDark = groundMat('roccia', 0xa89a86);
    const stoneLight = mat(0xf2e8d8);
    const accent = mat(color, color, 0.3);
    const gold = mat(0xe8c872, 0xe8c872, 0.4);

    // base rocciosa monumentale con gradini e massi
    add(statue, GEO.cylinder, stoneDark, [0, 0.12, 0], [0.58, 0.24, 0.58]);
    add(statue, GEO.cylinder, stone, [0, 0.3, 0], [0.48, 0.16, 0.48]);
    for (let i = 0; i < 3; i++) {
      add(statue, GEO.box, stone, [0, 0.05 + i * 0.07, -0.52 - (2 - i) * 0.13], [0.52 - i * 0.06, 0.09, 0.2]);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      add(statue, GEO.rock, stoneDark, [Math.cos(a) * 0.56, 0.1, Math.sin(a) * 0.56], [0.16, 0.13, 0.15], [rng(), rng() * 3, rng()], false);
    }
    // pilastri laterali con capitelli e stendardi del proprietario
    for (const side of [-1, 1]) {
      add(statue, GEO.box, stoneDark, [side * 0.62, 0.18, 0.18], [0.2, 0.36, 0.2]);
      add(statue, GEO.cylinder, stone, [side * 0.62, 0.85, 0.18], [0.09, 1.05, 0.09]);
      add(statue, GEO.box, stone, [side * 0.62, 1.44, 0.18], [0.24, 0.13, 0.24]);
      add(statue, GEO.sphere, accent, [side * 0.62, 1.58, 0.18], [0.08, 0.08, 0.08], [0, 0, 0], false);
      const banner = add(statue, GEO.box, accent, [side * 0.62, 1.02, 0.04], [0.2, 0.72, 0.035], [0.06, 0, side * 0.04], false);
      banner.raycast = () => undefined;
      add(statue, GEO.octa, gold, [side * 0.62, 1.08, 0.01], [0.055, 0.085, 0.03], [0, 0, 0], false);
      add(statue, GEO.cone, accent, [side * 0.62, 0.6, 0.04], [0.1, 0.2, 0.03], [Math.PI, 0, 0], false);
    }

    // veste lunga con pieghe, fascia e cintura
    add(statue, new THREE.CylinderGeometry(0.21, 0.44, 0.92, 14), stoneLight, [0, 0.82, 0]);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      add(statue, GEO.box, stone, [Math.cos(a) * 0.34, 0.68, Math.sin(a) * 0.34], [0.055, 0.62, 0.055], [Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22], false);
    }
    add(statue, GEO.box, accent, [0, 1.02, -0.27], [0.17, 0.72, 0.06], [0.12, 0, 0.5], false);
    add(statue, GEO.torus, gold, [0, 1.2, 0], [0.27, 0.27, 0.27], [Math.PI / 2, 0, 0], false);
    add(statue, GEO.octa, accent, [0, 1.2, -0.29], [0.06, 0.09, 0.04], [0, 0, 0], false);
    // torso, pettorale e spallacci
    add(statue, GEO.capsule, stoneLight, [0, 1.42, 0], [0.44, 0.4, 0.4]);
    add(statue, GEO.box, stone, [0, 1.46, -0.24], [0.42, 0.42, 0.1], [0.1, 0, 0], false);
    add(statue, GEO.octa, accent, [0, 1.5, -0.32], [0.08, 0.12, 0.05], [0, 0, 0], false);
    for (const side of [-1, 1]) {
      add(statue, GEO.sphere, stone, [side * 0.34, 1.62, 0], [0.17, 0.14, 0.17]);
      add(statue, GEO.torus, gold, [side * 0.34, 1.56, 0], [0.15, 0.15, 0.15], [Math.PI / 2, 0, 0], false);
    }
    // braccia modellate: una alzata verso la sfera, una con scettro/ramo
    add(statue, GEO.cylinder, stoneLight, [0.44, 1.62, -0.04], [0.075, 0.46, 0.075], [0.2, 0, -0.85]);
    add(statue, GEO.cylinder, stoneLight, [0.62, 1.82, -0.1], [0.065, 0.4, 0.065], [0.15, 0, -0.25]);
    add(statue, GEO.sphere, stoneLight, [0.68, 2.02, -0.13], [0.085, 0.085, 0.085], [0, 0, 0], false);
    add(statue, GEO.cylinder, stoneLight, [-0.44, 1.42, -0.02], [0.075, 0.46, 0.075], [0.1, 0, 0.55]);
    add(statue, GEO.cylinder, stoneLight, [-0.58, 1.12, -0.08], [0.065, 0.4, 0.065], [0.2, 0, 0.2]);
    add(statue, GEO.sphere, stoneLight, [-0.62, 0.92, -0.12], [0.085, 0.085, 0.085], [0, 0, 0], false);
    if (owner === 0) {
      add(statue, GEO.cylinder, gold, [-0.64, 1.05, -0.14], [0.03, 1.5, 0.03], [0.05, 0, 0.06]);
      add(statue, GEO.sphere, gold, [-0.68, 1.86, -0.18], [0.11, 0.11, 0.11], [0, 0, 0], false);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        add(statue, GEO.cone, gold, [-0.68 + Math.cos(a) * 0.17, 1.86 + Math.sin(a) * 0.17, -0.18], [0.035, 0.14, 0.035], [0, 0, a - Math.PI / 2], false);
      }
    } else {
      add(statue, GEO.cylinder, mat(0x7a5230), [-0.64, 1.05, -0.14], [0.035, 1.5, 0.035], [0.05, 0, 0.1]);
      add(statue, GEO.cylinder, mat(0x7a5230), [-0.56, 1.72, -0.14], [0.025, 0.4, 0.025], [0, 0, -0.7], false);
      add(statue, GEO.sphere, mat(0x5da653), [-0.72, 1.9, -0.14], [0.17, 0.15, 0.17], [0, 0, 0], false);
      add(statue, GEO.sphere, mat(0x7cc47a), [-0.52, 1.8, -0.2], [0.12, 0.11, 0.12], [0, 0, 0], false);
      add(statue, GEO.sphere, mat(0xff8fab), [-0.66, 2.02, -0.24], [0.05, 0.05, 0.05], [0, 0, 0], false);
    }
    const orb = add(statue, GEO.sphere, mat(color, color, 1.25), [0.72, 2.18, -0.16], [0.15, 0.15, 0.15], [0, 0, 0], false);
    add(statue, GEO.torus, gold, [0.72, 2.18, -0.16], [0.21, 0.21, 0.21], [0.7, 0.4, 0], false);

    // testa: volto, naso, sopracciglia, occhi luminosi, capelli
    add(statue, GEO.cylinder, stoneLight, [0, 1.78, 0], [0.11, 0.18, 0.11], [0, 0, 0], false);
    add(statue, GEO.sphere, stoneLight, [0, 1.98, 0], [0.23, 0.27, 0.23]);
    add(statue, GEO.cone, stoneLight, [0, 1.94, -0.24], [0.045, 0.14, 0.045], [-Math.PI / 2.2, 0, 0], false);
    add(statue, GEO.box, stone, [0, 2.08, -0.2], [0.3, 0.06, 0.07], [0.15, 0, 0], false);
    add(statue, GEO.sphere, mat(color, color, 1.1), [-0.09, 2.0, -0.21], [0.035, 0.035, 0.03], [0, 0, 0], false);
    add(statue, GEO.sphere, mat(color, color, 1.1), [0.09, 2.0, -0.21], [0.035, 0.035, 0.03], [0, 0, 0], false);
    add(statue, GEO.box, stone, [0, 1.82, -0.18], [0.16, 0.05, 0.06], [0, 0, 0], false);
    const hairMat = owner === 0 ? mat(0xb4763b) : mat(0x4f7d46);
    for (const side of [-1, 1]) {
      add(statue, GEO.capsule, hairMat, [side * 0.23, 1.82, 0.04], [0.11, 0.34, 0.11], [0, 0, side * 0.12], false);
      add(statue, GEO.sphere, hairMat, [side * 0.18, 2.14, 0.08], [0.13, 0.11, 0.13], [0, 0, 0], false);
    }
    add(statue, GEO.sphere, hairMat, [0, 2.2, 0.1], [0.22, 0.13, 0.2], [0, 0, 0], false);
    // corona e aureola
    add(statue, GEO.torus, gold, [0, 2.2, 0], [0.2, 0.2, 0.2], [Math.PI / 2, 0, 0], false);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(statue, GEO.cone, gold, [Math.cos(a) * 0.19, 2.34, Math.sin(a) * 0.19], [0.045, 0.16, 0.045], [0, 0, 0], false);
    }
    const halo = add(statue, GEO.torus, mat(color, color, 1.15), [0, 2.46, 0.05], [0.38, 0.38, 0.38], [Math.PI / 2.6, 0, 0], false);
    // ali a piume stratificate dietro le spalle
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        add(
          statue,
          GEO.cone,
          i % 2 ? stone : accent,
          [side * (0.44 + i * 0.13), 1.62 - i * 0.14, 0.24 + i * 0.05],
          [0.15 - i * 0.02, 0.78 - i * 0.1, 0.05],
          [0.3, 0, side * (0.85 + i * 0.22)],
          false,
        );
      }
    }
    // corona distintiva: raggi di sole (giocatore 0) o corna con foglie (giocatore 1)
    if (owner === 0) {
      for (let i = 0; i < 9; i++) {
        const a = (i / 8 - 0.5) * Math.PI * 1.15;
        add(statue, GEO.cone, gold, [Math.sin(a) * 0.46, 2.08 + Math.cos(a) * 0.46, 0.16], [0.07, 0.36, 0.045], [0, 0, -a], false);
      }
    } else {
      for (const side of [-1, 1]) {
        add(statue, GEO.cylinder, mat(0x8a6a4a), [side * 0.32, 2.42, 0.04], [0.04, 0.62, 0.04], [0, 0, side * -0.55], false);
        add(statue, GEO.cylinder, mat(0x8a6a4a), [side * 0.5, 2.6, 0.04], [0.032, 0.42, 0.032], [0, 0, side * -1.0], false);
        add(statue, GEO.cylinder, mat(0x8a6a4a), [side * 0.42, 2.66, 0.04], [0.028, 0.36, 0.028], [0, 0, side * -0.25], false);
        add(statue, GEO.sphere, mat(0x5da653), [side * 0.3, 2.3, 0.1], [0.12, 0.1, 0.12], [0, 0, 0], false);
      }
    }
    // bracieri con fiamme pulsanti ai lati del piedistallo
    for (const side of [-1, 1]) {
      add(group, GEO.cylinder, mat(0x6e5a44), [side * 0.7, TOP_Y + 0.16, -0.44], [0.09, 0.32, 0.09]);
      add(group, GEO.cylinder, mat(0x8a6a4a), [side * 0.7, TOP_Y + 0.36, -0.44], [0.15, 0.09, 0.15]);
      const flameMat = new THREE.MeshToonMaterial({
        color: 0xffb347,
        emissive: 0xff7a2a,
        emissiveIntensity: 1.5,
        gradientMap,
      });
      flameMat.userData.disposeWithGroup = true;
      pulseFx.push({ mat: flameMat, phase: rng() * Math.PI * 2, base: 1.5, amp: 0.6, root: group });
      add(group, GEO.cone, flameMat, [side * 0.7, TOP_Y + 0.56, -0.44], [0.1, 0.32, 0.1], [0, 0, side * 0.08], false);
      add(group, GEO.cone, mat(0xffe2a0, 0xffc93c, 1.2), [side * 0.7, TOP_Y + 0.53, -0.44], [0.055, 0.21, 0.055], [0, 0, 0], false);
    }
    const badge = makeBadge(owner);
    badge.sprite.position.y = TOP_Y + 3.28;
    badge.sprite.scale.set(1.05, 0.52, 1);
    group.add(badge.sprite);
    group.rotation.y = owner === 0 ? 0 : Math.PI;
    return { group, orb, halo, badge };
  }

  // ----- figurine creature / strutture -----

  interface BuiltFigure {
    group: THREE.Group;
    body: THREE.Group;
    badge: Badge;
    bubble: THREE.Mesh;
    mats: FlashMat[];
    wings: THREE.Object3D[];
    tail: THREE.Object3D | null;
    hover: boolean;
    baseScale: number;
    idleAmp: number;
  }


  function buildFigure(def: CardDef, creature: Creature): BuiltFigure {
    const pal = ELEMENT_PALETTE[def.element];
    const ownerColor = OWNER_COLORS[creature.owner];
    const mats: FlashMat[] = [];
    const wings: THREE.Object3D[] = [];
    let tail: THREE.Object3D | null = null;

    // materiale clonato per figurina (con cache): serve per il flash da danno
    const cmCache = new Map<string, THREE.MeshToonMaterial>();
    const cm = (color: number, emissive = 0, intensity = 0, opacity = 1): THREE.MeshToonMaterial => {
      const key = `${color}|${emissive}|${intensity}|${opacity}`;
      let m = cmCache.get(key);
      if (!m) {
        m = new THREE.MeshToonMaterial({
          color,
          emissive,
          emissiveIntensity: intensity,
          gradientMap,
          transparent: opacity < 1,
          opacity,
        });
        cmCache.set(key, m);
        mats.push({ mat: m, emissive: new THREE.Color(emissive), intensity });
      }
      return m;
    };
    const eyeMat = mat(0x2b2118);
    const skinMat = cm(0xf2d5b8);
    const bodyMat = cm(pal.body);
    const accentMat = cm(pal.accent);
    const darkMat = cm(pal.dark);
    const lightMat = cm(pal.light);
    const glowMat = cm(pal.glow, pal.glow, 1.0);

    const group = new THREE.Group();
    // base disco del proprietario
    add(group, GEO.disc, mat(ownerColor, ownerColor, 0.22), [0, 0.045, 0], [0.43, 0.09, 0.43]);
    add(group, GEO.torus, mat(ownerColor, ownerColor, 0.45), [0, 0.1, 0], [0.43, 0.43, 0.43], [Math.PI / 2, 0, 0], false);
    // anello interno del colore elemento: lettura immediata in campo
    add(group, GEO.torus, mat(pal.glow, pal.glow, 0.65), [0, 0.105, 0], [0.33, 0.33, 0.33], [Math.PI / 2, 0, 0], false);
    const body = new THREE.Group();
    body.position.y = 0.09;
    group.add(body);

    const kind = silhouetteOf(def);
    const taunt = creature.keywords.includes('provocazione');
    const ranged = creature.keywords.includes('distanza');
    let badgeY = 1.45;
    let hover = false;

    let bubbleY = 0.72;
    let bubbleScale: V3 = [0.66, 0.78, 0.66];
    let scaleBoost = 1;
    let specialFigure = false;
    let idleAmp = 1;

    // helper per figurine speciali modellate in 3D: ogni unità (creatura o
    // struttura) ha la sua figurina dedicata e riconoscibile, coerente con
    // la sua illustrazione; niente silhouette generiche per le unità.
    const rngFigure = seededRng(
      [...def.id].reduce((acc, ch) => (Math.imul(acc, 31) + ch.charCodeAt(0)) | 0, 17),
    );
    // ===== Kit figurine chibi (restyling anti-slop) =====
    // Principi: proporzioni uniformi e curate (testa grande ~40% dell'altezza,
    // corpo compatto, arti corti), silhouette pulite da poche forme grandi,
    // palette ristretta per personaggio (3-4 colori dall'illustrazione),
    // occhi grandi coerenti con riflesso, 1-2 dettagli firma, contorno scuro
    // sottile (passata outline in fondo) e idle (respiro/bob/ali/coda).
    // Fronte della figurina: -z. badgeY/bubbleY/scaleBoost regolati per archetipo.
    type Mat = THREE.MeshToonMaterial;
    const M = (color: number, emissive = 0, intensity = 0, opacity = 1): Mat =>
      cm(color, emissive, intensity, opacity);
    const noOl = (mesh: THREE.Mesh): THREE.Mesh => {
      mesh.userData.noOutline = true;
      mesh.raycast = () => undefined;
      return mesh;
    };
    const ball = (m: Mat, x: number, y: number, z: number, rx: number, ry = rx, rz = rx): THREE.Mesh =>
      add(body, GEO.sphere, m, [x, y, z], [rx, ry, rz]);
    const caps = (m: Mat, x: number, y: number, z: number, r: number, len: number, rot: V3 = [0, 0, 0]): THREE.Mesh =>
      add(body, GEO.capsule, m, [x, y, z], [r * 2, len / 2, r * 2], rot);
    const cone = (m: Mat, x: number, y: number, z: number, r: number, h: number, rot: V3 = [0, 0, 0]): THREE.Mesh =>
      add(body, GEO.cone, m, [x, y, z], [r, h, r], rot);
    const cyl = (m: Mat, x: number, y: number, z: number, r: number, h: number, rot: V3 = [0, 0, 0]): THREE.Mesh =>
      add(body, GEO.cylinder, m, [x, y, z], [r, h, r], rot);
    const box = (m: Mat, x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: V3 = [0, 0, 0]): THREE.Mesh =>
      add(body, GEO.box, m, [x, y, z], [sx, sy, sz], rot);
    const octa = (m: Mat, x: number, y: number, z: number, sx: number, sy: number, sz = sx, rot: V3 = [0, 0, 0]): THREE.Mesh =>
      add(body, GEO.octa, m, [x, y, z], [sx, sy, sz], rot);
    const ring = (m: Mat, x: number, y: number, z: number, r: number, rot: V3 = [Math.PI / 2, 0, 0]): THREE.Mesh =>
      add(body, GEO.torus, m, [x, y, z], [r, r, r], rot, false);
    /** Cilindro conico (gonne, tronchi, torri): raggio alto/basso veri. */
    const taper = (m: Mat, x: number, y: number, z: number, rTop: number, rBot: number, h: number, rot: V3 = [0, 0, 0]): THREE.Mesh =>
      add(body, new THREE.CylinderGeometry(rTop, rBot, h, 14), m, [x, y, z], [1, 1, 1], rot);

    /** Segmento capsula tra due punti (braccia, rami): mani sempre a contatto. */
    const limb = (m: Mat, from: V3, to: V3, r: number): THREE.Mesh => {
      const a = new THREE.Vector3(...from);
      const b = new THREE.Vector3(...to);
      const dir = b.clone().sub(a);
      const len = Math.max(0.05, dir.length());
      const mesh = add(body, GEO.capsule, m, [0, 0, 0], [r * 2, len / 2, r * 2]);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      return mesh;
    };

    type Mood = 'happy' | 'angry' | 'sleepy' | 'glow';
    const faceEyes = (y: number, z: number, spread: number, r = 0.048, mood: Mood = 'happy', glow = 0xffd24d): void => {
      for (const side of [-1, 1]) {
        const eye = ball(mood === 'glow' ? M(glow, glow, 1.1) : eyeMat, side * spread, y, z, r, mood === 'sleepy' ? r * 0.35 : r * 1.18, r * 0.55);
        noOl(eye);
        if (mood !== 'sleepy') {
          noOl(ball(M(0xffffff), side * spread - r * 0.34, y + r * 0.42, z - r * 0.5, r * 0.36));
        }
        if (mood === 'angry') {
          noOl(box(eyeMat, side * spread, y + r * 1.7, z - r * 0.3, r * 2.1, r * 0.42, r * 0.4, [0, 0, side * -0.55]));
        }
      }
    };
    const smile = (y: number, z: number, w = 0.075, open = false): void => {
      if (open) {
        noOl(ball(M(0x7a3b2e), 0, y, z, w * 0.72, w * 0.9, w * 0.4));
        return;
      }
      const arc = new THREE.Mesh(new THREE.TorusGeometry(w, 0.013, 6, 14, Math.PI), eyeMat);
      arc.position.set(0, y + w * 0.55, z);
      arc.rotation.z = Math.PI;
      body.add(noOl(arc));
    };
    const cheeks = (y: number, z: number, spread: number): void => {
      for (const side of [-1, 1]) noOl(ball(M(0xf2a48a, 0, 0, 0.85), side * spread, y, z, 0.045, 0.032, 0.02));
    };

    /** Ali piumate/membranose: due forme grandi per lato, registrate per il flap. */
    const wingsPair = (y: number, z: number, mWing: Mat, mTip: Mat, len = 0.62, bat = false): void => {
      for (const side of [-1, 1]) {
        const wing = new THREE.Group();
        wing.position.set(side * 0.2, y, z);
        wing.userData.side = side;
        wing.userData.baseZ = side * -0.32;
        wing.rotation.z = wing.userData.baseZ as number;
        const main = add(wing, GEO.sphere, mWing, [side * len * 0.44, 0.03, 0.04], [len * 0.52, 0.075, bat ? 0.3 : 0.24], [0, side * 0.28, 0]);
        const tip = add(wing, GEO.sphere, mTip, [side * len * 0.86, -0.03, 0.15], [len * 0.4, 0.06, bat ? 0.24 : 0.18], [0, side * 0.5, 0]);
        if (bat) {
          add(wing, GEO.cone, mTip, [side * len * 1.12, -0.06, 0.24], [0.07, len * 0.42, 0.03], [0, 0, side * 1.5], false);
          void main; void tip;
        }
        body.add(wing);
        wings.push(wing);
      }
    };
    /** Coda come gruppo animato (sway in applyCreatureVisual). */
    const makeTail = (x: number, y: number, z: number, build: (t: THREE.Group) => void): void => {
      const t = new THREE.Group();
      t.position.set(x, y, z);
      build(t);
      tail = t;
      body.add(t);
    };
    const tailCone = (m: Mat, len = 0.5, r = 0.09, tilt = 1.9): void => {
      makeTail(0, 0.6, 0.44, (t) => {
        add(t, GEO.cone, m, [0, 0.08, len * 0.36], [r, len, r], [tilt, 0, 0]);
      });
    };

    interface ChibiOpts {
      skin?: number;
      robe?: boolean;
      dress?: boolean;
      belly?: number;
      mood?: Mood;
      handL?: V3;
      handR?: V3;
      noArms?: boolean;
    }
    /** Umanoide chibi: testa r=0.30, torso compatto, arti corti. Ritorna la Y della testa. */
    const chibi = (main: Mat, dark: Mat, light: Mat, opts: ChibiOpts = {}): number => {
      const skin = M(opts.skin ?? 0xf2d5b8);
      if (opts.robe || opts.dress) {
        taper(main, 0, 0.4, 0, 0.23, opts.dress ? 0.46 : 0.42, 0.8);
        ball(main, 0, 0.74, 0, 0.27, 0.26, 0.24);
        if (opts.belly !== undefined) ball(M(opts.belly), 0, 0.66, -0.17, 0.17, 0.2, 0.12);
        ring(dark, 0, 0.58, 0, 0.27);
        for (const side of [-1, 1]) ball(dark, side * 0.15, 0.05, -0.34, 0.1, 0.06, 0.14);
      } else {
        for (const side of [-1, 1]) {
          caps(dark, side * 0.14, 0.2, 0, 0.09, 0.3);
          ball(dark, side * 0.14, 0.055, -0.06, 0.11, 0.065, 0.15);
        }
        ball(main, 0, 0.58, 0, 0.31, 0.34, 0.27);
        if (opts.belly !== undefined) ball(M(opts.belly), 0, 0.52, -0.16, 0.2, 0.24, 0.14);
        ring(dark, 0, 0.42, 0, 0.285);
      }
      if (!opts.noArms) {
        const handL = opts.handL ?? [-0.47, 0.46, -0.06];
        const handR = opts.handR ?? [0.47, 0.46, -0.06];
        limb(main, [-0.27, 0.78, -0.02], handL, 0.085);
        limb(main, [0.27, 0.78, -0.02], handR, 0.085);
        ball(skin, handL[0], handL[1], handL[2], 0.085);
        ball(skin, handR[0], handR[1], handR[2], 0.085);
      }
      ball(skin, 0, 1.16, -0.02, 0.3, 0.3, 0.28);
      faceEyes(1.2, -0.285, 0.115, 0.05, opts.mood ?? 'happy');
      cheeks(1.08, -0.27, 0.19);
      smile(1.02, -0.295, 0.07, opts.mood === 'happy' && rngFigure() > 0.6);
      void light;
      badgeY = 1.82;
      bubbleY = 0.78;
      return 1.16;
    };
    const hairCap = (color: number, long = false): void => {
      const m = M(color);
      ball(m, 0, 1.3, 0.05, 0.315, 0.27, 0.3);
      if (long) ball(m, 0, 0.92, 0.2, 0.3, 0.44, 0.16);
      else ball(m, 0, 1.38, -0.12, 0.26, 0.16, 0.2);
    };
    const beard = (color: number, len = 0.42): void => {
      cone(M(color), 0, 1.16 - len / 2, -0.2, 0.2, len, [0.18, 0, 0]);
      ball(M(color), 0, 1.02, -0.24, 0.17, 0.12, 0.12);
    };
    const hood = (color: number): void => {
      const m = M(color);
      ball(m, 0, 1.24, 0.09, 0.35, 0.36, 0.33);
      cone(m, 0, 1.52, 0.16, 0.17, 0.42, [0.75, 0, 0]);
    };
    const wizardHat = (color: number, band: number): void => {
      cyl(M(color), 0, 1.4, 0, 0.42, 0.045);
      cone(M(color), 0, 1.72, 0.03, 0.27, 0.68, [0.16, 0, 0.1]);
      ring(M(band), 0, 1.46, 0.01, 0.27);
    };
    const wideHat = (color: number): void => {
      cyl(M(color), 0, 1.42, 0, 0.46, 0.04);
      ball(M(color), 0, 1.5, 0, 0.26, 0.17, 0.26);
    };
    const crown = (gem = 0xd94b6a): void => {
      const gold = M(0xf2c14e, 0xd9a83e, 0.35);
      cyl(gold, 0, 1.46, -0.02, 0.27, 0.13);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        cone(gold, Math.sin(a) * 0.24, 1.6, -0.02 + Math.cos(a) * 0.24, 0.07, 0.18);
      }
      noOl(octa(M(gem, gem, 0.8), 0, 1.47, -0.29, 0.055, 0.08, 0.04));
    };
    const horns = (color: number, big = false): void => {
      for (const side of [-1, 1]) {
        cone(M(color), side * 0.22, 1.42, -0.02, big ? 0.09 : 0.065, big ? 0.34 : 0.24, [0, 0, side * -0.5]);
      }
    };
    const pointyEars = (skin: number): void => {
      for (const side of [-1, 1]) cone(M(skin), side * 0.34, 1.22, 0, 0.07, 0.26, [0, 0, side * -1.25]);
    };
    const staff = (x: number, orbColor: number, h = 1.5): void => {
      cyl(M(0x7a5230), x, h / 2, -0.14, 0.035, h, [0.08, 0, x > 0 ? -0.07 : 0.07]);
      noOl(ball(M(orbColor, orbColor, 1.0), x + (x > 0 ? 0.05 : -0.05), h + 0.1, -0.2, 0.11));
      ring(M(0xc9a24d, 0x8a5a1a, 0.3), x + (x > 0 ? 0.05 : -0.05), h + 0.1, -0.2, 0.15, [0.4, 0.3, 0]);
    };
    const sword = (x: number, y = 0.72): void => {
      box(M(0xd8dde6), x, y + 0.3, -0.16, 0.055, 0.62, 0.11, [0.3, 0, x > 0 ? -0.3 : 0.3]);
      box(M(0xc9a24d, 0x8a5a1a, 0.25), x - (x > 0 ? 0.08 : -0.08), y, -0.1, 0.22, 0.05, 0.08, [0, 0, x > 0 ? -0.3 : 0.3]);
    };
    const spear = (x: number, tipColor = 0xd8dde6): void => {
      cyl(M(0x7a5230), x, 0.78, -0.14, 0.032, 1.62, [0.1, 0, x > 0 ? -0.1 : 0.1]);
      cone(M(tipColor), x + (x > 0 ? 0.09 : -0.09), 1.72, -0.22, 0.075, 0.3, [0.1, 0, x > 0 ? -0.1 : 0.1]);
    };
    const bow = (x: number): void => {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.032, 8, 22, Math.PI * 1.15), M(0x7a5230));
      arc.position.set(x, 0.82, -0.3);
      arc.rotation.set(0, 0.3, Math.PI * 0.93);
      arc.castShadow = true;
      body.add(arc);
      cyl(M(0xf2dfba), x, 0.82, -0.36, 0.014, 0.6, [Math.PI / 2, 0, 0]);
      cone(M(0xd8dde6), x, 0.82, -0.7, 0.045, 0.13, [-Math.PI / 2, 0, 0]);
    };
    let hasShield = false;
    const shieldRound = (x: number, color: number, emblem: number): void => {
      hasShield = true;
      cyl(M(color), x, 0.62, -0.34, 0.34, 0.07, [Math.PI / 2, 0, 0]);
      ring(M(emblem, emblem, 0.25), x, 0.62, -0.39, 0.3, [0, 0, 0]);
      ball(M(emblem, emblem, 0.35), x, 0.62, -0.4, 0.1, 0.1, 0.05);
    };
    const shieldKite = (x: number, color: number, emblem: number): void => {
      hasShield = true;
      ball(M(color), x, 0.58, -0.36, 0.3, 0.42, 0.09);
      cone(M(color), x, 0.2, -0.36, 0.24, 0.34, [Math.PI, 0, 0]);
      octa(M(emblem, emblem, 0.4), x, 0.66, -0.46, 0.1, 0.15, 0.05);
    };
    const flameOrb = (x: number, y: number, z: number, s = 0.13): void => {
      noOl(ball(M(0xff8a3c, 0xff6a1a, 1.1), x, y, z, s, s * 1.25, s));
      noOl(cone(M(0xffc93c, 0xffb347, 1.1), x, y + s * 1.5, z, s * 0.62, s * 1.7, [0.15, 0, 0.1]));
    };

    interface QuadOpts { mood?: Mood; belly?: number; headY?: number; bodyY?: number; bulky?: number }
    /** Quadrupede chibi: corpo tondo, testa grande davanti, zampe corte. */
    const quadruped = (main: Mat, dark: Mat, light: Mat, opts: QuadOpts = {}): void => {
      const bulky = opts.bulky ?? 1;
      const bodyY = opts.bodyY ?? 0.52;
      for (const [lx, lz] of [[-0.19, -0.24], [0.19, -0.24], [-0.19, 0.27], [0.19, 0.27]] as const) {
        caps(dark, lx * bulky, 0.2, lz, 0.095, 0.32);
        ball(dark, lx * bulky, 0.055, lz - 0.05, 0.11, 0.06, 0.14);
      }
      ball(main, 0, bodyY, 0.02, 0.37 * bulky, 0.34 * bulky, 0.47);
      if (opts.belly !== undefined) ball(M(opts.belly), 0, bodyY - 0.1, -0.12, 0.27 * bulky, 0.24, 0.36);
      const headY = opts.headY ?? 0.8;
      ball(main, 0, headY, -0.48, 0.3, 0.29, 0.29);
      ball(light, 0, headY - 0.11, -0.7, 0.18, 0.14, 0.16);
      noOl(ball(dark, 0, headY - 0.04, -0.85, 0.06, 0.05, 0.045));
      faceEyes(headY + 0.08, -0.72, 0.13, 0.05, opts.mood ?? 'happy');
      badgeY = 1.5;
      bubbleY = 0.66;
      bubbleScale = [0.72, 0.72, 0.85];
    };
    const roundEars = (m: Mat, inner: Mat, y = 1.06, spread = 0.2): void => {
      for (const side of [-1, 1]) {
        ball(m, side * spread, y, -0.46, 0.11, 0.11, 0.06);
        noOl(ball(inner, side * spread, y, -0.52, 0.06, 0.06, 0.03));
      }
    };
    const pointyAnimalEars = (m: Mat, y = 1.1, spread = 0.18, h = 0.26): void => {
      for (const side of [-1, 1]) cone(m, side * spread, y, -0.46, 0.09, h, [0, 0, side * -0.3]);
    };
    const antlers = (color: number, y = 1.08): void => {
      const m = M(color);
      for (const side of [-1, 1]) {
        cyl(m, side * 0.2, y + 0.2, -0.44, 0.032, 0.5, [0.15, 0, side * -0.42]);
        cyl(m, side * 0.3, y + 0.34, -0.46, 0.024, 0.3, [0, 0, side * -0.95]);
        cyl(m, side * 0.26, y + 0.18, -0.5, 0.022, 0.24, [0.5, 0, side * -0.8]);
      }
    };
    /** Volatile chibi: corpo a uovo, testa grande, becco, ali e coda a ventaglio. */
    const bird = (main: Mat, dark: Mat, light: Mat, opts: { crest?: number; beak?: number; wingLen?: number } = {}): void => {
      hover = true;
      ball(main, 0, 0.62, 0.02, 0.31, 0.34, 0.4);
      ball(light, 0, 0.54, -0.16, 0.21, 0.25, 0.27);
      ball(main, 0, 1.0, -0.34, 0.27, 0.27, 0.27);
      cone(M(opts.beak ?? 0xf2a63c), 0, 0.94, -0.66, 0.1, 0.3, [-Math.PI / 2 - 0.15, 0, 0]);
      faceEyes(1.08, -0.56, 0.12, 0.052);
      cheeks(0.94, -0.54, 0.19);
      if (opts.crest !== undefined) {
        for (let i = -1; i <= 1; i++) cone(M(opts.crest, opts.crest, 0.35), i * 0.1, 1.34 - Math.abs(i) * 0.05, -0.3, 0.06, 0.3, [0.55, 0, i * -0.4]);
      }
      wingsPair(0.86, 0.05, dark, main, opts.wingLen ?? 0.66);
      makeTail(0, 0.56, 0.4, (t) => {
        for (let i = -1; i <= 1; i++) {
          add(t, GEO.cone, dark, [i * 0.13, -0.06, 0.3], [0.09, 0.62, 0.035], [1.95, i * 0.3, 0]);
        }
      });
      for (const side of [-1, 1]) cyl(M(opts.beak ?? 0xf2a63c), side * 0.11, 0.24, -0.04, 0.03, 0.26, [0.3, 0, 0]);
      badgeY = 1.72;
      bubbleY = 0.8;
    };
    /** Golem chibi: torso massiccio, braccia lunghe fino a terra, testa piccola incassata. */
    const golem = (main: Mat, dark: Mat, core: number, opts: { cracks?: boolean } = {}): void => {
      for (const side of [-1, 1]) {
        caps(dark, side * 0.2, 0.18, 0, 0.13, 0.3);
        ball(dark, side * 0.2, 0.06, -0.07, 0.16, 0.08, 0.2);
        limb(main, [side * 0.38, 0.92, -0.02], [side * 0.58, 0.18, -0.04], 0.15);
        ball(main, side * 0.58, 0.14, -0.04, 0.17, 0.15, 0.17);
      }
      ball(main, 0, 0.72, 0, 0.42, 0.42, 0.36);
      ball(main, 0, 1.24, -0.06, 0.24, 0.22, 0.23);
      faceEyes(1.28, -0.27, 0.1, 0.045, 'glow', core);
      noOl(octa(M(core, core, 1.15), 0, 0.74, -0.34, 0.13, 0.18, 0.07));
      if (opts.cracks) {
        const crack = M(core, core, 0.9);
        noOl(box(crack, -0.2, 0.92, -0.3, 0.035, 0.3, 0.03, [0, 0, 0.5]));
        noOl(box(crack, 0.24, 0.55, -0.3, 0.035, 0.26, 0.03, [0, 0, -0.6]));
        noOl(box(crack, 0.05, 1.34, -0.26, 0.03, 0.16, 0.03, [0, 0, 0.3]));
      }
      badgeY = 1.82;
      bubbleY = 0.8;
      bubbleScale = [0.78, 0.85, 0.72];
    };
    /** Base strutture: piedistallo di pietra coerente + tetto/elemento firma sopra. */
    const structureBase = (stone: number, trim: number): void => {
      taper(M(stone), 0, 0.42, 0, 0.4, 0.5, 0.84);
      cyl(M(trim), 0, 0.88, 0, 0.46, 0.1);
      cyl(M(stone), 0, 0.07, 0, 0.52, 0.14);
      box(M(0x5b4632), 0, 0.34, -0.44, 0.2, 0.4, 0.06);
      noOl(box(glowMat, 0, 0.66, -0.42, 0.13, 0.17, 0.04));
      badgeY = 1.95;
      bubbleY = 0.85;
      bubbleScale = [0.8, 0.95, 0.8];
      idleAmp = 0;
    };

    specialFigure = true;
    const id = def.id;
    if (id === 'n-recluta') {
      chibi(M(0x9a7a52), M(0x6b4a2f), lightMat, { belly: 0xcbb086 });
      hairCap(0x6b4429);
      ball(M(0x7d9b5a), 0, 0.72, 0.3, 0.24, 0.3, 0.16); // zaino
      cyl(M(0xb8a888), 0, 1.0, 0.34, 0.09, 0.4, [0, 0, Math.PI / 2]); // rotolo coperta
      sword(0.5, 0.5);
    } else if (id === 'n-guardiano') {
      chibi(M(0x8a6238), M(0x5b3d28), lightMat, { belly: 0xa87f55 });
      ball(M(0x7a7f8a), 0, 1.38, 0.02, 0.3, 0.18, 0.29); // elmo a calotta
      beard(0x8a6a4a, 0.34);
      shieldRound(-0.34, 0xa87f55, 0xe8c872);
      // lanterna firma nella mano destra
      cyl(M(0x4c3833), 0.52, 0.62, -0.2, 0.09, 0.2);
      noOl(ball(M(0xffd98a, 0xffc93c, 1.1), 0.52, 0.62, -0.2, 0.065));
      cone(M(0x4c3833), 0.52, 0.78, -0.2, 0.11, 0.12);
    } else if (id === 'n-falco') {
      bird(M(0x9a7a5c), M(0x6b4a2f), M(0xf2e3c4), { beak: 0x4c3833, wingLen: 0.78 });
      ball(M(0x6b4a2f), 0, 1.14, -0.3, 0.28, 0.2, 0.28); // cappuccio scuro
      faceEyes(1.08, -0.58, 0.12, 0.052, 'angry');
    } else if (id === 'n-arciere') {
      chibi(M(0x4f7a3e), M(0x35522a), lightMat, { belly: 0x6da653 });
      hood(0x4f7a3e);
      bow(-0.48);
      cyl(M(0x7a5230), 0.18, 0.92, 0.3, 0.09, 0.42, [0.3, 0, -0.35]); // faretra
      cone(M(0xd8dde6), 0.26, 1.16, 0.36, 0.04, 0.16, [0.3, 0, -0.35]);
    } else if (id === 'n-bruto') {
      chibi(M(0x7d9b5a), M(0x5b4632), lightMat, { belly: 0xa8c686, mood: 'happy' });
      scaleBoost = 1.12;
      ball(M(0x5b4632), 0, 1.4, 0.06, 0.24, 0.14, 0.24); // ciuffo
      noOl(ball(M(0xffb7d5), 0.16, 1.48, -0.1, 0.05)); // fiorellino firma
      ring(M(0x8a5f3a), 0, 0.44, 0, 0.3); // cintura
    } else if (id === 'n-saggia') {
      chibi(M(0x8a7a68), M(0x5b4a3a), lightMat, { robe: true, skin: 0xecc39b });
      hairCap(0xe8e2d4);
      beard(0xf2ede0, 0.55);
      staff(0.5, 0xbfe8dd);
      cyl(M(0xf2dfba), -0.42, 0.52, -0.18, 0.07, 0.34, [0.5, 0, 0.4]); // pergamena
    } else if (id === 'n-cavaliere') {
      quadruped(M(0x8a5f3a), M(0x5b3d28), M(0xc9a06b), { belly: 0xa87f55 });
      ball(M(0x4c3833), 0, 0.92, -0.42, 0.16, 0.3, 0.3); // criniera
      box(M(0xb48ce8), 0, 0.86, 0.08, 0.52, 0.1, 0.5); // gualdrappa
      // cavaliere chibi in sella
      const rider = new THREE.Group();
      rider.position.set(0, 0.62, 0.08);
      rider.scale.setScalar(0.72);
      body.add(rider);
      const savedBody = body;
      void savedBody;
      add(rider, GEO.capsule, M(0xb8bcc4), [0, 0.62, 0], [0.56, 0.42, 0.5]);
      add(rider, GEO.sphere, skinMat, [0, 1.16, -0.02], [0.3, 0.3, 0.28]);
      add(rider, GEO.sphere, M(0xd8dde6), [0, 1.32, 0.04], [0.32, 0.26, 0.31]);
      add(rider, GEO.box, M(0xd94b4b), [0, 1.58, 0.08], [0.07, 0.2, 0.42], [0.3, 0, 0]);
      add(rider, GEO.sphere, eyeMat, [-0.11, 1.2, -0.29], [0.05, 0.06, 0.03], [0, 0, 0], false);
      add(rider, GEO.sphere, eyeMat, [0.11, 1.2, -0.29], [0.05, 0.06, 0.03], [0, 0, 0], false);
      add(rider, GEO.capsule, M(0xb8bcc4), [0.36, 0.66, -0.06], [0.17, 0.24, 0.17], [-0.7, 0, -0.4]);
      spear(0.52);
      badgeY = 2.05;
      bubbleScale = [0.8, 0.95, 0.95];
    } else if (id === 'n-colosso') {
      golem(M(0x7d8a7a), M(0x55634f), 0xb8e986);
      scaleBoost = 1.18;
      ball(M(0x5da653), -0.3, 1.42, 0.05, 0.24, 0.16, 0.24); // muschio sul capo
      ball(M(0x6db85a), 0.42, 1.05, -0.2, 0.18, 0.14, 0.18);
      cone(M(0x4f9e57), 0.18, 1.52, -0.1, 0.07, 0.24, [0, 0, -0.4]); // germoglio
    } else if (id === 'n-torre') {
      structureBase(0xcbb894, 0xa87f55);
      taper(M(0xd9c9a8), 0, 1.28, 0, 0.42, 0.46, 0.72);
      cyl(M(0xa87f55), 0, 1.68, 0, 0.5, 0.1);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        box(M(0xcbb894), Math.cos(a) * 0.42, 1.82, Math.sin(a) * 0.42, 0.16, 0.2, 0.16, [0, -a, 0]);
      }
      cone(M(0xc96f4b), 0, 2.06, 0, 0.44, 0.5);
      cyl(M(0x5b4632), 0, 2.42, 0, 0.025, 0.5);
      box(M(ownerColor, ownerColor, 0.3), 0.16, 2.56, 0, 0.32, 0.16, 0.02);
      badgeY = 2.95;
    } else if (id === 'n-alchimista') {
      chibi(M(0x8a6a42), M(0x5b4632), lightMat, { belly: 0xb08d5a });
      wideHat(0x6b5232);
      noOl(ball(M(0x54e0d2, 0x35c4b2, 0.9), -0.18, 1.58, -0.18, 0.07)); // fialette sul cappello
      noOl(ball(M(0xb48ce8, 0x9a6ae0, 0.9), 0.02, 1.64, -0.2, 0.06));
      ball(M(0x7a5a38), 0, 0.74, 0.3, 0.27, 0.32, 0.18); // zaino alchemico
      noOl(ball(M(0x7ad84f, 0x5db83a, 0.9), -0.2, 0.98, 0.34, 0.1, 0.13, 0.1));
      noOl(ball(M(0x9a6ae0, 0x7a4fc9, 0.9), 0.18, 1.02, 0.32, 0.09, 0.12, 0.09));
      noOl(ball(M(0xffd24d, 0xffb347, 1.0), 0.5, 0.56, -0.22, 0.09, 0.12, 0.09)); // fiasca in mano
      cyl(M(0x8a6238), 0.5, 0.72, -0.22, 0.035, 0.12);
    } else if (id === 'n-bardo') {
      chibi(M(0x3e7a8a), M(0x8a4a3a), lightMat, { belly: 0xd9a86a, mood: 'happy' });
      hairCap(0xb85a32);
      ball(M(0x4f7a3e), 0, 1.42, 0.02, 0.3, 0.15, 0.29); // berretto
      cone(M(0xf2f2f2), 0.24, 1.62, 0.05, 0.05, 0.34, [0, 0, -0.7]); // piuma
      // liuto firma tenuto davanti
      ball(M(0xc98d4e), 0.05, 0.52, -0.4, 0.3, 0.34, 0.13);
      noOl(ball(M(0x5b3d28), 0.05, 0.56, -0.52, 0.09, 0.09, 0.03));
      box(M(0x8a5f3a), 0.42, 0.92, -0.42, 0.09, 0.62, 0.05, [0, 0, -0.65]);
      noOl(octa(M(0xffd98a, 0xffc93c, 0.9), -0.42, 1.05, -0.3, 0.05, 0.09, 0.03)); // nota musicale
    } else if (id === 'n-cacciatore') {
      chibi(M(0x6b5a44), M(0x453723), lightMat, { belly: 0x8a7a5c, mood: 'angry' });
      hairCap(0x453723, true);
      ring(M(0xa89a86), 0, 0.92, 0, 0.3); // collo di pelliccia
      ball(M(0xa89a86), 0, 0.86, 0.12, 0.34, 0.22, 0.3);
      // balestra firma
      box(M(0x7a5230), 0.1, 0.66, -0.48, 0.1, 0.12, 0.62);
      box(M(0x5b3d28), 0.1, 0.7, -0.72, 0.72, 0.06, 0.08, [0, 0.15, 0]);
      cone(M(0xd8dde6), 0.1, 0.68, -0.86, 0.04, 0.16, [-Math.PI / 2, 0, 0]);
      cyl(M(0x5b4632), -0.2, 0.95, 0.3, 0.09, 0.4, [0.3, 0, 0.35]); // faretra
    } else if (id === 'n-regina') {
      hover = true;
      chibi(M(0x2e6f9e), M(0x1d4d6e), lightMat, { dress: true, belly: 0x54a8c9, skin: 0xf6dcc4 });
      hairCap(0x3a2a3a, true);
      crown(0x54e0d2);
      noOl(ball(M(0xff8fab, 0xff6a8a, 0.5), -0.24, 1.52, -0.14, 0.07)); // conchiglie/coralli in corona
      noOl(ball(M(0xffb7d5, 0xff8fab, 0.5), 0.24, 1.5, -0.12, 0.06));
      wingsPair(0.92, 0.16, M(0xbfe8f2, 0x8fd4e8, 0.35, 0.92), M(0xe8f7fb, 0xbfe8f2, 0.3, 0.92), 0.72);
      staff(0.52, 0x54e0d2, 1.35);
      scaleBoost = 1.08;
    } else if (id === 'f-imp') {
      hover = true;
      chibi(M(0xd98a4e), M(0x8a4a2a), lightMat, { belly: 0xf2c79b, skin: 0xe8a86a, mood: 'happy' });
      scaleBoost = 0.9;
      horns(0x6e2b1f);
      pointyEars(0xe8a86a);
      wingsPair(0.88, 0.14, M(0x8a3a2a), M(0x6e2b1f), 0.52, true);
      tailCone(M(0x8a4a2a), 0.55, 0.06, 2.2);
      flameOrb(0.52, 0.62, -0.24, 0.1);
    } else if (id === 'f-lanciere') {
      chibi(M(0x4a3436), M(0x2e201c), lightMat, { belly: 0x6e3a30, skin: 0xd9a066, mood: 'angry' });
      ball(M(0x3a2a2e), 0, 1.34, 0.04, 0.32, 0.26, 0.31); // elmo scuro
      horns(0x2e201c, true);
      noOl(box(M(0xff7a2a, 0xff5a1a, 1.0), 0, 0.72, -0.28, 0.05, 0.34, 0.03)); // crepa lavica
      spear(0.52, 0xff8a3c);
      shieldKite(-0.36, 0x4a3436, 0xff7a2a);
    } else if (id === 'f-draghetto') {
      hover = true;
      ball(M(0x5a7a8a), 0, 0.58, 0.02, 0.32, 0.34, 0.42);
      ball(M(0xf2c79b), 0, 0.5, -0.16, 0.21, 0.25, 0.28);
      ball(M(0x5a7a8a), 0, 0.98, -0.36, 0.28, 0.27, 0.3);
      ball(M(0x6e8fa0), 0, 0.88, -0.62, 0.18, 0.14, 0.18);
      noOl(ball(M(0x2b2118), -0.07, 0.94, -0.78, 0.03));
      noOl(ball(M(0x2b2118), 0.07, 0.94, -0.78, 0.03));
      faceEyes(1.06, -0.6, 0.13, 0.055);
      cheeks(0.92, -0.58, 0.2);
      horns(0xf2e3c4);
      for (let i = 0; i < 3; i++) cone(M(0xff8a3c, 0xff6a1a, 0.55), 0, 0.94 - i * 0.16, -0.12 + i * 0.24, 0.07, 0.2, [-0.4, 0, 0]);
      wingsPair(0.86, 0.08, M(0xd95f33, 0xff7a2a, 0.35), M(0xffb347, 0xff9a3c, 0.45), 0.68, true);
      tailCone(M(0x5a7a8a), 0.7, 0.1, 2.0);
      for (const side of [-1, 1]) caps(M(0x5a7a8a), side * 0.18, 0.2, -0.14, 0.09, 0.3);
      badgeY = 1.68;
    } else if (id === 'f-fenice' || id === 'f-fenice-antica') {
      const ancient = id === 'f-fenice-antica';
      bird(M(0xf27a2a, 0xff7a2a, 0.45), M(0xd94b2a, 0xff5a1a, 0.5), M(0xffd98a, 0xffc93c, 0.55), {
        crest: 0xffc93c,
        beak: 0xf2c14e,
        wingLen: ancient ? 0.92 : 0.8,
      });
      if (ancient) {
        scaleBoost = 1.22;
        cyl(M(0xf2c14e, 0xd9a83e, 0.4), 0, 1.3, -0.34, 0.19, 0.1);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          cone(M(0xf2c14e, 0xd9a83e, 0.4), Math.sin(a) * 0.16, 1.42, -0.34 + Math.cos(a) * 0.16, 0.05, 0.14);
        }
        ring(M(0xffc93c, 0xffb347, 0.8), 0, 1.05, 0.28, 0.42, [0.5, 0, 0]); // aureola di fiamma
      }
    } else if (id === 'f-golem') {
      golem(M(0x4c342c), M(0x2e201c), 0xff7a2a, { cracks: true });
      scaleBoost = 1.14;
      cone(M(0xff8a3c, 0xff6a1a, 0.8), -0.16, 1.52, 0, 0.09, 0.3, [0.2, 0, 0.3]); // fiammella sul capo
    } else if (id === 'f-forgia') {
      structureBase(0x6e5548, 0x4c342c);
      taper(M(0x7a5a48), 0, 1.2, 0, 0.44, 0.48, 0.6);
      ball(M(0x2e201c), 0, 1.18, -0.34, 0.3, 0.34, 0.18); // bocca della forgia
      flameOrb(0, 1.22, -0.46, 0.2);
      cyl(M(0x4c3833), 0.3, 1.72, 0.14, 0.11, 0.5); // camino
      noOl(ball(M(0xb8b0a4, 0, 0, 0.7), 0.3, 2.08, 0.14, 0.13, 0.11, 0.13));
      box(M(0x8a8f96), 0, 0.18, -0.62, 0.44, 0.16, 0.24); // incudine
      box(M(0x6e747c), 0, 0.34, -0.62, 0.56, 0.1, 0.2);
      badgeY = 2.3;
    } else if (id === 'f-salamandra') {
      quadruped(M(0xf27a3c), M(0xc94f2e), M(0xffd9a8), { belly: 0xffc98a, headY: 0.66, bodyY: 0.44, bulky: 1.15 });
      // pois firma sul dorso e sulla testa
      const spot = M(0xffe08a, 0xffc93c, 0.5);
      for (const [sx, sy, sz, sr] of [[-0.18, 0.78, -0.1, 0.07], [0.16, 0.8, 0.14, 0.08], [0, 0.76, 0.34, 0.06], [-0.2, 0.92, -0.5, 0.05], [0.2, 0.9, -0.44, 0.045]] as const) {
        noOl(ball(spot, sx, sy, sz, sr, sr * 0.55, sr));
      }
      cone(M(0xc94f2e), -0.14, 0.98, -0.46, 0.06, 0.18, [0, 0, 0.35]); // cornetti
      cone(M(0xc94f2e), 0.14, 0.98, -0.46, 0.06, 0.18, [0, 0, -0.35]);
      makeTail(0, 0.44, 0.46, (t) => {
        add(t, GEO.cone, M(0xf27a3c), [0, -0.05, 0.42], [0.14, 0.95, 0.14], [1.75, 0, 0]);
        add(t, GEO.sphere, spot, [0, 0.02, 0.5], [0.06, 0.04, 0.06]);
      });
      badgeY = 1.35;
    } else if (id === 'f-piromante') {
      chibi(M(0x7a2e2e), M(0x4c1f1f), lightMat, { robe: true, belly: 0xd9a83e, skin: 0xf2d5b8, mood: 'angry',
        handL: [-0.52, 0.82, -0.3], handR: [0.52, 0.82, -0.3] });
      hood(0x7a2e2e);
      hairCap(0x3a2a2a, true);
      flameOrb(-0.56, 0.86, -0.34, 0.13); // fiamme nelle mani
      flameOrb(0.56, 0.86, -0.34, 0.13);
      flameOrb(0, 1.78, -0.1, 0.1); // terza fiamma sospesa
    } else if (id === 'f-vulcano-vivo') {
      idleAmp = 0;
      taper(M(0x5d4234), 0, 0.62, 0, 0.34, 0.62, 1.24);
      ring(M(0x4c342c), 0, 1.26, 0, 0.36);
      noOl(ball(M(0xff7a2a, 0xff5a1a, 1.15), 0, 1.3, 0, 0.3, 0.1, 0.3)); // lago di lava
      flameOrb(0, 1.52, 0, 0.16);
      const crack = M(0xff8a3c, 0xff6a1a, 1.0);
      noOl(box(crack, -0.14, 0.85, -0.42, 0.045, 0.62, 0.04, [0.12, 0, 0.35])); // colate
      noOl(box(crack, 0.2, 0.7, -0.4, 0.045, 0.5, 0.04, [0.12, 0, -0.3]));
      faceEyes(0.98, -0.44, 0.14, 0.05, 'glow', 0xffb347); // volto nella roccia
      for (const side of [-1, 1]) limb(M(0x5d4234), [side * 0.42, 0.85, -0.05], [side * 0.66, 0.16, -0.08], 0.16);
      badgeY = 2.15;
      bubbleY = 0.85;
      bubbleScale = [0.85, 1.0, 0.85];
      scaleBoost = 1.12;
    } else if (id === 'a-ondina') {
      hover = true;
      chibi(M(0x54b8d9), M(0x2e7fa8), lightMat, { dress: true, belly: 0xbfeef7, skin: 0xd8f4f2 });
      hairCap(0x35a8d9, true);
      noOl(ball(M(0xbfeef7, 0x8fe3dd, 0.7), -0.3, 1.44, -0.16, 0.07)); // gocce nei capelli
      noOl(ball(M(0xbfeef7, 0x8fe3dd, 0.7), 0.28, 1.36, -0.2, 0.055));
      wingsPair(0.9, 0.16, M(0xbfeef7, 0x8fe3dd, 0.4, 0.9), M(0xe8fbff, 0xbfeef7, 0.35, 0.9), 0.55);
      ring(M(0x8fe3dd, 0x54e0d2, 0.7), 0, 0.1, 0, 0.42); // increspatura ai piedi
    } else if (id === 'a-tartaruga') {
      quadruped(M(0x6da87a), M(0x4a7a56), M(0xd8e8c4), { belly: 0xe4f2c4, headY: 0.68, bodyY: 0.46, bulky: 1.2 });
      ball(M(0x3e7a5a), 0, 0.72, 0.08, 0.48, 0.3, 0.54); // carapace
      ball(M(0x54a87a), 0, 0.86, 0.08, 0.34, 0.2, 0.4);
      noOl(ball(M(0xff8fab), -0.18, 1.02, -0.05, 0.07)); // coralli firma
      noOl(ball(M(0xffb347), 0.14, 1.06, 0.16, 0.06));
      cone(M(0xff8a7a), 0.02, 1.1, -0.18, 0.05, 0.18, [0, 0, 0.3]);
      badgeY = 1.55;
    } else if (id === 'a-serpente' || id === 'a-leviatano') {
      const big = id === 'a-leviatano';
      hover = true;
      const sea = M(big ? 0x2e7fc4 : 0x2ea89e);
      const seaLight = M(0xbfe8dd);
      ring(sea, 0, 0.18, 0.06, 0.36);
      ring(sea, 0, 0.38, 0.02, 0.27);
      caps(sea, 0, 0.72, -0.16, 0.14, 0.62, [0.42, 0, 0]);
      ball(seaLight, 0, 0.66, -0.3, 0.11, 0.26, 0.1);
      ball(sea, 0, 1.08, -0.42, 0.27, 0.25, 0.3);
      ball(sea, 0, 0.98, -0.68, 0.19, 0.15, 0.2);
      faceEyes(1.16, -0.64, 0.13, 0.052, big ? 'angry' : 'happy');
      for (const side of [-1, 1]) cone(M(0x8fe3dd, 0x54e0d2, 0.4), side * 0.3, 1.12, -0.34, 0.05, 0.3, [0, 0, side * -1.1]); // pinne-corna
      cone(M(0x8fe3dd, 0x54e0d2, 0.4), 0, 1.38, -0.36, 0.06, 0.3, [-0.4, 0, 0]); // cresta
      if (big) {
        for (const side of [-1, 1]) cone(M(0xffffff), side * 0.1, 0.84, -0.8, 0.035, 0.14, [Math.PI, 0, 0]); // zanne
        scaleBoost = 1.2;
      }
      makeTail(0.34, 0.16, 0.3, (t) => {
        add(t, GEO.cone, sea, [0.14, 0.1, 0.1], [0.09, 0.5, 0.04], [1.1, 0, -0.9]);
      });
      badgeY = 1.72;
      bubbleY = 0.8;
    } else if (id === 'a-maga') {
      chibi(M(0x2e6fc9), M(0x1d4d8a), lightMat, { robe: true, belly: 0x8fc9e8, skin: 0xf6dcc4 });
      hairCap(0x2a3a6e, true);
      ring(M(0x8fe3dd, 0x54e0d2, 0.6), 0, 1.44, -0.06, 0.24, [Math.PI / 2 - 0.25, 0, 0]); // diadema
      staff(0.52, 0xbfeaff);
      noOl(ball(M(0x8fe3dd, 0x54e0d2, 0.8), -0.5, 0.72, -0.3, 0.08)); // sfera d'acqua in mano
    } else if (id === 'a-faro') {
      structureBase(0xe8e2d4, 0xb85a4a);
      taper(M(0xf2ede0), 0, 1.3, 0, 0.3, 0.42, 0.85);
      cyl(M(0xc94f3a), 0, 1.18, 0, 0.38, 0.2);
      cyl(M(0x4c3833), 0, 1.82, 0, 0.3, 0.12);
      noOl(ball(M(0xfff2b8, 0xffd98a, 1.2), 0, 2.02, 0, 0.2)); // lampada
      cone(M(0xb85a4a), 0, 2.32, 0, 0.34, 0.36);
      badgeY = 2.85;
    } else if (id === 'a-sirena') {
      hover = true;
      chibi(M(0x3aa88f), M(0x2e7a6e), lightMat, { dress: true, belly: 0xbfe8dd, skin: 0xf6dcc4, mood: 'sleepy' });
      hairCap(0x2e8fc4, true);
      noOl(ball(M(0xfff2f7), -0.24, 1.46, -0.16, 0.06)); // conchiglia nei capelli
      noOl(ball(M(0xffb7d5), 0.22, 1.4, -0.2, 0.05));
      cone(M(0x3aa88f), 0, 0.16, 0.3, 0.2, 0.55, [1.9, 0, 0]); // coda da sirena dietro la gonna
      cone(M(0x54c9a8), -0.12, 0.1, 0.52, 0.1, 0.34, [2.2, 0, 0.6]);
      cone(M(0x54c9a8), 0.12, 0.1, 0.52, 0.1, 0.34, [2.2, 0, -0.6]);
      noOl(octa(M(0xbfeaff, 0x8fd4ff, 0.9), 0.48, 1.3, -0.3, 0.05, 0.1, 0.03)); // nota musicale
      noOl(octa(M(0xbfeaff, 0x8fd4ff, 0.9), -0.44, 1.44, -0.26, 0.04, 0.08, 0.03));
    } else if (id === 'a-kraken') {
      hover = true;
      ball(M(0x4a7a9e), 0, 0.86, 0.02, 0.46, 0.52, 0.44); // testa-mantello
      ball(M(0x6ea8c9), 0, 0.72, -0.24, 0.34, 0.36, 0.26);
      faceEyes(0.98, -0.46, 0.17, 0.075, 'angry');
      cheeks(0.8, -0.44, 0.28);
      smile(0.72, -0.5, 0.09);
      cone(M(0x4a7a9e), 0, 1.48, 0.06, 0.3, 0.44, [0.25, 0, 0]); // punta del mantello
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const tx = Math.cos(a) * 0.42;
        const tz = Math.sin(a) * 0.42;
        caps(M(i % 2 ? 0x4a7a9e : 0x5a8ab0), tx, 0.3, tz, 0.11, 0.62, [Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55]);
        ball(M(0x6ea8c9), tx * 1.35, 0.1, tz * 1.35, 0.1, 0.09, 0.1);
      }
      makeTail(0.5, 0.42, -0.3, (t) => {
        add(t, GEO.capsule, M(0x4a7a9e), [0.16, 0.22, 0], [0.2, 0.34, 0.2], [0, 0, -0.7]);
        add(t, GEO.sphere, M(0x6ea8c9), [0.34, 0.48, 0], [0.11, 0.11, 0.11]);
      });
      badgeY = 1.95;
      bubbleY = 0.85;
      bubbleScale = [0.85, 0.95, 0.85];
      scaleBoost = 1.24;
    } else if (id === 'a-guardiano-marea') {
      chibi(M(0x8a9aa8), M(0x5a6a7a), lightMat, { belly: 0xb8c9d4, skin: 0xd9c9b8, mood: 'angry' });
      ball(M(0xb8c9d4), 0, 1.36, 0.03, 0.32, 0.27, 0.31); // elmo
      box(M(0x5a6a7a), 0, 1.16, -0.3, 0.3, 0.1, 0.05); // visiera
      noOl(ball(M(0xff8fab), -0.26, 1.56, -0.08, 0.07)); // coralli sull'elmo
      noOl(ball(M(0xffb347), 0.24, 1.52, -0.14, 0.06));
      // scudo-onda firma
      hasShield = true;
      ball(M(0x2e8fc4), -0.36, 0.6, -0.38, 0.32, 0.44, 0.1);
      ball(M(0xe8fbff), -0.36, 0.94, -0.44, 0.24, 0.14, 0.08);
      ring(M(0x8fe3dd, 0x54e0d2, 0.5), -0.36, 0.58, -0.48, 0.18, [0, 0, 0]);
      spear(0.52, 0x8fe3dd);
      scaleBoost = 1.1;
    } else if (id === 'a-fontana') {
      idleAmp = 0;
      cyl(M(0xb8c4c8), 0, 0.22, 0, 0.56, 0.3); // vasca
      cyl(M(0x54d8f2, 0x35c4ee, 0.8), 0, 0.38, 0, 0.48, 0.05);
      taper(M(0xc9d4d8), 0, 0.72, 0, 0.2, 0.3, 0.62);
      cyl(M(0xb8c4c8), 0, 1.08, 0, 0.38, 0.14); // coppa superiore
      cyl(M(0x54d8f2, 0x35c4ee, 0.8), 0, 1.17, 0, 0.32, 0.04);
      ball(M(0x8fa8b8), 0, 1.36, 0, 0.16, 0.2, 0.16); // pesce centrale
      cone(M(0x8fa8b8), 0, 1.58, 0.08, 0.12, 0.3, [0.5, 0, 0]);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const fx = Math.cos(a) * 0.34;
        const fz = Math.sin(a) * 0.34;
        ball(M(0x9ab8c4), fx, 0.92, fz, 0.11, 0.09, 0.13); // pesci laterali
        cyl(M(0xbfeaff, 0x8fd4ff, 0.7, 0.85), fx * 1.25, 0.62, fz * 1.25, 0.028, 0.52); // getti
      }
      noOl(ball(M(0xe8fbff, 0xbfeaff, 0.9), 0, 1.72, -0.08, 0.07)); // goccia in cima
      badgeY = 2.1;
      bubbleY = 0.85;
      bubbleScale = [0.85, 0.95, 0.85];
    } else if (id === 'v-orso') {
      quadruped(M(0xa87a52), M(0x7a5636), M(0xe8d0ae), { belly: 0xd9b98a, bulky: 1.15 });
      roundEars(M(0xa87a52), M(0xe8d0ae));
      tailCone(M(0x7a5636), 0.3, 0.1, 2.4);
    } else if (id === 'v-driade') {
      chibi(M(0x6db85a), M(0x4a7a3a), lightMat, { dress: true, belly: 0xa8d86e, skin: 0xe8f2d0, mood: 'sleepy' });
      hairCap(0x4f9e57, true);
      for (let i = 0; i < 3; i++) cone(M(0x7ad84f), -0.16 + i * 0.16, 1.52, -0.1, 0.06, 0.24, [0.3, 0, (i - 1) * -0.4]); // foglie in testa
      noOl(ball(M(0xffb7d5), 0.2, 1.44, -0.22, 0.05));
      staff(0.5, 0xb8e986, 1.25);
    } else if (id === 'v-cinghiale') {
      quadruped(M(0x7a5a48), M(0x54402f), M(0xc9a888), { belly: 0xa8886a, mood: 'angry', bulky: 1.18, headY: 0.74 });
      ball(M(0xd98a9a), 0, 0.62, -0.8, 0.13, 0.11, 0.08); // grugno rosa
      for (const side of [-1, 1]) cone(M(0xf7efdc), side * 0.17, 0.58, -0.74, 0.04, 0.2, [-0.5, 0, side * -0.35]); // zanne
      pointyAnimalEars(M(0x54402f), 1.02, 0.2, 0.22);
      for (let i = 0; i < 3; i++) cone(M(0x453723), 0, 0.92 - i * 0.05, -0.18 + i * 0.26, 0.09, 0.3, [-0.45, 0, 0]); // setole
      tailCone(M(0x54402f), 0.4, 0.05, 2.3);
    } else if (id === 'v-lupo' || id === 'd-sciacallo') {
      const jackal = id === 'd-sciacallo';
      quadruped(M(jackal ? 0xd9b36a : 0x8a8f96), M(jackal ? 0xa87f3e : 0x5a6068), M(0xf2e8d4), {
        belly: 0xe8dcc0, mood: jackal ? 'happy' : 'angry',
      });
      pointyAnimalEars(M(jackal ? 0xd9b36a : 0x8a8f96), 1.14, 0.17, jackal ? 0.38 : 0.28);
      if (jackal) {
        ball(M(0xb85a32), 0.44, 0.34, -0.5, 0.16, 0.18, 0.16); // sacchetto d'oro firma
        cyl(M(0x8a5a1d), 0.44, 0.54, -0.5, 0.07, 0.1);
        noOl(ball(M(0xffd24d, 0xffb347, 0.8), 0.3, 0.12, -0.72, 0.05, 0.03, 0.05));
        noOl(ball(M(0xffd24d, 0xffb347, 0.8), 0.48, 0.1, -0.78, 0.045, 0.03, 0.045));
      }
      tailCone(M(jackal ? 0xa87f3e : 0x6e747c), 0.62, 0.11, 2.1);
    } else if (id === 'v-albero' || id === 'v-madre-foresta') {
      const mother = id === 'v-madre-foresta';
      taper(M(0x7a5230), 0, 0.55, 0, 0.26, 0.44, 1.1);
      faceEyes(0.78, -0.32, 0.12, 0.05, mother ? 'sleepy' : 'happy');
      beard(0x5da653, 0.5);
      for (const side of [-1, 1]) limb(M(0x7a5230), [side * 0.24, 0.95, -0.05], [side * 0.68, 1.18, -0.1], 0.085); // braccia-ramo
      ball(M(0x4f9e57), 0, 1.52, 0, 0.52, 0.46, 0.52); // chioma
      ball(M(0x6db85a), -0.42, 1.3, 0.12, 0.34, 0.3, 0.34);
      ball(M(0x5da653), 0.42, 1.34, -0.1, 0.32, 0.28, 0.32);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        cone(M(0x6b4a2f), Math.cos(a) * 0.4, 0.1, Math.sin(a) * 0.4, 0.09, 0.32, [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7]); // radici
      }
      if (mother) {
        scaleBoost = 1.22;
        noOl(ball(M(0xff8fab), -0.3, 1.78, -0.3, 0.07)); // fiori e uccellini nella chioma
        noOl(ball(M(0xffd24d), 0.34, 1.84, -0.2, 0.06));
        ball(M(0x54a8d9), 0.1, 1.96, -0.28, 0.09, 0.08, 0.11);
        cone(M(0xf2a63c), 0.1, 1.95, -0.42, 0.035, 0.1, [-Math.PI / 2, 0, 0]);
      } else {
        noOl(ball(M(0xd94b4b), -0.34, 1.62, -0.34, 0.06)); // mele
        noOl(ball(M(0xd94b4b), 0.3, 1.48, -0.4, 0.055));
      }
      badgeY = 2.3;
      bubbleY = 0.95;
      bubbleScale = [0.85, 1.05, 0.85];
    } else if (id === 'v-bosco') {
      idleAmp = 0;
      cyl(M(0x8a9a86), 0, 0.12, 0, 0.54, 0.2);
      for (const [tx, tz, ts] of [[-0.34, 0.18, 0.9], [0.36, 0.1, 1.05], [0, -0.3, 0.75]] as const) {
        taper(M(0x7a5230), tx, 0.55 * ts, tz, 0.09 * ts, 0.15 * ts, 0.85 * ts);
        ball(M(0x4f9e57), tx, 1.18 * ts, tz, 0.36 * ts, 0.34 * ts, 0.36 * ts);
        ball(M(0x6db85a), tx + 0.2 * ts, 1.0 * ts, tz + 0.1, 0.24 * ts, 0.22 * ts, 0.24 * ts);
      }
      for (const [mx, mz] of [[-0.42, -0.3], [0.44, -0.34], [0.12, 0.44]] as const) {
        cyl(M(0xf2e3c4), mx, 0.28, mz, 0.05, 0.16);
        ball(M(0xd94b4b, 0xb83a3a, 0.35), mx, 0.4, mz, 0.12, 0.08, 0.12); // funghi
      }
      noOl(octa(M(0xb8e986, 0x8fd45a, 0.9), 0, 0.72, -0.1, 0.09, 0.14, 0.09)); // seme luminoso
      badgeY = 1.95;
      bubbleY = 0.8;
      bubbleScale = [0.85, 0.9, 0.85];
    } else if (id === 'v-cervo') {
      quadruped(M(0xb87a4e), M(0x8a5a36), M(0xf2e3c4), { belly: 0xe8d0ae, headY: 0.88 });
      antlers(0x8a6a42, 1.16);
      pointyAnimalEars(M(0xb87a4e), 1.12, 0.26, 0.24);
      for (const [sx, sy, sz] of [[-0.2, 0.82, 0.1], [0.18, 0.78, 0.3], [0.05, 0.86, -0.12]] as const) {
        noOl(ball(M(0xf7efdc), sx, sy, sz, 0.05, 0.03, 0.05)); // macchie
      }
      noOl(ball(M(0x7ad84f), -0.3, 1.5, -0.4, 0.05, 0.07, 0.03)); // foglie tra i palchi
      noOl(ball(M(0xa8d86e), 0.32, 1.56, -0.42, 0.045, 0.065, 0.03));
      tailCone(M(0xf2e3c4), 0.32, 0.09, 2.5);
      badgeY = 1.95;
    } else if (id === 'v-spirito-foglia') {
      hover = true;
      scaleBoost = 0.85;
      chibi(M(0x7ad84f, 0x5db83a, 0.35), M(0x4f9e57), lightMat, { dress: true, belly: 0xd8f2a8, skin: 0xe8f7c8, mood: 'happy' });
      cone(M(0x4f9e57), 0, 1.56, -0.04, 0.24, 0.42, [0.35, 0, 0.15]); // cappello-foglia
      wingsPair(0.92, 0.16, M(0xb8e986, 0x8fd45a, 0.4, 0.92), M(0xd8f2a8, 0xb8e986, 0.35, 0.92), 0.6);
      noOl(octa(M(0xfff2b8, 0xffd98a, 1.0), 0.5, 0.78, -0.3, 0.05, 0.09, 0.03)); // lucciola
    } else if (id === 'v-tasso') {
      quadruped(M(0x6e6a66), M(0x45413e), M(0xf2ede0), { belly: 0xd8d2c4, mood: 'angry', bulky: 1.22, headY: 0.72 });
      ball(M(0xf2ede0), 0, 0.86, -0.52, 0.26, 0.2, 0.24); // muso bianco
      for (const side of [-1, 1]) box(M(0x2b2118), side * 0.14, 0.84, -0.7, 0.09, 0.3, 0.06, [0.2, 0, side * 0.25]); // strisce nere
      faceEyes(0.84, -0.74, 0.13, 0.048, 'angry');
      roundEars(M(0x45413e), M(0xf2ede0), 0.98, 0.2);
      shieldKite(-0.44, 0xa87f55, 0x7ad84f);
      ball(M(0x8a5f3a), 0, 1.06, -0.48, 0.11, 0.09, 0.11); // ghianda sul capo
      cone(M(0x6b4a2f), 0, 1.18, -0.48, 0.05, 0.12, [0, 0, 0.3]);
      tailCone(M(0x45413e), 0.36, 0.1, 2.4);
    } else if (id === 'd-scorpione') {
      ball(M(0xd9a83e), 0, 0.42, 0.05, 0.4, 0.3, 0.5);
      ball(M(0xc98d2e), 0, 0.52, -0.34, 0.3, 0.24, 0.3);
      faceEyes(0.62, -0.6, 0.13, 0.05, 'angry');
      for (const side of [-1, 1]) {
        caps(M(0xc98d2e), side * 0.44, 0.4, -0.44, 0.1, 0.42, [0.5, 0, side * -0.7]);
        ball(M(0xd9a83e), side * 0.58, 0.42, -0.66, 0.17, 0.13, 0.22); // chele
        cone(M(0xd9a83e), side * 0.66, 0.5, -0.86, 0.07, 0.24, [-1.2, 0, side * -0.3]);
        for (let i = 0; i < 3; i++) {
          caps(M(0xa87f2e), side * 0.44, 0.2, -0.2 + i * 0.26, 0.05, 0.42, [0, 0, side * -0.95]); // zampe
        }
      }
      makeTail(0, 0.56, 0.48, (t) => {
        add(t, GEO.capsule, M(0xd9a83e), [0, 0.24, 0.14], [0.22, 0.36, 0.22], [0.75, 0, 0]);
        add(t, GEO.capsule, M(0xc98d2e), [0, 0.52, -0.02], [0.18, 0.3, 0.18], [1.5, 0, 0]);
        add(t, GEO.cone, M(0xff8a3c, 0xff6a1a, 0.8), [0, 0.62, -0.28], [0.09, 0.3, 0.09], [-0.9, 0, 0]);
      });
      badgeY = 1.5;
      bubbleY = 0.6;
      bubbleScale = [0.85, 0.7, 0.9];
    } else if (id === 'd-nomade') {
      chibi(M(0xd9c9a8), M(0xa87f55), lightMat, { robe: true, belly: 0xf2e3c4, skin: 0xd9a066 });
      ball(M(0xf2e3c4), 0, 1.36, 0.04, 0.34, 0.28, 0.33); // turbante/cappuccio
      ring(M(0xc9a24d), 0, 1.3, 0.02, 0.3);
      bow(-0.48);
      ball(M(0xb4763b), 0.3, 0.5, 0.3, 0.18, 0.22, 0.14); // borraccia
    } else if (id === 'd-predone') {
      chibi(M(0x54443a), M(0x362a24), lightMat, { belly: 0x7a6552, skin: 0xc98d5a, mood: 'angry' });
      hood(0x453723);
      box(M(0x2b2118), 0, 1.02, -0.28, 0.34, 0.16, 0.06); // maschera
      sword(0.5, 0.62);
      sword(-0.5, 0.62);
      ball(M(0xc9a24d, 0xa87f2e, 0.4), 0.28, 0.44, 0.3, 0.14, 0.16, 0.12); // bottino
    } else if (id === 'd-golem') {
      golem(M(0xd9b36a), M(0xa87f3e), 0xffb347);
      box(M(0xc9a24d), 0, 1.06, -0.3, 0.4, 0.1, 0.06); // piastra incisa
      ring(M(0xa87f3e), -0.58, 0.32, -0.04, 0.16, [Math.PI / 2, 0, 0]); // bracciali
      ring(M(0xa87f3e), 0.58, 0.32, -0.04, 0.16, [Math.PI / 2, 0, 0]);
      cone(M(0x7ad84f), 0.16, 1.52, -0.08, 0.05, 0.18, [0, 0, -0.4]); // germoglio tra le pietre
      scaleBoost = 1.1;
    } else if (id === 'd-sfinge') {
      quadruped(M(0xd9b36a), M(0xa87f3e), M(0xf7e7bd), { belly: 0xf2dfba, headY: 0.84 });
      ball(M(0x2e5a8a), 0, 0.98, -0.4, 0.33, 0.3, 0.32); // nemes blu
      ball(M(0x2e5a8a), -0.3, 0.72, -0.42, 0.12, 0.3, 0.2);
      ball(M(0x2e5a8a), 0.3, 0.72, -0.42, 0.12, 0.3, 0.2);
      ring(M(0xf2c14e, 0xd9a83e, 0.4), 0, 1.08, -0.48, 0.28, [Math.PI / 2 - 0.35, 0, 0]);
      faceEyes(0.92, -0.74, 0.13, 0.05, 'sleepy');
      wingsPair(0.82, 0.1, M(0xf2dfba), M(0xd9b36a), 0.72);
      tailCone(M(0xa87f3e), 0.6, 0.08, 2.2);
      badgeY = 1.72;
    } else if (id === 'd-oasi') {
      idleAmp = 0;
      cyl(M(0x54c9d9, 0x35a8c9, 0.6), 0, 0.14, 0.1, 0.5, 0.06); // laghetto
      ring(M(0xe8d9ae), 0, 0.13, 0.1, 0.52);
      for (const [px, pz, ph, lean] of [[-0.3, -0.16, 1.25, 0.22], [0.34, -0.24, 1.45, -0.18], [0.05, 0.38, 1.0, 0.1]] as const) {
        caps(M(0xa87f55), px, ph / 2, pz, 0.07, ph, [0, 0, lean]);
        const topX = px - Math.sin(lean) * ph * 0.55;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          cone(M(i % 2 ? 0x4f9e57 : 0x63b86a), topX + Math.cos(a) * 0.3, ph + 0.14, pz + Math.sin(a) * 0.3, 0.07, 0.62, [Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15]);
        }
        noOl(ball(M(0xd9a83e), topX + 0.08, ph - 0.08, pz, 0.06)); // datteri
      }
      ball(M(0x7ad84f), -0.44, 0.24, 0.3, 0.16, 0.13, 0.16);
      badgeY = 2.05;
      bubbleY = 0.8;
      bubbleScale = [0.85, 0.95, 0.85];
    } else if (id === 'd-ginn') {
      hover = true;
      chibi(M(0xf2c14e, 0xd9a83e, 0.35), M(0xb8862a), lightMat, {
        robe: true, belly: 0xffe08a, skin: 0xf2c98a, mood: 'sleepy',
        handL: [-0.58, 0.95, -0.18], handR: [0.58, 0.95, -0.18],
      });
      hairCap(0xf7e7bd, true);
      beard(0xf7e7bd, 0.5);
      cone(M(0xf2c98a, 0xd9a83e, 0.3, 0.85), 0, 0.22, 0, 0.3, 0.6, [Math.PI, 0, 0]); // coda di fumo
      ball(M(0xc9a24d, 0xa87f2e, 0.5), 0, 0.08, -0.34, 0.2, 0.13, 0.26); // lampada firma
      cone(M(0xc9a24d, 0xa87f2e, 0.5), 0, 0.12, -0.62, 0.06, 0.3, [-Math.PI / 2 - 0.3, 0, 0]);
      ring(M(0xf2c14e, 0xd9a83e, 0.6), -0.58, 0.95, -0.18, 0.11, [0.4, 0.3, 0]); // bracciali d'oro
      ring(M(0xf2c14e, 0xd9a83e, 0.6), 0.58, 0.95, -0.18, 0.11, [0.4, -0.3, 0]);
      scaleBoost = 1.12;
    } else if (id === 'd-custode') {
      chibi(M(0xb8862a), M(0x7a5a1d), lightMat, { robe: true, belly: 0xd9b36a, skin: 0xd9a066, mood: 'sleepy' });
      wideHat(0xc9a86a);
      beard(0xe8e2d4, 0.48);
      ring(M(0x8a8f96), 0.3, 0.52, -0.4, 0.14, [0.2, 0, 0]); // mazzo di chiavi firma
      for (let i = 0; i < 3; i++) {
        box(M(0xb8bcc4), 0.22 + i * 0.09, 0.3 - (i % 2) * 0.05, -0.42, 0.045, 0.24, 0.03, [0, 0, (i - 1) * 0.25]);
        box(M(0xb8bcc4), 0.25 + i * 0.09, 0.2 - (i % 2) * 0.05, -0.42, 0.09, 0.04, 0.03);
      }
      box(M(0x6b4a2f), -0.46, 0.3, -0.2, 0.3, 0.24, 0.22); // scrigno
      box(M(0xc9a24d, 0xa87f2e, 0.4), -0.46, 0.44, -0.2, 0.32, 0.06, 0.24);
    } else if (id === 'd-obelisco') {
      idleAmp = 0;
      box(M(0xcbb086), 0, 0.14, 0, 0.92, 0.28, 0.92);
      box(M(0xd9bd8f), 0, 0.95, 0, 0.56, 1.42, 0.56);
      cone(M(0xf2c14e, 0xd9a83e, 0.45), 0, 1.86, 0, 0.42, 0.42); // pyramidion dorato
      const crack = M(0xffb347, 0xff9a2a, 0.95);
      noOl(box(crack, -0.1, 1.1, -0.29, 0.04, 0.8, 0.03, [0, 0, 0.3])); // crepe luminose
      noOl(box(crack, 0.14, 0.7, -0.29, 0.04, 0.55, 0.03, [0, 0, -0.4]));
      noOl(octa(M(0xffd98a, 0xffc93c, 1.0), 0, 1.42, -0.3, 0.09, 0.14, 0.04)); // occhio/runa
      for (const side of [-1, 1]) {
        box(M(0xd98a4e), side * 0.42, 1.15, 0, 0.16, 0.85, 0.03, [0, 0, side * 0.12]); // stendardi
        cyl(M(0x8a6238), side * 0.42, 1.62, 0, 0.025, 0.4, [0, 0, Math.PI / 2]);
      }
      badgeY = 2.45;
      bubbleY = 1.0;
      bubbleScale = [0.8, 1.1, 0.8];
    } else if (kind === 'struttura') {
      structureBase(0xcbb894, pal.accent);
      cone(M(pal.body), 0, 1.32, 0, 0.52, 0.62);
      noOl(ball(glowMat, 0, 1.72, 0, 0.11));
      badgeY = 2.05;
    } else if (kind === 'volatile') {
      bird(bodyMat, darkMat, lightMat, { crest: pal.glow });
    } else if (kind === 'quadrupede') {
      quadruped(bodyMat, darkMat, lightMat, { belly: pal.light, bulky: taunt || def.hp >= 7 ? 1.15 : 1 });
      pointyAnimalEars(darkMat);
      tailCone(accentMat);
    } else {
      chibi(bodyMat, darkMat, lightMat, { robe: def.element !== 'neutra', belly: pal.light });
      if (ranged) bow(-0.48);
      else if (def.atk >= 4) sword(0.5);
      else staff(0.5, pal.glow, 1.3);
    }

    if (taunt && kind !== 'struttura' && !hasShield) {
      // scudo frontale ben visibile per Provocazione (se la figurina non ne ha già uno)
      shieldKite(0, pal.accent, pal.glow);
    }

    // Leggendaria: scintille dorate orbitanti; Ultimo Respiro: fiammella-anima
    // violetta dietro la spalla. Lettura immediata senza toccare base/badge.
    const defAny = def as { legendary?: boolean; onDeath?: unknown };
    if (defAny.legendary === true || (def.keywords as string[]).includes('leggendaria')) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.6;
        noOl(octa(M(0xffd98a, 0xffc93c, 1.1), Math.cos(a) * 0.52, 0.75 + i * 0.34, Math.sin(a) * 0.52, 0.055, 0.1, 0.055));
      }
    }
    if (defAny.onDeath !== undefined || (def.keywords as string[]).includes('ultimo-respiro')) {
      noOl(ball(M(0xb48ce8, 0x9a6ae0, 0.95, 0.92), -0.48, 1.28, 0.12, 0.085, 0.11, 0.085));
      noOl(cone(M(0xd8c2f2, 0xb48ce8, 0.9, 0.92), -0.48, 1.46, 0.12, 0.05, 0.18, [0.2, 0, 0.15]));
    }

    // Contorno scuro sottile: guscio invertito (BackSide) sulle forme
    // principali, spessore ~costante in mondo. Materiale condiviso, niente
    // ombre; i dettagli minuti/occhi/glow sono marcati noOutline.
    {
      const targets: THREE.Mesh[] = [];
      body.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || mesh.userData.noOutline) return;
        const material = mesh.material as THREE.Material;
        if (!material || material.transparent) return;
        const s = mesh.scale;
        const maxDim = Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z));
        if (maxDim < 0.09) return;
        targets.push(mesh);
      });
      for (const mesh of targets) {
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        const radius = Math.max(0.05, mesh.geometry.boundingSphere?.radius ?? 1);
        const outline = new THREE.Mesh(mesh.geometry, outlineMat);
        const thick = (axis: number): number =>
          clamp(1 + 0.021 / (radius * Math.max(0.04, Math.abs(axis))), 1.02, 1.45);
        outline.scale.set(thick(mesh.scale.x), thick(mesh.scale.y), thick(mesh.scale.z));
        outline.raycast = () => undefined;
        outline.castShadow = false;
        outline.receiveShadow = false;
        mesh.add(outline);
      }
    }

    const bubble = add(
      group,
      GEO.sphere,
      new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.2, depthWrite: false }),
      [0, bubbleY, 0],
      bubbleScale,
      [0, 0, 0],
      false,
    );
    bubble.raycast = () => undefined;
    bubble.visible = creature.shieldUp;

    const badge = makeBadge(creature.owner);
    badge.sprite.position.y = badgeY;
    group.add(badge.sprite);

    const power = def.atk + def.hp;
    const baseScale = specialFigure
      ? clamp(0.88 + power * 0.01, 0.9, 1.02) * scaleBoost
      : kind === 'struttura'
        ? 0.92
        : clamp(0.82 + power * 0.022, 0.85, 1.14);
    group.scale.setScalar(baseScale);
    group.rotation.y = creature.owner === 0 ? 0 : Math.PI;
    return { group, body, badge, bubble, mats, wings, tail, hover, baseScale, idleAmp };
  }

  // ----- stato della scena (diff) -----
  const lands = new Map<string, LandRec>();
  const creatures = new Map<number, CreatureRec>();
  const dying: CreatureRec[] = [];
  const highlights = new Map<string, HighlightRec>();
  const wellActive = new Map<string, number | null>(); // proprietario adiacente, -1 = entrambi
  const sharedGeos = new Set<THREE.BufferGeometry>([...Object.values(GEO), hexDiscGeo, hexRingGeo, hexLineGeo, grassGeo, dryGrassGeo, reedGeo]);

  function disposeGroupExtras(group: THREE.Object3D): void {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && !sharedGeos.has(mesh.geometry)) mesh.geometry.dispose();
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      const material = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      const mats = Array.isArray(material) ? material : material ? [material] : [];
      for (const m of mats) {
        if (m.userData.disposeWithGroup || obj instanceof THREE.Line) m.dispose();
      }
    });
  }

  // isole speciali: pozzi e dèi, sempre presenti
  for (const well of WELLS) {
    const { group, crystals, elixir, elixirHaloMat, glow, crystalMat } = buildWellGroup(well.col, well.row);
    const pos = cellPos(well.col, well.row);
    group.position.set(pos.x, 0, pos.z);
    group.userData.cell = { col: well.col, row: well.row };
    landLayer.add(group);
    lands.set(cellKey(well.col, well.row), {
      key: cellKey(well.col, well.row),
      kind: 'well',
      owner: null,
      col: well.col,
      row: well.row,
      group,
      baseY: 0,
      phase: well.col * 1.7 + well.row,
      crystals,
      elixir,
      elixirHaloMat,
      wellGlow: glow,
      wellCrystalMat: crystalMat,
      shake: 0,
    });
  }
  GOD_POS.forEach((godPos, owner) => {
    const { group, orb, halo, badge } = buildGodGroup(owner);
    const pos = cellPos(godPos.col, godPos.row);
    group.position.set(pos.x, 0, pos.z);
    group.userData.cell = { col: godPos.col, row: godPos.row };
    badge.draw(0, 20, 20, true, false);
    landLayer.add(group);
    lands.set(cellKey(godPos.col, godPos.row), {
      key: cellKey(godPos.col, godPos.row),
      kind: 'god',
      owner,
      col: godPos.col,
      row: godPos.row,
      group,
      baseY: 0,
      phase: owner * 2.4,
      orb,
      halo,
      badge,
      shake: 0,
    });
  });

  function groundY(state: GameState, col: number, row: number): number {
    const cell = state.cells[row * COLS + col];
    return cell && (cell.land !== null || cell.well || cell.god !== null) ? TOP_Y : 0.14;
  }

  function removeLand(rec: LandRec, animate: boolean): void {
    cancelTweens(`l${rec.key}`);
    if (!animate) {
      landLayer.remove(rec.group);
      disposeGroupExtras(rec.group);
      return;
    }
    const startY = rec.baseY;
    addTween(
      `l${rec.key}`,
      0.55,
      (k) => {
        rec.baseY = lerp(startY, -1.35, easeInCubic(k));
        rec.group.position.y = rec.baseY;
        rec.group.scale.setScalar(lerp(1, 0.55, k));
      },
      () => {
        landLayer.remove(rec.group);
        disposeGroupExtras(rec.group);
      },
    );
  }

  function disposeCreatureRec(rec: CreatureRec): void {
    creatureLayer.remove(rec.group);
    rec.badge.dispose();
    for (const fm of rec.mats) fm.mat.dispose();
    (rec.bubble.material as THREE.Material).dispose();
    rec.group.traverse((obj) => {
      const material = (obj as THREE.Mesh).material as THREE.Material | undefined;
      if (material instanceof THREE.MeshBasicMaterial && obj !== rec.bubble && !material.userData.shared) material.dispose();
    });
    disposeGroupExtras(rec.group);
  }

  function damageFx(rec: CreatureRec, amount: number, heal: boolean): void {
    const pos = rec.group.position.clone();
    pos.y += 1.35 * rec.baseScale;
    if (heal) {
      spawnFloatText(pos, `+${amount}`, '#8fe388', 1 + Math.min(amount, 8) * 0.05);
      spawnParticles(pos, 0x8fe388, 10, 0.35, 0.8, 0.05, 0.75, 0.4);
    } else {
      rec.flash = 1;
      rec.shake = 1;
      rec.squash = Math.min(rec.squash, 0.78);
      spawnFloatText(pos, `-${amount}`, '#ff6a5e', 1 + Math.min(amount, 9) * 0.08);
      spawnParticles(pos, 0xff5347, 12, 0.7, 0.95, 0.055, 0.6);
      spawnParticles(pos, 0xffd98a, 6, 0.5, 1.1, 0.04, 0.5);
    }
  }

  function faceOwner(rec: CreatureRec, animate: boolean): void {
    const target0 = rec.owner === 0 ? 0 : Math.PI;
    if (!animate) {
      rec.group.rotation.y = target0;
      return;
    }
    const start = rec.group.rotation.y;
    const target = target0 + Math.round((start - target0) / (Math.PI * 2)) * Math.PI * 2;
    addTween(`c${rec.uid}`, 0.32, (k) => {
      rec.group.rotation.y = lerp(start, target, easeInOut(k));
    });
  }

  // ----- update diff-based -----
  function update(
    state: GameState,
    opts: { highlights: SceneHighlight[]; flipped: boolean; animations: boolean },
  ): void {
    if (disposed) return;
    animationsEnabled = opts.animations;
    if (!animationsEnabled) {
      finishAllTweens();
      for (const p of particles) fxLayer.remove(p.mesh);
      particles.length = 0;
      for (const ft of floatTexts) disposeFloatText(ft);
      floatTexts.length = 0;
    }
    if (opts.flipped !== flipped) {
      flipped = opts.flipped;
      azimuthBase += Math.PI;
      if (!animationsEnabled || firstUpdate) azimuthCurrent = azimuthBase + userYaw;
    }
    const animate = animationsEnabled;
    let stagger = 0;
    const nextDelay = (): number => (firstUpdate && animate ? Math.min(0.55, stagger++ * 0.035) : 0);

    // --- terre ---
    const seenLands = new Set<string>();
    for (const cell of state.cells) {
      if (cell.land === null || cell.well || cell.god !== null) continue;
      const key = cellKey(cell.col, cell.row);
      seenLands.add(key);
      let rec = lands.get(key);
      if (rec && (rec.kind !== cell.land || rec.owner !== cell.landOwner)) {
        lands.delete(key);
        removeLand(rec, animate);
        rec = undefined;
      }
      if (!rec) {
        const owner = cell.landOwner ?? 0;
        const group = buildLandGroup(cell.land, owner, cell.col, cell.row);
        const pos = cellPos(cell.col, cell.row);
        group.position.set(pos.x, animate ? -1.3 : 0, pos.z);
        group.userData.cell = { col: cell.col, row: cell.row };
        landLayer.add(group);
        rec = {
          key,
          kind: cell.land,
          owner,
          col: cell.col,
          row: cell.row,
          group,
          baseY: animate ? -1.3 : 0,
          phase: cell.col * 1.3 + cell.row * 0.9,
          shake: 0,
        };
        lands.set(key, rec);
        if (animate) {
          const target = rec;
          let splashed = false;
          group.scale.setScalar(0.55);
          addTween(
            `l${key}`,
            0.65,
            (k) => {
              if (!splashed) {
                splashed = true;
                const p = cellPos(target.col, target.row);
                p.y = 0.12;
                spawnParticles(p, 0xbfe8dd, 14, 0.85, 1.15, 0.055, 0.7);
                spawnParticles(p, 0xffffff, 8, 0.6, 0.9, 0.04, 0.55);
              }
              target.baseY = lerp(-1.3, 0, easeOutCubic(k));
              target.group.scale.setScalar(lerp(0.55, 1, easeOutBack(k)));
            },
            () => {
              target.baseY = 0;
              target.group.scale.setScalar(1);
            },
            nextDelay(),
          );
        }
      }
    }
    for (const [key, rec] of [...lands]) {
      if (rec.kind !== 'well' && rec.kind !== 'god' && !seenLands.has(key)) {
        lands.delete(key);
        removeLand(rec, animate);
      }
    }

    // --- snapshot occupanti, attaccanti e bersagli danneggiati ---
    interface OccupantInfo {
      creature: Creature;
      col: number;
      row: number;
    }
    const occupants = new Map<number, OccupantInfo>();
    for (const cell of state.cells) {
      if (cell.occupant) occupants.set(cell.occupant.uid, { creature: cell.occupant, col: cell.col, row: cell.row });
    }
    const attackers: CreatureRec[] = [];
    const damagedTargets: THREE.Vector3[] = [];
    for (const [uid, info] of occupants) {
      const rec = creatures.get(uid);
      if (!rec) continue;
      if (info.creature.attacksLeft < rec.attacksLeft) attackers.push(rec);
      if (info.creature.hp < rec.hp) damagedTargets.push(rec.group.position.clone());
    }
    for (const [uid, rec] of creatures) {
      if (!occupants.has(uid)) damagedTargets.push(rec.group.position.clone());
    }
    if (prevGodHp) {
      GOD_POS.forEach((godPos, owner) => {
        if (state.players[owner].hp < prevGodHp![owner]) damagedTargets.push(cellPos(godPos.col, godPos.row));
      });
    }
    const movedUids = new Set<number>();

    // --- creature: creazione / spostamento / aggiornamento ---
    for (const [uid, info] of occupants) {
      const { creature, col, row } = info;
      const def = CARD_BY_ID[creature.defId] ?? FALLBACK_DEF;
      let rec = creatures.get(uid);
      if (rec && (rec.defId !== creature.defId || rec.owner !== creature.owner)) {
        creatures.delete(uid);
        cancelTweens(`c${uid}`);
        disposeCreatureRec(rec);
        rec = undefined;
      }
      const atkEff = effectiveAtk(state, creature);
      if (!rec) {
        const built = buildFigure(def, creature);
        const pos = cellPos(col, row);
        const y = groundY(state, col, row);
        built.group.position.set(pos.x, y, pos.z);
        built.group.userData.cell = { col, row };
        creatureLayer.add(built.group);
        rec = {
          uid,
          defId: creature.defId,
          owner: creature.owner,
          col,
          row,
          group: built.group,
          body: built.body,
          badge: built.badge,
          bubble: built.bubble,
          atkShown: atkEff,
          hp: creature.hp,
          maxHp: creature.maxHp,
          shieldUp: creature.shieldUp,
          attacksLeft: creature.attacksLeft,
          flash: 0,
          shake: 0,
          mats: built.mats,
          wings: built.wings,
          tail: built.tail,
          phase: (uid % 17) * 0.7,
          baseScale: built.baseScale,
          visualScale: animate ? 0 : 1,
          squash: 1,
          hover: built.hover,
          idleAmp: built.idleAmp,
          lunge: new THREE.Vector3(),
          dead: false,
        };
        creatures.set(uid, rec);
        rec.badge.draw(atkEff, creature.hp, creature.maxHp, def.type === 'struttura', atkEff > def.atk);
        if (animate) {
          const target = rec;
          const baseY = y;
          addTween(
            `c${uid}`,
            0.5,
            (k) => {
              target.visualScale = Math.max(0.001, easeOutBack(k));
              target.group.position.y = baseY + Math.sin(k * Math.PI) * 0.38;
            },
            () => {
              target.visualScale = 1;
              target.group.position.y = groundY(state, target.col, target.row);
            },
            nextDelay(),
          );
          const p = pos.clone();
          p.y = y + 0.25;
          spawnParticles(p, OWNER_COLORS[creature.owner], 10, 0.55, 0.9, 0.05, 0.6);
          spawnParticles(p, ELEMENT_PALETTE[def.element].glow, 8, 0.4, 1.1, 0.045, 0.7, -0.6);
        }
        continue;
      }

      // spostamento dello stesso uid
      if (rec.col !== col || rec.row !== row) {
        movedUids.add(uid);
        rec.col = col;
        rec.row = row;
        rec.group.userData.cell = { col, row };
        const to = cellPos(col, row);
        to.y = groundY(state, col, row);
        if (animate) {
          cancelTweens(`c${uid}`);
          const from = rec.group.position.clone();
          const target = rec;
          const dx = to.x - from.x;
          const dz = to.z - from.z;
          if (Math.abs(dx) + Math.abs(dz) > 0.01) target.group.rotation.y = Math.atan2(-dx, -dz);
          addTween(
            `c${uid}`,
            0.48,
            (k) => {
              const e = easeInOut(k);
              target.group.position.set(
                lerp(from.x, to.x, e),
                lerp(from.y, to.y, e) + Math.sin(k * Math.PI) * 0.55,
                lerp(from.z, to.z, e),
              );
            },
            () => {
              target.group.position.copy(to);
              target.squash = 0.74;
              addTween(`c${uid}`, 0.3, (k) => {
                target.squash = lerp(0.74, 1, easeOutBack(k));
              });
              const dust = to.clone();
              dust.y += 0.08;
              spawnParticles(dust, 0xf2dfba, 6, 0.5, 0.35, 0.05, 0.45);
              faceOwner(target, true);
            },
          );
        } else {
          rec.group.position.copy(to);
          faceOwner(rec, false);
        }
      }

      // danni / cure / badge
      if (creature.hp < rec.hp) damageFx(rec, rec.hp - creature.hp, false);
      else if (creature.hp > rec.hp) damageFx(rec, creature.hp - rec.hp, true);
      if (
        atkEff !== rec.atkShown ||
        creature.hp !== rec.hp ||
        creature.maxHp !== rec.maxHp ||
        creature.shieldUp !== rec.shieldUp
      ) {
        rec.badge.draw(atkEff, creature.hp, creature.maxHp, def.type === 'struttura', atkEff > def.atk);
      }
      rec.bubble.visible = creature.shieldUp;
      rec.atkShown = atkEff;
      rec.hp = creature.hp;
      rec.maxHp = creature.maxHp;
      rec.shieldUp = creature.shieldUp;
      rec.attacksLeft = creature.attacksLeft;
    }

    // --- morti ---
    let deathsThisUpdate = 0;
    for (const [uid, rec] of [...creatures]) {
      if (occupants.has(uid)) continue;
      creatures.delete(uid);
      cancelTweens(`c${uid}`);
      const def = CARD_BY_ID[rec.defId] ?? FALLBACK_DEF;
      const pos = rec.group.position.clone();
      pos.y += 0.55 * rec.baseScale;
      deathsThisUpdate += 1;
      if (animate) {
        rec.dead = true;
        rec.group.userData.dead = true;
        rec.flash = 1;
        dying.push(rec);
        spawnFloatText(pos.clone().setY(pos.y + 0.75), '✕', '#ff6a5e', 1.25);
        spawnParticles(pos, ELEMENT_PALETTE[def.element].body, 16, 0.85, 1.2, 0.065, 0.8);
        spawnParticles(pos, 0xffffff, 8, 0.55, 1.4, 0.045, 0.65, -0.8);
        const startY = rec.group.position.y;
        const startRot = rec.group.rotation.y;
        addTween(
          `c${uid}`,
          0.5,
          (k) => {
            rec.visualScale = Math.max(0.001, 1 - easeInCubic(k));
            rec.group.rotation.y = startRot + k * 2.6;
            rec.group.position.y = startY + Math.sin(k * Math.PI) * 0.3 - k * 0.25;
          },
          () => {
            const idx = dying.indexOf(rec);
            if (idx >= 0) dying.splice(idx, 1);
            disposeCreatureRec(rec);
          },
        );
      } else {
        disposeCreatureRec(rec);
      }
    }

    if (animate && !firstUpdate && deathsThisUpdate > 0) {
      cheer(0.85 + Math.min(deathsThisUpdate, 3) * 0.15);
      shakeCamera(0.04);
    }

    // --- dèi: vita, danni ---
    GOD_POS.forEach((godPos, owner) => {
      const rec = lands.get(cellKey(godPos.col, godPos.row));
      const hp = state.players[owner].hp;
      if (rec?.badge) rec.badge.draw(0, hp, 20, true, false);
      if (prevGodHp && rec) {
        const delta = hp - prevGodHp[owner];
        if (delta !== 0) {
          const pos = cellPos(godPos.col, godPos.row);
          pos.y = 3.85;
          if (delta < 0) {
            rec.shake = 1;
            spawnFloatText(pos, `-${-delta}`, '#ff6a5e', 1.25 + Math.min(-delta, 8) * 0.07);
            spawnParticles(pos.clone().setY(2.5), OWNER_COLORS[owner], 18, 0.85, 1.1, 0.065, 0.8);
            spawnParticles(pos.clone().setY(2.5), 0xffffff, 10, 0.6, 1.3, 0.045, 0.65);
            if (animate && !firstUpdate) {
              cheer(1.15);
              shakeCamera(0.13);
            }
          } else {
            spawnFloatText(pos, `+${delta}`, '#8fe388');
            spawnParticles(pos.clone().setY(2.5), 0x8fe388, 10, 0.5, 0.8, 0.05, 0.7, 0.3);
          }
        }
      }
    });
    prevGodHp = [state.players[0].hp, state.players[1].hp];
    if (animate && !firstUpdate && state.winner !== null && prevWinner === null) {
      cheer(1.65);
      shakeCamera(0.07);
      const confetti = [0xffd24d, 0xff8fab, 0x54e0d2, 0xb48ce8, 0x8fe388, 0xff8a3c];
      for (let i = 0; i < 6; i++) {
        const p = new THREE.Vector3((Math.random() - 0.5) * 9, 3.4 + Math.random() * 1.6, (Math.random() - 0.5) * 9);
        spawnParticles(p, confetti[i % confetti.length], 16, 0.9, 0.4, 0.06, 1.6, -1.1);
      }
    }
    prevWinner = state.winner;

    // --- affondo dell'attaccante verso il bersaglio danneggiato più vicino ---
    if (animate) {
      for (const rec of attackers) {
        if (rec.dead || movedUids.has(rec.uid) || !creatures.has(rec.uid)) continue;
        let best: THREE.Vector3 | null = null;
        let bestDist = Infinity;
        for (const targetPos of damagedTargets) {
          const d = rec.group.position.distanceTo(targetPos);
          if (d > 0.4 && d < bestDist) {
            bestDist = d;
            best = targetPos;
          }
        }
        if (!best) continue;
        const dir = best.clone().sub(rec.group.position);
        dir.y = 0;
        if (dir.lengthSq() < 0.01) continue;
        dir.normalize();
        rec.group.rotation.y = Math.atan2(-dir.x, -dir.z);
        const reach = clamp(bestDist * 0.38, 0.34, 0.72);
        const impactPos = best.clone();
        impactPos.y += 0.85;
        let impacted = false;
        addTween(
          `c${rec.uid}`,
          0.52,
          (k) => {
            // carica indietro (anticipazione), scatto secco, ritorno morbido
            let along: number;
            let lift: number;
            if (k < 0.3) {
              const e = easeOutCubic(k / 0.3);
              along = -0.2 * e;
              lift = 0.03 * e;
              rec.squash = 1 - 0.16 * e;
            } else if (k < 0.52) {
              const e = easeInCubic((k - 0.3) / 0.22);
              along = lerp(-0.2, reach, e);
              lift = lerp(0.03, 0.2, e);
              rec.squash = lerp(0.84, 1.1, e);
            } else {
              const e = easeOutCubic((k - 0.52) / 0.48);
              along = lerp(reach, 0, e);
              lift = lerp(0.2, 0, e);
              rec.squash = lerp(1.1, 1, e);
            }
            rec.lunge.set(dir.x * along, lift, dir.z * along);
            if (!impacted && k >= 0.52) {
              impacted = true;
              spawnParticles(impactPos, 0xffffff, 10, 0.75, 0.9, 0.05, 0.45);
              spawnParticles(impactPos, 0xffb347, 12, 0.95, 0.7, 0.06, 0.55);
              spawnParticles(impactPos, 0xff5347, 8, 0.6, 1.1, 0.045, 0.5);
            }
          },
          () => {
            rec.lunge.set(0, 0, 0);
            rec.squash = 1;
            faceOwner(rec, true);
          },
        );
      }
    }

    // --- pozzi presidiati (creatura adiacente) + carica di elisir ---
    wellActive.clear();
    for (const well of WELLS) {
      const owners = new Set<number>();
      let collector: { col: number; row: number; owner: number } | null = null;
      for (const n of neighbors(well.col, well.row)) {
        const occ = state.cells[n.row * COLS + n.col]?.occupant;
        if (occ && (CARD_BY_ID[occ.defId]?.type ?? 'creatura') === 'creatura') {
          owners.add(occ.owner);
          if (!collector) collector = { col: n.col, row: n.row, owner: occ.owner };
        }
      }
      wellActive.set(
        cellKey(well.col, well.row),
        owners.size === 0 ? null : owners.size > 1 ? -1 : [...owners][0],
      );

      // Carica elisir: campo del motore in arrivo, letto in modo difensivo
      // (cella, array o mappa con nomi plausibili); assente = carico.
      const charged = ((): boolean => {
        const cell = state.cells[well.row * COLS + well.col] as unknown as Record<string, unknown> | undefined;
        if (cell) {
          for (const key of ['wellCharged', 'charged', 'elisir', 'elixir', 'charge', 'carica']) {
            if (typeof cell[key] === 'boolean') return cell[key] as boolean;
          }
        }
        const st = state as unknown as Record<string, unknown>;
        for (const key of ['wellCharges', 'wells', 'elixirCharges', 'wellCharged']) {
          const v = st[key];
          if (Array.isArray(v)) {
            for (const entry of v as unknown[]) {
              if (typeof entry === 'boolean') continue;
              const e = entry as Record<string, unknown> | null;
              if (e && e.col === well.col && e.row === well.row) {
                for (const k of ['charged', 'carica', 'elisir', 'elixir', 'charge']) {
                  if (typeof e[k] === 'boolean') return e[k] as boolean;
                }
              }
            }
            const idx = WELLS.findIndex((w) => w.col === well.col && w.row === well.row);
            if (idx >= 0 && typeof v[idx] === 'boolean') return v[idx] as boolean;
          } else if (v && typeof v === 'object') {
            const recV = (v as Record<string, unknown>)[cellKey(well.col, well.row)];
            if (typeof recV === 'boolean') return recV;
          }
        }
        return true;
      })();

      const rec = lands.get(cellKey(well.col, well.row));
      if (!rec || !rec.elixir) continue;
      const applyChargeVisual = (isCharged: boolean): void => {
        rec.group.userData.pulseDim = isCharged ? 1 : 0.18;
        if (rec.wellGlow) rec.wellGlow.intensity = isCharged ? 5 : 0.5;
        if (rec.wellCrystalMat) {
          rec.wellCrystalMat.color.setHex(isCharged ? 0x6fd4f7 : 0x54707c);
          rec.wellCrystalMat.emissive.setHex(isCharged ? 0x2ea8e8 : 0x16303a);
        }
        if (rec.elixir) rec.elixir.visible = isCharged;
      };
      if (rec.charged === undefined || firstUpdate) {
        rec.charged = charged;
        applyChargeVisual(charged);
        rec.elixir.scale.setScalar(1);
        continue;
      }
      if (charged === rec.charged) continue;
      rec.charged = charged;
      const wellPos = cellPos(well.col, well.row);
      const orbWorld = wellPos.clone();
      orbWorld.y = TOP_Y + 1.92;
      if (!charged) {
        // Raccolta: la sfera vola alla creatura adiacente, poi sale verso
        // l'HUD (fuori scena) dissolvendosi con scia di particelle; +1.
        applyChargeVisual(false);
        const targetCell = collector ?? { col: well.col, row: well.row, owner: state.turn };
        const target = cellPos(targetCell.col, targetCell.row);
        target.y = TOP_Y + 1.15;
        if (animate) {
          spawnFloatText(target.clone().setY(target.y + 0.55), '+1', '#8fe3dd', 1.15);
          if (currentQuality !== 'bassa') {
            const flyMat = new THREE.MeshBasicMaterial({ color: 0x9be7f2, transparent: true, opacity: 0.95 });
            const fly = new THREE.Mesh(GEO.sphere, flyMat);
            fly.scale.setScalar(0.145);
            fly.position.copy(orbWorld);
            fly.raycast = () => undefined;
            fxLayer.add(fly);
            const hudDir = flipped ? -1 : 1;
            const hud = target.clone();
            hud.x *= 0.35;
            hud.y = 5.2;
            hud.z += hudDir * 7.5;
            let trail = 0;
            addTween(
              `elixir-${well.col}-${well.row}`,
              1.05,
              (k) => {
                if (k < 0.55) {
                  const e = easeInOut(k / 0.55);
                  fly.position.lerpVectors(orbWorld, target, e);
                  fly.position.y += Math.sin(e * Math.PI) * 0.55;
                  fly.scale.setScalar(0.145 * (1 + Math.sin(e * Math.PI) * 0.35));
                } else {
                  const e = easeInCubic((k - 0.55) / 0.45);
                  fly.position.lerpVectors(target, hud, e);
                  fly.scale.setScalar(Math.max(0.01, 0.145 * (1 - e * 0.75)));
                  flyMat.opacity = 0.95 * (1 - e);
                }
                trail += 1;
                if (trail % 2 === 0) {
                  spawnParticles(fly.position.clone(), 0x8fe3dd, 2, 0.12, 0.25, 0.04, 0.5, 0.2);
                }
              },
              () => {
                fxLayer.remove(fly);
                flyMat.dispose();
                spawnParticles(target, OWNER_COLORS[targetCell.owner] ?? 0x8fe3dd, 8, 0.4, 0.8, 0.045, 0.6);
              },
            );
          } else {
            spawnParticles(target, 0x8fe3dd, 8, 0.4, 0.8, 0.045, 0.6);
          }
        }
      } else {
        // Ricarica a inizio turno: la sfera si forma con pulse e particelle.
        applyChargeVisual(true);
        if (animate) {
          rec.elixir.scale.setScalar(0.01);
          const elixirGroup = rec.elixir;
          addTween(
            `elixir-${well.col}-${well.row}`,
            0.65,
            (k) => {
              elixirGroup.scale.setScalar(Math.max(0.01, easeOutBack(k)));
            },
            () => elixirGroup.scale.setScalar(1),
          );
          spawnParticles(orbWorld, 0x8fe3dd, 14, 0.55, 0.5, 0.05, 0.8, -0.4);
          spawnParticles(orbWorld, 0xffffff, 8, 0.35, 0.7, 0.04, 0.7, -0.2);
        } else {
          rec.elixir.scale.setScalar(1);
        }
      }
    }

    // --- evidenziazioni ---
    const desired = new Map<string, SceneHighlight>();
    for (const h of opts.highlights) {
      if (h.col < 0 || h.col >= COLS || h.row < 0 || h.row >= ROWS) continue;
      const key = cellKey(h.col, h.row);
      const prev = desired.get(key);
      if (!prev || HIGHLIGHT_PRIORITY[h.kind] > HIGHLIGHT_PRIORITY[prev.kind]) desired.set(key, h);
    }
    for (const [key, h] of desired) {
      const pos = cellPos(h.col, h.row);
      const cell = state.cells[h.row * COLS + h.col];
      const y = cell && (cell.land !== null || cell.well || cell.god !== null) ? TOP_Y + 0.06 : 0.09;
      let rec = highlights.get(key);
      if (!rec) {
        const ringMat = new THREE.MeshBasicMaterial({
          color: HIGHLIGHT_COLORS[h.kind],
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const discMat = new THREE.MeshBasicMaterial({
          color: HIGHLIGHT_COLORS[h.kind],
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const group = new THREE.Group();
        const ring = new THREE.Mesh(hexRingGeo, ringMat);
        ring.raycast = () => undefined;
        ring.renderOrder = 6;
        const disc = new THREE.Mesh(hexDiscGeo, discMat);
        disc.position.y = -0.012;
        disc.raycast = () => undefined;
        disc.renderOrder = 5;
        group.add(ring, disc);
        highlightLayer.add(group);
        rec = { group, ringMat, discMat, kind: h.kind };
        highlights.set(key, rec);
      } else if (rec.kind !== h.kind) {
        rec.kind = h.kind;
        rec.ringMat.color.setHex(HIGHLIGHT_COLORS[h.kind]);
        rec.discMat.color.setHex(HIGHLIGHT_COLORS[h.kind]);
      }
      rec.group.position.set(pos.x, y, pos.z);
    }
    for (const [key, rec] of [...highlights]) {
      if (!desired.has(key)) {
        highlights.delete(key);
        highlightLayer.remove(rec.group);
        rec.ringMat.dispose();
        rec.discMat.dispose();
      }
    }

    firstUpdate = false;
  }

  // ----- input: tap per selezionare, drag per orbitare -----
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
    // prima creature/terre/dèi/pozzi visibili, poi le celle vuote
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
      // secondo dito: annulla tap/drag (pinch non supportato)
      pointerId = null;
      dragging = false;
      return;
    }
    pointerId = e.pointerId;
    pointerStartX = e.clientX;
    pointerStartY = e.clientY;
    pointerStartTime = performance.now();
    startYaw = userYaw;
    startPitch = userPitch;
    dragging = false;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // capture non disponibile: il drag funziona comunque entro il canvas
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
      const sign = Math.cos(azimuthBase) >= 0 ? 1 : -1;
      userYaw = clamp(startYaw + sign * dx * 0.005, -0.35, 0.35);
      userPitch = clamp(startPitch + dy * 0.0035, -0.2, 0.2);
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

  // ----- resize / qualità -----
  function resize(): void {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth || 800);
    const h = Math.max(1, container.clientHeight || 600);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    distTarget = clamp(Math.max(20.5, 22.4 / camera.aspect), 20.5, 40);
  }
  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  resizeObserver?.observe(container);
  window.addEventListener('resize', resize);

  function setQuality(q: Quality): void {
    if (disposed) return;
    currentQuality = q;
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

  // ----- loop di rendering -----
  let raf = 0;
  let lastTime = performance.now();
  let elapsed = 0;
  let wellTimer = 0;
  let emberTimer = 0;
  let pruneTimer = 0;
  let envTime = 0;

  function applyCreatureVisual(rec: CreatureRec, t: number, dt: number): void {
    const s = rec.baseScale * Math.max(0.001, rec.visualScale);
    const squashX = 1 + (1 - rec.squash) * 0.35;
    rec.group.scale.set(s * squashX, s * rec.squash, s * squashX);
    rec.shake = Math.max(0, rec.shake - dt * 2.6);
    const shakeX = rec.shake > 0 ? Math.sin(t * 55 + rec.phase) * 0.05 * rec.shake : 0;
    const idle = animationsEnabled ? rec.idleAmp : 0;
    const bob = rec.hover
      ? idle * (0.16 + Math.sin(t * 2.6 + rec.phase) * 0.07)
      : idle * Math.max(0, Math.sin(t * 2.1 + rec.phase)) * 0.018;
    rec.body.position.set(shakeX + rec.lunge.x, 0.09 + bob + rec.lunge.y, rec.lunge.z);
    // respiro: scala Y/X in controfase, più un lieve dondolio laterale
    const breath = idle * Math.sin(t * 2.3 + rec.phase) * 0.016;
    rec.body.scale.set(1 - breath * 0.6, 1 + breath, 1 - breath * 0.6);
    rec.body.rotation.z = idle * Math.sin(t * 1.7 + rec.phase) * 0.022;
    rec.squash += (1 - rec.squash) * Math.min(1, dt * 6);
    if (rec.wings.length > 0) {
      const flap = animationsEnabled ? Math.sin(t * 11 + rec.phase) * 0.5 : 0;
      for (const wing of rec.wings) {
        const side = wing.userData.side as number;
        const baseZ = wing.userData.baseZ as number;
        wing.rotation.z = baseZ + side * flap;
      }
    }
    if (rec.tail && animationsEnabled) rec.tail.rotation.y = Math.sin(t * 3.2 + rec.phase) * 0.3;
    if (rec.flash > 0) {
      rec.flash = Math.max(0, rec.flash - dt * 2.8);
      const red = new THREE.Color(0xff2a1a);
      for (const fm of rec.mats) {
        fm.mat.emissive.copy(fm.emissive).lerp(red, rec.flash);
        fm.mat.emissiveIntensity = fm.intensity + rec.flash * 1.15;
      }
    }
  }

  function tick(now: number): void {
    if (disposed) return;
    raf = requestAnimationFrame(tick);
    const dt = clamp((now - lastTime) / 1000, 0, 0.05);
    lastTime = now;
    elapsed += dt;
    const t = elapsed;

    stepTweens(dt);

    // camera morbida verso azimut/polare/distanza target
    const damp = 1 - Math.exp(-dt * 5.5);
    azimuthCurrent = lerp(azimuthCurrent, azimuthBase + userYaw, damp);
    polarCurrent = lerp(polarCurrent, 0.85 + userPitch, damp);
    distCurrent = lerp(distCurrent, distTarget, damp);
    camera.position.set(
      camTarget.x + distCurrent * Math.sin(polarCurrent) * Math.sin(azimuthCurrent),
      camTarget.y + distCurrent * Math.cos(polarCurrent),
      camTarget.z + distCurrent * Math.sin(polarCurrent) * Math.cos(azimuthCurrent),
    );
    camera.lookAt(camTarget);
    if (animationsEnabled) {
      cheerLevel *= Math.exp(-dt * 0.5);
      if (cheerLevel < 0.01) cheerLevel = 0;
    } else {
      cheerLevel = 0;
    }
    crowdUniforms.uCheer.value = cheerLevel;
    if (cameraShake > 0.001 && animationsEnabled) {
      camera.position.x += Math.sin(t * 71) * cameraShake * 0.14;
      camera.position.y += Math.cos(t * 83) * cameraShake * 0.11;
      cameraShake *= Math.exp(-dt * 5.5);
    } else {
      cameraShake = 0;
    }
    // lo stadio ruota col ribaltamento del giocatore 2: il lato basso degli
    // spalti resta sempre quello vicino alla camera
    stadiumYawCurrent = lerp(stadiumYawCurrent, azimuthBase, damp);
    stadium.rotation.y = stadiumYawCurrent;

    if (animationsEnabled) {
      envTime += dt;
      waterUniforms.uTime.value = envTime;
      windUniform.value = envTime;
      pollenUniforms.uTime.value = envTime;
      crowdUniforms.uCrowdTime.value = envTime;
      for (const banner of stadiumBanners) {
        banner.mesh.rotation.y =
          banner.baseRotY + Math.sin(envTime * 1.6 + banner.phase) * 0.07;
        banner.mesh.rotation.x = Math.sin(envTime * 1.25 + banner.phase * 1.7) * 0.045;
      }
      for (const flag of stadiumFlags) {
        flag.mesh.rotation.y =
          flag.baseRotY + Math.sin(envTime * 2.6 + flag.phase) * 0.28;
      }
      for (const flame of stadiumFlames) {
        const flicker = 1 + Math.sin(envTime * 11 + flame.phase) * 0.16 + Math.sin(envTime * 23 + flame.phase * 2.1) * 0.08;
        flame.mesh.scale.set(
          flame.baseScale.x * (2 - flicker) * 0.92,
          flame.baseScale.y * flicker,
          flame.baseScale.z * (2 - flicker) * 0.92,
        );
        flame.mesh.rotation.z = Math.sin(envTime * 7.5 + flame.phase) * 0.09;
      }

      for (const cloud of clouds) {
        // deriva lenta intorno alla posizione di partenza: le nuvole restano
        // lontane e alte, non attraversano mai la plancia o i dèi
        cloud.position.x =
          (cloud.userData.baseX as number) +
          Math.sin(envTime * (cloud.userData.speed as number) + (cloud.userData.phase as number)) * 2.4;
        cloud.position.y =
          (cloud.userData.baseY as number) + Math.sin(envTime * 0.18 + (cloud.userData.phase as number)) * 0.3;
      }
      for (const isle of distantIsles) {
        isle.group.position.y = isle.baseY + Math.sin(envTime * 0.55 + isle.phase) * 0.14;
        isle.group.rotation.z = Math.sin(envTime * 0.4 + isle.phase) * 0.012;
      }
      for (const flock of flocks) {
        flock.angle += flock.speed * dt * Math.PI * 2 * 0.16;
        const px = flock.center.x + Math.cos(flock.angle) * flock.radius;
        const pz = flock.center.z + Math.sin(flock.angle) * flock.radius;
        const py = flock.height + Math.sin(envTime * 0.5 + flock.radius) * 0.7;
        const dirSign = flock.speed >= 0 ? 1 : -1;
        const aheadX = flock.center.x + Math.cos(flock.angle + 0.05 * dirSign) * flock.radius;
        const aheadZ = flock.center.z + Math.sin(flock.angle + 0.05 * dirSign) * flock.radius;
        flock.group.position.set(px, py, pz);
        flock.group.lookAt(aheadX, py, aheadZ);
        for (const bird of flock.birds) {
          const flap = Math.sin(envTime * 9 + bird.phase) * 0.62;
          bird.left.rotation.z = -flap;
          bird.right.rotation.z = flap;
          bird.group.position.y = Math.sin(envTime * 3 + bird.phase) * 0.09;
        }
      }
      for (const bf of butterflies) {
        const a = envTime * bf.speed + bf.phase;
        const px = Math.cos(a) * bf.radius;
        const pz = Math.sin(a * 1.35) * bf.radius * 0.72;
        const py = bf.height + Math.sin(envTime * 1.7 + bf.phase) * 0.28;
        bf.group.position.set(px, py, pz);
        bf.group.rotation.y = -a + Math.PI / 2;
        const flap = Math.sin(envTime * 16 + bf.phase) * 0.95;
        bf.left.rotation.z = flap;
        bf.right.rotation.z = -flap;
      }
      // schiuma, increspature e materiali pulsanti (lava, laghetti, fiamme)
      for (let i = foamFx.length - 1; i >= 0; i--) {
        const fx = foamFx[i];
        if (!inScene(fx.root)) {
          foamFx.splice(i, 1);
          continue;
        }
        const wave = Math.sin(envTime * 1.9 + fx.phase);
        fx.mesh.scale.setScalar(fx.baseScale * (1 + wave * 0.04));
        fx.mat.opacity = fx.baseOpacity * (0.72 + wave * 0.28);
      }
      for (let i = rippleFx.length - 1; i >= 0; i--) {
        const fx = rippleFx[i];
        if (!inScene(fx.root)) {
          rippleFx.splice(i, 1);
          continue;
        }
        const k = (envTime * 0.32 + fx.phase) % 1;
        const scale = fx.baseScale * (0.35 + k * 1.15);
        fx.mesh.scale.set(scale, scale, 1);
        fx.mat.opacity = (1 - k) * 0.55;
      }
      for (let i = pulseFx.length - 1; i >= 0; i--) {
        const fx = pulseFx[i];
        if (!inScene(fx.root)) {
          pulseFx.splice(i, 1);
          continue;
        }
        fx.mat.emissiveIntensity = (fx.base + Math.sin(envTime * 3.1 + fx.phase) * fx.amp) * ((fx.root.userData.pulseDim as number | undefined) ?? 1);
      }
      // braci che salgono dalle terre di fuoco
      emberTimer += dt;
      if (emberTimer >= 0.16) {
        emberTimer = 0;
        for (const rec of lands.values()) {
          if (rec.kind !== 'fuoco') continue;
          const pos = cellPos(rec.col, rec.row);
          pos.x += (Math.random() - 0.5) * 0.7;
          pos.z += (Math.random() - 0.5) * 0.7;
          pos.y = TOP_Y + 0.55;
          spawnParticles(pos, Math.random() > 0.4 ? 0xffa63c : 0xff6a26, 2, 0.14, 0.55, 0.04, 1.25, 0.5);
          if (currentQuality === 'alta' && Math.random() > 0.72) {
            spawnParticles(pos.clone().setY(TOP_Y + 0.85), 0xb8b0a4, 1, 0.08, 0.4, 0.09, 1.6, 0.32);
          }
        }
      }
      // potatura periodica dei registri instanced
      pruneTimer += dt;
      if (pruneTimer >= 4) {
        pruneTimer = 0;
        for (let i = instancedRecs.length - 1; i >= 0; i--) {
          if (!inScene(instancedRecs[i].mesh)) instancedRecs.splice(i, 1);
        }
      }
    }

    // isole: galleggiamento, cristalli dei pozzi, dèi
    for (const rec of lands.values()) {
      const pos = cellPos(rec.col, rec.row);
      rec.shake = Math.max(0, rec.shake - dt * 2.4);
      const shakeX = rec.shake > 0 ? Math.sin(t * 52 + rec.phase) * 0.055 * rec.shake : 0;
      const bob = animationsEnabled ? Math.sin(t * 1.15 + rec.phase) * 0.022 : 0;
      rec.group.position.set(pos.x + shakeX, rec.baseY + bob, pos.z);
      rec.group.rotation.x = animationsEnabled ? Math.sin(t * 0.9 + rec.phase) * 0.005 : 0;
      rec.group.rotation.z = animationsEnabled ? Math.cos(t * 0.8 + rec.phase) * 0.005 : 0;
      if (rec.crystals) {
        if (animationsEnabled) rec.crystals.rotation.y += dt * 0.9;
        rec.crystals.position.y = TOP_Y + 0.62 + (animationsEnabled ? Math.sin(t * 2 + rec.phase) * 0.07 : 0);
        const active = wellActive.get(rec.key);
        const pulse =
          active !== null && active !== undefined && rec.charged !== false && animationsEnabled
            ? 1 + Math.sin(t * 5 + rec.phase) * 0.13
            : 1;
        rec.crystals.scale.setScalar(pulse);
      }
      if (rec.elixir && rec.charged !== false) {
        const bobE = animationsEnabled ? Math.sin(t * 2.4 + rec.phase) * 0.09 : 0;
        rec.elixir.position.y = TOP_Y + 1.92 + bobE;
        if (rec.elixirHaloMat) {
          rec.elixirHaloMat.opacity = animationsEnabled ? 0.62 + Math.sin(t * 3.2 + rec.phase) * 0.2 : 0.75;
        }
      }
      if (rec.orb && animationsEnabled) {
        rec.orb.position.y = 2.18 + Math.sin(t * 2.2 + rec.phase) * 0.07;
      }
      if (rec.halo && animationsEnabled) rec.halo.rotation.y += dt * 0.8;
    }

    // scintille periodiche sui pozzi presidiati
    if (animationsEnabled) {
      wellTimer += dt;
      if (wellTimer >= 0.45) {
        wellTimer = 0;
        for (const well of WELLS) {
          const owner = wellActive.get(cellKey(well.col, well.row));
          if (owner === null || owner === undefined) continue;
          if (lands.get(cellKey(well.col, well.row))?.charged === false) continue;
          const pos = cellPos(well.col, well.row);
          pos.y = TOP_Y + 0.75;
          const color = owner === -1 ? 0xffd98a : OWNER_COLORS[owner];
          spawnParticles(pos, color, 5, 0.28, 0.65, 0.045, 0.95, 0.55);
          spawnParticles(pos, 0x8fe3dd, 3, 0.2, 0.85, 0.04, 0.85, 0.55);
        }
      }
    }

    for (const rec of creatures.values()) applyCreatureVisual(rec, t, dt);
    for (const rec of dying) applyCreatureVisual(rec, t, dt);

    // evidenziazioni pulsanti
    for (const rec of highlights.values()) {
      const phase = rec.group.position.x * 0.8 + rec.group.position.z * 0.6;
      const s = (rec.kind === 'selected' ? 1.03 : 1) + (animationsEnabled ? Math.sin(t * 4.2 + phase) * 0.035 : 0);
      rec.group.scale.set(s, 1, s);
      rec.ringMat.opacity = animationsEnabled ? 0.78 + Math.sin(t * 4.2 + phase) * 0.22 : 0.95;
      rec.discMat.opacity = animationsEnabled ? 0.15 + Math.sin(t * 4.2 + phase) * 0.07 : 0.16;
    }

    // particelle e testi flottanti
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        fxLayer.remove(p.mesh);
        particles.splice(i, 1);
        continue;
      }
      p.vel.y += p.accelY * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(Math.max(0.001, p.size * (1 - p.life / p.maxLife)));
    }
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const ft = floatTexts[i];
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        disposeFloatText(ft);
        floatTexts.splice(i, 1);
        continue;
      }
      ft.sprite.position.y += dt * 0.78;
      ft.sprite.material.opacity = 1 - Math.pow(ft.life / ft.maxLife, 1.6);
      const pop = 0.55 + 0.45 * easeOutBack(clamp(ft.life / 0.17, 0, 1));
      ft.sprite.scale.set(1.4 * ft.baseScale * pop, 0.7 * ft.baseScale * pop, 1);
    }

    renderer.render(scene, camera);
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    resizeObserver?.disconnect();
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerCancel);
    canvas.removeEventListener('contextmenu', onContextMenu);
    tweens.length = 0;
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
    gradientMap.dispose();
    for (const texture of ownedTextures) texture.dispose();
    for (const m of ownedMaterials) m.dispose();
    for (const m of matCache.values()) m.dispose();
    for (const m of particleMats.values()) m.dispose();
    scene.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
    });
    renderer.dispose();
    canvas.remove();
  }

  setQuality(quality);
  resize();
  distCurrent = distTarget;
  raf = requestAnimationFrame(tick);

  return { update, setQuality, pickCell, resize, dispose };
}
