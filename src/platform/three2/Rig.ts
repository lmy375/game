import * as THREE from 'three';

/**
 * 3D v2 自动绑定：把混元生成的 T 字静态网格绑成可动骨骼。
 *
 * 生成模型没有骨架，所以这里做两件事：
 * 1) 按 T-pose 的标准化比例（身高归一到 1）搭一套 17 根骨骼的人形骨架，
 *    肩高与臂展从网格本身量出来，其余关节由 manifest 的 profile 给出；
 * 2) 沿骨骼轴做分区域平滑权重（躯干竖向链、手臂横向链、腿部分左右竖向链），
 *    每个顶点最多 4 个骨骼权重，肩/肘/腕/胯/膝/踝/颈都是过渡带，不会撕裂。
 */

export const BONE_NAMES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'upperArmR', 'foreArmR', 'handR',
  'upperArmL', 'foreArmL', 'handL',
  'thighR', 'shinR', 'footR',
  'thighL', 'shinL', 'footL',
] as const;
export type BoneName = (typeof BONE_NAMES)[number];
export type SkeletonBones = Record<BoneName, THREE.Bone>;

const BI: Record<BoneName, number> = Object.fromEntries(BONE_NAMES.map((name, i) => [name, i])) as Record<BoneName, number>;

export interface RigProfile {
  /** 关节相对肩高（armY）的纵向偏移：肩高本身从 T-pose 网格量出（|x|>0.3 的顶点高度中位数）。 */
  chestGap: number; waistGap: number; hipGap: number; neckGap: number; headGap: number;
  /** 膝、踝的绝对标准化高度（0 = 脚底，1 = 头顶）。 */
  kneeY: number; ankleY: number;
  /** 肩关节与胯关节的横向偏移（标准化长度）。 */
  shoulderX: number; hipX: number;
  /** T-pose 手臂带在肩高上下的容差：袖子/护肩垂坠越大，bandDown 越大。 */
  armBandUp: number; armBandDown: number;
}

export interface SkeletonLayout extends RigProfile {
  /** 从网格量出的肩高、臂展（指尖 |x|）、肘与腕位置，以及换算后的绝对关节高度。 */
  armY: number; reach: number; elbowX: number; wristX: number;
  chestY: number; waistY: number; hipY: number; neckY: number; headY: number;
}

/** 常见比例：Q 版 2.2~2.5 头身，肩高约 0.50，头占上半身近一半；重甲把肩/胯加宽、头略压低。 */
export const CHIBI_PROFILE: RigProfile = {
  chestGap: 0.055, waistGap: 0.105, hipGap: 0.175, neckGap: 0.064, headGap: 0.03,
  kneeY: 0.17, ankleY: 0.052, shoulderX: 0.108, hipX: 0.055, armBandUp: 0.056, armBandDown: 0.078,
};

export const BULKY_PROFILE: RigProfile = {
  chestGap: 0.058, waistGap: 0.104, hipGap: 0.166, neckGap: 0.056, headGap: 0.028,
  kneeY: 0.162, ankleY: 0.052, shoulderX: 0.136, hipX: 0.07, armBandUp: 0.06, armBandDown: 0.082,
};

