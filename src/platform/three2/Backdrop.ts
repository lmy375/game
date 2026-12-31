import * as THREE from 'three';
import type { Assets } from './Assets';
import { SCENERY, type SceneryId } from './models';

/**
 * 3D 背景（关卡舞台）：混元 PBR 地标 + 程序化地表 / 天空 / 远山 / 石柱 / 粒子 / 灯火，
 * 把棋盘放进真正有纵深的 3D 环境，替代「屏幕贴一张 2D 背景画」的旧方案。
 * 前 6 关已落地（焦土边陲 / 风起神龛 / 长桥峡谷 / 破阵庭院 / 冰封隘口 / 敌营夜袭）；
 * 未登记的关卡继续走 2D 背景画（BattleScene 自动回退）。
 *
 * 设计约束：
 * - 所有地标必须落在棋盘矩形之外并留出净空，不遮挡可玩格子与命中测试；
 * - 摆放由确定性纯函数 `resolvePlacements` 计算，便于单元测试与复现；
 * - 天空 / 地表 / 远山 / 石柱 / 粒子全部程序化生成，不新增除地标 GLB 以外的资源体积。
 */

export type SceneryKind = SceneryId | 'wall';
export type MoteMode = 'rise' | 'fall' | 'drift';

export interface SkySpec {
  /** 天顶 / 中段 / 地平线基色（sRGB 十六进制）。 */
  zenith: string;
  mid: string;
  horizon: string;
  /** 光晕 / 云底受光颜色。 */
  glow: string;
  sunDir: [number, number, number];
  cloudDark: string;
  cloudLit: string;
  /** 云量阈值：越小云越满（默认 0.40；阴天 0.10~0.18，少云 0.5+）。 */
  cloudCover?: number;
  /** 天体：sun 金橙日轮（默认）/ moon 冷白月轮 / none 只留光晕。 */
  disc?: 'sun' | 'moon' | 'none';
  /** 星空强度 0~1（夜景）。 */
  stars?: number;
  /** 光晕与辉光带倍率（默认 1）。 */
  glowStrength?: number;
  /** 烟云流速倍率（默认 1）。 */
  drift?: number;
}

export interface BackdropLight {
  sun: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rim: string;
  rimIntensity: number;
}

export interface GroundGlow {
  /** 裂缝自发光主线 / 高亮（emissive map）。 */
  line: string;
  hot: string;
  /** 反照率里裂隙边沿的暖/冷色描边。 */
  accent: string;
  /** 自发光材质颜色与强度。 */
  emissive: string;
  intensity: number;
}

export interface GroundPalette {
  seed: number;
  base: string;
  patches: string[];
  streakLight: string;
  streakDark: string;
  vein: string;
  cracks: number;
  /** 裂缝 / 碎屑发光；缺省 = 不发光（土 / 石 / 雪 / 落叶）。 */
  glow?: GroundGlow;
  flecks: [string, string];
  /** 发光碎点在全部碎点中的占比（需 glow，默认 0.42）。 */
  glintChance?: number;
}

export interface RidgeSpec {
  radius: number;
  base: number;
  peaks: number;
  color: string;
  seed: number;
  /** 迎光面暖色（默认 '#9c4d2e'）、混入比例（默认 0.5）、强度（默认 0.7）。 */
  warm?: string;
  warmMix?: number;
  warmth?: number;
  /** 高频权重倍率：>1 山脊更嶙峋（峰林 / 尖山），默认 1。 */
  jagged?: number;
}

export interface RocksSpec {
  count: number;
  innerRadius: number;
  outerRadius: number;
  seed: number;
  /** 散石色调（默认焦土暖褐）。 */
  tones?: string[];
}

export interface SpiresSpec {
  count: number;
  innerRadius: number;
  outerRadius: number;
  seed: number;
  minHeight: number;
  maxHeight: number;
  /** 底宽 / 高 的比例范围（默认 0.16~0.30）。 */
  minWidth?: number;
  maxWidth?: number;
  tones: string[];
}

export interface MotesSpec {
  mode: MoteMode;
  count: number;
  innerRadius: number;
  outerRadius: number;
  /** rise / fall：垂直行程；drift：水平漂移跨度（世界单位）。 */
  span: number;
  speed: number;
  seed: number;
  /** sRGB 十六进制（偏亮可得到发光感）。 */
  color: string;
  /** 点尺寸倍率，默认 1。 */
  size?: number;
  /** drift 方向（度：0 = +X，90 = +Z），默认 20。 */
  direction?: number;
  /** 缺省：rise 用加色发光，其余用普通混合。 */
  additive?: boolean;
  /** 不透明度倍率，默认 0.85。 */
  opacity?: number;
}

export interface GlowLightSpec {
  az: number;
  radius: number;
  height?: number;
  color: string;
  intensity: number;
  distance: number;
}

export interface SceneryPlacement {
  kind: SceneryKind;
  /** 相对棋盘中心、以初始镜头为参照的方位角（度）：0 = +X（右），90 = +Z（近/镜头侧），270 = -Z（远/背景侧）。 */
  az: number;
  /** 距棋盘中心的世界距离。 */
  radius: number;
  /** 缩放：地标为相对 SCENERY 基准高度的倍率，wall 直接是归一化道具的世界边长（默认 3.2）。 */
  scale?: number;
  /** 朝向偏转（度）：0 = 正面朝向棋盘中心。 */
  yaw?: number;
  /** 倾角（度）：绕地标局部 X 轴的倾斜，正负号决定向哪边歪。 */
  tilt?: number;
  /** 下沉比例（占自身高度，0..0.4），让石碑 / 废墟半埋入地表。 */
  sink?: number;
  /** 是否投射实时阴影；缺省时半径 < 27 的近景才会投影。 */
  shadow?: boolean;
}

export interface BackdropSpec {
  sky: SkySpec;
  fog: { color: string; near: number; far: number };
  ground: GroundPalette;
  /** 地表 / 棋盘台面的染色（乘在程序化贴图与石板细节上）。 */
  groundTint: string;
  floorTint: string;
  light: BackdropLight;
  ridges: RidgeSpec[];
  rocks: RocksSpec;
  /** 远景石柱 / 峰林（可选）。 */
  spires?: SpiresSpec;
  motes: MotesSpec;
  /** 暖光点光源（篝火 / 火盆照亮近旁地面与地标）。 */
  glowLights?: GlowLightSpec[];
  /** 废墟残墙（wall 地标）的染色，默认 '#b9a79c'。 */
  wallTint?: string;
  placements: SceneryPlacement[];
}

export const BACKDROP_WALL_SIZE = 3.2;
/** 地表与棋盘台面的世界纹理密度：每 PERIOD 个世界单位铺一张 1024 贴图。 */
export const GROUND_TEXTURE_PERIOD = 9;
export const BACKDROP_GROUND_Y = -0.42;

// ---------------------------------------------------------------------------
// 地表调色板（同一套程序化裂纹 / 斑驳 / 碎屑生成器，换色即换地貌）
// ---------------------------------------------------------------------------

/** 第一关：焦土边陲（黑褐焦土 + 裂缝余烬）。 */
export const SCORCHED_GROUND: GroundPalette = {
  seed: 0x5c0c4ed,
  base: '#241712',
  patches: ['#3a2418', '#1a110e', '#472b1c', '#23160f', '#3e2a20', '#140e0c', '#523220'],
  streakLight: '#7d6a5a', streakDark: '#120c0a',
  vein: '#090605', cracks: 120,
  glow: { line: '#ff7e2c', hot: '#ff8a3a', accent: '#d66026', emissive: '#ff8a45', intensity: 1.25 },
  flecks: ['#968a7c', '#5c5044'], glintChance: 0.42,
};

/** 第二关：风起神龛（青苔裂石 + 草甸暗痕，不发光）。 */
export const MOSS_GROUND: GroundPalette = {
  seed: 0x2a7c11,
  base: '#3f4034',
  patches: ['#2f3329', '#4b4d3d', '#273028', '#474a3a', '#394135', '#575543', '#2d362c'],
  streakLight: '#8b8b70', streakDark: '#181a14',
  vein: '#10130d', cracks: 105,
  flecks: ['#8f917a', '#2a2c22'],
};

/** 第四关：破阵庭院（冷灰石板 + 泥渍 + 苔痕）。 */
export const FLAGSTONE_GROUND: GroundPalette = {
  seed: 0x4f4a9e,
  base: '#44474b',
  patches: ['#383c41', '#55595d', '#303338', '#44484d', '#5f5f5c', '#2a2d31', '#52555a'],
  streakLight: '#8a8c8b', streakDark: '#131518',
  vein: '#0c0d10', cracks: 95,
  flecks: ['#9a9c9a', '#2b2c2f'],
};

/** 第三关：长桥峡谷（金褐尘土与风化岩石）。 */
export const DUSK_BRIDGE_GROUND: GroundPalette = {
  seed: 0x3c0a71,
  base: '#6b5238',
  patches: ['#7d6042', '#59422c', '#8f6f4a', '#4a3624', '#75593c', '#a07c50', '#3f2e20'],
  streakLight: '#c3a06e', streakDark: '#2a1e13',
  vein: '#241910', cracks: 115,
  flecks: ['#d2b27e', '#40301f'],
};

/** 第五关：冰封隘口（积雪 + 蓝冰裂纹，裂缝泛冷光）。 */
export const FROST_GROUND: GroundPalette = {
  seed: 0x1ce5f0,
  base: '#8fb6d3',
  patches: ['#b3d5ec', '#7aa8cb', '#d6ebf7', '#6a9dc3', '#a6cbe4', '#cfe6f4', '#5c8db6'],
  streakLight: '#f0f9ff', streakDark: '#4d7ea6',
  vein: '#3a6790', cracks: 100,
  glow: { line: '#a6e2ff', hot: '#e8fbff', accent: '#dff4ff', emissive: '#8fd4ff', intensity: 0.62 },
  flecks: ['#eef8ff', '#5b88ab'], glintChance: 0.34,
};

/** 第六关：敌营夜袭（夜色泥地 + 踩踏油光 + 零散火星）。 */
export const NIGHT_SOIL_GROUND: GroundPalette = {
  seed: 0x061a9e,
  base: '#262220',
  patches: ['#2f2924', '#1c1917', '#3a322a', '#151312', '#2c2723', '#42382c', '#1f1b18'],
  streakLight: '#5a5043', streakDark: '#0a0908',
  vein: '#070605', cracks: 100,
  glow: { line: '#ff7a2e', hot: '#ffb055', accent: '#c96228', emissive: '#ff8a45', intensity: 0.8 },
  flecks: ['#5f5446', '#12100d'], glintChance: 0.22,
};

/** 第七关：峡道伏击（赤红丹霞岩土 + 火油裂隙余烬）。 */
export const RED_CANYON_GROUND: GroundPalette = {
  seed: 0x7a3301,
  base: '#6a3024',
  patches: ['#7d3a2a', '#58261c', '#914632', '#4a1f17', '#78372a', '#a5523a', '#3d1a14'],
  streakLight: '#c97b52', streakDark: '#2a120d',
  vein: '#1c0a07', cracks: 115,
  glow: { line: '#ff6a24', hot: '#ffb050', accent: '#c9421c', emissive: '#ff7a30', intensity: 0.9 },
  flecks: ['#e0a070', '#3a1e16'], glintChance: 0.24,
};

/** 第八关：城门血战（烟熏血渍石地 + 战火余烬）。 */
export const WAR_STONE_GROUND: GroundPalette = {
  seed: 0x8ba771,
  base: '#453a36',
  patches: ['#56463f', '#352c29', '#665149', '#2c2523', '#4d3f39', '#735c50', '#241e1c'],
  streakLight: '#96796a', streakDark: '#1a1412',
  vein: '#0f0b0a', cracks: 110,
  glow: { line: '#ff6a2c', hot: '#ffb055', accent: '#b8472a', emissive: '#ff8038', intensity: 0.95 },
  flecks: ['#b09a88', '#2c2420'], glintChance: 0.3,
};

/** 第九关：内城合围（夜色青石宫砖 + 灯火反光零星暖斑）。 */
export const NIGHT_CITY_GROUND: GroundPalette = {
  seed: 0x9c17e1,
  base: '#2b2e3a',
  patches: ['#343846', '#22242f', '#3f4250', '#1b1d27', '#30333f', '#474a58', '#171922'],
  streakLight: '#5c6173', streakDark: '#0d0e14',
  vein: '#08090d', cracks: 95,
  glow: { line: '#ffaa55', hot: '#ffd08a', accent: '#c98a4a', emissive: '#ffb060', intensity: 0.55 },
  flecks: ['#8a8fa3', '#1a1c25'], glintChance: 0.16,
};

/** 第十关：决战统帅（黑曜王座石地 + 熔火岩缝）。 */
export const CRIMSON_HALL_GROUND: GroundPalette = {
  seed: 0x1a3f0d,
  base: '#2a1a1b',
  patches: ['#3a2224', '#1e1214', '#4a2828', '#150d0f', '#33201f', '#5a2e28', '#120b0c'],
  streakLight: '#7a4a42', streakDark: '#0d0708',
  vein: '#080404', cracks: 112,
  glow: { line: '#ff4a1a', hot: '#ff9a3a', accent: '#d2421e', emissive: '#ff5e28', intensity: 1.15 },
  flecks: ['#b07868', '#201214'], glintChance: 0.24,
};

