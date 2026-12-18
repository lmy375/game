#!/usr/bin/env python3
"""派生角色变体：当混元每日额度用尽时，用已生成的高面数 T-pose 身体做「配色 / 体型重制」，
得到同一美术风格、同一骨骼契约的其余 5 个角色（wind_mage / lancer / enemy_archer /
enemy_soldier / enemy_heavy）。换回原生混元 GLB 时只需覆盖对应文件，无需改代码。

用法: python3 variants.py [names...]
"""
import os
import sys

import numpy as np

import optimize

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "src", "platform", "three2", "models")
RAW = os.path.join(HERE, "raw")


def rgb_to_hsv(arr):
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    mx = arr.max(axis=-1)
    mn = arr.min(axis=-1)
    df = mx - mn
    h = np.zeros_like(mx)
    nz = df > 1e-6
    rr = nz & (mx == r)
    gg = nz & (mx == g) & ~rr
    bb = nz & ~rr & ~gg
    h[rr] = (((g - b)[rr] / df[rr]) % 6.0)
    h[gg] = ((b - r)[gg] / df[gg]) + 2.0
    h[bb] = ((r - g)[bb] / df[bb]) + 4.0
    h = (h / 6.0) % 1.0
    s = np.where(mx > 1e-6, df / np.maximum(mx, 1e-6), 0.0)
    return h, s, mx


def hsv_to_rgb(h, s, v):
    i = np.floor(h * 6.0).astype(np.int32)
    f = h * 6.0 - i
    p = v * (1.0 - s)
    q = v * (1.0 - f * s)
    t = v * (1.0 - (1.0 - f) * s)
    i = i % 6
    r = np.choose(i, [v, q, p, p, t, v])
    g = np.choose(i, [t, v, v, q, p, p])
    b = np.choose(i, [p, p, t, v, v, q])
    return np.stack([r, g, b], axis=-1)


def sstep(v, a, b):
    t = np.clip((v - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def band(v, a, b, f=0.02):
    return sstep(v, a - f, a + f) * (1.0 - sstep(v, b - f, b + f))


def hue_near(h, center, half, f=0.02):
    d = np.abs(((h - center + 0.5) % 1.0) - 0.5)
    return 1.0 - sstep(d, half - f, half + f)


def mix_hsv(h, s, v, mask, th, ts, tv):
    """把 mask 覆盖的像素朝目标 HSV 混合；色相走圆周最短路径。"""
    dh = ((th - h + 0.5) % 1.0) - 0.5
    nh = (h + dh * mask) % 1.0
    ns = np.clip(s + (ts - s) * mask, 0.0, 1.0)
    nv = np.clip(v + (tv - v) * mask, 0.0, 1.0)
    return nh, ns, nv


def skin_mask(h, s, v):
    return band(h, 0.02, 0.11, 0.02) * band(s, 0.10, 0.48, 0.06) * sstep(v, 0.52, 0.7)


# ---------------- 各变体的重上色函数：输入输出都是 [0,1] 的 RGB 数组 ----------------

def recolor_wind_mage(arr):
    """fire_mage 的赤红长袍 → 风术士的青碧长袍 + 墨绿发色。"""
    h, s, v = rgb_to_hsv(arr)
    skin = skin_mask(h, s, v)
    reds = sstep(s, 0.30, 0.45) * hue_near(h, 0.0, 0.085, 0.015) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, reds, (0.445 + (h % 0.1) * 0.5) % 1.0, np.clip(s * 0.95, 0, 1), np.clip(v * 1.28 + 0.02, 0, 1))
    # 亮橙火焰纹 → 薄荷青荧光纹
    flame = sstep(s, 0.45, 0.6) * hue_near(h, 0.105, 0.045, 0.012) * sstep(v, 0.62, 0.8) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, flame, 0.45, 0.8, np.clip(v * 1.05, 0, 1))
    # 暗红阴影 → 深青
    dark = sstep(s, 0.3, 0.5) * hue_near(h, 0.0, 0.09, 0.015) * (1 - sstep(v, 0.2, 0.32)) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, dark, 0.47, 0.7, v * 1.1)
    return hsv_to_rgb(h, s, v)


def recolor_lancer(arr):
    """swordsman 的白衣黑发 → 枪兵的蓝甲蓝发。"""
    h, s, v = rgb_to_hsv(arr)
    skin = skin_mask(h, s, v)
    # 深色头发 → 宝蓝
    hair = (1 - sstep(v, 0.26, 0.36)) * (1 - sstep(s, 0.34, 0.5)) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, hair, 0.625, 0.78, np.clip(0.24 + v * 0.9, 0, 0.62))
    # 白色布面 → 钢蓝
    white = (1 - sstep(s, 0.16, 0.26)) * sstep(v, 0.42, 0.6) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, white, 0.60, 0.34, np.clip(v * 0.82, 0, 1))
    # 浅蓝内衬 → 深宝蓝
    pale = sstep(s, 0.10, 0.2) * hue_near(h, 0.58, 0.12, 0.03) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, pale, 0.625, np.clip(s * 1.7 + 0.25, 0, 0.92), np.clip(v * 0.82, 0, 1))
    # 金边 → 亮金
    gold = sstep(s, 0.25, 0.4) * hue_near(h, 0.11, 0.055, 0.02) * sstep(v, 0.3, 0.5) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, gold, 0.105, np.clip(s * 0.9, 0, 1), np.clip(v * 1.08 + 0.04, 0, 1))
    return hsv_to_rgb(h, s, v)


