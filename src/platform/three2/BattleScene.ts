import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { battleBackgroundUrls, terrainTextureUrls } from '../pixi/AssetManifest';
import { fireMaterial, makeBoard, makeProp, pavingMaterial, projectPainting } from '../three/Terrain';
import { SkillEffects } from '../three/SkillEffects';
import type { BattleState, LevelDef, Position } from '@core/index';
import type { OverlayVM } from '../../interaction';
import { Assets } from './Assets';
import { Backdrop, backdropFor, planarGroundUv } from './Backdrop';
import { PROPS } from './models';
import { Character } from './Character';
import { CELL, cellWorld, worldCell, boardFitDistance } from '../three/coordinates';
import { Timeline } from '../three/Timeline';

const key = (p: Position): string => `${p.x},${p.y}`;
interface Floater { element: HTMLElement; point: THREE.Vector3; age: number; duration: number }
interface Fire { points: THREE.Points; origins: THREE.Vector3[]; phase: Float32Array; flame: THREE.ShaderMaterial }

/** 用一张程序化天空球给 PBR 模型提供环境反射（金属与法线贴图需要环境光才不显死黑）。 */
function environmentTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, '#cfe2ff');
  sky.addColorStop(0.42, '#8fa8c8');
  sky.addColorStop(0.55, '#6f7178');
  sky.addColorStop(1, '#2a2422');
  g.fillStyle = sky;
  g.fillRect(0, 0, 256, 128);
  // 暖色主光斑 + 冷色轮廓光斑
  const sun = g.createRadialGradient(64, 34, 0, 64, 34, 46);
  sun.addColorStop(0, 'rgba(255,244,220,1)');
  sun.addColorStop(0.25, 'rgba(255,214,160,0.85)');
  sun.addColorStop(1, 'rgba(255,200,140,0)');
  g.fillStyle = sun;
  g.fillRect(0, 0, 160, 96);
  const rim = g.createRadialGradient(204, 44, 0, 204, 44, 40);
  rim.addColorStop(0, 'rgba(176,216,255,0.9)');
  rim.addColorStop(1, 'rgba(176,216,255,0)');
  g.fillStyle = rim;
  g.fillRect(128, 0, 128, 96);
  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(equirect).texture;
  equirect.dispose();
  pmrem.dispose();
  return env;
}

