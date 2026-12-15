import * as THREE from 'three';
import { sceneAssets } from '../shared/assets';
import { buildDecoratedLand } from './landDecor';
import type { LandType } from '../../model/engine';
import type { SceneContext } from '../shared/context';
import { HEX_R, TOP_Y, OWNER_COLORS, ELEMENT_PALETTE } from '../shared/constants';
import { seededRng, cellSeed, clamp, lerp } from '../shared/math';
import type { Quality } from '../shared/types';

/** Islet models: island base, props and the per-element land groups. */
export function edgePos(ctx: SceneContext, rng: () => number, rMin: number, rMax: number): [number, number] {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
  const a = rng() * Math.PI * 2;
  const r = rMin + rng() * (rMax - rMin);
  return [Math.cos(a) * r, Math.sin(a) * r];
}

export function islandBase(ctx: SceneContext,
  kind: LandType | 'well' | 'god',
  owner: number | null,
  rockColor: number,
  rng: () => number,
  opts: { foam?: boolean } = {},
): THREE.Group {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
  const group = new THREE.Group();
  const model = sceneAssets.islet;
  if (model) {
    // Realistic rock column from the Blender model (3 variants), with a PBR
    // top surface per land type.
    const variant = ['A', 'B', 'C'][Math.floor(rng() * 3)];
    const body = model.getObjectByName(`Islet_${variant}`)?.clone(true);
    const top = model.getObjectByName(`Islet_${variant}_Top`)?.clone(true) as THREE.Mesh | undefined;
    if (body && top) {
      body.rotation.y = Math.floor(rng() * 6) * (Math.PI / 3);
      top.rotation.y = body.rotation.y;
      top.material = ctx.groundPbr(LAND_GROUND[kind]);
      top.receiveShadow = true;
      group.add(body, top);
      addIsletTrim(ctx, group, owner);
      return group;
    }
  }
  // top surface with procedural texture, side in earth/rock
  const topMat = groundMat(LAND_GROUND[kind]);
  const sideMat = groundMat(kind === 'fuoco' ? 'basalt' : 'land', rockColor);
  const top = add(group, GEO.hexTop, [sideMat, topMat, sideMat], [0, 0.28, 0]);
  top.castShadow = true;
  top.receiveShadow = true;
  add(group, GEO.hexRock, groundMat('rock', rockColor), [0, -0.38, 0]);
  // owner-coloured edge (or stone for wells and neutral tiles with no owner)
  const bandColor = owner === null ? 0x9db8a8 : OWNER_COLORS[owner];
  const bandMat = mat(bandColor, owner === null ? 0 : bandColor, owner === null ? 0 : 0.3);
  bandMat.side = THREE.DoubleSide;
  add(group, GEO.hexBand, bandMat, [0, 0.4, 0], [1, 1, 1], [0, 0, 0], false);
  // light line on the top edge: separates the islet from the water
  const rimMat = ownedBasic(0xffffff, 0.16);
  const rim = new THREE.Mesh(hexRingGeo, rimMat);
  rim.scale.setScalar(0.97);
  rim.position.y = TOP_Y + 0.008;
  rim.raycast = () => undefined;
  group.add(rim);
  // rock shards under the islet (detail)
  const shards = detail(new THREE.Group());
  for (let i = 0; i < 4; i++) {
    const [x, z] = edgePos(ctx, rng, 0.2, 0.55);
    add(
      shards,
      GEO.cone,
      groundMat('rock', rockColor),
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
    groundMat('rock', rockColor),
    [0, -1.12, 0],
    [0.3, 0.85, 0.3],
    [Math.PI, 0, 0],
    false,
  );
  spike.raycast = () => undefined;
  // pebbles at the waterline
  const pebbles = detail(new THREE.Group());
  for (let i = 0; i < 5; i++) {
    const [x, z] = edgePos(ctx, rng, 0.78, 0.9);
    add(pebbles, GEO.rock, mat(0xa89a86, 0, 0, 1, true), [x, 0.1, z], [0.09 + rng() * 0.07, 0.06 + rng() * 0.05, 0.09 + rng() * 0.07], [rng(), rng() * 3, rng()], false);
  }
  group.add(pebbles);
  // animated foam around the islet (two staggered pulsing rings)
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
/** Owner-coloured band and light rim on the islet's top edge (readability). */
function addIsletTrim(ctx: SceneContext, group: THREE.Group, owner: number | null): void {
  const { mat, GEO, add, ownedBasic, hexRingGeo } = ctx;
  const bandColor = owner === null ? 0xb9ab8f : OWNER_COLORS[owner];
  const bandMat = mat(bandColor, owner === null ? 0 : bandColor, owner === null ? 0 : 0.3);
  bandMat.side = THREE.DoubleSide;
  add(group, GEO.hexBand, bandMat, [0, 0.4, 0], [1, 1, 1], [0, 0, 0], false);
  const rim = new THREE.Mesh(hexRingGeo, ownedBasic(0xffffff, 0.12));
  rim.scale.setScalar(0.97);
  rim.position.y = TOP_Y + 0.008;
  rim.raycast = () => undefined;
  group.add(rim);
}

export function composeMatrix(ctx: SceneContext, x: number, y: number, z: number, rotY: number, sx: number, sy: number, sz: number): THREE.Matrix4 {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
  _dummy.position.set(x, y, z);
  _dummy.rotation.set(0, rotY, 0);
  _dummy.scale.set(sx, sy, sz);
  _dummy.updateMatrix();
  return _dummy.matrix.clone();
}

/** Instanced grass tufts swaying in the wind (quality: reduced count). */
export function addGrassPatch(ctx: SceneContext,
  parent: THREE.Object3D,
  rng: () => number,
  count: number,
  geo: THREE.BufferGeometry = ctx.grassGeo,
  center?: { x: number; z: number; rMin: number; rMax: number },
): void {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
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
      [x, z] = edgePos(ctx, rng, 0.05, 0.34);
    } else {
      [x, z] = edgePos(ctx, rng, 0.36, 0.79);
    }
    const s = 0.75 + rng() * 0.85;
    transforms.push(composeMatrix(ctx, x, TOP_Y - 0.01, z, rng() * Math.PI * 2, s, s * (0.85 + rng() * 0.6), s));
    tints.push(new THREE.Color(0.82 + rng() * 0.36, 0.9 + rng() * 0.32, 0.78 + rng() * 0.3));
  }
  const mesh = makeInstanced(geo, grassMat, count, (i, matrix, color) => {
    matrix.copy(transforms[i]);
    color.copy(tints[i]);
  });
  parent.add(mesh);
}