def recolor_enemy_archer(arr):
    """swordsman 的白蓝 → 森林绿游侠 + 银灰头发。"""
    h, s, v = rgb_to_hsv(arr)
    skin = skin_mask(h, s, v)
    hair = (1 - sstep(v, 0.28, 0.4)) * (1 - sstep(s, 0.32, 0.46)) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, hair, 0.58, 0.10, np.clip(0.30 + v * 1.5, 0, 0.78))
    white = (1 - sstep(s, 0.16, 0.26)) * sstep(v, 0.4, 0.58) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, white, 0.345, 0.42, np.clip(v * 0.60, 0, 0.62))
    pale = sstep(s, 0.12, 0.24) * np.maximum(hue_near(h, 0.58, 0.13, 0.03), hue_near(h, 0.20, 0.04, 0.02)) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, pale, 0.30, 0.46, np.clip(v * 0.52, 0, 0.5))
    gold = sstep(s, 0.25, 0.4) * hue_near(h, 0.11, 0.05, 0.02) * sstep(v, 0.3, 0.5) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, gold, 0.095, np.clip(s * 0.9, 0, 1), np.clip(v * 0.86, 0, 1))
    return hsv_to_rgb(h, s, v)


def recolor_enemy_soldier(arr):
    """fire_mage 的赤红 → 近战兵的焦铁甲 + 暗红纹 + 铁面。"""
    h, s, v = rgb_to_hsv(arr)
    skin = skin_mask(h, s, v)
    # 面部/皮肤 → 暗铁面甲
    h, s, v = mix_hsv(h, s, v, skin, 0.60, 0.14, np.clip(v * 0.40, 0, 1))
    reds = sstep(s, 0.30, 0.45) * hue_near(h, 0.0, 0.085, 0.015) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, reds, 0.60, 0.20, np.clip(v * 0.86 + 0.02, 0, 1))
    flame = sstep(s, 0.45, 0.6) * hue_near(h, 0.105, 0.045, 0.012) * sstep(v, 0.62, 0.8) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, flame, 0.60, 0.18, np.clip(v * 0.72, 0, 1))
    gold = sstep(s, 0.25, 0.4) * hue_near(h, 0.11, 0.05, 0.02) * (1 - skin) * (1 - flame)
    h, s, v = mix_hsv(h, s, v, gold, 0.065, 0.62, np.clip(v * 0.78, 0, 1))
    return hsv_to_rgb(h, s, v)


def recolor_enemy_heavy(arr):
    """fire_mage 的赤红 → 重甲兵的黑铁甲 + 熔火红发。"""
    h, s, v = rgb_to_hsv(arr)
    skin = skin_mask(h, s, v)
    h, s, v = mix_hsv(h, s, v, skin, 0.60, 0.12, np.clip(v * 0.30, 0, 1))
    flame = sstep(s, 0.45, 0.6) * hue_near(h, 0.105, 0.045, 0.012) * sstep(v, 0.62, 0.8) * (1 - skin)
    h, s, v = mix_hsv(h, s, v, flame, 0.02, 0.88, np.clip(v * 1.0, 0, 1))
    gold = sstep(s, 0.25, 0.4) * hue_near(h, 0.11, 0.05, 0.02) * (1 - skin) * (1 - flame)
    h, s, v = mix_hsv(h, s, v, gold, 0.055, 0.68, np.clip(v * 0.68, 0, 1))
    reds = sstep(s, 0.30, 0.45) * hue_near(h, 0.0, 0.085, 0.015) * (1 - skin) * (1 - flame)
    # 高亮红（头发）变成熔火红，暗红（长袍）压成黑铁
    hair = reds * sstep(v, 0.36, 0.5)
    cloth = reds * (1 - sstep(v, 0.36, 0.5))
    h, s, v = mix_hsv(h, s, v, cloth, 0.61, 0.16, np.clip(v * 0.62 + 0.02, 0, 1))
    h, s, v = mix_hsv(h, s, v, hair, 0.015, 0.9, np.clip(v * 0.9, 0, 1))
    return hsv_to_rgb(h, s, v)


VARIANTS = {
    "wind_mage": dict(base="fire_mage", fn=recolor_wind_mage, tex=1024, quality=86, scale=None),
    "lancer": dict(base="swordsman", fn=recolor_lancer, tex=1024, quality=86, scale=None),
    "enemy_archer": dict(base="swordsman", fn=recolor_enemy_archer, tex=768, quality=84, scale=None),
    "enemy_soldier": dict(base="fire_mage", fn=recolor_enemy_soldier, tex=768, quality=84, scale=None),
    # 网格空间里 z 才是身高方向（节点有 +90° X 旋转）：放大宽度/厚度，身高不变。
    "enemy_heavy": dict(base="fire_mage", fn=recolor_enemy_heavy, tex=768, quality=84, scale=(1.16, 1.13, 1.0)),
}


def main():
    names = sys.argv[1:] or list(VARIANTS)
    os.makedirs(OUT, exist_ok=True)
    for name in names:
        spec = VARIANTS[name]
        src = os.path.join(RAW, spec["base"], "file.glb")
        dst = os.path.join(OUT, f"body_{name}.glb")
        info = optimize.optimize(src, dst, max_tex=spec["tex"], quality=spec["quality"], normal_scale=0.5,
                                 base_color_fn=spec["fn"], geometry_scale=spec["scale"])
        print(f"{name:15s} <- {spec['base']:10s} {info['dst_bytes']/1e6:4.2f}MB tris={info['tris']} verts={info['verts']}")


if __name__ == "__main__":
    main()
