import * as THREE from 'three';
import { directionTo, resolvePattern, type ContentRegistry, type GridBoard, type Position } from '@core/index';
import type { generatedEffectSheetUrls } from '../pixi/AssetManifest';
import { angleTo, cellWorld, CELL } from './coordinates';
import type { Motion } from './motion';
import type { Timeline } from './Timeline';

/** 技能特效序列帧的键，与 AssetManifest 的特效表一一对应。 */
export type Effect = keyof typeof generatedEffectSheetUrls;

const palette = {
  fire_burst: 0xff7024, ice_burst: 0x7dccff, wind_cyclone: 0x5eecc4, swap_portal: 0xb383ff,
  push_wave: 0x70dfff, slash_arc: 0xffcf8c, projectile_bolt: 0xffda9c,
};
const elements = { fire: 'fire_burst', wind: 'wind_cyclone', ice: 'ice_burst', physical: 'slash_arc' } as const;
const tau = Math.PI * 2;
const smooth = THREE.MathUtils.smoothstep;
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;

/** Use the same rotated footprint as the rules, including empty cells between victims. */
export function planCast(registry: ContentRegistry, board: GridBoard, id: string, from: Position, aim: Position) {
  const skill = registry.skill(id), pattern = registry.pattern(skill.patternId);
  const origin = pattern.anchor === 'caster_direction' ? from : aim;
  const points = resolvePattern(pattern, origin, directionTo(from, aim))
    .filter(({ pos }) => board.terrainAt(pos) !== 'void').map(({ pos }) => cellWorld(pos));
  const source = cellWorld(from), target = cellWorld(aim);
  const op = Object.values(skill.cellEffects).flat().find(o => o.type === 'damage' || o.type === 'gather_damage');
  const effect: Effect = id === 'swap_skill' ? 'swap_portal' : id === 'push_wave' ? 'push_wave' :
    id === 'pierce_shot' || id === 'ranged_shot' ? 'projectile_bolt' : elements[op?.element ?? 'physical'];
  if (effect === 'swap_portal') points.push(source);
  const line = pattern.cells.every(cell => cell.effectKey === 'path');
  const motion: Motion = id === 'ranged_shot' ? 'shoot' : id === 'whirlwind_slash' ? 'spin' :
    id === 'heavy_smash' ? 'smash' : effect === 'slash_arc' || id === 'pierce_shot' ? (line ? 'thrust' : 'slash') : 'cast';
  const flight = skill.castRange.type === 'distance' && effect !== 'swap_portal';
  return { id, source, target, points, effect, motion, line, flight, color: palette[effect] };
}
export type Cast = ReturnType<typeof planCast>;
/** Anything that can cast a skill: the rigged 3D actors satisfy this. */
export interface Caster {
  face(point: THREE.Vector3): void;
  play(motion: Motion): number;
  handPosition(left: boolean): THREE.Vector3;
}
export interface SheetSource { sheet(key: Effect): THREE.Texture; }

function softSpot() {
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++) {
    const r = Math.hypot(i % 64 - 31.5, Math.floor(i / 64) - 31.5) / 32;
    pixels.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - r) ** 2.5)], 4 * i);
  }
  const texture = new THREE.DataTexture(pixels, 64, 64);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** 命中留在地面上的痕迹贴图（纯像素场的 DataTexture，无 DOM 依赖）：裂纹 / 焦痕 / 霜圈。由 SkillEffects 缓存复用。 */
