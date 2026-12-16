#!/usr/bin/env node

import { rpcFetch } from './rpc.mjs';
import {readFileSync,existsSync} from 'node:fs';
const version = JSON.parse(readFileSync(new URL('./package.json',import.meta.url))).version;
const demo = '798HttGjKuzoiwSWzfVwCCbchvCy6e7byTFkzSFEfoaE';
const program = '6xefukNPU1fXJyeei6FdSaJymmkr7V3vBRNg1BYb3k8Z';
const actions = [
  ['My wallets','wallets'],
  ['Demo balance','balance'], ['Demo tokens','tokens'], ['Demo history','history'],
  ['Demo account','account'], ['Demo explorer','explorer'], ['Demo address','address'],
  ['Network','network'], ['Program status','status'], ['Back to modes',null]
];
const help = 'Qorveil · Solana Devnet\nnode cli/qorveil.mjs [web|cli|--check-update|--version|status|network|address]\nnode cli/qorveil.mjs balance|history|tokens|account|explorer [public address]';
async function rpc(method,params=[]) {
  const response = await rpcFetch('https://api.devnet.solana.com',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(12000)
  });
  if (!response.ok) throw Error('Devnet HTTP ' + response.status);
  const body = await response.json();
  if (body.error || !Object.hasOwn(body,'result')) throw Error('Devnet RPC rejected '+method);
  return body.result;
}
function validate(address) {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) throw Error('Invalid Solana address');
  let n = 0n;
  for (const char of address) n = n*58n + BigInt(alphabet.indexOf(char));
  const bytes = address.match(/^1*/)[0].length + (n ? Math.ceil(n.toString(16).length/2) : 0);
  if (bytes !== 32) throw Error('Invalid Solana address');
}
async function run(cmd,address=demo,interactive=false) {
  if (cmd==='wallets'|| !actions.some(row=>row[1]===cmd)) throw Error(help);
  validate(address);
  if (cmd==='address') return demo;
  if (cmd==='explorer') return 'https://explorer.solana.com/address/'+address+'?cluster=devnet';
  if (await rpc('getGenesisHash')!=='EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG') throw Error('Expected Solana Devnet');
  const config={commitment:'confirmed'};
  if (cmd==='balance') {
    const {value}=await rpc('getBalance',[address,config]);
    if (!Number.isSafeInteger(value)||value<0) throw Error('Cannot display this balance precisely');
    const digits=String(value).padStart(10,'0');
    return address+'\n'+digits.slice(0,-9)+'.'+digits.slice(-9)+' SOL (Devnet, including rent)';
  }
  if (cmd==='network') {
    const info=await rpc('getEpochInfo',[config]);
    return 'Solana Devnet · Epoch '+info.epoch+' · Confirmed slot '+info.absoluteSlot+' · Slots '+info.slotIndex+'/'+info.slotsInEpoch;
  }
  if (cmd==='status'||cmd==='account') {
    const target=cmd==='status'?program:address;
    const {value}=await rpc('getAccountInfo',[target,{...config,encoding:'base64',dataSlice:{offset:0,length:0}}]);
    if (cmd==='status') {
      if (value?.executable!==true) throw Error('Executable program account unavailable');
      return 'Solana Devnet · executable program account\n'+program;
    }
    if (!value) return address+'\nAccount does not exist on Devnet.';
    return [address,'Owner  '+value.owner,'Data size  '+(value.space??'unknown'),'Executable  '+value.executable].join('\n');
  }
  if (cmd==='tokens') {
    if (interactive) {
      const {default:core}=await import('./core.cjs');
      const {tokenCards}=await import('./tokens.mjs');
      const connection=new core.Connection('https://api.devnet.solana.com',{commitment:'confirmed',fetch:rpcFetch,disableRetryOnRateLimit:true});
      const assets=[];
      for(const id of ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']) {
        const token=new core.PublicKey(id);
        const list=await connection.getParsedTokenAccountsByOwner(new core.PublicKey(address),{programId:token});
        for(const {pubkey,account} of list.value) {
          const {mint,tokenAmount}=account.data.parsed.info;
          assets.push({label:id.startsWith('Tokenkeg')?'SPL ':'Token-2022 ',token,source:pubkey,mint:new core.PublicKey(mint),balance:BigInt(tokenAmount.amount),decimals:tokenAmount.decimals});
        }
      }
      return assets.length ? {cards:await tokenCards(assets,connection,core.PublicKey)} : 'No token accounts found.';
    }
    const programs=['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
    const groups=await Promise.all(programs.map(programId=>rpc('getTokenAccountsByOwner',[address,{programId},{...config,encoding:'jsonParsed'}])));
    const rows=groups.flatMap(group=>group.value.map(({pubkey,account})=>{
      const {mint,tokenAmount}=account.data.parsed.info;
      return tokenAmount.uiAmountString+'  mint '+mint+'\n  account '+pubkey;
    }));
    return address+'\n'+(rows.join('\n')||'No token accounts found.');
  }
  const history=await rpc('getSignaturesForAddress',[address,{...config,limit:interactive?30:10}]);
  if (interactive && history.length) return {address,events:history};
  return address+'\n'+(history.map(tx=>(tx.err?'failed':tx.confirmationStatus??'observed')+'  https://explorer.solana.com/tx/'+encodeURIComponent(tx.signature)+'?cluster=devnet').join('\n')||'No transactions returned.');
}
import {menu} from './menu.mjs';
import {check, install} from './updates.mjs';
const releases = 'https://github.com/GGouris/qorveil/releases';
async function start() {
  let [mode,address]=process.argv.slice(2);
  if (['-v','--version'].includes(mode)) return console.log(version);
  const controller = new AbortController();
  const lookup = () => check(version, controller.signal);
  if (mode === '--check-update') {
    console.log('Installed v' + version);
    return console.log((await lookup()).status);
  }
  if (['--help','-h'].includes(mode)||(!mode&&!process.stdin.isTTY)) return console.log(help);
  if (process.argv.length>4 || (address!==undefined&&!['balance','tokens','account','history','explorer'].includes(mode))) throw Error('Unexpected arguments');
  if (mode&&mode!=='web'&&mode!=='cli') return console.log(await run(mode,address));
  if (mode!=='web') {
    if (!process.stdin.isTTY || !process.stdout.isTTY) return console.log(help);
    try {
      while(!process.exitCode){
        mode=await menu(version,actions,run,lookup,mode);
        if(mode!=='wallets')break;
        if(!existsSync(new URL('./core.cjs',import.meta.url)))throw Error('Build the wallet first: npm --prefix wallet ci && npm --prefix wallet run build');
        const {wallets}=await import('./wallets.mjs');
        await wallets(version);
        mode='cli';
      }
    } finally { controller.abort(); }
  } else {
    lookup().then(result=>console.log(result.status, result.latest ? releases : ''));
  }
  if (mode?.asset) {
    console.log('Downloading and verifying v'+mode.latest+' ...');
    try {
      const folder = await install(mode);
      console.log('Installed in '+folder+'\nStart the new version with:');
      console.log('node "' + folder + '/cli/qorveil.mjs"');
    } catch(error) {
      console.error('Update failed: '+error.message+'\n'+releases);
      process.exitCode=1;
    }
    return;
  }
  if (mode==='update') console.log(releases);
  if (mode==='web') {
    console.log('Qorveil v'+version+'  /  Solana Devnet\nOpen the URL below in your browser. Ctrl+C to stop.');
    await import('../wallet/server.cjs');
  }
}
start().catch(error=>{console.error(error.message);process.exitCode=1;});
