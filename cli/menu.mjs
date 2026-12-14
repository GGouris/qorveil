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
export function frame({title, items, index, version, status, info=[], offset=0, onLimit, hint}, columns, rows) {
  const width = Math.min(info.length ? 140 : 66, Math.max(1, columns-3));
  const left = ' '.repeat(Math.max(0,Math.floor((columns-width)/2)));
  const lines = [];
  const add = (text='', style=muted) => lines.push(left+style(text.slice(0,width)));
  const wide = width>=50;
  const large = wide && rows>=items.length+14 && !info.length;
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
  if (large && rows>=items.length+15) add();
  const room = Math.max(1,rows-lines.length-4);
  if (info.length) {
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
  let revision=0;
  const items=()=>screen==='home'?modes:screen==='update'?[['Continue with installed version'],[update.asset?'Install side by side':'Show release URL']]:actions.map(([name])=>[name]);
  function draw() {
    let title=screen==='home'?'Welcome to Qorveil':screen==='update'?'Update available · v'+update.latest:'Terminal CLI  /  Wallets & demo';
    if (info.length) title='CLI  /  '+actions[index][0];
    stdout.write(frame({title,items:items(),index,version,status,info,offset,onLimit:value=>{offset=value}},stdout.columns||80,stdout.rows||24));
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
    else if (screen==='update') {screen='home'; index=2;}
    else if (screen==='cli') { screen='home'; index=1; }
    else return finish('exit');
    draw();
  }
  async function press(_,key) {
    if (!key) return;
    if (key.ctrl && key.name==='c') return finish('exit');
    if (['left','escape'].includes(key.name)) return back();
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
        try { result=await run(cmd); } catch(error) { result=error.message; }
        if (revision!==id) return;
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
