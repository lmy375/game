#!/usr/bin/env python3
"""把 raw/<job>/file.glb 批量瘦身到 src/platform/three2/models/。
用法: python3 build_models.py [names...]
"""
import json
import os
import sys

import optimize

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "src", "platform", "three2", "models")

# job -> (输出文件名, 贴图边长, JPEG 质量)
PLAN = {
    # 主角 / 头部 / 服饰：面数高，贴图 1024
    "swordsman": ("body_swordsman", 1024, 86),
    "ice_mage": ("body_ice_mage", 1024, 86),
    "fire_mage": ("body_fire_mage", 1024, 86),
    "wind_mage": ("body_wind_mage", 1024, 86),
    "lancer": ("body_lancer", 1024, 86),
    # 敌方单位：面数低一档，贴图 768
    "enemy_soldier": ("body_enemy_soldier", 768, 84),
    "enemy_heavy": ("body_enemy_heavy", 768, 84),
    "enemy_archer": ("body_enemy_archer", 768, 84),
    # 分离的武器 / 服装：512
    "sword_hero": ("weapon_sword_hero", 512, 84),
    "staff_fire": ("weapon_staff_fire", 512, 84),
    "staff_wind": ("weapon_staff_wind", 512, 84),
    "staff_ice": ("weapon_staff_ice", 512, 84),
    "spear_lancer": ("weapon_spear_lancer", 512, 84),
    "sword_enemy": ("weapon_sword_enemy", 512, 84),
    "mace_heavy": ("weapon_mace_heavy", 512, 84),
    "bow_archer": ("weapon_bow_archer", 512, 84),
    "cape_lancer": ("gear_cape_lancer", 512, 84),
    "cape_fire": ("gear_cape_fire", 512, 84),
    "ice_wings": ("gear_ice_wings", 512, 84),
    "shield_heavy": ("gear_shield_heavy", 512, 84),
    "quiver_archer": ("gear_quiver_archer", 512, 84),
    # 低面数道具
    "crate": ("prop_crate", 512, 84),
    "wall": ("prop_wall", 512, 84),
}


def main():
    names = sys.argv[1:] or list(PLAN)
    os.makedirs(OUT, exist_ok=True)
    rows = []
    for name in names:
        src = os.path.join(HERE, "raw", name, "file.glb")
        if not os.path.exists(src):
            print(f"skip {name}: raw glb missing")
            continue
        out_name, tex, q = PLAN[name]
        dst = os.path.join(OUT, out_name + ".glb")
        info = optimize.optimize(src, dst, max_tex=tex, quality=q, normal_scale=0.5)
        rows.append((name, info))
        print(f"{name:15s} -> {out_name}.glb  {info['src_bytes']/1e6:5.1f}MB => {info['dst_bytes']/1e6:4.2f}MB  tris={info['tris']:6d} verts={info['verts']:6d} prims={info['primitives']} mats={info['materials']}")
    total = sum(i["dst_bytes"] for _, i in rows)
    print(f"total {len(rows)} models, {total/1e6:.2f} MB")
    # 统计落盘，供 README / 测试引用
    stats_path = os.path.join(HERE, "model-stats.json")
    old = {}
    if os.path.exists(stats_path):
        old = json.load(open(stats_path))
    for name, info in rows:
        old[name] = {"out": PLAN[name][0], **info}
    json.dump(old, open(stats_path, "w"), ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
