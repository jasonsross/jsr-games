"""The close-up patterns that every model shares: stone, wood and so on, all in one picture, public/textures/close_up.webp.

    python3 art/blender/patterns.py

Mid grey changes nothing; lighter and darker tint what's painted on the model. Each pattern repeats without a seam, and `relief.py`
says which materials get which one, how large and how strong. Plain Python: no Blender needed.
"""

import pathlib

import numpy as np
from PIL import Image

N = 512
rng = np.random.default_rng(11)
_f = np.fft.fftfreq(N) * N
FX, FY = np.meshgrid(_f, _f)
Y, X = np.mgrid[:N, :N].astype(float)


def noise(lo, hi, along=1.0, fall=1.0, angle=0.0):
    """Seamless noise with features N/hi to N/lo dots in size. `along` below 1 stretches it sideways."""
    k = np.hypot(FX / along, FY)
    n = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * np.where((k >= lo) & (k < hi), 1 / np.maximum(k, 1) ** fall, 0)).real
    return n / n.std()


def smooth(v, lo, hi):
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def blur(v, r):
    return np.fft.ifft2(np.fft.fft2(v) * np.exp(-2 * (np.pi * r / N) ** 2 * (FX**2 + FY**2))).real


def cells(nx, ny, wobble=0.0, stagger=False):
    """Seamless cells. Returns the distance to the nearest edge, in dots, and a number from 0 to 1 for each cell."""
    wx, wy = (X + wobble * noise(2, 14), Y + wobble * noise(2, 14)) if wobble else (X, Y)
    first, second, who = np.full((N, N), 1e9), np.full((N, N), 1e9), np.zeros((N, N))
    sx, sy = N / nx, N / ny
    for j in range(ny):
        for i in range(nx):
            px, py = (i + rng.random() * 0.8 + 0.1) * sx, (j + rng.random() * 0.8 + 0.1) * sy
            dx, dy = np.abs(wx - px) % N, np.abs(wy - py) % N
            d = np.hypot(np.minimum(dx, N - dx) / sx, np.minimum(dy, N - dy) / sy) * min(sx, sy)
            near = d < first
            second = np.where(near, first, np.minimum(second, d))
            who = np.where(near, rng.random(), who)
            first = np.minimum(first, d)
    return (second - first) / 2, who


def light(h, k):
    """Lights a height from above and a little from the left, as a painter would."""
    return k * (np.roll(h, 1, 0) - np.roll(h, -1, 0) + 0.5 * (np.roll(h, 1, 1) - np.roll(h, -1, 1)))


def brush(size, angle_stretch=0.3):
    """Flat dabs of paint: soft noise cut into a few tones."""
    n = noise(N / size / 2, N / size * 1.6, angle_stretch, 0.6)
    return (smooth(n, -0.9, -0.5) + smooth(n, -0.1, 0.2) + smooth(n, 0.7, 1.1)) / 3 - 0.5


def stone():
    edge, tone = cells(7, 7, 7)
    h = 5 * smooth(edge, 0, 7) + 2.2 * blur(noise(6, 60, fall=0.8), 1.2)
    _, small = cells(20, 20, 4)
    pits = smooth(noise(14, 46, fall=0.3), 1.35, 1.9)
    crack = np.exp(-(cells(3, 3, 13)[0] / 1.5) ** 2) * smooth(noise(1, 4), -0.2, 0.5)
    return 0.16 * (tone - 0.5) + 0.12 * (small - 0.5) + light(h, 0.055) + 0.09 * brush(26, 0.8) - 0.17 * blur(pits, 0.8) - 0.34 * crack + 0.16 * np.roll(crack, 3, 0)


def wood():
    bend = 9 * noise(1, 4, 0.5)
    rows = np.clip((Y + bend), -N, 2 * N) % N
    lines = noise(8, 70, 0.045, 0.75)
    at = rows.astype(int) % N
    lines = lines[at, X.astype(int)]
    broad = noise(3, 16, 0.08, 0.7)[at, X.astype(int)]
    dark = smooth(lines, 0.9, 1.9)
    knots = np.zeros((N, N))
    for _ in range(5):
        x, y = rng.random(2) * N
        dx, dy = (X - x + N / 2) % N - N / 2, (Y - y + N / 2) % N - N / 2
        r = np.hypot(dx / 2.1, dy)
        knots += np.exp(-((r / 7) ** 2)) * 0.9 + 0.35 * np.exp(-(((r - 12) / 2.4) ** 2)) + 0.2 * np.exp(-(((r - 19) / 2.6) ** 2))
    return 0.07 * broad + light(lines, 0.07) - 0.26 * dark - 0.2 * knots + 0.03 * noise(40, 200, 0.1, 0)


