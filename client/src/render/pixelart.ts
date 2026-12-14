import Phaser from 'phaser';
import type { PickupType, TurretType, ZombieTier } from '../../../shared/src/index';

export interface TierPalette {
  skin: string;
  skinLight: string;
  skinDark: string;
  cloth: string;
  clothDark: string;
  wound: string;
  woundLight: string;
  blood: string;
  eye: string;
  glow: string;
}

export const ZOMBIE_PALETTES: Record<ZombieTier, TierPalette> = {
  normal: {
    skin: '#5f8a48',
    skinLight: '#7fae5f',
    skinDark: '#3c5c2c',
    cloth: '#3f3a31',
    clothDark: '#26231d',
    wound: '#cf5a9a',
    woundLight: '#f08cc0',
    blood: '#a7192c',
    eye: '#ffe36b',
    glow: '#ff9b3a',
  },
  fast: {
    skin: '#a8703f',
    skinLight: '#c9945e',
    skinDark: '#6d4423',
    cloth: '#4a2e20',
    clothDark: '#2c1a11',
    wound: '#e0669f',
    woundLight: '#ff9dca',
    blood: '#b51e2b',
    eye: '#ffd34a',
    glow: '#ff7a2a',
  },
  baby: {
    skin: '#b8578b',
    skinLight: '#d97bab',
    skinDark: '#7c3559',
    cloth: '#5a2940',
    clothDark: '#351726',
    wound: '#ff8fc4',
    woundLight: '#ffc2df',
    blood: '#c41f36',
    eye: '#ffe98a',
    glow: '#ff5aa8',
  },
  mutated: {
    skin: '#8d3a34',
    skinLight: '#b3584c',
    skinDark: '#5b211d',
    cloth: '#332725',
    clothDark: '#1c1413',
    wound: '#e75d9b',
    woundLight: '#ff9ac5',
    blood: '#e01f2e',
    eye: '#ff4a2e',
    glow: '#ff2a1a',
  },
  radioactive: {
    skin: '#8fbf45',
    skinLight: '#b6e36a',
    skinDark: '#5c7f2b',
    cloth: '#3b4022',
    clothDark: '#232712',
    wound: '#e36bb5',
    woundLight: '#ff9ed2',
    blood: '#c42432',
    eye: '#eaff8a',
    glow: '#b7ff3a',
  },
};

const PLAYER_COLORS = [
  { coat: '#c3382f', coatLight: '#f05a4a', coatDark: '#741b17', skin: '#e2b48d', skinDark: '#a7785a' },
  { coat: '#c07a25', coatLight: '#f0a94a', coatDark: '#764611', skin: '#d9a87f', skinDark: '#9e7050' },
  { coat: '#3f8a4c', coatLight: '#67c377', coatDark: '#20522c', skin: '#c89468', skinDark: '#8f6642' },
  { coat: '#33658f', coatLight: '#5c9bd1', coatDark: '#1a3a58', skin: '#e0b089', skinDark: '#a17956' },
  { coat: '#9a4079', coatLight: '#cf6aa9', coatDark: '#5a2047', skin: '#c98f6c', skinDark: '#906146' },
  { coat: '#a8953a', coatLight: '#dbca61', coatDark: '#5f531b', skin: '#d7ac84', skinDark: '#9b7654' },
];

type Ctx = CanvasRenderingContext2D;

function r(ctx: Ctx, x: number, y: number, w: number, h: number, c: string): void {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function px(ctx: Ctx, x: number, y: number, c: string): void {
  r(ctx, x, y, 1, 1, c);
}

function ellipse(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, c: string): void {
  ctx.fillStyle = c;
  const rx2 = Math.max(0.5, rx);
  const ry2 = Math.max(0.5, ry);
  const x0 = Math.floor(cx - rx2);
  const x1 = Math.ceil(cx + rx2);
  const y0 = Math.floor(cy - ry2);
  const y1 = Math.ceil(cy + ry2);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const nx = (x + 0.5 - cx) / rx2;
      const ny = (y + 0.5 - cy) / ry2;
      if (nx * nx + ny * ny <= 1.02) ctx.fillRect(x, y, 1, 1);
    }
  }
}

function thickLine(
  ctx: Ctx,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  c: string,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
  const half = Math.floor(width / 2);
  ctx.fillStyle = c;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.round(x0 + dx * t) - half;
    const y = Math.round(y0 + dy * t) - half;
    ctx.fillRect(x, y, width, width);
  }
}

function circle(ctx: Ctx, cx: number, cy: number, radius: number, c: string): void {
  ellipse(ctx, cx, cy, radius, radius, c);
}

// ---------------------------------------------------------------- zombies

