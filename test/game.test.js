'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Room } = require('../game');
const questions = require('../questions');
const matches = require('../answers').createMatcher(questions);

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100_000 });
  const room = new Room('ABC234');
  function join(name) {
    const session = room.join({ name, avatar: 0 });
    const player = room.authorize(session.token);
    const client = { ...session, player };
    client.connect = () => {
      client.disconnect = room.subscribe(player, state => { client.state = state; });
    };
    client.connect();
    client.answer = answer => room.answer(player, { questionId: client.state.question.id, answer });
    return client;
  }
  const host = join('Host');
  const configure = settings => room.hostAction(host.player, 'settings', settings);
  const start = () => room.hostAction(host.player, 'start');
  const tick = ms => t.mock.timers.tick(ms);
  return { room, host, join, configure, start, tick };
}

test('correct answers use server time, wrong answers score zero, ties share rank', t => {
  const { room, host, join, configure, start, tick } = setup(t);
  const guest = join('Guest');
  const other = join('Other');
  configure({ seconds: 10, count: 5 });
  start();
  assert.equal(other.state.phase, 'countdown');
  assert.throws(() => join('Latecomer'), /progress/);
  assert.throws(() => configure({ count: 15 }), /started/);
  tick(3000);
  const { item, id } = room.rounds[0];
  assert.equal(guest.state.endsAt, host.state.endsAt);
  assert.equal(guest.state.endsAt - guest.state.now, 10000);
  assert.deepEqual(host.state.question, { id, number: 1, prompt: item.prompt, topic: item.topic });
  assert.deepEqual(host.state.review, []);
  assert.throws(() => host.answer(' '), /answer/);
  assert.throws(() => room.answer(host.player, { questionId: 'stale', answer: item.answer }), /closed/);
  tick(2000);
  // Include untrusted fields that must be ignored.
  room.answer(host.player, { questionId: id, answer: item.answer.toUpperCase(), points: 2000, timeMs: 0 });
  assert.throws(() => host.answer('again'), /already/);
  tick(2000);
  guest.answer('  ' + (item.aliases[0] ?? item.answer).toLowerCase() + '  ');
  assert.ok(guest.state.players.every(p => p.score === 0));
  assert.ok(guest.state.players.every(p => !('submitted' in p)));
  other.answer('incorrect');
  assert.equal(host.state.phase, 'reveal');
  assert.equal(host.state.review[0].timeMs, 2000);
  assert.equal(host.state.review[0].answer, item.answer);
  assert.equal(guest.state.review[0].timeMs, 4000);
  assert.deepEqual(host.state.players.map(p => p.score), [900, 800, 0]);
  assert.deepEqual(host.state.players.map(p => p.rank), [1, 2, 3]);
  assert.equal(other.state.review[0].points, 0);
  assert.throws(() => other.answer(item.answer), /closed/);
  tick(4000);
  assert.equal(host.state.question.number, 2);
  tick(4000);
  guest.answer(room.rounds[1].item.answer);
  tick(2000);
  host.answer(room.rounds[1].item.answer);
  tick(4000);
  assert.equal(other.state.review[0].submitted, null);
  assert.equal(other.state.review[0].points, 0);
  assert.deepEqual(host.state.players.map(p => p.rank), [1, 1, 3]);
});

test('full presenter game reviews every answer and clears scores on replay', t => {
  const { room, host, join, configure, start, tick } = setup(t);
  configure({ count: 40, hostPlays: false });
  assert.throws(start, /player/);
  const guest = join('Guest');
  start();
  tick(3000);
  assert.throws(() => host.answer('test'), /Presenters/);
  for (let i = 0; i < 40; i++) {
    const item = questions.find(q => q.prompt === guest.state.question.prompt);
    assert.ok(item.source && item.explanation);
    assert.match(item.answer, /^\S+$/);
    guest.answer(item.answer.toLowerCase());
    assert.equal(host.state.review[0].submitted, null);
    assert.equal(guest.state.review[0].points, 1000);
    tick(4000);
  }
  assert.equal(guest.state.phase, 'results');
  assert.equal(guest.state.players[0].score, 40000);
  assert.equal(guest.state.players[0].correct, 40);
  assert.equal(guest.state.players[1].rank, null);
  assert.equal(new Set(guest.state.review.map(r => r.prompt)).size, 40);
  assert.ok(guest.state.review.every(r => r.correct && r.submitted === r.answer.toLowerCase()));
  room.hostAction(host.player, 'replay');
  assert.equal(host.state.phase, 'lobby');
  assert.deepEqual(host.state.review, []);
  assert.ok(guest.state.players.every(p => p.correct === 0 && p.score === 0));
  start();
  assert.equal(guest.state.phase, 'countdown');
});

