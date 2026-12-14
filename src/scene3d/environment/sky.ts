import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { seededRng, cellSeed, clamp, lerp, easeOutCubic } from '../shared/math';
import { HEX_R, TOP_Y, OWNER_COLORS } from '../shared/constants';

export const SUN_VISUAL_POS = new THREE.Vector3(34, 17, -58);

export function buildSky(ctx: SceneContext) {
  const { scene, canvasTexture, ownedBasic } = ctx;
  const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x5d8f5a, 1.0);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0ae, 2.35);
  sun.position.set(10, 16, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -11;
  sun.shadow.camera.right = 11;
  sun.shadow.camera.top = 11;
  sun.shadow.camera.bottom = -11;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 46;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0x9fd4ff, 0.45);
  fill.position.set(-12, 9, -10);
  scene.add(fill);

  // ----- sky: blue-to-warm gradient, visible sun with a halo -----
  
  const skyUniforms = {
    top: { value: new THREE.Color(0x2f8fd0) },
    mid: { value: new THREE.Color(0xa8dcf2) },
    horizon: { value: new THREE.Color(0xffe3b0) },
    bottom: { value: new THREE.Color(0x2e7f86) },
    sunDir: { value: SUN_VISUAL_POS.clone().normalize() },
    sunColor: { value: new THREE.Color(0xffd98a) },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(95, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader:
        'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 bottom;',
        'uniform vec3 sunDir; uniform vec3 sunColor; varying vec3 vDir;',
        'void main(){ vec3 dir = normalize(vDir); float h = dir.y;',
        ' vec3 c = h > 0.22 ? mix(mid, top, smoothstep(0.22, 0.75, h))',
        '        : h > 0.0 ? mix(horizon, mid, smoothstep(0.0, 0.22, h))',
        '        : mix(bottom, horizon, smoothstep(-0.5, 0.0, h));',
        ' float s = max(dot(dir, sunDir), 0.0);',
        ' c += sunColor * (pow(s, 220.0) * 0.85 + pow(s, 18.0) * 0.28 + pow(s, 4.0) * 0.10);',
        ' gl_FragColor = vec4(c, 1.0); }',
      ].join('\n'),
    }),
  );
  sky.raycast = () => undefined;
  sky.renderOrder = -10;
  scene.add(sky);

  const sunGroup = new THREE.Group();
  sunGroup.position.copy(SUN_VISUAL_POS);
  sunGroup.lookAt(0, 2, 0);
  const haloTexture = canvasTexture(256, (ctx) => {
    const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
    grad.addColorStop(0, 'rgba(255,244,200,0.95)');
    grad.addColorStop(0.28, 'rgba(255,214,130,0.55)');
    grad.addColorStop(0.62, 'rgba(255,190,110,0.18)');
    grad.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }, 301);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: haloTexture, transparent: true, depthWrite: false, fog: false }),
  );
  halo.scale.set(30, 30, 1);
  halo.raycast = () => undefined;
  sunGroup.add(halo);
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 40),
    new THREE.MeshBasicMaterial({ color: 0xfff0b8, fog: false, toneMapped: false }),
  );
  sunDisc.raycast = () => undefined;
  sunGroup.add(sunDisc);
  const sunCore = new THREE.Mesh(
    new THREE.CircleGeometry(2.55, 40),
    new THREE.MeshBasicMaterial({ color: 0xfffbe8, fog: false, toneMapped: false }),
  );
  sunCore.position.z = 0.05;
  sunCore.raycast = () => undefined;
  sunGroup.add(sunCore);
  scene.add(sunGroup);
  return { sun, skyUniforms, haloTexture };
}
