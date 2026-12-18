import type { Sculpt } from './Sculpt';

// Dimensions in mm. The skin is authored in a neutral space: moving a landmark
// carries the colour, eyelid frames and the corresponding relief together.
type Face = {
  tile: number; skin: number;
  levels: [eyes: number, nose: number, lips: number, chin: number];
  outline: [temple: number, cheek: number, jaw: number, chin: number];
  eyes: [offset: number, tilt: number, brow: number, halfWidth: number, opening: number];
  profile: [bridge: number, noseWidth: number, chin: number, fullness: number];
  mouth: [halfWidth: number, lift: number];
};

export const faces = {
  wind_mage: { tile: 0, skin: 0xf1c4a5, levels: [9, 56, 89, 145], outline: [106, 104, 76, 45],
    eyes: [42, .078, .72, 23.5, 15.1], profile: [.89, .86, 5, 3], mouth: [33, 3.5] },
  fire_mage: { tile: 1, skin: 0xeab18d, levels: [6, 61, 96, 157], outline: [104, 99, 76, 46],
    eyes: [41, .105, 1.05, 23.7, 13.3], profile: [1.02, .91, 7, -1], mouth: [32, 1] },
  lancer: { tile: 2, skin: 0xe3ad87, levels: [7, 59, 93, 154], outline: [108, 106, 83, 52],
    eyes: [43, .046, .98, 23.4, 13.9], profile: [.97, .96, 8, 1], mouth: [34, 0] },
  swordsman: { tile: 3, skin: 0xefc6ac, levels: [6, 60, 94, 155], outline: [101, 98, 70, 42],
    eyes: [40, .12, .8, 24.1, 12.1], profile: [.96, .83, 6, 1], mouth: [31, 1.5] },
  ice_mage: { tile: 4, skin: 0xf7d3c4, levels: [10, 55, 86, 142], outline: [101, 98, 66, 41],
    eyes: [41, .069, .48, 23.8, 16], profile: [.79, .79, 3, 4], mouth: [28, 1] },
  enemy_heavy: { tile: 5, skin: 0xa66e4e, levels: [11, 55, 96, 162], outline: [117, 117, 105, 70],
    eyes: [45, .115, 1.46, 22.3, 10.8], profile: [.91, 1.24, 13, -3], mouth: [44, -5] },
  enemy_archer: { tile: 6, skin: 0xdca681, levels: [8, 55, 90, 150], outline: [104, 102, 74, 46],
    eyes: [42, .14, .87, 24, 12.5], profile: [.83, .9, 3, 1], mouth: [32, 0] },
  enemy_soldier: { tile: 7, skin: 0xbe8561, levels: [8, 57, 95, 156], outline: [109, 108, 89, 60],
    eyes: [43, .052, 1, 22, 12.6], profile: [.88, 1.01, 8, 0], mouth: [36, -2] },
} satisfies Record<string, Face>;

// Millimetres in head space: height, half width, front, rear, nasal relief.
const profile = [
  [-155,7,88,73,0], [-152,27,102,52,0], [-144,46,109,23,0], [-137,54,110,7,0], [-131,60,110,-5,0],
  [-118,72,110,-29,0], [-108,79,111,-44,0], [-103,82,112,-51,0], [-98,84.8,113,-57.4,0],
  [-95,86.3,113.5,-61,0], [-93,87.2,114,-63.4,0], [-89,89,115,-68,0], [-84,91.2,116,-73.4,0], [-76,94.4,117,-81.5,0],
  [-69,97,118,-88,2], [-65,98.4,118.4,-91.5,6], [-61,99.7,118.7,-94.8,14], [-57,101,119,-98,21],
  [-52,102.5,119.4,-101.7,24], [-46,104.3,119.8,-106,23.5], [-37,106.7,120.3,-111.7,20], [-28,108.7,120.7,-116.2,16],
  [-21,109.7,121,-119.3,14], [-17,110,121.1,-120.5,12], [-14,110,121.2,-121,11], [-11,110,121.3,-121.5,10],
  [-8,110,121.4,-122.4,9], [-5,110,121.6,-123.3,8], [-2,110,121.7,-123.7,7], [1,110,121.9,-124,6],
  [5,110,122.1,-125,5], [10,111,123,-127,4], [17,112,124,-128,3], [27,113,125,-129,1],
  [40,114,125,-129,0], [60,113,121,-126,0], [82,109,111,-118,0], [104,100,96,-105,0],
  [124,85,75,-90,0], [140,63,53,-68,0], [151,38,27,-44,0], [156,12,3,-22,0],
];

const falloff = (x: number, y = 0) => Math.exp(-x*x - y*y);
const neutral = [-156, 8, 56, 93, 155];
const contour = [-105, 0, 37, 98, 131, 155];
// From the ear bowl over the folded rim to the back: radius, relief in mm, shade.
const earRings = [
  [.16, 4, .36], [.34, 6, .47], [.49, 10, .85], [.62, 7, .56], [.72, 7, .51],
  [.84, 12, .96], [.95, 11, .98], [1, 7, .84], [.91, -2, .68], [.48, -9, .59],
];

