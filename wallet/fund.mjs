import {simulate} from './security.mjs';

import { parseAmount, formatAmount } from '../wallet/amounts.mjs';
const sol = n => formatAmount(n, 9) + ' SOL';
const checked = n => {
  if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid Devnet balance or fee');
  return BigInt(n);
};

export async function fundVault(session, rpc, ui, core) {
  if (!session.payer) throw Error('Unlock your wallet first');
  await session.refresh();
  if (!session.active) throw Error('Activate the vault first');
  const from = session.payer.publicKey, to = session.vault;
  const balance = checked(await rpc.getBalance(from));
  const reserve = checked(await rpc.getMinimumBalanceForRentExemption(0));
  if (balance <= reserve) throw Error('Fund the fee account first');
  ui.guard();
  const input = await ui.read('Fee to vault · SOL amount (e.g. 1)');
  const amount = parseAmount(input, 9, balance);
  const { blockhash } = await rpc.getLatestBlockhash();
  const tx = new core.Transaction({feePayer:from, recentBlockhash:blockhash})
    .add(core.SystemProgram.transfer({fromPubkey:from,toPubkey:to,lamports:amount}));
  const fee = checked((await rpc.getFeeForMessage(tx.compileMessage())).value);
  const remaining = balance - amount - fee;
  if (remaining < reserve) throw Error('Leave at least '+sol(reserve+fee)+' for rent and this fee. Keep extra SOL for future withdrawals.');
  ui.guard();
  if (!await ui.confirm([
    'Fund your own vault on Solana Devnet', 'From fee account', String(from),
    'To active vault', String(to), 'Amount  '+sol(amount), 'Network fee  '+sol(fee),
    'Fee account after transfer  '+sol(remaining), 'Keep SOL here for future withdrawals.'
  ].join('\n'))) return;
  if (await rpc.getGenesisHash() !== core.genesis) throw Error('Expected Solana Devnet');
  ui.guard();
  ui.view('Fund vault',['Simulating on Devnet…']);
  await simulate(rpc, tx.serialize({requireAllSignatures:false,verifySignatures:false}).toString('base64'));
  ui.guard();
  tx.sign(session.payer);
  ui.view('Fund vault',['Submitting on Devnet…']);
  try {
    const sig = await rpc.sendRawTransaction(tx.serialize(), {maxRetries:0});
    await session.confirmTx(sig);
    return sig;
  } catch (error) {
    throw Error('Check Fee account history before retrying. '+error.message);
  }
}
