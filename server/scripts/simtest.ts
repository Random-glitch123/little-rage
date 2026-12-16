import {
  GameSim,
  TICK_DT,
  TIERS,
  circleClearOfWalls,
  difficultyMultiplier,
  generateDungeon,
  MAP_H,
  MAP_W,
  strengthMultiplier,
  tierWeights,
  endlessClusterRate,
  TECH_MAP,
  TECH_NODES,
  TECH_DROP_CHANCE,
  TECH_DROP_CHANCE_SCAVENGER,
  TURRET_DEFS,
  LOOT_MIN_WORKSHOP_DIST,
  LOOT_SCRAP_AMOUNT,
  LOOT_MEDKIT_AMOUNT,
} from '../../shared/src/index';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
}

function flood(tiles: Uint8Array, startX: number, startY: number): number {
  const seen = new Uint8Array(tiles.length);
  const q = new Int32Array(tiles.length);
  let head = 0;
  let tail = 0;
  const s = startY * MAP_W + startX;
  if (!tiles[s]) return 0;
  seen[s] = 1;
  q[tail++] = s;
  while (head < tail) {
    const idx = q[head++];
    const x = idx % MAP_W;
    const y = (idx / MAP_W) | 0;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy) continue;
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
        const n = ny * MAP_W + nx;
        if (seen[n] || !tiles[n]) continue;
        seen[n] = 1;
        q[tail++] = n;
      }
    }
  }
  let count = 0;
  for (let i = 0; i < seen.length; i++) if (seen[i]) count++;
  return count;
}

function floorCount(tiles: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < tiles.length; i++) if (tiles[i]) n++;
  return n;
}

/** Count separate trail openings crossing a ring around the workshop. */
function ringBranches(d: ReturnType<typeof generateDungeon>, radiusTiles: number): number {
  const cx = d.workshop.x / 32;
  const cy = d.workshop.y / 32;
  const samples = 720;
  const open: boolean[] = [];
  for (let i = 0; i < samples; i++) {
    const a = (i / samples) * Math.PI * 2;
    const tx = Math.floor(cx + Math.cos(a) * radiusTiles);
    const ty = Math.floor(cy + Math.sin(a) * radiusTiles);
    open.push(tx >= 0 && ty >= 0 && tx < MAP_W && ty < MAP_H && d.tiles[ty * MAP_W + tx] !== 0);
  }
  let runs = 0;
  for (let i = 0; i < samples; i++) {
    if (open[i] && !open[(i + samples - 1) % samples]) runs++;
  }
  return runs;
}

// ---- 1. dungeon generation / connectivity -------------------------------
for (const seed of [1, 42, 1234, 9001]) {
  const d = generateDungeon(seed);
  const startX = Math.floor(d.workshop.x / 32);
  const startY = Math.floor(d.workshop.y / 32);
  const reachable = flood(d.tiles, startX, startY);
  const total = floorCount(d.tiles);
  check(
    `dungeon seed ${seed} fully connected`,
    reachable === total,
    `${reachable}/${total} floor tiles reachable; ${d.rooms.length} rooms; ${d.spawns.length} spawn zones`,
  );
  check(`dungeon seed ${seed} has spawn zones`, d.spawns.length >= 3, `${d.spawns.length}`);
  check(
    `dungeon seed ${seed} workshop is a large chamber`,
    d.rooms[d.workshop.roomIndex].w >= 19 && d.rooms[d.workshop.roomIndex].h >= 19,
  );
  const branches = ringBranches(d, 18);
  check(
    `dungeon seed ${seed} has 7+ trail branches from the workshop`,
    branches >= 7,
    `${branches} branches`,
  );
}

