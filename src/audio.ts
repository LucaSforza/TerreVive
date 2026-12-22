// Sound effects generated with WebAudio, and the background music playlist.
// The AudioContext is created lazily on the first playSfx call, which the UI
// must only make after a user gesture (click or tap),
// to respect browser autoplay policies.

export type SfxName =
  | 'click'
  | 'land'
  | 'summon'
  | 'attack'
  | 'damage'
  | 'well'
  | 'victory'
  | 'defeat'
  | 'draw'
  | 'error'
  | 'elixir'
  | 'last-breath'
  | 'legendary'
  | 'cheer';

interface Note {
  /** Starting frequency in Hz. */
  freq: number;
  /** Final frequency (glissando), if different from the starting one. */
  freqEnd?: number;
  type: OscillatorType;
  /** Delay from the start of the effect, in seconds. */
  delay: number;
  duration: number;
  /** Peak volume 0..1 (before the master gain). */
  gain: number;
}

interface NoiseBurst {
  delay: number;
  duration: number;
  gain: number;
  /** Low-pass filter cutoff frequency, in Hz. */
  cutoff: number;
}

interface SfxDef {
  notes: Note[];
  noise?: NoiseBurst;
}

const SFX: Record<SfxName, SfxDef> = {
  click: {
    notes: [{ freq: 660, freqEnd: 440, type: 'square', delay: 0, duration: 0.06, gain: 0.25 }],
  },
  land: {
    // Soft thud: a land being placed.
    notes: [{ freq: 190, freqEnd: 85, type: 'triangle', delay: 0, duration: 0.2, gain: 0.7 }],
    noise: { delay: 0, duration: 0.12, gain: 0.15, cutoff: 500 },
  },
  summon: {
    notes: [
      { freq: 392, type: 'sine', delay: 0, duration: 0.16, gain: 0.4 },
      { freq: 523, type: 'sine', delay: 0.07, duration: 0.16, gain: 0.4 },
      { freq: 659, type: 'sine', delay: 0.14, duration: 0.24, gain: 0.45 },
    ],
  },
  attack: {
    // Descending slash with a bit of noise.
    notes: [{ freq: 240, freqEnd: 70, type: 'sawtooth', delay: 0, duration: 0.16, gain: 0.35 }],
    noise: { delay: 0, duration: 0.1, gain: 0.25, cutoff: 2400 },
  },
  damage: {
    notes: [{ freq: 150, freqEnd: 55, type: 'square', delay: 0, duration: 0.22, gain: 0.45 }],
    noise: { delay: 0, duration: 0.16, gain: 0.3, cutoff: 900 },
  },
  well: {
    // Sparkle of the elixir harvested from the wells.
    notes: [
      { freq: 880, type: 'sine', delay: 0, duration: 0.14, gain: 0.35 },
      { freq: 1175, type: 'sine', delay: 0.08, duration: 0.22, gain: 0.35 },
    ],
  },
  victory: {
    notes: [
      { freq: 523, type: 'triangle', delay: 0, duration: 0.18, gain: 0.5 },
      { freq: 659, type: 'triangle', delay: 0.13, duration: 0.18, gain: 0.5 },
      { freq: 784, type: 'triangle', delay: 0.26, duration: 0.18, gain: 0.5 },
      { freq: 1047, type: 'triangle', delay: 0.39, duration: 0.45, gain: 0.55 },
    ],
  },
  defeat: {
    notes: [
      { freq: 392, type: 'triangle', delay: 0, duration: 0.22, gain: 0.45 },
      { freq: 330, type: 'triangle', delay: 0.18, duration: 0.22, gain: 0.45 },
      { freq: 262, type: 'triangle', delay: 0.36, duration: 0.22, gain: 0.45 },
      { freq: 196, type: 'triangle', delay: 0.54, duration: 0.5, gain: 0.5 },
    ],
  },
  draw: {
    notes: [{ freq: 500, freqEnd: 920, type: 'sine', delay: 0, duration: 0.12, gain: 0.3 }],
  },
  elixir: {
    // Luminous drop collected from the well: rises and sparkles.
    notes: [
      { freq: 784, freqEnd: 1175, type: 'sine', delay: 0, duration: 0.22, gain: 0.38 },
      { freq: 1568, type: 'sine', delay: 0.1, duration: 0.28, gain: 0.3 },
      { freq: 2093, type: 'sine', delay: 0.2, duration: 0.34, gain: 0.2 },
    ],
  },
  'last-breath': {
    // Ghostly descending arpeggio with a breath of noise.
    notes: [
      { freq: 880, freqEnd: 831, type: 'sine', delay: 0, duration: 0.34, gain: 0.34 },
      { freq: 659, freqEnd: 622, type: 'sine', delay: 0.16, duration: 0.38, gain: 0.32 },
      { freq: 494, freqEnd: 440, type: 'triangle', delay: 0.34, duration: 0.55, gain: 0.36 },
      { freq: 330, freqEnd: 262, type: 'sine', delay: 0.55, duration: 0.7, gain: 0.3 },
    ],
    noise: { delay: 0.05, duration: 0.7, gain: 0.07, cutoff: 1400 },
  },
  legendary: {
    // Golden fanfare: bright major chord with a final sparkle.
    notes: [
      { freq: 523, type: 'triangle', delay: 0, duration: 0.5, gain: 0.42 },
      { freq: 659, type: 'triangle', delay: 0.09, duration: 0.5, gain: 0.42 },
      { freq: 784, type: 'triangle', delay: 0.18, duration: 0.55, gain: 0.45 },
      { freq: 1047, type: 'sine', delay: 0.3, duration: 0.7, gain: 0.48 },
      { freq: 1568, type: 'sine', delay: 0.48, duration: 0.5, gain: 0.24 },
      { freq: 2093, type: 'sine', delay: 0.62, duration: 0.55, gain: 0.16 },
    ],
  },
  cheer: {
    // Crowd wave: filtered noise rising, with two distant whistles.
    notes: [
      { freq: 1568, freqEnd: 2093, type: 'sine', delay: 0.12, duration: 0.22, gain: 0.1 },
      { freq: 1319, freqEnd: 1760, type: 'sine', delay: 0.3, duration: 0.26, gain: 0.09 },
    ],
    noise: { delay: 0, duration: 1.15, gain: 0.34, cutoff: 1100 },
  },
  error: {
    notes: [
      { freq: 165, type: 'square', delay: 0, duration: 0.11, gain: 0.3 },
      { freq: 140, type: 'square', delay: 0.12, duration: 0.16, gain: 0.3 },
    ],
  },
};

