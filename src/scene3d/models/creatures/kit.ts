import * as THREE from 'three';
import type { Creature } from '../../../model/engine';
import type { CardDef } from '../../../model/cards';
import type { SceneContext } from '../../shared/context';
import { OWNER_COLORS, ELEMENT_PALETTE } from '../../shared/constants';
import { seededRng } from '../../shared/math';
import { silhouetteOf, type Badge } from '../../shared/sprites';
import type { FlashMat, V3 } from '../../shared/types';

export interface BuiltFigure {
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

/**
 * Chibi figure kit: shared proportions, materials and shape helpers used by
 * every per-card figure builder. Mutable per-figure state lives in `fig`.
 */
export function createFigureKit(ctx: SceneContext, def: CardDef, creature: Creature) {
  const { mat, GEO, add, gradientMap, outlineMat } = ctx;
  const pal = ELEMENT_PALETTE[def.element];
  const ownerColor = OWNER_COLORS[creature.owner];
  const mats: FlashMat[] = [];
  const wings: THREE.Object3D[] = [];

  // material cloned per figure (cached): used for the damage flash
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
  // owner's disc base
  add(group, GEO.disc, mat(ownerColor, ownerColor, 0.22), [0, 0.045, 0], [0.43, 0.09, 0.43]);
  add(group, GEO.torus, mat(ownerColor, ownerColor, 0.45), [0, 0.1, 0], [0.43, 0.43, 0.43], [Math.PI / 2, 0, 0], false);
  // inner ring in the element colour: instant readability on the board
  add(group, GEO.torus, mat(pal.glow, pal.glow, 0.65), [0, 0.105, 0], [0.33, 0.33, 0.33], [Math.PI / 2, 0, 0], false);
  const body = new THREE.Group();
  body.position.y = 0.09;
  group.add(body);

  const kind = silhouetteOf(def);
  const taunt = creature.keywords.includes('taunt');
  const ranged = creature.keywords.includes('ranged');
  const fig = {
    badgeY: 1.45,
    hover: false,
    bubbleY: 0.72,
    bubbleScale: [0.66, 0.78, 0.66] as V3,
    scaleBoost: 1,
    specialFigure: false,
    idleAmp: 1,
    hasShield: false,
    tail: null as THREE.Object3D | null,
    /** Front z for the Taunt shield (Blender figures: their bounding box). */
    shieldFrontZ: null as number | null,
  };

  // helper for special 3D-modelled figures: every unit (creature or
  // structure) has its own recognizable figure, consistent with
  // its illustration; no generic silhouettes for units.
  const rngFigure = seededRng(
    [...def.id].reduce((acc, ch) => (Math.imul(acc, 31) + ch.charCodeAt(0)) | 0, 17),
  );
  // ===== Chibi figure kit (anti-slop restyle) =====
  // Principles: uniform, curated proportions (large head ~40% of the height,
  // compact body, short limbs), clean silhouettes from a few large shapes,
  // a restricted palette per character (3-4 colours from the illustration),
  // big eyes with matching highlights, 1-2 signature details, a thin dark
  // outline (an outline pass at the end) and idle motion (breathing, bob, wings, fig.tail).
  // Front of the figure: -z. fig.badgeY/fig.bubbleY/fig.scaleBoost tuned per archetype.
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
  /** Tapered cylinder (skirts, trunks, towers): true top and bottom radius. */
  const taper = (m: Mat, x: number, y: number, z: number, rTop: number, rBot: number, h: number, rot: V3 = [0, 0, 0]): THREE.Mesh =>
    add(body, new THREE.CylinderGeometry(rTop, rBot, h, 14), m, [x, y, z], [1, 1, 1], rot);

  /** Capsule segment between two points (arms, branches): ends always joined. */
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

  /** Feathered or membranous wings: two large shapes per side, registered for the flap. */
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
  /** Tail as an animated group (sway in applyCreatureVisual). */
  const makeTail = (x: number, y: number, z: number, build: (t: THREE.Group) => void): void => {
    const t = new THREE.Group();
    t.position.set(x, y, z);
    build(t);
    fig.tail = t;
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
  /** Chibi humanoid: head r=0.30, compact torso, short limbs. Returns the head Y. */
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
    fig.badgeY = 1.82;
    fig.bubbleY = 0.78;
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
  const shieldRound = (x: number, color: number, emblem: number): void => {
    fig.hasShield = true;
    cyl(M(color), x, 0.62, -0.34, 0.34, 0.07, [Math.PI / 2, 0, 0]);
    ring(M(emblem, emblem, 0.25), x, 0.62, -0.39, 0.3, [0, 0, 0]);
    ball(M(emblem, emblem, 0.35), x, 0.62, -0.4, 0.1, 0.1, 0.05);
  };
  const shieldKite = (x: number, color: number, emblem: number, frontZ = -0.36): void => {
    fig.hasShield = true;
    ball(M(color), x, 0.58, frontZ, 0.3, 0.42, 0.09);
    cone(M(color), x, 0.2, frontZ, 0.24, 0.34, [Math.PI, 0, 0]);
    octa(M(emblem, emblem, 0.4), x, 0.66, frontZ - 0.1, 0.1, 0.15, 0.05);
  };
  const flameOrb = (x: number, y: number, z: number, s = 0.13): void => {
    noOl(ball(M(0xff8a3c, 0xff6a1a, 1.1), x, y, z, s, s * 1.25, s));
    noOl(cone(M(0xffc93c, 0xffb347, 1.1), x, y + s * 1.5, z, s * 0.62, s * 1.7, [0.15, 0, 0.1]));
  };

  interface QuadOpts { mood?: Mood; belly?: number; headY?: number; bodyY?: number; bulky?: number }
  /** Chibi quadruped: round body, big head in front, short legs. */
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
    fig.badgeY = 1.5;
    fig.bubbleY = 0.66;
    fig.bubbleScale = [0.72, 0.72, 0.85];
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
  /** Chibi flyer: egg-shaped body, big head, beak, wings and a fan fig.tail. */
  const bird = (main: Mat, dark: Mat, light: Mat, opts: { crest?: number; beak?: number; wingLen?: number } = {}): void => {
    fig.hover = true;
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
    fig.badgeY = 1.72;
    fig.bubbleY = 0.8;
  };
  /** Chibi golem: massive torso, long arms reaching the ground, small sunken head. */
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
    fig.badgeY = 1.82;
    fig.bubbleY = 0.8;
    fig.bubbleScale = [0.78, 0.85, 0.72];
  };
  /** Structure base: matching stone pedestal, plus roof or signature element on top. */
  const structureBase = (stone: number, trim: number): void => {
    taper(M(stone), 0, 0.42, 0, 0.4, 0.5, 0.84);
    cyl(M(trim), 0, 0.88, 0, 0.46, 0.1);
    cyl(M(stone), 0, 0.07, 0, 0.52, 0.14);
    box(M(0x5b4632), 0, 0.34, -0.44, 0.2, 0.4, 0.06);
    noOl(box(glowMat, 0, 0.66, -0.42, 0.13, 0.17, 0.04));
    fig.badgeY = 1.95;
    fig.bubbleY = 0.85;
    fig.bubbleScale = [0.8, 0.95, 0.8];
    fig.idleAmp = 0;
  };

  return {
    ctx, def, creature, pal, ownerColor, mats, wings, group, body, kind, taunt, ranged, fig,
    rngFigure, eyeMat, skinMat, bodyMat, accentMat, darkMat, lightMat, glowMat,
    M, noOl, ball, caps, cone, cyl, box, octa, ring, taper, limb, faceEyes, smile, cheeks,
    wingsPair, makeTail, tailCone, chibi, hairCap, beard, hood, wizardHat, wideHat, crown,
    horns, pointyEars, staff, sword, spear, bow, shieldRound, shieldKite, flameOrb,
    quadruped, roundEars, pointyAnimalEars, antlers, bird, golem, structureBase,
    mat, GEO, add, outlineMat,
  };
}

export type FigureKit = ReturnType<typeof createFigureKit>;
