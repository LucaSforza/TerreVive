// P2P multiplayer protocol tests (issue #5): redaction must never leak the
// opponent's hand/deck, illegal intents are rejected, handshake and deck
// validation, serialization roundtrip, host/guest sessions over a fake
// transport pair.
import { describe, expect, it } from 'vitest';
import { buildDeck } from '../src/model/cards';
import {
  PROTOCOL_VERSION,
  applyIntent,
  checkHello,
  createMatch,
  makeHello,
  makeRoomCode,
  normalizeRoomCode,
  redactState,
  toViewState,
  validateDeckPayload,
  type DeckPayload,
  type Intent,
  type NetMessage,
} from '../src/net/protocol';
import { GuestSession, HostSession } from '../src/net/session';
import type { Transport } from '../src/net/transport';

const fireDeck: DeckPayload = { name: 'Fire', element: 'fuoco', cards: buildDeck('fuoco') };
const waterDeck: DeckPayload = { name: 'Water', element: 'acqua', cards: buildDeck('acqua') };

function newMatch() {
  return createMatch(
    { nickname: 'Host', deck: fireDeck },
    { nickname: 'Guest', deck: waterDeck },
    12345,
  );
}

describe('state redaction', () => {
  it('guest view contains own hand but never host hand/deck contents', () => {
    const state = newMatch();
    const redacted = redactState(state, 1);
    expect(redacted.players[1].hand).toEqual(state.players[1].hand);
    expect(redacted.players[0].hand).toBeUndefined();
    expect(redacted.players[0].handCount).toBe(state.players[0].hand.length);
    expect(redacted.players[0].deckCount).toBe(state.players[0].deck.length);
    // Serialized payload must not contain the host's hand card ids as a hand,
    // nor the deck order: check the exact hand uids are absent.
    const wire = JSON.stringify(redacted);
    for (const card of state.players[0].hand) {
      expect(wire).not.toContain(`"uid":${card.uid},"defId":"${card.defId}"`);
    }
    expect(wire).not.toContain('rngState');
    expect(wire).not.toContain('"deck":');
  });

  it('host view redacts the guest symmetrically', () => {
    const state = newMatch();
    const redacted = redactState(state, 0);
    expect(redacted.players[0].hand).toEqual(state.players[0].hand);
    expect(redacted.players[1].hand).toBeUndefined();
  });

  it('toViewState rebuilds counts with placeholders and zeroed RNG', () => {
    const state = newMatch();
    const view = toViewState(redactState(state, 1), 1);
    expect(view.players[1].hand).toEqual(state.players[1].hand);
    expect(view.players[0].hand).toHaveLength(state.players[0].hand.length);
    expect(view.players[0].hand.every((c) => c.defId === '')).toBe(true);
    expect(view.players[0].deck).toHaveLength(state.players[0].deck.length);
    expect(view.rngState).toBe(0);
    expect(view.cells).toEqual(state.cells);
  });
});

describe('intent validation', () => {
  it('rejects intents out of turn', () => {
    const state = newMatch(); // host (0) starts
    expect(() => applyIntent(state, 1, { kind: 'end-turn' })).toThrow('not-your-turn');
    expect(() => applyIntent(state, 1, { kind: 'land-action', action: 'elixir' })).toThrow();
  });

  it('rejects illegal engine actions (land not adjacent, card not in hand)', () => {
    const state = newMatch();
    applyIntent(state, 0, { kind: 'land-action', action: 'two-neutral' });
    expect(() => applyIntent(state, 0, { kind: 'place-land', col: 0, row: 0 })).toThrow();
    expect(() => applyIntent(state, 0, { kind: 'play-card', handUid: 99999 })).toThrow();
    expect(() =>
      applyIntent(state, 0, { kind: 'move', from: { col: 3, row: 8 }, to: { col: 3, row: 7 } }),
    ).toThrow();
  });

  it('plays a full turn through intents and passes the turn', () => {
    const state = newMatch();
    applyIntent(state, 0, { kind: 'land-action', action: 'elixir' });
    applyIntent(state, 0, { kind: 'end-turn' });
    expect(state.turn).toBe(1);
    applyIntent(state, 1, { kind: 'land-action', action: 'draw' });
    applyIntent(state, 1, { kind: 'end-turn' });
    expect(state.turn).toBe(0);
  });

  it('intent serialization roundtrip', () => {
    const intents: Intent[] = [
      { kind: 'land-action', action: 'element' },
      { kind: 'place-land', col: 2, row: 7 },
      { kind: 'cancel-land' },
      { kind: 'play-card', handUid: 7, target: { col: 3, row: 4 } },
      { kind: 'play-card', handUid: 8 },
      { kind: 'move', from: { col: 1, row: 2 }, to: { col: 2, row: 2 } },
      { kind: 'attack', from: { col: 1, row: 2 }, target: { col: 3, row: 0 } },
      { kind: 'end-turn' },
    ];
    for (const intent of intents) {
      expect(JSON.parse(JSON.stringify(intent))).toEqual(intent);
    }
  });
});