function drawZombie(ctx: Ctx, pal: TierPalette, frame: number): void {
  const bob = [0, 1, 0, -1][frame % 4];
  const legSwing = [-2, 0, 2, 0][frame % 4];
  const armBob = [0, 1, 0, -1][frame % 4];
  const hipY = 27 + bob;
  const bodyY = 22 + bob;

  // ---- legs
  for (const side of [-1, 1]) {
    const swing = side === -1 ? legSwing : -legSwing;
    const hx = 15 + side * 3;
    const hxx = hx + swing;
    // outline then trousers then ragged hem
    thickLine(ctx, hx + 1, hipY - 1, hxx + 1, 37, 4, pal.skinDark);
    thickLine(ctx, hx, hipY, hxx, 36, 3, pal.cloth);
    px(ctx, hxx, 36, pal.clothDark);
    // bare foot with toes
    r(ctx, hxx - 1, 37, 4, 2, pal.skin);
    px(ctx, hxx + 3, 37, pal.skinDark);
    px(ctx, hxx + 3, 38, pal.skinDark);
  }

  // ---- torso silhouette
  ellipse(ctx, 15, bodyY, 9, 10, pal.skinDark);
  ellipse(ctx, 14, 15 + bob, 7, 6, pal.skinDark); // hunch
  ellipse(ctx, 15, bodyY, 8, 9, pal.skin);
  ellipse(ctx, 14, 15 + bob, 6, 5, pal.skin);

  // shading left side / highlight
  ellipse(ctx, 10, bodyY + 2, 3, 6, pal.skinDark);
  ellipse(ctx, 12, 14 + bob, 3, 2, pal.skinLight);
  ellipse(ctx, 13, 19 + bob, 4, 4, pal.skinLight);

  // torn vest
  ellipse(ctx, 15, bodyY + 3, 6, 5, pal.clothDark);
  ellipse(ctx, 15, bodyY + 2, 5, 4, pal.cloth);
  // ragged hem pixels
  for (let i = 0; i < 5; i++) {
    px(ctx, 10 + i * 2, 28 + bob + (i % 2), pal.clothDark);
    px(ctx, 11 + i * 2, 29 + bob, pal.clothDark);
  }
  // exposed stomach wound
  ellipse(ctx, 16, 26 + bob, 3, 2, pal.wound);
  px(ctx, 16, 26 + bob, pal.woundLight);
  r(ctx, 15, 29 + bob, 1, 3, pal.blood);

  // chest wounds
  ellipse(ctx, 11, 19 + bob, 2, 3, pal.wound);
  px(ctx, 11, 18 + bob, pal.woundLight);
  r(ctx, 10, 22 + bob, 1, 2, pal.blood);
  px(ctx, 17, 20 + bob, pal.blood);

  // ---- arms outstretched
  const armY = 18 + armBob;
  // upper arm / forearm
  thickLine(ctx, 20, armY, 29, armY - 2, 5, pal.skinDark);
  thickLine(ctx, 29, armY - 2, 37, armY - 5, 4, pal.skinDark);
  thickLine(ctx, 20, armY, 29, armY - 2, 3, pal.skin);
  thickLine(ctx, 29, armY - 2, 37, armY - 5, 2, pal.skin);
  // second arm
  const arm2Y = 23 + armBob;
  thickLine(ctx, 20, arm2Y, 29, arm2Y + 2, 5, pal.skinDark);
  thickLine(ctx, 29, arm2Y + 2, 37, arm2Y + 4, 4, pal.skinDark);
  thickLine(ctx, 20, arm2Y, 29, arm2Y + 2, 3, pal.skin);
  thickLine(ctx, 29, arm2Y + 2, 37, arm2Y + 4, 2, pal.skin);

  // clawed hands (fingers splayed)
  for (const end of [
    { x: 37, y: armY - 5 },
    { x: 37, y: arm2Y + 4 },
  ]) {
    r(ctx, end.x, end.y - 1, 3, 4, pal.skin);
    px(ctx, end.x + 3, end.y - 1, pal.skinDark);
    px(ctx, end.x + 3, end.y + 1, pal.skinDark);
    px(ctx, end.x + 3, end.y + 3, pal.skinDark);
    px(ctx, end.x + 1, end.y - 2, pal.skinLight);
  }

  // arm wounds + blood
  ellipse(ctx, 27, armY - 1, 2, 2, pal.wound);
  px(ctx, 27, armY - 1, pal.woundLight);
  px(ctx, 33, armY - 4, pal.blood);
  px(ctx, 31, armY, pal.blood);
  ellipse(ctx, 28, arm2Y + 2, 2, 1, pal.wound);
  px(ctx, 34, arm2Y + 4, pal.blood);

  // ---- head
  const headY = 17 + bob;
  circle(ctx, 24, headY, 7, pal.skinDark);
  circle(ctx, 24, headY, 6, pal.skin);
  // jaw / chin protruding east
  ellipse(ctx, 28, headY + 3, 3, 2, pal.skinDark);
  ellipse(ctx, 27, headY + 3, 3, 2, pal.skin);
  // neck
  r(ctx, 19, headY + 4, 4, 4, pal.skinDark);
  r(ctx, 19, headY + 4, 3, 3, pal.skin);

  // head shading / bald crown highlight
  ellipse(ctx, 21, headY - 2, 3, 3, pal.skinLight);
  px(ctx, 22, headY - 4, pal.skinLight);
  // patchy hair
  px(ctx, 19, headY - 4, pal.clothDark);
  px(ctx, 20, headY - 5, pal.clothDark);
  px(ctx, 21, headY - 5, '#20160f');
  px(ctx, 18, headY - 2, pal.clothDark);
  px(ctx, 24, headY - 5, pal.clothDark);

  // eyes: sunken sockets + glowing iris
  r(ctx, 24, headY - 2, 4, 3, '#1c1210');
  r(ctx, 27, headY - 1, 2, 2, pal.eye);
  px(ctx, 28, headY - 1, '#fff6c0');
  px(ctx, 23, headY - 2, pal.glow);
  px(ctx, 24, headY - 2, pal.eye);
  px(ctx, 25, headY - 1, pal.glow);

  // nose + snarling mouth with teeth
  px(ctx, 29, headY + 1, pal.skinDark);
  r(ctx, 26, headY + 3, 5, 2, '#24100e');
  px(ctx, 27, headY + 3, '#e6d8b0');
  px(ctx, 30, headY + 3, '#e6d8b0');
  px(ctx, 29, headY + 4, '#cfc09a');
  // blood from mouth
  px(ctx, 28, headY + 5, pal.blood);
  px(ctx, 27, headY + 6, pal.blood);

  // head wound
  ellipse(ctx, 22, headY + 2, 2, 1, pal.wound);
  px(ctx, 22, headY + 2, pal.woundLight);

  // scattered blood spots
  const spots = [
    [12, 24],
    [18, 28],
    [9, 21],
    [20, 12],
    [14, 31],
  ];
  for (let i = 0; i < spots.length; i++) {
    const [x, y] = spots[i];
    px(ctx, x + (frame % 2), y + bob, i % 2 === 0 ? pal.blood : pal.skinDark);
  }
}

