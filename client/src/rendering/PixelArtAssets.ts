import Phaser from 'phaser';

export const PIXEL_SIZE = 8;
export const SPRITE_SCALE = 4; // 8x8 -> 32x32 for rendering

interface PixelArtFrame {
  data: Uint8Array; // RGBA data for 8x8 frame
  width: number;
  height: number;
}

interface SpriteSheetDef {
  key: string;
  frames: PixelArtFrame[];
  frameWidth: number;
  frameHeight: number;
  frameRate: number;
}

// Color palette for pixel art
const PALETTE = {
  // Player colors
  playerBody: 0xd7e4dc,
  playerOutline: 0x2b3430,
  playerAccent: 0x6fe0a8,
  playerGun: 0x475650,
  playerEye: 0x1a0000,
  
  // Zombie colors
  zombieNormal: 0x6b8f5a,
  zombieNormalDark: 0x4a6b3d,
  zombieFast: 0xb06a3b,
  zombieFastDark: 0x8b4f2a,
  zombieBaby: 0xcf7fbf,
  zombieBabyDark: 0x9b5a8f,
  zombieMutated: 0x8a2f2f,
  zombieMutatedDark: 0x5a1f1f,
  zombieRadioactive: 0x9be34a,
  zombieRadioactiveDark: 0x7ab03a,
  zombieEye: 0x1a0000,
  zombieEyeGlow: 0xff3b2f,
  zombieRadioactiveGlow: 0xd9ff7a,
  
  // Weapon colors
  muzzleFlash: 0xfff0b0,
  muzzleFlashShotgun: 0xffaa44,
  muzzleFlashRaygun: 0x7dffb0,
  muzzleFlashPTRS: 0xff4444,
  muzzleFlashMG42: 0xffd700,
  bulletColor: 0xffe9a8,
  bulletRaygun: 0x7dffb0,
  bulletPTRS: 0xff4444,
  
  // Effects
  bloodDark: 0x8c1d1d,
  bloodBright: 0xc0392b,
  spark: 0xfff3c4,
  explosion1: 0xff6600,
  explosion2: 0xffaa00,
  explosion3: 0xffff00,
  explosion4: 0xffcc00,
  
  // Pickups
  pickupMaxAmmo: 0xffd24a,
  pickupInstaKill: 0xff4b3e,
  pickupDoublePoints: 0x6dffb0,
  pickupNuke: 0xffcf4a,
  pickupFireSale: 0xff8a3d,
  pickupBonusPoints: 0x5cc8ff,
  
  // Environment
  floorDark: 0x18211d,
  floorMid: 0x202c26,
  floorLight: 0x2e4036,
  floorAccent: 0x3f5748,
  wallDark: 0x0c1210,
  wallMid: 0x1b2621,
  wallLight: 0x33463c,
  
  // UI
  uiGreen: 0x6fe0a8,
  uiRed: 0xff5252,
  uiYellow: 0xffc400,
  uiBlue: 0x5cc8ff,
  uiWhite: 0xd7e4dc,
  
  // Flashlight
  flashlightCore: 0xffffee,
  flashlightEdge: 0xffe0b0,
  
  // Death aura
  deathAura: 0xff0000,
  deathAuraGlow: 0xff4444,
  
  // Lifesteal
  lifestealGreen: 0x4aff4a,
  lifestealGlow: 0x88ff88,
  
  // Chain lightning
  lightningCore: 0x00ffff,
  lightningGlow: 0x88ffff,
  
  // Fire trail
  fireCore: 0xff6600,
  fireMid: 0xffaa00,
  fireEdge: 0xffff44,
  
  // Gravity well
  gravityCore: 0xaa44ff,
  gravityMid: 0xcc88ff,
  gravityEdge: 0xeeccff,
  
  // Toxic cloud
  toxicCore: 0x44ff44,
  toxicMid: 0x88ff88,
  toxicEdge: 0xaaffaa,
  
  // Med/heal
  healGreen: 0x4aff4a,
  healGlow: 0x88ff88,
};

function hexToRgba(hex: number, alpha: number = 1): [number, number, number, number] {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  const a = Math.round(alpha * 255);
  return [r, g, b, a];
}

function setPixel(data: Uint8Array, x: number, y: number, width: number, color: readonly [number, number, number, number] | number[]): void {
  if (x < 0 || x >= width || y < 0 || y >= 8) return;
  const idx = (y * width + x) * 4;
  data[idx] = color[0];
  data[idx + 1] = color[1];
  data[idx + 2] = color[2];
  data[idx + 3] = color[3];
}

function createEmptyFrame(width: number = 8, height: number = 8): PixelArtFrame {
  return {
    data: new Uint8Array(width * height * 4),
    width,
    height,
  };
}

function fillRect(frame: PixelArtFrame, x: number, y: number, w: number, h: number, color: readonly [number, number, number, number] | number[]): void {
  for (let i = 0; i < w; i++) {
    for (let j = 0; j < h; j++) {
      setPixel(frame.data, x + i, y + j, frame.width, color as [number, number, number, number]);
    }
  }
}

function drawCircle(frame: PixelArtFrame, cx: number, cy: number, r: number, color: readonly [number, number, number, number] | number[]): void {
  const r2 = r * r;
  for (let x = -r; x <= r; x++) {
    for (let y = -r; y <= r; y++) {
      if (x * x + y * y <= r2) {
        setPixel(frame.data, cx + x, cy + y, frame.width, color);
      }
    }
  }
}

// ============================================================
// PLAYER SPRITES (8x8, scaled to 32x32)
// ============================================================

