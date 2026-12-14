// Follow-ups from the PR #6 review: untrusted wire input is validated before
// it reaches the engine or the UI, mutual quick-match challenges resolve to
// exactly one host, and a reconnecting guest cannot swap its deck.
import { afterEach, describe, expect, it } from 'vitest';
import { buildDeck } from '../src/model/cards';
import { LobbyClient, type LobbyPlayer } from '../src/net/lobby';
import {
  GAME_VERSION,
  PROTOCOL_VERSION,
  applyIntent,
  checkHello,
  createMatch,
  isValidIntent,
  makeHello,
  type DeckPayload,
  type Intent,
} from '../src/net/protocol';
import { GuestSession, HostSession } from '../src/net/session';
import type { Transport } from '../src/net/transport';

const fireDeck: DeckPayload = { name: 'Fire', element: 'fuoco', cards: buildDeck('fuoco') };
const waterDeck: DeckPayload = { name: 'Water', element: 'acqua', cards: buildDeck('acqua') };
const natureDeck: DeckPayload = { name: 'Nature', element: 'natura', cards: buildDeck('natura') };

describe('intent shape validation', () => {
  it('rejects unknown land actions instead of treating them as element land', () => {
    const state = createMatch({ nickname: 'H', deck: fireDeck }, { nickname: 'G', deck: waterDeck }, 1);
    const bad = { kind: 'land-action', action: 'lol' } as unknown as Intent;
    expect(isValidIntent(bad)).toBe(false);
    expect(() => applyIntent(state, 0, bad)).toThrow('malformed-intent');
    expect(state.landActionUsed).toBe(false);
    expect(state.pendingLand).toBeNull();
  });

  it('rejects non-integer coordinates and uids', () => {
    const cases: unknown[] = [
      { kind: 'place-land', col: '1', row: 2 },
      { kind: 'play-card', handUid: 1.5 },
      { kind: 'play-card', handUid: 1, target: { col: 1 } },
      { kind: 'move', from: { col: 0, row: 0 }, to: null },
      { kind: 'attack', from: { col: 0, row: 0 } },
      { kind: 'nope' },
      null,
    ];
    for (const c of cases) expect(isValidIntent(c)).toBe(false);
  });

  it('accepts every well-formed intent kind', () => {
    const ok: Intent[] = [
      { kind: 'land-action', action: 'elixir' },
      { kind: 'place-land', col: 1, row: 2 },
      { kind: 'cancel-land' },
      { kind: 'play-card', handUid: 3 },
      { kind: 'play-card', handUid: 3, target: { col: 0, row: 1 } },
      { kind: 'move', from: { col: 0, row: 0 }, to: { col: 1, row: 0 } },
      { kind: 'attack', from: { col: 0, row: 0 }, target: { col: 1, row: 0 } },
      { kind: 'end-turn' },
    ];
    for (const i of ok) expect(isValidIntent(i)).toBe(true);
  });
});

describe('handshake', () => {
  it('rejects a different game version', () => {
    const hello = { ...makeHello('G', waterDeck), gameVersion: `${GAME_VERSION}-old` };
    expect(checkHello(hello)).toEqual({ ok: false, reason: 'version-mismatch' });
  });

  it('rejects an unknown deck element', () => {
    const hello = makeHello('G', { ...waterDeck, element: 'plasma' as never });
    expect(checkHello(hello)).toEqual({ ok: false, reason: 'invalid-deck' });
  });
});

// ---------- in-memory transports ----------

type Handler = (peerId: string, message: unknown) => void;

/** Network where every delivery is queued until flush(): lets messages cross. */
class QueuedNet {
  private nodes = new Map<string, QueuedTransport>();
  private queue: Array<() => void> = [];
  add(id: string): QueuedTransport {
    const t = new QueuedTransport(id, this);
    this.nodes.set(id, t);
    return t;
  }
  deliver(from: string, to: string | null, message: unknown): void {
    const wire = JSON.parse(JSON.stringify(message)) as unknown;
    for (const [id, node] of this.nodes) {
      if (id === from || (to !== null && id !== to)) continue;
      this.queue.push(() => node.handler?.(from, wire));
    }
  }
  flush(): void {
    while (this.queue.length) this.queue.shift()!();
  }
}

class QueuedTransport implements Transport {
  handler: Handler | null = null;
  constructor(
    readonly id: string,
    private net: QueuedNet,
  ) {}
  send(peerId: string | null, message: unknown): void {
    this.net.deliver(this.id, peerId, message);
  }
  onMessage(handler: Handler): void {
    this.handler = handler;
  }
  onPeerJoin(): void {}
  onPeerLeave(): void {}
  onError(): void {}
  leave(): void {}
}

const lobbies: LobbyClient[] = [];
afterEach(() => {
  while (lobbies.length) lobbies.pop()!.close();
});

