import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import core from './core.cjs';
const make = (rpc = {}) =>
  core.createCore({
    rpc,
    status: () => {},
    localStorage: { getItem: () => null },
    confirm: async () => false,
  });
test('encrypted JSON restores the same vault and fee account after locking', async () => {
  const first = make(),
    second = make(),
    password = randomUUID();
  const record = await first.open(password);
  const vault = String(first.vault),
    fee = String(first.payer.publicKey);
  first.lock();
  assert.equal(first.payer, undefined);
  await assert.rejects(first.send(), /Unlock/);
  await assert.rejects(second.open(randomUUID(), record), /Incorrect password/);
  await second.open(password, record);
  assert.equal(String(second.vault), vault);
  assert.equal(String(second.payer.publicKey), fee);
  second.lock();
});
test('reject malformed backups and short passwords', async () => {
  const session = make();
  await assert.rejects(session.open('short'), /12 characters/);
  for (const invalid of ['', '{}', 'null', 'not JSON'])
    await assert.rejects(session.open(randomUUID(), invalid), /backup/i);
});
test('wrong network stops account reads and activation', async () => {
  const session = make({ getGenesisHash: async () => 'another network' });
  await session.open(randomUUID());
  await assert.rejects(session.refresh(), /Wrong network/);
  await assert.rejects(session.activate(), /Wrong network/);
  session.lock();
});