// ---- 2. strength scaling ------------------------------------------------
check('strength at 0s = 1.0x', Math.abs(strengthMultiplier(0) - 1) < 1e-9);
check('strength at 60s = 1.06x', Math.abs(strengthMultiplier(60) - 1.06) < 1e-9);
check('strength at 600s = 1.6x', Math.abs(strengthMultiplier(600) - 1.6) < 1e-9);
check('strength cap at 10x', strengthMultiplier(60 * 500) === 10);
check(
  'scarier tiers unlock later',
  tierWeights(3).fast === 0 &&
    tierWeights(4).fast > 0 &&
    tierWeights(5).baby === 0 &&
    tierWeights(6).baby > 0 &&
    tierWeights(8).mutated === 0 &&
    tierWeights(9).mutated > 0 &&
    tierWeights(12).radioactive === 0 &&
    tierWeights(13).radioactive > 0,
);
check(
  'endless cluster rate is much gentler',
  Math.abs(endlessClusterRate(0, 1) - 0.11) < 1e-9 &&
    endlessClusterRate(600, 1) < 0.13,
);

// ---- 3. difficulty scaling ---------------------------------------------
const diffs = [1, 2, 3, 4, 5, 6].map((n) => difficultyMultiplier(n));
check(
  'difficulty solo 0.8 then +0.15/player',
  Math.abs(diffs[0] - 0.8) < 1e-9 &&
    Math.abs(diffs[1] - 0.95) < 1e-9 &&
    Math.abs(diffs[2] - 1.1) < 1e-9 &&
    Math.abs(diffs[5] - 1.55) < 1e-9,
  diffs.map((d) => d.toFixed(2)).join(', '),
);

// ---- 4. tech prerequisites enforced ------------------------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  const bot = sim.players.get('bot')!;
  sim.tech.points = 20;
  const homeX = bot.x;
  const homeY = bot.y;
  bot.x = sim.workshop.x + 600;
  bot.y = sim.workshop.y;
  check(
    'research is rejected away from the workshop',
    sim.unlockTech('bot', 'man1') === false && !sim.hasTech('man1'),
  );
  bot.x = homeX;
  bot.y = homeY;
  const bad = sim.unlockTech('bot', 'man2');
  check('cannot unlock child node before parent', bad === false);
  const good = sim.unlockTech('bot', 'man1');
  const after = sim.unlockTech('bot', 'man2');
  check('unlock parent then child', good === true && after === true);
  check('tech points deducted', sim.tech.points === 20 - (TECH_MAP.man1.cost + TECH_MAP.man2.cost));
  check('workshop upgrade node raises workshop level', (() => {
    sim.unlockTech('bot', 'ws1');
    return sim.workshop.level === 2 && sim.workshop.maxHp >= 6000;
  })());
}

// ---- 5. turret unlock + placement + auto targeting ---------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  const me = sim.players.get('bot')!;
  sim.tech.points = 10;
  check('auto turret locked until tech', sim.buildTurret('bot', 'auto', me.x + 90, me.y) === false);
  sim.unlockTech('bot', 'auto1');
  me.scrap = 5000;
  const built = sim.buildTurret('bot', 'auto', me.x + 90, me.y);
  check('auto turret builds after tech + cost', built === true);

  const anySim = sim as unknown as {
    spawnOne: (zone?: number, spread?: number) => void;
    zombies: Map<number, { id: number; x: number; y: number; hp: number; maxHp: number }>;
    turrets: Map<number, { targetId: number | null; angle: number; x: number; y: number }>;
  };
  anySim.spawnOne(0, 10);
  const turret = Array.from(anySim.turrets.values())[0];
  const z = Array.from(anySim.zombies.values())[0];
  if (z) {
    z.x = turret.x + 120;
    z.y = turret.y;
    z.hp = 1e6;
    z.maxHp = 1e6;
  }
  for (let i = 0; i < 30; i++) sim.tick(TICK_DT);
  check('auto turret acquires a target', turret.targetId !== null, `target=${turret.targetId}`);
}

