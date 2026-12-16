import {
  GameSim,
  TICK_DT,
  TIERS,
  TURRET_DEFS,
  TURRET_ORDER,
  TECH_MAP,
  TECH_NODES,
  TECH_DROP_CHANCE,
  TECH_DROP_CHANCE_SCAVENGER,
  LOOT_MIN_WORKSHOP_DIST,
  LOOT_SCRAP_AMOUNT,
  LOOT_MEDKIT_AMOUNT,
  MEDKIT_COST,
  MEDKIT_HEAL,
  WALL_COST,
  WALL_HP,
  WALL_LENGTH,
  WALL_THICKNESS,
  MAX_WALLS,
  START_SCRAP,
  REPAIR_COST,
  REPAIR_AMOUNT,
  FIX_KIT_COST,
  WORKSHOP_UPGRADE_COST,
  WORKSHOP_HP_PER_LEVEL,
  WORKSHOP_INTERACT_RANGE,
  TURRET_REPAIR_COST,
  TURRET_REMOVE_REFUND,
  PLAYER_RADIUS,
  activePlatformCount,
  activeTurretPlatforms,
  turretPlatforms,
  turretTechDamageMult,
  circleClearOfWalls,
  collideWallCircle,
  difficultyMultiplier,
  generateDungeon,
  MAP_H,
  MAP_W,
  waveStrengthMultiplier,
  endlessStrengthMultiplier,
  waveZombieCount,
  endlessClusterRate,
  endlessClusterSize,
  tierWeights,
  wallAngleForPlayer,
  type TurretType,
} from '../../shared/src/index';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
}

interface Z {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  tier: keyof typeof TIERS;
  speed: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  attackCd: number;
  retarget: number;
  targetPlayer: string | null;
}

interface T {
  id: number;
  owner: string;
  type: TurretType;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  fireCd: number;
  operator: string | null;
  targetId: number | null;
  firing: boolean;
}

interface W {
  id: number;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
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

/** Find a floor point at roughly `radius` from the workshop for wall tests. */
function clearPointNearWorkshop(
  sim: GameSim,
  radius: number,
  clearance = 18,
): { x: number; y: number } | null {
  const ws = sim.workshop;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const x = Math.round(ws.x + Math.cos(a) * radius);
    const y = Math.round(ws.y + Math.sin(a) * radius);
    if (circleClearOfWalls(sim.map, x, y, clearance)) return { x, y };
  }
  return null;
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

// ---- 2. wave / endless scaling helpers ----------------------------------
check(
  'wave strength +25% every 3 waves (waves 1-3 = 1x, 4-6 = 1.25x, 7-9 = 1.5x)',
  waveStrengthMultiplier(1) === 1 &&
    waveStrengthMultiplier(2) === 1 &&
    waveStrengthMultiplier(3) === 1 &&
    waveStrengthMultiplier(4) === 1.25 &&
    waveStrengthMultiplier(6) === 1.25 &&
    waveStrengthMultiplier(7) === 1.5 &&
    waveStrengthMultiplier(10) === 1.75,
  `${[1, 3, 4, 6, 7, 10].map((w) => `${w}:${waveStrengthMultiplier(w)}`).join(' ')}`,
);
check(
  'wave strength caps at 10x',
  waveStrengthMultiplier(108) === 9.75 && waveStrengthMultiplier(109) === 10 && waveStrengthMultiplier(500) === 10,
);
check(
  'endless strength +25% every 3 minutes, capped at 10x',
  endlessStrengthMultiplier(0) === 1 &&
    endlessStrengthMultiplier(179) === 1 &&
    endlessStrengthMultiplier(180) === 1.25 &&
    endlessStrengthMultiplier(360) === 1.5 &&
    endlessStrengthMultiplier(6480) === 10,
  `${[0, 180, 360, 6480].map((t) => `${t}:${endlessStrengthMultiplier(t)}`).join(' ')}`,
);
check(
  'wave zombie count grows +25% of round one per wave',
  waveZombieCount(1, 1) === 10 &&
    waveZombieCount(2, 1) === 13 &&
    waveZombieCount(3, 1) === 15 &&
    waveZombieCount(4, 1) === 18 &&
    waveZombieCount(5, 1) === 20 &&
    waveZombieCount(1, 2) === 20 &&
    waveZombieCount(4, 2) === 35,
  `${[1, 2, 3, 4, 5].map((w) => waveZombieCount(w, 1)).join(',')}`,
);
check(
  'endless spawn cadence ramps +25% per minute',
  Math.abs(endlessClusterRate(0, 1) - 0.12) < 1e-9 &&
    Math.abs(endlessClusterRate(60, 1) - 0.15) < 1e-9 &&
    Math.abs(endlessClusterRate(600, 1) - 0.42) < 1e-9 &&
    endlessClusterRate(600, 1) > endlessClusterRate(60, 1) &&
    endlessClusterRate(60, 1) > endlessClusterRate(0, 1),
  `${[0, 60, 600].map((t) => endlessClusterRate(t, 1).toFixed(3)).join(' ')}`,
);
check(
  'endless clusters grow larger over time',
  endlessClusterSize(0, () => 0) === 2 &&
    endlessClusterSize(240, () => 0) === 4 &&
    endlessClusterSize(600, () => 0) === 7 &&
    endlessClusterSize(0, () => 0.999) === 4 &&
    endlessClusterSize(600, () => 0.999) === 9,
  `${endlessClusterSize(0, () => 0)}→${endlessClusterSize(600, () => 0)}`,
);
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
  'difficulty solo 0.8 then +0.15/player',
  (() => {
    const diffs = [1, 2, 3, 4, 5, 6].map((n) => difficultyMultiplier(n));
    return (
      Math.abs(diffs[0] - 0.8) < 1e-9 &&
      Math.abs(diffs[1] - 0.95) < 1e-9 &&
      Math.abs(diffs[2] - 1.1) < 1e-9 &&
      Math.abs(diffs[5] - 1.55) < 1e-9
    );
  })(),
);

