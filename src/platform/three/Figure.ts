import * as THREE from 'three';
import { Sculpt } from './Sculpt';

const gold = 0xf5b946, light = 0xffebac, silver = 0xdfefff, ink = 0x191729, leather = 0x552c25;
const styles = {
  fire_mage:     { hair: 0xc42119, streak: 0xff5420, cloth: 0xb10e22, trim: gold, jewel: 0xff9e12, cape: 0x76092b },
  wind_mage:     { hair: 0x06343d, streak: 0x087d79, cloth: 0x018369, trim: gold, jewel: 0x4affd9, cape: 0x034739 },
  ice_mage:      { hair: 0xc1eaff, streak: 0xfafcff, cloth: 0x2663be, trim: silver, jewel: 0x30dfff, cape: 0x373e9e },
  swordsman:     { hair: 0x11112a, streak: 0x343550, cloth: 0xebf5ff, trim: gold, jewel: 0x65faff, cape: 0x26518a },
  lancer:        { hair: 0x112979, streak: 0x2259ce, cloth: 0x1c4dbf, trim: gold, jewel: 0x31beff, cape: 0x142985 },
  enemy_soldier: { hair: ink, streak: 0x455371, cloth: 0x454355, trim: 0x97a2af, jewel: 0xff3823, cape: 0xb21321 },
  enemy_heavy:   { hair: ink, streak: 0x423c53, cloth: 0x30293c, trim: 0xc49054, jewel: 0xff1b16, cape: 0x920c25 },
  enemy_archer:  { hair: 0x361e22, streak: 0x723b23, cloth: 0x245946, trim: 0xdaa360, jewel: 0xea421c, cape: 0x123737 },
};
type Role = keyof typeof styles;

