#!/usr/bin/env python3
"""GLB 瘦身管线：把混元产出的 4K PNG 贴图压成适合 Web 的 JPEG，几何体原样保留。

用法: python3 optimize.py <in.glb> <out.glb> [--tex 1024] [--quality 86] [--normal 0.5]
"""
import argparse
import io
import json
import os
import struct
import sys

from PIL import Image

JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942


def read_glb(path):
    with open(path, "rb") as f:
        magic, version, length = struct.unpack("<4sII", f.read(12))
        assert magic == b"glTF" and version == 2, "not a glb v2 file"
        chunks = []
        while f.tell() < length:
            clen, ctype = struct.unpack("<II", f.read(8))
            chunks.append((ctype, f.read(clen)))
    js = json.loads(chunks[0][1].decode("utf-8"))
    binary = b""
    for ctype, data in chunks[1:]:
        if ctype == BIN_CHUNK:
            binary = data
    return js, binary


def write_glb(path, js, binary):
    binary += b"\x00" * ((4 - len(binary) % 4) % 4)
    js["buffers"][0]["byteLength"] = len(binary)
    js_bytes = json.dumps(js, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    js_bytes += b" " * ((4 - len(js_bytes) % 4) % 4)
    total = 12 + 8 + len(js_bytes) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<II", len(js_bytes), JSON_CHUNK))
        f.write(js_bytes)
        f.write(struct.pack("<II", len(binary), BIN_CHUNK))
        f.write(binary)


def encode_texture(raw, name, max_tex, quality, normal_scale):
    pil = Image.open(io.BytesIO(raw))
    w, h = pil.size
    lower = (name or "").lower()
    limit = max_tex
    if "normal" in lower:
        limit = max(16, int(max_tex * normal_scale))
    elif "orm" in lower or "metallic" in lower or "roughness" in lower:
        limit = max(16, int(max_tex * normal_scale))
    scale = min(1.0, limit / max(w, h))
    out_w, out_h = max(16, int(round(w * scale))), max(16, int(round(h * scale)))
    has_alpha = pil.mode in ("RGBA", "LA", "P")
    if has_alpha:
        rgba = pil.convert("RGBA")
        alpha = rgba.split()[-1]
        # 真正带透明通道的图保留 PNG（WebP/PNG 更小），否则压白底 JPEG
        if alpha.getextrema()[0] < 250:
            if (out_w, out_h) != (w, h):
                rgba = rgba.resize((out_w, out_h), Image.LANCZOS)
            buf = io.BytesIO()
            rgba.save(buf, format="WEBP", quality=quality, method=6)
            return buf.getvalue(), "image/webp", [w, h], [out_w, out_h]
        bg = Image.new("RGB", pil.size, (255, 255, 255))
        bg.paste(rgba, mask=alpha)
        pil = bg
    else:
        pil = pil.convert("RGB")
    if (out_w, out_h) != (w, h):
        pil = pil.resize((out_w, out_h), Image.LANCZOS)
    buf = io.BytesIO()
    pil.save(buf, format="JPEG", quality=quality, optimize=True, progressive=True)
    return buf.getvalue(), "image/jpeg", [w, h], [out_w, out_h]


def encode_base_color(raw, max_tex, quality, base_color_fn):
    """解码 baseColor，缩放后做像素级重上色（变体角色用），输出 JPEG。"""
    import numpy as np
    pil = Image.open(io.BytesIO(raw)).convert("RGB")
    w, h = pil.size
    scale = min(1.0, max_tex / max(w, h))
    out_w, out_h = max(16, int(round(w * scale))), max(16, int(round(h * scale)))
    if (out_w, out_h) != (w, h):
        pil = pil.resize((out_w, out_h), Image.LANCZOS)
    arr = np.asarray(pil).astype(np.float32) / 255.0
    arr = np.clip(base_color_fn(arr), 0.0, 1.0)
    out = Image.fromarray((arr * 255.0 + 0.5).astype(np.uint8), "RGB")
    buf = io.BytesIO()
    out.save(buf, format="JPEG", quality=quality, optimize=True, progressive=True)
    return buf.getvalue(), "image/jpeg", [w, h], [out_w, out_h]


def optimize(src, dst, max_tex=1024, quality=86, normal_scale=0.5, base_color_fn=None, geometry_scale=None):
    js, binary = read_glb(src)
    views = js.get("bufferViews", [])
    images = js.get("images", [])
    replaced = {}
    report = []
    before_total = 0
    after_total = 0
    for img in images:
        vi = img.get("bufferView")
        if vi is None:
            continue
        view = views[vi]
        start = view.get("byteOffset", 0)
        raw = binary[start:start + view["byteLength"]]
        before_total += len(raw)
        name = (img.get("name") or "").lower()
        is_base = "normal" not in name and "metallic" not in name and "roughness" not in name and "orm" not in name
        if is_base and base_color_fn is not None:
            data, mime, old_size, new_size = encode_base_color(raw, max_tex, quality, base_color_fn)
        else:
            data, mime, old_size, new_size = encode_texture(raw, img.get("name"), max_tex, quality, normal_scale)
        img["mimeType"] = mime
        replaced[vi] = data
        after_total += len(data)
        report.append({"name": img.get("name"), "from": old_size, "to": new_size, "bytes": len(data)})

    # 几何变形（用于派生「重甲」等体型差异）：在访问器级别直接缩放顶点。
    if geometry_scale is not None:
        sx, sy, sz = geometry_scale
        for mesh in js.get("meshes", []):
            for prim in mesh.get("primitives", []):
                pos_index = prim.get("attributes", {}).get("POSITION")
                if pos_index is None:
                    continue
                acc = js["accessors"][pos_index]
                view = views[acc["bufferView"]]
                offset = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
                stride = view.get("byteStride", 12) or 12
                count = acc["count"]
                buf = bytearray(binary[offset:offset + (count - 1) * stride + 12])
                for i in range(count):
                    x, y, z = struct.unpack_from("<3f", buf, i * stride)
                    struct.pack_into("<3f", buf, i * stride, x * sx, y * sy, z * sz)
                # 以 4 字节对齐补进二进制块，并更新 bufferView / accessor
                pad = (4 - (len(binary) % 4)) % 4
                binary = binary + (b"\x00" * pad)
                new_offset = len(binary)
                binary = binary + bytes(buf)
                new_view = dict(view)
                new_view["byteOffset"] = new_offset
                new_view["byteLength"] = len(buf)
                views.append(new_view)
                acc["bufferView"] = len(views) - 1
                acc["byteOffset"] = 0
                mn = acc.get("min"); mx = acc.get("max")
                if mn and mx:
                    acc["min"] = [mn[0] * sx, mn[1] * sy, mn[2] * sz]
                    acc["max"] = [mx[0] * sx, mx[1] * sy, mx[2] * sz]

    parts = []
    cursor = 0
    for index, view in enumerate(views):
        if index in replaced:
            data = replaced[index]
            new_view = {"buffer": 0, "byteOffset": cursor, "byteLength": len(data)}
        else:
            start = view.get("byteOffset", 0)
            data = binary[start:start + view["byteLength"]]
            new_view = dict(view)
            new_view["buffer"] = 0
            new_view["byteOffset"] = cursor
        pad = (4 - cursor % 4) % 4
        if pad:
            parts.append(b"\x00" * pad)
            cursor += pad
            new_view["byteOffset"] = cursor
        parts.append(data)
        cursor += len(data)
        views[index] = new_view
    new_binary = b"".join(parts)
    js["buffers"] = [{"byteLength": len(new_binary)}]
    # 有些导出带扩展声明，保持原样即可（GLTFLoader 支持）。
    os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    write_glb(dst, js, new_binary)
    # 统计几何规模
    tris = 0
    verts = 0
    for mesh in js.get("meshes", []):
        for prim in mesh.get("primitives", []):
            pos = prim.get("attributes", {}).get("POSITION")
            if pos is not None:
                verts += js["accessors"][pos]["count"]
            idx = prim.get("indices")
            if idx is not None:
                tris += js["accessors"][idx]["count"] // 3
            elif pos is not None:
                tris += js["accessors"][pos]["count"] // 3
    return {
        "src_bytes": os.path.getsize(src),
        "dst_bytes": os.path.getsize(dst),
        "verts": verts,
        "tris": tris,
        "textures": report,
        "tex_before": before_total,
        "tex_after": after_total,
        "materials": len(js.get("materials", [])),
        "primitives": sum(len(m.get("primitives", [])) for m in js.get("meshes", [])),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--tex", type=int, default=1024)
    ap.add_argument("--quality", type=int, default=86)
    ap.add_argument("--normal", type=float, default=0.5)
    args = ap.parse_args()
    info = optimize(args.src, args.dst, args.tex, args.quality, args.normal)
    print(json.dumps(info, ensure_ascii=False))


if __name__ == "__main__":
    main()
