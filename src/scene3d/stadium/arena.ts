import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { OWNER_COLORS } from '../shared/constants';
import { seededRng } from '../shared/math';
import { sceneAssets } from '../shared/assets';
import { buildStadium } from './stadium';

// Realistic amphitheatre from the Blender model (docs/ENVIRONMENT_ART.md):
// travertine stands, a seated crowd (one instanced mesh, cheering in the
// vertex shader), bronze braziers with shader flames on the podium, and the
// players' banners over the two gates. Falls back to the procedural stadium
// while the model is missing.

const CROWD_DENSITY = { bassa: 0.35, media: 0.65, alta: 1 } as const;

/** Billboard flame: soft additive tongues of fire, animated in the shader. */
function flameMaterial(time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vUv = uv;
        vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vSeed = fract(sin(dot(modelMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        vec2 scale = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
        center.xy += position.xy * scale;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vSeed;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec2 uv = vUv;
        float t = uTime * 2.2 + vSeed * 10.0;
        float n = noise(vec2(uv.x * 4.0, uv.y * 3.0 - t)) * 0.6 + noise(vec2(uv.x * 9.0, uv.y * 7.0 - t * 1.7)) * 0.4;
        float width = (1.0 - uv.y) * 0.42 + 0.04;
        float d = abs(uv.x - 0.5 + (n - 0.5) * 0.25 * uv.y);
        float body = smoothstep(width, width * 0.25, d) * smoothstep(1.0, 0.25, uv.y + n * 0.35) * smoothstep(0.0, 0.08, uv.y);
        vec3 col = mix(vec3(1.0, 0.25, 0.04), vec3(1.0, 0.82, 0.42), smoothstep(0.2, 0.9, body));
        gl_FragColor = vec4(col * body * 1.6, body);
      }`,
  });
}

export function buildArena(ctx: SceneContext) {
  const stadiumModel = sceneAssets.stadium;
  if (!stadiumModel) return buildStadium(ctx);
  const { scene, ownedMaterials } = ctx;
  const stadium = new THREE.Group();
  stadium.userData.fixed = true;
  scene.add(stadium);
  const crowdUniforms = { uCrowdTime: { value: 0 }, uCheer: { value: 0 } };
  const stadiumFlames: { mesh: THREE.Mesh; phase: number; baseScale: THREE.Vector3 }[] = [];
  const stadiumBanners: { mesh: THREE.Mesh; phase: number; baseRotY: number }[] = [];
  const stadiumFlags: { mesh: THREE.Mesh; phase: number; baseRotY: number }[] = [];
  const rng = seededRng(20261214);

  const arena = stadiumModel.clone(true);
  arena.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.raycast = () => undefined;
    // The stadium atlas is soft (~17 px/unit); anisotropic filtering keeps
    // the stone readable at the grazing angles the stands are seen from.
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats as THREE.MeshStandardMaterial[]) {
      for (const tex of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap]) {
        if (tex) tex.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
      }
    }
  });
  stadium.add(arena);

  // ----- crowd on the seat rows -----
  const props = sceneAssets.props;
  const spectator = props?.getObjectByName('Spectator') as THREE.Mesh | undefined;
  const rows: { semiX: number; semiZ: number; y: number }[] = [];
  arena.getObjectByName('SeatRows')?.traverse((obj) => {
    if (!/^Row\d+/.test(obj.name)) return;
    obj.updateWorldMatrix(true, false);
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    obj.matrixWorld.decompose(pos, new THREE.Quaternion(), scale);
    const semiZ = Math.abs(scale.z - 1) > 1e-3 ? scale.z : scale.y;
    rows.push({ semiX: scale.x, semiZ, y: pos.y });
  });
  if (spectator?.isMesh && rows.length > 0) {
    const geo = spectator.geometry;
    const crowdMat = new THREE.MeshStandardMaterial({
      vertexColors: geo.hasAttribute('color'),
      roughness: 0.85,
      metalness: 0,
    });
    // COLOR_1 is a zone mask baked into the Spectator model (COLOR_0 is all
    // white): ~0.05 legs, ~0.26 torso/clothing, ~0.60 skin (head + arms).
    // Tint only the clothing with the per-instance colour; skin and hair get
    // their own tones, varied per instance, so spectators stop reading as
    // pale ghost blobs from the gameplay camera.
    const hasZoneMask = geo.hasAttribute('color_1');
    crowdMat.onBeforeCompile = (shader) => {
      shader.uniforms.uCrowdTime = crowdUniforms.uCrowdTime;
      shader.uniforms.uCheer = crowdUniforms.uCheer;
      shader.vertexShader = `uniform float uCrowdTime;\nuniform float uCheer;\n${
        hasZoneMask ? 'attribute vec4 color_1;\n' : ''
      }${shader.vertexShader}`
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        float crowdPhase = float(gl_InstanceID) * 1.618;
        float crowdAngle = atan(instanceMatrix[3].z, instanceMatrix[3].x);
        float wave = 0.5 + 0.5 * sin(uCrowdTime * 7.0 - crowdAngle * 3.0);
        float jump = pow(max(0.0, sin(uCrowdTime * 8.5 - crowdAngle * 3.0 + crowdPhase)), 1.5);
        transformed.y += sin(uCrowdTime * 2.1 + crowdPhase) * 0.006 + uCheer * (0.45 + 0.55 * wave) * jump * 0.22;`,
        )
        .replace(
          '#include <color_vertex>',
          hasZoneMask
            ? `#if defined( USE_COLOR_ALPHA )
                 vColor = vec4( 1.0 );
               #elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
                 vColor = vec3( 1.0 );
               #endif
               #ifdef USE_INSTANCING_COLOR
                 float crowdHash = fract( sin( float( gl_InstanceID ) * 12.9898 ) * 43758.5453 );
                 float crowdHash2 = fract( sin( float( gl_InstanceID ) * 78.233 ) * 12543.123 );
                 vec3 crowdCloth = instanceColor.xyz;
                 vec3 crowdSkin = mix( vec3( 0.45, 0.30, 0.20 ), vec3( 0.92, 0.72, 0.55 ), crowdHash );
                 vec3 crowdHair = mix( vec3( 0.08, 0.06, 0.05 ), vec3( 0.55, 0.40, 0.22 ), crowdHash2 );
                 float crowdZone = color_1.r;
                 vec3 crowdZoneColor = crowdCloth * 0.45;
                 if ( crowdZone > 0.15 ) crowdZoneColor = crowdCloth;
                 if ( crowdZone > 0.45 ) crowdZoneColor = position.y > 0.55 ? crowdHair : crowdSkin;
                 vColor.xyz = crowdZoneColor;
               #endif`
            : '#include <color_vertex>',
        );
    };
    ownedMaterials.add(crowdMat);
    // Seats along each row; gaps for the stairs and the two gates.
    const placements: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    for (const row of rows) {
      const perimeter = Math.PI * (3 * (row.semiX + row.semiZ) - Math.sqrt((3 * row.semiX + row.semiZ) * (row.semiX + 3 * row.semiZ)));
      const seats = Math.floor(perimeter / 0.62);
      for (let i = 0; i < seats; i++) {
        const a = (i / seats) * Math.PI * 2 + rng() * 0.01;
        const deg = ((a * 180) / Math.PI) % 45;
        if (deg < 3.5 || deg > 41.5) continue; // stairs every 45°
        if (Math.abs(Math.cos(a)) < 0.09) continue; // gates on the ±z axis
        if (rng() < 0.12) continue; // empty seats
        const x = Math.cos(a) * row.semiX;
        const z = Math.sin(a) * row.semiZ;
        dummy.position.set(x, row.y, z);
        // Face the centre of the arena.
        dummy.rotation.set(0, Math.atan2(-x, -z), 0);
        const s = 0.92 + rng() * 0.16;
        dummy.scale.set(s, s * (0.95 + rng() * 0.1), s);
        dummy.updateMatrix();
        placements.push(dummy.matrix.clone());
      }
    }
    // Shuffle so lowering the count by quality thins the crowd evenly.
    for (let i = placements.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [placements[i], placements[j]] = [placements[j], placements[i]];
    }
    // Darker, saturated clothing colours (no near-white tints: they washed
    // the whole spectator out when multiplied over the model).
    const palette = [0x9c3a24, 0x2e5a7c, 0xc79a2e, 0x527a38, 0x7a3f6a, 0x23404f, 0xb05f28, 0x5f7d8c, 0x8c2f3f, 0x3f6b5a];
    const crowd = ctx.makeInstanced(
      geo,
      crowdMat,
      placements.length,
      (i, matrix, color) => {
        matrix.copy(placements[i]);
        color.setHex(palette[Math.floor(rng() * palette.length)]).offsetHSL((rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.12);
      },
      { ...CROWD_DENSITY },
    );
    crowd.castShadow = false;
    crowd.receiveShadow = true;
    crowd.raycast = () => undefined;
    crowd.frustumCulled = false;
    stadium.add(crowd);
  }

  // ----- braziers on the podium, with shader flames -----
  const brazier = props?.getObjectByName('Brazier');
  if (brazier) {
    const flameMat = flameMaterial(crowdUniforms.uCrowdTime);
    ownedMaterials.add(flameMat);
    const flameGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const b = brazier.clone(true);
      b.position.set(Math.cos(a) * 8.95, 1.1, Math.sin(a) * 10.95);
      b.scale.setScalar(0.85);
      stadium.add(b);
      b.updateWorldMatrix(true, true);
      // The flame anchor is a sibling empty in the props file, not a child.
      const flameY = props?.getObjectByName('Brazier_Flame')?.position.y ?? 1.18;
      const at = new THREE.Vector3(b.position.x, b.position.y + flameY * b.scale.y, b.position.z);
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.copy(at);
      flame.scale.set(0.55, 0.9, 1);
      flame.raycast = () => undefined;
      flame.renderOrder = 3;
      stadium.add(flame);
      const light = new THREE.PointLight(0xff9a4a, 2.2, 4.5, 2);
      light.position.copy(at).setY(at.y + 0.3);
      light.userData.detail = true;
      stadium.add(light);
    }
  }

  // ----- the players' banners over the gates -----
  const bannerSrc = props?.getObjectByName('Banner') as THREE.Mesh | undefined;
  const poleSrc = props?.getObjectByName('BannerPole');
  if (bannerSrc?.isMesh) {
    [0, 1].forEach((owner) => {
      const side = owner === 0 ? 1 : -1;
      const bannerMat = new THREE.MeshStandardMaterial({
        color: OWNER_COLORS[owner],
        map: (bannerSrc.material as THREE.MeshStandardMaterial).map ?? null,
        roughness: 0.9,
        side: THREE.DoubleSide,
      });
      bannerMat.onBeforeCompile = (shader) => {
        shader.uniforms.uCrowdTime = crowdUniforms.uCrowdTime;
        shader.vertexShader = `uniform float uCrowdTime;\n${shader.vertexShader}`.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          // Banner UVs: uv.y = 0 at the fixed top edge, 1 at the free bottom.
          float hang = clamp(uv.y, 0.0, 1.0);
          transformed.z += sin(uCrowdTime * 2.3 + uv.y * 5.0 + uv.x * 2.0) * 0.06 * hang;
          transformed.x += sin(uCrowdTime * 1.6 + uv.y * 3.0) * 0.02 * hang;`,
        );
      };
      ownedMaterials.add(bannerMat);
      for (const dx of [-1.4, 1.4]) {
        const group = new THREE.Group();
        if (poleSrc) group.add(poleSrc.clone(true));
        const banner = bannerSrc.clone();
        banner.material = bannerMat;
        group.add(banner);
        group.position.set(dx, 1.1, side * 10.6);
        group.rotation.y = owner === 0 ? Math.PI : 0;
        stadium.add(group);
      }
    });
  }

  return { stadium, crowdUniforms, stadiumFlames, stadiumBanners, stadiumFlags };
}