function head(role: Role): THREE.BufferGeometry {
  const s = new Sculpt();
  const { hair, streak, cloth, trim, jewel, cape } = styles[role];
  const helm = role === 'enemy_heavy' || role === 'enemy_soldier';
  const hood = role === 'enemy_archer';
  const heavy = role === 'enemy_heavy';
  const skin = 0xffce9b;
  s.oval(heavy ? ink : skin, [0, -0.04, 0.04], [0.485, 0.44, 0.45], 0, 24);
  if (!helm && !hood) s.arc(0x853c32, [0, -0.178, 0.461], 0.066, 0.011, 3.88, 1.66);
  for (const side of [-1, 1]) {
    const x = side * 0.19;
    s.oval(ink, [x, -0.119, 0.45], [0.076, 0.127, 0.033]);
    s.oval(helm || hood || role === 'ice_mage' ? jewel : hair, [x, -0.142, 0.478], [0.053, 0.083, 0.017]);
    s.oval(ink, [x, -0.107, 0.491], [0.034, 0.053, 0.012]);
    s.oval(0xffffff, [x - 0.018, -0.077, 0.494], [0.024, 0.032, 0.012]);
    s.oval(ink, [x, 0.015, 0.46], [0.127, 0.031, 0.03], side * 0.36);
    if (!helm && !hood) {
      s.oval(0xf98971, [side * 0.276, -0.218, 0.37], [0.063, 0.031, 0.024]);
      s.oval(skin, [side * 0.465, -0.14, 0], [0.077, 0.121, 0.059]);
      s.gem(trim, [side * 0.492, -0.273, 0.042], [0.038, 0.09, 0.04]);
    }
  }
  if (helm) {
    s.oval(cloth, [0, 0.141, -0.065], [0.566, 0.479, 0.554], 0, 20);
    s.rod(ink, [0, 0.025, -0.065], [0, 0.157, -0.065], 0.588, 0.563, 20);
    s.rod(trim, [0, 0.066, -0.065], [0, 0.103, -0.065], 0.599, 0.596, 20);
    s.box(cloth, [0, -0.302, 0.31], [0.68, 0.239, 0.32], 0.088);
    s.gem(trim, [0, 0.146, 0.501], [0.144, 0.26, 0.064]);
    s.gem(jewel, [0, 0.146, 0.55], [0.071, 0.127, 0.03]);
    for (const side of [-1, 1]) {
      s.box(cloth, [side * 0.444, -0.166, 0.024], [0.163, 0.462, 0.615], 0.05, [0, -side * 0.29, side * 0.14]);
      s.rod(trim, [0, 0.59, 0], [side * 0.449, 0.28, 0.252], 0.052, 0.023);
      if (heavy) {
        s.tuft(0xf3d09a, [side * 0.41, 0.22, 0], [side * 0.891, 0.23, 0], [side * 0.71, 0.77, 0.152], 0.146);
        s.rod(gold, [side * 0.42, 0.236, 0], [side * 0.57, 0.266, 0], 0.177, 0.159);
      }
    }
    if (!heavy) s.tuft(cape, [0, 0.53, 0], [0, 0.863, -0.207], [0, 0.452, -0.759], 0.116);
  } else if (hood) {
    s.oval(cloth, [0, 0.046, -0.123], [0.593, 0.591, 0.574], 0, 20);
    s.tuft(cloth, [0, 0.32, -0.259], [0, 0.443, -0.62], [0, 0.38, -0.851], 0.294);
    s.arc(cape, [0, -0.013, 0.254], 0.429, 0.14);
    s.arc(trim, [0, -0.013, 0.373], 0.416, 0.029);
    s.gem(jewel, [0, 0.396, 0.409], [0.071, 0.108, 0.028]);
    s.oval(cape, [0, -0.338, 0.292], [0.398, 0.153, 0.196]);
  } else {
    const long = role === 'ice_mage' || role === 'swordsman';
    s.oval(hair, [0, 0.113, -0.081], [0.549, 0.5, 0.531], 0, 20);
    s.oval(hair, [0, 0.307, 0.084], [0.502, 0.319, 0.46], 0, 20);
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.138, z = 0.511 - x * x;
      s.tuft(i % 3 === 1 ? streak : hair, [x - 0.071, 0.339, z - 0.142], [x, 0.22, z + 0.1],
        [x + 0.099, i === -1 ? -0.139 : Math.abs(i) === 3 ? -0.312 : 0.013 + 0.037 * (i % 2), z], 0.125);
    }
    for (let i = 0; i < 11; i++) {
      const angle = i * Math.PI / 10, x = Math.cos(angle), z = -Math.sin(angle);
      const endY = long ? -0.897 + Math.abs(x) * 0.35 : (i % 2) * 0.229 - 0.27;
      s.tuft(i % 3 === 0 ? streak : hair, [x * 0.4, 0.2, z * 0.45], [x * 0.53, -0.114, z * 0.6], [x * 0.62, endY, z * 0.84 - 0.21], 0.167);
    }
    if (role === 'swordsman') {
      s.oval(hair, [0, 0.635, -0.224], [0.191, 0.21, 0.176]);
      s.rod(gold, [0, 0.532, -0.224], [0, 0.631, -0.224], 0.218, 0.2);
      s.rod(light, [-0.346, 0.599, -0.221], [0.334, 0.731, -0.221], 0.026);
      s.tuft(0x26cbd6, [0, 0.57, -0.28], [0.27, 0.533, -0.779], [0.27, 0.05, -1.021], 0.083);
    } else if (role === 'ice_mage') {
      for (let i = -2; i <= 2; i++) {
        const y = 0.536 - Math.abs(i) * 0.065;
        s.gem(trim, [i * 0.157, y, 0.332], [0.124, i ? 0.21 : 0.303, 0.071], -i * 0.24);
        s.gem(jewel, [i * 0.157, y, 0.388], [0.067, i ? 0.111 : 0.166, 0.042], -i * 0.24);
      }
    } else {
      const swept = role === 'wind_mage';
      for (let i = -2; i <= 2; i++) {
        const x = i * 0.146;
        const sweep = swept ? 0.359 : x * 0.6;
        s.tuft(i % 2 ? streak : hair, [x, 0.387, 0.136], [x + sweep * 0.6, 0.779, -0.09], [x + sweep, 0.696 - Math.abs(x), -0.508 - Math.abs(x)], 0.171);
      }
      s.tuft(streak, [0.06, 0.45, 0.31], [-0.035, 0.742, 0.24], [swept ? -0.414 : 0.257, 0.803, -0.193], 0.137);
      if (!swept) for (const side of [-1, 1]) {
        s.tuft(hair, [side * 0.25, 0.304, 0.19], [side * 0.531, 0.431, 0], [side * 0.728, 0.405, -0.41], 0.16);
      }
      s.gem(trim, [0.405, 0.232, 0.359], [0.11, 0.18, 0.059], -0.405);
      s.gem(jewel, [0.405, 0.232, 0.401], [0.064, 0.095, 0.041], -0.405);
    }
  }
  return s.finish();
}