// ---- 3. single linear turret tech line + platform/shop nodes -----------
{
  const linear = [
    't_light',
    't_dmg10',
    't_heavy',
    't_flame',
    't_dmg20',
    't_arc',
    't_dmg50',
    't_auto',
    't_dmg70',
  ];
  const chainOk = linear.every((id, i) => {
    const node = TECH_MAP[id];
    if (!node || node.branch !== 'turret') return false;
    const want = i === 0 ? ['core'] : [linear[i - 1]];
    return node.requires.length === 1 && node.requires[0] === want[0];
  });
  check('turret tech is one linear 9-node chain', chainOk, linear.join(' → '));
  check(
    'no old manual/auto turret branches remain',
    ['man1', 'man5', 'man6', 'auto1', 'auto6', 'manual', 'auto', 'manual_heavy', 'auto_arc'].every(
      (id) => !(id in TECH_MAP),
    ),
  );
  check(
    'tech tree has 30 nodes: core + 29 research',
    TECH_NODES.length === 30 && TECH_NODES.filter((n) => n.id !== 'core').length === 29,
    `${TECH_NODES.length} nodes`,
  );
  const totalCost = TECH_NODES.reduce((sum, n) => sum + n.cost, 0);
  check('total research cost is 112 tech points', totalCost === 112, `${totalCost}`);
  check(
    'platform pads unlock in a 3-node chain',
    TECH_MAP.plat1.requires.join() === 'core' &&
      TECH_MAP.plat2.requires.join() === 'plat1' &&
      TECH_MAP.plat3.requires.join() === 'plat2',
  );
  check(
    'medkits, repairs and walls have workshop shop unlock nodes',
    Boolean(TECH_MAP.shop_medkit && TECH_MAP.shop_repair && TECH_MAP.shop_wall) &&
      TECH_MAP.shop_medkit.requires.join() === 'core' &&
      TECH_MAP.shop_repair.requires.join() === 'shop_medkit' &&
      TECH_MAP.shop_wall.requires.join() === 'shop_repair',
  );
  check(
    'four turret types with linear unlocks',
    Object.keys(TURRET_DEFS).length === 4 &&
      TURRET_ORDER.join() === 'light,heavy,flame,arc' &&
      TURRET_DEFS.light.unlock === 't_light' &&
      TURRET_DEFS.heavy.unlock === 't_heavy' &&
      TURRET_DEFS.flame.unlock === 't_flame' &&
      TURRET_DEFS.arc.unlock === 't_arc',
  );
  check(
    'turret damage tech bonuses stack additively to +150%',
    turretTechDamageMult([]) === 1 &&
      Math.abs(turretTechDamageMult(['t_dmg10']) - 1.1) < 1e-9 &&
      Math.abs(turretTechDamageMult(['t_dmg10', 't_dmg20']) - 1.3) < 1e-9 &&
      Math.abs(turretTechDamageMult(['t_dmg10', 't_dmg20', 't_dmg50']) - 1.8) < 1e-9 &&
      Math.abs(turretTechDamageMult(['t_dmg10', 't_dmg20', 't_dmg50', 't_dmg70']) - 2.5) < 1e-9,
  );
}

// ---- 4. tech prerequisites + workshop range enforcement -----------------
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
    sim.unlockTech('bot', 't_light') === false && !sim.hasTech('t_light'),
  );
  bot.x = homeX;
  bot.y = homeY;
  check('cannot unlock child node before parent', sim.unlockTech('bot', 't_dmg10') === false);
  const good = sim.unlockTech('bot', 't_light');
  const after = sim.unlockTech('bot', 't_dmg10');
  check('unlock parent then child', good === true && after === true);
  check(
    'tech points deducted',
    sim.tech.points === 20 - (TECH_MAP.t_light.cost + TECH_MAP.t_dmg10.cost),
  );
  check(
    'workshop tech raises workshop level and max HP',
    (() => {
      sim.unlockTech('bot', 'ws1');
      const afterWs1 = sim.workshop.level === 2 && sim.workshop.maxHp === 6000;
      sim.unlockTech('bot', 'ws2');
      return afterWs1 && sim.workshop.level === 3 && sim.workshop.maxHp === 7000;
    })(),
    `lv=${sim.workshop.level} maxHp=${sim.workshop.maxHp}`,
  );
}

// ---- 5. turret platform helpers -----------------------------------------
{
  const pads = turretPlatforms(0, 0);
  const onRing = pads.every((p) => Math.abs(Math.hypot(p.x, p.y) - 175) <= 1);
  const unique = new Set(pads.map((p) => `${p.x},${p.y}`)).size === pads.length;
  check('8 deterministic turret platforms ring the workshop at 175px', pads.length === 8 && onRing && unique);
  check(
    'base 2 platforms, +2 per platform tech, max 8',
    activePlatformCount([]) === 2 &&
      activePlatformCount(['plat1']) === 4 &&
      activePlatformCount(['plat1', 'plat2']) === 6 &&
      activePlatformCount(['plat1', 'plat2', 'plat3']) === 8 &&
      activeTurretPlatforms(0, 0, []).length === 2 &&
      activeTurretPlatforms(0, 0, ['plat1', 'plat2', 'plat3']).length === 8,
  );
}