// ---- 5b. zombie spawns always stand on open floor -----------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42, gameMode: 'endless' });
  const anySim = sim as unknown as {
    spawnOne: (zone?: number, spread?: number) => void;
    zombies: Map<number, { x: number; y: number; tier: keyof typeof TIERS }>;
  };
  const zones = sim.map.spawns.length;
  for (let i = 0; i < 240; i++) anySim.spawnOne(i % zones, i % 3 === 0 ? 160 : 55);
  const list = Array.from(anySim.zombies.values());
  const badZones = sim.map.spawns.filter(
    (s) => !circleClearOfWalls(sim.map, s.x, s.y, TIERS.normal.radius),
  );
  const bad = list.filter((z) => !circleClearOfWalls(sim.map, z.x, z.y, TIERS[z.tier].radius));
  check('spawn zones are clear of walls', badZones.length === 0, `${badZones.length} bad zones`);
  check(
    'every spawned zombie stands in open floor',
    list.length > 0 && bad.length === 0,
    `${bad.length} bad of ${list.length}`,
  );
}

// ---- 5c. world loot spawns away from the workshop, on open floor --------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42, gameMode: 'endless' });
  const anySim = sim as unknown as {
    pickups: { id: number; x: number; y: number; type: string; ttl: number }[];
    decayPickups: (dt: number) => void;
  };
  const list = anySim.pickups;
  const ws = sim.workshop;
  const badFloor = list.filter((p) => !circleClearOfWalls(sim.map, p.x, p.y, 14));
  const tooClose = list.filter(
    (p) => Math.hypot(p.x - ws.x, p.y - ws.y) < LOOT_MIN_WORKSHOP_DIST - 1,
  );
  check('world loot spawns on open floor', list.length >= 8 && badFloor.length === 0, `${list.length} caches, ${badFloor.length} blocked`);
  check(
    'world loot stays away from the workshop',
    tooClose.length === 0,
    `${tooClose.length} too close`,
  );
  check(
    'world loot has several cache kinds',
    new Set(list.map((p) => p.type)).size >= 3,
    [...new Set(list.map((p) => p.type))].join(', '),
  );
  const me = sim.players.get('bot')!;
  const place = (type: 'scrap' | 'medkit' | 'tech' | 'ammo') => {
    anySim.pickups = [{ id: 9000, x: me.x, y: me.y, type, ttl: 30 }];
  };
  const scrapBefore = me.scrap;
  place('scrap');
  anySim.decayPickups(TICK_DT);
  check('scrap cache grants scrap', me.scrap === scrapBefore + LOOT_SCRAP_AMOUNT, `+${me.scrap - scrapBefore}`);
  me.hp = 40;
  place('medkit');
  anySim.decayPickups(TICK_DT);
  check('medkit cache heals', me.hp === 40 + LOOT_MEDKIT_AMOUNT, `hp=${me.hp}`);
  me.mag = 1;
  place('ammo');
  anySim.decayPickups(TICK_DT);
  check('ammo cache refills the magazine', me.mag === 8, `mag=${me.mag}`);
  const tpBefore = sim.tech.points;
  place('tech');
  anySim.decayPickups(TICK_DT);
  check('tech cache grants a tech point', sim.tech.points === tpBefore + 1, `tp=${sim.tech.points}`);
}


