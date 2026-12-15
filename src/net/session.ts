// Host and guest match sessions on top of a Transport.
//
// HostSession owns the authoritative GameState. GuestSession holds only the
// redacted view it receives. Both are transport-agnostic and unit-testable
// with an in-memory transport pair.
import type { GameState } from '../model/engine';
import { LocalizedError } from '../i18n';
import {
  applyIntent,
  checkHello,
  createMatch,
  makeHello,
  makeSessionToken,
  boardViewPref,
  redactState,
  type BoardViewPref,
  type DeckPayload,
  type Intent,
  type NetMessage,
  type RedactedState,
} from './protocol';
import type { Transport } from './transport';

export type SessionEvent =
  | { kind: 'guest-joined'; nickname: string; boardView?: BoardViewPref }
  | { kind: 'guest-reconnected'; nickname: string; boardView?: BoardViewPref }
  | { kind: 'guest-left' }
  | { kind: 'host-left'; reason: string }
  | { kind: 'rejected'; errorKey: string }
  | { kind: 'rematch-vote' }
  | { kind: 'error'; message: string };

export interface HostCallbacks {
  /** Authoritative state changed (own action or guest intent): re-render. */
  onState(state: GameState): void;
  onEvent(event: SessionEvent): void;
}

export class HostSession {
  state: GameState | null = null;
  guestNickname: string | null = null;
  /** Guest's declared board view, informative only: never imposed back. */
  guestBoardView: BoardViewPref | undefined;
  private guestPeerId: string | null = null;
  private guestDeck: DeckPayload | null = null;
  private sessionToken: string | null = null;
  private rematchVotes = { host: false, guest: false };
  private closed = false;

  constructor(
    private transport: Transport,
    private me: { nickname: string; deck: DeckPayload; boardView?: BoardViewPref },
    private callbacks: HostCallbacks,
  ) {
    transport.onMessage((peerId, raw) => this.handle(peerId, raw as NetMessage));
    transport.onPeerLeave((peerId) => {
      if (peerId === this.guestPeerId) {
        // Keep state and token: the guest may reconnect with the same code.
        this.guestPeerId = null;
        this.callbacks.onEvent({ kind: 'guest-left' });
      }
    });
    transport.onError((message) => this.callbacks.onEvent({ kind: 'error', message }));
  }

  get guestConnected(): boolean {
    return this.guestPeerId !== null;
  }

  private send(peerId: string, message: NetMessage): void {
    this.transport.send(peerId, message);
  }

  private broadcastState(): void {
    if (!this.state || !this.guestPeerId) return;
    this.send(this.guestPeerId, { type: 'state', state: redactState(this.state, 1) });
  }

  private handle(peerId: string, message: NetMessage): void {
    if (this.closed || !message || typeof message !== 'object') return;
    switch (message.type) {
      case 'hello': {
        const check = checkHello(message.hello);
        if (!check.ok) {
          this.send(peerId, {
            type: 'leave',
            reason: check.reason === 'invalid-deck' ? 'invalid-deck' : 'version-mismatch',
          });
          return;
        }
        const hello = message.hello;
        const isReconnect =
          this.state !== null &&
          this.sessionToken !== null &&
          hello.sessionToken === this.sessionToken;
        if (this.state && !isReconnect) {
          this.send(peerId, { type: 'leave', reason: 'room-full' });
          return;
        }
        this.guestPeerId = peerId;
        this.guestBoardView = boardViewPref(hello.boardView);
        if (!isReconnect) {
          // On reconnect keep the deck the match was created with: a rematch
          // must not pick up a different deck sent in the new hello.
          this.guestNickname = hello.nickname;
          this.guestDeck = hello.deck;
          this.sessionToken = makeSessionToken();
          this.state = createMatch(this.me, { nickname: hello.nickname, deck: hello.deck });
          this.rematchVotes = { host: false, guest: false };
        }
        this.send(peerId, {
          type: 'welcome',
          hostNickname: this.me.nickname,
          hostElement: this.me.deck.element,
          yourIndex: 1,
          sessionToken: this.sessionToken!,
          ...(boardViewPref(this.me.boardView) ? { hostBoardView: this.me.boardView } : {}),
        });
        this.broadcastState();
        this.callbacks.onState(this.state!);
        this.callbacks.onEvent({
          kind: isReconnect ? 'guest-reconnected' : 'guest-joined',
          nickname: hello.nickname,
          boardView: this.guestBoardView,
        });
        return;
      }
      case 'intent': {
        if (peerId !== this.guestPeerId || !this.state) return;
        try {
          applyIntent(this.state, 1, message.intent);
        } catch (err) {
          const error =
            err instanceof LocalizedError
              ? { key: err.key, params: err.params }
              : { key: 'common.invalidAction' as const };
          this.send(peerId, { type: 'rejected', error });
          // Resync the guest with the authoritative state after a rejection.
          this.broadcastState();
          return;
        }
        this.broadcastState();
        this.callbacks.onState(this.state);
        return;
      }
      case 'rematch-vote': {
        if (peerId !== this.guestPeerId) return;
        this.rematchVotes.guest = true;
        this.callbacks.onEvent({ kind: 'rematch-vote' });
        this.maybeRematch();
        return;
      }
      case 'leave': {
        if (peerId === this.guestPeerId) {
          this.guestPeerId = null;
          this.callbacks.onEvent({ kind: 'guest-left' });
        }
        return;
      }
      case 'ping':
        this.send(peerId, { type: 'pong' });
        return;
      default:
        return;
    }
  }

