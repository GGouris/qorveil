import { simulate, checkRecipient, mintWarnings } from './security.mjs';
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
const number = (b, i) => new DataView(b.buffer, b.byteOffset, b.length).getBigUint64(i, true);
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

export { storage, genesis, Connection, PublicKey };
export function createCore({ rpc, localStorage, confirm, status, guard = () => {} }) {
  let vault,
    owner,
    payer,
    assets = [],
    active = false;
  const pendingKey = () => storage + '.' + vault;
  const pending = () => JSON.parse(localStorage.getItem(pendingKey()));

  async function open(password, record) {
    requireThat(password.length >= 12, 'Enter at least 12 characters');
    let seed;
    const random = (n) => crypto.getRandomValues(new Uint8Array(n));
    if (record != null) {
      let box;
      try {
        box = JSON.parse(record);
      } catch {
        throw Error('Invalid backup JSON');
      }
      requireThat(
        box && ['salt', 'iv', 'data'].every((key) => typeof box[key] === 'string'),
        'Invalid backup',
      );
      requireThat(
        /^[a-f\d]{32}$/i.test(box.salt) &&
          /^[a-f\d]{24}$/i.test(box.iv) &&
          /^[a-f\d]{192}$/i.test(box.data),
        'Invalid backup',
      );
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

    return record;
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

    return assets;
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
  let stage='';
  async function submit(instructions, extra = []) {
    guard();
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
    const unsigned = kit.compileTransaction(message);
    status(stage+'Simulating on Devnet');
    await simulate(rpc, kit.getBase64EncodedWireTransaction(unsigned));
    guard();
    const keys = await Promise.all(
      [payer, ...extra].map((k) => kit.createKeyPairFromBytes(k.secretKey)),
    );
    const signed = await kit.signTransaction(keys, unsigned);
    guard();
    const sig = await rpc.sendRawTransaction(
      Buffer.from(kit.getBase64EncodedWireTransaction(signed), 'base64'),
    );
    status(stage+'Waiting for confirmation');
    await confirmTx(sig);
    return sig;
  }
  const ix = (keys, data) => ({ programId: program, keys, data });

  async function activate() {
    requireThat(payer && owner, 'Unlock the wallet first');
    await checkCode();
    const rent = await rpc.getMinimumBalanceForRentExemption(40);
    const existing = await rpc.getBalance(vault);
    if (
      !(await confirm(
        'Activate this vault using the fee account? Rent reserve ' +
          fmt(rent, 9) +
          ' SOL plus network fees.',
      ))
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

    return submit(instructions);
  }
  async function prepare({ asset: a, to, value }) {
    const text = to.trim();
    requireThat(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text), 'Invalid Solana address');
    const recipient = new PublicKey(text);
    const warnings = [checkRecipient(recipient, await rpc.getAccountInfo(recipient), {
      vault, program, system: SystemProgram.programId, onCurve: PublicKey.isOnCurve(recipient.toBytes()),
      tokens: [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID],
    })];
    const amount = parseAmount(value, a.decimals, a.balance);
    let target = recipient.toBuffer(),
      destination = recipient,
      extra = [];
    if (a.token) {
      const mint = await rpc.getAccountInfo(a.mint);
      requireThat(
        mint?.owner.equals(a.token) && mint.data.length === 82,
        'Extended mints are unsupported',
      );
      warnings.push(...mintWarnings(mint));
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
    const needsAccount = !!a.token && !(await rpc.getAccountInfo(destination));
    let estimate='Network fee estimate unavailable';
    try {
      // One base fee per signature: 2 + 1 + 1, plus optional token account setup.
      const probe=new Transaction({feePayer:payer.publicKey,recentBlockhash:(await rpc.getLatestBlockhash()).blockhash});
      probe.add(SystemProgram.transfer({fromPubkey:payer.publicKey,toPubkey:vault,lamports:1}));
      const {value:unit}=await rpc.getFeeForMessage(probe.compileMessage());
      if(Number.isSafeInteger(unit))estimate='Estimated network fee ~ '+fmt(unit*(needsAccount?5:4),9)+' SOL (excludes rent)';
    } catch { /* No transaction is submitted for a quote. */ }
    guard();
    const summary = fmt(amount, a.decimals) + ' ' + a.label + ' → ' + recipient;
    if (
      !(await confirm(
        warnings.join('\n') + '\n\nAuthorize ' +
          summary + '\nRemaining in vault: '+fmt(a.balance-amount,a.decimals)+' '+a.label+'\n'+estimate+ '\nProceed? The fee account pays network fees, temporary rent and any new recipient token account.',
      ))
    )
      return;
    if (needsAccount) {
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
    guard();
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

  async function send(payment) {
    try { return await withdraw(payment); } finally { stage=''; }
  }
  async function withdraw(payment) {
    requireThat(payer && owner, 'Unlock the wallet first');
    await checkCode();
    let record = pending();
    if (record && !(await confirm('Resume ' + record.summary + '?'))) return status('Paused');
    record = record || (await prepare(payment));
    if (!record) return status('Cancelled');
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
      stage='1/3 · ';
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
      stage=remaining.length>4?'2/3 · ':'3/3 · ';
      status(remaining.length > 4 ? '2/3 · Checking signature' : '3/3 · Settling payment');
      const batch = remaining.splice(0, 4).map((p) => ix(keys, p));
      if (!remaining.length) batch.push(ix(keys.slice(0, 2), Buffer.from([3])));
      signature = await submit(batch);
    }
    localStorage.removeItem(pendingKey());

    return signature;
  }
  async function cancel() {
    requireThat(payer && owner, 'Unlock the wallet first');
    if (
      !(await confirm(
        'Close the session and forget the local request? The signed payment can remain valid until expiry or nonce change.',
      ))
    )
      return status('Paused');
    await checkCode();
    const session = await sessionFor(pending());
    if (await rpc.getAccountInfo(session.publicKey))
      await submit([ix([meta(session.publicKey), meta(payer.publicKey, true)], Buffer.from([3]))]);
    localStorage.removeItem(pendingKey());

    return true;
  }
  function lock() {
    owner?.secretKey.fill(0);
    owner = payer = vault = undefined;
    active = false;
    assets = [];
  }
  return {
    open,
    async verifyBackup(record, password) {
      if (!payer || !record?.trim() || record.length > 65536) throw Error('Invalid backup');
      const probe = createCore({rpc, localStorage, status:()=>{}, guard});
      try {
        await probe.open(password, record.trim());
        guard();
        requireThat(probe.vault.equals(vault) && probe.payer.publicKey.equals(payer.publicKey),
          'Backup belongs to a different wallet');
        return true;
      } finally { probe.lock(); }
    },
    refresh,
    activate,
    send,
    cancel,
    pending,
    hasPending: () => localStorage.getItem(pendingKey()) !== null,
    lock,
    confirmTx,
    watch(address) {
      lock();
      vault = new PublicKey(address);
    },
    get vault() {
      return vault;
    },
    get payer() {
      return payer;
    },
    get active() {
      return active;
    },
    get assets() {
      return assets;
    },
  };
}
