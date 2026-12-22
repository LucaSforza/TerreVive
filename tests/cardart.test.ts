import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/model/cards';
import { CARD_ART, cardArtUrl, hasCardArt } from '../src/cardart';

describe('card illustrations', () => {
  it('all 79 cards have their illustration, with no extras', () => {
    expect(CARDS).toHaveLength(79);
    expect(Object.keys(CARD_ART).sort()).toEqual(CARDS.map((c) => c.id).sort());
    for (const card of CARDS) {
      expect(hasCardArt(card.id), card.id).toBe(true);
      expect(cardArtUrl(card.id), card.id).toBeTruthy();
    }
  });
});
