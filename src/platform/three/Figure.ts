import { Sculpt, type Point } from './Sculpt';
import { faces, sculptFace } from './Face';

const bronze = 0xc89854, gilt = 0xf4d999, pewter = 0xa2a9b1, silver = 0xd2dee4;
const steel = 0x58616b, iron = 0x373945, black = 0x13151d, boot = 0x2c2021, hide = 0x61382a;
const metals = new Set([bronze, gilt, pewter, silver, steel, iron]);
const styles = {
  fire_mage:     { hair: 0x31191a, lock: 0x602623, cloth: 0xad2122, lining: 0x50131c, trim: bronze, stone: 0xff6618 },
  wind_mage:     { hair: 0x0d3032, lock: 0x175e5b, cloth: 0x14756a, lining: 0x093138, trim: bronze, stone: 0x53f7c4 },
  ice_mage:      { hair: 0xb1c9e0, lock: 0xeaf5ff, cloth: 0x436ca9, lining: 0x1d335e, trim: silver, stone: 0x75e7ff },
  swordsman:     { hair: 0x19161a, lock: 0x39333c, cloth: 0xe4e1d5, lining: 0x283e57, trim: pewter, stone: 0x75cced },
  lancer:        { hair: 0x101f38, lock: 0x294672, cloth: 0x204796, lining: 0x122348, trim: silver, stone: 0x649aff },
  enemy_soldier: { hair: black, lock: boot, cloth: 0x72252a, lining: 0x221d23, trim: steel, stone: 0xc33223 },
  enemy_heavy:   { hair: boot, lock: hide, cloth: 0x691921, lining: 0x321722, trim: bronze, stone: 0xdb4816 },
  enemy_archer:  { hair: 0x503224, lock: 0x99643a, cloth: 0x384936, lining: 0x1d2b26, trim: bronze, stone: 0xab381f },
};
type Role = keyof typeof styles;
const sculpt = (role: Role) => new Sculpt(metals, styles[role].stone);
const armored = (role: Role) => role === 'lancer' || role === 'enemy_heavy' || role === 'enemy_soldier';
const plate = (role: Role) => role === 'lancer' ? pewter : role === 'enemy_heavy' ? iron : steel;
const sides = [-1, 1];

function hoodAndMask(s: Sculpt) {
  const { cloth, lining, trim, hair, lock } = styles.enemy_archer;
  // An open cowl, not a closed cap intersecting the face at the nose.
  const rows = [
    [-.226,.222,.22,.61], [-.15,.196,.218,.64], [-.062,.174,.208,.69], [.01,.165,.203,.68],
    [.058,.163,.196,.56], [.101,.157,.19,.29], [.126,.151,.185,0], [.178,.137,.16,0],
    [.22,.091,.11,0], [.246,.043,.065,0], [.251,0,0,0],
  ];
  const fold = (u: number, v: number, bias = 0): [number,number,number,number] => {
    const [y,w,d,cut] = rows[Math.round(v)];
    const a = cut + u * (2*Math.PI - 2*cut);
    const ripple = .009*Math.sin(9*a + .71*v) * (1 - v/10);
    return [(w+ripple+bias)*Math.sin(a), y, (d+ripple+bias)*Math.cos(a) - .026,
      .87 + 21*ripple];
  };
  s.surface(cloth,36,10,(u,v)=>fold(u,v*10));
  for (const side of sides) {
    const hem = (t: number) => side < 0 ? 1-t : t;
    s.surface(trim,1,6,(u,v)=>fold(hem(u*.006),v*6,.002));
    s.surface(0x948058,1,6,(u,v)=>fold(hem(.016+u*.0025),v*6,.002));
    s.tuft(hair,[side*.042,.091,.063],[side*.103,.067,.108],[side*.094,-.049,.086],.023);
  }
  s.tuft(hair,[.062,.14,.076],[.021,.074,.169],[-.016,.007,.139],.023);
  s.tuft(lock,[.047,.128,.076],[.059,.081,.16],[.008,.025,.14],.012);
  s.tuft(hair,[-.014,.142,.077],[-.025,.086,.156],[-.067,.042,.109],.017);
  s.surface(lining,32,15,(u,v)=>{
    const a = (2*u - 1)*1.76, c = Math.cos(a), pleat = Math.sin(18*v + 2*c + a);
    return [(.13+.02*(1-v))*Math.sin(a), -.203 + v*(.154+.024*c**12),
      (.152+.014*Math.sin(v*Math.PI)+.004*pleat)*c, .87 + .16*pleat];
  });
}

