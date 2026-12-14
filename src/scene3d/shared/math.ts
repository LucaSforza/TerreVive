import * as THREE from 'three';
import { HEX_R, SQRT3 } from './constants';
import { ROWS } from '../../model/engine';

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const easeOutCubic = (k: number): number => 1 - Math.pow(1 - k, 3);
export const easeInCubic = (k: number): number => k * k * k;
export const easeOutBack = (k: number): number => {
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
};
export const easeInOut = (k: number): number => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

/** Deterministic RNG (mulberry32) so that props stay stable between updates. */
export function seededRng(seed: number): () => number {
  let t = seed | 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellSeed(col: number, row: number, salt: number): number {
  return (Math.imul(col + 1, 73856093) ^ Math.imul(row + 1, 19349663) ^ Math.imul(salt + 7, 83492791)) | 0;
}

/** World coordinates of a cell centre (odd-r offset, pointy-top hexagons). */
export function cellPos(col: number, row: number): THREE.Vector3 {
  const x = SQRT3 * HEX_R * (col + 0.5 * (row & 1)) - SQRT3 * HEX_R * 3.25;
  const z = 1.5 * HEX_R * row - 1.5 * HEX_R * ((ROWS - 1) / 2);
  return new THREE.Vector3(x, 0, z);
}

export const cellKey = (col: number, row: number): string => `${col},${row}`;
