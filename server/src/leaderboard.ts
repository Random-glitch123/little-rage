import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { GameMode, LeaderboardEntry } from '../../shared/src/index';

const MAX_ENTRIES = 200;
const FILE = process.env.LEADERBOARD_FILE || path.resolve(process.cwd(), 'data/leaderboard.json');

let entries: LeaderboardEntry[] = load();

function load(): LeaderboardEntry[] {
  try {
    const raw = JSON.parse(readFileSync(FILE, 'utf8')) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((e): e is LeaderboardEntry => {
        const v = e as Partial<LeaderboardEntry>;
        return (
          !!v &&
          typeof v.name === 'string' &&
          (v.mode === 'wave' || v.mode === 'endless') &&
          typeof v.time === 'number' &&
          typeof v.wave === 'number' &&
          typeof v.kills === 'number'
        );
      })
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

function save(): void {
  try {
    mkdirSync(path.dirname(FILE), { recursive: true });
    writeFileSync(FILE, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    /* leaderboard is best-effort */
  }
}

function sortEntries(list: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...list].sort((a, b) => {
    if (a.mode !== b.mode) return a.mode === 'wave' ? -1 : 1;
    if (a.mode === 'endless') return b.time - a.time || b.kills - a.kills;
    if (a.victory !== b.victory) return a.victory ? -1 : 1;
    return b.wave - a.wave || a.time - b.time || b.kills - a.kills;
  });
}

export function addToLeaderboard(entry: LeaderboardEntry): void {
  entries.push(entry);
  entries = sortEntries(entries).slice(0, MAX_ENTRIES);
  save();
}

export function getLeaderboard(mode?: GameMode, limit = 50): LeaderboardEntry[] {
  const n = Math.max(1, Math.min(100, Math.floor(limit || 50)));
  const filtered = mode ? entries.filter((e) => e.mode === mode) : entries;
  return sortEntries(filtered).slice(0, n);
}
