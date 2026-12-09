// Fixed v1 identifiers. Changing these bytes invalidates signatures and vault addresses.
export const vaultSeed = Uint8Array.of(0x61, 0x72, 0x63);
export const domainPrefix = String.fromCharCode(0x41, 0x52, 0x43);
export const solDomain = domainPrefix + '/SOL/withdraw/v1\0';
export const tokenDomain = domainPrefix + '/SPL/withdraw/v1\0';