// ---- 6. shared scrap, platform-gated turret purchases, walls 3x width ---
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  const me = sim.players.get('bot')!;
  sim.tech.points = 100;
  const ws = sim.workshop;
  const pads = turretPlatforms(ws.x, ws.y);
  const pad0 = pads[0];

  check(
    'turret purchase is locked before research',
    sim.buildTurret('bot', 'light', pad0.x, pad0.y) === false && sim.scrap === START_SCRAP,
  );
  check('light turret research unlocks', sim.unlockTech('bot', 't_light'));
  check(
    'turret builds on a free active platform and spends shared scrap',
    sim.buildTurret('bot', 'light', pad0.x, pad0.y) === true &&
      sim.scrap === START_SCRAP - TURRET_DEFS.light.cost,
    `scrap=${sim.scrap}`,
  );
  const firstTurret = Array.from(sim.turrets.values())[0] as T;
  check('turret has no per-turret level', !('level' in (firstTurret as unknown as object)));
  check(
    'no per-turret upgrade API exists',
    typeof (sim as unknown as Record<string, unknown>).upgradeTurret === 'undefined',
  );
  check(
    'occupied platform rejects a second turret',
    sim.buildTurret('bot', 'light', pad0.x, pad0.y) === false && sim.scrap === 200 && sim.turrets.size === 1,
  );
  check(
    'free platform still needs shared scrap',
    sim.buildTurret('bot', 'light', pads[1].x, pads[1].y) === false && sim.scrap === 200,
  );
  sim.scrap = 1000;
  check(
    'second base platform builds',
    sim.buildTurret('bot', 'light', pads[1].x, pads[1].y) === true && sim.scrap === 700,
  );
  check(
    'locked third platform rejects placement',
    sim.buildTurret('bot', 'light', pads[2].x, pads[2].y) === false &&
      sim.scrap === 700 &&
      sim.turrets.size === 2,
  );
  check('platform tech unlocks two more platforms', (() => {
    sim.unlockTech('bot', 'plat1');
    return activePlatformCount(sim.tech.unlocked) === 4;
  })());
  check(
    'third platform now accepts a turret',
    sim.buildTurret('bot', 'light', pads[2].x, pads[2].y) === true && sim.scrap === 400,
  );
  const homeX = me.x;
  const homeY = me.y;
  me.x = ws.x + 600;
  me.y = ws.y;
  check(
    'cannot buy a turret away from the workshop',
    sim.buildTurret('bot', 'light', pads[3].x, pads[3].y) === false && sim.scrap === 400,
  );
  me.x = homeX;
  me.y = homeY;
  sim.unlockTech('bot', 'plat2');
  sim.unlockTech('bot', 'plat3');
  sim.scrap = 10000;
  let filled = true;
  for (let i = 3; i < 8; i++) {
    filled = sim.buildTurret('bot', 'light', pads[i].x, pads[i].y) && filled;
  }
  check(
    'all 8 platforms can hold turrets with no other turret cap',
    filled && sim.turrets.size === 8 && sim.scrap === 10000 - 5 * TURRET_DEFS.light.cost,
    `turrets=${sim.turrets.size} scrap=${sim.scrap}`,
  );
  check(
    'no ninth turret beyond the eight platforms',
    sim.buildTurret('bot', 'light', ws.x + 400, ws.y + 400) === false && sim.turrets.size === 8,
  );

  // Wall purchases (shop_wall + cost + geometry).
  check(
    'walls require the barricades tech',
    (() => {
      sim.scrap = 1000;
      const spot = clearPointNearWorkshop(sim, 130);
      return !spot || sim.buildWall('bot', spot.x, spot.y) === false;
    })(),
  );
  // Research the shop chain.
  check(
    'shop unlock chain researches',
    sim.unlockTech('bot', 'shop_medkit') &&
      sim.unlockTech('bot', 'shop_repair') &&
      sim.unlockTech('bot', 'shop_wall'),
  );
  const wallSpot = clearPointNearWorkshop(sim, 130);
  sim.scrap = 1000;
  const wallOk = wallSpot ? sim.buildWall('bot', wallSpot.x, wallSpot.y) : false;
  const wall = Array.from(sim.walls.values())[0] as W | undefined;
  check(
    'wall builds and spends shared scrap',
    wallOk && !!wall && sim.walls.size === 1 && sim.scrap === 1000 - WALL_COST,
    `scrap=${sim.scrap}`,
  );
  check(
    'wall geometry is 3x player width, 16px thick, 600 HP',
    WALL_LENGTH === PLAYER_RADIUS * 2 * 3 &&
      WALL_LENGTH === 90 &&
      WALL_THICKNESS === 16 &&
      WALL_HP === 600 &&
      !!wall &&
      wall.hp === 600 &&
      wall.maxHp === 600 &&
      Math.abs(wall.angle - wallAngleForPlayer(me.angle)) < 1e-9,
    `len=${WALL_LENGTH}`,
  );
  const scrapBeforeBad = sim.scrap;
  check(
    'wall cannot be placed inside the workshop footprint',
    sim.buildWall('bot', ws.x + 90, ws.y) === false && sim.scrap === scrapBeforeBad,
  );
  const activePad = pads[0];
  check(
    'wall cannot be placed on a turret platform',
    sim.buildWall('bot', activePad.x + 10, activePad.y + 10) === false &&
      sim.scrap === scrapBeforeBad,
  );
  check(
    'overlapping wall placement is rejected',
    !!wallSpot &&
      sim.buildWall('bot', wallSpot.x, wallSpot.y) === false &&
      sim.scrap === scrapBeforeBad,
  );
  check(
    'wall cap is 40 barricades',
    (() => {
      const anySim = sim as unknown as { walls: Map<number, W> };
      const real = new Map(anySim.walls);
      const baseId = 50000;
      const ws5 = sim.workshop;
      for (let i = 0; i < MAX_WALLS; i++) {
        anySim.walls.set(baseId + i, {
          id: baseId + i,
          x: ws5.x + 900 + i * 40,
          y: ws5.y + 900,
          angle: 0,
          hp: WALL_HP,
          maxHp: WALL_HP,
        });
      }
      sim.scrap = 1000;
      const spot = clearPointNearWorkshop(sim, 150);
      const result = spot ? sim.buildWall('bot', spot.x, spot.y) === false : true;
      anySim.walls = real;
      return result && sim.scrap === 1000;
    })(),
  );

  // Wall collision + zombie attack + repair.
  const ent = { x: 0, y: 3 };
  const hit = collideWallCircle(ent, PLAYER_RADIUS, { x: 0, y: 0, angle: 0 });
  check(
    'barricades collide with a player circle',
    hit && Math.abs(Math.abs(ent.y) - (PLAYER_RADIUS + WALL_THICKNESS / 2)) < 1e-9,
    `y=${ent.y}`,
  );
  const far = { x: 120, y: 0 };
  check(
    'circle away from barricade is untouched',
    collideWallCircle(far, PLAYER_RADIUS, { x: 0, y: 0, angle: 0 }) === false &&
      far.x === 120 &&
      far.y === 0,
  );

  // Remove turret refund from shared scrap; no upgrade path.
  const arcSim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  const arcMe = arcSim.players.get('bot')!;
  arcSim.tech.points = 100;
  for (const id of ['t_light', 't_dmg10', 't_heavy', 't_flame', 't_dmg20', 't_arc', 'plat1']) {
    arcSim.unlockTech('bot', id);
  }
  arcSim.scrap = 5000;
  const arcPads = turretPlatforms(arcSim.workshop.x, arcSim.workshop.y);
  const built: TurretType[] = ['light', 'heavy', 'flame', 'arc'];
  const allBuilt = built.every((type, i) =>
    arcSim.buildTurret('bot', type, arcPads[i].x, arcPads[i].y),
  );
  check(
    '4 turret types can be bought with shared scrap',
    allBuilt &&
      arcSim.turrets.size === 4 &&
      arcSim.scrap === 5000 - (300 + 600 + 800 + 1000),
    `scrap=${arcSim.scrap}`,
  );
  const arcTurret = Array.from(arcSim.turrets.values()).find((t) => t.type === 'arc');
  if (arcTurret) {
    arcMe.x = arcTurret.x;
    arcMe.y = arcTurret.y;
    const beforeSell = arcSim.scrap;
    arcSim.removeTurret('bot', arcTurret.id);
    check(
      'selling a turret refunds 35% to shared scrap',
      arcSim.turrets.size === 3 &&
        arcSim.scrap === beforeSell + Math.round(TURRET_DEFS.arc.cost * TURRET_REMOVE_REFUND),
      `+${arcSim.scrap - beforeSell}`,
    );
  }
}