function remap(value: number, from: number[], to: number[]) {
  let end = 1;
  while (end < from.length - 1 && value > from[end]) end++;
  const start = end - 1, t = (value - from[start]) / (from[end] - from[start]);
  return to[start] + t * (to[end] - to[start]);
}

export function sculptFace(s: Sculpt, role: keyof typeof faces) {
  const { tile, skin, levels, outline, eyes, profile: relief, mouth } = faces[role];
  const [temple, cheekbone, jaw, chin] = outline, [spacing, tilt, brow, halfWidth, opening] = eyes;
  const [nose, flare, projection, fullness] = relief;
  const landmarks = [neutral[0], ...levels];
  const widths = [1, temple / 110, cheekbone / 106.7, jaw / 84.8, chin / 60, chin / 60];
  s.project = (x, y, z) => [(tile % 4 + .5 + x / .28) / 4,
    (Math.floor(tile / 4) + .5 + remap(-y * 1000, landmarks, neutral) / 350) / 2, (z - .006) / .055];
  // Smooth only the outline across the jaw hinge; keep the painted landmarks fixed.
  const scaleAt = (depth: number) => remap(Math.max(contour[0], depth), contour, widths);
  const rings = profile.map(([y, width, front, rear, bridge]) => {
    const scale = .5 * scaleAt(-y) + .25 * (scaleAt(-y - 10) + scaleAt(-y + 10));
    return [y, width * scale, front, rear, bridge];
  });
  s.surface(skin, 64, rings.length - 1, (u, v) => {
    const [y, width, front, rear, bridge] = rings[Math.round(v * (rings.length - 1))];
    // Concentrate vertices near the centre line, keeping the nose and cheeks on one surface.
    const azimuth = 2 * Math.PI * u;
    const angle = azimuth - .81 * Math.sin(azimuth) + .078 * Math.sin(2 * azimuth);
    const c = Math.cos(angle);
    const x = Math.sin(angle) * width;
    let z = (front + rear + c * (front - rear)) * .5;
    if (c > 0) {
      const a = Math.abs(x), orbital = a - spacing, lid = y + 8 - tilt * orbital;
      const cheek = 7 * falloff((a - 61) / 32, (y + 38 + .18 * orbital) / 22)
        + fullness * falloff((a - 56) / 33, (y + 64) / 28) - 2 * falloff((a - 76) / 22, (y + 74) / 25);
      // Seat the globe under the brow. Both eyelid rims converge at the corners.
      const arch = Math.max(0, 1 - (orbital / halfWidth) ** 2);
      const rim = .5 * opening * arch;
      const socket = 6 * brow * falloff(orbital / 36, (lid - 19) / 13)
        - (7 + 2 * brow) * falloff(orbital / 34, lid / 20)
        + 8 * falloff((orbital - 3) / halfWidth, lid / 13)
        + arch * (1.9 * falloff((lid - rim) / 3) + 1.4 * falloff((lid + rim) / 4));
      const wing = a / flare;
      const ridge = nose * bridge * (1 - .29 * falloff((y + 7) / 20)) * falloff(wing / (15 + bridge * .1))
        + 8 * falloff((wing - 15) / 7, (y + 55) / 8)
        + 3 * falloff(wing / 10, (y + 54) / 8) + 2 * falloff(wing / 5, (y + 63) / 5)
        - 2 * falloff((wing - 11) / 5, (y + 61) / 3);
      const span = a / mouth[0], line = y + 93 - mouth[1] * span ** 2;
      const lip = falloff(span / .85) * (5.5 * falloff((line - 4) / 6) + 6.5 * falloff((line + 5) / 6)
        - 2 * falloff(line / 2.4) - 2 * falloff((line + 15) / 6))
        + 1.6 * falloff((a - 5) / 4, (y + 80) / 10) - 1.5 * falloff((span - 1) / .24, line / 5);
      z += 31 * c * (1 - c) * width / 110 + c * (cheek + socket + lip) + ridge
        + projection * falloff(x / (chin * .8), (y + 130) / 19);
    }
    return [x / 1000, -remap(-y, neutral, landmarks) / 1000, z / 1000];
  }, true);
  s.project = undefined;
  for (const side of [-1, 1]) {
    s.surface(skin, 16, earRings.length - 1, (u, v) => {
      const [radius, relief, shade] = earRings[Math.round(v * (earRings.length - 1))];
      const angle = -side * u * 2 * Math.PI, height = radius * Math.sin(angle);
      const across = radius * Math.cos(angle) * (18 + 4 * height) + 6 * height;
      // Round off the lobe rather than continuing the ridge around the bottom.
      const lobe = Math.max(0, -height) ** 2;
      const depth = relief + (9 - relief) * lobe;
      return [side * (cheekbone - 2 + .63 * across + .78 * depth) / 1000,
        -.03 + .035 * height, (-4 - .78 * across + .63 * depth) / 1000, shade + (.88 - shade) * lobe];
    }, true);
  }
}
