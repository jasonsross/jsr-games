"""Generate cohesive Option C hand-painted seamless textures for Zoo Break 2 courtyard.

Produces tileable 512x512 sRGB PNG textures matching `option-c-zoo-ref.jpg`:
- cobblestone.png (warm rounded storybook courtyard pavers with soft mossy mortar)
- grass.png (sunlit warm meadow grass with painterly brush strokes)
- sand_paddock.png (warm golden-ochre habitat soil)
- wood_planks.png (warm honey-cedar boardwalk planks with beveled seams)
- brick_wall.png (warm terracotta garden brick with pale cream mortar)
- stone_blocks.png (warm carved cream-sandstone wall blocks)
"""

from __future__ import annotations

import math
import os
import sys

# Ensure Ubuntu system dist-packages (numpy, PIL) are importable even under custom python3
if "/usr/lib/python3/dist-packages" not in sys.path:
    sys.path.append("/usr/lib/python3/dist-packages")

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def tileable_value_noise(size: int, grid: int, seed: int) -> np.ndarray:
    """Smooth periodic 2D value noise in [0, 1] that tiles seamlessly."""
    rng = np.random.default_rng(seed)
    vals = rng.random((grid, grid), dtype=np.float32)

    coords = np.linspace(0.0, grid, size, endpoint=False, dtype=np.float32)
    ix = np.floor(coords).astype(np.int32)
    fx = coords - ix
    # Quintic smoothstep
    sx = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0)

    ix0 = ix % grid
    ix1 = (ix + 1) % grid

    v00 = vals[np.ix_(ix0, ix0)]
    v10 = vals[np.ix_(ix0, ix1)]
    v01 = vals[np.ix_(ix1, ix0)]
    v11 = vals[np.ix_(ix1, ix1)]

    nx0 = v00 * (1.0 - sx[None, :]) + v10 * sx[None, :]
    nx1 = v01 * (1.0 - sx[None, :]) + v11 * sx[None, :]
    return nx0 * (1.0 - sx[:, None]) + nx1 * sx[:, None]


def fbm_tileable(size: int, base_grid: int, octaves: int, seed: int) -> np.ndarray:
    out = np.zeros((size, size), dtype=np.float32)
    amp = 1.0
    total = 0.0
    for o in range(octaves):
        out += tileable_value_noise(size, base_grid * (2 ** o), seed + o * 31) * amp
        total += amp
        amp *= 0.5
    return out / total


def save_rgb(arr: np.ndarray, path: str) -> None:
    clamped = np.clip(arr, 0, 255).astype(np.uint8)
    Image.fromarray(clamped, mode="RGB").save(path, optimize=True)


def make_grass(out_path: str, size: int = 512) -> None:
    n1 = fbm_tileable(size, 6, 4, seed=101)
    n2 = fbm_tileable(size, 24, 3, seed=202)
    # Stretched painterly grass strokes
    rng = np.random.default_rng(303)
    base = np.zeros((size, size, 3), dtype=np.float32)

    # Warm sunlit storybook meadow green matching option-c-zoo-ref.jpg
    c_deep = np.array([106, 146, 62], dtype=np.float32)
    c_mid = np.array([138, 178, 76], dtype=np.float32)
    c_sun = np.array([172, 202, 92], dtype=np.float32)

    t = np.clip(n1 * 0.72 + n2 * 0.28, 0.0, 1.0)
    low_t = np.clip(t * 2.0, 0.0, 1.0)[..., None]
    high_t = np.clip((t - 0.5) * 2.0, 0.0, 1.0)[..., None]
    base = np.where(t[..., None] < 0.5, c_deep * (1.0 - low_t) + c_mid * low_t, c_mid * (1.0 - high_t) + c_sun * high_t)

    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img, "RGBA")

    # Paint subtle organic grass tuft strokes (wrapping around edges for seamless tiling!)
    for _ in range(900):
        x = int(rng.integers(0, size))
        y = int(rng.integers(0, size))
        length = int(rng.integers(6, 15))
        dx = int(rng.integers(-4, 5))
        bright = rng.random() > 0.42
        col = (186, 214, 102, 75) if bright else (88, 128, 48, 65)
        for ox in (-size, 0, size):
            for oy in (-size, 0, size):
                if -20 <= x + ox <= size + 20 and -20 <= y + oy <= size + 20:
                    draw.line([(x + ox, y + oy), (x + ox + dx, y + oy - length)], fill=col, width=2)

    img = img.filter(ImageFilter.GaussianBlur(radius=0.5))
    img.save(out_path, optimize=True)