// ---- 7. manual operation, auto upgrade conversion, damage scaling -------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  const me = sim.players.get('bot')!;
  const ws = sim.workshop;
  sim.tech.points = 100;
  sim.scrap = 5000;
  sim.unlockTech('bot', 't_light');
  sim.unlockTech('bot', 't_dmg10');
  const pad = turretPlatforms(ws.x, ws.y)[0];
  check('light turret builds for operation test', sim.buildTurret('bot', 'light', pad.x, pad.y));
  const anySim = sim as unknown as {
    spawnOne: () => void;
    zombies: Map<number, Z>;
    turrets: Map<number, T>;
  };
  const turret = Array.from(sim.turrets.values())[0] as T;
  anySim.spawnOne();
  const z = Array.from(anySim.zombies.values())[0];
  if (z && turret) {
    // Place the zombie toward the workshop centre so the line of fire is open.
    const dx = ws.x - turret.x;
    const dy = ws.y - turret.y;
    const len = Math.hypot(dx, dy) || 1;
    z.x = turret.x + (dx / len) * 160;
    z.y = turret.y + (dy / len) * 160;
    z.hp = 1e6;
    z.maxHp = 1e6;
    z.speed = 0;
    z.vx = 0;
    z.vy = 0;
    z.retarget = 10;
  }
  for (let i = 0; i < 90; i++) sim.tick(TICK_DT);
  check(
    'unmanned manual turret stays idle before Auto Upgrade',
    !!z && z.hp === 1e6 && turret.targetId === null,
    `hp=${z?.hp}`,
  );

  me.x = turret.x;
  me.y = turret.y + 40;
  sim.action('bot', 'operate');
  check('player can take control of a manual turret', me.operatingTurret === turret.id);
  const aim = Math.atan2((z?.y ?? 0) - turret.y, (z?.x ?? 0) - turret.x);
  sim.setInput('bot', { moveX: 0, moveY: 0, angle: aim, fire: true });
  let firstDelta = 0;
  for (let i = 0; i < 60 && z && firstDelta === 0; i++) {
    const before = z.hp;
    sim.tick(TICK_DT);
    if (z.hp < before) firstDelta = before - z.hp;
  }
  check(
    'operated manual turret fires and applies +10% tech damage',
    Math.abs(firstDelta - 40 * 1.1) < 0.01,
    `dealt ${firstDelta.toFixed(2)}`,
  );
  sim.setInput('bot', { moveX: 0, moveY: 0, angle: aim, fire: false });
  sim.action('bot', 'operate');
  check('player can release a manual turret', me.operatingTurret === null);

  // Unlock the rest of the linear line up to Auto Upgrade.
  me.x = turret.x;
  me.y = turret.y + 40;
  for (const id of ['t_heavy', 't_flame', 't_dmg20', 't_arc', 't_dmg50']) {
    sim.unlockTech('bot', id);
  }
  sim.action('bot', 'operate');
  check('manual operation still works before t_auto', me.operatingTurret === turret.id);
  check('Auto Upgrade researches', sim.unlockTech('bot', 't_auto'));
  check(
    'Auto Upgrade clears manual operators from every turret',
    me.operatingTurret === null && turret.operator === null,
  );
  sim.action('bot', 'operate');
  check('auto turrets cannot be manually operated', me.operatingTurret === null);

  if (z) {
    z.x = turret.x + ((ws.x - turret.x) / Math.hypot(ws.x - turret.x, ws.y - turret.y)) * 160;
    z.y = turret.y + ((ws.y - turret.y) / Math.hypot(ws.x - turret.x, ws.y - turret.y)) * 160;
    z.hp = 1e6;
    z.maxHp = 1e6;
    z.speed = 0;
    z.vx = 0;
    z.vy = 0;
    z.retarget = 10;
  }
  let autoDelta = 0;
  for (let i = 0; i < 150 && z && autoDelta === 0; i++) {
    const before = z.hp;
    sim.tick(TICK_DT);
    if (z.hp < before) autoDelta = before - z.hp;
  }
  check('auto turret acquires and fires on its own', turret.targetId !== null && autoDelta > 0, `target=${turret.targetId}`);
  check(
    'auto turret damage stacks +10% +20% +50% tech = +80%',
    Math.abs(autoDelta - 40 * 1.8) < 0.01,
    `dealt ${autoDelta.toFixed(2)}`,
  );
}

