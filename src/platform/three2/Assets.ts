import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { generatedEffectSheetUrls, unitPortraitUrls } from '../pixi/AssetManifest';
import { BODIES, GEARS, PROPS, SCENERY, WEAPONS, type BodySpec, type GearId, type GearSpec, type PropId, type PropSpec, type RoleId, type SceneryId, type ScenerySpec, type WeaponId, type WeaponSpec } from './models';
import { calibrateLayout, normalizeParts, skinGeometry, buildSkeleton, createChainRig, type Bounds, type MeshPart, type RigProfile, type SkeletonBones, type SkeletonLayout } from './Rig';
import { forgeBowArcher, forgeCapeFire, forgeCapeLancer, forgeIceWings, forgeQuiverArcher, forgeShieldHeavy, forgeSpearLancer, forgeStaffFire, forgeStaffIce, forgeStaffWind, forgeSwordEnemy, forgeMaceHeavy, type ForgeModel } from './Forge';

export type Effect = keyof typeof generatedEffectSheetUrls;
export type Surface = 'faces' | 'paving' | 'relief' | 'oak';

const surfaces = {
  faces: new URL('../three-shared/textures/faces.webp', import.meta.url).href,
  paving: new URL('../three-shared/textures/paving.webp', import.meta.url).href,
  relief: new URL('../three-shared/textures/relief.webp', import.meta.url).href,
  oak: new URL('../three-shared/textures/oak.webp', import.meta.url).href,
};

export interface RiggedBody {
  group: THREE.Group;
  bones: SkeletonBones;
  skeleton: THREE.Skeleton;
  materials: THREE.Material[];
}

/** 一个 T-pose 身体模型：归一化几何 + 烘焙好的蒙皮权重，每个单位实例化自己的骨架。 */
export class BodyAsset {
  constructor(
    readonly role: RoleId,
    readonly spec: BodySpec,
    readonly parts: MeshPart[],
    readonly layout: SkeletonLayout,
    readonly bounds: Bounds,
    readonly tris: number,
    readonly verts: number,
    readonly source: 'hunyuan' | 'derived',
  ) {}

  createInstance(): RiggedBody {
    const { bones, root, skeleton } = buildSkeleton(this.layout);
    const group = new THREE.Group();
    group.name = `body:${this.role}`;
    group.add(root);
    const materials: THREE.Material[] = [];
    for (const part of this.parts) {
      const material = part.material.clone();
      const mesh = new THREE.SkinnedMesh(part.geometry, material);
      mesh.name = `${this.role}:mesh`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
      mesh.bind(skeleton);
      materials.push(material);
    }
    return { group, bones, skeleton, materials };
  }
}

/** 归一化到模板空间的独立部件（武器握点在原点、披风顶端在 y=0 等）。 */
export interface PartAsset { geometry: THREE.BufferGeometry; material: THREE.Material }
export interface RenderAsset { parts: PartAsset[]; tris: number; origin: 'hunyuan' | 'forge' }

export interface GearAsset { spec: GearSpec; asset: RenderAsset }

/** 实例化刚性挂件：克隆材质（发光染色互不影响），共享几何体。 */
export function instantiateRigid(asset: RenderAsset): { group: THREE.Group; materials: THREE.Material[] } {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  for (const part of asset.parts) {
    const material = part.material.clone();
    const mesh = new THREE.Mesh(part.geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    materials.push(material);
  }
  return { group, materials };
}

function meshPartsFromGltf(root: THREE.Object3D): MeshPart[] {
  root.updateMatrixWorld(true);
  const parts: MeshPart[] = [];
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material;
    // 生成模型没有骨骼，剥离可能残留的无关属性，只保留渲染需要的。
    for (const name of Object.keys(geometry.attributes)) {
      if (!['position', 'normal', 'uv', 'tangent', 'color'].includes(name)) geometry.deleteAttribute(name);
    }
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    parts.push({ geometry, material });
  });
  return parts;
}

function countTriangles(geometry: THREE.BufferGeometry): number {
  const index = geometry.getIndex();
  if (index) return index.count / 3;
  return geometry.getAttribute('position').count / 3;
}

