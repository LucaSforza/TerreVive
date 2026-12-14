import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { TOP_Y, OWNER_COLORS } from '../shared/constants';
import { seededRng, cellSeed } from '../shared/math';
import { islandBase, addGrassPatch, addFlowerPatch } from './land';

export function buildWellGroup(ctx: SceneContext, 
  col: number,
  row: number,
): { group: THREE.Group; crystals: THREE.Group; elixir: THREE.Group; elixirHaloMat: THREE.SpriteMaterial; glow: THREE.PointLight; crystalMat: THREE.MeshToonMaterial } {
  const { mat, GEO, add, detail, groundMat, LAND_GROUND, grassGeo, dryGrassGeo, reedGeo, grassMat, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic, hexRingGeo, gradientMap, ownedMaterials, haloTexture } = ctx;
  const rng = seededRng(cellSeed(col, row, 11));
  const group = islandBase(ctx, 'well', null, 0x8a9a7a, rng);
  addGrassPatch(ctx, group, rng, 90);
  addFlowerPatch(ctx, group, rng, 20);
  add(group, GEO.cylinder, groundMat('rock', 0xb8c0c4), [0, TOP_Y + 0.06, 0], [0.52, 0.15, 0.52]);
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
  // Elixir orb: the well's charge, suspended above the crystal.
  // Visible and pulsing when charged; hidden (dim crystal) when empty.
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