// ---- 8. zombie spawns always stand on open floor -----------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42, gameMode: 'endless' });
  const anySim = sim as unknown as {
    spawnOne: (zone?: number, spread?: number) => void;
    zombies: Map<number, Z>;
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

// ---- 9. world loot spawns away from the workshop, on open floor --------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42, gameMode: 'endless' });
  const anySim = sim as unknown as {
    pickups: { id: number; x: number; y: number; type: 'scrap' | 'medkit' | 'ammo' | 'tech'; ttl: number }[];
    decayPickups: (dt: number) => void;
  };
  const list = anySim.pickups;
  const ws = sim.workshop;
  const badFloor = list.filter((p) => !circleClearOfWalls(sim.map, p.x, p.y, 14));
  const tooClose = list.filter(
    (p) => Math.hypot(p.x - ws.x, p.y - ws.y) < LOOT_MIN_WORKSHOP_DIST - 1,
  );
  check(
    'world loot spawns on open floor',
    list.length >= 8 && badFloor.length === 0,
    `${list.length} caches, ${badFloor.length} blocked`,
  );
  check('world loot stays away from the workshop', tooClose.length === 0, `${tooClose.length} too close`);
  check(
    'world loot has several cache kinds',
    new Set(list.map((p) => p.type)).size >= 3,
    [...new Set(list.map((p) => p.type))].join(', '),
  );
  const me = sim.players.get('bot')!;
  const place = (type: 'scrap' | 'medkit' | 'tech' | 'ammo') => {
    anySim.pickups = [{ id: 9000, x: me.x, y: me.y, type, ttl: 30 }];
  };
  const scrapBefore = sim.scrap;
  place('scrap');
  anySim.decayPickups(TICK_DT);
  check(
    'scrap cache grants shared scrap',
    sim.scrap === scrapBefore + LOOT_SCRAP_AMOUNT,
    `+${sim.scrap - scrapBefore}`,
  );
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

// ---- 10. full tech tree effects -----------------------------------------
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
    turretDamageMult: () => number;
    updateWorkshopRegen: (dt: number) => void;
    updateZombies: (dt: number) => void;
    damagePlayer: (p: unknown, dmg: number) => void;
    spawnOne: () => void;
    decayPickups: (dt: number) => void;
    pickups: { id: number; x: number; y: number; type: 'scrap' | 'medkit' | 'ammo' | 'tech'; ttl: number }[];
    lastWorkshopHitAt: number;
    zombies: Map<number, Z>;
    rollLootType: () => string;
  };

  check(
    'tech drop odds are 10% base / 20% Scavenger',
    TECH_DROP_CHANCE === 0.1 &&
      TECH_DROP_CHANCE_SCAVENGER === 0.2 &&
      Math.abs(anySim.techDropChance() - 0.1) < 1e-9,
  );

  sim.tech.points = 300;
  me.hp = 100;
  me.mag = 8;
  const chain = [
    't_light', 't_dmg10', 't_heavy', 't_flame', 't_dmg20', 't_arc', 't_dmg50', 't_auto', 't_dmg70',
    'plat1', 'plat2', 'plat3',
    'ws1', 'ws2', 'ws3', 'ws4', 'ws5',
    'shop_medkit', 'shop_repair', 'shop_wall',
    'pl1', 'pl2', 'pl3', 'pl4', 'pl5',
    'ut1', 'ut2', 'ut3', 'ut4',
  ];
  const unlocked = chain.map((id) => sim.unlockTech('bot', id));
  check(
    'all 29 research nodes unlock in prerequisite order',
    unlocked.every(Boolean) && chain.length === TECH_NODES.length - 1,
    chain.filter((_, i) => !unlocked[i]).join(',') +
      ` (${unlocked.filter(Boolean).length}/${chain.length})`,
  );
  check('expanded tree costs 112 tech points', sim.tech.points === 300 - 112, `${sim.tech.points}`);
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
    'fully researched linear turret line adds +150% damage',
    Math.abs(anySim.turretDamageMult() - 2.5) < 1e-9,
    `${anySim.turretDamageMult()}`,
  );
  check(
    'ws1 and ws2 raise workshop to level 3 / 7,000 max HP',
    sim.workshop.level === 3 && sim.workshop.maxHp === 7000,
    `lv=${sim.workshop.level} maxHp=${sim.workshop.maxHp}`,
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

  const scrapBefore = sim.scrap;
  anySim.pickups = [{ id: 9901, x: me.x, y: me.y, type: 'scrap', ttl: 30 }];
  anySim.decayPickups(TICK_DT);
  check(
    'Deep Pockets boosts scrap caches by 30%',
    sim.scrap - scrapBefore === Math.round(LOOT_SCRAP_AMOUNT * 1.3),
    `+${sim.scrap - scrapBefore}`,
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
  const z = Array.from(anySim.zombies.values())[0];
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

// ---- 11. shared scrap across teammates + shop services ------------------
{
  const sim = new GameSim('solo', [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ], { seed: 42 });
  const a = sim.players.get('a')!;
  const b = sim.players.get('b')!;
  sim.tech.points = 20;
  const anySim = sim as unknown as {
    spawnOne: () => void;
    zombies: Map<number, Z>;
    damageZombie: (z: Z, dmg: number, owner?: string) => void;
  };
  anySim.spawnOne();
  const z = Array.from(anySim.zombies.values())[0];
  const gain = TIERS[z.tier].scrap;
  const beforeKill = sim.scrap;
  anySim.damageZombie(z, 1e9, 'a');
  check(
    'kills credit the killer and add scrap to the shared pool',
    a.kills === 1 && b.kills === 0 && sim.scrap === beforeKill + gain,
    `scrap ${beforeKill}→${sim.scrap} (+${gain})`,
  );
  check(
    'snapshot exposes the shared scrap pool to every player',
    sim.snapshotFor('a').scrap === sim.scrap && sim.snapshotFor('b').scrap === sim.scrap,
  );
  check(
    'medkits are locked until the shop_medkit tech is researched',
    (() => {
      b.hp = 50;
      sim.scrap = 1000;
      return sim.buyMedkit('b') === false && b.hp === 50 && sim.scrap === 1000;
    })(),
  );
  check('shop_medkit researches', sim.unlockTech('b', 'shop_medkit'));
  sim.scrap = 1000;
  b.hp = 50;
  check(
    'one teammate spends shared scrap to heal a medkit',
    sim.buyMedkit('b') === true &&
      sim.scrap === 1000 - MEDKIT_COST &&
      b.hp === 50 + MEDKIT_HEAL &&
      a.hp === 150,
    `scrap=${sim.scrap} hp=${b.hp}`,
  );
  check(
    'medkit rejected at full health or without enough shared scrap',
    (() => {
      b.hp = 150;
      const full = sim.buyMedkit('b') === false;
      b.hp = 50;
      sim.scrap = MEDKIT_COST - 1;
      const poor = sim.buyMedkit('b') === false;
      return full && poor && sim.scrap === MEDKIT_COST - 1;
    })(),
  );
  check(
    'turrets purchased by one player spend the shared team scrap',
    (() => {
      sim.scrap = 500;
      sim.unlockTech('a', 't_light');
      const pad = turretPlatforms(sim.workshop.x, sim.workshop.y)[0];
      return (
        sim.buildTurret('a', 'light', pad.x, pad.y) === true &&
        sim.scrap === 500 - TURRET_DEFS.light.cost &&
        sim.snapshotFor('b').scrap === 500 - TURRET_DEFS.light.cost
      );
    })(),
  );
}

// ---- 12. shop repairs, fix kits, upgrades, walls + turret repair --------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  const me = sim.players.get('bot')!;
  const anySim = sim as unknown as {
    repairNearest: (p: unknown) => void;
    zombies: Map<number, Z>;
    spawnOne: () => void;
    updateZombies: (dt: number) => void;
  };
  sim.tech.points = 100;
  const homeX = me.x;
  const homeY = me.y;

  // Unlock shop chain.
  check(
    'shop tech chain unlocks',
    sim.unlockTech('bot', 'shop_medkit') &&
      sim.unlockTech('bot', 'shop_repair') &&
      sim.unlockTech('bot', 'shop_wall'),
  );

  // Repairs need shop_repair (already unlocked). Cost 500 before discount.
  sim.scrap = 1000;
  sim.workshop.hp = 4000;
  sim.repairWorkshop('bot', 'repair');
  check(
    'workshop repair costs 500 shared scrap and restores 500 HP',
    sim.workshop.hp === 4000 + REPAIR_AMOUNT && sim.scrap === 1000 - REPAIR_COST,
    `hp=${sim.workshop.hp} scrap=${sim.scrap}`,
  );

  // ws2 discount.
  sim.unlockTech('bot', 'ws1');
  sim.unlockTech('bot', 'ws2');
  sim.workshop.hp = 4500;
  sim.scrap = 1000;
  sim.repairWorkshop('bot', 'repair');
  check(
    'Damage Control makes workshop repairs cost 35% less',
    sim.workshop.hp === 5000 && sim.scrap === 1000 - Math.round(REPAIR_COST * 0.65),
    `scrap=${sim.scrap}`,
  );

  // Fix kit costs 650 and restores 20% of max (7000 -> 1400).
  sim.workshop.hp = 3000;
  sim.scrap = 1000;
  sim.repairWorkshop('bot', 'fixkit');
  check(
    'fix kit restores 20% of workshop max HP for 650 scrap',
    Math.abs(sim.workshop.hp - (3000 + 0.2 * 7000)) < 1e-9 &&
      sim.scrap === 1000 - FIX_KIT_COST,
    `hp=${sim.workshop.hp} scrap=${sim.scrap}`,
  );

  // Upgrade costs 1500 * current level (level 3 after ws1/ws2).
  sim.scrap = 1000;
  const lvlBefore = sim.workshop.level;
  sim.repairWorkshop('bot', 'upgrade');
  check('upgrade is rejected when shared scrap is short', sim.workshop.level === lvlBefore);
  sim.scrap = 5000;
  const hpBefore = sim.workshop.hp;
  const maxBefore = sim.workshop.maxHp;
  sim.repairWorkshop('bot', 'upgrade');
  check(
    'workshop upgrade costs 1500 × level and adds +1000 max HP',
    sim.workshop.level === lvlBefore + 1 &&
      sim.workshop.maxHp === maxBefore + WORKSHOP_HP_PER_LEVEL &&
      sim.scrap === 5000 - WORKSHOP_UPGRADE_COST * lvlBefore &&
      Math.abs(sim.workshop.hp - Math.min(sim.workshop.maxHp, hpBefore + WORKSHOP_HP_PER_LEVEL)) < 1e-9,
    `lvl=${sim.workshop.level} maxHp=${sim.workshop.maxHp} scrap=${sim.scrap}`,
  );

  // Repairs rejected away from the workshop.
  sim.workshop.hp = 4000;
  sim.scrap = 1000;
  me.x = sim.workshop.x + 600;
  me.y = sim.workshop.y;
  sim.repairWorkshop('bot', 'repair');
  check(
    'workshop repairs are rejected outside interact range',
    sim.workshop.hp === 4000 && sim.scrap === 1000,
  );
  me.x = homeX;
  me.y = homeY;

  // Wall placement at >190px radius so repairNearest targets the wall.
  const wallSpot = clearPointNearWorkshop(sim, 220);
  check('found a clear wall spot ~220px from the workshop', !!wallSpot);
  if (wallSpot) {
    sim.scrap = 1000;
    me.x = homeX;
    me.y = homeY;
    const placed = sim.buildWall('bot', wallSpot.x, wallSpot.y);
    const wall = Array.from(sim.walls.values())[0] as W | undefined;
    check(
      'barricade placed on open ground away from platforms',
      placed && !!wall && sim.scrap === 1000 - WALL_COST,
    );
    if (wall) {
      anySim.spawnOne();
      const z = Array.from(anySim.zombies.values())[0];
      if (z) {
        z.x = wall.x + 4;
        z.y = wall.y + 4;
        z.hp = 1e6;
        z.maxHp = 1e6;
        z.speed = 0;
        z.vx = 0;
        z.vy = 0;
        z.damage = 100;
        z.attackCd = 0;
        z.retarget = 10;
        z.targetPlayer = null;
        const before = wall.hp;
        anySim.updateZombies(0.001);
        check(
          'zombies smash barricades in reach',
          Math.abs(before - wall.hp - 75) < 0.01,
          `wall dealt ${(before - wall.hp).toFixed(2)}`,
        );
      }
      wall.hp = 100;
      me.x = wall.x;
      me.y = wall.y;
      sim.scrap = 1000;
      const said = sim.action('bot', 'repair');
      void said;
      check(
        'repair action away from workshop heals nearest barricade',
        wall.hp === 100 + WALL_HP * 0.4 &&
          sim.scrap === 1000 - TURRET_REPAIR_COST &&
          sim.workshop.hp === 4000,
        `wallHp=${wall.hp} wsHp=${sim.workshop.hp} scrap=${sim.scrap}`,
      );
    }
  }

  // Turret repair requires shop_repair, costs 150, restores 40% max HP.
  me.x = homeX;
  me.y = homeY;
  const pad = turretPlatforms(sim.workshop.x, sim.workshop.y)[0];
  sim.scrap = 5000;
  check('light turret researches for repair test', sim.unlockTech('bot', 't_light'));
  check('turret for repair test builds', sim.buildTurret('bot', 'light', pad.x, pad.y));
  const turret = Array.from(sim.turrets.values())[0] as T;
  if (turret) {
    const ox = turret.x - sim.workshop.x;
    const oy = turret.y - sim.workshop.y;
    const ol = Math.hypot(ox, oy) || 1;
    me.x = sim.workshop.x + (ox / ol) * 250;
    me.y = sim.workshop.y + (oy / ol) * 250;
    turret.hp = 100;
    sim.scrap = 1000;
    sim.action('bot', 'repair');
    check(
      'turret repair costs 150 shared scrap and restores 40% max HP',
      turret.hp === 100 + turret.maxHp * 0.4 && sim.scrap === 1000 - TURRET_REPAIR_COST,
      `hp=${turret.hp} scrap=${sim.scrap}`,
    );
  }
  void anySim;
}

// ---- 13. wave mode scaling, strength steps, and victory -----------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], {
    seed: 7,
    gameMode: 'wave',
    targetWaves: 5,
  });
  const anySim = sim as unknown as {
    damageZombie: (z: Z, dmg: number, owner?: string) => void;
    zombies: Map<number, Z>;
  };
  const totals: number[] = [];
  let strengthEvent: { percent: number; mult: number } | null = null;
  for (let i = 0; i < 30 * 240 && sim.phase !== 'gameover'; i++) {
    sim.tick(TICK_DT);
    for (const ev of sim.events) {
      if (ev.k === 'wave_start') totals.push(ev.total);
      if (ev.k === 'strength') strengthEvent = { percent: ev.percent, mult: ev.mult };
    }
    for (const z of Array.from(anySim.zombies.values())) anySim.damageZombie(z, 1e9, 'bot');
  }
  check(
    'wave mode reaches victory after target waves',
    sim.victory && sim.phase === 'gameover' && totals.length === 5,
    `phase=${sim.phase} wave=${sim.wave} totals=${totals.join(',')}`,
  );
  check(
    'wave spawns grow +25% of wave one each round (10,13,15,18,20)',
    totals.join(',') === '10,13,15,18,20',
    totals.join(','),
  );
  check(
    'zombie strength steps +25% at wave 4 (every 3 waves)',
    !!strengthEvent &&
      (strengthEvent as { percent: number }).percent === 125 &&
      Math.abs((strengthEvent as { mult: number }).mult - 1.25) < 1e-9,
    strengthEvent ? `${(strengthEvent as { percent: number }).percent}%` : 'no event',
  );
  check(
    'zombie strength did not step before wave 4',
    waveStrengthMultiplier(1) === 1 && waveStrengthMultiplier(2) === 1 && waveStrengthMultiplier(3) === 1,
  );
}

