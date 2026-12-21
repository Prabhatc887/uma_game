'use strict';

const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { existsSync } = require('node:fs');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { createServer, openHost } = require('./server');

// A generated hostname can exist before DNS or the connection to the Mac works.
// Exercise a real POST through the public origin and check it reaches this server.
async function checkPublic(url, instance) {
  const nonce = randomBytes(16).toString('hex');
  const response = await fetch(url + '/api/connection-test', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(7000),
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify({ nonce })
  });
  if (!response.ok) throw Error('HTTP ' + response.status);
  const data = await response.json();
  if (data.instance !== instance || data.nonce !== nonce) throw Error('Unexpected game server');
}

async function reuse(local) {
  try {
    const response = await fetch(local + '/api/hosting', { redirect: 'error', signal: AbortSignal.timeout(2000) });
    const status = await response.json();
    if (status.mode !== 'byte-battle-online') return false;
    console.log('Byte Battle is already hosting. Reopening ' + local);
    console.log('Keep the original hosting window open.');
    openHost(local);
    return true;
  } catch {
    return false;
  }
}

function start() {
  // A stable loopback address lets a second launch find the current game.
  const port = Number(process.env.PORT || 31376);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('Choose a valid PORT from 0 to 65535.');
    process.exitCode = 1;
    return;
  }

  const hosting = { instance: randomBytes(16).toString('hex'), publicUrl: null, ready: false };
  const server = createServer(hosting);
  let tunnel, retry, timeout, monitor;
  let stopping = false;
  let failures = 0;
  let attempts = 0;
  let local;

  function stop(error) {
    if (stopping) return;
    stopping = true;
    clearTimeout(timeout);
    clearTimeout(retry);
    clearTimeout(monitor);
    if (error) {
      console.error(error);
      process.exitCode = 1;
    }
    server.close();
    server.closeAllConnections();
    if (tunnel?.pid && tunnel.exitCode === null && tunnel.signalCode === null) {
      tunnel.kill();
      setTimeout(() => tunnel.kill('SIGKILL'), 3000).unref();
    }
  }

  async function check(child, url) {
    if (stopping || child !== tunnel) return;
    let failure;
    try { await checkPublic(url, hosting.instance); }
    catch (err) { failure = err.cause?.code || err.message; }
    if (stopping || child !== tunnel) return;
    if (!failure) {
      failures = 0;
      attempts = 0;
      if (!hosting.ready) {
        console.log('Public connection verified  •  ' + url);
        console.log('Copy the current invite from the lobby. Old links expire when hosting stops.');
      }
      hosting.publicUrl = url;
      hosting.ready = true;
    } else {
      if (hosting.ready || failures % 6 === 0) {
        console.log('Waiting for public access (' + failure + '). Retrying automatically…');
      }
      hosting.ready = false;
      failures++;
      // A connector may register even when its temporary hostname was never
      // published. Rotate only unpublished addresses. Never discard a working
      // invite just because the host briefly lost its connection.
      if (!hosting.publicUrl && failures >= 28 && attempts < 4) {
        console.log('This address never became reachable. Trying a new one…');
        child.kill();
        return;
      }
    }
    monitor = setTimeout(() => check(child, url), hosting.ready ? 20000 : 4000);
  }

  function connect() {
    failures = 0;
    attempts++;
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^TUNNEL_/i.test(key)));
    // Some home routers time out on Cloudflare's SRV records. This resolver
    // applies only to the tunnel process, leaving the OS settings alone.
    env.TUNNEL_DNS_RESOLVER_ADDRS = '1.1.1.1:53';
    const macHelper = path.join(__dirname, '.tools', 'cloudflared');
    const executable = process.platform === 'darwin' && process.arch === 'arm64' && existsSync(macHelper)
      ? macHelper : 'cloudflared';
    const child = spawn(executable, ['tunnel', '--config=', '--no-autoupdate', '--url', local], {
      env, stdio: ['ignore', 'pipe', 'pipe']
    });
    tunnel = child;
    let found = false;
    let registered = false;
    child.once('error', error => stop(error.code === 'ENOENT'
      ? 'Install cloudflared and add it to your PATH for online play.'
      : 'Could not run cloudflared. ' + error.message));
    child.once('close', () => {
      if (stopping) return;
      clearTimeout(timeout);
      clearTimeout(monitor);
      tunnel = null;
      hosting.ready = false;
      hosting.publicUrl = null;
      console.log('Public connection closed. Keeping your room open and requesting a new link…');
      retry = setTimeout(connect, attempts >= 4 ? 60000 : 4000);
    });
    timeout = setTimeout(() => {
      console.log('Still waiting for a tunnel address. Check your internet connection.');
      child.kill();
    }, 90000);
    for (const input of [child.stdout, child.stderr]) {
      createInterface({ input }).on('line', line => {
        if (stopping) return;
        if (!registered && line.includes('Registered tunnel connection')) {
          registered = true;
          console.log('Connected to Cloudflare. Checking the public address…');
        }
        if (found) return;
        const match = line.match(/https:\/\/(?!(?:api|www)\.)[a-z0-9-]+\.trycloudflare\.com(?=$|[\s/"|])/i);
        if (!match) return;
        found = true;
        clearTimeout(timeout);
        check(child, match[0]);
      });
    }
  }

  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop());
  process.once('exit', () => tunnel?.kill());
  server.once('error', async error => {
    if (error.code === 'EADDRINUSE' && await reuse('http://127.0.0.1:' + port)) return;
    stop('Could not start the game. ' + error.message + ' Try PORT=0 node tunnel.js.');
  });

  server.listen(port, '127.0.0.1', () => {
    local = 'http://127.0.0.1:' + server.address().port;
    console.log('Host controls  •  ' + local);
    console.log('Keep this window open and your Mac awake. Control+C stops hosting.');
    console.log('Checking internet access. The invite will appear in your lobby when ready.');
    connect();
    openHost(local);
  });
}

if (require.main === module) start();

module.exports = { checkPublic, reuse };