const flowerHeadMats = new WeakMap<SceneContext, THREE.MeshToonMaterial>();
function flowerHeadMat(ctx: SceneContext): THREE.MeshToonMaterial {
  let m = flowerHeadMats.get(ctx);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: ctx.gradientMap });
    ctx.ownedMaterials.add(m);
    flowerHeadMats.set(ctx, m);
  }
  return m;
}
const FLOWER_COLORS = [0xff8fab, 0xffd24d, 0xffffff, 0xb48ce8, 0xff7a5e, 0x7ac7ff];

/** Instanced flowers: stems and small coloured heads. */
export function addFlowerPatch(ctx: SceneContext, parent: THREE.Object3D, rng: () => number, count: number): void {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
  const spots: { x: number; z: number; h: number; color: number; s: number }[] = [];
  for (let i = 0; i < count; i++) {
    const [x, z] = edgePos(ctx, rng, 0.34, 0.79);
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
    matrix.copy(composeMatrix(ctx, sp.x, TOP_Y + sp.h / 2, sp.z, 0, 0.014, sp.h, 0.014));
  }, ratios);
  const heads = makeInstanced(GEO.particle, flowerHeadMat(ctx), count, (i, matrix, color) => {
    const sp = spots[i];
    matrix.copy(composeMatrix(ctx, sp.x, TOP_Y + sp.h + 0.03, sp.z, 0, 0.05 * sp.s, 0.042 * sp.s, 0.05 * sp.s));
    color.setHex(sp.color);
  }, ratios);
  parent.add(stems, heads);
}