/** 3D 背景关卡规格表（键为 `level.backgroundId ?? level.id`）。 */
export const BACKDROPS: Record<string, BackdropSpec> = {
  // -------------------------------------------------------------------------
  // 第 1 关 · 烽火独战 —— 焦土边陲：落日火烧云、焦裂大地、符文石碑阵、残破战旗与远山废墟。
  // -------------------------------------------------------------------------
  level_001: {
    sky: {
      zenith: '#120d18', mid: '#3c2130', horizon: '#8a3a22', glow: '#ff9440',
      sunDir: [-0.21, 0.05, -0.98], cloudDark: '#1d1319', cloudLit: '#e2672c',
    },
    // 雾色取落日光晕的暖橙：远处焦土与残垣自然融进地平线的余晖里。
    fog: { color: '#96482a', near: 40, far: 128 },
    ground: SCORCHED_GROUND,
    groundTint: '#e9dccf',
    floorTint: '#f4eee7',
    light: {
      sun: '#ffd9ae', sunIntensity: 2.55,
      hemiSky: '#f0dfd6', hemiGround: '#63453e', hemiIntensity: 1.05,
      rim: '#ff9f6e', rimIntensity: 1.15,
    },
    ridges: [
      { radius: 48, base: 0.9, peaks: 4.8, color: '#281c2b', seed: 3 },
      { radius: 72, base: 1.8, peaks: 6.2, color: '#452f3d', seed: 8 },
    ],
    rocks: { count: 46, innerRadius: 12.8, outerRadius: 44, seed: 11 },
    motes: { mode: 'rise', count: 150, innerRadius: 11, outerRadius: 32, span: 9, speed: 0.075, seed: 5, color: '#ffb066' },
    // 烽火台火篮的暖光：照亮台身赤旗与远侧碑阵
    glowLights: [
      { az: 270, radius: 11.0, height: 3.1, color: '#ffb258', intensity: 42, distance: 19 },
    ],
    // 摆放说明：初始镜头（俯角约 50°）下画面上沿落在棋盘远侧约半径 18 处，
    // 主景环放在画框内能完整入画的半径带里围成一圈「背景画」；外圈 20~36 在拉远 / 压低镜头时补纵深。
    placements: [
      // —— 主景环（初始镜头内完整可见）：远侧一排石碑 / 战旗 + 两侧接景 ——
      { kind: 'stele', az: 188, radius: 14.0, scale: 1.24, yaw: 6, tilt: 4 },
      { kind: 'banner', az: 201, radius: 14.9, scale: 1.02, yaw: 4, tilt: -4 },
      { kind: 'stele', az: 254, radius: 11.0, scale: 1.1, yaw: 0, tilt: 2 },
      // 主景中心：烽火台（石砌台身 + 铁火篮 + 赤旗，正对初始镜头；对应「烽火独战」）
      { kind: 'beacon', az: 270, radius: 11.0, scale: 0.8, yaw: 0 },
      { kind: 'banner', az: 296, radius: 11.8, scale: 1.0, yaw: -6, tilt: 5 },
      { kind: 'stele', az: 309, radius: 13.6, scale: 1.05, yaw: -10, tilt: 5 },
      { kind: 'stele', az: 318, radius: 16.2, scale: 1.0, yaw: -14, tilt: 6 },
      // —— 中远景：拉远 / 压低镜头时的纵深 ——
      { kind: 'banner', az: 236, radius: 20.5, scale: 1.25, yaw: 0, tilt: 5 },
      { kind: 'stele', az: 246, radius: 22.0, scale: 1.35, yaw: 0, tilt: -4 },
      { kind: 'stele', az: 269, radius: 23.5, scale: 1.5, yaw: 0, tilt: 3 },
      { kind: 'banner', az: 288, radius: 22.5, scale: 1.15, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 214, radius: 24.0, scale: 1.3, yaw: 0, tilt: 6 },
      { kind: 'stele', az: 178, radius: 22.0, scale: 1.3, yaw: 8, tilt: 5 },
      { kind: 'banner', az: 160, radius: 21.0, scale: 1.1, yaw: 0, tilt: -5 },
      { kind: 'banner', az: 338, radius: 22.0, scale: 1.15, yaw: 0, tilt: 6 },
      { kind: 'stele', az: 352, radius: 20.0, scale: 1.15, yaw: -8, tilt: 5 },
      { kind: 'banner', az: 140, radius: 19.5, scale: 1.05, yaw: 0, tilt: 5 },
      { kind: 'banner', az: 112, radius: 19.0, scale: 1.0, yaw: 0, tilt: -5 },
      { kind: 'stele', az: 94, radius: 20.0, scale: 1.1, yaw: 0, tilt: 6 },
      { kind: 'banner', az: 66, radius: 20.5, scale: 1.05, yaw: 0, tilt: 5 },
      { kind: 'stele', az: 40, radius: 20.5, scale: 1.1, yaw: 0, tilt: 7 },
      // —— 中远景枯树（拉远 / 压低镜头时的焦土枯木，补纵深）——
      { kind: 'dead_tree', az: 222, radius: 22.0, scale: 1.25, yaw: 20, tilt: 3 },
      { kind: 'dead_tree', az: 348, radius: 23.5, scale: 1.2, yaw: -30, tilt: -4 },
      // —— 外圈废墟石墙（远景剪影）——
      { kind: 'wall', az: 228, radius: 28, scale: 3.2, yaw: 20, tilt: 3, sink: 0.16 },
      { kind: 'wall', az: 256, radius: 33, scale: 4.2, yaw: -8, tilt: -2, sink: 0.2 },
      { kind: 'wall', az: 288, radius: 29, scale: 3.0, yaw: 35, tilt: 4, sink: 0.18 },
      { kind: 'wall', az: 318, radius: 35, scale: 4.2, yaw: -25, tilt: 5, sink: 0.22 },
      { kind: 'wall', az: 196, radius: 34, scale: 3.6, yaw: 12, tilt: 2, sink: 0.2 },
    ],
  },

  // -------------------------------------------------------------------------
  // 第 2 关 · 风起相援 —— 风起神龛：阴云山巅、青苔裂石、经幡柱阵与低矮石墙。
  // -------------------------------------------------------------------------
  level_002: {
    sky: {
      zenith: '#222c37', mid: '#3f4c59', horizon: '#8d9ca5', glow: '#d3dfe4',
      sunDir: [-0.42, 0.24, -0.87], cloudDark: '#2a343e', cloudLit: '#9aa9b1',
      cloudCover: 0.12, disc: 'none', glowStrength: 0.72, drift: 1.5,
    },
    fog: { color: '#7d8e98', near: 46, far: 132 },
    ground: MOSS_GROUND,
    groundTint: '#f1efe4',
    floorTint: '#eef0e9',
    light: {
      sun: '#dfe8ef', sunIntensity: 2.05,
      hemiSky: '#c8d5e0', hemiGround: '#4d5348', hemiIntensity: 1.28,
      rim: '#b8cfe0', rimIntensity: 0.95,
    },
    ridges: [
      { radius: 50, base: 1.6, peaks: 7.5, color: '#37434e', seed: 4, jagged: 1.25, warm: '#8c9aa3', warmMix: 0.4, warmth: 0.5 },
      { radius: 72, base: 3.4, peaks: 12.5, color: '#586974', seed: 9, jagged: 1.15, warm: '#a9b6bd', warmMix: 0.4, warmth: 0.5 },
    ],
    rocks: { count: 40, innerRadius: 14, outerRadius: 44, seed: 21, tones: ['#4a5148', '#3c433c', '#5b6053'] },
    // 山风卷着经幡碎片与落叶横掠战场
    motes: { mode: 'drift', count: 46, innerRadius: 13, outerRadius: 34, span: 13, speed: 0.07, seed: 7, color: '#e6d092', size: 0.9, direction: 12, opacity: 0.8 },
    // 神龛前一对石灯笼的暖光（冷绿山巅里的两点暖色，照出龛前石墙）
    glowLights: [
      { az: 262, radius: 13.9, height: 1.7, color: '#ffbf6a', intensity: 30, distance: 15 },
      { az: 278, radius: 13.9, height: 1.7, color: '#ffbf6a', intensity: 30, distance: 15 },
    ],
    wallTint: '#9ba394',
    placements: [
      // 主景环：经幡柱阵（神龛山巅的祈风幡）+ 低矮石墙
      { kind: 'prayer_pole', az: 184, radius: 14.8, scale: 0.9, yaw: 8, tilt: 3 },
      { kind: 'prayer_pole', az: 194, radius: 15.2, scale: 0.86, yaw: 4, tilt: -3 },
      { kind: 'prayer_pole', az: 248, radius: 12.3, scale: 0.9, yaw: 2, tilt: 4 },
      { kind: 'prayer_pole', az: 302, radius: 13.5, scale: 0.82, yaw: -8, tilt: 5 },
      { kind: 'prayer_pole', az: 315, radius: 16.1, scale: 0.84, yaw: -10, tilt: 4 },
      // 主景中心：山巅风起神龛（经幡柱阵中央，初始镜头内完整入画；两侧低矮石墙做龛基残垣）
      { kind: 'shrine', az: 270, radius: 12.4, scale: 0.8, yaw: 0 },
      // 神龛两侧的石灯笼（檐下暖光窗格，烛火与神龛互补）
      { kind: 'stone_lantern', az: 262, radius: 13.9, scale: 0.92, yaw: 8 },
      { kind: 'stone_lantern', az: 278, radius: 13.9, scale: 0.92, yaw: -8 },
      // 神龛两侧的石灯笼（檐下暖光窗格，烛火与神龛互补）
      { kind: 'stone_lantern', az: 262, radius: 13.9, scale: 0.92, yaw: 8 },
      { kind: 'stone_lantern', az: 278, radius: 13.9, scale: 0.92, yaw: -8 },
      { kind: 'wall', az: 220, radius: 17.4, scale: 2.4, yaw: 14, sink: 0.2 },
      { kind: 'wall', az: 258, radius: 13.3, scale: 1.9, yaw: 8, sink: 0.22 },
      { kind: 'wall', az: 282, radius: 13.3, scale: 1.9, yaw: -8, sink: 0.22 },
      // 中远景
      { kind: 'prayer_pole', az: 214, radius: 20.5, scale: 0.98, yaw: 0, tilt: 4 },
      { kind: 'prayer_pole', az: 238, radius: 20.0, scale: 1.02, yaw: 0, tilt: -4 },
      { kind: 'prayer_pole', az: 258, radius: 19.0, scale: 1.05, yaw: 0, tilt: 3 },
      { kind: 'prayer_pole', az: 278, radius: 19.2, scale: 1.0, yaw: 0, tilt: -3 },
      { kind: 'prayer_pole', az: 300, radius: 20.2, scale: 1.05, yaw: 0, tilt: 4 },
      { kind: 'prayer_pole', az: 328, radius: 22.0, scale: 0.98, yaw: 0, tilt: 5 },
      { kind: 'prayer_pole', az: 168, radius: 25.5, scale: 1.0, yaw: 6, tilt: 5 },
      { kind: 'prayer_pole', az: 140, radius: 25.0, scale: 0.98, yaw: 0, tilt: -4 },
      { kind: 'prayer_pole', az: 108, radius: 24.0, scale: 1.0, yaw: 0, tilt: 4 },
      { kind: 'prayer_pole', az: 76, radius: 25.0, scale: 0.95, yaw: 0, tilt: -5 },
      { kind: 'prayer_pole', az: 44, radius: 26.0, scale: 1.0, yaw: 0, tilt: 5 },
      { kind: 'prayer_pole', az: 22, radius: 26.0, scale: 0.98, yaw: 0, tilt: -4 },
      // 风起松：山崖上被风塑形的小叶古松（右坡两株 + 左坡一株，与经幡柱 / 神龛一起撑起山巅轮廓）
      { kind: 'mountain_pine', az: 303, radius: 17.0, scale: 0.8, yaw: -10 },
      { kind: 'mountain_pine', az: 312, radius: 19.5, scale: 0.84, yaw: 20 },
      { kind: 'mountain_pine', az: 201, radius: 18.5, scale: 0.8, yaw: 15 },
      // 外圈石墙与神龛残垣
      { kind: 'wall', az: 230, radius: 26.5, scale: 3.2, yaw: 22, sink: 0.18 },
      { kind: 'wall', az: 256, radius: 30.0, scale: 4.0, yaw: -6, sink: 0.22 },
      { kind: 'wall', az: 284, radius: 28.0, scale: 3.4, yaw: 30, sink: 0.2 },
      { kind: 'wall', az: 316, radius: 30.0, scale: 3.8, yaw: -24, sink: 0.22 },
      { kind: 'wall', az: 352, radius: 26.0, scale: 3.0, yaw: 12, sink: 0.2 },
      { kind: 'wall', az: 150, radius: 25.0, scale: 3.0, yaw: -18, sink: 0.2 },
      { kind: 'wall', az: 68, radius: 26.0, scale: 3.2, yaw: 34, sink: 0.2 },
    ],
  },

  // -------------------------------------------------------------------------
  // 第 3 关 · 长桥截击 —— 长桥峡谷：金色晨雾、峰林石柱、桥头石墩与火盆灯列。
  // -------------------------------------------------------------------------
  level_003: {
    sky: {
      zenith: '#6a5a4a', mid: '#a98c66', horizon: '#e2c289', glow: '#ffe2a8',
      sunDir: [-0.52, 0.2, -0.83], cloudDark: '#7d6a55', cloudLit: '#f0d09a',
      cloudCover: 0.34, glowStrength: 1.05, drift: 0.8,
    },
    fog: { color: '#c2a375', near: 50, far: 148 },
    ground: DUSK_BRIDGE_GROUND,
    groundTint: '#f2ead9',
    floorTint: '#efe6d2',
    light: {
      sun: '#ffdca8', sunIntensity: 2.5,
      hemiSky: '#e8d9bf', hemiGround: '#5c4a38', hemiIntensity: 1.1,
      rim: '#ffcf95', rimIntensity: 1.1,
    },
    ridges: [
      { radius: 48, base: 1.8, peaks: 8.5, color: '#4a3d30', seed: 5, jagged: 2.0, warm: '#c08a4a', warmMix: 0.5, warmth: 0.55 },
      { radius: 70, base: 3.6, peaks: 13.5, color: '#75654f', seed: 12, jagged: 1.7, warm: '#d9a96a', warmMix: 0.5, warmth: 0.55 },
    ],
    rocks: { count: 32, innerRadius: 16, outerRadius: 44, seed: 9, tones: ['#5f4c38', '#4c3b2c', '#6e5840'] },
    // 峡谷峰林：细高石柱从雾里立起
    spires: {
      count: 9, innerRadius: 24, outerRadius: 50, seed: 13, minHeight: 8, maxHeight: 16,
      minWidth: 0.09, maxWidth: 0.17, tones: ['#55432f', '#463525', '#665039'],
    },
    motes: { mode: 'drift', count: 64, innerRadius: 12, outerRadius: 34, span: 15, speed: 0.06, seed: 3, color: '#ffe4ae', size: 0.85, direction: 20, additive: true, opacity: 0.7 },
    wallTint: '#c2ad92',
    glowLights: [
      { az: 234, radius: 12.1, height: 1.5, color: '#ffb066', intensity: 42, distance: 18 },
      { az: 306, radius: 12.1, height: 1.5, color: '#ffb066', intensity: 42, distance: 18 },
    ],
    placements: [
      // 主景环：火盆灯列（桥栏灯塔）+ 残破战旗 + 桥头石墩
      { kind: 'brazier', az: 186, radius: 17.3, scale: 1.08, yaw: 0 },
      { kind: 'brazier', az: 234, radius: 12.1, scale: 1.1, yaw: 0 },
      { kind: 'brazier', az: 252, radius: 10.3, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 270, radius: 9.8, scale: 1.15, yaw: 0 },
      { kind: 'brazier', az: 288, radius: 10.3, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 306, radius: 12.1, scale: 1.1, yaw: 0 },
      { kind: 'banner', az: 222, radius: 14.6, scale: 0.9, yaw: 6, tilt: 4 },
      { kind: 'banner', az: 240, radius: 11.3, scale: 0.84, yaw: 0, tilt: -3 },
      { kind: 'banner', az: 300, radius: 11.3, scale: 0.84, yaw: 0, tilt: 3 },
      { kind: 'banner', az: 318, radius: 14.6, scale: 0.9, yaw: -6, tilt: 4 },
      { kind: 'wall', az: 192, radius: 17.6, scale: 2.4, yaw: 12, sink: 0.18 },
      { kind: 'wall', az: 198, radius: 18.1, scale: 3.0, yaw: 24, sink: 0.22 },
      // 中远景：火盆与残旗沿桥头向峡谷深处延伸
      { kind: 'brazier', az: 224, radius: 21.2, scale: 1.1, yaw: 0 },
      { kind: 'brazier', az: 242, radius: 17.6, scale: 1.05, yaw: 0 },
      { kind: 'brazier', az: 262, radius: 16.4, scale: 1.1, yaw: 0 },
      { kind: 'brazier', az: 278, radius: 16.2, scale: 1.1, yaw: 0 },
      { kind: 'brazier', az: 298, radius: 17.4, scale: 1.05, yaw: 0 },
      { kind: 'brazier', az: 324, radius: 19.6, scale: 1.1, yaw: 0 },
      { kind: 'brazier', az: 172, radius: 24.0, scale: 1.2, yaw: 0 },
      { kind: 'brazier', az: 340, radius: 24.0, scale: 1.2, yaw: 0 },
      { kind: 'banner', az: 228, radius: 22.0, scale: 1.05, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 255, radius: 21.0, scale: 1.0, yaw: 0, tilt: -3 },
      { kind: 'banner', az: 285, radius: 21.0, scale: 1.0, yaw: 0, tilt: 3 },
      { kind: 'banner', az: 310, radius: 22.0, scale: 1.05, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 180, radius: 21.0, scale: 1.0, yaw: 6, tilt: 4 },
      { kind: 'banner', az: 140, radius: 27.0, scale: 1.0, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 100, radius: 26.0, scale: 1.0, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 60, radius: 27.0, scale: 1.0, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 30, radius: 28.0, scale: 1.0, yaw: 0, tilt: 4 },
      // 峡谷主景：横跨深谷的断桥石拱（长桥远端残段，与棋盘长桥呼应）
      { kind: 'bridge_arch', az: 206, radius: 19.5, scale: 0.95, yaw: -55 },
      // 外圈桥头残垣
      { kind: 'wall', az: 224, radius: 26.0, scale: 3.2, yaw: 18, sink: 0.2 },
      { kind: 'wall', az: 252, radius: 30.0, scale: 4.0, yaw: -6, sink: 0.22 },
      { kind: 'wall', az: 276, radius: 31.0, scale: 4.4, yaw: 8, sink: 0.24 },
      { kind: 'wall', az: 304, radius: 29.0, scale: 3.6, yaw: -20, sink: 0.2 },
      { kind: 'wall', az: 330, radius: 27.0, scale: 3.2, yaw: 26, sink: 0.2 },
    ],
  },

  // -------------------------------------------------------------------------
  // 第 4 关 · 破阵剑客 —— 破阵庭院：阴天冷灰、城楼箭塔、成排赤旗、火盆与残垣。
  // -------------------------------------------------------------------------
  level_004: {
    sky: {
      zenith: '#39424b', mid: '#586572', horizon: '#98a3aa', glow: '#d9dfe3',
      sunDir: [0.22, 0.3, -0.93], cloudDark: '#3c474f', cloudLit: '#a9b4bb',
      cloudCover: 0.16, disc: 'none', glowStrength: 0.62,
    },
    fog: { color: '#8b949a', near: 50, far: 142 },
    ground: FLAGSTONE_GROUND,
    groundTint: '#f3f1ee',
    floorTint: '#edf0f3',
    light: {
      sun: '#e7ecef', sunIntensity: 2.2,
      hemiSky: '#ccd5db', hemiGround: '#4a4c4a', hemiIntensity: 1.18,
      rim: '#c3d3de', rimIntensity: 0.95,
    },
    ridges: [
      { radius: 52, base: 1.2, peaks: 4.2, color: '#39424a', seed: 6, jagged: 1.2, warm: '#7f8b94', warmMix: 0.35, warmth: 0.45 },
      { radius: 74, base: 2.2, peaks: 6.8, color: '#56626c', seed: 14, jagged: 1.1, warm: '#96a3ac', warmMix: 0.35, warmth: 0.45 },
    ],
    rocks: { count: 32, innerRadius: 15, outerRadius: 44, seed: 17, tones: ['#54585c', '#44484c', '#63666a'] },
    motes: { mode: 'drift', count: 40, innerRadius: 13, outerRadius: 34, span: 11, speed: 0.05, seed: 11, color: '#d6dadc', size: 0.8, direction: 30, opacity: 0.5 },
    placements: [
      // 主景环：两座城楼 / 箭塔 + 赤旗阵 + 火盆与残垣
      { kind: 'gate_tower', az: 281, radius: 17.4, scale: 0.95, yaw: -4, tilt: 1 },
      { kind: 'gate_tower', az: 236, radius: 15.8, scale: 0.82, yaw: 8, tilt: -1 },
      { kind: 'banner', az: 196, radius: 15.3, scale: 0.98, yaw: 6, tilt: 4 },
      { kind: 'banner', az: 252, radius: 13.7, scale: 1.02, yaw: 2, tilt: -3 },
      // 主景中心：破阵战鼓（庭院中央的指挥鼓，正对初始镜头）
      { kind: 'war_drum', az: 271, radius: 13.5, scale: 1.05, yaw: 0 },
      { kind: 'banner', az: 294, radius: 14.3, scale: 1.0, yaw: -4, tilt: -3 },
      { kind: 'banner', az: 306, radius: 16.1, scale: 1.0, yaw: -8, tilt: 4 },
      { kind: 'banner', az: 322, radius: 18.5, scale: 1.02, yaw: -10, tilt: 5 },
      { kind: 'banner', az: 180, radius: 14.7, scale: 0.92, yaw: 10, tilt: 5 },
      { kind: 'brazier', az: 222, radius: 18.7, scale: 0.9, yaw: 0 },
      { kind: 'weapon_rack', az: 261, radius: 17.0, scale: 1.0, yaw: -8 },
      { kind: 'brazier', az: 258, radius: 13.4, scale: 0.92, yaw: 0 },
      { kind: 'brazier', az: 290, radius: 13.9, scale: 0.92, yaw: 0 },
      { kind: 'brazier', az: 330, radius: 17.0, scale: 0.9, yaw: 0 },
      { kind: 'wall', az: 210, radius: 17.0, scale: 2.6, yaw: 16, sink: 0.2 },
      { kind: 'wall', az: 240, radius: 15.1, scale: 2.4, yaw: 4, sink: 0.2 },
      { kind: 'wall', az: 300, radius: 15.1, scale: 2.6, yaw: -10, sink: 0.2 },
      { kind: 'wall', az: 341, radius: 15.6, scale: 2.6, yaw: 24, sink: 0.2 },
      // 中远景：赤旗与更远处的城楼天际线（拉远 / 压低镜头时出现，初始镜头在画框上方之外）
      { kind: 'gate_tower', az: 268, radius: 32.0, scale: 1.15, yaw: 0 },
      { kind: 'gate_tower', az: 250, radius: 34.0, scale: 1.1, yaw: 4 },
      { kind: 'gate_tower', az: 290, radius: 34.0, scale: 1.1, yaw: -4 },
      { kind: 'gate_tower', az: 232, radius: 36.0, scale: 1.05, yaw: 6 },
      { kind: 'banner', az: 232, radius: 20.5, scale: 1.05, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 276, radius: 18.8, scale: 1.05, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 312, radius: 21.0, scale: 1.05, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 168, radius: 21.0, scale: 1.0, yaw: 6, tilt: 4 },
      { kind: 'banner', az: 132, radius: 20.0, scale: 1.0, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 96, radius: 20.0, scale: 1.0, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 62, radius: 21.0, scale: 1.0, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 32, radius: 21.0, scale: 1.0, yaw: 0, tilt: 4 },
      // 外圈城墙残垣
      { kind: 'wall', az: 228, radius: 25.0, scale: 3.4, yaw: 16, sink: 0.2 },
      { kind: 'wall', az: 256, radius: 28.0, scale: 4.2, yaw: -6, sink: 0.22 },
      { kind: 'wall', az: 284, radius: 26.0, scale: 3.6, yaw: 24, sink: 0.2 },
      { kind: 'wall', az: 314, radius: 28.0, scale: 4.0, yaw: -20, sink: 0.22 },
      { kind: 'wall', az: 346, radius: 25.0, scale: 3.2, yaw: 10, sink: 0.2 },
    ],
  },

  // -------------------------------------------------------------------------
  // 第 5 关 · 冰封隘口 —— 冰封隘口：冷蓝暮色、雪地冰裂、冰封石柱与冻土残垣。
  // -------------------------------------------------------------------------
  level_005: {
    sky: {
      zenith: '#0f1c33', mid: '#254368', horizon: '#7fa6c9', glow: '#d6ecff',
      sunDir: [0.16, 0.24, -0.95], cloudDark: '#1b2c44', cloudLit: '#8fb3d4',
      cloudCover: 0.24, disc: 'moon', stars: 0.55, glowStrength: 0.95,
    },
    fog: { color: '#7ea2c2', near: 52, far: 150 },
    ground: FROST_GROUND,
    groundTint: '#f2f8ff',
    floorTint: '#ffffff',
    light: {
      sun: '#cfe4ff', sunIntensity: 2.25,
      hemiSky: '#bcd4ee', hemiGround: '#4a5f78', hemiIntensity: 1.2,
      rim: '#9fc8f0', rimIntensity: 1.25,
    },
    ridges: [
      { radius: 48, base: 1.5, peaks: 6.2, color: '#2a3f5c', seed: 8, jagged: 1.4, warm: '#7fa9cf', warmMix: 0.38, warmth: 0.6 },
      { radius: 70, base: 3.4, peaks: 10.5, color: '#47678b', seed: 15, jagged: 1.25, warm: '#a9cbe6', warmMix: 0.38, warmth: 0.6 },
    ],
    rocks: { count: 40, innerRadius: 14, outerRadius: 46, seed: 23, tones: ['#7fa3c2', '#6a8fae', '#9ab9d2'] },
    // 细雪缓缓飘落
    motes: { mode: 'fall', count: 120, innerRadius: 10, outerRadius: 36, span: 10, speed: 0.045, seed: 9, color: '#eaf6ff', size: 1.6, opacity: 0.8 },
    wallTint: '#b9d2e6',
    placements: [
      // 主景环：冰封石柱阵 + 冻土残垣
      { kind: 'ice_obelisk', az: 180, radius: 15.5, scale: 1.0, yaw: 8, tilt: 4 },
      { kind: 'ice_obelisk', az: 196, radius: 16.2, scale: 1.08, yaw: 4, tilt: -3 },
      { kind: 'ice_obelisk', az: 236, radius: 14.8, scale: 1.12, yaw: 2, tilt: 3 },
      // 主景中心：冰封守卫像（半跪的石甲守卫被寒冰封在关口中央，正对初始镜头）
      { kind: 'frost_guardian', az: 270, radius: 13.0, scale: 1.15, yaw: 0 },
      { kind: 'ice_obelisk', az: 310, radius: 16.0, scale: 1.08, yaw: -6, tilt: 4 },
      { kind: 'ice_obelisk', az: 328, radius: 18.3, scale: 1.0, yaw: -8, tilt: 5 },
      { kind: 'wall', az: 216, radius: 18.8, scale: 2.6, yaw: 18, sink: 0.2 },
      { kind: 'wall', az: 250, radius: 13.0, scale: 2.2, yaw: 4, sink: 0.2 },
      { kind: 'wall', az: 300, radius: 14.1, scale: 2.4, yaw: -12, sink: 0.2 },
      { kind: 'wall', az: 322, radius: 18.8, scale: 2.6, yaw: 28, sink: 0.2 },
      // 中远景：冰封残柱与雪埋废墟
      { kind: 'ice_obelisk', az: 220, radius: 21.0, scale: 1.2, yaw: 0, tilt: 4 },
      { kind: 'ice_obelisk', az: 246, radius: 20.0, scale: 1.25, yaw: 0, tilt: -3 },
      { kind: 'ice_obelisk', az: 266, radius: 19.6, scale: 1.3, yaw: 0, tilt: 2 },
      { kind: 'ice_obelisk', az: 284, radius: 19.8, scale: 1.25, yaw: 0, tilt: -2 },
      { kind: 'ice_obelisk', az: 304, radius: 21.0, scale: 1.2, yaw: 0, tilt: 3 },
      { kind: 'ice_obelisk', az: 160, radius: 27.0, scale: 1.1, yaw: 6, tilt: 4 },
      { kind: 'ice_obelisk', az: 122, radius: 26.0, scale: 1.1, yaw: 0, tilt: -4 },
      { kind: 'ice_obelisk', az: 84, radius: 26.0, scale: 1.15, yaw: 0, tilt: 4 },
      { kind: 'ice_obelisk', az: 50, radius: 27.0, scale: 1.15, yaw: 0, tilt: -4 },
      { kind: 'ice_obelisk', az: 24, radius: 27.0, scale: 1.1, yaw: 0, tilt: 4 },
      // 雪松林：左前近景两株 + 右后一株（给冰原补针叶树的纵向层次）
      { kind: 'pine_snow', az: 166, radius: 16.0, scale: 0.9, yaw: 10 },
      { kind: 'pine_snow', az: 196, radius: 21.0, scale: 0.95, yaw: -20 },
      { kind: 'pine_snow', az: 338, radius: 19.5, scale: 1.0, yaw: 25 },
      // 冰晶簇：守卫像两侧的碎冰晶（半透明蓝白晶柱 + 积雪碎岩）
      { kind: 'ice_crystal', az: 250, radius: 17.2, scale: 0.9, yaw: 20 },
      { kind: 'ice_crystal', az: 290, radius: 17.4, scale: 0.95, yaw: -30 },
      { kind: 'wall', az: 228, radius: 25.0, scale: 3.2, yaw: 16, sink: 0.2 },
      { kind: 'wall', az: 256, radius: 29.0, scale: 4.0, yaw: -6, sink: 0.24 },
      { kind: 'wall', az: 286, radius: 27.0, scale: 3.6, yaw: 24, sink: 0.22 },
      { kind: 'wall', az: 318, radius: 28.0, scale: 4.0, yaw: -22, sink: 0.24 },
      { kind: 'wall', az: 352, radius: 25.0, scale: 3.2, yaw: 12, sink: 0.2 },
      { kind: 'wall', az: 140, radius: 24.0, scale: 3.0, yaw: -14, sink: 0.2 },
    ],
  },

  // -------------------------------------------------------------------------
  // 第 6 关 · 敌营夜袭 —— 敌营夜袭：深蓝月夜、星野、军帐连营、篝火与远处城楼剪影。
  // -------------------------------------------------------------------------
  level_006: {
    sky: {
      zenith: '#050a17', mid: '#10203b', horizon: '#1d3558', glow: '#88aee0',
      sunDir: [0.34, 0.46, -0.82], cloudDark: '#0a1324', cloudLit: '#3b5578',
      cloudCover: 0.3, disc: 'moon', stars: 1.0, glowStrength: 0.72, drift: 0.7,
    },
    fog: { color: '#0f1c31', near: 55, far: 158 },
    ground: NIGHT_SOIL_GROUND,
    groundTint: '#e4eaf4',
    floorTint: '#dde5f0',
    light: {
      sun: '#a9c3ec', sunIntensity: 2.0,
      hemiSky: '#6d86ad', hemiGround: '#20242e', hemiIntensity: 1.0,
      rim: '#ffb066', rimIntensity: 0.95,
    },
    ridges: [
      { radius: 50, base: 1.8, peaks: 7.0, color: '#0b1526', seed: 2, jagged: 1.2, warm: '#1c3350', warmMix: 0.4, warmth: 0.4 },
      { radius: 74, base: 3.4, peaks: 9.5, color: '#132238', seed: 7, jagged: 1.1, warm: '#2c4a70', warmMix: 0.4, warmth: 0.4 },
    ],
    rocks: { count: 30, innerRadius: 16, outerRadius: 44, seed: 27, tones: ['#22262e', '#1a1d24', '#2d323c'] },
    // 篝火升起的火星
    motes: { mode: 'rise', count: 96, innerRadius: 13, outerRadius: 34, span: 7, speed: 0.08, seed: 15, color: '#ffb066', size: 0.9 },
    glowLights: [
      { az: 220, radius: 19.0, height: 1.4, color: '#ff9a4a', intensity: 36, distance: 20 },
      { az: 250, radius: 13.0, height: 1.4, color: '#ff9a4a', intensity: 46, distance: 20 },
      { az: 275, radius: 12.3, height: 1.4, color: '#ff9a4a', intensity: 52, distance: 22 },
      { az: 300, radius: 14.1, height: 1.4, color: '#ff9a4a', intensity: 46, distance: 20 },
      { az: 330, radius: 19.9, height: 1.4, color: '#ff9a4a', intensity: 36, distance: 20 },
    ],
    placements: [
      // 主景环：军帐与篝火交错 + 哨旗
      { kind: 'war_tent', az: 198, radius: 18.1, scale: 0.92, yaw: 6, tilt: 2 },
      { kind: 'war_tent', az: 238, radius: 14.4, scale: 0.9, yaw: 4, tilt: -2 },
      { kind: 'war_tent', az: 262, radius: 12.4, scale: 0.86, yaw: 0, tilt: 2 },
      { kind: 'war_tent', az: 288, radius: 12.9, scale: 0.9, yaw: -4, tilt: -2 },
      { kind: 'war_tent', az: 314, radius: 17.0, scale: 0.95, yaw: -8, tilt: 2 },
      { kind: 'brazier', az: 190, radius: 17.5, scale: 0.9, yaw: 0 },
      { kind: 'brazier', az: 220, radius: 19.0, scale: 0.95, yaw: 0 },
      { kind: 'brazier', az: 250, radius: 13.0, scale: 0.9, yaw: 0 },
      { kind: 'brazier', az: 275, radius: 12.3, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 300, radius: 14.1, scale: 0.9, yaw: 0 },
      { kind: 'brazier', az: 330, radius: 19.9, scale: 0.92, yaw: 0 },
      { kind: 'banner', az: 210, radius: 19.9, scale: 1.0, yaw: 4, tilt: 4 },
      { kind: 'banner', az: 246, radius: 13.4, scale: 0.92, yaw: 0, tilt: -3 },
      { kind: 'banner', az: 308, radius: 15.5, scale: 0.92, yaw: -4, tilt: 4 },
      { kind: 'banner', az: 340, radius: 18.3, scale: 1.0, yaw: -8, tilt: 5 },
      // 中远景：远处营盘与城楼剪影（拉远 / 压低可见）
      { kind: 'war_tent', az: 222, radius: 21.0, scale: 1.0, yaw: 0 },
      { kind: 'war_tent', az: 246, radius: 19.5, scale: 0.95, yaw: 0 },
      { kind: 'war_tent', az: 270, radius: 18.5, scale: 0.95, yaw: 0 },
      { kind: 'war_tent', az: 296, radius: 19.8, scale: 0.95, yaw: 0 },
      { kind: 'war_tent', az: 322, radius: 21.0, scale: 1.0, yaw: 0 },
      { kind: 'war_tent', az: 170, radius: 27.0, scale: 0.95, yaw: 0 },
      { kind: 'war_tent', az: 140, radius: 26.0, scale: 0.95, yaw: 0 },
      { kind: 'war_tent', az: 100, radius: 26.0, scale: 1.0, yaw: 0 },
      { kind: 'war_tent', az: 60, radius: 27.0, scale: 1.0, yaw: 0 },
      { kind: 'war_tent', az: 30, radius: 27.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 230, radius: 18.5, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 262, radius: 17.5, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 286, radius: 17.8, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 314, radius: 19.5, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 150, radius: 25.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 70, radius: 25.0, scale: 1.0, yaw: 0 },
      // 远处城楼天际线：初始镜头在画框上方之外，拉远 / 压低镜头时出现
      { kind: 'gate_tower', az: 270, radius: 33.0, scale: 1.2, yaw: 0 },
      { kind: 'gate_tower', az: 250, radius: 35.0, scale: 1.12, yaw: 0 },
      { kind: 'gate_tower', az: 290, radius: 35.0, scale: 1.12, yaw: 0 },
      { kind: 'gate_tower', az: 228, radius: 37.0, scale: 1.08, yaw: 0 },
      // 哨塔：营地左前的主哨塔（近景纵深）+ 右后方远景哨塔（与城楼剪影呼应）
      { kind: 'watchtower', az: 174, radius: 17.5, scale: 0.95, yaw: 6 },
      // 营寨兵器架（哨塔旁的枪戟架）与右前方攻城投石车
      { kind: 'weapon_rack', az: 186, radius: 22.0, scale: 0.95, yaw: 12 },
      { kind: 'catapult', az: 357, radius: 17.4, scale: 0.85, yaw: -18 },
      { kind: 'watchtower', az: 309, radius: 24.0, scale: 0.85, yaw: -8 },
      { kind: 'wall', az: 234, radius: 31.0, scale: 3.4, yaw: 18, sink: 0.2 },
      { kind: 'wall', az: 264, radius: 34.0, scale: 4.2, yaw: -6, sink: 0.22 },
      { kind: 'wall', az: 296, radius: 32.0, scale: 3.6, yaw: 24, sink: 0.2 },
      { kind: 'wall', az: 324, radius: 30.0, scale: 3.4, yaw: -22, sink: 0.2 },
      { kind: 'wall', az: 200, radius: 30.0, scale: 3.2, yaw: 12, sink: 0.2 },
    ],
  },

  // -------------------------------------------------------------------------
  // 第 7 关 · 峡道伏击 —— 丹霞赤壁：灼热赤岩峡谷、峰林石柱、尖木拒马、火油洼与残旗。
  // -------------------------------------------------------------------------
  level_007: {
    sky: {
      zenith: '#3a2230', mid: '#7a4030', horizon: '#d98a4e', glow: '#ffc070',
      sunDir: [-0.3, 0.28, -0.9], cloudDark: '#5a3328', cloudLit: '#f0a565',
      cloudCover: 0.3, glowStrength: 1.0,
    },
    fog: { color: '#b06a45', near: 54, far: 155 },
    ground: RED_CANYON_GROUND,
    groundTint: '#ecdcd3',
    floorTint: '#f1e3da',
    light: {
      sun: '#ffcf9a', sunIntensity: 2.5,
      hemiSky: '#f2c9a8', hemiGround: '#6a3526', hemiIntensity: 1.0,
      rim: '#ff9a5e', rimIntensity: 1.1,
    },
    ridges: [
      { radius: 50, base: 2.0, peaks: 8.0, color: '#5a2a20', seed: 6, jagged: 1.9, warm: '#e08048', warmMix: 0.5, warmth: 0.6 },
      { radius: 72, base: 4.0, peaks: 13.0, color: '#8a4a34', seed: 11, jagged: 1.6, warm: '#f0a064', warmMix: 0.45, warmth: 0.6 },
    ],
    rocks: { count: 34, innerRadius: 17, outerRadius: 46, seed: 31, tones: ['#6b3226', '#57271e', '#7d3e2d'] },
    // 赤岩峰林：细高丹霞石柱环列峡谷两侧
    spires: {
      count: 10, innerRadius: 22, outerRadius: 50, seed: 21, minHeight: 8, maxHeight: 17,
      minWidth: 0.09, maxWidth: 0.17, tones: ['#6a2f22', '#55231a', '#7c3a28'],
    },
    motes: { mode: 'drift', count: 60, innerRadius: 13, outerRadius: 36, span: 13, speed: 0.06, seed: 11, color: '#ffc080', size: 0.85, direction: 15, additive: true, opacity: 0.65 },
    glowLights: [
      { az: 250, radius: 14.8, height: 1.4, color: '#ff9a4a', intensity: 44, distance: 20 },
      { az: 270, radius: 13.9, height: 1.4, color: '#ff9a4a', intensity: 44, distance: 20 },
      { az: 290, radius: 14.8, height: 1.4, color: '#ff9a4a', intensity: 44, distance: 20 },
    ],
    wallTint: '#b0705a',
    placements: [
      // 主景环：横在峡道上的尖木拒马 + 火油火盆 + 赤旗 + 岩块残垣
      { kind: 'spike_barricade', az: 202, radius: 17.7, scale: 0.95, yaw: 6, tilt: 2 },
      { kind: 'spike_barricade', az: 236, radius: 16.8, scale: 1.0, yaw: 4, tilt: -2 },
      // 主景中心：赤岩孤峰（丹霞红岩柱，立在峡道正中，脚下压一炉火油盆）
      { kind: 'crimson_spire', az: 270, radius: 15.1, scale: 1.28, yaw: 10 },
      { kind: 'spike_barricade', az: 300, radius: 16.0, scale: 0.95, yaw: -4, tilt: 2 },
      { kind: 'spike_barricade', az: 322, radius: 20.5, scale: 0.95, yaw: -8, tilt: 3 },
      { kind: 'brazier', az: 222, radius: 20.4, scale: 0.9, yaw: 0 },
      { kind: 'brazier', az: 250, radius: 14.8, scale: 0.95, yaw: 0 },
      { kind: 'brazier', az: 270, radius: 13.9, scale: 0.95, yaw: 0 },
      { kind: 'brazier', az: 290, radius: 14.8, scale: 0.95, yaw: 0 },
      { kind: 'brazier', az: 310, radius: 18.1, scale: 0.9, yaw: 0 },
      { kind: 'banner', az: 186, radius: 16.5, scale: 0.9, yaw: 8, tilt: 5 },
      { kind: 'banner', az: 208, radius: 18.5, scale: 0.9, yaw: 4, tilt: -4 },
      { kind: 'banner', az: 244, radius: 15.5, scale: 0.85, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 306, radius: 17.2, scale: 0.88, yaw: -4, tilt: 4 },
      { kind: 'banner', az: 334, radius: 18.2, scale: 0.9, yaw: -8, tilt: 5 },
      { kind: 'wall', az: 230, radius: 18.1, scale: 2.2, yaw: 16, sink: 0.22 },
      { kind: 'wall', az: 296, radius: 15.5, scale: 2.2, yaw: -12, sink: 0.22 },
      // 中远景：第二道拒马线与残旗（拉远 / 压低时补纵深）
      { kind: 'spike_barricade', az: 220, radius: 21.0, scale: 1.1, yaw: 6, tilt: 2 },
      { kind: 'spike_barricade', az: 256, radius: 20.0, scale: 1.05, yaw: 0, tilt: -2 },
      { kind: 'spike_barricade', az: 284, radius: 20.0, scale: 1.05, yaw: 0, tilt: 2 },
      { kind: 'spike_barricade', az: 318, radius: 21.0, scale: 1.1, yaw: -6, tilt: 3 },
      { kind: 'spike_barricade', az: 190, radius: 22.0, scale: 1.0, yaw: 8, tilt: 3 },
      { kind: 'spike_barricade', az: 150, radius: 24.0, scale: 1.0, yaw: 0, tilt: -2 },
      { kind: 'spike_barricade', az: 110, radius: 23.0, scale: 1.0, yaw: 0, tilt: 2 },
      { kind: 'spike_barricade', az: 70, radius: 24.0, scale: 1.0, yaw: 0, tilt: -2 },
      { kind: 'spike_barricade', az: 34, radius: 25.0, scale: 1.0, yaw: 0, tilt: 2 },
      { kind: 'brazier', az: 238, radius: 19.5, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 266, radius: 19.2, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 300, radius: 19.8, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 204, radius: 22.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 168, radius: 24.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 128, radius: 23.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 90, radius: 23.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 52, radius: 24.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 20, radius: 24.5, scale: 1.0, yaw: 0 },
      { kind: 'banner', az: 200, radius: 23.0, scale: 1.05, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 232, radius: 22.0, scale: 1.05, yaw: 0, tilt: -3 },
      { kind: 'banner', az: 280, radius: 22.0, scale: 1.05, yaw: 0, tilt: 3 },
      { kind: 'banner', az: 320, radius: 23.0, scale: 1.05, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 176, radius: 23.0, scale: 1.0, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 140, radius: 24.0, scale: 1.0, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 100, radius: 23.0, scale: 1.0, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 62, radius: 24.0, scale: 1.0, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 28, radius: 24.5, scale: 1.0, yaw: 0, tilt: 4 },
      // 外圈岩山残垣（远景剪影）
      // —— 近景枯树（左右画框前景框景）+ 中景枯木 ——
      { kind: 'dead_tree', az: 176, radius: 19.0, scale: 1.0, yaw: 24, tilt: 2 },
      { kind: 'dead_tree', az: 358, radius: 16.8, scale: 1.05, yaw: -40, tilt: -3 },
      { kind: 'dead_tree', az: 206, radius: 26.0, scale: 1.2, yaw: 10, tilt: 3 },
      { kind: 'wall', az: 240, radius: 32.0, scale: 3.2, yaw: 16, sink: 0.24 },
      { kind: 'wall', az: 270, radius: 36.0, scale: 4.2, yaw: 0, sink: 0.26 },
      { kind: 'wall', az: 300, radius: 33.0, scale: 3.6, yaw: -18, sink: 0.24 },
      { kind: 'wall', az: 330, radius: 31.0, scale: 3.2, yaw: 24, sink: 0.24 },
      { kind: 'wall', az: 210, radius: 33.0, scale: 3.0, yaw: 10, sink: 0.24 },
    ],
  },

  // -------------------------------------------------------------------------
  // 第 8 关 · 城门血战 —— 镇关城门：烟熏血渍石地、重门洞开、城楼夹峙与成排赤旗火盆。
  // -------------------------------------------------------------------------
  level_008: {
    sky: {
      zenith: '#1e2430', mid: '#3a4452', horizon: '#8b6a55', glow: '#d98a55',
      sunDir: [0.1, 0.22, -0.95], cloudDark: '#262d38', cloudLit: '#b07a58',
      cloudCover: 0.2, disc: 'none', glowStrength: 0.85,
    },
    fog: { color: '#6f5a52', near: 54, far: 150 },
    ground: WAR_STONE_GROUND,
    groundTint: '#f3ece8',
    floorTint: '#f0eae7',
    light: {
      sun: '#ffd0a8', sunIntensity: 2.35,
      hemiSky: '#c9c2c4', hemiGround: '#4a3a34', hemiIntensity: 1.02,
      rim: '#ff9a60', rimIntensity: 1.05,
    },
    ridges: [
      { radius: 52, base: 1.6, peaks: 6.5, color: '#2c252c', seed: 3, jagged: 1.3, warm: '#8a5a40', warmMix: 0.4, warmth: 0.5 },
      { radius: 74, base: 3.0, peaks: 9.5, color: '#4a3c40', seed: 9, jagged: 1.2, warm: '#b07850', warmMix: 0.4, warmth: 0.5 },
    ],
    rocks: { count: 28, innerRadius: 18, outerRadius: 46, seed: 37, tones: ['#4f4340', '#3e3432', '#5f504b'] },
    motes: { mode: 'rise', count: 96, innerRadius: 14, outerRadius: 36, span: 8, speed: 0.075, seed: 13, color: '#ffb066', size: 0.9 },
    glowLights: [
      { az: 240, radius: 15.0, height: 1.4, color: '#ff9a52', intensity: 42, distance: 20 },
      { az: 258, radius: 12.4, height: 1.4, color: '#ff9a52', intensity: 42, distance: 20 },
      { az: 282, radius: 12.4, height: 1.4, color: '#ff9a52', intensity: 42, distance: 20 },
      { az: 300, radius: 15.2, height: 1.4, color: '#ff9a52', intensity: 42, distance: 20 },
    ],
    wallTint: '#9a8a80',
    placements: [
      // 主景环：重门城堡居中 + 两翼城楼 + 赤旗 / 火盆 / 拒马 / 残垣
      { kind: 'castle_gate', az: 270, radius: 11.4, scale: 0.95 },
      { kind: 'gate_tower', az: 232, radius: 14.5, scale: 0.85, yaw: 6, tilt: 1 },
      { kind: 'gate_tower', az: 308, radius: 14.5, scale: 0.85, yaw: -6, tilt: -1 },
      { kind: 'banner', az: 190, radius: 19.1, scale: 0.92, yaw: 8, tilt: 4 },
      { kind: 'banner', az: 205, radius: 20.8, scale: 0.95, yaw: 4, tilt: -3 },
      { kind: 'banner', az: 226, radius: 15.9, scale: 0.92, yaw: 2, tilt: 3 },
      { kind: 'banner', az: 246, radius: 13.6, scale: 0.9, yaw: 0, tilt: -2 },
      { kind: 'banner', az: 294, radius: 13.6, scale: 0.9, yaw: 0, tilt: 2 },
      { kind: 'banner', az: 318, radius: 17.0, scale: 0.92, yaw: -4, tilt: -3 },
      { kind: 'brazier', az: 214, radius: 20.3, scale: 0.9, yaw: 0 },
      { kind: 'brazier', az: 240, radius: 15.0, scale: 0.9, yaw: 0 },
      { kind: 'brazier', az: 258, radius: 12.4, scale: 0.86, yaw: 0 },
      { kind: 'brazier', az: 282, radius: 12.4, scale: 0.86, yaw: 0 },
      { kind: 'brazier', az: 300, radius: 15.2, scale: 0.9, yaw: 0 },
      { kind: 'brazier', az: 324, radius: 19.4, scale: 0.9, yaw: 0 },
      { kind: 'spike_barricade', az: 222, radius: 17.0, scale: 0.95, yaw: 4, tilt: 2 },
      { kind: 'spike_barricade', az: 250, radius: 14.6, scale: 0.9, yaw: 0, tilt: -2 },
      { kind: 'spike_barricade', az: 290, radius: 14.6, scale: 0.9, yaw: 0, tilt: 2 },
      { kind: 'spike_barricade', az: 313, radius: 15.6, scale: 0.95, yaw: -4, tilt: 2 },
      { kind: 'wall', az: 208, radius: 22.2, scale: 2.4, yaw: 16, sink: 0.2 },
      { kind: 'wall', az: 238, radius: 16.4, scale: 2.3, yaw: 4, sink: 0.2 },
      { kind: 'wall', az: 302, radius: 16.6, scale: 2.3, yaw: -8, sink: 0.2 },
      { kind: 'wall', az: 328, radius: 21.0, scale: 2.4, yaw: 22, sink: 0.2 },
      // 中远景：第二重旗阵与火盆
      { kind: 'banner', az: 226, radius: 22.5, scale: 1.05, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 268, radius: 18.6, scale: 1.05, yaw: 0, tilt: -3 },
      { kind: 'banner', az: 294, radius: 19.2, scale: 1.05, yaw: 0, tilt: 3 },
      { kind: 'banner', az: 320, radius: 23.5, scale: 1.05, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 198, radius: 23.5, scale: 1.05, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 164, radius: 24.0, scale: 1.0, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 128, radius: 23.0, scale: 1.0, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 92, radius: 22.0, scale: 1.0, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 58, radius: 23.0, scale: 1.0, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 28, radius: 24.0, scale: 1.0, yaw: 0, tilt: 4 },
      { kind: 'brazier', az: 238, radius: 19.5, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 282, radius: 19.6, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 310, radius: 21.5, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 180, radius: 22.5, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 146, radius: 22.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 108, radius: 21.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 72, radius: 22.0, scale: 1.0, yaw: 0 },
      { kind: 'spike_barricade', az: 216, radius: 22.6, scale: 1.05, yaw: 0, tilt: 2 },
      { kind: 'spike_barricade', az: 258, radius: 18.0, scale: 1.05, yaw: 0, tilt: -2 },
      { kind: 'spike_barricade', az: 286, radius: 18.2, scale: 1.05, yaw: 0, tilt: 2 },
      { kind: 'spike_barricade', az: 316, radius: 22.0, scale: 1.05, yaw: 0, tilt: 2 },
      { kind: 'weapon_rack', az: 181, radius: 19.2, scale: 0.9, yaw: 14 },
      { kind: 'spike_barricade', az: 188, radius: 22.0, scale: 1.0, yaw: 0, tilt: -2 },
      { kind: 'spike_barricade', az: 142, radius: 23.0, scale: 1.0, yaw: 0, tilt: 2 },
      { kind: 'spike_barricade', az: 60, radius: 24.0, scale: 1.0, yaw: 0, tilt: -2 },
      // 外圈城墙残垣与远景城楼天际线（初始镜头在画框上方之外，拉远 / 压低时出现）
      { kind: 'wall', az: 232, radius: 30.0, scale: 3.4, yaw: 16, sink: 0.22 },
      { kind: 'wall', az: 264, radius: 34.0, scale: 4.2, yaw: 0, sink: 0.24 },
      { kind: 'wall', az: 296, radius: 31.0, scale: 3.8, yaw: -14, sink: 0.22 },
      { kind: 'wall', az: 326, radius: 30.0, scale: 3.4, yaw: 22, sink: 0.22 },
      { kind: 'wall', az: 200, radius: 31.0, scale: 3.2, yaw: 10, sink: 0.22 },
      { kind: 'gate_tower', az: 248, radius: 29.0, scale: 0.95, yaw: 0 },
      { kind: 'gate_tower', az: 292, radius: 29.0, scale: 0.95, yaw: 0 },
    ],
  },

  // -------------------------------------------------------------------------
  // 第 9 关 · 内城合围 —— 内城夜围：深蓝夜空、楼阁林立、宫灯连点与亭台残垣。
  // -------------------------------------------------------------------------
  level_009: {
    sky: {
      zenith: '#0a1024', mid: '#16233f', horizon: '#4a3a52', glow: '#ffb070',
      sunDir: [0.2, 0.16, -0.97], cloudDark: '#111a2e', cloudLit: '#6a5866',
      cloudCover: 0.3, disc: 'moon', stars: 0.8, glowStrength: 0.85,
    },
    fog: { color: '#1b1e35', near: 58, far: 160 },
    ground: NIGHT_CITY_GROUND,
    groundTint: '#e8e8f2',
    floorTint: '#e2e3ef',
    light: {
      sun: '#b9c6ee', sunIntensity: 1.95,
      hemiSky: '#7f8fc0', hemiGround: '#2a2434', hemiIntensity: 1.0,
      rim: '#ffb878', rimIntensity: 0.95,
    },
    ridges: [
      { radius: 52, base: 1.2, peaks: 5.5, color: '#161c30', seed: 4, jagged: 1.15, warm: '#3a4060', warmMix: 0.35, warmth: 0.4 },
      { radius: 74, base: 2.6, peaks: 8.5, color: '#242c48', seed: 10, jagged: 1.1, warm: '#5a5478', warmMix: 0.35, warmth: 0.4 },
    ],
    rocks: { count: 26, innerRadius: 16, outerRadius: 44, seed: 41, tones: ['#313543', '#272b38', '#3d4150'] },
    motes: { mode: 'rise', count: 80, innerRadius: 13, outerRadius: 34, span: 6, speed: 0.07, seed: 17, color: '#ffcf8a', size: 0.8 },
    glowLights: [
      { az: 196, radius: 16.2, height: 2.4, color: '#ffb258', intensity: 38, distance: 19 },
      { az: 244, radius: 17.3, height: 1.4, color: '#ffb258', intensity: 34, distance: 18 },
      { az: 254, radius: 16.2, height: 2.4, color: '#ffb258', intensity: 38, distance: 19 },
      { az: 286, radius: 16.2, height: 2.4, color: '#ffb258', intensity: 38, distance: 19 },
      { az: 298, radius: 17.6, height: 1.4, color: '#ffb258', intensity: 34, distance: 18 },
      { az: 346, radius: 16.0, height: 2.4, color: '#ffb258', intensity: 38, distance: 19 },
    ],
    wallTint: '#6f7590',
    placements: [
      // 主景环：一圈楼阁 + 宫灯柱 + 火盆 + 王城旗
      { kind: 'pavilion', az: 188, radius: 15.7, scale: 0.72, yaw: 10 },
      { kind: 'pavilion', az: 208, radius: 17.6, scale: 0.82, yaw: 6 },
      { kind: 'pavilion', az: 238, radius: 18.3, scale: 0.88, yaw: 2 },
      // 主景中心：内城牌坊（朱柱蓝瓦 + 金匾 + 檐下红灯笼，正对初始镜头）
      { kind: 'paifang', az: 270, radius: 15.7, scale: 0.9, yaw: 0 },
      // 牌坊两翼：青铜大鼎（内置余烬火苗，镇守内城门面）
      { kind: 'bronze_ding', az: 252, radius: 19.0, scale: 0.9, yaw: 8 },
      { kind: 'bronze_ding', az: 287, radius: 19.0, scale: 0.9, yaw: -8 },
      { kind: 'pavilion', az: 302, radius: 18.3, scale: 0.88, yaw: -2 },
      { kind: 'pavilion', az: 332, radius: 17.6, scale: 0.82, yaw: -6 },
      { kind: 'lantern_post', az: 196, radius: 16.2, scale: 1.0, yaw: 4 },
      { kind: 'lantern_post', az: 222, radius: 20.8, scale: 1.02, yaw: 0 },
      { kind: 'lantern_post', az: 254, radius: 16.2, scale: 0.98, yaw: 0 },
      { kind: 'lantern_post', az: 286, radius: 16.2, scale: 0.98, yaw: 0 },
      { kind: 'lantern_post', az: 318, radius: 20.8, scale: 1.02, yaw: 0 },
      { kind: 'lantern_post', az: 346, radius: 16.0, scale: 1.0, yaw: -4 },
      { kind: 'brazier', az: 244, radius: 17.3, scale: 0.85, yaw: 0 },
      { kind: 'brazier', az: 279, radius: 15.8, scale: 0.8, yaw: 0 },
      { kind: 'brazier', az: 298, radius: 17.6, scale: 0.85, yaw: 0 },
      { kind: 'banner', az: 212, radius: 22.0, scale: 0.9, yaw: 4, tilt: 3 },
      { kind: 'banner', az: 328, radius: 22.0, scale: 0.9, yaw: -4, tilt: -3 },
      { kind: 'wall', az: 198, radius: 21.5, scale: 2.4, yaw: 14, sink: 0.2 },
      { kind: 'wall', az: 230, radius: 22.0, scale: 2.4, yaw: 6, sink: 0.2 },
      { kind: 'wall', az: 310, radius: 22.0, scale: 2.4, yaw: -6, sink: 0.2 },
      { kind: 'wall', az: 342, radius: 21.5, scale: 2.4, yaw: -14, sink: 0.2 },
      // 中远景与外圈：更远的街巷灯柱与宫墙（部分仅在拉远 / 压低时入画）
      { kind: 'lantern_post', az: 208, radius: 22.0, scale: 1.0, yaw: 0 },
      { kind: 'lantern_post', az: 238, radius: 23.0, scale: 1.0, yaw: 0 },
      { kind: 'lantern_post', az: 270, radius: 21.5, scale: 1.05, yaw: 0 },
      { kind: 'lantern_post', az: 302, radius: 23.0, scale: 1.0, yaw: 0 },
      { kind: 'lantern_post', az: 332, radius: 22.0, scale: 1.0, yaw: 0 },
      { kind: 'lantern_post', az: 162, radius: 22.0, scale: 1.0, yaw: 0 },
      { kind: 'lantern_post', az: 120, radius: 22.0, scale: 1.0, yaw: 0 },
      { kind: 'lantern_post', az: 76, radius: 23.0, scale: 1.0, yaw: 0 },
      { kind: 'lantern_post', az: 40, radius: 23.5, scale: 1.0, yaw: 0 },
      { kind: 'lantern_post', az: 12, radius: 23.5, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 226, radius: 24.5, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 258, radius: 21.8, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 290, radius: 22.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 322, radius: 24.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 180, radius: 23.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 140, radius: 23.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 90, radius: 23.0, scale: 1.0, yaw: 0 },
      { kind: 'brazier', az: 55, radius: 24.0, scale: 1.0, yaw: 0 },
      { kind: 'banner', az: 200, radius: 25.0, scale: 1.05, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 246, radius: 24.0, scale: 1.05, yaw: 0, tilt: -3 },
      { kind: 'banner', az: 280, radius: 23.5, scale: 1.05, yaw: 0, tilt: 3 },
      { kind: 'banner', az: 314, radius: 25.0, scale: 1.05, yaw: 0, tilt: -4 },
      { kind: 'pavilion', az: 226, radius: 31.0, scale: 1.0, yaw: 4 },
      { kind: 'pavilion', az: 256, radius: 34.0, scale: 1.0, yaw: 0 },
      { kind: 'pavilion', az: 286, radius: 34.0, scale: 1.0, yaw: 0 },
      { kind: 'pavilion', az: 316, radius: 31.0, scale: 1.0, yaw: -4 },
      { kind: 'pavilion', az: 190, radius: 30.0, scale: 0.95, yaw: 6 },
      { kind: 'pavilion', az: 350, radius: 30.0, scale: 0.95, yaw: -6 },
      { kind: 'wall', az: 232, radius: 28.0, scale: 3.2, yaw: 14, sink: 0.22 },
      { kind: 'wall', az: 262, radius: 30.0, scale: 3.8, yaw: 0, sink: 0.24 },
      { kind: 'wall', az: 294, radius: 28.5, scale: 3.4, yaw: -12, sink: 0.22 },
      { kind: 'wall', az: 322, radius: 28.0, scale: 3.2, yaw: 20, sink: 0.22 },
      { kind: 'wall', az: 200, radius: 29.0, scale: 3.0, yaw: 10, sink: 0.22 },
    ],
  },

  // -------------------------------------------------------------------------
  // 第 10 关 · 决战统帅 —— 决战王座：血色黑曜大厅、铁王座居中、巨幅赤旗、熔火火盆与尖刺铁柱。
  // -------------------------------------------------------------------------
  level_010: {
    sky: {
      zenith: '#140a12', mid: '#3a1418', horizon: '#7a2418', glow: '#ff5a28',
      sunDir: [0.0, 0.14, -0.99], cloudDark: '#1a0b10', cloudLit: '#a8321e',
      cloudCover: 0.26, disc: 'none', glowStrength: 1.08,
    },
    fog: { color: '#5a1e1a', near: 54, far: 155 },
    ground: CRIMSON_HALL_GROUND,
    groundTint: '#f0e6e4',
    floorTint: '#eee4e2',
    light: {
      sun: '#ffb890', sunIntensity: 2.25,
      hemiSky: '#c9928c', hemiGround: '#5a2018', hemiIntensity: 0.95,
      rim: '#ff5a3a', rimIntensity: 1.3,
    },
    ridges: [
      { radius: 50, base: 2.0, peaks: 9.5, color: '#1a0e14', seed: 5, jagged: 2.2, warm: '#8a2a1a', warmMix: 0.5, warmth: 0.55 },
      { radius: 72, base: 4.0, peaks: 14.0, color: '#2e1820', seed: 9, jagged: 1.8, warm: '#b04028', warmMix: 0.45, warmth: 0.5 },
    ],
    rocks: { count: 28, innerRadius: 18, outerRadius: 46, seed: 43, tones: ['#2a1e22', '#20161a', '#352529'] },
    // 黑曜尖刺石柱：环绕王座大厅的巨柱 / 铁刺剪影
    spires: {
      count: 10, innerRadius: 24, outerRadius: 50, seed: 31, minHeight: 9, maxHeight: 19,
      minWidth: 0.06, maxWidth: 0.12, tones: ['#241820', '#1c1218', '#32222a'],
    },
    motes: { mode: 'rise', count: 120, innerRadius: 13, outerRadius: 36, span: 9, speed: 0.08, seed: 19, color: '#ff8a50', size: 0.95 },
    glowLights: [
      { az: 206, radius: 21.0, height: 1.4, color: '#ff7a42', intensity: 40, distance: 21 },
      { az: 232, radius: 17.6, height: 1.4, color: '#ff7a42', intensity: 48, distance: 22 },
      { az: 255, radius: 15.4, height: 1.6, color: '#ff7a42', intensity: 52, distance: 22 },
      { az: 285, radius: 15.4, height: 1.6, color: '#ff7a42', intensity: 52, distance: 22 },
      { az: 308, radius: 17.6, height: 1.4, color: '#ff7a42', intensity: 48, distance: 22 },
    ],
    wallTint: '#8a7068',
    placements: [
      // 主景环：铁王座居中 + 巨幅赤旗 + 熔火火盆 + 黑塔 / 殿墙
      { kind: 'throne', az: 270, radius: 13.9, scale: 1.15, yaw: 0 },
      { kind: 'banner', az: 186, radius: 19.0, scale: 1.0, yaw: 8, tilt: 4 },
      { kind: 'banner', az: 214, radius: 22.5, scale: 1.05, yaw: 4, tilt: -3 },
      { kind: 'banner', az: 246, radius: 15.2, scale: 1.1, yaw: 0, tilt: 3 },
      { kind: 'banner', az: 292, radius: 15.0, scale: 1.1, yaw: 0, tilt: -3 },
      { kind: 'banner', az: 320, radius: 22.5, scale: 1.0, yaw: -4, tilt: 4 },
      { kind: 'brazier', az: 196, radius: 21.5, scale: 0.9, yaw: 0 },
      { kind: 'brazier', az: 206, radius: 21.0, scale: 0.92, yaw: 0 },
      { kind: 'brazier', az: 232, radius: 17.6, scale: 0.95, yaw: 0 },
      // 主景两翼：盘龙石柱（汉白玉柱身 + 金铜盘龙 + 云纹柱头，夹住王座）
      { kind: 'dragon_pillar', az: 255, radius: 15.4, scale: 0.9, yaw: 4 },
      { kind: 'dragon_pillar', az: 285, radius: 15.4, scale: 0.9, yaw: -4 },
      { kind: 'brazier', az: 308, radius: 17.6, scale: 0.95, yaw: 0 },
      { kind: 'gate_tower', az: 228, radius: 18.7, scale: 0.82, yaw: 6, tilt: 1 },
      { kind: 'gate_tower', az: 310, radius: 18.1, scale: 0.82, yaw: -6, tilt: -1 },
      { kind: 'wall', az: 222, radius: 20.7, scale: 2.6, yaw: 14, sink: 0.22 },
      { kind: 'wall', az: 250, radius: 14.8, scale: 2.4, yaw: 4, sink: 0.22 },
      { kind: 'wall', az: 290, radius: 14.8, scale: 2.4, yaw: -4, sink: 0.22 },
      { kind: 'wall', az: 318, radius: 20.7, scale: 2.6, yaw: -14, sink: 0.22 },
      // 中远景与外圈：第二圈火盆 / 巨旗 / 黑塔（部分拉远 / 压低时入画）
      { kind: 'banner', az: 222, radius: 24.0, scale: 1.15, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 252, radius: 21.5, scale: 1.15, yaw: 0, tilt: -3 },
      { kind: 'banner', az: 288, radius: 21.5, scale: 1.15, yaw: 0, tilt: 3 },
      { kind: 'banner', az: 318, radius: 24.0, scale: 1.15, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 198, radius: 24.5, scale: 1.1, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 164, radius: 24.5, scale: 1.05, yaw: 0, tilt: -4 },
      { kind: 'banner', az: 128, radius: 23.5, scale: 1.05, yaw: 0, tilt: 4 },
      { kind: 'banner', az: 50, radius: 24.5, scale: 1.05, yaw: 0, tilt: -4 },
      { kind: 'brazier', az: 244, radius: 19.0, scale: 1.05, yaw: 0 },
      { kind: 'brazier', az: 262, radius: 18.4, scale: 1.05, yaw: 0 },
      { kind: 'brazier', az: 278, radius: 18.4, scale: 1.05, yaw: 0 },
      { kind: 'brazier', az: 296, radius: 19.0, scale: 1.05, yaw: 0 },
      { kind: 'brazier', az: 214, radius: 24.0, scale: 1.05, yaw: 0 },
      { kind: 'brazier', az: 326, radius: 25.0, scale: 1.05, yaw: 0 },
      { kind: 'brazier', az: 180, radius: 23.5, scale: 1.05, yaw: 0 },
      { kind: 'brazier', az: 142, radius: 23.5, scale: 1.05, yaw: 0 },
      { kind: 'brazier', az: 100, radius: 23.0, scale: 1.05, yaw: 0 },
      { kind: 'brazier', az: 58, radius: 24.0, scale: 1.05, yaw: 0 },
      { kind: 'wall', az: 228, radius: 28.5, scale: 3.4, yaw: 16, sink: 0.24 },
      { kind: 'wall', az: 256, radius: 30.0, scale: 4.0, yaw: 0, sink: 0.26 },
      { kind: 'wall', az: 284, radius: 30.0, scale: 4.0, yaw: 0, sink: 0.26 },
      { kind: 'wall', az: 312, radius: 28.5, scale: 3.4, yaw: -16, sink: 0.24 },
      { kind: 'wall', az: 200, radius: 30.0, scale: 3.2, yaw: 10, sink: 0.24 },
      { kind: 'gate_tower', az: 240, radius: 30.0, scale: 0.92, yaw: 0 },
      { kind: 'gate_tower', az: 272, radius: 32.0, scale: 1.0, yaw: 0 },
      { kind: 'gate_tower', az: 304, radius: 30.0, scale: 0.92, yaw: 0 },
    ],
  },
};

