import { createHash } from 'node:crypto';

function hash(...parts) {
  const h = createHash('sha256');
  for (const part of parts) h.update(part);
  return h.digest();
}
function word(x) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(x);
  return b;
}
// FIPS 205 compressed SHA2 address. Each call constructs fresh type-specific fields.
function address(layer, tree, type, key, height, index) {
  const t = Buffer.alloc(8);
  t.writeBigUInt64BE(tree);
  return Buffer.concat([
    Buffer.from([layer]),
    t,
    Buffer.from([type]),
    word(key),
    word(height),
    word(index),
  ]);
}
export function* verifySteps(publicKey, message, proof) {
  const pk = Buffer.from(publicKey),
    sig = Buffer.from(proof);
  if (pk.length !== 32 || sig.length !== 7856) throw Error('Invalid length');
  const seed = pk.subarray(0, 16);
  const prefix = Buffer.concat([seed, Buffer.alloc(48)]);
  const random = sig.subarray(0, 16);
  const inner = hash(random, pk, Buffer.alloc(2), message);
  const digest = hash(random, seed, inner, word(0));
  let tree = digest.readBigUInt64BE(20) & ((1n << 54n) - 1n);
  let leaf = digest.readUInt16BE(28) & 511;
  let offset = 16;
  function take() {
    const node = sig.subarray(offset, offset + 16);
    offset += 16;
    return node;
  }
  function compress(type, key, height, index, ...nodes) {
    return hash(prefix, address(layer, tree, type, key, height, index), ...nodes).subarray(0, 16);
  }
  function climb(node, index, levels, type, key) {
    for (let height = 1; height <= levels; height++) {
      const sibling = take();
      const pair = index & 1 ? [sibling, node] : [node, sibling];
      index >>>= 1;
      node = compress(type, key, height, index, ...pair);
    }
    return node;
  }
  let layer = 0;
  const roots = [];
  for (let i = 0; i < 14; i++) {
    const bits = digest.readUInt16BE(Math.floor(i * 1.5));
    const index = i * 4096 + ((bits >> (i % 2 ? 0 : 4)) & 4095);
    roots.push(climb(compress(3, leaf, 0, index, take()), index, 12, 3, leaf));
    yield { stage: 'FORS', index: i, offset };
  }
  let root = compress(4, leaf, 0, 0, ...roots);
  for (; layer < 7; layer++) {
    const digits = Array.from(root).flatMap((x) => [x >> 4, x & 15]);
    const checksum = digits.reduce((sum, x) => sum + 15 - x, 0);
    digits.push(checksum >> 8, (checksum >> 4) & 15, checksum & 15);
    const chains = digits.map((start, i) => {
      let node = take();
      for (let j = start; j < 15; j++) node = compress(0, leaf, i, j, node);
      return node;
    });
    root = climb(compress(1, leaf, 0, 0, ...chains), leaf, 9, 2, 0);
    leaf = Number(tree & 511n);
    tree >>= 9n;
    yield { stage: 'XMSS', index: layer, offset };
  }
  return offset === sig.length && root.equals(pk.subarray(16));
}
export function verifyProof(...args) {
  const steps = verifySteps(...args);
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}