// Parting, then azimuth, tip height (mm) and lateral sweep from the crown to the temples.
const fringe = {
  wind_mage: { part: .46, tips: [[-.11,-8,.14],[.8,6,-.14],[-.84,2,.28],[.93,-29,.18],[-1.06,-11,-.18],[1.15,-58,.16],[-1.22,-66,-.39],[-1.5,29,-.27],[-.43,15,.13]],
    wisps: [[.43,-.3,1,.12],[.25,-.61,6,.15],[.47,.18,8,.11],[.7,.84,-46,.12],[-.6,-.85,-55,-.16],[.45,.31,19,.19],[-.13,-.74,-18,.18]] },
  fire_mage: { part: -.32, tips: [[-.03,-6,.3],[.81,17,.09],[-.46,28,-.23],[1.12,10,.23],[-1.1,-26,-.31],[1.14,-57,-.22],[-1.21,-63,-.02],[-.13,35,-.12]],
    wisps: [[-.28,-.14,-6,.17],[-.43,-.27,11,-.14],[.1,.73,-9,.09],[.47,.8,-59,.23],[-.6,-.82,-36,-.18],[.03,.11,12,.11],[-.31,-.68,-17,-.14]] },
  lancer:    { part: .6, tips: [[-.04,1,.14],[-.59,19,.11],[-1.13,14,-.21],[.87,11,-.16],[1.13,-37,.23],[-1.08,-53,.11],[-1.64,45,-.32]],
    wisps: [[.54,-.17,4,.065],[.15,-.62,21,.02],[.6,.2,14,.08],[-.52,-.79,-37,-.16],[.72,.85,-23,.12],[.31,-.31,13,.15],[-.08,-.79,-14,-.11]] },
  swordsman: { part: .08, tips: [[-.72,5,.11],[.53,21,.2],[-1.1,-8,-.27],[.93,-42,-.03],[-.93,-53,-.03],[1.02,-93,.18],[-1.2,-87,-.26]],
    wisps: [[.05,-.25,8,.14],[.21,.66,-3,.09],[-.08,-.8,-43,-.15],[.42,.74,-81,.21],[-.21,-.88,-99,-.31],[.04,-.4,12,.12],[.12,.79,-52,-.04]] },
  ice_mage:  { part: -.06, tips: [[-.97,-17,.16],[.94,-2,-.24],[-1.21,-43,-.23],[1.2,-53,.29],[-.99,-84,-.04],[1.13,-97,-.04],[-1.32,-80,-.32]],
    wisps: [[-.21,-.68,-6,.08],[.15,.84,-25,-.12],[-.37,-.76,-65,-.17],[.19,.73,-91,.3],[-.34,-.91,-109,-.26],[-.16,-.74,-47,-.19],[.04,.64,6,-.04]] },
};

