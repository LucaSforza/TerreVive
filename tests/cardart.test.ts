import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/cards';
import { CARD_ART, cardArtUrl, hasCardArt } from '../src/cardart';

describe('illustrazioni delle carte', () => {
  it('tutte le 69 carte hanno la loro illustrazione, senza extra', () => {
    expect(CARDS).toHaveLength(69);
    expect(Object.keys(CARD_ART).sort()).toEqual(CARDS.map((c) => c.id).sort());
    for (const card of CARDS) {
      expect(hasCardArt(card.id), card.id).toBe(true);
      expect(cardArtUrl(card.id), card.id).toBeTruthy();
    }
  });
});
