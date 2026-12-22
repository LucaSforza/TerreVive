// Colours of the isles view.
import type { LandType } from '../../model/engine';
import type { HighlightKind } from '../boardView';

export const OWNER_HEX = [0xf0bd45, 0x9a6be0];
export const OWNER_CSS = ['#f0bd45', '#9a6be0'];

export const HIGHLIGHT_HEX: Record<HighlightKind, number> = {
  land: 0x8dff6a,
  summon: 0xffd23c,
  move: 0xfff04a,
  attack: 0xff4436,
  event: 0xd59bff,
  selected: 0xffffff,
};
/** When a cell has several highlights, the highest one is drawn. */
export const HIGHLIGHT_RANK: Record<HighlightKind, number> = {
  move: 1, land: 2, summon: 3, event: 4, attack: 5, selected: 6,
};

/** Plain islet colours, used only when the kit model cannot be loaded. */
export const LAND_HEX: Record<LandType, number> = {
  neutra: 0xa9cf5f, natura: 0x4f9149, fuoco: 0x4c3c40, acqua: 0x4bb0dd, deserto: 0xf0cb7c,
};
export const LAND_GLOW: Record<LandType, number> = {
  neutra: 0xe6f5a8, natura: 0x8be07a, fuoco: 0xff8a3c, acqua: 0x8fe3ff, deserto: 0xffe0a0,
};
