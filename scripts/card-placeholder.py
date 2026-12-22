"""Turns the renders of assets/blender/units_pozzi.py into placeholder card art:
a painterly (Kuwahara) pass, warm grading, 480x600 webp in src/assets/cards.

    python3 scripts/card-placeholder.py <folder with <card id>.png>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, uniform_filter

OUT = Path(__file__).resolve().parent.parent / 'src/assets/cards'


def kuwahara(img, r):
    """Each pixel takes the mean of its least varied quadrant: brush strokes."""
    grey = img.mean(axis=2)
    size, best, out = r + 1, None, np.zeros_like(img)
    mean_c = np.stack([uniform_filter(img[..., k], size) for k in range(3)], axis=2)
    mean, var = uniform_filter(grey, size), uniform_filter(grey ** 2, size)
    var = var - mean ** 2
    h = r // 2 + 1
    for dy in (-h, h):
        for dx in (-h, h):
            v = np.roll(var, (dy, dx), (0, 1))
            c = np.roll(mean_c, (dy, dx), (0, 1))
            take = np.ones_like(v, bool) if best is None else v < best
            out[take] = c[take]
            best = v if best is None else np.minimum(best, v)
    return out


rng = np.random.default_rng(3)
for path in sorted(Path(sys.argv[1]).glob('*.png')):
    img = np.asarray(Image.open(path).convert('RGB').resize((960, 1200)), float) / 255
    # Uneven pigment, then strokes in two sizes.
    blotch = sum(gaussian_filter(rng.normal(0, 1, img.shape[:2]), s) * s for s in (6, 18, 50))
    img = np.clip(img * (1 + 0.05 * blotch[..., None]), 0, 1)
    img = 0.65 * kuwahara(img, 9) + 0.35 * kuwahara(img, 4)
    y, x = np.mgrid[-1:1:1200j, -1:1:960j]
    img *= (1 - 0.22 * np.clip(x ** 2 + y ** 2 - 0.5, 0, 1))[..., None]
    img = np.clip((img - 0.5) * 1.08 + 0.5, 0, 1) * [1.03, 1.0, 0.94]
    img += 0.012 * gaussian_filter(rng.normal(0, 1, img.shape[:2]), 1)[..., None] * 3
    out = Image.fromarray((np.clip(img, 0, 1) * 255).astype('uint8'))
    # The filter smears the outermost pixels: crop them away.
    out = out.crop((16, 20, 944, 1180)).resize((480, 600), Image.LANCZOS)
    out.save(OUT / f'{path.stem}.webp', quality=88)
    print(path.stem, (OUT / f'{path.stem}.webp').stat().st_size // 1024, 'KB')
