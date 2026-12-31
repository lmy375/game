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
    # 最终 Boss（第 10 关统帅）：高档 64k 面 + 1024 贴图，与主角同档
    "enemy_general": ("body_enemy_general", 1024, 86),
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
    "wall_block": ("prop_wall", 512, 84),
    # 棋盘地形 3D 道具（12-25）：陷阱 / 火堆底座 / 巨石障碍
    "prop_trap": ("prop_trap", 512, 84),
    "prop_pyre": ("prop_pyre", 512, 84),
    "prop_boulder": ("prop_boulder", 512, 84),
    # 3D 背景地标（第一关「烽火独战」）：体积大、离镜头近，贴图给到 768
    "scenery_stele": ("scenery_stele", 768, 84),
    "scenery_banner": ("scenery_banner", 768, 84),
    # 第 2~6 关 3D 背景地标（经幡柱 / 火盆柱 / 城楼 / 冰封碑 / 军帐）
    "prayer_pole": ("scenery_prayer_pole", 768, 84),
    "brazier_pillar": ("scenery_brazier", 768, 84),
    "gate_tower": ("scenery_gate_tower", 768, 84),
    "ice_obelisk": ("scenery_ice_obelisk", 768, 84),
    "war_tent": ("scenery_war_tent", 768, 84),
    # 第 7~10 关 3D 背景地标（拒马 / 城门 / 楼阁 / 王座 / 宫灯柱）
    "spike_barricade": ("scenery_spike_barricade", 768, 84),
    "castle_gate": ("scenery_castle_gate", 768, 84),
    "pavilion": ("scenery_pavilion", 768, 84),
    "throne": ("scenery_throne", 768, 84),
    "lantern_post": ("scenery_lantern_post", 768, 84),
    # 12-28：风术士飘带 / 近战兵圆盾 / 剑客披帛 / 第 1 关烽火台 / 第 9 关牌坊
    # 12-31：统帅方天画戟 / 统帅披风 / 第 7 关赤岩孤峰 / 第 2 关石灯笼
    "glaive_general": ("weapon_glaive_general", 512, 84),
    "cape_general": ("gear_cape_general", 512, 84),
    "scenery_crimson_spire": ("scenery_crimson_spire", 768, 84),
    "scenery_stone_lantern": ("scenery_stone_lantern", 768, 84),
    # 12-30：第 10 关盘龙柱 / 攻城投石车 / 兵器架 / 青铜大鼎 / 冰晶簇
    "scenery_dragon_pillar": ("scenery_dragon_pillar", 768, 84),
    "scenery_catapult": ("scenery_catapult", 768, 84),
    "scenery_weapon_rack": ("scenery_weapon_rack", 768, 84),
    "scenery_bronze_ding": ("scenery_bronze_ding", 768, 84),
    "scenery_ice_crystal": ("scenery_ice_crystal", 768, 84),
    "wind_ribbons": ("gear_wind_ribbons", 512, 84),
    "shield_soldier": ("gear_shield_soldier", 512, 84),
    "sash_swordsman": ("gear_sash_swordsman", 512, 84),
    "scenery_beacon": ("scenery_beacon", 768, 84),
    "scenery_paifang": ("scenery_paifang", 768, 84),
    # 12-27：第 2 关风松 / 第 6 关哨塔 / 棋盘城墙段 / 城市废墟石狮障碍
    "scenery_mountain_pine": ("scenery_mountain_pine", 768, 84),
    "scenery_watchtower": ("scenery_watchtower", 768, 84),
    "wall_segment": ("prop_wall_segment", 512, 84),
    "prop_statue": ("prop_statue", 512, 84),
    # 第 2 关主景补充（12-25）：山巅风起神龛
    "scenery_shrine": ("scenery_shrine", 768, 84),
    # 12-26：第 3 关断桥（重做）/ 第 5 关冰封守卫像 / 第 4 关战鼓 / 枯树 / 雪松
    "scenery_bridge_arch": ("scenery_bridge_arch", 768, 84),
    "scenery_frost_guardian": ("scenery_frost_guardian", 768, 84),
    "scenery_war_drum": ("scenery_war_drum", 768, 84),
    "scenery_dead_tree": ("scenery_dead_tree", 768, 84),
    "scenery_pine_snow": ("scenery_pine_snow", 768, 84),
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
    # 统计汇总由人工/审计脚本维护在 model-stats.json（保留固定字段：tris/bytes/images/budget），此处不再覆盖。


if __name__ == "__main__":
    main()
