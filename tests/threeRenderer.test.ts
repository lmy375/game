import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { Box3, BoxGeometry, BufferAttribute, Group, InstancedMesh, Mesh, MeshBasicMaterial, Matrix4, PerspectiveCamera, Plane, Points, Raycaster, RingGeometry, ShaderLib, Texture, Vector2, Vector3,
  type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { cellWorld, worldCell, facingAngle, angleTo, CELL, boardFitDistance } from '../src/platform/three/coordinates';
import { Timeline } from '../src/platform/three/Timeline';
import { Assets } from '../src/platform/three/Assets';
import { makeBoard, projectPainting } from '../src/platform/three/Terrain';
import { Miniature } from '../src/platform/three/Character';
import { planCast, SkillEffects } from '../src/platform/three/SkillEffects';
import { levels, createRegistry } from '../src/game-data';
import { GridBoard, loadLevel } from '../src/game-core';

describe('Three.js presentation contract', () => {
  it('builds a bounded, distinct silhouette for every campaign role without network assets', () => {
    const registry = createRegistry(), assets = new Assets();
    const roles = new Set(levels.flatMap((level) => loadLevel(level, registry).units.map((u) => u.defId)));
    const silhouettes = new Set<string>();
    for (const id of roles) {
      const figure = assets.figure(id);
      const actor = new Miniature(figure);
      const bounds = new Box3().setFromObject(actor.model, true);
      expect(bounds.min.y, id).toBeGreaterThan(-0.2);
      expect(bounds.max.y, id).toBeGreaterThan(CELL);
      expect(bounds.max.y, id).toBeLessThan(2.47);
      expect(bounds.getSize(new Vector3()).x, id).toBeLessThan(CELL * 1.18);
      silhouettes.add(createHash('sha256').update(figure.head.attributes.position.array).update(figure.right.attributes.position.array).digest('hex'));
      actor.paint.dispose();
    }
    expect(silhouettes.size).toBe(roles.size);
    assets.dispose();
  });
  it('shares geometry but not pose, and restores a fallen figure on reset', () => {
    const assets = new Assets();
    const first = new Miniature(assets.figure('enemy_soldier'));
    const other = new Miniature(assets.figure('enemy_soldier'));
    first.pose(first.play('death'));
    expect(first.model.scale.x).toBe(0);
    expect(other.model.scale.x).toBe(1);
    first.play('idle'); first.pose(0);
    expect(first.model.scale.x).toBe(1);
    first.paint.dispose(); other.paint.dispose(); assets.dispose();
  });
  it('shifts focus after blinking without sharing a gaze or carrying it into combat or reduced motion', () => {
    const assets = new Assets();
    const figure = assets.figure('lancer');
    const eyes = (actor: Miniature) => {
      const shader = { ...ShaderLib.standard, uniforms: {} } as WebGLProgramParametersWithUniforms;
      actor.paint.onBeforeCompile(shader, {} as WebGLRenderer);
      return () => [shader.uniforms.lidFrame.value, shader.uniforms.irisShift.value];
    };
    const active = new Miniature(figure), still = new Miniature(figure);
    const read = eyes(active), readStill = eyes(still);
    still.pose(0, true);
    const frames = Array.from({ length: 300 }, () => {
      active.pose(1 / 60);
      expect(readStill()).toEqual([0, 0]);
      return read();
    });
    const closed = frames.findIndex(([lid]) => lid === 3);
    expect(closed).toBeGreaterThan(0);
    const open = frames.findIndex(([lid], i) => i > closed && lid === 0);
    expect(open).toBeGreaterThan(closed);
    expect(Math.abs(frames[open][1])).toBeGreaterThan(Math.abs(frames[open + 24][1]));
    expect(frames[open + 90]).toEqual([0, 0]);
    // Interrupt an active glance, not a neutral frame at the end of the cycle.
    for (let i = 0; i < 300 && read()[1] === 0; i++) active.pose(1 / 60);
    expect(read()[1]).not.toBe(0);
    active.pose(active.play('hit') * .25);
    expect(read()).toEqual([3, 0]);
    active.pose(0, true);
    expect(read()).toEqual([0, 0]);
    active.play('idle');
    for (let i = 0; i < 60; i++) {
      active.pose(.1, true);
      expect(read()).toEqual([0, 0]);
    }
    active.paint.dispose(); still.paint.dispose(); assets.dispose();
  });
  it('distinguishes the heroes by facial proportions without hair, colour or gear', () => {
    const assets = new Assets();
    const measure = (id: string) => {
      const { position, finishType } = assets.figure(id).head.attributes;
      let cheek = 0, jaw = 0, chin = 0;
      for (let i = 0; i < position.count; i++) {
        if (finishType.getY(i) <= 0) continue;
        const halfWidth = Math.abs(position.getX(i)), depth = -position.getY(i);
        if (depth >= .028 && depth <= .052) cheek = Math.max(cheek, halfWidth);
        if (depth >= .09 && depth <= .105) jaw = Math.max(jaw, halfWidth);
        chin = Math.max(chin, depth);
      }
      return { length: chin / cheek, taper: jaw / cheek };
    };
    const wind = measure('wind_mage'), fire = measure('fire_mage'), ice = measure('ice_mage');
    const lancer = measure('lancer'), sword = measure('swordsman');
    expect(fire.length).toBeGreaterThan(wind.length * 1.1);
    expect(sword.length).toBeGreaterThan(ice.length * 1.08);
    expect(lancer.taper).toBeGreaterThan(sword.taper * 1.05);
    expect(wind.taper).toBeGreaterThan(ice.taper * 1.05);
    assets.dispose();
  });
  it('keeps painted skin inside the correct face tile and off the back of the head', () => {
    const assets = new Assets();
    // Reading order of faces.webp, independent of the campaign spawn order.
    const roles = ['wind_mage', 'fire_mage', 'lancer', 'swordsman', 'ice_mage', 'enemy_heavy', 'enemy_archer', 'enemy_soldier'];
    const tileInterior = new Box3(new Vector3(.01, .01, 0), new Vector3(.99, .99, Infinity));
    const landmarks = new Box3(new Vector3(.3, .4, .1), new Vector3(.7, .8, .1));
    const sample = new Vector3();
    for (const [tile, id] of roles.entries()) {
      const { position, uv, finishType } = assets.figure(id).head.attributes;
      const bounds = new Box3();
      for (let i = 0; i < position.count; i++) {
        if (finishType.getY(i) <= 0) continue;
        bounds.expandByPoint(sample.set(4 * uv.getX(i) - tile % 4,
          2 * (1 - uv.getY(i)) - Math.floor(tile / 4), position.getZ(i)));
      }
      expect(tileInterior.containsBox(bounds), id).toBe(true);
      // Both eyes and the mouth must remain visible in the sampled area.
      expect(bounds.containsBox(landmarks), id).toBe(true);
    }
    assets.dispose();
  });
  it('projects each campaign painting over land but leaves void cells open', () => {
    const registry = createRegistry();
    const direction = new Vector3(0.215, 1.05, 0.846).normalize();
    for (const level of levels) {
      const { board } = loadLevel(level, registry);
      const land = makeBoard(board, false);
      const target = cellWorld({ x: (board.width - 1) / 2, y: (board.height - 1) / 2 });
      const camera = new PerspectiveCamera(36, 1.5, 0.1, 400);
      camera.position.copy(target).addScaledVector(direction, boardFitDistance(board.width, board.height, 1.5, 36, direction, land.cells));
      projectPainting(land.floor, camera, target, 16 / 9);
      expect([...land.floor.attributes.uv.array].every((v) => v >= 0 && v <= 1)).toBe(true);
      const ray = new Raycaster();
      const floor = new Mesh(land.floor, new MeshBasicMaterial());
      board.forEachTile((p, terrain) => {
        ray.set(cellWorld(p, 1), new Vector3(0, -1, 0));
        expect(ray.intersectObject(floor).length > 0).toBe(terrain !== 'void');
      });
      floor.material.dispose(); land.floor.dispose(); land.grid.dispose(); land.rim.dispose();
    }
  });
});

describe('3D board picking', () => {
  it('fits full boards and tall characters in narrow and landscape viewports', () => {
    const direction = new Vector3(0.43, 0.82, 0.79).normalize();
    for (const aspect of [0.48, 0.77, 1.5, 2.5]) for (const [width, height] of [[14, 10], [15, 13], [25, 8]]) {
      const camera = new PerspectiveCamera(36, aspect, 0.1, 250);
      camera.position.copy(direction).multiplyScalar(boardFitDistance(width, height, aspect, 36, direction));
      camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
      for (const x of [-width * CELL / 2, width * CELL / 2]) for (const z of [-height * CELL / 2, height * CELL / 2]) for (const y of [-1.1, 3.3]) {
        const projected = new Vector3(x, y, z).project(camera);
        expect(Math.abs(projected.x)).toBeLessThan(1);
        expect(Math.abs(projected.y)).toBeLessThan(1);
      }
    }
  });
  it('projects and picks every cell consistently after rotation, zoom and portrait resizing', () => {
    for (const aspect of [0.55, 1, 1.8, 2.5]) for (const angle of [0, 0.7, 2.2, 4.3]) {
      const camera = new PerspectiveCamera(36, aspect, 0.1, 160);
      const center = cellWorld({ x: 6, y: 5 });
      camera.position.copy(center).add(new Vector3(Math.sin(angle) * 28, 30, Math.cos(angle) * 28));
      camera.lookAt(center); camera.updateMatrixWorld();
      const raycaster = new Raycaster(); const ground = new Plane(new Vector3(0, 1, 0), 0);
      for (let x = 0; x < 14; x++) for (let y = 0; y < 11; y++) {
        const projected = cellWorld({ x, y }).project(camera);
        raycaster.setFromCamera(new Vector2(projected.x, projected.y), camera);
        const point = raycaster.ray.intersectPlane(ground, new Vector3())!;
        expect(worldCell(point)).toEqual({ x, y });
      }
    }
  });
  it('maps direction-based attacks to the same world axes as movement', () => {
    for (const [direction, offset] of Object.entries({ up: { x: 0, y: 1 }, down: { x: 0, y: -1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } })) {
      const target = cellWorld(offset).normalize();
      const forward = new Vector3(0, 0, 1).applyMatrix4(new Matrix4().makeRotationY(facingAngle[direction as keyof typeof facingAngle]));
      expect(forward.distanceTo(target)).toBeLessThan(1e-8);
      expect(Math.abs(Math.sin(angleTo(new Vector3(), cellWorld(offset)) - facingAngle[direction as keyof typeof facingAngle]))).toBeLessThan(1e-8);
    }
    expect(cellWorld({ x: 1, y: 0 }).length()).toBe(CELL);
  });
});

describe('3D skill choreography', () => {
  const registry = createRegistry();
  const from = { x: 4, y: 4 };

  it('rotates a piercing effect through empty land but skips cutouts in the board', () => {
    const board = new GridBoard(9, 9);
    board.setTerrain({ x: 2, y: 4 }, 'void');
    const cast = planCast(registry, board, 'charge_thrust', from, { x: 3, y: 4 });
    expect(cast.motion).toBe('thrust');
    expect(cast.points.map(worldCell)).toEqual([{ x: 3, y: 4 }, { x: 1, y: 4 }, { x: 0, y: 4 }]);
  });

  it('keeps both swap endpoints and does not launch a missile for a self-centred nova', () => {
    const board = new GridBoard(9, 9), to = { x: 4, y: 6 };
    const swap = planCast(registry, board, 'swap_skill', from, to);
    expect(swap.points.map(worldCell)).toEqual([to, from]);
    const nova = planCast(registry, board, 'frost_nova', from, from);
    expect(nova.effect).toBe('ice_burst');
    expect(nova.flight).toBe(false);
    expect(nova.points).toHaveLength(9);
  });

  it('releases an interrupted ice burst and its light without detaching the next scene', async () => {
    const fx = new Group(), assets = new Assets(), timeline = new Timeline();
    const effects = new SkillEffects(fx, assets, timeline, false);
    const dispose = vi.fn();
    vi.spyOn(assets, 'sheet').mockImplementation(() => {
      const frame = new Texture(); frame.addEventListener('dispose', dispose); return frame;
    });
    const cast = planCast(registry, new GridBoard(9, 9), 'blizzard', from, { x: 4, y: 5 });
    const playing = effects.impact(cast);
    timeline.tick(.14);
    expect(effects.light.intensity).toBeGreaterThan(0);
    timeline.cancel();
    const next = new Group(); fx.add(next);
    await playing;
    expect(fx.children).toEqual([next]);
    expect(effects.light.intensity).toBe(0);
    expect(dispose).toHaveBeenCalledTimes(cast.points.length);
    effects.dispose(); assets.dispose();
  });

  it('smash impacts throw 3D rock chunks and stamp ground cracks that fade after the main phase', async () => {
    const fx = new Group(), assets = new Assets(), timeline = new Timeline();
    const effects = new SkillEffects(fx, assets, timeline, false);
    vi.spyOn(assets, 'sheet').mockImplementation(() => new Texture());
    const cast = planCast(registry, new GridBoard(9, 9), 'heavy_smash', from, from);
    expect(cast.motion).toBe('smash');
    const playing = effects.impact(cast);
    // 地裂贴花独立淡出（1.5s，不阻塞主特效），主特效组里是上涨落的 3D 碎石。
    expect(fx.children.length).toBe(2);
    const group = fx.children.find((child) => child.children.some((c) => c instanceof InstancedMesh)) as Group;
    expect(group).toBeTruthy();
    const chunks = group.children.find((child) => child instanceof InstancedMesh) as InstancedMesh;
    expect(chunks.count).toBe(cast.points.length * 4);
    expect(chunks.instanceColor).toBeTruthy();
    const cracks = fx.children.find((child) => child !== group) as Group;
    expect(cracks.children.length).toBe(cast.points.length);
    expect((cracks.children[0] as Mesh<BoxGeometry, MeshBasicMaterial>).material.map).toBeTruthy();
    const sample = (): Vector3 => {
      const m = new Matrix4(); chunks.getMatrixAt(0, m);
      return new Vector3().setFromMatrixPosition(m);
    };
    timeline.tick(.05);
    const low = sample();
    timeline.tick(.13);
    const high = sample();
    expect(high.y).toBeGreaterThan(low.y);
    timeline.tick(1);
    await playing;
    expect(fx.children).toEqual([cracks]); // 主特效先落幕，地裂再多留一会儿
    const opacity = (cracks.children[0] as Mesh<BoxGeometry, MeshBasicMaterial>).material.opacity;
    expect(opacity).toBeGreaterThan(0.05);
    timeline.tick(1);
    await Promise.resolve(); await Promise.resolve();
    expect(fx.children.length).toBe(0);
    effects.dispose(); assets.dispose();
  });

  it('hit bursts throw a short-lived flash, ground ring and sparks; reduced motion stays silent', async () => {
    const fx = new Group(), assets = new Assets(), timeline = new Timeline();
    const effects = new SkillEffects(fx, assets, timeline, false);
    effects.hitBurst(new Vector3(3, 0, -3), false);
    expect(fx.children.length).toBe(1);
    const burst = fx.children[0] as Group;
    expect(burst.children.some((c) => c instanceof Mesh && c.geometry instanceof RingGeometry)).toBe(true);
    timeline.tick(.1);
    timeline.tick(.2);
    await Promise.resolve(); await Promise.resolve();
    expect(fx.children.length).toBe(0);
    const calm = new SkillEffects(fx, assets, timeline, true);
    calm.hitBurst(new Vector3(), true);
    expect(fx.children.length).toBe(0);
    effects.dispose(); calm.dispose(); assets.dispose();
  });

  it('debris throws elongated splinter chunks for crates, rock chunks by default, and none in reduced motion', async () => {
    const fx = new Group(), assets = new Assets();
    const timeline = new Timeline(), effects = new SkillEffects(fx, assets, timeline, false);
    const splinter = effects.debris(new Vector3(1, 0, 2), 0xc9ac81, true);
    const wood = (fx.children[0] as Group).children.find((child) => child instanceof InstancedMesh) as InstancedMesh;
    expect(wood.count).toBe(8);
    expect((wood.geometry as BoxGeometry).parameters.height).toBeLessThan(0.5);
    timeline.tick(1);
    await splinter;
    const rock = effects.debris(new Vector3(0, 0, 0), 0x8a7a6a);
    const rocks = (fx.children[0] as Group).children.find((child) => child instanceof InstancedMesh) as InstancedMesh;
    expect(rocks.count).toBe(10);
    expect(rocks.geometry).not.toBeInstanceOf(BoxGeometry);
    timeline.tick(1);
    await rock;
    const quiet = new Timeline(), still = new SkillEffects(fx, assets, quiet, true);
    const calm = still.debris(new Vector3(0, 0, 0), 0xffffff, true);
    expect((fx.children[0] as Group).children.some((child) => child instanceof InstancedMesh)).toBe(false);
    quiet.tick(1);
    await calm;
    effects.dispose(); still.dispose(); assets.dispose();
  });

  it('foot dust puffs appear while a unit steps and clear themselves quickly; reduced motion stays clean', async () => {
    const fx = new Group(), assets = new Assets(), timeline = new Timeline();
    const effects = new SkillEffects(fx, assets, timeline, false);
    effects.footDust(new Vector3(1, 0, 2));
    expect(fx.children.length).toBe(1);
    const puffs = fx.children[0] as Group;
    timeline.tick(.15);
    const ys: number[] = [];
    for (const child of puffs.children) if (child instanceof Points) ys.push((child.geometry.getAttribute('position') as BufferAttribute).getY(0));
    expect(ys.some((y) => y > 0.03)).toBe(true); // 尘土已离地
    timeline.tick(.3);
    await Promise.resolve(); await Promise.resolve();
    expect(fx.children.length).toBe(0);
    const calm = new SkillEffects(fx, assets, timeline, true);
    calm.footDust(new Vector3());
    expect(fx.children.length).toBe(0);
    effects.dispose(); calm.dispose(); assets.dispose();
  });
});

describe('animation lifetime', () => {
  it('settles cancelled animation promises without allowing old writes into a new level', async () => {
    const timeline = new Timeline(); const frames: number[] = [];
    const old = timeline.animate(1, (t) => frames.push(t));
    timeline.tick(0.25); timeline.cancel();
    expect(await old).toBe(false);
    const stopped = [...frames];
    const next = timeline.animate(0.5);
    timeline.tick(0.5);
    expect(await next).toBe(true);
    expect(frames).toEqual(stopped);
  });
  it('resolves simultaneous VFX in the same frame and clamps overshoot', async () => {
    const timeline = new Timeline(); let last = 0;
    const first = timeline.animate(0.2, (t) => { last = t; });
    const second = timeline.animate(0.3);
    timeline.tick(1);
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(last).toBe(1);
  });
});
