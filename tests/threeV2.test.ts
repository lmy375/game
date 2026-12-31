import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as THREE from 'three';
import { BODIES, WEAPONS, GEARS, PROPS, SCENERY, obstaclePropAt, commanderIdAt, type RoleId, type WeaponId, type GearId, type SceneryId } from '../src/platform/three2/models';
import { BACKDROPS, BACKDROP_GROUND_Y, backdropFor, distanceOutsideRect, resolvePlacements } from '../src/platform/three2/Backdrop';
import { CELL } from '../src/platform/three-shared/coordinates';
import { calibrateLayout, humanoidWeights, dominantBone, buildSkeleton, normalizeParts, createChainRig, boneRestPositions, BONE_NAMES, SLENDER_PROFILE, CHIBI_PROFILE, BULKY_PROFILE } from '../src/platform/three2/Rig';
import { PoseAnimator, MOTION_DURATIONS } from '../src/platform/three2/Animator';
import { WeaponTrail } from '../src/platform/three2/Trail';
import {
  forgeStaffFire, forgeStaffWind, forgeStaffIce, forgeSpearLancer, forgeSwordEnemy, forgeMaceHeavy, forgeBowArcher,
  forgeCapeLancer, forgeCapeFire, forgeIceWings, forgeShieldHeavy, forgeQuiverArcher,
} from '../src/platform/three2/Forge';

/**
 * 3D v2 素材与绑定契约：
 * 1) 清单里的每个混元 GLB 都在磁盘上、贴图已压成 JPEG/WebP、面数符合「主角高 / 敌人与道具低」的分档；
 * 2) T-pose 自动绑定：肩高/臂展从网格量出、权重归一化且不超过 4 根骨骼、头/手/脚落在正确骨骼；
 * 3) 骨骼动画：招式时长沿用共享 motion 表，倒地收尾缩放归零，旋风转身一整圈；
 * 4) Forge 兜底武器/服饰遵守同一套模板空间契约（握点在原点、披风 y∈[-1,0]）。
 */

const MODELS_DIR = fileURLToPath(new URL('../src/platform/three2/models/', import.meta.url));

interface GlbInfo {
  tris: number; verts: number; primitives: number; images: { mimeType: string }[]; materials: number; bytes: number;
}
function glbInfo(name: string): GlbInfo {
  const buf = readFileSync(join(MODELS_DIR, name));
  expect(buf.readUInt32LE(0), `${name} GLB magic`).toBe(0x46546c67);
  expect(buf.readUInt32LE(4), `${name} glTF v2`).toBe(2);
  expect(buf.readUInt32LE(8), `${name} length`).toBe(buf.length);
  const jsonLen = buf.readUInt32LE(12);
  expect(buf.readUInt32LE(16), `${name} JSON chunk`).toBe(0x4e4f534a);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  let tris = 0, verts = 0, primitives = 0;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives) {
      primitives++;
      const pos = json.accessors[prim.attributes.POSITION];
      verts += pos.count;
      tris += prim.indices !== undefined ? json.accessors[prim.indices].count / 3 : pos.count / 3;
    }
  }
  return { tris, verts, primitives, images: json.images ?? [], materials: (json.materials ?? []).length, bytes: buf.length };
}

