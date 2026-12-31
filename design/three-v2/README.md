# 3D v2 素材管线（混元 3D）

3D v2 表现层（`src/platform/three2`）的角色与道具来自混元 3D 生成，本目录保存生成规格、
原始结果预览与后处理脚本。成品 GLB 在 `src/platform/three2/models/`，随包发布。

## 目录

| 路径 | 说明 |
| --- | --- |
| `concept/<role>.jpg` | 由 2D 小人 + 头像重绘的 T-pose 参考图（正面、双臂水平、纯白底），作为 image-to-3D 输入 |
| `raw/<job>/previewimage.png` | 混元返回的预览图（原始 GLB/OBJ 包体积 30MB+，未入库） |
| `raw/jobs/<job>.json` | 生成规格 + 任务号 + 状态 |
| `gen.py` | 提交 / 轮询任务（`submit` / `poll` / `tick`，记录在 `JOBS`） |
| `gen_client.py` | 启动官方 `buddy-multimodal-generation.py` 的包装器：把 urllib3 的 SSLContext 上限固定为 TLS 1.2（部分网络会 RST 掉 Python 默认的 TLS 1.3 ClientHello，表现为 `CONNECTION_ERROR`），其余参数/鉴权/输出不变 |
| `optimize.py` | GLB 瘦身：4K PNG 贴图 → 512/768/1024 JPEG，可选像素级重上色与顶点缩放 |
| `straighten.py` | 把混元生成的「斜躺」武器沿 3D 主轴（PCA）摆正到 +Y 竖直（位置+法线一起旋转，写回后自检） |
| `build_models.py` | 批量把 `raw/<job>/file.glb` 瘦身输出到 `src/platform/three2/models/` |
| `variants.py` | 额度不足时的兜底：用已生成的 T-pose 身体重上色 / 改体型派生其余角色（12-18 曾用，12-19 已换回混元原生） |
| `model-stats.json` | 每个成品模型的面数、体积、贴图张数、来源 |
| `shot.py` / `gallery.py` | Playwright 截图脚本（验收用，需要 `uv run --with playwright --with pillow`） |

## 生成规格与面数分档

