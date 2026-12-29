/**
 * 招式时长表（秒）：idle / walk / cast / shoot / spin / thrust / slash / smash / hit / block / death。
 * 骨骼动画（three2/Animator.ts）与技能特效（SkillEffects.ts）共用同一套节奏。
 */
export const MOTION_DURATIONS = {
  idle: 2, walk: .52, cast: .74, shoot: .61, spin: .73, thrust: .57, slash: .61, smash: .86, hit: .28, block: .2, death: .68,
} as const;
export type Motion = keyof typeof MOTION_DURATIONS;