export class BattleScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  readonly timeline = new Timeline();
  readonly assets = new Assets();
  readonly actors = new Map<string, Character>();
  readonly labels = document.createElement('div');
  readonly world = new THREE.Group();
  readonly fx = new THREE.Group();
  private overlay = new THREE.Group();
  private props = new Map<string, THREE.Mesh>();
  private state?: BattleState;
  private land?: ReturnType<typeof makeBoard>;
  private backdrop?: Backdrop;
  private painting?: THREE.Texture;
  private decals = new Map<string, THREE.Texture>();
  private observer: ResizeObserver;
  private sun = new THREE.DirectionalLight(0xffefd9, 2.3);
  private hemi = new THREE.HemisphereLight(0xe4edff, 0x99848a, 1.12);
  private rim = new THREE.DirectionalLight(0xb0d8ff, 1.35);
  private environment?: THREE.Texture;
  private frame = 0;
  private previousTime = 0;
  private width = 1;
  private height = 1;
  private home = new THREE.Vector3();
  private fittedDistance = 1;
  private readonly homeDirection = new THREE.Vector3(0.215, 1.05, 0.846).normalize();
  private center = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private ownedGeometries = new Set<THREE.BufferGeometry>();
  private ownedMaterials = new Set<THREE.Material>();
  private fires?: Fire;
  private floaters: Floater[] = [];
  private previews: { element: HTMLElement; point: THREE.Vector3 }[] = [];
  private gridVisible = true;
  private threatVisible = true;
  private lastOverlay?: OverlayVM;
  private disposed = false;
  private contextLost = false;
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  readonly effects = new SkillEffects(this.fx, this.assets, this.timeline, this.reducedMotion);
  onFrame?: () => void;

  constructor(readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.domElement.setAttribute('aria-label', '三维战场 v2；点击格子移动，拖动旋转，滚轮缩放，中键或双指平移');
    container.append(this.renderer.domElement);
    this.labels.className = 'world-labels';
    container.append(this.labels);
    this.environment = environmentTexture(this.renderer);
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.68;
    this.sun.position.set(-8, 24, 12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3;
    this.sun.shadow.camera.near = 0.5;
    this.sun.shadow.camera.far = 90;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(this.hemi);
    this.rim.position.set(10, 12, -20);
    this.scene.add(this.rim, this.world, this.overlay, this.fx, this.effects.light);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.minPolarAngle = 0.25;
    this.controls.maxPolarAngle = Math.PI / 2.5;
    this.controls.maxDistance = 85;
    this.controls.minDistance = 5;
    this.controls.screenSpacePanning = false;
    this.controls.zoomToCursor = true;
    this.controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
    this.controls.mouseButtons.RIGHT = null;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
    this.resize();
    this.frame = requestAnimationFrame(this.draw);
  }

  get canvas(): HTMLCanvasElement { return this.renderer.domElement; }
  private handleContextLost = (event: Event): void => {
    event.preventDefault(); this.contextLost = true;
    const note = document.createElement('div'); note.className = 'context-note';
    note.textContent = '图形连接暂时中断，正在等待恢复…'; this.container.append(note);
  };
  private handleContextRestored = (): void => {
    // 与 v1 一致：上下文恢复后整页重载，确保 GPU 资源干净重建。
    window.location.reload();
  };
  private resize(): void {
    this.width = Math.max(1, this.container.clientWidth);
    this.height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height);
    if (this.state) {
      const direction = this.camera.position.clone().sub(this.controls.target).normalize();
      const zoom = this.camera.position.distanceTo(this.controls.target) / this.fittedDistance;
      this.fittedDistance = boardFitDistance(this.state.board.width, this.state.board.height, this.camera.aspect, this.camera.fov, direction, this.land?.cells);
      this.camera.position.copy(this.controls.target).addScaledVector(direction, this.fittedDistance * zoom);
      const homeDistance = boardFitDistance(this.state.board.width, this.state.board.height, this.camera.aspect, this.camera.fov, this.homeDirection, this.land?.cells);
      this.home.copy(this.center).addScaledVector(this.homeDirection, homeDistance);
      this.controls.maxDistance = Math.max(85, homeDistance * 1.6);
      this.alignPainting();
      this.controls.update();
    }
    this.backdrop?.resize(this.height * this.renderer.getPixelRatio());
  }
  private draw = (time: number): void => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.draw);
    const delta = Math.min((time - (this.previousTime || time)) / 1000, 0.05);
    this.previousTime = time;
    if (document.hidden || this.contextLost || !this.state || document.body.classList.contains('screen-active')) return;
    this.controls.update();
    this.camera.updateMatrixWorld();
    this.backdrop?.update(time, this.reducedMotion);
    for (const actor of this.actors.values()) if (actor.root.visible) actor.pose(delta, this.reducedMotion);
    this.timeline.tick(delta);
    for (const actor of this.actors.values()) actor.updateLabel(this.camera, this.width, this.height);
    for (const preview of this.previews) this.projectLabel(preview.element, preview.point);
    for (const floater of [...this.floaters]) {
      floater.age += delta;
      const t = floater.age / floater.duration;
      this.projectLabel(floater.element, floater.point.clone().add(new THREE.Vector3(0, t * 1.6, 0)));
      floater.element.style.opacity = `${Math.min(1, (1 - t) * 3)}`;
      if (t >= 1) { floater.element.remove(); this.floaters.splice(this.floaters.indexOf(floater), 1); }
    }
    if (this.fires) {
      this.fires.flame.uniforms.clock.value = this.reducedMotion ? 0 : time * .001;
      const positions = this.fires.points.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < positions.count; i++) {
        const phase = (this.fires.flame.uniforms.clock.value * .65 + this.fires.phase[i]) % 1;
        const origin = this.fires.origins[Math.floor(i / 22)];
        const angle = i * 2.399 + phase;
        const radius = (1 - phase) * 0.45;
        positions.setXYZ(i, origin.x + Math.cos(angle) * radius, origin.y + 0.12 + phase * 1.15, origin.z + Math.sin(angle) * radius);
      }
      positions.needsUpdate = true;
    }
    this.onFrame?.();
    this.renderer.render(this.scene, this.camera);
  };

  private ownMesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    this.ownedGeometries.add(geometry); this.ownedMaterials.add(material);
    const mesh = new THREE.Mesh(geometry, material); mesh.receiveShadow = true; mesh.castShadow = true; return mesh;
  }
  private clearLevel(): void {
    this.timeline.cancel();
    this.effects.light.intensity = 0;
    for (const actor of this.actors.values()) actor.dispose();
    this.actors.clear();
    this.world.clear(); this.fx.clear(); this.clearOverlay(); this.props.clear();
    if (this.backdrop) { this.scene.remove(this.backdrop.group); this.backdrop.dispose(); this.backdrop = undefined; }
    this.scene.fog = null;
    this.ownedGeometries.forEach((g) => g.dispose()); this.ownedGeometries.clear();
    this.ownedMaterials.forEach((m) => m.dispose()); this.ownedMaterials.clear();
    this.painting?.dispose(); this.painting = undefined; this.land = undefined;
    this.decals.forEach((texture) => texture.dispose()); this.decals.clear();
    this.floaters.forEach((f) => f.element.remove()); this.floaters = [];
    this.fires = undefined;
  }

  private alignPainting(): void {
    const image = this.painting?.image as HTMLImageElement | undefined;
    if (!this.land || !image) return;
    const home = this.camera.clone();
    home.position.copy(this.home);
    projectPainting(this.land.floor, home, this.center, image.width / image.height);
  }

  setup(level: LevelDef, state: BattleState): void {
    this.clearLevel(); this.state = state;
    const frozen = level.id === 'level_005';
    this.land = makeBoard(state.board, frozen);
    this.center.set((state.board.width - 1) * CELL / 2, 0, -(state.board.height - 1) * CELL / 2);
    const span = Math.max(state.board.width, state.board.height) * CELL;
    this.controls.cursor.copy(this.center);
    this.controls.maxTargetRadius = span / 2;
    this.fittedDistance = boardFitDistance(state.board.width, state.board.height, this.camera.aspect, this.camera.fov, this.homeDirection, this.land?.cells);
    this.home.copy(this.center).addScaledVector(this.homeDirection, this.fittedDistance);
    this.controls.maxDistance = Math.max(85, this.fittedDistance * 1.6);
    this.resetCamera();
    this.sun.position.copy(this.center).add(new THREE.Vector3(-16, 20, 13));
    this.sun.target.position.copy(this.center);
    const id = (level.backgroundId ?? level.id) as keyof typeof battleBackgroundUrls;
    const backdropSpec = backdropFor(id);
    const shadow = this.sun.shadow.camera;
    const shadowExtent = backdropSpec ? Math.max(span * 0.8, 25) : span * 0.8;
    shadow.left = shadow.bottom = -shadowExtent; shadow.right = shadow.top = shadowExtent;
    shadow.updateProjectionMatrix();
    const loader = new THREE.TextureLoader();
    if (backdropSpec) {
      // 3D 背景关卡：天空 / 焦土地表 / 远山 / 混元地标全部由 Backdrop 搭建，不再使用 2D 背景画。
      this.container.style.backgroundImage = 'none';
      this.backdrop = new Backdrop(backdropSpec, this.assets, { x: this.center.x, z: this.center.z }, {
        halfWidth: state.board.width * CELL / 2, halfDepth: state.board.height * CELL / 2,
      }, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
      this.scene.add(this.backdrop.group);
      this.scene.fog = new THREE.Fog(new THREE.Color(backdropSpec.fog.color), backdropSpec.fog.near, backdropSpec.fog.far);
      this.backdrop.resize(this.height * this.renderer.getPixelRatio());
      // 棋盘台面用世界平面 UV 采样同一张焦土贴图，与周边地表无缝衔接。
      planarGroundUv(this.land.floor);
      const light = backdropSpec.light;
      this.sun.color.set(light.sun); this.sun.intensity = light.sunIntensity;
      this.hemi.color.set(light.hemiSky); this.hemi.groundColor.set(light.hemiGround); this.hemi.intensity = light.hemiIntensity;
      this.rim.color.set(light.rim); this.rim.intensity = light.rimIntensity;
    } else {
      this.sun.color.set(frozen ? 0xcde8ff : 0xffe7c6);
      this.sun.intensity = 2.5;
      this.hemi.color.set(0xe4edff); this.hemi.groundColor.set(0x99848a); this.hemi.intensity = 1.12;
      this.rim.color.set(0xb0d8ff); this.rim.intensity = 1.35;
      const url = battleBackgroundUrls[id] ?? battleBackgroundUrls.default;
      this.container.style.backgroundImage = 'radial-gradient(ellipse, transparent 33%, #04091888), url("' + url + '")';
      this.painting = loader.load(url, (texture) => {
        if (this.painting === texture) this.alignPainting();
      });
      this.painting.colorSpace = THREE.SRGBColorSpace;
      this.painting.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    }
    const floorMaterial = pavingMaterial(this.assets, backdropSpec ? this.backdrop!.ground.map : this.painting ?? null, frozen);
    if (backdropSpec) floorMaterial.color.multiply(new THREE.Color(backdropSpec.floorTint));
    const floor = this.ownMesh(this.land.floor, floorMaterial);
    floor.castShadow = false;
    const rim = this.ownMesh(this.land.rim, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .38, roughness: .52 }));
    const line = new THREE.LineBasicMaterial({ color: 0xffefcb, transparent: true, opacity: 0.11, depthWrite: false });
    this.ownedMaterials.add(line); this.ownedGeometries.add(this.land.grid);
    this.world.add(floor, rim, new THREE.LineSegments(this.land.grid, line));

    // 道具：石墙与木箱均为混元 LowPoly 生成的 GLB（石墙 8.4k 面、木箱 8.7k 面）。
    // 石墙保留 v1 程序化几何兜底：GLB 未加载（容错模式缺失）时退回原石材方块。
    const wallAsset = this.assets.hasProp('wall') ? this.assets.prop('wall') : null;
    const wallFallback = wallAsset ? null : makeProp('wall', frozen);
    if (wallFallback) this.ownedGeometries.add(wallFallback);
    const wallFallbackMaterial = wallFallback ? new THREE.MeshStandardMaterial({ vertexColors: true,
      map: this.assets.surface('paving'), normalMap: this.assets.surface('relief'), roughness: .89 }) : null;
    if (wallFallbackMaterial) this.ownedMaterials.add(wallFallbackMaterial);
    const iceWallMaterial = wallAsset && frozen ? (wallAsset.material.clone() as THREE.MeshStandardMaterial) : null;
    if (iceWallMaterial) { iceWallMaterial.color.set(0xbfe0ff); this.ownedMaterials.add(iceWallMaterial); }
    const wallMaterial = iceWallMaterial ?? wallAsset?.material ?? wallFallbackMaterial;
    const wallGeometry = wallAsset?.geometry ?? wallFallback;
    const wallScale = CELL * PROPS.wall.width;
    const fireOrigins: THREE.Vector3[] = [];
    for (const p of this.land.cells) {
      const terrain = state.board.terrainAt(p);
      if (terrain === 'wall') {
        const prop = new THREE.Mesh(wallGeometry!, wallMaterial!);
        prop.castShadow = true; prop.receiveShadow = true;
        if (wallAsset) prop.scale.setScalar(wallScale);
        prop.position.copy(cellWorld(p));
        prop.rotation.y = (p.x + 3 * p.y) * Math.PI / 2;
        this.world.add(prop); this.props.set(key(p), prop);
      } else if (terrain === 'obstacle') {
        const asset = this.assets.prop('crate');
        const prop = new THREE.Mesh(asset.geometry, asset.material);
        prop.castShadow = true; prop.receiveShadow = true;
        prop.scale.setScalar(CELL * PROPS.crate.width);
        prop.position.copy(cellWorld(p));
        prop.rotation.y = ((p.x * 3 + p.y * 5) % 4) * Math.PI / 2 + 0.32;
        this.world.add(prop); this.props.set(key(p), prop);
      } else if (terrain === 'trap' || terrain === 'fire') {
        if (!this.decals.has(terrain)) {
          const texture = loader.load(terrainTextureUrls[terrain]);
          texture.colorSpace = THREE.SRGBColorSpace;
          this.decals.set(terrain, texture);
        }
        const inset = new THREE.MeshBasicMaterial({ map: this.decals.get(terrain), transparent: true, depthWrite: false,
          color: new THREE.Color(0xffffff).multiplyScalar(terrain === 'fire' ? 1.7 : 2.1) });
        inset.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
            '#include <map_fragment>\n diffuseColor.a *= 1. - smoothstep(.34,.5,distance(vMapUv,vec2(.5)));');
        };
        const decal = this.ownMesh(new THREE.PlaneGeometry(CELL, CELL), inset);
        decal.renderOrder = -1;
        decal.rotation.x = -Math.PI / 2; decal.position.copy(cellWorld(p, 0.012));
        decal.castShadow = false; this.world.add(decal); this.props.set(key(p), decal);
        if (terrain === 'fire') fireOrigins.push(cellWorld(p));
      }
    }
    if (fireOrigins.length) this.buildFire(fireOrigins);
    for (const unit of state.units) {
      const actor = new Character(unit.instanceId, unit.defId, unit, this.assets, this.labels);
      this.actors.set(unit.instanceId, actor); this.world.add(actor.root);
    }
    this.sync(state);
  }

  private noise(x: number, y: number): number { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); }
  private buildFire(origins: THREE.Vector3[]): void {
    const count = origins.length * 22;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const colors = new Float32Array(count * 3); const phase = new Float32Array(count);
    for (let i = 0; i < count; i++) { const c = new THREE.Color(i % 3 === 0 ? 0xffd38c : 0xff651a); c.toArray(colors, i * 3); phase[i] = this.noise(i, 8); }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({ size: 0.17, vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'float glow = max(0.0, 1.0 - length(gl_PointCoord - vec2(0.5)) * 2.0); gl_FragColor = vec4(outgoingLight * 2.0, diffuseColor.a * glow * glow);');
    };
    this.ownedGeometries.add(geometry); this.ownedMaterials.add(material);
    const points = new THREE.Points(geometry, material); points.frustumCulled = false; this.world.add(points);
    const flame = fireMaterial();
    this.fires = { points, origins, phase, flame };
    const plane = new THREE.PlaneGeometry(1.32, 1.43).translate(0, .75, 0);
    for (const origin of origins) {
      const mesh = this.ownMesh(plane, flame);
      mesh.castShadow = mesh.receiveShadow = false;
      mesh.position.copy(origin);
      mesh.renderOrder = 13;
      this.world.add(mesh);
    }
  }

  sync(state: BattleState): void {
    this.state = state;
    for (const unit of state.units) this.actors.get(unit.instanceId)?.sync(unit);
    for (const [position, prop] of this.props) {
      const [x, y] = position.split(',').map(Number);
      if (state.board.terrainAt({ x, y }) === 'ground') { prop.removeFromParent(); this.props.delete(position); }
    }
  }
  destroyObstacle(p: Position): void { this.props.get(key(p))?.removeFromParent(); this.props.delete(key(p)); }
  pick(clientX: number, clientY: number): Position | null {
    if (!this.state) return null;
    const rect = this.canvas.getBoundingClientRect();
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1), this.camera);
    const point = this.raycaster.ray.intersectPlane(this.ground, new THREE.Vector3());
    const tile = point && worldCell(point);
    const cell = tile && this.state.board.terrainAt(tile) !== 'void' ? tile : null;
    // 每格中心优先响应精确瞄准，避免相邻角色的高亮挤占。
    if (cell && point && point.distanceToSquared(cellWorld(cell)) < (CELL * 0.18) ** 2) return cell;
    this.world.updateMatrixWorld(true);
    const roots: THREE.Object3D[] = [...this.actors.values()].filter((actor) => actor.root.visible).map((actor) => actor.root);
    for (const hit of this.raycaster.intersectObjects(roots, true)) {
      let visible = true;
      for (let node: THREE.Object3D | null = hit.object; node; node = node.parent) if (!node.visible) visible = false;
      if (!visible) continue;
      let parent = hit.object;
      while (parent.parent && !roots.includes(parent)) parent = parent.parent;
      if (roots.includes(parent)) return worldCell(parent.position);
    }
    return cell;
  }
  project(p: Position, height = 0): { x: number; y: number } {
    const projected = cellWorld(p, height).project(this.camera);
    return { x: (projected.x * 0.5 + 0.5) * this.width, y: (-projected.y * 0.5 + 0.5) * this.height };
  }
  resetCamera(): void {
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;
    this.camera.position.copy(this.home);
    this.controls.target.copy(this.center);
    this.fittedDistance = this.home.distanceTo(this.center);
    this.controls.update();
    this.camera.updateMatrixWorld();
  }
  zoom(amount: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.setLength(THREE.MathUtils.clamp(offset.length() * amount, this.controls.minDistance, this.controls.maxDistance));
    this.camera.position.copy(this.controls.target).add(offset); this.controls.update();
  }
  setQuality(high: boolean): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, high ? 1.75 : 1));
    this.renderer.shadowMap.enabled = high; this.resize();
  }
  toggleGrid(): boolean { this.gridVisible = !this.gridVisible; if (this.lastOverlay) this.showOverlay(this.lastOverlay); return this.gridVisible; }
  toggleThreat(): boolean { this.threatVisible = !this.threatVisible; if (this.lastOverlay) this.showOverlay(this.lastOverlay); return this.threatVisible; }

  private clearOverlay(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.overlay.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
        geometries.add(object.geometry);
        (Array.isArray(object.material) ? object.material : [object.material]).forEach((material) => materials.add(material));
      }
    });
    geometries.forEach((g) => g.dispose()); materials.forEach((m) => m.dispose());
    this.overlay.clear();
    this.previews.forEach((preview) => preview.element.remove()); this.previews = [];
  }
  showOverlay(vm: OverlayVM): void {
    this.lastOverlay = vm; this.clearOverlay();
    for (const [id, actor] of this.actors) actor.selected(id === vm.selectedUnitId);
    let layer = 0;
    const tiles = (cells: Position[] | undefined, color: number, opacity: number, border?: number): void => {
      if (!cells?.length) return;
      const vertices: number[] = [], indices: number[] = [], edges: number[] = [];
      const half = CELL * 0.449;
      for (const cell of cells) {
        const { x, z } = cellWorld(cell);
        const i = vertices.length / 3;
        vertices.push(x - half, 0, z + half, x + half, 0, z + half, x + half, 0, z - half, x - half, 0, z - half);
        indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
        edges.push(i, i + 1, i + 1, i + 2, i + 2, i + 3, i + 3, i);
      }
      const position = new THREE.Float32BufferAttribute(vertices, 3);
      const elevation = 0.025 + layer * 0.003;
      if (opacity) {
        const surface = new THREE.BufferGeometry().setAttribute('position', position).setIndex(indices);
        const fill = new THREE.Mesh(surface, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
        fill.position.y = elevation; fill.renderOrder = ++layer; this.overlay.add(fill);
      }
      if (border) {
        const outline = new THREE.BufferGeometry().setAttribute('position', position).setIndex(edges);
        const stroke = new THREE.LineSegments(outline, new THREE.LineBasicMaterial({ color: border, transparent: true, opacity: 0.88, depthWrite: false }));
        stroke.position.y = elevation; stroke.renderOrder = ++layer; this.overlay.add(stroke);
      }
    };
    if (this.threatVisible) { tiles(vm.threatAttackCells, 0xd8486e, 0.12); tiles(vm.threatMoveCells, 0xd8486e, 0.2); }
    if (this.gridVisible) tiles(vm.moveCells, 0x62bfff, 0.31, 0xabe2ff);
    tiles(vm.enemyMoveCells, 0xff9a4d, 0.38, 0xffd9ad);
    tiles(vm.castCells, 0xe8c840, 0.24);
    tiles(vm.hazardWarn, 0xff5030, 0.4, 0xff7455);
    tiles(vm.hitArm, 0xe8843f, 0.44); tiles(vm.hitCenter, 0xe8503f, 0.58, 0xffb56d);
    if (vm.originCell) tiles([vm.originCell], 0x9fb4d0, 0.3, 0xd4efff);
    if (vm.hoverCell) tiles([vm.hoverCell], 0xffffff, 0.16, 0xffedb4);
    tiles(vm.finalBoxes, 0x9be8d9, 0, 0x9be8d9);
    for (const arrow of vm.arrows ?? []) {
      const from = cellWorld(arrow.from, 0.16), to = cellWorld(arrow.to, 0.16), dir = to.clone().sub(from);
      if (dir.length() > 0.01) this.overlay.add(new THREE.ArrowHelper(dir.clone().normalize(), from, dir.length(), 0xf1deab, 0.28, 0.2));
    }
    for (const damage of vm.damage ?? []) {
      const element = document.createElement('div'); element.className = `damage-preview ${damage.lethal ? 'lethal' : ''}`;
      element.textContent = `${damage.kind === 'heal' ? '+' : '−'}${damage.amount}${damage.lethal ? ' · 击杀' : ''}`;
      this.labels.append(element); this.previews.push({ element, point: cellWorld(damage.pos, 3.39) });
    }
  }
  private projectLabel(element: HTMLElement, point: THREE.Vector3): void {
    const p = point.clone().project(this.camera);
    element.style.transform = `translate(-50%, -50%) translate(${(p.x * 0.5 + 0.5) * this.width}px, ${(-p.y * 0.5 + 0.5) * this.height}px)`;
  }
  float(point: THREE.Vector3, text: string, color = '#ffe0a4'): void {
    const element = document.createElement('div'); element.className = 'damage-float'; element.textContent = text; element.style.color = color;
    this.labels.append(element); this.floaters.push({ element, point: point.clone().add(new THREE.Vector3(0, 2.2, 0)), age: 0, duration: 1.2 });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; cancelAnimationFrame(this.frame); this.clearLevel(); this.observer.disconnect();
    this.controls.dispose(); this.effects.dispose(); this.assets.dispose(); this.sun.shadow.dispose();
    this.environment?.dispose(); this.renderer.dispose();
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost); this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.canvas.remove(); this.labels.remove();
  }
}
