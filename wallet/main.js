import { formatAmount as fmt, parseAmount } from './amounts.mjs';
import { frame, vaultSeed, domainPrefix, solDomain, tokenDomain } from '../work/wire.mjs';
import './poly.js';
import { slh_dsa_sha2_128s as slh } from '@noble/post-quantum/slh-dsa.js';
import { Connection, PublicKey, Keypair, SystemProgram, Transaction } from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
} from '@solana/spl-token';
import * as kit from '@solana/kit';
import { bundledWithdrawal, resumeWithdrawal } from '../work/instructions.mjs';
const $ = (id) => document.getElementById(id);
const status = (text) => (document.querySelector('output').textContent = text);
const rpc = new Connection(location.origin + '/rpc', 'confirmed');
const program = new PublicKey('6xefukNPU1fXJyeei6FdSaJymmkr7V3vBRNg1BYb3k8Z');
const genesis = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const storage = domainPrefix.toLowerCase() + '.devnet.1';
const hash = async (bytes) => Buffer.from(await crypto.subtle.digest('SHA-256', bytes));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const meta = (pubkey, isSigner = false, isWritable = true) => ({ pubkey, isSigner, isWritable });
const readonly = (key) => meta(key, false, false);
const requireThat = (condition, message) => {
  if (!condition) throw Error(message);
};
let vault,
  owner,
  payer,
  assets = [],
  busy = false,
  active = false;
const pendingKey = () => storage + '.' + vault;
const pending = () => JSON.parse(localStorage.getItem(pendingKey()));

const number = (b, i) => new DataView(b.buffer, b.byteOffset, b.length).getBigUint64(i, true);
async function run(fn) {
  if (busy) return;
  busy = true;
  status('Working…');
  document.querySelectorAll('button,input,select').forEach((el) => (el.disabled = true));
  try {
    await fn();
  } catch (e) {
    status(e.message || 'Unable to complete request');
  } finally {
    busy = false;
    document.querySelectorAll('button,input,select').forEach((el) => (el.disabled = false));
  }
}
function bind(id, fn) {
  $(id).onclick = () => run(fn);
}
async function derive(password, salt) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
function backup() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([localStorage.getItem(storage)], { type: 'application/json' }),
  );
  link.download = 'qorveil-' + vault + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