def make_sand_paddock(out_path: str, size: int = 512) -> None:
    n1 = fbm_tileable(size, 6, 4, seed=401)
    n2 = fbm_tileable(size, 20, 3, seed=409)
    t = np.clip(n1 * 0.7 + n2 * 0.3, 0.0, 1.0)[..., None]
    c_a = np.array([196, 156, 104], dtype=np.float32)
    c_b = np.array([228, 194, 138], dtype=np.float32)
    arr = c_a * (1.0 - t) + c_b * t
    # Subtle warm pebbles
    rng = np.random.default_rng(415)
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img, "RGBA")
    for _ in range(320):
        x, y = int(rng.integers(0, size)), int(rng.integers(0, size))
        r = int(rng.integers(1, 4))
        col = (168, 126, 78, 80) if rng.random() > 0.5 else (242, 212, 162, 70)
        for ox in (-size, 0, size):
            for oy in (-size, 0, size):
                if -10 <= x + ox <= size + 10 and -10 <= y + oy <= size + 10:
                    draw.ellipse([x + ox - r, y + oy - r, x + ox + r, y + oy + r], fill=col)
    img.filter(ImageFilter.GaussianBlur(radius=0.4)).save(out_path, optimize=True)


def make_cobblestone(out_path: str, size: int = 512) -> None:
    """Warm storybook rounded cobblestone pavers with soft sage-taupe mortar."""
    n_bg = fbm_tileable(size, 8, 4, seed=501)
    # Soft warm-mossy mortar base
    mortar_a = np.array([136, 126, 104], dtype=np.float32)
    mortar_b = np.array([152, 148, 114], dtype=np.float32)
    arr = mortar_a * (1.0 - n_bg[..., None]) + mortar_b * n_bg[..., None]

    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img, "RGBA")

    rng = np.random.default_rng(505)
    rows = 8
    cols = 6
    rh = size / rows
    cw = size / cols
    palette = [
        (206, 188, 158),
        (196, 178, 150),
        (216, 198, 168),
        (188, 172, 146),
        (210, 186, 152),
        (198, 184, 160),
    ]

    for r in range(rows):
        row_off = (r % 2) * (cw * 0.5)
        for c in range(cols):
            cx = (c * cw + row_off + rng.uniform(-3.0, 3.0)) % size
            cy = (r * rh + rng.uniform(-2.5, 2.5)) % size
            bw = cw * rng.uniform(0.84, 0.90)
            bh = rh * rng.uniform(0.80, 0.88)
            base_c = palette[int(rng.integers(0, len(palette)))]
            shade = (int(base_c[0] * 0.80), int(base_c[1] * 0.78), int(base_c[2] * 0.74), 255)
            hi = (min(255, int(base_c[0] * 1.08)), min(255, int(base_c[1] * 1.07)), min(255, int(base_c[2] * 1.04)), 140)
            rad = int(min(bw, bh) * 0.28)

            for ox in (-size, 0, size):
                for oy in (-size, 0, size):
                    x0 = cx + ox - bw * 0.5
                    y0 = cy + oy - bh * 0.5
                    x1 = cx + ox + bw * 0.5
                    y1 = cy + oy + bh * 0.5
                    if x1 < -4 or x0 > size + 4 or y1 < -4 or y0 > size + 4:
                        continue
                    # Soft crevice shadow under stone
                    draw.rounded_rectangle([x0 + 2, y0 + 3, x1 + 2, y1 + 3], radius=rad, fill=(92, 82, 66, 120))
                    # Main stone bevel
                    draw.rounded_rectangle([x0, y0, x1, y1], radius=rad, fill=shade)
                    draw.rounded_rectangle([x0 + 2, y0 + 1, x1 - 2, y1 - 3], radius=max(2, rad - 2), fill=(*base_c, 255))
                    # Warm top sunlit highlight
                    draw.rounded_rectangle([x0 + 6, y0 + 4, x1 - 8, y0 + bh * 0.42], radius=max(2, rad - 4), fill=hi)

    # Subtle painterly grain overlay
    np_img = np.asarray(img, dtype=np.float32)
    grain = (fbm_tileable(size, 24, 3, seed=555) - 0.5) * 20.0
    np_img = np.clip(np_img + grain[..., None], 0, 255).astype(np.uint8)
    Image.fromarray(np_img, mode="RGB").filter(ImageFilter.GaussianBlur(radius=0.35)).save(out_path, optimize=True)