describe('handshake and deck validation', () => {
  it('accepts a well-formed hello with a valid deck', () => {
    expect(checkHello(makeHello('Guest', waterDeck)).ok).toBe(true);
  });

  it('rejects protocol version mismatch', () => {
    const hello = { ...makeHello('Guest', waterDeck), protocol: PROTOCOL_VERSION + 1 };
    expect(checkHello(hello)).toEqual({ ok: false, reason: 'version-mismatch' });
  });

  it('rejects invalid decks (size, copies, legendary, wrong element, unknown)', () => {
    expect(validateDeckPayload({ ...waterDeck, cards: waterDeck.cards.slice(0, 27) })).toBe(false);
    const fourCopies = [...waterDeck.cards];
    fourCopies[0] = fourCopies[1];
    fourCopies[2] = fourCopies[1];
    fourCopies[3] = fourCopies[1];
    expect(validateDeckPayload({ ...waterDeck, cards: fourCopies })).toBe(false);
    const wrongElement = [...waterDeck.cards];
    wrongElement[0] = 'f-imp';
    expect(validateDeckPayload({ ...waterDeck, cards: wrongElement })).toBe(false);
    const unknown = [...waterDeck.cards];
    unknown[0] = 'x-nope';
    expect(validateDeckPayload({ ...waterDeck, cards: unknown })).toBe(false);
    expect(checkHello(makeHello('Guest', { ...waterDeck, cards: [] }))).toEqual({
      ok: false,
      reason: 'invalid-deck',
    });
  });

  it('board view in hello is informative only and never blocks', () => {
    expect(checkHello(makeHello('Guest', waterDeck, undefined, '2d')).ok).toBe(true);
    expect(checkHello(makeHello('Guest', waterDeck, undefined, '3d')).ok).toBe(true);
    const bogus = { ...makeHello('Guest', waterDeck), boardView: 'hologram' };
    expect(checkHello(bogus).ok).toBe(true); // ignored, not a mismatch
    expect(makeHello('Guest', waterDeck).boardView).toBeUndefined();
  });

  it('room codes are unambiguous and normalized', () => {
    const code = makeRoomCode(() => 0.5);
    expect(code).toHaveLength(6);
    expect(normalizeRoomCode(code.toLowerCase())).toBe(code);
    expect(normalizeRoomCode('ABC-123')).toBeNull(); // 1 is not in the alphabet
    expect(normalizeRoomCode('short')).toBeNull();
  });
});

// In-memory transport pair: messages are JSON round-tripped, like the wire.
class FakeTransport implements Transport {
  static registry = new Map<string, FakeTransport>();
  peer: FakeTransport | null = null;
  readonly id: string;
  private messageHandler: ((peerId: string, message: unknown) => void) | null = null;
  private joinHandler: ((peerId: string) => void) | null = null;
  private leaveHandler: ((peerId: string) => void) | null = null;

  constructor(id: string) {
    this.id = id;
    FakeTransport.registry.set(id, this);
  }
  send(peerId: string | null, message: unknown): void {
    const wire = JSON.parse(JSON.stringify(message)) as NetMessage;
    if (peerId !== null) {
      FakeTransport.registry.get(peerId)?.messageHandler?.(this.id, wire);
      return;
    }
    for (const other of FakeTransport.registry.values()) {
      if (other !== this) other.messageHandler?.(this.id, wire);
    }
  }
  onMessage(handler: (peerId: string, message: unknown) => void): void {
    this.messageHandler = handler;
  }
  onPeerJoin(handler: (peerId: string) => void): void {
    this.joinHandler = handler;
  }
  onPeerLeave(handler: (peerId: string) => void): void {
    this.leaveHandler = handler;
  }
  onError(): void {}
  leave(): void {
    this.peer?.leaveHandler?.(this.id);
  }
  connect(): void {
    if (this.peer) this.joinHandler?.(this.peer.id);
  }
}

function fakePair(): [FakeTransport, FakeTransport] {
  const a = new FakeTransport('host-peer');
  const b = new FakeTransport('guest-peer');
  a.peer = b;
  b.peer = a;
  return [a, b];
}