// ---------------------------------------------------------------- players

function drawPlayer(ctx: Ctx, idx: number, frame: number): void {
  const pal = PLAYER_COLORS[idx % PLAYER_COLORS.length];
  const bob = [0, 1, 0, 1][frame % 4];
  const legSwing = [-2, 0, 2, 0][frame % 4];
  const bodyY = 20 + bob;

  // legs
  for (const side of [-1, 1]) {
    const swing = side === -1 ? legSwing : -legSwing;
    const hx = 15 + side * 3;
    const hxx = hx + swing;
    thickLine(ctx, hx + 1, 26, hxx + 1, 33, 4, '#1b1d21');
    thickLine(ctx, hx, 26, hxx, 33, 3, '#34383e');
    r(ctx, hxx - 1, 33, 4, 2, '#141518');
    px(ctx, hxx + 3, 33, '#0c0d0f');
  }

  // backpack
  ellipse(ctx, 11, bodyY, 4, 6, '#2a2d31');
  ellipse(ctx, 11, bodyY, 3, 5, '#3d4147');
  r(ctx, 9, bodyY - 2, 2, 4, '#22252a');

  // torso
  ellipse(ctx, 15, bodyY, 8, 9, '#1b1d21');
  ellipse(ctx, 15, bodyY, 7, 8, pal.coatDark);
  ellipse(ctx, 15, bodyY, 6, 7, pal.coat);
  // harness + highlights
  r(ctx, 12, bodyY - 2, 6, 3, pal.coatDark);
  px(ctx, 13, bodyY - 3, pal.coatLight);
  px(ctx, 14, bodyY - 3, pal.coatLight);
  r(ctx, 17, bodyY + 1, 1, 5, pal.coatDark);
  r(ctx, 11, bodyY + 2, 1, 4, pal.coatDark);
  // shoulder pads
  ellipse(ctx, 18, bodyY - 5, 3, 3, pal.coatDark);
  ellipse(ctx, 18, bodyY - 5, 2, 2, pal.coat);

  // head at the front of the body
  const headY = 13 + bob;
  circle(ctx, 22, headY, 5, '#3a2a20');
  circle(ctx, 22, headY, 4, pal.skin);
  ellipse(ctx, 21, headY - 2, 3, 2, pal.skinDark);
  // helmet
  ellipse(ctx, 21, headY - 3, 4, 2, '#2e3238');
  ellipse(ctx, 21, headY - 3, 3, 1, '#4a5058');
  r(ctx, 17, headY - 2, 3, 2, '#3c4148');
  // eye / visor
  px(ctx, 25, headY, '#101114');
  px(ctx, 26, headY, '#101114');
  px(ctx, 26, headY + 1, pal.skinDark);

  // arms + rifle
  const gunY = 18 + bob;
  thickLine(ctx, 17, bodyY - 3, 26, gunY - 1, 4, '#22252a');
  thickLine(ctx, 17, bodyY - 3, 26, gunY - 1, 2, pal.coat);
  thickLine(ctx, 19, bodyY + 2, 27, gunY + 2, 4, '#22252a');
  thickLine(ctx, 19, bodyY + 2, 27, gunY + 2, 2, pal.coatLight);
  // gloves
  r(ctx, 25, gunY - 1, 3, 3, '#191a1d');
  r(ctx, 26, gunY + 2, 3, 2, '#191a1d');
  // rifle body
  r(ctx, 14, gunY, 18, 2, '#1a1c1f');
  r(ctx, 18, gunY - 1, 9, 1, '#363b42');
  r(ctx, 30, gunY, 5, 1, '#545c66');
  r(ctx, 16, gunY + 2, 5, 1, '#5a3a1c');
  px(ctx, 34, gunY, '#8a929e');
}

