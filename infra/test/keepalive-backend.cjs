// Искусственный upstream: его таймаут длиннее Caddy, идентификатор отличает TCP-соединения.
const http = require('node:http');
const connections = new WeakMap();
let sequence = 0;
const server = http.createServer({ keepAliveTimeout: 30_000 }, (req, res) => {
  req.resume();
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ connection: connections.get(req.socket) }));
});
server.on('connection', (socket) => connections.set(socket, ++sequence));
server.listen(3000, '0.0.0.0');
