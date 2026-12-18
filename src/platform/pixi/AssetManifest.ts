import { unitPortraitUrls, skillIconUrls, uiIconUrls } from "../shared/HudAssets";
export { unitPortraitUrls, skillIconUrls, uiIconUrls, portraitUrlFor, itemIconUrlFor } from "../shared/HudAssets";

export const unitSpriteUrls = {
  wind_mage: new URL("./assets/characters/wind_mage.png", import.meta.url).href,
  fire_mage: new URL("./assets/characters/fire_mage.png", import.meta.url).href,
  lancer: new URL("./assets/characters/lancer.png", import.meta.url).href,
  swordsman: new URL("./assets/characters/swordsman.png", import.meta.url).href,
  ice_mage: new URL("./assets/characters/ice_mage.png", import.meta.url).href,
  enemy_soldier: new URL("./assets/characters/enemy_soldier.png", import.meta.url).href,
  enemy_archer: new URL("./assets/characters/enemy_archer.png", import.meta.url).href,
  enemy_heavy: new URL("./assets/characters/enemy_heavy.png", import.meta.url).href,
} as const;

export const terrainTextureUrls = {
  ground: new URL("./assets/terrain/ground.png", import.meta.url).href,
  wall: new URL("./assets/terrain/wall.png", import.meta.url).href,
  obstacle: new URL("./assets/terrain/obstacle.png", import.meta.url).href,
  fire: new URL("./assets/terrain/fire.png", import.meta.url).href,
  trap: new URL("./assets/terrain/trap.png", import.meta.url).href,
} as const;

export const generatedEffectSheetUrls = {
  fire_burst: new URL("./assets/effects/generated/fire_burst_sheet.webp", import.meta.url).href,
  wind_cyclone: new URL("./assets/effects/generated/wind_cyclone_sheet.webp", import.meta.url).href,
  ice_burst: new URL("./assets/effects/generated/ice_burst_sheet.webp", import.meta.url).href,
  slash_arc: new URL("./assets/effects/generated/slash_arc_sheet.webp", import.meta.url).href,
  push_wave: new URL("./assets/effects/generated/push_wave_sheet.webp", import.meta.url).href,
  swap_portal: new URL("./assets/effects/generated/swap_portal_sheet.webp", import.meta.url).href,
  projectile_bolt: new URL("./assets/effects/generated/projectile_bolt_sheet.webp", import.meta.url).href,
} as const;

export const battleBackgroundUrls = {
  default: new URL("./assets/backgrounds/dungeon-battlefield.webp", import.meta.url).href,
  level_001: new URL("./assets/backgrounds/levels/level_001-scorched-frontier.webp", import.meta.url).href,
  level_002: new URL("./assets/backgrounds/levels/level_002-wind-shrine.webp", import.meta.url).href,
  level_003: new URL("./assets/backgrounds/levels/level_003-long-bridge.webp", import.meta.url).href,
  level_004: new URL("./assets/backgrounds/levels/level_004-ruined-courtyard.webp", import.meta.url).href,
  level_005: new URL("./assets/backgrounds/levels/level_005-frozen-pass.webp", import.meta.url).href,
  level_006: new URL("./assets/backgrounds/levels/level_006-night-raid.webp", import.meta.url).href,
  level_007: new URL("./assets/backgrounds/levels/level_007-canyon-ambush.webp", import.meta.url).href,
  level_008: new URL("./assets/backgrounds/levels/level_008-castle-gate.webp", import.meta.url).href,
  level_009: new URL("./assets/backgrounds/levels/level_009-inner-city.webp", import.meta.url).href,
  level_010: new URL("./assets/backgrounds/levels/level_010-command-hall.webp", import.meta.url).href,
} as const;

export const battleBackgroundUrl = battleBackgroundUrls.default;

/** 首屏必需素材：角色、头像、技能/UI 图标、地形、序列帧特效。 */
export const coreBattleAssetUrls = [
  ...Object.values(unitSpriteUrls),
  ...Object.values(unitPortraitUrls),
  ...Object.values(skillIconUrls),
  ...Object.values(uiIconUrls),
  ...Object.values(terrainTextureUrls),
  ...Object.values(generatedEffectSheetUrls),
];

/** 全部战斗素材（含全部关卡背景）；运行期按需加载关卡背景，见 BattleController。 */
export const allBattleAssetUrls = [...coreBattleAssetUrls, ...Object.values(battleBackgroundUrls)];
