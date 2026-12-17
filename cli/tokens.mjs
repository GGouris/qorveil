import { formatAmount } from '../wallet/amounts.mjs';
const metadataProgram = 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s';
const safe = text => typeof text==='string' ? text.replace(/[^a-zA-Z0-9 ._+-]/g,'').trim().slice(0,40) : '';
const short = key => key.slice(0,6)+'…'+key.slice(-5);

export function metadata(account, mint) {
  if (!account || String(account.owner)!==metadataProgram) return;
  const data=account.data;
  if (!Buffer.isBuffer(data) || data[0]!==4 || !data.subarray(33,65).equals(mint.toBuffer())) return;
  let at=65;
  function field(max) {
    if (at+4>data.length) return '';
    const size=data.readUInt32LE(at);
    at+=4;
    if (size>max || at+size>data.length) { at=data.length; return ''; }
    const value=data.toString('utf8',at,at+size);
    at+=size;
    return value;
  }
  return {name:field(32),symbol:field(10)};
}

export function describe(asset, meta) {
  const mint=String(asset.mint), source=String(asset.source);
  const standard=asset.label.startsWith('SPL ') ? 'SPL Token' : 'Token-2022';
  const name=safe(meta?.name), symbol=safe(meta?.symbol);
  const value=formatAmount(asset.balance,asset.decimals);
  const amount=asset.decimals ? value.replace(/0+$/,'').replace(/\.$/,'') : value;
  const title=name && symbol ? name+' ('+symbol+')' : name || symbol || 'No metadata';
  return {
    label:amount+'  '+standard+'  '+short(mint)+(name||symbol?'  '+title:''),
    details:['Name     '+(name||'Unavailable'), 'Symbol   '+(symbol||'Unavailable'),
      'Balance  '+amount, 'Standard '+standard, 'Decimals '+asset.decimals,
      '', 'Mint', mint,'Token account',source,'Unverified token. Check the full mint before sending.','','Solana Explorer',
      'https://explorer.solana.com/address/'+mint+'?cluster=devnet']
  };
}

export async function tokenCards(assets,rpc,PublicKey) {
  const tokens=assets.filter(a=>a.mint);
  const program=new PublicKey(metadataProgram);
  const cards=[];
  for(let start=0;start<tokens.length;start+=50) {
    const batch=tokens.slice(start,start+50);
    const keys=batch.flatMap(({mint})=>[mint,PublicKey.findProgramAddressSync(
      [Buffer.from('metadata'),program.toBuffer(),mint.toBuffer()],program)[0]]);
    // Optional metadata must never prevent inspection of the actual balances.
    const result=await rpc.getMultipleParsedAccounts(keys).catch(()=>null);
    batch.forEach((asset,i)=>{
      const account=result?.value?.[2*i];
      const extensions=account?.data?.parsed?.info?.extensions;
      const embedded=Array.isArray(extensions) && extensions.find(x=>x?.extension==='tokenMetadata')?.state;
      const meta=embedded && embedded.mint===String(asset.mint) && String(account.owner)===String(asset.token)
        ? embedded : metadata(result?.value?.[2*i+1],asset.mint);
      const card = describe(asset,meta);
      const info = account?.data?.parsed?.info;
      const flags = [];
      if (info?.mintAuthority) flags.push('Mint authority enabled');
      if (info?.freezeAuthority) flags.push('Freeze authority enabled');
      if (!info) flags.push('Authority data unavailable');
      if (flags.length) card.details[10] += ' ' + flags.join('. ') + '.';
      cards.push(card);
    });
  }
  return cards;
}
