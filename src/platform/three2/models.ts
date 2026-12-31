import type { RigProfile } from './Rig';
import type { MotionStyle } from './Animator';

/**
 * 3D 模型清单：所有网格由混元 3D 生成（T-pose 角色 / 独立武器 / 分离服装 / 低面数道具），
 * 经过 `design/three-v2/optimize.py` 压缩贴图后随包发布。
 * 这里的数值都是「相对身高」的绑定与挂载参数（骨骼绑定在运行时由 Rig.ts 自动完成）。
 */

export type RoleId = 'swordsman' | 'ice_mage' | 'fire_mage' | 'wind_mage' | 'lancer' | 'enemy_soldier' | 'enemy_heavy' | 'enemy_archer'
  | 'enemy_general';
export type WeaponId = 'sword_hero' | 'staff_fire' | 'staff_wind' | 'staff_ice' | 'spear_lancer' | 'sword_enemy' | 'mace_heavy' | 'bow_archer' | 'glaive_general';
export type GearId = 'cape_lancer' | 'cape_fire' | 'ice_wings' | 'shield_heavy' | 'quiver_archer' | 'shield_soldier' | 'wind_ribbons' | 'sash_swordsman'
  | 'cape_general';
export type PropId = 'crate' | 'wall' | 'trap' | 'pyre' | 'boulder' | 'wallSeg' | 'statue';
export type ObstaclePropId = 'crate' | 'boulder' | 'statue';
export type SceneryId = 'stele' | 'banner' | 'prayer_pole' | 'brazier' | 'gate_tower' | 'ice_obelisk' | 'war_tent'
  | 'spike_barricade' | 'castle_gate' | 'pavilion' | 'throne' | 'lantern_post' | 'shrine' | 'bridge_arch' | 'war_drum'
  | 'dead_tree' | 'frost_guardian' | 'mountain_pine' | 'watchtower' | 'pine_snow' | 'beacon' | 'paifang'
  | 'dragon_pillar' | 'catapult' | 'weapon_rack' | 'bronze_ding' | 'ice_crystal' | 'crimson_spire' | 'stone_lantern';
export type GearSlot = 'chest' | 'back' | 'handL' | 'foreArmL';

export type WeaponKind = 'blade' | 'staff' | 'spear' | 'mace' | 'bow';

export interface WeaponSpec {
  /** 有 url 时加载混元武器 GLB；没有时由 Forge.ts 程序化生成（同挂载契约）。 */
  url?: string;
  hand: 'R' | 'L';
  /** 武器类型：决定招式中的瞄准轨迹（剑横扫 / 杖前指 / 枪突刺 / 锤重砸 / 弓竖握）。 */
  kind: WeaponKind;
  /** 武器长度（相对角色身高 1.0）。 */
  length: number;
  /** 握点在武器长度上的位置（0 = 底端，1 = 顶端）。 */
  grip: number;
  /** 在手掌锚点上的旋转（T-pose 手掌局部空间，弧度）与偏移。 */
  rot: [number, number, number];
  /** 瞄准轨下绕武器自身纵轴（+Y）的滚转（弧度）：弓把弓腹（模板 +X）转到朝向正前方（+Z）。 */
  aimRoll?: number;
  pos?: [number, number, number];
  /** 两次握持的附加偏转（长柄/重武器可让杆身略向前倾）。 */
  tiltX?: number;
}

export interface GearSpec {
  url?: string;
  slot: GearSlot;
  /** 挂件在绑定槽位局部空间里的位置 / 旋转 / 缩放（归一化身高单位）。 */
  pos: [number, number, number];
  rot: [number, number, number];
  scale: number;
  /** 可摆动服装（披风/冰翼）的独立骨骼链：节数与长度（归一化单位）。 */
  chain?: { segments: number; length: number; axis?: 'x' | 'y' };
  /** 挂件自身归一化方式：挂件高度归一到 1、水平居中、顶端在 y=0（cap 类）或底端在 y=0。 */
  anchor: 'top' | 'center' | 'bottom';
  sway?: { amplitude: number; speed: number; phase?: number };
  /** 披风/翅膀在静止时的自然下垂角。 */
  rest?: [number, number, number];
}

