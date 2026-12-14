import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

type Point = [number, number, number];

/** Bake the little painted details into one vertex-coloured mesh per moving part. */
export class Sculpt {
  private parts: THREE.BufferGeometry[] = [];

  private add(shape: THREE.BufferGeometry, color: number, center: Point, rotation: THREE.Quaternion): void {
    const part = shape.index ? shape.toNonIndexed() : shape;
    part.deleteAttribute('uv');
    part.applyQuaternion(rotation).translate(...center);
    const paint = new THREE.Color(color);
    const colors = new Float32Array(part.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) paint.toArray(colors, i);
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(part);
  }

  oval(color: number, center: Point, radius: Point, tilt = 0, detail = 12): void {
    const shape = new THREE.SphereGeometry(1, detail, Math.max(6, detail / 2)).scale(...radius);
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

  /** Curved locks, plumes and horns, tapering smoothly along a quadratic spine. */
  tuft(color: number, a: Point, bend: Point, tip: Point, radius: number): void {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), new THREE.Vector3(...bend), new THREE.Vector3(...tip));
    const shape = new THREE.TubeGeometry(curve, 6, radius, 8);
    const pos = shape.attributes.position;
    for (let i = 0; i <= 6; i++) {
      const center = curve.getPointAt(i / 6);
      for (let j = 0; j <= 8; j++) {
        const k = i * 9 + j;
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
