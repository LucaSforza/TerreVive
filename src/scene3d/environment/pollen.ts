import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { seededRng, cellSeed, clamp, lerp, easeOutCubic } from '../shared/math';
import { HEX_R, TOP_Y, OWNER_COLORS } from '../shared/constants';

export function buildPollen(ctx: SceneContext) {
  const { scene, canvasTexture } = ctx;
  const pollenUniforms = { uTime: { value: 0 } };
  const pollenCount = 90;
  const pollenGeo = new THREE.BufferGeometry();
  {
    const rng = seededRng(909);
    const positions = new Float32Array(pollenCount * 3);
    const seeds = new Float32Array(pollenCount);
    for (let i = 0; i < pollenCount; i++) {
      positions[i * 3] = (rng() - 0.5) * 24;
      positions[i * 3 + 1] = 0.5 + rng() * 2.6;
      positions[i * 3 + 2] = (rng() - 0.5) * 20;
      seeds[i] = rng() * Math.PI * 2;
    }
    pollenGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pollenGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  }
  const pollen = new THREE.Points(
    pollenGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: pollenUniforms,
      vertexShader: [
        'uniform float uTime; attribute float aSeed; varying float vTwinkle;',
        'void main(){ vec3 p = position;',
        ' p.x += sin(uTime * 0.35 + aSeed * 3.1) * 0.55;',
        ' p.y += sin(uTime * 0.5 + aSeed * 5.3) * 0.32;',
        ' p.z += cos(uTime * 0.28 + aSeed * 2.2) * 0.55;',
        ' vTwinkle = 0.55 + 0.45 * sin(uTime * 1.6 + aSeed * 9.0);',
        ' vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        ' gl_PointSize = (1.1 + fract(aSeed) * 1.3) * (120.0 / max(1.0, -mv.z)) * 0.045;',
        ' gl_Position = projectionMatrix * mv; }',
      ].join('\n'),
      fragmentShader: [
        'varying float vTwinkle;',
        'void main(){ vec2 uv = gl_PointCoord - 0.5;',
        ' float d = length(uv);',
        ' float alpha = smoothstep(0.5, 0.08, d) * 0.2 * vTwinkle;',
        ' gl_FragColor = vec4(1.0, 0.93, 0.66, alpha); }',
      ].join('\n'),
    }),
  );
  pollen.raycast = () => undefined;
  pollen.frustumCulled = false;
  pollenGeo.setDrawRange(0, ctx.currentQuality === 'bassa' ? 0 : ctx.currentQuality === 'media' ? 36 : pollenCount);
  scene.add(pollen);
  return { pollenUniforms, pollenGeo, pollen, pollenCount };
}