def bark():
    edge, tone = cells(5, 15, 7)
    h = 6 * smooth(edge, 0.5, 7) + 1.1 * noise(10, 80, 0.3, 0.7)
    return 0.2 * (tone - 0.5) + light(h, 0.06) - 0.36 * (1 - smooth(edge, 0, 4)) + 0.13


def straw():
    v = np.zeros((N, N))
    for _ in range(1500):
        x, y, long, tone, lean = rng.random() * N, rng.random() * N, rng.uniform(40, 110), rng.normal(0, 0.2), rng.normal(0, 0.09)
        xs = np.arange(int(long))
        for w, t in ((0, tone + 0.05), (1, tone), (2, tone - 0.03), (3, tone - 0.24)):
            v[((y + xs * lean + w).astype(int)) % N, (x + xs).astype(int) % N] = t
    return blur(v, 0.6) * 0.95


def plaster():
    h = noise(4, 50, 0.5, 1.0)
    strokes = noise(12, 90, 0.16, 0.5)
    return 0.06 * brush(60, 0.6) + 0.035 * strokes + light(blur(h, 1), 0.07) - 0.06 * smooth(noise(5, 30), 1.4, 2.2)


def tile():
    # Runs down the slope: glaze that pooled and wore, and courses that overlap
    streak = noise(6, 60, 0.07, 0.6)
    course = (X % (N / 4)) / (N / 4)
    tone = rng.random((8, 4))[(Y * 8 // N).astype(int), (X * 4 // N).astype(int)]
    return 0.07 * streak + 0.13 * (tone - 0.5) - 0.3 * np.exp(-(((course - 0.02) / 0.025) ** 2)) + 0.16 * np.exp(-(((course - 0.95) / 0.04) ** 2)) + 0.07 * smooth(streak, 1.1, 2)


def leaves():
    v = np.full((N, N), -0.2)
    for layer in range(3):
        for _ in range(620):
            x, y, a, long, tone = rng.random() * N, rng.random() * N, rng.random() * 2 * np.pi, rng.uniform(13, 23), rng.normal(layer * 0.13 - 0.1, 0.06)
            r = int(long)
            ys, xs = np.mgrid[-r:r + 1, -r:r + 1]
            u, w = (xs * np.cos(a) + ys * np.sin(a)) / long, (-xs * np.sin(a) + ys * np.cos(a)) / (long * 0.42)
            inside = np.abs(w) < 1 - u * u * 1.1
            shade = tone + 0.1 * (w * np.cos(a) < 0) - 0.16 * (np.abs(w) < 0.1)
            iy, ix = (ys + int(y)) % N, (xs + int(x)) % N
            v[iy[inside], ix[inside]] = shade[inside]
    return blur(v, 0.7)


def snow():
    drift = noise(2, 14, 0.55, 1.1)
    return light(blur(drift, 3), 0.5) + 0.025 * brush(46, 0.5) + 0.06 * smooth(noise(50, 120, fall=0), 2.6, 3.4)


# Each pattern, and how strong it is at the game's distance, where three of its dots share one on the screen
ORDER = ((stone, 0.15), (wood, 0.14), (bark, 0.15), (straw, 0.14), (plaster, 0.065), (tile, 0.11), (leaves, 0.14), (snow, 0.05))

if __name__ == "__main__":
    strips = []
    for make, strength in ORDER:
        v = make()
        v = v - v.mean()
        v *= strength / blur(v, 1.3).std()
        # Soft limits, and as much lighter as darker, so that models keep their colour
        v = np.tanh(v / 0.45) * 0.45
        v += 0.5 - v.mean()
        strips.append(v)
        print(f"{make.__name__}: contrast {v.std():.3f}")
    out = pathlib.Path(__file__).resolve().parents[2] / "public/textures/close_up.webp"
    Image.fromarray((np.concatenate(strips) * 255).round().astype("uint8")).save(out, quality=82, method=6)
    print(out.stat().st_size // 1024, "KB")
