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
    uShallow: { value: new THREE.Color(0x2fb3b0) },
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
        diffuseColor.rgb = mix(uShallow, uDeep, smoothstep(5.5, 15.0, seaR));`,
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
  scene.add(water);
  return { waterUniforms };
}