function createPlayerFrames(): SpriteSheetDef {
  const frames: PixelArtFrame[] = [];
  const colors = {
    body: hexToRgba(PALETTE.playerBody),
    outline: hexToRgba(PALETTE.playerOutline),
    accent: hexToRgba(PALETTE.playerAccent),
    gun: hexToRgba(PALETTE.playerGun),
    eye: hexToRgba(PALETTE.playerEye),
    shadow: [0, 0, 0, 100],
  };

  // Idle (1 frame)
  {
    const f = createEmptyFrame(8, 8);
    // Shadow
    fillRect(f, 1, 6, 6, 2, colors.shadow);
    // Body
    drawCircle(f, 4, 3, 3, colors.outline);
    drawCircle(f, 4, 3, 2, colors.body);
    // Gun (right side)
    fillRect(f, 6, 2, 2, 3, colors.gun);
    fillRect(f, 5, 3, 1, 1, colors.accent);
    // Eyes
    setPixel(f.data, 5, 2, 8, colors.eye);
    setPixel(f.data, 5, 4, 8, colors.eye);
    frames.push(f);
  }

  // Walk 4 frames
  for (let frame = 0; frame < 4; frame++) {
    const f = createEmptyFrame(8, 8);
    const legOffset = frame < 2 ? 1 : -1;
    const armOffset = frame % 2 === 0 ? 1 : -1;
    
    // Shadow
    fillRect(f, 1, 6, 6, 2, colors.shadow);
    // Body
    drawCircle(f, 4, 3, 3, colors.outline);
    drawCircle(f, 4, 3, 2, colors.body);
    // Legs
    fillRect(f, 3, 5, 2, 2, colors.outline);
    fillRect(f, 3 + legOffset, 6, 2, 1, colors.body);
    // Gun
    fillRect(f, 6, 2, 2, 3, colors.gun);
    fillRect(f, 5, 3, 1, 1, colors.accent);
    // Eyes
    setPixel(f.data, 5, 2, 8, colors.eye);
    setPixel(f.data, 5, 4, 8, colors.eye);
    frames.push(f);
  }

  // Shoot (1 frame)
  {
    const f = createEmptyFrame(8, 8);
    // Shadow
    fillRect(f, 1, 6, 6, 2, colors.shadow);
    // Body (leaning forward)
    drawCircle(f, 4, 3, 3, colors.outline);
    drawCircle(f, 4, 3, 2, colors.body);
    // Gun extended
    fillRect(f, 6, 2, 3, 3, colors.gun);
    fillRect(f, 5, 3, 1, 1, colors.accent);
    // Muzzle flash
    fillRect(f, 8, 3, 2, 1, hexToRgba(PALETTE.muzzleFlash));
    // Eyes
    setPixel(f.data, 5, 2, 8, colors.eye);
    setPixel(f.data, 5, 4, 8, colors.eye);
    frames.push(f);
  }

  // Reload (2 frames)
  for (let frame = 0; frame < 2; frame++) {
    const f = createEmptyFrame(8, 8);
    // Shadow
    fillRect(f, 1, 6, 6, 2, colors.shadow);
    // Body
    drawCircle(f, 4, 3, 3, colors.outline);
    drawCircle(f, 4, 3, 2, colors.body);
    // Gun down
    fillRect(f, 5, 4, 2, 2, colors.gun);
    fillRect(f, 4 + (frame % 2), 5, 2, 1, colors.accent);
    // Eyes
    setPixel(f.data, 5, 2, 8, colors.eye);
    setPixel(f.data, 5, 4, 8, colors.eye);
    frames.push(f);
  }

  // Hurt (1 frame)
  {
    const f = createEmptyFrame(8, 8);
    // Shadow
    fillRect(f, 1, 6, 6, 2, colors.shadow);
    // Body (red tint)
    drawCircle(f, 4, 3, 3, colors.outline);
    const hurtBody: [number, number, number, number] = [255, 150, 150, 255];
    drawCircle(f, 4, 3, 2, hurtBody);
    // Gun
    fillRect(f, 6, 2, 2, 3, colors.gun);
    // Eyes (wide)
    setPixel(f.data, 4, 2, 8, colors.eye);
    setPixel(f.data, 6, 2, 8, colors.eye);
    setPixel(f.data, 4, 4, 8, colors.eye);
    setPixel(f.data, 6, 4, 8, colors.eye);
    frames.push(f);
  }

  // Death (1 frame)
  {
    const f = createEmptyFrame(8, 8);
    // Body flat
    fillRect(f, 2, 4, 4, 2, colors.outline);
    fillRect(f, 2, 4, 4, 1, colors.body);
    // Gun dropped
    fillRect(f, 6, 5, 2, 1, colors.gun);
    // X eyes
    setPixel(f.data, 3, 3, 8, colors.eye);
    setPixel(f.data, 5, 3, 8, colors.eye);
    setPixel(f.data, 3, 4, 8, colors.eye);
    setPixel(f.data, 5, 4, 8, colors.eye);
    frames.push(f);
  }

  return {
    key: 'player',
    frames,
    frameWidth: 8,
    frameHeight: 8,
    frameRate: 10,
  };
}

// ============================================================
// ZOMBIE SPRITES PER TIER
// ============================================================

