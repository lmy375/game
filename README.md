# 阵棋

回合制战棋策略游戏，可在浏览器直接游玩。

核心游戏性是**下棋的感觉**：在格子棋盘上经营走位——聚拢、推击、换位、卡位——再用 AOE 技能一次收割最大收益。数值养成刻意做轻（没有等级和经验值），强度差距来自**装配**与**棋盘上的决策**。

> 架构分层：战斗逻辑为**纯 TypeScript**（`game-core`），不依赖任何引擎；
> 玩家操作（`interaction`）、养成/剧情（`game-meta` + `campaign`）也都是引擎无关的纯逻辑；
> 表现层共三版：**3D v2 · 混元骨骼模型**（`three2`）、**3D · Three.js 立体战场**（默认，`three`）与 **PixiJS 2D 像素战场**（`pixi`），共用 DOM HUD，只消费 `BattleState` / `BattleEvent` 与各层的 ViewModel，因此可平滑移植到其它引擎或小游戏平台。

## 核心特点

- **走位即策略**：移动与技能顺序自由（先移后攻、先攻后移皆可），移动落点未确认前可撤销重选。敌方行动范围与技能预告全程可见，供你像下棋一样推演。
- **AOE 与位移是主角**：十字/直线/范围等命中形状可旋转；推、拉、聚拢、换位等位移技能用来把敌人「摆」进 AOE 或撞墙、推入陷阱与火焰。
- **所见即所得的预览**：释放前完整预览伤害数字、位移轨迹、落点、撞墙/陷阱触发与可击杀提示，预览与结算跑同一套模拟器。
- **没有等级，只有装配**：技能是**秘卷**、装备与消耗品都是**道具**，统一进背包、在整备界面自由装拆。给谁装什么秘卷 = 决定谁会什么技能；换一套装配就是换一套打法。
- **肉鸽随机掉落**：每关胜利除固定掉落（推进剧情的关键秘卷）外，还按本关**稀有度权重**随机掉落若干装备/消耗品。装备与消耗品分**灰/绿/蓝/红/橙**（普通/优良/稀有/史诗/传说）五档，越往后的关卡越容易掉高稀有度。每周目战利品都不一样，逼你围绕手上这套随机装备重新规划配装与打法。
- **AI 不送死**：敌人 AI 复用同一套模拟器枚举行动并评分，内置扎堆惩罚、直线惩罚、危险地形惩罚，不会主动排成你的 AOE 形状。

## 快速开始

本项目使用 **pnpm** 管理依赖，需要 **Node ≥ 18**（Vite 5 要求；Node 16 会在 `pnpm dev` 时报 `crypto.getRandomValues is not a function`）。仓库已附 `.nvmrc`，可用 `nvm use` 切到匹配版本。

```bash
pnpm install
pnpm dev          # 启动 Three.js 3D 表现层
pnpm dev:three2   # 启动 3D v2（混元骨骼模型）表现层
pnpm dev:pixi     # 启动保留的 PixiJS 2D 表现层
pnpm test         # vitest 测试（内核 / 交互 / 道具 / 流程 / 数值验证）
pnpm typecheck    # 严格模式类型检查
pnpm build        # 类型检查 + 同时构建 3D v2 / 3D / 2D 三版 + 生成选版入口页
```

> `pnpm build` 一次产出三版：3D v2 输出到 `dist/three2/`、3D 输出到 `dist/three/`、2D 输出到 `dist/pixi/`，并生成 `dist/index.html` 入口页，点卡片即可在「骨骼战场 / 立体战场 / 像素战场」间切换。
> 只构建单版可用 `pnpm build:three2`（→ `dist/three2/`）、`pnpm build:three`（→ `dist/three/`）或 `pnpm build:pixi`（→ `dist/pixi/`）。
> `game-core`/`interaction`/`game-meta`/`campaign` 为引擎无关纯逻辑，
> 若要新增表现层只需实现 `SessionHost` 与 `CampaignHost`。

## 三维表现层 v2（混元骨骼模型）

`pnpm dev:three2` 启动，构建输出 `dist/three2/`，与 2D / 3D 共用同一套战役、存档与 HUD。八种角色棋子、八把武器、五件服饰、木箱与石墙由**混元 3D** 生成，运行时自动绑定骨骼并逐帧驱动：