| 资产 | 来源 | 生成参数 | 成品面数 | 贴图 |
| --- | --- | --- | --- | --- |
| `body_swordsman` | 混元 image-to-3D（T-pose 参考图，12-18） | 3.1 · PBR · 80k | 79,966 | 1024 baseColor + 512 normal/ORM |
| `body_ice_mage` | 混元 image-to-3D（12-18） | 3.1 · PBR · 80k | 79,982 | 1024 + 512 |
| `body_fire_mage` | 混元 image-to-3D（12-18） | 3.1 · PBR · 64k | 63,974 | 1024 + 512 |
| `body_wind_mage` | 混元 image-to-3D（12-19） | 3.1 · PBR · 64k | 64,002 | 1024 + 512 |
| `body_lancer` | 混元 image-to-3D（12-19） | 3.1 · PBR · 64k | 63,980 | 1024 + 512 |
| `body_enemy_soldier` | 混元 image-to-3D（12-19，敌方低面数档） | 3.1 · PBR · 24k | 24,000 | 768 + 384 |
| `body_enemy_heavy` | 混元 image-to-3D（12-19，敌方低面数档） | 3.1 · PBR · 32k | 32,004 | 768 + 384 |
| `body_enemy_archer` | 混元 image-to-3D（12-19，敌方低面数档） | 3.1 · PBR · 20k | 20,000 | 768 + 384 |
| `body_enemy_general` | 混元 image-to-3D（12-31，最终 Boss「决战统帅」：参考图 `concept/enemy_general.jpg` 由 ImageGen 基于重甲兵参考图改绘；黑金盘龙甲 + 金冠角盔 + 暗红腰封，专属 64k 主角档） | 3.1 · PBR · 64k | 63,984 | 1024 + 512 |
| `weapon_sword_hero` | 混元 text-to-3D（独立武器，12-18） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_staff_fire` | 混元 text-to-3D（12-20，生成物斜置 → `straighten.py` 61°） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_staff_wind` | 混元 text-to-3D（12-20，原生竖直） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_staff_ice` | 混元 text-to-3D（12-20，原生竖直） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_spear_lancer` | 混元 text-to-3D（12-20，生成物斜置 → `straighten.py` 43°） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_mace_heavy` | 混元 text-to-3D（12-20，生成物斜置 → `straighten.py` 35°） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `prop_crate` | 混元 LowPoly（低面数道具，12-18） | 3.0 LowPoly · 10k · 512 | 8,699 | 512 |
| `weapon_sword_enemy` | 混元 text-to-3D（12-21，生成物斜置 → `straighten.py` 46.4°） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_bow_archer` | 混元 text-to-3D（12-21，原生竖直；弓面按 +X 鼓出，运行时 `aimRoll=-π/2`） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_glaive_general` | 混元 text-to-3D（12-31，统帅方天画戟：长杆 + 双月牙侧刃 + 枪尖 + 红缨，16k） | 3.1 · PBR · 16k | 15,964 | 512 + 256 |
| `gear_cape_lancer` | 混元 text-to-3D（12-21，3 节骨骼链蒙皮，`anchor:'top'`） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `gear_cape_fire` | 混元 text-to-3D（12-21，高领披风，3 节骨骼链蒙皮） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `gear_shield_heavy` | 混元 text-to-3D（12-21，原生竖直，挂 `foreArmL`） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `gear_ice_wings` | 混元 text-to-3D（12-22，原生竖直，2 节横向骨骼链蒙皮，挂 `back`） | 3.1 · PBR · 16k | 16,004 | 512 + 256 |
| `gear_quiver_archer` | 混元 text-to-3D（12-22，原生竖直，挂 `back`） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `gear_wind_ribbons` | 混元 text-to-3D（12-28，风术士披衣：生成物是整套青绿金边飘逸外袍，`anchor:'top'` 3 节骨骼链当背部披衣挂） | 3.1 · PBR · 16k | 15,982 | 512 + 256 |
| `gear_sash_swordsman` | 混元 text-to-3D（12-28，剑客披帛：白蓝金云纹外袍，3 节骨骼链） | 3.1 · PBR · 16k | 15,984 | 512 + 256 |
| `gear_shield_soldier` | 混元 text-to-3D（12-28，近战兵圆盾：红漆木盾 + 黑纹章 + 铆钉铁包边，挂 `foreArmL`） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `gear_cape_general` | 混元 text-to-3D（12-31，统帅披风：黑底暗红衬里 + 金线龙纹下摆 + 金肩扣，3 节骨骼链） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `prop_wall` | 混元 LowPoly（低面数道具，12-22） | 3.0 LowPoly · 10k · 512 | 8,419 | 512 |
| `prop_trap` | 混元 LowPoly（棋盘陷阱格·铁刺符文陷阱，12-25） | 3.0 LowPoly · 10k · 512 | 6,129 | 512 |
| `prop_pyre` | 混元 LowPoly（棋盘火焰格·焦木火堆，12-25） | 3.0 LowPoly · 10k · 512 | 8,097 | 512 |
| `prop_boulder` | 混元 LowPoly（棋盘障碍物·风化巨石，12-25） | 3.0 LowPoly · 10k · 512 | 4,710 | 512 |
| `prop_wall_segment` | 混元 LowPoly（棋盘城墙段，12-27） | 3.0 LowPoly · 10k · 512 | 7,609 | 512 |
| `prop_statue` | 混元 LowPoly（棋盘障碍·残破石狮，12-27） | 3.0 LowPoly · 10k · 512 | 8,742 | 512 |
| `scenery_stele` | 混元 text-to-3D（第一关 3D 背景地标·符文石碑，12-22） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_banner` | 混元 text-to-3D（第一关 3D 背景地标·残破战旗，12-22） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_prayer_pole` | 混元 text-to-3D（第二关 3D 背景地标·经幡柱，12-23） | 3.1 · PBR · 16k | 15,992 | 768 + 384 |
| `scenery_brazier` | 混元 text-to-3D（第 3/4/6 关 3D 背景地标·石火盆，12-23） | 3.1 · PBR · 16k | 16,020 | 768 + 384 |
| `scenery_gate_tower` | 混元 text-to-3D（第 4/6 关 3D 背景地标·城楼，12-23） | 3.1 · PBR · 16k | 15,990 | 768 + 384 |
| `scenery_ice_obelisk` | 混元 text-to-3D（第五关 3D 背景地标·冰封碑，12-23） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_war_tent` | 混元 text-to-3D（第六关 3D 背景地标·军帐，12-23） | 3.1 · PBR · 16k | 17,138 | 768 + 384 |
| `scenery_spike_barricade` | 混元 text-to-3D（第 7/8 关 3D 背景地标·尖木拒马，12-24） | 3.1 · PBR · 16k | 16,004 | 768 + 384 |
| `scenery_castle_gate` | 混元 text-to-3D（第八关 3D 背景地标·重门城堡，12-24） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_pavilion` | 混元 text-to-3D（第九关 3D 背景地标·双层楼阁，12-24） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_throne` | 混元 text-to-3D（第十关 3D 背景地标·铁王座，12-24） | 3.1 · PBR · 16k | 16,010 | 768 + 384 |
| `scenery_lantern_post` | 混元 text-to-3D（第九关 3D 背景地标·宫灯柱，12-24） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_shrine` | 混元 text-to-3D（第二关 3D 背景地标·山巅风起神龛，12-25） | 3.1 · PBR · 16k | 16,018 | 768 + 384 |
| `scenery_bridge_arch` | 混元 text-to-3D（第三关 3D 背景地标·断桥石拱，12-26 重做版） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_war_drum` | 混元 text-to-3D（第四关 3D 背景地标·破阵战鼓，12-26） | 3.1 · PBR · 16k | 16,018 | 768 + 384 |
| `scenery_dead_tree` | 混元 text-to-3D（第 1/7 关 3D 背景地标·枯树，12-26） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_frost_guardian` | 混元 text-to-3D（第五关 3D 背景地标·冰封守卫像，12-26） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_pine_snow` | 混元 text-to-3D（第五关 3D 背景地标·雪松，12-27） | 3.1 · PBR · 16k | 15,992 | 768 + 384 |
| `scenery_mountain_pine` | 混元 text-to-3D（第二关 3D 背景地标·风起松，12-27） | 3.1 · PBR · 16k | 15,998 | 768 + 384 |
| `scenery_watchtower` | 混元 text-to-3D（第六关 3D 背景地标·营寨哨塔，12-27） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_beacon` | 混元 text-to-3D（第一关 3D 背景地标·烽火台，12-28） | 3.1 · PBR · 16k | 15,986 | 768 + 384 |
| `scenery_paifang` | 混元 text-to-3D（第九关 3D 背景地标·内城牌坊，12-28） | 3.1 · PBR · 16k | 16,202 | 768 + 384 |
| `scenery_dragon_pillar` | 混元 text-to-3D（第十关 3D 背景地标·盘龙石柱，12-30） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_catapult` | 混元 text-to-3D（第六关 3D 背景地标·攻城投石车，12-30） | 3.1 · PBR · 16k | 16,128 | 768 + 384 |
| `scenery_weapon_rack` | 混元 text-to-3D（第 4/6/8 关 3D 背景地标·兵器架，12-30） | 3.1 · PBR · 16k | 15,954 | 768 + 384 |
| `scenery_bronze_ding` | 混元 text-to-3D（第九关 3D 背景地标·青铜大鼎，12-30） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_ice_crystal` | 混元 text-to-3D（第五关 3D 背景地标·冰晶簇，12-30） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_crimson_spire` | 混元 text-to-3D（第七关 3D 背景地标·赤岩孤峰，12-31） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_stone_lantern` | 混元 text-to-3D（第二关 3D 背景地标·石灯笼，12-31） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |

> **额度说明**：混元 3D 接口每日限 5 次。
> 12-18 用掉 5 次：3 具 T-pose 身体（剑客 / 冰法师 / 火法师）+ 英雄长剑 + LowPoly 木箱；当日其余 5 个角色用 `variants.py` 做同风格配色/体型派生兜底。
> 12-19 额度重置后再用 5 次：生成枪兵 / 风术士 / 近战兵 / 重甲兵 / 远程弓手五具 **混元原生 T-pose 身体**并替换掉派生体（`models.ts` 已去除 `variant` 标记）。
> 12-20 额度重置后再用 5 次：生成火法杖 / 风法杖 / 冰法杖 / 长枪 / 重锤五把武器 GLB 并替换 Forge 版本（其中火杖、长枪、重锤生成时是斜躺的，先经 `straighten.py` 沿主轴摆正再压缩）。
> 12-21 额度重置后再用 5 次：生成敌剑 / 长弓 / 枪兵披风 / 火法披风 / 重甲塔盾并替换 Forge 版本（敌剑斜躺 46.4° 经 `straighten.py` 摆正；两件披风经 lab 验收后接入 `chain` 骨骼链，并分别微调挂载点）；当天第 6 个（`ice_wings`）返回 `daily limit exceeded`。
> 12-22 额度重置后先生成剩余 3 项：冰翼 / 箭袋 / 石墙块（均原生竖直，免摆正）；同日把剩余 2 次额度用于第一关 3D 背景的两件地标 `scenery_stele` / `scenery_banner`（原生竖直，768 贴图，压后 0.58 / 0.62MB）。
> 12-23 用满 5 次额度生成第 2~6 关 3D 背景地标：`prayer_pole`（经幡柱）/ `brazier_pillar`（石火盆）/ `gate_tower`（城楼）/ `ice_obelisk`（冰封碑）/ `war_tent`（军帐），均原生竖直免摆正，768 贴图，压后 0.54~0.75MB（军帐 0.70MB、17.1k 面）；混元并发上限 2，分三批提交（`tick` 自动补位）。
> 12-24 用满 5 次额度生成第 7~10 关 3D 背景地标：`spike_barricade`（尖木拒马）/ `castle_gate`（重门城堡）/ `pavilion`（双层楼阁）/ `throne`（铁王座）/ `lantern_post`（宫灯柱），均原生竖直免摆正，768 贴图，压后 0.62~0.81MB（同样分三批提交）。
> 12-25 用满 5 次额度：`prop_trap`（铁刺符文陷阱）/ `prop_pyre`（焦木火堆）/ `prop_boulder`（风化巨石）三个 LowPoly 棋盘道具 + `scenery_shrine`（第二关山巅风起神龛，768 贴图 PBR、16.0k 面、0.75MB）；第 5 个 `scenery_bridge_arch`（断桥石拱）生成物带大型切片底板与破洞、预览即见，验收后弃用（raw 记录置 `FAIL`、不进运行时，队列不自动重交）。`prop_pyre` 的生成物自带火焰造型（prompt 写了无火焰仍出现），实机上叠着程序化火焰面片与火星一起用，观感更旺。
> 12-26 用满 5 次额度：`scenery_bridge_arch`（断桥石拱，重做版：prompt 去掉「横跨深谷 / 峡谷崖壁」，只描述一段独立石拱 + 栏板 + 两端残砌，生成物干净可用，0.69MB）、`scenery_war_drum`（第 4 关破阵战鼓，0.71MB）、`scenery_dead_tree`（枯树，0.65MB）、`scenery_frost_guardian`（第 5 关冰封守卫像，0.65MB）。`scenery_frost_guardian` 首次提交因服务端 `FailedOperation.InnerError` 失败、且**失败也占用了 1 次额度**，简化 prompt 重试成功；原计划同日生成的 `scenery_pine_snow`（雪松）因此额度用尽未提交，仍留在 `JOBS` / `PRIORITY` 队首，额度刷新后 `tick` 会自动提交。
> 12-27 用满 5 次额度：顺延的 `scenery_pine_snow`（雪松，0.59MB）、`scenery_mountain_pine`（第二关风起松：被风塑形的扭干古松 + 苔石底座，0.61MB）、`scenery_watchtower`（第 6 关营寨哨塔：木架瞭望台 + 茅草顶 + 火盆 + 旗，0.69MB）、`wall_segment`（棋盘城墙段：垛口 + 箭孔 + 苔藓，LowPoly 7.6k 面 0.32MB）、`prop_statue`（障碍变体·残破石狮，LowPoly 8.7k 面 0.34MB）。生成队列至此清空。
> 12-28 用满 5 次额度：`wind_ribbons`（风术士披衣，0.57MB）/ `sash_swordsman`（剑客披帛，0.55MB）/ `shield_soldier`（近战兵圆盾，0.52MB）补齐三名角色的配饰，`scenery_beacon`（第 1 关烽火台：石台身 + 铁火篮 + 赤旗，0.67MB，并配一盏火篮暖光点光源）与 `scenery_paifang`（第 9 关内城牌坊：朱柱蓝瓦 + 金匾 + 檐下红灯笼，0.78MB，替换原中心楼阁）。两件「飘带/披帛」prompt 生成的其实都是整套飘逸外袍，实机按背部披衣挂 3 节骨骼链反而更饱满，沿用原 id。
> 12-30 用满 5 次额度：`scenery_dragon_pillar`（第 10 关盘龙石柱：汉白玉柱身 + 金铜盘龙 + 云纹柱头，0.65MB，夹住铁王座）、`scenery_catapult`（第 6 关营寨右前方的攻城投石车：木架 + 投臂 + 木桶兜 + 配重箱，0.68MB）、`scenery_weapon_rack`（兵器架：枪戟 + 佩剑 + 红缨，0.65MB，放在第 4 关战鼓左后、第 6 关哨塔旁、第 8 关左侧）、`scenery_bronze_ding`（青铜大鼎：饕餮纹三足鼎 + 内置余烬火苗，0.74MB，镇守第 9 关牌坊两翼）、`scenery_ice_crystal`（冰晶簇：蓝白六棱冰柱 + 积雪碎岩，0.62MB，落在第 5 关守卫像两侧）。五个模型都是单次生成即合格、无失败重试；历史 53 个 GLB 全部保留，`models/` 增至 58 个。
> 12-31 用满 5 次额度（一次成功、无失败重试），主题是「最终 Boss + 两关主景」：`body_enemy_general`（决战统帅：概念图由 ImageGen 以重甲兵参考图改绘成黑金盘龙甲统帅，再图生 3D；64k 主角档、1024 贴图、2.19MB）、`glaive_general`（方天画戟，0.58MB）、`cape_general`（黑底红衬金绣统帅披风，3 节骨骼链，0.56MB）三件组成 Boss 造型；`scenery_crimson_spire`（第 7 关赤岩孤峰：丹霞红岩台柱，0.60MB，立在峡道正中当主景）与 `scenery_stone_lantern`（第 2 关石灯笼：苔顶翘檐 + 暖光窗格，0.60MB，神龛两侧一对并配 2 盏暖光）。历史 58 个 GLB 全部保留，`models/` 增至 63 个。
> 目前 `models/` 下 63 个 GLB **全部为混元原生生成**（9 身体 + 9 武器 + 9 服饰 + 7 道具 + 29 背景地标），共约 47.6MB（45.4MiB）；`Forge.ts` 的程序化武器/服饰与 `Terrain.makeProp` 的石墙几何保留作无 GLB 兜底。
> `variants.py` 保留为额度不足时的兜底工具。

## 剩余模型与下一步

12-22 补齐角色/武器/服饰/道具全部资产与第一关 3D 背景地标；12-23 补齐第 2~6 关地标；12-24 补齐第 7~10 关地标——**全 10 关 3D 背景舞台全部落地**。
12-25 转向棋盘内的地形 3D 化：陷阱格（`prop_trap` + 程序化紫色符文光环）、火焰格底座（`prop_pyre`）、障碍物变体（`prop_boulder`，与木箱按关卡内顺序交替），并给第二关补了主景中心的山巅风起神龛（`scenery_shrine`）。
12-26 补齐各关主景：第三关断桥石拱（重做）、第四关破阵战鼓、第五关冰封守卫像、第 1/7 关枯树（第 7 关近景框景 + 第 1 关中远景；第 5 关试放过枯树，雪地上过黑已撤掉）。
12-27 收尾：顺延的雪松 + 第二关风起松（3 株）+ 第六关哨塔（2 座）+ 棋盘城墙段（替换第 6/8 关 `#` 墙体）+ 残破石狮障碍（第 4/8/9/10 关替换木箱）。
12-28 再补 5 个：风术士披衣 / 剑客披帛 / 近战兵圆盾（三名角色配饰）+ 第 1 关烽火台 + 第 9 关内城牌坊。
12-30 再补 5 个背景地标：第 10 关盘龙石柱（替换王座两翼火盆，两盏暖光随之改挂柱位并加入 `dragon_pillar` 光源白名单）、第 6 关攻城投石车与兵器架、第 8 关兵器架、第 4 关兵器架、第 9 关青铜大鼎、第 5 关冰晶簇。
12-31 补齐最终 Boss 造型与两关主景：第 10 关敌方重甲兵里离敌方重心最近的一位在渲染层改用 `enemy_general` 造型（`commanderIdAt` 纯函数选角；只换身体 / 方天画戟 / 统帅披风 / 名牌「统帅」，数值、AI 与数据表不变）；第 7 关赤岩孤峰替换正中火盆旁的拒马与战旗成为峡道主景；第 2 关神龛两侧加石灯笼（+2 盏暖光，光源白名单加 `stone_lantern`）。`JOBS` / `PRIORITY` 全部 DONE，**生成队列再次清空**（`tick` 不再提交任务）。
后续如要再加新关卡（或替换某关主景），按「3D 背景舞台」一节新增调色板 / 规格 / 地标即可（`gen.py` 的 `JOBS` → `PRIORITY` → `build_models.py` 的 `PLAN` → `models.ts` 的 `MODELS/SCENERY`）。