function createZombieFrames(tier: string): SpriteSheetDef {
  const frames: PixelArtFrame[] = [];
  
  let bodyColor: number;
  let darkColor: number;
  let eyeGlow: number;
  let radius: number;
  let hasGlow = false;
  
  switch (tier) {
    case 'normal':
      bodyColor = PALETTE.zombieNormal;
      darkColor = PALETTE.zombieNormalDark;
      eyeGlow = PALETTE.zombieEyeGlow;
      radius = 3;
      break;
    case 'fast':
      bodyColor = PALETTE.zombieFast;
      darkColor = PALETTE.zombieFastDark;
      eyeGlow = PALETTE.zombieEyeGlow;
      radius = 3;
      break;
    case 'baby':
      bodyColor = PALETTE.zombieBaby;
      darkColor = PALETTE.zombieBabyDark;
      eyeGlow = PALETTE.zombieEyeGlow;
      radius = 2;
      break;
    case 'mutated':
      bodyColor = PALETTE.zombieMutated;
      darkColor = PALETTE.zombieMutatedDark;
      eyeGlow = PALETTE.zombieEyeGlow;
      radius = 4;
      break;
    case 'radioactive':
      bodyColor = PALETTE.zombieRadioactive;
      darkColor = PALETTE.zombieRadioactiveDark;
      eyeGlow = PALETTE.zombieRadioactiveGlow;
      radius = 3;
      hasGlow = true;
      break;
    default:
      bodyColor = PALETTE.zombieNormal;
      darkColor = PALETTE.zombieNormalDark;
      eyeGlow = PALETTE.zombieEyeGlow;
      radius = 3;
  }

  const colors = {
    body: hexToRgba(bodyColor),
    dark: hexToRgba(darkColor),
    eye: hexToRgba(PALETTE.zombieEye),
    eyeGlow: hexToRgba(eyeGlow),
    glow: hasGlow ? hexToRgba(PALETTE.zombieRadioactiveGlow, 0.3) : null,
    shadow: [0, 0, 0, 100],
  };

  // Idle (1 frame)
  {
    const f = createEmptyFrame(8, 8);
    // Shadow
    fillRect(f, 4 - radius, 5, radius * 2, 2, colors.shadow);
    // Body
    drawCircle(f, 4, 3, radius + 1, colors.dark);
    drawCircle(f, 4, 3, radius, colors.body);
    // Arms
    fillRect(f, 4 - radius - 1, 2, 2, 3, colors.dark);
    fillRect(f, 4 + radius, 2, 2, 3, colors.dark);
    // Glow for radioactive
    if (hasGlow && colors.glow) {
      drawCircle(f, 4, 3, radius, colors.glow);
    }
    // Eyes
    setPixel(f.data, 4 + radius - 1, 2, 8, colors.eye);
    setPixel(f.data, 4 + radius - 1, 4, 8, colors.eye);
    setPixel(f.data, 4 + radius, 2, 8, colors.eyeGlow);
    setPixel(f.data, 4 + radius, 4, 8, colors.eyeGlow);
    frames.push(f);
  }

  // Walk 4 frames
  for (let frame = 0; frame < 4; frame++) {
    const f = createEmptyFrame(8, 8);
    const legOffset = frame < 2 ? 1 : -1;
    
    // Shadow
    fillRect(f, 4 - radius, 5, radius * 2, 2, colors.shadow);
    // Body
    drawCircle(f, 4, 3, radius + 1, colors.dark);
    drawCircle(f, 4, 3, radius, colors.body);
    // Arms (animated)
    const armY = frame % 2 === 0 ? 2 : 3;
    fillRect(f, 4 - radius - 1, armY, 2, 3, colors.dark);
    fillRect(f, 4 + radius, armY, 2, 3, colors.dark);
    // Legs
    fillRect(f, 3, 5, 2, 2, colors.dark);
    fillRect(f, 3 + legOffset, 6, 2, 1, colors.body);
    // Glow for radioactive
    if (hasGlow && colors.glow) {
      drawCircle(f, 4, 3, radius, colors.glow);
    }
    // Eyes
    setPixel(f.data, 4 + radius - 1, 2, 8, colors.eye);
    setPixel(f.data, 4 + radius - 1, 4, 8, colors.eye);
    setPixel(f.data, 4 + radius, 2, 8, colors.eyeGlow);
    setPixel(f.data, 4 + radius, 4, 8, colors.eyeGlow);
    frames.push(f);
  }

  // Attack (1 frame)
  {
    const f = createEmptyFrame(8, 8);
    // Shadow
    fillRect(f, 4 - radius, 5, radius * 2, 2, colors.shadow);
    // Body (lunging forward)
    drawCircle(f, 4, 3, radius + 1, colors.dark);
    drawCircle(f, 4, 3, radius, colors.body);
    // Arms extended
    fillRect(f, 4 - radius - 1, 2, 3, 3, colors.dark);
    fillRect(f, 4 + radius, 2, 3, 3, colors.dark);
    // Glow for radioactive
    if (hasGlow && colors.glow) {
      drawCircle(f, 4, 3, radius + 1, colors.glow);
    }
    // Eyes (angry)
    setPixel(f.data, 4 + radius - 1, 2, 8, colors.eyeGlow);
    setPixel(f.data, 4 + radius - 1, 4, 8, colors.eyeGlow);
    setPixel(f.data, 4 + radius, 2, 8, colors.eyeGlow);
    setPixel(f.data, 4 + radius, 4, 8, colors.eyeGlow);
    frames.push(f);
  }

  // Death (1 frame)
  {
    const f = createEmptyFrame(8, 8);
    // Body collapsed
    fillRect(f, 4 - radius, 4, radius * 2, 2, colors.dark);
    fillRect(f, 4 - radius + 1, 4, radius * 2 - 2, 1, colors.body);
    // Arms
    fillRect(f, 4 - radius - 1, 4, 2, 1, colors.dark);
    fillRect(f, 4 + radius, 4, 2, 1, colors.dark);
    // X eyes
    setPixel(f.data, 3, 3, 8, colors.eye);
    setPixel(f.data, 5, 3, 8, colors.eye);
    setPixel(f.data, 3, 4, 8, colors.eye);
    setPixel(f.data, 5, 4, 8, colors.eye);
    frames.push(f);
  }

  return {
    key: `zombie_${tier}`,
    frames,
    frameWidth: 8,
    frameHeight: 8,
    frameRate: 6,
  };
}

// ============================================================
// WEAPON / PROJECTILE SPRITES
// ============================================================

