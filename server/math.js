const LIMIT = 10n ** 100n;

function gcd(a, b) { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a || 1n; }
function rational(n, d = 1n) {
  if (d === 0n) throw new Error('Division by zero');
  if (d < 0n) { n = -n; d = -d; }
  const factor = gcd(n, d); n /= factor; d /= factor;
  if (n > LIMIT || n < -LIMIT || d > LIMIT) throw new Error('Number is too large');
  return { n, d };
}
function decimal(value) {
  const [whole, fraction = ''] = value.split('.');
  return rational(BigInt(`${whole || '0'}${fraction}`), 10n ** BigInt(fraction.length));
}
const add = (a, b) => rational(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a, b) => rational(a.n * b.d - b.n * a.d, a.d * b.d);
const mul = (a, b) => rational(a.n * b.n, a.d * b.d);
const div = (a, b) => rational(a.n * b.d, a.d * b.n);
function integerRoot(n) {
  if (n < 0n) return null;
  if (n < 2n) return n;
  let x = n, y = (x + 1n) / 2n;
  while (y < x) { x = y; y = (x + n / x) / 2n; }
  return x;
}
function sqrt(a) {
  if (a.n < 0n) throw new Error('Square root of a negative number');
  const n = integerRoot(a.n), d = integerRoot(a.d);
  if (n * n === a.n && d * d === a.d) return rational(n, d);
  const result = Math.sqrt(Number(a.n) / Number(a.d));
  if (!Number.isFinite(result)) throw new Error('Number is too large');
  return { approximate: result };
}
function asNumber(value) { return value.approximate ?? Number(value.n) / Number(value.d); }
function power(a, b) {
  if (b.d !== 1n || b.n > 100n || b.n < -100n) throw new Error('Power must be a whole number from -100 to 100');
  const exponent = Number(b.n);
  if (exponent < 0) return rational(a.d ** BigInt(-exponent), a.n ** BigInt(-exponent));
  return rational(a.n ** BigInt(exponent), a.d ** BigInt(exponent));
}
function format(value) {
  if (value.approximate !== undefined) return Number(value.approximate.toPrecision(12)).toString();
  const negative = value.n < 0n, numerator = negative ? -value.n : value.n;
  const whole = numerator / value.d;
  let remainder = numerator % value.d;
  if (!remainder) return `${negative ? '-' : ''}${whole}`;
  let digits = '';
  for (let i = 0; remainder && i < 60; i++) { remainder *= 10n; digits += (remainder / value.d).toString(); remainder %= value.d; }
  digits = digits.replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}.${digits}`;
}

function tokenize(input) {
  const tokens = input.match(/sqrt|\d+(?:\.\d+)?|[()+\-*/^%]/gi) || [];
  if (tokens.length > 300 || tokens.some(token => /^\d/.test(token) && token.replace(/\D/g, '').length > 100)) throw new Error('Expression is too large');
  if (tokens.join('') !== input.replace(/\s+/g, '')) throw new Error('Unsupported expression');
  return tokens;
}
function parseExpression(input) {
  const tokens = tokenize(input); let cursor = 0;
  const peek = () => tokens[cursor];
  const take = () => tokens[cursor++];
  function primary() {
    if (peek() === '+' || peek() === '-') { const sign = take(); const value = primary(); return sign === '-' ? rational(-value.n, value.d) : value; }
    if (peek()?.toLowerCase() === 'sqrt') { take(); if (take() !== '(') throw new Error('Use sqrt(number)'); const value = sum(); if (take() !== ')') throw new Error('Missing closing parenthesis'); return sqrt(value); }
    if (take() === '(') { const value = sum(); if (take() !== ')') throw new Error('Missing closing parenthesis'); return value; }
    const token = tokens[cursor - 1];
    if (token == null || !/^\d+(?:\.\d+)?$/.test(token)) throw new Error('Expected a number');
    return decimal(token);
  }
  function exponent() { let left = primary(); if (peek() === '^') { take(); left = power(left, exponent()); } return left; }
  function product() {
    let left = exponent();
    while (['*', '/'].includes(peek())) { const operator = take(); const right = exponent(); left = operator === '*' ? mul(left, right) : div(left, right); }
    return left;
  }
  function sum() { let left = product(); while (peek() === '+' || peek() === '-') { const op = take(); const right = product(); left = op === '+' ? add(left, right) : sub(left, right); } return left; }
  const result = sum(); if (cursor !== tokens.length) throw new Error('Unexpected expression text'); return result;
}

function normalizeQuestion(question) {
  let text = question.toLowerCase().trim().replace(/[?!.]+$/g, '').replace(/,/g, '');
  let answerOnly = /\bonly\s+(?:the\s+)?answer\b|\banswer\s+only\b|\bsirf\s+answer\b|\bkeval\s+answer\b/i.test(text);
  // Common Hindi/Hinglish multiplication form: “45 ka 47 se guna kitna hai”.
  const hinglish = text.match(/(-?\d+(?:\.\d+)?)\s+ka\s+(-?\d+(?:\.\d+)?)\s+se\s+(?:guna|multiply)\b/);
  if (hinglish) return { expression: `${hinglish[1]}*${hinglish[2]}`, answerOnly };
  text = text.replace(/\b(?:what\s+is|calculate|compute|solve|evaluate|find|please|tell\s+me|only\s+answer|answer\s+only|the\s+answer\s+is|result\s+of|ka\s+result|kitna\s+hai|kya\s+hai)\b/g, ' ');
  text = text.replace(/^\s*[:=]+\s*/, '');
  text = text.replace(/\b(?:multiplied\s+by|times|into|guna|गुना)\b/g, '*')
    .replace(/\b(?:divided\s+by|divide(?:d)?\s+by|over|bhag|भाग)\b/g, '/')
    .replace(/\b(?:plus|added\s+to|add|jod|जोड़)\b/g, '+')
    .replace(/\b(?:minus|subtract(?:ed)?\s+by|ghata|घटा)\b/g, '-');
  text = text.replace(/(?<=\d)\s*[x×]\s*(?=[\d(])/g, '*').replace(/√\s*(\d+(?:\.\d+)?|\([^)]*\))/g, 'sqrt($1)');
  const displayExpression = text.trim().replace(/\s+/g, ' ').replace(/\*/g, ' × ').replace(/\//g, ' ÷ ').replace(/\s+/g, ' ').trim();
  text = text.replace(/(-?\d+(?:\.\d+)?)\s*%\s*(?:of|का|के)?\s*(-?\d+(?:\.\d+)?)/g, '($1/100*$2)');
  text = text.replace(/\s+/g, '');
  if (!text || !/^(?:[\d.+*/^()%\-]|sqrt)+$/i.test(text)) return null;
  // Do not accept a partial expression that dropped words or punctuation.
  if (!/\d/.test(text)) return null;
  return { expression: text, displayExpression, answerOnly };
}

export function calculateQuestion(question) {
  const normalized = normalizeQuestion(String(question ?? ''));
  if (!normalized) return null;
  try {
    const value = parseExpression(normalized.expression);
    if (!Number.isFinite(asNumber(value))) return null;
    return { expression: normalized.expression, displayExpression: normalized.displayExpression, result: format(value), answerOnly: normalized.answerOnly, approximate: value.approximate !== undefined };
  } catch (error) { return error.message === 'Division by zero' ? { error: error.message, expression: normalized.expression, displayExpression: normalized.displayExpression, answerOnly: normalized.answerOnly } : null; }
}
