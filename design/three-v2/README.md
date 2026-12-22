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
| `weapon_sword_hero` | 混元 text-to-3D（独立武器，12-18） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_staff_fire` | 混元 text-to-3D（12-20，生成物斜置 → `straighten.py` 61°） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_staff_wind` | 混元 text-to-3D（12-20，原生竖直） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_staff_ice` | 混元 text-to-3D（12-20，原生竖直） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_spear_lancer` | 混元 text-to-3D（12-20，生成物斜置 → `straighten.py` 43°） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_mace_heavy` | 混元 text-to-3D（12-20，生成物斜置 → `straighten.py` 35°） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `prop_crate` | 混元 LowPoly（低面数道具，12-18） | 3.0 LowPoly · 10k · 512 | 8,699 | 512 |
| `weapon_sword_enemy` | 混元 text-to-3D（12-21，生成物斜置 → `straighten.py` 46.4°） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `weapon_bow_archer` | 混元 text-to-3D（12-21，原生竖直；弓面按 +X 鼓出，运行时 `aimRoll=-π/2`） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `gear_cape_lancer` | 混元 text-to-3D（12-21，3 节骨骼链蒙皮，`anchor:'top'`） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `gear_cape_fire` | 混元 text-to-3D（12-21，高领披风，3 节骨骼链蒙皮） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `gear_shield_heavy` | 混元 text-to-3D（12-21，原生竖直，挂 `foreArmL`） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `gear_ice_wings` | 混元 text-to-3D（12-22，原生竖直，2 节横向骨骼链蒙皮，挂 `back`） | 3.1 · PBR · 16k | 16,004 | 512 + 256 |
| `gear_quiver_archer` | 混元 text-to-3D（12-22，原生竖直，挂 `back`） | 3.1 · PBR · 16k | 16,000 | 512 + 256 |
| `prop_wall` | 混元 LowPoly（低面数道具，12-22） | 3.0 LowPoly · 10k · 512 | 8,419 | 512 |
| `scenery_stele` | 混元 text-to-3D（第一关 3D 背景地标·符文石碑，12-22） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |
| `scenery_banner` | 混元 text-to-3D（第一关 3D 背景地标·残破战旗，12-22） | 3.1 · PBR · 16k | 16,000 | 768 + 384 |

> **额度说明**：混元 3D 接口每日限 5 次。
> 12-18 用掉 5 次：3 具 T-pose 身体（剑客 / 冰法师 / 火法师）+ 英雄长剑 + LowPoly 木箱；当日其余 5 个角色用 `variants.py` 做同风格配色/体型派生兜底。
> 12-19 额度重置后再用 5 次：生成枪兵 / 风术士 / 近战兵 / 重甲兵 / 远程弓手五具 **混元原生 T-pose 身体**并替换掉派生体（`models.ts` 已去除 `variant` 标记）。
> 12-20 额度重置后再用 5 次：生成火法杖 / 风法杖 / 冰法杖 / 长枪 / 重锤五把武器 GLB 并替换 Forge 版本（其中火杖、长枪、重锤生成时是斜躺的，先经 `straighten.py` 沿主轴摆正再压缩）。
> 12-21 额度重置后再用 5 次：生成敌剑 / 长弓 / 枪兵披风 / 火法披风 / 重甲塔盾并替换 Forge 版本（敌剑斜躺 46.4° 经 `straighten.py` 摆正；两件披风经 lab 验收后接入 `chain` 骨骼链，并分别微调挂载点）；当天第 6 个（`ice_wings`）返回 `daily limit exceeded`。
> 12-22 额度重置后先生成剩余 3 项：冰翼 / 箭袋 / 石墙块（均原生竖直，免摆正）；同日把剩余 2 次额度用于第一关 3D 背景的两件地标 `scenery_stele` / `scenery_banner`（原生竖直，768 贴图，压后 0.58 / 0.62MB）。
> 目前 `models/` 下 25 个 GLB **全部为混元原生生成**（8 身体 + 8 武器 + 5 服饰 + 2 道具 + 2 背景地标），共约 23.0MB（21.9MiB）；`Forge.ts` 的程序化武器/服饰与 `Terrain.makeProp` 的石墙几何保留作无 GLB 兜底。
> `variants.py` 保留为额度不足时的兜底工具。

## 剩余模型与下一步

12-22 已补齐角色/武器/服饰/道具全部资产与第一关 3D 背景地标（`scenery_stele`、`scenery_banner`）。
`gen.py` 的 `PRIORITY` 所列资产全部为 DONE，**生成队列已清空**；`python3 gen.py tick` 不会再提交任何任务。

| 顺序 | job | 输出 | 现状 |
| --- | --- | --- | --- |
| 1 | `ice_wings` | `gear_ice_wings.glb` | 已接入 `GEARS.ice_wings`（`slot:'back'`、`anchor:'center'`、2 节 `axis:'x'` 骨骼链，lab 调参 `scale:0.72`、`pos:[0,0.04,-0.1]`） |
| 2 | `quiver_archer` | `gear_quiver_archer.glb` | 已接入 `GEARS.quiver_archer`（`slot:'back'`、`anchor:'center'`，沿用原挂载参数） |
| 3 | `wall_block` | `prop_wall.glb` | 已接入 `MODELS.prop_wall` / `PROPS.wall`（`width:0.93`），`BattleScene` 石墙地形改用它，保留 `makeProp('wall', frozen)` 程序化兜底与冰封关蓝染 |
| 4 | `scenery_stele` | `scenery_stele.glb` | 已接入 `SCENERY.stele`（`height:3.4`），第一关 3D 背景主景环与外圈布置（`Backdrop.ts` 的 `BACKDROPS.level_001`） |
| 5 | `scenery_banner` | `scenery_banner.glb` | 已接入 `SCENERY.banner`（`height:4.3`），同上 |

如后续要新增资产，在 `JOBS` 加规格、`PRIORITY` 加键、`PLAN` 加输出映射即可，`tick` 会自动跳过已有 DONE 记录。

## 3D 背景舞台（第一关：烽火独战 · 焦土边陲）

第一关不再贴 2D 背景画，由 `src/platform/three2/Backdrop.ts` 搭建真正的 3D 场景；其余 9 关仍走背景画，`BattleScene.setup` 通过 `backdropFor(backgroundId)` 自动二选一：

- **地标**：`SCENERY.stele` / `SCENERY.banner` 的混元 PBR GLB，按高度归一（y∈[0,1]）后在 `BACKDROPS.level_001.placements` 里用极坐标（方位角 `az` + 半径 `radius` + 缩放 / 朝向 / 倾角 / 下沉）摆放；外圈用 `prop_wall` 的 GLB 做半埋废墟剪影。`resolvePlacements` 是纯函数，可单测（净空、半径、确定性）。
- **构图约束**：初始镜头俯角约 50°、视距约 30（14×10 棋盘），画面上沿落在棋盘远侧半径约 18 的世界坐标处。因此主景环放在半径 10.6~16.2（`stele` / `banner` 完整入画），中远景 19~24 与外圈废墟墙 28~35 在拉远 / 压低镜头时补纵深。所有地标到棋盘矩形（14×10 格）的净空 ≥ 2.2 个世界单位，由 `tests/threeV2.test.ts` 断言。
- **环境**：`scorchedGroundTextures()` 程序化生成可平铺的焦土 albedo + 余烬 emissive（1024²，每 9 个世界单位一铺；棋盘台面 `planarGroundUv` 用世界平面 UV 采样同一张图，`pavingMaterial(assets, null, ice)` 走无背景画分支）；`SKY_FRAGMENT` 渐变天空 + 落日方向光带 + fbm 烟云 + 日晕；`ridgeRing` 两圈远山剪影（按方位角对落日方向烘焙暖色受光）；`rockGeometry` 低模散石；`EMBER_*` 火星粒子；`THREE.Fog` 暖橙距离雾（起点 40，晚于棋盘最远角到镜头的约 39.3，不染棋盘）。
- **生命周期**：`BattleScene` 在 `setup` 建、`draw` 里 `backdrop.update(time, reducedMotion)`（烟云流动、火星上升，减弱动效时静止）、`resize` 同步火星点尺寸；`clearLevel` / `dispose` 移除并释放自建几何、材质、贴图、克隆材质，同时清空 `scene.fog` 并恢复默认灯光与容器背景（切到其它关卡或返回标题不残留）。容错模式下缺地标 GLB 只跳过对应地标。
- **扩展下一关**：在 `BACKDROPS` 加一条同结构规格（sky / fog / light / ridges / rocks / embers / placements），复用已有 `stele` / `banner` / `wall` 或按上面流程新增 `SCENERY` 地标即可；记得把新规格纳入 `tests/threeV2.test.ts`。

### 把新 GLB 接进运行时

1. `python3 build_models.py <job>`（武器/披风若斜躺先 `python3 straighten.py raw/<job>`；服饰按 `GearSpec.anchor` 归一：披风 `anchor:'top'` + `chain` 会按高度归一并烘焙 3 节骨骼链权重）。
2. `models.ts`：`MODELS` 字面量映射加 `xxx: new URL('./models/xxx.glb', import.meta.url).href`；`WEAPONS` / `GEARS` 对应条目加 `url: model('xxx')`（`Assets.load` 自动改走 GLB 并跳过 Forge，Forge 函数保留可随时回退）；背景地标加到 `SCENERY`（`height` 为世界高度，角色约 1.9），再写进 `Backdrop.ts` 的 `placements`。
3. 在 `lab.html` 调 `grip/length/rot`（武器）或 `pos/rot/scale`（服饰），用 `shot.py` / `gallery.py` 看 `idle / thrust / slash / smash / shoot / block` 各姿态；确认后更新 `model-stats.json`、测试里的文件数/大小范围与 README。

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
