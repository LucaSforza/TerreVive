import * as THREE from 'three';
import type { CardDef } from '../../model/cards';
import { OWNER_CSS } from './constants';

export function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export interface Badge {
  sprite: THREE.Sprite;
  draw(atk: number, hp: number, maxHp: number, structure: boolean, atkBuffed: boolean): void;
  dispose(): void;
}

/** Attack/health badge: dark pill with the owner's border, always readable. */
export function makeBadge(owner: number): Badge {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.08, 0.54, 1);
  sprite.renderOrder = 20;
  sprite.raycast = () => undefined;

  const draw: Badge['draw'] = (atk, hp, maxHp, structure, atkBuffed) => {
    ctx.clearRect(0, 0, 256, 128);
    roundedRect(ctx, 22, 30, 212, 68, 34);
    ctx.fillStyle = 'rgba(43,32,24,0.88)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = OWNER_CSS[owner] ?? '#ffffff';
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    if (structure) {
      ctx.font = '700 40px system-ui, sans-serif';
      ctx.fillStyle = '#ff8a7a';
      ctx.fillText('♥', 96, 66);
      ctx.font = '800 46px system-ui, sans-serif';
      ctx.fillStyle = hp < maxHp ? '#ff9d8a' : '#ffffff';
      ctx.fillText(String(hp), 148, 66);
    } else {
      ctx.font = '700 34px system-ui, sans-serif';
      ctx.fillStyle = '#ffd98a';
      ctx.fillText('⚔', 56, 66);
      ctx.font = '800 46px system-ui, sans-serif';
      ctx.fillStyle = atkBuffed ? '#ffd24d' : '#ffffff';
      ctx.fillText(String(atk), 96, 66);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(126, 44, 3, 40);
      ctx.font = '700 36px system-ui, sans-serif';
      ctx.fillStyle = '#ff8a7a';
      ctx.fillText('♥', 156, 66);
      ctx.font = '800 46px system-ui, sans-serif';
      ctx.fillStyle = hp < maxHp ? '#ff9d8a' : '#ffffff';
      ctx.fillText(String(hp), 198, 66);
    }
    texture.needsUpdate = true;
  };

  return {
    sprite,
    draw,
    dispose() {
      texture.dispose();
      material.dispose();
    },
  };
}

/** Floating text sprite (damage and healing). */
export function makeTextSprite(text: string, color: string, scaleMul = 1): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 16;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(43,32,24,0.95)';
  ctx.strokeText(text, 128, 66);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 66);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.4 * scaleMul, 0.7 * scaleMul, 1);
  sprite.renderOrder = 30;
  sprite.raycast = () => undefined;
  return sprite;
}

export type Silhouette = 'quadruped' | 'winged' | 'humanoid' | 'structure';

export function silhouetteOf(def: CardDef): Silhouette {
  if (def.type === 'structure' || def.keywords.includes('structure')) return 'structure';
  if (def.keywords.includes('flying')) return 'winged';
  if (/orso|cinghiale|lupo|scorpione|tartaruga|serpente|leviatano|cavaliere|bruto|colosso|golem|albero|cervo|salamandra|kraken|tasso|sciacallo/.test(def.id)) {
    return 'quadruped';
  }
  if (def.element === 'natura' && def.hp >= 9) return 'quadruped';
  return 'humanoid';
}

export const FALLBACK_DEF: CardDef = {
  id: 'unknown',
  element: 'neutra',
  type: 'creature',
  cost: 1,
  req: 0,
  atk: 1,
  hp: 1,
  keywords: [],
  emoji: '',
};