export function backdropFor(levelId: string): BackdropSpec | undefined {
  return Object.prototype.hasOwnProperty.call(BACKDROPS, levelId) ? BACKDROPS[levelId] : undefined;
}

export interface BoardFootprint {
  halfWidth: number;
  halfDepth: number;
}

export interface ResolvedPlacement {
  kind: SceneryKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  tilt: number;
  /** 世界尺度：模型实际高度（wall 为归一化道具的边长）。 */
  height: number;
  shadow: boolean;
}

/** 点到棋盘矩形的最小距离（在矩形内为 0）。 */
export function distanceOutsideRect(x: number, z: number, footprint: BoardFootprint): number {
  const dx = Math.max(Math.abs(x) - footprint.halfWidth, 0);
  const dz = Math.max(Math.abs(z) - footprint.halfDepth, 0);
  return Math.hypot(dx, dz);
}

/** 摆放基准高度：地标用 SCENERY 表里的目标高度 × 倍率，废墟墙直接用 scale 作为世界边长。 */
export function placementHeight(placement: SceneryPlacement): number {
  if (placement.kind === 'wall') return placement.scale ?? BACKDROP_WALL_SIZE;
  return SCENERY[placement.kind].height * (placement.scale ?? 1);
}

const DEG = Math.PI / 180;

