import { formatAmount as fmt } from './amounts.mjs';
import { createCore, storage, Connection } from './core.mjs';
import { SystemProgram, Transaction } from '@solana/web3.js';
const $ = (id) => document.getElementById(id);
const status = (text) => (document.querySelector('output').textContent = text);
const rpc = new Connection(location.origin + '/rpc', 'confirmed');
let vault,
  payer,
  assets = [],
  active = false,
  busy = false;
const core = createCore({
  rpc,
  localStorage,
  confirm: (message) => window.confirm(message),
  status,
});
const { pending, confirmTx } = core;
const requireThat = (condition, message) => {
  if (!condition) throw Error(message);
};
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

  const previous = localStorage.getItem(storage);
  if (imported !== undefined && !imported) throw Error('Empty backup');
  const record = await core.open(password, imported ?? previous);
  if (
    imported &&
    previous &&
    previous !== record &&
    !confirm('Replace the saved wallet? Back up the current wallet first.')
  ) {
    core.lock();
    return status('Restore cancelled');
  }
  vault = core.vault;
  payer = core.payer;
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
  assets = await core.refresh();
  active = core.active;
  $('total').textContent = fmt(assets[0].balance, 9) + ' SOL';
  if (payer) {
    $('feeBalance').textContent = fmt(await rpc.getBalance(payer.publicKey), 9) + ' Devnet SOL';
    $('activation').hidden = $('initialize').hidden = active;
    $('send').hidden = !active;
    $('send').textContent = pending() ? 'Resume withdrawal' : 'Review withdrawal';
    $('cancel').hidden = !pending();
  }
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

bind('initialize', async () => {
  if (await core.activate()) await refresh();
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

bind('send', async () => {
  let signature;
  try {
    signature = await core.send({
      asset: assets[Number($('asset').value)],
      to: $('to').value,
      value: $('amount').value,
    });
  } finally {
    $('send').textContent = pending() ? 'Resume withdrawal' : 'Review withdrawal';
    $('cancel').hidden = !pending();
  }
  if (!signature) return;
  await refresh().catch(() => {});
  status('Withdrawal confirmed');
  link(document.querySelector('output'), 'View transaction', 'tx/' + signature);
});

bind('cancel', async () => {
  if (await core.cancel()) await refresh();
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
  core.watch('798HttGjKuzoiwSWzfVwCCbchvCy6e7byTFkzSFEfoaE');
  vault = core.vault;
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
