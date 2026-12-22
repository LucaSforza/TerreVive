// BoardView: the view-side contract. The board renderer (src/view/isles;
// anything else in principle) receives the view-state plus
// highlights and reports cell picks; it never mutates game state and
// knows nothing about turns, decks or networking.
import type { GameState } from '../model/engine';

export type HighlightKind = 'land' | 'summon' | 'move' | 'attack' | 'event' | 'selected';

export interface BoardHighlight {
  col: number;
  row: number;
  kind: HighlightKind;
}

/** One immediate elixir harvest to animate (well -> collecting creature). */
export interface ElixirHarvest {
  col: number;
  row: number;
  targetCol: number;
  targetRow: number;
  owner: number;
}

export interface BoardViewOptions {
  highlights: BoardHighlight[];
  /** Harvests since the previous render; the view animates the orb flying
   *  from the well/pillar to the creature, then the well stays spent. */
  elixirHarvests?: ElixirHarvest[];
  /** True when rendering from player 1's side (board rotated 180°). */
  flipped: boolean;
  animations: boolean;
}

export interface BoardViewEvents {
  onCell(col: number, row: number): void;
  /** Tap on the sea, away from every cell. */
  onEmptyTap?(): void;
  /** Elixir absorbed by a creature at this screen point (HUD animation). */
  onElixir?(e: { x: number; y: number; owner: number }): void;
}

export interface BoardView {
  /** Root element the shell mounts into the match layout. */
  readonly element: HTMLElement;
  render(state: GameState, opts: BoardViewOptions): void;
  /** Cell under a screen point, or null (drag-and-drop picking). */
  pickCell(clientX: number, clientY: number): { col: number; row: number } | null;
  resize(): void;
  /** Screen bands covered by the HUD (CSS px), for framing. */
  setInsets(top: number, bottom: number): void;
  setQuality?(quality: 'bassa' | 'media' | 'alta'): void;
  dispose(): void;
}
