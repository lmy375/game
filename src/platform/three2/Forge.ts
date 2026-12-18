import * as THREE from 'three';

/**
 * 3D v2 的程序化兜底模型（混元每日额度之外的武器 / 服饰）。
 * 输出契约与混元 GLB 完全一致：
 *  - 武器：竖直 +Y，长度归一到 1，握点在 y=0（从 -grip 延伸到 1-grip）；
 *  - 披风：顶端在 y=0、底端在 y=-1（供 Rig.createChainRig 烘焙摆骨权重）；
 *  - 挂件：按 anchor 归一化到最大边 = 1。
 * 全部用低面数几何 + 顶点色 / 少量材质，风格与低面数道具统一。
 */

export interface ForgePart { geometry: THREE.BufferGeometry; material: THREE.Material }
export interface ForgeModel { parts: ForgePart[]; tris: number }

function triCount(geometry: THREE.BufferGeometry): number {
  const index = geometry.getIndex();
  if (index) return index.count / 3;
  return geometry.getAttribute('position').count / 3;
}

const MATS = new Map<string, THREE.Material>();
function mat(key: string, color: number, metalness: number, roughness: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.Material {
  const existing = MATS.get(key);
  if (existing) return existing;
  const material = new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  MATS.set(key, material);
  return material;
}
const metal = (color: number, roughness = 0.34): THREE.Material => mat(`m${color}:${roughness}`, color, 0.82, roughness);
const glow = (color: number, intensity = 1.6): THREE.Material => mat(`g${color}:${intensity}`, color, 0.1, 0.3, { emissive: color, emissiveIntensity: intensity });
const cloth = (color: number, roughness = 0.82): THREE.Material => mat(`c${color}:${roughness}`, color, 0.04, roughness);
const wood = (color: number): THREE.Material => mat(`w${color}`, color, 0.08, 0.74);

function place<T extends THREE.BufferGeometry>(geometry: T, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): T {
  geometry.scale(sx, sy, sz);
  if (rx) geometry.rotateX(rx);
  if (ry) geometry.rotateY(ry);
  if (rz) geometry.rotateZ(rz);
  geometry.translate(x, y, z);
  return geometry;
}

const cyl = (rTop: number, rBot: number, h: number, seg = 10): THREE.CylinderGeometry => new THREE.CylinderGeometry(rTop, rBot, h, seg, 1);
const cone = (r: number, h: number, seg = 6): THREE.ConeGeometry => new THREE.ConeGeometry(r, h, seg, 1);
const box = (w: number, h: number, d: number): THREE.BoxGeometry => new THREE.BoxGeometry(w, h, d);
const ball = (r: number, seg = 10): THREE.SphereGeometry => new THREE.SphereGeometry(r, seg, Math.max(6, Math.floor(seg * 0.7)));
const gem = (r: number): THREE.OctahedronGeometry => new THREE.OctahedronGeometry(r, 0);
const torus = (r: number, tube: number, arc = Math.PI * 2, seg = 16): THREE.TorusGeometry => new THREE.TorusGeometry(r, tube, 6, seg, arc);

function finish(parts: ForgePart[]): ForgeModel {
  return { parts, tris: parts.reduce((sum, p) => sum + triCount(p.geometry), 0) };
}

// ------------------------------------------------------------------ 武器
// 握点在 y=0；每把武器长度 1（从 -grip 到 1-grip）。

export function forgeStaffFire(grip = 0.28): ForgeModel {
  const parts: ForgePart[] = [];
  parts.push({ geometry: place(cyl(0.021, 0.026, 0.8, 8), 0, 0.12, 0), material: wood(0x4a2c22) });
  for (const y of [-0.28, 0.38, 0.46]) parts.push({ geometry: place(cyl(0.034, 0.034, 0.03, 10), 0, y, 0), material: metal(0xd8a94a) });
  parts.push({ geometry: place(ball(0.032, 8), 0, -0.29, 0), material: metal(0xd8a94a) });
  // 金爪托：一个不闭合的环 + 两侧火焰尖
  parts.push({ geometry: place(torus(0.088, 0.02, Math.PI * 1.55, 18), 0, 0.615, 0, 0, 0, -Math.PI * 0.275), material: metal(0xe0b352) });
  parts.push({ geometry: place(cone(0.03, 0.1, 5), -0.1, 0.652, 0, 0, 0, 0.5), material: metal(0xe0b352) });
  parts.push({ geometry: place(cone(0.03, 0.1, 5), 0.1, 0.652, 0, 0, 0, -0.5), material: metal(0xe0b352) });
  parts.push({ geometry: place(gem(0.07), 0, 0.615, 0.012, 0, 0, 0, 0.82, 1.22, 0.82), material: glow(0xff6a1a) });
  parts.push({ geometry: place(gem(0.036), 0, 0.615, 0.04, 0, 0, 0, 0.8, 1.2, 0.6), material: glow(0xffd166, 2.2) });
  void grip;
  return finish(parts);
}

export function forgeStaffWind(grip = 0.28): ForgeModel {
  const parts: ForgePart[] = [];
  parts.push({ geometry: place(cyl(0.02, 0.025, 0.8, 8), 0, 0.12, 0), material: wood(0x8a6a2c) });
  for (const y of [-0.28, 0.4, 0.48]) parts.push({ geometry: place(cyl(0.032, 0.032, 0.028, 10), 0, y, 0), material: metal(0xe0c060) });
  parts.push({ geometry: place(ball(0.03, 8), 0, -0.29, 0), material: metal(0xe0c060) });
  // 弯月金冠 + 翠玉风晶（斜置的八面晶，避免正对镜头的平面白块）+ 玉叶
  parts.push({ geometry: place(torus(0.095, 0.019, Math.PI * 1.25, 18), 0, 0.635, 0, 0, 0, Math.PI * 0.875), material: metal(0xe6c565) });
  parts.push({ geometry: place(gem(0.062), 0, 0.635, 0.03, 0, Math.PI / 4, 0.32, 0.82, 1.24, 0.82), material: glow(0x22c896, 1.15) });
  parts.push({ geometry: place(gem(0.03), 0, 0.635, 0.055, 0, Math.PI / 4, -0.3, 0.8, 1.2, 0.7), material: glow(0x8fffe0, 1.45) });
  parts.push({ geometry: place(gem(0.03), -0.085, 0.555, 0, 0, 0, 0.9, 0.7, 1.5, 0.5), material: metal(0x5fcf9a, 0.5) });
  parts.push({ geometry: place(gem(0.03), 0.085, 0.555, 0, 0, 0, -0.9, 0.7, 1.5, 0.5), material: metal(0x5fcf9a, 0.5) });
  void grip;
  return finish(parts);
}

export function forgeStaffIce(grip = 0.27): ForgeModel {
  const parts: ForgePart[] = [];
  parts.push({ geometry: place(cyl(0.017, 0.022, 0.72, 8), 0, 0.11, 0), material: metal(0xc9d7e8, 0.36) });
  for (const y of [-0.27, 0.35, 0.43, 0.5]) parts.push({ geometry: place(cyl(0.03, 0.03, 0.026, 10), 0, y, 0), material: metal(0xe8f1fb, 0.25) });
  parts.push({ geometry: place(gem(0.03), 0, -0.27, 0), material: glow(0x8fe0ff, 1.2) });
  // 雪花：中心主晶 + 四向冰晶臂
  parts.push({ geometry: place(gem(0.056), 0, 0.6, 0, 0, 0, 0, 0.8, 1.22, 0.8), material: glow(0x7fdcff, 1.5) });
  parts.push({ geometry: place(gem(0.032), 0, 0.6, 0.032, 0, 0, 0, 0.8, 1.2, 0.6), material: glow(0xe8fbff, 2.4) });
  for (const [angle, radius] of [[0, 0.085], [Math.PI / 2, 0.085], [Math.PI / 4, 0.08], [-Math.PI / 4, 0.08]] as const) {
    const x = Math.sin(angle) * radius, y = 0.6 + Math.cos(angle) * radius;
    parts.push({ geometry: place(gem(0.026), x, y, 0, 0, 0, -angle, 0.55, 1.45, 0.55), material: glow(0xa8e8ff, 1.3) });
  }
  parts.push({ geometry: place(torus(0.078, 0.012, Math.PI * 2, 20), 0, 0.6, 0), material: metal(0xdceaf8, 0.3) });
  void grip;
  return finish(parts);
}

export function forgeSpearLancer(grip = 0.36): ForgeModel {
  const parts: ForgePart[] = [];
  parts.push({ geometry: place(cyl(0.02, 0.024, 0.78, 8), 0, 0.05, 0), material: wood(0x1f3a78) });
  for (const y of [-0.34, 0.02, 0.42]) parts.push({ geometry: place(cyl(0.03, 0.03, 0.03, 10), 0, y, 0), material: metal(0xd6dee8) });
  parts.push({ geometry: place(ball(0.028, 8), 0, -0.36, 0), material: metal(0xd6dee8) });
  // 叶形枪头 + 蓝晶 + 红缨
  parts.push({ geometry: place(cyl(0.034, 0.046, 0.05, 8), 0, 0.44, 0), material: metal(0xe2c06a) });
  parts.push({ geometry: place(gem(0.058), 0, 0.545, 0, 0, 0, 0, 0.66, 1.55, 0.16), material: metal(0xdbe6f2, 0.22) });
  parts.push({ geometry: place(gem(0.024), 0, 0.5, 0.02, 0, 0, 0, 0.7, 1.25, 0.5), material: glow(0x64a0ff, 1.5) });
  parts.push({ geometry: place(cone(0.045, 0.15, 7), 0.018, 0.4, -0.02, 0, 0, 0.35), material: cloth(0x3b6fd6, 0.6) });
  void grip;
  return finish(parts);
}

export function forgeSwordEnemy(grip = 0.15): ForgeModel {
  const parts: ForgePart[] = [];
  parts.push({ geometry: place(cyl(0.026, 0.03, 0.2, 8), 0, -0.05, 0), material: cloth(0x4a1f1a, 0.9) });
  parts.push({ geometry: place(ball(0.036, 8), 0, -0.15, 0), material: metal(0x8a6a3c) });
  parts.push({ geometry: place(box(0.2, 0.04, 0.06), 0, 0.055, 0), material: metal(0x9a744a, 0.5) });
  parts.push({ geometry: place(gem(0.032), 0, 0.055, 0.035, 0, 0, 0, 0.9, 0.9, 0.6), material: glow(0xd83a2a, 1.4) });
  // 宽刃锯齿黑铁大剑：主刃 + 两侧缺刻 + 剑尖
  parts.push({ geometry: place(box(0.105, 0.62, 0.024), 0, 0.37, 0), material: metal(0x474c56, 0.42) });
  parts.push({ geometry: place(box(0.06, 0.28, 0.03), 0, 0.39, 0), material: metal(0x5c626e, 0.36) });
  parts.push({ geometry: place(cone(0.075, 0.14, 4), 0, 0.75, 0, 0, Math.PI / 4, 0, 1, 1, 0.24), material: metal(0x474c56, 0.42) });
  for (const [x, y, r] of [[-0.064, 0.44, 0.3], [0.064, 0.55, -0.3], [-0.064, 0.64, 0.15]] as const) {
    parts.push({ geometry: place(box(0.03, 0.06, 0.02), x, y, 0, 0, 0, r), material: metal(0x2e323a, 0.5) });
  }
  void grip;
  return finish(parts);
}

export function forgeMaceHeavy(grip = 0.2): ForgeModel {
  const parts: ForgePart[] = [];
  parts.push({ geometry: place(cyl(0.027, 0.033, 0.68, 8), 0, 0.145, 0), material: metal(0x33363d, 0.5) });
  for (let i = 0; i < 4; i++) parts.push({ geometry: place(cyl(0.035, 0.035, 0.033, 8), 0, -0.16 + i * 0.065, 0), material: cloth(0x3a1f1c, 0.92) });
  parts.push({ geometry: place(cone(0.034, 0.07, 6), 0, -0.21, 0, Math.PI), material: metal(0x8a6a3c, 0.45) });
  // 锤头：黑铁球 + 尖刺 + 青铜箍
  const headY = 0.63;
  parts.push({ geometry: place(ball(0.104, 12), 0, headY, 0), material: metal(0x2c2f36, 0.48) });
  parts.push({ geometry: place(torus(0.102, 0.013, Math.PI * 2, 18), 0, headY, 0, Math.PI / 2), material: metal(0x8a6a3c, 0.45) });
  const dirs: [number, number, number][] = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7]];
  for (const [dx, dy, dz] of dirs) {
    const spike = cone(0.031, 0.095, 6);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
    spike.applyQuaternion(q);
    spike.translate(dx * 0.132, headY + dy * 0.132, dz * 0.132);
    parts.push({ geometry: spike, material: metal(0x3a3e46, 0.42) });
  }
  void grip;
  return finish(parts);
}