function hairline(s: Sculpt, role: keyof typeof fringe) {
  const { hair, lock } = styles[role], { part, tips, wisps } = fringe[role];
  const long = role === 'ice_mage' || role === 'swordsman';
  // Recede into the temples at the roots instead of leaving a hard cap above the brow.
  s.surface(hair, 52, 9, (u, v) => {
    const a = (u - .5) * 3.6;
    const edge = (long ? .071 : .056) - .085 * Math.sin(a)**4 + .004 * Math.sin(11*a)
      - .014 * Math.exp(-((a - part) ** 2) * 29) + .0015 * Math.sin(31*a);
    const polar = Math.acos(edge / .174) * (1 - .95*v);
    const r = Math.sin(polar) * (1 - .13 * (1-v)**12);
    return [.124*r*Math.sin(a), .011+.174*Math.cos(polar), .156*r*Math.cos(a)-.012, .51+.4*v];
  });
  for (const [i, [tip, height, sweep]] of tips.entries()) {
    const side = Math.sign(tip), root = part + side * (.04 + .22*Math.floor(i/2));
    const end = Math.acos((height/1000 - .011) / .18);
    // Sweep around the skull so the ends stay outside the skin in profile.
    const curl = (u: number, v: number, wisp = 0): [number,number,number,number] => {
      const wave = Math.sin(v*Math.PI), along = .28 + (end - .28 + wisp*.085)*v;
      const cross = wisp ? wisp*(.84+.18*(u-.5)*(1-v)) : (u-.5)*2*Math.PI;
      const width = (.54 + .46*wave) * (1 - .99*v**1.86) ** 1.17;
      const axis = root + (tip-root)*v + sweep*wave;
      const a = axis - Math.sin(cross)*width*(long ? .47 : .42) - wisp*.08*v*v;
      const ridge = Math.cos(cross), strand = Math.cos(cross*5 + v*2.4);
      const lift = 1.01 - .18*(1-v)**6 + width*(.112 + .064*ridge + .01*strand + .023*Math.sin(i*7)) + (wisp ? .026*v : 0);
      const r = Math.sin(along)*lift;
      return [.13*r*Math.sin(a), .011+.18*lift*Math.cos(along), .163*r*Math.cos(a)-.011,
        .73 + .42*ridge + .28*strand - .22*v];
    };
    s.surface(i === 2 || i === 5 ? lock : hair, 12, 13, curl, true);
    for (const wisp of [-1, -.6, .66, 1]) s.surface(wisp > 0 ? hair : lock, 1, 12, (u,v) => curl(u,v,wisp));
  }
  // Fine, tapered pairs break up the edge between the fringe and the face.
  for (const [root, tip, height, arc] of wisps) {
    for (const offset of [0, 1]) s.surface(offset ? lock : hair, 2, 12, (u,v) => {
      const y = .129 + (height / 1000 - .129 + .014 * offset) * v;
      const wave = Math.sin(v * Math.PI);
      const width = (.043 - .031 * offset) * (1 - .98 * v ** 1.5);
      const a = root + (tip - root) * v + arc * (wave + offset * .36 * v) + width * (1 - 2 * u);
      const r = Math.sqrt(1 - ((y - .012) / .18) ** 2) * (1 + .055 * wave + width * Math.sin(Math.PI * u));
      return [.123 * r * Math.sin(a), y, .154 * r * Math.cos(a) - .008, .68 + .43 * wave - .21 * offset];
    });
  }
}