/** 单网格归一化：立直（最长轴→+Y）并按锚点摆放，最大边或高度归一到 1。 */
function canonicalize(geometry: THREE.BufferGeometry, spec: { upright?: boolean; anchor?: 'top' | 'center' | 'bottom'; unit?: 'max' | 'height'; yaw?: number }): THREE.Vector3 {
  if (spec.yaw) geometry.applyMatrix4(new THREE.Matrix4().makeRotationY(spec.yaw));
  let box = new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
  let size = box.getSize(new THREE.Vector3());
  if (spec.upright) {
    if (size.z > size.y * 1.08 && size.z >= size.x) {
      geometry.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
    } else if (size.x > size.y * 1.08 && size.x >= size.z) {
      geometry.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
    }
    box = new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
    size = box.getSize(new THREE.Vector3());
  }
  const center = box.getCenter(new THREE.Vector3());
  const anchor = spec.anchor ?? 'bottom';
  const unit = spec.unit === 'height' ? (size.y || 1) : (Math.max(size.x, size.y, size.z) || 1);
  const scale = 1 / unit;
  const tx = -center.x;
  const ty = anchor === 'top' ? -box.max.y : anchor === 'center' ? -center.y : -box.min.y;
  geometry.applyMatrix4(new THREE.Matrix4().makeScale(scale, scale, scale).multiply(new THREE.Matrix4().makeTranslation(tx, ty, -center.z)));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return size.multiplyScalar(scale);
}

const FORGE_WEAPONS: Partial<Record<WeaponId, (grip: number) => ForgeModel>> = {
  staff_fire: forgeStaffFire, staff_wind: forgeStaffWind, staff_ice: forgeStaffIce, spear_lancer: forgeSpearLancer,
  sword_enemy: forgeSwordEnemy, mace_heavy: forgeMaceHeavy, bow_archer: forgeBowArcher,
};
// 全部武器已有 GLB 后，此处保留全部 Forge 兜底函数（无 url 时自动回退）。
const FORGE_GEARS: Partial<Record<GearId, () => ForgeModel>> = {
  cape_lancer: forgeCapeLancer, cape_fire: forgeCapeFire, ice_wings: forgeIceWings, shield_heavy: forgeShieldHeavy, quiver_archer: forgeQuiverArcher,
};

/** 3D 资源仓库：贴图 / 序列帧 / 头像（与 2D 版同源）+ 混元 GLB 模型 + 程序化兜底挂件。 */
export class Assets {
  private sheets = new Map<Effect, THREE.Texture>();
  private portraits = new Map<string, THREE.Texture>();
  private surfaces = new Map<Surface, THREE.Texture>();
  private bodies = new Map<RoleId, BodyAsset>();
  private weapons = new Map<WeaponId, RenderAsset>();
  private gears = new Map<GearId, GearAsset>();
  private props = new Map<PropId, { geometry: THREE.BufferGeometry; material: THREE.Material }>();
  private scenery = new Map<SceneryId, { geometry: THREE.BufferGeometry; material: THREE.Material }>();
  private forged = new Set<string>();
  private ownedTextures: THREE.Texture[] = [];
  private ownedGeometries: THREE.BufferGeometry[] = [];
  private ownedMaterials: THREE.Material[] = [];
  private loaded = false;
  private tolerant = false;
  private missing = 0;

