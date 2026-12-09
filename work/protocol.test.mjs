import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keygen, authorize, settle } from './protocol.mjs';
const { publicKey, privateKey } = keygen();
const id = (n) => Buffer.alloc(32, n);
const domain = { network: id(1), program: id(2), vault: id(3) };
const state = { ...domain, owner: publicKey, nonce: 0n, available: 500n };
const payment = {
  ...domain,
  recipient: id(4),
  amount: 125n,
  nonce: 0n,
  earliest: 10n,
  expiry: 20n,
};
const signature = authorize(payment, privateKey);
test('exact credit and single execution', () => {
  const result = settle(state, payment, signature, 10n);
  assert.deepEqual(result.credit, { recipient: id(4), lamports: 125n });
  assert.equal(result.state.available, 375n);
  assert.throws(() => settle(result.state, payment, signature, 11n), /nonce/);
  settle(state, payment, signature, 20n);
});
for (const [field, value] of Object.entries({
  recipient: id(7),
  amount: 126n,
  earliest: 9n,
  expiry: 21n,
  network: id(8),
  program: id(9),
  vault: id(10),
  nonce: 1n,
}))
  test('signature binds ' + field, () => {
    const changed = { ...payment, [field]: value };
    assert.throws(() => settle({ ...state, [field]: value }, changed, signature, 15n), /signature/);
  });
test('time, balance and damaged proof', () => {
  for (const slot of [9n, 21n])
    assert.throws(() => settle(state, payment, signature, slot), /window/);
  assert.throws(() => settle({ ...state, available: 124n }, payment, signature, 15n), /funds/);
  const damaged = Buffer.from(signature);
  damaged[100] ^= 1;
  assert.throws(() => settle(state, payment, damaged, 15n), /signature/);
});
