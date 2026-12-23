import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateQuestion } from './math.js';

const exactCases = [
  ['45 × 47', '2115'], ['45*47', '2115'], ['45 x 47', '2115'], ['125+375', '500'],
  ['500-125', '375'], ['144/12', '12'], ['25% of 200', '50'], ['2^5', '32'],
  ['sqrt(144)', '12'], ['√144', '12'], ['12.5 × 4', '50'],
  ['What is 45 times 47?', '2115'], ['45 ka 47 se guna kitna hai?', '2115'],
  ['Calculate 45*47.', '2115'], ['Only answer: 45 × 47', '2115'],
];

for (const [question, expected] of exactCases) {
  test(`${question} calculates exactly`, () => assert.equal(calculateQuestion(question)?.result, expected));
}

test('answer-only requests are marked for concise output', () => {
  assert.equal(calculateQuestion('Only answer: 45 × 47')?.answerOnly, true);
});

test('division by zero is reported as a detected arithmetic error', () => {
  assert.equal(calculateQuestion('144/0')?.error, 'Division by zero');
});

test('ordinary prose is not mistaken for an expression', () => {
  assert.equal(calculateQuestion('How much money do I need to buy 45 apples?'), null);
});
