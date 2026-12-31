"""Compress embedded PNG textures inside glTF binary (.glb) files to WebP (EXT_texture_webp).

Preserves all geometry, skinning, animations, materials, and bufferView alignment (4-byte).
Normal maps are encoded at higher quality (q=94) to avoid tangent-space shading artifacts.
"""

from __future__ import annotations

import io
import json
import pathlib
import struct
import sys
from PIL import Image

GLB_MAGIC = b"glTF"
GLB_VERSION = 2
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942


def pad4(data: bytes, pad_byte: bytes = b"\x00") -> bytes:
    rem = len(data) % 4
    if rem == 0:
        return data
    return data + pad_byte * (4 - rem)


def find_normal_image_indices(gltf: dict) -> set[int]:
    normal_tex_indices: set[int] = set()
    for mat in gltf.get("materials", []):
        nt = mat.get("normalTexture")
        if isinstance(nt, dict) and "index" in nt:
            normal_tex_indices.add(nt["index"])
    textures = gltf.get("textures", [])
    img_indices: set[int] = set()
    for tidx in normal_tex_indices:
        if 0 <= tidx < len(textures):
            tex = textures[tidx]
            src = tex.get("source")
            if src is None:
                ext = tex.get("extensions", {}).get("EXT_texture_webp", {})
                src = ext.get("source")
            if isinstance(src, int):
                img_indices.add(src)
    return img_indices


def compress_glb(path: pathlib.Path, albedo_q: int = 84, normal_q: int = 94) -> tuple[int, int]:
    raw = path.read_bytes()
    orig_size = len(raw)

    magic, version, total_len = struct.unpack_from("<4sII", raw, 0)
    if magic != GLB_MAGIC or version != GLB_VERSION:
        raise ValueError(f"{path} is not a valid glTF 2.0 GLB")

    offset = 12
    json_bytes = None
    bin_bytes = b""

    while offset < total_len:
        chunk_len, chunk_type = struct.unpack_from("<II", raw, offset)
        offset += 8
        chunk_data = raw[offset : offset + chunk_len]
        offset += chunk_len
        if chunk_type == CHUNK_JSON:
            json_bytes = chunk_data
        elif chunk_type == CHUNK_BIN:
            bin_bytes = chunk_data

    if json_bytes is None:
        raise ValueError(f"{path} missing JSON chunk")

    gltf = json.loads(json_bytes.decode("utf-8"))
    images = gltf.get("images", [])
    buffer_views = gltf.get("bufferViews", [])

    if not images or not buffer_views:
        return orig_size, orig_size

    normal_imgs = find_normal_image_indices(gltf)
    image_bv_to_img: dict[int, int] = {}
    for img_idx, img in enumerate(images):
        bv = img.get("bufferView")
        if isinstance(bv, int):
            image_bv_to_img[bv] = img_idx

    # Rebuild BIN chunk in bufferView order, replacing PNG image slices with WebP.
    new_bin_parts: list[bytes] = []
    cur_offset = 0
    converted_images: set[int] = set()

    for bv_idx, bv in enumerate(buffer_views):
        bv_off = bv.get("byteOffset", 0)
        bv_len = bv["byteLength"]
        slice_bytes = bin_bytes[bv_off : bv_off + bv_len]

        if bv_idx in image_bv_to_img:
            img_idx = image_bv_to_img[bv_idx]
            img_def = images[img_idx]
            mime = img_def.get("mimeType", "")
            if mime in ("image/png", "image/jpeg"):
                pil_img = Image.open(io.BytesIO(slice_bytes))
                buf = io.BytesIO()
                q = normal_q if img_idx in normal_imgs else albedo_q
                pil_img.save(buf, format="WEBP", quality=q, method=6)
                webp_bytes = buf.getvalue()
                if len(webp_bytes) < len(slice_bytes):
                    slice_bytes = webp_bytes
                    img_def["mimeType"] = "image/webp"
                    converted_images.add(img_idx)
            elif mime == "image/webp":
                converted_images.add(img_idx)

        bv["byteOffset"] = cur_offset
        bv["byteLength"] = len(slice_bytes)
        padded = pad4(slice_bytes, b"\x00")
        new_bin_parts.append(padded)
        cur_offset += len(padded)

    if not converted_images:
        return orig_size, orig_size

    # Wire EXT_texture_webp for every texture referencing a WebP image.
    for tex in gltf.get("textures", []):
        src = tex.get("source")
        if src is None:
            src = tex.get("extensions", {}).get("EXT_texture_webp", {}).get("source")
        if src in converted_images:
            tex.pop("source", None)
            exts = tex.setdefault("extensions", {})
            exts["EXT_texture_webp"] = {"source": src}

    ext_used = gltf.setdefault("extensionsUsed", [])
    if "EXT_texture_webp" not in ext_used:
        ext_used.append("EXT_texture_webp")
    ext_req = gltf.setdefault("extensionsRequired", [])
    if "EXT_texture_webp" not in ext_req:
        ext_req.append("EXT_texture_webp")

    new_bin = b"".join(new_bin_parts)
    if gltf.get("buffers"):
        gltf["buffers"][0]["byteLength"] = len(new_bin)

    new_json = pad4(json.dumps(gltf, separators=(",", ":")).encode("utf-8"), b" ")
    new_total = 12 + 8 + len(new_json) + 8 + len(new_bin)

    out = bytearray()
    out += struct.pack("<4sII", GLB_MAGIC, GLB_VERSION, new_total)
    out += struct.pack("<II", len(new_json), CHUNK_JSON)
    out += new_json
    out += struct.pack("<II", len(new_bin), CHUNK_BIN)
    out += new_bin

    path.write_bytes(bytes(out))
    return orig_size, len(out)


def main() -> int:
    root = pathlib.Path(__file__).resolve().parents[2] / "public" / "models"
    # Every model, or only the files given.
    glbs = [pathlib.Path(a).resolve() for a in sys.argv[1:]] or sorted(root.rglob("*.glb"))
    total_before = 0
    total_after = 0
    for glb in glbs:
        before, after = compress_glb(glb)
        total_before += before
        total_after += after
        pct = 100.0 * (1.0 - after / max(before, 1))
        print(f"  {glb.relative_to(root)!s:32s} {before/1024:7.1f} KB -> {after/1024:7.1f} KB  (-{pct:4.1f}%)")
    pct_all = 100.0 * (1.0 - total_after / max(total_before, 1))
    print(f"TOTAL: {total_before/1024/1024:.2f} MB -> {total_after/1024/1024:.2f} MB (-{pct_all:.1f}%)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