/** 确定性摆放：方位角 / 半径 → 相对棋盘中心的世界变换。 */
export function resolvePlacements(spec: BackdropSpec, center: { x: number; z: number }, groundY = BACKDROP_GROUND_Y): ResolvedPlacement[] {
  return spec.placements.map((placement) => {
    const azimuth = placement.az * DEG;
    const height = placementHeight(placement);
    const sink = Math.min(Math.max(placement.sink ?? (placement.kind === 'wall' ? 0.14 : 0.02), 0), 0.4);
    // 模型默认正面朝 +Z：把 +Z 转到「指向棋盘中心」的方向（先按方位角求出朝向基准，再叠加 yaw 偏转）。
    const facing = Math.atan2(-Math.cos(azimuth), -Math.sin(azimuth));
    return {
      kind: placement.kind,
      x: center.x + Math.cos(azimuth) * placement.radius,
      y: groundY - sink * height,
      z: center.z + Math.sin(azimuth) * placement.radius,
      yaw: facing + (placement.yaw ?? 0) * DEG,
      tilt: (placement.tilt ?? 0) * DEG,
      height,
      shadow: placement.shadow ?? placement.radius < 27,
    };
  });
}

// ---------------------------------------------------------------------------
// 程序化地表贴图（albedo + 自发光）
// ---------------------------------------------------------------------------

