import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { TOP_Y, OWNER_COLORS } from '../shared/constants';
import { seededRng, cellSeed } from '../shared/math';
import { islandBase, addGrassPatch, addFlowerPatch } from './land';
import { cloneGodModel, convertModelMaterials, findModelPart } from '../shared/assets';
import { makeBadge } from '../shared/sprites';
import type { Badge } from '../shared/sprites';

export function buildGodGroup(ctx: SceneContext, owner: number): { group: THREE.Group; orb: THREE.Object3D; halo: THREE.Object3D; badge: Badge } {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
  const rng = seededRng(cellSeed(3, owner === 0 ? 8 : 0, 23));
  const color = OWNER_COLORS[owner];
  const group = islandBase(ctx, 'god', owner, 0xa88a6e, rng);
  addGrassPatch(ctx, group, rng, 80);
  addFlowerPatch(ctx, group, rng, 22);
  const statue = new THREE.Group();
  statue.position.y = TOP_Y;
  group.add(statue);

  // Blender god when its model is loaded, procedural statue otherwise.
  const built = buildModelStatue(ctx, statue, owner) ?? buildProceduralStatue(ctx, statue, owner, rng);
  const { orb, halo } = built;

  // braziers with pulsing flames on the sides of the pedestal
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
  badge.sprite.position.y = built.badgeY;
  badge.sprite.scale.set(1.05, 0.52, 1);
  group.add(badge.sprite);
  group.rotation.y = owner === 0 ? 0 : Math.PI;
  return { group, orb, halo, badge };
}

interface BuiltStatue {
  orb: THREE.Object3D;
  halo: THREE.Object3D;
  badgeY: number;
}

/**
 * Blender god statue (God_A / God_B from gods.glb) on a stone disc.
 * The model is ~2.33 tall with its Orb authored at y=2.0; scale and disc
 * height put the orb at y=2.18 in statue space, the height the render
 * loop bobs the returned orb around, so the orb stays by the god's hand.
 * Returns null while the model is not loaded (procedural fallback).
 */
function buildModelStatue(ctx: SceneContext, statue: THREE.Group, owner: number): BuiltStatue | null {
  const model = cloneGodModel(owner);
  if (!model) return null;
  const { mat, GEO, add, groundMat } = ctx;
  const color = OWNER_COLORS[owner];
  const scale = 1.04;
  const discH = 0.1; // discH + 2.0 * scale = 2.18 (orb height, see above)
  convertModelMaterials(model, ctx.gradientMap, owner, { disposeWithGroup: true });
  add(statue, GEO.cylinder, groundMat('rock', 0xa89a86), [0, discH / 2, 0], [0.8, discH, 0.8]);
  model.scale.setScalar(scale);
  model.position.y = discH;
  statue.add(model);
  // The model's own Orb, reparented under a pivot in statue space so the
  // loop can bob it (position.y) without the model scale distorting it.
  const orbNode = findModelPart(model, 'Orb'); // God_B's is Orb_1 after loader renaming
  let orb: THREE.Object3D;
  if (orbNode) {
    const pivot = new THREE.Group();
    pivot.position.set(orbNode.position.x * scale, 2.18, orbNode.position.z * scale);
    statue.add(pivot);
    pivot.add(orbNode);
    orbNode.position.set(0, 0, 0);
    orbNode.scale.setScalar(scale);
    orb = pivot;
  } else {
    orb = add(statue, GEO.sphere, mat(color, color, 1.25), [0.65, 2.18, -0.16], [0.17, 0.17, 0.17], [0, 0, 0], false);
  }
  const halo = add(statue, GEO.torus, mat(color, color, 1.15), [0, 2.66, 0.05], [0.4, 0.4, 0.4], [Math.PI / 2.6, 0, 0], false);
  return { orb, halo, badgeY: TOP_Y + 3.0 };
}

