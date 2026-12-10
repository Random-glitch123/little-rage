import Phaser from 'phaser';
import { TIERS, type ZombieTier } from '../../shared/src/index';

function zombieTexture(scene: Phaser.Scene, key: string, tier: ZombieTier): void {
  const def = TIERS[tier];
  const r = def.radius;
  const size = Math.ceil(r * 2 + 20);
  const c = size / 2;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  const body = def.color;
  const dark = Phaser.Display.Color.IntegerToColor(body).darken(38).color;

  // shadow
  g.fillStyle(0x000000, 0.35);
  g.fillEllipse(c, c + 3, r * 2.05, r * 1.8);

  // arms
  g.fillStyle(dark, 1);
  g.fillCircle(c - r * 0.55, c - r * 0.95, r * 0.34);
  g.fillCircle(c - r * 0.55, c + r * 0.95, r * 0.34);

  // body
  g.fillStyle(dark, 1);
  g.fillCircle(c, c, r + 2);
  g.fillStyle(body, 1);
  g.fillCircle(c, c, r);

  // highlights / wounds
  g.fillStyle(0xffffff, 0.08);
  g.fillCircle(c - r * 0.28, c - r * 0.3, r * 0.55);

  if (tier === 'mutated') {
    g.fillStyle(dark, 1);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const x1 = c + Math.cos(a - 0.18) * r;
      const y1 = c + Math.sin(a - 0.18) * r;
      const x2 = c + Math.cos(a + 0.18) * r;
      const y2 = c + Math.sin(a + 0.18) * r;
      const tx = c + Math.cos(a) * (r + 8);
      const ty = c + Math.sin(a) * (r + 8);
      g.fillTriangle(x1, y1, x2, y2, tx, ty);
    }
    g.fillStyle(0xff3030, 0.85);
    g.fillCircle(c + r * 0.25, c, r * 0.22);
  }

  if (tier === 'radioactive') {
    g.lineStyle(3, 0x9be34a, 0.5);
    g.strokeCircle(c, c, r + 4);
    g.fillStyle(0xd9ff7a, 0.25);
    g.fillCircle(c, c, r * 0.75);
  }

  // eyes (facing +x)
  g.fillStyle(0x1a0000, 1);
  g.fillCircle(c + r * 0.45, c - r * 0.3, r * 0.2);
  g.fillCircle(c + r * 0.45, c + r * 0.3, r * 0.2);
  g.fillStyle(tier === 'radioactive' ? 0xd9ff7a : 0xff3b2f, 1);
  g.fillCircle(c + r * 0.5, c - r * 0.3, r * 0.1);
  g.fillCircle(c + r * 0.5, c + r * 0.3, r * 0.1);

  g.generateTexture(key, size, size);
  g.destroy();
}

function canvasTexture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const ctx = tex.getContext();
  draw(ctx);
  tex.refresh();
}