describe('3D v2 混元模型素材契约', () => {
  it('九种职业都有混元原生 T-pose 身体 GLB：主角 64k~80k 面、敌方 20k~32k 面、统帅 64k 档，贴图全部已压缩', () => {
    const roles = Object.keys(BODIES) as RoleId[];
    expect(roles.sort()).toEqual(['enemy_archer', 'enemy_general', 'enemy_heavy', 'enemy_soldier', 'fire_mage', 'ice_mage', 'lancer', 'swordsman', 'wind_mage']);
    // 全部 9 具身体均为混元原生生成（12-18 三具 + 12-19 五具 + 12-31 最终 Boss 统帅一具），不再有派生替代。
    expect(roles.filter((role) => BODIES[role].variant)).toEqual([]);
    const heroes: RoleId[] = ['swordsman', 'ice_mage', 'fire_mage', 'wind_mage', 'lancer'];
    const enemies: RoleId[] = ['enemy_soldier', 'enemy_heavy', 'enemy_archer'];
    const tris: Record<string, number> = {};
    for (const role of roles) {
      const spec = BODIES[role];
      const info = glbInfo(spec.url.split('/').pop()!);
      tris[role] = info.tris;
      expect(info.primitives, role).toBe(1);
      expect(info.images.length, `${role} 应有 PBR 贴图（baseColor/normal/ORM）`).toBe(3);
      expect(info.images.every((img) => img.mimeType === 'image/jpeg' || img.mimeType === 'image/webp'), `${role} 不得内嵌未压缩 PNG`).toBe(true);
      expect(info.bytes, `${role} GLB 体积`).toBeLessThan(3 * 1024 * 1024);
      expect(spec.profile.chestGap, role).toBeGreaterThan(0);
      if (heroes.includes(role) || role === 'enemy_general') {
        expect(info.tris, `${role} 主角 / Boss 面数档`).toBeGreaterThanOrEqual(60000);
        expect(info.tris, `${role} 主角 / Boss 面数上限`).toBeLessThanOrEqual(90000);
      } else {
        expect(info.tris, `${role} 敌方低面数档`).toBeGreaterThanOrEqual(18000);
        expect(info.tris, `${role} 敌方面数上限`).toBeLessThanOrEqual(36000);
      }
    }
    // 主角面数整体高于敌方：主角最低（fire_mage 64k）> 敌方最高（enemy_heavy 32k）。
    expect(Math.min(...heroes.map((r) => tris[r]))).toBeGreaterThan(Math.max(...enemies.map((r) => tris[r])) * 1.8);
    // 敌方三档各自对应预算：弓手最轻、近战居中、重甲最重。
    expect(tris.enemy_archer).toBeLessThan(tris.enemy_soldier);
    expect(tris.enemy_soldier).toBeLessThan(tris.enemy_heavy);
    expect(tris.enemy_heavy).toBeLessThan(tris.wind_mage);
    // 最终 Boss 走主角档面数：明显高于普通敌方三档。
    expect(tris.enemy_general).toBeGreaterThanOrEqual(60000);
    expect(tris.enemy_general).toBeGreaterThan(tris.enemy_heavy * 1.8);
  });

  it('武器：8 把混元 GLB（英雄剑 + 敌剑 + 火/风/冰三法杖 + 长枪 + 重锤 + 长弓）均 16k 面、贴图已压缩', () => {
    const glbWeapons: { id: WeaponId; tris: number }[] = [
      { id: 'sword_hero', tris: 16000 }, { id: 'sword_enemy', tris: 16000 }, { id: 'staff_fire', tris: 16000 },
      { id: 'staff_wind', tris: 16000 }, { id: 'staff_ice', tris: 16000 }, { id: 'spear_lancer', tris: 16000 },
      { id: 'mace_heavy', tris: 16000 }, { id: 'bow_archer', tris: 16000 }, { id: 'glaive_general', tris: 15964 },
    ];
    for (const { id, tris } of glbWeapons) {
      const spec = WEAPONS[id];
      expect(spec.url, `${id} 应指向混元 GLB`).toBeTruthy();
      const file = spec.url!.split('/').pop()!;
      expect(file).toBe(`weapon_${id}.glb`);
      const info = glbInfo(file);
      expect(info.tris, `${id} 面数`).toBe(tris);
      expect(info.primitives, id).toBe(1);
      expect(info.bytes, `${id} 体积`).toBeLessThan(900 * 1024);
      expect(info.images.length, `${id} 应有 PBR 贴图`).toBe(3);
      expect(info.images.every((img) => img.mimeType === 'image/jpeg' || img.mimeType === 'image/webp'), `${id} 不得内嵌 PNG`).toBe(true);
    }
    // 全部 8 把武器均已改用混元 GLB；Forge 函数保留作兜底（移除 url 即自动回退）。
    expect(Object.keys(WEAPONS).sort()).toEqual([
      'bow_archer', 'glaive_general', 'mace_heavy', 'spear_lancer', 'staff_fire', 'staff_ice', 'staff_wind', 'sword_enemy', 'sword_hero',
    ]);
    expect(Object.values(WEAPONS).every((spec) => !!spec.url)).toBe(true);
    // 长弓的弓面滚转可配置：弓腹（模板 +X）绕纵轴转到朝前（-π/2）。
    expect(WEAPONS.bow_archer.kind).toBe('bow');
    expect(WEAPONS.bow_archer.hand).toBe('L');
    expect(WEAPONS.bow_archer.aimRoll).toBeCloseTo(-Math.PI / 2, 5);
    for (const id of Object.keys(WEAPONS) as WeaponId[]) {
      const spec = WEAPONS[id];
      expect(spec.length, id).toBeGreaterThan(0.4);
      expect(spec.grip, id).toBeGreaterThan(0);
      expect(spec.grip, id).toBeLessThan(1);
    }
    for (const id of Object.keys(GEARS) as GearId[]) {
      const spec = GEARS[id];
      if (spec.url) expect(() => glbInfo(spec.url!.split('/').pop()!)).not.toThrow();
      expect(spec.scale, id).toBeGreaterThan(0.2);
    }
  });

  it('分离服饰：8 件混元 GLB 披风/外袍/盾/冰翼/箭袋（约 16k 面、PBR 贴图压缩）', () => {
    const glbGears: { id: GearId; chain: boolean; tris: number }[] = [
      { id: 'cape_lancer', chain: true, tris: 16000 }, { id: 'cape_fire', chain: true, tris: 16000 },
      { id: 'shield_heavy', chain: false, tris: 16000 }, { id: 'ice_wings', chain: true, tris: 16004 },
      { id: 'quiver_archer', chain: false, tris: 16000 },
      { id: 'wind_ribbons', chain: true, tris: 15982 }, { id: 'sash_swordsman', chain: true, tris: 15984 },
      { id: 'shield_soldier', chain: false, tris: 16000 }, { id: 'cape_general', chain: true, tris: 16000 },
    ];
    for (const { id, chain, tris } of glbGears) {
      const spec = GEARS[id];
      expect(spec.url, `${id} 应指向混元 GLB`).toBeTruthy();
      const file = spec.url!.split('/').pop()!;
      expect(file).toBe(`gear_${id}.glb`);
      const info = glbInfo(file);
      expect(info.tris, `${id} 面数`).toBe(tris);
      expect(info.primitives, id).toBe(1);
      expect(info.bytes, `${id} 体积`).toBeLessThan(900 * 1024);
      expect(info.images.length, `${id} 应有 PBR 贴图`).toBe(3);
      expect(info.images.every((img) => img.mimeType === 'image/jpeg' || img.mimeType === 'image/webp'), `${id} 不得内嵌 PNG`).toBe(true);
      expect(!!spec.chain, `${id} 骨骼链标记`).toBe(chain);
    }
    // 全部 9 件服饰均为混元 GLB；Forge 函数保留作无 url 回退。
    expect(Object.keys(GEARS).sort()).toEqual(['cape_fire', 'cape_general', 'cape_lancer', 'ice_wings', 'quiver_archer', 'sash_swordsman', 'shield_heavy', 'shield_soldier', 'wind_ribbons']);
    expect(Object.values(GEARS).every((spec) => !!spec.url)).toBe(true);
    // 披风按 top 锚点 + 高度归一（模板 y∈[-1,0]）供 3 节骨骼链蒙皮；冰翼为 2 节横向链；盾在 foreArmL。
    expect(GEARS.cape_lancer.anchor).toBe('top');
    expect(GEARS.cape_fire.anchor).toBe('top');
    expect(GEARS.cape_lancer.chain?.segments).toBe(3);
    expect(GEARS.ice_wings.anchor).toBe('center');
    expect(GEARS.ice_wings.chain?.segments).toBe(2);
    expect(GEARS.ice_wings.chain?.axis).toBe('x');
    expect(GEARS.ice_wings.slot).toBe('back');
    expect(GEARS.quiver_archer.slot).toBe('back');
    expect(GEARS.shield_heavy.slot).toBe('foreArmL');
    // 风术士披衣 / 剑客披帛：胸骨下 top 锚点 + 3 节骨骼链（生成物是整套飘逸外袍，按背部披衣挂载）；近战兵圆盾在左前臂。
    expect(GEARS.wind_ribbons.slot).toBe('chest');
    expect(GEARS.wind_ribbons.anchor).toBe('top');
    expect(GEARS.wind_ribbons.chain?.segments).toBe(3);
    expect(GEARS.sash_swordsman.slot).toBe('chest');
    expect(GEARS.sash_swordsman.anchor).toBe('top');
    expect(GEARS.sash_swordsman.chain?.segments).toBe(3);
    expect(GEARS.shield_soldier.slot).toBe('foreArmL');
    expect(GEARS.shield_soldier.anchor).toBe('center');
    // 统帅披风：胸骨下 top 锚点 + 3 节骨骼链，黑底红衬金绣大氅。
    expect(GEARS.cape_general.slot).toBe('chest');
    expect(GEARS.cape_general.anchor).toBe('top');
    expect(GEARS.cape_general.chain?.segments).toBe(3);
  });

  it('低面数道具：混元 LowPoly 木箱 / 石墙 / 陷阱 / 火堆 / 巨石均 < 10k 面且贴图压缩到 512', () => {
    for (const [id, minTris, bytes] of [
      ['crate', 1000, 500], ['wall', 5000, 500], ['trap', 1000, 650], ['pyre', 1000, 650], ['boulder', 500, 650],
      ['wallSeg', 1000, 700], ['statue', 1000, 700],
    ] as const) {
      const prop = glbInfo(PROPS[id].url.split('/').pop()!);
      expect(prop.tris, `${id} 面数上限`).toBeLessThan(10000);
      expect(prop.tris, `${id} 面数下限`).toBeGreaterThan(minTris);
      expect(prop.bytes, `${id} 体积`).toBeLessThan(bytes * 1024);
      expect(prop.images.length, id).toBe(1);
      expect(prop.images.every((img) => img.mimeType === 'image/jpeg' || img.mimeType === 'image/webp')).toBe(true);
    }
    expect(Object.keys(PROPS).sort()).toEqual(['boulder', 'crate', 'pyre', 'statue', 'trap', 'wall', 'wallSeg']);
    expect(PROPS.wall.width).toBeGreaterThan(0.8);
    expect(PROPS.wall.width).toBeLessThanOrEqual(1);
    // 棋盘地形道具尺寸：陷阱与火堆占满格子大半，巨石与木箱相当。
    expect(PROPS.trap.width).toBeGreaterThanOrEqual(0.7);
    expect(PROPS.trap.width).toBeLessThanOrEqual(0.85);
    expect(PROPS.pyre.width).toBeGreaterThanOrEqual(0.7);
    expect(PROPS.pyre.width).toBeLessThanOrEqual(0.85);
    // 巨石略大于木箱，保证在浅色石板 / 雪地上也能读出「挡路障碍」
    expect(PROPS.boulder.width).toBeGreaterThanOrEqual(0.85);
    expect(PROPS.boulder.width).toBeLessThanOrEqual(0.95);
    expect(PROPS.boulder.width).toBeGreaterThan(PROPS.crate.width);
    // 城墙段与格同宽（略叠一点避免相邻格缝隙），石狮与木箱尺寸相当。
    expect(PROPS.wallSeg.width).toBeGreaterThanOrEqual(1);
    expect(PROPS.wallSeg.width).toBeLessThanOrEqual(1.08);
    expect(PROPS.statue.width).toBeGreaterThanOrEqual(0.8);
    expect(PROPS.statue.width).toBeLessThanOrEqual(0.95);
    // 障碍物外观：按行优先序号交替（同一关两种都有），1 个障碍物的关卡只出木箱。
    expect([0, 1, 2, 3, 4].map((i) => obstaclePropAt(i))).toEqual(['crate', 'boulder', 'crate', 'boulder', 'crate']);
    // 破阵庭院与石构城关：石狮 / 巨石 交替
    expect([0, 1, 2, 3].map((i) => obstaclePropAt(i, true))).toEqual(['statue', 'boulder', 'statue', 'boulder']);
  });

  it('第 10 关统帅选角：敌方重甲兵里离敌方重心最近的一位，其余关卡与无重甲阵型不设统帅', () => {
    const units = [
      { instanceId: 'p_sword', defId: 'swordsman', faction: 'player', pos: { x: 1, y: 1 } },
      { instanceId: 'e_heavy_a', defId: 'enemy_heavy', faction: 'enemy', pos: { x: 16, y: 6 } },
      { instanceId: 'e_heavy_b', defId: 'enemy_heavy', faction: 'enemy', pos: { x: 16, y: 7 } },
      { instanceId: 'e_heavy_c', defId: 'enemy_heavy', faction: 'enemy', pos: { x: 15, y: 5 } },
      { instanceId: 'e_archer_a', defId: 'enemy_archer', faction: 'enemy', pos: { x: 18, y: 7 } },
      { instanceId: 'e_archer_b', defId: 'enemy_archer', faction: 'enemy', pos: { x: 18, y: 6 } },
      { instanceId: 'e_soldier', defId: 'enemy_soldier', faction: 'enemy', pos: { x: 13, y: 6 } },
    ];
    expect(commanderIdAt('level_010', units)).toBe('e_heavy_a');
    expect(commanderIdAt('level_008', units)).toBeUndefined();
    expect(commanderIdAt('level_010', units.filter((u) => u.faction === 'player'))).toBeUndefined();
    expect(commanderIdAt('level_010', units.filter((u) => u.defId !== 'enemy_heavy'))).toBeUndefined();
    // Boss 造型配置：更高 + 方天画戟 + 统帅披风（3 节骨骼链），游戏数值与 defId 不变。
    expect(BODIES.enemy_general.weapon).toBe('glaive_general');
    expect(BODIES.enemy_general.gear).toEqual(['cape_general']);
    expect(BODIES.enemy_general.height).toBeGreaterThan(BODIES.enemy_heavy.height);
    expect(WEAPONS.glaive_general.kind).toBe('spear');
  });

  it('3D 背景地标：29 种混元 PBR GLB（约 16k 面、3 张 PBR 贴图、单文件 < 900KB）', () => {
    expect(Object.keys(SCENERY).sort()).toEqual([
      'banner', 'beacon', 'brazier', 'bridge_arch', 'bronze_ding', 'castle_gate', 'catapult', 'crimson_spire',
      'dead_tree', 'dragon_pillar', 'frost_guardian', 'gate_tower', 'ice_crystal', 'ice_obelisk', 'lantern_post',
      'mountain_pine', 'paifang', 'pavilion', 'pine_snow', 'prayer_pole', 'shrine', 'spike_barricade',
      'stele', 'stone_lantern', 'throne', 'war_drum', 'war_tent', 'watchtower', 'weapon_rack',
    ]);
    for (const id of Object.keys(SCENERY) as SceneryId[]) {
      const spec = SCENERY[id];
      const file = spec.url.split('/').pop()!;
      expect(file).toBe(`scenery_${id}.glb`);
      const info = glbInfo(file);
      expect(info.tris, `${id} 面数`).toBeGreaterThanOrEqual(15000);
      expect(info.tris, `${id} 面数`).toBeLessThanOrEqual(19000);
      expect(info.primitives, id).toBe(1);
      expect(info.images.length, `${id} 应有 PBR 贴图`).toBe(3);
      expect(info.images.every((img) => img.mimeType === 'image/jpeg' || img.mimeType === 'image/webp'), `${id} 不得内嵌未压缩 PNG`).toBe(true);
      expect(info.bytes, `${id} 体积`).toBeLessThan(900 * 1024);
      expect(spec.height, `${id} 世界高度`).toBeGreaterThan(2);
      expect(spec.height, `${id} 世界高度`).toBeLessThan(9);
    }
  });

  it('模型目录：63 个 GLB（9 身体 + 9 武器 + 9 服饰 + 7 道具 + 29 背景地标），总大小保持在单版本可接受范围内（< 50MiB）', () => {
    const files = readdirSync(MODELS_DIR).filter((f) => f.endsWith('.glb'));
    expect(files.length).toBe(63);
    const total = files.reduce((sum, f) => sum + statSync(join(MODELS_DIR, f)).size, 0);
    expect(total).toBeLessThan(50 * 1024 * 1024);
    expect(total).toBeGreaterThan(43 * 1024 * 1024);
  });
});