function createWeaponFrames(): SpriteSheetDef[] {
  const sheets: SpriteSheetDef[] = [];

  // Muzzle flash (default)
  {
    const frames: PixelArtFrame[] = [];
    for (let i = 0; i < 3; i++) {
      const f = createEmptyFrame(8, 8);
      const size = 3 - i;
      const color = hexToRgba(PALETTE.muzzleFlash, 1 - i * 0.3);
      drawCircle(f, 4, 4, size, color);
      frames.push(f);
    }
    sheets.push({
      key: 'muzzle_flash',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 20,
    });
  }

  // Muzzle flash (shotgun)
  {
    const frames: PixelArtFrame[] = [];
    for (let i = 0; i < 3; i++) {
      const f = createEmptyFrame(8, 8);
      const size = 4 - i;
      const color = hexToRgba(PALETTE.muzzleFlashShotgun, 1 - i * 0.3);
      drawCircle(f, 4, 4, size, color);
      // Spread particles
      for (let j = 0; j < 4; j++) {
        const angle = (j / 4) * Math.PI * 2;
        const x = 4 + Math.cos(angle) * (3 - i);
        const y = 4 + Math.sin(angle) * (3 - i);
        setPixel(f.data, Math.round(x), Math.round(y), 8, color);
      }
      frames.push(f);
    }
    sheets.push({
      key: 'muzzle_flash_shotgun',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 20,
    });
  }

  // Muzzle flash (raygun)
  {
    const frames: PixelArtFrame[] = [];
    for (let i = 0; i < 3; i++) {
      const f = createEmptyFrame(8, 8);
      const size = 3 - i;
      const color = hexToRgba(PALETTE.muzzleFlashRaygun, 1 - i * 0.3);
      drawCircle(f, 4, 4, size, color);
      // Blue core
      drawCircle(f, 4, 4, Math.max(1, size - 1), hexToRgba(0x00ffff, 1 - i * 0.3));
      frames.push(f);
    }
    sheets.push({
      key: 'muzzle_flash_raygun',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 20,
    });
  }

  // Muzzle flash (PTRS)
  {
    const frames: PixelArtFrame[] = [];
    for (let i = 0; i < 3; i++) {
      const f = createEmptyFrame(8, 8);
      const size = 4 - i;
      const color = hexToRgba(PALETTE.muzzleFlashPTRS, 1 - i * 0.3);
      drawCircle(f, 4, 4, size, color);
      // Red core
      drawCircle(f, 4, 4, Math.max(1, size - 1), hexToRgba(0xff0000, 1 - i * 0.3));
      frames.push(f);
    }
    sheets.push({
      key: 'muzzle_flash_ptrs',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 20,
    });
  }

  // Bullet spark
  {
    const f = createEmptyFrame(4, 4);
    const color = hexToRgba(PALETTE.spark);
    fillRect(f, 0, 0, 4, 4, color);
    sheets.push({
      key: 'bullet_spark',
      frames: [f],
      frameWidth: 4,
      frameHeight: 4,
      frameRate: 1,
    });
  }

  // Raygun projectile
  {
    const f = createEmptyFrame(8, 4);
    const color = hexToRgba(PALETTE.bulletRaygun);
    fillRect(f, 0, 0, 8, 4, color);
    // Core
    fillRect(f, 2, 1, 4, 2, hexToRgba(0x00ffff));
    sheets.push({
      key: 'proj_raygun',
      frames: [f],
      frameWidth: 8,
      frameHeight: 4,
      frameRate: 1,
    });
  }

  // PTRS projectile (long beam)
  {
    const f = createEmptyFrame(16, 3);
    const color = hexToRgba(PALETTE.bulletPTRS);
    fillRect(f, 0, 0, 16, 3, color);
    // Core
    fillRect(f, 2, 1, 12, 1, hexToRgba(0xff0000));
    sheets.push({
      key: 'proj_ptrs',
      frames: [f],
      frameWidth: 16,
      frameHeight: 3,
      frameRate: 1,
    });
  }

  return sheets;
}

// ============================================================
// PICKUP / POWERUP SPRITES
// ============================================================

function createPickupFrames(): SpriteSheetDef[] {
  const sheets: SpriteSheetDef[] = [];

  const pickupTypes = [
    { key: 'pickup_maxammo', color: PALETTE.pickupMaxAmmo, symbol: 'A' },
    { key: 'pickup_instakill', color: PALETTE.pickupInstaKill, symbol: 'K' },
    { key: 'pickup_doublepoints', color: PALETTE.pickupDoublePoints, symbol: '2' },
    { key: 'pickup_nuke', color: PALETTE.pickupNuke, symbol: 'N' },
    { key: 'pickup_firesale', color: PALETTE.pickupFireSale, symbol: 'S' },
    { key: 'pickup_bonuspoints', color: PALETTE.pickupBonusPoints, symbol: '$' },
  ];

  for (const type of pickupTypes) {
    const frames: PixelArtFrame[] = [];
    for (let frame = 0; frame < 4; frame++) {
      const f = createEmptyFrame(8, 8);
      const bob = frame < 2 ? 0 : 1;
      const color = hexToRgba(type.color);
      const darkColor = hexToRgba(type.color, 0.6);
      
      // Orb
      drawCircle(f, 4, 3 + bob, 3, darkColor);
      drawCircle(f, 4, 3 + bob, 2, color);
      // Highlight
      setPixel(f.data, 3, 2 + bob, 8, hexToRgba(0xffffff, 0.8));
      // Symbol (simplified as pixel)
      setPixel(f.data, 4, 3 + bob, 8, hexToRgba(0xffffff));
      frames.push(f);
    }
    sheets.push({
      key: type.key,
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 4,
    });
  }

  // Med items (removed per TODO but keeping for potential use)
  const medTypes = [
    { key: 'medkit', color: PALETTE.healGreen, cross: true },
    { key: 'bandage', color: PALETTE.healGreen, cross: true },
    { key: 'stim', color: PALETTE.uiYellow, cross: false },
  ];

  for (const type of medTypes) {
    const f = createEmptyFrame(8, 8);
    const color = hexToRgba(type.color);
    const darkColor = hexToRgba(type.color, 0.6);
    
    // Box
    fillRect(f, 1, 2, 6, 4, darkColor);
    fillRect(f, 2, 3, 4, 2, color);
    // Cross
    if (type.cross) {
      fillRect(f, 3, 2, 2, 5, color);
      fillRect(f, 1, 4, 6, 2, color);
    } else {
      // Pill shape for stim
      fillRect(f, 2, 3, 4, 2, color);
      setPixel(f.data, 2, 3, 8, hexToRgba(0xffffff, 0.8));
      setPixel(f.data, 5, 3, 8, hexToRgba(0xffffff, 0.8));
    }
    sheets.push({
      key: type.key,
      frames: [f],
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 1,
    });
  }

  return sheets;
}

// ============================================================
// EFFECT SPRITES (explosions, blood, sparks, etc.)
// ============================================================