function head(role: Role) {
  const s = sculpt(role);
  const { hair, lock, trim, stone, cloth } = styles[role];
  const heavy = role === 'enemy_heavy', guard = role === 'enemy_soldier', hood = role === 'enemy_archer';
  const ice = role === 'ice_mage', long = ice || role === 'swordsman';
  s.useFaceAtlas = true;
  sculptFace(s, role);
  if (!heavy && !guard) s.hairColors = [hair, lock];
  if (heavy) {
    for (const side of sides) {
      s.oval(iron,[side*.112,-.108,-.058],[.039,.132,.109],side*.245);
      s.oval(trim,[side*.149,-.121,-.012],[.015,.033,.033]);
    }
  } else if (guard) {
    const ironwork = plate(role);
    s.loft(black,[[.006,.134,.167],[.04,.13,.158],[.11,.105,.12]]);
    s.loft(ironwork, [[.011,.148,.184],[.026,.15,.184],[.093,.139,.158],[.145,.105,.127],[.184,.054,.063],[.204,.008,.012]], 24);
    s.loft(trim, [[.011,.15,.186],[.023,.152,.187]],24);
    s.gem(steel,[0,.052,.18],[.026,.124,.021]);
    s.rod(pewter,[0,-.07,.181],[0,.046,.203],.002,.005,5);
    s.tuft(trim,[0,.018,.184],[0,.197,.178],[0,.205,-.048],.013);
    for (const sign of sides) {
      s.surface(ironwork, 8, 3, (u,v) => [sign*.117*u, -.071+.058*u+v*(.032-.017*u), .18-.066*u*u+.005*Math.sin(v*Math.PI)]);
      s.surface(pewter, 8, 1, (u,v) => [sign*.117*u, -.039+.041*u-.002*v, .181-.066*u*u]);
      for (let i=1; i<=3; i++) {
        const a = i*.28;
        s.oval(pewter,[sign*.15*Math.sin(a),.017,.187*Math.cos(a)],[.004,.004,.004],0,8);
      }
      s.rod(pewter,[sign*.117,-.013,.114],[0,-.071,.18],.003,.004);
      s.rod(steel,[sign*.114,-.013,.106],[sign*.078,-.147,.081],.044,.01,5);
      s.oval(ironwork,[sign*.134,-.038,-.044],[.03,.133,.094],sign*.11);
      s.oval(trim,[sign*.163,-.005,-.039],[.013,.027,.028]);
    }
    for (let i=-3;i<=3;i++) {
      s.tuft(i%3 ? cloth : 0xa92c21,[0,.176,-.035],[i*.028,.311,-.15],[i*.022,.03+i*.042,-.41],.027);
    }
  } else if (hood) {
    hoodAndMask(s);
  } else {
    s.oval(hair,[0,.061,-.047],[.126,.125,.147],0,24);
    hairline(s, role);
    for (const sign of sides) {
      for (let i=2;i<11;i++) {
        const a = i*.32, k = Math.sin(a), z = Math.cos(a);
        const length = long ? .38+.084*Math.sin(i*4) : .094+.032*Math.sin(i*4);
        s.tuft(i%4===2 ? lock : hair, [sign*.033,.136,-.022], [sign*k*.18,.116,z*.152-.023],
          [sign*k*(long?.166:.156), -.036-length*(1-z*.9), z*.139-(long?.183:.112)], .031);
      }
      s.tuft(hair,[sign*.075,.117,.004],[sign*.12,.025,.068],[sign*.096,-.048,.061],.014);
      if (!long) for (let i=0;i<5;i++) {
        const x = sign*(.024+i*.024);
        const sweep = role === 'wind_mage' ? -.066 : role === 'lancer' ? -.047 : .032;
        s.tuft(i%2 ? hair : lock, [0,.125,.03-i*.027], [x,.235-i*.017,.032-i*.029],
          [sweep+sign*(.096+i*.024),.145-i*.027,-.119-i*.026],.026);
      }
      if (long) {
        s.tuft(hair,[sign*.115,.061,.038],[sign*.096,-.164,.055],[sign*.151,-.377,.109],.011);
        s.tuft(lock,[sign*.104,.048,.054],[sign*.084,-.1,.081],[sign*.12,-.197,.104],.003);
        s.tuft(hair,[sign*.114,.055,.024],[sign*.143,-.155,.045],[sign*.115,-.228,.069],.006);
        if (ice) {
          s.rod(silver,[sign*.112,-.055,.008],[sign*.127,-.127,.027],.002);
          s.gem(silver,[sign*.127,-.127,.027],[.009,.026,.009]);
          s.gem(stone,[sign*.128,-.127,.032],[.006,.02,.006]);
        }
      }
    }
    if (long) {
      s.oval(hair,[0,.141,-.105],[.089,.094,.097]);
      s.rod(trim,[0,.129,-.134],[0,.15,-.134],.095,.094,16);
      s.rod(gilt,[-.161,.111,-.096],[.165,.187,-.103],.008,.004);
      for (let i=-2;i<=2;i++) s.tuft(i%2 ? lock : hair,[0,.178,-.133],[i*.068,.139,-.398],[.12+i*.054,-.649+.06*i,-.32],.048);
    }
    if (ice) {
      for (const sign of sides) for (let i=0;i<5;i++) {
        const point = (t: number): Point => [sign*t*.019, .063+.018*t, .138-.0037*t*t];
        s.rod(silver, point(i), point(i+1), .003);
        if (i % 2) s.gem(silver, point(i), [.007,.016,.005], -sign*.42);
      }
      s.gem(silver,[0,.054,.132],[.012,.027,.009]);
      s.gem(stone,[0,.052,.138],[.007,.02,.005]);
    }
  }
  return s.finish();
}

