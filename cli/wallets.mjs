import {people,icons,maxAmount} from '../wallet/people.mjs';
import {minutes, intervals} from '../wallet/security.mjs';
import { rpcFetch } from './rpc.mjs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  readdirSync,
  existsSync,
  renameSync,
  statSync,
  openSync,
  closeSync,
  fsyncSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { terminal, Cancelled } from './terminal.mjs';
import { eventTime, eventStatus } from './menu.mjs';
import core from './core.cjs';
import { fundVault } from './fund.mjs';
import { tokenCards, describe } from './tokens.mjs';
const { Connection, createCore, genesis, formatAmount, addressQR } = core;
const root = join(homedir(), '.qorveil', 'devnet');
const endpoint = join(root, 'rpc.txt');
const standard = 'https://api.devnet.solana.com';
const explorer = 'https://explorer.solana.com/tx/';
const link = (sig) => explorer + sig + '?cluster=devnet';
function save(path, data, replace = false) {
  const target = replace ? join(root, randomUUID() + '.tmp') : path;
  const fd = openSync(target, 'wx', 0o600);
  try {
    try {
      writeFileSync(fd, data);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    if (replace) renameSync(target, path);
  } catch (error) {
    unlinkSync(target);
    throw error;
  }
}
const storage = {
  getItem(key) {
    const path = join(root, key + '.pending');
    return existsSync(path) ? readFileSync(path, 'utf8') : null;
  },
  setItem(key, value) {
    save(join(root, key + '.pending'), value);
  },
  removeItem(key) {
    unlinkSync(join(root, key + '.pending'));
  },
};
function connect(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash)
    throw Error('Use an HTTPS Devnet RPC URL without embedded credentials');
  return new Connection(parsed.href, {
    commitment: 'confirmed',
    disableRetryOnRateLimit: true,
    fetch: rpcFetch,
  });
}
async function network(rpc) {
  if ((await rpc.getGenesisHash()) !== genesis) throw Error('Expected Solana Devnet');
}
export async function wallets(version) {
  // Let Node flush dependency warnings before switching to the alternate screen.
  await new Promise(resolve => setImmediate(resolve));
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const prefs = join(root,'preferences.json');
  const book = people(()=>existsSync(prefs)?readFileSync(prefs,'utf8'):null,
    raw=>save(prefs,raw,true),core.PublicKey);
  const contactLabel=c=>(c.star?'★ ':'')+c.name+' · '+c.address;
  function title(key) {
    const p=book.profile(key);
    return p.icon+' '+(p.name?p.name+' · ':'')+key;
  }
  let wallet,
    file,
    rpc,
    selected = 0;
  function lock() {
    wallet?.lock();
    wallet = undefined;
    file = undefined;
    selected = 0;
    ui.setStatus('Local wallets · Devnet only');
  }
  const timeoutPath = join(root,'idle.txt');
  let idle = minutes(existsSync(timeoutPath) ? readFileSync(timeoutPath,'utf8') : 5);
  const ui = terminal(version, lock, idle * 60000);
  async function open(kind) {
    const saved = readdirSync(root).filter((n) => /^[1-9A-HJ-NP-Za-km-z]{32,44}\.json$/.test(n));
    let path;
    if (kind === 'Unlock wallet') {
      if (!saved.length) throw Error('Create a wallet or import an encrypted backup first.');
      path = join(
        root,
        saved[
          await ui.choose(
            'Select vault',
            saved.map((n) => title(n.slice(0, -5))),
          )
        ],
      );
    }
    if (kind === 'Import backup') {
      const input = (await ui.read('Encrypted JSON file path')).trim().replace(/^"|"$/g, '');
      if (!input) throw Error('Enter a backup path');
      path = resolve(input.replace(/^['"]|['"]$/g, ''));
    }
    let record;
    if (path) {
      if (!statSync(path).isFile() || statSync(path).size > 16384)
        throw Error('Invalid backup file');
      record = readFileSync(path, 'utf8')
        .replace(/^\uFEFF/, '')
        .trim();
      if (!record) throw Error('Empty backup');
    }
    const password = await ui.read(
      path ? 'Unlock · Password' : 'New password · 12+ characters',
      true,
    );
    if (!path && password !== (await ui.read('Repeat password', true)))
      throw Error('Passwords do not match');
    rpc = connect(existsSync(endpoint) ? readFileSync(endpoint, 'utf8') : standard);
    const session = createCore({
      rpc,
      localStorage: storage,
      confirm: ui.confirm,
      status: (text) => ui.view('Qorveil', [text]),
      guard: ui.guard,
    });
    const encrypted = await session.open(password, record);
    try {
      ui.guard();
      const dest = join(root, session.vault + '.json');
      if (!path || kind === 'Import backup') {
        if (existsSync(dest)) throw Error('Vault already saved. Select Unlock wallet.');
        const { version, salt, iv, data } = JSON.parse(encrypted);
        save(dest, JSON.stringify({ version, salt, iv, data }));
      } else if (path !== dest) throw Error('Backup address mismatch');
      file = dest;
      wallet = session;
      selected = 0;
      ui.setStatus(
        'Unlocked · ' +
          String(wallet.vault).slice(0, 8) +
          '…' +
          String(wallet.vault).slice(-6) +
          '   /   Auto-lock '+idle+' min',
      );
    } catch (error) {
      session.lock();
      throw error;
    }
    if (!path)
      await ui.page('Vault created', [
        String(wallet.vault),
        '',
        'Export an encrypted backup before funding.',
        'Request Devnet SOL for fees, then activate the vault.',
      ]);
  }
  async function settings() {
    const custom = await ui.choose('Devnet RPC · CLI only', [
      'Official Solana Devnet',
      'Custom HTTPS endpoint',
    ]);
    const url = custom
      ? (await ui.read('Devnet HTTPS URL · saved locally', true)).trim()
      : standard;
    const next = connect(url);
    ui.view('RPC', ['Checking Solana Devnet…']);
    await network(next);
    save(endpoint, url, true);
    await ui.page('RPC saved', [new URL(url).host, 'Solana Devnet verified']);
  }
  async function transact(action) {
    const session = wallet;
    const address = String(session.vault),
      fee = String(session.payer.publicKey);

    if (action === 'Wallet settings') {
      const option=await ui.choose('Wallet settings',[
        'Name and avatar',book.hidden?'Show balances':'Hide balances','Remove local wallet'
      ]);
      if (option===0) {
        const name=await ui.read('Wallet name');
        const icon=icons[await ui.choose('Avatar',icons)];
        book.rename(address,name,icon);
        return;
      }
      if (option===1) return book.toggle();
      if (session.hasPending()) throw Error('Resolve the pending transfer first');
      const copy=resolve((await ui.read('Separate backup file')).trim().replace(/^"|"$/g,''));
      const stat=statSync(copy);
      if (!stat.isFile() || stat.size>65536 || stat.ino===statSync(file).ino)
        throw Error('Choose a separate backup');
      await session.verifyBackup(readFileSync(copy,'utf8'),await ui.read('Backup password',true));
      ui.guard();
      if (await ui.confirm('Remove this local wallet? Keep your backup.\n'+address)) {
        ui.guard();
        if(session.hasPending())throw Error('Pending transfer');
        unlinkSync(file);
        lock();
        book.forget(address);
      }
      return;
    }
    if (action === 'Address book') {
      const list=book.list();
      const i=await ui.choose('Address book',['Add contact',...list.map(contactLabel)]);
      if (!i) {
        const name=await ui.read('Contact name');
        const key=await ui.read('Devnet recipient address');
        return book.add(name,key);
      }
      const c=list[i-1];
      const choice=await ui.choose(c.name,['View address',c.star?'Unfavorite':'Favorite','Remove contact']);
      if (!choice) return ui.page(c.name,[c.address]);
      if (choice===1) return book.favorite(c.address);
      if (await ui.confirm('Remove '+c.name+'?\n'+c.address))book.remove(c.address);
      return;
    }
    ui.view(action, ['Loading…']);
    if (action === 'Security Center') {
      const option = await ui.choose('Security Center · '+idle+' min', ['Verify backup','Auto-lock','Transfer checks']);
      if (option === 1) {
        const next = intervals[await ui.choose('Auto-lock', intervals.map(n=>n+' min'), intervals.indexOf(idle))];
        save(timeoutPath, String(next), true);
        idle = next;
        ui.setTimeoutMs(idle * 60000);
        ui.setStatus('Unlocked · '+address.slice(0,8)+'…'+address.slice(-6)+' / Auto-lock '+idle+' min');
        return ui.page('Auto-lock',['Locks after '+idle+' minutes of inactivity.']);
      }
      if (option === 2) return ui.page('Transfer checks',[
        'Each step is simulated before signing.',
        'New withdrawals check the recipient and token authorities.',
        'Always verify the full address. Simulation cannot guarantee settlement.'
      ]);
      const path = resolve((await ui.read('Encrypted backup file')).trim().replace(/^"|"$/g,''));
      const stat = statSync(path);
      if (!stat.isFile() || stat.size > 65536) throw Error('Invalid backup file');
      const record = readFileSync(path,'utf8');
      await session.verifyBackup(record, await ui.read('Backup password',true));
      return ui.page('Verified backup',['Vault and fee account match.', address, fee]);
    }
    if (action === 'Fund vault') {
      const sig = await fundVault(session, rpc, ui);
      if (sig) await ui.page('Vault funded on Devnet', [link(sig), 'Open Overview to refresh balances.']);
      return;
    }
    if (action === 'Receive') {
      const chosen = await ui.choose('Receive · choose address', [
        'Vault · SOL and tokens',
        'Fee account · SOL for network fees',
      ]);
      const target = chosen ? fee : address;
      await ui.page(chosen ? 'Fee account' : 'Vault · activate before deposits', [
        target,
        '',
        '→ Show QR code',
      ]);
      return ui.showQR(target, addressQR(target));
    }
    if (action === 'Export backup') {
      const name = resolve('qorveil-' + address + '-' + Date.now() + '.json');
      writeFileSync(name, readFileSync(file), { mode: 0o600, flag: 'wx' });
      return ui.page('Encrypted backup saved', [name, '', 'Keep the password separately.']);
    }
    await network(rpc);
    ui.guard();
    if (action === 'Faucet') {
      const publicRpc = new URL(rpc.rpcEndpoint).hostname === new URL(standard).hostname;
      const target = await ui.choose('Get Devnet SOL', [
        'Fee account · for activation',
        'Vault · after activation',
      ]);
      const key = target ? session.vault : session.payer.publicKey;
      if (target) {
        await session.refresh();
        if (!session.active) throw Error('Activate your vault first');
      }
      const instructions = (note) => ui.page('Solana Devnet Faucet', [
        note, 'https://faucet.solana.com', '',
        target ? 'Vault address' : 'Fee account address', String(key),
        '', 'Paste this address on the site, then check Overview.',
      ]);
      if (publicRpc) return instructions('Request test SOL on the official site.');
      if (!(await ui.confirm('Request 1 test SOL for\n' + key))) return;
      ui.view('Faucet', ['Requesting test SOL…']);
      let sig;
      try {
        sig = await rpc.requestAirdrop(key, 1000000000);
      } catch {
        return instructions('No RPC confirmation. Check Overview before requesting again.');
      }
      return ui.page('Airdrop requested', [link(sig), 'Refresh balances to check confirmation.']);
    }
    if (action === 'History') {
      const feeAccount = await ui.choose('Recent transactions', ['Vault', 'Fee account']);
      const key = feeAccount ? session.payer.publicKey : session.vault;
      const list = await rpc.getSignaturesForAddress(key, { limit: 30 });
      if (!list.length) throw Error('No transactions yet');
      let cursor = 0;
      while (true) {
        cursor = await ui.timeline(feeAccount ? 'Fee account history' : 'Vault history', list, cursor);
        const tx = list[cursor];
        try {
          await showDetails(tx);
        } catch (error) {
          if (!(error instanceof Cancelled) || process.exitCode) throw error;
        }
      }
      async function showDetails(tx) {
        const details = await rpc
          .getTransaction(tx.signature, { maxSupportedTransactionVersion: 1 })
          .catch(() => null);
        const rows = [
          eventTime(tx).join('  ')+'  local',
          'Status  ' + eventStatus(tx),
          'Slot  ' + tx.slot,
          link(tx.signature),
        ];
        if (details?.meta) {
          rows.push('Network fee  ' + formatAmount(details.meta.fee, 9) + ' SOL');
          const keys =
            details.transaction.message.staticAccountKeys || details.transaction.message.accountKeys;
          const i = keys.findIndex((k) => k.equals(key));
          if (i >= 0) {
            const delta = details.meta.postBalances[i] - details.meta.preBalances[i];
            rows.push('SOL change  ' + (delta < 0 ? '-' : '+') + formatAmount(Math.abs(delta), 9));
          }
        }
        return ui.page('Transaction details', rows);
      }
    }
    if (action === 'Close pending session') {
      if (!session.pending()) throw Error('No pending withdrawal');
      if (await session.cancel())
        await ui.page('Session closed', ['Local pending request removed.']);
      return;
    }
    const pending = session.pending();
    const assets = await session.refresh();
    ui.guard();
    if (action === 'Tokens') {
      const cards=await tokenCards(assets,rpc,core.PublicKey);
      if(book.hidden)for(const c of cards){c.label=c.label.replace(/^\S+/, '••••');c.details[2]='Balance  ••••'}
      if (!cards.length) return ui.page('Tokens',['No token accounts found.']);
      let cursor=0;
      while (!process.exitCode) {
        cursor=await ui.choose('Tokens', cards.map(c=>c.label),cursor);
        try { await ui.page('Token details',cards[cursor].details); }
        catch (error) { if (!(error instanceof Cancelled) || process.exitCode) throw error; }
      }
      return;
    }
    if (action === 'Overview') {
      const balance = await rpc.getBalance(session.payer.publicKey);
      return ui.page('Portfolio', [
        session.active ? 'Active' : 'Awaiting activation',
        address,
        '',
        'Fee account  ' + (book.hidden?'••••':formatAmount(balance, 9)) + ' SOL',
        fee,
        '',
        'Available after rent',
        ...assets.map((a) => book.hidden?'••••  '+a.label:a.mint ? describe(a).label : formatAmount(a.balance, a.decimals) + ' SOL'),
        pending ? 'Pending: ' + pending.summary : '',
      ]);
    }
    let sig;
    if (action === 'Activate vault') {
      if (session.active) throw Error('Vault already active');
      sig = await session.activate();
    } else {
      if (!session.active) throw Error('Activate the vault before sending');
      let payment;
      if (!pending) {
        const asset =
          assets[
            await ui.choose(
              'Select asset',
              assets.map((a) => (book.hidden?'••••':formatAmount(a.balance, a.decimals)) + ' ' + a.label),
            )
          ];
        const contacts=book.list();
        const index=contacts.length ? await ui.choose('Recipient',['Enter address',...contacts.map(contactLabel)]) : 0;
        const to=index ? contacts[index-1].address : await ui.read('Recipient · public Solana address');
        const max=await ui.choose('Amount',['Enter amount','MAX']);
        const value=max ? maxAmount(asset) : await ui.read(book.hidden?'Amount':'Amount · available '+formatAmount(asset.balance,asset.decimals));
        payment = { asset, to, value };
      }
      sig = await session.send(payment);
    }
    if (sig) await ui.page('Confirmed on Devnet', [link(sig)]);
  }
  try {
    while (!process.exitCode) {
      let choosing = true;
      const options = wallet
        ? [
            'Overview',
            'Fund vault',
            'Tokens',
            'Receive',
            wallet.hasPending() ? 'Resume withdrawal' : 'Send',
            'History',
            'Faucet',
            'Activate vault',
            'Security Center',
            'Export backup',
            'Close pending session',
            'Wallet settings', 'Address book', 'Switch wallet',
            'Lock / switch wallet',
          ]
        : ['Unlock wallet', 'Create wallet', 'Import backup', 'RPC settings', 'Back'];
      try {
        ui.touch();
        const index = await ui.choose(wallet ? 'My vault · '+title(String(wallet.vault)).slice(0,30) : 'Wallets', options, selected);
        choosing = false;
        if (wallet) selected = index;
        const action = options[index];
        if (action === 'Back') return;
        if(action==='Switch wallet'){ lock(); await open('Unlock wallet'); continue; }
        if (action === 'Lock / switch wallet') {
          lock();
          continue;
        }
        if (wallet) await transact(action);
        else if (action === 'RPC settings') await settings();
        else await open(action);
      } catch (error) {
        if (process.exitCode) return;
        if (error instanceof Cancelled) {
          if (choosing) {
            if (!wallet) return;
            lock();
          }
          continue;
        }
        ui.touch();
        await ui.page('Qorveil', [error.message]).catch(() => {});
      }
    }
  } finally {
    lock();
    ui.close();
  }
}