function createEffectFrames(): SpriteSheetDef[] {
  const sheets: SpriteSheetDef[] = [];

  // Explosion (5 frames)
  {
    const frames: PixelArtFrame[] = [];
    const colors = [
      hexToRgba(PALETTE.explosion1),
      hexToRgba(PALETTE.explosion2),
      hexToRgba(PALETTE.explosion3),
      hexToRgba(PALETTE.explosion4),
      hexToRgba(PALETTE.spark),
    ];
    for (let i = 0; i < 5; i++) {
      const f = createEmptyFrame(8, 8);
      const radius = i + 1;
      const color = colors[Math.min(i, colors.length - 1)];
      drawCircle(f, 4, 4, radius, color);
      if (i > 1) {
        // Outer ring
        drawCircle(f, 4, 4, radius + 1, hexToRgba(PALETTE.spark, 0.5 - i * 0.1));
      }
      frames.push(f);
    }
    sheets.push({
      key: 'explosion',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 20,
    });
  }

  // Blood particle (single frame, multiple sizes)
  {
    const frames: PixelArtFrame[] = [];
    for (let size = 1; size <= 3; size++) {
      const f = createEmptyFrame(4, 4);
      const color = hexToRgba(PALETTE.bloodBright);
      drawCircle(f, 2, 2, size, color);
      frames.push(f);
    }
    sheets.push({
      key: 'blood_particle',
      frames,
      frameWidth: 4,
      frameHeight: 4,
      frameRate: 1,
    });
  }

  // Spark particle
  {
    const f = createEmptyFrame(3, 3);
    const color = hexToRgba(PALETTE.spark);
    drawCircle(f, 1, 1, 1, color);
    sheets.push({
      key: 'spark_particle',
      frames: [f],
      frameWidth: 3,
      frameHeight: 3,
      frameRate: 1,
    });
  }

  // Chain lightning segment
  {
    const frames: PixelArtFrame[] = [];
    for (let i = 0; i < 3; i++) {
      const f = createEmptyFrame(8, 8);
      const color = hexToRgba(PALETTE.lightningCore, 1 - i * 0.3);
      const glowColor = hexToRgba(PALETTE.lightningGlow, 0.5 - i * 0.15);
      // Zigzag line
      for (let x = 0; x < 8; x++) {
        const y = 4 + Math.sin(x * Math.PI / 2) * 2 + (Math.random() - 0.5) * 2;
        setPixel(f.data, x, Math.round(y), 8, color);
        if (i === 0) setPixel(f.data, x, Math.round(y) + 1, 8, glowColor);
      }
      frames.push(f);
    }
    sheets.push({
      key: 'chain_lightning',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 15,
    });
  }

  // Fire trail
  {
    const frames: PixelArtFrame[] = [];
    for (let i = 0; i < 4; i++) {
      const f = createEmptyFrame(8, 8);
      const color = [
        hexToRgba(PALETTE.fireCore, 1 - i * 0.2),
        hexToRgba(PALETTE.fireMid, 1 - i * 0.2),
        hexToRgba(PALETTE.fireEdge, 1 - i * 0.2),
      ];
      // Flame shape
      drawCircle(f, 4, 6 - i, 2 - i * 0.3, color[0]);
      drawCircle(f, 3, 5 - i, 1 - i * 0.2, color[1]);
      drawCircle(f, 5, 5 - i, 1 - i * 0.2, color[1]);
      drawCircle(f, 4, 4 - i, 1 - i * 0.3, color[2]);
      frames.push(f);
    }
    sheets.push({
      key: 'fire_trail',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 12,
    });
  }

  // Gravity well
  {
    const frames: PixelArtFrame[] = [];
    for (let i = 0; i < 6; i++) {
      const f = createEmptyFrame(8, 8);
      const color = hexToRgba(PALETTE.gravityCore, 0.5 + Math.sin(i) * 0.3);
      const midColor = hexToRgba(PALETTE.gravityMid, 0.3 + Math.sin(i) * 0.2);
      const edgeColor = hexToRgba(PALETTE.gravityEdge, 0.1 + Math.sin(i) * 0.1);
      // Swirling rings
      drawCircle(f, 4, 4, 3 - i * 0.3, edgeColor);
      drawCircle(f, 4, 4, 2 - i * 0.2, midColor);
      drawCircle(f, 4, 4, 1, color);
      frames.push(f);
    }
    sheets.push({
      key: 'gravity_well',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 8,
    });
  }

  // Toxic cloud
  {
    const frames: PixelArtFrame[] = [];
    for (let i = 0; i < 6; i++) {
      const f = createEmptyFrame(8, 8);
      const color = hexToRgba(PALETTE.toxicCore, 0.4 + Math.sin(i) * 0.2);
      const midColor = hexToRgba(PALETTE.toxicMid, 0.2 + Math.sin(i) * 0.15);
      const edgeColor = hexToRgba(PALETTE.toxicEdge, 0.1 + Math.sin(i) * 0.1);
      // Cloud puffs
      drawCircle(f, 3, 4, 2, edgeColor);
      drawCircle(f, 5, 4, 2, edgeColor);
      drawCircle(f, 4, 3, 2, midColor);
      drawCircle(f, 4, 5, 1, color);
      frames.push(f);
    }
    sheets.push({
      key: 'toxic_cloud',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 4,
    });
  }

  // Death aura ring
  {
    const frames: PixelArtFrame[] = [];
    for (let i = 0; i < 8; i++) {
      const f = createEmptyFrame(16, 16);
      const alpha = 0.3 + Math.sin(i * Math.PI / 4) * 0.2;
      const color = hexToRgba(PALETTE.deathAura, alpha);
      const glowColor = hexToRgba(PALETTE.deathAuraGlow, alpha * 0.5);
      // Ring
      drawCircle(f, 8, 8, 7, color);
      drawCircle(f, 8, 8, 5, [0, 0, 0, 0]); // Hollow
      // Inner glow
      drawCircle(f, 8, 8, 4, glowColor);
      frames.push(f);
    }
    sheets.push({
      key: 'death_aura',
      frames,
      frameWidth: 16,
      frameHeight: 16,
      frameRate: 6,
    });
  }

  // Lifesteal effect
  {
    const frames: PixelArtFrame[] = [];
    for (let i = 0; i < 4; i++) {
      const f = createEmptyFrame(8, 8);
      const color = hexToRgba(PALETTE.lifestealGreen, 1 - i * 0.25);
      const glowColor = hexToRgba(PALETTE.lifestealGlow, 0.5 - i * 0.1);
      // Rising particles
      for (let j = 0; j < 3; j++) {
        const x = 2 + j * 2;
        const y = 6 - i * 2 + j;
        drawCircle(f, x, y, 1, color);
        if (i < 2) drawCircle(f, x, y + 1, 1, glowColor);
      }
      frames.push(f);
    }
    sheets.push({
      key: 'lifesteal',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 8,
    });
  }

  // Heal effect
  {
    const frames: PixelArtFrame[] = [];
    for (let i = 0; i < 4; i++) {
      const f = createEmptyFrame(8, 8);
      const color = hexToRgba(PALETTE.healGreen, 1 - i * 0.25);
      const glowColor = hexToRgba(PALETTE.healGlow, 0.5 - i * 0.1);
      // Cross expanding
      const size = 1 + i;
      fillRect(f, 4 - size, 2, 2 * size + 1, 1, color);
      fillRect(f, 3, 4 - size, 1, 2 * size + 1, color);
      // Glow
      if (i < 2) {
        fillRect(f, 4 - size, 1, 2 * size + 1, 1, glowColor);
        fillRect(f, 2, 4 - size, 1, 2 * size + 1, glowColor);
      }
      frames.push(f);
    }
    sheets.push({
      key: 'heal_effect',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 8,
    });
  }

  // Revive effect (health transfer)
  {
    const frames: PixelArtFrame[] = [];
    for (let i = 0; i < 6; i++) {
      const f = createEmptyFrame(8, 8);
      const color = hexToRgba(PALETTE.healGreen, 1 - i * 0.15);
      const lineColor = hexToRgba(PALETTE.uiBlue, 1 - i * 0.15);
      // Beam going up
      fillRect(f, 3, 8 - i, 2, i + 1, color);
      // Particles
      for (let j = 0; j < 3; j++) {
        setPixel(f.data, 2 + j * 2, 7 - i, 8, lineColor);
      }
      frames.push(f);
    }
    sheets.push({
      key: 'revive_effect',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 10,
    });
  }

  return sheets;
}