export interface GroundTextures {
  map: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function hexToRgb(hex: string): [number, number, number] {
  const raw = hex.replace('#', '');
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function canvasTexture(canvas: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = anisotropy;
  return texture;
}

/** 在 1024² 画布上按调色板生成可平铺地表：albedo（基色/斑驳/裂纹/碎屑）与 emissive（裂隙发光，可选）。 */
export function groundTextures(anisotropy = 4, palette: GroundPalette = SCORCHED_GROUND): GroundTextures {
  const size = 1024;
  const rand = mulberry32(palette.seed);
  const makeCanvas = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    return [canvas, canvas.getContext('2d')!];
  };
  const offsets = (position: number, radius: number): number[] => {
    const list: number[] = [];
    if (position - radius < 0) list.push(size);
    else if (position + radius > size) list.push(-size);
    return list;
  };

  const [albedo, a] = makeCanvas();
  const [glow, e] = makeCanvas();
  a.fillStyle = palette.base;
  a.fillRect(0, 0, size, size);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, size, size);

  // 1) 大块斑驳（土壤 / 苔藓 / 积雪 / 灰烬团）
  for (let i = 0; i < 190; i++) {
    const x = rand() * size, y = rand() * size, r = 46 + rand() * 190;
    const color = palette.patches[Math.floor(rand() * palette.patches.length)];
    const alpha = 0.06 + rand() * 0.16;
    const xs = [0, ...offsets(x, r)], ys = [0, ...offsets(y, r)];
    for (const ox of xs) for (const oy of ys) {
      const g = a.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, color);
      g.addColorStop(0.55, color);
      g.addColorStop(1, rgba(palette.base, 0));
      a.globalAlpha = alpha;
      a.fillStyle = g;
      a.beginPath(); a.arc(x + ox, y + oy, r, 0, Math.PI * 2); a.fill();
    }
  }
  a.globalAlpha = 1;

  // 2) 踩踏出的浅色 / 深色条纹
  for (let i = 0; i < 70; i++) {
    const x = rand() * size, y = rand() * size;
    const rx = 26 + rand() * 90, ry = 5 + rand() * 16, rot = rand() * Math.PI;
    const alpha = 0.03 + rand() * 0.055;
    const tint = rand() > 0.5 ? palette.streakLight : palette.streakDark;
    for (const ox of [0, ...offsets(x, rx + 8)]) for (const oy of [0, ...offsets(y, rx + 8)]) {
      a.save(); a.translate(x + ox, y + oy); a.rotate(rot);
      a.globalAlpha = alpha; a.fillStyle = tint;
      a.beginPath(); a.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); a.fill(); a.restore();
    }
  }
  a.globalAlpha = 1;

  const strokeSeg = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, style: string, width: number): void => {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, r = Math.hypot(x1 - x0, y1 - y0) / 2 + 2;
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineCap = 'round';
    for (const ox of [0, ...offsets(mx, r)]) for (const oy of [0, ...offsets(my, r)]) {
      ctx.beginPath(); ctx.moveTo(x0 + ox, y0 + oy); ctx.lineTo(x1 + ox, y1 + oy); ctx.stroke();
    }
  };

  // 3) 裂纹：主干 + 分叉；配了 glow 调色板时部分裂缝与分叉会透出余烬 / 冰光
  const glowSpec = palette.glow;
  for (let i = 0; i < palette.cracks; i++) {
    let x = 40 + rand() * (size - 80), y = 40 + rand() * (size - 80);
    let angle = rand() * Math.PI * 2;
    const steps = 7 + Math.floor(rand() * 16);
    const glowCrack = !!glowSpec && rand() < 0.3;
    const width = 1.1 + rand() * 1.9;
    const alpha = 0.32 + rand() * 0.36;
    for (let s = 0; s < steps; s++) {
      const len = 10 + rand() * 26;
      const nx = x + Math.cos(angle) * len, ny = y + Math.sin(angle) * len;
      strokeSeg(a, x, y, nx, ny, rgba(palette.vein, alpha), width);
      if (glowCrack && glowSpec && rand() < 0.42) {
        strokeSeg(e, x, y, nx, ny, rgba(glowSpec.line, (0.26 + rand() * 0.32) * glowSpec.intensity), width * 0.85);
        strokeSeg(a, x, y, nx, ny, rgba(glowSpec.accent, 0.22), width * 0.6);
      }
      if (rand() < 0.16) {
        // 分叉
        const branch = angle + (rand() > 0.5 ? 0.6 : -0.6) + (rand() - 0.5) * 0.5;
        const bx = x + Math.cos(branch) * len * 0.65, by = y + Math.sin(branch) * len * 0.65;
        strokeSeg(a, x, y, bx, by, rgba(palette.vein, alpha * 0.8), width * 0.7);
        if (glowCrack && glowSpec && rand() < 0.55) strokeSeg(e, x, y, bx, by, rgba(glowSpec.hot, 0.32 * glowSpec.intensity), width * 0.55);
      }
      x = nx; y = ny;
      angle += (rand() - 0.5) * 0.95;
    }
  }

  // 4) 碎屑与发光余烬点
  const glintChance = palette.glintChance ?? 0.42;
  for (let i = 0; i < 300; i++) {
    const x = rand() * size, y = rand() * size, r = 1 + rand() * 2.4;
    const hot = !!glowSpec && rand() < glintChance;
    for (const ox of [0, ...offsets(x, r * 3)]) for (const oy of [0, ...offsets(y, r * 3)]) {
      if (hot && glowSpec) {
        const tint = rand() < 0.5 ? glowSpec.line : glowSpec.hot;
        const g = e.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r * 3.2);
        g.addColorStop(0, rgba(tint, (0.5 + rand() * 0.4) * glowSpec.intensity));
        g.addColorStop(1, rgba(tint, 0));
        e.fillStyle = g;
        e.beginPath(); e.arc(x + ox, y + oy, r * 3.2, 0, Math.PI * 2); e.fill();
        a.fillStyle = rgba(glowSpec.accent, 0.35 + rand() * 0.3);
      } else {
        const fleck = rand() < 0.5 ? palette.flecks[0] : palette.flecks[1];
        a.fillStyle = rgba(fleck, 0.18 + rand() * 0.22);
      }
      a.beginPath(); a.arc(x + ox, y + oy, r, 0, Math.PI * 2); a.fill();
    }
  }

  return { map: canvasTexture(albedo, anisotropy), emissive: canvasTexture(glow, anisotropy) };
}

