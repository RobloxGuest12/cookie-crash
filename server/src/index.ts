import http from 'node:http';
import { WebSocketServer } from 'ws';
import type WebSocket from 'ws';
import { Room } from './room.ts';

const PORT = Number(process.env.PORT ?? 3001);

declare module 'ws' {
  interface WebSocket {
    room: Room | null;
    handleMsg: ((msg: any) => void) | null;
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, uptime: process.uptime() }));
    return;
  }
  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ server });
wss.on('connection', (ws, req) => {
  const roomCode = new URL(req.url ?? '/', 'http://x').searchParams.get('room')?.toUpperCase();
  let room: Room | null = roomCode ? rooms.get(roomCode) ?? null : null;
  if (roomCode && !room) {
    ws.send(JSON.stringify({ t: 'err', msg: 'room not found' }));
    ws.close();
    return;
  }
  ws.room = room;
  ws.handleMsg = (msg: any) => {
    try {
      if (msg.t === 'create') {
        if (ws.room) return;
        room = new Room(ws);
        rooms.set(room.code, room);
        ws.room = room;
      } else {
        ws.room?.onMsg(ws, msg);
      }
    } catch (e: any) {
      ws.send(JSON.stringify({ t: 'err', msg: e.message ?? String(e) }));
    }
  };
  ws.on('message', (data) => {
    let msg: any;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    ws.handleMsg?.(msg);
  });
  ws.on('close', () => {
    const r = ws.room;
    if (r) {
      r.removeClient(ws);
      if (r.clients.length === 0) rooms.delete(r.code);
    }
  });
});

const rooms = new Map<string, Room>();

server.listen(PORT, () => {
  console.log(`[cookie-crash] server on :${PORT} (health: /health)`);
});