function body(role: Role): THREE.BufferGeometry {
  const s = new Sculpt();
  const { cape, cloth, trim, jewel } = styles[role];
  const armor = role === 'lancer' ? silver : cloth;
  const skirt = role.endsWith('mage') || role === 'swordsman';
  s.rod(cape, [0, 0.174, -0.382], [0, 0.878, -0.115], 0.4, 0.24, 12);
  s.rod(armor, [0, 0.4, 0], [0, 0.836, 0], 0.263, 0.342);
  const hem = skirt ? 0.16 : 0.302;
  s.rod(cloth, [0, hem, 0], [0, 0.556, 0], 0.381, 0.219, 14);
  s.rod(trim, [0, hem, 0], [0, hem + 0.048, 0], 0.39, 0.378, 14);
  s.rod(leather, [0, 0.453, 0], [0, 0.543, 0], 0.301, 0.29, 16);
  s.gem(trim, [0, 0.503, 0.298], [0.105, 0.094, 0.051]);
  s.rod(cape, [0, 0.779, 0], [0, 0.932, 0], 0.386, 0.362, 16);
  for (const side of [-1, 1]) {
    s.rod(trim, [side * 0.211, 0.757, 0.23], [0, 0.604, 0.306], 0.029);
    s.tuft(cape, [side * 0.185, 0.826, -0.175], [side * 0.384, 0.774, -0.635], [side * 0.5, 0.177, -0.945], 0.161);
    if (skirt) {
      s.rod(trim, [side * 0.065, 0.46, 0.278], [side * 0.164, hem, 0.355], 0.018, 0.029);
      s.tuft(cloth, [side * 0.262, 0.772, -0.132], [side * 0.387, 0.561, -0.77], [side * 0.652, 0.26, -0.891], 0.118);
    }
  }
  if (skirt) s.gem(jewel, [0, 0.288, 0.339], [0.046, 0.074, 0.023]);
  s.gem(trim, [0, 0.757, 0.373], [0.125, 0.14, 0.048]);
  s.gem(jewel, [0, 0.757, 0.409], [0.068, 0.092, 0.038]);
  return s.finish();
}