export interface BodySpec {
  url: string;
  /** 归一化身高（1.0 = 体高）在战场上的世界高度。 */
  height: number;
  /** GLB 正面的朝向修正（弧度），如果生成模型默认面向 -Z 则填 Math.PI。 */
  yaw?: number;
  weapon?: WeaponId;
  gear?: GearId[];
  profile: RigProfile;
  style: MotionStyle;
  /** 名牌在角色头顶的高度（世界单位）。 */
  labelY: number;
  ringRadius?: number;
  /** 兜底标记：true 表示由已生成的混元身体重上色 / 改体型派生（额度不足时的退路）。当前 8 职均为混元原生，不置位。 */
  variant?: boolean;
}

export interface PropSpec {
  url: string;
  /** 归一化到棋盘格宽（CELL = 1.65）时的目标宽度（格数）。 */
  width: number;
  yaw?: number;
  /** 竖直方向的比例上限（保持模型原始纵横比，只按宽度缩放）。 */
  maxHeight?: number;
  lift?: number;
}

/** 3D 背景地标：摆在棋盘外的焦土 / 废墟上的混元 PBR 模型（高度归一到 1，运行时按 height 缩放）。 */
export interface ScenerySpec {
  url: string;
  /** 战场世界单位下的目标高度（角色身高约 1.9）。 */
  height: number;
  yaw?: number;
}

// 字面量 new URL：Vite 构建时把 GLB 作为静态资源指纹输出（模板字符串不会被分析）。
const MODELS = {
  body_swordsman: new URL('./models/body_swordsman.glb', import.meta.url).href,
  body_ice_mage: new URL('./models/body_ice_mage.glb', import.meta.url).href,
  body_fire_mage: new URL('./models/body_fire_mage.glb', import.meta.url).href,
  body_wind_mage: new URL('./models/body_wind_mage.glb', import.meta.url).href,
  body_lancer: new URL('./models/body_lancer.glb', import.meta.url).href,
  body_enemy_soldier: new URL('./models/body_enemy_soldier.glb', import.meta.url).href,
  body_enemy_heavy: new URL('./models/body_enemy_heavy.glb', import.meta.url).href,
  body_enemy_archer: new URL('./models/body_enemy_archer.glb', import.meta.url).href,
  body_enemy_general: new URL('./models/body_enemy_general.glb', import.meta.url).href,
  weapon_sword_hero: new URL('./models/weapon_sword_hero.glb', import.meta.url).href,
  weapon_staff_fire: new URL('./models/weapon_staff_fire.glb', import.meta.url).href,
  weapon_staff_wind: new URL('./models/weapon_staff_wind.glb', import.meta.url).href,
  weapon_staff_ice: new URL('./models/weapon_staff_ice.glb', import.meta.url).href,
  weapon_spear_lancer: new URL('./models/weapon_spear_lancer.glb', import.meta.url).href,
  weapon_mace_heavy: new URL('./models/weapon_mace_heavy.glb', import.meta.url).href,
  weapon_bow_archer: new URL('./models/weapon_bow_archer.glb', import.meta.url).href,
  weapon_glaive_general: new URL('./models/weapon_glaive_general.glb', import.meta.url).href,
  weapon_sword_enemy: new URL('./models/weapon_sword_enemy.glb', import.meta.url).href,
  gear_cape_lancer: new URL('./models/gear_cape_lancer.glb', import.meta.url).href,
  gear_cape_fire: new URL('./models/gear_cape_fire.glb', import.meta.url).href,
  gear_shield_heavy: new URL('./models/gear_shield_heavy.glb', import.meta.url).href,
  gear_ice_wings: new URL('./models/gear_ice_wings.glb', import.meta.url).href,
  gear_quiver_archer: new URL('./models/gear_quiver_archer.glb', import.meta.url).href,
  gear_shield_soldier: new URL('./models/gear_shield_soldier.glb', import.meta.url).href,
  gear_wind_ribbons: new URL('./models/gear_wind_ribbons.glb', import.meta.url).href,
  gear_sash_swordsman: new URL('./models/gear_sash_swordsman.glb', import.meta.url).href,
  gear_cape_general: new URL('./models/gear_cape_general.glb', import.meta.url).href,
  prop_crate: new URL('./models/prop_crate.glb', import.meta.url).href,
  prop_wall: new URL('./models/prop_wall.glb', import.meta.url).href,
  prop_trap: new URL('./models/prop_trap.glb', import.meta.url).href,
  prop_pyre: new URL('./models/prop_pyre.glb', import.meta.url).href,
  prop_boulder: new URL('./models/prop_boulder.glb', import.meta.url).href,
  prop_wall_segment: new URL('./models/prop_wall_segment.glb', import.meta.url).href,
  prop_statue: new URL('./models/prop_statue.glb', import.meta.url).href,
  scenery_stele: new URL('./models/scenery_stele.glb', import.meta.url).href,
  scenery_banner: new URL('./models/scenery_banner.glb', import.meta.url).href,
  scenery_prayer_pole: new URL('./models/scenery_prayer_pole.glb', import.meta.url).href,
  scenery_brazier: new URL('./models/scenery_brazier.glb', import.meta.url).href,
  scenery_gate_tower: new URL('./models/scenery_gate_tower.glb', import.meta.url).href,
  scenery_ice_obelisk: new URL('./models/scenery_ice_obelisk.glb', import.meta.url).href,
  scenery_war_tent: new URL('./models/scenery_war_tent.glb', import.meta.url).href,
  scenery_spike_barricade: new URL('./models/scenery_spike_barricade.glb', import.meta.url).href,
  scenery_castle_gate: new URL('./models/scenery_castle_gate.glb', import.meta.url).href,
  scenery_pavilion: new URL('./models/scenery_pavilion.glb', import.meta.url).href,
  scenery_throne: new URL('./models/scenery_throne.glb', import.meta.url).href,
  scenery_lantern_post: new URL('./models/scenery_lantern_post.glb', import.meta.url).href,
  scenery_shrine: new URL('./models/scenery_shrine.glb', import.meta.url).href,
  scenery_bridge_arch: new URL('./models/scenery_bridge_arch.glb', import.meta.url).href,
  scenery_war_drum: new URL('./models/scenery_war_drum.glb', import.meta.url).href,
  scenery_dead_tree: new URL('./models/scenery_dead_tree.glb', import.meta.url).href,
  scenery_frost_guardian: new URL('./models/scenery_frost_guardian.glb', import.meta.url).href,
  scenery_mountain_pine: new URL('./models/scenery_mountain_pine.glb', import.meta.url).href,
  scenery_watchtower: new URL('./models/scenery_watchtower.glb', import.meta.url).href,
  scenery_pine_snow: new URL('./models/scenery_pine_snow.glb', import.meta.url).href,
  scenery_beacon: new URL('./models/scenery_beacon.glb', import.meta.url).href,
  scenery_paifang: new URL('./models/scenery_paifang.glb', import.meta.url).href,
  scenery_dragon_pillar: new URL('./models/scenery_dragon_pillar.glb', import.meta.url).href,
  scenery_catapult: new URL('./models/scenery_catapult.glb', import.meta.url).href,
  scenery_weapon_rack: new URL('./models/scenery_weapon_rack.glb', import.meta.url).href,
  scenery_bronze_ding: new URL('./models/scenery_bronze_ding.glb', import.meta.url).href,
  scenery_ice_crystal: new URL('./models/scenery_ice_crystal.glb', import.meta.url).href,
  scenery_crimson_spire: new URL('./models/scenery_crimson_spire.glb', import.meta.url).href,
  scenery_stone_lantern: new URL('./models/scenery_stone_lantern.glb', import.meta.url).href,
} as const;
type ModelName = keyof typeof MODELS;
const model = (name: ModelName): string => MODELS[name];