export function createTextures(scene: Phaser.Scene): void {
  // ---- floor ----
  canvasTexture(scene, 'floor', 160, 160, (ctx) => {
    ctx.fillStyle = '#111715';
    ctx.fillRect(0, 0, 160, 160);
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * 160;
      const y = Math.random() * 160;
      const a = Math.random() * 0.06;
      ctx.fillStyle = Math.random() < 0.5 ? `rgba(150,255,200,${a})` : `rgba(0,0,0,${a * 2})`;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.strokeStyle = 'rgba(120,255,180,0.045)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, 159, 159);
    ctx.beginPath();
    ctx.moveTo(80, 0);
    ctx.lineTo(80, 160);
    ctx.moveTo(0, 80);
    ctx.lineTo(160, 80);
    ctx.strokeStyle = 'rgba(120,255,180,0.022)';
    ctx.stroke();
  });

  // ---- player ----
  const playerColors: { key: string; body: number; ring: number }[] = [
    { key: 'player_0', body: 0xd7e4dc, ring: 0x6fe0a8 },
    { key: 'player_1', body: 0x9fd8c9, ring: 0x6fe0a8 },
    { key: 'player_2', body: 0xe8c99f, ring: 0x6fe0a8 },
    { key: 'player_3', body: 0xc9b3e8, ring: 0x6fe0a8 },
    { key: 'player_4', body: 0x9fb3e8, ring: 0x6fe0a8 },
    { key: 'player_5', body: 0xe8a9a9, ring: 0x6fe0a8 },
    { key: 'player_self', body: 0xffe6a0, ring: 0xff6a4a },
  ];
  for (const pc of playerColors) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    const s = 48;
    const c = s / 2;
    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(c, c + 3, 32, 28);
    g.fillStyle(0x2b3430, 1);
    g.fillRoundedRect(c + 6, c - 4, 22, 8, 2);
    g.fillStyle(0x475650, 1);
    g.fillRoundedRect(c + 6, c - 3, 18, 3, 1);
    g.lineStyle(2, pc.ring, 0.9);
    g.strokeCircle(c, c, 15);
    g.fillStyle(0x202a26, 1);
    g.fillCircle(c, c, 15);
    g.fillStyle(pc.body, 1);
    g.fillCircle(c, c, 12);
    g.fillStyle(0x000000, 0.18);
    g.fillCircle(c, c, 7);
    g.fillStyle(0x2c3833, 1);
    g.fillCircle(c + 9, c, 3);
    g.generateTexture(pc.key, s, s);
    g.destroy();
  }

  for (const tier of Object.keys(TIERS) as ZombieTier[]) {
    zombieTexture(scene, 'z_' + tier, tier);
  }

  // ---- orb (pickup base, colored per type) ----
  const orbColors: Record<string, number> = {
    maxammo: 0xffd24a,
    instakill: 0xff4b3e,
    doublepoints: 0x6dffb0,
    nuke: 0xffcf4a,
    firesale: 0xff8a3d,
    bonuspoints: 0x5cc8ff,
  };
  for (const [key, color] of Object.entries(orbColors)) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x000000, 0.4);
    g.fillCircle(17, 19, 13);
    g.fillStyle(color, 0.2);
    g.fillCircle(17, 17, 16);
    g.fillStyle(color, 0.55);
    g.fillCircle(17, 17, 12);
    g.fillStyle(color, 1);
    g.fillCircle(17, 17, 9);
    g.fillStyle(0xffffff, 0.6);
    g.fillCircle(15, 15, 4);
    g.generateTexture('orb_' + key, 34, 36);
    g.destroy();
  }

  // ---- machines (colored per kind) ----
  const machineColors: Record<string, number> = {
    'machine_perk_juggernog': 0xff5252,
    'machine_perk_speedcola': 0x5ce65c,
    'machine_perk_quickrevive': 0x5cc8ff,
    'machine_perk_doubletap': 0xffc400,
    machine_ammo: 0x7ab8ff,
    machine_pap: 0xa06cff,
  };
  for (const [key, color] of Object.entries(machineColors)) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(36, 64, 54, 14);
    g.fillStyle(0x141c18, 1);
    g.fillRoundedRect(6, 8, 60, 56, 8);
    g.fillStyle(0x27332d, 1);
    g.fillRoundedRect(9, 11, 54, 50, 6);
    g.fillStyle(color, 1);
    g.fillRoundedRect(13, 15, 46, 34, 5);
    g.fillStyle(0x0b100e, 0.55);
    g.fillRoundedRect(17, 19, 38, 12, 3);
    g.fillStyle(0x0b100e, 0.4);
    g.fillRoundedRect(17, 35, 38, 10, 3);
    g.fillStyle(color, 0.9);
    g.fillRoundedRect(17, 50, 38, 7, 3);
    g.generateTexture(key, 72, 78);
    g.destroy();
  }

  // ---- pickup icon textures ----
  const icons: Record<string, { label: string; color: string }> = {
    maxammo: { label: 'AMMO', color: '#ffd24a' },
    instakill: { label: '☠', color: '#ff4b3e' },
    doublepoints: { label: '×2', color: '#6dffb0' },
    nuke: { label: 'NUKE', color: '#ffcf4a' },
    firesale: { label: 'SALE', color: '#ff8a3d' },
    bonuspoints: { label: '+$', color: '#5cc8ff' },
  };
  for (const [key, def] of Object.entries(icons)) {
    canvasTexture(scene, 'icon_' + key, 34, 34, (ctx) => {
      ctx.clearRect(0, 0, 34, 34);
      ctx.fillStyle = def.color;
      ctx.font = 'bold 13px ui-monospace, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.label, 17, 18);
    });
  }

  // ---- bullet spark ----
  {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xfff3c4, 1);
    g.fillRect(0, 0, 6, 6);
    g.generateTexture('spark', 6, 6);
    g.destroy();
  }

  // ---- blood ----
  {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x8c1d1d, 0.9);
    g.fillCircle(5, 5, 4);
    g.generateTexture('blood', 10, 10);
    g.destroy();
  }

  // ---- flashlight gradient (darkness with a hole) ----
  canvasTexture(scene, 'flash', 512, 512, (ctx) => {
    const grad = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.58, 'rgba(0,0,0,0)');
    grad.addColorStop(0.78, 'rgba(0,0,0,0.6)');
    grad.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  });

  // ---- vignette ----
  canvasTexture(scene, 'vignette', 512, 512, (ctx) => {
    const grad = ctx.createRadialGradient(256, 256, 120, 256, 256, 256);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  });
}