// ---- 14. endless spawns continuously, ramps over time -------------------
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
  check(
    'endless spawns a controlled continuous horde',
    spawned >= 4 && spawned <= 50,
    `max alive ${spawned}`,
  );
  check('endless has no victory', sim.victory === false);

  // At 3 minutes, Endless strength steps +25% and emits an event.
  sim.t = 180;
  sim.tick(TICK_DT);
  const strengthEv = sim.events.find((e) => e.k === 'strength');
  check(
    'endless strength steps +25% at 3 minutes',
    !!strengthEv && strengthEv.k === 'strength' && strengthEv.percent === 125 && strengthEv.mult === 1.25,
    strengthEv && strengthEv.k === 'strength' ? `${strengthEv.percent}%` : 'no event',
  );
  check(
    'endless snapshot exposes current strength percent',
    sim.snapshotFor('bot').strengthPercent === 125 &&
      Math.abs(sim.snapshotFor('bot').strengthMult - 1.25) < 1e-9,
  );
  check(
    'endless spawn cadence is higher after 10 minutes than at start',
    endlessClusterRate(600, 1) > endlessClusterRate(0, 1) * 3,
    `${endlessClusterRate(0, 1).toFixed(2)} → ${endlessClusterRate(600, 1).toFixed(2)}`,
  );
}

