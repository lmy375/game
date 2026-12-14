import type { Sculpt } from './Sculpt';

export const faces = {
  wind_mage:     { tile: 0, skin: 0xe3b695, jaw: .85, nose: .91, brow: .82 },
  fire_mage:     { tile: 1, skin: 0xdca584, jaw: .92, nose: 1, brow: 1.05 },
  lancer:        { tile: 2, skin: 0xe0ad8c, jaw: 1.04, nose: 1.08, brow: 1.14 },
  swordsman:     { tile: 3, skin: 0xe6c0af, jaw: .8, nose: .95, brow: .88 },
  ice_mage:      { tile: 4, skin: 0xf3d6ce, jaw: .74, nose: .75, brow: .56 },
  enemy_heavy:   { tile: 5, skin: 0xa16e55, jaw: 1.28, nose: 1.2, brow: 1.38 },
  enemy_archer:  { tile: 6, skin: 0xd49e76, jaw: .98, nose: .98, brow: 1.1 },
  enemy_soldier: { tile: 7, skin: 0xc28b68, jaw: 1.16, nose: 1, brow: 1.2 },
};

// Millimetres in head space: height, half width, front, rear, nasal relief.
const profile = [
  [-155,9,91,73,0], [-152,24,100,54,0], [-144,42,106,24,0], [-131,60,109,-5,0],
  [-118,72,111.4,-29,0], [-108,79,113.1,-44,0], [-103,82,113.9,-51,0], [-98,84.8,114.6,-57.4,0],
  [-93,87.2,115.3,-63.4,0], [-89,89,115.8,-68,0], [-84,91.2,116.4,-73.4,0], [-76,94.4,117.3,-81.5,0],
  [-69,97,118,-88,2], [-65,98.4,118.4,-91.5,8], [-61,99.7,118.7,-94.8,18], [-57,101,119,-98,25],
  [-52,102.5,119.4,-101.7,28], [-46,104.3,119.8,-106,27], [-37,106.7,120.3,-111.7,23], [-28,108.7,120.7,-116.2,19],
  [-20,109.7,121,-119.3,16], [-14,110,121.2,-121,13], [-8,110,121.4,-122.4,11], [-3,110,121.6,-123.5,10],
  [3,110,122,-125,9], [10,111,123,-127,7], [17,112,124,-128,5], [27,113,125,-129,2],
  [40,114,125,-129,0], [60,113,121,-126,0], [82,109,111,-118,0], [104,100,96,-105,0],
  [124,85,75,-90,0], [140,63,53,-68,0], [151,38,27,-44,0], [156,12,3,-22,0],
];

const falloff = (x: number, y = 0) => Math.exp(-x*x - y*y);

export function sculptFace(s: Sculpt, role: keyof typeof faces) {
  const { tile, skin, jaw, nose, brow } = faces[role];
  const height = role === 'ice_mage' ? .91 : role === 'wind_mage' ? .965 : 1;
  // Each of the 4 × 2 tiles spans 280 × 350 mm. Fade to the skin tone before the ears.
  s.project = (x, y, z) => [(tile % 4 + .5 + x / .28) / 4, (Math.floor(tile / 4) + .5 - y / (.35 * height)) / 2,
    (z - .01) / .057];
  s.surface(skin, 48, profile.length - 1, (u, v) => {
    const [y, width, front, rear, bridge] = profile[Math.round(v * (profile.length - 1))];
    // Concentrate vertices near the centre line, keeping the nose and cheeks on one surface.
    const angle = 2 * Math.PI * u - .7 * Math.sin(2 * Math.PI * u);
    const c = Math.cos(angle), jawWeight = falloff((y + 133) / 64);
    const x = Math.sin(angle) * width * (1 + (jaw - 1) * jawWeight);
    let z = (front + rear + c * (front - rear)) * .5;
    if (c > 0) {
      const a = Math.abs(x), orbital = a - 43, lid = y + 8 - .15 * orbital;
      const cheek = 5 * falloff((a - 60) / 30, (y + 35) / 24);
      const socket = 7 * brow * falloff(orbital / 34, (lid - 19) / 12)
        - 7 * falloff(orbital / 32, lid / 16) + 4 * falloff(orbital / 20, lid / 6);
      const ridge = nose * (bridge * falloff(x / (11 + bridge * .16))
        + 9 * falloff((a / nose - 16) / 7, (y + 56) / 7.5));
      const lip = falloff(x / 30) * (3.8 * falloff((y + 89) / 5) + 4.6 * falloff((y + 99) / 5)
        - .9 * falloff((y + 93) / 3) - 1.5 * falloff((y + 108) / 5));
      z += 30 * c * (1 - c) * width / 110 + cheek + socket + ridge + lip
        + 6 * falloff(x / 32, (y + 130) / 14);
    }
    return [x / 1000, y * height / 1000, z / 1000];
  }, true);
  s.project = undefined;
  for (const side of [-1, 1]) {
    s.oval(skin, [side*.107,-.035,-.004], [.015,.034,.018], side*.26);
    s.oval(0xa36957, [side*.111,-.034,.009], [.009,.019,.006], side*.26);
    s.tuft(skin, [side*.106,-.048,.013], [side*.108,-.026,.022], [side*.121,-.012,.006], .005);
  }
}