describe('3D 背景舞台（3D 背景地图）', () => {
  /** 已落地的 3D 背景关卡：棋盘尺寸（格）、初始镜头主景环半径上限、该关应出现的地标种类。 */
  const LEVELS: Record<string, { width: number; height: number; mainRadius: number; kinds: SceneryId[] | (SceneryId | 'wall')[] }> = {
    level_001: { width: 14, height: 10, mainRadius: 16.5, kinds: ['beacon', 'dead_tree', 'stele', 'banner', 'wall'] },
    level_002: { width: 15, height: 11, mainRadius: 16.5, kinds: ['prayer_pole', 'shrine', 'stone_lantern', 'mountain_pine', 'wall'] },
    level_003: { width: 18, height: 9, mainRadius: 15.0, kinds: ['bridge_arch', 'brazier', 'banner', 'wall'] },
    level_004: { width: 15, height: 13, mainRadius: 18.6, kinds: ['war_drum', 'weapon_rack', 'gate_tower', 'banner', 'brazier', 'wall'] },
    level_005: { width: 16, height: 12, mainRadius: 18.4, kinds: ['frost_guardian', 'ice_obelisk', 'ice_crystal', 'pine_snow', 'wall'] },
    level_006: { width: 18, height: 12, mainRadius: 20.0, kinds: ['war_tent', 'brazier', 'banner', 'gate_tower', 'watchtower', 'catapult', 'weapon_rack', 'wall'] },
    level_007: { width: 17, height: 14, mainRadius: 21.0, kinds: ['crimson_spire', 'dead_tree', 'spike_barricade', 'brazier', 'banner', 'wall'] },
    level_008: { width: 20, height: 11, mainRadius: 21.5, kinds: ['castle_gate', 'gate_tower', 'banner', 'brazier', 'spike_barricade', 'weapon_rack', 'wall'] },
    level_009: { width: 16, height: 16, mainRadius: 21.5, kinds: ['paifang', 'bronze_ding', 'pavilion', 'lantern_post', 'brazier', 'banner', 'wall'] },
    level_010: { width: 20, height: 14, mainRadius: 23.0, kinds: ['throne', 'dragon_pillar', 'banner', 'brazier', 'gate_tower', 'wall'] },
  };

  it('全部 10 关都登记了 3D 背景；未登记的关卡回退到 2D 背景画', () => {
    for (const id of Object.keys(LEVELS)) expect(backdropFor(id), id).toBe(BACKDROPS[id]);
    for (const id of ['level_011', 'level_099', 'default']) expect(backdropFor(id), id).toBeUndefined();
    expect(Object.keys(BACKDROPS)).toEqual(Object.keys(LEVELS));
    // 每关使用各自的地表调色板（十套地貌互不复用）
    expect(new Set(Object.values(BACKDROPS).map((s) => s.ground)).size).toBe(10);
  });

  it('每关地标摆放全部落在棋盘矩形之外并留出净空，沉入地表且不超出地表范围（确定性）', () => {
    for (const [id, meta] of Object.entries(LEVELS)) {
      const spec = BACKDROPS[id];
      const footprint = { halfWidth: meta.width * CELL / 2, halfDepth: meta.height * CELL / 2 };
      const center = { x: (meta.width - 1) * CELL / 2, z: -(meta.height - 1) * CELL / 2 };
      const resolved = resolvePlacements(spec, center);
      expect(resolved.length, id).toBe(spec.placements.length);
      for (const p of resolved) {
        const dx = p.x - center.x, dz = p.z - center.z;
        expect(distanceOutsideRect(dx, dz, footprint), `${id} ${p.kind} @ (${dx.toFixed(2)}, ${dz.toFixed(2)})`).toBeGreaterThanOrEqual(2.2);
        expect(Math.hypot(dx, dz), `${id} ${p.kind} 距中心`).toBeLessThan(44);
        expect(p.y, `${id} ${p.kind} 应略沉入地表`).toBeLessThan(BACKDROP_GROUND_Y);
        expect(Number.isFinite(p.yaw) && Number.isFinite(p.tilt) && p.height > 0, `${id} ${p.kind}`).toBe(true);
      }
      // 确定性：同一份规格重复求解结果一致（画面每次加载完全一样）
      expect(resolvePlacements(spec, center), `${id} 确定性`).toEqual(resolved);
    }
  });

  it('每关主景环都有足够地标（初始镜头可见），且各关地标组合各不相同', () => {
    for (const [id, meta] of Object.entries(LEVELS)) {
      const spec = BACKDROPS[id];
      expect(new Set(spec.placements.map((p) => p.kind)), `${id} 地标种类`).toEqual(new Set(meta.kinds));
      const main = spec.placements.filter((p) => p.radius <= meta.mainRadius);
      expect(main.length, `${id} 主景环数量`).toBeGreaterThanOrEqual(6);
      // 正对镜头的背景带（远侧 180°~330°）必须有成排主景
      expect(main.filter((p) => p.az >= 180 && p.az <= 330).length, `${id} 远侧主景`).toBeGreaterThanOrEqual(4);
      // 被 3D 背景替代的关卡不再只有废墟墙一种主景
      expect(main.some((p) => p.kind !== 'wall'), `${id} 除墙外的主景`).toBe(true);
    }
  });

  it('火盆灯列（glowLights）都落在真实火盆地标上，风化与雾参数在合理范围', () => {
    for (const [id, spec] of Object.entries(BACKDROPS)) {
      expect(spec.sky.zenith, id).not.toBe(spec.sky.horizon);
      expect(Math.hypot(...spec.sky.sunDir), id).toBeGreaterThan(0.5);
      expect(spec.fog.far, id).toBeGreaterThan(spec.fog.near);
      // 雾起点晚于棋盘最远角到初始镜头的距离（约 39~54），避免棋盘被雾染白
      expect(spec.fog.near, id).toBeGreaterThanOrEqual(38);
      expect(spec.ridges.length, id).toBeGreaterThanOrEqual(2);
      expect(spec.ridges[1].radius, id).toBeGreaterThan(spec.ridges[0].radius);
      expect(spec.rocks.count, id).toBeGreaterThanOrEqual(20);
      expect(spec.motes.count, id).toBeGreaterThanOrEqual(30);
      expect(['rise', 'fall', 'drift']).toContain(spec.motes.mode);
      expect(spec.light.sunIntensity, id).toBeGreaterThan(1);
      for (const glow of spec.glowLights ?? []) {
        const source = spec.placements.find((p) => (p.kind === 'brazier' || p.kind === 'lantern_post' || p.kind === 'beacon' || p.kind === 'dragon_pillar' || p.kind === 'stone_lantern')
          && p.az === glow.az && p.radius === glow.radius);
        expect(source, `${id} 光源应来自火盆 / 宫灯柱地标 az=${glow.az}`).toBeDefined();
        expect(glow.intensity, id).toBeGreaterThan(10);
        expect(glow.distance, id).toBeGreaterThan(10);
      }
    }
    // 第 3 关的火盆灯列、第 6 关篝火、第 8 关城门前火盆、第 10 关王座厅火盆都有暖光；第 9 关宫灯柱
    expect((BACKDROPS.level_003.glowLights ?? []).length).toBeGreaterThanOrEqual(2);
    expect((BACKDROPS.level_006.glowLights ?? []).length).toBeGreaterThanOrEqual(3);
    expect((BACKDROPS.level_008.glowLights ?? []).length).toBeGreaterThanOrEqual(3);
    expect((BACKDROPS.level_010.glowLights ?? []).length).toBeGreaterThanOrEqual(4);
    // 粒子：冰封关飘雪、风起 / 峡道关横风、敌营 / 王座关火星上浮、内城关暖光浮尘
    expect(BACKDROPS.level_005.motes.mode).toBe('fall');
    expect(BACKDROPS.level_002.motes.mode).toBe('drift');
    expect(BACKDROPS.level_007.motes.mode).toBe('drift');
    expect(BACKDROPS.level_009.motes.mode).toBe('rise');
    expect(BACKDROPS.level_006.motes.mode).toBe('rise');
    expect(BACKDROPS.level_010.motes.mode).toBe('rise');
    // 峰林 / 尖刺石柱：第 3、7、10 关有程序化石柱
    expect(BACKDROPS.level_003.spires?.count).toBeGreaterThan(0);
    expect(BACKDROPS.level_007.spires?.count).toBeGreaterThan(0);
    expect(BACKDROPS.level_010.spires?.count).toBeGreaterThan(0);
    // 夜景：敌营 / 内城关有月亮与星空
    expect(BACKDROPS.level_006.sky.disc).toBe('moon');
    expect(BACKDROPS.level_006.sky.stars).toBeGreaterThan(0.5);
    expect(BACKDROPS.level_009.sky.disc).toBe('moon');
    expect(BACKDROPS.level_009.sky.stars).toBeGreaterThan(0.5);
    // 地表发光：只有带火 / 冰裂 / 熔火的五关有 glow，风起 / 破阵 / 内城以外的普通地貌为无光
    expect(BACKDROPS.level_005.ground.glow).toBeDefined();
    expect(BACKDROPS.level_002.ground.glow).toBeUndefined();
    expect(BACKDROPS.level_004.ground.glow).toBeUndefined();
    expect(BACKDROPS.level_007.ground.glow).toBeDefined();
    expect(BACKDROPS.level_008.ground.glow).toBeDefined();
    expect(BACKDROPS.level_009.ground.glow).toBeDefined();
    expect(BACKDROPS.level_010.ground.glow).toBeDefined();
  });
});