export function addRock(ctx: SceneContext, parent: THREE.Object3D, x: number, z: number, s: number, rng: () => number, color = 0x9a8a7a): void {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
  add(parent, GEO.rock, mat(color, 0, 0, 1, true), [x, TOP_Y + s * 0.32, z], [s, s * 0.72, s * 0.88], [rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6]);
  if (rng() > 0.45) {
    add(parent, GEO.rock, mat(color, 0, 0, 1, true), [x + s * 0.8, TOP_Y + s * 0.18, z + s * 0.3], [s * 0.55, s * 0.4, s * 0.5], [rng(), rng() * 3, 0], false);
  }
}

export function addMushroom(ctx: SceneContext, parent: THREE.Object3D, x: number, z: number, s: number, rng: () => number, glow = false): void {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
  const capColor = glow ? 0x54e0d2 : rng() > 0.5 ? 0xd95f4b : 0xe8a34b;
  add(parent, GEO.cylinder, mat(0xf2e3c4), [x, TOP_Y + 0.06 * s, z], [0.04 * s, 0.13 * s, 0.04 * s], [0, 0, (rng() - 0.5) * 0.2], false);
  const capMat = glow ? mat(capColor, capColor, 0.85) : mat(capColor);
  add(parent, GEO.sphere, capMat, [x, TOP_Y + 0.14 * s, z], [0.1 * s, 0.07 * s, 0.1 * s], [0, 0, 0], false);
  for (let i = 0; i < 3; i++) {
    const a = rng() * Math.PI * 2;
    add(parent, GEO.sphere, mat(0xffffff), [x + Math.cos(a) * 0.055 * s, TOP_Y + 0.185 * s, z + Math.sin(a) * 0.055 * s], [0.018 * s, 0.012 * s, 0.018 * s], [0, 0, 0], false);
  }
}

