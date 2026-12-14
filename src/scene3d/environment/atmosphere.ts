import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import type { Quality } from '../shared/types';
import { createCloudNoiseTexture } from './cloudNoise';

// Realistic sky: Preetham single-scattering atmosphere (same model as three's
// Sky addon) with raymarched volumetric cumulus clouds lit by the sun, a
// golden-hour sun light with soft shadows, and an environment map rendered
// from the sky so water and PBR materials reflect the real sky and clouds.

/**
 * Late-afternoon sun, ~24° above the horizon, from the side (+x): both
 * players' views get the same raking light, never a backlit board.
 */
export const SUN_DIR = new THREE.Vector3(0.86, 0.44, 0.24).normalize();

const CLOUD_STEPS: Record<Quality, number> = { bassa: 12, media: 28, alta: 56 };
const LIGHT_STEPS: Record<Quality, number> = { bassa: 1, media: 3, alta: 5 };

const vertexShader = /* glsl */ `
uniform vec3 uSunDir;
uniform float uRayleigh;
uniform float uTurbidity;
uniform float uMieCoefficient;
varying vec3 vWorldPosition;
varying vec3 vBetaR;
varying vec3 vBetaM;
varying float vSunE;
varying vec3 vSunFex;
const float e = 2.718281828459045;
const vec3 totalRayleigh = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
const vec3 MieConst = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);
const float cutoffAngle = 1.6110731556870734;
const float steepness = 1.5;
const float EE = 1000.0;
const float pi = 3.141592653589793;
float sunIntensity(float zenithAngleCos) {
  zenithAngleCos = clamp(zenithAngleCos, -1.0, 1.0);
  return EE * max(0.0, 1.0 - pow(e, -((cutoffAngle - acos(zenithAngleCos)) / steepness)));
}
void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPosition.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
  gl_Position.z = gl_Position.w;
  vSunE = sunIntensity(uSunDir.y);
  vBetaR = totalRayleigh * uRayleigh;
  vBetaM = 0.434 * (0.2 * uTurbidity * 10E-18) * MieConst * uMieCoefficient;
  // Transmittance of the atmosphere along the sun direction (colours the sunlight).
  float za = acos(max(0.0, uSunDir.y));
  float inv = 1.0 / (cos(za) + 0.15 * pow(93.885 - za * 180.0 / pi, -1.253));
  vSunFex = exp(-(vBetaR * 8.4E3 * inv + vBetaM * 1.25E3 * inv));
}`;