const CHIBI = { chestGap: 0.055, waistGap: 0.105, hipGap: 0.175, neckGap: 0.064, headGap: 0.03, kneeY: 0.17, ankleY: 0.052, shoulderX: 0.108, hipX: 0.055, armBandUp: 0.056, armBandDown: 0.078 };
const SLENDER = { chestGap: 0.054, waistGap: 0.104, hipGap: 0.176, neckGap: 0.066, headGap: 0.031, kneeY: 0.172, ankleY: 0.052, shoulderX: 0.104, hipX: 0.052, armBandUp: 0.052, armBandDown: 0.074 };
const BULKY = { chestGap: 0.058, waistGap: 0.104, hipGap: 0.166, neckGap: 0.056, headGap: 0.028, kneeY: 0.162, ankleY: 0.052, shoulderX: 0.136, hipX: 0.07, armBandUp: 0.06, armBandDown: 0.082 };

export const BODIES: Record<RoleId, BodySpec> = {
  swordsman: {
    url: model('body_swordsman'), height: 1.95, weapon: 'sword_hero', gear: ['sash_swordsman'],
    profile: SLENDER, style: { heavy: false, mage: false, pole: false, ranged: false }, labelY: 2.42,
  },
  ice_mage: {
    url: model('body_ice_mage'), height: 1.84, weapon: 'staff_ice', gear: ['ice_wings'],
    profile: SLENDER, style: { heavy: false, mage: true, pole: true, ranged: false }, labelY: 2.34,
  },
  fire_mage: {
    url: model('body_fire_mage'), height: 1.9, weapon: 'staff_fire', gear: ['cape_fire'],
    profile: CHIBI, style: { heavy: false, mage: true, pole: true, ranged: false }, labelY: 2.38,
  },
  wind_mage: {
    url: model('body_wind_mage'), height: 1.9, weapon: 'staff_wind', gear: ['wind_ribbons'],
    profile: CHIBI, style: { heavy: false, mage: true, pole: true, ranged: false }, labelY: 2.38,
  },
  lancer: {
    url: model('body_lancer'), height: 1.98, weapon: 'spear_lancer', gear: ['cape_lancer'],
    profile: CHIBI, style: { heavy: false, mage: false, pole: true, ranged: false }, labelY: 2.46,
  },
  enemy_soldier: {
    url: model('body_enemy_soldier'), height: 1.82, weapon: 'sword_enemy', gear: ['shield_soldier'],
    profile: CHIBI, style: { heavy: false, mage: false, pole: false, ranged: false }, labelY: 2.3,
  },
  enemy_heavy: {
    url: model('body_enemy_heavy'), height: 2.14, weapon: 'mace_heavy', gear: ['shield_heavy'],
    profile: BULKY, style: { heavy: true, mage: false, pole: false, ranged: false }, labelY: 2.62, ringRadius: 0.64,
  },
  enemy_archer: {
    url: model('body_enemy_archer'), height: 1.84, weapon: 'bow_archer', gear: ['quiver_archer'],
    profile: CHIBI, style: { heavy: false, mage: false, pole: false, ranged: true }, labelY: 2.32,
  },
  /** 第 10 关「决战统帅」的专属 Boss 造型：黑金盘龙甲 + 方天画戟 + 统帅披风（数值仍是重甲兵）。 */
  enemy_general: {
    url: model('body_enemy_general'), height: 2.5, weapon: 'glaive_general', gear: ['cape_general'],
    profile: BULKY, style: { heavy: true, mage: false, pole: true, ranged: false }, labelY: 3.04, ringRadius: 0.72,
  },
};

