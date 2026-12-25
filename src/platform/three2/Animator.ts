import * as THREE from 'three';
import type { SkeletonBones } from './Rig';

/** 与 v1 完全一致的招式时长，技能特效与移动节奏直接复用。 */
export const MOTION_DURATIONS = {
  idle: 2, walk: .52, cast: .74, shoot: .61, spin: .73, thrust: .57, slash: .61, smash: .86, hit: .28, block: .2, death: .68,
} as const;
export type Motion = keyof typeof MOTION_DURATIONS;

export interface MotionStyle {
  heavy: boolean;
  mage: boolean;
  /** 长柄武器（法杖/长枪）：持握时肘部更直、突刺时双手配合。 */
  pole: boolean;
  ranged: boolean;
}

export interface RootOffset {
  rotation: [number, number, number];
  position: [number, number, number];
  scale: number;
}

interface Rot { x: number; y: number; z: number }
const rot = (): Rot => ({ x: 0, y: 0, z: 0 });
const smooth = THREE.MathUtils.smoothstep;
const tau = Math.PI * 2;

/**
 * 骨骼驱动的程序化动画：静止姿势是 T-pose，叠加上「持械站姿」后按招式曲线摆骨骼。
 * 和 v1 的网格级摆动同一套节奏（呼吸、蓄力—出手—收势、倒地淡出），但这里是真骨骼旋转。
 */
export class PoseAnimator {
  constructor(private bones: SkeletonBones, private style: MotionStyle) {}

