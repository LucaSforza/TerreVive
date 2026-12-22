"""Background music of Terre Vive: five short original pieces, composed and
synthesised here (no samples, no third-party material). Same licence as the
game, AGPL-3.0-or-later.

    python3 scripts/music.py            # needs numpy, scipy and ffmpeg
    python3 scripts/music.py isole      # only one piece

Writes src/assets/music/<name>.mp3. Melodies are written as "degree:beats"
in the piece's scale (0 = tonic, 7 = octave above, r = rest); chords as
"degree" roots, one per bar, stacked in thirds within the scale.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import fftconvolve, lfilter

SR = 44100
OUT = Path(__file__).resolve().parent.parent / 'src/assets/music'
RNG = np.random.default_rng(7)

MAJOR = [0, 2, 4, 5, 7, 9, 11]
DORIAN = [0, 2, 3, 5, 7, 9, 10]
MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10]
LYDIAN = [0, 2, 4, 6, 7, 9, 11]
MINOR = [0, 2, 3, 5, 7, 8, 10]


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def pitch(tonic, scale, degree):
    return tonic + 12 * (degree // 7) + scale[degree % 7]


# ---------- instruments: (frequency, seconds) -> mono signal ----------

def env(n, attack, decay):
    t = np.arange(n) / SR
    return np.minimum(1, t / attack) * np.exp(-t / decay)


def partials(f, dur, spec, attack=0.004):
    """Sum of decaying sines: spec is [(ratio, level, decay seconds)]."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for ratio, level, decay in spec:
        if f * ratio < 12000:
            out += level * np.sin(2 * np.pi * f * ratio * t) * env(n, attack, decay)
    return out


def kalimba(f, dur):
    return partials(f, max(dur, 1.6), [(1, 1, 0.55), (2, 0.18, 0.3), (5.4, 0.12, 0.05), (3, 0.06, 0.2)])


def marimba(f, dur):
    return partials(f, 1.2, [(1, 1, 0.32), (3.93, 0.28, 0.08), (9.2, 0.07, 0.03)], 0.002)


def musicbox(f, dur):
    return 0.8 * partials(f, 2.4, [(1, 1, 0.9), (2.01, 0.3, 0.6), (4.1, 0.22, 0.25), (6.8, 0.08, 0.1)], 0.002)


def bass(f, dur):
    return partials(f, dur + 0.25, [(1, 1, 0.55), (2, 0.35, 0.3), (3, 0.12, 0.15)], 0.008)


def pluck(f, dur):
    """Karplus-Strong string: a soft nylon guitar or harp."""
    n = int(max(dur, 1.8) * SR)
    period = SR / f
    whole = int(period - 0.5)
    frac = period - 0.5 - whole
    burst = np.zeros(n)
    noise = RNG.uniform(-1, 1, whole)
    burst[:whole] = lfilter([0.35], [1, -0.65], noise)
    # y[t] = x[t] + g * mean(y[t-N], y[t-N-1]), with linear fractional delay.
    g = 0.996
    a = np.zeros(whole + 3)
    a[0] = 1
    a[whole] = -g * 0.5 * (1 - frac)
    a[whole + 1] = -g * 0.5
    a[whole + 2] = -g * 0.5 * frac
    out = lfilter([1], a, burst)
    out *= np.minimum(1, np.arange(n)[::-1] / (0.05 * SR))
    return 1.4 * out / (np.max(np.abs(out)) + 1e-9)


def flute(f, dur):
    n = int((dur + 0.12) * SR)
    t = np.arange(n) / SR
    vibrato = 0.004 * np.sin(2 * np.pi * 5 * t) * np.clip((t - 0.25) * 3, 0, 1)
    phase = 2 * np.pi * f * np.cumsum(1 + vibrato) / SR
    body = np.sin(phase) + 0.22 * np.sin(2 * phase) + 0.07 * np.sin(3 * phase)
    breath = lfilter([0.08], [1, -0.92], RNG.normal(0, 1, n)) * 0.05
    shape = np.minimum(1, t / 0.07) * np.minimum(1, np.maximum(0, (t[-1] - t) / 0.12))
    return 0.75 * (body + breath) * shape