export function forgeBowArcher(grip = 0.5): ForgeModel {
  const parts: ForgePart[] = [];
  // 弓臂：沿 Y 轴上下对称，弓腹朝 +Z 鼓出（瞄准方向），弓弦在 -Z 侧
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.488, -0.02), new THREE.Vector3(0, -0.32, 0.11), new THREE.Vector3(0, 0, 0.17),
    new THREE.Vector3(0, 0.32, 0.11), new THREE.Vector3(0, 0.488, -0.02),
  ]);
  parts.push({ geometry: new THREE.TubeGeometry(curve, 20, 0.021, 6, false), material: wood(0x8a5a2c) });
  // 握把缠皮 + 金饰
  parts.push({ geometry: place(cyl(0.03, 0.03, 0.14, 8), 0, 0, 0.17, Math.PI / 2), material: cloth(0x2f5a3c, 0.9) });
  for (const y of [-0.09, 0.09]) parts.push({ geometry: place(cyl(0.026, 0.026, 0.022, 8), 0, y, 0.166, Math.PI / 2), material: metal(0xe0c060, 0.35) });
  for (const y of [-0.32, 0.32]) parts.push({ geometry: place(torus(0.032, 0.012, Math.PI * 2, 10), 0, y, 0.11, 0, 0, Math.PI / 2), material: metal(0xd8b24c, 0.4) });
  // 弓弦
  const string = new THREE.CylinderGeometry(0.0045, 0.0045, 0.976, 5);
  string.translate(0, 0, -0.02);
  parts.push({ geometry: string, material: mat('string', 0xe8e2cf, 0.0, 0.7) });
  for (const y of [-0.488, 0.488]) parts.push({ geometry: place(ball(0.024, 8), 0, y, -0.02), material: metal(0xd8b24c, 0.4) });
  void grip;
  return finish(parts);
}