// ---- 5d. expanded tech tree and its effects ------------------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  const me = sim.players.get('bot')!;
  const anySim = sim as unknown as {
    maxHpFor: (p: unknown) => number;
    magSizeFor: (p: unknown) => number;
    reloadTime: () => number;
    fireInterval: () => number;
    damageMult: () => number;
    pickupRadius: () => number;
    scrapMult: () => number;
    lootTtl: () => number;
    techDropChance: () => number;
    workshopLampRadius: () => number;
    repairDiscount: () => number;
    turretDamageMult: (def: (typeof TURRET_DEFS)[keyof typeof TURRET_DEFS]) => number;
    turretRangeMult: (def: (typeof TURRET_DEFS)[keyof typeof TURRET_DEFS]) => number;
    turretFireRateMult: (def: (typeof TURRET_DEFS)[keyof typeof TURRET_DEFS]) => number;
    updateWorkshopRegen: (dt: number) => void;
    updateZombies: (dt: number) => void;
    spawnOne: () => void;
    damagePlayer: (p: unknown, dmg: number) => void;
    decayPickups: (dt: number) => void;
    pickups: { id: number; x: number; y: number; type: 'scrap' | 'medkit' | 'ammo' | 'tech'; ttl: number }[];
    lastWorkshopHitAt: number;
    rollLootType: () => string;
  };

  check(
    'tech drop odds doubled (10% base / 20% Scavenger)',
    TECH_DROP_CHANCE === 0.1 &&
      TECH_DROP_CHANCE_SCAVENGER === 0.2 &&
      Math.abs(anySim.techDropChance() - 0.1) < 1e-9,
  );

  sim.tech.points = 300;
  me.hp = 100;
  me.mag = 8;
  const chain = [
    'man1', 'man2', 'man3', 'man4', 'man5', 'man6',
    'auto1', 'auto2', 'auto3', 'auto4', 'auto5', 'auto6',
    'ws1', 'ws2', 'ws3', 'ws4', 'ws5',
    'pl1', 'pl2', 'pl3', 'pl4', 'pl5',
    'ut1', 'ut2', 'ut3', 'ut4',
  ];
  const unlocked = chain.map((id) => sim.unlockTech('bot', id));
  check(
    'all expanded tech nodes research in prerequisite order',
    unlocked.every(Boolean) && chain.length === TECH_NODES.length - 1,
    chain.filter((_, i) => !unlocked[i]).join(',') +
      ` (${unlocked.filter(Boolean).length}/${chain.length})`,
  );
  check(
    'expanded tree costs the expected tech points',
    sim.tech.points === 300 - 124,
    `${sim.tech.points}`,
  );
  check(
    'player tech raises HP, magazine, fire rate and damage',
    Math.abs(me.hp - 155) < 1e-9 &&
      Math.abs(anySim.maxHpFor(me) - 205) < 1e-9 &&
      anySim.magSizeFor(me) === 12 &&
      Math.abs(anySim.reloadTime() - 1.9 * 0.75) < 1e-9 &&
      Math.abs(anySim.fireInterval() - 1 / (1.55 * 1.3)) < 1e-9 &&
      Math.abs(anySim.damageMult() - 1.15 * 1.25) < 1e-9,
    `hp=${me.hp} maxHp=${anySim.maxHpFor(me)} mag=${anySim.magSizeFor(me)}`,
  );
  check(
    'utility and workshop tech improve their stats',
    Math.abs(anySim.pickupRadius() - 44 * 1.4) < 1e-9 &&
      Math.abs(anySim.lootTtl() - 150 * 1.6) < 1e-9 &&
      Math.abs(anySim.scrapMult() - 1.3) < 1e-9 &&
      Math.abs(anySim.techDropChance() - 0.2) < 1e-9 &&
      Math.abs(anySim.workshopLampRadius() - 720 * 1.45) < 1e-9 &&
      Math.abs(anySim.repairDiscount() - 0.65) < 1e-9,
  );
  check(
    'late turret tech applies only to the right branch',
    Math.abs(anySim.turretDamageMult(TURRET_DEFS.manual) - 1.35) < 1e-9 &&
      Math.abs(anySim.turretDamageMult(TURRET_DEFS.auto_arc) - 1.35) < 1e-9 &&
      Math.abs(anySim.turretRangeMult(TURRET_DEFS.auto) - 1.15) < 1e-9 &&
      Math.abs(anySim.turretFireRateMult(TURRET_DEFS.auto) - 1.25) < 1e-9 &&
      anySim.turretRangeMult(TURRET_DEFS.manual) === 1 &&
      anySim.turretFireRateMult(TURRET_DEFS.manual) === 1,
  );

  const origRandom = Math.random;
  const cacheKinds: string[] = [];
  try {
    for (const roll of [0.2, 0.7, 0.99]) {
      Math.random = () => roll;
      cacheKinds.push(anySim.rollLootType());
    }
  } finally {
    Math.random = origRandom;
  }
  check(
    'Salvage Drones doubles the tech-cache share without starving other caches',
    cacheKinds.join(',') === 'tech,medkit,ammo',
    cacheKinds.join(','),
  );

  const scrapBefore = me.scrap;
  anySim.pickups = [{ id: 9901, x: me.x, y: me.y, type: 'scrap', ttl: 30 }];
  anySim.decayPickups(TICK_DT);
  check(
    'Deep Pockets boosts scrap caches by 30%',
    me.scrap - scrapBefore === Math.round(LOOT_SCRAP_AMOUNT * 1.3),
    `+${me.scrap - scrapBefore}`,
  );
  me.mag = 1;
  anySim.pickups = [{ id: 9902, x: me.x, y: me.y, type: 'ammo', ttl: 30 }];
  anySim.decayPickups(TICK_DT);
  check('Rapid Fire Drill refills the expanded 12-round magazine', me.mag === 12, `mag=${me.mag}`);

  sim.workshop.hp = 1000;
  anySim.lastWorkshopHitAt = -999;
  anySim.updateWorkshopRegen(1);
  check(
    'Auto-Repair Crew repairs the workshop after a quiet spell',
    Math.abs(sim.workshop.hp - 1012) < 1e-9,
    `hp=${sim.workshop.hp}`,
  );

  anySim.spawnOne();
  const z = Array.from(sim.zombies.values())[0];
  if (z) {
    z.x = sim.workshop.x + 82 + z.radius + 4;
    z.y = sim.workshop.y;
    z.speed = 0;
    z.vx = 0;
    z.vy = 0;
    z.damage = 100;
    z.hp = 1e6;
    z.maxHp = 1e6;
    z.attackCd = 0;
    z.retarget = 0;
    z.targetPlayer = null;
  }
  const wsBefore = sim.workshop.hp;
  anySim.updateZombies(0.001);
  check(
    'Blast Walls cuts workshop damage by 25%',
    !!z && Math.abs(wsBefore - sim.workshop.hp - 63.75) < 0.05,
    `dealt ${(wsBefore - sim.workshop.hp).toFixed(2)}`,
  );

  me.hp = 1;
  me.invulnUntil = 0;
  anySim.damagePlayer(me, 10);
  check(
    'Adrenaline shortens respawn by 2 seconds',
    me.dead && Math.abs(me.respawnAt - sim.t - 4) < 1e-9,
    `respawn in ${(me.respawnAt - sim.t).toFixed(2)}s`,
  );
}