def pad(f, dur):
    n = int((dur + 0.8) * SR)
    t = np.arange(n) / SR
    out = sum(np.sin(2 * np.pi * f * d * t) + 0.2 * np.sin(4 * np.pi * f * d * t) for d in (0.998, 1.002))
    return 0.4 * out * np.minimum(1, t / 0.7) * np.minimum(1, (t[-1] - t) / 0.8)


def shaker(_f, dur):
    n = int(0.09 * SR)
    noise = np.diff(RNG.normal(0, 1, n + 1))
    return 0.35 * noise * env(n, 0.012, 0.022)


def tap(_f, dur):
    return partials(180, 0.25, [(1, 1, 0.06), (1.6, 0.4, 0.03)], 0.002)


# ---------- pieces ----------
# accompaniment: list of (beat, chord note index, beats); index 0..3 stacks
# thirds over the root, 4 is the root an octave up.

PIECES = {
    'isole': dict(  # Morning on the isles: bright, rolling
        tonic=67, scale=MAJOR, bpm=96, beats=4, lead=kalimba, comp=pluck, swing=0,
        a='0 4 5 3', b='3 4 2 5', b2='3 4 0 4',
        melody_a=['4:1 5:.5 4:.5 2:1 4:1', '1:1 2:.5 4:.5 6:1 4:1', '5:1 7:.5 5:.5 4:1 2:1', '3:1.5 2:.5 1:2'],
        ending_a=['4:1 5:.5 4:.5 2:1 4:1', '1:1 2:.5 4:.5 6:1 8:1', '7:1.5 5:.5 4:1 2:1', '1:1 -1:1 0:2'],
        melody_b=['5:1.5 7:.5 5:1 3:1', '4:1.5 6:.5 4:1 1:1', '2:1 4:1 6:1 4:1', '5:3 r:1'],
        comp_pat=[(0, 0, .5), (.5, 1, .5), (1, 2, .5), (1.5, 4, .5), (2, 2, .5), (2.5, 1, .5), (3, 2, .5), (3.5, 1, .5)],
        bass_pat=[(0, 0, 1.5), (2, 2, 1)], drums=[(1, shaker), (3, shaker)]),
    'mercato': dict(  # Market of the tides: bouncy
        tonic=62, scale=MIXOLYDIAN, bpm=116, beats=4, lead=marimba, comp=marimba, swing=0.12,
        a='0 6 3 0', b='4 3 6 0', b2='4 3 6 0',
        melody_a=['7:.5 r:.5 7:.5 8:.5 9:.5 7:.5 4:1', '6:.5 r:.5 6:.5 7:.5 8:1 6:1', '5:.5 7:.5 9:.5 7:.5 5:1 3:1', '4:1.5 2:.5 4:1 r:1'],
        ending_a=['7:.5 r:.5 7:.5 8:.5 9:.5 7:.5 4:1', '6:.5 r:.5 6:.5 7:.5 8:1 6:1', '5:.5 7:.5 5:.5 3:.5 4:.5 3:.5 1:1', '0:2 7:1 r:1'],
        melody_b=['8:1 6:.5 4:.5 6:1 8:1', '7:1 5:.5 3:.5 5:1 7:1', '6:.5 7:.5 8:.5 6:.5 3:1 1:1', '2:1 4:1 7:1 r:1'],
        comp_pat=[(.5, 1, .5), (.5, 2, .5), (1.5, 1, .5), (1.5, 2, .5), (2.5, 1, .5), (2.5, 2, .5), (3.5, 1, .5), (3.5, 2, .5)],
        bass_pat=[(0, 0, .8), (1, 2, .5), (2, 0, .8), (3, 2, .5)], drums=[(0, tap), (1, shaker), (2, tap), (3, shaker), (3.5, shaker)]),
    'scogli': dict(  # Wind over the rocks: a calm waltz
        tonic=69, scale=DORIAN, bpm=92, beats=3, lead=flute, comp=pluck, swing=0,
        a='0 3 6 0', b='2 6 3 4', b2='2 6 0 0',
        melody_a=['4:2 2:1', '5:1.5 4:.5 3:1', '1:1 3:1 1:1', '2:2 r:1'],
        ending_a=['4:2 2:1', '5:1 7:1 5:1', '3:1 1:1 -1:1', '0:2 r:1'],
        melody_b=['6:2 4:1', '3:1 6:1 5:1', '5:1.5 7:.5 5:1', '4:2 r:1'],
        comp_pat=[(0, 0, 1), (.5, 1, .5), (1, 2, .5), (1.5, 4, .5), (2, 2, .5), (2.5, 1, .5)],
        bass_pat=[(0, 0, 2.5)], drums=[]),
    'pozzi': dict(  # Dance of the wells: a music box
        tonic=65, scale=LYDIAN, bpm=104, beats=4, lead=musicbox, comp=kalimba, swing=0,
        a='0 1 0 4', b='5 1 4 0', b2='5 1 4 0',
        melody_a=['4:.5 7:.5 6:.5 4:.5 2:1 4:1', '3:.5 5:.5 8:.5 5:.5 3:1 5:1', '4:.5 7:.5 9:.5 7:.5 4:1 2:1', '1:1 4:1 6:2'],
        ending_a=['4:.5 7:.5 6:.5 4:.5 2:1 4:1', '3:.5 5:.5 8:.5 5:.5 3:1 5:1', '4:1 2:.5 1:.5 2:1 4:1', '1:1 -1:1 1:2'],
        melody_b=['7:1 5:1 9:1 7:1', '8:1 5:.5 3:.5 5:2', '6:1 4:1 8:1 6:1', '7:2 r:2'],
        comp_pat=[(0, 0, 1), (1, 1, .5), (1.5, 2, .5), (2, 4, 1), (3, 2, .5), (3.5, 1, .5)],
        bass_pat=[(0, 0, 2), (2.5, 2, 1)], drums=[(1.5, shaker), (3.5, shaker)]),
    'fuochi': dict(  # Beach fires: warm, slightly wistful
        tonic=64, scale=MINOR, bpm=88, beats=4, lead=pluck, comp=pluck, swing=0.08,
        a='0 5 2 6', b='3 0 5 6', b2='3 6 2 2',
        melody_a=['7:1 9:.5 8:.5 7:1 4:1', '5:1.5 7:.5 9:2', '8:.5 9:.5 11:1 9:1 8:1', '8:1 6:1 4:2'],
        ending_a=['7:1 9:.5 8:.5 7:1 4:1', '5:1.5 7:.5 9:2', '9:1 8:.5 7:.5 6:1 4:1', '6:1 8:1 7:2'],
        melody_b=['10:1.5 9:.5 7:1 5:1', '9:1 7:1 4:2', '7:.5 9:.5 12:1 9:1 7:1', '8:3 r:1'],
        comp_pat=[(0, 0, 1), (.5, 2, .5), (1, 1, .5), (1.5, 2, .5), (2, 4, 1), (2.5, 2, .5), (3, 1, .5), (3.5, 2, .5)],
        bass_pat=[(0, 0, 1.5), (2, 0, .5), (3, 2, 1)], drums=[(1, tap), (2.5, shaker), (3, tap)]),
}


