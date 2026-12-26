import {historyReader,filters,select,csv,details as describeActivity,notices} from './activity.mjs'
import {people,icons,maxAmount} from './people.mjs'
import {simulate,minutes,intervals} from './security.mjs'
import { formatAmount as fmt } from './amounts.mjs';
import { createCore, storage, Connection } from './core.mjs';
import { SystemProgram, Transaction } from '@solana/web3.js';
const $ = (id) => document.getElementById(id);
const status = (text) => (document.querySelector('output').textContent = text);

import qr from 'qrcode-generator'
import {PublicKey,genesis} from './core.mjs'
import {fundVault} from './fund.mjs'
import {tokenCards} from '../cli/tokens.mjs'
import {rpcFetch} from './retry.mjs'
const connect=url=>new Connection(url,{commitment:'confirmed',fetch:rpcFetch,disableRetryOnRateLimit:true})
const custom=sessionStorage.getItem('qv.rpc')
const rpc=connect(custom||location.origin+'/rpc')
let idleMs=minutes(localStorage.getItem('qv.idle'))*60000
for(const n of intervals)$('idle').add(new Option(n+' min',String(n)))
$('idle').value=String(idleMs/60000)
$('idle').onchange=()=>{
 const n=minutes($('idle').value)
 localStorage.setItem('qv.idle',String(n))
 idleMs=n*60000
 touch()
}
$('verifyForm').oninput=()=>{$('result').textContent=''}
$('verifyForm').onsubmit=e=>{
 e.preventDefault()
 run(async()=>{
   const file=$('verifyFile').files[0]
   try{
     if(!file||file.size>65536)throw Error('Invalid backup file')
     await core.verifyBackup(await file.text(),$('verifyPass').value)
     guard()
     if(e.submitter===$('removeWallet')){
       if(core.hasPending())throw Error('Resolve the pending transfer first')
       if(review('Delete the encrypted wallet from this browser? Keep your verified backup.\n'+vault)){
         localStorage.removeItem(current)
         if(localStorage.getItem('qv.lastWallet')===current)localStorage.removeItem('qv.lastWallet')
         lock()
         book.forget(current)
       }
       return
     }
     $('result').textContent='Verified · Vault and fee account match.'
   }catch(error){$('result').textContent=error.message}
   finally{$('verifyPass').value=''}
 })
}
let last=Date.now(),timer,expired=false
const viewKey='qv.publicView'
let restored=false
function rememberView(){
  if(expired || (!payer && !restored))return
  try{
    sessionStorage.setItem(viewKey,JSON.stringify({address:String(vault),key:current,last}))
  }catch{ /* Storage restrictions must not prevent locking. */ }
}
function forgetView(){
  try{sessionStorage.removeItem(viewKey)}catch{}
}
function lock(){expired=true;forgetView();core.lock();payer=null;location.reload()}
function guard(){if(expired||Date.now()-last>=idleMs){lock();throw Error('Locked')}}
function touch(){if(!payer&&!restored)return;if(Date.now()-last>=idleMs)return lock();last=Date.now();rememberView();clearTimeout(timer);timer=setTimeout(lock,idleMs)}
for(const event of ['pointerdown','keydown','wheel'])window.addEventListener(event,touch)
document.addEventListener('visibilitychange',()=>{if((payer||restored)&&Date.now()-last>=idleMs)lock()})

let vault,
  payer,
  assets = [],
  active = false,
  busy = false;