// ============================================================
// ENVIRONMENT SPRITES (floor, walls, shop)
// ============================================================

function createEnvironmentFrames(): SpriteSheetDef[] {
  const sheets: SpriteSheetDef[] = [];

  // Floor tiles (4 variants for variety)
  {
    const frames: PixelArtFrame[] = [];
    for (let variant = 0; variant < 4; variant++) {
      const f = createEmptyFrame(8, 8);
      const baseColor = hexToRgba(PALETTE.floorMid);
      const darkColor = hexToRgba(PALETTE.floorDark);
      const lightColor = hexToRgba(PALETTE.floorLight);
      const accentColor = hexToRgba(PALETTE.floorAccent, 0.3);
      
      fillRect(f, 0, 0, 8, 8, baseColor);
      
      // Add noise pattern based on variant
      const seed = variant * 17;
      for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 8; j++) {
          const noise = ((i * 7 + j * 13 + seed) * 31) % 100;
          if (noise < 10) {
            setPixel(f.data, i, j, 8, darkColor);
          } else if (noise > 90) {
            setPixel(f.data, i, j, 8, lightColor);
          } else if (noise === 42 || noise === 58) {
            setPixel(f.data, i, j, 8, accentColor);
          }
        }
      }
      frames.push(f);
    }
    sheets.push({
      key: 'floor_tile',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 1,
    });
  }

  // Wall tile
  {
    const f = createEmptyFrame(8, 8);
    const darkColor = hexToRgba(PALETTE.wallDark);
    const midColor = hexToRgba(PALETTE.wallMid);
    const lightColor = hexToRgba(PALETTE.wallLight);
    
    fillRect(f, 0, 0, 8, 8, midColor);
    // Top highlight
    fillRect(f, 0, 0, 8, 1, lightColor);
    // Left highlight
    fillRect(f, 0, 0, 1, 8, lightColor);
    // Bottom shadow
    fillRect(f, 0, 7, 8, 1, darkColor);
    // Right shadow
    fillRect(f, 7, 0, 1, 8, darkColor);
    // Brick pattern
    for (let y = 1; y < 7; y += 3) {
      for (let x = (y % 6 === 1 ? 1 : 4); x < 7; x += 6) {
        fillRect(f, x, y, 3, 2, darkColor);
      }
    }
    sheets.push({
      key: 'wall_tile',
      frames: [f],
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 1,
    });
  }

  // Shop building
  {
    const frames: PixelArtFrame[] = [];
    // Base building (16x16 = 4 frames of 8x8)
    for (let tileY = 0; tileY < 2; tileY++) {
      for (let tileX = 0; tileX < 2; tileX++) {
        const f = createEmptyFrame(8, 8);
        const darkColor = hexToRgba(PALETTE.wallDark);
        const midColor = hexToRgba(PALETTE.wallMid);
        const lightColor = hexToRgba(PALETTE.wallLight);
        const accentColor = hexToRgba(PALETTE.uiGreen);
        const doorColor = hexToRgba(PALETTE.uiRed);
        
        const wx = tileX * 8;
        const wy = tileY * 8;
        
        if (tileY === 1 && tileX === 0) {
          // Door
          fillRect(f, 2, 0, 4, 8, doorColor);
          fillRect(f, 3, 2, 2, 4, hexToRgba(0x000000, 0.5));
          // Door handle
          setPixel(f.data, 5, 4, 8, hexToRgba(0xffd700));
        } else if (tileY === 0) {
          // Roof/top
          fillRect(f, 0, 0, 8, 8, darkColor);
          fillRect(f, 1, 1, 6, 6, midColor);
          // Sign
          if (tileX === 1) {
            fillRect(f, 2, 2, 4, 2, accentColor);
          }
        } else {
          // Wall
          fillRect(f, 0, 0, 8, 8, midColor);
          fillRect(f, 0, 0, 8, 1, lightColor);
          fillRect(f, 0, 0, 1, 8, lightColor);
          fillRect(f, 7, 0, 1, 8, darkColor);
          fillRect(f, 0, 7, 8, 1, darkColor);
        }
        frames.push(f);
      }
    }
    sheets.push({
      key: 'shop_building',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 1,
    });
  }

  // Pack-a-Punch machine
  {
    const frames: PixelArtFrame[] = [];
    for (let tileY = 0; tileY < 2; tileY++) {
      for (let tileX = 0; tileX < 2; tileX++) {
        const f = createEmptyFrame(8, 8);
        const darkColor = hexToRgba(0x4a0066);
        const midColor = hexToRgba(0x6b1a8a);
        const lightColor = hexToRgba(0xa06cff);
        const glowColor = hexToRgba(0xff00ff, 0.5);
        
        fillRect(f, 0, 0, 8, 8, midColor);
        fillRect(f, 0, 0, 8, 1, lightColor);
        fillRect(f, 0, 0, 1, 8, lightColor);
        fillRect(f, 7, 0, 1, 8, darkColor);
        fillRect(f, 0, 7, 8, 1, darkColor);
        
        // Glowing accents
        if (tileY === 0 && tileX === 1) {
          drawCircle(f, 6, 2, 2, glowColor);
          drawCircle(f, 6, 2, 1, lightColor);
        }
        frames.push(f);
      }
    }
    sheets.push({
      key: 'pap_machine',
      frames,
      frameWidth: 8,
      frameHeight: 8,
      frameRate: 1,
    });
  }

  return sheets;
}