// ---------------------------------------------------------------------------
// 天空穹顶（渐变 + 光晕 + 翻涌烟云 + 星空 + 日/月轮）
// ---------------------------------------------------------------------------

const SKY_VERTEX = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */`
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uGlow;
  uniform vec3 uSunDir;
  uniform vec3 uCloudDark;
  uniform vec3 uCloudLit;
  uniform vec3 uDiscColor;
  uniform float uDiscSharp;
  uniform float uDiscIntensity;
  uniform float uCloudCover;
  uniform float uStars;
  uniform float uGlowStrength;
  uniform float uDrift;
  uniform float uTime;
  varying vec3 vDir;

  float hash(vec2 p) {
    vec3 s = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
    s += dot(s, s.yzx + 33.33);
    return fract((s.x + s.y) * s.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), u = fract(p);
    u = u * u * (3.0 - 2.0 * u);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float amp = 0.5, sum = 0.0;
    for (int i = 0; i < 5; i++) {
      sum += amp * noise(p);
      p = p * 2.03 + vec2(17.1, 9.2);
      amp *= 0.5;
    }
    return sum;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float y = dir.y;
    float sunAz = max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);

    // 1) 垂直渐变：地平线 → 中段 → 天顶
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, y));
    col = mix(col, uZenith, smoothstep(0.16, 0.78, y));

    // 2) 天体方位的地平线光带 + 整条地平线的薄雾辉光
    float band = exp(-max(y, 0.0) * 7.5) * pow(sunAz, 2.2);
    col += uGlow * band * 1.35 * uGlowStrength;
    float haze = exp(-max(y + 0.03, 0.0) * 12.0);
    col = mix(col, mix(uHorizon, uGlow, 0.55 * pow(sunAz, 2.0)), haze * 0.42 * min(uGlowStrength + 0.15, 1.0));

    // 3) 翻涌的云：云层越接近地平线越被照亮
    float cloud = 0.0;
    if (y > 0.004) {
      vec2 cp = dir.xz / (y + 0.17);
      vec2 wind = vec2(uTime * 0.007, uTime * 0.0035) * uDrift;
      float n = fbm(cp * vec2(0.82, 1.25) + wind);
      float detail = fbm(cp * 2.9 - wind * 1.6 + 5.0);
      cloud = smoothstep(uCloudCover, uCloudCover + 0.38, n * 0.74 + detail * 0.38);
      cloud *= smoothstep(0.0, 0.11, y);
      float lit = clamp(pow(sunAz, 1.8) * exp(-y * 2.4) * 1.3 * uGlowStrength + detail * 0.16, 0.0, 0.82);
      vec3 cloudCol = mix(uCloudDark, uCloudLit, lit);
      col = mix(col, cloudCol, cloud * 0.88);
    }

    // 4) 星空（夜景，被云遮住一部分）
    if (uStars > 0.001 && y > 0.015) {
      vec2 sp = dir.xz / (y + 0.34) * 34.0;
      vec2 cell = floor(sp);
      vec2 f = fract(sp) - 0.5;
      float rnd = hash(cell + 3.7);
      vec2 jitter = (vec2(hash(cell + 11.3), hash(cell + 5.9)) - 0.5) * 0.55;
      float star = smoothstep(0.075, 0.01, length(f - jitter)) * step(0.82, rnd);
      float twinkle = 0.62 + 0.38 * sin(uTime * (1.2 + rnd * 2.2) + rnd * 40.0);
      col += vec3(0.78, 0.86, 1.0) * star * twinkle * uStars * smoothstep(0.015, 0.22, y) * (1.0 - cloud * 0.92) * 1.3;
    }

    // 5) 日 / 月光晕与天体圆盘
    float sd = max(dot(dir, normalize(uSunDir)), 0.0);
    col += uGlow * pow(sd, 16.0) * 0.5 * uGlowStrength;
    col += uDiscColor * pow(sd, uDiscSharp) * uDiscIntensity;

    // 6) 地平线以下压暗，与地表 / 雾色衔接
    col = mix(col, uHorizon * 0.42, smoothstep(0.0, -0.1, y));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------------------
// 远山剪影环（按方位角烘焙天体方向的受光）
// ---------------------------------------------------------------------------

function ridgeRing(spec: RidgeSpec, sunAzimuth: number): THREE.BufferGeometry {
  const segments = 180;
  const lattice = 96;
  const samples: number[] = [];
  for (let i = 0; i < lattice; i++) samples.push(hash01(i * 1.37 + spec.seed * 131.7));
  const sample = (u: number): number => {
    const x = ((u % 1) + 1) % 1 * lattice;
    const i = Math.floor(x), f = x - i;
    const s = f * f * (3 - 2 * f);
    return samples[i % lattice] * (1 - s) + samples[(i + 1) % lattice] * s;
  };
  const jag = spec.jagged ?? 1;
  const w1 = 0.56, w2 = 0.30 * jag, w3 = 0.14 * jag;
  const total = w1 + w2 + w3;
  const heights: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = (i % segments) / segments;
    const n = (w1 * sample(u) + w2 * sample(u * 3 + 0.13) + w3 * sample(u * 7 + 0.57)) / total;
    const ridge = Math.pow(Math.max(0, n - 0.2) / 0.8, 1.4);
    heights.push(spec.base + spec.peaks * ridge);
  }
  const dark = new THREE.Color(spec.color);
  const warm = new THREE.Color(spec.color).lerp(new THREE.Color(spec.warm ?? '#9c4d2e'), spec.warmMix ?? 0.5);
  const warmth = spec.warmth ?? 0.7;
  const positions: number[] = [];
  const colors: number[] = [];
  const bottom = -0.9;
  const push = (angle: number, y: number, ratio: number): void => {
    const radius = spec.radius * (1 + 0.045 * Math.sin(angle * 3 + spec.seed));
    positions.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    // ratio: 0 = 山脚（贴近地平线，受光更强），1 = 山脊
    const azimuth = Math.atan2(Math.sin(angle), Math.cos(angle));
    const facing = Math.pow(Math.max(0, Math.cos(azimuth - sunAzimuth)), 2.2);
    const color = dark.clone().lerp(warm, facing * (1 - ratio) * warmth);
    colors.push(color.r, color.g, color.b);
  };
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
    const h0 = heights[i], h1 = heights[i + 1];
    // 两层渐变顶点：山脚贴近地平线色、山脊更暗，形成体积感
    push(a0, bottom, 0.0); push(a1, bottom, 0.0); push(a1, h1, 0.55);
    push(a0, bottom, 0.0); push(a1, h1, 0.55); push(a0, h0, 0.55);
    push(a0, h0, 0.55); push(a1, h1, 0.55); push(a1, h1 * 0.99, 1.0);
    push(a0, h0, 0.55); push(a1, h1 * 0.99, 1.0); push(a0, h0 * 0.99, 1.0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

// ---------------------------------------------------------------------------
// 岩块几何（三向正弦扰动的低模碎石 / 石柱）
// ---------------------------------------------------------------------------

function rockGeometry(seed: number): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const bump = 0.78 + 0.3 * Math.sin(v.x * 2.9 + seed) * Math.sin(v.y * 2.3 + 1.7) * Math.sin(v.z * 3.1 + seed * 0.7);
    v.multiplyScalar(bump);
    v.y *= 0.82;
    position.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * 峰林石柱：多圈收分的低模石笋（底宽顶窄、圈层带半径与角度扰动，非索引三角面自带平整法线），
 * 归一化到底面 y=0、高约 1.06、底半径约 1，供 `buildSpires` 按世界高度 / 底宽缩放。
 */
function spireGeometry(seed: number): THREE.BufferGeometry {
  const sides = 7, rings = 6;
  const noise = (i: number): number => {
    const s = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  const geometry = new THREE.BufferGeometry();
  // 骨架：每圈一个中心（轻微摆动）与收分半径
  const profile: { y: number; radius: number; ox: number; oz: number }[] = [];
  for (let j = 0; j < rings; j++) {
    const t = j / (rings - 1);
    const taper = 1 - 0.74 * Math.pow(t, 1.3);
    const bulge = (0.8 + 0.42 * noise(j * 3.1 + 1)) * (j === 0 ? 1.08 : 1);
    profile.push({
      y: t,
      radius: taper * bulge,
      ox: (noise(j + 9) - 0.5) * 0.34 * t,
      oz: (noise(j + 17) - 0.5) * 0.34 * t,
    });
  }
  const ring: number[][] = profile.map((layer, j) => {
    const row: number[] = [];
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2 + j * 0.42 + (noise(j * sides + i) - 0.5) * 0.5;
      const radius = layer.radius * (0.76 + 0.46 * noise(j * 11 + i * 7 + 3));
      row.push(layer.ox + Math.cos(angle) * radius, layer.y, layer.oz + Math.sin(angle) * radius);
    }
    return row;
  });
  const top = [profile[rings - 1].ox * 1.1, 1.06, profile[rings - 1].oz * 1.1];
  const positions: number[] = [];
  const tri = (a: number[], b: number[], c: number[]): void => { positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); };
  const at = (j: number, i: number): number[] => ring[j].slice((i % sides) * 3, (i % sides) * 3 + 3);
  for (let j = 0; j < rings - 1; j++) {
    for (let i = 0; i < sides; i++) {
      tri(at(j, i), at(j + 1, i), at(j + 1, i + 1));
      tri(at(j, i), at(j + 1, i + 1), at(j, i + 1));
    }
  }
  for (let i = 0; i < sides; i++) tri(at(rings - 1, i), top, at(rings - 1, i + 1));
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

// ---------------------------------------------------------------------------
// 飘散粒子：rise 火星上浮 / fall 飘雪下落 / drift 落叶与浮尘横掠
// ---------------------------------------------------------------------------

const MOTE_VERTEX = /* glsl */`
  uniform float uTime;
  uniform float uSpeed;
  uniform float uSpan;
  uniform float uSize;
  uniform float uScale;
  uniform float uMode;
  uniform vec2 uDir;
  attribute float aScale;
  attribute float aPhase;
  varying float vFade;
  void main() {
    float t = fract(aPhase + uTime * uSpeed * (0.6 + 0.4 * aScale));
    vec3 p = position;
    if (uMode < 0.5) {
      // rise：自地面升腾的火星，带横向摇摆与淡入淡出
      p.y = 0.1 + t * uSpan + sin(t * 6.2831 + aPhase * 40.0) * 0.3;
      p.x += sin(uTime * 0.66 + aPhase * 31.0) * 0.65;
      p.z += cos(uTime * 0.51 + aPhase * 17.0) * 0.65;
      vFade = sin(t * 3.14159) * (0.45 + 0.55 * aScale);
    } else if (uMode < 1.5) {
      // fall：从高处缓缓飘落的雪花
      p.y = 0.1 + (1.0 - t) * uSpan + sin(t * 12.0 + aPhase * 50.0) * 0.16;
      p.x += sin(uTime * 0.9 + aPhase * 39.0) * 0.9 + t * 0.8;
      p.z += cos(uTime * 0.7 + aPhase * 23.0) * 0.9;
      vFade = sin(t * 3.14159) * (0.55 + 0.45 * aScale);
    } else {
      // drift：顺风横掠的落叶 / 经幡碎片 / 浮尘
      float s = t * uSpan;
      p.x += uDir.x * s + sin(t * 5.0 + aPhase * 44.0) * 0.6;
      p.z += uDir.y * s + cos(t * 4.0 + aPhase * 27.0) * 0.6;
      p.y = 0.25 + aScale * 1.4 + aPhase * 1.8 + sin(t * 6.2831 + aPhase * 33.0) * 0.5;
      vFade = sin(t * 3.14159);
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uScale * uSize * (0.5 + aScale) / max(-mv.z, 1.0);
  }
`;

const MOTE_FRAGMENT = /* glsl */`
  uniform vec3 uColor;
  uniform float uBoost;
  uniform float uOpacity;
  varying float vFade;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    float alpha = smoothstep(0.5, 0.04, d);
    gl_FragColor = vec4(uColor * (1.0 + uBoost * vFade), alpha * vFade * uOpacity);
    #include <colorspace_fragment>
  }
