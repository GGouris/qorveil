import { solDomain, tokenDomain, address, integer, frame } from './wire.mjs';
import { generateKeyPairSync, sign, verify, createHash } from 'node:crypto';

export const keygen = () => generateKeyPairSync('slh-dsa-sha2-128s');
export function authorize(request, key) {
  return sign(null, encode(request), key);
}
// Pure transition. The caller supplies trusted ledger state and commits both outputs together.
export function settle(state, request, signature, slot) {
  integer(slot);
  const message = encode(request);
  for (const field of ['network', 'program', 'vault'])
    if (!state[field].equals(request[field])) throw Error('Wrong domain');
  if (request.nonce !== state.nonce) throw Error('Stale nonce');
  if (slot < request.earliest || slot > request.expiry) throw Error('Outside slot window');
  integer(state.available);
  if (request.amount > state.available) throw Error('Insufficient funds');
  const nonce = state.nonce + 1n;
  integer(nonce);
  if (
    state.owner.asymmetricKeyType !== 'slh-dsa-sha2-128s' ||
    signature.length !== 7856 ||
    !verify(null, message, state.owner, signature)
  )
    throw Error('Invalid signature');
  return {
    state: { ...state, nonce, available: state.available - request.amount },
    credit: { recipient: Buffer.from(request.recipient), lamports: request.amount },
  };
}
export function encode(request) {
  return frame(request, solDomain);
}

export function tokenTarget({ tokenProgram, mint, source, destination, recipient, decimals }) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255)
    throw Error('Invalid decimals');
  if (address(source).equals(address(destination))) throw Error('Identical token accounts');
  const fields = [tokenProgram, mint, source, destination, recipient].map(address);
  return createHash('sha256')
    .update(Buffer.concat([...fields, Buffer.from([decimals])]))
    .digest();
}

export function encodeToken(request) {
  return frame({ ...request, recipient: tokenTarget(request) }, tokenDomain);
}

export function authorizeToken(request, key) {
  return sign(null, encodeToken(request), key);
}
