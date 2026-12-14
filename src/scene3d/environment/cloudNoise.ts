import * as THREE from 'three';
import { seededRng } from '../shared/math';

// Tileable 3D noise for the volumetric clouds, generated once at startup.
//   R: Perlin-Worley (billowy base shape)
//   G: Worley fBm (detail erosion of the edges)
// Both channels tile with period 1 in texture space, so the shader can sample
// them at any scale without seams.

const SIZE = 64;

function makeWorley(cells: number, rng: () => number): (x: number, y: number, z: number) => number {
  const pts = new Float32Array(cells * cells * cells * 3);
  for (let i = 0; i < pts.length; i++) pts[i] = rng();
  return (x, y, z) => {
    // x, y, z in [0, 1): one feature point per cell, wrapped at the borders.
    const fx = x * cells;
    const fy = y * cells;
    const fz = z * cells;
    const cx = Math.floor(fx);
    const cy = Math.floor(fy);
    const cz = Math.floor(fz);
    let best = 9;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ix = cx + dx;
          const iy = cy + dy;
          const iz = cz + dz;
          const wx = ((ix % cells) + cells) % cells;
          const wy = ((iy % cells) + cells) % cells;
          const wz = ((iz % cells) + cells) % cells;
          const k = ((wz * cells + wy) * cells + wx) * 3;
          const px = ix + pts[k] - fx;
          const py = iy + pts[k + 1] - fy;
          const pz = iz + pts[k + 2] - fz;
          const d = px * px + py * py + pz * pz;
          if (d < best) best = d;
        }
      }
    }
    return Math.min(1, Math.sqrt(best));
  };
}

function makeValueNoise(period: number, rng: () => number): (x: number, y: number, z: number) => number {
  const lattice = new Float32Array(period * period * period);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng();
  const at = (x: number, y: number, z: number): number => {
    const wx = ((x % period) + period) % period;
    const wy = ((y % period) + period) % period;
    const wz = ((z % period) + period) % period;
    return lattice[(wz * period + wy) * period + wx];
  };
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y, z) => {
    const fx = x * period;
    const fy = y * period;
    const fz = z * period;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const iz = Math.floor(fz);
    const u = fade(fx - ix);
    const v = fade(fy - iy);
    const w = fade(fz - iz);
    const l = (a: number, b: number, k: number): number => a + (b - a) * k;
    return l(
      l(l(at(ix, iy, iz), at(ix + 1, iy, iz), u), l(at(ix, iy + 1, iz), at(ix + 1, iy + 1, iz), u), v),
      l(l(at(ix, iy, iz + 1), at(ix + 1, iy, iz + 1), u), l(at(ix, iy + 1, iz + 1), at(ix + 1, iy + 1, iz + 1), u), v),
      w,
    );
  };
}

const remap = (v: number, a: number, b: number, c: number, d: number): number =>
  c + ((v - a) / (b - a)) * (d - c);

/** Builds the 64³ RG8 cloud noise texture (~20-60 ms, once). */
export function createCloudNoiseTexture(): THREE.Data3DTexture {
  const rng = seededRng(90210);
  const perlin = [makeValueNoise(4, rng), makeValueNoise(8, rng), makeValueNoise(16, rng)];
  const worleyLow = [makeWorley(4, rng), makeWorley(8, rng), makeWorley(16, rng)];
  const worleyHigh = [makeWorley(8, rng), makeWorley(16, rng), makeWorley(32, rng)];
  const data = new Uint8Array(SIZE * SIZE * SIZE * 2);
  let i = 0;
  for (let z = 0; z < SIZE; z++) {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const v = y / SIZE;
        const w = z / SIZE;
        const p = perlin[0](u, v, w) * 0.55 + perlin[1](u, v, w) * 0.3 + perlin[2](u, v, w) * 0.15;
        const wl =
          (1 - worleyLow[0](u, v, w)) * 0.625 +
          (1 - worleyLow[1](u, v, w)) * 0.25 +
          (1 - worleyLow[2](u, v, w)) * 0.125;
        // Perlin-Worley: Perlin remapped by Worley, as in Schneider's Nubis.
        const pw = Math.min(1, Math.max(0, remap(p, wl - 1, 1, 0, 1)));
        const wh =
          (1 - worleyHigh[0](u, v, w)) * 0.625 +
          (1 - worleyHigh[1](u, v, w)) * 0.25 +
          (1 - worleyHigh[2](u, v, w)) * 0.125;
        data[i++] = Math.round(pw * 255);
        data[i++] = Math.round(wh * 255);
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE);
  tex.format = THREE.RGFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}
