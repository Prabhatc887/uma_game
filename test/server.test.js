'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { createServer, inviteOrigin } = require('../server');
const questions = require('../questions');

async function setup(t) {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });

  async function post(route, body, status = 200) {
    const result = await fetch(origin + '/api/' + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const data = await result.json();
    assert.equal(result.status, status, route + ' ' + JSON.stringify(data));
    if (status >= 400) assert.ok(data.error);
    return data;
  }

  async function events({ code, token }) {
    const result = await fetch(origin + '/api/events?' + new URLSearchParams({ code, token }));
    assert.match(result.headers.get('content-type'), /^text\/event-stream/);
    const reader = result.body.pipeThrough(new TextDecoderStream()).getReader();
    let data = '';
    return async function next(matches = () => true) {
      for (;;) {
        while (!data.includes('\n\n')) {
          const { done, value } = await reader.read();
          assert.ok(!done, 'Premature end of event stream');
          data += value;
        }
        const end = data.indexOf('\n\n');
        const message = data.slice(0, end);
        data = data.slice(end + 2);
        if (message.startsWith('data: ')) {
          const state = JSON.parse(message.slice(6));
          if (matches(state)) return state;
        }
      }
    };
  }
  return { origin, events, post };
}

test('invites use HTTPS for quick tunnels and respect an explicit public origin', t => {
  const old = process.env.PUBLIC_URL;
  t.after(() => {
    if (old === undefined) delete process.env.PUBLIC_URL;
    else process.env.PUBLIC_URL = old;
  });
  delete process.env.PUBLIC_URL;
  const request = host => ({ headers: { host, 'x-forwarded-proto': 'https' } });
  assert.equal(inviteOrigin(request('lobby.trycloudflare.com')), 'https://lobby.trycloudflare.com');
  assert.equal(inviteOrigin(request('192.168.1.30:3000')), 'http://192.168.1.30:3000');
  process.env.PUBLIC_URL = 'https://quiz.example.com/';
  assert.equal(inviteOrigin(request('localhost:3000')), 'https://quiz.example.com');
});

test('HTTP serves only public assets, limits access to sessions and enforces host rights', async t => {
  const { origin, events, post } = await setup(t);
  for (const file of ['/questions.js', '/%2e%2e%2Fquestions.js', '/server.js', '/game.js']) {
    assert.equal((await fetch(origin + file)).status, 404);
  }
  assert.equal((await fetch(origin + '/gamepad.svg')).headers.get('content-type'), 'image/svg+xml');
  const host = await post('create', { name: 'Bob', avatar: 0 });
  assert.match(host.code, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.ok(host.joinUrl.endsWith('/?room=' + host.code));
  const guest = await post('join', { code: host.code.toLowerCase(), name: 'Jane', avatar: 1 });
  await post('start', guest, 403);
  await post('settings', { ...guest, count: 20 }, 403);
  await post('poll', { code: host.code, token: 'wrong' }, 401);
  const expired = await events({ code: host.code, token: 'wrong' });
  assert.match((await expired()).error, /expired/);
  await post('leave', host);
  await post('poll', guest, 404);
});

test('SSE and long polling share stable presence, questions, deadlines and results', { timeout: 12000 }, async t => {
  const { events, post } = await setup(t);
  const host = await post('create', { name: 'Host', avatar: 4 });
  const next = await events(host);
  const lobby = await next();
  assert.equal(lobby.phase, 'lobby');
  assert.ok(!JSON.stringify(lobby).includes(host.token));
  const player = await post('join', { name: 'Guest', avatar: 1, code: host.code });
  const first = await post('poll', player);
  assert.equal(first.state.me, player.id);
  const joined = await next(s => s.players.length === 2);
  assert.ok(joined.players.every(p => p.online));
  const second = await post('poll', player);
  assert.equal(first.version, second.version);
  const pending = post('poll', { ...player, since: first.version });
  await post('settings', { ...host, count: 10 });
  await delay(250);
  await post('start', host);
  const countdown = await pending;
  assert.equal(countdown.state.phase, 'countdown');
  assert.notEqual(countdown.version, first.version);
  const question = await post('poll', { ...player, since: countdown.version });
  const live = await next(s => s.phase === 'question');
  assert.deepEqual(live.question, question.state.question);
  assert.equal(live.endsAt, question.state.endsAt);
  const questionId = live.question.id;
  const answer = questions.find(q => q.prompt === live.question.prompt).answer;
  await post('answer', { ...host, questionId, answer });
  await post('answer', { ...host, questionId, answer }, 409);
  await post('answer', { ...player, questionId, answer: 'wrong' });
  const reveal = await post('poll', player);
  assert.equal(reveal.state.phase, 'reveal');
  assert.equal(reveal.state.review[0].points, 0);
  assert.equal(reveal.state.review[0].answer, answer);
  const result = await next(s => s.phase === 'reveal');
  assert.ok(result.review[0].points > 500);
  const closed = post('poll', { ...player, since: reveal.version }, 404);
  await delay(50);
  await post('leave', host);
  await closed;
  assert.match((await next()).error, /closed/);
});

test('online hosting verifies a return trip to this instance and withholds unverified links', async t => {
  const { checkPublic, reuse } = require('../tunnel');
  const status = { instance: 'test-instance', ready: false, publicUrl: null };
  const server = createServer(status);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const local='http://127.0.0.1:'+server.address().port;
  t.after(()=>{ server.close(); server.closeAllConnections(); });
  const getStatus=async()=> (await fetch(local+'/api/hosting')).json();
  const request=async (action,body)=> (await fetch(local+'/api/'+action,{
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  })).json();
  const host=await request('create',{name:'Hosting',avatar:1});
  assert.equal(host.online,true);
  assert.equal(host.joinUrl,null);
  assert.equal((await getStatus()).publicUrl,null);
  assert.equal(await reuse(local),true);
  await assert.rejects(checkPublic(local,'wrong-instance'),/Unexpected game server/);
  await checkPublic(local,status.instance);
  status.publicUrl='https://test.trycloudflare.com';
  status.ready=true;
  const guest=await request('join',{name:'Joining',code:host.code,avatar:2});
  assert.equal(guest.joinUrl,status.publicUrl+'/?room='+host.code);
  assert.equal((await getStatus()).publicUrl,status.publicUrl);
  status.ready=false;
  assert.equal((await getStatus()).publicUrl,null);
  assert.equal(JSON.stringify(await getStatus()).includes(host.token),false);
});
