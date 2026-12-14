import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { battleBackgroundUrls, terrainTextureUrls } from '../pixi/AssetManifest';
import { makeBoard, makeProp, projectPainting } from './Terrain';
import type { BattleState, LevelDef, Position } from '@core/index';
import type { OverlayVM } from '../../interaction';
import { Assets, type Effect } from './Assets';
import { Character } from './Character';
import { CELL, cellWorld, worldCell, boardFitDistance } from './coordinates';
import { Timeline } from './Timeline';

const key = (p: Position): string => `${p.x},${p.y}`;
interface Floater { element: HTMLElement; point: THREE.Vector3; age: number; duration: number }
interface Fire { points: THREE.Points; origins: THREE.Vector3[]; phase: Float32Array }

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
  private painting?: THREE.Texture;
  private decals = new Map<string, THREE.Texture>();
  private observer: ResizeObserver;
  private sun = new THREE.DirectionalLight(0xffefd9, 2.18);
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
  private flames: { mesh: THREE.Mesh; phase: number; height: number }[] = [];
  private floaters: Floater[] = [];
  private previews: { element: HTMLElement; point: THREE.Vector3 }[] = [];
  private gridVisible = true;
  private threatVisible = true;
  private lastOverlay?: OverlayVM;
  private disposed = false;
  private contextLost = false;
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  onFrame?: () => void;

  constructor(readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute('aria-label', '三维战场；点击格子移动，拖动旋转，滚轮缩放，中键或双指平移');
    container.append(this.renderer.domElement);
    this.labels.className = 'world-labels';
    container.append(this.labels);
    this.sun.position.set(-8, 24, 12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3;
    this.sun.shadow.camera.near = 0.5;
    this.sun.shadow.camera.far = 90;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(new THREE.HemisphereLight(0xfff9fa, 0xa795ab, 1.77));
    const rim = new THREE.DirectionalLight(0xb0d8ff, 1.25);
    rim.position.set(10, 12, -20);
    this.scene.add(rim, this.world, this.overlay, this.fx);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.minPolarAngle = 0.25;
    this.controls.maxPolarAngle = Math.PI / 2.5;
    this.controls.maxDistance = 85;
    this.controls.minDistance = 8;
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
    // Recreate GPU resources through a clean reload.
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
  }
  private draw = (time: number): void => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.draw);
    const delta = Math.min((time - (this.previousTime || time)) / 1000, 0.05);
    this.previousTime = time;
    if (document.hidden || this.contextLost || !this.state || document.body.classList.contains('screen-active')) return;
    this.controls.update();
    this.camera.updateMatrixWorld(); // DOM labels and WebGL must use the same camera pose this frame.
    this.timeline.tick(delta);
    this.scene.updateMatrixWorld();
    for (const actor of this.actors.values()) actor.update(delta, this.camera, this.width, this.height);
    for (const preview of this.previews) this.projectLabel(preview.element, preview.point);
    for (const floater of [...this.floaters]) {
      floater.age += delta;
      const t = floater.age / floater.duration;
      this.projectLabel(floater.element, floater.point.clone().add(new THREE.Vector3(0, t * 1.6, 0)));
      floater.element.style.opacity = `${Math.min(1, (1 - t) * 3)}`;
      if (t >= 1) { floater.element.remove(); this.floaters.splice(this.floaters.indexOf(floater), 1); }
    }
    if (this.fires && !this.reducedMotion) {
      const positions = this.fires.points.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < positions.count; i++) {
        const phase = (time * 0.00065 + this.fires.phase[i]) % 1;
        const origin = this.fires.origins[Math.floor(i / 22)];
        const angle = i * 2.399 + phase;
        const radius = (1 - phase) * 0.45;
        positions.setXYZ(i, origin.x + Math.cos(angle) * radius, origin.y + 0.12 + phase * 1.15, origin.z + Math.sin(angle) * radius);
      }
      positions.needsUpdate = true;
    }
    for (const flame of this.flames) {
      const pulse = this.reducedMotion ? 1 : 0.88 + Math.sin(time * 0.008 + flame.phase) * 0.12;
      flame.mesh.scale.y = flame.height * pulse;
      flame.mesh.rotation.y = time * 0.0003 + flame.phase;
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
    for (const actor of this.actors.values()) actor.dispose();
    this.actors.clear();
    this.world.clear(); this.fx.clear(); this.clearOverlay(); this.props.clear();
    this.ownedGeometries.forEach((g) => g.dispose()); this.ownedGeometries.clear();
    this.ownedMaterials.forEach((m) => m.dispose()); this.ownedMaterials.clear();
    this.painting?.dispose(); this.painting = undefined; this.land = undefined;
    this.decals.forEach((texture) => texture.dispose()); this.decals.clear();
    this.floaters.forEach((f) => f.element.remove()); this.floaters = [];
    this.fires = undefined; this.flames = [];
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
    this.sun.position.copy(this.center).add(new THREE.Vector3(-12, 24, 15));
    this.sun.target.position.copy(this.center);
    const shadow = this.sun.shadow.camera;
    shadow.left = shadow.bottom = -span * 0.8; shadow.right = shadow.top = span * 0.8;
    shadow.updateProjectionMatrix();
    this.sun.color.set(frozen ? 0xcde8ff : 0xffefd9);
    const id = (level.backgroundId ?? level.id) as keyof typeof battleBackgroundUrls;
    const url = battleBackgroundUrls[id] ?? battleBackgroundUrls.default;
    this.container.style.backgroundImage = 'radial-gradient(ellipse, transparent 33%, #04091888), url("' + url + '")';
    const loader = new THREE.TextureLoader();
    this.painting = loader.load(url, (texture) => {
      if (this.painting === texture) this.alignPainting();
    });
    this.painting.colorSpace = THREE.SRGBColorSpace;
    this.painting.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    const floor = this.ownMesh(this.land.floor, new THREE.MeshStandardMaterial({ color: 0xc5c8d2, map: this.painting, roughness: 1 }));
    floor.castShadow = false;
    const rim = this.ownMesh(this.land.rim, new THREE.MeshStandardMaterial({ vertexColors: true }));
    const line = new THREE.LineBasicMaterial({ color: 0xffefcb, transparent: true, opacity: 0.16, depthWrite: false });
    this.ownedMaterials.add(line); this.ownedGeometries.add(this.land.grid);
    this.world.add(floor, rim, new THREE.LineSegments(this.land.grid, line));
    const structures = new Map<string, THREE.BufferGeometry>();
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 });
    this.ownedMaterials.add(paint);
    const fireOrigins: THREE.Vector3[] = [];
    for (const p of this.land.cells) {
      const terrain = state.board.terrainAt(p);
      if (terrain === 'wall' || terrain === 'obstacle') {
        if (!structures.has(terrain)) structures.set(terrain, makeProp(terrain, frozen));
        const prop = this.ownMesh(structures.get(terrain)!, paint);
        prop.position.copy(cellWorld(p));
        this.world.add(prop); this.props.set(key(p), prop);
      } else if (terrain === 'trap' || terrain === 'fire') {
        if (!this.decals.has(terrain)) {
          const texture = loader.load(terrainTextureUrls[terrain]);
          texture.colorSpace = THREE.SRGBColorSpace;
          this.decals.set(terrain, texture);
        }
        const decal = this.ownMesh(new THREE.CircleGeometry(CELL * 0.476, 48), new THREE.MeshBasicMaterial({ map: this.decals.get(terrain), color: new THREE.Color(0xffffff).multiplyScalar(1.46) }));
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
    // Circular soft sparks without a raster billboard asset.
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'float glow = max(0.0, 1.0 - length(gl_PointCoord - vec2(0.5)) * 2.0); gl_FragColor = vec4(outgoingLight * 2.0, diffuseColor.a * glow * glow);');
    };
    this.ownedGeometries.add(geometry); this.ownedMaterials.add(material);
    const points = new THREE.Points(geometry, material); points.frustumCulled = false; this.world.add(points);
    this.fires = { points, origins, phase };
    const flameGeometry = new THREE.SphereGeometry(0.28, 14, 14);
    const vertices = flameGeometry.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const t = (vertices.getY(i) + 0.28) / 0.56;
      vertices.setXYZ(i, vertices.getX(i) * (1 - t * 0.7) + t * t * 0.08, vertices.getY(i) + 0.28, vertices.getZ(i) * (1 - t * 0.7));
    }
    flameGeometry.computeVertexNormals(); this.ownedGeometries.add(flameGeometry);
    const outer = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff4f08).multiplyScalar(1.7), transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false });
    const inner = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc54d).multiplyScalar(2), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    this.ownedMaterials.add(outer); this.ownedMaterials.add(inner);
    for (const [index, origin] of origins.entries()) for (let layer = 0; layer < 3; layer++) {
      const flame = new THREE.Mesh(flameGeometry, layer === 1 ? inner : outer);
      const height = layer === 1 ? 1.1 : 1.45 + layer * 0.17;
      flame.position.copy(origin).add(new THREE.Vector3((layer - 1) * 0.13, 0.04, 0));
      flame.scale.set(layer === 1 ? 0.55 : 0.85, height, layer === 1 ? 0.55 : 0.85);
      this.world.add(flame); this.flames.push({ mesh: flame, phase: index * 1.71 + layer * 2.1, height });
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
    // Reserve each tile's centre for precise aiming even when a neighbouring plume overlaps it.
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
    // Flush residual pan/rotation before restoring the home pose, including on level switches.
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
    // Batch an entire overlay colour (including its optional outline) rather than drawing per cell.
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
    if (this.gridVisible) tiles(vm.moveCells, 0x6cc4ff, 0.42, 0xd4efff);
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

  async burst(point: THREE.Vector3, color: number, radius = 1.2, effect?: Effect): Promise<void> {
    const map = effect ? this.assets.sheet(effect) : undefined;
    const flash = map ? new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, blending: THREE.AdditiveBlending })) : undefined;
    if (flash) {
      flash.position.copy(point).y += 0.88;
      flash.scale.setScalar(1.6 + radius * 1.55);
      flash.renderOrder = 22;
      this.fx.add(flash);
    }
    const count = this.reducedMotion ? 12 : 44;
    const geometry = new THREE.BufferGeometry(); const positions = new Float32Array(count * 3);
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({ color, size: 0.09, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const particles = new THREE.Points(geometry, material); particles.position.copy(point); this.fx.add(particles);
    const ringMaterial = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const ringGeometry = new THREE.TorusGeometry(radius, 0.035, 8, 64);
    const ring = new THREE.Mesh(ringGeometry, ringMaterial); ring.rotation.x = Math.PI / 2; ring.position.copy(point).y += 0.08; this.fx.add(ring);
    await this.timeline.animate(0.58, (t) => {
      if (map) map.offset.x = Math.min(7, Math.floor(t * 8)) / 8;
      for (let i = 0; i < count; i++) {
        const angle = i * 2.399; const spread = Math.sqrt(i / count) * radius * t * 2;
        positions[i * 3] = Math.cos(angle) * spread; positions[i * 3 + 1] = Math.sin(t * Math.PI) * (0.3 + this.noise(i, 2) * 1.8); positions[i * 3 + 2] = Math.sin(angle) * spread;
      }
      geometry.attributes.position.needsUpdate = true; material.opacity = 1 - t;
      ring.scale.setScalar(0.2 + t * 1.3); ringMaterial.opacity = (1 - t) * 0.8;
    });
    if (flash) { flash.removeFromParent(); flash.material.dispose(); map?.dispose(); }
    particles.removeFromParent(); ring.removeFromParent();
    geometry.dispose(); material.dispose(); ringGeometry.dispose(); ringMaterial.dispose();
  }
  async projectile(from: THREE.Vector3, to: THREE.Vector3, color: number): Promise<void> {
    const geometry = new THREE.SphereGeometry(0.12, 16, 12);
    const material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 4, roughness: 0.25 });
    const bolt = new THREE.Mesh(geometry, material); const light = new THREE.PointLight(color, 3, 3); bolt.add(light); this.fx.add(bolt);
    await this.timeline.animate(0.3, (t) => { bolt.position.lerpVectors(from, to, t); bolt.position.y += Math.sin(t * Math.PI) * 0.55; });
    bolt.removeFromParent(); geometry.dispose(); material.dispose();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; cancelAnimationFrame(this.frame); this.clearLevel(); this.observer.disconnect();
    this.controls.dispose(); this.assets.dispose(); this.sun.shadow.dispose(); this.renderer.dispose();
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost); this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.canvas.remove(); this.labels.remove();
  }
}
