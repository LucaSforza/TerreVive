// Effetti sonori generati con WebAudio: nessun file audio.
// L'AudioContext viene creato in modo lazy alla prima chiamata a playSfx,
// che la UI deve fare solo dopo un gesto dell'utente (click/tocco):
// così si rispettano le policy autoplay dei browser.

export type SfxName =
  | 'click'
  | 'terra'
  | 'evocazione'
  | 'attacco'
  | 'danno'
  | 'pozzo'
  | 'vittoria'
  | 'sconfitta'
  | 'pesca'
  | 'errore'
  | 'elisir'
  | 'ultimo-respiro'
  | 'leggendaria'
  | 'esulta';

interface Note {
  /** Frequenza iniziale in Hz. */
  freq: number;
  /** Frequenza finale (glissando), se diversa da quella iniziale. */
  freqEnd?: number;
  type: OscillatorType;
  /** Ritardo dall'inizio dell'effetto, in secondi. */
  delay: number;
  duration: number;
  /** Volume di picco 0..1 (prima del gain master). */
  gain: number;
}

interface NoiseBurst {
  delay: number;
  duration: number;
  gain: number;
  /** Frequenza di taglio del filtro passa-basso, in Hz. */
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
  terra: {
    // Tonfo morbido: terra che si posa.
    notes: [{ freq: 190, freqEnd: 85, type: 'triangle', delay: 0, duration: 0.2, gain: 0.7 }],
    noise: { delay: 0, duration: 0.12, gain: 0.15, cutoff: 500 },
  },
  evocazione: {
    notes: [
      { freq: 392, type: 'sine', delay: 0, duration: 0.16, gain: 0.4 },
      { freq: 523, type: 'sine', delay: 0.07, duration: 0.16, gain: 0.4 },
      { freq: 659, type: 'sine', delay: 0.14, duration: 0.24, gain: 0.45 },
    ],
  },
  attacco: {
    // Fendente discendente con un po' di rumore.
    notes: [{ freq: 240, freqEnd: 70, type: 'sawtooth', delay: 0, duration: 0.16, gain: 0.35 }],
    noise: { delay: 0, duration: 0.1, gain: 0.25, cutoff: 2400 },
  },
  danno: {
    notes: [{ freq: 150, freqEnd: 55, type: 'square', delay: 0, duration: 0.22, gain: 0.45 }],
    noise: { delay: 0, duration: 0.16, gain: 0.3, cutoff: 900 },
  },
  pozzo: {
    // Scintillio della faeria raccolta dai pozzi.
    notes: [
      { freq: 880, type: 'sine', delay: 0, duration: 0.14, gain: 0.35 },
      { freq: 1175, type: 'sine', delay: 0.08, duration: 0.22, gain: 0.35 },
    ],
  },
  vittoria: {
    notes: [
      { freq: 523, type: 'triangle', delay: 0, duration: 0.18, gain: 0.5 },
      { freq: 659, type: 'triangle', delay: 0.13, duration: 0.18, gain: 0.5 },
      { freq: 784, type: 'triangle', delay: 0.26, duration: 0.18, gain: 0.5 },
      { freq: 1047, type: 'triangle', delay: 0.39, duration: 0.45, gain: 0.55 },
    ],
  },
  sconfitta: {
    notes: [
      { freq: 392, type: 'triangle', delay: 0, duration: 0.22, gain: 0.45 },
      { freq: 330, type: 'triangle', delay: 0.18, duration: 0.22, gain: 0.45 },
      { freq: 262, type: 'triangle', delay: 0.36, duration: 0.22, gain: 0.45 },
      { freq: 196, type: 'triangle', delay: 0.54, duration: 0.5, gain: 0.5 },
    ],
  },
  pesca: {
    notes: [{ freq: 500, freqEnd: 920, type: 'sine', delay: 0, duration: 0.12, gain: 0.3 }],
  },
  elisir: {
    // Goccia luminosa raccolta dal pozzo: sale e scintilla.
    notes: [
      { freq: 784, freqEnd: 1175, type: 'sine', delay: 0, duration: 0.22, gain: 0.38 },
      { freq: 1568, type: 'sine', delay: 0.1, duration: 0.28, gain: 0.3 },
      { freq: 2093, type: 'sine', delay: 0.2, duration: 0.34, gain: 0.2 },
    ],
  },
  'ultimo-respiro': {
    // Arpeggio discendente spettrale con un soffio di rumore.
    notes: [
      { freq: 880, freqEnd: 831, type: 'sine', delay: 0, duration: 0.34, gain: 0.34 },
      { freq: 659, freqEnd: 622, type: 'sine', delay: 0.16, duration: 0.38, gain: 0.32 },
      { freq: 494, freqEnd: 440, type: 'triangle', delay: 0.34, duration: 0.55, gain: 0.36 },
      { freq: 330, freqEnd: 262, type: 'sine', delay: 0.55, duration: 0.7, gain: 0.3 },
    ],
    noise: { delay: 0.05, duration: 0.7, gain: 0.07, cutoff: 1400 },
  },
  leggendaria: {
    // Fanfara dorata: accordo maggiore luminoso con scintillio finale.
    notes: [
      { freq: 523, type: 'triangle', delay: 0, duration: 0.5, gain: 0.42 },
      { freq: 659, type: 'triangle', delay: 0.09, duration: 0.5, gain: 0.42 },
      { freq: 784, type: 'triangle', delay: 0.18, duration: 0.55, gain: 0.45 },
      { freq: 1047, type: 'sine', delay: 0.3, duration: 0.7, gain: 0.48 },
      { freq: 1568, type: 'sine', delay: 0.48, duration: 0.5, gain: 0.24 },
      { freq: 2093, type: 'sine', delay: 0.62, duration: 0.55, gain: 0.16 },
    ],
  },
  esulta: {
    // Onda del pubblico: rumore filtrato che sale, con due fischi lontani.
    notes: [
      { freq: 1568, freqEnd: 2093, type: 'sine', delay: 0.12, duration: 0.22, gain: 0.1 },
      { freq: 1319, freqEnd: 1760, type: 'sine', delay: 0.3, duration: 0.26, gain: 0.09 },
    ],
    noise: { delay: 0, duration: 1.15, gain: 0.34, cutoff: 1100 },
  },
  errore: {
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
  master.gain.value = 0.16; // volume generale prudente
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
  // Envelope: attacco rapido, decadimento esponenziale fino a quasi-zero.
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
 * Riproduce un effetto sonoro. No-op se enabled è false o se WebAudio non è
 * disponibile; non lancia mai errori. Da chiamare solo dopo un gesto
 * dell'utente (il contesto viene creato/ripreso qui).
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
    // L'audio non deve mai rompere il gioco.
  }
}