/** 武器挂载参数：rot 以 T-pose 手掌局部空间为准（右臂垂下时 z≈+1.08 抵消手臂下摆）。 */
export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  sword_hero: { url: model('weapon_sword_hero'), hand: 'R', kind: 'blade', length: 0.76, grip: 0.135, rot: [-0.30, 0, -1.0] },
  staff_ice: { url: model('weapon_staff_ice'), hand: 'R', kind: 'staff', length: 1.0, grip: 0.27, rot: [-0.08, 0, -1.02] },
  staff_fire: { url: model('weapon_staff_fire'), hand: 'R', kind: 'staff', length: 1.0, grip: 0.3, rot: [-0.08, 0, -1.02] },
  staff_wind: { url: model('weapon_staff_wind'), hand: 'R', kind: 'staff', length: 0.99, grip: 0.3, rot: [-0.08, 0, -1.02] },
  spear_lancer: { url: model('weapon_spear_lancer'), hand: 'R', kind: 'spear', length: 1.24, grip: 0.36, rot: [-0.12, 0, -1.02] },
  sword_enemy: { url: model('weapon_sword_enemy'), hand: 'R', kind: 'blade', length: 0.72, grip: 0.14, rot: [-0.3, 0, -1.0] },
  mace_heavy: { url: model('weapon_mace_heavy'), hand: 'R', kind: 'mace', length: 0.96, grip: 0.22, rot: [-0.24, 0, -1.0] },
  bow_archer: { url: model('weapon_bow_archer'), hand: 'L', kind: 'bow', length: 0.68, grip: 0.5, rot: [-1.55, 0, 0], aimRoll: -Math.PI / 2 },
  glaive_general: { url: model('weapon_glaive_general'), hand: 'R', kind: 'spear', length: 1.34, grip: 0.36, rot: [-0.12, 0, -1.02] },
};