let context: AudioContext | null = null;
let master: GainNode | null = null;

function ensureContext(): AudioContext | null {
  if (context) return context;
  const Ctor =
    typeof AudioContext !== 'undefined'
      ? AudioContext
      : (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context = new Ctor();
  master = context.createGain();
  master.gain.value = 0.16; // prudent overall volume
  master.connect(context.destination);
  return context;
}

function playNote(ctx: AudioContext, destination: AudioNode, note: Note, startAt: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t0 = startAt + note.delay;
  const t1 = t0 + note.duration;
  osc.type = note.type;
  osc.frequency.setValueAtTime(note.freq, t0);
  if (note.freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(note.freqEnd, 1), t1);
  }
  // Envelope: fast attack, exponential decay down to almost zero.
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(note.gain, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t1);
  osc.connect(gain).connect(destination);
  osc.start(t0);
  osc.stop(t1 + 0.02);
}

function playNoise(ctx: AudioContext, destination: AudioNode, noise: NoiseBurst, startAt: number): void {
  const t0 = startAt + noise.delay;
  const frames = Math.max(1, Math.floor(ctx.sampleRate * noise.duration));
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = noise.cutoff;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(noise.gain, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + noise.duration);
  source.connect(filter).connect(gain).connect(destination);
  source.start(t0);
}

/**
 * Plays a sound effect. No-op if enabled is false or if WebAudio is not
 * available; never throws. Call only after a user gesture
 * (the context is created or resumed here).
 */
