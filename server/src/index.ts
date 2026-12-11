import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  MAX_PLAYERS,
  TICK_RATE,
  type ClientMsg,
  type ServerMsg,
} from '../../shared/src/index';
import { type Client, newPlayerId, Room, rooms, makeRoomCode, send } from './Room';

interface LeaderboardEntry {
  name: string;
  wave: number;
  points: number;
  kills: number;
  level: number;
  at: number;
}

const leaderboard: LeaderboardEntry[] = [];
const MAX_LEADERBOARD_ENTRIES = 100;

function addToLeaderboard(entry: LeaderboardEntry): void {
  leaderboard.push(entry);
  leaderboard.sort((a, b) => b.points - a.points || b.wave - a.wave);
  if (leaderboard.length > MAX_LEADERBOARD_ENTRIES) leaderboard.length = MAX_LEADERBOARD_ENTRIES;
}

export function getLeaderboard(limit = 50): LeaderboardEntry[] {
  return leaderboard.slice(0, limit);
}

const PORT = Number(process.env.PORT) || 8080;
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 200;

const here = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIR = process.env.CLIENT_DIR
  ? path.resolve(process.env.CLIENT_DIR)
  : path.resolve(here, '../../client/dist');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

function sendText(res: import('node:http').ServerResponse, code: number, text: string): void {
  res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(text);
}

async function serveStatic(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse): Promise<boolean> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  } catch {
    return false;
  }
  if (pathname === '/') pathname = '/index.html';

  const filePath = path.resolve(CLIENT_DIR, '.' + pathname);
  if (!filePath.startsWith(CLIENT_DIR + path.sep) && filePath !== CLIENT_DIR) return false;

  try {
    const st = await stat(filePath);
    if (!st.isFile()) return false;
    const data = await readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const cache = pathname.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'no-cache';
    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'content-length': data.length,
      'cache-control': cache,
    });
    res.end(req.method === 'HEAD' ? undefined : data);
    return true;
  } catch {
    // SPA fallback: unknown extension-less routes get index.html
    if (!path.extname(pathname)) {
      try {
        const data = await readFile(path.join(CLIENT_DIR, 'index.html'));
        res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
        res.end(req.method === 'HEAD' ? undefined : data);
        return true;
      } catch {
        /* client not built into this deployment */
      }
    }
    return false;
  }
}

const httpServer = createServer((req, res) => {
  const url = req.url || '/';
  if (url === '/health') {
    sendText(res, 200, 'little-rage server ok\n');
    return;
  }
  if (url === '/rooms') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        rooms: Array.from(rooms.values()).map((r) => ({
          code: r.code,
          players: r.size,
          started: r.started,
          hardcore: r.hardcore,
        })),
      }),
    );
    return;
  }
  if (url === '/leaderboard' && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ entries: getLeaderboard(50) }));
    return;
  }
  if (url === '/leaderboard' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try {
        const entry = JSON.parse(body);
        if (entry && typeof entry.name === 'string' && typeof entry.points === 'number') {
          addToLeaderboard({
            name: entry.name.slice(0, 16),
            wave: Math.max(1, Math.floor(entry.wave)),
            points: Math.max(0, Math.floor(entry.points)),
            kills: Math.max(0, Math.floor(entry.kills)),
            level: Math.max(1, Math.floor(entry.level)),
            at: Date.now(),
          });
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        } else {
          res.writeHead(400, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid entry' }));
        }
      } catch {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }
  void serveStatic(req, res).then((served) => {
    if (served) return;
    if (url === '/') {
      sendText(res, 200, 'little-rage server ok\n');
      return;
    }
    sendText(res, 404, 'not found\n');
  });
});

const wss = new WebSocketServer({ server: httpServer, maxPayload: 64 * 1024 });

function sendErr(ws: WebSocket, msg: string): void {
  send(ws, { t: 'error', msg });
}

function normalizeName(raw: unknown): string {
  const name = String(raw ?? '').trim().slice(0, 16);
  return name || 'Survivor';
}

wss.on('connection', (ws) => {
  const client: Client = {
    id: newPlayerId(),
    name: 'Survivor',
    ws,
    ready: false,
    room: null,
    alive: true,
    lastInput: 0,
    lastAct: 0,
  };

  ws.on('message', (data) => {
    if (!client.alive) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(String(data)) as ClientMsg;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'ping') {
      send(ws, { t: 'pong', ts: msg.ts });
      return;
    }

    // Lightweight flood protection for gameplay messages.
    if (msg.t === 'input') {
      const now = Date.now();
      if (now - client.lastInput < 12) return;
      client.lastInput = now;
    } else if (msg.t === 'act') {
      const now = Date.now();
      if (now - client.lastAct < 20) return;
      client.lastAct = now;
    }

    if (msg.t === 'create' || msg.t === 'join') {
      if (client.room) return sendErr(ws, 'Already in a room.');
      client.name = normalizeName(msg.name);

      if (msg.t === 'create') {
        if (rooms.size >= MAX_ROOMS) return sendErr(ws, 'Server is full. Try again soon.');
        const code = makeRoomCode(new Set(rooms.keys()));
        const room = new Room(code, !!msg.hardcore);
        rooms.set(code, room);
        room.add(client);
        console.log(
          `[room] created ${code} by ${client.name}${room.hardcore ? ' (hardcore)' : ''}`,
        );
        return;
      }

      const code = String(msg.code ?? '').trim().toUpperCase();
      if (code.length !== 4) return sendErr(ws, 'Room codes are 4 characters.');
      const room = rooms.get(code);
      if (!room) return sendErr(ws, 'No room with that code.');
      if (room.started) return sendErr(ws, 'That game is already in progress.');
      if (room.size >= MAX_PLAYERS) return sendErr(ws, 'That room is full (20 players).');
      room.add(client);
      console.log(`[room] ${client.name} joined ${code} (${room.size} players)`);
      return;
    }

    if (msg.t === 'leaderboard_get') {
      const limit = typeof msg.limit === 'number' ? Math.min(100, Math.max(1, msg.limit)) : 50;
      send(ws, { t: 'leaderboard', entries: getLeaderboard(limit) });
      return;
    }

    if (!client.room) {
      if (msg.t !== 'leave') sendErr(ws, 'Join a room first.');
      return;
    }
    client.room.handle(client, msg);
  });

  ws.on('close', () => {
    client.alive = false;
    if (client.room) {
      const room = client.room;
      room.remove(client);
      console.log(`[room] ${client.name} left ${room.code} (${room.size} players)`);
    }
  });

  ws.on('error', () => {
    /* ignore */
  });
});

httpServer.listen(PORT, () => {
  console.log(`little-rage server listening on :${PORT} (${TICK_RATE} Hz sim)`);
});

setInterval(() => {
  if (rooms.size > 0) {
    const list = Array.from(rooms.values()).map((r) => r.stats());
    console.log(`[stats] rooms=${rooms.size} :: ${list.join(' | ')}`);
  }
}, 60_000).unref();
