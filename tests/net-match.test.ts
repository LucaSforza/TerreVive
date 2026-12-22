// Whole online matches through HostSession/GuestSession, with random legal
// moves on both sides: the guest must always see the host's board, never the
// host's cards, and every match must reach the same winner on both sides.
import { describe, expect, it } from 'vitest';
import { buildDeck, CARD_BY_ID, CARDS, type Element } from '../src/model/cards';
import {
  attackTargets, cardPlayable, eventNeedsTarget, eventTargets, legalLandCells, moveTargets, summonCells, type GameState,
} from '../src/model/engine';
import type { Intent } from '../src/model/intents';
import { toViewState, type NetMessage, type RedactedState } from '../src/net/protocol';
import { GuestSession, HostSession } from '../src/net/session';
import type { Transport } from '../src/net/transport';

/** Two transports joined by a wire that serializes everything. */
function wire(): { host: Transport; guest: Transport; connect(): void; toGuest: string[] } {
  type End = Transport & { message?: (id: string, m: unknown) => void; join?: (id: string) => void };
  const toGuest: string[] = [];
  const end = (id: string, other: () => End, log?: string[]): End => ({
    send(_peer, message) {
      const text = JSON.stringify(message);
      log?.push(text);
      other().message?.(id, JSON.parse(text) as NetMessage);
    },
    onMessage(h) { this.message = h; },
    onPeerJoin(h) { this.join = h; },
    onPeerLeave() {},
    onError() {},
    leave() {},
  });
  const host: End = end('host', () => guest, toGuest);
  const guest: End = end('guest', () => host);
  return { host, guest, toGuest, connect: () => { host.join?.('guest'); guest.join?.('host'); } };
}

const at = (c: { col: number; row: number }) => ({ col: c.col, row: c.row });

/** Everything `me` may legally do, computed only from what `me` can see. */
function legalIntents(view: GameState, me: number): Intent[] {
  if (view.pendingLand) {
    const cells = legalLandCells(view, me);
    return cells.length ? cells.map((c) => ({ kind: 'place-land', ...at(c) })) : [{ kind: 'cancel-land' }];
  }
  const out: Intent[] = [];
  if (!view.landActionUsed) for (const action of ['two-neutral', 'element', 'elixir'] as const) out.push({ kind: 'land-action', action });
  for (const card of view.players[me].hand) {
    const def = CARD_BY_ID[card.defId];
    if (!cardPlayable(view, me, def)) continue;
    const targets = def.effect ? eventTargets(view, me, def.effect) : summonCells(view, me, def);
    if (def.effect && !eventNeedsTarget(def.effect)) out.push({ kind: 'play-card', handUid: card.uid });
    for (const t of targets) out.push({ kind: 'play-card', handUid: card.uid, target: at(t) });
  }
  for (const cell of view.cells) {
    if (cell.occupant?.owner !== me) continue;
    for (const t of moveTargets(view, cell.col, cell.row)) out.push({ kind: 'move', from: at(cell), to: at(t) });
    for (const t of attackTargets(view, cell.col, cell.row)) out.push({ kind: 'attack', from: at(cell), target: at(t) });
  }
  return out;
}

function randomDeck(element: Element, random: () => number): string[] {
  const pool = CARDS.filter((c) => c.element === element || c.element === 'neutra').flatMap((c) => Array<string>(c.legendary ? 1 : 3).fill(c.id));
  return Array.from({ length: 28 }, () => pool.splice(Math.floor(random() * pool.length), 1)[0]);
}

describe('whole online matches', () => {
  it('two rematches in a row, each one a new match on both sides', () => {
    const net = wire();
    let guestState: RedactedState | null = null;
    const deck = { name: 'a', element: 'fuoco' as const, cards: buildDeck('fuoco') };
    const host = new HostSession(net.host, { nickname: 'QA-A', deck }, { onState: () => {}, onEvent: () => {} });
    const guest = new GuestSession(net.guest, { nickname: 'QA-B', deck }, { onState: (s) => { guestState = s; }, onEvent: () => {} });
    net.connect();
    for (let n = 0; n < 2; n++) {
      const finished = host.state!;
      finished.winner = 0;
      host.voteRematch();
      expect(host.state).toBe(finished); // one vote is not enough
      guest.voteRematch();
      expect(host.state).not.toBe(finished);
      expect(guestState!.winner).toBeNull();
      expect(guestState!.turnCount).toBe(host.state!.turnCount);
    }
  });

  it('random legal play: same board, hidden hands, same winner, on many decks', () => {
    const elements: Element[] = ['fuoco', 'acqua', 'natura', 'deserto'];
    const seen = new Set<string>();
    let seed = 1;
    const random = (): number => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    for (let match = 0; match < 24; match++) {
      seed = match * 7919 + 1;
      const [a, b] = [elements[match % 4], elements[(match >> 2) % 4]];
      const net = wire();
      let guestState: RedactedState | null = null;
      const rejected: string[] = [];
      const host = new HostSession(net.host, { nickname: 'QA-A', deck: { name: 'a', element: a, cards: match < 4 ? buildDeck(a) : randomDeck(a, random) } }, { onState: () => {}, onEvent: () => {} });
      const guest = new GuestSession(net.guest, { nickname: 'QA-B', deck: { name: 'b', element: b, cards: match < 4 ? buildDeck(b) : randomDeck(b, random) } }, {
        onState: (s) => { guestState = s; },
        onEvent: (e) => { if (e.kind === 'rejected') rejected.push(e.errorKey); },
      });
      net.connect();
      expect(host.state).not.toBeNull();
      for (let step = 0; step < 6000 && host.state!.winner === null; step++) {
        const truth = host.state!;
        const view: GameState = truth.turn === 0 ? truth : toViewState(guestState!, 1);
        const options = legalIntents(view, truth.turn);
        const intent: Intent = options.length === 0 || (!view.pendingLand && random() < 0.12)
          ? { kind: view.pendingLand ? 'cancel-land' : 'end-turn' }
          : options[Math.floor(random() * options.length)];
        if (intent.kind === 'play-card') seen.add(view.players[truth.turn].hand.find((h) => h.uid === intent.handUid)!.defId);
        if (truth.turn === 0) host.applyOwnIntent(intent);
        else guest.sendIntent(intent);
        expect(rejected).toEqual([]);
        expect(guestState!.cells).toEqual(JSON.parse(JSON.stringify(host.state!.cells)));
        expect(guestState!.players.map((p) => p.hp)).toEqual(host.state!.players.map((p) => p.hp));
        expect(guestState!.players[0].hand).toBeUndefined();
        expect(guestState!.players[1].hand).toEqual(host.state!.players[1].hand);
      }
      expect(host.state!.winner).not.toBeNull();
      expect(guestState!.winner).toBe(host.state!.winner);
      // Nothing the guest ever received holds the host's hand, a deck or the seed.
      for (const text of net.toGuest) {
        const message = JSON.parse(text) as NetMessage;
        if (message.type !== 'state') continue;
        expect(JSON.stringify(message.state)).not.toContain('rngState');
        for (const p of message.state.players) expect(Array.isArray((p as { deck?: unknown }).deck)).toBe(false);
      }
    }
    // Between prebuilt and random decks, nearly every card went over the wire.
    for (const id of ['n-cartografa', 'n-ariete', 'f-minatore', 'f-cometa', 'a-rana', 'a-corrente', 'v-ape', 'v-germoglio', 'd-rabdomante', 'd-verme']) {
      expect(seen.has(id), id).toBe(true);
    }
  }, 60_000);
});
