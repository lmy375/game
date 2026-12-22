import * as THREE from 'three';
import type { GridBoard, Position } from '@core/index';
import { CELL, cellWorld } from './coordinates';
import { Sculpt } from './Sculpt';
/** Minimal surface lookup shared by every Three.js presentation (v1 sculpt and v2 rigged models). */
export interface SurfaceSource {
  surface(id: 'faces' | 'paving' | 'relief' | 'oak'): THREE.Texture;
}

/**
 * The first UV set follows the scenery; the stone and its normals stay locked to each slab.
 * `painting` 为 null 时（3D 背景关卡）不投射 2D 背景画，石板直接乘以 `uv` 上的焦土贴图（由调用方写入世界平面 UV）。
 */
export function pavingMaterial(assets: SurfaceSource, painting: THREE.Texture | null, ice: boolean) {
  const material = new THREE.MeshStandardMaterial({
    color: ice ? 0xb0d9ff : 0xf4eee8, vertexColors: true, map: painting,
    normalMap: assets.surface('relief'), normalScale: new THREE.Vector2(.68, .68),
    roughness: ice ? .42 : .76,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.paving = { value: assets.surface('paving') };
    const ground = painting
      ? `vec3 scenery = texture2D(map, vMapUv, 1.5).rgb;
      diffuseColor.rgb *= stone * (.16 + 1.04 * sqrt(scenery)) + scenery * .18;`
      : `diffuseColor.rgb *= stone;`;
    shader.fragmentShader = 'uniform sampler2D paving;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 stone = texture2D(paving, vNormalMapUv).rgb;
      ${ground}
    `);
  };
  return material;
}

/** A single material for all the hearths. The fire rises in world Y and always faces the camera. */
export function fireMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { clock: { value: 0 } },
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 st;
      varying float offset;
      void main() {
        vec4 center = modelMatrix[3];
        st = uv;
        offset = dot(center.xz, vec2(1.31, 2.57));
        vec4 mv = viewMatrix * center;
        mv.xyz += vec3(position.x, 0., 0.) + viewMatrix[1].xyz * position.y;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec2 st;
      varying float offset;
      uniform float clock;
      float hash(vec2 p) {
        vec3 s = fract(p.xyx * vec3(.1031, .1030, .0973));
        s += dot(s, s.yzx + 33.33);
        return fract((s.x + s.y) * s.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), u = fract(p);
        u = u*u*(3.-2.*u);
        return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
      }
      void main() {
        float t = clock + offset;
        vec2 p = vec2(st.x * 6., st.y * 2.8 - t*2.4);
        p.x += (noise(p*.77+t*.5)-.5)*1.9;
        float turbulence = .64*noise(p) + .24*noise(p*2.71) + .12*noise(p*6.2);
        float body = 1. - st.y - pow(abs(st.x*2.-1.), 1.7) + (turbulence-.61)*1.64;
        float alpha = smoothstep(.14,.47,body) * (1.-smoothstep(.68,1.,st.y));
        vec3 fire = mix(vec3(1.,.065,.003),vec3(1.,.72,.13),smoothstep(.47,1.12,body));
        gl_FragColor = vec4(fire, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

/** A continuous, shadow-receiving surface. Only cliffs next to void get a side wall. */
export function makeBoard(board: GridBoard, ice: boolean) {
  const rim = new Sculpt();
  const vertices: number[] = [], triangles: number[] = [], lines: number[] = [];
  const stoneUV: number[] = [], colors: number[] = [];
  const half = CELL / 2;
  const cells: Position[] = [];
  board.forEachTile((cell, terrain) => {
    if (terrain === 'void') return;
    cells.push(cell);
    const { x, z } = cellWorld(cell);
    const i = vertices.length / 3;
    const seed = Math.imul(cell.x + 71, 73856093) ^ Math.imul(cell.y + 17, 19349663);
    const tile = (seed ^ (seed >>> 14)) & 15;
    const quarterTurns = (seed >>> 7) & 3;
    const shade = .84 + ((seed >>> 10) & 31) * .005;
    for (const outer of [false, true]) {
      const scale = outer ? half : half - .029;
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        vertices.push(x + dx * scale, outer ? -.042 : 0, z - dy * scale);
        let u = dx, v = dy;
        for (let j = 0; j < quarterTurns; j++) [u, v] = [-v, u];
        const extent = outer ? .498 : .482;
        stoneUV.push((tile % 4 + .5 + u * extent) / 4, ((tile >> 2) + .5 + v * extent) / 4);
        const border = board.terrainAt({ x: cell.x + dx, y: cell.y }) === 'void' ||
          board.terrainAt({ x: cell.x, y: cell.y + dy }) === 'void';
        const value = shade * (outer ? .31 : 1) * (border ? .63 : 1);
        colors.push(value, value, value);
      }
    }
    triangles.push(i, i + 1, i + 2, i, i + 2, i + 3);
    for (let j = 0; j < 4; j++) {
      const a = i + j, b = i + (j + 1) % 4;
      triangles.push(a, a + 4, b + 4, a, b + 4, b);
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const cx = x + dx * half, cz = z - dy * half;
      if (board.terrainAt({ x: cell.x + dx, y: cell.y + dy }) !== 'void') {
        if (dx + dy > 0) lines.push(cx - dy * half, 0.006, cz - dx * half, cx + dy * half, 0.006, cz + dx * half);
        continue;
      }
      const strip = (color: number, y: number, height: number, width: number): void => {
        rim.box(color, [cx, y, cz], dx ? [width, height, CELL + 0.014] : [CELL + 0.014, height, width]);
      };
      const trim = ice ? 0x94c5df : 0xb88750;
      strip(ice ? 0x325377 : 0x29242a, -.199, .374, .168);
      strip(ice ? 0x5996b6 : 0x896043, -.29, .031, .182);
      strip(ice ? 0x4b7095 : 0x5a4535, -.04, .086, .223);
      strip(trim, -.005, .028, .058);
      for (const side of [-1, 1]) {
        const ax = cx + dy * side * .658, az = cz + dx * side * .658;
        rim.box(ice ? 0x416881 : 0x584236, [ax, -.029, az], dx ? [.239,.102,.11] : [.11,.102,.239], .018);
        rim.rod(trim, [ax,.021,az], [ax,.038,az], .036, .03, 6);
      }
    }
  });
  const floor = new THREE.BufferGeometry();
  floor.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  floor.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vertices.length / 3 * 2), 2));
  floor.setAttribute('uv1', new THREE.Float32BufferAttribute(stoneUV, 2));
  floor.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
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
    const stone = ice ? 0x9fcee8 : 0x8e8790;
    s.box(0x47434a, [0, 0.103, 0], [1.609, 0.206, 1.609], 0.043);
    for (let row = 0; row < 3; row++) for (const side of [-1, 1]) {
      const offset = side * 0.373;
      s.box(side === 1 ? stone : ice ? 0x85b8d6 : 0x79767d, [row % 2 ? offset : 0, 0.34 + row * 0.283, row % 2 ? 0 : offset],
        row % 2 ? [0.729, 0.279, 1.488] : [1.488, 0.279, 0.729], 0.032);
    }
    s.box(ice ? 0xc0ebff : 0xb6a99a, [0, 1.114, 0], [1.58, 0.142, 1.58], 0.034);
    for (const x of [-0.542, 0.542]) for (const z of [-0.542, 0.542]) {
      s.box(stone, [x, 1.305, z], [0.451, 0.247, 0.451], 0.054);
    }
    const wall = s.finish();
    const uv = wall.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, .252 + .246 * uv.getX(i), .502 + .246 * uv.getY(i));
    wall.setAttribute('uv1', uv);
    return wall;
  }
  const iron = 0x4c4744, rivet = 0xbe935f;
  s.box(0x42281f, [0,.452,0], [1.062,.879,1.062], .015);
  for (let i = -2; i <= 2; i++) {
    const wood = [0xa87448,0x91603e,0xb78455,0x9f6b48,0xa9784c][i + 2];
    s.box(wood, [i*.215,.904,0], [.209,.052,1.074], .008);
    for (const side of [-1,1]) {
      s.box(wood, [i*.215,.456,side*.531], [.209,.873,.033], .007);
      s.box(wood, [side*.531,.456,i*.215], [.033,.873,.209], .007);
    }
  }
  for (const side of [-1,1]) {
    const y = .462 + side*.346;
    s.box(iron, [0,y,0], [1.123,.086,1.123], .009);
    s.box(0xaf8050, [0,.965,0], [.127,.06,1.29], .008, [0,side*.786,0]);
    for (const z of [-.49,.49]) {
      const x = side*.49;
      s.box(iron, [x,.462,z], [.154,.933,.154], .012);
      s.rod(rivet,[x,.977,z],[x,1.003,z],.028,.024,8);
      for (const h of [.116,.808]) {
        s.rod(rivet,[x,h,z],[x,h,Math.sign(z)*.58],.021,.021,8);
        s.rod(rivet,[x,h,z],[side*.58,h,z],.021,.021,8);
      }
    }
  }
  return s.finish();
}
