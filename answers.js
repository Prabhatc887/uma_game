'use strict';

// Decides whether a typed answer is close enough to an accepted one.
// Small slips pass. A different real term (lane/line, inside/outside, SRAM/DRAM)
// never passes as a typo, and numbers must have the right value.

const units = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const numberWords = new Map(units.map((word, i) => [word, i]));
['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
  .forEach((word, i) => numberWords.set(word, (i + 2) * 10));
const scales = new Map([['hundred', 100], ['thousand', 1000]]);

const fillers = new Set(['the', 'a', 'an', 'it', 'its', 'is', 'they', 'are', 'by', 'in', 'to', 'using', 'called']);

// Near neighbors of accepted answers that may not appear anywhere in the bank.
const reserved = ['SIMD', 'MIMD', 'SISD', 'DRAM', 'BRAM', 'EPROM', 'link', 'word', 'warp', 'wrap', 'lane', 'line',
  'signed', 'unsigned', 'synchronous', 'asynchronous', 'increase', 'decrease', 'inside', 'outside',
  'aligned', 'misaligned', 'temporal', 'spatial', 'static', 'dynamic', 'restoring', 'multiplexer', 'demultiplexer',
  'encoder', 'decoder', 'subtraction', 'multiplication', 'division', 'start', 'stop', 'stall', 'overflow', 'underflow',
  'specified', 'column', 'row', 'coherent', 'incoherent', 'before', 'after', 'raise', 'lower', 'higher', 'faster', 'slower'];

function joinNumbers(tokens) {
  const out = [];
  let total = null, part = 0, previous = null;
  const flush = () => {
    if (total !== null) out.push(String(total + part));
    total = null;
    part = 0;
    previous = null;
  };
  for (const token of tokens) {
    if (numberWords.has(token)) {
      const value = numberWords.get(token);
      // "sixty four" is one number. "four four" is two.
      const continues = previous === 'scale' || (previous === 'tens' && value > 0 && value < 10);
      if (!continues) flush();
      total ??= 0;
      part += value;
      previous = value >= 20 ? 'tens' : 'unit';
    } else if (scales.has(token) && total !== null) {
      if (token === 'hundred') part = (part || 1) * 100;
      else {
        total += (part || 1) * 1000;
        part = 0;
      }
      previous = 'scale';
    } else if (token === 'and' && previous === 'scale') {
      // "one hundred and ten"
    } else {
      flush();
      out.push(token);
    }
  }
  flush();
  return out;
}

function tokens(text) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/×/gu, 'x').replace(/[−–]/gu, '-')
    .replace(/(\d),(?=\d{3}(?!\d))/gu, '$1')
    .replace(/(^|\s)-(?=\d)/gu, '$1minus ')
    // Keep decimals, fractions and ranges distinct from plain integers.
    .replace(/(\d)\.(?=\d)/gu, '$1p').replace(/(\d)\s*[/:-]\s*(?=\d)/gu, '$1over')
    .replace(/['’.]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim().split(' ').filter(Boolean);
}

const compact = list => {
  const kept = list.filter(token => !fillers.has(token));
  return joinNumbers(kept.length ? kept : list).join('');
};
const canonical = text => compact(tokens(text));
const hasDigit = text => /\d/u.test(text);

// Plurals and simple verb endings count as the same word.
function stem(word) {
  if (hasDigit(word)) return word;
  let base = word;
  if (base.length > 4 && base.endsWith('s') && !base.endsWith('ss')) base = base.slice(0, -1);
  for (const ending of ['ing', 'ed']) {
    if (base.length - ending.length >= 4 && base.endsWith(ending)) {
      base = base.slice(0, -ending.length);
      break;
    }
  }
  return base.length > 4 && base.endsWith('e') ? base.slice(0, -1) : base;
}

// Edit distance in which swapping two neighboring letters counts as one slip.
function distance(a, b) {
  let before = [], last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], before[j - 2] + 1);
      }
    }
    before = last;
    last = row;
  }
  return last[b.length];
}

// "stal" for "stall" or "resset" for "reset"
const single = word => word.replace(/(.)\1+/gu, '$1');

const allowance = length => length < 4 ? 0 : length < 7 ? 1 : length < 11 ? 2 : 3;

const opposites = ['un', 'non', 'mis', 'in', 'im', 'dis', 'de', 'a', 'not'];
const negates = (a, b) => opposites.some(prefix => prefix + a === b || prefix + b === a);

function slips(typed, target) {
  const limit = allowance(Math.min(typed.length, target.length));
  if (!limit || hasDigit(target) || Math.abs(typed.length - target.length) > limit || negates(typed, target)) return Infinity;
  if (target.length < 7 && typed[0] !== target[0]) return Infinity;
  const count = distance(typed, target);
  return count <= limit ? count : Infinity;
}

// Repairs a misspelled number word, such as "sixten", for numeric answers only.
const notNumbers = new Set(['none', 'fine', 'there', 'fire', 'file', 'line', 'time', 'sever', 'tent']);
function repairNumber(token) {
  if (token.length < 4 || notNumbers.has(token) || hasDigit(token) || numberWords.has(token) || scales.has(token)) return token;
  const close = [...numberWords.keys(), ...scales.keys()]
    .filter(word => word.length > 3 && word[0] === token[0] && distance(token, word) === 1);
  return close.length === 1 ? close[0] : token;
}

function createMatcher(questions) {
  const vocabulary = new Set(reserved.map(canonical));
  const accepted = new Map();
  for (const q of questions) {
    const forms = [...new Set([q.answer, ...q.aliases].map(canonical))];
    accepted.set(q, forms);
    forms.forEach(form => vocabulary.add(form));
  }
  const terms = [...vocabulary].filter(term => term.length > 2 && !hasDigit(term));

  return function matches(question, text) {
    const words = tokens(text);
    const typed = compact(words);
    if (!typed) return false;
    const forms = accepted.get(question);
    if (forms.includes(typed)) return true;
    if (hasDigit(forms[0]) && forms.includes(compact(words.map(repairNumber)))) return true;
    if (hasDigit(typed)) return false;

    const stems = new Set(forms.map(stem));
    if (stems.has(stem(typed))) return true;

    if (typed.length > 3 && !vocabulary.has(typed) && forms.some(form => single(form) === single(typed))) return true;

    const best = Math.min(...forms.map(form => slips(typed, form)));
    if (best === Infinity) return false;
    // The answer must be the closest known term. Words offered in the prompt,
    // such as the other half of an either-or question, are rivals too.
    const rivals = [...terms, ...tokens(question.prompt).filter(word => word.length > 2)];
    return rivals.every(term => stems.has(stem(term)) ||
      Math.abs(term.length - typed.length) > best || distance(typed, term) > best);
  };
}

module.exports = { createMatcher };