| 顺序 | job | 输出 | 现状 |
| --- | --- | --- | --- |
| 1 | `ice_wings` | `gear_ice_wings.glb` | 已接入 `GEARS.ice_wings`（`slot:'back'`、`anchor:'center'`、2 节 `axis:'x'` 骨骼链，lab 调参 `scale:0.72`、`pos:[0,0.04,-0.1]`） |
| 2 | `quiver_archer` | `gear_quiver_archer.glb` | 已接入 `GEARS.quiver_archer`（`slot:'back'`、`anchor:'center'`，沿用原挂载参数） |
| 3 | `wall_block` | `prop_wall.glb` | 已接入 `MODELS.prop_wall` / `PROPS.wall`（`width:0.93`），`BattleScene` 石墙地形改用它，保留 `makeProp('wall', frozen)` 程序化兜底与冰封关蓝染 |
| 4 | `scenery_stele` | `scenery_stele.glb` | 已接入 `SCENERY.stele`（`height:3.4`），第一关符文石碑 |
| 5 | `scenery_banner` | `scenery_banner.glb` | 已接入 `SCENERY.banner`（`height:4.3`），第 1/3/4/6/7/8/9/10 关战旗 |
| 6 | `prayer_pole` | `scenery_prayer_pole.glb` | 已接入 `SCENERY.prayer_pole`（`height:5.2`），第二关经幡柱阵 |
| 7 | `brazier_pillar` | `scenery_brazier.glb` | 已接入 `SCENERY.brazier`（`height:2.3`），第 3/4/6/7/8/9/10 关火盆 / 篝火 |
| 8 | `gate_tower` | `scenery_gate_tower.glb` | 已接入 `SCENERY.gate_tower`（`height:6.4`），第 4/6/8/10 关城楼 / 远塔 |
| 9 | `ice_obelisk` | `scenery_ice_obelisk.glb` | 已接入 `SCENERY.ice_obelisk`（`height:3.6`），第五关冰封石柱阵 |
| 10 | `war_tent` | `scenery_war_tent.glb` | 已接入 `SCENERY.war_tent`（`height:4.0`），第六关军帐连营 |
| 11 | `spike_barricade` | `scenery_spike_barricade.glb` | 已接入 `SCENERY.spike_barricade`（`height:2.6`），第 7/8 关尖木拒马 |
| 12 | `castle_gate` | `scenery_castle_gate.glb` | 已接入 `SCENERY.castle_gate`（`height:7.2`），第八关重门城堡主景 |
| 13 | `pavilion` | `scenery_pavilion.glb` | 已接入 `SCENERY.pavilion`（`height:7.0`），第九关双层楼阁群 |
| 14 | `throne` | `scenery_throne.glb` | 已接入 `SCENERY.throne`（`height:4.6`），第十关铁王座主景 |
| 15 | `lantern_post` | `scenery_lantern_post.glb` | 已接入 `SCENERY.lantern_post`（`height:4.4`），第九关宫灯柱（暖光点光源） |

