import * as THREE from 'three';
import type { Unit } from '@core/index';
import type { Assets } from './Assets';
import type { Figure } from './Figure';
import { cellWorld, facingAngle, angleTo } from './coordinates';

const durations = { idle: 2, walk: 0.39, cast: 0.7, shoot: 0.54, spin: 0.72, thrust: 0.48, slash: 0.52, hit: 0.28, block: 0.2, death: 0.59 };
type Motion = keyof typeof durations;

export class Miniature {
  readonly model = new THREE.Group();
  readonly paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74 });
  private head: THREE.Mesh;
  private right: THREE.Mesh;
  private left: THREE.Mesh;
  private boots: THREE.Mesh[];
  private aura?: THREE.Mesh;
  private motion: Motion = 'idle';
  private elapsed = 0;
  private clock = 0;

  constructor(parts: Figure, phase = 0) {
    this.clock = phase;
    const part = (geometry: THREE.BufferGeometry, x: number, y: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, this.paint);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.position.set(x, y, 0);
      this.model.add(mesh);
      return mesh;
    };
    part(parts.torso, 0, 0);
    this.head = part(parts.head, 0, 1.303);
    this.right = part(parts.right, -0.383, 0.76);
    this.left = part(parts.left, 0.383, 0.76);
    this.boots = [-1, 1].map((side) => part(parts.boot, side * 0.169, 0.372));
    if (parts.aura) this.aura = part(parts.aura, 0, 0.887);
    this.pose(0);
  }

  play(motion: Motion): number {
    if (this.motion !== motion || motion !== 'idle') this.elapsed = 0;
    this.motion = motion;
    return durations[motion];
  }

  pose(delta: number): void {
    this.clock += delta;
    this.elapsed += delta;
    const motion = this.motion;
    const t = Math.min(1, this.elapsed / durations[motion]);
    const swing = Math.sin(Math.PI * t);
    const step = motion === 'walk' ? Math.sin(this.elapsed * Math.PI * 2 / durations.walk) : 0;
    const breath = Math.sin(this.clock * 2.8);
    const recoil = motion === 'hit' ? swing : 0;
    const fall = motion === 'death' ? t * t : 0;
    const thrust = motion === 'thrust' ? swing : 0;
    const twist = motion === 'slash' ? Math.sin(t * Math.PI * 2) : 0;
    const raise = motion === 'cast' ? swing : 0;
    const turn = motion === 'spin' ? 2 * Math.PI * t : 0;
    this.model.rotation.set(0.12 * Math.abs(step) - recoil * 0.31 + thrust * 0.31, turn - twist * 0.72, fall * 1.45);
    this.model.position.set(0, Math.abs(step) * 0.103 + 0.017 * breath + 0.106 * raise, 0.216 * thrust - 0.124 * recoil);
    this.model.scale.setScalar(1 - fall);
    this.head.rotation.set(-0.411 + 0.027 * breath - recoil * 0.19, 0.059 * breath, -0.039 * step);
    this.right.rotation.set(-0.25 * step - 0.61 * raise + 1.074 * thrust + twist * 0.57, 0.83 * twist, -0.18 * raise);
    this.left.rotation.set(0.25 * step - 0.72 * raise - (motion === 'block' ? 0.67 * swing : 0), 0, 0.55 * raise);
    this.left.position.z = motion === 'shoot' ? -0.357 * swing : 0;
    this.right.position.z = thrust * 0.314 + (motion === 'shoot' ? swing * 0.193 : 0);
    this.boots[0].rotation.x = step * 0.746;
    this.boots[1].rotation.x = -step * 0.746;
    if (this.aura) {
      this.aura.rotation.y = this.clock * 1.29;
      this.aura.position.y = 0.949 + breath * 0.131 + raise * 0.41;
    }
  }
}

export class Character extends Miniature {
  readonly root = new THREE.Group();
  readonly label = document.createElement('div');
  private hpFill = document.createElement('i');
  private hpText = document.createElement('small');
  private selection: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private shadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private direction: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  private dead = false;
  private maxHp: number;
  private baseColor: number;
  private stance = new THREE.Group();

  constructor(readonly unitId: string, readonly defId: string, unit: Unit, assets: Assets, labels: HTMLElement) {
    super(assets.figure(defId), unit.pos.x * 0.37 + unit.pos.y * 0.19);
    this.maxHp = unit.maxHp;
    this.baseColor = unit.faction === 'player' ? 0x68deff : 0xff6852;
    this.stance.add(this.model);
    this.root.add(this.stance);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.594, 36), new THREE.MeshBasicMaterial({ color: 0x120d22, transparent: true, opacity: 0.52, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.087;
    this.shadow.renderOrder = 6;
    const paint = new THREE.MeshBasicMaterial({ color: this.baseColor });
    this.selection = new THREE.Mesh(new THREE.RingGeometry(0.553, 0.613, 48), paint);
    this.selection.rotation.x = -Math.PI / 2;
    this.selection.position.y = 0.09;
    this.direction = new THREE.Mesh(new THREE.ConeGeometry(0.122, 0.19, 4), paint);
    this.direction.rotation.x = Math.PI / 2;
    this.direction.position.set(0, 0.116, 0.688);
    this.root.add(this.shadow, this.selection, this.direction);
    this.label.className = 'actor-label ' + unit.faction;
    const name = document.createElement('span');
    name.textContent = unit.name;
    const bar = document.createElement('div');
    bar.className = 'actor-health';
    bar.append(this.hpFill);
    this.label.append(name, this.hpText, bar);
    labels.append(this.label);
    this.sync(unit);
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
    this.selection.scale.setScalar(on ? 1.121 : 1);
  }
  sync(unit: Unit): void {
    this.maxHp = unit.maxHp;
    this.setHp(unit.hp);
    this.root.position.copy(cellWorld(unit.pos));
    this.root.rotation.y = facingAngle[unit.facing];
    // Three-quarter resting pose; the marker still points along the exact combat axis.
    this.stance.rotation.y = -0.538 * Math.sin(this.root.rotation.y);
    this.root.visible = unit.hp > 0;
    this.label.hidden = unit.hp <= 0;
    if (unit.hp > 0) { this.dead = false; this.play('idle'); }
    this.label.dataset.status = unit.statuses.map((s) => ({ burn: '燃烧', stun: '眩晕', vulnerable: '破防' })[s.id]).join(' · ');
  }
  flash(t: number, heal = false): void {
    this.paint.emissive.set(heal ? 0x3fa378 : 0xff5833);
    this.paint.emissiveIntensity = Math.sin(t * Math.PI) * 0.7;
  }
  die(): number { this.dead = true; return this.play('death'); }
  update(delta: number, camera: THREE.Camera, width: number, height: number): void {
    if (!this.root.visible) { this.label.hidden = true; return; }
    this.pose(delta);
    const p = this.root.position.clone();
    p.y += 1.39;
    // Offset in camera-up, so bars stay above the head even in the overhead view.
    p.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), 0.8).project(camera);
    this.label.hidden = this.dead || p.z > 1 || p.z < -1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1;
    this.label.style.transform = 'translate(-50%, -100%) translate(' + (p.x * 0.5 + 0.5) * width + 'px,' + (-p.y * 0.5 + 0.5) * height + 'px)';
  }
  dispose(): void {
    this.paint.dispose();
    this.selection.geometry.dispose(); this.selection.material.dispose();
    this.direction.geometry.dispose(); this.shadow.geometry.dispose(); this.shadow.material.dispose();
    this.label.remove(); this.root.removeFromParent();
  }
}
