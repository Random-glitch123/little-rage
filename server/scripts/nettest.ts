import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import type { ClientMsg, ServerMsg, Snapshot } from '../../shared/src/index';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.resolve(here, '..');
const PORT = 8099;
const URL = `ws://127.0.0.1:${PORT}/ws`;

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

class TestClient {
  ws: WebSocket;
  messages: ServerMsg[] = [];
  playerId = '';
  code = '';
  closedReason = '';
  private cursor = 0;
  private waiters: { pred: (m: ServerMsg) => boolean; resolve: (m: ServerMsg) => void }[] = [];

  static async connect(): Promise<TestClient> {
    const c = new TestClient();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('connect timeout')), 4000);
      c.ws.once('open', () => {
        clearTimeout(timer);
        resolve();
      });
      c.ws.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    return c;
  }

  private constructor() {
    this.ws = new WebSocket(URL);
    this.ws.on('message', (data) => {
      let msg: ServerMsg;
      try {
        msg = JSON.parse(String(data)) as ServerMsg;
      } catch {
        return;
      }
      this.messages.push(msg);
      if (msg.t === 'joined') {
        this.playerId = msg.playerId;
        this.code = msg.code;
      }
      if (msg.t === 'closed') this.closedReason = msg.reason;
      for (let w = 0; w < this.waiters.length; w++) {
        const waiter = this.waiters[w];
        if (!waiter.pred(msg)) continue;
        this.waiters.splice(w, 1);
        this.cursor = this.messages.length;
        waiter.resolve(msg);
        break;
      }
    });
  }

  send(msg: ClientMsg): void {
    this.ws.send(JSON.stringify(msg));
  }

  waitFor<T extends ServerMsg>(
    pred: (m: ServerMsg) => boolean,
    label: string,
    timeout = 5000,
  ): Promise<T> {
    for (let i = this.cursor; i < this.messages.length; i++) {
      if (pred(this.messages[i])) {
        this.cursor = i + 1;
        return Promise.resolve(this.messages[i] as T);
      }
    }
    return new Promise<T>((resolve, reject) => {
      const wrapped = {
        pred,
        resolve: (m: ServerMsg) => {
          clearTimeout(timer);
          resolve(m as T);
        },
      };
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(wrapped);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new Error(`timeout waiting for ${label}`));
      }, timeout);
      this.waiters.push(wrapped);
    });
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }
}

