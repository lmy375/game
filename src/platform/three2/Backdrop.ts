import * as THREE from 'three';
import type { Assets } from './Assets';
import { SCENERY, type SceneryId } from './models';

/**
 * 3D 背景（关卡舞台）：用混元生成的 PBR 地标 + 程序化焦土地表 / 天空 / 远山，
 * 把棋盘放进一个真正有纵深的 3D 环境里，替代「屏幕贴一张 2D 背景画」的旧方案。
 * 先在第一关「烽火独战 · 焦土边陲」落地；没有登记的关卡继续走 2D 背景画（BattleScene 自动回退）。
 *
 * 设计约束：
 * - 所有地标必须落在棋盘矩形之外并留出净空，不遮挡可玩格子与命中测试；
 * - 摆放由确定性纯函数 `resolvePlacements` 计算，便于单元测试与复现；
 * - 天空 / 焦土 / 远山 / 余烬全部程序化生成，不新增除地标 GLB 以外的资源体积。
 */

export type SceneryKind = SceneryId | 'wall';

export interface SkySpec {
  /** 天顶 / 中段 / 地平线基色（sRGB 十六进制）。 */
  zenith: string;
  mid: string;
  horizon: string;
  /** 落日火烧云与光晕颜色。 */
  glow: string;
  sunDir: [number, number, number];
  cloudDark: string;
  cloudLit: string;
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

export interface SceneryPlacement {
  kind: SceneryKind;
  /** 相对棋盘中心、以初始镜头为参照的方位角（度）：0 = +X（右），90 = +Z（近/镜头侧），270 = -Z（远/背景侧）。 */
  az: number;
  /** 距棋盘中心的世界距离。 */
  radius: number;
  /** 缩放：stele/banner 为相对基准高度的倍率，wall 直接是归一化道具的世界边长（默认 3.2）。 */
  scale?: number;
  /** 朝向偏转（度）：0 = 正面朝向棋盘中心。 */
  yaw?: number;
  /** 倾角（度）：绕地标局部 X 轴的倾斜，正负号决定向哪边歪。 */
  tilt?: number;
  /** 下沉比例（占自身高度，0..0.4），让石碑 / 废墟半埋入焦土。 */
  sink?: number;
  /** 是否投射实时阴影；缺省时半径 < 27 的近景才会投影。 */
  shadow?: boolean;
}

export interface BackdropSpec {
  sky: SkySpec;
  fog: { color: string; near: number; far: number };
  /** 焦土地表 / 棋盘台面的染色（乘在程序化贴图与石板细节上）。 */
  groundTint: string;
  floorTint: string;
  light: BackdropLight;
  /** 远山：两圈剪影环（近圈较暗、远圈偏雾紫）。 */
  ridges: { radius: number; base: number; peaks: number; color: string; seed: number }[];
  /** 地表散石数量与范围。 */
  rocks: { count: number; innerRadius: number; outerRadius: number; seed: number };
  /** 飘散在棋盘四周的火星。 */
  embers: { count: number; innerRadius: number; outerRadius: number; height: number; speed: number; seed: number };
  placements: SceneryPlacement[];
}

export const BACKDROP_WALL_SIZE = 3.2;
/** 焦土地表与棋盘台面的世界纹理密度：每 PERIOD 个世界单位铺一张 1024 贴图。 */
export const GROUND_TEXTURE_PERIOD = 9;
export const BACKDROP_GROUND_Y = -0.42;

/** 第一关「烽火独战」—— 焦土边陲：落日火烧云、焦裂大地、符文石碑阵、残破战旗与远山废墟。 */
export const BACKDROPS: Record<string, BackdropSpec> = {
  level_001: {
    sky: {
      zenith: '#120d18', mid: '#3c2130', horizon: '#8a3a22', glow: '#ff9440',
      sunDir: [-0.21, 0.05, -0.98], cloudDark: '#1d1319', cloudLit: '#e2672c',
    },
    // 雾色取落日光晕的暖橙：远处焦土与残垣自然融进地平线的余晖里。
    fog: { color: '#96482a', near: 40, far: 128 },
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
    embers: { count: 150, innerRadius: 11, outerRadius: 32, height: 9, speed: 0.075, seed: 5 },
    // 摆放说明：初始镜头（俯角约 50°、视距约 30）下，画面上沿落在棋盘远侧约半径 18 处，
    // 所以主景环放在半径 15~19，正好围成一圈「背景画」；外圈 22~36 在拉远镜头时补纵深。
    placements: [
      // —— 主景环（初始镜头内完整可见）：远侧一排石碑 / 战旗 + 两侧接景 ——
      { kind: 'stele', az: 188, radius: 14.0, scale: 1.24, yaw: 6, tilt: 4 },
      { kind: 'banner', az: 201, radius: 14.9, scale: 1.02, yaw: 4, tilt: -4 },
      { kind: 'stele', az: 254, radius: 11.0, scale: 1.1, yaw: 0, tilt: 2 },
      { kind: 'banner', az: 268, radius: 10.6, scale: 0.94, yaw: -3, tilt: -3 },
      { kind: 'stele', az: 281, radius: 10.8, scale: 1.05, yaw: -6, tilt: 4 },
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
      // —— 外圈废墟石墙（远景剪影）——
      { kind: 'wall', az: 228, radius: 28, scale: 3.2, yaw: 20, tilt: 3, sink: 0.16 },
      { kind: 'wall', az: 256, radius: 33, scale: 4.2, yaw: -8, tilt: -2, sink: 0.2 },
      { kind: 'wall', az: 288, radius: 29, scale: 3.0, yaw: 35, tilt: 4, sink: 0.18 },
      { kind: 'wall', az: 318, radius: 35, scale: 4.2, yaw: -25, tilt: 5, sink: 0.22 },
      { kind: 'wall', az: 196, radius: 34, scale: 3.6, yaw: 12, tilt: 2, sink: 0.2 },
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
// 程序化焦土贴图（albedo + 余烬自发光）
// ---------------------------------------------------------------------------

export interface ScorchedGround {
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

function canvasTexture(canvas: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = anisotropy;
  return texture;
}

/** 在 1024² 画布上生成可平铺的焦裂大地：albedo（焦土 / 裂缝 / 灰烬）与 emissive（裂缝里的余烬）。 */
export function scorchedGroundTextures(anisotropy = 4): ScorchedGround {
  const size = 1024;
  const rand = mulberry32(0x5c0c4ed);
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
  a.fillStyle = '#241712';
  a.fillRect(0, 0, size, size);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, size, size);

  // 1) 大块焦土 / 灰烬斑驳
  const soil = ['#3a2418', '#1a110e', '#472b1c', '#23160f', '#3e2a20', '#140e0c', '#523220'];
  for (let i = 0; i < 190; i++) {
    const x = rand() * size, y = rand() * size, r = 46 + rand() * 190;
    const color = soil[Math.floor(rand() * soil.length)];
    const alpha = 0.06 + rand() * 0.16;
    const xs = [0, ...offsets(x, r)], ys = [0, ...offsets(y, r)];
    for (const ox of xs) for (const oy of ys) {
      const g = a.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, color);
      g.addColorStop(0.55, color);
      g.addColorStop(1, 'rgba(36,23,18,0)');
      a.globalAlpha = alpha;
      a.fillStyle = g;
      a.beginPath(); a.arc(x + ox, y + oy, r, 0, Math.PI * 2); a.fill();
    }
  }
  a.globalAlpha = 1;

  // 2) 踩踏出的浅色尘土条纹
  for (let i = 0; i < 70; i++) {
    const x = rand() * size, y = rand() * size;
    const rx = 26 + rand() * 90, ry = 5 + rand() * 16, rot = rand() * Math.PI;
    const alpha = 0.03 + rand() * 0.05;
    for (const ox of [0, ...offsets(x, rx + 8)]) for (const oy of [0, ...offsets(y, rx + 8)]) {
      a.save(); a.translate(x + ox, y + oy); a.rotate(rot);
      a.globalAlpha = alpha; a.fillStyle = rand() > 0.5 ? '#7d6a5a' : '#120c0a';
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

  // 3) 焦裂的裂纹：主干 + 分叉，部分裂缝深处带余烬
  for (let i = 0; i < 120; i++) {
    let x = 40 + rand() * (size - 80), y = 40 + rand() * (size - 80);
    let angle = rand() * Math.PI * 2;
    const steps = 7 + Math.floor(rand() * 16);
    const emberCrack = rand() < 0.32;
    const width = 1.1 + rand() * 1.9;
    const alpha = 0.32 + rand() * 0.36;
    for (let s = 0; s < steps; s++) {
      const len = 10 + rand() * 26;
      const nx = x + Math.cos(angle) * len, ny = y + Math.sin(angle) * len;
      strokeSeg(a, x, y, nx, ny, `rgba(9,6,5,${alpha.toFixed(3)})`, width);
      if (emberCrack && rand() < 0.42) {
        strokeSeg(e, x, y, nx, ny, `rgba(255,${(104 + Math.floor(rand() * 46))},40,${(0.28 + rand() * 0.34).toFixed(3)})`, width * 0.85);
        strokeSeg(a, x, y, nx, ny, 'rgba(214,96,38,0.22)', width * 0.6);
      }
      if (rand() < 0.16) {
        // 分叉
        const branch = angle + (rand() > 0.5 ? 0.6 : -0.6) + (rand() - 0.5) * 0.5;
        const bx = x + Math.cos(branch) * len * 0.65, by = y + Math.sin(branch) * len * 0.65;
        strokeSeg(a, x, y, bx, by, `rgba(9,6,5,${(alpha * 0.8).toFixed(3)})`, width * 0.7);
        if (emberCrack && rand() < 0.55) strokeSeg(e, x, y, bx, by, 'rgba(255,112,44,0.34)', width * 0.55);
      }
      x = nx; y = ny;
      angle += (rand() - 0.5) * 0.95;
    }
  }

  // 4) 零星余烬与灰白火星点
  for (let i = 0; i < 300; i++) {
    const x = rand() * size, y = rand() * size, r = 1 + rand() * 2.4;
    const hot = rand() < 0.42;
    for (const ox of [0, ...offsets(x, r * 3)]) for (const oy of [0, ...offsets(y, r * 3)]) {
      if (hot) {
        const g = e.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r * 3.2);
        const tint = rand() < 0.5 ? '255,138,58' : '255,96,34';
        g.addColorStop(0, `rgba(${tint},${(0.55 + rand() * 0.4).toFixed(3)})`);
        g.addColorStop(1, `rgba(${tint},0)`);
        e.fillStyle = g;
        e.beginPath(); e.arc(x + ox, y + oy, r * 3.2, 0, Math.PI * 2); e.fill();
        a.fillStyle = `rgba(226,120,54,${(0.35 + rand() * 0.3).toFixed(3)})`;
      } else {
        a.fillStyle = `rgba(${rand() < 0.5 ? '150,138,124' : '92,80,68'},${(0.18 + rand() * 0.22).toFixed(3)})`;
      }
      a.beginPath(); a.arc(x + ox, y + oy, r, 0, Math.PI * 2); a.fill();
    }
  }

  return { map: canvasTexture(albedo, anisotropy), emissive: canvasTexture(glow, anisotropy) };
}

// ---------------------------------------------------------------------------
// 天空穹顶（渐变 + 落日光晕 + 翻涌烟云）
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

    // 1) 垂直渐变：地平线暖褐 → 烟紫 → 近黑夜空
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, y));
    col = mix(col, uZenith, smoothstep(0.16, 0.78, y));

    // 2) 落日方向的火烧云光带 + 整个地平线的暖雾
    float band = exp(-max(y, 0.0) * 7.5) * pow(sunAz, 2.2);
    col += uGlow * band * 1.35;
    float haze = exp(-max(y + 0.03, 0.0) * 12.0);
    col = mix(col, mix(uHorizon, uGlow, 0.55 * pow(sunAz, 2.0)), haze * 0.42);

    // 3) 翻滚的烟云：越接近地平线越被落日照亮
    if (y > 0.004) {
      vec2 cp = dir.xz / (y + 0.17);
      vec2 wind = vec2(uTime * 0.007, uTime * 0.0035);
      float n = fbm(cp * vec2(0.82, 1.25) + wind);
      float detail = fbm(cp * 2.9 - wind * 1.6 + 5.0);
      float cloud = smoothstep(0.40, 0.78, n * 0.74 + detail * 0.38);
      cloud *= smoothstep(0.0, 0.11, y);
      float lit = clamp(pow(sunAz, 1.8) * exp(-y * 2.4) * 1.3 + detail * 0.16, 0.0, 0.82);
      vec3 cloudCol = mix(uCloudDark, uCloudLit, lit);
      col = mix(col, cloudCol, cloud * 0.88);
    }

    // 4) 太阳光晕与日轮
    float sd = max(dot(dir, normalize(uSunDir)), 0.0);
    col += uGlow * pow(sd, 16.0) * 0.5;
    col += vec3(1.0, 0.8, 0.52) * pow(sd, 300.0) * 1.6;

    // 5) 地平线以下压暗，与焦土 / 雾色衔接
    col = mix(col, uHorizon * 0.42, smoothstep(0.0, -0.1, y));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------------------
// 远山剪影环（按方位角烘焙「落日方向的暖色受光」，免光照计算）
// ---------------------------------------------------------------------------

function ridgeRing(spec: BackdropSpec['ridges'][number], sunAzimuth: number): THREE.BufferGeometry {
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
  const heights: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = (i % segments) / segments;
    const n = 0.56 * sample(u) + 0.30 * sample(u * 3 + 0.13) + 0.14 * sample(u * 7 + 0.57);
    const ridge = Math.pow(Math.max(0, n - 0.2) / 0.8, 1.4);
    heights.push(spec.base + spec.peaks * ridge);
  }
  const dark = new THREE.Color(spec.color);
  const warm = new THREE.Color(spec.color).lerp(new THREE.Color('#9c4d2e'), 0.5);
  const positions: number[] = [];
  const colors: number[] = [];
  const bottom = -0.9;
  const push = (angle: number, y: number, ratio: number): void => {
    const radius = spec.radius * (1 + 0.045 * Math.sin(angle * 3 + spec.seed));
    positions.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    // ratio: 0 = 山脚（贴近地平线，受落日照亮），1 = 山脊（暗）
    const azimuth = Math.atan2(Math.sin(angle), Math.cos(angle));
    const facing = Math.pow(Math.max(0, Math.cos(azimuth - sunAzimuth)), 2.2);
    const color = dark.clone().lerp(warm, facing * (1 - ratio) * 0.7);
    colors.push(color.r, color.g, color.b);
  };
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
    const h0 = heights[i], h1 = heights[i + 1];
    // 两层渐变顶点：山脚暗、靠近山脊稍亮，形成体积感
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
// 岩块几何（三向正弦扰动的低模碎石）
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

const EMBER_VERTEX = /* glsl */`
  uniform float uTime;
  uniform float uSpeed;
  uniform float uHeight;
  uniform float uScale;
  attribute float aScale;
  attribute float aPhase;
  varying float vFade;
  void main() {
    float t = fract(aPhase + uTime * uSpeed * (0.6 + 0.4 * aScale));
    vec3 p = position;
    p.y = 0.1 + t * uHeight + sin(t * 6.2831 + aPhase * 40.0) * 0.3;
    p.x += sin(uTime * 0.66 + aPhase * 31.0) * 0.65;
    p.z += cos(uTime * 0.51 + aPhase * 17.0) * 0.65;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uScale * (0.5 + aScale) / max(-mv.z, 1.0);
    vFade = sin(t * 3.14159) * (0.45 + 0.55 * aScale);
  }
`;

const EMBER_FRAGMENT = /* glsl */`
  uniform vec3 uColor;
  varying float vFade;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    float alpha = smoothstep(0.5, 0.04, d);
    gl_FragColor = vec4(uColor * (1.0 + 1.8 * vFade), alpha * vFade * 0.85);
    #include <colorspace_fragment>
  }
`;

/** 用世界平面坐标写入地板 uv，让焦土贴图与周边地表按同一密度连续铺开。 */
export function planarGroundUv(floor: THREE.BufferGeometry, period = GROUND_TEXTURE_PERIOD): void {
  const position = floor.getAttribute('position');
  const uv = floor.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / period, position.getZ(i) / period);
  uv.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Backdrop：把天空 / 焦土 / 远山 / 岩块 / 地标 / 余烬组装进一个 Group
// ---------------------------------------------------------------------------

export class Backdrop {
  readonly group = new THREE.Group();
  readonly ground: ScorchedGround;
  private readonly sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private embers?: { points: THREE.Points; material: THREE.ShaderMaterial };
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
    this.ground = scorchedGroundTextures(anisotropy);
    const sunDir = new THREE.Vector3(...spec.sky.sunDir).normalize();
    const sunAzimuth = Math.atan2(sunDir.z, sunDir.x);

    // 1) 天空穹顶
    const skyGeometry = new THREE.SphereGeometry(240, 48, 24);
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

    // 3) 焦土地表（棋盘直接坐落其上，边缘在雾里融入天空）
    const radius = 96;
    const groundGeometry = new THREE.CircleGeometry(radius, 72);
    groundGeometry.rotateX(-Math.PI / 2);
    const uv = groundGeometry.getAttribute('uv') as THREE.BufferAttribute;
    const repeat = (radius * 2) / GROUND_TEXTURE_PERIOD;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * repeat, uv.getY(i) * repeat);
    const groundMaterial = new THREE.MeshStandardMaterial({
      map: this.ground.map, color: new THREE.Color(spec.groundTint),
      emissive: new THREE.Color(0xff8a45), emissiveMap: this.ground.emissive, emissiveIntensity: 1.25,
      roughness: 0.96, metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.name = 'backdrop:wasteland';
    ground.position.set(center.x, BACKDROP_GROUND_Y, center.z);
    ground.receiveShadow = true;
    this.group.add(ground);
    this.geometries.push(groundGeometry);
    this.materials.push(groundMaterial);

    // 4) 地表散石
    this.buildRocks(center, footprint);

    // 5) 混元地标（石碑 / 战旗 / 废墟墙）
    this.buildLandmarks(center);

    // 6) 火星
    this.buildEmbers(center);
  }

  private buildRocks(center: { x: number; z: number }, footprint: BoardFootprint): void {
    const { count, innerRadius, outerRadius, seed } = this.spec.rocks;
    const rand = mulberry32(seed * 7919 + 17);
    const variants = [rockGeometry(1.3), rockGeometry(4.1), rockGeometry(7.7)];
    variants.forEach((g) => this.geometries.push(g));
    const tones = ['#3a2a25', '#2f2320', '#44302a'];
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

  private buildLandmarks(center: { x: number; z: number }): void {
    const resolved = resolvePlacements(this.spec, center);
    for (const placement of resolved) {
      let geometry: THREE.BufferGeometry;
      let material: THREE.Material;
      if (placement.kind === 'wall') {
        if (!this.assets.hasProp('wall')) continue;
        const asset = this.assets.prop('wall');
        geometry = asset.geometry;
        // 废墟墙比棋盘上的石墙更暗、更旧：克隆一份材质做染色，避免影响棋盘道具。
        const clone = (asset.material as THREE.MeshStandardMaterial).clone();
        clone.color = clone.color.clone().multiply(new THREE.Color('#b9a79c'));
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

  private buildEmbers(center: { x: number; z: number }): void {
    const { count, innerRadius, outerRadius, height, speed, seed } = this.spec.embers;
    const rand = mulberry32(seed * 104729 + 7);
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const az = rand() * Math.PI * 2;
      const r = innerRadius + Math.pow(rand(), 0.8) * (outerRadius - innerRadius);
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
    const material = new THREE.ShaderMaterial({
      vertexShader: EMBER_VERTEX, fragmentShader: EMBER_FRAGMENT,
      uniforms: {
        uTime: { value: 0 }, uSpeed: { value: speed }, uHeight: { value: height }, uScale: { value: 320 },
        uColor: { value: new THREE.Color(1.0, 0.42, 0.12) },
      },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 5;
    this.group.add(points);
    this.embers = { points, material };
    this.geometries.push(geometry);
    this.materials.push(material);
  }

  /** 每帧推进：烟云缓慢流动、火星上升。 */
  update(timeMs: number, reducedMotion: boolean): void {
    const seconds = reducedMotion ? 0 : timeMs / 1000;
    this.sky.material.uniforms.uTime.value = seconds;
    if (this.embers) this.embers.material.uniforms.uTime.value = seconds;
  }

  /** 画布高度变化时同步火星的点尺寸基准（像素）。 */
  resize(canvasHeight: number): void {
    if (this.embers) this.embers.material.uniforms.uScale.value = canvasHeight * 0.22;
  }

  dispose(): void {
    this.sky.material.dispose();
    this.embers?.material.dispose();
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.ground.map.dispose();
    this.ground.emissive.dispose();
    this.group.clear();
  }
}