`;

/** 用世界平面坐标写入地板 uv，让地表贴图与周边地面按同一密度连续铺开。 */
export function planarGroundUv(floor: THREE.BufferGeometry, period = GROUND_TEXTURE_PERIOD): void {
  const position = floor.getAttribute('position');
  const uv = floor.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / period, position.getZ(i) / period);
  uv.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Backdrop：把天空 / 地表 / 远山 / 石柱 / 岩块 / 地标 / 灯火 / 粒子组装进一个 Group
// ---------------------------------------------------------------------------

export class Backdrop {
  readonly group = new THREE.Group();
  readonly ground: GroundTextures;
  private readonly sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private motes?: { points: THREE.Points; material: THREE.ShaderMaterial };
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(
    readonly spec: BackdropSpec,
    private readonly assets: Assets,
    center: { x: number; z: number },
    footprint: BoardFootprint,
    anisotropy = 4,
  ) {
    this.group.name = 'backdrop';
    this.ground = groundTextures(anisotropy, spec.ground);
    const sunDir = new THREE.Vector3(...spec.sky.sunDir).normalize();
    const sunAzimuth = Math.atan2(sunDir.z, sunDir.x);

    // 1) 天空穹顶
    const skyGeometry = new THREE.SphereGeometry(240, 48, 24);
    const disc = spec.sky.disc ?? 'sun';
    const discColor = disc === 'moon' ? new THREE.Color(0.86, 0.92, 1.0) : new THREE.Color(1.0, 0.8, 0.52);
    const skyMaterial = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT,
      uniforms: {
        uZenith: { value: new THREE.Color(spec.sky.zenith) },
        uMid: { value: new THREE.Color(spec.sky.mid) },
        uHorizon: { value: new THREE.Color(spec.sky.horizon) },
        uGlow: { value: new THREE.Color(spec.sky.glow) },
        uSunDir: { value: sunDir },
        uCloudDark: { value: new THREE.Color(spec.sky.cloudDark) },
        uCloudLit: { value: new THREE.Color(spec.sky.cloudLit) },
        uDiscColor: { value: discColor },
        uDiscSharp: { value: disc === 'moon' ? 900 : 300 },
        uDiscIntensity: { value: disc === 'none' ? 0 : disc === 'moon' ? 1.35 : 1.6 },
        uCloudCover: { value: spec.sky.cloudCover ?? 0.40 },
        uStars: { value: spec.sky.stars ?? 0 },
        uGlowStrength: { value: spec.sky.glowStrength ?? 1 },
        uDrift: { value: spec.sky.drift ?? 1 },
        uTime: { value: 0 },
      },
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    });
    this.sky = new THREE.Mesh(skyGeometry, skyMaterial);
    this.sky.position.set(center.x, 0, center.z);
    this.sky.renderOrder = -100;
    this.sky.frustumCulled = false;
    this.group.add(this.sky);
    this.geometries.push(skyGeometry);
    this.materials.push(skyMaterial);

    // 2) 远山剪影环
    for (const ridge of spec.ridges) {
      const geometry = ridgeRing(ridge, sunAzimuth);
      const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(center.x, 0, center.z);
      mesh.renderOrder = -40;
      this.group.add(mesh);
      this.geometries.push(geometry);
      this.materials.push(material);
    }

    // 3) 地表（棋盘直接坐落其上，边缘在雾里融入天空）
    const radius = 96;
    const groundGeometry = new THREE.CircleGeometry(radius, 72);
    groundGeometry.rotateX(-Math.PI / 2);
    const uv = groundGeometry.getAttribute('uv') as THREE.BufferAttribute;
    const repeat = (radius * 2) / GROUND_TEXTURE_PERIOD;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * repeat, uv.getY(i) * repeat);
    const groundParams: THREE.MeshStandardMaterialParameters = {
      map: this.ground.map, color: new THREE.Color(spec.groundTint), roughness: 0.96, metalness: 0.0,
    };
    if (spec.ground.glow) {
      groundParams.emissive = new THREE.Color(spec.ground.glow.emissive);
      groundParams.emissiveMap = this.ground.emissive;
      groundParams.emissiveIntensity = spec.ground.glow.intensity;
    }
    const groundMaterial = new THREE.MeshStandardMaterial(groundParams);
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.name = 'backdrop:wasteland';
    ground.position.set(center.x, BACKDROP_GROUND_Y, center.z);
    ground.receiveShadow = true;
    this.group.add(ground);
    this.geometries.push(groundGeometry);
    this.materials.push(groundMaterial);

    // 4) 地表散石与远景石柱
    this.buildRocks(center, footprint);
    this.buildSpires(center, footprint);

    // 5) 混元地标（各类主景物件 + 废墟墙）
    this.buildLandmarks(center);

    // 6) 暖光点光源（篝火 / 火盆）
    for (const glowLight of spec.glowLights ?? []) {
      const light = new THREE.PointLight(new THREE.Color(glowLight.color), glowLight.intensity, glowLight.distance, 2);
      const azimuth = glowLight.az * DEG;
      light.position.set(
        center.x + Math.cos(azimuth) * glowLight.radius,
        glowLight.height ?? 1.5,
        center.z + Math.sin(azimuth) * glowLight.radius,
      );
      this.group.add(light);
    }

    // 7) 飘散粒子
    this.buildMotes(center);
  }

  private buildRocks(center: { x: number; z: number }, footprint: BoardFootprint): void {
    const { count, innerRadius, outerRadius, seed } = this.spec.rocks;
    const rand = mulberry32(seed * 7919 + 17);
    const variants = [rockGeometry(1.3), rockGeometry(4.1), rockGeometry(7.7)];
    variants.forEach((g) => this.geometries.push(g));
    const tones = this.spec.rocks.tones ?? ['#3a2a25', '#2f2320', '#44302a'];
    const materials = tones.map((tone) => {
      const material = new THREE.MeshStandardMaterial({ color: new THREE.Color(tone), roughness: 0.94, metalness: 0.02, flatShading: true });
      this.materials.push(material);
      return material;
    });
    for (let i = 0; i < count; i++) {
      const az = rand() * Math.PI * 2;
      // 六成碎石贴近棋盘外沿（初始镜头的可见带），其余散到远处。
      const near = i % 5 < 3;
      let r = near
        ? innerRadius + Math.pow(rand(), 1.6) * 6.5
        : innerRadius + 6 + Math.pow(rand(), 1.1) * (outerRadius - innerRadius - 6);
      let x = Math.cos(az) * r, z = Math.sin(az) * r;
      // 与棋盘保持净空（至少 2.0 个世界单位）
      let guard = 0;
      while (distanceOutsideRect(x, z, footprint) < 2.0 && guard++ < 14) {
        r += 1.5;
        x = Math.cos(az) * r; z = Math.sin(az) * r;
      }
      const scale = near ? 0.22 + Math.pow(rand(), 1.6) * 0.55 : 0.5 + Math.pow(rand(), 1.6) * 1.35;
      const mesh = new THREE.Mesh(variants[Math.floor(rand() * variants.length)], materials[Math.floor(rand() * materials.length)]);
      mesh.position.set(center.x + x, BACKDROP_GROUND_Y - scale * 0.34, center.z + z);
      mesh.scale.set(scale * (0.8 + rand() * 0.5), scale * (0.62 + rand() * 0.5), scale * (0.8 + rand() * 0.5));
      mesh.rotation.set((rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.3);
      mesh.castShadow = r < 28;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private buildSpires(center: { x: number; z: number }, footprint: BoardFootprint): void {
    const spec = this.spec.spires;
    if (!spec) return;
    const rand = mulberry32(spec.seed * 265443 + 11);
    const variants = [spireGeometry(2.1), spireGeometry(5.3), spireGeometry(8.9)];
    variants.forEach((g) => this.geometries.push(g));
    const materials = spec.tones.map((tone) => {
      const material = new THREE.MeshStandardMaterial({ color: new THREE.Color(tone), roughness: 0.95, metalness: 0.02, flatShading: true });
      this.materials.push(material);
      return material;
    });
    const minWidth = spec.minWidth ?? 0.10, maxWidth = spec.maxWidth ?? 0.20;
    for (let i = 0; i < spec.count; i++) {
      let az = (i / spec.count) * Math.PI * 2 + (rand() - 0.5) * 0.55 + spec.seed * 0.7;
      // 初始镜头正前方（近侧 45°~135°）不放高石柱：避免拉远 / 压低时巨柱横在画面前景挡住棋盘。
      const deg = ((az * 180 / Math.PI) % 360 + 360) % 360;
      if (deg > 45 && deg < 135) az += Math.PI;
      let r = spec.innerRadius + rand() * (spec.outerRadius - spec.innerRadius);
      let x = Math.cos(az) * r, z = Math.sin(az) * r;
      let guard = 0;
      while (distanceOutsideRect(x, z, footprint) < 2.6 && guard++ < 12) {
        r += 1.6;
        x = Math.cos(az) * r; z = Math.sin(az) * r;
      }
      const height = spec.minHeight + Math.pow(rand(), 1.3) * (spec.maxHeight - spec.minHeight);
      const width = height * (minWidth + rand() * (maxWidth - minWidth));
      const mesh = new THREE.Mesh(variants[Math.floor(rand() * variants.length)], materials[Math.floor(rand() * materials.length)]);
      // 石柱：spireGeometry 底半径 ≈ 1、高 ≈ 1.06；按世界高度 / 底部宽度缩放，底部略埋入地表。
      mesh.scale.set(width, height / 1.06, width * (0.85 + rand() * 0.3));
      mesh.position.set(center.x + x, BACKDROP_GROUND_Y - height * 0.04, center.z + z);
      mesh.rotation.set((rand() - 0.5) * 0.08, rand() * Math.PI * 2, (rand() - 0.5) * 0.08);
      mesh.castShadow = r < 34;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private buildLandmarks(center: { x: number; z: number }): void {
    const resolved = resolvePlacements(this.spec, center);
    for (const placement of resolved) {
      let geometry: THREE.BufferGeometry;
      let material: THREE.Material;
      if (placement.kind === 'wall') {
        if (!this.assets.hasProp('wall')) continue;
        const asset = this.assets.prop('wall');
        geometry = asset.geometry;
        // 废墟墙比棋盘上的石墙更暗 / 更旧（冰封关偏冷蓝）：克隆一份材质做染色，避免影响棋盘道具。
        const clone = (asset.material as THREE.MeshStandardMaterial).clone();
        clone.color = clone.color.clone().multiply(new THREE.Color(this.spec.wallTint ?? '#b9a79c'));
        this.materials.push(clone);
        material = clone;
      } else {
        if (!this.assets.hasScenery(placement.kind)) continue;
        const asset = this.assets.sceneryAsset(placement.kind);
        geometry = asset.geometry;
        material = asset.material;
      }
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(placement.x, placement.y, placement.z);
      mesh.scale.setScalar(placement.height);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(placement.tilt, placement.yaw, placement.tilt * 0.4);
      mesh.castShadow = placement.shadow;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private buildMotes(center: { x: number; z: number }): void {
    const spec = this.spec.motes;
    const rand = mulberry32(spec.seed * 104729 + 7);
    const positions = new Float32Array(spec.count * 3);
    const scales = new Float32Array(spec.count);
    const phases = new Float32Array(spec.count);
    for (let i = 0; i < spec.count; i++) {
      const az = rand() * Math.PI * 2;
      const r = spec.innerRadius + Math.pow(rand(), 0.8) * (spec.outerRadius - spec.innerRadius);
      positions[i * 3] = center.x + Math.cos(az) * r;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = center.z + Math.sin(az) * r;
      scales[i] = rand();
      phases[i] = rand();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    const additive = spec.additive ?? spec.mode === 'rise';
    const dirAngle = (spec.direction ?? 20) * DEG;
    const material = new THREE.ShaderMaterial({
      vertexShader: MOTE_VERTEX, fragmentShader: MOTE_FRAGMENT,
      uniforms: {
        uTime: { value: 0 }, uSpeed: { value: spec.speed }, uSpan: { value: spec.span },
        uSize: { value: spec.size ?? 1 }, uScale: { value: 320 }, uMode: { value: spec.mode === 'rise' ? 0 : spec.mode === 'fall' ? 1 : 2 },
        uDir: { value: new THREE.Vector2(Math.cos(dirAngle), Math.sin(dirAngle)) },
        uColor: { value: new THREE.Color(spec.color) },
        uBoost: { value: additive ? 1.8 : 0 },
        uOpacity: { value: spec.opacity ?? 0.85 },
      },
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 5;
    this.group.add(points);
    this.motes = { points, material };
    this.geometries.push(geometry);
    this.materials.push(material);
  }

  /** 每帧推进：烟云缓慢流动、粒子飘动。 */
  update(timeMs: number, reducedMotion: boolean): void {
    const seconds = reducedMotion ? 0 : timeMs / 1000;
    this.sky.material.uniforms.uTime.value = seconds;
    if (this.motes) this.motes.material.uniforms.uTime.value = seconds;
  }

  /** 画布高度变化时同步粒子的点尺寸基准（像素）。 */
  resize(canvasHeight: number): void {
    if (this.motes) this.motes.material.uniforms.uScale.value = canvasHeight * 0.22;
  }

  dispose(): void {
    this.sky.material.dispose();
    this.motes?.material.dispose();
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.ground.map.dispose();
    this.ground.emissive.dispose();
    this.group.clear();
  }
}
