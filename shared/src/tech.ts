import type { TechBranch, TechNodeDef } from './types';

export const TECH_NODES: TechNodeDef[] = [
  {
    id: 'core',
    name: 'WORKSHOP CORE',
    desc: 'The heart of the defence. All technology branches grow from here.',
    branch: 'workshop',
    cost: 0,
    requires: [],
    x: 0.5,
    y: 0.5,
    icon: '◈',
  },

  // Manual branch (left)
  {
    id: 'man1',
    name: 'BOLT ACTION',
    desc: 'Unlocks the Manual turret. Aim it yourself with E.',
    branch: 'manual',
    cost: 1,
    requires: ['core'],
    x: 0.14,
    y: 0.16,
    icon: '⌖',
  },
  {
    id: 'man2',
    name: 'HEAVY MOUNT',
    desc: 'Unlocks the Heavy Manual turret. Slow, brutal rounds.',
    branch: 'manual',
    cost: 2,
    requires: ['man1'],
    x: 0.14,
    y: 0.37,
    icon: '▣',
  },
  {
    id: 'man3',
    name: 'PRESSURISED OIL',
    desc: 'Unlocks the Flame Manual turret. Splash burns the horde.',
    branch: 'manual',
    cost: 3,
    requires: ['man2'],
    x: 0.14,
    y: 0.58,
    icon: '♨',
  },
  {
    id: 'man4',
    name: 'TESLA COIL',
    desc: 'Unlocks the Arc Manual turret. Lightning chains between targets.',
    branch: 'manual',
    cost: 4,
    requires: ['man3'],
    x: 0.14,
    y: 0.79,
    icon: 'ϟ',
  },

  // Automatic branch (right)
  {
    id: 'auto1',
    name: 'TRIPWIRE',
    desc: 'Unlocks the Automatic turret. It finds and tracks targets.',
    branch: 'automatic',
    cost: 2,
    requires: ['core'],
    x: 0.86,
    y: 0.16,
    icon: '◎',
  },
  {
    id: 'auto2',
    name: 'SERVO MOUNT',
    desc: 'Unlocks the Heavy Automatic turret.',
    branch: 'automatic',
    cost: 3,
    requires: ['auto1'],
    x: 0.86,
    y: 0.37,
    icon: '◉',
  },
  {
    id: 'auto3',
    name: 'AUTO-IGNITER',
    desc: 'Unlocks the Flame Automatic turret.',
    branch: 'automatic',
    cost: 4,
    requires: ['auto2'],
    x: 0.86,
    y: 0.58,
    icon: '♨',
  },
  {
    id: 'auto4',
    name: 'STORM ENGINE',
    desc: 'Unlocks the Arc Automatic turret.',
    branch: 'automatic',
    cost: 5,
    requires: ['auto3'],
    x: 0.86,
    y: 0.79,
    icon: 'ϟ',
  },

  // Workshop branch (upper centre-left)
  {
    id: 'ws1',
    name: 'REINFORCED WALLS',
    desc: 'Workshop gains +1 level and +1,000 maximum HP.',
    branch: 'workshop',
    cost: 2,
    requires: ['core'],
    x: 0.31,
    y: 0.13,
    icon: '▤',
  },
  {
    id: 'ws2',
    name: 'DAMAGE CONTROL',
    desc: 'Workshop gains +1 level and repairs cost 35% less.',
    branch: 'workshop',
    cost: 3,
    requires: ['ws1'],
    x: 0.31,
    y: 0.31,
    icon: '✚',
  },
  {
    id: 'ws3',
    name: 'FLOODLIGHTS',
    desc: 'Workshop lamp radius increases by 45%.',
    branch: 'workshop',
    cost: 4,
    requires: ['ws2'],
    x: 0.31,
    y: 0.49,
    icon: '✦',
  },

  // Player branch (upper centre-right)
  {
    id: 'pl1',
    name: 'COMBAT DRILLS',
    desc: 'Survivors deal +15% weapon damage.',
    branch: 'player',
    cost: 2,
    requires: ['core'],
    x: 0.69,
    y: 0.13,
    icon: '☠',
  },
  {
    id: 'pl2',
    name: 'SURVIVALIST',
    desc: 'Survivors gain +25 max HP and +10% move speed.',
    branch: 'player',
    cost: 3,
    requires: ['pl1'],
    x: 0.69,
    y: 0.31,
    icon: '♥',
  },

  // Utility branch (bottom centre)
  {
    id: 'ut1',
    name: 'BRIGHTER BEAM',
    desc: 'Flashlight radius increased by 25%.',
    branch: 'utility',
    cost: 1,
    requires: ['core'],
    x: 0.43,
    y: 0.82,
    icon: '◐',
  },
  {
    id: 'ut2',
    name: 'SCAVENGER',
    desc: 'Tech point drops rise from 5% to 10% per kill.',
    branch: 'utility',
    cost: 2,
    requires: ['ut1'],
    x: 0.57,
    y: 0.82,
    icon: '⚙',
  },
];

export const TECH_MAP: Record<string, TechNodeDef> = Object.fromEntries(
  TECH_NODES.map((n) => [n.id, n]),
);

export const TECH_BRANCH_COLORS: Record<TechBranch, string> = {
  manual: '#ff5a4a',
  automatic: '#ffb347',
  workshop: '#ff7d6b',
  player: '#7dffb0',
  utility: '#6fb8ff',
};

export const TECH_BRANCH_LABELS: Record<TechBranch, string> = {
  manual: 'MANUAL TURRETS',
  automatic: 'AUTOMATIC TURRETS',
  workshop: 'WORKSHOP',
  player: 'SURVIVOR',
  utility: 'UTILITY',
};

export function techAvailable(node: TechNodeDef, unlocked: Set<string>): boolean {
  if (unlocked.has(node.id)) return false;
  return node.requires.every((id) => unlocked.has(id));
}