export const SLENDER_PROFILE: RigProfile = {
  chestGap: 0.054, waistGap: 0.104, hipGap: 0.176, neckGap: 0.066, headGap: 0.031,
  kneeY: 0.172, ankleY: 0.052, shoulderX: 0.104, hipX: 0.052, armBandUp: 0.052, armBandDown: 0.074,
};

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const sstep = (v: number, a: number, b: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** 标准化后的顶点位置（x 向右为角色左侧，y 向上，z 朝向镜头）。 */
export interface Bounds { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number; }

/**
 * 度量 T-pose：肩高取远离躯干的顶点（|x| > 0.3）的高度中位数，
 * 臂展取 |x| 的 99.5 分位，避免个别飘带/发丝把手臂拉长。
 */
export function calibrateLayout(positions: Float32Array | number[], profile: RigProfile): SkeletonLayout {
  const count = Math.floor(positions.length / 3);
  const armHeights: number[] = [];
  const reach: number[] = [];
  for (let i = 0; i < count; i++) {
    const x = Math.abs(positions[i * 3]), y = positions[i * 3 + 1];
    if (x > 0.3) armHeights.push(y);
    reach.push(x);
  }
  armHeights.sort((a, b) => a - b);
  reach.sort((a, b) => a - b);
  // 只有模型确实伸出了手臂才采信测量值，否则退回 Q 版默认肩高。
  const armY = armHeights.length > 24
    ? armHeights[Math.floor(armHeights.length * 0.5)]
    : 0.505;
  const measuredReach = reach.length ? reach[Math.floor((reach.length - 1) * 0.995)] : profile.shoulderX + 0.2;
  const span = Math.max(0.16, measuredReach - profile.shoulderX);
  return {
    ...profile,
    armY,
    reach: measuredReach,
    elbowX: profile.shoulderX + span * 0.46,
    wristX: profile.shoulderX + span * 0.8,
    chestY: armY - profile.chestGap,
    waistY: armY - profile.waistGap,
    hipY: armY - profile.hipGap,
    neckY: armY + profile.neckGap,
    headY: armY + profile.neckGap + profile.headGap,
  };
}

/** 每顶点最多 4 根骨骼的平滑权重。返回 [骨骼索引, 权重] 交错数组和有效数量。 */
export function humanoidWeights(x: number, y: number, z: number, L: SkeletonLayout, out: number[]): number {
  void z;
  const ax = Math.abs(x);
  // ---- 手臂：肩高附近的水平带 × 越过肩关节的横向渐变 ----
  // Q 版大手的手指会张开到手臂轴上下 ±0.09 之外，所以越靠近肘/腕，带子越宽：
  // 肩部保持窄带（不误抓头发/躯干侧面），过了肘关节的顶点一定是手臂。
  const beyond = sstep(ax, L.shoulderX * 1.15, L.elbowX);
  const bandDown = L.armBandDown + 0.105 * beyond;
  const bandUp = L.armBandUp + 0.105 * beyond;
  const band = sstep(y, L.armY - bandDown, L.armY - bandDown + 0.04) *
    (1 - sstep(y, L.armY + bandUp - 0.035, L.armY + bandUp));
  const reachRamp = sstep(ax, L.shoulderX * 0.86, L.shoulderX + 0.044);
  const armGate = band * reachRamp;

  const armBlend = 0.036;
  const elbowBlend = sstep(ax, L.elbowX - armBlend, L.elbowX + armBlend);
  const wristBlend = sstep(ax, L.wristX - armBlend * 0.55, L.wristX + armBlend * 0.55);
  const wUpper = 1 - elbowBlend;
  const wFore = elbowBlend * (1 - wristBlend);
  const wHand = wristBlend;

  // ---- 腿：胯关节以下，按左右分开，竖向膝/踝过渡 ----
  const legGate = 1 - sstep(y, L.hipY - 0.04, L.hipY + 0.05);
  const kneeBlend = sstep(y, L.kneeY - 0.03, L.kneeY + 0.03);
  const ankleBlend = sstep(y, L.ankleY - 0.026, L.ankleY + 0.026);
  // 高度向上为正：高于膝 → 大腿，膝与踝之间 → 小腿，低于踝 → 脚。
  const wThigh = kneeBlend;
  const wShin = (1 - kneeBlend) * ankleBlend;
  const wFoot = (1 - kneeBlend) * (1 - ankleBlend);
  const leftShare = sstep(x, -0.022, 0.022);

  // ---- 躯干：胯 → 腰 → 胸 → 颈 → 头 ----
  const tb = 0.032;
  const waistBlend = sstep(y, L.waistY - tb, L.waistY + tb);
  const chestBlend = sstep(y, L.chestY - tb, L.chestY + tb);
  const neckBlend = sstep(y, L.neckY - 0.024, L.neckY + 0.024);
  const headBlend = sstep(y, L.headY - 0.024, L.headY + 0.024);
  const wHips = 1 - waistBlend;
  const wSpine = waistBlend * (1 - chestBlend);
  const wChest = chestBlend * (1 - neckBlend);
  const wNeck = neckBlend * (1 - headBlend);
  const wHead = headBlend;

  const torso = (1 - legGate) * (1 - armGate);
  const legs = legGate * (1 - armGate);

  out.length = 0;
  const add = (bone: BoneName, weight: number): void => {
    if (weight > 1e-4) { out.push(BI[bone], weight); }
  };
  add('hips', torso * wHips);
  add('spine', torso * wSpine);
  add('chest', torso * wChest);
  add('neck', torso * wNeck);
  add('head', torso * wHead);

  const armR = armGate;
  add('upperArmR', armR * wUpper * (1 - leftShare));
  add('foreArmR', armR * wFore * (1 - leftShare));
  add('handR', armR * wHand * (1 - leftShare));
  add('upperArmL', armR * wUpper * leftShare);
  add('foreArmL', armR * wFore * leftShare);
  add('handL', armR * wHand * leftShare);

  add('thighR', legs * wThigh * (1 - leftShare));
  add('shinR', legs * wShin * (1 - leftShare));
  add('footR', legs * wFoot * (1 - leftShare));
  add('thighL', legs * wThigh * leftShare);
  add('shinL', legs * wShin * leftShare);
  add('footL', legs * wFoot * leftShare);

  // 只保留权重最大的 4 根骨骼并归一化。
  const pairs: { b: number; w: number }[] = [];
  for (let i = 0; i < out.length; i += 2) pairs.push({ b: out[i], w: out[i + 1] });
  pairs.sort((a, b) => b.w - a.w);
  const top = pairs.slice(0, 4);
  const total = top.reduce((sum, p) => sum + p.w, 0) || 1;
  out.length = 0;
  for (const p of top) out.push(p.b, p.w / total);
  return top.length;
}

/** 在归一化空间里写出每根骨骼的静止位置（T-pose，角色朝 +Z）。 */
export function boneRestPositions(L: SkeletonLayout): Record<BoneName, [number, number, number]> {
  return {
    hips: [0, L.hipY, 0],
    spine: [0, L.waistY, 0],
    chest: [0, L.chestY, 0],
    neck: [0, L.neckY, 0],
    head: [0, L.headY, 0],
    upperArmR: [-L.shoulderX, L.armY, 0],
    foreArmR: [-L.elbowX, L.armY, 0],
    handR: [-L.wristX, L.armY, 0],
    upperArmL: [L.shoulderX, L.armY, 0],
    foreArmL: [L.elbowX, L.armY, 0],
    handL: [L.wristX, L.armY, 0],
    thighR: [-L.hipX, L.hipY, 0],
    shinR: [-L.hipX * 1.03, L.kneeY, 0.006],
    footR: [-L.hipX * 1.06, L.ankleY, 0.008],
    thighL: [L.hipX, L.hipY, 0],
    shinL: [L.hipX * 1.03, L.kneeY, 0.006],
    footL: [L.hipX * 1.06, L.ankleY, 0.008],
  };
}

const PARENTS: Record<BoneName, BoneName | null> = {
  hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  upperArmR: 'chest', foreArmR: 'upperArmR', handR: 'foreArmR',
  upperArmL: 'chest', foreArmL: 'upperArmL', handL: 'foreArmL',
  thighR: 'hips', shinR: 'thighR', footR: 'shinR',
  thighL: 'hips', shinL: 'thighL', footL: 'shinL',
};

/** 用局部坐标增量搭骨架（骨骼位置相对父骨骼，静止旋转为零）。返回 [骨骼表, 根节点]。 */
export function buildSkeleton(L: SkeletonLayout): { bones: SkeletonBones; root: THREE.Group; skeleton: THREE.Skeleton; rest: Record<BoneName, [number, number, number]> } {
  const rest = boneRestPositions(L);
  const bones = {} as SkeletonBones;
  const root = new THREE.Group();
  root.name = 'rig';
  for (const name of BONE_NAMES) {
    const bone = new THREE.Bone();
    bone.name = name;
    bones[name] = bone;
  }
  for (const name of BONE_NAMES) {
    const parentName = PARENTS[name];
    const parent = parentName ? bones[parentName] : root;
    const [px, py, pz] = parentName ? rest[parentName] : [0, 0, 0];
    const [x, y, z] = rest[name];
    bones[name].position.set(x - px, y - py, z - pz);
    parent.add(bones[name]);
  }
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(BONE_NAMES.map((name) => bones[name]));
  return { bones, root, skeleton, rest };
}

/** 几何体归一化：把每个网格烘焙到世界矩阵、对齐中心与脚底、统一身高为 1。 */
export interface MeshPart { geometry: THREE.BufferGeometry; material: THREE.Material; }

export function measureBounds(parts: MeshPart[]): THREE.Box3 {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const part of parts) {
    const pos = part.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i));
  }
  return box;
}

