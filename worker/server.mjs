import { createServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '127.0.0.1';
const rooms = new Map();
const server = createServer((_req, res) => {
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Use /room/123456');
});
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const room = new URL(req.url, 'http://localhost').pathname.match(/^\/room\/([0-9]{6})$/)?.[1];
  if (!room) {
    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  const members = rooms.get(room) || new Set();
  for (const member of members) if (member.readyState !== WebSocket.OPEN) members.delete(member);
  if (members.size >= 2) {
    socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    members.add(ws);
    rooms.set(room, members);
    const remove = () => {
      members.delete(ws);
      if (members.size === 0) rooms.delete(room);
    };
    ws.on('message', (data) => {
      let msg;
      try { msg = JSON.parse(data.toString()); } catch { return; }
      if (!['offer', 'answer', 'candidate', 'text', 'hello'].includes(msg.type)) return;
      const payload = JSON.stringify(msg);
      for (const peer of members) if (peer !== ws && peer.readyState === WebSocket.OPEN) peer.send(payload);
    });
    ws.on('close', remove);
    ws.on('error', remove);
    wss.emit('connection', ws, req);
  });
});

server.listen(port, host, () => console.log(`Signaling server listening on ${host}:${port}`));