describe('3D v2 自动绑定（T-pose → 骨架 + 蒙皮权重）', () => {
  /** 人造 T-pose 点云：身高 1，肩高 0.51，臂展 0.38，头大身小。 */
  function syntheticTPose(): Float32Array {
    const pts: number[] = [];
    for (let i = 0; i < 400; i++) {
      const t = i / 399;
      const x = 0.1 + t * 0.29;
      pts.push(x, 0.505 + Math.sin(t * 40) * 0.015, 0);
      pts.push(-x, 0.505 + Math.cos(t * 40) * 0.015, 0);
    }
    for (let i = 0; i < 200; i++) {
      const t = i / 199;
      pts.push((t - 0.5) * 0.3, 0.10 + t * 0.86, (t - 0.5) * 0.2);
    }
    return new Float32Array(pts);
  }

  it('从网格量出肩高与臂展，其余关节围绕肩高换算', () => {
    const layout = calibrateLayout(syntheticTPose(), CHIBI_PROFILE);
    expect(layout.armY).toBeGreaterThan(0.47);
    expect(layout.armY).toBeLessThan(0.54);
    expect(layout.reach).toBeGreaterThan(0.35);
    expect(layout.reach).toBeLessThan(0.42);
    expect(layout.chestY).toBeCloseTo(layout.armY - CHIBI_PROFILE.chestGap, 6);
    expect(layout.hipY).toBeLessThan(layout.waistY);
    expect(layout.waistY).toBeLessThan(layout.chestY);
    expect(layout.chestY).toBeLessThan(layout.armY);
    expect(layout.armY).toBeLessThan(layout.neckY);
    expect(layout.neckY).toBeLessThan(layout.headY);
    expect(layout.elbowX).toBeGreaterThan(layout.shoulderX);
    expect(layout.wristX).toBeGreaterThan(layout.elbowX);
    // 不同体型配置给出不同的肩宽/胯宽。
    expect(BULKY_PROFILE.shoulderX).toBeGreaterThan(SLENDER_PROFILE.shoulderX);
  });

  it('权重归一化、最多 4 根骨骼，头/手/脚/躯干落在正确骨骼', () => {
    const layout = calibrateLayout(syntheticTPose(), CHIBI_PROFILE);
    const scratch: number[] = [];
    const check = (x: number, y: number, z: number): void => {
      const n = humanoidWeights(x, y, z, layout, scratch);
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThanOrEqual(4);
      let sum = 0;
      for (let k = 0; k < n; k++) sum += scratch[k * 2 + 1];
      expect(sum).toBeCloseTo(1, 5);
      for (let k = 0; k < n; k++) expect(scratch[k * 2]).toBeGreaterThanOrEqual(0), expect(scratch[k * 2]).toBeLessThan(BONE_NAMES.length);
    };
    // 头顶、脸、发丝都在 head
    expect(dominantBone(0, 0.9, 0, layout)).toBe('head');
    expect(dominantBone(0.08, 0.72, 0.1, layout)).toBe('head');
    expect(dominantBone(0, 0.47, 0, layout)).toBe('chest');
    expect(dominantBone(0, 0.44, 0, layout)).toBe('spine');
    expect(dominantBone(0, 0.35, 0, layout)).toBe('hips');
    // 手：T-pose 水平带外的手指也归手臂（含大手指张开超出 ±0.05 的顶点）
    expect(dominantBone(0.34, 0.505, 0, layout)).toBe('handL');
    expect(dominantBone(-0.34, 0.505, 0, layout)).toBe('handR');
    expect(dominantBone(0.34, 0.58, 0, layout)).toBe('handL');
    expect(dominantBone(0.275, 0.505, 0, layout)).toBe('foreArmL');
    expect(dominantBone(-0.16, 0.505, 0, layout)).toBe('upperArmR');
    // 腿：左右分开、膝/踝分段
    expect(dominantBone(0.05, 0.26, 0, layout)).toBe('thighL');
    expect(dominantBone(-0.05, 0.26, 0, layout)).toBe('thighR');
    expect(dominantBone(0.05, 0.12, 0, layout)).toBe('shinL');
    expect(dominantBone(-0.05, 0.03, 0, layout)).toBe('footR');
    for (let i = 0; i < 200; i++) check((i % 7 - 3) * 0.11, (i / 200), (i % 5 - 2) * 0.05);
  });

  it('肩部是平滑过渡带：同一顶点同时受 chest 与 upperArm 影响', () => {
    const layout = calibrateLayout(syntheticTPose(), CHIBI_PROFILE);
    const scratch: number[] = [];
    const x = layout.shoulderX + 0.012, y = layout.armY;
    humanoidWeights(x, y, 0, layout, scratch);
    const names = new Set<string>();
    for (let k = 0; k < scratch.length; k += 2) names.add(BONE_NAMES[scratch[k]]);
    expect(names.has('chest') || names.has('spine')).toBe(true);
    expect([...names].some((n) => n.startsWith('upperArm') || n.startsWith('foreArm'))).toBe(true);
  });

  it('骨架 17 根骨骼：位置相对父骨骼累加后与静止坐标一致，Skeleton 逆矩阵可逆', () => {
    const layout = calibrateLayout(syntheticTPose(), CHIBI_PROFILE);
    const { bones, root, skeleton, rest } = buildSkeleton(layout);
    expect(skeleton.bones.length).toBe(17);
    expect(root.children.length).toBe(1);
    root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    for (const name of BONE_NAMES) {
      bones[name].getWorldPosition(v);
      expect(v.x, name).toBeCloseTo(rest[name][0], 5);
      expect(v.y, name).toBeCloseTo(rest[name][1], 5);
      expect(v.z, name).toBeCloseTo(rest[name][2], 5);
    }
    expect(rest.upperArmR[0]).toBeLessThan(0);
    expect(rest.upperArmL[0]).toBeGreaterThan(0);
    expect(Object.keys(boneRestPositions(layout))).toHaveLength(17);
    expect(skeleton.boneInverses.every((m) => m.elements.every(Number.isFinite))).toBe(true);
  });

  it('几何归一化：脚底贴 0、水平居中、身高归一到 1，并写入合法蒙皮属性', () => {
    const geometry = new THREE.BoxGeometry(0.8, 2.4, 0.5);
    geometry.translate(0.3, 5.2, -0.7);
    const { parts } = normalizeParts([{ geometry, material: new THREE.MeshBasicMaterial() }]);
    const pos = parts[0].geometry.getAttribute('position');
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      minY = Math.min(minY, pos.getY(i)); maxY = Math.max(maxY, pos.getY(i));
      minX = Math.min(minX, pos.getX(i)); maxX = Math.max(maxX, pos.getX(i));
    }
    expect(minY).toBeCloseTo(0, 5);
    expect(maxY).toBeCloseTo(1, 5);
    expect(minX + maxX).toBeCloseTo(0, 5);
  });

  it('披风骨骼链权重：顶部跟第一节、底部跟末节，相邻节平滑过渡', () => {
    const rig = createChainRig(3, 1);
    const geometry = new THREE.PlaneGeometry(1, 1, 1, 12);
    geometry.translate(0, -0.5, 0);
    rig.bind(geometry, 1);
    const pos = geometry.getAttribute('position'), si = geometry.getAttribute('skinIndex'), sw = geometry.getAttribute('skinWeight');
    const read = (y: number): { bone: number; weight: number }[] => {
      let index = 0, best = Infinity;
      for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - y) < best) { best = Math.abs(pos.getY(i) - y); index = i; }
      return [0, 1, 2, 3].filter((k) => sw.getComponent(index, k) > 0).map((k) => ({ bone: si.getComponent(index, k), weight: sw.getComponent(index, k) }));
    };
    for (let i = 0; i < pos.count; i++) {
      let sum = 0; for (let k = 0; k < 4; k++) sum += sw.getComponent(i, k);
      expect(sum).toBeCloseTo(1, 5);
    }
    expect(read(-0.02)).toEqual([{ bone: 0, weight: 1 }]);
    expect(read(-0.98)).toEqual([{ bone: 2, weight: 1 }]);
    // 3 节骨骼链：y=-0.5 正好在第二节的中段 → 由第 1、2 节各占一半
    const mid = read(-0.5);
    expect(mid.length).toBe(2);
    expect(mid[0].weight).toBeCloseTo(0.5, 1);
    expect(new Set(mid.map((m) => m.bone))).toEqual(new Set([1, 2]));
    const upper = read(-0.2);
    expect(new Set(upper.map((m) => m.bone))).toEqual(new Set([0, 1]));
    expect(upper[0].weight).toBeGreaterThan(0.2);
  });
});

