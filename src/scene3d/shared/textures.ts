import * as THREE from 'three';
import type { LandType } from '../../model/engine';
import type { SceneContext } from './context';
import { seededRng } from './math';

export type GroundKind = 'grass' | 'grass-dark' | 'grass-water' | 'sand' | 'rock' | 'land' | 'basalt';

/** Procedural canvas textures (grass, sand, rock, land) for one scene. */
export function createTextures(ctx: SceneContext) {
  const { gradientMap } = ctx;
  const ownedTextures = new Set<THREE.Texture>();
  const ownedMaterials = new Set<THREE.Material>();

  function canvasTexture(
    size: number,
    draw: (ctx: CanvasRenderingContext2D, rng: () => number) => void,
    seed = 7,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    draw(ctx, seededRng(seed));
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    ownedTextures.add(texture);
    return texture;
  }

  function blotches(
    ctx: CanvasRenderingContext2D,
    rng: () => number,
    size: number,
    count: number,
    colors: string[],
    rMin: number,
    rMax: number,
    alpha: number,
  ): void {
    for (let i = 0; i < count; i++) {
      ctx.globalAlpha = alpha * (0.5 + rng() * 0.5);
      ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
      const r = rMin + rng() * (rMax - rMin);
      ctx.beginPath();
      ctx.ellipse(rng() * size, rng() * size, r, r * (0.45 + rng() * 0.5), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function speckles(
    ctx: CanvasRenderingContext2D,
    rng: () => number,
    size: number,
    count: number,
    colors: string[],
    rMin: number,
    rMax: number,
  ): void {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
      ctx.globalAlpha = 0.35 + rng() * 0.6;
      const r = rMin + rng() * (rMax - rMin);
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const groundTextures: Record<GroundKind, THREE.CanvasTexture> = {
    grass: canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#7cc45c';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 42, ['#8fd16a', '#6db452', '#a5dd7e', '#5da34a'], 18, 58, 0.5);
      speckles(ctx, rng, 256, 260, ['#ffffff', '#ffe98a', '#ffb7d5'], 0.8, 1.8);
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 900; i++) {
        const x = rng() * 256;
        const y = rng() * 256;
        ctx.strokeStyle = ['#4f9e44', '#93d96f', '#6fbf57', '#b5e88f'][Math.floor(rng() * 4)];
        ctx.globalAlpha = 0.5 + rng() * 0.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 5, y - 4 - rng() * 7);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }, 101),
    'grass-dark': canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#4f9e57';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 46, ['#3e8b4f', '#63b86a', '#2f7d46', '#7cc47a'], 16, 54, 0.55);
      speckles(ctx, rng, 256, 200, ['#d8f2a8', '#ffb7d5', '#ffffff'], 0.8, 1.7);
      ctx.lineWidth = 1.7;
      for (let i = 0; i < 1000; i++) {
        const x = rng() * 256;
        const y = rng() * 256;
        ctx.strokeStyle = ['#2f7d46', '#63b86a', '#8fd16a', '#3e8b4f'][Math.floor(rng() * 4)];
        ctx.globalAlpha = 0.5 + rng() * 0.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 5, y - 4 - rng() * 8);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }, 102),
    'grass-water': canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#7fc9a8';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 40, ['#93d8b4', '#63b894', '#b5e8c8', '#e8ddae'], 16, 52, 0.5);
      speckles(ctx, rng, 256, 240, ['#ffffff', '#c8f2e8', '#ffe98a'], 0.8, 1.8);
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 700; i++) {
        const x = rng() * 256;
        const y = rng() * 256;
        ctx.strokeStyle = ['#4fae8b', '#93d8b4', '#63c4a0'][Math.floor(rng() * 3)];
        ctx.globalAlpha = 0.5 + rng() * 0.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 6, y - 5 - rng() * 8);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }, 103),
    sand: canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#eccf8a';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 36, ['#f7e3ac', '#e0bd72', '#f2d492'], 20, 62, 0.5);
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 26; i++) {
        const y = rng() * 256;
        ctx.strokeStyle = rng() > 0.5 ? 'rgba(196,152,84,0.55)' : 'rgba(255,244,200,0.7)';
        ctx.beginPath();
        for (let x = -10; x <= 266; x += 14) {
          const yy = y + Math.sin(x * 0.05 + i) * 5;
          if (x === -10) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      speckles(ctx, rng, 256, 700, ['#c9a35e', '#fff2c8', '#b4763b'], 0.6, 1.6);
    }, 104),
    rock: canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#9a7d63';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 40, ['#8a6f5c', '#b08f6e', '#7a5f4c', '#c2a37e'], 16, 56, 0.55);
      ctx.lineWidth = 2;
      for (let i = 0; i < 34; i++) {
        let x = rng() * 256;
        let y = rng() * 256;
        ctx.strokeStyle = 'rgba(74,54,40,0.5)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x += (rng() - 0.5) * 56;
          y += (rng() - 0.5) * 56;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      speckles(ctx, rng, 256, 420, ['#6e5540', '#cbb08c', '#5d4634'], 0.8, 2.4);
    }, 105),
    land: canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#c9a86e';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 38, ['#b8945a', '#dcbc84', '#a87f4c', '#8fce62'], 16, 54, 0.45);
      speckles(ctx, rng, 256, 520, ['#8a6a3e', '#f2dfba', '#6db452'], 0.8, 2.2);
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 380; i++) {
        const x = rng() * 256;
        const y = rng() * 256;
        ctx.strokeStyle = rng() > 0.45 ? '#6db452' : '#93d96f';
        ctx.globalAlpha = 0.55 + rng() * 0.45;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 5, y - 3 - rng() * 6);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }, 106),
    basalt: canvasTexture(256, (ctx, rng) => {
      ctx.fillStyle = '#3d2c26';
      ctx.fillRect(0, 0, 256, 256);
      blotches(ctx, rng, 256, 42, ['#2e201c', '#4c342c', '#5d4234', '#241a16'], 16, 56, 0.65);
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 22; i++) {
        let x = rng() * 256;
        let y = rng() * 256;
        ctx.strokeStyle = rng() > 0.4 ? 'rgba(255,106,38,0.85)' : 'rgba(255,170,60,0.8)';
        ctx.shadowColor = 'rgba(255,90,26,0.9)';
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x += (rng() - 0.5) * 64;
          y += (rng() - 0.5) * 64;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      speckles(ctx, rng, 256, 360, ['#2e201c', '#8a6550', '#ffb347'], 0.8, 2.2);
    }, 107),
  };

  const groundMatCache = new Map<string, THREE.MeshToonMaterial>();
  function groundMat(kind: GroundKind, tint = 0xffffff): THREE.MeshToonMaterial {
    const key = `${kind}|${tint}`;
    let m = groundMatCache.get(key);
    if (!m) {
      m = new THREE.MeshToonMaterial({ map: groundTextures[kind], color: tint, gradientMap });
      groundMatCache.set(key, m);
      ownedMaterials.add(m);
    }
    return m;
  }

  /** PBR variant of the ground materials, for the realistic islet tops. */
  const groundPbrCache = new Map<GroundKind, THREE.MeshStandardMaterial>();
  const PBR_ROUGHNESS: Record<GroundKind, number> = {
    grass: 0.92, 'grass-dark': 0.9, 'grass-water': 0.55, sand: 0.97, rock: 0.85, land: 0.95, basalt: 0.7,
  };
  function groundPbr(kind: GroundKind): THREE.MeshStandardMaterial {
    let m = groundPbrCache.get(kind);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        map: groundTextures[kind],
        roughness: PBR_ROUGHNESS[kind],
        metalness: 0,
        // The canvas textures are painted bright for toon shading: tone them
        // down so they sit with the baked stone under physical light.
        color: kind === 'sand' ? 0xe0d3bb : kind === 'basalt' ? 0xb8a8a0 : 0xc8d0b8,
      });
      groundPbrCache.set(kind, m);
      ownedMaterials.add(m);
    }
    return m;
  }

  const LAND_GROUND: Record<LandType | 'well' | 'god', GroundKind> = {
    neutra: 'grass',
    natura: 'grass-dark',
    fuoco: 'basalt',
    acqua: 'grass-water',
    deserto: 'sand',
    well: 'land',
    god: 'land',
  };
  return { ownedTextures, ownedMaterials, canvasTexture, groundTextures, groundMat, groundPbr, LAND_GROUND };
}
