import { GameSim, TICK_DT, pointInWalls } from '../../shared/src/index';

interface RunResult {
  ticks: number;
  ms: number;
  sim: GameSim;
}

function runBot(hardcore: boolean, seconds = 12): RunResult {
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { hardcore });
  const me = sim.players.get('bot')!;

  const t0 = Date.now();
  let ticks = 0;

  for (let i = 0; i < seconds * 120; i++) {
    // Bot: circle-strafe, aim at closest zombie, hold fire.
    let nearest: { x: number; y: number; d: number } | null = null;
    for (const z of sim.zombies.values()) {
      const dx = z.x - me.x;
      const dy = z.y - me.y;
      const d = dx * dx + dy * dy;
      if (!nearest || d < nearest.d) nearest = { x: z.x, y: z.y, d };
    }

    const t = i * TICK_DT;
    sim.setInput('bot', {
      moveX: Math.cos(t * 1.1) * 0.9,
      moveY: Math.sin(t * 1.1) * 0.9,
      angle: nearest ? Math.atan2(nearest.y - me.y, nearest.x - me.x) : 0,
      fire: !!nearest,
    });
    if (i % 24 === 0) sim.action('bot', 'interact');
    if (i % 12 === 0) sim.action('bot', 'reload');

    sim.tick(TICK_DT);
    ticks++;
    if (sim.players.get('bot')!.pending) {
      const opts = sim.players.get('bot')!.pending!;
      sim.pickUpgrade('bot', opts[0].id);
    }
    if (sim.phase === 'gameover') break;
  }

  return { ticks, ms: Date.now() - t0, sim };
}

function report(label: string, result: RunResult): void {
  const { sim, ticks, ms } = result;
  const snap = sim.snapshotFor('bot');
  const p = snap.players[0];
  console.log(`--- ${label} ---`);
  console.log(`ticks=${ticks} wall=${ms}ms  (${((ticks / ms) * 1000).toFixed(0)} ticks/sec)`);
  console.log(`hardcore=${snap.hardcore} walls=${sim.walls.length} wave=${snap.wave} phase=${snap.phase}`);
  console.log(`points=${p.points} kills=${p.kills} level=${p.level}`);
  console.log(`zombies alive=${sim.zombies.size} visible=${snap.zombies.length}`);
  let nearest = Infinity;
  for (const z of sim.zombies.values()) {
    nearest = Math.min(nearest, Math.hypot(z.x - p.x, z.y - p.y));
  }
  console.log(`nearest zombie=${nearest === Infinity ? '-' : nearest.toFixed(0)}px`);
  console.log(`hp=${p.hp}/${p.maxHp} downed=${p.downed} dead=${p.dead}`);
  console.log(`upgrades=${JSON.stringify(p.upgrades)}`);
}

function testCoopVote(): void {
  const sim = new GameSim('coop', [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ]);
  const a = sim.players.get('a')!;
  const b = sim.players.get('b')!;

  // Force both players to level up during the same tick window.
  a.xp = 1000;
  b.xp = 1000;
  (sim as unknown as { levelCheck: (p: typeof a) => void }).levelCheck(a);
  sim.tick(TICK_DT);
  (sim as unknown as { levelCheck: (p: typeof b) => void }).levelCheck(b);
  sim.tick(TICK_DT);

  const aOpts = a.pending?.map((o) => o.id) ?? [];
  const bOpts = b.pending?.map((o) => o.id) ?? [];
  const shared = aOpts.length === 3 && aOpts.join(',') === bOpts.join(',');
  if (!shared) throw new Error(`coop slates differ: ${aOpts} vs ${bOpts}`);

  const winner = aOpts.find((id) => !id.startsWith('weapon_')) ?? aOpts[0];
  sim.voteUpgrade('a', winner);
  sim.tick(TICK_DT);
  if ((sim.voteCounts[winner] || 0) !== 1 || sim.voteVoters !== 1) {
    throw new Error(
      `live vote tally wrong: ${JSON.stringify(sim.voteCounts)} voters=${sim.voteVoters}`,
    );
  }
  sim.voteUpgrade('b', winner);
  sim.tick(TICK_DT);

  const ok = (a.upgrades[winner] || 0) >= 1 && (b.upgrades[winner] || 0) >= 1;
  if (!ok) {
    throw new Error(
      `vote resolution failed: a=${JSON.stringify(a.upgrades)} b=${JSON.stringify(b.upgrades)}`,
    );
  }
  console.log('--- coop vote ---');
  console.log(`slate=${aOpts.join(',')} both voted ${winner}; live tally verified`);
}

const normal = runBot(false);
report('sim test (normal)', normal);

const hardcore = runBot(true, 30);
report('sim test (hardcore)', hardcore);
if (hardcore.sim.hardcore) {
  const me = hardcore.sim.players.get('bot')!;
  if (pointInWalls(me.x, me.y, 8, hardcore.sim.walls)) {
    console.log('WARNING: bot ended inside a wall');
  }
  const ringCount = hardcore.sim.walls.length;
  if (ringCount < 20) throw new Error(`maze too simple: ${ringCount} walls`);
}

testCoopVote();