// ---------------------------------------------------------------- turrets

function drawTurret(ctx: Ctx, type: TurretType): void {
  const automatic = type.startsWith('auto');
  const barrel = type.includes('heavy') ? 6 : type.includes('fire') ? 4 : 3;
  const kind = type.includes('heavy')
    ? 'heavy'
    : type.includes('fire')
      ? 'fire'
      : type.includes('arc')
        ? 'arc'
        : 'bullet';
  const accent = automatic ? '#ffb347' : '#ff4b3e';
  const accentDark = automatic ? '#8f5c16' : '#8a1d18';
  const steel = '#3c4046';
  const steelLight = '#666d76';
  const steelDark = '#1d2024';

  // tripod legs
  for (const a of [0.5, 2.6, 4.7]) {
    const x = 20 + Math.cos(a) * 15;
    const y = 22 + Math.sin(a) * 15;
    thickLine(ctx, 20, 22, x, y, 5, steelDark);
    thickLine(ctx, 20, 22, x, y, 3, steel);
    r(ctx, x - 2, y - 2, 4, 4, steelDark);
    px(ctx, x, y, steelLight);
  }

  // base plate
  circle(ctx, 20, 22, 11, steelDark);
  circle(ctx, 20, 22, 9, steel);
  circle(ctx, 20, 22, 7, '#2d3136');
  // hazard bolts
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    px(ctx, 20 + Math.cos(a) * 8, 22 + Math.sin(a) * 8, steelLight);
  }
  circle(ctx, 20, 22, 5, accentDark);
  circle(ctx, 20, 22, 4, accent);

  // rear tank for flame turrets
  if (kind === 'fire') {
    circle(ctx, 10, 26, 6, steelDark);
    circle(ctx, 10, 26, 4, '#5a3a1c');
    circle(ctx, 10, 26, 3, '#c47422');
    px(ctx, 9, 24, '#ffc46a');
    r(ctx, 14, 23, 4, 2, steel);
  }

  // arc coil prongs
  if (kind === 'arc') {
    for (const dy of [-5, 0, 5]) {
      r(ctx, 24, 22 + dy - 1, 9, 2, '#274a5a');
      px(ctx, 33, 22 + dy, '#6fb8ff');
      px(ctx, 32, 22 + dy - 1, '#bfe6ff');
    }
    circle(ctx, 26, 22, 4, '#1e3a48');
    circle(ctx, 26, 22, 2, '#6fb8ff');
    px(ctx, 26, 21, '#e6f8ff');
    return;
  }

  // barrel
  r(ctx, 21, 22 - Math.floor(barrel / 2), 15, barrel, steelDark);
  r(ctx, 22, 22 - Math.floor(barrel / 2) + 1, 13, barrel - 2, steel);
  r(ctx, 23, 22 - Math.floor(barrel / 2) + 1, 10, 1, steelLight);
  // muzzle
  if (kind === 'heavy') {
    r(ctx, 34, 22 - barrel / 2, 4, barrel, steelDark);
    px(ctx, 36, 22 - 2, '#0c0d0e');
    px(ctx, 36, 22 + 2, '#0c0d0e');
    px(ctx, 35, 22 - 1, accent);
  } else {
    r(ctx, 35, 22 - 1, 3, 2, steelLight);
    px(ctx, 38, 22, '#0c0d0e');
  }
  // category lamp
  px(ctx, 27, 19, accent);
  px(ctx, 27, 20, accentDark);
  // type glyph plate
  r(ctx, 26, 25, 5, 2, steelDark);
  px(ctx, 27, 25, accent);
  px(ctx, 29, 25, accent);
}

// ---------------------------------------------------------------- workshop