// ---- 15. 600 zombie cap -------------------------------------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 11, gameMode: 'endless' });
  const anySim = sim as unknown as { spawnOne: () => void };
  for (let i = 0; i < 900; i++) anySim.spawnOne();
  check('zombie population capped at 600', sim.zombies.size <= 600, `${sim.zombies.size}`);
}

// ---- 16. friendly fire is 20% -------------------------------------------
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

// ---- 17. snapshot includes expected fields ------------------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  sim.tech.points = 20;
  sim.unlockTech('bot', 'shop_medkit');
  sim.unlockTech('bot', 'shop_repair');
  sim.unlockTech('bot', 'shop_wall');
  const spot = clearPointNearWorkshop(sim, 130);
  sim.scrap = 1000;
  if (spot) sim.buildWall('bot', spot.x, spot.y);
  for (let i = 0; i < 10; i++) sim.tick(TICK_DT);
  const snap = sim.snapshotFor('bot');
  check(
    'snapshot is complete',
    !!snap.workshop &&
      !!snap.tech &&
      Array.isArray(snap.players) &&
      Array.isArray(snap.turrets) &&
      Array.isArray(snap.walls) &&
      snap.you === 'bot',
  );
  check(
    'snapshot carries shared scrap, walls and strength',
    snap.scrap === sim.scrap &&
      snap.walls.length === 1 &&
      snap.walls[0].maxHp === WALL_HP &&
      snap.strengthPercent === 100 &&
      snap.strengthMult === 1,
    `scrap=${snap.scrap} walls=${snap.walls.length}`,
  );
  void WORKSHOP_INTERACT_RANGE;
}

void PLAYER_RADIUS;
console.log(failures === 0 ? '\nALL SIM TEST CHECKS PASSED' : `\n${failures} SIM TEST CHECK(S) FAILED`);
if (failures > 0) process.exit(1);
