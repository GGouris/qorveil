import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitProof, assembleProof } from './transport.mjs';
test('fragment order, completeness and commitment', () => {
  const proof = readFileSync(new URL('./vector.bin', import.meta.url)).subarray(32);
  const { commitment, parts } = splitProof(proof);
  assert.equal(parts.length, 11);
  assert.deepEqual(assembleProof(commitment, parts), proof);
  assert.throws(() => assembleProof(commitment, parts.slice(0, -1)));
  assert.throws(() => assembleProof(commitment, [...parts].reverse()));
  parts[0].data[0] ^= 1;
  assert.throws(() => assembleProof(commitment, parts));
});
import { withdrawalInstructions } from './instructions.mjs';
test('program payloads reconstruct the OpenSSL signature', () => {
  const proof = readFileSync(new URL('./vector.bin', import.meta.url)).subarray(32);
  const [begin, ...steps] = withdrawalInstructions(125n, 10n, 20n, proof);
  assert.equal(begin.readBigUInt64LE(1), 125n);
  assert.equal(steps.length, 21);
  steps.forEach((part, i) => assert.deepEqual([...part.subarray(0, 2)], [2, i]));
  assert.deepEqual(Buffer.concat([begin.subarray(25), ...steps.map((p) => p.subarray(2))]), proof);
});
import { compactWithdrawal, resumeWithdrawal } from './instructions.mjs';
test('compact packets preserve proof and resume at confirmed boundaries', () => {
  const proof = readFileSync(new URL('./vector.bin', import.meta.url)).subarray(32);
  const packets = compactWithdrawal(125n, 10n, 20n, proof);
  assert.deepEqual(
    packets.slice(1).map((p) => p[1]),
    [0, 4, 8, 12, 14, 15, 16, 17, 18, 19, 20],
  );
  assert.deepEqual(
    Buffer.concat([packets[0].subarray(25), ...packets.slice(1).map((p) => p.subarray(2))]),
    proof,
  );
  assert.deepEqual(resumeWithdrawal(packets, 12), packets.slice(4));
  assert.deepEqual(resumeWithdrawal(packets, 21), []);
  assert.throws(() => resumeWithdrawal(packets, 5));
});
import { bundledWithdrawal } from './instructions.mjs';
test('bundled withdrawal preserves every signature byte and supports each retry boundary', () => {
  const proof = readFileSync(new URL('./vector.bin', import.meta.url)).subarray(32);
  const packets = bundledWithdrawal(1000000n, 10n, 20n, proof);
  const [begin, ...steps] = packets;
  assert.deepEqual(
    steps.map((p) => p[1]),
    [0, 3, 7, 11, 14, 15, 16, 17, 18, 19, 20],
  );
  assert.deepEqual(Buffer.concat([begin.subarray(25), ...steps.map((p) => p.subarray(2))]), proof);
  steps.forEach((p, i) => assert.deepEqual(resumeWithdrawal(packets, p[1]), steps.slice(i)));
});