## 3D 背景舞台（全 10 关）

全部 10 关不再贴 2D 背景画，由 `src/platform/three2/Backdrop.ts` 搭建真正的 3D 场景；`BattleScene.setup` 通过 `backdropFor(backgroundId)` 查表（未登记的新关卡自动回退到 2D 背景画）：

| 关卡 | 地貌 | 主景地标 | 特色元素 |
| --- | --- | --- | --- |
| `level_001` 烽火独战 | 焦土边陲 | beacon / dead_tree / stele / banner / wall | 烽火台居中（az270 r11.0 scale0.8，自带火篮火焰 + 一盏暖光点光源）、落日火烧云、焦土余烬裂缝、上升火星、中远景枯树（拉远可见） |
| `level_002` 风起相援 | 风起神龛 | prayer_pole / shrine / stone_lantern / mountain_pine / wall | 阴云山巅、青苔裂石、经幡柱阵中央的山巅神龛、神龛两侧石灯笼（az262/278 r13.9，2 盏暖光）、右坡两株 + 左坡一株风起松、横风落叶碎片 |
| `level_003` 长桥截击 | 长桥峡谷 | bridge_arch / brazier / banner / wall | 左前方断桥石拱（面向镜头的石拱残桥）、金色晨雾、火盆灯塔列（2 个暖光点光源）、峰林石柱 `spires`、金色浮尘 |
| `level_004` 破阵剑客 | 破阵庭院 | war_drum / weapon_rack / gate_tower / banner / brazier / wall | 破阵战鼓居中、鼓左后方兵器架（r17.0）、双城楼夹峙（右楼后置到 r17.4）、成排赤旗、阴天冷灰、拉远可见的远景城楼天际线、灰烬浮尘 |
| `level_005` 冰封隘口 | 冰封隘口 | frost_guardian / ice_obelisk / ice_crystal / pine_snow / wall | 冰封守卫像居中（r13.0 / scale1.15）、两侧冰晶簇（az250/290 r17.2~17.4）、雪松三株（左前近景两株 + 右后一株）、冷蓝暮色 + 月轮 + 星空、冰裂发光雪地、飘雪 `fall` |
| `level_006` 敌营夜袭 | 敌营夜袭 | war_tent / brazier / banner / gate_tower / watchtower / catapult / weapon_rack / wall | 深蓝月夜星野、左前哨塔（r17.5）+ 右后远景哨塔（r24）、哨塔旁兵器架（r22.0）、右前方攻城投石车（az357 r17.4，与左哨塔对框）、5 个篝火暖光点光源、上升火星、远景城楼天际线 |
| `level_007` 峡道伏击 | 丹霞赤壁 | crimson_spire / dead_tree / spike_barricade / brazier / banner / wall | 主景中心赤岩孤峰（az270 r15.1 scale1.28，脚下压正中火盆；撤掉原 262/280 拒马与 276 战旗）、左右近景枯树框景 + 中景枯木、赤岩峰林 `spires`、火油裂隙发光赤土、金色浮尘、3 个火盆暖光 |
| `level_008` 城门血战 | 镇关城门 | castle_gate / gate_tower / banner / brazier / spike_barricade / weapon_rack / wall | 重门城堡居中、左侧前景兵器架（az181 r19.2）、烟熏血石余烬、4 个火盆暖光、远景城楼天际线 |
| `level_009` 内城合围 | 内城夜围 | paifang / bronze_ding / pavilion / lantern_post / brazier / banner / wall | 内城牌坊居中（az270 r15.7 scale0.9，替换原中心楼阁）、两翼青铜大鼎（az252/287 r19.0，鼎内自带余烬火苗）、深蓝月夜、发光楼阁群、宫灯柱（6 个暖光点光源）、暖光浮尘 |
| `level_010` 决战统帅 | 决战王座 | throne / dragon_pillar / banner / brazier / gate_tower / wall | 铁王座居中 + 两翼盘龙石柱（az255/285 r15.4 scale0.9，替换原近旁火盆）、敌方统帅（重甲兵重心位换 `enemy_general` Boss 造型：黑金盘龙甲 + 方天画戟 + 统帅披风，名牌「统帅」）、黑曜尖刺石柱 `spires`、熔火岩缝赤土、巨幅赤旗、5 处暖光（3 个火盆 + 2 根盘龙柱）、上升火星 |