function mantle(role: Role) {
  const s = sculpt(role), { cloth, lining, trim } = styles[role];
  const full = role === 'enemy_heavy' || role === 'fire_mage';
  const length = role === 'enemy_archer' ? 1.13 : role === 'enemy_soldier' ? 1.27 : 1.61;
  // A flared, pleated back with a scalloped hem and piping that follows the same folds.
  const drape = (u: number, v: number): [number,number,number,number] => {
    const x = 2*u-1, t = 1-v, wave = Math.cos(18*u + t*1.7) + .65*Math.sin(35*u - t*1.6);
    return [x*(.24 + t*(full?.29:.19)) + .103*t*t, -t*(length-.145*x*x+.045*wave),
      -.111 - .462*t - t*t*.095 + .096*x*x + wave*(.021+.036*t), .83-.21*wave];
  };
  const panel = (color: number, u: number, w: number, v: number, h: number, n: number, m: number, bias: number) => {
    s.surface(color,n,m,(a,b)=>{
      const [x,y,z,occlusion]=drape(u+a*w,v+b*h);
      return [x,y,z-bias,occlusion];
    });
  };
  const outer = role === 'ice_mage' ? 0x99b8e0 : role === 'swordsman' ? lining : cloth;
  s.project = (x,y) => [161+x*249, 186+Math.abs(y)*65, role==='ice_mage'?.13:.21];
  panel(outer,0,1,0,1,36,16,0);
  s.project = undefined;
  panel(lining,0,1,0,.077,36,2,.003);
  for (const v of [.019,.065]) panel(trim,0,1,v,.007,36,1,.006);
  for (const u of [.028,.964]) panel(trim,u,.008,0,1,1,16,.007);
  for (const sign of sides) {
    const hem = sign > 0 ? 1 : 0;
    s.surface(lining,6,16,(u,v)=> {
      const [x,y,z] = drape(hem,v);
      return [x-.125*u*sign, y+.11*u*(1-v), z+u*(.116+.08*Math.sin(v*6)), 1-u*.61];
    });
    // Embroidered chevrons converge at the spine of the mantle.
    for (const top of [.69,.74]) s.surface(trim,18,1,(u,v)=>{
      const [x,y,z] = drape(.5+.482*u*sign, top+u*.18+.008*v);
      return [x,y,z-.014];
    });
  }
  return s.finish();
}

function body(role: Role) {
  const s=sculpt(role), { cloth, lining, trim, stone }=styles[role];
  const armor=armored(role), heavy=role==='enemy_heavy', ice=role==='ice_mage';
  const chest = heavy ? .336 : ice ? .215 : .255;
  s.useFaceAtlas = true;
  const neck = heavy ? .083 : ice ? .046 : role === 'swordsman' ? .05 : role === 'wind_mage' ? .053 : .059;
  s.surface(faces[role].skin, 24, 9, (u,v) => {
    const angle = 2*Math.PI*u, tendon = Math.exp(-((Math.abs(Math.sin(angle))-.14-v)**2)*36);
    const w = neck + .041*(1-v)**3 + .005*v**3 + .002*tendon;
    const underJaw = Math.exp(-((v-.71)**2)*23);
    const shade = .74 + .14*tendon - (.43 + .12*Math.cos(angle))*underJaw - .12*(1-v);
    return [w*Math.sin(angle), 1.75+.29*v, (w+.008)*Math.cos(angle)-.014+.032*v**2, shade];
  }, true);
  s.useFaceAtlas = false;
  s.project = (x,y,z) => [155+x*412, 192+(1.85-y)*194, z>.01 ? .78 : .35];
  s.loft(armor ? plate(role) : cloth,[[1.16,.174,.123],[1.26,ice?.146:.179,.125],[1.43,chest*.85,.149],
    [1.61,chest,.174,.018],[1.715,chest+.015,.171,.008],[1.79,chest+.01,.124],[1.848,.123,.112]], 32,armor?0:.033);
  if (armor) {
    for (let i=0;i<3;i++) {
      const y=1.276+i*.089, w=.204+i*.017;
      s.loft(plate(role),[[y,w,.159],[y+.02,w+.012,.166],[y+.113,w+.001,.158]]);
      s.loft(trim,[[y+.014,w+.014,.168],[y+.024,w+.015,.168]]);
    }
    s.gem(plate(role),[0,1.645,.165],[.219,.197,.069]);
    s.project = undefined;
    s.rod(trim,[0,1.48,.191],[0,1.746,.205],.006,.014);
  }
  s.project = undefined;
  for (const side of sides) {
    const start: Point=[side*chest*.8,1.788,.105];
    const edge = role === 'swordsman' ? -side*.151 : 0;
    s.rod(armor ? trim : lining,start,[edge,1.49,.213],.042,.019,6);
    s.rod(trim,[start[0],1.778,.152],[edge,1.49,.236],.007,.004);
    s.gem(trim,[side*.212,1.764,.147],[.045,.064,.021],side*.26);
    s.gem(stone,[side*.212,1.765,.164],[.022,.033,.014],side*.26);
    for (let i=0;i<7;i++) {
      const t=i/7;
      s.oval(trim,[side*.21*(1-t),1.76-.128*t*(2-t),.147+.076*t],[.013,.011,.01],0,7);
    }
  }
  if (!ice && role!=='swordsman') {
    s.project = (x,y) => [154+x*451, 200+(1.96-y)*386,.61];
    s.loft(lining,[[1.75,.249,.175],[1.818,.224,.179],[1.878,.151,.144],[1.918,.161,.147,-.032]],32,.047);
    s.project = undefined;
    const cowl = role === 'fire_mage' || heavy;
    for (const [color,h,width] of [[lining,0,1],[trim,.953,.052]] as const) {
      s.surface(color,32,6,(u,v)=>{
        const t = h+v*width, a = (u-.5)*4.96, k = Math.cos(a), fold = Math.sin(a*5)*.014;
        const w = .184 + t*(cowl?.093:.044) + fold;
        return [Math.sin(a)*w,1.78+t*(cowl?.266:.171)+.052*k-.045*u,-k*w*.876-.04, .83+fold*13];
      });
    }
    if (role === 'wind_mage' || role === 'enemy_soldier') {
      for (let i=0;i<3;i++) s.tuft(cloth, [.205,1.92-i*.05,.071], [.021,1.867-i*.053,.27],[-.22,1.799-i*.041,.087],.057);
    }
  } else {
    s.loft(trim,[[1.85,.114,.115],[1.88,.112,.111]]);
    s.gem(stone,[0,1.821,.13],[.028,.073,.016]);
    if (ice) for (const side of sides) for (let i=0;i<4;i++) {
      s.gem(i%2 ? 0xbddef4 : silver,[side*(.176+i*.045),1.766+i*.019,.064],[.044,.181-i*.017,.071],-side*(.52+i*.15));
    }
  }
  const brooch = role === 'swordsman' ? .134 : 0;
  s.gem(trim,[brooch,1.637,.235],[.044,.067,.022]);
  s.gem(stone,[brooch,1.637,.251],[.022,.04,.017]);
  if (role==='enemy_archer') {
    s.rod(hide,[.026,1.242,-.216],[.32,1.862,-.206],.092,.105);
    for (let i=0;i<5;i++) {
      const x=.354+i*.037, y=1.978+i%3*.046;
      s.rod(boot,[.261+i*.027,1.814,-.2],[x,y,-.19],.009);
      s.gem(0xbaa789,[x,y,-.19],[.022,.076,.018],-.44);
    }
  }
  return s.finish();
}

