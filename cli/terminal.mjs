import { emitKeypressEvents } from 'node:readline';
import { frame } from './menu.mjs';
const { stdin, stdout } = process;
const clean = (value) => String(value).replace(/[\x00-\x1f\x7f-\x9f]/g, '');
export class Cancelled extends Error {}
export function terminal(version, onIdle, timeout = 300000) {
  const raw = stdin.isRaw;
  let timer, listener, expiry, rejectInput;
  let status = 'Local wallets';
  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  stdin.resume();
  stdout.write('\x1b[?1049h\x1b[?25l');
  function touch() {
    clearTimeout(timer);
    expiry = Date.now() + timeout;
    timer = setTimeout(() => {
      onIdle();
      rejectInput?.(new Error('Locked after inactivity'));
    }, timeout);
  }
  function guard() {
    if (Date.now() >= expiry) throw Error('Session expired. Unlock again.');
  }
  function view(title, lines = [], options = [], index = 0, hint) {
    const text = frame(
      {
        title: clean(title),
        version,
        status,
        info: lines.map(clean),
        hint,
        items: options.map((x) => [clean(x)]),
        index,
      },
      stdout.columns || 80,
      stdout.rows || 24,
    );
    stdout.write(text);
  }
  function prompt(draw, handle) {
    guard();
    draw();
    return new Promise((resolve, reject) => {
      rejectInput = reject;
      listener = (str, key) => {
        if (!key) return;
        try {
          guard();
          touch();
          if (key.ctrl && key.name === 'c') {
            process.exitCode = 130;
            throw new Cancelled();
          }
          if (['left', 'escape'].includes(key.name)) throw new Cancelled();
          handle(str, key, resolve);
        } catch (e) {
          reject(e);
        }
      };
      stdin.on('keypress', listener);
      stdout.on('resize', draw);
    }).finally(() => {
      stdin.off('keypress', listener);
      stdout.off('resize', draw);
      rejectInput = null;
    });
  }
  function timeline(title, events, initial = 0) {
    let cursor = initial;
    const draw = () => stdout.write(frame({
      title: title+'  /  '+(cursor+1)+' of '+events.length,
      version, status, items: [], timeline: {events,cursor},
    }, stdout.columns || 80, stdout.rows || 24));
    return prompt(draw, (_,key,resolve) => {
      if (key.name==='return' || key.name==='right') return resolve(cursor);
      if (key.name==='up') cursor=Math.max(0,cursor-1);
      if (key.name==='down') cursor=Math.min(events.length-1,cursor+1);
      draw();
    });
  }
  function choose(title, options, initial = 0) {
    let index = initial;
    const draw = () => view(title, [], options, index);
    return prompt(draw, (_, key, resolve) => {
      if (key.name === 'return' || key.name === 'right') return resolve(index);
      if (['up', 'down'].includes(key.name)) {
        index = (index + options.length + (key.name === 'up' ? -1 : 1)) % options.length;
        draw();
      }
    });
  }
  function read(title, secret = false) {
    let value = '';
    const draw = () =>
      view(
        title,
        [
          (secret ? '•'.repeat(value.length) : value).slice(
            -Math.max(8, Math.min(59, stdout.columns - 9)),
          ) + '_',
        ],
        [],
        0,
        '  Enter  Confirm    Esc  Cancel',
      );
    return prompt(draw, (str, key, resolve) => {
      if (key.name === 'return') return resolve(value);
      if (key.name === 'backspace') value = Array.from(value).slice(0, -1).join('');
      else if (str && !key.ctrl && !key.meta && !str.includes('\x1b') && value.length < 4096)
        value += clean(str);
      draw();
    });
  }
  function page(title, lines, review = false, refresh) {
    let offset = 0;
    const draw = () => {
      const cols = stdout.columns || 80,
        rows = stdout.rows || 24;
      const info = lines.map(clean);
      stdout.write(
        frame(
          {
            title,
            version,
            status,
            items: [],
            index: 0,
            info,
            offset,
            onLimit: (n) => {
              offset = n;
            },
            hint: review ? '  ↑ ↓ Scroll   → Review   ← Cancel' : '  ↑ ↓ Scroll   ← Back   → Close',
          },
          cols,
          rows,
        ),
      );
    };
    let stopped=false,waiting=false;
    const poll=refresh&&setInterval(async()=>{
      if(waiting)return;
      waiting=true;
      try{lines=await refresh()}catch{lines[0]='Refresh failed. Retrying in 45 seconds.'}
      finally{waiting=false}
      if(!stopped)draw();
    },45000);
    return prompt(draw, (_, key, resolve) => {
      if (['right', 'return'].includes(key.name)) return resolve();
      if (key.name === 'down') offset++;
      if (key.name === 'up') offset = Math.max(0, offset - 1);
      draw();
    }).finally(()=>{stopped=true;clearInterval(poll)});
  }
  async function confirm(message) {
    await page('Review · Solana Devnet', message.split('\n'), true);
    return (await choose('Confirm this Devnet operation?', ['Cancel', 'Confirm'])) === 1;
  }
  function showQR(address, rows) {
    function draw() {
      if (stdout.columns < rows[0].length + 2 || stdout.rows < rows.length + 4)
        return view('Receive', [address, 'Enlarge your terminal to show the QR code.']);
      const pad = ' '.repeat(Math.floor((stdout.columns - rows[0].length) / 2));
      stdout.write(
        '\x1b[2J\x1b[H' +
          rows.map((row) => pad + '\x1b[30;107m' + row + '\x1b[0m').join('\r\n') +
          '\r\n' +
          address +
          '\r\n← Back',
      );
    }
    return prompt(draw, (_, key, resolve) => {
      if (['right', 'return'].includes(key.name)) resolve();
    });
  }
  touch();
  return {
    timeline,
    choose,
    read,
    page,
    confirm,
    showQR,
    guard,
    view,
    touch,
    setTimeoutMs(ms) { timeout = ms; touch(); },
    setStatus: (text) => {
      status = clean(text);
    },
    close() {
      clearTimeout(timer);
      stdin.setRawMode(Boolean(raw));
      stdin.pause();
      stdout.write('\x1b[?25h\x1b[?1049l');
    },
  };
}
