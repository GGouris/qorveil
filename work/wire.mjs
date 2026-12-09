// Fixed v1 identifiers. Changing these bytes invalidates signatures and vault addresses.
export const vaultSeed = Uint8Array.of(0x61, 0x72, 0x63);
export const domainPrefix = String.fromCharCode(0x41, 0x52, 0x43);
export const solDomain = domainPrefix + '/SOL/withdraw/v1\0';
export const tokenDomain = domainPrefix + '/SPL/withdraw/v1\0';

export function address(value) {
  if (!Buffer.isBuffer(value) || value.length !== 32) throw Error('Expected 32 bytes');
  return value;
}
export function integer(value) {
  if (typeof value !== 'bigint') throw Error('Expected bigint');
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(value);
  return bytes;
}
export function frame(request, domain) {
  const { network, program, vault, recipient, amount, nonce, earliest, expiry } = request;
  if (amount <= 0n || earliest > expiry || address(vault).equals(address(recipient)))
    throw Error('Invalid payment');
  return Buffer.concat([
    Buffer.from(domain),
    ...[network, program, vault, recipient].map(address),
    ...[amount, nonce, earliest, expiry].map(integer),
  ]);
}
