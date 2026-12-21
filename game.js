'use strict';

const { randomBytes, randomInt } = require('node:crypto');
const questions = require('./questions');

class GameError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function normalize(text) {
  return text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

const counts = [5, 10, 15, 20, 30, 40, 60, 80, 100, 120];
const ids = questions.map((_, i) => i);
const calculations = questions.filter(q => q.calculation).length;
const fundamentals = new Set(['Architecture', 'Pipeline', 'Memory', 'GPU']);

// A browser can restore already shown question numbers, never the upcoming deck.
function rotation(saved) {
  const valid = list => Array.isArray(list) && list.length <= ids.length &&
    new Set(list).size === list.length && list.every(i => Number.isInteger(i) && i >= 0 && i < ids.length);
  return {
    seen: valid(saved?.seen) ? [...saved.seen] : [],
    previous: valid(saved?.previous) ? [...saved.previous] : []
  };
}

function record(history, id) {
  if (history.seen.length === ids.length) {
    history.previous = history.seen;
    history.seen = [];
  }
  history.seen.push(id);
}

function draw(count, saved) {
  const history = rotation(saved);
  const picked = new Set();
  const byTopic = new Map();
  while (picked.size < count) {
    const seen = new Set(history.seen.length === ids.length ? [] : history.seen);
    const candidates = shuffle(ids.filter(i => !seen.has(i) && !picked.has(i)));
    const available = new Map();
    for (const id of candidates) {
      const topic = questions[id].topic;
      available.set(topic, (available.get(topic) || 0) + 1);
    }
    const previous = history.seen.length === ids.length ? history.seen : history.previous;
    // Defer the most recent half of the previous cycle, even across a cycle boundary.
    const recent = new Set(previous.slice(-ids.length / 2));
    // Spread the few numerical exercises across the full rotation. At topic
    // ties, give the core concepts the first slots of a short game.
    const position = history.seen.length % ids.length;
    const mathSlot = Math.round((position + 1) * calculations / ids.length) >
      Math.round(position * calculations / ids.length);
    const weight = i => {
      const q = questions[i];
      return Number(Boolean(q.calculation) !== mathSlot) * 10000 +
        (byTopic.get(q.topic) || 0) * 100 - available.get(q.topic) * 4 + Number(recent.has(i)) * 2 +
        Number(!fundamentals.has(q.topic));
    };
    const id = candidates.reduce((a,b) => weight(a) <= weight(b) ? a : b);
    picked.add(id);
    record(history, id);
    const topic = questions[id].topic;
    byTopic.set(topic, (byTopic.get(topic) || 0) + 1);
  }
  return [...picked].reverse();
}

class Room {
  constructor(code, history) {
    this.code = code;
    this.history = rotation(history);
    this.phase = 'lobby';
    this.endsAt = null;
    this.settings = { count: 10, seconds: 20, hostPlays: true };
    this.players = new Map();
    this.rounds = [];
  }