// ============================================================
// MAIN EXPORT: Generate all pixel art textures
// ============================================================

export function generateAllPixelArt(scene: Phaser.Scene): void {
  // Remove existing textures first
  const existingKeys = [
    'player', 'zombie_normal', 'zombie_fast', 'zombie_baby', 'zombie_mutated', 'zombie_radioactive',
    'muzzle_flash', 'muzzle_flash_shotgun', 'muzzle_flash_raygun', 'muzzle_flash_ptrs',
    'bullet_spark', 'proj_raygun', 'proj_ptrs',
    'pickup_maxammo', 'pickup_instakill', 'pickup_doublepoints', 'pickup_nuke', 'pickup_firesale', 'pickup_bonuspoints',
    'medkit', 'bandage', 'stim',
    'explosion', 'blood_particle', 'spark_particle', 'chain_lightning', 'fire_trail', 'gravity_well', 'toxic_cloud',
    'death_aura', 'lifesteal', 'heal_effect', 'revive_effect',
    'floor_tile', 'wall_tile', 'shop_building', 'pap_machine',
  ];
  
  for (const key of existingKeys) {
    if (scene.textures.exists(key)) {
      scene.textures.remove(key);
    }
  }

  // Generate all sprite sheets
  const allSheets: SpriteSheetDef[] = [
    createPlayerFrames(),
    createZombieFrames('normal'),
    createZombieFrames('fast'),
    createZombieFrames('baby'),
    createZombieFrames('mutated'),
    createZombieFrames('radioactive'),
    ...createWeaponFrames(),
    ...createPickupFrames(),
    ...createEffectFrames(),
    ...createEnvironmentFrames(),
  ];

  for (const sheet of allSheets) {
    createSpriteSheetFromFrames(scene, sheet);
  }

  // Create animations
  createAnimations(scene);
}

function createSpriteSheetFromFrames(scene: Phaser.Scene, sheet: SpriteSheetDef): void {
  const { key, frames, frameWidth, frameHeight, frameRate } = sheet;
  
  // Calculate total sheet dimensions
  const cols = Math.ceil(Math.sqrt(frames.length));
  const rows = Math.ceil(frames.length / cols);
  const sheetWidth = cols * frameWidth;
  const sheetHeight = rows * frameHeight;
  
  // Create canvas texture
  const tex = scene.textures.createCanvas(key, sheetWidth, sheetHeight);
  if (!tex) return;
  
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false; // Pixel perfect
  
  // Draw each frame
  frames.forEach((frame, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = col * frameWidth;
    const y = row * frameHeight;
    
    // Create ImageData from frame data
    const imageData = new ImageData(
      new Uint8ClampedArray(frame.data),
      frame.width,
      frame.height
    );
    ctx.putImageData(imageData, x, y);
  });
  
  // Register each cell as its own texture frame. Without this, frame indices
  // used by animations resolve to __BASE and every sprite renders the whole
  // sheet as one image.
  frames.forEach((_, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    tex.add(index, 0, col * frameWidth, row * frameHeight, frameWidth, frameHeight);
  });

  tex.refresh();
  
  // Store frame config for animations
  (scene as any).pixelArtFrames = (scene as any).pixelArtFrames || {};
  (scene as any).pixelArtFrames[key] = {
    frameWidth,
    frameHeight,
    frameRate,
    frames: frames.length,
  };
}