- **T-pose 自动绑定**：混元产出的是没有骨架的静态网格。`Rig.ts` 从 T-pose 网格里量出肩高与臂展（`|x| > 0.3` 的顶点高度中位数 / 99.5 分位），据此搭 17 根骨骼（胯-腰-胸-颈-头、双臂肩/肘/腕、双腿胯/膝/踝），再按「躯干竖向链 + 手臂横向链 + 腿部分左右竖向链」写平滑蒙皮权重（每顶点 ≤ 4 骨，肩/肘/腕/颈/胯/膝/踝都是过渡带；Q 版大手的张开手指超出肩高带，带子过了肘关节自动加宽）。同一角色的各单位共享烘焙好权重的几何，各自持有独立骨架。
- **骨骼动画**：`Animator.ts` 用与 v1 相同的招式时长与节奏曲线（idle / walk / cast / shoot / spin / thrust / slash / smash / hit / block / death）直接旋转骨骼，重砸/旋风/施法都有蓄力—出手—收势；`reducedMotion` 下只保留站姿。
- **分离的武器**：武器是独立模型，挂在手掌骨骼上，并叠加「武器瞄准轨」（`Character.aimWeapon`）在角色坐标系里指定刀尖/杖尖/枪尖的指向：突刺前指、横扫从右后扫到左前、重砸过顶下劈、施法抬杖、旋风横握、倒地交回 FK。全部 8 把武器（英雄长剑、敌剑、冰/火/风三法杖、长枪、重锤、长弓）均为混元生成的 1.6 万面 PBR GLB（斜躺生成物先经 `straighten.py` 沿主轴摆正；长弓通过 `WeaponSpec.aimRoll` 把弓腹转到正前方）；`Forge.ts` 的 7 个武器生成器保留作无 GLB 时的兜底。
- **分离的服饰**：披风 / 冰翼 / 铁盾 / 箭袋不烘在身体里。蓝金披风与赤红披风挂在胸骨下，顶点按高度烘焙 3 节骨骼链权重（`createChainRig`），随呼吸、步伐、旋风、重砸摆动拖尾；冰翼（2 节横向骨骼链）与箭袋挂到背部，重甲塔盾挂到左前臂，带独立轻摆。5 件服饰均为混元生成的 1.6 万面 PBR GLB。
- **面数与资源分档**：主角 T-pose 身体 8 万（剑客 / 冰法师）与 6.4 万面（火法师 / 风术士 / 枪兵），贴图 1024；敌方走低面数档：重甲兵 3.2 万、近战兵 2.4 万、远程兵 2.0 万面，贴图 768；8 把武器与 5 件服饰（枪兵蓝披风 / 火法红焰披风 / 重甲塔盾 / 冰翼 / 箭袋）各约 1.6 万面，贴图 512，其中两件披风用 3 节骨骼链、冰翼用 2 节横向骨骼链蒙皮；棋盘木箱与石墙用混元 LowPoly GLB（8.7k / 8.4k 面），石墙保留 `makeProp` 程序化几何兜底。GLB 内 4K PNG 贴图经 `design/three-v2/optimize.py` 压成 JPEG（木箱 16.8MB → 0.33MB、石墙 13.5MB → 0.30MB、主角 34MB → 2.5MB、敌方 30MB → 0.7~1.2MB、武器/服饰 30MB → 0.5MB），`models/` 23 个 GLB 共约 21.8MB。
- **生成与额度**：混元 3D 每日限 5 次。12-18 生成剑客 / 冰法师 / 火法师三具 T-pose 身体 + 英雄长剑 + 木箱；12-19 额度重置后补齐枪兵 / 风术士 / 近战兵 / 重甲兵 / 远程弓手五具混元原生身体，替换掉前一天的派生体；12-20 再生成火/风/冰三法杖、长枪、重锤五把武器替换 Forge 版本；12-21 生成敌剑、长弓、枪兵披风、火法披风、重甲塔盾；12-22 生成冰翼、箭袋、石墙块——`models/` 下 23 个 GLB 全部为混元原生生成（8 具身体 + 8 把武器 + 5 件服饰 + 2 个道具），生成队列已清空；`Forge.ts` 的程序化武器/服饰保留作无 GLB 兜底。生成规格、参考图与复现步骤见 [design/three-v2/README.md](design/three-v2/README.md)，面数/体积见 [model-stats.json](design/three-v2/model-stats.json)；覆盖 `src/platform/three2/models/` 下同名 GLB 即可无缝替换。
- **画面**：ACES 色调映射 + 程序化环境贴图让 PBR 金属与法线贴图有反射层次；棋盘地面、石墙、火焰与技能特效直接复用 v1 的 `Terrain.ts` / `SkillEffects.ts` / `BattleController.ts` 线路（本次把 `Terrain` 的 `pavingMaterial` 与 `SkillEffects` 的施法者/贴图入参收窄成接口，两版共用）。
- **代码位置**：`src/platform/three2/` — `Rig.ts`（骨架与权重）、`Animator.ts`（骨骼动画）、`Character.ts`（单位 + 武器瞄准 + 披风骨骼链）、`Assets.ts` / `models.ts`（清单与加载）、`Forge.ts`（程序化兜底武器/服饰，默认全部走混元 GLB）、`BattleScene.ts` / `BattleController.ts` / `main.ts`；`lab.html` 是调节绑定与招式的开发预览页（仅 dev 可访问，不进构建产物）。

