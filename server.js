'use strict';

const http = require('node:http');
const { readFile } = require('node:fs/promises');
const { createHash, randomInt } = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const { Room, GameError } = require('./game');

const PUBLIC = path.join(__dirname, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8'
};

function localAddresses() {
  // Prefer Wi-Fi/Ethernet over virtual network adapters.
  return Object.entries(os.networkInterfaces())
    .flatMap(([name, addrs]) => addrs
      .filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
      .map(a => ({ name, address: a.address })))
    .sort((a, b) => Number(/^(en|eth|wl|wi-fi)/i.test(b.name)) - Number(/^(en|eth|wl|wi-fi)/i.test(a.name)))
    .map(a => a.address);
}

function inviteOrigin(req) {
  const url = new URL(process.env.PUBLIC_URL || 'http://' + req.headers.host);
  if (!process.env.PUBLIC_URL) {
    if (['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(url.hostname)) {
      url.hostname = localAddresses()[0] || url.hostname;
    }
    if (url.hostname.endsWith('.trycloudflare.com') && req.headers['x-forwarded-proto'] === 'https') {
      url.protocol = 'https:';
    }
  }
  return url.origin;
}

function roomCode(rooms) {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
  } while (rooms.has(code));
  return code;
}

async function parseBody(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new GameError('Send a JSON request.', 415);
  }
  let raw = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) throw new GameError('Request too large.', 413);
  }
  let body;
  try { body = JSON.parse(raw); } catch { /* handled below */ }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new GameError('Invalid request.');
  return body;
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function serveStatic(req, res, pathname) {
  let file;
  try {
    file = path.resolve(PUBLIC, '.' + decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
  } catch {
    throw new GameError('Invalid path.');
  }
  const type = TYPES[path.extname(file)];
  if (!type || !file.startsWith(PUBLIC + path.sep) || file.includes('\0')) {
    throw new GameError('File not found.', 404);
  }
  const content = await readFile(file).catch(() => { throw new GameError('File not found.', 404); });
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': content.length,
    'Cache-Control': 'no-cache'
  });
  res.end(req.method === 'HEAD' ? undefined : content);
}

function roomFor(rooms, code) {
  const room = typeof code === 'string' && rooms.get(code.trim().toUpperCase());
  if (!room) throw new GameError('Room not found. Check the code and try again.', 404);
  return room;
}

function stream(res, rooms, params) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, no-transform',
    'X-Accel-Buffering': 'no',
    'Connection': 'keep-alive'
  });
  res.flushHeaders();
  res.write('retry: 1500\n\n');
  function send(state) {
    if (res.writableLength > 1_000_000) return res.destroy(); // reconnect to the latest state
    res.write('data: ' + JSON.stringify(state) + '\n\n');
    if (state.error) res.end();
  }

  try {
    const room = roomFor(rooms, params.get('code'));
    const player = room.authorize(params.get('token'));
    const unsubscribe = room.subscribe(player, send);
    const keepAlive = setInterval(() => res.write(': ping\n\n'), 15_000);
    res.once('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  } catch (error) {
    if (!(error instanceof GameError)) throw error;
    send({ error: error.message });
  }
}

// Some tunnels buffer SSE. Keep a single subscription across repeated polls so
// clients stay online between requests and presence changes don't cause a loop.
const polls = new WeakMap();
function poll(res, room, { token, since }) {
  const player = room.authorize(token);
  let client = polls.get(player);
  if (!client) {
    client = { waiting: new Set() };
    polls.set(player, client);
    client.unsubscribe = room.subscribe(player, state => {
      if (state.error) {
        clearTimeout(client.expiry);
        polls.delete(player);
      }
      // A fresh timestamp alone is not a state change.
      const version = createHash('sha256')
        .update(JSON.stringify({ ...state, now: 0 })).digest('base64url').slice(0, 16);
      if (version === client.version) return;
      client.version = version;
      client.state = state;
      for (const finish of client.waiting) finish(state);
    });
  }
  clearTimeout(client.expiry);
  client.expiry = setTimeout(() => {
    polls.delete(player);
    client.unsubscribe();
  }, 35_000).unref();
  if (since !== client.version) {
    return json(res, 200, { state: { ...client.state, now: Date.now() }, version: client.version });
  }
  if (client.waiting.size >= 6) throw new GameError('Too many concurrent requests.', 429);
  const timeout = setTimeout(() => finish(null), 15_000);
  function cleanup() {
    clearTimeout(timeout);
    client.waiting.delete(finish);
  }
  function finish(state) {
    cleanup();
    if (state?.error) return json(res, 404, state);
    json(res, 200, { state, version: client.version });
  }
  client.waiting.add(finish);
  res.once('close', cleanup);
}

