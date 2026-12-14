import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { TOP_Y } from '../shared/constants';
import { seededRng, cellSeed, clamp, easeInOut, easeOutCubic } from '../shared/math';
import { sceneAssets } from '../shared/assets';
import { islandBase } from './land';

// Elixir well: a bronze-and-glass dome on a stone plinth, filled with
// glowing elixir. The liquid level shows the charge: full when charged,
// a thin layer when empty. Harvest drains it, the turn start refills it.

export const ELIXIR_COLOR = new THREE.Color(0x5fe3e0);
const FULL = 1;
const EMPTY = 0.07;

export interface WellVisual {
  group: THREE.Group;
  /** World position of the top of the dome (where the elixir stream leaves). */
  spout: THREE.Vector3;
  /** Instantly shows the charge (no animation). */
  setCharged(charged: boolean): void;
  /** Animates the level down (harvest), duration in seconds. */
  drain(duration: number): void;
  /** Animates the level up (recharge). */
  refill(duration: number): void;
  /** Per-frame animation (swirl, glow pulse, level easing). */
  tick(t: number, dt: number, animate: boolean): void;
}

const liquidVertex = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vPosW;
varying vec3 vLocal;
void main() {
  vLocal = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const liquidFragment = /* glsl */ `
uniform float uTime;
uniform float uGlow;
uniform vec3 uColor;
varying vec3 vNormalW;
varying vec3 vPosW;
varying vec3 vLocal;
void main() {
  vec3 v = normalize(cameraPosition - vPosW);
  float fres = pow(1.0 - abs(dot(normalize(vNormalW), v)), 2.0);
  // Slow swirling currents inside the liquid.
  float a = atan(vLocal.z, vLocal.x);
  float swirl = sin(a * 3.0 + vLocal.y * 14.0 - uTime * 1.7 + sin(vLocal.y * 9.0 + uTime) * 1.2);
  float bubbles = smoothstep(0.92, 1.0, sin(vLocal.y * 60.0 - uTime * 6.0 + a * 7.0));
  // Deep teal core, brighter cyan toward the rim, gentle currents.
  vec3 deep = uColor * vec3(0.25, 0.55, 0.6);
  vec3 col = mix(deep, uColor, 0.45 + 0.25 * swirl + 0.3 * fres) * (0.35 + 0.75 * uGlow);
  col += vec3(0.55, 0.95, 0.95) * (fres * fres * 0.45 * uGlow + bubbles * 0.25 * uGlow);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function buildWell(ctx: SceneContext, col: number, row: number): WellVisual {
  const rng = seededRng(cellSeed(col, row, 11));
  const group = islandBase(ctx, 'well', null, 0x8a8478, rng);
  const dome = new THREE.Group();
  dome.position.y = TOP_Y;
  group.add(dome);

  const uniforms = {
    uTime: { value: 0 },
    uGlow: { value: 1 },
    uColor: { value: ELIXIR_COLOR.clone() },
  };
  const liquidMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: liquidVertex,
    fragmentShader: liquidFragment,
  });
  liquidMat.userData.disposeWithGroup = true;
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe8f6f4,
    roughness: 0.04,
    metalness: 0,
    transparent: true,
    opacity: 0.07,
    envMapIntensity: 1.0,
    specularIntensity: 1,
    clearcoat: 0.6,
    clearcoatRoughness: 0.03,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  glassMat.userData.disposeWithGroup = true;

  let liquid: THREE.Mesh;
  let domeTop = 1.3;
  const model = sceneAssets.well?.clone(true);
  if (model) {
    let found: THREE.Mesh | null = null;
    model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.name === 'Elixir') {
        mesh.material = liquidMat;
        mesh.castShadow = false;
        found = mesh;
      } else if (mesh.name === 'Well_Glass') {
        mesh.material = glassMat;
        mesh.castShadow = false;
        mesh.renderOrder = 2;
      }
    });
    dome.add(model);
    const box = new THREE.Box3().setFromObject(model);
    domeTop = box.max.y;
    liquid = found ?? new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), liquidMat);
    if (!found) dome.add(liquid);
  } else {
    // Procedural fallback while the model loads (or if it is missing).
    const stone = new THREE.MeshStandardMaterial({ color: 0xbfae8f, roughness: 0.85 });
    const bronze = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.35, metalness: 1 });
    stone.userData.disposeWithGroup = true;
    bronze.userData.disposeWithGroup = true;
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.22, 8), stone);
    plinth.position.y = 0.11;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.035, 8, 32), bronze);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.24;
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glassMat);
    glass.scale.y = 1.7;
    glass.position.y = 0.24;
    const liquidGeo = new THREE.SphereGeometry(0.39, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    liquid = new THREE.Mesh(liquidGeo, liquidMat);
    liquid.scale.y = 1.55;
    liquid.position.y = 0.245;
    for (const m of [plinth, ring, glass, liquid]) {
      m.castShadow = m !== glass && m !== liquid;
      m.receiveShadow = true;
      dome.add(m);
    }
    domeTop = 0.24 + 0.42 * 1.7;
  }
  liquid.raycast = () => undefined;
  const baseScaleY = liquid.scale.y;

  // Soft cyan glow on the islet around the dome.
  const glow = new THREE.PointLight(ELIXIR_COLOR, 3, 3.2, 1.8);
  glow.position.y = TOP_Y + 0.7;
  glow.userData.detail = true;
  group.add(glow);

  let level = FULL;
  let from = FULL;
  let to = FULL;
  let elapsed = 0;
  let duration = 0;
  const phase = rng() * Math.PI * 2;
  const spout = new THREE.Vector3(0, TOP_Y + domeTop, 0);

  function apply(): void {
    liquid.scale.y = baseScaleY * Math.max(0.02, level);
    const charge = clamp((level - EMPTY) / (FULL - EMPTY), 0, 1);
    uniforms.uGlow.value = 0.2 + charge * 0.8;
    glow.intensity = 0.4 + charge * 3;
  }
  apply();

  return {
    group,
    spout,
    setCharged(charged) {
      level = from = to = charged ? FULL : EMPTY;
      duration = 0;
      apply();
    },
    drain(d) {
      from = level;
      to = EMPTY;
      elapsed = 0;
      duration = d;
    },
    refill(d) {
      from = level;
      to = FULL;
      elapsed = 0;
      duration = d;
    },
    tick(t, dt, animate) {
      uniforms.uTime.value = animate ? t + phase : 0;
      if (duration > 0) {
        elapsed += dt;
        const k = clamp(elapsed / duration, 0, 1);
        level = from + (to - from) * (to < from ? easeInOut(k) : easeOutCubic(k));
        if (k >= 1) duration = 0;
      }
      apply();
      // World spout follows the group (islets bob slightly).
      spout.set(0, TOP_Y + domeTop, 0);
      group.localToWorld(spout);
    },
  };
}
