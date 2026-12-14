import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { seededRng, clamp, lerp } from '../shared/math';
import { TOP_Y } from '../shared/constants';
import type { Quality } from '../shared/types';
import type { LandType } from '../../model/engine';

/** Elliptical stadium around the arena: stands, crowd, banners, arches, torches. */
export function buildStadium(ctx: SceneContext) {
  const { scene, mat, GEO, add, detail, ownedMaterials, canvasTexture, groundMat, makeInstanced, gradientMap } = ctx;
  const stadium = new THREE.Group();
  scene.add(stadium);
  const crowdUniforms = { uCrowdTime: { value: 0 }, uCheer: { value: 0 } };
  const stadiumFlames: { mesh: THREE.Mesh; phase: number; baseScale: THREE.Vector3 }[] = [];
  const stadiumBanners: { mesh: THREE.Mesh; phase: number; baseRotY: number }[] = [];
  const stadiumFlags: { mesh: THREE.Mesh; phase: number; baseRotY: number }[] = [];

  {
    const rng = seededRng(20261214);
    const RX = 8.35; // inner x semi-axis (wells at |x| ~5.6 + radius)
    const RZ = 10.35; // inner z semi-axis (gods at |z| = 6)
    const TIERS = 5;
    const SEGMENTS = 84;
    const DEPTH = 0.64;
    const farFactor = (a: number): number => (1 - Math.sin(a)) / 2; // 1 = back, 0 = camera side
    const tierTop = (tier: number, a: number): number => {
      const far = farFactor(a);
      return 0.52 + tier * 0.44 * (0.28 + 0.92 * far) + far * 0.42;
    };
    const ellipsePoint = (rx: number, rz: number, a: number): [number, number] => [
      Math.cos(a) * rx,
      Math.sin(a) * rz,
    ];
    const tangentYaw = (rx: number, rz: number, a: number): number =>
      Math.atan2(-rx * Math.sin(a), rz * Math.cos(a));
    const dummy = new THREE.Object3D();

    const stoneMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap });
    ownedMaterials.add(stoneMat);
    const trimMat = mat(0xc9a24d, 0x8a5a1a, 0.18);
    const darkWoodMat = mat(0x6b4429);
    const goldMat = mat(0xe8c872, 0xa8742a, 0.25);

    // ring platform in warm stone under the stands (the sea stays
    // visible inside the arena and outside the stadium)
    const platformShape = new THREE.Shape();
    platformShape.absellipse(0, 0, RX + TIERS * DEPTH + 0.7, RZ + TIERS * DEPTH + 0.7, 0, Math.PI * 2, false, 0);
    const platformHole = new THREE.Path();
    platformHole.absellipse(0, 0, RX - 0.3, RZ - 0.3, 0, Math.PI * 2, true, 0);
    platformShape.holes.push(platformHole);
    const platformGeo = new THREE.ShapeGeometry(platformShape, 72);
    platformGeo.rotateX(-Math.PI / 2);
    const platform = new THREE.Mesh(platformGeo, groundMat('land', 0xd8bd93));
    platform.position.y = 0.02;
    platform.receiveShadow = true;
    platform.raycast = () => undefined;
    stadium.add(platform);
    // outer skirt of the platform, submerged in the water
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 0.94, 0.85, 72, 1, true),
      mat(0x9a7a58),
    );
    skirt.scale.set(RX + TIERS * DEPTH + 0.7, 1, RZ + TIERS * DEPTH + 0.7);
    skirt.position.y = -0.4;
    skirt.raycast = () => undefined;
    stadium.add(skirt);

    // steps: a single InstancedMesh of softly shaded stone blocks
    const tierColors = [0xd9bd8f, 0xd2b183, 0xcba678, 0xc39a6d, 0xbb8f63];
    const stands = makeInstanced(
      GEO.box,
      stoneMat,
      TIERS * SEGMENTS,
      (i, matrix, color) => {
        const tier = Math.floor(i / SEGMENTS);
        const seg = i % SEGMENTS;
        const a = (seg / SEGMENTS) * Math.PI * 2;
        const rx = RX + tier * DEPTH + DEPTH / 2;
        const rz = RZ + tier * DEPTH + DEPTH / 2;
        const [x, z] = ellipsePoint(rx, rz, a);
        const top = tierTop(tier, a);
        const segLen = (Math.PI * (rx + rz)) / SEGMENTS + 0.06;
        dummy.position.set(x, top / 2 - 0.22, z);
        dummy.rotation.set(0, tangentYaw(rx, rz, a), 0);
        dummy.scale.set(DEPTH + 0.05, top + 0.44, segLen);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(tierColors[tier]).offsetHSL(0, 0, (rng() - 0.5) * 0.045);
      },
      { bassa: 1, media: 1, alta: 1 },
    );
    stands.castShadow = true;
    stadium.add(stands);

    // outer wall with buttresses, taller at the back
    const outerWall = makeInstanced(
      GEO.box,
      stoneMat,
      SEGMENTS,
      (i, matrix, color) => {
        const a = (i / SEGMENTS) * Math.PI * 2;
        const rx = RX + TIERS * DEPTH + 0.28;
        const rz = RZ + TIERS * DEPTH + 0.28;
        const [x, z] = ellipsePoint(rx, rz, a);
        const top = tierTop(TIERS - 1, a) + 0.34;
        const segLen = (Math.PI * (rx + rz)) / SEGMENTS + 0.06;
        dummy.position.set(x, top / 2 - 0.3, z);
        dummy.rotation.set(0, tangentYaw(rx, rz, a), 0);
        dummy.scale.set(0.42, top + 0.6, segLen);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(0xb98d5f).offsetHSL(0, 0, (rng() - 0.5) * 0.04);
      },
      { bassa: 1, media: 1, alta: 1 },
    );
    outerWall.castShadow = true;
    stadium.add(outerWall);
    const buttresses = makeInstanced(
      GEO.box,
      stoneMat,
      28,
      (i, matrix, color) => {
        const a = (i / 28) * Math.PI * 2;
        const rx = RX + TIERS * DEPTH + 0.62;
        const rz = RZ + TIERS * DEPTH + 0.62;
        const [x, z] = ellipsePoint(rx, rz, a);
        const top = tierTop(TIERS - 1, a) + 0.5;
        dummy.position.set(x, top / 2 - 0.3, z);
        dummy.rotation.set(0, tangentYaw(rx, rz, a), 0);
        dummy.scale.set(0.55, top + 0.6, 0.7);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(0xa87f55);
      },
      { bassa: 1, media: 1, alta: 1 },
    );
    buttresses.castShadow = true;
    stadium.add(buttresses);

    // elliptical gold edge on the inner parapet
    const trimPoints: THREE.Vector3[] = [];
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const [x, z] = ellipsePoint(RX - 0.06, RZ - 0.06, a);
      trimPoints.push(new THREE.Vector3(x, 0.58, z));
    }
    const trim = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trimPoints, true), 160, 0.055, 6, true),
      trimMat,
    );
    trim.raycast = () => undefined;
    stadium.add(trim);

    // stylized crowd: instanced bodies and heads, gentle wave via shader.
    // Positions are shuffled, so even at low quality (reduced count)
    // the crowd stays spread over the whole ring.
    interface CrowdSpot { x: number; y: number; z: number; yaw: number; scale: number; body: number; head: number }
    const crowdSpots: CrowdSpot[] = [];
    const crowdPalette = [
      0xd95f33, 0x3d8fc4, 0x5da653, 0xd9b36a, 0xb48ce8, 0xe8c872,
      0x54c8e8, 0xff8fab, 0xf2dfba, 0x8a6f5c, 0x2e8b4f, 0xc94f2e,
    ];
    const skinPalette = [0xf2c79b, 0xd9a066, 0xa86b42, 0x7a4a2b, 0xffe0bd];
    for (let tier = 0; tier < TIERS; tier++) {
      const perTier = 210;
      for (let i = 0; i < perTier; i++) {
        const a = rng() * Math.PI * 2;
        // camera side: sparse crowd only on the low steps (no heads
        // in front of the board)
        if (Math.sin(a) > 0.55 && (tier > 1 || rng() > 0.35)) continue;
        const rx = RX + tier * DEPTH + DEPTH * (0.3 + rng() * 0.45);
        const rz = RZ + tier * DEPTH + DEPTH * (0.3 + rng() * 0.45);
        const [x, z] = ellipsePoint(rx, rz, a);
        crowdSpots.push({
          x,
          y: tierTop(tier, a),
          z,
          yaw: Math.atan2(-x, -z) + (rng() - 0.5) * 0.5,
          scale: 0.82 + rng() * 0.36,
          body: crowdPalette[Math.floor(rng() * crowdPalette.length)],
          head: skinPalette[Math.floor(rng() * skinPalette.length)],
        });
      }
    }
    for (let i = crowdSpots.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [crowdSpots[i], crowdSpots[j]] = [crowdSpots[j], crowdSpots[i]];
    }
    // Crowd material: gentle wave at rest; with uCheer>0 it jumps into a wave
    // travelling around the ellipse (bodies/heads) and raised arms that
    // wave (armSide = -1/+1, geometry with its origin at the shoulder).
    const crowdMaterial = (armSide = 0): THREE.MeshToonMaterial => {
      const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap });
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uCrowdTime = crowdUniforms.uCrowdTime;
        shader.uniforms.uCheer = crowdUniforms.uCheer;
        shader.vertexShader = `uniform float uCrowdTime;\nuniform float uCheer;\n${shader.vertexShader}`.replace(
          '#include <begin_vertex>',
          [
            '#include <begin_vertex>',
            '#ifdef USE_INSTANCING',
            '  float crowdPhase = instanceMatrix[3][0] * 0.55 + instanceMatrix[3][2] * 0.8;',
            '  float crowdAngle = atan(instanceMatrix[3][2], instanceMatrix[3][0]);',
            '  float cheerWave = 0.5 + 0.5 * sin(uCrowdTime * 7.0 - crowdAngle * 3.0);',
            '  float cheerLocal = uCheer * (0.45 + 0.55 * cheerWave);',
            ...(armSide !== 0
              ? [
                  `  float armAngle = ${armSide > 0 ? '-1.0' : '1.0'} * cheerLocal * (2.05 + sin(uCrowdTime * 10.0 + crowdPhase * 2.0) * 0.38);`,
                  '  float armCos = cos(armAngle);',
                  '  float armSin = sin(armAngle);',
                  '  transformed.xy = vec2(transformed.x * armCos - transformed.y * armSin, transformed.x * armSin + transformed.y * armCos);',
                ]
              : [
                  '  float instScaleY = max(0.05, length(vec3(instanceMatrix[0][1], instanceMatrix[1][1], instanceMatrix[2][1])));',
                  '  float jump = pow(max(0.0, sin(uCrowdTime * 8.5 - crowdAngle * 3.0 + crowdPhase * 0.4)), 1.5);',
                  '  transformed.y += (sin(uCrowdTime * 2.4 + crowdPhase) * 0.012 + cheerLocal * jump * 0.3) / instScaleY;',
                  '  transformed.x += sin(uCrowdTime * 1.7 + crowdPhase * 1.3) * (0.012 + cheerLocal * 0.05) / instScaleY;',
                ]),
            '#endif',
          ].join('\n'),
        );
      };
      m.customProgramCacheKey = () => `terre-vive-crowd-${armSide}`;
      ownedMaterials.add(m);
      return m;
    };
    const crowdRatios: Record<Quality, number> = { bassa: 0.16, media: 0.55, alta: 1 };
    const crowdBodies = makeInstanced(
      GEO.capsule,
      crowdMaterial(),
      crowdSpots.length,
      (i, matrix, color) => {
        const s = crowdSpots[i];
        dummy.position.set(s.x, s.y + 0.24 * s.scale, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.set(0.34 * s.scale, 0.3 * s.scale, 0.34 * s.scale);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(s.body);
      },
      crowdRatios,
    );
    stadium.add(crowdBodies);
    const crowdHeads = makeInstanced(
      GEO.sphere,
      crowdMaterial(),
      crowdSpots.length,
      (i, matrix, color) => {
        const s = crowdSpots[i];
        dummy.position.set(s.x, s.y + 0.58 * s.scale, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.setScalar(0.16 * s.scale);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(s.head);
      },
      crowdRatios,
    );
    stadium.add(crowdHeads);
    // Arms: capsules with their origin at the shoulder, resting down at the sides,
    // raised and waving during the cheer (shader above).
    const armGeo = GEO.capsule.clone();
    armGeo.translate(0, 1, 0);
    for (const side of [-1, 1] as const) {
      const arms = makeInstanced(
        armGeo,
        crowdMaterial(side),
        crowdSpots.length,
        (i, matrix, color) => {
          const s = crowdSpots[i];
          const rightX = Math.cos(s.yaw);
          const rightZ = -Math.sin(s.yaw);
          dummy.position.set(
            s.x + rightX * side * 0.19 * s.scale,
            s.y + 0.46 * s.scale,
            s.z + rightZ * side * 0.19 * s.scale,
          );
          dummy.rotation.set(0, s.yaw, side * 2.5, 'YZX');
          dummy.scale.set(0.16 * s.scale, 0.23 * s.scale, 0.16 * s.scale);
          dummy.updateMatrix();
          matrix.copy(dummy.matrix);
          color.setHex(s.head); // skin-coloured arms: readable against the body
        },
        crowdRatios,
      );
      stadium.add(arms);
    }

    // light colonnade on the upper edge (back and sides, never in front)
    const columnSpots: { x: number; y: number; z: number; yaw: number; h: number; a: number }[] = [];
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      if (Math.sin(a) > 0.42) continue; // camera side kept free
      const rx = RX + TIERS * DEPTH + 0.05;
      const rz = RZ + TIERS * DEPTH + 0.05;
      const [x, z] = ellipsePoint(rx, rz, a);
      columnSpots.push({
        x,
        y: tierTop(TIERS - 1, a) + 0.3,
        z,
        yaw: tangentYaw(rx, rz, a),
        h: 1.35 + farFactor(a) * 0.55,
        a,
      });
    }
    const columns = makeInstanced(
      GEO.cylinder,
      stoneMat,
      columnSpots.length,
      (i, matrix, color) => {
        const s = columnSpots[i];
        dummy.position.set(s.x, s.y + s.h / 2, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.set(0.17, s.h, 0.17);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(0xe6d3ae);
      },
      { bassa: 1, media: 1, alta: 1 },
    );
    columns.castShadow = true;
    stadium.add(columns);
    const capitals = makeInstanced(
      GEO.box,
      stoneMat,
      columnSpots.length,
      (i, matrix, color) => {
        const s = columnSpots[i];
        dummy.position.set(s.x, s.y + s.h + 0.09, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.set(0.5, 0.18, 0.5);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(0xd9bd8f);
      },
      { bassa: 1, media: 1, alta: 1 },
    );
    stadium.add(capitals);
    // segmented entablature above the back columns
    const entablature = makeInstanced(
      GEO.box,
      stoneMat,
      columnSpots.length,
      (i, matrix, color) => {
        const s = columnSpots[i];
        const next = columnSpots[(i + 1) % columnSpots.length];
        const angGap = Math.abs(next.a - s.a);
        if (i === columnSpots.length - 1 || Math.min(angGap, Math.PI * 2 - angGap) > 0.35) {
          // no entablature across the open side facing the camera
          dummy.position.set(0, -20, 0);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          matrix.copy(dummy.matrix);
          color.setHex(0xc9a678);
          return;
        }
        const mx = (s.x + next.x) / 2;
        const mz = (s.z + next.z) / 2;
        const len = Math.hypot(next.x - s.x, next.z - s.z) + 0.1;
        dummy.position.set(mx, Math.max(s.y + s.h, next.y + next.h) + 0.3, mz);
        dummy.rotation.set(0, Math.atan2(next.x - s.x, next.z - s.z), 0);
        dummy.scale.set(0.34, 0.24, len);
        dummy.updateMatrix();
        matrix.copy(dummy.matrix);
        color.setHex(0xc9a678);
      },
      { bassa: 1, media: 1, alta: 1 },
    );
    stadium.add(entablature);

    // banners of the 4 elements on the inner parapet (canvas texture with
    // symbol, no text) + poles
    const bannerDefs: { element: LandType; bg: string; fg: string }[] = [
      { element: 'fuoco', bg: '#b8451f', fg: '#ffd98a' },
      { element: 'acqua', bg: '#205f8f', fg: '#bfeaff' },
      { element: 'natura', bg: '#2f6d3a', fg: '#d8f2b0' },
      { element: 'deserto', bg: '#a87a28', fg: '#fff0c0' },
    ];
    const bannerMats = bannerDefs.map((def, idx) => {
      const texture = canvasTexture(128, (ctx) => {
        ctx.fillStyle = def.bg;
        ctx.fillRect(0, 0, 128, 128);
        ctx.strokeStyle = '#e8c872';
        ctx.lineWidth = 7;
        ctx.strokeRect(9, 9, 110, 110);
        ctx.fillStyle = def.fg;
        ctx.strokeStyle = def.fg;
        if (def.element === 'fuoco') {
          ctx.beginPath();
          ctx.moveTo(64, 20);
          ctx.bezierCurveTo(84, 46, 96, 58, 96, 78);
          ctx.bezierCurveTo(96, 98, 82, 110, 64, 110);
          ctx.bezierCurveTo(46, 110, 32, 98, 32, 78);
          ctx.bezierCurveTo(32, 58, 48, 46, 64, 20);
          ctx.fill();
        } else if (def.element === 'acqua') {
          ctx.beginPath();
          ctx.moveTo(64, 18);
          ctx.bezierCurveTo(84, 46, 96, 62, 96, 80);
          ctx.bezierCurveTo(96, 100, 82, 112, 64, 112);
          ctx.bezierCurveTo(46, 112, 32, 100, 32, 80);
          ctx.bezierCurveTo(32, 62, 44, 46, 64, 18);
          ctx.fill();
        } else if (def.element === 'natura') {
          ctx.beginPath();
          ctx.moveTo(64, 18);
          ctx.bezierCurveTo(98, 36, 100, 78, 64, 112);
          ctx.bezierCurveTo(28, 78, 30, 36, 64, 18);
          ctx.fill();
          ctx.lineWidth = 6;
          ctx.strokeStyle = def.bg;
          ctx.beginPath();
          ctx.moveTo(64, 28);
          ctx.lineTo(64, 104);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(64, 54, 26, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(18, 110);
          ctx.quadraticCurveTo(50, 88, 82, 106);
          ctx.quadraticCurveTo(98, 98, 112, 108);
          ctx.lineTo(112, 118);
          ctx.lineTo(18, 118);
          ctx.closePath();
          ctx.fill();
        }
      }, 401 + idx);
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      const m = new THREE.MeshToonMaterial({ map: texture, gradientMap, side: THREE.DoubleSide });
      ownedMaterials.add(m);
      return m;
    });
    const bannerGroup = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.PI / 16;
      if (Math.sin(a) > 0.62) continue; // no banners in front of the camera
      const [x, z] = ellipsePoint(RX - 0.16, RZ - 0.16, a);
      const yaw = Math.atan2(-x, -z);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 1.3, 1, 4), bannerMats[i % 4]);
      banner.position.set(x, 1.32, z);
      banner.rotation.y = yaw;
      banner.castShadow = false;
      banner.raycast = () => undefined;
      bannerGroup.add(banner);
      stadiumBanners.push({ mesh: banner, phase: rng() * Math.PI * 2, baseRotY: yaw });
      const pole = add(
        bannerGroup,
        GEO.cylinder,
        darkWoodMat,
        [x, 2.02, z],
        [0.045, 1.15, 0.045],
        [0, 0, 0],
        false,
      );
      pole.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).normalize(),
      );
      pole.raycast = () => undefined;
    }
    detail(bannerGroup);
    stadium.add(bannerGroup);

    // elemental flags on tall poles around the edge
    const flagGroup = new THREE.Group();
    const flagColors = [0xd95f33, 0x3d8fc4, 0x5da653, 0xd9b36a];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      if (Math.sin(a) > 0.5) continue;
      const rx = RX + TIERS * DEPTH + 0.05;
      const rz = RZ + TIERS * DEPTH + 0.05;
      const [x, z] = ellipsePoint(rx, rz, a);
      const baseY = tierTop(TIERS - 1, a) + 0.3;
      const poleH = 2.5 + farFactor(a) * 0.7;
      add(flagGroup, GEO.cylinder, darkWoodMat, [x, baseY + poleH / 2, z], [0.05, poleH, 0.05], [0, 0, 0], false);
      add(flagGroup, GEO.sphere, goldMat, [x, baseY + poleH + 0.08, z], [0.11, 0.11, 0.11], [0, 0, 0], false);
      const flagMat = new THREE.MeshToonMaterial({
        color: flagColors[i % 4],
        emissive: flagColors[i % 4],
        emissiveIntensity: 0.12,
        gradientMap,
        side: THREE.DoubleSide,
      });
      ownedMaterials.add(flagMat);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.52, 6, 1), flagMat);
      const yaw = Math.atan2(-x, -z) + Math.PI / 2;
      flag.position.set(x + Math.cos(yaw) * 0.48, baseY + poleH - 0.34, z - Math.sin(yaw) * 0.48);
      flag.rotation.y = yaw;
      flag.raycast = () => undefined;
      flagGroup.add(flag);
      stadiumFlags.push({ mesh: flag, phase: rng() * Math.PI * 2, baseRotY: yaw });
    }
    detail(flagGroup);
    stadium.add(flagGroup);

    // entrance arches behind the two gods: tall and decorative at the back,
    // low and wide on the camera side so they do not cover the nearby god
    const buildArch = (side: 1 | -1, tall: boolean): void => {
      const arch = new THREE.Group();
      const z = side * (RZ - 1.55);
      const pillarX = tall ? 1.85 : 2.65;
      const pillarH = tall ? 3.5 : 1.5;
      for (const px of [-pillarX, pillarX]) {
        add(arch, GEO.box, mat(0xcbb086), [px, pillarH / 2, z], [0.62, pillarH, 0.72]);
        add(arch, GEO.box, mat(0xb98d5f), [px, 0.28, z], [0.86, 0.56, 0.95]);
        add(arch, GEO.box, goldMat, [px, pillarH + 0.12, z], [0.8, 0.24, 0.9]);
      }
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(pillarX, 0.3, 10, 28, Math.PI),
        mat(0xd9bd8f),
      );
      arc.position.set(0, pillarH + 0.2, z);
      arc.scale.y = tall ? 0.72 : 0.36;
      arc.castShadow = true;
      arc.raycast = () => undefined;
      arch.add(arc);
      add(arch, GEO.octa, goldMat, [0, pillarH + 0.2 + pillarX * (tall ? 0.72 : 0.36) + 0.18, z], [0.3, 0.42, 0.3], [0, Math.PI / 4, 0], false);
      // no central banner: it would cover the distant god
      stadium.add(arch);
    };
    buildArch(-1, true);
    buildArch(1, false);

    // torches and braziers with animated flames around the inner parapet
    const flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff7a2a,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const flameInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffd98a,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    ownedMaterials.add(flameOuterMat);
    ownedMaterials.add(flameInnerMat);
    const torchGroup = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 10;
      const [x, z] = ellipsePoint(RX - 0.55, RZ - 0.55, a);
      const near = Math.sin(a) > 0.55;
      const poleH = near ? 0.85 : 1.35;
      add(torchGroup, GEO.cylinder, mat(0x8a8f96), [x, poleH / 2, z], [0.14, poleH, 0.14]);
      add(torchGroup, GEO.cylinder, mat(0x5b4632), [x, poleH + 0.1, z], [0.34, 0.2, 0.34]);
      const flame = new THREE.Mesh(GEO.cone, flameOuterMat);
      flame.position.set(x, poleH + 0.52, z);
      flame.scale.set(0.24, 0.62, 0.24);
      flame.raycast = () => undefined;
      torchGroup.add(flame);
      stadiumFlames.push({ mesh: flame, phase: rng() * Math.PI * 2, baseScale: flame.scale.clone() });
      const inner = new THREE.Mesh(GEO.cone, flameInnerMat);
      inner.position.set(x, poleH + 0.46, z);
      inner.scale.set(0.13, 0.42, 0.13);
      inner.raycast = () => undefined;
      torchGroup.add(inner);
      stadiumFlames.push({ mesh: inner, phase: rng() * Math.PI * 2, baseScale: inner.scale.clone() });
    }
    stadium.add(torchGroup);
  }
  return { stadium, crowdUniforms, stadiumFlames, stadiumBanners, stadiumFlags };
}