- **规格结构（`BackdropSpec`）**：`sky`（三色渐变 + `glow`/`sunDir`/`cloudDark`/`cloudLit`，可选 `cloudCover` 云量、`disc:'sun'|'moon'|'none'`、`stars` 星空、`glowStrength`、`drift` 云速）、`fog`、`ground`（`GroundPalette` 调色板）、`groundTint` / `floorTint`、`light`（sun / hemi / rim 强度与色温）、`ridges`（两圈远山，可调 `jagged` 嶙峋度与受光 `warm/warmMix/warmth`）、`rocks`（散石数量与 `tones`）、`spires`（可选峰林 / 尖刺石柱）、`motes`（`rise` 火星 / `fall` 飘雪 / `drift` 落叶浮尘，可调 `size/opacity/additive/direction`）、`glowLights`（火盆 / 宫灯 / 烽火台 / 盘龙柱 / 石灯笼暖光 `PointLight`，需对应一处 `brazier` / `lantern_post` / `beacon` / `dragon_pillar` / `stone_lantern` 摆放，测试会校验）、`wallTint`、`placements`。
- **地表调色板**：`SCORCHED_GROUND` / `MOSS_GROUND` / `DUSK_BRIDGE_GROUND` / `FLAGSTONE_GROUND` / `FROST_GROUND` / `NIGHT_SOIL_GROUND` / `RED_CANYON_GROUND` / `WAR_STONE_GROUND` / `NIGHT_CITY_GROUND` / `CRIMSON_HALL_GROUND` 十套；`groundTextures(anisotropy, palette)` 用同一套程序化绘法（斑驳 / 条纹 / 裂纹 / 分叉 / 碎屑）按调色板出图，带 `glow` 的调色板（焦土 / 冰裂 / 夜地 / 赤岩 / 血石 / 夜城 / 熔火）额外生成 emissive 图，地面材质再挂 `emissiveMap`。
- **地标与摆放**：`SCENERY` 29 个混元 PBR GLB（按高度归一到 y∈[0,1]），`placements` 用极坐标（`az` 方位角、`radius` 半径、`scale`、`yaw`、`tilt`、`sink`）摆放，外圈用 `prop_wall` 的 GLB 做半埋废墟剪影（`wallTint` 染色）。`resolvePlacements` 是纯函数，可单测（净空 ≥ 2.2、半径上限、确定性）。
- **构图约束**：初始镜头俯角约 50°，画面上沿落在棋盘远侧的一定半径处（随棋盘尺寸与视距变化，如 14×10 棋盘约半径 18、20×14 约 23）——主景环要放在「初始镜头内完整入画」的半径带内（各关 `mainRadius` 见测试）；中远景与远景塔楼放在更大半径：远景城楼在初始镜头恰好在画框上方之外、不切顶，拉远 / 压低镜头时才出现成片天际线（第 4、6、8 关）；近侧外圈道具放到 r≥23，避免底部裁切；程序化 `spires` 避开初始镜头正前方 45°~135°（否则拉远时巨柱横在画面前景挡住棋盘）。所有地标到棋盘矩形（LAND 包围盒）的净空 ≥ 2.2 个世界单位，由 `tests/threeV2.test.ts` 逐关断言。
- **生命周期**：`BattleScene` 在 `setup` 建、`draw` 里 `backdrop.update(time, reducedMotion)`（烟云流动、粒子飘动，减弱动效时静止）、`resize` 同步粒子点尺寸；`clearLevel` / `dispose` 移除并释放自建几何、材质、贴图、克隆材质与点光源，同时清空 `scene.fog` 并恢复默认灯光与容器背景（切到其它关卡或返回标题不残留）。容错模式下缺地标 GLB 只跳过对应地标。
- **扩展新关卡**：在 `Backdrop.ts` 里加一套 `GroundPalette` 调色板 → 在 `BACKDROPS` 加一条同结构规格 → 用投影工具 / 截图确定主景环与中远景（可继续生成专属地标并按「把新 GLB 接进运行时」接入 `SCENERY`）→ 把该关的棋盘尺寸、`mainRadius`、主景种类写进 `tests/threeV2.test.ts` 的 `LEVELS` 表并补断言。