  pose(motion: Motion, elapsed: number, clock: number, reducedMotion = false): RootOffset {
    const b = this.bones;
    const d = MOTION_DURATIONS[motion];
    const t = Math.min(1, elapsed / d);
    const m = motion;
    const still = reducedMotion ? 0 : 1;

    const stride = m === 'walk' ? elapsed * tau / MOTION_DURATIONS.walk : 0;
    const step = Math.sin(stride) * (m === 'walk' ? 1 : 0);
    const breath = Math.sin(clock * 2.15) * still;
    const sway = Math.sin(clock * 0.9) * still;
    const look = Math.sin(clock * 0.5) * still;

    const recoil = m === 'hit' ? Math.sin(Math.PI * Math.sqrt(t)) : 0;
    const fall = m === 'death' ? smooth(t, .09, .89) : 0;
    const windup = smooth(t, 0, .31) - smooth(t, .31, .51);
    const strike = smooth(t, .3, .52) - smooth(t, .59, 1);
    const thrust = m === 'thrust' ? strike - .35 * windup : 0;
    const sweep = m === 'slash' ? strike - .78 * windup : 0;
    const smash = m === 'smash' ? strike : 0;
    const lift = m === 'smash' ? windup : 0;
    const brace = m === 'block' ? Math.sin(t * Math.PI) : smash;
    const spell = m === 'cast' ? strike + .53 * windup : 0;
    const draw = m === 'shoot' ? smooth(t, 0, .4) - smooth(t, .47, .66) : 0;
    const spin = m === 'spin' ? Math.sin(Math.PI * t) : 0;

    // ---------- 躯干 ----------
    const hips = rot(), spine = rot(), chest = rot(), neck = rot(), head = rot();
    const armDown = this.style.heavy ? 1.02 : 1.08;
    const elbow = this.style.pole ? 0.26 : 0.38;

    spine.x += 0.018 * breath + 0.05 * brace + 0.035 * still;
    chest.x += 0.022 * breath + 0.02 * still;
    head.x += -0.012 * breath;
    head.y += 0.10 * look;

    // 走
    spine.x += 0.05 * (m === 'walk' ? 1 : 0);
    spine.y += 0.07 * step;
    chest.y += -0.05 * step;
    hips.x += 0.03 * step;
    // 突刺
    spine.x += 0.22 * thrust + 0.06 * windup;
    chest.x += 0.10 * thrust;
    chest.y += 0.30 * thrust;
    hips.x += 0.05 * thrust;
    head.x += 0.06 * thrust;
    head.y += -0.24 * thrust;
    // 横扫
    chest.y += 0.35 * windup - 0.55 * sweep;
    hips.y += 0.12 * windup - 0.22 * sweep;
    spine.x += 0.08 * sweep;
    head.y += -0.12 * windup + 0.3 * sweep;
    // 重砸
    spine.x += -0.28 * lift + 0.42 * smash;
    chest.x += -0.12 * lift + 0.16 * smash;
    head.x += -0.10 * lift + 0.10 * smash;
    // 施法
    spine.x += 0.06 * spell;
    chest.x += 0.05 * spell;
    chest.y += 0.12 * spell;
    head.x += -0.06 * spell;
    // 射箭
    chest.y += -0.32 * draw;
    hips.y += -0.10 * draw;
    spine.x += -0.04 * draw;
    head.y += 0.26 * draw;
    // 旋风
    spine.x += 0.06 * spin;
    // 受击
    spine.x += -0.34 * recoil;
    chest.x += -0.16 * recoil;
    head.x += -0.18 * recoil;
    // 格挡
    spine.x += 0.18 * brace;
    chest.x += 0.10 * brace;
    head.x += 0.08 * brace;
    // 倒地
    spine.x += -0.2 * fall;
    head.x += -0.22 * fall;

    // ---------- 手臂（右 = 持械手，左 = 副手/弓手） ----------
    const upperR = rot(), foreR = rot(), handR = rot();
    const upperL = rot(), foreL = rot(), handL = rot();
    upperR.x = -0.12 + 0.02 * sway; upperR.z = armDown + 0.018 * breath;
    upperL.x = -0.12 - 0.02 * sway; upperL.z = -armDown - 0.018 * breath;
    foreR.y = elbow; foreL.y = -elbow;

    // 走：手臂与腿反向摆动
    upperR.x += 0.40 * step; upperL.x += -0.40 * step;
    foreR.y += 0.12 * Math.max(0, step); foreL.y += -0.12 * Math.max(0, -step);

    // 突刺：持械臂前送、副手后摆平衡；长柄武器副手也向前托举
    upperR.z += -0.5 * thrust + 0.08 * windup;
    upperR.x += -1.05 * thrust + 0.26 * windup;
    upperR.y += 0.52 * thrust;
    foreR.y += -0.3 * thrust;
    if (this.style.pole) {
      upperL.z += 0.35 * thrust; upperL.y += -0.6 * thrust; upperL.x += -0.1 * thrust; foreL.y += 0.52 * thrust;
    } else {
      upperL.z += -0.36 * thrust; upperL.x += 0.62 * thrust; foreL.y += -0.18 * thrust;
    }

    // 横扫：从右后方挥向左前方
    upperR.z += -0.75 * sweep + 0.1 * windup;
    upperR.x += -0.55 * sweep + 0.3 * windup;
    foreR.y += -0.3 * sweep;
    upperL.z += 0.35 * sweep; upperL.x += 0.25 * sweep; foreL.y += 0.1 * sweep;

    // 重砸：双臂举过头顶再砸下
    const heavyLift = this.style.heavy ? 1 : 0.86;
    upperR.x += -2.45 * lift * heavyLift - 0.55 * smash;
    upperR.z += -0.35 * lift - 0.22 * smash;
    foreR.y += 0.34 * lift - 0.22 * smash;
    upperL.x += -2.15 * lift * heavyLift - 0.4 * smash;
    upperL.z += 0.35 * lift + 0.22 * smash;
    foreL.y += -0.34 * lift + 0.22 * smash;

    // 施法：杖臂抬起、另一只手掌前推
    upperR.z += -0.5 * spell; upperR.x += -0.52 * spell; foreR.y += -0.14 * spell;
    handR.x += -0.22 * spell;
    upperL.z += 0.82 * spell; upperL.y += -0.88 * spell; upperL.x += -0.18 * spell; foreL.y += 0.3 * spell; handL.x += -0.25 * spell;

    // 射箭：左臂举弓前指、右臂拉弦到脸侧
    upperL.z += 1.03 * draw; upperL.y += -1.36 * draw; upperL.x += -0.22 * draw; foreL.y += 0.38 * draw;
    upperR.z += -0.62 * draw; upperR.x += -0.95 * draw; foreR.y += 1.55 * draw; handR.y += 0.2 * draw;

    // 旋风：双臂平展
    upperR.z += -1.0 * spin; upperR.x += -0.22 * spin; foreR.y += -0.3 * spin;
    upperL.z += 0.95 * spin; upperL.x += -0.1 * spin; foreL.y += 0.3 * spin;

    // 受击
    upperR.x += 0.32 * recoil; upperR.z += 0.14 * recoil; foreR.y += -0.18 * recoil;
    upperL.x += 0.32 * recoil; upperL.z += -0.14 * recoil; foreL.y += 0.18 * recoil;
    head.y += 0.1 * recoil;

    // 格挡：双臂收在身前
    upperR.x += -0.82 * brace; upperR.z += -0.12 * brace; foreR.y += 0.55 * brace;
    upperL.x += -0.72 * brace; upperL.z += 0.35 * brace; foreL.y += -0.35 * brace;

    // 倒地：手臂松开
    upperR.z += 0.32 * fall; upperL.z += -0.32 * fall;

    // ---------- 腿 ----------
    const thighR = rot(), shinR = rot(), footR = rot();
    const thighL = rot(), shinL = rot(), footL = rot();
    thighR.z = 0.055; thighL.z = -0.055;
    shinR.x = 0.06; shinL.x = 0.06;

    // 走
    thighL.x += -0.52 * step; thighR.x += 0.52 * step;
    shinL.x += 0.52 * Math.max(0, Math.cos(stride)) * (m === 'walk' ? 1 : 0);
    shinR.x += 0.52 * Math.max(0, -Math.cos(stride)) * (m === 'walk' ? 1 : 0);
    footL.x += 0.18 * Math.max(0, -step) * (m === 'walk' ? 1 : 0);
    footR.x += 0.18 * Math.max(0, step) * (m === 'walk' ? 1 : 0);

    // 突刺：前后开立
    thighL.x += -0.34 * thrust; shinL.x += 0.36 * thrust;
    thighR.x += 0.28 * thrust; shinR.x += 0.22 * thrust;

    // 横扫 / 旋风：重心微降、双腿错开
    thighL.x += -0.16 * sweep + -0.14 * spin; shinL.x += 0.22 * sweep + 0.2 * spin;
    thighR.x += 0.12 * sweep + 0.14 * spin; shinR.x += 0.16 * sweep + 0.2 * spin;

    // 施法 / 射箭：轻蹲蓄势
    thighL.x += -0.14 * spell; shinL.x += 0.2 * spell;
    thighR.x += -0.12 * spell; shinR.x += 0.18 * spell;
    thighL.x += -0.1 * draw; shinL.x += 0.12 * draw;
    thighR.x += 0.08 * draw; shinR.x += 0.1 * draw;

    // 格挡 / 重砸：屈膝下蹲
    thighL.x += -0.4 * brace; shinL.x += 0.62 * brace;
    thighR.x += -0.4 * brace; shinR.x += 0.62 * brace;

    // 受击 / 倒地
    thighL.x += -0.12 * recoil - 0.12 * fall; shinL.x += 0.18 * recoil + 0.2 * fall;
    thighR.x += -0.12 * recoil - 0.12 * fall; shinR.x += 0.18 * recoil + 0.2 * fall;

    // ---------- 写回骨骼 ----------
    b.hips.rotation.set(hips.x, hips.y, hips.z);
    b.spine.rotation.set(spine.x, spine.y, spine.z);
    b.chest.rotation.set(chest.x, chest.y, chest.z);
    b.neck.rotation.set(neck.x, neck.y, neck.z);
    b.head.rotation.set(head.x, head.y, head.z);
    b.upperArmR.rotation.set(upperR.x, upperR.y, upperR.z);
    b.foreArmR.rotation.set(foreR.x, foreR.y, foreR.z);
    b.handR.rotation.set(handR.x, handR.y, handR.z);
    b.upperArmL.rotation.set(upperL.x, upperL.y, upperL.z);
    b.foreArmL.rotation.set(foreL.x, foreL.y, foreL.z);
    b.handL.rotation.set(handL.x, handL.y, handL.z);
    b.thighR.rotation.set(thighR.x, thighR.y, thighR.z);
    b.shinR.rotation.set(shinR.x, shinR.y, shinR.z);
    b.footR.rotation.set(footR.x, footR.y, footR.z);
    b.thighL.rotation.set(thighL.x, thighL.y, thighL.z);
    b.shinL.rotation.set(shinL.x, shinL.y, shinL.z);
    b.footL.rotation.set(footL.x, footL.y, footL.z);

    // 根节点位移/翻转与 v1 的模型级运动一致。
    const turn = m === 'spin' ? tau * smooth(t, .12, .93) : 0;
    return {
      rotation: [-fall * 1.32, turn, fall * 0.44],
      position: [
        .018 * step - .076 * windup * Math.abs(sweep),
        .041 * Math.abs(step) - .068 * brace - .043 * Math.abs(thrust) - .038 * spin,
        .116 * thrust + .055 * sweep + .048 * smash - .105 * recoil,
      ],
      scale: m === 'death' ? 1 - smooth(t, .78, 1) : 1,
    };
  }
}
