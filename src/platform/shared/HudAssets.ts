/** Engine-independent image URLs used only by DOM menus and campaign screens. */
export const unitPortraitUrls = {
  wind_mage: new URL("../pixi/assets/portraits/wind_mage.png", import.meta.url).href,
  fire_mage: new URL("../pixi/assets/portraits/fire_mage.png", import.meta.url).href,
  lancer: new URL("../pixi/assets/portraits/lancer.png", import.meta.url).href,
  swordsman: new URL("../pixi/assets/portraits/swordsman.png", import.meta.url).href,
  ice_mage: new URL("../pixi/assets/portraits/ice_mage.png", import.meta.url).href,
  enemy_soldier: new URL("../pixi/assets/portraits/enemy_soldier.png", import.meta.url).href,
  enemy_archer: new URL("../pixi/assets/portraits/enemy_archer.png", import.meta.url).href,
  enemy_heavy: new URL("../pixi/assets/portraits/enemy_heavy.png", import.meta.url).href,
} as const;

/** 每个可装备技能都必须有专属图标；fallback 仅作为未知技能 id 的兜底。 */
export const skillIconUrls = {
  fallback: new URL("../pixi/assets/skills/normal_attack.png", import.meta.url).href,
  normal_attack: new URL("../pixi/assets/skills/normal_attack.png", import.meta.url).href,
  cross_fire: new URL("../pixi/assets/skills/cross_fire.png", import.meta.url).href,
  pierce_shot: new URL("../pixi/assets/skills/pierce_shot.png", import.meta.url).href,
  gale_gather: new URL("../pixi/assets/skills/gale_gather.png", import.meta.url).href,
  push_wave: new URL("../pixi/assets/skills/push_wave.png", import.meta.url).href,
  swap_skill: new URL("../pixi/assets/skills/swap_skill.png", import.meta.url).href,
  ranged_shot: new URL("../pixi/assets/skills/ranged_shot.png", import.meta.url).href,
  wind_blade: new URL("../pixi/assets/skills/wind_blade.png", import.meta.url).href,
  cyclone: new URL("../pixi/assets/skills/cyclone.png", import.meta.url).href,
  tempest: new URL("../pixi/assets/skills/tempest.png", import.meta.url).href,
  fire_bolt: new URL("../pixi/assets/skills/fire_bolt.png", import.meta.url).href,
  flame_wall: new URL("../pixi/assets/skills/flame_wall.png", import.meta.url).href,
  inferno: new URL("../pixi/assets/skills/inferno.png", import.meta.url).href,
  sweep: new URL("../pixi/assets/skills/sweep.png", import.meta.url).href,
  guard_break: new URL("../pixi/assets/skills/guard_break.png", import.meta.url).href,
  charge_thrust: new URL("../pixi/assets/skills/charge_thrust.png", import.meta.url).href,
  crescent_slash: new URL("../pixi/assets/skills/crescent_slash.png", import.meta.url).href,
  whirlwind_slash: new URL("../pixi/assets/skills/whirlwind_slash.png", import.meta.url).href,
  mortal_strike: new URL("../pixi/assets/skills/mortal_strike.png", import.meta.url).href,
  frost_bolt: new URL("../pixi/assets/skills/frost_bolt.png", import.meta.url).href,
  freeze: new URL("../pixi/assets/skills/freeze.png", import.meta.url).href,
  frost_nova: new URL("../pixi/assets/skills/frost_nova.png", import.meta.url).href,
  blizzard: new URL("../pixi/assets/skills/blizzard.png", import.meta.url).href,
  cleave: new URL("../pixi/assets/skills/cleave.png", import.meta.url).href,
  heavy_smash: new URL("../pixi/assets/skills/heavy_smash.png", import.meta.url).href,
} as const;

/** 道具 / 菜单按钮的通用 UI 图标。 */
export const uiIconUrls = {
  potion_minor: new URL("../pixi/assets/ui/potion_minor.png", import.meta.url).href,
  potion_greater: new URL("../pixi/assets/ui/potion_greater.png", import.meta.url).href,
  herb: new URL("../pixi/assets/ui/herb.png", import.meta.url).href,
  elixir: new URL("../pixi/assets/ui/elixir.png", import.meta.url).href,
  ambrosia: new URL("../pixi/assets/ui/ambrosia.png", import.meta.url).href,
  scroll: new URL("../pixi/assets/ui/scroll.png", import.meta.url).href,
  rest: new URL("../pixi/assets/ui/rest.png", import.meta.url).href,
  loadout: new URL("../pixi/assets/ui/loadout.png", import.meta.url).href,
  loot: new URL("../pixi/assets/ui/loot.png", import.meta.url).href,
} as const;

const itemIconById: Record<string, string> = {
  minor_potion: uiIconUrls.potion_minor,
  greater_potion: uiIconUrls.potion_greater,
  purify_herb: uiIconUrls.herb,
  elixir: uiIconUrls.elixir,
  ambrosia: uiIconUrls.ambrosia,
};

/** 消耗品按 itemId 取专属图标；未登记的道具回退到初级药水图标。 */
export function itemIconUrlFor(itemId: string): string {
  return itemIconById[itemId] ?? uiIconUrls.potion_minor;
}

const portraitByName: Record<string, string> = {
  风术士: unitPortraitUrls.wind_mage,
  火法师: unitPortraitUrls.fire_mage,
  枪兵: unitPortraitUrls.lancer,
  剑客: unitPortraitUrls.swordsman,
  冰法师: unitPortraitUrls.ice_mage,
  近战兵: unitPortraitUrls.enemy_soldier,
  远程兵: unitPortraitUrls.enemy_archer,
  重甲兵: unitPortraitUrls.enemy_heavy,
};

const portraitByGlyph: Record<string, string> = {
  风: unitPortraitUrls.wind_mage,
  火: unitPortraitUrls.fire_mage,
  枪: unitPortraitUrls.lancer,
  剑: unitPortraitUrls.swordsman,
  冰: unitPortraitUrls.ice_mage,
};

export function portraitUrlFor(token?: string): string | undefined {
  if (!token) return undefined;
  return portraitByName[token] ?? portraitByGlyph[token];
}