describe('3D v2 骨骼动画', () => {
  const layout = calibrateLayout(new Float32Array(300 * 3), SLENDER_PROFILE);
  const rig = () => buildSkeleton(layout);

  it('招式时长与 v1 一致（技能特效节奏无需分叉）', () => {
    expect(MOTION_DURATIONS).toEqual({ idle: 2, walk: .52, cast: .74, shoot: .61, spin: .73, thrust: .57, slash: .61, smash: .86, hit: .28, block: .2, death: .68 });
  });

  it('待机摆姿驱动骨骼：手臂从 T-pose 放下、呼吸轻微起伏', () => {
    const { bones } = rig();
    const animator = new PoseAnimator(bones, { heavy: false, mage: false, pole: false, ranged: false });
    const restHand = bones.handL.getWorldPosition(new THREE.Vector3());
    animator.pose('idle', 0.5, 1.2, false);
    bones.thighL.updateWorldMatrix(true, true);
    const posedHand = bones.handL.getWorldPosition(new THREE.Vector3());
    expect(restHand.y).toBeCloseTo(layout.armY, 3);
    expect(posedHand.y).toBeLessThan(restHand.y - 0.08);
    expect(bones.upperArmL.rotation.z).toBeLessThan(-0.7);
    expect(bones.upperArmR.rotation.z).toBeGreaterThan(0.7);
  });

  it('各招式驱动对应骨骼：突刺前送持械臂、施法抬杖推掌、射箭举弓、旋风整圈转身', () => {
    const lungeRig = rig();
    const lunge = new PoseAnimator(lungeRig.bones, { heavy: false, mage: false, pole: true, ranged: false });
    const thrustRoot = lunge.pose('thrust', 0.57 * 0.45, 0, true);
    expect(thrustRoot.position[2]).toBeGreaterThan(0.03);
    expect(lungeRig.bones.upperArmR.rotation.y).toBeGreaterThan(0.2);
    expect(lungeRig.bones.upperArmR.rotation.x).toBeLessThan(-0.3);
    expect(lungeRig.bones.thighL.rotation.x).toBeLessThan(-0.1);

    const castRig = rig();
    const caster = new PoseAnimator(castRig.bones, { heavy: false, mage: true, pole: true, ranged: false });
    caster.pose('cast', 0.74 * 0.45, 0, true);
    expect(castRig.bones.upperArmL.rotation.y).toBeLessThan(-0.2);
    expect(castRig.bones.upperArmR.rotation.z).toBeLessThan(0.75);
    expect(castRig.bones.handR.rotation.x).toBeLessThan(-0.05);

    const archerRig = rig();
    const archer = new PoseAnimator(archerRig.bones, { heavy: false, mage: false, pole: false, ranged: true });
    archer.pose('shoot', 0.61 * 0.42, 0, true);
    expect(archerRig.bones.upperArmL.rotation.y).toBeLessThan(-0.8);
    expect(archerRig.bones.foreArmR.rotation.y).toBeGreaterThan(0.6);

    const spinRig = rig();
    const spinner = new PoseAnimator(spinRig.bones, { heavy: false, mage: true, pole: true, ranged: false });
    const spinRoot = spinner.pose('spin', 0.73 * 0.5, 0, true);
    expect(spinRoot.rotation[1]).toBeGreaterThan(2.0);
    expect(spinRig.bones.upperArmL.rotation.z).toBeGreaterThan(-0.4);
  });

  it('倒地动作收尾缩放归零并后仰；受击后仰；重砸先举后砸', () => {
    const { bones } = rig();
    const animator = new PoseAnimator(bones, { heavy: true, mage: false, pole: false, ranged: false });
    const dead = animator.pose('death', 0.68 * 0.99, 0, true);
    expect(dead.scale).toBeLessThan(0.2);
    expect(dead.rotation[0]).toBeLessThan(-0.8);
    const idle = animator.pose('idle', 0.5, 0, true);
    expect(idle.scale).toBe(1);
    const hit = animator.pose('hit', 0.28 * 0.5, 0, true);
    expect(hit.position[2]).toBeLessThan(-0.02);
  });

  it('reducedMotion 下呼吸/摆动归零，保持静止站姿', () => {
    const a = rig(), b = rig();
    const mover = new PoseAnimator(a.bones, { heavy: false, mage: false, pole: false, ranged: false });
    const still = new PoseAnimator(b.bones, { heavy: false, mage: false, pole: false, ranged: false });
    mover.pose('idle', 0.5, 1.3, false);
    still.pose('idle', 0.5, 1.3, true);
    expect(a.bones.chest.rotation.x).not.toBeCloseTo(b.bones.chest.rotation.x, 4);
    expect(a.bones.head.rotation.y).not.toBeCloseTo(b.bones.head.rotation.y, 4);
  });
});