// ---- 5e. Automated Cradle / Siege Rounds behaviour -----------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  const me = sim.players.get('bot')!;
  const anySim = sim as unknown as { spawnOne: () => void };
  sim.tech.points = 100;
  me.scrap = 5000;
  const manualOrder = ['man1', 'man2', 'man3', 'man4', 'man5'];
  check(
    'manual branch tech unlocks in order',
    manualOrder.every((id) => sim.unlockTech('bot', id)),
  );
  check('manual turret builds for cradle test', sim.buildTurret('bot', 'manual', me.x + 90, me.y));
  const turret = Array.from(sim.turrets.values())[0];
  anySim.spawnOne();
  const z = Array.from(sim.zombies.values())[0];
  if (z && turret) {
    z.x = turret.x + 160;
    z.y = turret.y;
    z.hp = 1e6;
    z.maxHp = 1e6;
    z.speed = 0;
    z.vx = 0;
    z.vy = 0;
    z.retarget = 10;
  }
  const idleHp = z?.hp ?? 0;
  for (let i = 0; i < 90; i++) sim.tick(TICK_DT);
  check(
    'unmanned manual turret stays idle without Automated Cradle',
    !!z && z.hp === idleHp,
    `hp=${z?.hp}`,
  );
  check('Automated Cradle unlocks', sim.unlockTech('bot', 'man6'));
  let firstDelta = 0;
  let firstCd = 0;
  for (let i = 0; i < 90 && z && turret; i++) {
    const before = z.hp;
    sim.tick(TICK_DT);
    if (firstDelta === 0 && z.hp < before) {
      firstDelta = before - z.hp;
      firstCd = turret.fireCd;
    }
  }
  check(
    'Automated Cradle makes unmanned manual turrets fire',
    firstDelta > 0 && !!z && z.hp < idleHp,
    `first hit ${firstDelta.toFixed(2)}`,
  );
  check(
    'Siege Rounds boosts manual turret damage by 35%',
    Math.abs(firstDelta - 40 * 1.35) < 0.01,
    `dealt ${firstDelta.toFixed(2)}`,
  );
  check(
    'Automated Cradle fires at 60% rate',
    firstCd > 0.7 && firstCd <= 0.81,
    `cooldown ${firstCd.toFixed(3)}s`,
  );
}

