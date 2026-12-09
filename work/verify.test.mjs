import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sign, verify, randomBytes } from 'node:crypto';
import { keygen } from './protocol.mjs';
import { verifyProof, verifySteps } from './verify.mjs';
test('compare independent verifier with OpenSSL', () => {
  const { publicKey, privateKey } = keygen();
  const raw = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
  for (const size of [0, 180, 257]) {
    const message = randomBytes(size);
    const proof = sign(null, message, privateKey);
    assert.equal(verifyProof(raw, message, proof), true);
    assert.equal([...verifySteps(raw, message, proof)].length, 21);
    for (const pos of [0, 16, 2927, 2928, 7855]) {
      const bad = Buffer.from(proof);
      bad[pos] ^= 1;
      assert.equal(verify(null, message, publicKey, bad), false);
      assert.equal(verifyProof(raw, message, bad), false);
    }
  }
});
