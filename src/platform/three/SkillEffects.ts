import * as THREE from 'three';
import { directionTo, resolvePattern, type ContentRegistry, type GridBoard, type Position } from '@core/index';
import { angleTo, cellWorld, CELL } from './coordinates';
import type { Effect } from './Assets';
import type { Motion } from './Character';
import type { Timeline } from './Timeline';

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
/** Anything that can cast a skill: the v1 sculpt and the v2 rigged actors both satisfy this. */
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

/** Each phase owns its transient geometry. Timeline cancellation also releases the phase. */
export class SkillEffects {
  readonly light = new THREE.PointLight(0xffffff, 0, 4.5);
  private readonly glow = softSpot();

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
    const dust = sparks(points.length * count, color, this.glow);
    group.add(dust.mesh);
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
    await this.phase(group, this.reduced ? .34 : wind || ice ? .76 : .61, t => {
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

  async debris(point: THREE.Vector3, color: number) {
    const dust = sparks(this.reduced ? 8 : 42, color, this.glow);
    const group = new THREE.Group(); group.position.copy(point); group.add(dust.mesh);
    await this.phase(group, .34, t => {
      for (let i = 0; i < dust.pos.count; i++) {
        const a = i*2.4, r = (i%7+1)*.13*t;
        dust.pos.setXYZ(i, Math.cos(a)*r, .16 + Math.sin(t*Math.PI)*(.4 + i%9*.11), Math.sin(a)*r);
      }
      dust.mesh.material.opacity = 1-t;
      dust.pos.needsUpdate = true;
    });
  }

  dispose() { this.glow.dispose(); this.light.dispose(); }
}