// ---- 5f. Predictive Tracking / Overclocked Barrels behaviour -------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  const me = sim.players.get('bot')!;
  const anySim = sim as unknown as { spawnOne: () => void };
  sim.tech.points = 100;
  me.scrap = 5000;
  const autoOrder = ['auto1', 'auto2', 'auto3', 'auto4', 'auto5', 'auto6'];
  check(
    'automatic branch tech unlocks in order',
    autoOrder.every((id) => sim.unlockTech('bot', id)),
  );
  check('auto turret builds for range test', sim.buildTurret('bot', 'auto', me.x + 90, me.y));
  const turret = Array.from(sim.turrets.values())[0];
  anySim.spawnOne();
  const z = Array.from(sim.zombies.values())[0];
  if (z && turret) {
    const dx = sim.workshop.x - turret.x;
    const dy = sim.workshop.y - turret.y;
    const len = Math.hypot(dx, dy) || 1;
    z.x = turret.x + (dx / len) * 540;
    z.y = turret.y + (dy / len) * 540;
    z.hp = 1e6;
    z.maxHp = 1e6;
    z.speed = 0;
    z.vx = 0;
    z.vy = 0;
    z.retarget = 10;
  }
  let firstDelta = 0;
  let firstCd = 0;
  for (let i = 0; i < 150 && z && turret; i++) {
    const before = z.hp;
    sim.tick(TICK_DT);
    if (firstDelta === 0 && z.hp < before) {
      firstDelta = before - z.hp;
      firstCd = turret.fireCd;
    }
  }
  check(
    'Predictive Tracking extends auto turret range past 500px',
    firstDelta > 0,
    `dealt ${firstDelta.toFixed(2)} at 540px`,
  );
  check(
    'Overclocked Barrels boosts auto turret damage by 35%',
    Math.abs(firstDelta - 30 * 1.35) < 0.01,
    `dealt ${firstDelta.toFixed(2)}`,
  );
  check(
    'Predictive Tracking boosts auto turret fire rate by 25%',
    firstCd > 0 && Math.abs(firstCd - 1 / (3 * 1.25)) < 0.001,
    `cooldown ${firstCd.toFixed(3)}s`,
  );
}

// ---- 5g. zombies prioritise the workshop over players --------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  const me = sim.players.get('bot')!;
  me.invulnUntil = 0;
  const anySim = sim as unknown as {
    spawnOne: () => void;
    chooseZombieTarget: (z: unknown) => void;
    updateZombies: (dt: number) => void;
  };
  anySim.spawnOne();
  const z = Array.from(sim.zombies.values())[0];
  if (z) {
    z.x = sim.workshop.x + 100;
    z.y = sim.workshop.y;
    z.speed = 0;
    z.vx = 0;
    z.vy = 0;
    z.hp = 1e6;
    z.maxHp = 1e6;
    z.damage = 100;
    z.attackCd = 0;
    z.retarget = 0;
    z.targetPlayer = null;
    me.x = z.x + 50;
    me.y = z.y;
    me.hp = 150;
    anySim.chooseZombieTarget(z);
    const lockedOn = z.targetPlayer;
    const wsBefore = sim.workshop.hp;
    const meBefore = me.hp;
    anySim.updateZombies(0.001);
    check(
      'zombie at the workshop ignores a nearby survivor',
      lockedOn === null && z.targetPlayer === null,
      `target=${z.targetPlayer}`,
    );
    check(
      'zombie at the workshop damages the workshop, not the survivor',
      Math.abs(wsBefore - sim.workshop.hp - 100 * 0.85) < 0.01 && me.hp === meBefore,
      `ws dealt ${(wsBefore - sim.workshop.hp).toFixed(1)}, player lost ${meBefore - me.hp}`,
    );

    z.x = sim.workshop.x + 400;
    z.y = sim.workshop.y;
    me.x = z.x + 50;
    me.y = z.y;
    me.hp = 150;
    z.attackCd = 0;
    z.targetPlayer = null;
    anySim.chooseZombieTarget(z);
    check(
      'zombie away from the workshop still swipes at a survivor within reach',
      z.targetPlayer === me.id,
      `target=${z.targetPlayer}`,
    );
  }
}

