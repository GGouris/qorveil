import { rpcFetch } from './retry.mjs';

export const intervals = [1, 3, 5, 10, 15];
export function minutes(value) {
  return intervals.includes(Number(value)) ? Number(value) : 5;
}

export async function simulate(rpc, base64, request = rpcFetch) {
  // Only unsigned wire bytes. A rejected or incomplete response blocks signing.
  const response = await request(rpc.rpcEndpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'simulateTransaction',
      params: [base64, { encoding: 'base64', commitment: 'confirmed', sigVerify: false }] }),
  });
  if (!response.ok) throw Error('Simulation unavailable (HTTP '+response.status+'). This step was not sent.');
  const data = await response.json();
  if (data.error || data.id !== 1 || data.result?.value?.err !== null) {
    const reason = data.error?.code ?? data.result?.value?.err ?? 'invalid response';
    throw Error('Simulation failed. This step was not sent. '+JSON.stringify(reason).slice(0,140));
  }
}

export function checkRecipient(key, info, {vault, program, system, onCurve, tokens}) {
  if (key.equals(vault)) throw Error('Choose a different recipient');
  if (key.equals(system) || key.equals(program) || info?.executable)
    throw Error('Cannot send to a program address');
  if (!info) {
    if (!onCurve) throw Error('Unknown off-curve address. Activate the recipient vault first.');
    return 'New address. Confirm the full address with the recipient.';
  }
  if (tokens.some(t=>t.equals(info.owner))) throw Error('Enter the wallet address, not a mint or token account');
  if (info.owner.equals(program) && info.data.length === 40) return 'Qorveil vault';
  if (!info.owner.equals(system) || info.data.length || !onCurve)
    throw Error('Unsupported recipient. Use a wallet or active Qorveil vault.');
  return 'Standard wallet. Verify the full address.';
}

export function mintWarnings(mint) {
  if (mint.data.length !== 82) throw Error('Extended mints are unsupported');
  const warnings = ['Unverified token. Check the mint address.'];
  if (mint.data[0]) warnings.push('Mint authority can issue additional tokens.');
  if (mint.data[46]) warnings.push('Freeze authority can freeze token accounts.');
  return warnings;
}

