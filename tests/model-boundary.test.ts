import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildDeck } from '../src/model/cards';
import { GameSession } from '../src/model/session';

const MODEL_DIR = join(process.cwd(), 'src/model');
const FORBIDDEN = [
  /from\s+['"](three|.*scene3d|.*\/view\/|.*storage|.*i18n|.*audio|.*cardart)['"]/,
  /\b(document|window|localStorage|sessionStorage|navigator)\b/,
  /\bsetTimeout\b|\bsetInterval\b/,
];

describe('model boundary', () => {
  it('src/model imports no frontend technology', () => {
    for (const file of readdirSync(MODEL_DIR).filter((f) => f.endsWith('.ts'))) {
      const src = readFileSync(join(MODEL_DIR, file), 'utf8');
      for (const pattern of FORBIDDEN) {
        expect(src, `${file} matches ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  it('GameSession drives a match and redacts snapshots', () => {
    const session = GameSession.start(
      [
        { name: 'A', element: 'fuoco', deck: buildDeck('fuoco') },
        { name: 'B', element: 'acqua', deck: buildDeck('acqua') },
      ],
      42,
    );
    session.apply(0, { kind: 'land-action', action: 'elixir' });
    session.apply(0, { kind: 'end-turn' });
    expect(session.turn).toBe(1);
    const snap = session.snapshot(0);
    expect(snap.players[0].hand).toBeDefined();
    expect(snap.players[1].hand).toBeUndefined();
    expect(snap.players[1].handCount).toBeGreaterThan(0);
    expect(() => session.apply(0, { kind: 'end-turn' })).toThrow();
  });
});
