import {formatAmount} from './amounts.mjs';
export const icons = ['◆','●','▲','✦','⬟','◈'];
export function maxAmount(asset) {
  if (!asset || asset.balance <= 0n) throw Error('No available balance');
  return formatAmount(asset.balance, asset.decimals);
}
function label(input) {
  const name = input.trim();
  if (!/^[\p{L}\p{M}\p{N} ._'-]{1,24}$/u.test(name)) throw Error('Use 1–24 letters, numbers or simple punctuation');
  return name;
}
export function people(load, save, PublicKey) {
  function address(raw) {
    const key = raw.trim();
    try { if (String(new PublicKey(key)) === key) return key; } catch {}
    throw Error('Invalid Solana address');
  }
  function data() {
    const d = JSON.parse(load() || '{"profiles":{},"contacts":[],"hidden":false}');
    if (!d?.profiles || !Array.isArray(d.contacts)) throw Error('Invalid local wallet preferences');
    return d;
  }
  function update(fn) {
    const d = data();
    fn(d);
    save(JSON.stringify(d));
  }
  return {
    get hidden() { return data().hidden === true; },
    toggle() { update(d => d.hidden = !d.hidden); },
    profile(id) {
      const p = data().profiles[id];
      return {name:p?.name ? label(p.name) : '', icon:icons.includes(p?.icon) ? p.icon : icons[0]};
    },
    rename(id, name, icon) {
      if (!icons.includes(icon)) throw Error('Choose an avatar');
      update(d => d.profiles[id] = {name:label(name),icon});
    },
    forget(id) { update(d => delete d.profiles[id]); },
    list() {
      return data().contacts.map(c => ({name:label(c.name),address:address(c.address),star:!!c.star}))
        .sort((a,b) => b.star-a.star || a.name.localeCompare(b.name));
    },
    add(name, raw) {
      const key = address(raw);
      update(d => {
        if (d.contacts.some(c => c.address === key)) throw Error('Address already saved');
        d.contacts.push({name:label(name),address:key,star:false});
      });
    },
    favorite(key) { update(d => { const c=d.contacts.find(c=>c.address===key); if(c)c.star=!c.star; }); },
    remove(key) { update(d => d.contacts=d.contacts.filter(c=>c.address!==key)); }
  };
}