function lobby(net: QueuedNet, id: string, nickname: string) {
  const accepted: Array<{ roomCode: string; role: 'host' | 'guest' }> = [];
  const players: LobbyPlayer[][] = [];
  const client = new LobbyClient(
    net.add(id),
    { nickname, element: 'fuoco' },
    {
      onPlayers: (p) => players.push(p),
      onChallenge: () => {},
      onAccepted: (roomCode, _from, role) => accepted.push({ roomCode, role }),
      onDeclined: () => {},
      onError: () => {},
    },
  );
  lobbies.push(client);
  return { client, accepted, players };
}

describe('lobby', () => {
  it('ignores presence with an unknown element, status or protocol', () => {
    const net = new QueuedNet();
    const a = lobby(net, 'a', 'Alice');
    const evil = net.add('evil');
    evil.send(null, { type: 'presence', nickname: 'Eve', element: 'x', protocol: PROTOCOL_VERSION, status: 'idle' });
    evil.send(null, { type: 'presence', nickname: 'Eve', element: 'fuoco', protocol: PROTOCOL_VERSION, status: 'hacked' });
    evil.send(null, { type: 'presence', nickname: 'Eve', element: 'fuoco', protocol: String(PROTOCOL_VERSION), status: 'idle' });
    net.flush();
    expect(a.client.list()).toHaveLength(0);
  });

  it('two crossing quick matches end with exactly one host and one guest in the same room', () => {
    const net = new QueuedNet();
    const a = lobby(net, 'a', 'Alice');
    const b = lobby(net, 'b', 'Bob');
    a.client.setStatus('looking');
    b.client.setStatus('looking');
    net.flush(); // presences
    expect(a.client.quickMatch()).toBe(true);
    expect(b.client.quickMatch()).toBe(true);
    net.flush(); // both challenges cross, then the single accept
    net.flush();
    const all = [...a.accepted, ...b.accepted];
    expect(all).toHaveLength(2);
    expect(all.map((x) => x.role).sort()).toEqual(['guest', 'host']);
    expect(a.accepted).toHaveLength(1);
    expect(b.accepted).toHaveLength(1);
    expect(a.accepted[0].roomCode).toBe(b.accepted[0].roomCode);
  });

  it('ignores a challenge-accept with a malformed room code', () => {
    const net = new QueuedNet();
    const a = lobby(net, 'a', 'Alice');
    const evil = net.add('evil');
    evil.send(null, { type: 'presence', nickname: 'Eve', element: 'fuoco', protocol: PROTOCOL_VERSION, status: 'idle' });
    net.flush();
    expect(a.client.challenge('evil')).toBe(true);
    evil.send('a', { type: 'challenge-accept', roomCode: '../../x' });
    net.flush();
    expect(a.accepted).toHaveLength(0);
  });
});

// ---------- reconnect keeps the original deck ----------

class DirectTransport implements Transport {
  peer: DirectTransport | null = null;
  private msg: Handler | null = null;
  private join: ((id: string) => void) | null = null;
  private leaveH: ((id: string) => void) | null = null;
  constructor(readonly id: string) {}
  send(_peerId: string | null, message: unknown): void {
    this.peer?.msg?.(this.id, JSON.parse(JSON.stringify(message)));
  }
  onMessage(h: Handler): void {
    this.msg = h;
  }
  onPeerJoin(h: (id: string) => void): void {
    this.join = h;
  }
  onPeerLeave(h: (id: string) => void): void {
    this.leaveH = h;
  }
  onError(): void {}
  leave(): void {
    this.peer?.leaveH?.(this.id);
  }
  connect(): void {
    if (this.peer) this.join?.(this.peer.id);
  }
}

describe('reconnect', () => {
  it('a reconnecting guest cannot swap its deck for the rematch', () => {
    const hostT = new DirectTransport('host');
    const guestT = new DirectTransport('guest');
    hostT.peer = guestT;
    guestT.peer = hostT;
    const host = new HostSession(hostT, { nickname: 'Host', deck: fireDeck }, { onState: () => {}, onEvent: () => {} });
    const guest = new GuestSession(guestT, { nickname: 'Guest', deck: waterDeck }, { onState: () => {}, onEvent: () => {} });
    guestT.connect();
    const token = guest.sessionToken!;
    guest.close();

    const guestT2 = new DirectTransport('guest-2');
    guestT2.peer = hostT;
    hostT.peer = guestT2;
    const guest2 = new GuestSession(
      guestT2,
      { nickname: 'Guest', deck: natureDeck },
      { onState: () => {}, onEvent: () => {} },
      token,
    );
    guestT2.connect();
    expect(host.guestConnected).toBe(true);
    host.voteRematch();
    guest2.voteRematch();
    expect(host.state!.players[1].element).toBe('acqua');
  });
});
