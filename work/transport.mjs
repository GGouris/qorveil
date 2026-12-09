import { createHash } from 'node:crypto';
const size = 768;
const length = 7856;
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function splitProof(bytes) {
  const proof = Buffer.from(bytes);
  if (proof.length !== length) throw Error('Invalid proof length');
  const parts = [];
  for (let offset = 0; offset < length; offset += size) {
    parts.push({ offset, data: proof.subarray(offset, offset + size) });
  }
  return { commitment: digest(proof), parts };
}

// The caller must retain the expected commitment independently of the transport.
export function assembleProof(commitment, parts) {
  const proof = Buffer.alloc(length);
  let next = 0;
  for (const { offset, data } of parts) {
    if (
      offset !== next ||
      next >= length ||
      !Buffer.isBuffer(data) ||
      data.length !== Math.min(size, length - next)
    )
      throw Error('Invalid fragment');
    data.copy(proof, next);
    next += data.length;
  }
  if (next !== length || digest(proof) !== commitment) throw Error('Incomplete or corrupted proof');
  return proof;
}
