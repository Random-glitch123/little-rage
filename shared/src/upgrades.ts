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
  { id: 'weapon_stg', name: 'STG-44', desc: 'Unlock Assault Rifle: balanced', icon: '🔫' },
  { id: 'weapon_trench', name: 'Shotgun Gun', desc: 'Unlock Shotgun: 8 pellets, close range', icon: '🔫' },
  { id: 'weapon_mg42', name: 'MG-42', desc: 'Unlock LMG: 75-round mag, sustained fire', icon: '🔫' },
  { id: 'weapon_ptrs', name: 'PTRS-41', desc: 'Unlock Anti-Tank Rifle: massive damage', icon: '🔫' },
  { id: 'weapon_raygun', name: 'Rail Gun', desc: 'Unlock Railgun Weapon: explosive splash', icon: '🔫' },

  // --- aoe / special ---
  { id: 'aoe', name: 'Explosive Rounds', desc: 'Bullets explode on hit', icon: '💥' },
  { id: 'deathaura', name: 'Death Touch', desc: 'Zombies that get close die', icon: '☠' },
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