function markTexture(kind: 'crack' | 'scorch' | 'frost'): THREE.DataTexture {
  const size = 96, half = 48, alpha = new Float32Array(size * size);
  let seed = kind === 'crack' ? 91 : kind === 'scorch' ? 53 : 17;
  const rand = (): number => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const stamp = (cx: number, cy: number, radius: number, weight: number): void => {
    const x0 = Math.max(0, Math.floor(cx - radius)), x1 = Math.min(size - 1, Math.ceil(cx + radius));
    const y0 = Math.max(0, Math.floor(cy - radius)), y1 = Math.min(size - 1, Math.ceil(cy + radius));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist >= radius) continue;
      const k = 1 - dist / radius, i = y * size + x;
      alpha[i] = Math.min(1, alpha[i] + weight * k * k);
    }
  };
  const radial = (radius: number, weight: number, power: number): void => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const k = Math.max(0, 1 - Math.hypot(x - half, y - half) / radius);
      alpha[y * size + x] += weight * k ** power;
    }
  };
  if (kind === 'crack') {
    radial(22, .7, 2);
    for (let i = 0; i < 9; i++) {
      let angle = (i / 9) * Math.PI * 2 + rand() * .45, x = half + Math.cos(angle) * 4, y = half + Math.sin(angle) * 4;
      const len = 34 + rand() * 12, steps = 14;
      for (let k = 0; k < steps; k++) {
        angle += (rand() - .5) * .55;
        x += Math.cos(angle) * len / steps; y += Math.sin(angle) * len / steps;
        stamp(x, y, 3.2 - k * .17, .9 - k * .05);
        if (k === 5) { // 分叉
          let branch = angle + (rand() > .5 ? 1 : -1) * (.7 + rand() * .4), bx = x, by = y;
          for (let b = 0; b < 6; b++) { branch += (rand() - .5) * .4; bx += Math.cos(branch) * 2.4; by += Math.sin(branch) * 2.4; stamp(bx, by, 1.5 - b * .15, .5); }
        }
      }
    }
  } else if (kind === 'scorch') {
    radial(56, .86, 1.5);
    for (let i = 0; i < 14; i++) {
      const a = rand() * Math.PI * 2, r = rand() * 36;
      stamp(half + Math.cos(a) * r, half + Math.sin(a) * r, 4 + rand() * 6, .34);
    }
  } else {
    radial(54, .7, 1.4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const band = Math.abs(Math.hypot(x - half, y - half) - 28);
      if (band < 2.2) alpha[y * size + x] += .3 * (1 - band / 2.2);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + rand() * .3;
      for (let k = 0; k < 8; k++) {
        const r = 8 + k * 4.6 + rand() * 1.2;
        stamp(half + Math.cos(a) * r, half + Math.sin(a) * r, 1.5, .55 * (1 - k / 10));
      }
    }
  }
  const [r, g, b] = kind === 'crack' ? [16, 11, 8] : kind === 'scorch' ? [18, 12, 8] : [206, 234, 255];
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b;
    data[i * 4 + 3] = Math.round(Math.max(0, Math.min(1, alpha[i])) * 255);
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Some of the painted frames extend into their neighbours; feather inside each eighth.
function paintedFlash(sheet: THREE.Texture) {
  const material = new THREE.SpriteMaterial({ ...additive, map: sheet });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      float edge = abs(fract(vMapUv.x * 8.) - .5);
      diffuseColor.a *= 1. - smoothstep(.31, .5, edge);
    `);
  };
  return new THREE.Sprite(material);
}

/** Two feathered edges and a hot centre line. The profile is sampled in world units. */
function ribbon(color: number, sample: (u: number) => [number, number, number, number, number, number]) {
  const xyz: number[] = [], rgba: number[] = [], indices: number[] = [];
  const tint = new THREE.Color(color);
  for (let i = 0; i <= 48; i++) {
    const u = i / 48, [x, y, z, dx, dy, dz] = sample(u);
    const width = Math.sin(u * Math.PI) ** .6;
    for (const side of [-1, 0, 1]) {
      const k = side * width;
      xyz.push(x + dx*k, y + dy*k, z + dz*k);
      rgba.push(tint.r, tint.g, tint.b, side ? 0 : width);
    }
    if (!i) continue;
    for (const j of [3*i, 3*i + 1]) indices.push(j-3, j, j+1, j-3, j+1, j-2);
  }
  const geometry = new THREE.BufferGeometry().setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  const paint = new THREE.MeshBasicMaterial({ ...additive, side: THREE.DoubleSide, vertexColors: true });
  paint.forceSinglePass = true;
  return new THREE.Mesh(geometry, paint);
}

function sparks(count: number, tint: number, map: THREE.Texture) {
  const geometry = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const colors = new THREE.BufferAttribute(new Float32Array(count * 4), 4);
  const color = new THREE.Color(tint);
  for (let i = 0; i < count; i++) {
    const hot = i % 3 === 0 ? .54 : 0;
    colors.setXYZW(i, color.r+hot, color.g+hot, color.b+hot, 1);
  }
  geometry.setAttribute('position', pos).setAttribute('color', colors);
  const paint = new THREE.PointsMaterial({ ...additive, vertexColors: true, size: .22, map });
  const mesh = new THREE.Points(geometry, paint);
  mesh.frustumCulled = false;
  return { mesh, pos, colors };
}

/**
 * 3D 冲击碎块：每个命中点炸开若干低模碎石 / 木屑（实例化单网格 + 标准材质吃场景灯光），
 * 受重力回落、落地即停，收尾缩小消失。t 为整段特效的归一化进度（与 phase 同一时钟）。
 */
function chunkBurst(points: THREE.Vector3[], perPoint: number, size: number, color: number, duration: number, splinter = false) {
  const total = points.length * perPoint;
  const geometry = splinter ? new THREE.BoxGeometry(1, 0.36, 0.4) : new THREE.IcosahedronGeometry(1, 0);
  const material = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0.05, flatShading: true });
  const mesh = new THREE.InstancedMesh(geometry, material, total);
  mesh.frustumCulled = false;
  const rand = (i: number, k: number): number => {
    const v = Math.sin(i * 127.1 + k * 311.7 + color * 0.0001) * 43758.5453;
    return v - Math.floor(v);
  };
  const tint = new THREE.Color(color);
  const base = new THREE.Color(splinter ? 0x8f6338 : 0x7f766a);
  const swatch = new THREE.Color();
  const chunks = [] as { origin: THREE.Vector3; vx: number; vz: number; lift: number; land: number; spin: number; axis: THREE.Vector3; scale: number; delay: number }[];
  for (let i = 0; i < total; i++) {
    const origin = points[Math.floor(i / perPoint)];
    const dir = rand(i, 1) * Math.PI * 2;
    const reach = size / (splinter ? 0.12 : 0.17);
    const speed = (0.9 + rand(i, 2) * 2.2) * reach * (splinter ? 1.15 : 1);
    // 重砸大碎块：峰值高度 ≈ 0.35~1.0 世界单位（腰到胸），落地时间不超过特效时长。
    const lift = (splinter ? 2.2 + rand(i, 3) * 1.5 : 2.6 + rand(i, 3) * 1.8) * reach;
    swatch.copy(base).lerp(tint, 0.16 + rand(i, 10) * 0.3).multiplyScalar(0.78 + rand(i, 11) * 0.42);
    mesh.setColorAt(i, swatch);
    chunks.push({
      origin, vx: Math.cos(dir) * speed, vz: Math.sin(dir) * speed, lift,
      land: (lift + Math.sqrt(lift * lift + 0.686)) / 9.8,
      spin: 4 + rand(i, 5) * 9,
      axis: new THREE.Vector3(rand(i, 6) - 0.5, rand(i, 7) - 0.5, rand(i, 8) - 0.5).normalize(),
      scale: size * (0.45 + rand(i, 4) * 0.95), delay: rand(i, 9) * 0.02,
    });
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  const dummy = new THREE.Object3D();
  const update = (t: number): void => {
    const elapsed = t * duration;
    const shrink = 1 - Math.min(1, Math.max(0, (t - 0.7) / 0.3));
    for (let i = 0; i < total; i++) {
      const c = chunks[i];
      const age = Math.min(c.land, Math.max(0, elapsed - c.delay));
      const y = Math.max(0.045, 0.08 + c.lift * age - 4.9 * age * age);
      dummy.position.set(c.origin.x + c.vx * age, c.origin.y + y, c.origin.z + c.vz * age);
      dummy.rotation.set(c.axis.x * c.spin * age, c.axis.y * c.spin * age, c.axis.z * c.spin * age);
      dummy.scale.setScalar(Math.max(0.0001, c.scale * shrink));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  return { mesh, update, total };
}

/** Each phase owns its transient geometry. Timeline cancellation also releases the phase. */
export class SkillEffects {
  readonly light = new THREE.PointLight(0xffffff, 0, 4.5);
  private readonly glow = softSpot();
  private marks?: Record<'crack' | 'scorch' | 'frost', THREE.DataTexture>;

  constructor(private fx: THREE.Group, private assets: SheetSource, private timeline: Timeline, private reduced: boolean) {}

  private async phase(group: THREE.Group, seconds: number, update: (t: number) => void) {
    this.fx.add(group);
    const complete = await this.timeline.animate(seconds, update);
    group.removeFromParent();
    group.traverse(obj => {
      if (obj instanceof THREE.Sprite) {
        if (obj.material.map !== this.glow) obj.material.map?.dispose();
        obj.material.dispose();
      } else if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
        obj.geometry.dispose(); obj.material.dispose();
      }
    });
    return complete;
  }

  async release(caster: Caster, cast: Cast) {
    const { source, target, color, motion, flight } = cast;
    if (!source.equals(target)) caster.face(target);
    const duration = caster.play(motion);
    const magic = motion === 'cast';
    if (this.reduced || (!magic && !flight)) return this.timeline.animate(duration * (motion === 'spin' ? .26 : .4));

    const group = new THREE.Group();
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ ...additive, map: this.glow, color }));
    const dust = sparks(magic ? 32 : 12, color, this.glow);
    const tail = ribbon(color, u => [0, 0, -u, .095, .105, 0]);
    group.add(halo, dust.mesh, tail);
    const release = duration * .48;
    const travel = flight ? Math.min(.42, .13 + source.distanceTo(target) * .041) : 0;
    const start = new THREE.Vector3(), end = target.clone().setY(.89), p = new THREE.Vector3();
    const path = (t: number) => {
      p.lerpVectors(start, end, t);
      p.y += Math.sin(Math.PI * t) * (magic ? .61 : .22);
      return p;
    };
    let launched = false;
    this.light.color.set(color);
    const complete = await this.phase(group, release + travel, t => {
      const elapsed = t * (release + travel);
      const charge = smooth(elapsed, 0, release);
      if (!launched) start.copy(caster.handPosition(magic));
      launched = elapsed >= release;
      const u = travel ? Math.max(0, (elapsed - release) / travel) : 0;
      halo.position.copy(path(u));
      halo.scale.setScalar((magic ? 1.5 : .69) * charge);
      tail.visible = u > 0;
      if (tail.visible) {
        tail.position.copy(halo.position);
        tail.lookAt(path(u + .02));
        tail.scale.z = Math.min(1.8, u*start.distanceTo(end));
      }
      this.light.position.copy(halo.position);
      this.light.intensity = (magic ? 2.4 : .6) * charge;
      for (let i = 0; i < dust.pos.count; i++) {
        const q = i / dust.pos.count, a = i*2.4 + elapsed*9;
        const r = launched ? q*.145 : (.8 - .76*charge) * Math.sqrt(q);
        path(Math.max(0, u - .51*q));
        dust.pos.setXYZ(i, p.x + Math.cos(a)*r, p.y + Math.sin(a)*r, p.z + Math.sin(3*a)*r);
        dust.colors.setW(i, launched ? 1-q : charge);
      }
      dust.pos.needsUpdate = dust.colors.needsUpdate = true;
    });
    this.light.intensity = 0;
    return complete;
  }

  async impact(cast: Cast) {
    const { source, target, points, color, effect, motion, line } = cast;
    const wind = effect === 'wind_cyclone', portal = effect === 'swap_portal';
    const fire = effect === 'fire_burst', ice = effect === 'ice_burst';
    const pull = cast.id === 'gale_gather';
    const group = new THREE.Group(), count = this.reduced ? 5 : fire ? 46 : 29;
    const duration = this.reduced ? .34 : wind || ice ? .76 : .61;
    const dust = sparks(points.length * count, color, this.glow);
    group.add(dust.mesh);
    // 冲击碎块：只给实体 / 元素命中加（旋风、换位、冰爆已有冰晶碎块，推击是气浪，弓射落地不飞石）。
    const chunks = !this.reduced && !wind && !portal && !ice && effect !== 'push_wave' && motion !== 'shoot'
      ? chunkBurst(points, motion === 'smash' ? 4 : line ? 1 : 2, motion === 'smash' ? .2 : .1, color, duration)
      : undefined;
    if (chunks) group.add(chunks.mesh);
    // 命中留在地面的痕迹：重砸 / 物理挥砍裂地，火焰焦痕，冰霜冻圈（各自独立淡出，不阻塞主特效节奏）。
    if (!this.reduced) {
      if (motion === 'smash') this.groundMark(points, 'crack', CELL * 1.12, 1.5);
      else if (fire) this.groundMark(points, 'scorch', CELL * .92, 1.3);
      else if (ice) this.groundMark(points, 'frost', CELL * .95, 1.6);
      else if (effect === 'slash_arc' && !line) this.groundMark([target], 'crack', CELL * .62, .9);
    }
    const sweep = motion === 'spin' || motion === 'slash' || motion === 'smash' || effect === 'push_wave';
    const spin = motion === 'spin' || motion === 'smash';
    const flashes = points.map(point => {
      const center = point.equals(target) || portal;
      const showSheet = this.reduced || (!line && motion !== 'smash' && (center || fire || ice));
      const flash = showSheet ? paintedFlash(this.assets.sheet(effect)) : undefined;
      if (flash) {
        flash.position.copy(point).y = portal ? .38 : wind ? .49 : .81;
        flash.renderOrder = 22;
        if (effect === 'projectile_bolt' || effect === 'push_wave') {
          const a = new THREE.Vector3(), b = new THREE.Vector3();
          flash.onBeforeRender = (_, __, camera) => {
            a.copy(source).project(camera); b.copy(point).project(camera);
            flash.material.rotation = Math.atan2(b.y - a.y, (b.x - a.x) * (camera as THREE.PerspectiveCamera).aspect);
          };
        }
        group.add(flash);
      }
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ ...additive, map: this.glow, color }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.copy(point).y = .067;
      pool.renderOrder = 13;
      group.add(pool);
      const dist = point.distanceTo(target) / CELL;
      const delay = portal ? 0 : line ? .068*dist : pull ? .05*(2-dist) : .061*dist;
      return { flash, pool, point, center, delay };
    });
    const streaks = new THREE.Group();
    group.add(streaks);
    if (!this.reduced && !line && (wind || sweep || portal)) {
      for (let i = 0; i < 3; i++) {
        const strip = ribbon(i === 1 ? 0xfff7dc : color, u => {
          const a = sweep && !spin ? (u-.5)*2.05 : (i/3 + u*(wind ? 1.2 : .56))*tau;
          const r = wind ? .42 + 2.13*u : portal ? .76 : 1.89 + .075*i;
          const x = Math.sin(a), z = Math.cos(a);
          const y = wind ? .11 + 2.26*u : portal ? .07 + u*.91 : motion === 'smash' ? .15 : 1.21 - .66*u + i*.051;
          const width = i === 1 ? .068 : wind ? .31 : .19;
          return [r*x, y, r*z, width*x, width*.76, width*z];
        });
        streaks.add(strip);
      }
      streaks.position.copy(sweep ? source : target);
    }
    if (line && points.length && !this.reduced) {
      const length = Math.max(...points.map(p => p.distanceTo(source)));
      streaks.position.copy(source);
      for (const side of [-1, 0, 1]) {
        streaks.add(ribbon(side ? color : 0xfff5de, u => {
          const drift = side * .13 * Math.sin(u * 3.14);
          return [drift, 1.23-.39*u + drift, u*(length+.56), .17, side ? .12 : -.134, 0];
        }));
      }
    }
    const shards = ice && !this.reduced ? new THREE.InstancedMesh(new THREE.OctahedronGeometry(),
      new THREE.MeshStandardMaterial({ color: 0x86c8eb, emissive: 0x164466, roughness: .15, flatShading: true,
        transparent: true, opacity: .74, depthWrite: false }), points.length*7) : undefined;
    const shard = new THREE.Object3D();
    if (shards) { shards.frustumCulled = false; group.add(shards); }
    this.light.color.set(color);
    this.light.position.copy(target).y = 1.42;
    await this.phase(group, duration, t => {
      chunks?.update(t);
      const hot = smooth(t, 0, .12) * (1 - smooth(t, .22, wind ? .91 : line ? .84 : .68));
      this.light.intensity = this.reduced ? 0 : hot * (fire ? 12 : 6);
      const grow = smooth(t, 0, line ? .32 : .29);
      const size = pull ? 1.45-.98*t : line ? 1 : .35+.65*grow + .17*t;
      streaks.scale.set(size, 1, line ? grow : size);
      streaks.rotation.y = wind || portal || spin ? t*tau : angleTo(source, target) + (line ? 0 : (grow-.5)*.8);
      for (const strip of streaks.children) (strip as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = hot;
      flashes.forEach(({ flash, pool, point, center, delay }, k) => {
        const u = THREE.MathUtils.clamp((t-delay)/(1-delay), 0, 1);
        const fade = smooth(u, 0, .08) * (1-smooth(u, .46, 1));
        if (flash) {
          flash.material.map!.offset.x = Math.min(7, Math.floor(u*8)) / 8;
          flash.scale.setScalar((wind ? 5.4 : center ? 3.36 : 2.26) * (.76 + .37*u));
          flash.material.opacity = fade * (this.reduced ? .52 : center ? .93 : ice ? .31 : .65);
        }
        pool.scale.setScalar((center ? 3.8 : 2.34) * (.68 + .52*u));
        pool.material.opacity = fade * (this.reduced ? .2 : wind ? .38 : .64);
        for (let j = 0; j < count; j++) {
          const i = k*count+j, speed = (i*.754877) % 1, a = i*2.39996 + (wind || portal ? 5*u : 0);
          const r = (.22+.86*speed) * (wind ? .74 : portal ? .63 : 1-(1-u)**3);
          const lift = Math.sin(Math.PI*u) * (.32 + (i*.5698 % 1)*1.18);
          const y = fire || wind || portal ? .12 + u*(1.22+speed*1.47) : .27 + lift;
          const travel = pull ? .58*u : 0;
          dust.pos.setXYZ(i, point.x + (target.x-point.x)*travel + Math.cos(a)*r, y,
            point.z + (target.z-point.z)*travel + Math.sin(a)*r);
          dust.colors.setW(i, fade * (.55 + .45*Math.sin(i + 17*u)));
        }
        if (shards) for (let j = 0; j < 7; j++) {
          const a = j*tau/7 + k*2.4, x = Math.cos(a), z = Math.sin(a);
          const h = (center ? 1.47 : .98) * (.32 + .8*((k*7+j)*.618 % 1)) * smooth(u, .025, .31) * (1-smooth(u,.48,1));
          shard.position.set(point.x + .4*x, .31*h, point.z + .4*z);
          shard.rotation.set(.46*z, 0, -.46*x);
          shard.scale.set(.091*h, .8*h, .116*h);
          shard.updateMatrix(); shards.setMatrixAt(k*7+j,shard.matrix);
        }
      });
      if (shards) shards.instanceMatrix.needsUpdate = true;
      dust.pos.needsUpdate = dust.colors.needsUpdate = true;
    });
    this.light.intensity = 0;
  }

  /** 命中留在地面的痕迹贴花（裂纹 / 焦痕 / 霜圈）：随机旋转铺在命中格上，快进慢出淡掉，不阻塞主特效。 */
  private groundMark(points: THREE.Vector3[], kind: 'crack' | 'scorch' | 'frost', size: number, seconds: number): void {
    this.marks ??= { crack: markTexture('crack'), scorch: markTexture('scorch'), frost: markTexture('frost') };
    const texture = this.marks[kind];
    const peak = kind === 'crack' ? .92 : kind === 'scorch' ? .84 : .68;
    const group = new THREE.Group();
    points.forEach((point, i) => {
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = i * 1.7 + point.x * .73 + point.z * .41;
      mesh.position.set(point.x, .056, point.z);
      mesh.renderOrder = 2;
      group.add(mesh);
    });
    void this.phase(group, seconds, t => {
      const fade = smooth(t, 0, .07) * (1 - smooth(t, .55, 1));
      for (const child of group.children) (child as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>).material.opacity = fade * peak;
    });
  }

  /** 受击 / 治疗反馈：贴脸爆点（加色柔光 + 地面细环扩张 + 几颗火星），0.24s 自消，不阻塞时间线。 */
  hitBurst(point: THREE.Vector3, heal = false): void {
    if (this.reduced) return;
    const color = heal ? 0x8ef2b6 : 0xffb066;
    const group = new THREE.Group(); group.position.copy(point);
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ ...additive, map: this.glow, color }));
    flash.position.y = 1.02;
    const ring = new THREE.Mesh(new THREE.RingGeometry(.18, .24, 24), new THREE.MeshBasicMaterial({ ...additive, color, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = .07;
    const dust = sparks(heal ? 8 : 10, color, this.glow);
    group.add(flash, ring, dust.mesh);
    void this.phase(group, .24, t => {
      const e = 1 - (1 - t) * (1 - t);
      flash.scale.setScalar(.35 + e * .55); flash.material.opacity = (1 - t) * .85;
      ring.scale.setScalar(1 + e * 3.2); ring.material.opacity = (1 - t) * .8;
      for (let i = 0; i < dust.pos.count; i++) {
        const a = i * 2.4, r = .14 + e * (.32 + (i % 3) * .12);
        dust.pos.setXYZ(i, Math.cos(a) * r, 1.0 - (heal ? e * .55 : -.12 + e * .5), Math.sin(a) * r * .8);
        dust.colors.setW(i, 1 - t);
      }
      dust.pos.needsUpdate = dust.colors.needsUpdate = true;
    });
  }

  /** 脚步 / 落地扬尘：贴地向外散开的一小团尘土点（0.3s 自行消失，不阻塞时间线）。 */
  footDust(point: THREE.Vector3, color = 0xcfc7b8, count = 9): void {
    if (this.reduced) return;
    const dust = sparks(count, color, this.glow);
    dust.mesh.material.size = .34;
    dust.mesh.material.blending = THREE.NormalBlending; // 普通混合的浅色尘团，亮地面也读得出
    const group = new THREE.Group(); group.position.copy(point); group.add(dust.mesh);
    void this.phase(group, .3, t => {
      for (let i = 0; i < count; i++) {
        const a = i * 1.7 + .6, r = (.04 + (i / count) * .16) * (0.35 + t * 2.4);
        dust.pos.setXYZ(i, Math.cos(a) * r, .04 + Math.sin(t * Math.PI) * (.04 + (i % 3) * .05), Math.sin(a) * r);
        dust.colors.setW(i, (1 - t) * .46);
      }
      dust.pos.needsUpdate = dust.colors.needsUpdate = true;
    });
  }

  /** 障碍物摧毁 / 地形触发：尘埃 + 3D 碎块（木箱给长条木屑 splinter，岩石 / 地刺给碎石）。 */
  async debris(point: THREE.Vector3, color: number, splinter = false) {
    const dust = sparks(this.reduced ? 8 : 42, color, this.glow);
    const group = new THREE.Group(); group.position.copy(point); group.add(dust.mesh);
    const chunks = this.reduced ? undefined
      : chunkBurst([new THREE.Vector3()], splinter ? 8 : 10, splinter ? .12 : .095, color, .46, splinter);
    if (chunks) group.add(chunks.mesh);
    await this.phase(group, .46, t => {
      for (let i = 0; i < dust.pos.count; i++) {
        const a = i*2.4, r = (i%7+1)*.13*t;
        dust.pos.setXYZ(i, Math.cos(a)*r, .16 + Math.sin(t*Math.PI)*(.4 + i%9*.11), Math.sin(a)*r);
      }
      dust.mesh.material.opacity = 1-t;
      dust.pos.needsUpdate = true;
      chunks?.update(t);
    });
  }

  dispose() {
    this.glow.dispose(); this.light.dispose();
    if (this.marks) { this.marks.crack.dispose(); this.marks.scorch.dispose(); this.marks.frost.dispose(); this.marks = undefined; }
  }
}
