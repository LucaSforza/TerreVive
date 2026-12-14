// Transport abstraction for P2P rooms.
//
// Production: Trystero over WebRTC. Signaling (the introduction between the
// two browsers) goes through public Nostr relays by default — no server of
// ours, the site stays static on GitHub Pages. Match data then travels
// directly browser-to-browser, encrypted by WebRTC. If the Nostr strategy
// ever proves unreliable, swapping the import to '@trystero-p2p/mqtt' or
// '@trystero-p2p/torrent' keeps the same API (documented fallback).
//
// NAT traversal: public STUN plus a free public TURN relay as best-effort
// fallback for strict NATs/firewalls (no uptime guarantee; see README).
// Direct connections cover most home networks; TURN only relays encrypted
// traffic when hole-punching fails.
//
// QA/dev: `?net=local` uses BroadcastChannel between tabs/pages of the same
// origin (same message shapes, no WebRTC). It exists so automated QA can
// play a full two-browser match without depending on public relays; it is
// never selected unless explicitly requested in the URL.
import { joinRoom, type MessageAction } from 'trystero';

export interface Transport {
  /** Sends a JSON message to one peer, or to all peers when peerId is null. */
  send(peerId: string | null, message: unknown): void;
  onMessage(handler: (peerId: string, message: unknown) => void): void;
  onPeerJoin(handler: (peerId: string) => void): void;
  onPeerLeave(handler: (peerId: string) => void): void;
  /** Signaling/connection problems worth surfacing to the user. */
  onError(handler: (message: string) => void): void;
  leave(): void;
}

export const APP_ID = 'lucasforza/terre-vive';

/**
 * ICE configuration: free public STUN + free public TURN (PeerJS community
 * relay, best effort). TURN credentials here are the relay's public demo
 * credentials, not a secret of ours.
 */
export const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  {
    urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'],
    username: 'peerjs',
    credential: 'peerjsp',
  },
];

class TrysteroTransport implements Transport {
  private room: ReturnType<typeof joinRoom>;
  private action: MessageAction<string>;

  constructor(roomId: string) {
    this.room = joinRoom(
      {
        appId: APP_ID,
        rtcConfig: { iceServers: ICE_SERVERS },
      },
      roomId,
    );
    this.action = this.room.makeAction<string>('tv-msg');
  }

  send(peerId: string | null, message: unknown): void {
    void this.action
      .send(JSON.stringify(message), peerId ? { target: peerId } : undefined)
      .catch(() => undefined);
  }

  onMessage(handler: (peerId: string, message: unknown) => void): void {
    this.action.onMessage((data, context) => {
      try {
        handler(context.peerId, JSON.parse(data) as unknown);
      } catch {
        // Ignore malformed payloads from other peers.
      }
    });
  }

  onPeerJoin(handler: (peerId: string) => void): void {
    this.room.onPeerJoin((context) => handler(context.peerId));
  }

  onPeerLeave(handler: (peerId: string) => void): void {
    this.room.onPeerLeave((context) => handler(context.peerId));
  }

  onError(handler: (message: string) => void): void {
    this.room.onError((error) => handler(error.code));
  }

  leave(): void {
    void this.room.leave().catch(() => undefined);
  }
}

/** Same-origin BroadcastChannel transport for QA/dev (`?net=local`). */
class LocalTransport implements Transport {
  private channel: BroadcastChannel;
  private selfId = `local-${Math.random().toString(36).slice(2, 10)}`;
  private peers = new Set<string>();
  private messageHandler: ((peerId: string, message: unknown) => void) | null = null;
  private joinHandler: ((peerId: string) => void) | null = null;
  private leaveHandler: ((peerId: string) => void) | null = null;
  private heartbeat: number;

  constructor(roomId: string) {
    this.channel = new BroadcastChannel(`tv-local-${roomId}`);
    this.channel.onmessage = (event: MessageEvent) => {
      const data = event.data as { from: string; to: string | null; kind: string; message?: unknown };
      if (!data || data.from === this.selfId) return;
      if (data.kind === 'hello' || data.kind === 'here') {
        if (!this.peers.has(data.from)) {
          this.peers.add(data.from);
          this.joinHandler?.(data.from);
        }
        if (data.kind === 'hello') this.post('here', null);
        return;
      }
      if (data.kind === 'bye') {
        if (this.peers.delete(data.from)) this.leaveHandler?.(data.from);
        return;
      }
      if (data.kind === 'msg' && (data.to === null || data.to === this.selfId)) {
        this.messageHandler?.(data.from, data.message);
      }
    };
    this.post('hello', null);
    // Re-announce so late joiners and reconnects discover us.
    this.heartbeat = window.setInterval(() => this.post('hello', null), 2000);
  }

  private post(kind: string, to: string | null, message?: unknown): void {
    this.channel.postMessage({ from: this.selfId, to, kind, message });
  }

  send(peerId: string | null, message: unknown): void {
    this.post('msg', peerId, message);
  }

  onMessage(handler: (peerId: string, message: unknown) => void): void {
    this.messageHandler = handler;
  }

  onPeerJoin(handler: (peerId: string) => void): void {
    this.joinHandler = handler;
    for (const peer of this.peers) handler(peer);
  }

  onPeerLeave(handler: (peerId: string) => void): void {
    this.leaveHandler = handler;
  }

  onError(): void {
    // BroadcastChannel has no signaling errors to report.
  }

  leave(): void {
    window.clearInterval(this.heartbeat);
    this.post('bye', null);
    this.channel.close();
  }
}

/** True when the QA/dev local transport was explicitly requested. */
export function useLocalTransport(): boolean {
  return (
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('net') === 'local'
  );
}

export function joinTransport(roomId: string): Transport {
  return useLocalTransport() ? new LocalTransport(roomId) : new TrysteroTransport(roomId);
}