// ---- 6. friendly fire is 20% -------------------------------------------
{
  const sim = new GameSim('solo', [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ], { seed: 42 });
  const a = sim.players.get('a')!;
  const b = sim.players.get('b')!;
  a.x = sim.workshop.x - 60;
  a.y = sim.workshop.y + 120;
  b.x = sim.workshop.x + 60;
  b.y = sim.workshop.y + 120;
  a.angle = 0;
  a.invulnUntil = 0;
  b.invulnUntil = 0;
  const before = b.hp;
  sim.setInput('a', { moveX: 0, moveY: 0, angle: 0, fire: true });
  for (let i = 0; i < 20; i++) sim.tick(TICK_DT);
  const dealt = before - b.hp;
  check(
    'friendly fire deals ~20% of 95 damage',
    Math.abs(dealt - 19) < 2,
    `dealt ${dealt.toFixed(1)}`,
  );
}

// ---- 7. wave mode completes and wins after target waves ----------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], {
    seed: 7,
    gameMode: 'wave',
    targetWaves: 5,
  });
  const anySim = sim as unknown as {
    damageZombie: (z: { hp: number }, dmg: number, owner?: string) => void;
    zombies: Map<number, { hp: number }>;
  };
  let sawWaveStart = false;
  let sawWaveEnd = false;
  for (let i = 0; i < 30 * 240 && sim.phase !== 'gameover'; i++) {
    sim.tick(TICK_DT);
    for (const z of Array.from(anySim.zombies.values())) anySim.damageZombie(z, 1e9, 'bot');
    if (sim.events.some((e) => e.k === 'wave_start')) sawWaveStart = true;
    if (sim.events.some((e) => e.k === 'wave_end')) sawWaveEnd = true;
  }
  check('wave mode reaches victory after target waves', sim.victory && sim.phase === 'gameover', `phase=${sim.phase} wave=${sim.wave}`);
  check('wave start and end events emitted', sawWaveStart && sawWaveEnd);
}

// ---- 8. endless mode spawns continuously, no wave timer ----------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], {
    seed: 9,
    gameMode: 'endless',
  });
  let spawned = 0;
  for (let i = 0; i < 30 * 40; i++) {
    sim.tick(TICK_DT);
    spawned = Math.max(spawned, sim.zombies.size);
  }
  check('endless starts active with no waves', sim.phase !== 'prep' && sim.wave === 0, `phase=${sim.phase}`);
  check('endless spawns a controlled continuous horde', spawned > 8 && spawned <= 20, `max alive ${spawned}`);
  check('endless has no victory', sim.victory === false);
}

// ---- 9. 600 zombie cap ------------------------------------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 11, gameMode: 'endless' });
  const anySim = sim as unknown as { spawnOne: () => void };
  for (let i = 0; i < 900; i++) anySim.spawnOne();
  check('zombie population capped at 600', sim.zombies.size <= 600, `${sim.zombies.size}`);
}

// ---- 10. snapshot includes expected fields ----------------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  for (let i = 0; i < 10; i++) sim.tick(TICK_DT);
  const snap = sim.snapshotFor('bot');
  check(
    'snapshot is complete',
    !!snap.workshop && !!snap.tech && Array.isArray(snap.players) && Array.isArray(snap.turrets) && snap.you === 'bot',
  );
}

void MAP_H;

console.log(failures === 0 ? '\nALL SIM TEST CHECKS PASSED' : `\n${failures} SIM TEST CHECK(S) FAILED`);
if (failures > 0) process.exit(1);
