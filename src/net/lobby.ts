// Public lobby: ephemeral presence and challenges, no server, no accounts.
//
// Everyone in the lobby room announces {nickname, deck element, protocol,
// status} every few seconds; entries expire when announcements stop.
// A challenge carries no room yet: if accepted, the *accepter* creates the
// private match room and sends its code back, the challenger joins as guest.
// Quick match = challenge the first free player who is also looking, with
// auto-accept between two quick-matching players.
//
// Anti-spam is deliberately light (friendly matches): outgoing challenges
// are rate-limited, incoming ones from blocked nicknames are ignored, and
// the block list lives only in this browser's localStorage.
import type { Element } from '../model/cards';
import { PROTOCOL_VERSION, isElement, makeRoomCode, makeSessionToken, normalizeRoomCode } from './protocol';
import type { Transport } from './transport';

export type LobbyStatus = 'idle' | 'looking' | 'busy';
const LOBBY_STATUSES: readonly LobbyStatus[] = ['idle', 'looking', 'busy'];

export interface LobbyPlayer {
  peerId: string;
  nickname: string;
  element: Element;
  protocol: number;
  status: LobbyStatus;
  lastSeen: number;
}

export type LobbyMessage =
  | {
      type: 'presence';
      nickname: string;
      element: Element;
      protocol: number;
      status: LobbyStatus;
    }
  | {
      type: 'challenge';
      nickname: string;
      element: Element;
      quick: boolean;
      /** Random per-client value: breaks the tie when two challenges cross. */
      nonce: string;
    }
  | { type: 'challenge-accept'; roomCode: string }
  | { type: 'challenge-decline' };

export const PRESENCE_INTERVAL_MS = 3000;
export const PRESENCE_EXPIRY_MS = 9000;
export const CHALLENGE_COOLDOWN_MS = 5000;

const BLOCK_KEY = 'terre-vive-blocked-nicknames';