function drawWorkshop(ctx: Ctx, size: number): void {
  const c = size / 2;

  // Warm halo leaking out of the windows and lanterns.
  for (let i = 6; i >= 1; i--) {
    circle(ctx, c, c + 4, 40 + i * 8, `rgba(255, 88, 52, ${0.018 + i * 0.006})`);
  }

  // Trodden yard and ground shadow.
  ellipse(ctx, c, 128, 92, 52, 'rgba(20, 14, 10, 0.55)');
  ellipse(ctx, c, 126, 82, 46, '#332a20');
  ellipse(ctx, c, 124, 70, 38, '#3b3024');
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const rr = 20 + ((i * 37) % 48);
    px(ctx, c + Math.cos(a) * rr, 124 + Math.sin(a) * rr * 0.55, i % 3 === 0 ? '#4a3d2c' : '#292219');
  }

  // Stone path from the porch toward the forest.
  for (let i = 0; i < 5; i++) {
    const yy = 158 + i * 9;
    const xx = c - 11 + (i % 2 === 0 ? 0 : 3);
    r(ctx, xx, yy, 22 - (i % 2) * 4, 6, '#3b3830');
    r(ctx, xx + 1, yy, 20 - (i % 2) * 4, 1, '#4d493e');
    px(ctx, xx + 3, yy + 3, '#2a2721');
    px(ctx, xx + 14, yy + 4, '#2a2721');
  }

  // Fence runs flanking the yard.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const bx = c + side * (64 + i * 11);
      const by = 126 + i * 5;
      r(ctx, bx - 2, by, 4, 22, '#3a2a1a');
      r(ctx, bx - 2, by, 4, 3, '#5d4227');
      px(ctx, bx, by + 5, '#2a1d11');
    }
    thickLine(ctx, c + side * 62, 136, c + side * 100, 152, 2, '#4a3420');
    thickLine(ctx, c + side * 62, 144, c + side * 100, 160, 2, '#2f2215');
  }

  // ---------------------------------------------------------------- house
  // Eaves shadow.
  r(ctx, c - 64, 96, 128, 10, 'rgba(0, 0, 0, 0.5)');

  // Front wall / timber framing.
  r(ctx, c - 56, 92, 112, 46, '#3b2818');
  for (let x = c - 54; x < c + 54; x += 8) {
    r(ctx, x, 94, 6, 42, (x >> 3) % 2 === 0 ? '#4b3320' : '#452e1d');
    r(ctx, x, 94, 1, 42, '#5c4128');
    px(ctx, x + 3, 118, '#2a1c11');
  }
  r(ctx, c - 56, 92, 112, 5, '#241710');
  r(ctx, c - 56, 132, 112, 6, '#241710');
  r(ctx, c - 56, 92, 7, 46, '#241710');
  r(ctx, c + 49, 92, 7, 46, '#241710');
  r(ctx, c - 2, 92, 4, 46, '#2b1b11');

  // Windows with warm light and cross bars.
  for (const wx of [c - 40, c + 24]) {
    r(ctx, wx - 2, 105, 20, 18, '#1c110b');
    r(ctx, wx, 107, 16, 14, '#ffb45e');
    r(ctx, wx, 107, 16, 3, '#ffd695');
    r(ctx, wx + 7, 107, 2, 14, '#3a2414');
    r(ctx, wx, 113, 16, 2, '#3a2414');
    px(ctx, wx + 2, 108, '#fff0c4');
    px(ctx, wx + 12, 118, '#e08a3c');
    // flower box
    r(ctx, wx - 1, 122, 18, 4, '#3a2616');
    px(ctx, wx + 2, 121, '#a8433a');
    px(ctx, wx + 8, 121, '#c25a44');
    px(ctx, wx + 13, 121, '#8f3630');
  }

  // Door, frame, warm interior and porch steps.
  r(ctx, c - 13, 102, 26, 38, '#1b100a');
  r(ctx, c - 11, 104, 22, 36, '#5b3a22');
  r(ctx, c - 11, 104, 22, 4, '#6f4a2b');
  r(ctx, c - 11, 104, 2, 36, '#7a5231');
  r(ctx, c + 7, 104, 4, 36, '#3f2917');
  r(ctx, c - 7, 106, 12, 11, '#ffc06a');
  r(ctx, c - 7, 106, 12, 3, '#ffe0a3');
  r(ctx, c - 1, 106, 1, 11, '#5a3a22');
  px(ctx, c + 5, 126, '#e0b45c');
  // Sign above the door with crossed tools.
  r(ctx, c - 20, 94, 40, 8, '#241710');
  r(ctx, c - 18, 95, 36, 6, '#6b4a2c');
  r(ctx, c - 17, 96, 34, 1, '#8a6339');
  thickLine(ctx, c - 8, 100, c + 8, 96, 1, '#d8c6a0');
  thickLine(ctx, c + 8, 100, c - 8, 96, 1, '#d8c6a0');
  r(ctx, c - 10, 95, 5, 3, '#a8433a');
  r(ctx, c + 5, 95, 5, 3, '#a8433a');
  // Porch planks and posts.
  r(ctx, c - 22, 138, 44, 8, '#4a3320');
  for (let x = c - 22; x < c + 22; x += 7) r(ctx, x, 138, 1, 8, '#2e2013');
  r(ctx, c - 23, 136, 4, 16, '#241710');
  r(ctx, c + 19, 136, 4, 16, '#241710');
  r(ctx, c - 16, 146, 32, 5, '#3b3830');
  r(ctx, c - 13, 151, 26, 4, '#302d26');
  px(ctx, c - 12, 146, '#575349');
  px(ctx, c + 11, 149, '#575349');

  // ---------------------------------------------------------------- roof
  r(ctx, c - 62, 38, 124, 58, '#241710');
  // Upper slope.
  r(ctx, c - 58, 40, 116, 27, '#5b3b25');
  for (let x = c - 56; x < c + 56; x += 9) {
    r(ctx, x, 41, 1, 25, '#4a2f1c');
    r(ctx, x + 1, 41, 7, 1, '#6e4a2d');
  }
  // Lower slope.
  r(ctx, c - 58, 69, 116, 24, '#4a2e1b');
  for (let x = c - 56; x < c + 56; x += 9) {
    r(ctx, x, 70, 1, 22, '#3b2415');
    r(ctx, x + 1, 70, 7, 1, '#5c3d24');
  }
  // Ridge cap and eaves.
  r(ctx, c - 60, 65, 120, 5, '#7a5232');
  r(ctx, c - 60, 65, 120, 1, '#936741');
  r(ctx, c - 62, 92, 124, 4, '#1d120c');
  r(ctx, c - 60, 39, 120, 2, '#7d5836');
  // Moss and weathering on the roof.
  for (let i = 0; i < 10; i++) {
    const mx = c - 54 + ((i * 23) % 108);
    const my = 43 + ((i * 17) % 46);
    r(ctx, mx, my, 3 + (i % 3), 1, '#2d4026');
    px(ctx, mx + 1, my + 1, '#3b5230');
  }
  // Skylight.
  r(ctx, c - 12, 48, 24, 14, '#241710');
  r(ctx, c - 10, 50, 20, 10, '#ffc774');
  r(ctx, c - 10, 50, 20, 2, '#ffe4ae');
  r(ctx, c - 1, 50, 2, 10, '#4a2f1c');

  // Chimney + smoke.
  r(ctx, c + 28, 24, 18, 26, '#3a3a36');
  for (let i = 0; i < 4; i++) {
    r(ctx, c + 28, 26 + i * 6, 18, 1, '#2a2a27');
    px(ctx, c + 31 + (i % 2) * 7, 29 + i * 6, '#565650');
  }
  r(ctx, c + 26, 21, 22, 5, '#232320');
  r(ctx, c + 27, 22, 20, 2, '#4d4d47');
  circle(ctx, c + 37, 16, 4, 'rgba(120, 128, 122, 0.22)');
  circle(ctx, c + 41, 10, 5, 'rgba(120, 128, 122, 0.16)');
  circle(ctx, c + 36, 5, 4, 'rgba(120, 128, 122, 0.12)');

  // ------------------------------------------------------------- lean-to
  r(ctx, c + 54, 102, 40, 4, '#241710');
  for (let i = 0; i < 5; i++) {
    r(ctx, c + 54 + i * 2, 102 + i, 40 - i * 2, 4, i % 2 === 0 ? '#4a2e1b' : '#553722');
  }
  r(ctx, c + 55, 106, 38, 34, '#33251a');
  r(ctx, c + 56, 108, 36, 3, '#241710');
  // Workbench, vice and tools.
  r(ctx, c + 58, 120, 32, 8, '#5a3d24');
  r(ctx, c + 58, 120, 32, 2, '#74522f');
  r(ctx, c + 60, 128, 3, 12, '#3a2818');
  r(ctx, c + 85, 128, 3, 12, '#3a2818');
  r(ctx, c + 63, 114, 9, 4, '#8a8f88');
  r(ctx, c + 64, 113, 2, 6, '#5d625c');
  thickLine(ctx, c + 78, 110, c + 78, 120, 2, '#6a4a2b');
  r(ctx, c + 76, 108, 5, 4, '#9aa098');
  // Anvil.
  r(ctx, c + 72, 138, 16, 5, '#2a2a28');
  r(ctx, c + 75, 133, 10, 5, '#3d3d39');
  r(ctx, c + 71, 132, 18, 2, '#55554e');
  r(ctx, c + 77, 143, 6, 4, '#232320');

  // ---------------------------------------------------------------- props
  // Log pile, left of the house.
  for (let i = 0; i < 3; i++) {
    r(ctx, c - 88, 142 + i * 6, 26, 5, '#3a2818');
    r(ctx, c - 88, 142 + i * 6, 26, 1, '#5d4227');
    circle(ctx, c - 86, 144 + i * 6, 2, '#6e4a2d');
    circle(ctx, c - 86, 144 + i * 6, 1, '#3a2818');
  }
  // Crate stack, right of the path.
  for (let i = 0; i < 2; i++) {
    r(ctx, c + 66 + i * 12, 156 - i * 8, 16, 14, '#5a3d24');
    r(ctx, c + 66 + i * 12, 156 - i * 8, 16, 2, '#74522f');
    r(ctx, c + 73 + i * 12, 156 - i * 8, 2, 14, '#3a2818');
    r(ctx, c + 66 + i * 12, 162 - i * 8, 16, 2, '#3a2818');
  }
  // Barrel.
  ellipse(ctx, c - 78, 162, 8, 10, '#4a2e1b');
  ellipse(ctx, c - 78, 162, 7, 9, '#5d3d24');
  r(ctx, c - 86, 158, 16, 2, '#2f2a22');
  r(ctx, c - 86, 166, 16, 2, '#2f2a22');
  // Chopping block + axe.
  ellipse(ctx, c + 42, 172, 9, 6, '#3a2818');
  ellipse(ctx, c + 42, 170, 8, 5, '#5d4227');
  thickLine(ctx, c + 44, 158, c + 40, 169, 2, '#6a4a2b');
  r(ctx, c + 43, 156, 7, 4, '#9aa098');

  // Hanging lanterns either side of the door.
  for (const lx of [c - 18, c + 18]) {
    r(ctx, lx, 104, 1, 7, '#1b120c');
    r(ctx, lx - 2, 110, 5, 6, '#241710');
    r(ctx, lx - 1, 111, 3, 4, '#ffc46e');
    px(ctx, lx, 112, '#fff0b8');
    circle(ctx, lx, 113, 8, 'rgba(255, 150, 70, 0.10)');
  }

  // Warm glow wash over windows, door and skylight.
  ctx.globalCompositeOperation = 'lighter';
  const glow = (gx: number, gy: number, gr: number, a: number): void => {
    const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    grad.addColorStop(0, `rgba(255, 170, 90, ${a})`);
    grad.addColorStop(1, 'rgba(255, 120, 60, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
  };
  glow(c, 112, 28, 0.2);
  glow(c - 32, 114, 18, 0.14);
  glow(c + 32, 114, 18, 0.14);
  glow(c, 55, 18, 0.12);
  glow(c + 37, 14, 18, 0.08);
  ctx.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------- misc art

function drawPickup(ctx: Ctx, size: number, type: PickupType): void {
  const c = size / 2;
  const tint =
    type === 'tech'
      ? '255, 90, 190'
      : type === 'scrap'
        ? '255, 178, 70'
        : type === 'ammo'
          ? '150, 210, 120'
          : '255, 110, 90';
  for (let i = 4; i >= 1; i--) {
    circle(ctx, c, c, 4 + i * 2, `rgba(${tint}, ${0.035 + i * 0.012})`);
  }

  if (type === 'tech') {
    // Gear / tech chip.
    ctx.fillStyle = '#7a2a4a';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = c + Math.cos(a) * 7;
      const y = c + Math.sin(a) * 7;
      r(ctx, x - 1, y - 1, 3, 3, '#a83a68');
    }
    circle(ctx, c, c, 7, '#4a1730');
    circle(ctx, c, c, 5, '#ff7fd0');
    circle(ctx, c, c, 3, '#ffd0ea');
    px(ctx, c, c - 1, '#ffffff');
    px(ctx, c + 6, c - 6, '#eaffff');
    px(ctx, c + 7, c - 7, '#9fe9ff');
    px(ctx, c - 7, c + 5, '#9fe9ff');
    return;
  }

  if (type === 'scrap') {
    // Stack of brass plates, gears and bolts.
    r(ctx, c - 8, c + 3, 16, 5, '#3a2a12');
    r(ctx, c - 7, c + 2, 14, 4, '#8a5f22');
    r(ctx, c - 7, c + 2, 14, 1, '#c9923a');
    r(ctx, c - 9, c - 4, 12, 6, '#4a3514');
    r(ctx, c - 8, c - 5, 10, 5, '#b07a2c');
    r(ctx, c - 8, c - 5, 10, 1, '#e0b45c');
    circle(ctx, c + 5, c - 5, 5, '#4a3514');
    circle(ctx, c + 5, c - 5, 4, '#c9923a');
    circle(ctx, c + 5, c - 5, 2, '#4a3514');
    px(ctx, c + 5, c - 5, '#ffe0a0');
    px(ctx, c - 3, c + 4, '#e0b45c');
    px(ctx, c + 2, c + 4, '#ffe0a0');
    return;
  }

  if (type === 'ammo') {
    // Olive ammo crate with brass rounds.
    r(ctx, c - 9, c - 6, 18, 13, '#2a301a');
    r(ctx, c - 8, c - 7, 16, 13, '#3f4a26');
    r(ctx, c - 8, c - 7, 16, 2, '#5a6834');
    r(ctx, c - 8, c + 4, 16, 2, '#232a16');
    r(ctx, c - 1, c - 7, 2, 13, '#232a16');
    r(ctx, c - 6, c - 9, 3, 6, '#c9a24a');
    r(ctx, c - 2, c - 10, 3, 7, '#e0bb5c');
    r(ctx, c + 2, c - 9, 3, 6, '#c9a24a');
    px(ctx, c - 6, c - 9, '#ffe08a');
    px(ctx, c + 2, c - 9, '#ffe08a');
    px(ctx, c - 5, c - 2, '#a8c86a');
    px(ctx, c + 4, c - 2, '#a8c86a');
    return;
  }

  // Medkit.
  r(ctx, c - 9, c - 7, 18, 15, '#2a1a18');
  r(ctx, c - 8, c - 8, 16, 15, '#e7ddc8');
  r(ctx, c - 8, c - 8, 16, 2, '#fff6e2');
  r(ctx, c - 8, c + 5, 16, 2, '#b8ab92');
  r(ctx, c - 2, c - 6, 4, 11, '#b82f2f');
  r(ctx, c - 6, c - 2, 12, 4, '#b82f2f');
  px(ctx, c - 1, c - 5, '#e85a4a');
  px(ctx, c - 5, c - 1, '#e85a4a');
  r(ctx, c - 2, c - 10, 4, 2, '#b8ab92');
}