### 把新 GLB 接进运行时

1. `python3 build_models.py <job>`（武器/披风若斜躺先 `python3 straighten.py raw/<job>`；服饰按 `GearSpec.anchor` 归一：披风 `anchor:'top'` + `chain` 会按高度归一并烘焙 3 节骨骼链权重）。
2. `models.ts`：`MODELS` 字面量映射加 `xxx: new URL('./models/xxx.glb', import.meta.url).href`；`WEAPONS` / `GEARS` 对应条目加 `url: model('xxx')`（`Assets.load` 自动改走 GLB 并跳过 Forge，Forge 函数保留可随时回退）；背景地标加到 `SCENERY`（`height` 为世界高度，角色约 1.9），再写进 `Backdrop.ts` 的 `placements`。
3. 在 `lab.html` 调 `grip/length/rot`（武器）或 `pos/rot/scale`（服饰），用 `shot.py` / `gallery.py` 看 `idle / thrust / slash / smash / shoot / block` 各姿态；确认后更新 `model-stats.json`、测试里的文件数/大小范围与 README。

## 棋盘地形 3D 道具（`PROPS` / `BattleScene`）

棋盘内的墙体与障碍 / 陷阱 / 火焰全部用混元 GLB，均为 3.0 LowPoly（约 4.2k~8.7k 面、512 贴图、< 0.4MB）：