test('rejoining retains a locked answer, leaving unblocks the round, host closes all streams', t => {
  const { room, host, join, start, tick } = setup(t);
  const guest = join('Guest');
  const other = join('Other');
  start();
  tick(3000);
  guest.answer('locked');
  guest.disconnect();
  tick(500);
  assert.equal(host.state.players.find(p => p.id === guest.id).online, false);
  guest.connect();
  assert.equal(guest.state.submitted, 'locked');
  assert.throws(() => guest.answer('try again'), /already/);
  host.answer('done');
  room.leave(other.token);
  assert.equal(host.state.phase, 'reveal');
  room.leave(host.token);
  assert.match(guest.state.error, /closed/);
  assert.equal(room.players.size, 0);
});

test('the winner can leave results without changing the final standings', t => {
  const { room, host, join, configure, start, tick } = setup(t);
  const winner = join('Winner');
  configure({ count: 5 });
  start();
  tick(3000);
  for (let i = 0; i < 5; i++) {
    winner.answer(room.rounds[i].item.answer);
    host.answer('incorrect');
    tick(4000);
  }
  room.leave(winner.token);
  assert.equal(host.state.phase, 'results');
  assert.equal(host.state.players[0].id, winner.id);
  assert.throws(() => room.authorize(winner.token), /expired/);
  room.hostAction(host.player, 'replay');
  assert.equal(host.state.players.length, 1);
  assert.equal(host.state.players[0].id, host.id);
});

test('a presenter can start over if the last competitor leaves mid-game', t => {
  const { room, host, join, configure, start, tick } = setup(t);
  const competitor = join('Guest');
  configure({ hostPlays: false });
  start();
  tick(3000);
  room.leave(competitor.token);
  tick(30000);
  assert.equal(host.state.phase, 'lobby');
  assert.equal(host.state.question, null);
  assert.equal(host.state.endsAt, null);
});

test('a presenter needs an online player and a brief disconnect preserves the answer window', t => {
  const { room, host, join, configure, start, tick } = setup(t);
  configure({ hostPlays: false });
  const guest = join('Guest');
  guest.disconnect();
  assert.throws(start, /player/);
  guest.connect();
  const second = join('Second');
  start();
  tick(3000);
  guest.disconnect();
  tick(250);
  second.answer('wrong');
  assert.equal(host.state.phase, 'question');
  guest.connect();
  guest.answer(room.rounds[0].item.answer);
  assert.equal(guest.state.phase, 'reveal');
  guest.disconnect();
  tick(4000);
  tick(3000);
  second.answer('wrong');
  assert.equal(host.state.phase, 'reveal');
});

test('room settings and membership are validated and abandoned lobbies expire', t => {
  const { room, host, join, configure } = setup(t);
  assert.throws(() => join(' HOST '), /taken/);
  assert.throws(() => join('  '), /name/);
  assert.throws(() => room.join({ name: 'x', avatar: 8 }), /avatar/);
  assert.throws(() => configure({ seconds: '10' }), /settings/);
  assert.throws(() => configure({ count: 44 }), /settings/);
  assert.throws(() => configure({ hostPlays: 0 }), /settings/);
  for (let i = 1; i < 50; i++) join('Guest ' + i).disconnect();
  assert.throws(() => join('Guest 50'), /full/);
  room.sweep(Date.now() + 120000);
  assert.equal(room.players.size, 1);
  host.disconnect();
  room.sweep(Date.now() + 1800000);
  assert.equal(room.players.size, 0);
});

test('the bank has 320 distinct prompts and each includes its own answer, explanation and source', () => {
  assert.equal(questions.length,320);
  assert.equal(new Set(questions.map(q=>q.prompt)).size,320);
  const totals = {};
  for(const q of questions) {
    assert.match(q.answer,/^\S+$/);
    assert.ok(Array.isArray(q.aliases));
    assert.match(q.source,/^((Slide|Number guide|Panel question) \d{2}|Project README|Architecture guide|Research notes|Shared SRAM RTL|General concept)$/);
    assert.ok(q.explanation && q.prompt);
    totals[q.topic] = (totals[q.topic] || 0) + 1;
  }
  assert.deepEqual(Object.values(totals),Array(8).fill(40));
});

test('32 default games cover all 320 questions before repeating, with history visible only to the host', t => {
  const { room, host, join, start, tick } = setup(t);
  const guest = join('Player 2');
  const seen = new Set();
  for(let game=0; game<32; game++) {
    assert.equal(host.state.remaining, 320 - game*10);
    start();
    tick(3000);
    for(let i=0; i<10; i++) {
      const q=guest.state.question;
      assert.equal(guest.state.history,undefined);
      assert.ok(!seen.has(q.prompt));
      seen.add(q.prompt);
      guest.answer('wrong');
      host.answer('wrong');
      tick(4000);
    }
    assert.equal(host.state.phase,'results');
    room.hostAction(host.player,'replay');
  }
  assert.equal(seen.size,320);
  assert.equal(host.state.remaining,320);
  assert.equal(host.state.history.seen.length,320);
});

