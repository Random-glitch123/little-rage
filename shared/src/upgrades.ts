import type { UpgradeCard } from './types';

export const MAX_UPGRADE_LEVEL = 20;

export const UPGRADES: UpgradeCard[] = [
  // --- core combat ---
  { id: 'dmg', name: 'Hollow Points', desc: '+15% weapon damage', icon: '☠' },
  { id: 'firerate', name: 'Trigger Finger', desc: '+12% fire rate', icon: '⚡' },
  { id: 'reload', name: 'Fast Hands', desc: '+15% reload speed', icon: '↻' },
  { id: 'penetration', name: 'Armor Piercing', desc: 'Bullets penetrate through zombies', icon: '⟳' },

  // --- survival ---
  { id: 'speed', name: 'Light Feet', desc: '+7% move speed', icon: '➤' },
  { id: 'health', name: 'Iron Skin', desc: '+25 max health', icon: '✚' },

  // --- utility ---
  { id: 'flash', name: 'Brighter Torch', desc: '+12% flashlight radius', icon: '✦' },
  { id: 'points', name: 'Scavenger', desc: '+10% points earned', icon: '$' },

  // --- weapon unlocks (replaces mystery box) ---
  { id: 'weapon_mp40', name: 'MP-40', desc: 'Unlock SMG: fast, 32-round mag', icon: '🔫' },
  { id: 'weapon_trench', name: 'Trench Gun', desc: 'Unlock Shotgun: 8 pellets, close range', icon: '🔫' },
  { id: 'weapon_mg42', name: 'MG-42', desc: 'Unlock LMG: 75-round mag, sustained fire', icon: '🔫' },
  { id: 'weapon_ptrs', name: 'PTRS-41', desc: 'Unlock Anti-Tank Rifle: massive damage', icon: '🔫' },
  { id: 'weapon_raygun', name: 'Ray Gun', desc: 'Unlock Wonder Weapon: plasma blast', icon: '🔫' },

  // --- aoe / special ---
  { id: 'aoe', name: 'Explosive Rounds', desc: 'Bullets explode on hit', icon: '💥' },
  { id: 'deathaura', name: 'Death Touch', desc: 'Zombies near you take damage over time', icon: '☠' },
  { id: 'lifesteal', name: 'Undead', desc: 'Become one of them and heal when killing', icon: '🧟' },
  { id: 'chain_lightning', name: 'Chain Lightning', desc: 'Kills arc to 3 nearby zombies', icon: '⚡' },
  { id: 'fire_trail', name: 'Fire Trail', desc: 'Bullets leave burning ground', icon: '🔥' },
  { id: 'gravity_well', name: 'Gravity Well', desc: 'Kills pull nearby zombies', icon: '🕳' },
  { id: 'toxic_cloud', name: 'Toxic Cloud', desc: 'Kills leave damaging gas', icon: '☣' },
];

export const UPGRADE_MAP: Record<string, UpgradeCard> = Object.fromEntries(
  UPGRADES.map((u) => [u.id, u]),
);

export function isWeaponUpgrade(id: string): boolean {
  return id.startsWith('weapon_');
}

export function weaponIdFromUpgrade(id: string): string | null {
  if (!isWeaponUpgrade(id)) return null;
  return id.replace('weapon_', '');
}

export function isAoeUpgrade(id: string): boolean {
  return id === 'aoe';
}

export function isDeathAuraUpgrade(id: string): boolean {
  return id === 'deathaura';
}

export function isLifestealUpgrade(id: string): boolean {
  return id === 'lifesteal';
}

export function isChainLightningUpgrade(id: string): boolean {
  return id === 'chain_lightning';
}

export function isFireTrailUpgrade(id: string): boolean {
  return id === 'fire_trail';
}

export function isGravityWellUpgrade(id: string): boolean {
  return id === 'gravity_well';
}

export function isToxicCloudUpgrade(id: string): boolean {
  return id === 'toxic_cloud';
}

export function upgradeTotalLevel(upgrades: Record<string, number>): number {
  let total = 0;
  for (const [id, lvl] of Object.entries(upgrades)) {
    total += Math.min(lvl, MAX_UPGRADE_LEVEL);
  }
  return total;
}

export function upgradeMaxTotal(numUpgrades: number): number {
  return numUpgrades * MAX_UPGRADE_LEVEL;
}

// Cost scaling: exponential cost per level
export function getUpgradeCost(upgradeId: string, currentLevel: number): number {
  const baseCosts: Record<string, number> = {
    dmg: 1000,
    firerate: 1000,
    reload: 1000,
    penetration: 2000,
    speed: 1000,
    health: 1500,
    flash: 1000,
    points: 1500,
    aoe: 2500,
    deathaura: 3000,
    lifesteal: 3500,
    chain_lightning: 4000,
    fire_trail: 3500,
    gravity_well: 4000,
    toxic_cloud: 3500,
  };
  const base = baseCosts[upgradeId] || 1000;
  // Exponential scaling: 1.5x per level
  return Math.round(base * Math.pow(1.5, currentLevel));
}
