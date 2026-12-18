import * as THREE from 'three';
import type { Unit } from '@core/index';
import type { Assets } from './Assets';
import { palm, type Figure } from './Figure';
import { cellWorld, facingAngle, angleTo } from './coordinates';

const durations = { idle: 2, walk: .52, cast: .74, shoot: .61, spin: .73, thrust: .57, slash: .61, smash: .86, hit: .28, block: .2, death: .68 };
export type Motion = keyof typeof durations;
const smooth = THREE.MathUtils.smoothstep;

function costume(map: THREE.Texture | null, faces: THREE.Texture | null,
  lids: THREE.IUniform<number>, gaze: THREE.IUniform<number>) {
  const material = new THREE.MeshStandardMaterial({ map, vertexColors: true, side: THREE.DoubleSide, roughness: .82 });
  if (faces) material.defines = { ...material.defines, USE_FACE_ATLAS: 1 };
  // Keep cloth, polished edges and glowing inlays in the same draw call per joint.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.faceAtlas = { value: faces };
    shader.uniforms.lidFrame = lids;
    shader.uniforms.irisShift = gaze;
    const varying = 'varying vec2 vFinish; varying vec3 vTailor;\n';
    shader.vertexShader = varying + 'attribute vec2 finishType;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vFinish = finishType; vTailor = position;');
    shader.fragmentShader = varying + 'uniform sampler2D faceAtlas; uniform float lidFrame, irisShift;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', '')
      .replace('#include <metalnessmap_fragment>', `
        #include <metalnessmap_fragment>
        bool matte = vFinish.x > .25 && vFinish.x < .75;
        #ifdef USE_MAP
          // Derive the footprint before branching between atlas regions.
          vec2 faceScale = vec2(1., 350./512.);
          vec2 dx = dFdx(vMapUv) * faceScale, dy = dFdy(vMapUv) * faceScale;
          if (vFinish.y < 0.) {
            // Follow each lock, fading subpixel strands before they alias at board scale.
            float t = vMapUv.y;
            float phase = vMapUv.x * 6.283185 + .052 * sin(6. * t + vMapUv.x * 12.56637);
            float coarse = sin(phase * 9. + t) * (1. - smoothstep(.08, .32, fwidth(phase)));
            float fine = sin(phase * 31. - t * 2.) * (1. - smoothstep(.03, .1, fwidth(phase)));
            float sheen = max(0., 1. - 6. * abs(t - .48 - .08 * sin(phase * 2.)));
            diffuseColor.rgb *= .97 + .22 * coarse + .21 * fine + .42 * sheen;
          } else if (matte && vFinish.y > 0.) {
            #ifdef USE_FACE_ATLAS
              // Each tile holds the open face (350) and three 54px eyelid strips.
              float row = 2. * (1. - vMapUv.y);
              float y = fract(row) * 350.;
              vec2 uv = vec2(vMapUv.x, 1. - .5 * (floor(row) + y / 512.));
              vec4 skin = textureGrad(faceAtlas, uv, dx, dy);
              if (y > 163. && y < 203.) {
                // Fade to the open face before a pixel covers the strip's padding.
                float eyeDetail = 1. - smoothstep(4., 8., length(vec2(dx.y, dy.y)) * 1024.);
                if (lidFrame > 0.) {
                  uv.y -= (350. - 156. + (lidFrame - 1.) * 54.) / 1024.;
                  skin = mix(skin, textureGrad(faceAtlas, uv, dx, dy), eyeDetail);
                }
                // Both samples must be on the cornea. Never drag lashes or eyelids with the iris.
                if (irisShift != 0. && skin.a < .9 && eyeDetail > 0.) {
                  uv.x -= irisShift / float(textureSize(faceAtlas, 0).x);
                  vec4 shifted = textureGrad(faceAtlas, uv, dx, dy);
                  float inside = 1. - smoothstep(.5, .9, max(skin.a, shifted.a));
                  skin.rgb = mix(skin.rgb, shifted.rgb, eyeDetail * inside);
                }
              }
              // Atlas alpha stores relative roughness, not transparency. A blink covers the corneal shine.
              roughnessFactor *= mix(1., skin.a, vFinish.y);
              diffuseColor.rgb = mix(diffuseColor.rgb, skin.rgb, vFinish.y);
            #endif
          } else if (!matte) {
            vec3 pigment = texture2D(map, vMapUv, -.63).rgb;
            diffuseColor.rgb = mix(diffuseColor.rgb, pigment * 1.21, vFinish.y);
            totalEmissiveRadiance += .23 * pigment * smoothstep(.8,1.,vFinish.y);
          }
        #endif
        float metal = step(.75, vFinish.x);
        float glow = max(-vFinish.x, 0.);
        vec3 p = vTailor * vec3(91., 115., 91.);
        float weave = sin(p.x + p.z + p.y) * sin(p.x - p.z - p.y);
        float detail = 1. - smoothstep(.9, 4., length(fwidth(p)));
        float wear = sin(p.y*.93 + sin(p.x*.34) + p.z) * sin(p.x*.69 - p.z*.82);
        if (matte) totalEmissiveRadiance += (.135 + vec3(.103, .077, .061) * max(vFinish.y, 0.)) * diffuseColor.rgb;
        else diffuseColor.rgb *= 1. + detail * (1. - smoothstep(.8,1.,vFinish.y)) * mix(.21*weave, .19*wear, metal);
        metalnessFactor = metal * .68;
        roughnessFactor -= (metal + glow)*.46 + metal*wear*detail*.14;
        totalEmissiveRadiance += glow*diffuseColor.rgb*1.24;
      `);
  };
  return material;
}

