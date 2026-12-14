import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { seededRng, cellSeed, clamp, lerp, easeOutCubic } from '../shared/math';
import { HEX_R, TOP_Y, OWNER_COLORS } from '../shared/constants';
import type { LandType } from '../../engine';
import { islandBase, edgePos, addTree } from '../models/land';



export interface Bird { group: THREE.Group; left: THREE.Mesh; right: THREE.Mesh; phase: number }
export interface Flock { group: THREE.Group; birds: Bird[]; angle: number; radius: number; height: number; speed: number; center: THREE.Vector3 }
export interface Butterfly { group: THREE.Group; left: THREE.Mesh; right: THREE.Mesh; phase: number; radius: number; height: number; speed: number }

export function buildDecor(ctx: SceneContext) {
  const { scene, mat, GEO, add, detail, highOnly, ownedMaterials, ownedBasic } = ctx;
  const decor = new THREE.Group();
  scene.add(decor);
  const clouds: THREE.Group[] = [];
  const flocks: Flock[] = [];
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

    // distant snowy mountains, veiled by haze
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

    // distant islands with trees (some floating, with a waterfall)
    const isleKinds: LandType[] = ['natura', 'neutra', 'deserto', 'natura', 'acqua', 'neutra', 'natura', 'deserto'];
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + rng() * 0.55;
      const radius = 23 + rng() * 11;
      const floating = i % 3 === 2;
      const isle = islandBase(ctx, isleKinds[i], null, 0x8a6f5c, rng, { foam: !floating });
      const s = 1.5 + rng() * 1.7;
      isle.scale.setScalar(s);
      const baseY = floating ? 1.6 + rng() * 1.8 : 0;
      isle.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
      isle.rotation.y = rng() * Math.PI * 2;
      const trees = 1 + Math.floor(rng() * 3);
      for (let j = 0; j < trees; j++) {
        const [tx, tz] = edgePos(ctx, rng, 0.18, 0.58);
        addTree(ctx, isle, tx, tz, 0.95 + rng() * 0.5, j % 2 ? 0x3e8b4f : 0x5da653, rng);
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

    // flocks of distant birds: flapping V-shaped wings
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

    // butterflies around the board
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
  return { decor, clouds, flocks, butterflies, distantIsles };
}
