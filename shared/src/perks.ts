export interface PerkDef {
  id: string;
  name: string;
  cost: number;
  color: number;
  desc: string;
  short: string;
}

export const PERKS: PerkDef[] = [
  {
    id: 'juggernog',
    name: 'Juggernog',
    cost: 2500,
    color: 0xff5252,
    desc: 'Max health 100 → 250',
    short: 'JUG',
  },
  {
    id: 'speedcola',
    name: 'Speed Cola',
    cost: 3000,
    color: 0x5ce65c,
    desc: 'Reload twice as fast',
    short: 'SPD',
  },
  {
    id: 'quickrevive',
    name: 'Quick Revive',
    cost: 1500,
    color: 0x5cc8ff,
    desc: 'Auto-revive once when downed',
    short: 'QR',
  },
  {
    id: 'doubletap',
    name: 'Double Tap',
    cost: 2000,
    color: 0xffc400,
    desc: 'Fire rate +33%',
    short: 'DT',
  },
];

export const PERK_MAP: Record<string, PerkDef> = Object.fromEntries(
  PERKS.map((p) => [p.id, p]),
);

export const JUGG_HEALTH = 150;
export const DOUBLE_TAP_MULT = 1.33;
export const SPEED_COLA_RELOAD_MULT = 2;
