import * as THREE from 'three';
import type { SceneContext } from './context';
import { seededRng } from './math';
import type { Quality } from './types';

export interface InstancedRec {
  mesh: THREE.InstancedMesh;
  max: number;
  ratios: Record<Quality, number>;
}
export interface FoamFx { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number; baseScale: number; baseOpacity: number; root: THREE.Object3D }
export interface RippleFx { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number; baseScale: number; root: THREE.Object3D }
export interface PulseFx { mat: THREE.MeshToonMaterial; phase: number; base: number; amp: number; root: THREE.Object3D }

/** Instanced wind-blown grass, quality-scaled instancing and ambient FX registries. */
export function createGrass(ctx: SceneContext) {
  const { scene, gradientMap, ownedMaterials } = ctx;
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
    mesh.count = Math.max(0, Math.round(count * ratios[ctx.currentQuality]));
    instancedRecs.push({ mesh, max: count, ratios });
    return mesh;
  }

  // ----- registered animated ambient effects (foam, lava, ripples) -----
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
  return {
    windUniform, grassGeo, dryGrassGeo, reedGeo, grassMat,
    instancedRecs, inScene, makeInstanced, foamFx, rippleFx, pulseFx, ownedBasic,
  };
}