export function addBush(ctx: SceneContext, parent: THREE.Object3D, x: number, z: number, s: number, rng: () => number, leafColor = 0x3e8b4f): void {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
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

/** Detailed tree: trunk with branches, toon-sphere canopy, fruit. */
export function addTree(ctx: SceneContext, parent: THREE.Object3D, x: number, z: number, s: number, leafColor: number, rng: () => number): void {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
  const tree = new THREE.Group();
  tree.position.set(x, TOP_Y, z);
  tree.rotation.y = rng() * Math.PI * 2;
  const trunkMat = groundMat('land', 0x9a6a42);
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
  // exposed roots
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
  // fruit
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

export function addPine(ctx: SceneContext, parent: THREE.Object3D, x: number, z: number, s: number, rng: () => number): void {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
  const pine = new THREE.Group();
  pine.position.set(x, TOP_Y, z);
  pine.rotation.y = rng() * Math.PI * 2;
  add(pine, new THREE.CylinderGeometry(0.04 * s, 0.07 * s, 0.42 * s, 8), groundMat('land', 0x8a5f3a), [0, 0.21 * s, 0]);
  const greens = [0x2f6d46, 0x35784c, 0x2a6340, 0x3e8b57];
  for (let i = 0; i < 4; i++) {
    const r = (0.34 - i * 0.07) * s;
    const y = (0.48 + i * 0.24) * s;
    add(pine, GEO.cone, mat(greens[i % greens.length]), [0, y, 0], [r, 0.44 * s, r], [0, rng() * 3, 0]);
  }
  add(pine, GEO.sphere, mat(0xffd24d, 0xffc93c, 0.35), [0, 1.42 * s, 0], [0.035 * s, 0.035 * s, 0.035 * s], [0, 0, 0], false);
  parent.add(pine);
}

export function addPalm(ctx: SceneContext, parent: THREE.Object3D, x: number, z: number, s: number, rng: () => number): void {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
  const palm = new THREE.Group();
  palm.position.set(x, TOP_Y, z);
  palm.rotation.y = rng() * Math.PI * 2;
  const trunkMat = groundMat('land', 0xb08a5e);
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

export function addCactus(ctx: SceneContext, parent: THREE.Object3D, x: number, z: number, s: number, rng: () => number): void {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
  const cactus = new THREE.Group();
  cactus.position.set(x, TOP_Y, z);
  cactus.rotation.y = rng() * Math.PI * 2;
  const skin = mat(0x4f9e6b);
  const skinDark = mat(0x3e8b57);
  add(cactus, GEO.capsule, skin, [0, 0.34 * s, 0], [0.19 * s, 0.4 * s, 0.19 * s]);
  // ribs
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    add(cactus, GEO.cylinder, skinDark, [Math.cos(a) * 0.095 * s, 0.36 * s, Math.sin(a) * 0.095 * s], [0.016 * s, 0.52 * s, 0.016 * s], [0, 0, 0], false);
  }
  add(cactus, GEO.capsule, skin, [0.2 * s, 0.42 * s, 0], [0.11 * s, 0.24 * s, 0.11 * s], [0, 0, -0.45]);
  add(cactus, GEO.capsule, skinDark, [-0.19 * s, 0.32 * s, 0], [0.1 * s, 0.19 * s, 0.1 * s], [0, 0, 0.45]);
  // flower crown
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    add(cactus, GEO.sphere, mat(i % 2 ? 0xff8fab : 0xffd24d, 0xff8fab, 0.2), [Math.cos(a) * 0.07 * s, 0.78 * s, Math.sin(a) * 0.07 * s], [0.045 * s, 0.04 * s, 0.045 * s], [0, 0, 0], false);
  }
  add(cactus, GEO.sphere, mat(0xfff2f7), [0, 0.83 * s, 0], [0.05 * s, 0.045 * s, 0.05 * s], [0, 0, 0], false);
  parent.add(cactus);
}

export function buildLandGroup(ctx: SceneContext, type: LandType, owner: number, col: number, row: number): THREE.Group {
  const decorated = buildDecoratedLand(ctx, type, owner, col, row);
  if (decorated) return decorated;
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials } = ctx;
  const salt = { neutra: 1, fuoco: 2, acqua: 3, natura: 4, deserto: 5 }[type];
  const rng = seededRng(cellSeed(col, row, salt));
  const rockColor = type === 'fuoco' ? 0x6e4a3a : type === 'deserto' ? 0xc9a06b : 0xa88a6e;
  const group = islandBase(ctx, type, owner, rockColor, rng);
  const props = new THREE.Group();
  group.add(props);
  const extra = detail(new THREE.Group());
  group.add(extra);

  if (type === 'neutra') {
    addGrassPatch(ctx, group, rng, 200);
    addFlowerPatch(ctx, group, rng, 34);
    const [tx, tz] = edgePos(ctx, rng, 0.56, 0.68);
    addTree(ctx, props, tx, tz, 0.92, 0x6db85a, rng);
    if (rng() > 0.45) {
      const [t2x, t2z] = edgePos(ctx, rng, 0.58, 0.7);
      addTree(ctx, extra, t2x, t2z, 0.62, 0x8fce62, rng);
    }
    const [bx, bz] = edgePos(ctx, rng, 0.55, 0.72);
    addBush(ctx, extra, bx, bz, 1, rng, 0x5da653);
    for (let i = 0; i < 3; i++) {
      const [x, z] = edgePos(ctx, rng, 0.42, 0.74);
      addMushroom(ctx, extra, x, z, 0.8 + rng() * 0.5, rng);
    }
    const [rx, rz] = edgePos(ctx, rng, 0.5, 0.7);
    addRock(ctx, extra, rx, rz, 0.15, rng);
    // stones of a path
    const pathAngle = rng() * Math.PI * 2;
    for (let i = 0; i < 5; i++) {
      const r = 0.3 + i * 0.13;
      const a = pathAngle + Math.sin(i * 1.4) * 0.22;
      add(
        extra,
        GEO.disc,
        groundMat('sand', 0xf7e8c0),
        [Math.cos(a) * r, TOP_Y + 0.012, Math.sin(a) * r],
        [0.13 - i * 0.012, 0.025, 0.105 - i * 0.01],
        [0, rng() * 3, 0],
        false,
      );
    }
  } else if (type === 'natura') {
    addGrassPatch(ctx, group, rng, 260);
    addFlowerPatch(ctx, group, rng, 46);
    const trees = 3;
    for (let i = 0; i < trees; i++) {
      const a = (i / trees) * Math.PI * 2 + rng() * 0.7;
      const r = 0.56 + rng() * 0.14;
      if (i < 2) addPine(ctx, i === 0 ? props : extra, Math.cos(a) * r, Math.sin(a) * r, 0.9 + rng() * 0.35, rng);
      else addTree(ctx, extra, Math.cos(a) * r, Math.sin(a) * r, 0.95 + rng() * 0.4, 0x3e8b4f, rng);
    }
    for (let i = 0; i < 3; i++) {
      const [x, z] = edgePos(ctx, rng, 0.48, 0.74);
      addBush(ctx, extra, x, z, 0.9 + rng() * 0.4, rng);
    }
    for (let i = 0; i < 5; i++) {
      const [x, z] = edgePos(ctx, rng, 0.4, 0.76);
      addMushroom(ctx, extra, x, z, 0.9 + rng() * 0.7, rng, i < 2);
    }
    const [rx, rz] = edgePos(ctx, rng, 0.52, 0.72);
    addRock(ctx, extra, rx, rz, 0.19, rng, 0x8a9a86);
    // stump with rings
    const [sx, sz] = edgePos(ctx, rng, 0.5, 0.68);
    add(extra, GEO.cylinder, groundMat('land', 0xa87a4e), [sx, TOP_Y + 0.09, sz], [0.15, 0.18, 0.15]);
    add(extra, GEO.disc, mat(0xf2dfba), [sx, TOP_Y + 0.185, sz], [0.13, 0.02, 0.13], [0, 0, 0], false);
  } else if (type === 'fuoco') {
    const [vx, vz] = edgePos(ctx, rng, 0.44, 0.54);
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
    const coneTop = add(volcano, coneGeo, groundMat('basalt', 0xc9a08a), [0, 0.22, 0]);
    coneTop.castShadow = true;
    add(volcano, GEO.torus, mat(0x4c342c, 0, 0, 1, true), [0, 0.45, 0], [0.17, 0.17, 0.17], [Math.PI / 2, 0, 0], false);
    const lavaPool = add(volcano, GEO.disc, lavaMat, [0, 0.455, 0], [0.155, 0.035, 0.155], [0, 0, 0], false);
    lavaPool.raycast = () => undefined;
    // lava streams down the flanks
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
    // glowing cracks in the ground
    for (let i = 0; i < 5; i++) {
      const [x, z] = edgePos(ctx, rng, 0.3, 0.76);
      const crack = new THREE.Mesh(GEO.plane, lavaMat);
      crack.scale.set(0.05 + rng() * 0.04, 0.3 + rng() * 0.3, 1);
      crack.position.set(x, TOP_Y + 0.014, z);
      crack.rotation.set(-Math.PI / 2, 0, rng() * Math.PI);
      crack.raycast = () => undefined;
      extra.add(crack);
    }
    // secondary lava pool
    const [lx, lz] = edgePos(ctx, rng, 0.52, 0.66);
    const pool = add(extra, GEO.disc, lavaMat, [lx, TOP_Y + 0.016, lz], [0.19, 0.03, 0.16], [0, rng() * 3, 0], false);
    pool.raycast = () => undefined;
    // obsidian rocks and ember crystals
    for (let i = 0; i < 6; i++) {
      const [x, z] = edgePos(ctx, rng, 0.38, 0.78);
      add(extra, GEO.rock, mat(0x3e2a24, 0xff5a1a, rng() > 0.55 ? 0.5 : 0.08, 1, true), [x, TOP_Y + 0.05, z], [0.1 + rng() * 0.06, 0.08 + rng() * 0.05, 0.1], [rng(), rng() * 3, rng()], false);
    }
    for (let i = 0; i < 3; i++) {
      const [x, z] = edgePos(ctx, rng, 0.45, 0.72);
      add(extra, GEO.octa, mat(0xffb347, 0xff7a2a, 1.1), [x, TOP_Y + 0.11, z], [0.055, 0.15, 0.055], [(rng() - 0.5) * 0.5, rng() * 3, (rng() - 0.5) * 0.5], false);
    }
    // dead tree
    const [dx, dz] = edgePos(ctx, rng, 0.58, 0.7);
    const dead = new THREE.Group();
    dead.position.set(dx, TOP_Y, dz);
    add(dead, new THREE.CylinderGeometry(0.03, 0.07, 0.55, 7), mat(0x4c3833), [0, 0.27, 0], [1, 1, 1], [0, 0, 0.14]);
    add(dead, GEO.cylinder, mat(0x4c3833), [0.14, 0.52, 0], [0.022, 0.34, 0.022], [0, 0, -0.85], false);
    add(dead, GEO.cylinder, mat(0x4c3833), [-0.12, 0.46, 0.05], [0.02, 0.28, 0.02], [0.4, 0, 0.8], false);
    extra.add(dead);
  } else if (type === 'acqua') {
    addGrassPatch(ctx, group, rng, 130);
    addFlowerPatch(ctx, group, rng, 26);
    const [px, pz] = edgePos(ctx, rng, 0.38, 0.46);
    // sandy shore and pond
    add(props, GEO.disc, groundMat('sand', 0xffffff), [px, TOP_Y + 0.01, pz], [0.44, 0.025, 0.44], [0, 0, 0], false);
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
    // spreading ripples
    for (let i = 0; i < 2; i++) {
      const rippleMat = ownedBasic(0xeaffff, 0.5);
      const ripple = new THREE.Mesh(GEO.torus, rippleMat);
      ripple.rotation.x = Math.PI / 2;
      ripple.position.set(px + (rng() - 0.5) * 0.2, TOP_Y + 0.05, pz + (rng() - 0.5) * 0.2);
      ripple.raycast = () => undefined;
      group.add(ripple);
      rippleFx.push({ mesh: ripple, mat: rippleMat, phase: rng(), baseScale: 0.3, root: group });
    }
    // instanced reeds around the pond and cattails
    addGrassPatch(ctx, group, rng, 80, reedGeo, { x: px, z: pz, rMin: 0.36, rMax: 0.52 });
    for (let i = 0; i < 6; i++) {
      const a = rng() * Math.PI * 2;
      const x = px + Math.cos(a) * (0.4 + rng() * 0.1);
      const z = pz + Math.sin(a) * (0.4 + rng() * 0.1);
      if (Math.hypot(x, z) > 0.82) continue;
      const h = 0.34 + rng() * 0.2;
      add(extra, GEO.cylinder, mat(0x4f9e6b), [x, TOP_Y + h / 2, z], [0.016, h, 0.016], [(rng() - 0.5) * 0.22, 0, (rng() - 0.5) * 0.22], false);
      add(extra, GEO.capsule, mat(0x8a6238), [x, TOP_Y + h + 0.05, z], [0.07, 0.1, 0.07], [0, 0, 0], false);
    }
    // water lilies with flowers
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
    // stylized weeping willow
    const [tx, tz] = edgePos(ctx, rng, 0.6, 0.7);
    const willow = new THREE.Group();
    willow.position.set(tx, TOP_Y, tz);
    add(willow, new THREE.CylinderGeometry(0.04, 0.08, 0.5, 8), groundMat('land', 0x9a6a42), [0, 0.25, 0], [1, 1, 1], [0, 0, 0.1]);
    add(willow, GEO.sphere, mat(0x63c48a), [0, 0.72, 0], [0.34, 0.3, 0.34]);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rng() * 0.4;
      add(willow, GEO.capsule, mat(i % 2 ? 0x4fae7a : 0x7ad8a0), [Math.cos(a) * 0.3, 0.48, Math.sin(a) * 0.3], [0.07, 0.34, 0.07], [(rng() - 0.5) * 0.3, 0, (rng() - 0.5) * 0.3], false);
    }
    props.add(willow);
    const [rx, rz] = edgePos(ctx, rng, 0.55, 0.72);
    addRock(ctx, extra, rx, rz, 0.14, rng, 0x8aa8a0);
  } else {
    // desert
    addGrassPatch(ctx, group, rng, 95, dryGrassGeo);
    // soft dunes
    for (let i = 0; i < 3; i++) {
      const [dx, dz] = edgePos(ctx, rng, 0.28, 0.52);
      add(props, GEO.sphere, groundMat('sand', 0xfff2d0), [dx, TOP_Y - 0.1 - i * 0.02, dz], [0.5 - i * 0.09, 0.2 - i * 0.03, 0.42 - i * 0.07], [0, rng() * 3, 0]);
    }
    const [cx, cz] = edgePos(ctx, rng, 0.54, 0.68);
    addCactus(ctx, props, cx, cz, 1, rng);
    const [oax, oaz] = edgePos(ctx, rng, 0.46, 0.58);
    const oasis = add(props, GEO.disc, mat(0x3db8d8, 0x2e9fc9, 0.4, 0.95), [oax, TOP_Y + 0.02, oaz], [0.24, 0.03, 0.2], [0, rng() * 3, 0], false);
    oasis.raycast = () => undefined;
    addGrassPatch(ctx, group, rng, 36, reedGeo, { x: oax, z: oaz, rMin: 0.2, rMax: 0.32 });
    if (rng() > 0.35) {
      const [plx, plz] = edgePos(ctx, rng, 0.52, 0.64);
      addPalm(ctx, props, plx, plz, 0.95, rng);
    } else {
      const [c2x, c2z] = edgePos(ctx, rng, 0.56, 0.72);
      addCactus(ctx, extra, c2x, c2z, 0.62, rng);
    }
    for (let i = 0; i < 4; i++) {
      const [x, z] = edgePos(ctx, rng, 0.4, 0.78);
      addRock(ctx, extra, x, z, 0.1 + rng() * 0.07, rng, 0xc9a06b);
    }
    // bleached bones
    const [bx, bz] = edgePos(ctx, rng, 0.48, 0.66);
    const bones = new THREE.Group();
    bones.position.set(bx, TOP_Y + 0.03, bz);
    bones.rotation.y = rng() * Math.PI * 2;
    add(bones, GEO.cylinder, mat(0xf7efdc), [0, 0, 0], [0.03, 0.34, 0.03], [Math.PI / 2, 0, 0.5], false);
    add(bones, GEO.sphere, mat(0xf7efdc), [-0.09, 0.02, 0.15], [0.055, 0.045, 0.055], [0, 0, 0], false);
    add(bones, GEO.sphere, mat(0xf7efdc), [0.09, 0.02, -0.15], [0.055, 0.045, 0.055], [0, 0, 0], false);
    add(bones, GEO.torus, mat(0xf2e3c4), [0.16, 0.05, 0.1], [0.11, 0.11, 0.11], [0.4, 0.6, 0], false);
    extra.add(bones);
    // scattered desert flowers
    for (let i = 0; i < 6; i++) {
      const [x, z] = edgePos(ctx, rng, 0.4, 0.78);
      add(extra, GEO.sphere, mat(FLOWER_COLORS[Math.floor(rng() * FLOWER_COLORS.length)]), [x, TOP_Y + 0.05, z], [0.04, 0.035, 0.04], [0, 0, 0], false);
    }
  }
  return group;
}