async function unlock(imported) {
  const password = $('password').value;
  requireThat(password.length >= 12, 'Enter at least 12 characters');
  const previous = localStorage.getItem(storage);
  let record = imported || previous,
    seed;
  const random = (n) => crypto.getRandomValues(new Uint8Array(n));
  if (record) {
    const box = JSON.parse(record);
    requireThat(box.version === 1, 'Unknown backup format');
    const key = await derive(password, Buffer.from(box.salt, 'hex'));
    try {
      seed = new Uint8Array(
        await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: Buffer.from(box.iv, 'hex') },
          key,
          Buffer.from(box.data, 'hex'),
        ),
      );
    } catch {
      throw Error('Incorrect password or damaged backup');
    }
    requireThat(seed.length === 80, 'Invalid backup');
    if (
      imported &&
      previous &&
      previous !== record &&
      !confirm('Replace the saved wallet? Back up the current wallet first.')
    )
      return status('Restore cancelled');
  } else {
    seed = random(80);
    const salt = random(16),
      iv = random(12);
    const data = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      await derive(password, salt),
      seed,
    );
    const hex = (b) => Buffer.from(b).toString('hex');
    record = JSON.stringify({ version: 1, salt: hex(salt), iv: hex(iv), data: hex(data) });
  }
  status('Opening your vault…');
  await wait(40);
  owner = slh.keygen(seed.slice(0, 48));
  payer = Keypair.fromSeed(seed.slice(48));
  seed.fill(0);
  vault = PublicKey.findProgramAddressSync([vaultSeed, owner.publicKey], program)[0];
  localStorage.setItem(storage, record);
  $('password').value = '';
  if (!previous && !imported) backup();
  await show();
}
async function show() {
  $('gate').hidden = true;
  $('dashboard').hidden = false;
  $('lock').hidden = false;
  for (const b of document.querySelectorAll('[data-tab]'))
    b.hidden = !payer && b.dataset.tab !== 'overview';
  $('mode').textContent = payer ? 'MY VAULT' : 'DEMO VAULT · VIEW ONLY';
  $('address').textContent = String(vault);
  if (payer) $('feeAddress').textContent = String(payer.publicKey);
  await refresh();
}
function link(parent, text, path) {
  const a = document.createElement('a');
  a.textContent = text;
  a.href = 'https://explorer.solana.com/' + path + '?cluster=devnet';
  a.target = '_blank';
  a.rel = 'noopener';
  parent.append(a);
}
async function refresh() {
  requireThat((await rpc.getGenesisHash()) === genesis, 'Wrong network');
  const account = await rpc.getAccountInfo(vault);
  active = !!account && !account.owner.equals(SystemProgram.programId);
  if (active)
    requireThat(
      account.owner.equals(program) &&
        account.data.length === 40 &&
        (!owner || account.data.subarray(0, 32).equals(Buffer.from(owner.publicKey))),
      'Unexpected vault account',
    );
  const rent = await rpc.getMinimumBalanceForRentExemption(40);
  const nextAssets = [
    { label: 'SOL', decimals: 9, balance: BigInt(Math.max(0, (account?.lamports || 0) - rent)) },
  ];
  $('total').textContent = fmt(nextAssets[0].balance, 9) + ' SOL';
  if (payer) {
    $('feeBalance').textContent = fmt(await rpc.getBalance(payer.publicKey), 9) + ' Devnet SOL';
    $('activation').hidden = $('initialize').hidden = active;
    $('send').hidden = !active;
    $('send').textContent = pending() ? 'Resume withdrawal' : 'Review withdrawal';
    $('cancel').hidden = !pending();
  }
  for (const token of [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]) {
    const list = await rpc.getParsedTokenAccountsByOwner(vault, { programId: token });
    for (const { pubkey, account } of list.value) {
      const info = account.data.parsed.info;
      nextAssets.push({
        label: (token.equals(TOKEN_PROGRAM_ID) ? 'SPL ' : 'Token-2022 ') + info.mint,
        token,
        mint: new PublicKey(info.mint),
        source: pubkey,
        decimals: info.tokenAmount.decimals,
        balance: BigInt(info.tokenAmount.amount),
      });
    }
  }
  assets = nextAssets;
  $('assets').replaceChildren();
  $('asset').replaceChildren();
  assets.forEach((a, i) => {
    const row = document.createElement('div');
    row.textContent = fmt(a.balance, a.decimals);
    link(row, a.label, 'address/' + (a.source || vault));
    $('assets').append(row);
    $('asset').add(new Option(a.label, String(i)));
  });
  $('history').replaceChildren();
  for (const item of await rpc.getSignaturesForAddress(vault, { limit: 8 })) {
    link(
      $('history'),
      (item.err ? 'Failed' : item.confirmationStatus) + ' · ' + item.signature.slice(0, 14) + '…',
      'tx/' + item.signature,
    );
  }
  status(active ? '' : 'Fund the fee address, then activate your vault before depositing assets.');
}
async function checkCode() {
  requireThat((await rpc.getGenesisHash()) === genesis, 'Wrong network');
  const p = await rpc.getAccountInfo(program);
  requireThat(p?.executable, 'Program unavailable');
  const d = await rpc.getAccountInfo(new PublicKey(p.data.subarray(4)));
  requireThat(
    (await hash(d.data.subarray(45))).toString('hex') ===
      '22f69ddebe5650ece489c9f3b25260ead18091648ecc5fc857d56b7ae6e57d3d',
    'Program changed. Review the deployed code.',
  );
}
async function confirmTx(sig) {
  for (let i = 0; i < 50; i++) {
    const s = (await rpc.getSignatureStatus(sig)).value;
    if (s?.err) throw Error(JSON.stringify(s.err));
    if (['confirmed', 'finalized'].includes(s?.confirmationStatus)) return;
    await wait(1200);
  }
  throw Error('Confirmation pending. Refresh before retrying.');
}
async function submit(instructions, extra = []) {
  const block = await rpc.getLatestBlockhash();
  let message = kit.createTransactionMessage({ version: 1 });
  message = kit.setTransactionMessageFeePayer(String(payer.publicKey), message);
  message = kit.setTransactionMessageLifetimeUsingBlockhash(
    { ...block, lastValidBlockHeight: BigInt(block.lastValidBlockHeight) },
    message,
  );
  message = kit.appendTransactionMessageInstructions(
    instructions.map((ix) => ({
      programAddress: String(ix.programId),
      accounts: ix.keys.map((k) => ({
        address: String(k.pubkey),
        role: 2 * Number(k.isSigner) + Number(k.isWritable),
      })),
      data: ix.data,
    })),
    message,
  );
  message = kit.setTransactionMessageComputeUnitLimit(500000, message);
  message = kit.setTransactionMessageLoadedAccountsDataSizeLimit(1048576, message);
  const keys = await Promise.all(
    [payer, ...extra].map((k) => kit.createKeyPairFromBytes(k.secretKey)),
  );
  const signed = await kit.signTransaction(keys, kit.compileTransaction(message));
  const sig = await rpc.sendRawTransaction(
    Buffer.from(kit.getBase64EncodedWireTransaction(signed), 'base64'),
  );
  await confirmTx(sig);
  return sig;
}
const ix = (keys, data) => ({ programId: program, keys, data });
bind('initialize', async () => {
  await checkCode();
  const rent = await rpc.getMinimumBalanceForRentExemption(40);
  const existing = await rpc.getBalance(vault);
  if (
    !confirm(
      'Activate this vault using the fee account? Rent reserve ' +
        fmt(rent, 9) +
        ' SOL plus network fees.',
    )
  )
    return status('Cancelled');
  const instructions = [];
  if (existing < rent)
    instructions.push(
      SystemProgram.transfer({
        fromPubkey: payer.publicKey,
        toPubkey: vault,
        lamports: rent - existing,
      }),
    );
  instructions.push(
    ix(
      [meta(vault), readonly(SystemProgram.programId)],
      Buffer.concat([Buffer.from([0]), owner.publicKey]),
    ),
  );
  await submit(instructions);
  await refresh();
});
for (const id of ['phantom', 'solflare'])
  bind(id, async () => {
    const provider = id === 'phantom' ? window.phantom?.solana : window.solflare;
    requireThat(provider, 'Install or unlock ' + id);
    await provider.connect();
    const tx = new Transaction({
      feePayer: provider.publicKey,
      recentBlockhash: (await rpc.getLatestBlockhash()).blockhash,
    });
    tx.add(
      SystemProgram.transfer({
        fromPubkey: provider.publicKey,
        toPubkey: payer.publicKey,
        lamports: 10000000,
      }),
    );
    if (!confirm('Send 0.01 Devnet SOL to the fee address?')) return status('Cancelled');
    const signed = await provider.signTransaction(tx);
    await confirmTx(await rpc.sendRawTransaction(signed.serialize()));
    await refresh();
  });