function drawSplat(ctx: Ctx, size: number): void {
  const c = size / 2;
  ellipse(ctx, c, c, 9, 6, 'rgba(120, 16, 30, 0.55)');
  ellipse(ctx, c - 3, c + 2, 6, 4, 'rgba(120, 16, 30, 0.5)');
  ellipse(ctx, c + 5, c - 2, 4, 3, 'rgba(120, 16, 30, 0.45)');
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + i * 0.7;
    const d = 6 + (i % 4) * 3;
    px(ctx, c + Math.cos(a) * d, c + Math.sin(a) * d * 0.7, '#6e0f1e');
  }
}

function drawShadow(ctx: Ctx, w: number, h: number): void {
  ellipse(ctx, w / 2, h / 2, w / 2 - 1, h / 2 - 1, 'rgba(0,0,0,0.42)');
}

// ---------------------------------------------------------------- factory

function makeCanvas(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: Ctx) => void): void {
  if (scene.textures.exists(key)) return;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  scene.textures.addCanvas(key, canvas);
}

export function zombieFrameKey(tier: ZombieTier, frame: number): string {
  return `zombie_${tier}_${frame % 4}`;
}

export function playerFrameKey(idx: number, frame: number): string {
  return `player_${idx % PLAYER_COLORS.length}_${frame % 4}`;
}