// ---------- musica di sottofondo generata ----------
// Loop ambient caldo: pad morbidi (Am7 – Fmaj7 – Cmaj7 – G6, un accordo ogni
// ~4.8s), basso rotondo sulla fondamentale e un arpeggio rado in pentatonica.
// Nessun file audio. Parte solo quando la UI chiama syncMusic/setMusicOn
// dopo un gesto dell'utente; la preferenza on/off è persistita qui (chiave
// propria, storage.ts non conosce la musica) e il mute generale la sovrasta.

const MUSIC_KEY = 'terre-vive:music';
let musicPref: boolean | null = null;
let musicGain: GainNode | null = null;
let musicTimer: ReturnType<typeof setInterval> | null = null;
let musicNextBar = 0; // istante (ctx.currentTime) del prossimo accordo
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

/** Accordi: [fondamentale basso, note del pad] in Hz. */
const MUSIC_CHORDS: Array<{ bass: number; pad: number[]; arp: number[] }> = [
  { bass: 110.0, pad: [220.0, 261.63, 329.63, 392.0], arp: [440.0, 523.25, 659.25, 783.99] }, // Am7
  { bass: 87.31, pad: [174.61, 220.0, 261.63, 329.63], arp: [349.23, 440.0, 523.25, 659.25] }, // Fmaj7
  { bass: 130.81, pad: [196.0, 261.63, 329.63, 493.88], arp: [392.0, 523.25, 659.25, 987.77] }, // Cmaj7
  { bass: 98.0, pad: [196.0, 246.94, 293.66, 329.63], arp: [392.0, 493.88, 587.33, 659.25] }, // G6
];
const MUSIC_BAR_SECONDS = 4.8;
// Pattern arpeggio rado e deterministico: [battito in quarti, indice nota]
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
  // Due oscillatori leggermente scordati attraverso un passa-basso: pad caldo.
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
  // Basso: fondamentale a inizio accordo e quinta morbida a metà.
  musicTone(ctx, dest, chord.bass, t0, MUSIC_BAR_SECONDS * 0.62, 0.11, 'sine');
  musicTone(ctx, dest, chord.bass * 1.5, t0 + MUSIC_BAR_SECONDS / 2, MUSIC_BAR_SECONDS * 0.4, 0.05, 'sine');
  // Arpeggio rado (solo battute pari, per lasciare respiro).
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
    musicGain.gain.exponentialRampToValueAtTime(0.5, now + 2.2); // fade-in dolce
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
    // ignora
  }
}

/**
 * Allinea la musica a preferenza + mute generale. Da chiamare dopo un gesto
 * dell'utente (click/tocco/tasto): crea/riprende l'AudioContext in sicurezza.
 */
export function syncMusic(masterOn: boolean): void {
  if (masterOn && musicOn()) startMusic();
  else stopMusic();
}

/** Imposta la preferenza musica (persistita) e la applica subito. */
export function setMusicOn(on: boolean, masterOn: boolean): void {
  musicPref = on;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(MUSIC_KEY, on ? '1' : '0');
  } catch {
    // storage bloccato: la preferenza resta in memoria per la sessione
  }
  syncMusic(masterOn);
}