// ------------------------------------------------------------------ 服饰 / 挂件
// 披风：顶端在 y=0、垂到 y=-1；用网格片 + 顶点色画出布料与金边，供骨骼链蒙皮。

function capeGeometry(widthTop: number, widthHem: number, depth: number, color: number, trim: number, hemTrim = true): THREE.BufferGeometry {
  const nu = 12, nv = 16;
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const base = new THREE.Color(color), gold = new THREE.Color(trim);
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    const half = (widthTop + (widthHem - widthTop) * Math.pow(v, 1.25)) * 0.5;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, s = u * 2 - 1;
      const wrap = Math.sin(Math.PI * u);
      const ripple = Math.sin(u * 13 + v * 2.2) * 0.016 * v + Math.sin(u * 7 - v * 4) * 0.008 * v;
      const x = s * half;
      const y = -v;
      const z = -depth * (0.35 + 0.65 * v) * (0.55 + 0.45 * wrap) + ripple - 0.05 * s * s * (1 - v);
      positions.push(x, y, z);
      const edge = u < 0.06 || u > 0.94;
      const isTrim = hemTrim && (v > 0.93 || edge) && v > 0.04;
      const c = isTrim ? gold : base;
      const shade = 0.82 + 0.18 * wrap + 0.08 * Math.sin(v * 9 + u * 6);
      colors.push(c.r * shade, c.g * shade, c.b * shade);
    }
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
const capeMat = (): THREE.Material => mat('cape', 0xffffff, 0.02, 0.86, { vertexColors: true, side: THREE.DoubleSide });

