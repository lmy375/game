import * as THREE from 'three';
import type { Unit } from '@core/index';
import { BODIES, WEAPONS, type BodySpec, type GearSpec, type RoleId, type WeaponKind } from './models';
import { instantiateRigid, type Assets } from './Assets';
import { PoseAnimator, MOTION_DURATIONS, type Motion } from './Animator';
import { createChainRig, type SkeletonBones } from './Rig';
import { WeaponTrail } from './Trail';
import { cellWorld, facingAngle, angleTo } from '../three-shared/coordinates';

const smooth = THREE.MathUtils.smoothstep;
const UP = new THREE.Vector3(0, 1, 0);
const qAlign = new THREE.Quaternion();
const qRoll = new THREE.Quaternion();
const qFig = new THREE.Quaternion();
const qHand = new THREE.Quaternion();
const aimDir = new THREE.Vector3();
const trailTip = new THREE.Vector3();
const trailBase = new THREE.Vector3();

/** 状态余烬用的柔光圆点贴图（纯像素场 DataTexture，全局复用一份）。 */
let softDot: THREE.DataTexture | undefined;
function softDotTexture(): THREE.DataTexture {
  if (softDot) return softDot;
  const size = 32, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.hypot(x - 15.5, y - 15.5) / 16;
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 255;
    data[i + 3] = Math.round(Math.max(0, 1 - r) ** 2 * 255);
  }
  softDot = new THREE.DataTexture(data, size, size);
  softDot.magFilter = softDot.minFilter = THREE.LinearFilter;
  softDot.needsUpdate = true;
  return softDot;
}

/** 挥砍拖尾的色调：剑暖金、枪冰蓝、锤琥珀；法杖按施法者分色（火法橙、冰法霜蓝、风术士青绿）。 */
function trailTint(kind: WeaponKind, role: string): number {
  if (role === 'enemy_general') return 0xffb056;
  if (kind === 'staff') return role === 'fire_mage' ? 0xff9a55 : role === 'wind_mage' ? 0x9cf0cf : 0x9fd8ff;
  if (kind === 'spear') return 0xbfe2ff;
  if (kind === 'mace') return 0xffb66b;
  return 0xffe2a6;
}
/** 各招式的拖尾窗口：[起, 止]（占招式时长的比例）与强度权重；施法只在抬杖出手段拉出淡淡一道。 */
const TRAIL_WINDOWS: Partial<Record<Motion, readonly [number, number, number]>> = {
  slash: [0.04, 0.9, 1],
  thrust: [0.04, 0.9, 0.75],
  smash: [0.04, 0.9, 1],
  spin: [0.04, 0.9, 1],
  cast: [0.16, 0.86, 0.92],
};

interface ChainGear {
  spec: GearSpec;
  bones: THREE.Bone[];
  rest: number;
}

interface SwayGear {
  spec: GearSpec;
  pivot: THREE.Group;
  base: THREE.Euler;
}

/**
 * 3D 战场单位：混元模型 + 运行时自动骨骼绑定。
 * 对外 API（root / label / face / play / pose / flash / die / handPosition），
 * BattleController 与 SkillEffects 可以直接驱动。
 */
export class Character {
  readonly root = new THREE.Group();
  readonly label = document.createElement('div');
  readonly model = new THREE.Group();
  readonly bones: SkeletonBones;
  readonly animator: PoseAnimator;
  private readonly stance = new THREE.Group();
  private readonly figure = new THREE.Group();
  private readonly spec: BodySpec;
  private readonly materials: THREE.Material[] = [];
  private readonly chains: ChainGear[] = [];
  private readonly skeletons: THREE.Skeleton[] = [];
  private readonly swayers: SwayGear[] = [];
  private readonly palms: { R: THREE.Object3D; L: THREE.Object3D };
  private grip?: THREE.Group;
  private readonly gripRest = new THREE.Quaternion();
  private aimHand: 'R' | 'L' = 'R';
  private weaponKind: WeaponKind = 'blade';
  private aimRoll = 0;
  private trail?: WeaponTrail;
  private trailReach = 0;
  private hpFill = document.createElement('i');
  private hpText = document.createElement('small');
  private selection: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private shadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private direction: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  private dead = false;
  private isSelected = false;
  private readonly statusFx = new THREE.Group();
  private statusKey = '';
  private emberPoints?: THREE.Points;
  private readonly emberPhase: number[] = [];
  private readonly stunStars: THREE.Mesh[] = [];
  private vulnRing?: THREE.Mesh;
  private fxParts: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = [];
  private maxHp: number;
  private baseColor: number;
  private motion: Motion = 'idle';
  private elapsed = 0;
  private clock = 0;

