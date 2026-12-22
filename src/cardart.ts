// Painted card illustrations: src/assets/cards/<id>.webp (480x600).
// To complete a card, just save the file with the right id: the map
// updates by itself. Prompts and status of all the cards: assets/prompts.json.
//
// The SVG frame ornaments also live here (approved concept:
// carved wood, parchment, golden arch, corner leaves, shields):
// element icons, corner sprigs, attack/health/structure shields, the event badge
// and the card-back emblem. Colors come from style.css (currentColor
// and .sh-fill classes), so each element has its own variant.

import type { CardElement } from './model/cards';

const modules = import.meta.glob<string>('./assets/cards/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** Card id -> illustration URL (only cards with finished art). */
export const CARD_ART: Record<string, string> = {};
for (const [path, url] of Object.entries(modules)) {
  const id = path.split('/').pop()?.replace(/\.webp$/, '');
  if (id) CARD_ART[id] = url;
}

export const cardArtUrl = (id: string): string | undefined => CARD_ART[id];
export const hasCardArt = (id: string): boolean => id in CARD_ART;

// ---------- element icons (engraved on the frame, as in the concept) ----------

const ELEMENT_PATHS: Record<CardElement, string> = {
  // Flame
  fuoco:
    '<path d="M12 1.8c.9 3.4-1.1 5-2.7 6.7C7.7 10.2 6.4 11.9 6.4 14a5.6 5.6 0 1 0 11.2 0c0-2.2-1.1-3.8-2.3-5.3-.3 1.1-1 2-2.1 2.5.5-3-.1-6.4-1.2-9.4Z"/>',
  // Drop
  acqua: '<path d="M12 2.2c3.1 4.3 6.2 7.9 6.2 11.4a6.2 6.2 0 1 1-12.4 0C5.8 10.1 8.9 6.5 12 2.2Z"/>',
  // Leaf with vein
  natura:
    '<path d="M20.5 3.5C10.5 3.8 4.2 10 3.8 20.2 14 19.8 20.2 13.5 20.5 3.5Z"/><path class="icon-line" d="M5 19C8.5 13.5 13 9 18.5 5.5" fill="none"/>',
  // Sun over the dunes
  deserto:
    '<circle cx="12" cy="8.6" r="4.1"/><path d="M1.8 20.6c3.6-3 6.8-3.2 10.2-.6 2.9 2.2 6.2 2 10.2-.8v2.6H1.8Z"/>',
  // Neutral gem
  neutra:
    '<path d="M12 2.6 18.4 12 12 21.4 5.6 12Z"/><path class="icon-line" d="M5.6 12h12.8M12 2.6 9.4 12l2.6 9.4L14.6 12Z" fill="none"/>',
};

/** Element icon as inline SVG (color from CSS: currentColor). */
export function elementIconSvg(element: CardElement, className = 'cf-el-icon'): string {
  return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ELEMENT_PATHS[element]}</svg>`;
}

// ---------- corner leaf sprig for the frame ----------

const LEAF = 'M0 0C7-6.5 16-7.5 24.5-4 20.5 3.5 10 5.5 0 0Z';

/**
 * Gold-green sprig growing from the corner (top left);
 * style.css mirrors it onto the other three corners with a transform.
 */
export function cornerSprigSvg(className: string): string {
  return `<svg class="cf-corner ${className}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <path class="sprig-stem" d="M7 57C9 34 26 14 52 7" fill="none"/>
    <path class="sprig-curl" d="M14 14c6-5 13-2 13 4 0 5-6 7-9 4" fill="none"/>
    <g transform="translate(8 9)">
      <path class="sprig-leaf" d="${LEAF}" transform="rotate(-14)"/>
      <path class="sprig-leaf alt" d="${LEAF}" transform="rotate(20) scale(.92)"/>
      <path class="sprig-leaf" d="${LEAF}" transform="rotate(52) scale(.82)"/>
      <path class="sprig-leaf alt" d="${LEAF}" transform="rotate(84) scale(.72)"/>
    </g>
    <circle class="sprig-berry" cx="30" cy="12" r="2.6"/>
    <circle class="sprig-berry" cx="12" cy="31" r="2.6"/>
    <circle class="sprig-berry" cx="21" cy="20" r="2.1"/>
  </svg>`;
}

// ---------- attack / health / structure shields ----------

const SHIELD_BODY = `
  <path class="sh-fill" d="M24 2.5 42.5 7.8v18.4c0 12.6-7.9 20.6-18.5 24.8C13.4 46.8 5.5 38.8 5.5 26.2V7.8Z"/>
  <path class="sh-rim" d="M24 7.6 37.6 11.5v14.7c0 9.9-5.9 16.3-13.6 19.9-7.7-3.6-13.6-10-13.6-19.9V11.5Z" fill="none"/>
  <ellipse class="sh-shine" cx="16.5" cy="17" rx="5.5" ry="9" transform="rotate(-14 16.5 17)"/>`;

const SHIELD_ICONS = {
  // Vertical sword (the golden attack shield of the concept)
  atk: `
    <path class="sh-icon" d="M24 11.5 27.2 17v14.6h-6.4V17Z"/>
    <rect class="sh-icon-dark" x="15.8" y="31.6" width="16.4" height="3.6" rx="1.8"/>
    <rect class="sh-icon-dark" x="22.3" y="35.2" width="3.4" height="5.6" rx="1.2"/>
    <circle class="sh-icon" cx="24" cy="43.2" r="2.7"/>`,
  // Heart (the red health shield of the concept)
  hp: '<path class="sh-icon" d="M24 41.5C11.5 32.8 12.8 19.8 19.8 17.9c2.4-.6 4.2 1 4.2 3 0-2 1.8-3.6 4.2-3 7 1.9 8.3 14.9-4.2 23.6Z"/>',
  // Tower (structures do not attack, so no attack number)
  structure: `
    <path class="sh-icon" d="M16.5 43V17.5h3.4v-4h4.2v4h3.8v-4h4.2v4h3.4V43Z"/>
    <path class="sh-icon-dark" d="M21.4 43v-7.2a2.6 2.6 0 0 1 5.2 0V43Z"/>
    <circle class="sh-icon-dark" cx="24" cy="24" r="2.3"/>`,
} as const;

export type ShieldKind = keyof typeof SHIELD_ICONS;

/** Shaped shield with icon; fill and outlines come from style.css. */
export function shieldSvg(kind: ShieldKind): string {
  return `<svg class="cf-shield-svg" viewBox="0 0 48 54" aria-hidden="true" focusable="false">${SHIELD_BODY}${SHIELD_ICONS[kind]}</svg>`;
}

/** Event medallion: sparks on a gold background (the circle is CSS). */
export function eventBadgeSvg(): string {
  return `<svg class="cf-event-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M11 2.5 12.8 8.6 19 10.4 12.8 12.2 11 18.4 9.2 12.2 3 10.4 9.2 8.6Z"/>
    <path d="M18.6 14.8l.9 3 3 .9-3 .9-.9 3-.9-3-3-.9 3-.9Z"/>
  </svg>`;
}

// ---------- card back emblem ----------

/** Gold hexagon with tree and gem: card back matching the wood frame. */
export function cardBackEmblemSvg(): string {
  return `<svg class="cb-emblem" viewBox="0 0 80 98" aria-hidden="true" focusable="false">
    <path class="cb-hex-line" d="M40 3 73 21.5v37L40 77 7 58.5v-37Z"/>
    <path class="cb-hex-line inner" d="M40 9.5 67.5 25v30L40 70.5 12.5 55V25Z"/>
    <circle class="cb-canopy" cx="40" cy="31" r="13.5"/>
    <circle class="cb-canopy" cx="28.5" cy="40" r="9.5"/>
    <circle class="cb-canopy" cx="51.5" cy="40" r="9.5"/>
    <path class="cb-trunk" d="M40 42v19M40 52c-4 1-7 4-8.5 8M40 52c4 1 7 4 8.5 8" fill="none"/>
    <path class="cb-gem-shape" d="M40 80.5 47 88 40 95.5 33 88Z"/>
  </svg>`;
}