function coat(role: Role) {
  const s=sculpt(role), { cloth, lining, trim }=styles[role];
  const robe=role.endsWith('mage') || role==='swordsman';
  const hem=role==='ice_mage' ? .103 : role==='wind_mage' ? .321 : robe ? .16 : .736;
  const fabric = role==='ice_mage' || role==='swordsman' ? cloth : lining;
  const width = robe ? .423 : .325, depth = robe ? .377 : .259;
  s.loft(fabric,[[hem,width,depth,-.041],[hem+.054,width-.01,depth-.003,-.039],[.84,.29,.246,-.012],[1.08,.238,.18],[1.26,.176,.14]],40,.058);
  s.loft(trim,[[hem+.022,width+.007,depth+.008,-.04],[hem+.035,width+.004,depth+.006,-.04]],40,.055);
  for (const side of sides) {
    if (robe) s.project = (x,y) => [145+x*262,309-y*57,.29];
    s.surface(cloth,12,16,(u,v)=>{
      const t=1-v, a=u*1.55, width=.192+t*(robe?.266:.128), fold=.021*Math.cos(17*u+v);
      return [side*(.011+t*.051+width*Math.sin(a)),1.195-t*(1.124-hem-.185*u+.034*Math.cos(u*7)),
        (.19+t*(robe?.217:.113))*Math.cos(a)-.05*t+fold, .88+fold*10];
    });
    s.project = undefined;
    s.rod(trim,[side*.013,1.191,.209],[side*.062,hem+.041,robe?.379:.274],.008,.005);
    if (robe) for (let j=0;j<4;j++) {
      const t = j/4;
      s.gem(trim,[side*(.109+.015*t),hem+.147+t*.68,.35-t*.109],[.016,.046,.008],side*.31);
    }
    if (armored(role)) for (let i=0;i<4;i++) {
      s.box(plate(role),[side*(.178+i*.027),1.133-i*.103,.068],[.13,.127,.316],.019,[-.04,side*.28,side*.234]);
      s.oval(trim,[side*(.214+i*.027),1.098-i*.103,.211],[.016,.016,.01],0,8);
    }
  }
  s.loft(boot,[[1.157,.222,.19],[1.222,.206,.183],[1.278,.205,.157]],24);
  for (const y of [1.16,1.254]) s.loft(trim,[[y,.223,.192],[y+.013,.222,.19]],24);
  s.box(trim,[0,1.21,.196],[.138,.103,.037],.014);
  s.box(hide,[0,1.21,.218],[.105,.068,.014]);
  s.gem(gilt,[0,1.21,.232],[.039,.038,.014]);
  if (role !== 'ice_mage') {
    s.box(hide,[.202,1.132,.118],[.114,.139,.1],.025,[0,.55,0]);
    s.box(boot,[.211,1.159,.144],[.123,.06,.077],.015,[0,.55,0]);
    s.oval(bronze,[.232,1.139,.179],[.013,.013,.009],0,8);
  }
  return s.finish();
}

