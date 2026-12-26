import * as THREE from 'three';

export interface TrailSample {
  /** 武器握把一端（丝带内缘，几乎透明）。 */
  base: THREE.Vector3;
  /** 武器尖端（丝带外缘，最亮）。 */
  tip: THREE.Vector3;
  age: number;
  /** 这一帧的强度权重（重砸 / 横扫拉满，施法与突刺稍收，避免光带压过技能特效）。 */
  weight: number;
}

const BASE_ALPHA = 0.015;
const TIP_ALPHA = 0.5;

/**
 * 武器挥砍拖尾：把最近若干帧的「握把 → 武器尖端」线段连成一条加色丝带。
 * 越旧的采样越透明；握把一侧淡出、尖端一侧最亮，形成刀刃扫过的弧形光带。
 * 只负责几何记录与衰减，何时记录由 Character 按招式节奏决定（reducedMotion 下不记录）。
 */
export class WeaponTrail {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly samples: TrailSample[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly indices: number[] = [];
  private readonly tipColor: THREE.Color;
  private readonly baseColor: THREE.Color;
  private readonly capacity: number;
  private readonly life: number;
  private readonly strength: number;

  constructor(tint: number, options: { capacity?: number; life?: number; strength?: number } = {}) {
    this.capacity = options.capacity ?? 14;
    this.life = options.life ?? 0.16;
    this.strength = options.strength ?? 1;
    this.tipColor = new THREE.Color(tint).lerp(new THREE.Color(0xffffff), 0.28).multiplyScalar(1.12);
    this.baseColor = new THREE.Color(tint).multiplyScalar(0.32);
    this.positions = new Float32Array(this.capacity * 2 * 3);
    this.colors = new Float32Array(this.capacity * 2 * 4);
    for (let i = 0; i < this.capacity - 1; i++) {
      const b0 = i * 2, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3;
      this.indices.push(b0, t0, t1, b0, t1, b1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 4).setUsage(THREE.DynamicDrawUsage));
    geometry.setIndex(this.indices);
    geometry.setDrawRange(0, 0);
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    material.forceSinglePass = true;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'weapon-trail';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    this.mesh.visible = false;
  }

  /** 当前存活采样数（测试与调试用）。 */
  get count(): number { return this.samples.length; }
  /** 最近一帧尖端顶点的不透明度（0 表示已衰减完）。 */
  get headAlpha(): number { return this.samples.length ? this.colors[3] : 0; }

  /** 记录一帧「握把-尖端」位置（调用方保证同一坐标系，Character 用根节点局部空间）。 */
  emit(base: THREE.Vector3, tip: THREE.Vector3, weight = 1): void {
    this.samples.unshift({ base: base.clone(), tip: tip.clone(), age: 0, weight: Math.max(0, weight) });
    if (this.samples.length > this.capacity) this.samples.length = this.capacity;
  }

  /** 按 dt 衰减采样并重建丝带；不足两段存活采样时隐藏。 */
  update(dt: number): void {
    let kept = 0;
    for (const sample of this.samples) {
      sample.age += dt;
      if (sample.age < this.life) this.samples[kept++] = sample;
    }
    this.samples.length = kept;
    const n = this.samples.length;
    if (n < 2) {
      this.mesh.visible = false;
      this.mesh.geometry.setDrawRange(0, 0);
      return;
    }
    for (let i = 0; i < n; i++) {
      const sample = this.samples[i];
      const fade = Math.min(1, Math.pow(1 - sample.age / this.life, 1.5) * this.strength * sample.weight);
      const b = i * 6, c = i * 8;
      this.positions[b] = sample.base.x; this.positions[b + 1] = sample.base.y; this.positions[b + 2] = sample.base.z;
      this.positions[b + 3] = sample.tip.x; this.positions[b + 4] = sample.tip.y; this.positions[b + 5] = sample.tip.z;
      this.colors[c] = this.baseColor.r; this.colors[c + 1] = this.baseColor.g; this.colors[c + 2] = this.baseColor.b; this.colors[c + 3] = fade * BASE_ALPHA;
      this.colors[c + 4] = this.tipColor.r; this.colors[c + 5] = this.tipColor.g; this.colors[c + 6] = this.tipColor.b; this.colors[c + 7] = fade * TIP_ALPHA;
    }
    const attributes = this.mesh.geometry.attributes;
    attributes.position.needsUpdate = true;
    attributes.color.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, (n - 1) * 6);
    this.mesh.visible = true;
  }

  /** 立刻清空（换位、复活、切换招式时避免拖尾跨格）并隐藏。 */
  clear(): void {
    this.samples.length = 0;
    this.mesh.visible = false;
    this.mesh.geometry.setDrawRange(0, 0);
  }

  dispose(): void {
    this.clear();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
