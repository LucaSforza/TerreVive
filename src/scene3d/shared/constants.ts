import type { LandType } from '../../model/engine';
import type { SceneHighlight } from './types';

// ---------- layout constants ----------

export const HEX_R = 1;
export const SQRT3 = Math.sqrt(3);
export const TOP_Y = 0.46; // height of an islet's top surface
export const OWNER_COLORS = [0xe8c872, 0xb48ce8]; // gold for player 0, purple for player 1
export const OWNER_CSS = ['#e8c872', '#b48ce8'];

export const HIGHLIGHT_COLORS: Record<SceneHighlight['kind'], number> = {
  land: 0x63d95e,
  summon: 0xffc93c,
  move: 0x4fc3e8,
  attack: 0xff5347,
  event: 0xb48ce8,
  selected: 0xffffff,
};
export const HIGHLIGHT_PRIORITY: Record<SceneHighlight['kind'], number> = {
  move: 1,
  land: 2,
  summon: 3,
  event: 4,
  attack: 5,
  selected: 6,
};

export interface Palette {
  body: number;
  accent: number;
  dark: number;
  light: number;
  glow: number;
}

export const ELEMENT_PALETTE: Record<LandType, Palette> = {
  neutra: { body: 0xc9a06b, accent: 0x9c6b3f, dark: 0x5b3d28, light: 0xf2dfba, glow: 0xffd98a },
  fuoco: { body: 0xd95f33, accent: 0xffb347, dark: 0x6e2b1f, light: 0xffd9a8, glow: 0xff7a2a },
  acqua: { body: 0x3d8fc4, accent: 0x8fe3dd, dark: 0x20506e, light: 0xd8f4f2, glow: 0x54e0d2 },
  natura: { body: 0x5da653, accent: 0xa8d86e, dark: 0x2f5d33, light: 0xe4f2c4, glow: 0xb8e986 },
  deserto: { body: 0xd9b36a, accent: 0xb4763b, dark: 0x7a5527, light: 0xf7e7bd, glow: 0xffcf6e },
};
