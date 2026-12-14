import * as THREE from 'three';
import type { SceneContext } from '../shared/context';
import { clamp } from '../shared/math';
import { makeTextSprite } from '../shared/sprites';
import type { Tween, Particle, FloatText } from '../shared/types';

/** Tweens, particles, floating texts, crowd cheer and camera shake. */
export function createFx(ctx: SceneContext) {
  const { GEO, fxLayer } = ctx;
  const tweens: Tween[] = [];
  function addTween(tag: string, dur: number, step: (k: number) => void, done?: () => void, delay = 0): void {
    tweens.push({ elapsed: 0, delay, dur: Math.max(0.001, dur), tag, step, done });
  }
  function cancelTweens(tag: string): void {
    for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i].tag === tag) tweens.splice(i, 1);
  }
  function finishAllTweens(): void {
    let guard = 0;
    while (tweens.length > 0 && guard++ < 500) {
      const t = tweens.shift()!;
      t.step(1);
      t.done?.();
    }
    tweens.length = 0;
  }
  function stepTweens(dt: number): void {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const t = tweens[i];
      t.elapsed += dt;
      if (t.elapsed < t.delay) continue;
      const k = clamp((t.elapsed - t.delay) / t.dur, 0, 1);
      t.step(k);
      if (k >= 1) {
        tweens.splice(i, 1);
        t.done?.();
      }
    }
  }

  const particles: Particle[] = [];
  const particleMats = new Map<number, THREE.MeshBasicMaterial>();
  function spawnParticles(
    pos: THREE.Vector3,
    color: number,
    count: number,
    speed: number,
    up: number,
    size: number,
    life: number,
    accelY = -2.2,
  ): void {
    if (!ctx.animationsEnabled || ctx.disposed) return;
    let material = particleMats.get(color);
    if (!material) {
      material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, depthWrite: false });
      particleMats.set(color, material);
    }
    const scaledCount = Math.max(1, Math.round(count * (ctx.currentQuality === 'bassa' ? 0.45 : ctx.currentQuality === 'media' ? 0.75 : 1)));
    for (let i = 0; i < scaledCount && particles.length < 220; i++) {
      const mesh = new THREE.Mesh(GEO.particle, material);
      mesh.raycast = () => undefined;
      mesh.position.copy(pos);
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * speed;
      const vel = new THREE.Vector3(
        Math.cos(angle) * r,
        up * (0.5 + Math.random() * 0.8),
        Math.sin(angle) * r,
      );
      const s = size * (0.6 + Math.random() * 0.8);
      mesh.scale.setScalar(s);
      fxLayer.add(mesh);
      particles.push({ mesh, vel, accelY, life: 0, maxLife: life * (0.7 + Math.random() * 0.6), size: s });
    }
  }

  const floatTexts: FloatText[] = [];
  function spawnFloatText(pos: THREE.Vector3, text: string, color: string, scaleMul = 1): void {
    if (!ctx.animationsEnabled || ctx.disposed) return;
    const sprite = makeTextSprite(text, color, scaleMul);
    sprite.position.copy(pos);
    fxLayer.add(sprite);
    floatTexts.push({ sprite, life: 0, maxLife: 1.15, baseScale: scaleMul });
  }

  /** Crowd cheer (wave, jumps and arms via shader). */
  function cheer(strength: number): void {
    if (!ctx.animationsEnabled || ctx.disposed) return;
    ctx.cheerLevel = Math.min(1.7, Math.max(ctx.cheerLevel, strength));
  }

  function shakeCamera(amount: number): void {
    if (!ctx.animationsEnabled || ctx.disposed) return;
    ctx.cameraShake = Math.min(0.22, Math.max(ctx.cameraShake, amount));
  }

  function disposeFloatText(ft: FloatText): void {
    fxLayer.remove(ft.sprite);
    const m = ft.sprite.material;
    m.map?.dispose();
    m.dispose();
  }
  return {
    tweens, particles, particleMats, floatTexts,
    addTween, cancelTweens, finishAllTweens, stepTweens,
    spawnParticles, spawnFloatText, cheer, shakeCamera, disposeFloatText,
  };
}
