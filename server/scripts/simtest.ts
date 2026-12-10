import { GameSim, TICK_DT } from '../../shared/src/index';

const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }]);
const me = sim.players.get('bot')!;

let shotsAtStart = 0;
const t0 = Date.now();
let ticks = 0;

for (let i = 0; i < 12 * 120; i++) {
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

const ms = Date.now() - t0;
const snap = sim.snapshotFor('bot');
const p = snap.players[0];

console.log('--- sim test ---');
console.log(`ticks=${ticks} wall=${ms}ms  (${((ticks / ms) * 1000).toFixed(0)} ticks/sec)`);
console.log(`wave=${snap.wave} phase=${snap.phase} points=${p.points} kills=${p.kills} level=${p.level}`);
console.log(`zombies alive=${sim.zombies.size} visible=${snap.zombies.length}`);
console.log(`hp=${p.hp}/${p.maxHp} downed=${p.downed} dead=${p.dead}`);
console.log(`perks=${p.perks.join(',') || 'none'} weapons=${p.weapons.map((w) => w?.name ?? '-').join(' | ')}`);
console.log(`upgrades=${JSON.stringify(me.upgrades)}`);
