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
| `prop_crate` | 混元 LowPoly（低面数道具，12-18） | 3.0 LowPoly · 10k · 512 | 8,699 | 512 |
| 其余 7 把武器 + 5 件服饰 | `Forge.ts` 程序化（握点/锚点契约与 GLB 相同） | 低面数 | 数百~数千 | 顶点色/纯色材质 |

> **额度说明**：混元 3D 接口每日限 5 次。
> 12-18 用掉 5 次：3 具 T-pose 身体（剑客 / 冰法师 / 火法师）+ 英雄长剑 + LowPoly 木箱；当日其余 5 个角色用 `variants.py` 做同风格配色/体型派生兜底。
> 12-19 额度重置后再用 5 次：生成枪兵 / 风术士 / 近战兵 / 重甲兵 / 远程弓手五具 **混元原生 T-pose 身体**并替换掉派生体（`models.ts` 已去除 `variant` 标记）。
> 目前 `models/` 下 10 个 GLB **全部为混元原生生成**（8 身体 + 1 武器 + 1 道具），共约 15.2MB；7 把武器与 5 件服饰仍由 `Forge.ts` 程序化补全，后续额度可继续按同样流程替换为混元 GLB（在 `models.ts` 的 `WEAPONS`/`GEARS` 补 `url` 即可自动改走 GLB 加载）。
> `variants.py` 保留为额度不足时的兜底工具。

## 生成时对骨骼绑定的考虑

- **T-pose 参考图**：重绘参考图时明确要求双臂完全水平、手掌张开、不持武器、不穿披风，正对镜头、纯白底；
  这样肩高/臂展可以从网格直接量出来，手臂与躯干在肩部干净分离。
- **分离武器**：所有角色参考图都要求空手，武器单独生成（`weapon_sword_hero` 等），运行时挂在手掌骨骼上，
  并叠加一条「武器瞄准轨」控制刀尖指向（见 `Character.aimWeapon`）。
- **分离服饰**：披风 / 冰翼 / 盾 / 箭袋都是独立挂件，分别挂到胸骨（可摆动骨骼链）、前臂、背部；
  披风顶点按高度烘焙 3 节骨骼链权重，跑动、挥砍、旋风时自然拖尾。
- **面数分配**：主角（80k / 64k）> 敌方与派生（64k~80k 但贴图降到 768 档）> 武器（16k 或程序化）> 道具（LowPoly 8.7k）。

## 复现步骤（示例）

```bash
# 1) 提交 image-to-3D（参考图已去掉透明底并裁成 1024 方图，接口不接受 prompt 与参考图同时提交）
python3 gen.py submit swordsman --token "$GEN_TOKEN"
# 2) 轮询并下载（同时自动补交队列里的下一个任务，并发上限 2）
python3 gen.py tick --token "$GEN_TOKEN"
# 3) 瘦身输出到运行时目录
python3 build_models.py swordsman
# 4) 生成派生角色
python3 variants.py wind_mage lancer enemy_archer enemy_soldier enemy_heavy
```

`optimize.py` 会把 GLB 里 4096×4096 的内嵌 PNG 压成 JPEG（baseColor 1024/768、normal 与 ORM 减半），
例如木箱 16.8MB → 0.33MB、主角 34MB → 2.5MB，总模型目录约 20MB。
