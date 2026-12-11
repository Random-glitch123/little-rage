import WebSocket from 'ws';
import type { ClientMsg, ServerMsg, Snapshot } from '../../shared/src/index';

const URL = process.env.URL || 'ws://localhost:8080';

function open(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(URL);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

function waitFor<T extends ServerMsg['t']>(
  ws: WebSocket,
  type: T,
  timeoutMs = 5000,
): Promise<Extract<ServerMsg, { t: T }>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMsg);
      reject(new Error('timeout waiting for ' + type));
    }, timeoutMs);
    const onMsg = (data: WebSocket.RawData): void => {
      const msg = JSON.parse(String(data)) as ServerMsg;
      if (msg.t === type) {
        clearTimeout(timer);
        ws.off('message', onMsg);
        resolve(msg as Extract<ServerMsg, { t: T }>);
      }
    };
    ws.on('message', onMsg);
  });
}

function send(ws: WebSocket, msg: ClientMsg): void {
  ws.send(JSON.stringify(msg));
}

async function main(): Promise<void> {
  const host = await open();
  const joinP = waitFor(host, 'joined');
  send(host, { t: 'create', name: 'Host', hardcore: true });
  const joined = await joinP;
  console.log('room code:', joined.code, 'host id:', joined.playerId);

  const guest = await open();
  const gJoinP = waitFor(guest, 'joined');
  send(guest, { t: 'join', code: joined.code, name: 'Guest' });
  const gJoined = await gJoinP;
  console.log('guest joined:', gJoined.playerId);

  const lobby = await waitFor(host, 'lobby');
  console.log('lobby hardcore:', lobby.hardcore);
  if (!lobby.hardcore) throw new Error('hardcore flag missing from lobby');
  send(guest, { t: 'ready', ready: true });
  await waitFor(host, 'lobby');

  const startedP = waitFor(host, 'started');
  send(host, { t: 'start' });
  await startedP;
  console.log('game started');

  let snaps = 0;
  let last: Snapshot | null = null;
  let zombiesSeen = 0;

  const t0 = Date.now();
  const onSnap = (data: WebSocket.RawData): void => {
    const msg = JSON.parse(String(data)) as ServerMsg;
    if (msg.t !== 'snap') return;
    snaps++;
    last = msg.s;
    zombiesSeen = Math.max(zombiesSeen, msg.s.zombies.length);
    const me = msg.s.players.find((p) => p.id === joined.playerId);
    if (me) {
      send(host, {
        t: 'input',
        d: { moveX: Math.cos(Date.now() / 400), moveY: Math.sin(Date.now() / 400), angle: 0, fire: true },
      });
    }
    if (snaps % 12 === 0) {
      send(host, { t: 'act', a: 'interact' });
      send(host, { t: 'act', a: 'reload' });
    }
  };
  host.on('message', onSnap);

  await new Promise((r) => setTimeout(r, 22000));
  host.off('message', onSnap);

  console.log('snapshots in', Date.now() - t0, 'ms:', snaps);
  if (last) {
    const s = last as Snapshot;
    const me = s.players.find((p) => p.id === joined.playerId);
    console.log(
      'phase:',
      s.phase,
      'wave:',
      s.wave,
      'left:',
      s.zombiesLeft,
      'paused:',
      s.paused,
      'hardcore:',
      s.hardcore,
      'mazeSeed:',
      s.mazeSeed,
    );
    console.log('max visible zombies:', zombiesSeen);
    console.log('host self:', me ? `hp=${me.hp} points=${me.points} kills=${me.kills} lvl=${me.level}` : 'missing');
    console.log('interactables:', s.interactables.map((i) => i.label + ':' + i.cost).join(', '));
  }

  host.close();
  guest.close();
  process.exit(0);
}

main().catch((err) => {
  console.error('net test failed:', err);
  process.exit(1);
});