def make_wood_planks(out_path: str, size: int = 512) -> None:
    """Warm honey-cedar boardwalk planks with soft wood grain & seams."""
    rng = np.random.default_rng(601)
    # Stretched horizontal wood grain
    n_grain = tileable_value_noise(size, 48, seed=602)
    # Stretch along X by blurring horizontally
    grain_img = Image.fromarray((n_grain * 255).astype(np.uint8)).resize((size // 4, size), Image.BILINEAR).resize((size, size), Image.BILINEAR)
    grain = (np.asarray(grain_img, dtype=np.float32) / 255.0 - 0.5) * 26.0

    planks = 6
    ph = size / planks
    arr = np.zeros((size, size, 3), dtype=np.float32)
    plank_colors = [
        (178, 120, 70),
        (166, 110, 62),
        (186, 128, 76),
        (172, 114, 66),
        (182, 122, 72),
        (164, 108, 60),
    ]
    for p in range(planks):
        y0 = int(round(p * ph))
        y1 = int(round((p + 1) * ph))
        col = np.array(plank_colors[p % len(plank_colors)], dtype=np.float32)
        arr[y0:y1, :, :] = col
        # Bevel highlight near top of plank, dark seam at bottom
        if y0 + 3 < y1:
            arr[y0:y0 + 3, :, :] = np.clip(col * 1.12, 0, 255)
        if y1 - 4 >= y0:
            arr[y1 - 4:y1, :, :] = col * 0.45

    arr += grain[..., None]
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img, "RGBA")
    # Plank end butt-joints & nail dots
    for p in range(planks):
        y0 = int(round(p * ph))
        y1 = int(round((p + 1) * ph))
        jx = int((p * 173 + 90) % size)
        draw.line([(jx, y0), (jx, y1)], fill=(68, 42, 22, 220), width=3)
        for nx in (jx - 10, jx + 10):
            nxw = nx % size
            for ny in (y0 + 14, y1 - 16):
                draw.ellipse([nxw - 3, ny - 3, nxw + 3, ny + 3], fill=(58, 36, 20, 175))

    img.filter(ImageFilter.GaussianBlur(radius=0.3)).save(out_path, optimize=True)


def make_brick_wall(out_path: str, size: int = 512) -> None:
    """Warm terracotta garden bricks with pale cream mortar (matching option-c-zoo-ref.jpg)."""
    n_m = fbm_tileable(size, 12, 3, seed=701)
    arr = np.full((size, size, 3), [220, 206, 182], dtype=np.float32) + (n_m[..., None] - 0.5) * 18.0
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img, "RGBA")

    rng = np.random.default_rng(707)
    rows = 10
    cols = 5
    rh = size / rows
    cw = size / cols
    brick_pal = [
        (190, 102, 68),
        (178, 92, 60),
        (202, 114, 76),
        (184, 98, 66),
        (172, 88, 58),
    ]
    for r in range(rows):
        off = (r % 2) * (cw * 0.5)
        for c in range(cols):
            cx = (c * cw + off) % size
            cy = r * rh
            bw = cw - 7.0
            bh = rh - 7.0
            bc = brick_pal[int(rng.integers(0, len(brick_pal)))]
            hi = (min(255, int(bc[0] * 1.12)), min(255, int(bc[1] * 1.10)), min(255, int(bc[2] * 1.08)), 130)
            sh = (int(bc[0] * 0.72), int(bc[1] * 0.68), int(bc[2] * 0.64), 255)
            for ox in (-size, 0, size):
                x0 = cx + ox + 3.5
                y0 = cy + 3.5
                x1 = x0 + bw
                y1 = y0 + bh
                if x1 < -4 or x0 > size + 4:
                    continue
                draw.rounded_rectangle([x0, y0, x1, y1], radius=5, fill=sh)
                draw.rounded_rectangle([x0 + 1, y0 + 1, x1 - 2, y1 - 3], radius=4, fill=(*bc, 255))
                draw.rounded_rectangle([x0 + 4, y0 + 3, x1 - 6, y0 + bh * 0.4], radius=3, fill=hi)

    np_img = np.asarray(img, dtype=np.float32)
    grain = (fbm_tileable(size, 28, 3, seed=733) - 0.5) * 18.0
    save_rgb(np_img + grain[..., None], out_path)