  async load(progress: (fraction: number) => void, options?: { tolerant?: boolean }): Promise<void> {
    this.tolerant = options?.tolerant ?? false;
    const loader = new THREE.TextureLoader();
    const gltfLoader = new GLTFLoader();
    const sheetKeys = Object.keys(generatedEffectSheetUrls) as Effect[];
    const portraitEntries = Object.entries(unitPortraitUrls);
    const surfaceKeys = Object.keys(surfaces) as Surface[];
    const bodyEntries = Object.entries(BODIES) as [RoleId, BodySpec][];
    const weaponEntries = (Object.entries(WEAPONS) as [WeaponId, WeaponSpec][]).filter(([, spec]) => spec.url);
    const gearEntries = (Object.entries(GEARS) as [GearId, GearSpec][]).filter(([, spec]) => spec.url);
    const propEntries = Object.entries(PROPS) as [PropId, PropSpec][];
    const sceneryEntries = Object.entries(SCENERY) as [SceneryId, ScenerySpec][];
    const total = surfaceKeys.length + sheetKeys.length + portraitEntries.length + bodyEntries.length + weaponEntries.length + gearEntries.length + propEntries.length + sceneryEntries.length;
    let done = 0;
    const tick = (): void => { done++; progress(done / total); };

    const tasks: Promise<void>[] = [];
    for (const key of surfaceKeys) tasks.push((async () => {
      const texture = await loader.loadAsync(surfaces[key]);
      texture.anisotropy = 4;
      if (key === 'relief') texture.channel = 1;
      else texture.colorSpace = THREE.SRGBColorSpace;
      this.surfaces.set(key, texture); this.ownedTextures.push(texture);
      tick();
    })());
    for (const key of sheetKeys) tasks.push((async () => {
      const sheet = await loader.loadAsync(generatedEffectSheetUrls[key]);
      sheet.colorSpace = THREE.SRGBColorSpace;
      sheet.repeat.x = 1 / 8;
      this.sheets.set(key, sheet); this.ownedTextures.push(sheet);
      tick();
    })());
    for (const [id, url] of portraitEntries) tasks.push((async () => {
      const texture = await loader.loadAsync(url);
      texture.colorSpace = THREE.SRGBColorSpace;
      this.portraits.set(id, texture); this.ownedTextures.push(texture);
      tick();
    })());
    for (const [role, spec] of bodyEntries) tasks.push((async () => {
      const gltf = await gltfLoader.loadAsync(spec.url);
      this.bodies.set(role, this.prepareBody(role, spec, gltf.scene));
      tick();
    })());
    for (const [id, spec] of weaponEntries) tasks.push((async () => {
      const gltf = await gltfLoader.loadAsync(spec.url!);
      this.weapons.set(id, this.prepareGlbWeapon(spec, gltf.scene));
      tick();
    })());
    for (const [id, spec] of gearEntries) tasks.push((async () => {
      const gltf = await gltfLoader.loadAsync(spec.url!);
      this.gears.set(id, { spec, asset: this.prepareGlbGear(spec, gltf.scene) });
      tick();
    })());
    for (const [id, spec] of propEntries) tasks.push((async () => {
      const gltf = await gltfLoader.loadAsync(spec.url);
      this.props.set(id, this.prepareProp(spec, gltf.scene));
      tick();
    })());
    for (const [id, spec] of sceneryEntries) tasks.push((async () => {
      const gltf = await gltfLoader.loadAsync(spec.url);
      this.scenery.set(id, this.prepareScenery(spec, gltf.scene));
      tick();
    })());
    const settled = await Promise.allSettled(tasks);
    const failure = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failure) {
      this.missing = settled.filter((r) => r.status === 'rejected').length;
      if (!this.tolerant) throw failure.reason;
      console.warn('[three2] missing assets:', failure.reason);
    }
    // 没有 GLB 的武器 / 服饰由 Forge 生成（与混元 GLB 共用同一套挂载契约）。
    for (const [id, spec] of Object.entries(WEAPONS) as [WeaponId, WeaponSpec][]) {
      if (spec.url) continue;
      const build = FORGE_WEAPONS[id];
      if (!build) throw new Error(`武器 ${id} 既没有 GLB 也没有兜底生成器`);
      const model = build(spec.grip);
      this.weapons.set(id, { parts: model.parts, tris: model.tris, origin: 'forge' });
      this.forged.add(`weapon:${id}`);
    }
    for (const [id, spec] of Object.entries(GEARS) as [GearId, GearSpec][]) {
      if (spec.url) continue;
      const build = FORGE_GEARS[id];
      if (!build) throw new Error(`服饰 ${id} 既没有 GLB 也没有兜底生成器`);
      const model = build();
      const asset: RenderAsset = { parts: model.parts, tris: model.tris, origin: 'forge' };
      this.bindChainIfNeeded(spec, asset);
      this.gears.set(id, { spec, asset });
      this.forged.add(`gear:${id}`);
    }
    for (const [id, spec] of gearEntries) {
      const gear = this.gears.get(id);
      if (gear) this.bindChainIfNeeded(spec, gear.asset);
    }
    this.loaded = true;
  }

  /** 可摆动服饰（披风）在共享几何上烘焙骨骼链权重：模板空间 y∈[-1,0]。 */
  private bindChainIfNeeded(spec: GearSpec, asset: RenderAsset): void {
    if (!spec.chain) return;
    const rig = createChainRig(spec.chain.segments, 1);
    for (const part of asset.parts) rig.bind(part.geometry, 1);
  }

  private prepareBody(role: RoleId, spec: BodySpec, scene: THREE.Object3D): BodyAsset {
    const raw = meshPartsFromGltf(scene);
    if (!raw.length) throw new Error(`模型 ${role} 没有网格`);
    const { parts } = normalizeParts(raw, spec.yaw ?? 0);
    const tris = parts.reduce((sum, p) => sum + countTriangles(p.geometry), 0);
    const verts = parts.reduce((sum, p) => sum + p.geometry.getAttribute('position').count, 0);
    // 多部件身体时把位置拼起来量肩高，单部件直接用。
    const all = new Float32Array(verts * 3);
    let offset = 0;
    for (const part of parts) {
      const pos = part.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) { all[offset++] = pos.getX(i); all[offset++] = pos.getY(i); all[offset++] = pos.getZ(i); }
    }
    const profile: RigProfile = { ...spec.profile };
    const layout = calibrateLayout(all, profile);
    for (const part of parts) {
      skinGeometry(part.geometry, layout);
      const material = part.material as THREE.MeshStandardMaterial;
      material.side = THREE.FrontSide;
      this.ownedMaterials.push(material);
    }
    const bounds = parts.reduce((acc, part) => {
      const b = new THREE.Box3().setFromBufferAttribute(part.geometry.getAttribute('position') as THREE.BufferAttribute);
      return acc.union(b);
    }, new THREE.Box3());
    return new BodyAsset(role, spec, parts, layout, {
      minX: bounds.min.x, maxX: bounds.max.x, minY: bounds.min.y, maxY: bounds.max.y, minZ: bounds.min.z, maxZ: bounds.max.z,
    }, tris, verts, spec.variant ? 'derived' : 'hunyuan');
  }

  private prepareGlbWeapon(spec: WeaponSpec, scene: THREE.Object3D): RenderAsset {
    const raw = meshPartsFromGltf(scene);
    if (!raw.length) throw new Error('武器模型没有网格');
    const geometry = raw[0].geometry;
    canonicalize(geometry, { upright: true, anchor: 'bottom' });
    // 握点移到原点：武器沿 +Y 长度归一到 1，从 y=-grip 延伸到 y=1-grip。
    geometry.translate(0, -spec.grip, 0);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const material = raw[0].material as THREE.MeshStandardMaterial;
    material.side = THREE.FrontSide;
    for (let i = 1; i < raw.length; i++) raw[i].geometry.dispose();
    this.ownedGeometries.push(geometry);
    return { parts: [{ geometry, material }], tris: countTriangles(geometry), origin: 'hunyuan' };
  }

  private prepareGlbGear(spec: GearSpec, scene: THREE.Object3D): RenderAsset {
    const raw = meshPartsFromGltf(scene);
    if (!raw.length) throw new Error('服饰模型没有网格');
    const geometry = raw[0].geometry;
    canonicalize(geometry, { upright: false, anchor: spec.anchor, unit: spec.chain ? 'height' : 'max' });
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const material = raw[0].material as THREE.MeshStandardMaterial;
    for (let i = 1; i < raw.length; i++) raw[i].geometry.dispose();
    this.ownedGeometries.push(geometry);
    return { parts: [{ geometry, material }], tris: countTriangles(geometry), origin: 'hunyuan' };
  }

  private prepareProp(spec: PropSpec, scene: THREE.Object3D): { geometry: THREE.BufferGeometry; material: THREE.Material } {
    const raw = meshPartsFromGltf(scene);
    if (!raw.length) throw new Error('道具模型没有网格');
    const geometry = raw[0].geometry;
    canonicalize(geometry, { upright: false, anchor: 'bottom', yaw: spec.yaw });
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const material = raw[0].material;
    for (let i = 1; i < raw.length; i++) raw[i].geometry.dispose();
    this.ownedGeometries.push(geometry);
    return { geometry, material };
  }

  /** 背景地标：按高度归一（y∈[0,1]）的原始 PBR 几何与材质，缩放交给摆放方。 */
  private prepareScenery(spec: ScenerySpec, scene: THREE.Object3D): { geometry: THREE.BufferGeometry; material: THREE.Material } {
    const raw = meshPartsFromGltf(scene);
    if (!raw.length) throw new Error('背景地标模型没有网格');
    const geometry = raw[0].geometry;
    canonicalize(geometry, { upright: false, anchor: 'bottom', unit: 'height', yaw: spec.yaw });
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const material = raw[0].material as THREE.MeshStandardMaterial;
    material.side = THREE.FrontSide;
    for (let i = 1; i < raw.length; i++) raw[i].geometry.dispose();
    this.ownedGeometries.push(geometry);
    return { geometry, material };
  }

  sheet(key: Effect): THREE.Texture { return this.sheets.get(key)!.clone(); }
  portrait(id: string): THREE.Texture | null { return this.portraits.get(id) ?? null; }
  surface(id: Surface): THREE.Texture { return this.surfaces.get(id)!; }
  body(role: RoleId): BodyAsset {
    const asset = this.bodies.get(role);
    if (!asset) throw new Error(`缺少 3D v2 身体模型：${role}`);
    return asset;
  }
  weapon(id: WeaponId): RenderAsset {
    const asset = this.weapons.get(id);
    if (!asset) throw new Error(`缺少 3D v2 武器模型：${id}`);
    return asset;
  }
  gear(id: GearId): GearAsset {
    const asset = this.gears.get(id);
    if (!asset) throw new Error(`缺少 3D v2 服装模型：${id}`);
    return asset;
  }
  prop(id: PropId): { geometry: THREE.BufferGeometry; material: THREE.Material } {
    const asset = this.props.get(id);
    if (!asset) throw new Error(`缺少 3D v2 道具模型：${id}`);
    return asset;
  }
  hasProp(id: PropId): boolean { return this.props.has(id); }
  sceneryAsset(id: SceneryId): { geometry: THREE.BufferGeometry; material: THREE.Material } {
    const asset = this.scenery.get(id);
    if (!asset) throw new Error(`缺少 3D v2 背景地标模型：${id}`);
    return asset;
  }
  hasScenery(id: SceneryId): boolean { return this.scenery.has(id); }
  get ready(): boolean { return this.loaded; }
  get missingCount(): number { return this.missing; }
  isForged(key: string): boolean { return this.forged.has(key); }
  hasBody(role: RoleId): boolean { return this.bodies.has(role); }
  stats(): { role: RoleId; tris: number; source: 'hunyuan' | 'derived' }[] {
    return [...this.bodies.values()].map((b) => ({ role: b.role, tris: b.tris, source: b.source }));
  }

  dispose(): void {
    this.ownedTextures.forEach((t) => t.dispose()); this.ownedTextures = [];
    this.sheets.forEach((t) => t.dispose()); this.sheets.clear();
    this.portraits.forEach((t) => t.dispose()); this.portraits.clear();
    this.surfaces.forEach((t) => t.dispose()); this.surfaces.clear();
    this.bodies.forEach((b) => b.parts.forEach((p) => { p.geometry.dispose(); (p.material as THREE.Material).dispose(); }));
    this.bodies.clear();
    this.ownedGeometries.forEach((g) => g.dispose()); this.ownedGeometries = [];
    const seenGeo = new Set<THREE.BufferGeometry>(), seenMat = new Set<THREE.Material>();
    for (const asset of [...this.weapons.values(), ...[...this.gears.values()].map((g) => g.asset)]) {
      for (const part of asset.parts) {
        if (!seenGeo.has(part.geometry)) { seenGeo.add(part.geometry); part.geometry.dispose(); }
        if (!seenMat.has(part.material)) { seenMat.add(part.material); part.material.dispose(); }
      }
    }
    this.weapons.clear(); this.gears.clear();
    this.props.forEach((p) => { p.geometry.dispose(); p.material.dispose(); }); this.props.clear();
    this.scenery.forEach((p) => { p.geometry.dispose(); p.material.dispose(); }); this.scenery.clear();
    this.ownedMaterials.forEach((m) => m.dispose()); this.ownedMaterials = [];
  }
}
