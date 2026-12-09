import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, formatAmount } from '../wallet/amounts.mjs';
const max = (1n << 64n) - 1n;
test('one lamport and whitespace', () => assert.equal(parseAmount(' 0.000000001 ', 9, 1n), 1n));
test('full u64 precision survives display and parsing', () => {
  for (const d of [0, 6, 9, 18, 255]) assert.equal(parseAmount(formatAmount(max, d), d, max), max);
});
test('reject ambiguous or invalid input', () => {
  for (const v of ['', '0', '-1', '1e3', '1,2', '1.', '0.001'])
    assert.throws(() => parseAmount(v, 2, max));
});
test('reject overdraft and overflow', () => {
  assert.throws(() => parseAmount('2', 0, 1n));
  assert.throws(() => parseAmount(String(max + 1n), 0, max + 1n));
});
test('reject invalid mint precision', () => {
  for (const d of [-1, 256, 1.5]) assert.throws(() => parseAmount('1', d, max));
});