function sleeve(role: Role) {
  const s=sculpt(role), { cloth, trim, lining }=styles[role];
  const heavy=role==='enemy_heavy';
  s.loft(lining,[[-.406,.074,.074],[-.368,.086,.082],[-.18,.107,.1],[-.08,.114,.103],[.021,.093,.091]],24,.055);
  if (role === 'ice_mage' || role === 'swordsman') {
    s.loft(role === 'ice_mage' ? 0x91adcf : cloth,[[-.34,.135,.129],[-.27,.122,.134],[-.06,.106,.126],[.074,.095,.112],[.097,.036,.052]],32,.061);
    s.loft(trim,[[-.332,.141,.141],[-.314,.137,.142]],24,.048);
    return s.finish();
  }
  for (let i=0;i<(armored(role)?3:2);i++) {
    const y=-.228+i*.087, r=(heavy?.135:.1)+i*.017;
    s.project = (x,y,z) => [55+202*x+88*z,222-y*277,.59];
    s.loft(armored(role)?plate(role):cloth,[[y,r,r*1.27],[y+.026,r+.005,r*1.31],[y+.115,r*.87,r],[y+.178,.041,.053]],20);
    s.project = undefined;
    s.loft(trim,[[y,r+.003,r*1.29],[y+.014,r+.007,r*1.327]],20);
    for (const side of sides) s.oval(trim,[side*r,y+.048,.023],[.012,.012,.013],0,7);
  }
  return s.finish();
}

