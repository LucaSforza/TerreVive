import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { seededRng, cellSeed, clamp, lerp, easeOutCubic } from '../shared/math';
import { HEX_R, TOP_Y, OWNER_COLORS } from '../shared/constants';
import type { LandType } from '../../model/engine';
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
    // Realistic environment: clouds are volumetric in the sky shader; the
    // horizon is open sea. Only birds and butterflies remain as living decor.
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
        // Decor birds must never cast shadows: on the transparent arena
        // floor their silhouettes read as gameplay markers.
        for (const mesh of [bodyMesh, left, right]) {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        }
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
      for (const mesh of [left, right]) {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      }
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