function action(req, rooms, route, body, hosting) {
  if (route === '/api/create' || route === '/api/join') {
    const origin = hosting ? hosting.publicUrl : inviteOrigin(req);
    const create = route === '/api/create';
    if (create && rooms.size >= 100) throw new GameError('Too many active rooms. Try again later.', 503);
    const room = create ? new Room(roomCode(rooms), body.history) : roomFor(rooms, body.code);
    const session = room.join(body);
    if (create) rooms.set(room.code, room);
    return { ...session, joinUrl: origin ? origin + '/?room=' + room.code : null,
      ...(hosting && { online: true, instance: hosting.instance }) };
  }

  const room = roomFor(rooms, body.code);
  const player = room.authorize(body.token);
  switch (route) {
    case '/api/leave':
      room.leave(body.token);
      if (player.host) rooms.delete(room.code);
      break;
    case '/api/answer':
      room.answer(player, body);
      break;
    case '/api/settings':
    case '/api/start':
    case '/api/replay':
      room.hostAction(player, route.slice(5), body);
      break;
    default:
      throw new GameError('Unknown action.', 404);
  }
  return { ok: true };
}

function createServer(hosting = null) {
  const rooms = new Map();
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const { pathname, searchParams } = new URL(req.url, 'http://localhost');
      // The launcher checks the public route before publishing the invite. Never
      // include room codes, player data, or host credentials in these responses.
      if (hosting && pathname === '/api/hosting' && req.method === 'GET') {
        return json(res, 200, {
          mode: 'byte-battle-online', instance: hosting.instance,
          ready: hosting.ready, publicUrl: hosting.ready ? hosting.publicUrl : null
        });
      }
      if (hosting && pathname === '/api/connection-test' && req.method === 'POST') {
        const { nonce } = await parseBody(req);
        if (typeof nonce !== 'string' || !/^[0-9a-f]{32}$/.test(nonce)) throw new GameError('Invalid check.');
        return json(res, 200, { instance: hosting.instance, nonce });
      }
      if (req.method === 'GET' && pathname === '/api/events') return stream(res, rooms, searchParams);
      if (req.method === 'POST' && pathname.startsWith('/api/')) {
        const body = await parseBody(req);
        if (pathname === '/api/poll') return poll(res, roomFor(rooms, body.code), body);
        return json(res, 200, action(req, rooms, pathname, body, hosting));
      }
      if (req.method === 'GET' || req.method === 'HEAD') return await serveStatic(req, res, pathname);
      throw new GameError('Method not allowed.', 405);
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (error instanceof GameError) return json(res, error.status, { error: error.message });
      if (error.code === 'ERR_INVALID_URL') return json(res, 400, { error: 'Invalid URL.' });
      console.error(error);
      json(res, 500, { error: 'Server error. Please try again.' });
    }
  });
  const maintenance = setInterval(() => {
    for (const [code, room] of rooms) {
      room.sweep(Date.now());
      if (!room.players.size) rooms.delete(code);
    }
  }, 15_000).unref();
  server.once('close', () => {
    clearInterval(maintenance);
    for (const room of rooms.values()) room.close('Server stopped.');
  });
  return server;
}

// Only the double-click Mac launcher requests a browser tab.
function openHost(url) {
  if (process.env.BYTE_BATTLE_OPEN === '1' && process.platform === 'darwin') {
    require('node:child_process').execFile('/usr/bin/open', [url], error => {
      if (error) console.log('Open ' + url + ' in your browser.');
    });
  }
}

function start() {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('Choose a PORT from 0 to 65535. Use 0 for an available port.');
    process.exitCode = 1;
    return;
  }
  if (process.env.PUBLIC_URL && (!URL.canParse(process.env.PUBLIC_URL) ||
      !/^https?:$/i.test(new URL(process.env.PUBLIC_URL).protocol))) {
    console.error('Set PUBLIC_URL to a valid HTTP or HTTPS address.');
    process.exitCode = 1;
    return;
  }
  const server = createServer();
  server.once('error', error => {
    console.error(error.code === 'EADDRINUSE'
      ? 'Port ' + port + ' is busy. Stop the other server or run PORT=0 node server.js.'
      : 'Could not start the game. ' + error.message);
    process.exitCode = 1;
  });
  server.listen(port, '0.0.0.0', () => {
    const activePort = server.address().port;
    console.log('Byte Battle  •  http://localhost:' + activePort);
    for (const address of localAddresses()) console.log('Same network  •  http://' + address + ':' + activePort);
    if (process.env.PUBLIC_URL) console.log('Invite origin  •  ' + new URL(process.env.PUBLIC_URL).origin);
    console.log('Create a room and share its invite link. Keep this terminal open. Press Ctrl+C to stop.');
    openHost('http://localhost:' + activePort);
  });
}

if (require.main === module) start();

module.exports = { createServer, inviteOrigin, openHost };
