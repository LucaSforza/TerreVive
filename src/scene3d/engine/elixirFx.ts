import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { clamp, easeInOut } from '../shared/math';
import { ELIXIR_COLOR } from '../models/well';

// Elixir harvest effect: a ribbon of glowing liquid arcs out of the dome and
// pours into the collecting creature, which flashes as it absorbs it; then a
// drop is handed to the HUD (screen coordinates) to fly into the gauge.

const ribbonVertex = /* glsl */ `
varying float vU;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
  vU = uv.x;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const ribbonFragment = /* glsl */ `
uniform float uHead;
uniform float uTail;
uniform float uTime;
uniform vec3 uColor;
varying float vU;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
  if (vU > uHead || vU < uTail) discard;
  float along = (vU - uTail) / max(0.001, uHead - uTail);
  float fres = pow(1.0 - abs(dot(normalize(vNormalW), normalize(cameraPosition - vPosW))), 1.6);
  float flow = 0.75 + 0.25 * sin(vU * 46.0 - uTime * 22.0);
  float headGlow = smoothstep(0.75, 1.0, along);
  vec3 deep = uColor * vec3(0.3, 0.6, 0.65);
  vec3 col = mix(deep, uColor, 0.55 + 0.45 * flow) * 0.95 + vec3(0.5, 0.95, 0.95) * (fres * 0.35 + headGlow * 0.5);
  float alpha = smoothstep(0.0, 0.18, along) * (0.75 + 0.2 * fres);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createElixirFx(ctx: SceneContext) {
  const { fxLayer, addTween, spawnParticles, spawnFloatText, camera, canvas } = ctx;

  /** Screen (CSS px) position of a world point, for the HUD drop. */
  function toScreen(p: THREE.Vector3): { x: number; y: number } {
    const v = p.clone().project(camera);
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  /**
   * Plays the harvest from a well spout to a creature. `owner` is the player
   * who collects; `onDone` runs when the elixir has been absorbed.
   */
  function playHarvest(from: THREE.Vector3, to: THREE.Vector3, owner: number, tag: string): void {
    const mid = from.clone().lerp(to, 0.5);
    mid.y = Math.max(from.y, to.y) + 0.9 + from.distanceTo(to) * 0.18;
    const curve = new THREE.QuadraticBezierCurve3(from.clone(), mid, to.clone());
    const geo = new THREE.TubeGeometry(curve, 56, 0.085, 10, false);
    const uniforms = {
      uHead: { value: 0 },
      uTail: { value: 0 },
      uTime: { value: 0 },
      uColor: { value: ELIXIR_COLOR.clone() },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: ribbonVertex,
      fragmentShader: ribbonFragment,
      transparent: true,
      depthWrite: false,
    });
    const ribbon = new THREE.Mesh(geo, mat);
    ribbon.raycast = () => undefined;
    ribbon.frustumCulled = false;
    fxLayer.add(ribbon);
    const dropPoint = new THREE.Vector3();
    let sparkle = 0;
    // The ribbon head travels to the creature, then the tail follows it in.
    addTween(
      `elixir-stream-${tag}`,
      1.25,
      (k) => {
        uniforms.uTime.value = k * 1.25;
        uniforms.uHead.value = clamp(easeInOut(clamp(k / 0.6, 0, 1)) * 1.02, 0, 1.02);
        uniforms.uTail.value = clamp(easeInOut(clamp((k - 0.38) / 0.62, 0, 1)) * 1.02, 0, 1.02);
        const head = clamp(uniforms.uHead.value, 0, 1);
        curve.getPoint(head, dropPoint);
        sparkle += 1;
        if (sparkle % 3 === 0 && k < 0.75) {
          spawnParticles(dropPoint.clone(), 0x9ff5f0, 1, 0.12, 0.18, 0.03, 0.45, 0.4);
        }
      },
      () => {
        fxLayer.remove(ribbon);
        geo.dispose();
        mat.dispose();
      },
    );
    // Absorption at the creature, timed with the head's arrival.
    addTween(
      `elixir-absorb-${tag}`,
      0.55,
      () => undefined,
      () => {
        spawnParticles(to.clone(), 0x9ff5f0, 16, 0.5, 0.9, 0.05, 0.7, 0.3);
        spawnParticles(to.clone(), 0xffffff, 6, 0.3, 0.6, 0.035, 0.5, 0.2);
        spawnFloatText(to.clone().setY(to.y + 0.7), '+1', '#8ff0ec', 1.2);
        absorbRing(to);
        ctx.events.onElixir?.({ ...toScreen(to), owner });
      },
      0.72,
    );
  }

  /** Expanding cyan ring around the absorbing creature. */
  function absorbRing(at: THREE.Vector3): void {
    const ringMat = new THREE.MeshBasicMaterial({
      color: ELIXIR_COLOR,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 40), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(at).setY(at.y - 0.5);
    ring.raycast = () => undefined;
    fxLayer.add(ring);
    addTween(
      `elixir-ring-${at.x.toFixed(2)}-${at.z.toFixed(2)}`,
      0.6,
      (k) => {
        ring.scale.setScalar(1 + k * 1.6);
        ringMat.opacity = 0.9 * (1 - k);
      },
      () => {
        fxLayer.remove(ring);
        ring.geometry.dispose();
        ringMat.dispose();
      },
    );
  }

  return { playHarvest };
}
