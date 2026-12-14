import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { Box3, Mesh, MeshBasicMaterial, Matrix4, PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { cellWorld, worldCell, facingAngle, angleTo, CELL, boardFitDistance } from '../src/platform/three/coordinates';
import { Timeline } from '../src/platform/three/Timeline';
import { Assets } from '../src/platform/three/Assets';
import { makeBoard, projectPainting } from '../src/platform/three/Terrain';
import { Miniature } from '../src/platform/three/Character';
import { levels, createRegistry } from '../src/game-data';
import { loadLevel } from '../src/game-core';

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