def render(name):
    p = PIECES[name]
    beat = 60 / p['bpm']
    bars = []  # (chord root degree, melody bar or None, full accompaniment)
    chords = [int(c) for c in p['a'].split()]
    bridge = [int(c) for c in p['b'].split()]
    bridge2 = [int(c) for c in p['b2'].split()]
    a = list(zip(chords, p['melody_a'])) + list(zip(chords, p['ending_a']))
    b = list(zip(bridge, p['melody_b'])) + list(zip(bridge2, p['melody_b'][:3] + p['ending_a'][3:]))
    bars += [(c, None) for c in chords]
    bars += a + a + b + a
    bars += [(c, None) for c in chords[:3]] + [(0, None)]

    total = int((len(bars) * p['beats'] * beat + 4) * SR)
    left, right = np.zeros(total), np.zeros(total)

    def put(sig, at, level, pan):
        i = int(at * SR)
        sig = sig[: total - i] * level
        left[i:i + len(sig)] += sig * np.cos((pan + 1) * np.pi / 4)
        right[i:i + len(sig)] += sig * np.sin((pan + 1) * np.pi / 4)

    def when(bar, b):
        late = p['swing'] if abs(b % 1 - 0.5) < 1e-6 else 0
        human = RNG.normal(0, 0.004)
        return max(0, (bar * p['beats'] + b + late) * beat + human)

    last = len(bars) - 1
    for i, (root, melody) in enumerate(bars):
        def note(k):
            return pitch(p['tonic'], p['scale'], root + (7 if k == 4 else 2 * k)) - 12
        if i == last:  # final chord, let ring
            for k in range(3):
                put(p['comp'](hz(note(k)), 3), when(i, k * 0.12), 0.2, -0.3 + 0.3 * k)
            put(bass(hz(note(0) - 12), 2.5), when(i, 0), 0.3, 0)
            continue
        for at, k, dur in p['comp_pat']:
            put(p['comp'](hz(note(k)), dur * beat), when(i, at), 0.13 * RNG.uniform(0.85, 1.1), -0.35)
        for at, k, dur in p['bass_pat']:
            put(bass(hz(note(k) - 12), dur * beat), when(i, at), 0.3, 0)
        for k in range(3):
            put(pad(hz(note(k)), p['beats'] * beat), i * p['beats'] * beat, 0.035, 0.5 * (k - 1))
        if i >= 4 or not p['drums']:
            for at, drum in p['drums']:
                put(drum(0, 0), when(i, at), 0.10 * RNG.uniform(0.8, 1.1), 0.4)
        if melody:
            at = 0.0
            for token in melody.split():
                degree, length = token.split(':')
                if degree != 'r':
                    f = hz(pitch(p['tonic'], p['scale'], int(degree)))
                    put(p['lead'](f, float(length) * beat), when(i, at), 0.30 * RNG.uniform(0.9, 1.05), 0.15)
                at += float(length)
            assert abs(at - p['beats']) < 1e-6, (name, i, melody, at)

    # Small warm room.
    n = int(1.6 * SR)
    mix = []
    for dry in (left, right):
        ir = lfilter([0.3], [1, -0.7], RNG.normal(0, 1, n)) * np.exp(-np.arange(n) / SR / 0.38)
        ir /= np.sqrt(np.sum(ir ** 2))
        mix.append(dry + 0.16 * fftconvolve(dry, ir)[:total])
    out = np.stack(mix, axis=1)
    out *= np.minimum(1, np.arange(total)[::-1] / (2.5 * SR))[:, None]
    out = np.tanh(out / np.sqrt(np.mean(out ** 2)) * 0.13)
    peak = np.max(np.abs(out))
    assert peak < 0.98, (name, peak)

    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-',
         '-metadata', f'title=Terre Vive - {name}', '-metadata', 'copyright=AGPL-3.0-or-later',
         '-c:a', 'libmp3lame', '-b:a', '80k', str(OUT / f'{name}.mp3')],
        input=out.astype('<f4').tobytes(), check=True)
    print(f'{name}: {total / SR:.0f}s peak {peak:.2f} rms {np.sqrt(np.mean(out ** 2)):.3f}')


for piece in sys.argv[1:] or PIECES:
    render(piece)