## 三维表现层

默认 `pnpm dev` 启动三维版；`pnpm build` 会把三维版输出到 `dist/three/`（根 `dist/index.html` 为 3D/2D 选版入口页）。需要支持 WebGL 2 的浏览器。

- **插画与立体棋盘**：沿用 2D 版十关背景，在初始视角对齐地表与远景。旋转后地表纹理随棋盘运动；棋盘轮廓、空洞、墙体、木箱和危险地形按关卡布局生成。
- **八种立体棋子**：按照各职业原画的发型、配色、服饰和装备生成模型，按战斗事件驱动头部、躯干、手脚与饰物。技能采用 2D 版序列帧配合三维投射物、粒子和光环。
- **完整规则接入**：继续使用 BattleSession / CampaignDirector；移动撤销、伤害预览、位移箭头、敌方威胁、消耗品、整备、剧情、奖励和本地存档沿用现有逻辑。
- **输入**：点击格子/角色，拖动旋转，滚轮或双指缩放，中键或双指拖动平移；`R` 重置镜头，右键 / `Esc` 取消，`Enter` 确认可释放技能。右上按钮可切换移动/威胁范围及高画质/流畅模式。
- **资源**：同职业共享几何数据，各单位独立播放动作。页面隐藏暂停渲染，切关取消旧动画，销毁时释放 GPU 资源。初始镜头和窗口缩放按棋盘范围取景。

在标题页开始新战役或继续存档。右上「选关」可跳转战役节点。开发验证可用 `/?level=level_004` 直接进入独立战斗（不结算战役奖励、不覆盖战役进度）。

棋子和地形分别由 [Figure.ts](src/platform/three/Figure.ts) 和 [Terrain.ts](src/platform/three/Terrain.ts) 生成；3D v2 的混元骨骼模型见上文与 [design/three-v2/README.md](design/three-v2/README.md)。三版共用的背景、头像、技能图标和特效见 [AssetManifest.ts](src/platform/pixi/AssetManifest.ts) 与 [HudAssets.ts](src/platform/shared/HudAssets.ts)。

## 怎么玩

0. 启动进入**标题页** → 「新游戏」沿剧情战役走：过场 → 战斗 → 掉落结算/整备 → 下一关，共 10 关。顶部下拉为**调试**入口，可直接载入任一关卡。
1. 右侧「行动顺序」显示按**速度初动（CT）**排出的出手序列：每个单位按 `speed` 充能，达阈值即行动，速度越高出手越频繁。轮到的我方单位自动选中并显示**蓝色**可移动范围。
2. 移动与技能**顺序自由**（可先移后攻，也可先攻后移）。移动为**暂定**：未确认前可「↩ 撤销移动」重选落点。
3. 技能菜单不默认弹出（避免遮挡棋盘）——**移动后**或**点击该单位自身**时展开。
4. **黄色**= 施法范围，鼠标移到目标点显示 **橙/红色** AOE 命中、伤害数字、位移箭头、撞墙/陷阱提示。技能必须命中有效目标才能「✓ 释放」（禁止空放）。
5. 敌方回合前有**范围预告**，我方回合可查看**威胁区**，据此规划走位。
6. 单位行动完毕（移动+技能用尽，或点「结束行动」）即自动轮到下一个单位。击败所有敌人获胜。
7. 胜利后进入**结算**：展示本关战利品（固定 + 随机掉落，按稀有度着色），再进**整备**把掉落的秘卷/装备/消耗品装到各单位身上，战斗中也可点「休整」调整装配。

核心循环：**观察站位 → 改造站位（聚拢/推击/换位）→ 释放 AOE → 处理残局**。

## 装配系统

所有可获得之物都是**道具**，进同一个背包，在整备界面装到单位身上：