function arm(role: Role, side: number): THREE.BufferGeometry {
  const s = new Sculpt();
  const { cloth, trim, jewel } = styles[role];
  const armored = role === 'lancer' || role === 'enemy_heavy' || role === 'enemy_soldier';
  const reach = side > 0 && role.endsWith('mage') ? 0.303 : 0;
  s.rod(cloth, [0, 0, 0], [reach * 0.8, -0.2, 0.209], 0.124, 0.146);
  s.rod(trim, [reach * 0.64, -0.16, 0.169], [reach * 0.82, -0.207, 0.219], 0.151, 0.157);
  s.oval(armored ? ink : 0xffcd98, [reach, -0.237, 0.281], [0.117, 0.117, 0.126]);
  if (armored) {
    s.oval(trim, [0, 0, 0], [0.23, 0.123, 0.238]);
    s.oval(role === 'lancer' ? silver : cloth, [0, 0.061, 0], [0.218, 0.143, 0.235]);
  }
  if (side > 0) {
    if (role === 'fire_mage') {
      s.tuft(0xff5a08, [reach, 0.012, 0.292], [0.51, 0.164, 0.287], [reach, 0.389, 0.288], 0.132);
      s.oval(0xffdc42, [reach, 0.056, 0.372], [0.091, 0.12, 0.099]);
      s.gem(0xffac25, [0.49, 0.219, 0.36], [0.03, 0.061, 0.028]);
    } else if (role === 'wind_mage') {
      s.arc(jewel, [reach, 0.096, 0.286], 0.166, 0.027, 1.5, 4.83);
      s.arc(0xbbfff6, [reach, 0.096, 0.286], 0.094, 0.021, 4.9, 4.37);
    } else if (role === 'ice_mage') {
      s.gem(jewel, [reach, 0.114, 0.285], [0.111, 0.211, 0.129]);
    }
    if (role === 'enemy_heavy') {
      s.box(0x262339, [-0.104, -0.145, 0.505], [0.682, 1.028, 0.179], 0.07);
      for (const sign of [-1, 1]) {
        s.box(trim, [-0.104 + sign * 0.298, -0.146, 0.596], [0.04, 0.929, 0.043]);
        s.box(trim, [-0.104, -0.146 + sign * 0.454, 0.596], [0.627, 0.041, 0.043]);
      }
      s.gem(trim, [-0.104, -0.133, 0.614], [0.236, 0.39, 0.092]);
      s.gem(jewel, [-0.104, -0.133, 0.681], [0.146, 0.25, 0.067]);
    }
    return s.finish();
  }
  if (role === 'enemy_archer') {
    for (const sign of [-1, 1]) {
      s.tuft(0xd88437, [0, -0.237, 0.299], [0, sign * 0.381 - 0.237, 0.321], [0, sign * 0.668 - 0.237, -0.09], 0.063);
      s.rod(light, [0, -0.237, -0.216], [0, sign * 0.668 - 0.237, -0.09], 0.012);
    }
    s.rod(leather, [0, -0.237, -0.237], [0, -0.237, 0.643], 0.022);
    s.gem(silver, [0, -0.237, 0.687], [0.068, 0.068, 0.149]);
  } else if (role.endsWith('mage') || role === 'lancer') {
    s.rod(leather, [0.035, -0.659, 0.258], [-0.23, 0.695, 0.388], 0.036, 0.049);
    s.rod(trim, [-0.17, 0.411, 0.36], [-0.235, 0.704, 0.39], 0.051, 0.093);
    s.gem(trim, [0.035, -0.653, 0.258], [0.077, 0.083, 0.071]);
    if (role === 'lancer') {
      s.gem(gold, [-0.285, 0.998, 0.394], [0.148, 0.463, 0.077], 0.207);
      s.gem(light, [-0.285, 0.998, 0.443], [0.077, 0.406, 0.036], 0.207);
      s.tuft(0xc61625, [-0.216, 0.584, 0.39], [-0.366, 0.543, 0.078], [-0.449, 0.344, -0.096], 0.097);
    } else {
      s.arc(trim, [-0.282, 0.887, 0.398], 0.223, 0.036, 2.21, role === 'wind_mage' ? 5.55 : 4.55);
      if (role === 'fire_mage') {
        s.tuft(0xff4a08, [-0.28, 0.815, 0.393], [-0.396, 1.039, 0.392], [-0.205, 1.229, 0.39], 0.14);
        s.oval(0xffda3c, [-0.28, 0.862, 0.452], [0.103, 0.15, 0.102]);
      } else {
        s.gem(jewel, [-0.282, 0.897, 0.393], [0.128, 0.228, 0.133]);
        s.gem(0xf0ffff, [-0.282, 0.916, 0.465], [0.061, 0.149, 0.075]);
      }
    }
  } else {
    s.rod(leather, [0, -0.405, 0.135], [0, -0.103, 0.403], 0.046);
    s.rod(trim, [0, 0.034, 0.25], [0, -0.253, 0.542], 0.049);
    s.box(role === 'swordsman' ? jewel : silver, [0, 0.154, 0.68], [0.066, 0.167, 0.8], 0.017, [-0.774, 0, 0]);
    s.rod(silver, [0, 0.392, 0.921], [0, 0.541, 1.077], 0.091, 0, 4);
  }
  return s.finish();
}

export function sculptFigure(id: string) {
  if (!Object.prototype.hasOwnProperty.call(styles, id)) throw new Error('缺少角色造型：' + id);
  const role = id as Role;
  const boot = new Sculpt();
  boot.rod(ink, [0, 0, 0], [0, -0.243, 0], 0.109, 0.127);
  boot.rod(styles[role].trim, [0, -0.18, 0], [0, -0.14, 0], 0.133);
  boot.oval(leather, [0, -0.262, 0.047], [0.141, 0.107, 0.186]);
  const aura = new Sculpt();
  if (role === 'ice_mage' || role === 'swordsman') {
    for (const sign of [-1, 1]) {
      aura.gem(styles[role].jewel, [0.705 * sign, 0, 0], [0.078, role === 'ice_mage' ? 0.187 : 0.346, 0.063], sign * 0.258);
      if (role === 'swordsman') aura.box(gold, [0.753 * sign, -0.207, 0], [0.19, 0.038, 0.042]);
    }
  }
  return { head: head(role), torso: body(role), right: arm(role, -1), left: arm(role, 1), boot: boot.finish(),
    aura: role === 'ice_mage' || role === 'swordsman' ? aura.finish() : undefined };
}
export type Figure = ReturnType<typeof sculptFigure>;