/** 服装 / 配饰：从身体分离出来的独立网格，按槽位绑到不同骨骼或自己的摆骨链上。 */
export const GEARS: Record<GearId, GearSpec> = {
  cape_lancer: {
    url: model('gear_cape_lancer'),
    slot: 'chest', anchor: 'top',
    pos: [0, 0.03, -0.09], rot: [0, 0, 0], scale: 0.6,
    chain: { segments: 3, length: 1 }, sway: { amplitude: 0.16, speed: 1.35 }, rest: [-0.12, 0, 0],
  },
  cape_fire: {
    url: model('gear_cape_fire'),
    slot: 'chest', anchor: 'top',
    pos: [0, 0.1, -0.03], rot: [0, 0, 0], scale: 0.56,
    chain: { segments: 3, length: 1 }, sway: { amplitude: 0.14, speed: 1.5, phase: 1.3 }, rest: [-0.05, 0, 0],
  },
  ice_wings: {
    url: model('gear_ice_wings'),
    slot: 'back', anchor: 'center',
    pos: [0, 0.04, -0.1], rot: [0, 0, 0], scale: 0.72,
    chain: { segments: 2, length: 1, axis: 'x' }, sway: { amplitude: 0.06, speed: 1.1, phase: .6 },
  },
  shield_heavy: {
    url: model('gear_shield_heavy'),
    slot: 'foreArmL', anchor: 'center',
    pos: [0.05, 0.02, 0.07], rot: [0.06, 0.32, 1.02], scale: 0.62,
  },
  quiver_archer: {
    url: model('gear_quiver_archer'),
    slot: 'back', anchor: 'center',
    pos: [-0.06, 0.02, -0.1], rot: [0.18, 0, -0.42], scale: 0.44,
  },
  shield_soldier: {
    url: model('gear_shield_soldier'),
    slot: 'foreArmL', anchor: 'center',
    pos: [0.05, 0.02, 0.07], rot: [0.06, 0.32, 1.02], scale: 0.44,
  },
  wind_ribbons: {
    url: model('gear_wind_ribbons'),
    slot: 'chest', anchor: 'top',
    pos: [0, 0.03, -0.09], rot: [0, 0, 0], scale: 0.66,
    chain: { segments: 3, length: 1 }, sway: { amplitude: 0.22, speed: 1.9 }, rest: [-0.16, 0, 0],
  },
  sash_swordsman: {
    url: model('gear_sash_swordsman'),
    slot: 'chest', anchor: 'top',
    pos: [0, 0.03, -0.09], rot: [0, 0, 0], scale: 0.62,
    chain: { segments: 3, length: 1 }, sway: { amplitude: 0.16, speed: 1.4, phase: 0.7 }, rest: [-0.12, 0, 0],
  },
  cape_general: {
    url: model('gear_cape_general'),
    slot: 'chest', anchor: 'top',
    pos: [0, 0.03, -0.2], rot: [0, 0, 0], scale: 0.84,
    chain: { segments: 3, length: 1 }, sway: { amplitude: 0.17, speed: 1.25, phase: 0.4 }, rest: [-0.2, 0, 0],
  },
};

/** 低面数棋盘道具（混元 LowPoly / PBR 生成）。 */
export const PROPS: Record<PropId, PropSpec> = {
  crate: { url: model('prop_crate'), width: 0.8, yaw: 0 },
  wall: { url: model('prop_wall'), width: 0.93, yaw: 0 },
  /** 陷阱格：平铺地面的铁刺符文陷阱（运行时另叠紫色符文光环与呼吸灯）。 */
  trap: { url: model('prop_trap'), width: 0.82, yaw: 0 },
  /** 火焰格：焦黑木柴与余烬底座，垫在火焰面片与火星之下。 */
  pyre: { url: model('prop_pyre'), width: 0.78, yaw: 0 },
  /** 障碍物变体：开裂的风化巨石，与木箱按格子坐标确定性混用。 */
  boulder: { url: model('prop_boulder'), width: 0.9, yaw: 0 },
  /** 棋盘城墙段（第 6/8 关 `#` 墙体）：与格同宽的模块化垛口墙，相邻格沿墙面走向自动对齐。 */
  wallSeg: { url: model('prop_wall_segment'), width: 1.02, yaw: 0 },
  /** 障碍物变体：风化残破的石狮像（破阵庭院 / 城关 / 内城 / 决战王座这类石构废墟关）。 */
  statue: { url: model('prop_statue'), width: 0.86, yaw: 0 },
};

/**
 * 障碍物外观：按关卡内的行优先序号交替，保证同一关有两种障碍。
 * 普通关（营帐 / 山野）＝ 木箱 / 巨石；`ruined` 的破阵庭院与城关石构关 ＝ 石狮 / 巨石。
 */