| 类型 | 说明 |
| --- | --- |
| **秘卷**（技能道具） | 装入单位技能栏，出战时决定该单位可用哪些技能；每张秘卷限定可装备的单位 |
| **装备** | 按槽位（武器/护甲/饰品）提供属性加成（攻击/魔力/防御/生命/速度/移动） |
| **消耗品** | 战斗中使用的一次性道具 |

单位没有等级与经验值，属性 = 基础属性 + 装备加成；关卡奖励发的是道具而不是经验。

**稀有度**：装备与消耗品分五档，稀有度越高属性越强、掉率越低。

| 档位 | gray | green | blue | red | orange |
| --- | --- | --- | --- | --- | --- |
| 名称 | 普通 | 优良 | 稀有 | 史诗 | 传说 |

**掉落构成**：每关奖励 = 固定掉落（`guaranteedDrops`，剧情/教学关键秘卷，必得）+ 随机掉落（`randomDrops`：按本关稀有度权重先抽品质、再从该品质掉落池均匀抽装备/消耗品）。秘卷全部走固定掉落——随机重复秘卷无法装备、只会淤积背包。随机源可注入种子（`Rng`），测试与战役数值验证用固定种子复现，实机每次胜利用新种子。见 [levelRewards.json](src/game-data/levelRewards.json) 与 [Rewards.ts](src/game-meta/rewards/Rewards.ts)。

## 目录结构

```
src/
  game-core/            # 纯 TS 战斗内核（无引擎依赖，可单测）
    board/              # 坐标、方向、地形、布局、GridBoard
    unit/               # 单位定义与运行时实例
    state/              # BattleState、BattleEvent
    pattern/            # 命中形状 + 旋转算法
    skill/              # 技能定义、命中解析、伤害/状态/地形结算
    displacement/       # 位移：push/pull/gather/swap/lineup/knockback
    pathfinding/        # 移动范围 BFS + A* 寻路
    turn/               # 回合管理、状态结算（燃烧/眩晕/冷却）
    simulator/          # BattleSimulator（纯函数）+ 预览系统
    evaluator/          # 敌方评分器（扎堆/直线/危险地形惩罚）
    ai/                 # 敌人 AI（复用模拟器枚举+评分）
    content/            # 内容注册表、关卡加载
  game-data/            # 数据驱动配置（JSON）：patterns/skills/units/levels/items + 奖励/剧情数据
  game-meta/            # 跨战斗纯逻辑：道具/背包、装配出战、奖励、存档、剧情图
  interaction/          # 引擎无关的玩家操作状态机（BattleSession → ViewModel/SessionHost）
  campaign/             # 流程编排（CampaignDirector → 标题/过场/战斗/结算/整备/结局）
  platform/
    three/              # 默认 Three.js 3D：程序化棋子与地形、镜头、动画和输入
    shared/             # 引擎无关的 DOM HUD 图片资源
    pixi/               # 保留 PixiJS 2D；DOM HUD、战役屏幕、本地存档仍被两端共用
    wechat/             # 微信小游戏移植说明（占位）
tests/                  # vitest 测试（含贪心 bot 全战役通关的数值验证）
```

## 设计要点

- **纯函数模拟器**：`simulate(state, action) → { nextState, events }` 不修改输入。
  预览 = 在克隆态上跑同一套模拟（`previewSkill`），所以「所见即所得」。
- **事件驱动表现**：结算只产出 `BattleEvent`，渲染层据此画伤害数字/箭头/动画。
- **数据驱动**：技能/形状/单位/关卡/道具全部 JSON 配置，新增内容无需改逻辑。
- **速度初动（CT）行动顺序**：每个单位按 `speed` 充能，达阈值即行动、行动后扣除阈值，速度越高出手越频繁（见 `game-core/turn/turn.ts`）。
- **AI 复用内核**：敌人 AI 用同一个 `BattleSimulator` 枚举行动、用 `BattleEvaluator` 打分，
  内置「扎堆惩罚 / 直线惩罚 / 危险地形惩罚」，避免敌人主动送 AOE。
- **数值可验证**：`tests/campaignBalance.test.ts` 用贪心 bot 按剧情顺序实跑全部 10 关，保证战役可通关。

设计文档见 [docs/PRD.md](docs/PRD.md)。
## 部署

本仓库是 GitHub 项目站，发布到 `https://lmy375.github.io/game/`。
推送到 `main` 后，`.github/workflows/deploy.yml` 会构建并部署到 GitHub Pages
（需在仓库 **Settings → Pages → Build and deployment** 中把 Source 设为 **GitHub Actions**）。
生产构建产物 `dist/` 的资源路径以 `/game/` 为前缀（见 `vite.config.ts`）。