export function playSfx(name: SfxName, enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = ensureContext();
    if (!ctx || !master) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const def = SFX[name];
    if (!def) return;
    const startAt = ctx.currentTime + 0.01;
    for (const note of def.notes) playNote(ctx, master, note, startAt);
    if (def.noise) playNoise(ctx, master, def.noise, startAt);
  } catch {
    // Audio must never break the game.
  }
}

// ---------- background music ----------
// A shuffled playlist of short original pieces (src/assets/music, generated
// by scripts/music.py, same licence as the game). One track at a time is
// fetched, so nothing is downloaded with the music off. It starts only when
// the UI calls syncMusic or setMusicOn after a user gesture; the preference is
// persisted here (own key) and the master mute overrides it.

const TRACKS = Object.values(
  import.meta.glob<string>('./assets/music/*.mp3', { eager: true, query: '?url', import: 'default' }),
);
const MUSIC_VOLUME = 0.3;
const PAUSE_BETWEEN_TRACKS_MS = 3500;
const RETRY_MS = 30_000;

const MUSIC_KEY = 'terre-vive:music';
let musicPref: boolean | null = null;
let musicGain: GainNode | null = null;
let musicSource: AudioBufferSourceNode | null = null;
let musicTimer: ReturnType<typeof setTimeout> | undefined;
let musicPlaying = false;
/** Changes at every start/stop, so a slow download cannot play too late. */
let musicRun = 0;
let queue: string[] = [];
let lastTrack = '';

export function musicOn(): boolean {
  if (musicPref !== null) return musicPref;
  try {
    musicPref = typeof localStorage === 'undefined' || localStorage.getItem(MUSIC_KEY) !== '0';
  } catch {
    musicPref = true;
  }
  return musicPref;
}

/** Next track: every piece once in random order, never the same twice in a row. */
export function nextTrack(tracks: string[] = TRACKS): string | undefined {
  if (queue.length === 0) {
    queue = [...tracks];
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    if (queue.length > 1 && queue[0] === lastTrack) queue.push(queue.shift()!);
  }
  const track = queue.shift();
  if (track) lastTrack = track;
  return track;
}

async function playNextTrack(ctx: AudioContext, gain: GainNode, run: number): Promise<void> {
  const again = (ms: number): void => {
    if (run === musicRun) musicTimer = setTimeout(() => void playNextTrack(ctx, gain, run), ms);
  };
  const url = nextTrack();
  if (!url) return;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(String(response.status));
    const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
    if (run !== musicRun) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.onended = () => again(PAUSE_BETWEEN_TRACKS_MS);
    source.start();
    musicSource = source;
  } catch {
    again(RETRY_MS); // offline: the game goes on in silence
  }
}

function startMusic(): void {
  if (musicPlaying) return;
  try {
    const ctx = ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    musicPlaying = true;
    musicRun += 1;
    musicGain = ctx.createGain();
    musicGain.gain.value = MUSIC_VOLUME;
    musicGain.connect(ctx.destination);
    void playNextTrack(ctx, musicGain, musicRun);
  } catch {
    musicPlaying = false;
  }
}

function stopMusic(): void {
  if (!musicPlaying) return;
  musicPlaying = false;
  musicRun += 1;
  clearTimeout(musicTimer);
  try {
    if (context && musicGain) {
      const now = context.currentTime;
      musicGain.gain.setValueAtTime(MUSIC_VOLUME, now);
      musicGain.gain.linearRampToValueAtTime(0, now + 0.7); // fade-out
      musicSource?.stop(now + 0.75);
    }
  } catch {
    // ignore
  }
  musicSource = null;
}

/**
 * Aligns the music with the preference and the master mute. Call after a user gesture
 * (click, tap, key): creates or resumes the AudioContext safely.
 */
export function syncMusic(masterOn: boolean): void {
  if (masterOn && musicOn()) startMusic();
  else stopMusic();
}

/** Sets the music preference (persisted) and applies it immediately. */
export function setMusicOn(on: boolean, masterOn: boolean): void {
  musicPref = on;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(MUSIC_KEY, on ? '1' : '0');
  } catch {
    // storage blocked: the preference stays in memory for the session
  }
  syncMusic(masterOn);
}