| 道具 | 地图字形 | 运行时用法 |
| --- | --- | --- |
| `prop_trap` 陷阱 | `t`（L5 / L7 / L10） | 平铺格心的铁刺符文陷阱，按 `CELL * 0.82` 缩放、按坐标轮转 90°；外加一圈程序化紫色符文光环：贴地柔光 + 外圈亮环（56 边）+ 六边细环（6 边），`draw` 里两圈反向缓转、明暗呼吸（`reducedMotion` 静止）。缺 GLB 时回退原 2D 紫色贴花 |
| `prop_pyre` 火堆底座 | `f`（L1 / L9 / L10） | 余烬底光贴花 + 焦木火堆（含生成物自带的火焰造型），`buildFire` 再叠程序化火焰面片与 22 颗/格上升火星；缺 GLB 时只留贴花 + 火焰 |
| `prop_boulder` 巨石 | `o`（与木箱共用） | `obstaclePropAt(index)` 按关卡内行优先序号交替（第 2/4… 个障碍为巨石），同一关两种障碍都有；巨石用一份压暗 0.78 的克隆材质（`ownedMaterials` 统一释放）避免在浅色石板 / 雪地上发白，`width:0.9` 略大于木箱。缺 GLB 时退回木箱 |
| `prop_wall_segment` 城墙段 | `#`（L6 四格 / L8 九格） | 棋盘墙体优先用它（`PROPS.wallSeg`）：长向按 `CELL * 1.02` 铺满（略叠 2% 消缝），生成物是 2:1 的扁矮墙段，所以竖向拉 3.1 倍到约 1.0 世界高、厚度拉 2 倍，俯视才读得成带垛口箭孔的砌石墙；按相邻墙格自动定朝向（邻格在 y 方向 → 转 90°，沿 z 铺开）。缺 GLB 时退回石墙块 / `makeProp('wall')` |
| `prop_statue` 石狮 | `o`（破阵庭院 / 城关） | `obstaclePropAt(index, ruined)`：`ruined` 的 L4 / L8 / L9 / L10 用「石狮 / 巨石」交替，其余关用「木箱 / 巨石」；石狮按格坐标四向旋转（`width:0.86`）。缺 GLB 时退回木箱 |