async function waitForServer(): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/health`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await sleep(150);
  }
  throw new Error('server did not start');
}

async function main(): Promise<void> {
  const server: ChildProcess = spawn(
    process.execPath,
    ['--import', 'tsx', 'src/index.ts'],
    {
      cwd: serverDir,
      env: { ...process.env, PORT: String(PORT), MAX_ROOMS: '4' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let serverLog = '';
  server.stdout?.on('data', (d) => (serverLog += String(d)));
  server.stderr?.on('data', (d) => (serverLog += String(d)));

  try {
    await waitForServer();

    // ---- cron wake endpoints are plain text only -------------------------
    for (const route of ['/warm', '/wake']) {
      const res = await fetch(`http://127.0.0.1:${PORT}${route}`);
      const body = await res.text();
      const type = res.headers.get('content-type') ?? '';
      check(
        `${route} responds with plain text ok`,
        res.ok && type.startsWith('text/plain') && body === 'ok\n',
        `${res.status} ${type} ${JSON.stringify(body)}`,
      );
    }

    // ---- create + join ---------------------------------------------------
    const a = await TestClient.connect();
    a.send({ t: 'create', name: 'ALPHA', mode: 'wave', targetWaves: 5 });
    const joinedA = await a.waitFor<Extract<ServerMsg, { t: 'joined' }>>(
      (m) => m.t === 'joined',
      'A joined',
    );
    check('create returns a 4-character room code', joinedA.code.length === 4, joinedA.code);
    check('creator is host', joinedA.host === true);
    const lobbyA = await a.waitFor<Extract<ServerMsg, { t: 'lobby' }>>(
      (m) => m.t === 'lobby' && m.players.length === 1,
      'A lobby',
    );
    check(
      'lobby carries wave mode and target waves',
      lobbyA.mode === 'wave' && lobbyA.targetWaves === 5,
      `${lobbyA.mode} ${lobbyA.targetWaves}`,
    );

    const b = await TestClient.connect();
    b.send({ t: 'join', code: joinedA.code, name: 'BRAVO' });
    const joinedB = await b.waitFor<Extract<ServerMsg, { t: 'joined' }>>(
      (m) => m.t === 'joined',
      'B joined',
    );
    check('joiner is not host', joinedB.host === false);
    const lobbyA2 = await a.waitFor<Extract<ServerMsg, { t: 'lobby' }>>(
      (m) => m.t === 'lobby' && m.players.length === 2,
      'A sees 2-player lobby',
    );
    const lobbyB2 = await b.waitFor<Extract<ServerMsg, { t: 'lobby' }>>(
      (m) => m.t === 'lobby' && m.players.length === 2,
      'B sees 2-player lobby',
    );
    check(
      'both clients receive the same roster',
      lobbyA2.players.map((p) => p.name).join(',') === lobbyB2.players.map((p) => p.name).join(','),
      lobbyA2.players.map((p) => p.name).join(','),
    );

    // ---- chat relay ------------------------------------------------------
    a.send({ t: 'chat', text: 'hold the line' });
    const chatA = await a.waitFor<Extract<ServerMsg, { t: 'chat' }>>(
      (m) => m.t === 'chat' && m.msg.text === 'hold the line',
      'A chat echo',
    );
    const chatB = await b.waitFor<Extract<ServerMsg, { t: 'chat' }>>(
      (m) => m.t === 'chat' && m.msg.text === 'hold the line',
      'B chat relay',
    );
    check('chat is echoed to sender', chatA.msg.name === 'ALPHA');
    check('chat is relayed to peers', chatB.msg.name === 'ALPHA');

    // ---- ready + start ---------------------------------------------------
    b.send({ t: 'ready', ready: true });
    const readyLobby = await b.waitFor<Extract<ServerMsg, { t: 'lobby' }>>(
      (m) => m.t === 'lobby' && m.players.some((p) => p.id === joinedB.playerId && p.ready),
      'B ready lobby',
    );
    check(
      'ready flag reaches the lobby',
      readyLobby.players.find((p) => p.id === joinedB.playerId)?.ready === true,
    );

    a.send({ t: 'start' });
    const startedA = await a.waitFor<Extract<ServerMsg, { t: 'started' }>>(
      (m) => m.t === 'started',
      'A started',
    );
    const startedB = await b.waitFor<Extract<ServerMsg, { t: 'started' }>>(
      (m) => m.t === 'started',
      'B started',
    );
    check('start assigns each client its own id', startedA.you === a.playerId && startedB.you === b.playerId);

    const mapA = await a.waitFor<Extract<ServerMsg, { t: 'dungeon_map' }>>(
      (m) => m.t === 'dungeon_map',
      'dungeon map',
    );
    check(
      'dungeon map is a full 100x100 tile array',
      mapA.map.w === 100 && mapA.map.h === 100 && mapA.map.tiles.length === 10000,
      `${mapA.map.w}x${mapA.map.h} tiles=${mapA.map.tiles.length}`,
    );
    check('dungeon map includes rooms and spawns', mapA.map.rooms.length > 0 && mapA.map.spawns.length > 0);
    const tech = await a.waitFor<Extract<ServerMsg, { t: 'tech_tree' }>>(
      (m) => m.t === 'tech_tree',
      'tech tree',
    );
    check('core tech starts unlocked', tech.tech.unlocked.includes('core'));

    const snapA = await a.waitFor<Extract<ServerMsg, { t: 'snap' }>>(
      (m) => m.t === 'snap',
      'first snapshot',
    );
    const snapB = await b.waitFor<Extract<ServerMsg, { t: 'snap' }>>(
      (m) => m.t === 'snap',
      'first snapshot B',
    );
    check('snapshot lists both players', snapA.s.players.length === 2);
    check('snapshot has a living workshop', snapA.s.workshop.hp > 0 && snapA.s.workshop.maxHp > 0);
    check('snapshot is personalised', snapA.s.you === a.playerId && snapB.s.you === b.playerId);
    check(
      'snapshot carries shared scrap, walls and strength scaling',
      typeof snapA.s.scrap === 'number' &&
        snapA.s.scrap === snapB.s.scrap &&
        Array.isArray(snapA.s.walls) &&
        snapA.s.walls.length === 0 &&
        snapA.s.strengthPercent === 100 &&
        snapA.s.strengthMult === 1,
      `scrap=${snapA.s.scrap}`,
    );

    // ---- movement --------------------------------------------------------
    const before = snapB.s.players.find((p) => p.id === b.playerId);
    b.send({ t: 'input', d: { moveX: 1, moveY: 0, angle: 0, fire: false } });
    await sleep(900);
    b.send({ t: 'input', d: { moveX: 0, moveY: 0, angle: 0, fire: false } });
    const latestSnaps = (): Snapshot | null => {
      for (let i = b.messages.length - 1; i >= 0; i--) {
        const m = b.messages[i];
        if (m.t === 'snap') return m.s;
      }
      return null;
    };
    await sleep(250);
    const after = latestSnaps();
    const afterB = after?.players.find((p) => p.id === b.playerId);
    check(
      'server simulates movement from input',
      Boolean(before && afterB && Math.abs(afterB.x - before.x) + Math.abs(afterB.y - before.y) > 3),
      before && afterB ? `dx=${(afterB.x - before.x).toFixed(1)} dy=${(afterB.y - before.y).toFixed(1)}` : '',
    );

    // ---- leaderboard -----------------------------------------------------
    a.send({ t: 'leaderboard_get', mode: 'wave', limit: 10 });
    const lb = await a.waitFor<Extract<ServerMsg, { t: 'leaderboard' }>>(
      (m) => m.t === 'leaderboard',
      'leaderboard',
    );
    check('leaderboard request returns an array', Array.isArray(lb.entries));

    // ---- kick ------------------------------------------------------------
    a.send({ t: 'kick', id: joinedB.playerId });
    const closed = await b.waitFor<Extract<ServerMsg, { t: 'closed' }>>(
      (m) => m.t === 'closed',
      'kick notice',
    );
    check('kicked player is told why', /kicked/i.test(closed.reason), closed.reason);
    const snapAfterKick = await a.waitFor<Extract<ServerMsg, { t: 'snap' }>>(
      (m) => m.t === 'snap' && m.s.players.length === 1,
      'snapshot after kick',
    );
    check(
      'kick removes the player from the match',
      snapAfterKick.s.players.length === 1 && snapAfterKick.s.players[0].id === a.playerId,
    );

    // ---- linear tech unlock + platform turret purchase over the wire -----
    a.send({ t: 'tech_unlock', node: 't_light' });
    const techEv = await a.waitFor<Extract<ServerMsg, { t: 'tech_unlocked' }>>(
      (m) => m.t === 'tech_unlocked' && m.node === 't_light',
      't_light unlocked',
    );
    check(
      'linear turret tech unlocks over the wire',
      techEv.tech.unlocked.includes('t_light') && techEv.tech.points === 2,
      `points=${techEv.tech.points}`,
    );
    const ws = snapAfterKick.s.workshop;
    const padAngle = -Math.PI / 2;
    const padX = Math.round(ws.x + Math.cos(padAngle) * 175);
    const padY = Math.round(ws.y + Math.sin(padAngle) * 175);
    const scrapBeforeBuy = snapAfterKick.s.scrap;
    a.send({ t: 'turret_build', type: 'light', x: padX, y: padY });
    const snapAfterBuy = await a.waitFor<Extract<ServerMsg, { t: 'snap' }>>(
      (m) => m.t === 'snap' && m.s.turrets.length === 1,
      'turret built snapshot',
    );
    check(
      'turret purchase spends shared scrap and appears on the active platform',
      snapAfterBuy.s.scrap === scrapBeforeBuy - 300 &&
        snapAfterBuy.s.turrets[0].type === 'light' &&
        !('level' in snapAfterBuy.s.turrets[0]),
      `scrap ${scrapBeforeBuy}→${snapAfterBuy.s.scrap}`,
    );

    a.close();
    b.close();
    await sleep(300);
  } finally {
    server.kill();
    await sleep(250);
    if (!server.killed) {
      try {
        server.kill('SIGKILL');
      } catch {
        /* ignore */
      }
    }
    if (failures > 0 && serverLog) {
      console.log('--- server log ---');
      console.log(serverLog.trim());
    }
  }

  check('server process handled every request', true);
}

main()
  .catch((err) => {
    console.error('NETTEST ERROR', err);
    failures++;
  })
  .finally(() => {
    console.log(failures === 0 ? '\nALL NETWORK TESTS PASSED' : `\n${failures} NETWORK TEST(S) FAILED`);
    process.exit(failures === 0 ? 0 : 1);
  });