export function turretKey(type: TurretType): string {
  return `turret_${type}`;
}

export function pickupKey(type: PickupType): string {
  return `pickup_${type}`;
}

export const SPLAT_KEY = 'blood_splat';
export const SHADOW_KEY = 'entity_shadow';
export const WORKSHOP_KEY = 'workshop_core';

export function playerColorCount(): number {
  return PLAYER_COLORS.length;
}

export function ensurePixelArt(scene: Phaser.Scene): void {
  const tiers: ZombieTier[] = ['normal', 'fast', 'baby', 'mutated', 'radioactive'];
  for (const tier of tiers) {
    for (let f = 0; f < 4; f++) {
      const pal = ZOMBIE_PALETTES[tier];
      makeCanvas(scene, zombieFrameKey(tier, f), 40, 40, (ctx) => drawZombie(ctx, pal, f));
    }
  }

  for (let i = 0; i < PLAYER_COLORS.length; i++) {
    for (let f = 0; f < 4; f++) {
      makeCanvas(scene, playerFrameKey(i, f), 36, 36, (ctx) => drawPlayer(ctx, i, f));
    }
  }

  const turretTypes: TurretType[] = [
    'manual',
    'manual_heavy',
    'manual_fire',
    'manual_arc',
    'auto',
    'auto_heavy',
    'auto_fire',
    'auto_arc',
  ];
  for (const type of turretTypes) {
    makeCanvas(scene, turretKey(type), 40, 40, (ctx) => drawTurret(ctx, type));
  }

  makeCanvas(scene, WORKSHOP_KEY, 208, 208, (ctx) => drawWorkshop(ctx, 208));
  const pickupTypes: PickupType[] = ['tech', 'scrap', 'ammo', 'medkit'];
  for (const type of pickupTypes) {
    makeCanvas(scene, pickupKey(type), 32, 32, (ctx) => drawPickup(ctx, 32, type));
  }
  makeCanvas(scene, SPLAT_KEY, 32, 32, (ctx) => drawSplat(ctx, 32));
  makeCanvas(scene, SHADOW_KEY, 32, 16, (ctx) => drawShadow(ctx, 32, 16));
}

export function zombieDisplayScale(tier: ZombieTier): number {
  const base: Record<ZombieTier, number> = {
    normal: 1.55,
    fast: 1.45,
    baby: 1.1,
    mutated: 2.05,
    radioactive: 1.72,
  };
  return base[tier];
}