async function prepare() {
  const a = assets[Number($('asset').value)],
    recipient = new PublicKey($('to').value.trim());
  requireThat(!recipient.equals(vault), 'Choose a different recipient');
  const amount = parseAmount($('amount').value, a.decimals, a.balance);
  let target = recipient.toBuffer(),
    destination = recipient,
    extra = [];
  if (a.token) {
    const mint = await rpc.getAccountInfo(a.mint);
    requireThat(
      mint?.owner.equals(a.token) && mint.data.length === 82,
      'Extended mints are unsupported',
    );
    destination = getAssociatedTokenAddressSync(a.mint, recipient, true, a.token);
    extra = [a.source, a.mint, a.token].map(String);
    target = await hash(
      Buffer.concat([
        a.token.toBuffer(),
        a.mint.toBuffer(),
        a.source.toBuffer(),
        destination.toBuffer(),
        recipient.toBuffer(),
        Buffer.from([a.decimals]),
      ]),
    );
  }
  const summary = fmt(amount, a.decimals) + ' ' + a.label + ' → ' + recipient;
  if (
    !confirm(
      'Authorize ' +
        summary +
        ' on Devnet? The fee account pays network fees, temporary rent and any new recipient token account.',
    )
  )
    return;
  if (a.token && !(await rpc.getAccountInfo(destination))) {
    await submit([
      createAssociatedTokenAccountIdempotentInstruction(
        payer.publicKey,
        destination,
        recipient,
        a.mint,
        a.token,
      ),
    ]);
  }
  const nonce = number((await rpc.getAccountInfo(vault)).data, 32);
  const start = BigInt(await rpc.getSlot()),
    end = start + 2400n;
  const message = frame(
    {
      network: new PublicKey(genesis).toBuffer(),
      program: program.toBuffer(),
      vault: vault.toBuffer(),
      recipient: target,
      amount,
      nonce,
      earliest: start,
      expiry: end,
    },
    a.token ? tokenDomain : solDomain,
  );
  status('Signing locally with SLH-DSA…');
  await wait(60);
  const proof = slh.sign(message, owner.secretKey);
  requireThat(slh.verify(proof, message, owner.publicKey), 'Signature verification failed');
  const packets = bundledWithdrawal(amount, start, end, proof).map((p) => p.toString('hex'));
  const record = {
    summary,
    nonce: String(nonce),
    destination: String(destination),
    extra,
    packets,
    salt: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex'),
  };
  localStorage.setItem(pendingKey(), JSON.stringify(record));
  return record;
}
async function sessionFor(record) {
  return Keypair.fromSeed(
    await hash(
      Buffer.concat([
        Buffer.from(domainPrefix + ' session'),
        payer.secretKey,
        Buffer.from(record.salt, 'hex'),
      ]),
    ),
  );
}
bind('send', async () => {
  await checkCode();
  let record = pending();
  if (record && !confirm('Resume ' + record.summary + '?')) return status('Paused');
  record = record || (await prepare());
  if (!record) return status('Cancelled');
  $('send').textContent = 'Resume withdrawal';
  $('cancel').hidden = false;
  const session = await sessionFor(record);
  const keys = [
    meta(session.publicKey),
    meta(payer.publicKey, true),
    meta(vault),
    meta(new PublicKey(record.destination)),
    ...record.extra.map((k, i) => meta(new PublicKey(k), false, i === 0)),
  ];
  const packets = record.packets.map((p) => Buffer.from(p, 'hex'));
  let state = await rpc.getAccountInfo(session.publicKey);
  const nonce = number((await rpc.getAccountInfo(vault)).data, 32);
  requireThat(
    nonce === BigInt(record.nonce),
    'Nonce advanced. Check activity and close the pending record.',
  );
  if (!state) {
    status('1/3 · Opening verification session');
    const create = SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: session.publicKey,
      space: 454,
      lamports: await rpc.getMinimumBalanceForRentExemption(454),
      programId: program,
    });
    await submit(
      [
        create,
        ix([meta(session.publicKey, true), ...keys.slice(1)], packets[0]),
        ...packets.slice(1, 5).map((p) => ix(keys, p)),
      ],
      [session],
    );
    state = await rpc.getAccountInfo(session.publicKey);
  }
  requireThat(
    state?.owner.equals(program) && [14, 18].includes(state.data[229]),
    'Unexpected checkpoint. Refresh and retry.',
  );
  const remaining = resumeWithdrawal(packets, state.data[229]);
  let signature;
  while (remaining.length) {
    status(remaining.length > 4 ? '2/3 · Checking signature' : '3/3 · Settling payment');
    const batch = remaining.splice(0, 4).map((p) => ix(keys, p));
    if (!remaining.length) batch.push(ix(keys.slice(0, 2), Buffer.from([3])));
    signature = await submit(batch);
  }
  localStorage.removeItem(pendingKey());
  $('send').textContent = 'Review withdrawal';
  $('cancel').hidden = true;
  await refresh().catch(() => {});
  status('Withdrawal confirmed');
  link(document.querySelector('output'), 'View transaction', 'tx/' + signature);
});
bind('cancel', async () => {
  if (
    !confirm(
      'Close the session and forget the local request? The signed payment can remain valid until expiry or nonce change.',
    )
  )
    return status('Paused');
  await checkCode();
  const session = await sessionFor(pending());
  if (await rpc.getAccountInfo(session.publicKey))
    await submit([ix([meta(session.publicKey), meta(payer.publicKey, true)], Buffer.from([3]))]);
  localStorage.removeItem(pendingKey());
  await refresh();
});
$('open').textContent = localStorage.getItem(storage) ? 'Unlock vault' : 'Create vault';

if (localStorage.getItem(storage)) {
  $('welcome').textContent = 'Unlock your vault';
  $('hint').textContent = 'Enter your password to open the vault saved in this browser.';
}
$('auth').onsubmit = (e) => {
  e.preventDefault();
  run(() => unlock());
};
const tabs = document.querySelectorAll('[data-tab]');
for (const b of tabs)
  b.onclick = () => {
    for (const t of tabs) {
      $(t.dataset.tab).hidden = t !== b;
      t.setAttribute('aria-pressed', String(t === b));
    }
  };

$('restore').onchange = () => run(async () => unlock(await $('restore').files[0].text()));
bind('watch', async () => {
  vault = new PublicKey('798HttGjKuzoiwSWzfVwCCbchvCy6e7byTFkzSFEfoaE');
  await show();
});
bind('backup', () => {
  backup();
  status('Keep the backup and password separately.');
});
bind('refresh', refresh);
bind('copy', async () => {
  await navigator.clipboard.writeText(String(vault));
  status('Vault address copied');
});
$('lock').onclick = () => location.reload();

bind('copyBackup', async () => {
  await navigator.clipboard.writeText(localStorage.getItem(storage));
  status('Encrypted backup copied. Save it as a JSON file and keep the password separately.');
});