export function loadBlocked(): string[] {
  try {
    const raw = localStorage.getItem(BLOCK_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveBlocked(blocked: string[]): void {
  try {
    localStorage.setItem(BLOCK_KEY, JSON.stringify(blocked));
  } catch {
    // Storage unavailable: blocking simply does not persist.
  }
}

export interface LobbyCallbacks {
  onPlayers(players: LobbyPlayer[]): void;
  onChallenge(from: LobbyPlayer, quick: boolean): void;
  /** Our challenge was accepted: join this room as guest. */
  onAccepted(roomCode: string, from: LobbyPlayer | null, role: 'host' | 'guest'): void;
  onDeclined(from: LobbyPlayer | null): void;
  onError(message: string): void;
}

export class LobbyClient {
  private players = new Map<string, LobbyPlayer>();
  private status: LobbyStatus = 'idle';
  private lastChallengeAt = 0;
  private pendingChallengeTo: string | null = null;
  private readonly nonce = makeSessionToken();
  private announceTimer: number | null = null;
  private sweepTimer: number | null = null;
  blocked: string[] = loadBlocked();

  constructor(
    private transport: Transport,
    private me: { nickname: string; element: Element },
    private callbacks: LobbyCallbacks,
  ) {
    transport.onMessage((peerId, raw) => this.handle(peerId, raw as LobbyMessage));
    transport.onPeerLeave((peerId) => {
      if (this.players.delete(peerId)) this.emit();
    });
    transport.onError((message) => callbacks.onError(message));
    this.announce();
    this.announceTimer = globalThis.setInterval(() => this.announce(), PRESENCE_INTERVAL_MS) as unknown as number;
    this.sweepTimer = globalThis.setInterval(() => this.sweep(), PRESENCE_INTERVAL_MS) as unknown as number;
  }

  setIdentity(nickname: string, element: Element): void {
    this.me = { nickname, element };
    this.announce();
  }

  setStatus(status: LobbyStatus): void {
    this.status = status;
    this.announce();
  }

  get currentStatus(): LobbyStatus {
    return this.status;
  }

  list(): LobbyPlayer[] {
    return [...this.players.values()]
      .filter((p) => !this.blocked.includes(p.nickname))
      .sort((a, b) => a.nickname.localeCompare(b.nickname));
  }

  private emit(): void {
    this.callbacks.onPlayers(this.list());
  }

  private announce(): void {
    const message: LobbyMessage = {
      type: 'presence',
      nickname: this.me.nickname,
      element: this.me.element,
      protocol: PROTOCOL_VERSION,
      status: this.status,
    };
    this.transport.send(null, message);
  }

  private sweep(): void {
    const now = Date.now();
    let changed = false;
    for (const [peerId, player] of this.players) {
      if (now - player.lastSeen > PRESENCE_EXPIRY_MS) {
        this.players.delete(peerId);
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  /** Sends a challenge. Returns false when rate-limited or target invalid. */
  challenge(peerId: string, quick = false): boolean {
    const now = Date.now();
    if (now - this.lastChallengeAt < CHALLENGE_COOLDOWN_MS) return false;
    const target = this.players.get(peerId);
    if (!target || target.protocol !== PROTOCOL_VERSION || target.status === 'busy') return false;
    this.lastChallengeAt = now;
    this.pendingChallengeTo = peerId;
    const message: LobbyMessage = {
      type: 'challenge',
      nickname: this.me.nickname,
      element: this.me.element,
      quick,
      nonce: this.nonce,
    };
    this.transport.send(peerId, message);
    return true;
  }

  /** Quick match: challenge the first free player who is also looking. */
  quickMatch(): boolean {
    const target = this.list().find(
      (p) => p.status === 'looking' && p.protocol === PROTOCOL_VERSION,
    );
    if (!target) return false;
    return this.challenge(target.peerId, true);
  }

  /** Accepts a challenge: we host, so we create the room code. */
  acceptChallenge(peerId: string): string {
    const roomCode = makeRoomCode();
    const message: LobbyMessage = { type: 'challenge-accept', roomCode };
    this.transport.send(peerId, message);
    // We are now committed to this match: a late accept of an outgoing
    // challenge must not pull us into a second room.
    this.pendingChallengeTo = null;
    this.setStatus('busy');
    return roomCode;
  }

  declineChallenge(peerId: string): void {
    const message: LobbyMessage = { type: 'challenge-decline' };
    this.transport.send(peerId, message);
  }

  block(nickname: string): void {
    if (!this.blocked.includes(nickname)) {
      this.blocked = [...this.blocked, nickname];
      saveBlocked(this.blocked);
      this.emit();
    }
  }

  private handle(peerId: string, message: LobbyMessage): void {
    if (!message || typeof message !== 'object') return;
    switch (message.type) {
      case 'presence': {
        // Untrusted input from any lobby peer: one bad field must not break
        // rendering for everyone (e.g. an unknown element).
        if (
          typeof message.nickname !== 'string' ||
          !isElement(message.element) ||
          typeof message.protocol !== 'number' ||
          !LOBBY_STATUSES.includes(message.status)
        ) {
          return;
        }
        this.players.set(peerId, {
          peerId,
          nickname: message.nickname.slice(0, 24),
          element: message.element,
          protocol: message.protocol,
          status: message.status,
          lastSeen: Date.now(),
        });
        this.emit();
        return;
      }
      case 'challenge': {
        if (typeof message.nickname !== 'string' || !isElement(message.element)) return;
        const nickname = message.nickname.slice(0, 24);
        if (this.blocked.includes(nickname)) return;
        if (this.status === 'busy') {
          this.declineChallenge(peerId);
          return;
        }
        // Mutual challenge (typically two quick matches crossing): exactly one
        // side must host. The lower nonce hosts; the other ignores the incoming
        // challenge and waits for the accept of its own pending one.
        if (this.pendingChallengeTo === peerId) {
          if (typeof message.nonce !== 'string' || this.nonce > message.nonce) return;
          const roomCode = this.acceptChallenge(peerId);
          this.callbacks.onAccepted(roomCode, this.players.get(peerId) ?? null, 'host');
          return;
        }
        const from: LobbyPlayer = this.players.get(peerId) ?? {
          peerId,
          nickname,
          element: message.element,
          protocol: PROTOCOL_VERSION,
          status: 'idle',
          lastSeen: Date.now(),
        };
        // Two quick-matching players accept each other automatically.
        if (message.quick && this.status === 'looking') {
          const roomCode = this.acceptChallenge(peerId);
          this.callbacks.onAccepted(roomCode, from, 'host');
          return;
        }
        this.callbacks.onChallenge(from, message.quick);
        return;
      }
      case 'challenge-accept': {
        if (peerId !== this.pendingChallengeTo) return;
        const roomCode = typeof message.roomCode === 'string' ? normalizeRoomCode(message.roomCode) : null;
        if (!roomCode) return;
        this.pendingChallengeTo = null;
        this.setStatus('busy');
        this.callbacks.onAccepted(roomCode, this.players.get(peerId) ?? null, 'guest');
        return;
      }
      case 'challenge-decline': {
        if (peerId !== this.pendingChallengeTo) return;
        this.pendingChallengeTo = null;
        this.callbacks.onDeclined(this.players.get(peerId) ?? null);
        return;
      }
      default:
        return;
    }
  }

  close(): void {
    if (this.announceTimer !== null) globalThis.clearInterval(this.announceTimer);
    if (this.sweepTimer !== null) globalThis.clearInterval(this.sweepTimer);
    this.transport.leave();
  }
}