  join({ name, avatar }) {
    if (this.phase !== 'lobby') throw new GameError('Game in progress. Join when the host returns to the lobby.', 409);
    if (this.players.size >= 50) throw new GameError('This room is full.', 409);
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 20 ||
        /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)) {
      throw new GameError('Enter a player name with 1 to 20 characters.');
    }
    if (!Number.isInteger(avatar) || avatar < 0 || avatar > 7) throw new GameError('Choose a valid avatar.');
    if ([...this.players.values()].some(p => normalize(p.name) === normalize(name))) {
      throw new GameError('That name is taken. Pick another name.', 409);
    }
    const player = {
      id: randomBytes(8).toString('hex'), name: name.trim(), avatar, host: !this.players.size,
      score: 0, correct: 0, listeners: new Set(), offlineSince: Date.now()
    };
    const token = randomBytes(24).toString('base64url');
    this.players.set(token, player);
    return { code: this.code, id: player.id, token };
  }

  authorize(token) {
    const player = this.players.get(token);
    if (!player || player.left) throw new GameError('Session expired. Join the room again.', 401);
    return player;
  }

  playing(player) {
    return !player.host || this.settings.hostPlays;
  }

  configure({ count = this.settings.count, seconds = this.settings.seconds, hostPlays = this.settings.hostPlays }) {
    if (!counts.includes(count) || count > questions.length ||
        ![10, 20, 30, 45].includes(seconds) || typeof hostPlays !== 'boolean') {
      throw new GameError('Invalid game settings.');
    }
    this.settings = { count, seconds, hostPlays };
    this.broadcast();
  }

  hostAction(player, action, body) {
    if (!player.host) throw new GameError('Only the host can do that.', 403);
    if (action === 'replay') {
      if (this.phase !== 'results') throw new GameError('The game is not over yet.', 409);
      this.rounds = [];
      for (const [token, p] of this.players) {
        if (p.left) this.players.delete(token);
        else p.score = p.correct = 0;
      }
      this.show('lobby');
      return;
    }
    if (this.phase !== 'lobby') throw new GameError('The game has already started.', 409);
    if (action === 'settings') return this.configure(body);
    if (action !== 'start') throw new GameError('Unknown action.', 404);
    if (!this.settings.hostPlays && ![...this.players.values()].some(p => !p.host && p.listeners.size)) {
      throw new GameError('Wait for a player to join or enable host play.', 409);
    }
    this.deck = draw(this.settings.count, this.history);
    this.show('countdown', 3000);
  }

  // One timer and deadline per room. No client clock or supplied score is trusted.
  show(phase, duration) {
    clearTimeout(this.timer);
    this.phase = phase;
    this.endsAt = duration ? Date.now() + duration : null;
    if (duration) this.timer = setTimeout(() => this.advance(), duration);
    this.broadcast();
  }

  advance() {
    if (this.phase === 'question') {
      // Apply scores together so the leaderboard cannot give hints to other players.
      const round = this.rounds.at(-1);
      for (const p of this.players.values()) {
        const response = round.responses.get(p.id);
        if (response?.correct) {
          p.score += response.points;
          p.correct++;
        }
      }
      this.show('reveal', 4000);
    } else if (this.deck.length) {
      const id = this.deck.pop();
      record(this.history, id);
      this.rounds.push({
        id: randomBytes(8).toString('hex'), item: questions[id],
        number: this.rounds.length + 1, responses: new Map()
      });
      this.show('question', this.settings.seconds * 1000);
    } else {
      this.show('results');
    }
  }

  answer(player, { questionId, answer }) {
    const now = Date.now();
    const round = this.rounds.at(-1);
    if (!this.playing(player)) throw new GameError('Presenters cannot submit answers.', 403);
    if (this.phase !== 'question' || now >= this.endsAt || questionId !== round.id) {
      throw new GameError('This question is closed.', 409);
    }
    if (round.responses.has(player.id)) throw new GameError('Answer already submitted.', 409);
    if (typeof answer !== 'string' || !answer.trim() || answer.length > 80) {
      throw new GameError('Enter an answer up to 80 characters long.');
    }
    const duration = this.settings.seconds * 1000;
    const remaining = Math.min(duration, this.endsAt - now);
    const submitted = answer.trim();
    const candidate = normalize(submitted);
    const valid = [round.item.answer, ...round.item.aliases];
    const correct = valid.some(text => normalize(text) === candidate);
    const points = correct ? 500 + Math.round(500 * remaining / duration) : 0;
    round.responses.set(player.id, { submitted, correct, points, timeMs: duration - remaining });
    if (this.allAnswered()) return this.advance();
    this.send(player, this.publicState());
    this.queueUpdate();
  }

  allAnswered() {
    const responses = this.rounds.at(-1).responses;
    // A brief Wi-Fi drop or refresh should not take away a player's chance to answer.
    const active = [...this.players.values()].filter(p =>
      this.playing(p) && (p.listeners.size || Date.now() - p.offlineSince < 5000));
    return active.length > 0 && active.every(p => responses.has(p.id));
  }

  publicState() {
    const round = ['question', 'reveal'].includes(this.phase) ? this.rounds.at(-1) : null;
    const players = [...this.players.values()].map(p => ({
      id: p.id, name: p.name, avatar: p.avatar, host: p.host, playing: this.playing(p),
      online: p.listeners.size > 0, score: p.score, correct: p.correct,
      answered: !!round?.responses.has(p.id), rank: null
    }));
    players.sort((a, b) => Number(b.playing) - Number(a.playing) || b.score - a.score);
    players.forEach((p, i) => {
      if (p.playing) p.rank = players[i - 1]?.score === p.score ? players[i - 1].rank : i + 1;
    });
    return {
      code: this.code, phase: this.phase, now: Date.now(), endsAt: this.endsAt,
      settings: this.settings, players,
      ...(this.phase === 'lobby' && {
        counts, bankSize: ids.length, remaining: ids.length - this.history.seen.length || ids.length
      }),
      question: round ? {
        id: round.id, number: round.number, prompt: round.item.prompt, topic: round.item.topic
      } : null
    };
  }

  send(player, state) {
    const current = this.rounds.at(-1);
    const revealed = this.phase === 'results' ? this.rounds : this.phase === 'reveal' ? [current] : [];
    const review = revealed.map(({ number, item, responses }) => ({
      number, prompt: item.prompt, topic: item.topic, answer: item.answer,
      explanation: item.explanation, source: item.source,
      ...(responses.get(player.id) ?? { submitted: null, correct: false, points: 0, timeMs: null })
    }));
    const submitted = state.question ? current.responses.get(player.id)?.submitted ?? null : null;
    const personal = { ...state, me: player.id, submitted, review };
    if (player.host) personal.history = this.history;
    for (const listener of player.listeners) listener(personal);
  }

  broadcast() {
    clearTimeout(this.pendingUpdate);
    this.pendingUpdate = null;
    const state = this.publicState();
    for (const player of this.players.values()) this.send(player, state);
  }

  // Coalesce presence and answer counts during a burst, never the phase transitions.
  queueUpdate() {
    this.pendingUpdate ??= setTimeout(() => this.broadcast(), 150);
  }

  subscribe(player, listener) {
    player.listeners.add(listener);
    player.offlineSince = null;
    this.send(player, this.publicState());
    if (this.players.size > 1) this.queueUpdate();
    return () => {
      if (player.listeners.delete(listener) && !player.listeners.size) {
        player.offlineSince = Date.now();
        this.queueUpdate();
      }
    };
  }

  leave(token) {
    const player = this.authorize(token);
    if (player.host) return this.close('The host closed the room.');
    // Retain the final standings until replay, even if the winner leaves.
    if (this.phase === 'results') player.left = true;
    else this.players.delete(token);
    for (const listener of player.listeners) listener({ error: 'You left the room.' });
    player.listeners.clear();
    if (!this.settings.hostPlays && this.players.size === 1 && this.phase !== 'lobby') {
      this.rounds = [];
      this.deck = [];
      this.show('lobby');
    } else if (this.phase === 'question' && this.allAnswered()) {
      this.advance();
    } else {
      this.broadcast();
    }
  }

  sweep(now) {
    for (const [token, p] of this.players) {
      if (p.offlineSince === null) continue;
      const elapsed = now - p.offlineSince;
      if (p.host && elapsed >= 30 * 60_000) {
        this.close('The room expired after 30 minutes without the host.');
        return;
      }
      if (this.phase === 'lobby' && !p.host && elapsed >= 2 * 60_000) this.leave(token);
    }
  }

  close(error) {
    clearTimeout(this.timer);
    clearTimeout(this.pendingUpdate);
    for (const p of this.players.values()) {
      for (const listener of p.listeners) listener({ error });
      p.listeners.clear();
    }
    this.players.clear();
  }
}

module.exports = { Room, GameError };