describe('host/guest sessions', () => {
  it('handshake starts the match, guest receives redacted state, intents flow', () => {
    const [hostT, guestT] = fakePair();
    const guestStates: unknown[] = [];
    const host = new HostSession(hostT, { nickname: 'Host', deck: fireDeck }, {
      onState: () => {},
      onEvent: () => {},
    });
    const guest = new GuestSession(guestT, { nickname: 'Guest', deck: waterDeck }, {
      onState: (s) => guestStates.push(s),
      onEvent: () => {},
    });
    guestT.connect(); // guest sees host, sends hello
    expect(host.state).not.toBeNull();
    expect(guest.sessionToken).toBeTruthy();
    expect(guestStates).toHaveLength(1);
    const first = guestStates[0] as ReturnType<typeof redactState>;
    expect(first.players[0].hand).toBeUndefined();
    expect(first.players[1].hand).toHaveLength(4);

    // Host plays its turn, guest then acts through intents.
    host.applyOwnIntent({ kind: 'land-action', action: 'two-neutral' });
    host.applyOwnIntent({ kind: 'place-land', col: 2, row: 8 });
    host.applyOwnIntent({ kind: 'place-land', col: 4, row: 8 });
    host.applyOwnIntent({ kind: 'end-turn' });
    expect(host.state!.turn).toBe(1);
    guest.sendIntent({ kind: 'land-action', action: 'elixir' });
    guest.sendIntent({ kind: 'end-turn' });
    expect(host.state!.turn).toBe(0);
    expect(guestStates.length).toBeGreaterThan(3);
  });

  it('host 3D + guest 2D (and vice versa): views stay local, intents flow', () => {
    for (const [hostView, guestView] of [['3d', '2d'], ['2d', '3d']] as const) {
      FakeTransport.registry.clear();
      const [hostT, guestT] = fakePair();
      const guestStates: unknown[] = [];
      const host = new HostSession(hostT, { nickname: 'Host', deck: fireDeck, boardView: hostView }, {
        onState: () => {},
        onEvent: () => {},
      });
      const guest = new GuestSession(guestT, { nickname: 'Guest', deck: waterDeck, boardView: guestView }, {
        onState: (s) => guestStates.push(s),
        onEvent: () => {},
      });
      guestT.connect();
      expect(host.state).not.toBeNull();
      // Each side only learns the other's view; nothing imposes it.
      expect(host.guestBoardView).toBe(guestView);
      expect(guest.hostBoardView).toBe(hostView);
      const first = guestStates[0] as ReturnType<typeof redactState>;
      expect(first.players[0].hand).toBeUndefined(); // redaction unchanged
      expect(JSON.stringify(first)).not.toContain('boardView');
      host.applyOwnIntent({ kind: 'land-action', action: 'elixir' });
      host.applyOwnIntent({ kind: 'end-turn' });
      guest.sendIntent({ kind: 'land-action', action: 'draw' });
      guest.sendIntent({ kind: 'end-turn' });
      expect(host.state!.turn).toBe(0);
    }
  });

  it('illegal guest intent is rejected and state resynced', () => {
    const [hostT, guestT] = fakePair();
    const events: string[] = [];
    const host = new HostSession(hostT, { nickname: 'Host', deck: fireDeck }, {
      onState: () => {},
      onEvent: () => {},
    });
    const guest = new GuestSession(guestT, { nickname: 'Guest', deck: waterDeck }, {
      onState: () => {},
      onEvent: (e) => events.push(e.kind),
    });
    guestT.connect();
    // Guest acts during host turn: rejected.
    guest.sendIntent({ kind: 'end-turn' });
    expect(events).toContain('rejected');
    expect(host.state!.turn).toBe(0);
  });

  it('guest reconnects with the session token and gets the state again', () => {
    const [hostT, guestT] = fakePair();
    const host = new HostSession(hostT, { nickname: 'Host', deck: fireDeck }, {
      onState: () => {},
      onEvent: () => {},
    });
    const guest = new GuestSession(guestT, { nickname: 'Guest', deck: waterDeck }, {
      onState: () => {},
      onEvent: () => {},
    });
    guestT.connect();
    host.applyOwnIntent({ kind: 'land-action', action: 'elixir' });
    const token = guest.sessionToken!;
    guest.close();
    expect(host.guestConnected).toBe(false);

    const guestT2 = new FakeTransport('guest-peer-2');
    guestT2.peer = hostT;
    hostT.peer = guestT2;
    const states: unknown[] = [];
    const guest2 = new GuestSession(
      guestT2,
      { nickname: 'Guest', deck: waterDeck },
      { onState: (s) => states.push(s), onEvent: () => {} },
      token,
    );
    guestT2.connect();
    expect(host.guestConnected).toBe(true);
    expect(states).toHaveLength(1);
    expect(guest2.sessionToken).toBe(token);
    // Same match, not a new one: land action already used.
    expect(host.state!.landActionUsed).toBe(true);
  });

  it('a second guest without the token is turned away (room full)', () => {
    const [hostT, guestT] = fakePair();
    new HostSession(hostT, { nickname: 'Host', deck: fireDeck }, {
      onState: () => {},
      onEvent: () => {},
    });
    const guest = new GuestSession(guestT, { nickname: 'Guest', deck: waterDeck }, {
      onState: () => {},
      onEvent: () => {},
    });
    guestT.connect();
    expect(guest.sessionToken).toBeTruthy();

    const intruderT = new FakeTransport('intruder');
    intruderT.peer = hostT;
    const events: string[] = [];
    const intruder = new GuestSession(intruderT, { nickname: 'Eve', deck: waterDeck }, {
      onState: () => events.push('state'),
      onEvent: (e) => events.push(e.kind),
    });
    intruderT.connect();
    expect(events).toContain('host-left');
    expect(events).not.toContain('state');
    expect(intruder.sessionToken).toBeNull();
  });
});