function createAnimations(scene: Phaser.Scene): void {
  const frames = (scene as any).pixelArtFrames || {};
  
  // Player animations
  if (frames.player) {
    scene.anims.create({
      key: 'player_idle',
      frames: [{ key: 'player', frame: 0 }],
      frameRate: 1,
      repeat: -1,
    });
    
    scene.anims.create({
      key: 'player_walk',
      frames: frames.player.frames >= 5 
        ? [{ key: 'player', frame: 1 }, { key: 'player', frame: 2 }, { key: 'player', frame: 3 }, { key: 'player', frame: 4 }]
        : [{ key: 'player', frame: 0 }],
      frameRate: 10,
      repeat: -1,
    });
    
    scene.anims.create({
      key: 'player_shoot',
      frames: [{ key: 'player', frame: 5 }],
      frameRate: 1,
      repeat: 0,
    });
    
    scene.anims.create({
      key: 'player_reload',
      frames: [{ key: 'player', frame: 6 }, { key: 'player', frame: 7 }],
      frameRate: 8,
      repeat: 0,
    });
    
    scene.anims.create({
      key: 'player_hurt',
      frames: [{ key: 'player', frame: 8 }],
      frameRate: 1,
      repeat: 0,
    });
    
    scene.anims.create({
      key: 'player_death',
      frames: [{ key: 'player', frame: 9 }],
      frameRate: 1,
      repeat: 0,
    });
  }

  // Zombie animations per tier
  const tiers = ['normal', 'fast', 'baby', 'mutated', 'radioactive'];
  for (const tier of tiers) {
    const key = `zombie_${tier}`;
    if (frames[key]) {
      scene.anims.create({
        key: `zombie_${tier}_idle`,
        frames: [{ key, frame: 0 }],
        frameRate: 1,
        repeat: -1,
      });
      
      scene.anims.create({
        key: `zombie_${tier}_walk`,
        frames: frames[key].frames >= 5
          ? [{ key, frame: 1 }, { key, frame: 2 }, { key, frame: 3 }, { key, frame: 4 }]
          : [{ key, frame: 0 }],
        frameRate: 6,
        repeat: -1,
      });
      
      scene.anims.create({
        key: `zombie_${tier}_attack`,
        frames: [{ key, frame: 5 }],
        frameRate: 1,
        repeat: 0,
      });
      
      scene.anims.create({
        key: `zombie_${tier}_death`,
        frames: [{ key, frame: 6 }],
        frameRate: 1,
        repeat: 0,
      });
    }
  }

  // Effect animations
  if (frames.explosion) {
    scene.anims.create({
      key: 'explosion_anim',
      frames: Array.from({ length: frames.explosion.frames }, (_, i) => ({ key: 'explosion', frame: i })),
      frameRate: 20,
      repeat: 0,
    });
  }

  if (frames.chain_lightning) {
    scene.anims.create({
      key: 'chain_lightning_anim',
      frames: Array.from({ length: frames.chain_lightning.frames }, (_, i) => ({ key: 'chain_lightning', frame: i })),
      frameRate: 15,
      repeat: -1,
    });
  }

  if (frames.fire_trail) {
    scene.anims.create({
      key: 'fire_trail_anim',
      frames: Array.from({ length: frames.fire_trail.frames }, (_, i) => ({ key: 'fire_trail', frame: i })),
      frameRate: 12,
      repeat: -1,
    });
  }

  if (frames.gravity_well) {
    scene.anims.create({
      key: 'gravity_well_anim',
      frames: Array.from({ length: frames.gravity_well.frames }, (_, i) => ({ key: 'gravity_well', frame: i })),
      frameRate: 8,
      repeat: -1,
    });
  }

  if (frames.toxic_cloud) {
    scene.anims.create({
      key: 'toxic_cloud_anim',
      frames: Array.from({ length: frames.toxic_cloud.frames }, (_, i) => ({ key: 'toxic_cloud', frame: i })),
      frameRate: 4,
      repeat: -1,
    });
  }

  if (frames.death_aura) {
    scene.anims.create({
      key: 'death_aura_anim',
      frames: Array.from({ length: frames.death_aura.frames }, (_, i) => ({ key: 'death_aura', frame: i })),
      frameRate: 6,
      repeat: -1,
    });
  }

  if (frames.lifesteal) {
    scene.anims.create({
      key: 'lifesteal_anim',
      frames: Array.from({ length: frames.lifesteal.frames }, (_, i) => ({ key: 'lifesteal', frame: i })),
      frameRate: 8,
      repeat: 0,
    });
  }

  if (frames.heal_effect) {
    scene.anims.create({
      key: 'heal_effect_anim',
      frames: Array.from({ length: frames.heal_effect.frames }, (_, i) => ({ key: 'heal_effect', frame: i })),
      frameRate: 8,
      repeat: 0,
    });
  }

  if (frames.revive_effect) {
    scene.anims.create({
      key: 'revive_effect_anim',
      frames: Array.from({ length: frames.revive_effect.frames }, (_, i) => ({ key: 'revive_effect', frame: i })),
      frameRate: 10,
      repeat: 0,
    });
  }

  // Muzzle flash animations (ArenaScene plays `${muzzleKey}_anim`)
  const muzzleKeys = ['muzzle_flash', 'muzzle_flash_shotgun', 'muzzle_flash_raygun', 'muzzle_flash_ptrs'];
  for (const mk of muzzleKeys) {
    if (frames[mk]) {
      scene.anims.create({
        key: `${mk}_anim`,
        frames: Array.from({ length: frames[mk].frames }, (_, i) => ({ key: mk, frame: i })),
        frameRate: 20,
        repeat: 0,
      });
    }
  }

  // Pickup animations
  const pickupKeys = ['pickup_maxammo', 'pickup_instakill', 'pickup_doublepoints', 'pickup_nuke', 'pickup_firesale', 'pickup_bonuspoints'];
  for (const pk of pickupKeys) {
    if (frames[pk]) {
      scene.anims.create({
        key: `${pk}_anim`,
        frames: Array.from({ length: frames[pk].frames }, (_, i) => ({ key: pk, frame: i })),
        frameRate: 4,
        repeat: -1,
      });
    }
  }
}

// ============================================================
// HELPER: Draw pixel art at runtime for dynamic effects
// ============================================================

export function drawPixelCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  scale: number = SPRITE_SCALE
): void {
  ctx.fillStyle = color;
  ctx.imageSmoothingEnabled = false;
  for (let x = -radius; x <= radius; x++) {
    for (let y = -radius; y <= radius; y++) {
      if (x * x + y * y <= radius * radius) {
        ctx.fillRect(
          (cx + x) * scale,
          (cy + y) * scale,
          scale,
          scale
        );
      }
    }
  }
}

export function drawPixelRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  scale: number = SPRITE_SCALE
): void {
  ctx.fillStyle = color;
  ctx.imageSmoothingEnabled = false;
  ctx.fillRect(x * scale, y * scale, w * scale, h * scale);
}

export function drawPixelLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  thickness: number = 1,
  scale: number = SPRITE_SCALE
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = thickness * scale;
  ctx.lineCap = 'square';
  ctx.imageSmoothingEnabled = false;
  ctx.beginPath();
  ctx.moveTo(x1 * scale, y1 * scale);
  ctx.lineTo(x2 * scale, y2 * scale);
  ctx.stroke();
}