- 陷阱 / 火堆 / 障碍物都挂在 `BattleScene.props`（`Map<string, Object3D>`，从 `Mesh` 放宽到 `Object3D` 以容纳分组），地形变回 `ground` 或障碍被摧毁时随 `sync` / `destroyObstacle` 一起移除；`clearLevel` 释放自建几何、材质与光环。
- 对应的测试：`tests/threeV2.test.ts` 断言 7 个 `PROPS` 的面数 / 体积 / 贴图 / 尺寸区间、`obstaclePropAt` 普通关与 `ruined` 关的交替规则。

## 生成时对骨骼绑定的考虑

- **T-pose 参考图**：重绘参考图时明确要求双臂完全水平、手掌张开、不持武器、不穿披风，正对镜头、纯白底；
  这样肩高/臂展可以从网格直接量出来，手臂与躯干在肩部干净分离。
- **分离武器**：所有角色参考图都要求空手，武器单独生成（`weapon_sword_hero` 等），运行时挂在手掌骨骼上，
  并叠加一条「武器瞄准轨」控制刀尖指向（见 `Character.aimWeapon`；长弓用 `WeaponSpec.aimRoll` 把弓腹转到正前方）。
- **分离服饰**：披风 / 冰翼 / 盾 / 箭袋都是独立挂件，分别挂到胸骨（可摆动骨骼链）、前臂、背部；
  披风顶点按高度烘焙 3 节骨骼链权重，跑动、挥砍、旋风时自然拖尾。
- **面数分配**：主角（80k / 64k）> 敌方与派生（64k~80k 但贴图降到 768 档）> 武器（16k 或程序化）> 道具（LowPoly 8.7k）。

## 复现步骤（示例）

```bash
# 1) 提交任务（角色用 image-to-3D 参考图，接口不接受 prompt 与参考图同时提交；武器/道具用 text 规格）
python3 gen.py submit staff_fire --token "$GEN_TOKEN"
# 2) 轮询并下载（tick 会按 PRIORITY 自动补交下一个，并发上限 2）
python3 gen.py tick --token "$GEN_TOKEN"
# 3) 武器若斜躺（预览图/包围盒可见），先摆正再瘦身输出到运行时目录
python3 straighten.py raw/staff_fire          # 可选：--flip 若头冠朝下
python3 build_models.py staff_fire
# 4) 角色：瘦身后在 models.ts 的 BODIES 指向新文件（额度不足时可临时用 variants.py 派生兜底）
python3 build_models.py wind_mage
```

`optimize.py` 会把 GLB 里 4096×4096 的内嵌 PNG 压成 JPEG（baseColor 1024/768、normal 与 ORM 减半），
例如木箱 16.8MB → 0.33MB、主角 34MB → 2.5MB，总模型目录约 20MB。