export class Miniature {
  readonly model = new THREE.Group();
  readonly paint: THREE.MeshStandardMaterial;
  private readonly upper = new THREE.Group();
  private readonly mage: boolean;
  private readonly pole: boolean;
  private readonly heavy: boolean;
  private head: THREE.Mesh;
  private cape: THREE.Mesh;
  private coat: THREE.Mesh;
  private limbs: { arm: THREE.Mesh; forearm: THREE.Mesh; thigh: THREE.Mesh; shin: THREE.Mesh }[];
  private motion: Motion = 'idle';
  private elapsed = 0;
  private clock = 0;
  private readonly lids = { value: 0 };
  private readonly gaze = { value: 0 };
  private readonly blinkPeriod: number;

  constructor(parts: Figure, phase = 0, portrait: THREE.Texture | null = null, faces: THREE.Texture | null = null) {
    this.clock = phase;
    this.blinkPeriod = 4.1 + .85 * Math.sin(phase * 5.3);
    this.paint = costume(portrait, faces, this.lids, this.gaze);
    this.mage = parts.head.name.endsWith('mage');
    this.pole = this.mage || parts.head.name === 'lancer';
    this.heavy = parts.head.name === 'enemy_heavy';
    if (this.heavy) this.upper.scale.set(1.12, 1.03, 1.12);
    const part = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, x: number, y: number, z = 0) => {
      const mesh = new THREE.Mesh(geometry, this.paint);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };
    this.upper.position.y = 1.2;
    this.model.add(this.upper);
    part(this.upper, parts.torso, 0, -1.2);
    this.coat = part(this.model, parts.coat, 0, 0);
    this.head = part(this.upper, parts.head, 0, .869, .037);
    this.cape = part(this.upper, parts.cape, 0, .607);
    this.limbs = [-1, 1].map(side => {
      const arm = part(this.upper, parts.sleeve, side * .272, .573);
      const forearm = part(arm, side < 0 ? parts.right : parts.left, 0, -.369);
      const thigh = part(this.model, parts.thigh, side * .127, 1.066);
      const shin = part(thigh, parts.boot, 0, -.523, .022);
      return { arm, forearm, thigh, shin };
    });
    this.pose(0);
  }

  handPosition(left: boolean): THREE.Vector3 {
    return this.limbs[left ? 1 : 0].forearm.localToWorld(new THREE.Vector3(...palm));
  }

  play(motion: Motion): number {
    if (this.motion !== motion || motion !== 'idle') this.elapsed = 0;
    this.motion = motion;
    return durations[motion];
  }

  pose(delta: number, reducedMotion = false): void {
    this.clock += delta;
    this.elapsed += delta;
    const m = this.motion, t = Math.min(1, this.elapsed / durations[m]);
    const stride = m === 'walk' ? this.elapsed * Math.PI * 2 / durations.walk : 0;
    const step = Math.sin(stride), breath = Math.sin(this.clock * 2.15);
    const recoil = m === 'hit' ? Math.sin(Math.PI * Math.sqrt(t)) : 0;
    const fall = m === 'death' ? smooth(t, .09, .89) : 0;
    // Alternate a short and a long pause. A glance follows the blink, not the breathing cycle.
    const cycle = (this.clock + 1.3) % (2 * this.blinkPeriod);
    const blink = cycle < .82 * this.blinkPeriod ? cycle : cycle - .82 * this.blinkPeriod;
    const idle = !reducedMotion && m === 'idle';
    const direction = idle ? Math.cos((this.clock - blink) * .68) : 0;
    const glance = direction * (smooth(blink, .07, .46) - smooth(blink, .94, 1.56));
    // The eyes acquire the target first, then compensate as the head turns. Units: atlas texels.
    const focus = direction * (smooth(blink, .08, .16) - smooth(blink, .88, .99));
    this.gaze.value = 2.7 * focus - 1.4 * glance;
    let close = 0;
    if (idle) close = smooth(blink, 0, .065) - smooth(blink, .09, .2);
    else if (m === 'hit') close = recoil;
    else if (m === 'death') close = smooth(t, 0, .2);
    this.lids.value = reducedMotion ? 0 : Math.round(close * 3);
    // Longer anticipation, fast extension at contact, then a weighted recovery.
    const windup = smooth(t, 0, .31) - smooth(t, .31, .51);
    const strike = smooth(t, .3, .52) - smooth(t, .59, 1);
    const thrust = m === 'thrust' ? strike - .35 * windup : 0;
    const sweep = m === 'slash' ? strike - .78 * windup : 0;
    const smash = m === 'smash' ? strike : 0;
    const lift = m === 'smash' ? windup : 0;
    const brace = m === 'block' ? Math.sin(t * Math.PI) : smash;
    const spell = m === 'cast' ? strike + .53 * windup : 0;
    const draw = m === 'shoot' ? smooth(t,0,.4) - smooth(t,.47,.66) : 0;
    const spin = m === 'spin' ? Math.sin(Math.PI*t) : 0;
    const turn = m === 'spin' ? 2 * Math.PI * smooth(t,.12,.93) : 0;
    this.model.rotation.set(-fall*1.32, turn, fall*.44);
    this.model.position.set(.018*step - .076*windup*Math.abs(sweep),
      .041*Math.abs(step) - .068*brace - .043*Math.abs(thrust) - .038*spin, .116*thrust - .064*recoil);
    this.model.scale.setScalar(m === 'death' ? 1 - smooth(t,.78,1) : 1);
    this.upper.position.y = 1.2 + .009*breath;
    this.upper.position.z = .135*thrust + .047*spell;
    this.upper.rotation.set((this.heavy ? .104 : .035) + .103*Math.abs(step) - .3*recoil + .25*thrust + .095*spell + .15*brace + .55*smash - .31*lift,
      (this.pole ? -.15 : -.267) + .15*step + .74*sweep + .55*thrust - .46*draw + .18*spell, .018*breath + .1*recoil);
    this.head.rotation.set(-.114 + .017*breath - .14*recoil - .16*thrust,
      -.61*this.upper.rotation.y + .018*breath + .075*glance, -.022*step - .016*glance);
    this.cape.rotation.set(.037 + .033*breath + .146*Math.abs(step) + .39*spin + .23*smash,
      -.37*this.upper.rotation.y - .46*spin, .049*Math.sin(this.clock*1.7) + .14*step);
    this.coat.rotation.y = -.13*step + .18*sweep - .33*spin;
    this.coat.position.z = .011 + .065*Math.abs(step);
    this.coat.scale.z = 1.07 + .53*Math.abs(step) + .12*Math.abs(thrust);
    for (let i=0; i<2; i++) {
      const side = i ? 1 : -1;
      const { arm, forearm, thigh, shin } = this.limbs[i];
      const reach = i ? spell*.94 + brace*.66 - .44*draw : thrust*1.16 + .76*draw + .56*sweep + 1.99*lift + .35*smash + .59*spin;
      const rest = i ? (this.mage ? -.33 : .129) : this.pole ? -.243 : -.168;
      arm.rotation.set(rest + .29*side*step - reach + .017*breath + .19*recoil,
        i ? -.35*spell - .59*draw : .76*sweep - spin*.68, side*(.23 + (i ? .29*spell : .59*spin+.3*Math.abs(sweep))));
      if (i) {
        forearm.rotation.set((this.mage ? -.399 : .092) + .39*spell - .36*brace - .97*draw,
          -.23 - .082*step + .25*spell, this.mage ? 1.32 - .66*spell : .07);
      } else {
        forearm.rotation.set((this.pole ? .43 : .149) + (this.pole ? 1.98 : 1.59)*thrust + .88*sweep + .67*draw - .39*spell + .94*smash + .72*lift + .89*spin,
          -.066 - .082*step + .4*sweep, this.pole ? .345 : -.146);
      }
      const flex = m === 'walk' ? Math.max(0, side*Math.cos(stride)) : 0;
      thigh.rotation.set(-.061 - side*(.095 + .48*step + .126*thrust) - .29*flex - .18*brace,-side*.095,side*.085);
      shin.rotation.x = .139 + .662*flex + .29*brace;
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
    super(assets.figure(defId), unit.pos.x * 0.37 + unit.pos.y * 0.19, assets.portrait(defId), assets.surface('faces'));
    this.maxHp = unit.maxHp;
    this.baseColor = unit.faction === 'player' ? 0x68deff : 0xff6852;
    this.stance.add(this.model);
    this.root.add(this.stance);
    const shade = new THREE.CircleGeometry(.666, 36);
    const colors = new Float32Array(shade.attributes.position.count * 4);
    colors[3] = .86;
    shade.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    this.shadow = new THREE.Mesh(shade, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.087;
    this.shadow.renderOrder = 12;
    const paint = new THREE.MeshBasicMaterial({ color: this.baseColor });
    this.selection = new THREE.Mesh(new THREE.RingGeometry(.57, .604, 64, 1, .17, Math.PI*2-.34), paint);
    this.selection.rotation.set(-Math.PI / 2, 0, -Math.PI / 2);
    this.selection.position.y = 0.09;
    this.direction = new THREE.Mesh(new THREE.ConeGeometry(.084, .163, 4), paint);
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
    this.paint.emissiveIntensity = Math.sin(Math.sqrt(t) * Math.PI) * .43;
  }
  die(): number { this.dead = true; return this.play('death'); }
  updateLabel(camera: THREE.Camera, width: number, height: number): void {
    if (!this.root.visible) { this.label.hidden = true; return; }
    const p = this.root.position.clone();
    p.y += 2.13;
    // Offset in camera-up, so bars stay above the head even in the overhead view.
    p.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), .35).project(camera);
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