/** 蓝金骑士披风（枪兵）：高领 + 披肩。 */
export function forgeCapeLancer(): ForgeModel {
  const parts: ForgePart[] = [];
  parts.push({ geometry: capeGeometry(0.56, 0.94, 0.24, 0x2a4a9c, 0xe6c265), material: capeMat() });
  // 立领：半个环面，开口朝前
  const collar = new THREE.TorusGeometry(0.17, 0.035, 6, 14, Math.PI * 1.25);
  collar.rotateX(-Math.PI / 2);
  collar.rotateY(Math.PI * 0.875);
  collar.scale(1.25, 1.4, 1);
  collar.translate(0, 0.02, -0.055);
  parts.push({ geometry: collar, material: cloth(0x21408a, 0.7) });
  // 金色搭扣
  parts.push({ geometry: place(ball(0.04, 8), -0.13, 0.01, 0.02), material: metal(0xe6c265, 0.36) });
  parts.push({ geometry: place(ball(0.04, 8), 0.13, 0.01, 0.02), material: metal(0xe6c265, 0.36) });
  return finish(parts);
}

/** 火法师的赤红金纹披肩。 */
export function forgeCapeFire(): ForgeModel {
  const parts: ForgePart[] = [];
  parts.push({ geometry: capeGeometry(0.54, 0.86, 0.2, 0x9c1f1c, 0xe8b24a), material: capeMat() });
  parts.push({ geometry: place(cyl(0.175, 0.19, 0.075, 14), 0, 0.01, -0.03, 0.18), material: cloth(0x7a1518, 0.72) });
  parts.push({ geometry: place(gem(0.036), 0, 0.02, 0.1, 0, 0, 0, 1, 1, 0.5), material: glow(0xff8a2a, 1.5) });
  return finish(parts);
}

