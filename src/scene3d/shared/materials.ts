import * as THREE from 'three';
import type { SceneContext } from './context';
import type { V3 } from './types';

/** Shared toon materials, geometries and mesh helpers for one scene. */
export function createMaterials(ctx: SceneContext) {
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
      void flat; // MeshToonMaterial has no flatShading: rocks use non-indexed geometry
      matCache.set(key, m);
    }
    return m;
  }

  // non-indexed geometry with per-face normals: faceted rocky look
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

  // Dark outline of the figures: shared material (BackSide shell).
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
      const a = (i * Math.PI) / 3; // vertex towards +z, like a 6-sided CylinderGeometry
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

  /** Marks a subtree as detail: hidden at low quality. */
  function detail<T extends THREE.Object3D>(obj: T): T {
    obj.userData.detail = true;
    obj.visible = ctx.currentQuality !== 'bassa';
    return obj;
  }

  /** Marks a subtree as extra: visible only at high quality. */
  function highOnly<T extends THREE.Object3D>(obj: T): T {
    obj.userData.highOnly = true;
    obj.visible = ctx.currentQuality === 'alta';
    return obj;
  }
  return { gradientMap, matCache, mat, GEO, outlineMat, hexDiscGeo, hexRingGeo, hexLineGeo, add, detail, highOnly };
}