function review(message){
 guard()
 const answer=window.confirm(message)
 guard()
 return answer
}
const core = createCore({
  rpc,
  localStorage, guard,
  confirm: (message) => review(message),
  status(text){
    status(text)
    const step=/^([123])\/3/.exec(text)
    if(step){
      $('stages').hidden=false
      $('stages').value=Number(step[1])
      $('stages').setAttribute('aria-label',text)
    }
  },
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
  $('lock').disabled=false;
  try {
    await fn();if(document.querySelector('output').textContent==='Working…')status('');
  } catch (e) {
    status((e.message || 'Unable to complete request')+(payer&&core.hasPending()?' · Check History, then use Resume withdrawal in Send.':''));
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
    new Blob([localStorage.getItem(current)], { type: 'application/json' }),
  );
  link.download = 'qorveil-' + vault + '.json';
  document.body.append(link);link.click();link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

const book=people(()=>localStorage.getItem('qv.people'),raw=>localStorage.setItem('qv.people',raw),PublicKey)
const maskRent=(v,d)=>mask(fmt(v,d))
const mask=value=>book.hidden?'••••':value
const savedKeys=()=>Object.keys(localStorage).filter(k=>k===storage||k.startsWith('qv.wallet:'))
function walletTitle(k){
 const {icon,name}=book.profile(k)
 return icon+' '+(name?name+' · ':'')+(k===storage?'Original wallet':short(k.slice(10)))
}
function renderPeople(){
 $('profile').hidden=!payer
 if(!payer)return
 const p=book.profile(current)
 $('profile').textContent=walletTitle(current)
 $('nickname').value=p.name
 $('icon').replaceChildren(...icons.map(x=>new Option(x,x,false,x===p.icon)))
 $('switcher').replaceChildren(...savedKeys().map(k=>new Option(walletTitle(k),k,false,k===current)),new Option('Create new wallet',''))
 const contacts=book.list()
 $('contactPicker').hidden=!contacts.length
 $('recipientList').replaceChildren(new Option('Enter address manually',''))
 $('contacts').replaceChildren()
 for(const c of contacts){
   const title=(c.star?'★ ':'')+c.name
   $('recipientList').add(new Option(title+' · '+short(c.address),c.address))
   const item=el('article',''), actions=el('div','')
   actions.className='tools'
   const favorite=el('button',c.star?'Unfavorite':'☆ Favorite'), remove=el('button','Remove')
   favorite.onclick=()=>run(()=>{book.favorite(c.address);renderPeople()})
   remove.onclick=()=>run(()=>{if(review('Remove '+c.name+'?\n'+c.address)){book.remove(c.address);renderPeople()}})
   actions.append(favorite,remove)
   item.append(el('strong',title),el('code',c.address),actions)
   $('contacts').append(item)
 }
}
$('profile').onclick=()=>document.querySelector('[data-tab=manage]').click()
$('profileForm').onsubmit=e=>{
 e.preventDefault()
 run(()=>{guard();book.rename(current,$('nickname').value,$('icon').value);renderPeople();status('Profile saved')})
}
$('contactForm').onsubmit=e=>{
 e.preventDefault()
 run(()=>{guard();book.add($('contactName').value,$('contactAddress').value);$('contactForm').reset();renderPeople();status('Contact saved')})
}
$('recipientList').onchange=()=>{$('to').value=$('recipientList').value}
$('to').oninput=()=>{$('recipientList').value=''}
$('switcher').onchange=()=>{sessionStorage.setItem('qv.switch',$('switcher').value);lock()}
$('asset').onchange=()=>{$('amount').value=''}
bind('max',()=>{$('amount').value=maxAmount(assets[Number($('asset').value)])})
let cardsCache=[],feeText=''
function balances(){
 $('privacy').textContent=book.hidden?'Show balances':'Hide balances'
 if(!assets.length)return
 $('total').textContent=mask(compact(assets[0].balance,9))+' SOL'
 $('feeBalance').textContent=mask(feeText)
 for(const [i,a] of assets.entries())$('asset').options[i].text=a.label+' · '+mask(fmt(a.balance,a.decimals))
 renderAssets(cardsCache)
}
bind('privacy',()=>{book.toggle();$('updates').textContent='';if(!loading)displayHistory();$('amount').value='';balances()})

let current=storage,imported
const saved=savedKeys()
saved.forEach(k=>$('saved').add(new Option(walletTitle(k),k)))
$('saved').add(new Option('Create new wallet',''))
const targetWallet=sessionStorage.getItem('qv.switch')??localStorage.getItem('qv.lastWallet')
sessionStorage.removeItem('qv.switch')
if(targetWallet===''||saved.includes(targetWallet))$('saved').value=targetWallet
$('pick').hidden=$('create').hidden=!saved.length
function choose(){
 imported=undefined;$('file').textContent='';$('restore').value=''
 current=$('saved').value
 $('password').value='';$('welcome').textContent=current?'Unlock your vault':'Create a vault'
 $('hint').textContent=current?'Open the encrypted wallet saved in this browser.':'Save the encrypted backup when prompted. A lost password cannot be recovered.'
 $('open').textContent=current?'Unlock wallet':'Create & save backup'
 $('password').autocomplete=current?'current-password':'new-password'
}
function compact(n,d){return d?fmt(n,d).replace(/0+$/,'').replace(/\.$/,''):fmt(n,d)}
function short(x){return String(x).slice(0,6)+'…'+String(x).slice(-5)}
$('saved').onchange=choose
$('create').onclick=()=>{$('saved').value='';choose();$('password').focus()}
$('import').onclick=()=>$('restore').click()
$('restore').onchange=()=>{
 imported=$('restore').files[0];if(!imported)return choose()
 $('file').textContent=imported.name;$('welcome').textContent='Restore backup'
 $('hint').textContent='Use the password for this file. Existing wallets stay saved.'
 $('open').textContent='Restore & unlock'
}
choose()
$('open').disabled=false
async function unlock(){
 const fresh=!current&&!imported
 if(imported?.size>65536)throw Error('Backup too large')
 const raw=imported?await imported.text():current?localStorage.getItem(current):null
 if(!fresh&&!raw)throw Error('Missing wallet record')
 const record=await core.open($('password').value,raw)
 vault=core.vault
 const key=fresh||imported?'qv.wallet:'+vault:current
 if(localStorage.getItem(key)&&localStorage.getItem(key)!==record){core.lock();throw Error('This wallet is already saved. Select it to unlock.')}
 localStorage.setItem(key,record);current=key;localStorage.setItem('qv.lastWallet',key)
 payer=core.payer;last=Date.now();touch();$('password').value=''
 if(fresh){backup();$("backupNote").hidden=false}
 await show()
}
async function show() {
  renderPeople();balances()
  $('resumeBar').hidden=!restored
  $('messages').append($('notice'));$('gate').hidden = true;
  $('dashboard').hidden = false;
  $('lock').hidden = false;
  for (const b of document.querySelectorAll('[data-tab]'))
    b.hidden = !payer && b.dataset.tab !== 'overview';
  $('mode').textContent = payer ? 'MY VAULT' : 'DEMO VAULT · VIEW ONLY';
  if(restored)$('mode').textContent='MY VAULT · VIEW ONLY'
  $('address').textContent = short(vault);$('address').title=String(vault);
  if (payer) $('feeAddress').textContent = String(payer.publicKey);
  for(const b of document.querySelectorAll('[data-go],#receive,#scope'))b.hidden=!payer
  $('lock').textContent=payer||restored?'Lock':'Exit demo'
  $('lock').disabled=false
  $('password').value=''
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
  if(!payer){
    if(await rpc.getGenesisHash()!==genesis)throw Error('Wrong network')
    const native=await rpc.getAccountInfo(vault)
    if(native&&String(native.owner)!=='6xefukNPU1fXJyeei6FdSaJymmkr7V3vBRNg1BYb3k8Z'&&String(native.owner)!==String(SystemProgram.programId)){
      details('Public account',[String(vault),'Owner '+native.owner,'Data '+native.data.length+' bytes','Including rent '+maskRent(native.lamports,9)+' SOL'],'address/'+vault)
      await historyList()
      return
    }
  }
  const nextAssets = await core.refresh();
  const nextFee = payer ? compact(await rpc.getBalance(payer.publicKey),9)+' Devnet SOL' : '';
  assets=nextAssets;
  active = core.active;
  if(payer){
    $('mode').textContent=active?'MY VAULT · ACTIVE':'MY VAULT · SETUP'
    document.querySelector('[data-go=payment]').hidden=!active
    document.querySelector('[data-go=fees]').textContent=active?'＋ Fund vault':'Set up vault'
  }
  cardsCache=[]
  if (payer) {
    feeText = nextFee;
    $('activation').hidden = $('initialize').hidden = active;
    $('send').hidden = !active;
    if(!pending())$('stages').hidden=true;
    $('send').textContent = pending() ? 'Resume withdrawal' : 'Review withdrawal';
    $('cancel').hidden = !pending(); $('fields').hidden=!active||!!pending();
  }
  $('assets').replaceChildren();
  const previousAsset=$('asset').selectedOptions[0]?.dataset.key; $('asset').replaceChildren();
  $('funding').hidden=!payer||!active
  $('receive').hidden=!payer||!active
  $('fields').hidden=!active||!!pending()
  $('air').hidden=!custom
  assets.forEach((a,i)=>{
    const option=new Option(a.label+' · '+fmt(a.balance,a.decimals),String(i))
    option.dataset.key=String(a.source||'SOL');$('asset').add(option)
    if(previousAsset===option.dataset.key)option.selected=true
  })
  balances()
  historyList();await Promise.all([tokenCards(assets,rpc,PublicKey).then(renderAssets).catch(()=>{})])
  status(active || !payer ? '' : 'Fund the fee address, then activate your vault before depositing assets.');
}

bind('initialize', async () => {
  if (await core.activate()) await refresh();
});
for (const id of ['phantom', 'solflare'])
  bind(id, async () => {
    if(await rpc.getGenesisHash()!==genesis)throw Error('Wrong network');guard();const provider = id === 'phantom' ? window.phantom?.solana : window.solflare;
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
    guard()
    const expected=tx.serializeMessage()
    await simulate(rpc,tx.serialize({requireAllSignatures:false,verifySignatures:false}).toString('base64'))
    guard();const signed = await provider.signTransaction(tx);
    requireThat(expected.equals(signed.serializeMessage()),'External wallet changed the transaction')
    guard();await confirmTx(await rpc.sendRawTransaction(signed.serialize()));
    await refresh();
  });

bind('send', async () => {
  $('stages').hidden=true;
  let signature;
  try {
    signature = await core.send({
      asset: assets[Number($('asset').value)],
      to: $('to').value,
      value: $('amount').value,
    });
  } finally {
    $('send').textContent = pending() ? 'Resume withdrawal' : 'Review withdrawal';
    $('cancel').hidden = !pending();$('fields').hidden=!active||!!pending();
  }
  if (!signature) return;
  $('amount').value='';$('to').value='';$('recipientList').value='';await refresh().catch(() => {});
  $('stages').hidden=true;status('Withdrawal confirmed');
  link(document.querySelector('output'), 'View transaction', 'tx/' + signature);
});

bind('cancel', async () => {
  if (await core.cancel()) await refresh();
});
$('auth').onsubmit = (e) => {
  e.preventDefault();
  run(() => unlock());
};
const tabs = document.querySelectorAll('[data-tab]');
for (const b of tabs)
  b.onclick = () => {
    $('help').textContent=({overview:'',manage:'Personalize this wallet and manage local contacts.',payment:'Send assets from the active vault to a Devnet address.',fees:'Receive test SOL here first, then activate or fund your vault.',security:'Export your wallet before clearing browser data.'})[b.dataset.tab]
    for (const t of tabs) {
      $(t.dataset.tab).hidden = t !== b;
      t.setAttribute('aria-pressed', String(t === b));
    }
  };


bind('lookup',async()=>{
 const key=new PublicKey($('publicKey').value.trim())
 core.watch(String(key));vault=core.vault;await show()
})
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
$('lock').onclick = lock;

bind('copyBackup', async () => {
  await navigator.clipboard.writeText(localStorage.getItem(current));
  status('Encrypted backup copied. Save it as a JSON file and keep the password separately.');
});

const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n}
const content=$('content')
function details(title,lines,path){
 $('heading').textContent=title
 content.replaceChildren(...lines.map(x=>el('code',x)))
 if(path)link(content,'View in Explorer ↗',path)
 $('modal').showModal()
}
$('close').onclick=()=>$('modal').close()
$('done').onclick=()=>$('prefs').close()
function receive(key,title){
 details(title,[String(key)],'address/'+key)
 const q=qr(0,'M');q.addData(String(key));q.make()
 const canvas=document.createElement('canvas'),n=q.getModuleCount()
 canvas.width=canvas.height=(n+8)*6
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
 ctx.fillStyle='#06131a'
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))ctx.fillRect((x+4)*6,(y+4)*6,6,6)
 const copy=el('button','Copy address')
 copy.onclick=async()=>{try{await navigator.clipboard.writeText(String(key));copy.textContent='Copied'}catch{copy.textContent='Select the address above'}}
 content.prepend(canvas);content.append(copy)
 const faucet=el('a','Get test SOL ↗');faucet.href='https://faucet.solana.com';faucet.target='_blank';faucet.rel='noreferrer';content.append(faucet)
}
$('receive').onclick=()=>receive(vault,'Receive · Vault')
$('feeQR').onclick=()=>receive(payer.publicKey,'Receive · Fee account')
for(const b of document.querySelectorAll('[data-go]'))b.onclick=()=>Array.from(tabs).find(t=>t.dataset.tab===b.dataset.go).click()
document.querySelector('[data-tab=overview]').click()
function row(title,note,value,click){
 const b=el('button',''),s=el('span',title)
 s.append(el('small',note));b.className='row';b.append(s,el('b',value));b.onclick=click;return b
}
function renderAssets(cards){
 cardsCache=cards
 $('assets').replaceChildren(...assets.map((a,i)=>{
 const name=cards[i-1]?.details[0].slice(9).trim(),ticker=cards[i-1]?.details[1].slice(9).trim()
 const label=[name,ticker].filter(x=>x&&x!=='Unavailable').join(' · ')||a.label.split(' ')[0]
 return row(i?label:'Solana',i?a.label.split(' ')[0]+' · '+short(a.mint):'Native · SOL',mask(compact(a.balance,a.decimals)),()=>
 details(label,cards[i-1]?.details.slice(0,11).filter(line=>!book.hidden||!line.startsWith('Balance'))||[a.label,'Decimals '+a.decimals,String(a.source||vault)],'address/'+(a.mint||vault)))
 }))
}
bind('inspect',async()=>{
 const a=await rpc.getAccountInfo(vault)
 details('Vault account',[String(vault),...(a?['Owner '+a.owner,'Data '+a.data.length+' bytes','Executable '+a.executable,'Including rent '+maskRent(a.lamports,9)+' SOL']:['Not activated'])],'address/'+vault)
})
const readActivity=historyReader(rpc)
let generation=0,activity=[],loading=false
for(const name of filters)$('filter').add(new Option(name,name))
function visibleRows(){return select(activity,$('filter').value,$('search').value)}
function displayHistory(){
 const parent=$('history'),list=visibleRows()
 parent.textContent=list.length?'':'No matching activity.'
 let day
 for(const item of list){
   const d=item.blockTime?new Date(item.blockTime*1000):null
   const date=d?.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})||'Unknown date'
   if(day!==date){parent.append(el('h3',date));day=date}
   const state=item.err?'Failed':item.confirmationStatus||'Observed'
   const title=book.hidden?item.kind:item.label
   const b=row(title,(d?.toLocaleTimeString()||'-')+' · '+short(item.signature),state,()=>{
     details('Transaction details',[date,...describeActivity(item)])
     for(const part of item.parts)link(content,(part.stage?'Step '+part.stage:'Transaction')+' · '+short(part.signature),'tx/'+part.signature)
   })
   if(item.err)b.classList.add('bad')
   b.dataset.direction=item.kind
   parent.append(b)
 }
}
async function historyList(){
 const id=++generation,key=$('scope').selectedIndex&&payer?payer.publicKey:vault
 const valid=()=>id===generation&&!expired
 activity=[];loading=true
 $('history').textContent='Loading activity…'
 $('coverage').textContent=''
 try{
   const data=await readActivity(key,key===vault?assets:[],valid,(n,total)=>$('coverage').textContent='Checking '+n+' / '+total)
   if(!valid())return
   activity=data.rows
   $('coverage').textContent=data.partial?'Some records unavailable. Refresh to retry.':'Latest 30 transactions · Local time'
   displayHistory()
 }catch(e){if(valid())$('history').textContent=e.message}
 finally{if(valid())loading=false}
}
$('scope').onchange=()=>historyList()
$('filter').onchange=$('search').oninput=()=>{if(!loading)displayHistory()}
$('exportCsv').onclick=()=>{
 if(loading||!visibleRows().length)return status('No transactions ready to export')
 if(book.hidden&&!confirm('CSV includes exact amounts and public addresses. Export?'))return
 const a=el('a','')
 a.href=URL.createObjectURL(new Blob([csv(visibleRows())],{type:'text/csv;charset=utf-8'}))
 a.download='qorveil-'+short(vault).replace(':','-')+'-'+Date.now()+'.csv'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
setInterval(async()=>{
 if(document.hidden||busy||loading||expired||!vault||$('dashboard').hidden||$('overview').hidden||$('modal').open)return
 const before=assets,who=vault
 try{
   const next=await core.refresh()
   if(busy||expired||who!==vault||before!==assets)return
   const received=notices(before,next)
   if(received.length)$('updates').textContent=book.hidden?'Balance increased':received.join(' · ')
   const changed=before.length!==next.length||next.some((a,i)=>a.balance!==before[i]?.balance||String(a.source)!==String(before[i]?.source))
   if(changed||core.active!==active)await run(refresh)
   else {
     if(payer){
       const fee=await rpc.getBalance(payer.publicKey)
       if(busy||expired||who!==vault)return
       const text=compact(fee,9)+' Devnet SOL'
       if(text!==feeText){feeText=text;$('feeBalance').textContent=mask(text);$('updates').textContent='Fee balance updated'}
     }
     if(!busy&&!loading&&who===vault&&!expired)historyList()
   }
 }catch{ $('updates').textContent='Auto-refresh paused. Retrying in 45 seconds.' }
},45000)
bind('fund',async()=>{
 const sig=await fundVault(core,rpc,{guard,read:()=>$('deposit').value,confirm:review,view:t=>status(t+'…')},{Transaction,SystemProgram,genesis})
 if(!sig)return status('Deposit cancelled')
 $('deposit').value=''
 await refresh().catch(()=>{})
 status('Deposit confirmed');link(document.querySelector('output'),'View transaction','tx/'+sig)
})
bind('air',async()=>{
 if(await rpc.getGenesisHash()!==genesis)throw Error('Wrong network')
 if(!confirm('Request 1 Devnet SOL for '+payer.publicKey+'?'))return
 guard()
 const sig=await rpc.requestAirdrop(payer.publicKey,1e9)
 status('Request submitted');link(document.querySelector('output'),'Explorer','tx/'+sig)
})
$('settings').onclick=async()=>{
 $('prefs').showModal();$('url').value=custom||''
 $('network').textContent='Checking Devnet…';$('version').textContent='Checking releases…'
 fetch('https://api.github.com/repos/GGouris/qorveil/releases/latest',{signal:AbortSignal.timeout(8000)}).then(r=>r.json()).then(r=>{
 if(!r.tag_name)throw Error()
 $('version').textContent=r.tag_name==='v0.3.0-dev.4'?'Up to date':'Latest release '+r.tag_name+' · Check downloads'
 }).catch(()=>$('version').textContent='Update check unavailable')
 try{
 const program=new PublicKey('6xefukNPU1fXJyeei6FdSaJymmkr7V3vBRNg1BYb3k8Z')
 const [hash,info,a]=await Promise.all([rpc.getGenesisHash(),rpc.getEpochInfo(),rpc.getAccountInfo(program)])
 if(hash!==genesis)throw Error()
 $('network').textContent='Epoch '+info.epoch+' · Slot '+info.absoluteSlot+' · Program '+(a?.executable?'executable':'unavailable')
 link($('network'),'Program ↗','address/'+program)
 }catch{$('network').textContent='Unable to verify Devnet. Check your connection.'}
}
$('apply').onclick=async()=>{
 $('apply').disabled=true
 try{
 const url=$('url').value.trim()
 if(url){
 const u=new URL(url)
 if(u.protocol!=='https:'||u.username||u.password||u.hash||await connect(url).getGenesisHash()!==genesis)throw Error()
 sessionStorage.setItem('qv.rpc',url)
 }else sessionStorage.removeItem('qv.rpc')
 lock()
 }catch{$('network').textContent='Use an HTTPS Solana Devnet endpoint that allows browser requests.'}
 finally{$('apply').disabled=false}
}
for(const [id,hint] of Object.entries({lock:'End this session and switch wallets',settings:'Network, RPC settings and updates',inspect:'View ownership, rent and Explorer',watch:'View a public vault without a password',fund:'Check amount and fee before signing',refresh:'Reload balances and recent transactions',cancel:'Close a pending withdrawal session',receive:'Show vault address and QR code',feeQR:'Show the address for network fees'}))$(id).title=hint

// A full reload discards the signer. Only public data can be restored.
$('resumeUnlock').onclick=()=>{
  if(!restored || busy)return
  guard()
  forgetView()
  clearTimeout(timer)
  restored=false
  generation++;activity=[];loading=false;$('updates').textContent=''
  core.lock()
  $('assets').replaceChildren()
  $('history').replaceChildren()
  $('total').textContent='— SOL'
  $('address').textContent=''
  $('address').title=''
  assets=[]
  vault=undefined
  active=false
  $('dashboard').hidden=true
  $('gate').hidden=false
  $('lock').hidden=true
  $('gate').before($('notice'))
  $('saved').value=current
  choose()
  status('')
  $('password').focus()
}
function resumeView(){
  try{
    const data=JSON.parse(sessionStorage.getItem(viewKey))
    forgetView()
    if(!data || performance.getEntriesByType('navigation')[0]?.type!=='reload')return
    const elapsed=Date.now()-data.last
    if(!Number.isSafeInteger(data.last)||elapsed<0||elapsed>=idleMs)return
    if(!saved.includes(data.key)||!localStorage.getItem(data.key))return
    const key=new PublicKey(data.address)
    if(data.key!==storage && data.key!=='qv.wallet:'+key)return
    core.watch(String(key))
    vault=core.vault
    current=data.key
    restored=true
    last=data.last
    timer=setTimeout(lock,idleMs-elapsed)
    rememberView()
    run(show)
  }catch{forgetView()}
}
resumeView()
