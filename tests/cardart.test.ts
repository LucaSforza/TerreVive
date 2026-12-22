import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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

  it('every file is a real WebP image, not text or a truncated download', () => {
    const dir = join(process.cwd(), 'src/assets/cards');
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.webp'))) {
      const bytes = readFileSync(join(dir, file));
      expect(bytes.toString('latin1', 0, 4), file).toBe('RIFF');
      expect(bytes.toString('latin1', 8, 12), file).toBe('WEBP');
      expect(bytes.readUInt32LE(4) + 8, file).toBe(bytes.length);
    }
  });
});
