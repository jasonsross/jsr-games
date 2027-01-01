"""Makes the two repeating pictures the water is drawn with. Run: python art/water/bake.py

water_waves: a patch of real sea, added up from thousands of waves the way films and big games do it.
             Red and green = which way the surface leans, blue = how high it is.
water_light: red = sunlight bent by that surface and gathered on the bottom, green = foam, blue = soft clouds to mirror.
"""
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / 'public/textures'
N = 512
rng = np.random.default_rng(7)
k1 = np.fft.fftfreq(N) * N
KX, KY = np.meshgrid(k1, k1)
K = np.hypot(KX, KY)
K[0, 0] = 1


def field(strength):
    """A repeating surface whose waves of each length are this strong."""
    noise = np.fft.fft2(rng.normal(size=(N, N)))
    f = np.fft.ifft2(noise * np.where(K > 0.5, strength, 0)).real
    f -= f.mean()
    return f / f.std()


def soft(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


# Waves: mostly along the wind, few very long ones, fading towards the finest ripples
along = (KX * 0.85 + KY * 0.5) / K
sea = field(np.exp(-((3.5 / K) ** 2)) * K ** -1.9 * (0.25 + along ** 2) * np.exp(-((K / 75) ** 2)))
spectrum = np.fft.fft2(sea)
dx = np.fft.ifft2(spectrum * 1j * KX).real
dy = np.fft.ifft2(spectrum * 1j * KY).real
lean = 3.2 * max(dx.std(), dy.std())
byte = lambda a: np.clip(a * 127.5 + 127.5, 0, 255).astype(np.uint8)
Image.fromarray(np.dstack([byte(dx / lean), byte(dy / lean), byte(sea / 3.2)])).save(OUT / 'water_waves.webp', quality=92, method=6)

# Sunlight on the bottom: send light through a gentler surface and count where it lands
calm = field(np.exp(-((4 / K) ** 2)) * K ** -2.6 * np.exp(-((K / 22) ** 2)))
c = np.fft.fft2(calm)
M = 4
light = np.zeros(N * N)
gx, gy = np.fft.ifft2(c * 1j * KX).real, np.fft.ifft2(c * 1j * KY).real
reach = 8 / max(gx.std(), gy.std())
yy, xx = np.mgrid[0:N, 0:N].astype(float)
for sy in range(M):
    for sx in range(M):
        ox, oy = (sx + .5) / M, (sy + .5) / M
        shift = np.exp(2j * np.pi * (KX * ox + KY * oy) / N)
        px = xx + ox + np.fft.ifft2(c * 1j * KX * shift).real * reach
        py = yy + oy + np.fft.ifft2(c * 1j * KY * shift).real * reach
        ix, iy = np.floor(px).astype(int), np.floor(py).astype(int)
        fx, fy = px - ix, py - iy
        for a, b, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
            light += np.bincount((((iy + b) % N) * N + (ix + a) % N).ravel(), w.ravel(), N * N)
light = light.reshape(N, N) / M ** 2
light = np.fft.ifft2(np.fft.fft2(light) * np.exp(-((K / 60) ** 2))).real
light = np.clip((light - 0.6) / 2.6, 0, 1)

# Foam: curly lace with holes of many sizes
warp = [field(K ** -2.2 * np.exp(-((K / 30) ** 2))) * 9 for _ in range(2)]
def lace(size):
    f = field(np.exp(-((np.log(K / size) / 0.42) ** 2)))
    f = f[(yy + warp[0]).astype(int) % N, (xx + warp[1]).astype(int) % N]
    return 1 - np.clip(np.abs(f) / 1.1, 0, 1)
foam = np.maximum(lace(9) ** 1.5, lace(22) ** 1.8 * 0.85) * 0.75 + lace(50) * 0.25
patch = field(K ** -2.0 * np.exp(-((K / 12) ** 2)))
foam = np.clip(foam * (0.8 + 0.16 * patch), 0, 1)
foam = np.fft.ifft2(np.fft.fft2(foam) * np.exp(-((K / 150) ** 2))).real
# Every level of grey equally common, so "a third covered in foam" is simply a third
rank = foam.ravel().argsort().argsort().reshape(N, N) / N ** 2

clouds = soft(field(K ** -2.1 * np.exp(-((K / 60) ** 2))), -0.3, 1.6)
Image.fromarray((np.dstack([light, rank, clouds]) * 255).clip(0, 255).astype(np.uint8)).save(OUT / 'water_light.webp', quality=88, method=6)