const fragmentShader = /* glsl */ `
precision highp sampler3D;
uniform vec3 uSunDir;
uniform float uMieDirectionalG;
uniform float uTime;
uniform sampler3D uNoise;
uniform int uSteps;
uniform int uLightSteps;
uniform float uCoverage;
uniform float uCloudDensity;
uniform float uFrame;
uniform float uSkyGain;
uniform float uSkyPow;
varying vec3 vWorldPosition;
varying vec3 vBetaR;
varying vec3 vBetaM;
varying float vSunE;
varying vec3 vSunFex;

const float pi = 3.141592653589793;
const float sunAngularDiameterCos = 0.99995;
uniform float uCloudBottom; // km
uniform float uCloudTop;    // km
uniform float uCloudScale;  // 1 / km of the base shape
uniform float uCloudSun;
uniform float uCloudAmbient;
#define CLOUD_BOTTOM uCloudBottom
#define CLOUD_TOP uCloudTop

float rayleighPhase(float c) { return 0.05968310365946075 * (1.0 + c * c); }
float hgPhase(float c, float g) {
  float g2 = g * g;
  return 0.07957747154594767 * (1.0 - g2) / pow(1.0 - 2.0 * g * c + g2, 1.5);
}

// Preetham sky radiance (linear, before the final gamma-like curve).
vec3 skyRadiance(vec3 dir, out vec3 fex, out vec3 lin) {
  float zenithAngle = acos(max(0.0, dir.y));
  float inv = 1.0 / (cos(zenithAngle) + 0.15 * pow(93.885 - zenithAngle * 180.0 / pi, -1.253));
  fex = exp(-(vBetaR * 8.4E3 * inv + vBetaM * 1.25E3 * inv));
  float cosTheta = dot(dir, uSunDir);
  vec3 betaRTheta = vBetaR * rayleighPhase(cosTheta * 0.5 + 0.5);
  vec3 betaMTheta = vBetaM * hgPhase(cosTheta, uMieDirectionalG);
  vec3 ratio = (betaRTheta + betaMTheta) / (vBetaR + vBetaM);
  lin = pow(vSunE * ratio * (1.0 - fex), vec3(1.5));
  lin *= mix(vec3(1.0), pow(vSunE * ratio * fex, vec3(0.5)), clamp(pow(1.0 - uSunDir.y, 5.0), 0.0, 1.0));
  vec3 l0 = vec3(0.1) * fex;
  float sundisc = smoothstep(sunAngularDiameterCos, sunAngularDiameterCos + 0.00002, cosTheta);
  vec3 sun = 19000.0 * sundisc * fex;
  return (lin + l0) * 0.04 + sun * 0.04 + vec3(0.0, 0.0003, 0.00075);
}

float remap(float v, float a, float b, float c, float d) { return c + (v - a) / (b - a) * (d - c); }

// Cloud density at p (km; y = altitude).
float cloudDensity(vec3 p, bool cheap) {
  float h = (p.y - CLOUD_BOTTOM) / (CLOUD_TOP - CLOUD_BOTTOM);
  if (h < 0.0 || h > 1.0) return 0.0;
  vec3 wind = vec3(uTime * 0.018, 0.0, uTime * 0.007);
  // Weather map: where the cloud banks are, and how tall they grow.
  vec2 wm = texture(uNoise, vec3((p.xz + wind.xz * 0.4) * uCloudScale * 0.18, 0.31)).rg;
  float coverage = clamp(uCoverage + (wm.r - 0.45) * 0.9, 0.0, 1.0);
  float topH = 0.45 + wm.g * 0.55;
  // Cumulus profile: flat-ish base, rounded tops.
  float profile = smoothstep(0.0, 0.08, h) * smoothstep(topH, topH * 0.55, h);
  float shape = texture(uNoise, (p + wind) * uCloudScale).r;
  float base = remap(shape * profile, 1.0 - coverage, 1.0, 0.0, 1.0);
  if (base <= 0.0) return 0.0;
  base *= coverage;
  if (cheap) return clamp(base, 0.0, 1.0);
  // Erode the edges with high-frequency Worley: wispy bottoms, billowy tops.
  float detail = texture(uNoise, (p + wind * 1.6) * uCloudScale * 5.0).g;
  float erode = mix(detail, 1.0 - detail, clamp(h * 3.0, 0.0, 1.0)) * 0.38;
  return clamp(remap(base, erode, 1.0, 0.0, 1.0), 0.0, 1.0);
}

// Interleaved gradient noise: per-pixel jitter of the march start.
float ign(vec2 px) { return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715)))); }

void main() {
  vec3 dir = normalize(vWorldPosition - cameraPosition);
  vec3 fex; vec3 lin;
  vec3 col = skyRadiance(dir, fex, lin);

  if (dir.y > 0.012 && uSteps > 0) {
    float t0 = CLOUD_BOTTOM / dir.y;
    float t1 = CLOUD_TOP / dir.y;
    if (t0 < 90.0) {
      t1 = min(t1, t0 + 14.0);
      float dt = (t1 - t0) / float(uSteps);
      float jitter = ign(gl_FragCoord.xy + uFrame * 5.588238);
      float cosTheta = dot(dir, uSunDir);
      // Dual-lobe phase: strong silver lining toward the sun, soft back-scatter.
      float phase = mix(hgPhase(cosTheta, 0.62), hgPhase(cosTheta, -0.25), 0.3);
      vec3 sunLight = vSunE * vSunFex * 0.04 * 0.6;
      vec3 zenFex; vec3 zenLin;
      vec3 ambient = skyRadiance(vec3(0.0, 1.0, 0.0), zenFex, zenLin) * uCloudAmbient + sunLight * 0.04;
      float sigma = 9.0 * uCloudDensity;
      float trans = 1.0;
      vec3 scat = vec3(0.0);
      float tFirst = -1.0;
      for (int i = 0; i < 96; i++) {
        if (i >= uSteps || trans < 0.02) break;
        float t = t0 + (float(i) + jitter) * dt;
        vec3 p = dir * t;
        float d = cloudDensity(p, false);
        if (d > 0.002) {
          if (tFirst < 0.0) tFirst = t;
          // Light march toward the sun.
          float od = 0.0;
          float ls = 0.12;
          vec3 lp = p;
          for (int j = 0; j < 6; j++) {
            if (j >= uLightSteps) break;
            lp += uSunDir * ls;
            od += cloudDensity(lp, true) * ls;
            ls *= 1.8;
          }
          float beer = exp(-od * sigma);
          float powder = 1.0 - exp(-d * sigma * 2.0 * dt);
          float h = (p.y - CLOUD_BOTTOM) / (CLOUD_TOP - CLOUD_BOTTOM);
          vec3 light = sunLight * phase * beer * mix(1.0, powder * 2.0, 0.35) * uCloudSun
                     + ambient * mix(0.55, 1.0, h);
          float s = d * sigma;
          float stepT = exp(-s * dt);
          scat += trans * light * (1.0 - stepT);
          trans *= stepT;
        }
      }
      if (tFirst > 0.0) {
        // Aerial perspective: far clouds dissolve into the horizon haze.
        float haze = exp(-tFirst * 0.028);
        vec3 cloudCol = scat + col * trans;
        float fade = smoothstep(0.012, 0.09, dir.y);
        col = mix(col, mix(col, cloudCol, haze), fade);
      }
    }
  }
  // Below the horizon: the haze colour, so the sea's far edge blends in.
  if (dir.y < 0.0) {
    vec3 hf; vec3 hl;
    col = skyRadiance(normalize(vec3(dir.x, 0.001, dir.z)), hf, hl);
  }
  // Warm, bright late-afternoon haze toward the horizon (stronger on the sun side).
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float sunSide = 0.5 + 0.5 * dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z)));
  vec3 haze = vec3(1.0, 0.9, 0.76) * lum * (1.15 + 0.35 * sunSide);
  col = mix(col, haze, pow(1.0 - clamp(dir.y, 0.0, 1.0), 9.0) * 0.75);
  col = pow(max(col, 0.0), vec3(uSkyPow)) * uSkyGain;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function buildAtmosphere(ctx: SceneContext) {
  const { scene, renderer } = ctx;

  // ----- lights -----
  // Soft hemisphere fill for the toon-shaded characters (PBR materials get the
  // sky through scene.environment instead).
  const hemi = new THREE.HemisphereLight(0xc4dcff, 0x7a6448, 0.65);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd9a8, 3.1);
  sun.position.copy(SUN_DIR).multiplyScalar(30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  // The shadow frustum covers the board and the inner stands.
  sun.shadow.camera.left = -17;
  sun.shadow.camera.right = 17;
  sun.shadow.camera.top = 17;
  sun.shadow.camera.bottom = -17;
  sun.shadow.camera.near = 6;
  sun.shadow.camera.far = 70;
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  scene.add(sun);
  scene.add(sun.target);

  // ----- sky dome -----
  const noise = createCloudNoiseTexture();
  ctx.ownedTextures.add(noise);
  const skyUniforms = {
    uSunDir: { value: SUN_DIR.clone() },
    uRayleigh: { value: 2.2 },
    uTurbidity: { value: 2.0 },
    uMieCoefficient: { value: 0.004 },
    uMieDirectionalG: { value: 0.82 },
    uTime: { value: 0 },
    uNoise: { value: noise },
    uSteps: { value: CLOUD_STEPS[ctx.currentQuality] },
    uLightSteps: { value: LIGHT_STEPS[ctx.currentQuality] },
    uCoverage: { value: 0.34 },
    uCloudDensity: { value: 1.0 },
    uFrame: { value: 0 },
    uSkyGain: { value: 0.18 },
    uSkyPow: { value: 1.0 },
    uCloudBottom: { value: 0.7 },
    uCloudTop: { value: 1.9 },
    uCloudScale: { value: 0.16 },
    uCloudSun: { value: 80 },
    uCloudAmbient: { value: 1.0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    name: 'TerreViveSky',
    uniforms: skyUniforms,
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    // The sky does its own exposure: ACES would wash the blue out.
    toneMapped: false,
  });
  ctx.ownedMaterials.add(skyMat);
  const skyGeo = new THREE.SphereGeometry(180, 48, 24);
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.raycast = () => undefined;
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  // Warm late-afternoon haze over the sea.
  scene.fog = new THREE.Fog(0xc9d3d6, 40, 165);

  // ----- environment map from the sky -----
  // A low-res cube render of the sky alone, prefiltered for PBR reflections.
  // Refreshed every few seconds so the clouds in reflections drift too.
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(skyGeo, skyMat);
  envSky.frustumCulled = false;
  envScene.add(envSky);
  const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.5, 400, cubeRT);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT: THREE.WebGLRenderTarget | null = null;
  function refreshEnvironment(): void {
    if (ctx.disposed) return;
    const prevSteps = skyUniforms.uSteps.value;
    skyUniforms.uSteps.value = Math.min(prevSteps, 24);
    const toneMapping = renderer.toneMapping;
    // Render the cube in linear HDR: tone mapping happens once, on screen.
    renderer.toneMapping = THREE.NoToneMapping;
    cubeCam.update(renderer, envScene);
    renderer.toneMapping = toneMapping;
    skyUniforms.uSteps.value = prevSteps;
    const next = pmrem.fromCubemap(cubeRT.texture);
    scene.environment = next.texture;
    envRT?.dispose();
    envRT = next;
  }
  scene.environmentIntensity = 0.9;

  let envTimer = 0;
  function updateAtmosphere(dt: number, time: number): void {
    skyUniforms.uTime.value = time;
    skyUniforms.uFrame.value = (skyUniforms.uFrame.value + 1) % 64;
    envTimer -= dt;
    if (envTimer <= 0) {
      envTimer = ctx.currentQuality === 'alta' ? 6 : ctx.currentQuality === 'media' ? 14 : 1e9;
      refreshEnvironment();
    }
  }
  function setAtmosphereQuality(q: Quality): void {
    skyUniforms.uSteps.value = CLOUD_STEPS[q];
    skyUniforms.uLightSteps.value = LIGHT_STEPS[q];
    envTimer = 0;
  }
  function disposeAtmosphere(): void {
    envRT?.dispose();
    cubeRT.dispose();
    pmrem.dispose();
  }

  // Kept for the elixir halo sprites and other glows (soft radial gradient).
  const haloTexture = ctx.canvasTexture(256, (c) => {
    const grad = c.createRadialGradient(128, 128, 8, 128, 128, 128);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.3, 'rgba(255,255,255,0.5)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.15)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, 256, 256);
  }, 301);

  return { sun, hemi, skyUniforms, haloTexture, updateAtmosphere, setAtmosphereQuality, disposeAtmosphere };
}
