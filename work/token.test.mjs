import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verify } from 'node:crypto';
import { authorizeToken, encodeToken, encode, keygen } from './protocol.mjs';
test('token signature binds asset, accounts, owner and units', () => {
  const id = (n) => Buffer.alloc(32, n);
  const request = {
    network: id(1),
    program: id(2),
    vault: id(3),
    recipient: id(4),
    tokenProgram: id(5),
    mint: id(6),
    source: id(7),
    destination: id(8),
    decimals: 6,
    amount: 1000000n,
    nonce: 2n,
    earliest: 1n,
    expiry: 100n,
  };
  const { privateKey, publicKey } = keygen();
  const signature = authorizeToken(request, privateKey);
  const accepts = (bytes) => verify(null, bytes, publicKey, signature);
  assert(accepts(encodeToken(request)));
  assert(!accepts(encode(request)));
  for (const field of ['tokenProgram', 'mint', 'source', 'destination', 'recipient']) {
    assert(!accepts(encodeToken({ ...request, [field]: id(9) })), field);
  }
  assert(!accepts(encodeToken({ ...request, decimals: 9 })));
  assert(!accepts(encodeToken({ ...request, amount: 1n })));
  assert.throws(() => encodeToken({ ...request, decimals: 256 }));
});
