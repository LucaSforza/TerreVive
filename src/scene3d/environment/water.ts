import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { seededRng } from '../shared/math';

// Realistic calm sea: a PBR surface that reflects the sky environment map
// (clouds included) with Fresnel, two layers of scrolling ripple normals, and
// turquoise shallows inside the arena fading to deep blue-green outside.

/** Tileable ripple normal map from a sum of periodic waves (no texture files). */
function rippleNormalMap(size: number): THREE.DataTexture {
  const rng = seededRng(7177);
  const waves: { kx: number; ky: number; amp: number; phase: number }[] = [];
  for (let i = 0; i < 28; i++) {
    // Integer wave vectors keep the map tileable.
    const freq = 2 + Math.floor(rng() * (i < 8 ? 4 : 14));
    const angle = rng() * Math.PI * 2;
    const kx = Math.round(Math.cos(angle) * freq);
    const ky = Math.round(Math.sin(angle) * freq);
    if (kx === 0 && ky === 0) continue;
    waves.push({ kx, ky, amp: 1 / Math.pow(Math.hypot(kx, ky), 1.25), phase: rng() * Math.PI * 2 });
  }
  const data = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let dx = 0;
      let dy = 0;
      for (const w of waves) {
        // Sharpened crests: derivative of a peaked wave profile.
        const a = tau * (w.kx * u + w.ky * v) + w.phase;
        const d = Math.cos(a) * (1 + 0.6 * Math.sin(a));
        dx += w.amp * w.kx * d;
        dy += w.amp * w.ky * d;
      }
      const n = new THREE.Vector3(-dx * 0.045, -dy * 0.045, 1).normalize();
      const i = (y * size + x) * 4;
      data[i] = Math.round((n.x * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((n.y * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((n.z * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function buildWater(ctx: SceneContext) {
  const { scene } = ctx;
  const waterUniforms = {
    uTime: { value: 0 },
    uDetail: { value: ctx.currentQuality === 'bassa' ? 0 : ctx.currentQuality === 'media' ? 0.6 : 1 },
    uShallow: { value: new THREE.Color(0x22b8bc) },
    uDeep: { value: new THREE.Color(0x0b4656) },
  };
  const normalMap = rippleNormalMap(256);
  ctx.ownedTextures.add(normalMap);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f5262,
    roughness: 0.12,
    metalness: 0,
    normalMap,
    normalScale: new THREE.Vector2(0.22, 0.22),
    envMapIntensity: 1.15,
    specularIntensity: 1,
    ior: 1.333,
    transparent: true,
    depthWrite: false,
  });
  waterMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, waterUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSeaWorld;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvSeaWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSeaWorld;\nuniform float uTime;\nuniform float uDetail;\nuniform vec3 uShallow;\nuniform vec3 uDeep;',
      )
      // Shallows around the islets, deep water further out.
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float seaR = length(vSeaWorld.xz * vec2(1.0, 0.82));
        float deepK = smoothstep(7.0, 16.0, seaR);
        diffuseColor.rgb = mix(uShallow, uDeep, deepK);
        // Clear shallows over the sandy seabed inside the arena.
        diffuseColor.a = mix(0.5, 1.0, deepK);`,
      )
      // Two ripple layers scrolling in different directions and scales.
      .replace(
        '#include <normal_fragment_maps>',
        `vec2 seaUv = vSeaWorld.xz;
        vec3 n1 = texture2D(normalMap, seaUv * 0.085 + vec2(uTime * 0.011, uTime * 0.006)).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(normalMap, seaUv * 0.21 + vec2(-uTime * 0.017, uTime * 0.013)).xyz * 2.0 - 1.0;
        vec3 n3 = texture2D(normalMap, seaUv * 0.019 + vec2(uTime * 0.003, -uTime * 0.004)).xyz * 2.0 - 1.0;
        vec3 mapN = normalize(vec3(n1.xy + n2.xy * (0.4 + 0.6 * uDetail) + n3.xy * 0.7, n1.z * n2.z * n3.z));
        mapN.xy *= normalScale;
        // Calmer far away (less shimmer aliasing at grazing angles).
        mapN.xy *= mix(1.0, 0.45, smoothstep(14.0, 90.0, length(vSeaWorld.xz)));
        normal = normalize(tbn * mapN);`,
      );
  };
  waterMat.customProgramCacheKey = () => 'terre-vive-sea-v1';
  ctx.ownedMaterials.add(waterMat);

  // A large disc: the sea reaches the horizon, where it meets the sky haze.
  const water = new THREE.Mesh(new THREE.CircleGeometry(360, 96), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.06;
  water.receiveShadow = true;
  water.raycast = () => undefined;
  water.renderOrder = -1;
  scene.add(water);

  // Sandy seabed under the arena with animated caustics, seen through the
  // clear shallows (the islets' rock columns stand on it).
  const bedMat = new THREE.MeshStandardMaterial({
    map: ctx.groundTextures.sand,
    color: 0xc9b48e,
    roughness: 1,
    metalness: 0,
  });
  bedMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBed;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvBed = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBed;\nuniform float uTime;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Caustics: interference of a few moving wave fronts, sharpened.
        vec2 q = vBed * 2.5;
        float c = 0.0;
        c += sin(q.x * 1.7 + uTime * 0.9 + sin(q.y * 1.3 + uTime * 0.7));
        c += sin(q.y * 2.1 - uTime * 0.8 + sin(q.x * 1.1 - uTime * 0.5));
        c += sin((q.x + q.y) * 1.3 + uTime * 0.6);
        float caustic = pow(clamp(1.0 - abs(c) * 0.5, 0.0, 1.0), 6.0);
        float fade = 1.0 - smoothstep(8.0, 12.5, length(vBed * vec2(1.0, 0.82)));
        totalEmissiveRadiance += vec3(0.75, 0.95, 0.9) * caustic * 0.28 * fade;`,
      );
  };
  bedMat.customProgramCacheKey = () => 'terre-vive-seabed-v1';
  ctx.ownedMaterials.add(bedMat);
  const bed = new THREE.Mesh(new THREE.CircleGeometry(1, 64), bedMat);
  bed.rotation.x = -Math.PI / 2;
  bed.scale.set(12.5, 15, 1);
  bed.position.y = -0.62;
  bed.receiveShadow = true;
  bed.raycast = () => undefined;
  scene.add(bed);
  return { waterUniforms };
}
