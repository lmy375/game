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
| 剩余 2 件配饰（箭袋 / 冰翼）+ 石墙 | `Forge.ts` 程序化（握点/锚点契约与 GLB 相同） | 低面数 | 数百~数千 | 顶点色/纯色材质 |

> **额度说明**：混元 3D 接口每日限 5 次。
> 12-18 用掉 5 次：3 具 T-pose 身体（剑客 / 冰法师 / 火法师）+ 英雄长剑 + LowPoly 木箱；当日其余 5 个角色用 `variants.py` 做同风格配色/体型派生兜底。
> 12-19 额度重置后再用 5 次：生成枪兵 / 风术士 / 近战兵 / 重甲兵 / 远程弓手五具 **混元原生 T-pose 身体**并替换掉派生体（`models.ts` 已去除 `variant` 标记）。
> 12-20 额度重置后再用 5 次：生成火法杖 / 风法杖 / 冰法杖 / 长枪 / 重锤五把武器 GLB 并替换 Forge 版本（其中火杖、长枪、重锤生成时是斜躺的，先经 `straighten.py` 沿主轴摆正再压缩）。
> 12-21 额度重置后再用 5 次：生成敌剑 / 长弓 / 枪兵披风 / 火法披风 / 重甲塔盾并替换 Forge 版本（敌剑斜躺 46.4° 经 `straighten.py` 摆正；两件披风经 lab 验收后接入 `chain` 骨骼链，并分别微调挂载点）；当天第 6 个（`ice_wings`）返回 `daily limit exceeded`。
> 目前 `models/` 下 20 个 GLB **全部为混元原生生成**（8 身体 + 8 武器 + 3 服饰 + 1 道具），共约 20.4MB；剩余 2 件配饰（冰翼 / 箭袋）与石墙仍由 `Forge.ts` / 程序化补全，后续额度可继续按同样流程替换为混元 GLB（在 `models.ts` 的 `WEAPONS`/`GEARS` 补 `url` 即可自动改走 GLB 加载）。
> `variants.py` 保留为额度不足时的兜底工具。

## 剩余模型与下一步（12-22 起，每天 5 次）

12-21 的 5 次额度已用于敌剑 / 长弓 / 两件披风 / 塔盾；当天第 6 个（`ice_wings`）返回 `daily limit exceeded`。
剩余 3 项已在 `gen.py` 的 `PRIORITY` 排好顺序，12-22 00:00 额度刷新后 `python3 gen.py tick` 会自动按序提交：

| 顺序 | job | 输出 | 说明 |
| --- | --- | --- | --- |
| 1 | `ice_wings` | `gear_ice_wings.glb` | 冰法师背部冰翼装饰（现为 Forge 兜底；`GEARS.ice_wings` 在 `back` 槽位，`anchor:'center'`，2 节 `axis:'x'` 骨骼链） |
| 2 | `quiver_archer` | `gear_quiver_archer.glb` | 弓手箭袋（现为 Forge 兜底；`GEARS.quiver_archer` 在 `back` 槽位） |
| 3 | `wall_block` | `prop_wall.glb` | 石墙块（LowPoly 3.0；`PLAN` 键已改成 `wall_block`，接入则需在 `models.ts` 加 `prop_wall` 与 `PROPS.wall`，并让 `BattleScene` 的石墙地形改用它） |
| 之后 | 队列空 | — | 全部角色/武器/服饰/道具均为混元原生 GLB，`tick` 无需再提交 |

### 把新 GLB 接进运行时

1. `python3 build_models.py <job>`（武器/披风若斜躺先 `python3 straighten.py raw/<job>`；服饰按 `GearSpec.anchor` 归一：披风 `anchor:'top'` + `chain` 会按高度归一并烘焙 3 节骨骼链权重）。
2. `models.ts`：`MODELS` 字面量映射加 `xxx: new URL('./models/xxx.glb', import.meta.url).href`；`WEAPONS` / `GEARS` 对应条目加 `url: model('xxx')`（`Assets.load` 自动改走 GLB 并跳过 Forge，Forge 函数保留可随时回退）。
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