/** Procedural god statue: complete fallback when the model is absent. */
function buildProceduralStatue(
  ctx: SceneContext,
  statue: THREE.Group,
  owner: number,
  rng: () => number,
): BuiltStatue {
  const { mat, GEO, add, groundMat } = ctx;
  const color = OWNER_COLORS[owner];
  statue.scale.setScalar(1.28);
  const stone = groundMat('rock', 0xd8cfc0);
  const stoneDark = groundMat('rock', 0xa89a86);
  const stoneLight = mat(0xf2e8d8);
  const accent = mat(color, color, 0.3);
  const gold = mat(0xe8c872, 0xe8c872, 0.4);

  // monumental rocky base with steps and boulders
  add(statue, GEO.cylinder, stoneDark, [0, 0.12, 0], [0.58, 0.24, 0.58]);
  add(statue, GEO.cylinder, stone, [0, 0.3, 0], [0.48, 0.16, 0.48]);
  for (let i = 0; i < 3; i++) {
    add(statue, GEO.box, stone, [0, 0.05 + i * 0.07, -0.52 - (2 - i) * 0.13], [0.52 - i * 0.06, 0.09, 0.2]);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    add(statue, GEO.rock, stoneDark, [Math.cos(a) * 0.56, 0.1, Math.sin(a) * 0.56], [0.16, 0.13, 0.15], [rng(), rng() * 3, rng()], false);
  }
  // side pillars with capitals and the owner's banners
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

  // long robe with folds, sash and belt
  add(statue, new THREE.CylinderGeometry(0.21, 0.44, 0.92, 14), stoneLight, [0, 0.82, 0]);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    add(statue, GEO.box, stone, [Math.cos(a) * 0.34, 0.68, Math.sin(a) * 0.34], [0.055, 0.62, 0.055], [Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22], false);
  }
  add(statue, GEO.box, accent, [0, 1.02, -0.27], [0.17, 0.72, 0.06], [0.12, 0, 0.5], false);
  add(statue, GEO.torus, gold, [0, 1.2, 0], [0.27, 0.27, 0.27], [Math.PI / 2, 0, 0], false);
  add(statue, GEO.octa, accent, [0, 1.2, -0.29], [0.06, 0.09, 0.04], [0, 0, 0], false);
  // torso, breastplate and pauldrons
  add(statue, GEO.capsule, stoneLight, [0, 1.42, 0], [0.44, 0.4, 0.4]);
  add(statue, GEO.box, stone, [0, 1.46, -0.24], [0.42, 0.42, 0.1], [0.1, 0, 0], false);
  add(statue, GEO.octa, accent, [0, 1.5, -0.32], [0.08, 0.12, 0.05], [0, 0, 0], false);
  for (const side of [-1, 1]) {
    add(statue, GEO.sphere, stone, [side * 0.34, 1.62, 0], [0.17, 0.14, 0.17]);
    add(statue, GEO.torus, gold, [side * 0.34, 1.56, 0], [0.15, 0.15, 0.15], [Math.PI / 2, 0, 0], false);
  }
  // modelled arms: one raised toward the orb, one holding a sceptre or branch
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

  // head: face, nose, eyebrows, glowing eyes, hair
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
  // crown and halo
  add(statue, GEO.torus, gold, [0, 2.2, 0], [0.2, 0.2, 0.2], [Math.PI / 2, 0, 0], false);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    add(statue, GEO.cone, gold, [Math.cos(a) * 0.19, 2.34, Math.sin(a) * 0.19], [0.045, 0.16, 0.045], [0, 0, 0], false);
  }
  const halo = add(statue, GEO.torus, mat(color, color, 1.15), [0, 2.46, 0.05], [0.38, 0.38, 0.38], [Math.PI / 2.6, 0, 0], false);
  // layered feather wings behind the shoulders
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
  // distinctive crown: sun rays (player 0) or horns with leaves (player 1)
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
  return { orb, halo, badgeY: TOP_Y + 3.28 };
}
