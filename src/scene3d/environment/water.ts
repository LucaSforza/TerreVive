import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { seededRng, cellSeed, clamp, lerp, easeOutCubic } from '../shared/math';
import { HEX_R, TOP_Y, OWNER_COLORS } from '../shared/constants';
import { SUN_VISUAL_POS } from './sky';

export function buildWater(ctx: SceneContext) {
  const { scene } = ctx;
  const waterUniforms = {
    uTime: { value: 0 },
    uDetail: { value: ctx.currentQuality === 'bassa' ? 0 : ctx.currentQuality === 'media' ? 0.6 : 1 },
    uDeep: { value: new THREE.Color(0x14708f) },
    uShallow: { value: new THREE.Color(0x35c4bc) },
    uSky: { value: new THREE.Color(0xbfe8f7) },
    uSunDir: { value: SUN_VISUAL_POS.clone().normalize() },
    uSunColor: { value: new THREE.Color(0xffdf9e) },
    uFogColor: { value: new THREE.Color(0xd9edf0) },
  };
  const waterGeo = new THREE.PlaneGeometry(120, 120, 96, 96);
  const water = new THREE.Mesh(
    waterGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: waterUniforms,
      vertexShader: [
        'uniform float uTime;',
        'varying vec3 vWorld; varying vec3 vNormal;',
        'float waveH(vec2 p, float t){',
        '  return sin(p.x * 0.42 + t * 1.25) * 0.055',
        '       + cos(p.y * 0.5 + t * 0.9) * 0.045',
        '       + sin((p.x + p.y) * 0.23 + t * 0.62) * 0.05; }',
        'void main(){',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  float t = uTime;',
        '  float h = waveH(wp.xz, t);',
        '  float e = 0.55;',
        '  float hx = waveH(wp.xz + vec2(e, 0.0), t) - h;',
        '  float hz = waveH(wp.xz + vec2(0.0, e), t) - h;',
        '  wp.y += h;',
        '  vWorld = wp.xyz;',
        '  vNormal = normalize(vec3(-hx / e * 0.55, 1.0, -hz / e * 0.55));',
        '  gl_Position = projectionMatrix * viewMatrix * wp; }',
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime; uniform float uDetail;',
        'uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky;',
        'uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uFogColor;',
        'varying vec3 vWorld; varying vec3 vNormal;',
        'void main(){',
        '  vec3 viewDir = normalize(cameraPosition - vWorld);',
        '  float fresnel = pow(1.0 - max(dot(viewDir, vNormal), 0.0), 2.2);',
        '  float radial = smoothstep(46.0, 8.0, length(vWorld.xz));',
        '  vec3 col = mix(uDeep, uShallow, radial * 0.75 + 0.18);',
        '  col = mix(col, uSky, 0.16 + fresnel * 0.5);',
        '  float ripple = sin(vWorld.x * 6.3 + uTime * 1.7) * sin(vWorld.z * 5.4 - uTime * 1.35);',
        '  float sparkle = smoothstep(0.965, 0.999, ripple) * (0.03 + uDetail * 0.15);',
        '  col += vec3(1.0, 0.85, 0.5) * sparkle;',
        '  vec3 refl = reflect(-uSunDir, vNormal);',
        '  float spec = pow(max(dot(refl, viewDir), 0.0), 150.0);',
        '  col += uSunColor * spec * 0.8;',
        '  float fleck = sin(vWorld.x * 9.7 + uTime * 0.9) * sin(vWorld.z * 8.6 - uTime * 0.7);',
        '  col += vec3(1.0, 0.92, 0.72) * smoothstep(0.986, 1.0, fleck) * 0.05 * uDetail;',
        '  float dist = length(cameraPosition - vWorld);',
        '  col = mix(col, uFogColor, smoothstep(36.0, 86.0, dist));',
        '  gl_FragColor = vec4(col, 0.96); }',
      ].join('\n'),
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.06;
  water.raycast = () => undefined;
  scene.add(water);
  const deep = new THREE.Mesh(
    new THREE.CircleGeometry(70, 40),
    new THREE.MeshBasicMaterial({ color: 0x1a6a78 }),
  );
  deep.rotation.x = -Math.PI / 2;
  deep.position.y = -0.55;
  deep.raycast = () => undefined;
  scene.add(deep);
  return { waterUniforms };
}
