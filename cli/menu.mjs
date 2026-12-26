import {emitKeypressEvents} from 'node:readline';
const {stdin, stdout} = process;
const paint = (color, text) => process.env.NO_COLOR ? text : '\x1b['+color+'m'+text+'\x1b[0m';
const aqua = text => paint('1;38;2;88;228;231', text);
const muted = text => paint('38;2;155;174;197', text);
const white = text => paint('1;38;2;239;246;255', text);
const logo = [
  ' ████   ████  █████  ██   ██ ██████ ██ ██',
  '██  ██ ██  ██ ██  ██ ██   ██ ██     ██ ██',
  '██  ██ ██  ██ █████  ██   ██ █████  ██ ██',
  '██ ▄██ ██  ██ ██  ██  ██ ██  ██     ██ ██',
  ' ████   ████  ██  ██   ███   ██████ ██ ██████',
  '    ▀▀',
];
export function wrapLine(line, width) {
  const rows = [];
  while (line.length > width) {
    const space = line.lastIndexOf(' ', width);
    const end = space > 0 ? space : width;
    rows.push(line.slice(0, end));
    line = line.slice(end + (space > 0 ? 1 : 0));
  }
  return [...rows, line];
}
export function eventTime(tx) {
  const date = new Date(tx.blockTime * 1000);
  if (!Number.isFinite(tx.blockTime) || !Number.isFinite(+date)) return ['Unknown date', '--:--:--'];
  const pad = n => String(n).padStart(2,'0');
  return [date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate()),
    [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(':')];
}
export function eventStatus(tx) {
  if (tx.err) return 'Failed';
  const status = tx.confirmationStatus;
  return ['finalized','confirmed','processed'].includes(status) ? status[0].toUpperCase()+status.slice(1) : 'Observed';
}
export function timelineRows(events, index, width, room) {
  // Keep RPC order for events in the same second. Repeat the date when scrolling.
  const rows = [];
  let day;
  for (const [i,tx] of events.entries()) {
    const [date,time] = eventTime(tx);
    if (date !== day) rows.push({date});
    day = date;
    const sig = String(tx.signature).replace(/[^a-zA-Z0-9]/g,'');
    const slot = width >= 66 && Number.isSafeInteger(tx.slot) ? '   slot '+tx.slot : '';
    const label = tx.label ? time+'  '+tx.label+'  '+eventStatus(tx) : time+'  '+eventStatus(tx).padEnd(9)+'  '+sig.slice(0,7)+'…'+sig.slice(-6)+slot;
    rows.push({i, date, label, failed:!!tx.err});
  }
  const pos = rows.findIndex(r=>r.i===index);
  if (pos<0) return [];
  if (room<2) return [rows[pos]];
  let start = Math.max(0,pos-room+1);
  if (rows[start].label) start++;
  const visible = rows.slice(start,start+room);
  if (visible[0].label) visible.unshift({date:visible[0].date});
  visible.length = Math.min(room,visible.length);
  if (!visible.at(-1).label) visible.pop();
  return visible;
}
const helpText = new Map(Object.entries({
  'Web wallet': 'Start a local server and use the wallet in your browser.',
  'Terminal CLI': 'Manage local wallets or explore the read-only demo vault.',
  Updates: 'Check GitHub for a newer version of Qorveil.',
  Exit: 'Close Qorveil and return to the terminal.',
  'Continue with installed version': 'Keep using this copy without installing the update.',
  'Install side by side': 'Download and verify the release in a separate folder.',
  'Show release URL': 'Show the link to Qorveil releases on GitHub.',
  'My wallets': 'Create, unlock or restore a local wallet on Solana Devnet.',
  'Demo balance': 'Check the SOL balance of the public demo vault, including rent.',
  'Demo tokens': 'See the tokens held by the demo vault and their balances.',
  'Demo history': 'Browse recent demo transactions by date and inspect each one.',
  'Demo account': 'Check which program owns the demo vault and how much data it stores.',
  'Demo explorer': 'Get a Solana Explorer link to view the demo vault, its balance and transactions on Devnet.',
  'Demo address': 'Show the public Solana address of the demo vault.',
  Network: 'Check the current Devnet epoch and latest confirmed slot.',
  'Program status': 'Check whether the Qorveil program is deployed and executable on Devnet.',
  'Back to modes': 'Return to the main menu to switch interfaces or check for updates.',
  'Unlock wallet': 'Select a saved wallet and enter its password to unlock it.',
  'Create wallet': 'Create a new Devnet wallet with a password of at least 12 characters.',
  'Import backup': 'Restore a wallet from an encrypted Qorveil JSON file and its password.',
  'RPC settings': 'Choose the server your local wallets use to connect to Solana Devnet.',
  Back: 'Return to the previous menu.',
  'Official Solana Devnet': 'Use the public Solana Devnet server. Rate limits may apply.',
  'Custom HTTPS endpoint': 'Use a trusted Devnet server. Its URL is saved in plain text, so omit secrets.',
  'Wallet settings':'Set a name and avatar, hide balances or remove a backed-up wallet.',
  'Address book':'Save recipients locally and pin favorites.',
  'Switch wallet':'Lock this vault and select a saved wallet.',
  MAX:'Use the full available balance after rent. Review the exact amount before signing.',
  Overview: 'Check vault activation, asset balances and SOL available for fees.',
  'Fund vault': 'Move test SOL from your fee account to your active vault. Leave SOL for future fees.',
  Tokens: 'See token balances and inspect each mint and token account.',
  Receive: 'Show a deposit address or QR code for the vault or fee account.',
  Send: 'Choose an asset, recipient and amount, then review the transfer.',
  'Resume withdrawal': 'Continue an interrupted withdrawal from its last saved step.',
  History: 'Browse recent vault or fee account transactions and inspect their details.',
  Faucet: 'Get free test SOL on Devnet for activation, fees or transfers.',
  'Activate vault': 'Set up the vault on Devnet before receiving deposits. The fee account needs test SOL.',
  'Security Center': 'Verify a backup, change auto-lock and inspect transfer checks.',
  'Verify backup': 'Decrypt a file locally and match both addresses without importing it.',
  'Auto-lock': 'Set the idle time before this CLI wallet locks.',
  'Transfer checks': 'Review mandatory checks before sending.',
  'Export backup': 'Save an encrypted wallet file in the current folder. Keep the password separately.',
  'Close pending session': 'Review a request to close an unfinished withdrawal session.',
  'Lock / switch wallet': 'Lock this wallet and return to the wallet selection menu.',
  'Vault · SOL and tokens': 'Show the vault address for SOL and token deposits. Activate it first.',
  'Fee account · SOL for network fees': 'Show the address that holds SOL to pay network fees.',
  'Fee account · for activation': 'Get test SOL to activate the vault and pay transaction fees.',
  'Vault · after activation': 'Get test SOL for an active vault to try sending funds.',
  Vault: 'View transactions involving the vault that holds your assets.',
  'Fee account': 'View transactions for the account that pays network fees.',
  Cancel: 'Go back without approving this operation.',
  Confirm: 'Approve the Devnet operation you just reviewed.',
}));
export function menuHelp(title, label) {
  if (title==='Tokens' || title==='Demo tokens') return 'View the full mint, token account, decimals and Solana Explorer link.';
  if (title==='Select vault') return 'Unlock this saved vault with its password.';
  if (title==='Select asset') return 'Use this asset for the transfer. You will enter the recipient and amount next.';
  return helpText.get(label);
}
export function frame({title, items, index, version, status, info=[], offset=0, onLimit, hint, timeline}, columns, rows) {
  const width = Math.min(timeline ? 84 : info.length ? 140 : 66, Math.max(1, columns-3));
  const left = ' '.repeat(Math.max(0,Math.floor((columns-width)/2)));
  const lines = [];
  const add = (text='', style=muted) => lines.push(left+style(text.slice(0,width)));
  const wide = width>=50;
  // Reserve the same space for every choice so navigation never moves the menu.
  const descriptions = timeline || info.length || width<18 ? [] :
    items.map(([label])=>wrapLine(menuHelp(title,label)||'',width-5));
  const help = descriptions[index] || [];
  const helpHeight = Math.min(Math.max(0,...descriptions.map(lines=>lines.length)),Math.max(0,rows-7));
  const panel = helpHeight ? helpHeight+1 : 0;
  const large = !timeline && wide && rows>=items.length+14+panel && !info.length;
  if (large) {
    logo.forEach((line,i)=>add('  '+line, t=>paint('38;2;'+(86+i*6)+';'+(236-i*13)+';246',t)));
  } else if (rows>=12) add('  Q O R V E I L',aqua);
  if (rows>=10) {
    add('  Solana Devnet   /   v'+version,white);
    if (rows>=11) {
      const style = status.startsWith('Up to date') ? text=>paint('92',text)
        : status.startsWith('Update available') ? text=>paint('93',text) : muted;
      add('  '+status,style);
    }
  }
  if (rows>=13) add('─'.repeat(width));
  add('  '+title, aqua);
  if (large && rows>=items.length+15+panel) add();
  const room = Math.max(1,rows-lines.length-4-panel);
  if (timeline) {
    const {events, cursor} = timeline;
    hint = wide ? '  ↑ ↓  Select    →  Details    ←  Back' : ' ↑↓ Move  → View  ← Back';
    for (const row of timelineRows(events,cursor,width,room)) {
      if (!row.label) { add('  ┬  '+row.date+'   ·   local time',aqua); continue; }
      const active = row.i===cursor;
      const prefix = active ? '  ❯  ' : row.i===events.length-1 ? '  └  ' : '  │  ';
      add((prefix+row.label).padEnd(width),active ? t=>paint('1;48;2;74;216;225;38;2;5;24;35',t) : row.failed ? t=>paint('91',t) : white);
    }
  } else if (info.length) {
    const wrapped = info.flatMap(line => wrapLine(line, Math.max(1,width-2)));
    const first = Math.min(offset, Math.max(0,wrapped.length-room)); onLimit?.(first);
    wrapped.slice(first,first+room).forEach(line=>add('  '+line,white));
  } else {
    const start = Math.max(0,index-room+1);
    items.slice(start,start+room).forEach(([label,desc],n)=>{
      const selected = n+start===index;
      const row = (selected?'  ❯  ':'     ')+label+(desc && wide?' '.repeat(Math.max(2,19-label.length))+desc:'');
      add(row.padEnd(width),selected?t=>paint('1;48;2;74;216;225;38;2;5;24;35',t):white);
    });
  }
  if (panel) {
    add('─'.repeat(width));
    for (let i=0;i<helpHeight;i++) {
      let line=help[i] || '';
      if (i===helpHeight-1 && help.length>helpHeight) line=line.slice(0,width-6)+'…';
      add(line ? (i?'     ':'  i  ')+line : '',aqua);
    }
  }
  if (rows>lines.length+2) add('─'.repeat(width));
  add(hint || (info.length?'  ↑ ↓  Scroll     ←  Back':wide?'  ↑ ↓  Navigate      →  Open      ←  Back':' ↑↓ Move   → Open   ← Back'));
  const top = Math.max(0,Math.floor((rows-lines.length)/2));
  return '\x1b[H'+ '\x1b[K\r\n'.repeat(top)+lines.slice(0,rows).map(line=>line+'\x1b[K').join('\r\n')+'\x1b[J';
}
export async function menu(version,actions,run,check,mode) {
  const modes = [['Web wallet','Open in browser'],['Terminal CLI','Manage local wallets'],['Updates','Check GitHub Releases'],['Exit']];
  let status='Checking for updates…';
  let screen=mode==='cli'?'cli':'home';
  let index=0, offset=0, info=[], update, pending=false, checking=false;
  let revision=0, history=null;
  let cards=null, tokenIndex=0;
  const items=()=>screen==='home'?modes:screen==='update'?[['Continue with installed version'],[update.asset?'Install side by side':'Show release URL']]:actions.map(([name])=>[name]);
  function draw() {
    if (cards && !info.length) {
      stdout.write(frame({title:'Demo tokens', items:cards.map(c=>[c.label]), index:tokenIndex,version,status}, stdout.columns||80,stdout.rows||24));
      return;
    }
    let title=screen==='home'?'Welcome to Qorveil':screen==='update'?'Update available · v'+update.latest:'Terminal CLI  /  Wallets & demo';
    if (info.length) title='CLI  /  '+actions[index][0];
    const timeline=info.length ? null : history;
    if (timeline) title='Demo history  /  '+(timeline.cursor+1)+' of '+timeline.events.length;
    stdout.write(frame({title,items:items(),index,version,status,info,offset,timeline,onLimit:value=>{offset=value}},stdout.columns||80,stdout.rows||24));
  }
  const raw=stdin.isRaw;
  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  stdin.resume();
  stdout.write('\x1b[?1049h\x1b[?25l\x1b[2J');
  let finish;
  const done=new Promise(resolve=>{finish=resolve});
  function back() {
    revision++;
    if (info.length) { info=[]; offset=0; }
    else if (history) history=null;
    else if (cards) cards=null;
    else if (screen==='update') {screen='home'; index=2;}
    else if (screen==='cli') { screen='home'; index=1; }
    else return finish('exit');
    draw();
  }
  async function press(_,key) {
    if (!key) return;
    if (key.ctrl && key.name==='c') return finish('exit');
    if (['left','escape'].includes(key.name)) return back();
    if (cards && !info.length) {
      if (key.name==='up') tokenIndex=(tokenIndex+cards.length-1)%cards.length;
      if (key.name==='down') tokenIndex=(tokenIndex+1)%cards.length;
      if (['right','return'].includes(key.name)) info=cards[tokenIndex].details;
      return draw();
    }
    if (history && !info.length) {
      const {events,cursor,address}=history;
      if (key.name==='up') history.cursor=Math.max(0,cursor-1);
      if (key.name==='down') history.cursor=Math.min(events.length-1,cursor+1);
      if (['right','return'].includes(key.name)) {
        const tx=events[cursor];
        info=[eventTime(tx).join('  ')+'  local',eventStatus(tx),'Slot  '+Number(tx.slot),'Account  '+address,
          'https://explorer.solana.com/tx/'+encodeURIComponent(tx.signature)+'?cluster=devnet'];
      }
      return draw();
    }
    const count=items().length;
    if (['up','down'].includes(key.name)) {
      const step=key.name==='up'?-1:1;
      if (info.length) offset=Math.max(0,offset+step);
      else index=(index+step+count)%count;
    } else if (['right','return'].includes(key.name) && !info.length) {
      if (screen==='update') {
        if (index) return finish(update.asset ? update : 'update');
        screen=mode==='cli'?'cli':'home'; index=0;
      } else if (screen==='home') {
        if (index===3) return finish('exit');
        if (index===2) return refresh(true);
        if (!index) return finish('web');
        screen='cli'; index=0;
      } else {
        const cmd=actions[index][1];
        if (!cmd) return back();
        if (cmd==='wallets') return finish('wallets');
        const id=++revision;
        info=['Loading…']; draw();
        let result;
        try { result=await run(cmd,undefined,true); } catch(error) { result=error.message; }
        if (revision!==id) return;
        if (result?.cards?.length) {
          cards=result.cards;
          tokenIndex=0;
          info=[];
          return draw();
        }
        if (result?.events?.length) {
          history={...result,cursor:0};
          info=[];
          return draw();
        }
        info=result.replace(/[\x00-\x09\x0b-\x1f\x7f]/g,'').split('\n');
      }
    }
    draw();
  }
  async function refresh(manual) {
    if (checking) return;
    checking=true;
    status='Checking GitHub Releases…';
    draw();
    const value=await check();
    checking=false;
    if (pending) return;
    status=value.status;
    if (value.latest && !info.length && (manual || screen==='home' && index===0 || mode==='cli' && screen==='cli' && index===0)) {
      update=value;
      index=0;
      screen='update';
    }
    draw();
  }
  stdin.on('keypress',press);
  stdout.on('resize',draw);
  try {
    draw();
    refresh(false);
    return await done;
  } finally {
    pending=true; revision++;
    stdin.off('keypress',press);
    stdout.off('resize',draw);
    stdin.setRawMode(Boolean(raw)); stdin.pause();
    stdout.write('\x1b[?25h\x1b[?1049l');
  }
}