  constructor(readonly unitId: string, readonly defId: string, unit: Unit, assets: Assets, labels: HTMLElement, roleOverride?: RoleId) {
    // roleOverride：纯视觉换装（例如第 10 关统帅改用 Boss 造型），数值与 defId 保持不变。
    const role = roleOverride ?? (defId as RoleId);
    const spec = BODIES[role];
    if (!spec) throw new Error(`缺少 3D v2 角色定义：${defId}`);
    this.spec = spec;
    this.clock = unit.pos.x * 0.37 + unit.pos.y * 0.19;
    this.maxHp = unit.maxHp;
    this.baseColor = unit.faction === 'player' ? 0x68deff : 0xff6852;

    // 骨架与蒙皮：每个单位独立的骨骼实例，共享归一化几何与权重。
    const body = assets.body(role);
    const rig = body.createInstance();
    this.bones = rig.bones;
    this.skeletons.push(rig.skeleton);
    this.materials.push(...rig.materials);
    this.figure.scale.setScalar(spec.height);
    this.figure.add(rig.group);
    this.model.add(this.figure);
    this.stance.add(this.model);
    this.root.add(this.stance);
    this.animator = new PoseAnimator(this.bones, spec.style);

    // 手掌挂点：技能发射点与武器握点共用（T-pose 手掌在手腕外侧 ~0.035 处）。
    const palm = (hand: THREE.Object3D, side: -1 | 1, z: number): THREE.Group => {
      const anchor = new THREE.Group();
      anchor.position.set(0.036 * side, -0.012, z);
      hand.add(anchor);
      return anchor;
    };
    const palms = {
      R: palm(this.bones.handR, -1, 0.012),
      L: palm(this.bones.handL, 1, 0.012),
    };

    // 武器：独立网格挂在持械手上，随手腕骨骼一起运动（GLB 或 Forge 统一成多部件模板）。
    if (spec.weapon) {
      const weaponSpec = WEAPONS[spec.weapon];
      const weapon = assets.weapon(spec.weapon);
      const anchor = palms[weaponSpec.hand];
      const grip = new THREE.Group();
      grip.position.set(...(weaponSpec.pos ?? [0, 0, 0]));
      grip.rotation.set(...weaponSpec.rot);
      anchor.add(grip);
      const instance = instantiateRigid(weapon);
      // 模板空间里握点在原点、武器长度 = 1：缩放后即为相对身高的长度。
      instance.group.scale.setScalar(weaponSpec.length);
      grip.add(instance.group);
      this.materials.push(...instance.materials);
      this.grip = grip;
      this.gripRest.setFromEuler(grip.rotation);
      this.aimHand = weaponSpec.hand;
      this.weaponKind = weaponSpec.kind;
      this.aimRoll = weaponSpec.aimRoll ?? 0;
      // 挥砍拖尾：从握把到武器尖端（模板空间 +Y，握点在原点、长度归一为 1）。
      this.trailReach = (1 - weaponSpec.grip) * weaponSpec.length;
      if (weaponSpec.kind !== 'bow') {
        this.trail = new WeaponTrail(trailTint(weaponSpec.kind, role));
        this.root.add(this.trail.mesh);
      }
    }
    this.palms = palms;

    // 分离的服装 / 配饰：刚性的直接挂骨骼；披风用独立骨骼链做摆动（同一条挂载契约）。
    for (const gearId of spec.gear ?? []) {
      const gear = assets.gear(gearId);
      const gearSpec = gear.spec;
      const host = gearSpec.slot === 'foreArmL' ? this.bones.foreArmL
        : gearSpec.slot === 'handL' ? this.bones.handL : this.bones.chest;
      const pivot = new THREE.Group();
      pivot.position.set(...gearSpec.pos);
      pivot.rotation.set(...gearSpec.rot);
      pivot.scale.setScalar(gearSpec.scale);
      host.add(pivot);
      if (gearSpec.chain) {
        const rigChain = createChainRig(gearSpec.chain.segments, 1);
        this.skeletons.push(rigChain.skeleton);
        pivot.add(rigChain.root);
        // 骨骼链根挂在 pivot 原点：模板空间里几何 y∈[-1,0]，权重已按高度烘焙在共享几何上。
        for (const part of gear.asset.parts) {
          const material = part.material.clone();
          const mesh = new THREE.SkinnedMesh(part.geometry, material);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
          pivot.add(mesh);
          mesh.bind(rigChain.skeleton);
          this.materials.push(material);
        }
        this.chains.push({ spec: gearSpec, bones: rigChain.bones, rest: gearSpec.rest?.[0] ?? 0 });
      } else {
        const instance = instantiateRigid(gear.asset);
        pivot.add(instance.group);
        this.materials.push(...instance.materials);
        if (gearSpec.sway) this.swayers.push({ spec: gearSpec, pivot, base: pivot.rotation.clone() });
      }
    }

    // 脚下阴影、选中环、朝向锥。
    const radius = spec.ringRadius ?? 0.6;
    const shade = new THREE.CircleGeometry(0.68, 36);
    const colors = new Float32Array(shade.attributes.position.count * 4);
    colors[3] = 0.86;
    shade.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    this.shadow = new THREE.Mesh(shade, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.087;
    this.shadow.renderOrder = 12;
    const paint = new THREE.MeshBasicMaterial({ color: this.baseColor });
    this.selection = new THREE.Mesh(new THREE.RingGeometry(radius - 0.03, radius + 0.004, 64, 1, 0.17, Math.PI * 2 - 0.34), paint);
    this.selection.rotation.set(-Math.PI / 2, 0, -Math.PI / 2);
    this.selection.position.y = 0.09;
    this.direction = new THREE.Mesh(new THREE.ConeGeometry(0.084, 0.163, 4), paint);
    this.direction.rotation.x = Math.PI / 2;
    this.direction.position.set(0, 0.116, 0.688);
    this.root.add(this.shadow, this.selection, this.direction);
    this.root.add(this.statusFx);
    this.buildStatusFx();

    this.label.className = 'actor-label ' + unit.faction;
    const name = document.createElement('span');
    name.textContent = role === 'enemy_general' ? '统帅' : unit.name;
    const bar = document.createElement('div');
    bar.className = 'actor-health';
    bar.append(this.hpFill);
    this.label.append(name, this.hpText, bar);
    labels.append(this.label);
    this.sync(unit);
    this.pose(0);
  }

  /** 技能发射点：left=true 取左手（施法手），否则取右手武器握点。 */
  handPosition(left: boolean): THREE.Vector3 {
    const anchor = left ? this.palms.L : this.palms.R;
    anchor.updateWorldMatrix(true, false);
    return anchor.getWorldPosition(new THREE.Vector3());
  }

  face(point: THREE.Vector3): void {
    this.stance.rotation.y = 0;
    this.root.rotation.y = angleTo(this.root.position, point);
  }
  setHp(hp: number): void {
    this.hpFill.style.width = Math.max(0, hp / this.maxHp) * 100 + '%';
    this.hpText.textContent = Math.max(0, hp) + ' / ' + this.maxHp;
  }
  selected(on: boolean): void {
    this.label.classList.toggle('selected', on);
    this.selection.material.color.set(on ? 0xffdb64 : this.baseColor);
    this.isSelected = on;
    this.selection.scale.setScalar(on ? 1.09 : 1);
    if (!on) this.selection.rotation.z = -Math.PI / 2;
  }
  sync(unit: Unit): void {
    this.maxHp = unit.maxHp;
    this.setHp(unit.hp);
    this.root.position.copy(cellWorld(unit.pos));
    this.root.rotation.y = facingAngle[unit.facing];
    // 四分之三侧身站姿；朝向锥仍指向战斗正方向。
    this.stance.rotation.y = -0.538 * Math.sin(this.root.rotation.y);
    this.root.visible = unit.hp > 0;
    this.label.hidden = unit.hp <= 0;
    this.trail?.clear();
    if (unit.hp > 0) { this.dead = false; this.play('idle'); }
    this.label.dataset.status = unit.statuses.map((s) => ({ burn: '燃烧', stun: '眩晕', vulnerable: '破防' })[s.id]).join(' · ');
    // 状态 3D 表现：燃烧余烬 / 眩晕星环 / 破防红环，只在状态集合变化时切换可见性。
    const key = unit.statuses.map((s) => s.id).join(',');
    if (key !== this.statusKey) {
      this.statusKey = key;
      const active = new Set(unit.statuses.map((s) => s.id));
      if (this.emberPoints) this.emberPoints.visible = active.has('burn');
      for (const star of this.stunStars) star.visible = active.has('stun');
      if (this.vulnRing) this.vulnRing.visible = active.has('vulnerable');
    }
  }
  /** 状态特效：燃烧=绕身上升的余烬点，眩晕=头顶三颗金星环绕，破防=脚下红色脉动细环。 */
  private buildStatusFx(): void {
    const count = 14;
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const colors = new Float32Array(count * 3);
    const hot = new THREE.Color(0xffe6a0), warm = new THREE.Color(0xff8230);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) colors[i * 3 + k] = (i % 3 === 0 ? hot : warm).toArray()[k];
      this.emberPhase.push((i * 0.37) % 1);
    }
    emberGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const emberMat = new THREE.PointsMaterial({ size: .24, map: softDotTexture(), vertexColors: true, transparent: true,
      opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false });
    this.emberPoints = new THREE.Points(emberGeo, emberMat);
    this.emberPoints.frustumCulled = false;
    this.emberPoints.visible = false;
    const starGeo = new THREE.OctahedronGeometry(.085, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffd85c, toneMapped: false });
    for (let i = 0; i < 3; i++) {
      const star = new THREE.Mesh(starGeo, starMat);
      star.visible = false;
      this.stunStars.push(star);
    }
    const ringGeo = new THREE.RingGeometry(.66, .72, 36);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff4f6a, transparent: true, opacity: .55,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.vulnRing = new THREE.Mesh(ringGeo, ringMat);
    this.vulnRing.rotation.x = -Math.PI / 2;
    this.vulnRing.position.y = .076;
    this.vulnRing.visible = false;
    this.vulnRing.renderOrder = 11;
    this.statusFx.add(this.emberPoints, ...this.stunStars, this.vulnRing);
    this.fxParts = [
      { geometry: emberGeo, material: emberMat },
      { geometry: starGeo, material: starMat },
      { geometry: ringGeo, material: ringMat },
    ];
  }
  private updateStatusFx(reducedMotion: boolean): void {
    const t = reducedMotion ? 0 : this.clock;
    if (this.emberPoints && this.emberPoints.visible) {
      const position = this.emberPoints.geometry.attributes.position as THREE.BufferAttribute;
      const top = this.spec.height * .95;
      for (let i = 0; i < this.emberPhase.length; i++) {
        const phase = (t * .85 + this.emberPhase[i]) % 1;
        const angle = i * 2.4 + phase * 2.2, r = .17 + (1 - phase) * .15;
        position.setXYZ(i, Math.cos(angle) * r, .1 + phase * top, Math.sin(angle) * r);
      }
      position.needsUpdate = true;
    }
    if (this.stunStars.length && this.stunStars[0].visible) {
      const y = this.spec.height + .3;
      this.stunStars.forEach((star, i) => {
        const a = t * 3.4 + (i * Math.PI * 2) / 3;
        star.position.set(Math.cos(a) * .34, y + Math.sin(t * 4.6 + i * 1.9) * .05, Math.sin(a) * .34);
        star.rotation.set(.5, a * 1.6, 0);
      });
    }
    if (this.vulnRing && this.vulnRing.visible) {
      const pulse = .5 + .5 * Math.sin(t * 4.2);
      (this.vulnRing.material as THREE.MeshBasicMaterial).opacity = .3 + .36 * pulse;
      this.vulnRing.scale.setScalar(.97 + pulse * .09);
      this.vulnRing.rotation.z = t * .7;
    }
  }
  play(motion: Motion): number {
    if (this.motion !== motion || motion !== 'idle') this.elapsed = 0;
    this.motion = motion;
    return MOTION_DURATIONS[motion];
  }
  pose(delta: number, reducedMotion = false): void {
    this.clock += delta;
    this.elapsed += delta;
    const offset = this.animator.pose(this.motion, this.elapsed, this.clock, reducedMotion);
    this.model.rotation.set(offset.rotation[0], offset.rotation[1], offset.rotation[2]);
    this.model.position.set(offset.position[0], offset.position[1], offset.position[2]);
    this.model.scale.setScalar(offset.scale);
    // 选中环呼吸：慢速左右荡一下 + 微缩放，提示「现在轮到它」（减弱动效时保持静止）。
    if (this.isSelected) {
      const wave = reducedMotion ? 0 : Math.sin(this.clock * 2.4);
      this.selection.rotation.z = -Math.PI / 2 + wave * .14;
      this.selection.scale.setScalar(1.09 + wave * .035);
    }
    this.updateStatusFx(reducedMotion);

    this.aimWeapon();
    // 次级运动：披风的骨骼链 / 冰翼的轻摆。节奏沿用「步伐—旋风—重砸」摆动量。
    const m = this.motion;
    const t = Math.min(1, this.elapsed / MOTION_DURATIONS[m]);
    const stride = m === 'walk' ? this.elapsed * Math.PI * 2 / MOTION_DURATIONS.walk : 0;
    const step = Math.sin(stride) * (m === 'walk' ? 1 : 0);
    const spin = m === 'spin' ? Math.sin(Math.PI * t) : 0;
    const smash = m === 'smash' ? smooth(t, .3, .52) - smooth(t, .59, 1) : 0;
    const thrust = m === 'thrust' ? (smooth(t, .3, .52) - smooth(t, .59, 1)) - .35 * (smooth(t, 0, .31) - smooth(t, .31, .51)) : 0;
    const recoil = m === 'hit' ? Math.sin(Math.PI * Math.sqrt(t)) : 0;
    const fall = m === 'death' ? smooth(t, .09, .89) : 0;
    const still = reducedMotion ? 0 : 1;
    for (const chain of this.chains) {
      const sway = chain.spec.sway;
      const amplitude = sway?.amplitude ?? 0.15, speed = sway?.speed ?? 1.3, phase = sway?.phase ?? 0;
      const count = chain.bones.length;
      for (let i = 0; i < count; i++) {
        const k = count === 1 ? 1 : i / (count - 1);
        const wave = Math.sin(this.clock * speed * (1 + 0.18 * i) + phase + i * 0.75) * amplitude * still;
        const flutter = Math.sin(this.clock * speed * 2.3 + phase * 2 + i) * amplitude * 0.32 * still;
        const trail = 0.36 * Math.abs(step) + 0.95 * spin + 0.62 * smash + 0.42 * thrust + 0.2 * Math.abs(recoil) + 0.7 * fall;
        chain.bones[i].rotation.x = (i === 0 ? chain.rest : 0) + wave * (0.45 + 0.55 * k) + trail * (0.22 + 0.78 * k) * (i === 0 ? 0.35 : 1) + flutter * k;
        chain.bones[i].rotation.z = Math.sin(this.clock * speed * 0.8 + phase + 0.4 + i) * amplitude * 0.28 * (0.4 + 0.6 * k) * still + 0.2 * step * k;
      }
    }
    for (const swayer of this.swayers) {
      const sway = swayer.spec.sway!;
      const amplitude = sway.amplitude, speed = sway.speed, phase = sway.phase ?? 0;
      swayer.pivot.rotation.set(
        swayer.base.x + Math.sin(this.clock * speed + phase) * amplitude * still + 0.25 * spin,
        swayer.base.y + Math.sin(this.clock * speed * 0.7 + phase + 1.1) * amplitude * 0.8 * still,
        swayer.base.z + Math.sin(this.clock * speed * 1.15 + phase + 0.5) * amplitude * 0.6 * still,
      );
    }
    this.updateTrail(delta, reducedMotion);
  }
  /** 挥砍拖尾：在挥砍 / 突刺 / 重砸 / 旋风 / 施法期间逐帧记录武器「握把 → 尖端」线段并衰减。 */
  private updateTrail(delta: number, reducedMotion: boolean): void {
    const trail = this.trail;
    if (!trail) return;
    if (reducedMotion) { trail.clear(); return; }
    const duration = MOTION_DURATIONS[this.motion];
    const window = TRAIL_WINDOWS[this.motion];
    const swing = !!window && !this.dead
      && this.elapsed > duration * window[0] && this.elapsed < duration * window[1];
    if (swing && this.grip) {
      this.figure.updateWorldMatrix(true, true);
      // 握点在握把原点：挥砍类内缘取握把稍下方（剑格/枪杆处）扫出整面扇带；
      // 施法只抬杖，改从杖头下方 0.28 拉到杖尖，在杖头扫出一道明亮的法术弧光。
      const inner = this.motion === 'cast' ? Math.max(0.05, this.trailReach - 0.28) : -0.02;
      trailBase.set(0, inner, 0).applyMatrix4(this.grip.matrixWorld);
      trailTip.set(0, this.trailReach, 0).applyMatrix4(this.grip.matrixWorld);
      this.root.worldToLocal(trailBase);
      this.root.worldToLocal(trailTip);
      trail.emit(trailBase, trailTip, window[2]);
    }
    trail.update(delta);
  }
  /**
   * 武器瞄准轨：独立武器挂在手掌骨骼上，但招式里需要「刀尖指哪打哪」——
   * 这里按招式曲线在角色自身坐标系里给出武器轴向，再换算回手掌局部四元数。
   * 剑/枪/杖的突刺、横扫、重砸、施法都因此有清晰的指向；受击/倒地交回 FK 自然甩动。
   */
  private aimWeapon(): void {
    const grip = this.grip;
    if (!grip) return;
    const m = this.motion;
    const t = Math.min(1, this.elapsed / MOTION_DURATIONS[m]);
    const kind = this.weaponKind;
    // 球面角：pitch 向 +Z（前）倾倒，yaw 向 +X（角色左）偏转；0 为竖直向上。
    let pitch = kind === 'staff' ? 0.1 : 0.26;
    let yaw = kind === 'blade' || kind === 'mace' ? -0.14 : 0.03;
    let roll = this.aimRoll;
    let weight = 1;
    if (kind === 'bow') { pitch = 0.02; yaw = 0.0; }
    const windup = smooth(t, 0, .31) - smooth(t, .31, .51);
    const strike = smooth(t, .3, .52) - smooth(t, .59, 1);
    const lift = m === 'smash' ? windup : 0;
    const smash = m === 'smash' ? strike : 0;
    if (m === 'walk') { pitch += 0.05 * Math.sin(this.elapsed * Math.PI * 2 / MOTION_DURATIONS.walk); }
    if (m === 'thrust') {
      const thrust = strike - .35 * windup;
      const k = smooth(t, .06, .32);
      pitch = 0.26 + (1.5 - 0.26) * k - 0.1 * windup; yaw = -0.1 + 0.12 * k - 0.25 * thrust * 0;
      weight = k;
      weight = 1;
    } else if (m === 'slash') {
      const k = smooth(t, .27, .58) - 0.12 * smooth(t, .62, 1);
      yaw = -1.25 + 2.5 * k; pitch = 0.34 - 0.22 * Math.sin(Math.PI * Math.min(1, k * 1.2));
      weight = smooth(t, .04, .2);
    } else if (m === 'smash') {
      pitch = 0.26 - 1.15 * lift + 2.35 * smash; yaw = -0.14 + 0.1 * smash;
      weight = smooth(t, .04, .2);
    } else if (m === 'cast') {
      const spell = strike + .53 * windup;
      pitch = (kind === 'staff' ? 0.1 : 0.26) + 0.62 * spell; yaw = 0.03 - 0.1 * spell; roll = 0;
      weight = smooth(t, .04, .2);
    } else if (m === 'spin') {
      pitch = 1.48; yaw = -1.35; weight = smooth(t, .04, .18);
    } else if (m === 'shoot') {
      const draw = smooth(t, 0, .4) - smooth(t, .47, .66);
      pitch = 0.0 - 0.06 * draw; yaw = 0.05 * draw; roll = this.aimRoll;
    } else if (m === 'hit' || m === 'block' || m === 'death') {
      if (m === 'block') { pitch = 0.78; yaw = -0.55; weight = smooth(t, 0, .18); }
      else weight = 0;
    }
    if (weight <= 0.001) {
      grip.quaternion.copy(this.gripRest);
      return;
    }
    const cp = Math.cos(pitch);
    aimDir.set(Math.sin(yaw) * cp, Math.cos(pitch), Math.sin(pitch) * cp).normalize();
    qAlign.setFromUnitVectors(UP, aimDir);
    qRoll.setFromAxisAngle(UP, roll);
    qAlign.multiply(qRoll);
    this.figure.updateWorldMatrix(true, true);
    this.figure.getWorldQuaternion(qFig).invert();
    const hand = this.aimHand === 'R' ? this.bones.handR : this.bones.handL;
    hand.getWorldQuaternion(qHand);
    // 手掌相对角色的旋转的逆 × 目标轴向
    qHand.premultiply(qFig).invert().multiply(qAlign);
    if (weight >= 0.999) grip.quaternion.copy(qHand);
    else grip.quaternion.copy(this.gripRest).slerp(qHand, weight);
  }

  flash(t: number, heal = false): void {
    for (const material of this.materials) {
      const standard = material as THREE.MeshStandardMaterial;
      if (!standard.emissive) continue;
      standard.emissive.set(heal ? 0x3fa378 : 0xff5833);
      standard.emissiveIntensity = Math.sin(Math.sqrt(t) * Math.PI) * 0.55;
    }
  }
  die(): number { this.dead = true; return this.play('death'); }
  updateLabel(camera: THREE.Camera, width: number, height: number): void {
    if (!this.root.visible) { this.label.hidden = true; return; }
    const p = this.root.position.clone();
    p.y += this.spec.labelY;
    // 沿相机上方向偏移，俯视时名牌也稳稳悬在头顶。
    p.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), 0.35).project(camera);
    this.label.hidden = this.dead || p.z > 1 || p.z < -1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1;
    this.label.style.transform = 'translate(-50%, -100%) translate(' + (p.x * 0.5 + 0.5) * width + 'px,' + (-p.y * 0.5 + 0.5) * height + 'px)';
  }
  dispose(): void {
    for (const material of this.materials) material.dispose();
    this.materials.length = 0;
    for (const skeleton of this.skeletons) skeleton.dispose();
    this.skeletons.length = 0;
    this.trail?.dispose();
    this.trail = undefined;
    this.selection.geometry.dispose(); this.selection.material.dispose();
    this.direction.geometry.dispose(); this.shadow.geometry.dispose(); this.shadow.material.dispose();
    for (const part of this.fxParts) { part.geometry.dispose(); part.material.dispose(); }
    this.fxParts = [];
    this.label.remove(); this.root.removeFromParent();
  }
}

