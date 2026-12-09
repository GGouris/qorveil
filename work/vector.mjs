import { writeFileSync } from 'node:fs';
import { keygen, authorize } from './protocol.mjs';
const { publicKey, privateKey } = keygen();
const raw = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
const id = (n) => Buffer.alloc(32, n);
const payment = {
  network: id(1),
  program: id(2),
  vault: id(3),
  recipient: id(4),
  amount: 125n,
  nonce: 0n,
  earliest: 10n,
  expiry: 20n,
};
writeFileSync(
  new URL('./vector.bin', import.meta.url),
  Buffer.concat([raw, authorize(payment, privateKey)]),
);