describe('3D v2 武器挥砍拖尾（WeaponTrail）', () => {
  const base = new THREE.Vector3(0, 1, 0);
  it('单帧不成带，两帧起显示丝带；尖端最亮、握把淡出，段数随采样增长', () => {
    const trail = new WeaponTrail(0xffe2a6, { capacity: 8, life: 0.2 });
    expect(trail.mesh.visible).toBe(false);
    trail.emit(base, new THREE.Vector3(0, 1, 1));
    trail.update(0.016);
    expect(trail.count).toBe(1);
    expect(trail.mesh.visible).toBe(false);
    for (let i = 1; i <= 3; i++) {
      trail.emit(base, new THREE.Vector3(i * 0.25, 1, 1));
      trail.update(0.016);
    }
    expect(trail.count).toBe(4);
    expect(trail.mesh.visible).toBe(true);
    expect(trail.mesh.geometry.drawRange.count).toBe((4 - 1) * 6);
    const colors = trail.mesh.geometry.attributes.color as THREE.BufferAttribute;
    // 最新采样（顶点 0/1）：握把端几乎透明、尖端最亮
    expect(colors.getW(0)).toBeLessThan(0.05);
    expect(colors.getW(1)).toBeGreaterThan(0.25);
    // 越旧的采样越暗
    expect(colors.getW(1)).toBeGreaterThan(colors.getW(7));
    // 旧采样位置确实来自各自那一帧（丝带跟随扫过的轨迹）
    const positions = trail.mesh.geometry.attributes.position as THREE.BufferAttribute;
    expect(positions.getX(1)).toBeCloseTo(0.75, 5);
    expect(positions.getX(7)).toBeCloseTo(0, 5);
    trail.dispose();
  });

  it('超过容量时丢弃最旧采样；停止记录后按寿命衰减到自动隐藏；clear 立刻清空', () => {
    const trail = new WeaponTrail(0xbfe2ff, { capacity: 5, life: 0.15 });
    for (let i = 0; i < 20; i++) { trail.emit(base, new THREE.Vector3(i * 0.1, 1.2, 1)); trail.update(0.001); }
    expect(trail.count).toBe(5);
    trail.update(0.16);
    expect(trail.count).toBe(0);
    expect(trail.mesh.visible).toBe(false);
    expect(trail.mesh.geometry.drawRange.count).toBe(0);
    trail.emit(base, new THREE.Vector3(0, 1.5, 0)); trail.update(0.01);
    trail.emit(base, new THREE.Vector3(0.3, 1.5, 0)); trail.update(0.01);
    expect(trail.mesh.visible).toBe(true);
    trail.clear();
    expect(trail.count).toBe(0);
    expect(trail.mesh.visible).toBe(false);
    trail.dispose();
  });

  it('采样强度权重线性缩放亮度：施法弧光（0.92）比满权重淡、比半权重亮', () => {
    const trail = new WeaponTrail(0xff9a55, { capacity: 4, life: 0.5 });
    const base = new THREE.Vector3(0, 0, 0), tip = new THREE.Vector3(0, 1, 0);
    trail.emit(base, tip, 0.5); trail.update(0.001);
    trail.emit(base, tip, 1); trail.update(0.001);
    const colors = trail.mesh.geometry.attributes.color as THREE.BufferAttribute;
    expect(colors.getW(1)).toBeGreaterThan(colors.getW(3) * 1.8);
    expect(colors.getW(3)).toBeGreaterThan(0.1);
    trail.dispose();
  });
});