// Local contact point is shared by the wrist, the held prop and the spell emitter.
export const palm: Point = [0,-.172,.31];
function forearm(role: Role, side: number) {
  const s=sculpt(role),{trim,cloth,stone}=styles[role];
  const armor=armored(role);
  s.oval(cloth,[0,0,0],[.082,.082,.09]);
  s.rod(armor?plate(role):hide,[0,0,0],[0,-.149,.263],.089,.058,14);
  for (const t of [.12,.26,.76]) s.rod(trim,[0,-.15*t,.263*t],[0,-.15*t-.012,.263*t+.022],.093-t*.032);
  const glove = armor ? iron : role==='ice_mage' ? 0xcbd6e0 : boot;
  const open = side > 0 && role.endsWith('mage');
  s.oval(glove,palm,[open?.034:.055,.067,.066],0,12);
  for (let i=0;i<4;i++) {
    if (open) {
      const y=-.21+i*.024, spread=(i-1.5)*.018, end=.413+Math.sin(i)*.021;
      s.rod(glove,[0,y,.346],[0,y+spread,end],.015,.012,7);
      s.rod(glove,[0,y+spread,end],[-.028,y+1.4*spread,end+.029],.012,.009,7);
    } else s.oval(glove,[0,-.21+i*.024,.359],[.048,.014,.023],-.18,8);
  }
  s.oval(glove,[-side*.038,-.143,.337],[.025,.047,.027],.31*side);
  if (side>0 && role==='enemy_heavy') {
    const face = (color: number,w: number,h: number,d: number) => s.surface(color,12,10,(u,v)=>{
      const x=u*2-1;
      return [x*w, -.165+h*(v-.5+(.28-.37*v)*Math.abs(x)), d-.92*(x*w)**2];
    });
    face(bronze,.376,1.39,.528); face(iron,.341,1.278,.539);
    s.gem(steel,[0,-.099,.547],[.264,.506,.064]);
    s.gem(bronze,[0,-.099,.58],[.164,.34,.071]);
    s.gem(iron,[0,-.099,.61],[.108,.274,.084]);
    for (const sign of sides) {
      for(let i=0;i<5;i++) s.oval(gilt,[sign*.344,-.43+.173*i,.426],[.014,.014,.012],0,8);
      for (let i=0;i<3;i++) s.rod(bronze,[0,-.21+i*.124,.584],[sign*(.215+i*.038),.081+i*.115,.535-i*.015],.018,.009,5);
    }
  } else if(side<0) {
    if(role.endsWith('mage') || role==='lancer') {
      s.rod(boot,[.092,-1.241,.117],[-.067,.656,.46],.024,.032);
      for(const y of [-1.193,-.406,.38,.461,.575]) {
        const x=-(y+.17)*.084,z=.31+(y+.17)*.18;
        s.rod(trim,[x,y,z],[x-.003,y+.04,z+.007],.036,.039);
      }
      s.gem(trim,[-.066,.649,.458],[.069,.103,.057]);
      if(role==='lancer') {
        s.gem(silver,[-.091,.832,.501],[.069,.228,.038],.093);
        s.tuft(0x9d2024,[-.064,.58,.44],[-.172,.449,.213],[-.185,.19,.081],.048);
      } else {
        s.gem(stone,[-.081,.808,.494],[.071,.142,.06]);
        for(const sign of sides) s.tuft(trim,[-.062,.611,.449],[sign*.221-.077,.735,.486],[-.079+sign*.074,.966,.526],.033);
        if(role==='wind_mage') s.arc(gilt,[-.081,.805,.492],.146,.009,1.92,5.26);
        if(role==='fire_mage') s.tuft(0xffbf43,[-.08,.757,.542],[-.139,.876,.532],[-.06,.974,.532],.029);
      }
    } else if (role==='enemy_archer') {
      for (const sign of sides) {
        const end: Point=[0,-.172+sign*.834,-.015];
        s.tuft(hide,palm,[0,sign*.391-.172,.459],end,.036);
        s.rod(0xb1a086,[0,-.172,-.091],end,.004,.004,5);
        s.rod(trim,[0,-.172+sign*.069,.323],[0,-.172+sign*.115,.334],.04);
      }
    } else {
      const heavy=role==='enemy_heavy';
      s.rod(boot,[0,-.354,.144],[0,-.054,.416],.026);
      s.rod(trim,[0,.078,.269],[0,-.205,.553],.025,.024);
      s.gem(trim,[0,-.346,.144],[.047,.047,.047]);
      const w=heavy?.114:.06, tip=role==='swordsman'?1.19:.964;
      s.loft(silver,[[-.069,.018,w,.42],[.003,.023,w,.487],[tip*.72,.015,w*.72,.468+tip*.72],[tip*.84,.003,.004,.468+tip*.84]],4);
      s.rod(steel,[.016,-.024,.461],[.012,tip*.671,.468+tip*.671],.008,.003,5);
    }
  }
  return s.finish();
}

export function sculptFigure(id: string) {
  if (!Object.prototype.hasOwnProperty.call(styles,id)) throw new Error('缺少角色造型：'+id);
  const role=id as Role, thigh=sculpt(role), shin=sculpt(role), { trim, lining }=styles[role];
  thigh.loft(lining,[[-.549,.076,.083,.027],[-.439,.091,.101,.02],[-.203,.118,.127],[.055,.122,.13]]);
  shin.loft(boot,[[-.481,.075,.099],[-.343,.072,.084],[-.19,.096,.104,-.014],[.023,.091,.093]]);
  shin.loft(armored(role)?plate(role):hide,[[-.395,.081,.095],[-.134,.106,.106],[.018,.098,.112]]);
  for(const y of [-.344,-.106]) shin.loft(trim,[[y,.106,.109],[y+.017,.105,.109]]);
  shin.oval(armored(role)?plate(role):boot,[0,0,.065],[.092,.106,.059]);
  shin.oval(boot,[0,-.459,.069],[.094,.069,.185]);
  shin.box(black,[0,-.502,.063],[.179,.043,.331],.021);
  const headMesh = head(role);
  headMesh.name = role;
  return { head:headMesh, torso:body(role), coat:coat(role), cape:mantle(role),
    sleeve:sleeve(role), right:forearm(role,-1), left:forearm(role,1), thigh:thigh.finish(), boot:shin.finish() };
}
export type Figure = ReturnType<typeof sculptFigure>;