/** 冰法师的六片冰晶冰翼背饰（中心锚点）。 */
export function forgeIceWings(): ForgeModel {
  const parts: ForgePart[] = [];
  const ice = glow(0x8fdcff, 1.25);
  const iceLight = glow(0xd8f4ff, 2.0);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const angle = 0.45 + i * 0.42; // 从斜上到水平展开
      const length = 0.42 - i * 0.07;
      const shard = gem(0.09);
      shard.scale(0.36, length / 0.18, 0.22);
      shard.rotateZ(side * (Math.PI / 2 - angle) + side * Math.PI);
      shard.translate(side * (0.16 + 0.12 * i), 0.05 + 0.04 * (2 - i) - 0.12 * i, -0.02 - 0.02 * i);
      parts.push({ geometry: shard, material: i === 1 ? iceLight : ice });
    }
  }
  parts.push({ geometry: place(gem(0.1), 0, 0, -0.03, 0, 0, 0, 0.6, 1.5, 0.4), material: iceLight });
  parts.push({ geometry: place(torus(0.09, 0.014, Math.PI * 2, 14), 0, 0, -0.04, 0, 0, 0, 1.2, 1.0, 0.8), material: metal(0xd6e8f8, 0.3) });
  return finish(parts);
}

/** 重甲兵的黑铁塔盾：上宽下尖的盾面（挤出厚度）+ 青铜包边 + 红纹章 + 周圈尖刺。 */
export function forgeShieldHeavy(): ForgeModel {
  const parts: ForgePart[] = [];
  const outline = new THREE.Shape();
  outline.moveTo(0, 0.5);
  outline.bezierCurveTo(0.24, 0.5, 0.33, 0.43, 0.33, 0.3);
  outline.bezierCurveTo(0.33, 0.06, 0.2, -0.28, 0, -0.5);
  outline.bezierCurveTo(-0.2, -0.28, -0.33, 0.06, -0.33, 0.3);
  outline.bezierCurveTo(-0.33, 0.43, -0.24, 0.5, 0, 0.5);
  // 青铜包边：略大一圈的背板，从正面看露出边框
  const rim = new THREE.ExtrudeGeometry(outline, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.028, bevelSize: 0.045, bevelSegments: 1, curveSegments: 10 });
  rim.translate(0, 0, -0.028);
  parts.push({ geometry: rim, material: metal(0x8a6a3c, 0.44) });
  // 黑铁盾面
  const face = new THREE.ExtrudeGeometry(outline, { depth: 0.075, bevelEnabled: true, bevelThickness: 0.024, bevelSize: 0.012, bevelSegments: 2, curveSegments: 10 });
  face.translate(0, 0, -0.022);
  parts.push({ geometry: face, material: metal(0x2d3037, 0.46) });
  // 中央铁脊 + 暗红纹章 + 盾脐
  parts.push({ geometry: place(gem(0.06), 0, 0.02, 0.068, 0, 0, 0, 0.85, 2.9, 0.42), material: metal(0x3d414a, 0.4) });
  parts.push({ geometry: place(ball(0.05, 10), 0, 0.1, 0.085, 0, 0, 0, 1, 1, 0.6), material: metal(0x23262c, 0.5) });
  parts.push({ geometry: place(gem(0.035), 0, 0.1, 0.125, 0, 0, 0, 0.9, 1.2, 0.55), material: glow(0xc22a1e, 1.25) });
  // 周圈青铜尖刺（顶 / 两肩 / 颈侧 / 底）
  for (const [x, y, angle, size] of [[0, 0.47, 0, 0.075], [-0.27, 0.34, 0.85, 0.07], [0.27, 0.34, -0.85, 0.07], [-0.24, -0.02, 1.45, 0.06], [0.24, -0.02, -1.45, 0.06], [0, -0.47, Math.PI, 0.07]] as const) {
    const spike = cone(0.036, size * 1.9, 6);
    spike.rotateZ(Math.PI - angle);
    spike.translate(x + Math.sin(angle) * size * 0.7, y + Math.cos(angle) * size * 0.7, 0.005);
    parts.push({ geometry: spike, material: metal(0x8a6a3c, 0.44) });
  }
  return finish(parts);
}

/** 弓手的皮革箭袋 + 绿羽箭。 */
export function forgeQuiverArcher(): ForgeModel {
  const parts: ForgePart[] = [];
  parts.push({ geometry: place(cyl(0.13, 0.11, 0.72, 10), 0, 0, 0), material: wood(0x6a4526) });
  parts.push({ geometry: place(cyl(0.14, 0.14, 0.06, 10), 0, 0.3, 0), material: metal(0xc09a4a, 0.5) });
  parts.push({ geometry: place(cyl(0.14, 0.14, 0.05, 10), 0, -0.24, 0), material: wood(0x4a2f1a) });
  for (const [x, z, tilt] of [[-0.05, 0.02, 0.22], [0.05, -0.02, -0.25], [0, 0.04, 0.05]] as const) {
    parts.push({ geometry: place(cyl(0.016, 0.016, 0.42, 5), x, 0.54, z, 0, 0, tilt), material: wood(0xc9a66c) });
    parts.push({ geometry: place(cone(0.04, 0.13, 4), x + Math.sin(tilt) * 0.26, 0.75, z, 0, 0, tilt, 1, 1, 0.4), material: cloth(0x2f7a4a, 0.8) });
  }
  return finish(parts);
}