export function obstaclePropAt(index: number, ruined = false): ObstaclePropId {
  if (ruined) return index % 2 === 0 ? 'statue' : 'boulder';
  return index % 2 === 1 ? 'boulder' : 'crate';
}

/** 3D 背景地标（混元 PBR 生成）：各关 3D 背景舞台上的主景物件（高度为世界单位，角色约 1.9）。 */
export const SCENERY: Record<SceneryId, ScenerySpec> = {
  stele: { url: model('scenery_stele'), height: 3.4, yaw: 0 },
  banner: { url: model('scenery_banner'), height: 4.3, yaw: 0 },
  prayer_pole: { url: model('scenery_prayer_pole'), height: 5.2, yaw: 0 },
  brazier: { url: model('scenery_brazier'), height: 2.3, yaw: 0 },
  gate_tower: { url: model('scenery_gate_tower'), height: 6.4, yaw: 0 },
  ice_obelisk: { url: model('scenery_ice_obelisk'), height: 3.6, yaw: 0 },
  war_tent: { url: model('scenery_war_tent'), height: 4.0, yaw: 0 },
  spike_barricade: { url: model('scenery_spike_barricade'), height: 2.6, yaw: 0 },
  castle_gate: { url: model('scenery_castle_gate'), height: 7.2, yaw: 0 },
  pavilion: { url: model('scenery_pavilion'), height: 7.0, yaw: 0 },
  throne: { url: model('scenery_throne'), height: 4.6, yaw: 0 },
  lantern_post: { url: model('scenery_lantern_post'), height: 4.4, yaw: 0 },
  shrine: { url: model('scenery_shrine'), height: 5.0, yaw: 0 },
  bridge_arch: { url: model('scenery_bridge_arch'), height: 5.0, yaw: 0 },
  war_drum: { url: model('scenery_war_drum'), height: 4.0, yaw: 0 },
  dead_tree: { url: model('scenery_dead_tree'), height: 4.2, yaw: 0 },
  frost_guardian: { url: model('scenery_frost_guardian'), height: 5.0, yaw: 0 },
  mountain_pine: { url: model('scenery_mountain_pine'), height: 4.6, yaw: 0 },
  watchtower: { url: model('scenery_watchtower'), height: 6.0, yaw: 0 },
  pine_snow: { url: model('scenery_pine_snow'), height: 5.2, yaw: 0 },
  beacon: { url: model('scenery_beacon'), height: 5.0, yaw: 0 },
  paifang: { url: model('scenery_paifang'), height: 5.4, yaw: 0 },
  dragon_pillar: { url: model('scenery_dragon_pillar'), height: 5.0, yaw: 0 },
  catapult: { url: model('scenery_catapult'), height: 4.0, yaw: 0 },
  weapon_rack: { url: model('scenery_weapon_rack'), height: 2.6, yaw: 0 },
  bronze_ding: { url: model('scenery_bronze_ding'), height: 3.0, yaw: 0 },
  ice_crystal: { url: model('scenery_ice_crystal'), height: 3.6, yaw: 0 },
  crimson_spire: { url: model('scenery_crimson_spire'), height: 5.5, yaw: 0 },
  stone_lantern: { url: model('scenery_stone_lantern'), height: 3.4, yaw: 0 },
};

/** 选角用的最小单位信息（只读坐标与身份，不依赖核心层类型）。 */
export interface CommanderCandidate {
  instanceId: string;
  defId: string;
  faction: string;
  pos: { x: number; y: number };
}

/**
 * 第 10 关「决战统帅」的统帅：敌方重甲兵里离敌方重心最近的一位（确定性，纯视觉换装）。
 * 其余关卡不设统帅。只影响 three2 渲染层的造型与名牌，不改动单位数值 / AI / 数据表。
 */
export function commanderIdAt(levelId: string, units: readonly CommanderCandidate[]): string | undefined {
  if (levelId !== 'level_010') return undefined;
  const foes = units.filter((u) => u.faction === 'enemy');
  const heavies = foes.filter((u) => u.defId === 'enemy_heavy');
  if (!heavies.length) return undefined;
  const cx = foes.reduce((sum, u) => sum + u.pos.x, 0) / foes.length;
  const cy = foes.reduce((sum, u) => sum + u.pos.y, 0) / foes.length;
  let best = heavies[0], bestDist = Infinity;
  for (const heavy of heavies) {
    const dist = (heavy.pos.x - cx) ** 2 + (heavy.pos.y - cy) ** 2;
    if (dist < bestDist) { bestDist = dist; best = heavy; }
  }
  return best.instanceId;
}