  /** Host's own action: validate with the engine, then sync the guest. */
  applyOwnIntent(intent: Intent): void {
    if (!this.state) throw new Error('match-not-started');
    applyIntent(this.state, 0, intent);
    this.broadcastState();
    this.callbacks.onState(this.state);
  }

  voteRematch(): void {
    this.rematchVotes.host = true;
    if (this.guestPeerId) this.send(this.guestPeerId, { type: 'rematch-vote' });
    this.maybeRematch();
  }

  private maybeRematch(): void {
    if (!this.rematchVotes.host || !this.rematchVotes.guest || !this.guestDeck) return;
    this.rematchVotes = { host: false, guest: false };
    this.state = createMatch(this.me, {
      nickname: this.guestNickname ?? 'Guest',
      deck: this.guestDeck,
    });
    this.broadcastState();
    this.callbacks.onState(this.state);
  }

  /** Host leaves: tell the guest the match is over, then close the room. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.guestPeerId) this.send(this.guestPeerId, { type: 'leave', reason: 'host-left' });
    this.transport.leave();
  }
}

export interface GuestCallbacks {
  onState(state: RedactedState): void;
  onEvent(event: SessionEvent): void;
}

export class GuestSession {
  hostNickname: string | null = null;
  /** Host's declared board view, informative only: our view stays local. */
  hostBoardView: BoardViewPref | undefined;
  private hostPeerId: string | null = null;
  private closed = false;
  /** Set from the welcome message; persist it to reconnect after a reload. */
  sessionToken: string | null = null;

  constructor(
    private transport: Transport,
    private me: { nickname: string; deck: DeckPayload; boardView?: BoardViewPref },
    private callbacks: GuestCallbacks,
    reconnectToken?: string,
  ) {
    if (reconnectToken) this.sessionToken = reconnectToken;
    transport.onMessage((peerId, raw) => this.handle(peerId, raw as NetMessage));
    transport.onPeerJoin((peerId) => {
      // The room has exactly one other peer: the host. Say hello to it.
      if (!this.hostPeerId) {
        this.hostPeerId = peerId;
        this.sendHello();
      }
    });
    transport.onPeerLeave((peerId) => {
      if (peerId === this.hostPeerId) {
        this.hostPeerId = null;
        this.callbacks.onEvent({ kind: 'host-left', reason: 'disconnected' });
      }
    });
    transport.onError((message) => this.callbacks.onEvent({ kind: 'error', message }));
  }

  private sendHello(): void {
    if (!this.hostPeerId) return;
    this.transport.send(this.hostPeerId, {
      type: 'hello',
      hello: makeHello(this.me.nickname, this.me.deck, this.sessionToken ?? undefined, this.me.boardView),
    });
  }

  /** Re-send hello (e.g. after a transport reconnect where the host reappears). */
  retryHello(): void {
    this.sendHello();
  }

  private handle(peerId: string, message: NetMessage): void {
    if (this.closed || !message || typeof message !== 'object') return;
    if (this.hostPeerId && peerId !== this.hostPeerId) return;
    switch (message.type) {
      case 'welcome':
        this.hostPeerId = peerId;
        this.hostNickname = message.hostNickname;
        this.hostBoardView = boardViewPref(message.hostBoardView);
        this.sessionToken = message.sessionToken;
        return;
      case 'state':
        this.hostPeerId = peerId;
        this.callbacks.onState(message.state);
        return;
      case 'rematch-vote':
        this.callbacks.onEvent({ kind: 'rematch-vote' });
        return;
      case 'rejected':
        this.callbacks.onEvent({ kind: 'rejected', errorKey: message.error.key });
        return;
      case 'leave':
        this.callbacks.onEvent({ kind: 'host-left', reason: message.reason });
        return;
      default:
        return;
    }
  }

  sendIntent(intent: Intent): void {
    if (!this.hostPeerId) throw new Error('not-connected');
    this.transport.send(this.hostPeerId, { type: 'intent', intent });
  }

  voteRematch(): void {
    if (this.hostPeerId) this.transport.send(this.hostPeerId, { type: 'rematch-vote' });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.hostPeerId) this.transport.send(this.hostPeerId, { type: 'leave', reason: 'quit' });
    this.transport.leave();
  }
}
