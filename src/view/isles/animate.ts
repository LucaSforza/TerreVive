// Motion of the isles view: tweens, one instanced particle pool and
// floating numbers. With animations off every tween jumps to its end.
import * as THREE from 'three';
import type { Stage } from './renderer';

export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const easeOut = (k: number): number => 1 - (1 - k) ** 3;
export const easeInOut = (k: number): number => (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2);
export const easeBack = (k: number): number => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;

interface Tween {
  tag: string;
  t: number;
  dur: number;
  step: (k: number) => void;
  done?: () => void;
}

interface Particle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  gravity: number;
  size: number;
  life: number;
  max: number;
}

const POOL = 160;

export interface Motion {
  /** Runs `step(0..1)`; tweens sharing a tag can be cancelled together. */
  tween(tag: string, dur: number, step: (k: number) => void, done?: () => void, delay?: number): void;
  /** Stops the tag's tweens without running their `done`. */
  cancel(tag: string): void;
  burst(at: THREE.Vector3, color: number, count: number, opts?: { speed?: number; up?: number; size?: number; life?: number; gravity?: number }): void;
  number(at: THREE.Vector3, text: string, color: string, delay?: number): void;
  setEnabled(on: boolean): void;
  enabled(): boolean;
}

export function createMotion(stage: Stage): Motion {
  let on = true;
  let tweens: Tween[] = [];
  let serial = 0;
  const particles: Array<Particle | null> = Array.from({ length: POOL }, () => null);
  let cursor = 0;
  let alive = 0;

  const pool = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial(),
    POOL,
  );
  pool.frustumCulled = false;
  pool.visible = false;
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < POOL; i++) {
    pool.setMatrixAt(i, matrix.makeScale(0, 0, 0));
    pool.setColorAt(i, color.setHex(0xffffff));
  }
  stage.scene.add(pool);

  function cancel(tag: string): void {
    tweens = tweens.filter((t) => t.tag !== tag);
  }

  function tween(tag: string, dur: number, step: (k: number) => void, done?: () => void, delay = 0): void {
    if (!on) {
      step(1);
      done?.();
    } else {
      if (delay === 0) step(0);
      tweens.push({ tag, t: -delay, dur, step, done });
    }
    stage.invalidate(true);
  }

  stage.onStep((dt) => {
    const running = tweens;
    for (const t of running) {
      if (!tweens.includes(t)) continue; // cancelled by another tween
      t.t += dt;
      if (t.t < 0) continue;
      const k = Math.min(1, t.t / t.dur);
      t.step(k);
      if (k >= 1) {
        tweens = tweens.filter((other) => other !== t);
        t.done?.();
      }
    }
    if (running.length > 0) stage.invalidate(true);

    if (alive > 0) {
      alive = 0;
      particles.forEach((p, i) => {
        if (!p) return;
        p.life -= dt;
        if (p.life <= 0) {
          particles[i] = null;
          pool.setMatrixAt(i, matrix.makeScale(0, 0, 0));
          return;
        }
        alive++;
        p.vel.y -= p.gravity * dt;
        p.pos.addScaledVector(p.vel, dt);
        const s = p.size * Math.min(1, (p.life / p.max) * 1.8);
        pool.setMatrixAt(i, matrix.makeScale(s, s, s).setPosition(p.pos));
      });
      pool.instanceMatrix.needsUpdate = true;
      pool.visible = alive > 0;
    }
    return tweens.length > 0 || alive > 0;
  });

  return {
    tween,
    cancel,
    burst(at, hex, count, { speed = 1.6, up = 2.2, size = 0.06, life = 0.6, gravity = 5 } = {}) {
      if (!on) return;
      for (let n = 0; n < count; n++) {
        const a = Math.random() * Math.PI * 2;
        const r = speed * (0.4 + Math.random() * 0.6);
        const max = life * (0.7 + Math.random() * 0.5);
        particles[cursor] = {
          pos: at.clone(),
          vel: new THREE.Vector3(Math.cos(a) * r, up * (0.5 + Math.random() * 0.6), Math.sin(a) * r),
          gravity, size: size * (0.7 + Math.random() * 0.6), life: max, max,
        };
        pool.setColorAt(cursor, color.setHex(hex));
        cursor = (cursor + 1) % POOL;
      }
      alive += count;
      if (pool.instanceColor) pool.instanceColor.needsUpdate = true;
      stage.invalidate();
    },
    number(at, text, css, delay = 0) {
      if (!on) return;
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 96;
      const g = canvas.getContext('2d')!;
      g.font = '900 72px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = 14;
      g.strokeStyle = '#2b2118';
      g.strokeText(text, 80, 50);
      g.fillStyle = css;
      g.fillText(text, 80, 50);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, fog: false });
      const sprite = new THREE.Sprite(material);
      sprite.renderOrder = 40;
      sprite.visible = false;
      stage.scene.add(sprite);
      tween(
        `number-${serial++}`,
        1,
        (k) => {
          sprite.visible = true;
          const s = 0.75 + 0.45 * easeBack(Math.min(1, k * 3));
          sprite.scale.set(1.25 * s, 0.75 * s, 1);
          sprite.position.set(at.x, at.y + easeOut(k) * 0.9, at.z);
          material.opacity = Math.min(1, (1 - k) * 3);
        },
        () => {
          stage.scene.remove(sprite);
          map.dispose();
          material.dispose();
        },
        delay,
      );
    },
    setEnabled(next) {
      if (on === next) return;
      on = next;
      if (on) return;
      const pending = tweens;
      tweens = [];
      for (const t of pending) {
        t.step(1);
        t.done?.();
      }
      particles.forEach((_, i) => {
        particles[i] = null;
        pool.setMatrixAt(i, matrix.makeScale(0, 0, 0));
      });
      alive = 0;
      pool.visible = false;
    },
    enabled: () => on,
  };
}