describe('3D v2 程序化兜底挂件（Forge）', () => {
  const yRange = (geometry: THREE.BufferGeometry): [number, number] => {
    geometry.computeBoundingBox();
    return [geometry.boundingBox!.min.y, geometry.boundingBox!.max.y];
  };
  const valid = (geometry: THREE.BufferGeometry): void => {
    const pos = geometry.getAttribute('position');
    expect(pos.count).toBeGreaterThan(0);
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i))).toBe(true);
    }
    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(size.x + size.y + size.z).toBeGreaterThan(0.05);
  };

  it('Forge 兜底武器（全部 8 把均已换 GLB，函数保留作无 url 回退）：握点在原点、长度 1、延伸范围与 grip 参数一致', () => {
    // 备用 Forge 函数按各自的默认 grip（或现役 manifest 的 grip）：现役 8 把武器全走 GLB，此处验证兜底契约。
    const weapons: [string, number, ReturnType<typeof forgeStaffFire>][] = [
      ['staff_fire(备用)', 0.28, forgeStaffFire(0.28)],
      ['staff_wind(备用)', 0.28, forgeStaffWind(0.28)],
      ['staff_ice(备用)', 0.27, forgeStaffIce(0.27)],
      ['spear_lancer(备用)', 0.36, forgeSpearLancer(0.36)],
      ['mace_heavy(备用)', 0.2, forgeMaceHeavy(0.2)],
      ['sword_enemy(备用)', WEAPONS.sword_enemy.grip, forgeSwordEnemy(WEAPONS.sword_enemy.grip)],
      ['bow_archer(备用)', WEAPONS.bow_archer.grip, forgeBowArcher(WEAPONS.bow_archer.grip)],
    ];
    for (const [name, grip, model] of weapons) {
      expect(model.parts.length, name).toBeGreaterThan(1);
      expect(model.tris, name).toBeGreaterThan(100);
      expect(model.tris, name).toBeLessThan(4000); // 简单挂件保持低面数
      let minY = Infinity, maxY = -Infinity;
      for (const part of model.parts) {
        valid(part.geometry);
        const [lo, hi] = yRange(part.geometry);
        minY = Math.min(minY, lo); maxY = Math.max(maxY, hi);
      }
      expect(minY, name).toBeGreaterThanOrEqual(-grip - 0.06);
      expect(minY, name).toBeLessThanOrEqual(-grip + 0.02);
      expect(maxY, name).toBeLessThanOrEqual(1 - grip + 0.02);
      expect(maxY, name).toBeGreaterThan(1 - grip - 0.06);
    }
  });

  it('5 件分离服饰：披风铺满 y∈[-1,0] 以便骨骼链蒙皮，其余挂件居中归一', () => {
    for (const build of [forgeCapeLancer, forgeCapeFire]) {
      const model = build();
      expect(model.parts.length).toBeGreaterThanOrEqual(1);
      let minY = Infinity, maxY = -Infinity;
      for (const part of model.parts) {
        valid(part.geometry);
        if (part.geometry.getAttribute('color') && part.material.side === THREE.DoubleSide) {
          const [lo, hi] = yRange(part.geometry);
          minY = Math.min(minY, lo); maxY = Math.max(maxY, hi);
        }
      }
      expect(minY).toBeCloseTo(-1, 1);
      expect(maxY).toBeCloseTo(0, 1);
    }
    for (const build of [forgeIceWings, forgeShieldHeavy, forgeQuiverArcher]) {
      const model = build();
      expect(model.parts.length).toBeGreaterThanOrEqual(2);
      for (const part of model.parts) valid(part.geometry);
    }
  });
});