def make_stone_blocks(out_path: str, size: int = 512) -> None:
    """Warm cream-sandstone masonry blocks for low exhibit walls & curbing."""
    n_m = fbm_tileable(size, 10, 3, seed=801)
    arr = np.full((size, size, 3), [148, 138, 120], dtype=np.float32) + (n_m[..., None] - 0.5) * 16.0
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img, "RGBA")

    rng = np.random.default_rng(808)
    rows = 6
    cols = 4
    rh = size / rows
    cw = size / cols
    stone_pal = [
        (212, 198, 174),
        (202, 188, 166),
        (220, 208, 184),
        (194, 182, 160),
    ]
    for r in range(rows):
        off = (r % 2) * (cw * 0.5)
        for c in range(cols):
            cx = (c * cw + off) % size
            cy = r * rh
            bw = cw - 7.0
            bh = rh - 7.0
            sc = stone_pal[int(rng.integers(0, len(stone_pal)))]
            sh = (int(sc[0] * 0.78), int(sc[1] * 0.76), int(sc[2] * 0.73), 255)
            hi = (min(255, int(sc[0] * 1.07)), min(255, int(sc[1] * 1.06)), min(255, int(sc[2] * 1.04)), 140)
            for ox in (-size, 0, size):
                x0 = cx + ox + 3.5
                y0 = cy + 3.5
                x1 = x0 + bw
                y1 = y0 + bh
                if x1 < -4 or x0 > size + 4:
                    continue
                draw.rounded_rectangle([x0, y0, x1, y1], radius=8, fill=sh)
                draw.rounded_rectangle([x0 + 2, y0 + 1, x1 - 2, y1 - 4], radius=7, fill=(*sc, 255))
                draw.rounded_rectangle([x0 + 6, y0 + 4, x1 - 8, y0 + bh * 0.38], radius=5, fill=hi)

    np_img = np.asarray(img, dtype=np.float32)
    grain = (fbm_tileable(size, 24, 3, seed=822) - 0.5) * 16.0
    save_rgb(np_img + grain[..., None], out_path)


def main() -> None:
    out_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "_previews", "legacy", "textures"))
    os.makedirs(out_dir, exist_ok=True)
    make_grass(os.path.join(out_dir, "grass.png"))
    make_sand_paddock(os.path.join(out_dir, "sand_paddock.png"))
    make_cobblestone(os.path.join(out_dir, "cobblestone.png"))
    make_wood_planks(os.path.join(out_dir, "wood_planks.png"))
    make_brick_wall(os.path.join(out_dir, "brick_wall.png"))
    make_stone_blocks(os.path.join(out_dir, "stone_blocks.png"))
    print("Generated 6 seamless Option C courtyard textures in", out_dir)


if __name__ == "__main__":
    main()