/**
 * 归一化到「身高 1、脚底 y=0、水平居中、面朝 +Z」。
 * yaw 用于修正个别模型导出时的朝向偏差（绕 Y 轴旋转，弧度）。
 */
export function normalizeParts(parts: MeshPart[], yaw = 0): { parts: MeshPart[]; bounds: Bounds; height: number } {
  const yawMatrix = new THREE.Matrix4().makeRotationY(yaw);
  const out = parts.map((part) => {
    const geometry = part.geometry.clone();
    geometry.applyMatrix4(yawMatrix);
    return { geometry, material: part.material };
  });
  const box = measureBounds(out);
  const size = box.getSize(new THREE.Vector3());
  const height = Math.max(1e-5, size.y);
  const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const normalize = new THREE.Matrix4()
    .makeScale(1 / height, 1 / height, 1 / height)
    .multiply(new THREE.Matrix4().makeTranslation(-cx, -box.min.y, -cz));
  for (const part of out) {
    part.geometry.applyMatrix4(normalize);
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
  const bounds = measureBounds(out);
  return {
    parts: out,
    bounds: { minX: bounds.min.x, maxX: bounds.max.x, minY: bounds.min.y, maxY: bounds.max.y, minZ: bounds.min.z, maxZ: bounds.max.z },
    height,
  };
}

/** 给一份归一化几何写入 skinIndex / skinWeight，同一角色的所有实例共用。 */
export function skinGeometry(geometry: THREE.BufferGeometry, L: SkeletonLayout): { maxInfluences: number } {
  const pos = geometry.getAttribute('position');
  const count = pos.count;
  const index = new Uint16Array(count * 4);
  const weight = new Float32Array(count * 4);
  const scratch: number[] = [];
  let maxInfluences = 0;
  for (let i = 0; i < count; i++) {
    const n = humanoidWeights(pos.getX(i), pos.getY(i), pos.getZ(i), L, scratch);
    maxInfluences = Math.max(maxInfluences, n);
    for (let k = 0; k < n; k++) {
      index[i * 4 + k] = scratch[k * 2];
      weight[i * 4 + k] = scratch[k * 2 + 1];
    }
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
  return { maxInfluences };
}

/**
 * 次级骨骼链（披风/冰翼等可摆动的服装挂件）：从原点沿 -Y 垂下 count 节，
 * 权重按 y 在相邻两节间平滑过渡，最顶一节在原点上方一点点。
 */
export interface ChainRig {
  root: THREE.Bone;
  bones: THREE.Bone[];
  skeleton: THREE.Skeleton;
  bind(geometry: THREE.BufferGeometry, length: number, swayAxis?: 'x' | 'z'): void;
}

export function createChainRig(segments: number, length: number): ChainRig {
  const root = new THREE.Bone();
  root.name = 'chainRoot';
  const bones: THREE.Bone[] = [];
  let parent: THREE.Bone = root;
  const step = length / segments;
  for (let i = 0; i < segments; i++) {
    const bone = new THREE.Bone();
    bone.name = `chain${i}`;
    bone.position.y = i === 0 ? 0 : -step;
    parent.add(bone);
    bones.push(bone);
    parent = bone;
  }
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  return {
    root, bones, skeleton,
    bind(geometry, chainLength) {
      const pos = geometry.getAttribute('position');
      const count = pos.count;
      const skinIndex = new Uint16Array(count * 4);
      const skinWeight = new Float32Array(count * 4);
      // 顶点在挂件归一化空间：y ∈ [-chainLength, 0]（0 为悬挂点），按高度落到骨节上。
      const smooth = (v: number, a: number, b: number): number => {
        const t = clamp01((v - a) / (b - a));
        return t * t * (3 - 2 * t);
      };
      for (let i = 0; i < count; i++) {
        const y = pos.getY(i);
        // along: 0 = 顶部（root），1 = 底端
        const along = clamp01(-y / Math.max(1e-5, chainLength));
        // 每节骨骼控制 [i/segments, (i+1)/segments] 的纵向区间，区间之间 0.45 节的混合带宽。
        const scaled = along * segments; // 0..segments
        const first = Math.min(segments - 1, Math.max(0, Math.floor(scaled - 0.25)));
        const blend = smooth(scaled, first + 0.25, first + 0.75);
        // blend 表示「从 first 交给 next」的比例
        const next = Math.min(segments - 1, first + 1);
        const wFirst = next === first ? 1 : 1 - blend;
        const wNext = next === first ? 0 : blend;
        // 顶部区间略挂到 root 位置（骨骼 first 本身就在原点附近），无需额外骨骼
        skinIndex[i * 4] = first;
        skinWeight[i * 4] = wFirst;
        skinIndex[i * 4 + 1] = next;
        skinWeight[i * 4 + 1] = wNext;
      }
      geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
      geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
    },
  };
}

/** 供测试/调试：读取某个顶点的主导骨骼名。 */
export function dominantBone(x: number, y: number, z: number, L: SkeletonLayout): BoneName {
  const scratch: number[] = [];
  const n = humanoidWeights(x, y, z, L, scratch);
  let best = 0, bestW = -1;
  for (let k = 0; k < n; k++) if (scratch[k * 2 + 1] > bestW) { bestW = scratch[k * 2 + 1]; best = scratch[k * 2]; }
  return BONE_NAMES[best];
}
