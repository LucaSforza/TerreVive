import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { WELLS } from '../../model/engine';
import type { SceneContext } from '../shared/context';
import { clamp, lerp, easeOutBack, cellPos, cellKey } from '../shared/math';
import { TOP_Y, OWNER_COLORS } from '../shared/constants';
import type { CreatureRec } from '../shared/types';

/** Render loop: camera, environment, stadium, creatures and FX animation. */
const INTRO_DUR = 3.6;
const easeInOutSine = (k: number): number => 0.5 - 0.5 * Math.cos(Math.PI * k);

export function createLoop(ctx: SceneContext) {
  const {
    renderer, scene, camera, camTarget, windUniform, instancedRecs, inScene,
    foamFx, rippleFx, pulseFx, waterUniforms, clouds, flocks, butterflies,
    distantIsles, pollenUniforms, stadium, crowdUniforms, stadiumFlames,
    stadiumBanners, stadiumFlags, fxLayer, particles, floatTexts,
    stepTweens, spawnParticles, disposeFloatText,
    lands, creatures, dying, highlights, wellActive,
  } = ctx;
  let raf = 0;
  let lastTime = performance.now();
  let elapsed = 0;
  let wellTimer = 0;
  let emberTimer = 0;
  let pruneTimer = 0;
  let envTime = 0;

  /**
   * Light bloom, High quality only. The composer is created lazily on the
   * first High frame, disposed when quality drops, and any failure
   * (creation or render) disables it for the rest of the scene and falls
   * back to the plain direct render, so post-processing can never take
   * the board down. RenderPass renders linear HDR into a HalfFloat MSAA
   * target (tone mapping is skipped for render targets), UnrealBloomPass
   * adds the glow, OutputPass applies the renderer's ACES tone mapping
   * and sRGB output, matching the direct path's colours.
   */
  let composer: EffectComposer | null = null;
  let bloomFailed = false;
  let composerCssW = 0;
  let composerCssH = 0;
  let composerPixelRatio = 0;
  const composerSize = new THREE.Vector2();

  function disposeComposer(): void {
    if (!composer) return;
    for (const pass of composer.passes) pass.dispose();
    composer.dispose();
    composer = null;
    composerCssW = 0;
    composerCssH = 0;
    composerPixelRatio = 0;
  }

  function ensureComposer(): boolean {
    if (composer) return true;
    try {
      renderer.getSize(composerSize);
      const target = new THREE.WebGLRenderTarget(
        Math.max(1, composerSize.x),
        Math.max(1, composerSize.y),
        { type: THREE.HalfFloatType, samples: 4 },
      );
      composer = new EffectComposer(renderer, target);
      composer.addPass(new RenderPass(scene, camera));
      // Subtle: only the brightest emissives (well crystals, flames, sun
      // glints) pass the threshold; strength stays low to avoid washing
      // out the toon shading.
      composer.addPass(
        new UnrealBloomPass(new THREE.Vector2(composerSize.x, composerSize.y), 0.35, 0.55, 0.85),
      );
      composer.addPass(new OutputPass());
      composerCssW = 0; // force the size sync below on this first frame
      return true;
    } catch {
      bloomFailed = true;
      disposeComposer();
      return false;
    }
  }

  function renderFrame(): void {
    if (ctx.currentQuality === 'alta' && !bloomFailed && ensureComposer() && composer) {
      renderer.getSize(composerSize);
      const pixelRatio = renderer.getPixelRatio();
      if (
        composerSize.x !== composerCssW ||
        composerSize.y !== composerCssH ||
        pixelRatio !== composerPixelRatio
      ) {
        composerCssW = composerSize.x;
        composerCssH = composerSize.y;
        composerPixelRatio = pixelRatio;
        composer.setPixelRatio(pixelRatio);
        composer.setSize(composerSize.x, composerSize.y);
      }
      try {
        composer.render();
        return;
      } catch {
        bloomFailed = true;
        disposeComposer();
      }
    } else if (composer) {
      // Quality dropped below High: free the render targets.
      disposeComposer();
    }
    renderer.render(scene, camera);
  }

  function applyCreatureVisual(rec: CreatureRec, t: number, dt: number): void {
    const s = rec.baseScale * Math.max(0.001, rec.visualScale);
    const squashX = 1 + (1 - rec.squash) * 0.35;
    rec.group.scale.set(s * squashX, s * rec.squash, s * squashX);
    rec.shake = Math.max(0, rec.shake - dt * 2.6);
    const shakeX = rec.shake > 0 ? Math.sin(t * 55 + rec.phase) * 0.05 * rec.shake : 0;
    const idle = ctx.animationsEnabled ? rec.idleAmp : 0;
    const bob = rec.hover
      ? idle * (0.16 + Math.sin(t * 2.6 + rec.phase) * 0.07)
      : idle * Math.max(0, Math.sin(t * 2.1 + rec.phase)) * 0.018;
    rec.body.position.set(shakeX + rec.lunge.x, 0.09 + bob + rec.lunge.y, rec.lunge.z);
    // breathing: Y/X scale in counter-phase, plus a slight side sway
    const breath = idle * Math.sin(t * 2.3 + rec.phase) * 0.016;
    rec.body.scale.set(1 - breath * 0.6, 1 + breath, 1 - breath * 0.6);
    rec.body.rotation.z = idle * Math.sin(t * 1.7 + rec.phase) * 0.022;
    rec.squash += (1 - rec.squash) * Math.min(1, dt * 6);
    if (rec.wings.length > 0) {
      const flap = ctx.animationsEnabled ? Math.sin(t * 11 + rec.phase) * 0.5 : 0;
      for (const wing of rec.wings) {
        const side = wing.userData.side as number;
        const baseZ = wing.userData.baseZ as number;
        wing.rotation.z = baseZ + side * flap;
      }
    }
    if (rec.tail && ctx.animationsEnabled) rec.tail.rotation.y = Math.sin(t * 3.2 + rec.phase) * 0.3;
    if (rec.flash > 0) {
      rec.flash = Math.max(0, rec.flash - dt * 2.8);
      const red = new THREE.Color(0xff2a1a);
      for (const fm of rec.mats) {
        fm.mat.emissive.copy(fm.emissive).lerp(red, rec.flash);
        fm.mat.emissiveIntensity = fm.intensity + rec.flash * 1.15;
      }
    }
  }

  function tick(now: number): void {
    if (ctx.disposed) return;
    raf = requestAnimationFrame(tick);
    const realDt = Math.max(0, (now - lastTime) / 1000);
    const dt = clamp(realDt, 0, 0.05);
    lastTime = now;
    elapsed += dt;
    const t = elapsed;

    stepTweens(dt);

    // smooth camera toward the target azimuth, polar and distance
    const damp = 1 - Math.exp(-dt * 5.5);
    // Opening shot: low over the sea with the sky and the stands, sweeping
    // down onto the board (skipped when animations are off).
    if (ctx.introT < INTRO_DUR && ctx.animationsEnabled) ctx.introT += Math.min(realDt, 0.5);
    else ctx.introT = INTRO_DUR;
    const intro = 1 - easeInOutSine(clamp(ctx.introT / INTRO_DUR, 0, 1));
    const introDamp = intro > 0 ? 1 : damp;
    ctx.azimuthCurrent = lerp(ctx.azimuthCurrent, ctx.azimuthBase + ctx.userYaw + intro * 0.95, introDamp);
    ctx.polarCurrent = lerp(ctx.polarCurrent, 0.85 + ctx.userPitch + intro * 0.55, introDamp);
    ctx.distCurrent = lerp(ctx.distCurrent, ctx.distTarget + intro * 9, introDamp);
    camTarget.y = 0.3 + intro * 4.2;
    camera.position.set(
      camTarget.x + ctx.distCurrent * Math.sin(ctx.polarCurrent) * Math.sin(ctx.azimuthCurrent),
      camTarget.y + ctx.distCurrent * Math.cos(ctx.polarCurrent),
      camTarget.z + ctx.distCurrent * Math.sin(ctx.polarCurrent) * Math.cos(ctx.azimuthCurrent),
    );
    camera.lookAt(camTarget);
    if (ctx.animationsEnabled) {
      ctx.cheerLevel *= Math.exp(-dt * 0.5);
      if (ctx.cheerLevel < 0.01) ctx.cheerLevel = 0;
    } else {
      ctx.cheerLevel = 0;
    }
    crowdUniforms.uCheer.value = ctx.cheerLevel;
    if (ctx.cameraShake > 0.001 && ctx.animationsEnabled) {
      camera.position.x += Math.sin(t * 71) * ctx.cameraShake * 0.14;
      camera.position.y += Math.cos(t * 83) * ctx.cameraShake * 0.11;
      ctx.cameraShake *= Math.exp(-dt * 5.5);
    } else {
      ctx.cameraShake = 0;
    }
    // the stadium rotates with player 2's flip: the near side of the stands
    // always stays the one nearest the camera
    // The procedural stadium is asymmetric (low near side) and turns with the
    // flip; the Blender amphitheatre is symmetric and stays put.
    if (!stadium.userData.fixed) {
      ctx.stadiumYawCurrent = lerp(ctx.stadiumYawCurrent, ctx.azimuthBase, damp);
      stadium.rotation.y = ctx.stadiumYawCurrent;
    }

    if (ctx.animationsEnabled) {
      envTime += dt;
      waterUniforms.uTime.value = envTime;
      windUniform.value = envTime;
      pollenUniforms.uTime.value = envTime;
      crowdUniforms.uCrowdTime.value = envTime;
      for (const banner of stadiumBanners) {
        banner.mesh.rotation.y =
          banner.baseRotY + Math.sin(envTime * 1.6 + banner.phase) * 0.07;
        banner.mesh.rotation.x = Math.sin(envTime * 1.25 + banner.phase * 1.7) * 0.045;
      }
      for (const flag of stadiumFlags) {
        flag.mesh.rotation.y =
          flag.baseRotY + Math.sin(envTime * 2.6 + flag.phase) * 0.28;
      }
      for (const flame of stadiumFlames) {
        const flicker = 1 + Math.sin(envTime * 11 + flame.phase) * 0.16 + Math.sin(envTime * 23 + flame.phase * 2.1) * 0.08;
        flame.mesh.scale.set(
          flame.baseScale.x * (2 - flicker) * 0.92,
          flame.baseScale.y * flicker,
          flame.baseScale.z * (2 - flicker) * 0.92,
        );
        flame.mesh.rotation.z = Math.sin(envTime * 7.5 + flame.phase) * 0.09;
      }

      for (const cloud of clouds) {
        // slow drift around the starting position: clouds stay distant and high,
        // never crossing the board or the gods
        cloud.position.x =
          (cloud.userData.baseX as number) +
          Math.sin(envTime * (cloud.userData.speed as number) + (cloud.userData.phase as number)) * 2.4;
        cloud.position.y =
          (cloud.userData.baseY as number) + Math.sin(envTime * 0.18 + (cloud.userData.phase as number)) * 0.3;
      }
      for (const isle of distantIsles) {
        isle.group.position.y = isle.baseY + Math.sin(envTime * 0.55 + isle.phase) * 0.14;
        isle.group.rotation.z = Math.sin(envTime * 0.4 + isle.phase) * 0.012;
      }
      for (const flock of flocks) {
        flock.angle += flock.speed * dt * Math.PI * 2 * 0.16;
        const px = flock.center.x + Math.cos(flock.angle) * flock.radius;
        const pz = flock.center.z + Math.sin(flock.angle) * flock.radius;
        const py = flock.height + Math.sin(envTime * 0.5 + flock.radius) * 0.7;
        const dirSign = flock.speed >= 0 ? 1 : -1;
        const aheadX = flock.center.x + Math.cos(flock.angle + 0.05 * dirSign) * flock.radius;
        const aheadZ = flock.center.z + Math.sin(flock.angle + 0.05 * dirSign) * flock.radius;
        flock.group.position.set(px, py, pz);
        flock.group.lookAt(aheadX, py, aheadZ);
        for (const bird of flock.birds) {
          const flap = Math.sin(envTime * 9 + bird.phase) * 0.62;
          bird.left.rotation.z = -flap;
          bird.right.rotation.z = flap;
          bird.group.position.y = Math.sin(envTime * 3 + bird.phase) * 0.09;
        }
      }
      for (const bf of butterflies) {
        const a = envTime * bf.speed + bf.phase;
        const px = Math.cos(a) * bf.radius;
        const pz = Math.sin(a * 1.35) * bf.radius * 0.72;
        const py = bf.height + Math.sin(envTime * 1.7 + bf.phase) * 0.28;
        bf.group.position.set(px, py, pz);
        bf.group.rotation.y = -a + Math.PI / 2;
        const flap = Math.sin(envTime * 16 + bf.phase) * 0.95;
        bf.left.rotation.z = flap;
        bf.right.rotation.z = -flap;
      }
      // foam, ripples and pulsing materials (lava, ponds, flames)
      for (let i = foamFx.length - 1; i >= 0; i--) {
        const fx = foamFx[i];
        if (!inScene(fx.root)) {
          foamFx.splice(i, 1);
          continue;
        }
        const wave = Math.sin(envTime * 1.9 + fx.phase);
        fx.mesh.scale.setScalar(fx.baseScale * (1 + wave * 0.04));
        fx.mat.opacity = fx.baseOpacity * (0.72 + wave * 0.28);
      }
      for (let i = rippleFx.length - 1; i >= 0; i--) {
        const fx = rippleFx[i];
        if (!inScene(fx.root)) {
          rippleFx.splice(i, 1);
          continue;
        }
        const k = (envTime * 0.32 + fx.phase) % 1;
        const scale = fx.baseScale * (0.35 + k * 1.15);
        fx.mesh.scale.set(scale, scale, 1);
        fx.mat.opacity = (1 - k) * 0.55;
      }
      for (let i = pulseFx.length - 1; i >= 0; i--) {
        const fx = pulseFx[i];
        if (!inScene(fx.root)) {
          pulseFx.splice(i, 1);
          continue;
        }
        fx.mat.emissiveIntensity = (fx.base + Math.sin(envTime * 3.1 + fx.phase) * fx.amp) * ((fx.root.userData.pulseDim as number | undefined) ?? 1);
      }
      // embers rising from the fire lands
      emberTimer += dt;
      if (emberTimer >= 0.16) {
        emberTimer = 0;
        for (const rec of lands.values()) {
          if (rec.kind !== 'fuoco') continue;
          const pos = cellPos(rec.col, rec.row);
          pos.x += (Math.random() - 0.5) * 0.7;
          pos.z += (Math.random() - 0.5) * 0.7;
          pos.y = TOP_Y + 0.55;
          spawnParticles(pos, Math.random() > 0.4 ? 0xffa63c : 0xff6a26, 2, 0.14, 0.55, 0.04, 1.25, 0.5);
          if (ctx.currentQuality === 'alta' && Math.random() > 0.72) {
            spawnParticles(pos.clone().setY(TOP_Y + 0.85), 0xb8b0a4, 1, 0.08, 0.4, 0.09, 1.6, 0.32);
          }
        }
      }
      // periodic pruning of the instanced registries
      pruneTimer += dt;
      if (pruneTimer >= 4) {
        pruneTimer = 0;
        for (let i = instancedRecs.length - 1; i >= 0; i--) {
          if (!inScene(instancedRecs[i].mesh)) instancedRecs.splice(i, 1);
        }
      }
    }

    // islets: floating, well crystals, gods
    for (const rec of lands.values()) {
      const pos = cellPos(rec.col, rec.row);
      rec.shake = Math.max(0, rec.shake - dt * 2.4);
      const shakeX = rec.shake > 0 ? Math.sin(t * 52 + rec.phase) * 0.055 * rec.shake : 0;
      // Islets are rock columns standing in the sea: no bobbing, only the hit shake.
      rec.group.position.set(pos.x + shakeX, rec.baseY, pos.z);
      rec.well?.tick(t, dt, ctx.animationsEnabled);
      if (rec.orb && ctx.animationsEnabled) {
        rec.orb.position.y = 2.18 + Math.sin(t * 2.2 + rec.phase) * 0.07;
      }
      if (rec.halo && ctx.animationsEnabled) rec.halo.rotation.y += dt * 0.8;
    }

    // periodic sparks on the occupied wells
    if (ctx.animationsEnabled) {
      wellTimer += dt;
      if (wellTimer >= 0.45) {
        wellTimer = 0;
        for (const well of WELLS) {
          const owner = wellActive.get(cellKey(well.col, well.row));
          if (owner === null || owner === undefined) continue;
          if (lands.get(cellKey(well.col, well.row))?.charged === false) continue;
          const pos = cellPos(well.col, well.row);
          pos.y = TOP_Y + 0.75;
          const color = owner === -1 ? 0xffd98a : OWNER_COLORS[owner];
          spawnParticles(pos, color, 5, 0.28, 0.65, 0.045, 0.95, 0.55);
          spawnParticles(pos, 0x8fe3dd, 3, 0.2, 0.85, 0.04, 0.85, 0.55);
        }
      }
    }

    for (const rec of creatures.values()) applyCreatureVisual(rec, t, dt);
    for (const rec of dying) applyCreatureVisual(rec, t, dt);

    // pulsing highlights
    for (const rec of highlights.values()) {
      const phase = rec.group.position.x * 0.8 + rec.group.position.z * 0.6;
      const s = (rec.kind === 'selected' ? 1.03 : 1) + (ctx.animationsEnabled ? Math.sin(t * 4.2 + phase) * 0.035 : 0);
      rec.group.scale.set(s, 1, s);
      rec.ringMat.opacity = ctx.animationsEnabled ? 0.78 + Math.sin(t * 4.2 + phase) * 0.22 : 0.95;
      rec.discMat.opacity = ctx.animationsEnabled ? 0.15 + Math.sin(t * 4.2 + phase) * 0.07 : 0.16;
    }

    // particles and floating texts
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        fxLayer.remove(p.mesh);
        particles.splice(i, 1);
        continue;
      }
      p.vel.y += p.accelY * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(Math.max(0.001, p.size * (1 - p.life / p.maxLife)));
    }
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const ft = floatTexts[i];
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        disposeFloatText(ft);
        floatTexts.splice(i, 1);
        continue;
      }
      ft.sprite.position.y += dt * 0.78;
      ft.sprite.material.opacity = 1 - Math.pow(ft.life / ft.maxLife, 1.6);
      const pop = 0.55 + 0.45 * easeOutBack(clamp(ft.life / 0.17, 0, 1));
      ft.sprite.scale.set(1.4 * ft.baseScale * pop, 0.7 * ft.baseScale * pop, 1);
    }

    ctx.updateAtmosphere(dt, envTime);
    renderFrame();
  }

  return {
    start: (): void => {
      raf = requestAnimationFrame(tick);
    },
    stop: (): void => cancelAnimationFrame(raf),
  };
}