test('new rooms can restore progress and crossing a shuffle never repeats a question within one game', t => {
  t.mock.timers.enable({ apis: ['setTimeout','Date'], now: 100000 });
  const room=new Room('TEST23',{seen:Array.from({length:315},(_,i)=>i)});
  const host=room.authorize(room.join({name:'Maker',avatar:0}).token);
  room.subscribe(host,()=>{});
  room.hostAction(host,'settings',{count:320});
  room.hostAction(host,'start');
  t.mock.timers.tick(3000);
  const used=new Set();
  for(let n=0;n<320;n++) {
    const {id,item}=room.rounds.at(-1);
    if(n<5) assert.ok(questions.indexOf(item)>=315);
    used.add(item.prompt);
    room.answer(host,{questionId:id,answer:item.answer});
    t.mock.timers.tick(4000);
  }
  assert.equal(used.size,320);
  assert.equal(host.correct,320);
  assert.equal(room.phase,'results');
  const invalid=new Room('TEST24',{seen:[5,5,-1,1.25],previous:'wrong type'});
  assert.deepEqual(invalid.history,{seen:[],previous:[]});
});

test('each rotation spreads the calculations across games', t => {
  const { room, host, start, tick } = setup(t);
  const total = questions.filter(q => q.calculation).length;
  let found = 0;
  for (let n=0; n<32; n++) {
    let inGame = 0;
    start();
    tick(3000);
    for (let i=0; i<10; i++) {
      const {item} = room.rounds.at(-1);
      if (item.calculation) inGame++;
      host.answer(item.answer);
      tick(4000);
    }
    assert.ok(inGame <= 1);
    found += inGame;
    room.hostAction(host.player,'replay');
  }
  assert.equal(found,total);
});

const ask = text => {
  const found = questions.filter(q => q.prompt.includes(text));
  assert.equal(found.length,1,text);
  return found[0];
};

test('answers accept typos, plurals, filler words, punctuation and spelled-out numbers', () => {
  for (const [prompt, ...answers] of [
    ['technique groups GPU requests', 'coalesing', 'Coalescing.', 'coalescng', 'colaescing'],
    ['decides which processor gets to use shared memory', 'arbitraton', 'arbitation', 'the arbitration'],
    ['chooses the next warp', 'schedular', 'warp schedler', 'it is the scheduler'],
    ['must the pipeline do', 'stal', 'stalled'],
    ['Which arbitration policy', 'round robin', 'roundrobin', 'Round-Robbin'],
    ['instruction set family', 'riscv', 'RISC V', 'risc-v'],
    ['How many lanes execute together', '16', 'sixteen', 'sixten', '16 lanes', ' 16. '],
    ['How many 32-bit words fit', '4,096', '4096 words', 'four thousand and ninety six'],
    ['What fraction of the line', 'half', '1/2', '0.5', '50%'],
    ['Which CPU byte address starts the GPU', '0X4000', '4000'],
  ]) for (const answer of answers) assert.ok(matches(ask(prompt),answer),`${prompt}: ${answer}`);
});

test('a different term or number is never accepted as a typo', () => {
  for (const [prompt, ...answers] of [
    ['one row of words across all', 'lane', 'link', 'bank'],
    ['call a group of threads', 'wrap', 'lane'],
    ['type of RAM serves', 'DRAM', 'BRAM'],
    ['applies a single instruction to multiple threads', 'SIMD'],
    ['saved inside or outside', 'inside'],
    ['aligned or misaligned', 'aligned'],
    ['transfers increase or decrease', 'increase', 'not decrease'],
    ['contents specified or unspecified', 'specified'],
    ['restoring or non-restoring', 'restoring'],
    ['How many lanes execute together', '15', '1.6', '1/6', 'sixty', '160', '-16', ''],
    ['How many warps must halt', '5', 'forty', '?!'],
    ['last valid CPU byte address', '0x3FFE', '0x4000'],
  ]) for (const answer of answers) assert.ok(!matches(ask(prompt),answer),`${prompt}: ${answer}`);
  // Every listed answer works, and no either-or prompt accepts both choices.
  for (const q of questions) {
    for (const answer of [q.answer,...q.aliases]) assert.ok(matches(q,answer),`${q.prompt}: ${answer}`);
    const pair = q.prompt.match(/([\w-]+) or ([\w-]+)\?$/);
    if (pair) assert.ok(!(matches(q,pair[1]) && matches(q,pair[2])),q.prompt);
  }
});
