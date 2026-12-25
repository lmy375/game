import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Assets } from './Assets';
import { Character } from './Character';
import { BODIES, type RoleId } from './models';

const el = (id: string): HTMLElement => document.getElementById(id)!;
const stage = el('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(stage.clientWidth, stage.clientHeight);
renderer.shadowMap.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
stage.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x232c31);
const camera = new THREE.PerspectiveCamera(34, stage.clientWidth / stage.clientHeight, 0.05, 100);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.05, 0);
const sun = new THREE.DirectionalLight(0xffefd9, 2.5);
sun.position.set(-2.2, 4.2, 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -3; sun.shadow.camera.right = 3; sun.shadow.camera.top = 4; sun.shadow.camera.bottom = -1;
scene.add(sun, new THREE.HemisphereLight(0xe4edff, 0x99848a, 1.05));
const rim = new THREE.DirectionalLight(0xb0d8ff, 1.35);
rim.position.set(2, 2.4, -4);
scene.add(rim);
const envCanvas = document.createElement('canvas'); envCanvas.width = 256; envCanvas.height = 128;
const g = envCanvas.getContext('2d')!;
const sky = g.createLinearGradient(0, 0, 0, 128); sky.addColorStop(0, '#cfe2ff'); sky.addColorStop(0.42, '#8fa8c8'); sky.addColorStop(0.55, '#6f7178'); sky.addColorStop(1, '#2a2422');
g.fillStyle = sky; g.fillRect(0, 0, 256, 128);
const equirect = new THREE.CanvasTexture(envCanvas); equirect.mapping = THREE.EquirectangularReflectionMapping; equirect.colorSpace = THREE.SRGBColorSpace;
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromEquirectangular(equirect).texture;
scene.environmentIntensity = 0.55;
const ground = new THREE.Mesh(new THREE.CircleGeometry(2.2, 48), new THREE.MeshStandardMaterial({ color: 0x3a444a, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const assets = new Assets();
let actor: Character | undefined;
let helper: THREE.SkeletonHelper | undefined;
let current: RoleId = 'swordsman';
let paused = false;
let zeroPose = false;
let last = performance.now();

function setCamera(kind: 'front' | 'side' | 'back' | 'close'): void {
  if (kind === 'front') camera.position.set(0.25, 1.25, 4.6);
  if (kind === 'side') camera.position.set(4.6, 1.25, 0.25);
  if (kind === 'back') camera.position.set(-0.25, 1.25, -4.6);
  if (kind === 'close') camera.position.set(0.35, 1.55, 2.3);
  controls.target.set(0, 1.05, 0);
  controls.update();
}

function spawn(role: RoleId): void {
  current = role;
  if (actor) { actor.dispose(); actor = undefined; }
  if (helper) { scene.remove(helper); helper.dispose(); helper = undefined; }
  const unit = {
    instanceId: 'lab', defId: role, name: role, faction: 'player', hp: 100, maxHp: 100,
    pos: { x: 0, y: 0 }, facing: 'down', statuses: [],
  } as never;
  actor = new Character('lab', role, unit, assets, document.body);
  // 把角色摆到场景原点、面朝 +Z，并隐藏实验室里不需要的战场环与标签。
  actor.root.position.set(0, 0, 0);
  actor.root.rotation.y = 0;
  actor.sync({ ...(unit as object), pos: { x: 0, y: 0 }, facing: 'down', hp: 100, maxHp: 100, statuses: [] } as never);
  actor.root.position.set(0, 0, 0);
  actor.root.rotation.y = 0;
  (actor.label.style as CSSStyleDeclaration).display = 'none';
  scene.add(actor.root);
  helper = new THREE.SkeletonHelper(actor.root);
  (helper.material as THREE.LineBasicMaterial).depthTest = false;
  helper.visible = el('skeleton').classList.contains('on');
  scene.add(helper);
  actor.play('idle');
}
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (actor && !zeroPose && !paused) actor.pose(dt, false);
  controls.update();
  renderer.render(scene, camera);
}

async function boot(): Promise<void> {
  await assets.load(() => {}, { tolerant: true });
  const select = el('role') as HTMLSelectElement;
  for (const role of Object.keys(BODIES)) {
    const option = document.createElement('option'); option.value = role; option.textContent = role; select.append(option);
  }
  select.value = new URLSearchParams(location.search).get('role') ?? 'swordsman';
  current = select.value as RoleId;
  select.addEventListener('change', () => spawn(select.value as RoleId));
  document.querySelectorAll('button[data-motion]').forEach((button) => button.addEventListener('click', () => {
    if (!actor) return;
    zeroPose = false;
    actor.play((button as HTMLElement).dataset.motion as never);
    paused = false; el('freeze').classList.remove('on');
  }));
  el('freeze').addEventListener('click', () => { paused = !paused; el('freeze').classList.toggle('on', paused); });
  el('skeleton').addEventListener('click', () => { if (!helper) return; helper.visible = !helper.visible; el('skeleton').classList.toggle('on', helper.visible); });
  el('tpose').addEventListener('click', () => {
    if (!actor) return;
    zeroPose = true;
    for (const bone of Object.values(actor.bones)) bone.rotation.set(0, 0, 0);
    actor.model.rotation.set(0, 0, 0); actor.model.position.set(0, 0, 0); actor.model.scale.setScalar(1);
  });
  el('front').addEventListener('click', () => setCamera('front'));
  el('side').addEventListener('click', () => setCamera('side'));
  el('back').addEventListener('click', () => setCamera('back'));
  el('close').addEventListener('click', () => setCamera('close'));
  const view = new URLSearchParams(location.search).get('view') ?? 'front';
  setCamera(view as never);
  spawn(current);
  const motion = new URLSearchParams(location.search).get('motion');
  if (motion && actor) { actor.play(motion as never); paused = true; actor.pose(Number(new URLSearchParams(location.search).get('t') ?? 0.45), false); paused = false; }
  (window as never as { __lab: unknown }).__lab = {
    /** 逐帧推进到招式时刻 at（默认按 1/60s 步进），暂停自动播放以便定格检查姿势与拖尾。 */
    setMotion: (motion: string, at?: number, step = 1 / 60) => {
      if (!actor) return;
      zeroPose = false;
      actor.play(motion as never);
      if (at !== undefined) {
        paused = true;
        for (let t = 0; t < at - 1e-6; t += step) actor.pose(Math.min(step, at - t), false);
      } else paused = false;
    },
    trail: () => {
      const trail = (actor as unknown as { trail?: { count: number; mesh: { visible: boolean } } } | undefined)?.trail;
      return trail ? { count: trail.count, visible: trail.mesh.visible } : null;
    },
    tpose: () => { if (!actor) return; zeroPose = true; for (const bone of Object.values(actor.bones)) bone.rotation.set(0, 0, 0); actor.model.rotation.set(0, 0, 0); actor.model.position.set(0, 0, 0); actor.model.scale.setScalar(1); },
    resume: () => { zeroPose = false; paused = false; el('freeze').classList.remove('on'); },
    skeleton: (on: boolean) => { if (helper) helper.visible = on; },
    camera: setCamera,
    cam: (x: number, y: number, z: number, tx = 0, ty = 1.05, tz = 0) => { camera.position.set(x, y, z); controls.target.set(tx, ty, tz); controls.update(); },
    spawn: (role: string) => spawn(role as RoleId),
    stats: () => (actor ? { role: current, layout: assets.body(current).layout, bounds: assets.body(current).bounds } : null),
    actor: () => actor ?? null,
    bones: () => { if (!actor) return null; actor.root.updateMatrixWorld(true); const v = new THREE.Vector3(); return Object.fromEntries(Object.entries(actor.bones).map(([k, b]) => [k, b.getWorldPosition(v.clone()).toArray().map((n) => +n.toFixed(3))])); },
  };
  requestAnimationFrame(frame);
}
window.addEventListener('resize', () => {
  renderer.setSize(stage.clientWidth, stage.clientHeight);
  camera.aspect = stage.clientWidth / stage.clientHeight; camera.updateProjectionMatrix();
});
void boot().catch((error) => { console.error(error); document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;left:8px;top:8px;color:#f88">${String(error)}</pre>`); });
