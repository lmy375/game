import * as THREE from 'three';
import type { GridBoard, Position } from '@core/index';
import { CELL, cellWorld } from './coordinates';
import { Sculpt } from './Sculpt';

/** A continuous, shadow-receiving surface. Only cliffs next to void get a side wall. */
export function makeBoard(board: GridBoard, ice: boolean) {
  const rim = new Sculpt();
  const vertices: number[] = [], triangles: number[] = [], lines: number[] = [];
  const half = CELL / 2;
  const cells: Position[] = [];
  board.forEachTile((cell, terrain) => {
    if (terrain === 'void') return;
    cells.push(cell);
    const { x, z } = cellWorld(cell);
    const i = vertices.length / 3;
    vertices.push(x - half, 0, z + half, x + half, 0, z + half, x + half, 0, z - half, x - half, 0, z - half);
    triangles.push(i, i + 1, i + 2, i, i + 2, i + 3);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const cx = x + dx * half, cz = z - dy * half;
      if (board.terrainAt({ x: cell.x + dx, y: cell.y + dy }) !== 'void') {
        if (dx + dy > 0) lines.push(cx - dy * half, 0.006, cz - dx * half, cx + dy * half, 0.006, cz + dx * half);
        continue;
      }
      const strip = (color: number, y: number, height: number, width: number): void => {
        rim.box(color, [cx, y, cz], dx ? [width, height, CELL + 0.014] : [CELL + 0.014, height, width]);
      };
      strip(ice ? 0x325377 : 0x2a2027, -0.181, 0.342, 0.112);
      strip(ice ? 0x5996b6 : 0x92643d, -0.239, 0.043, 0.122);
      strip(ice ? 0xa5efff : 0xe8b572, -0.013, 0.062, 0.089);
      rim.gem(ice ? 0xc1faff : 0xffdf9a, [cx, 0, cz], [0.102, 0.047, 0.102]);
    }
  });
  const floor = new THREE.BufferGeometry();
  floor.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  floor.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vertices.length / 3 * 2), 2));
  floor.setIndex(triangles);
  floor.computeVertexNormals();
  const grid = new THREE.BufferGeometry();
  grid.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  return { floor, grid, rim: rim.finish(), cells };
}

/** Match the cover-cropped painting at the home pose. Keep these UVs fixed while orbiting. */
export function projectPainting(floor: THREE.BufferGeometry, home: THREE.PerspectiveCamera, target: THREE.Vector3, imageAspect: number): void {
  home.lookAt(target);
  home.updateMatrixWorld();
  const positions = floor.getAttribute('position');
  const uv = floor.getAttribute('uv');
  const scaleX = Math.min(1, home.aspect / imageAspect), scaleY = Math.min(1, imageAspect / home.aspect);
  const point = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).project(home);
    uv.setXY(i, 0.5 + point.x * scaleX / 2, 0.5 + point.y * scaleY / 2);
  }
  uv.needsUpdate = true;
}

export function makeProp(type: 'wall' | 'obstacle', ice: boolean): THREE.BufferGeometry {
  const s = new Sculpt();
  if (type === 'wall') {
    const stone = ice ? 0x6e98b6 : 0x484555;
    s.box(0x2a2734, [0, 0.103, 0], [1.609, 0.206, 1.609], 0.043);
    for (let row = 0; row < 3; row++) for (const side of [-1, 1]) {
      const offset = side * 0.373;
      s.box(stone, [row % 2 ? offset : 0, 0.34 + row * 0.283, row % 2 ? 0 : offset],
        row % 2 ? [0.729, 0.279, 1.488] : [1.488, 0.279, 0.729], 0.032);
    }
    s.box(ice ? 0xc0ebff : 0x807568, [0, 1.114, 0], [1.58, 0.142, 1.58], 0.034);
    for (const x of [-0.542, 0.542]) for (const z of [-0.542, 0.542]) {
      s.box(stone, [x, 1.305, z], [0.451, 0.247, 0.451], 0.054);
    }
  } else {
    s.box(0x47251d, [0, 0.439, 0], [1.041, 0.864, 1.041], 0.053);
    for (let i = -2; i <= 2; i++) s.box(i % 2 ? 0x9c5d33 : 0xac7142, [i * 0.198, 0.464, 0], [0.186, 0.835, 1.047], 0.019);
    for (const side of [-1, 1]) {
      s.box(0x55321d, [side * 0.477, 0.464, 0], [0.117, 0.987, 1.119], 0.012);
      s.box(0x785032, [0, 0.464, side * 0.487], [1.065, 0.969, 0.142], 0.012);
      s.box(0xcb8a45, [0, 0.963, 0], [0.119, 0.067, 1.302], 0.013, [0, side * 0.786, 0]);
      s.box(0x302c35, [0, 0.468 + side * 0.321, 0], [1.11, 0.119, 1.146], 0.024);
      for (const z of [-0.483, 0.483]) {
        s.box(0x45404a, [side * 0.477, 0.94, z], [0.182, 0.132, 0.196], 0.027);
        s.gem(0xe9ab52, [side * 0.477, 1.012, z], [0.052, 0.036, 0.052]);
      }
    }
  }
  return s.finish();
}
