import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Point = [number, number, number];
type Ring = [height: number, width: number, depth: number, z?: number, x?: number];

/** Bake the little painted details into one vertex-coloured mesh per moving part. */
export class Sculpt {
  private parts: THREE.BufferGeometry[] = [];
  /** Head and neck use matte colours and normalized face UVs instead of woven portrait pixels. */
  useFaceAtlas = false;
  hairColors?: readonly number[];
  project?: (x: number, y: number, z: number) => [number, number, number];

  constructor(private metals?: ReadonlySet<number>, private luminous?: number) {}

  private add(shape: THREE.BufferGeometry, color: number, center: Point, rotation: THREE.Quaternion): void {
    const part = shape.index ? shape.toNonIndexed() : shape;
    part.applyQuaternion(rotation).translate(...center);
    const paint = new THREE.Color(color);
    const colors = new Float32Array(part.attributes.position.count * 3);
    const shade = part.getAttribute('shade');
    for (let i = 0; i < colors.length; i += 3) {
      const ao = shade?.getX(i / 3) ?? 1;
      colors[i] = paint.r * ao;
      colors[i + 1] = paint.g * ao;
      colors[i + 2] = paint.b * ao;
    }
    part.deleteAttribute('shade');
    if (this.metals) {
      // Keep a single draw call per joint: glow -1, fabric 0, matte .5, metal 1.
      const finish = this.metals.has(color) ? 1 : color === this.luminous ? -1 : this.useFaceAtlas ? .5 : 0;
      const pos = part.attributes.position;
      const hair = this.hairColors?.includes(color);
      const uv = hair ? part.attributes.uv : new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
      const surface = new THREE.BufferAttribute(new Int8Array(pos.count * 2), 2, true);
      const scale = this.useFaceAtlas ? 1 : 1 / 320;
      for (let i = 0; i < pos.count; i++) {
        surface.setX(i, finish);
        // Negative paint weight: keep the lock's own strand coordinates.
        if (hair) { surface.setY(i, -1); continue; }
        if (!this.project) continue;
        const [u, v, opacity] = this.project(pos.getX(i), pos.getY(i), pos.getZ(i));
        uv.setXY(i, u * scale, 1 - v * scale);
        surface.setY(i, THREE.MathUtils.clamp(opacity, 0, 1));
      }
      part.setAttribute('uv', uv);
      part.setAttribute('finishType', surface);
    }
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(part);
  }

  oval(color: number, center: Point, radius: Point, tilt = 0, detail = 12): void {
    const shape = new THREE.SphereGeometry(1, detail, Math.max(6, Math.floor(detail / 2))).scale(...radius);
    this.add(shape, color, center, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt)));
  }

  box(color: number, center: Point, size: Point, bevel = 0, rotation: Point = [0, 0, 0]): void {
    const shape = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new THREE.BoxGeometry(...size);
    this.add(shape, color, center, new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)));
  }

  gem(color: number, center: Point, size: Point, tilt = 0): void {
    this.add(new THREE.OctahedronGeometry(1).scale(...size), color, center, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt)));
  }

  rod(color: number, a: Point, b: Point, base: number, tip = base, sides = 10): void {
    const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const center = new THREE.Vector3(...a).addScaledVector(v, 0.5);
    this.add(new THREE.CylinderGeometry(tip, base, v.length(), sides), color, center.toArray(),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()));
  }

  arc(color: number, center: Point, radius: number, tube: number, start = 0, length = Math.PI * 2): void {
    const ring = new THREE.TorusGeometry(radius, tube, 6, 24, length).rotateZ(start);
    this.add(ring, color, center, new THREE.Quaternion());
  }

  /** Join elliptical cross sections, sharing normals across the seam. The rings run from bottom to top. */
  loft(color: number, rings: Ring[], sides = 16, folds = 0): void {
    this.surface(color, sides, rings.length - 1, (u, v) => {
      const [y, w, d, z = 0, x = 0] = rings[Math.round(v * (rings.length - 1))];
      const a = u * Math.PI * 2;
      const ripple = folds * (Math.cos(a * 9 + v * 1.7) + Math.sin(a * 5 - 1.1)) * (1 - 0.65 * v);
      return [x + Math.sin(a) * w * (1 + ripple), y, z + Math.cos(a) * d * (1 + ripple), 1 + ripple * 2.6];
    }, true);
  }

  surface(color: number, columns: number, rows: number,
    sample: (u: number, v: number) => [number, number, number, number?], closed = false): void {
    const points: number[] = [], indices: number[] = [], shade: number[] = [];
    const strandUV = this.hairColors?.includes(color) ? [] as number[] : undefined;
    const stride = closed ? columns : columns + 1;
    for (let j = 0; j <= rows; j++) for (let i = 0; i < stride; i++) {
      const [x, y, z, ao = 1] = sample(i / columns, j / rows);
      points.push(x, y, z); shade.push(ao);
      strandUV?.push(i / columns, j / rows);
      if (j === rows || i === columns) continue;
      const a = j * stride + i, b = j * stride + (i + 1) % stride;
      indices.push(a, b, a + stride, b, b + stride, a + stride);
    }
    if (closed) for (let i = 1; i < columns - 1; i++) {
      const top = rows * stride;
      indices.push(0, i + 1, i, top, top + i, top + i + 1);
    }
    const g = new THREE.BufferGeometry().setIndex(indices);
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    g.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 1));
    if (strandUV) g.setAttribute('uv', new THREE.Float32BufferAttribute(strandUV, 2));
    g.computeVertexNormals();
    this.add(g, color, [0, 0, 0], new THREE.Quaternion());
  }

  /** Curved locks, plumes and horns, tapering smoothly along a quadratic spine. */
  tuft(color: number, a: Point, bend: Point, tip: Point, radius: number): void {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), new THREE.Vector3(...bend), new THREE.Vector3(...tip));
    const shape = new THREE.TubeGeometry(curve, 6, radius, 8);
    const hair = this.hairColors?.includes(color);
    const pos = shape.attributes.position;
    for (let i = 0; i <= 6; i++) {
      const center = curve.getPointAt(i / 6);
      for (let j = 0; j <= 8; j++) {
        const k = i * 9 + j;
        if (hair) shape.attributes.uv.setXY(k, j / 8, i / 6);
        const p = new THREE.Vector3().fromBufferAttribute(pos, k).lerp(center, (i / 6) ** 1.55);
        pos.setXYZ(k, p.x, p.y, p.z);
      }
    }
    shape.computeVertexNormals();
    this.add(shape, color, [0, 0, 0], new THREE.Quaternion());
  }

  finish(): THREE.BufferGeometry {
    const geometry = mergeGeometries(this.parts)!;
    this.parts = [];
    return geometry;
  }
}
