// Sound effects generated with WebAudio: no audio files.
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
    // Sparkle of the energy harvested from the wells.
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

// ---------- generated background music ----------
// Warm ambient loop: soft pads (Am7 - Fmaj7 - Cmaj7 - G6, one chord every
// ~4.8s), a round bass on the root and a sparse pentatonic arpeggio.
// No audio files. It starts only when the UI calls syncMusic or setMusicOn
// after a user gesture; the on/off preference is persisted here (own key,
// storage.ts does not know about music) and the master mute overrides it.

const MUSIC_KEY = 'terre-vive:music';
let musicPref: boolean | null = null;
let musicGain: GainNode | null = null;
let musicTimer: ReturnType<typeof setInterval> | null = null;
let musicNextBar = 0; // time (ctx.currentTime) of the next chord
let musicBar = 0;
let musicPlaying = false;

export function musicOn(): boolean {
  if (musicPref !== null) return musicPref;
  try {
    musicPref = typeof localStorage === 'undefined' || localStorage.getItem(MUSIC_KEY) !== '0';
  } catch {
    musicPref = true;
  }
  return musicPref;
}

/** Chords: [bass root, pad notes] in Hz. */
const MUSIC_CHORDS: Array<{ bass: number; pad: number[]; arp: number[] }> = [
  { bass: 110.0, pad: [220.0, 261.63, 329.63, 392.0], arp: [440.0, 523.25, 659.25, 783.99] }, // Am7
  { bass: 87.31, pad: [174.61, 220.0, 261.63, 329.63], arp: [349.23, 440.0, 523.25, 659.25] }, // Fmaj7
  { bass: 130.81, pad: [196.0, 261.63, 329.63, 493.88], arp: [392.0, 523.25, 659.25, 987.77] }, // Cmaj7
  { bass: 98.0, pad: [196.0, 246.94, 293.66, 329.63], arp: [392.0, 493.88, 587.33, 659.25] }, // G6
];
const MUSIC_BAR_SECONDS = 4.8;
// Sparse, deterministic arpeggio pattern: [beat in quarters, note index]
const MUSIC_ARP_PATTERN: Array<[number, number]> = [
  [0.5, 0],
  [1.5, 2],
  [2.25, 1],
  [3.25, 3],
  [4.5, 2],
  [5.5, 1],
  [6.75, 0],
];

function musicPadNote(ctx: AudioContext, dest: AudioNode, freq: number, t0: number, dur: number): void {
  // Two slightly detuned oscillators through a low-pass filter: warm pad.
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1150;
  filter.Q.value = 0.4;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(0.055, t0 + 1.6);
  gain.gain.setValueAtTime(0.055, t0 + dur - 1.4);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.4);
  filter.connect(gain).connect(dest);
  for (const detune of [-5, 5]) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    osc.detune.value = detune;
    osc.connect(filter);
    osc.start(t0);
    osc.stop(t0 + dur + 0.5);
  }
}

function musicTone(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  t0: number,
  dur: number,
  peak: number,
  type: OscillatorType,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(dest);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function scheduleMusicBar(ctx: AudioContext, dest: AudioNode, bar: number, t0: number): void {
  const chord = MUSIC_CHORDS[bar % MUSIC_CHORDS.length];
  for (const freq of chord.pad) musicPadNote(ctx, dest, freq, t0, MUSIC_BAR_SECONDS + 0.6);
  // Bass: root at the start of the chord and a soft fifth in the middle.
  musicTone(ctx, dest, chord.bass, t0, MUSIC_BAR_SECONDS * 0.62, 0.11, 'sine');
  musicTone(ctx, dest, chord.bass * 1.5, t0 + MUSIC_BAR_SECONDS / 2, MUSIC_BAR_SECONDS * 0.4, 0.05, 'sine');
  // Sparse arpeggio (even bars only, to leave room).
  if (bar % 2 === 0) {
    const beat = MUSIC_BAR_SECONDS / 8;
    for (const [at, idx] of MUSIC_ARP_PATTERN) {
      musicTone(ctx, dest, chord.arp[idx % chord.arp.length], t0 + at * beat, 1.5, 0.045, 'sine');
    }
  }
}

function startMusic(): void {
  if (musicPlaying) return;
  try {
    const ctx = ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    if (!musicGain) {
      musicGain = ctx.createGain();
      musicGain.gain.value = 0;
      musicGain.connect(ctx.destination);
    }
    musicPlaying = true;
    const now = ctx.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setValueAtTime(Math.max(musicGain.gain.value, 0.0001), now);
    musicGain.gain.exponentialRampToValueAtTime(0.5, now + 2.2); // gentle fade-in
    musicBar = 0;
    musicNextBar = now + 0.08;
    const pump = (): void => {
      if (!musicPlaying || !musicGain) return;
      while (musicNextBar < ctx.currentTime + 1.2) {
        scheduleMusicBar(ctx, musicGain, musicBar, musicNextBar);
        musicBar += 1;
        musicNextBar += MUSIC_BAR_SECONDS;
      }
    };
    pump();
    musicTimer = setInterval(pump, 300);
  } catch {
    musicPlaying = false;
  }
}

function stopMusic(): void {
  if (!musicPlaying) return;
  musicPlaying = false;
  if (musicTimer !== null) {
    clearInterval(musicTimer);
    musicTimer = null;
  }
  try {
    if (context && musicGain) {
      const now = context.currentTime;
      musicGain.gain.cancelScheduledValues(now);
      musicGain.gain.setValueAtTime(Math.max(musicGain.gain.value, 0.0001), now);
      musicGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7); // fade-out
    }
  } catch {
    // ignore
  }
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
