import {formatAmount as fmt} from './amounts.mjs';
const program='6xefukNPU1fXJyeei6FdSaJymmkr7V3vBRNg1BYb3k8Z';
const system='11111111111111111111111111111111';
export const filters=['All','Incoming','Outgoing','Failed','Incomplete'];
const amount=(n,d)=>fmt(n,d).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
export function decode(row,tx,address){
  const m=tx?.transaction.message, meta=tx?.meta;
  if(!m||!meta)return {...row,kind:'Unavailable'};
  const keys=[...m.staticAccountKeys,...(meta.loadedAddresses?.writable||[]),...(meta.loadedAddresses?.readonly||[])].map(String);
  const out={...row,fee:meta.fee,kind:'Activity',err:meta.err||row.err};
  const instructions=m.compiledInstructions;
  const ix=instructions.find(i=>keys[i.programIdIndex]===program);
  if(ix){
    const [session,payer,source,target]=ix.accountKeyIndexes.map(i=>keys[i]);
    const [op,step]=ix.data;
    if(op===3)return {...out,session,stage:4,kind:'Closed'};
    if(op===1||op===2){
      out.session=session;
      out.stage=op===1?1:step===14?2:step===18?3:0;
      out.kind='Withdrawal';
      out.from=source;out.to=target;
      if(out.stage!==3||out.err)return out;
      if(ix.accountKeyIndexes.length===4){
        const index=ix.accountKeyIndexes[3];
        const n=meta.postBalances[index]-meta.preBalances[index];
        if(Number.isSafeInteger(n)&&n>0){out.amount=amount(n,9);out.asset='SOL'}
      }
    }
  }
  if(out.err)return out;
  const changes=(meta.postTokenBalances||[]).map(b=>{
    const prev=meta.preTokenBalances?.find(p=>p.accountIndex===b.accountIndex&&p.mint===b.mint);
    return {...b,diff:BigInt(b.uiTokenAmount.amount)-BigInt(prev?.uiTokenAmount.amount||0)};
  });
  const own=changes.find(c=>c.owner===(out.session?out.from:address)&&c.diff!==0n);
  const other=own&&changes.find(c=>c.mint===own.mint&&c.diff===-own.diff);
  if(other){
    const [from,to]=own.diff<0n?[own,other]:[other,own];
    Object.assign(out,{from:from.owner,to:to.owner,mint:own.mint,
      amount:amount(to.diff,own.uiTokenAmount.decimals),
      asset:own.programId?.startsWith('Tokenz')?'Token-2022':'SPL'});
  }else if(!ix){
    const transfers=instructions.filter(i=>keys[i.programIdIndex]===system&&i.data[0]===2&&i.data.length===12&&i.accountKeyIndexes.slice(0,2).some(k=>keys[k]===address));
    if(transfers.length===1){
      const i=transfers[0];
      [out.from,out.to]=i.accountKeyIndexes.map(k=>keys[k]);
      out.amount=amount(new DataView(i.data.buffer,i.data.byteOffset).getBigUint64(4,true),9);
      out.asset='SOL';
    }
  }
  if(out.amount)out.kind=out.from===address?'Outgoing':out.to===address?'Incoming':'Withdrawal';
  return out;
}
export function group(rows){
  const groups=new Map();
  for(const r of rows){
    const k=r.session||r.signature;
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(r);
  }
  return Array.from(groups.values(),parts=>{
    const head=parts[0],done=parts.find(r=>!r.err&&r.stage===3);
    const steps=new Set(parts.filter(r=>!r.err&&r.stage<=3).map(r=>r.stage));
    const incomplete=!!head.session&&!done&&head.stage!==4;
    const failed=!!head.err&&!done;
    const tx={...(done||head),parts,steps:steps.size,
      fee:parts.every(p=>Number.isSafeInteger(p.fee))?parts.reduce((s,p)=>s+p.fee,0):null,
      kind:failed?'Failed':incomplete?'Incomplete':(done||head).kind};
    tx.label=[tx.kind,tx.amount,tx.asset,tx.session?tx.steps+'/3':''].filter(Boolean).join(' ');
    return tx;
  });
}
export function select(rows,filter,query=''){
  return rows.filter(r=>(filter==='All'||r.kind===filter)&&
    [r.label,r.from,r.to,r.mint,r.session,...r.parts.map(p=>p.signature)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
}
export const feeText=r=>r.fee==null?'Unavailable':amount(r.fee,9)+' SOL';
export function details(r){
  return [r.label,r.from&&'From '+r.from,r.to&&'To '+r.to,r.mint&&'Mint '+r.mint,
    'Network fees (shown transactions) '+feeText(r),
    r.session&&r.steps<3&&'Partial history. Check pending status before retrying.',
    ...r.parts.map(p=>[p.stage===4?'Close':p.stage?'Step '+p.stage:'Transaction',p.err?'Failed':p.confirmationStatus,'Slot '+p.slot,feeText(p)].join(' · '))].filter(Boolean);
}
export function csv(rows){
  const cells=rows.map(r=>[r.blockTime?new Date(r.blockTime*1000).toISOString():'',r.kind,r.amount,r.asset,r.mint,r.from,r.to,r.fee,r.session,r.parts.map(p=>p.signature).join(' '),r.parts.map(p=>p.err?'failed':p.confirmationStatus).join(' ')]);
  return [['UTC','Type','Amount','Asset','Mint','From','To','Visible fees (lamports)','Session','Signatures','Statuses'],...cells]
    .map(line=>line.map(x=>'"'+String(x??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');
}

export function historyReader(rpc){
  const cache=new Map();
  return async function load(key,assets=[],valid=()=>true,progress=()=>{}){
    const signatures=await rpc.getSignaturesForAddress(key,{limit:30});
    let partial=false;
    for(const a of assets.filter(a=>a.source)){
      if(!valid())return;
      try{signatures.push(...await rpc.getSignaturesForAddress(a.source,{limit:30}))}
      catch{partial=true}
    }
    const list=[...new Map(signatures.map(r=>[r.signature,r])).values()].sort((a,b)=>b.slot-a.slot).slice(0,30);
    const decoded=[];
    let cursor=0;
    async function worker(){
      while(cursor<list.length&&valid()){
        const i=cursor++,row=list[i],id=key+'|'+row.signature;
        let value=cache.get(id);
        if(!value){
          try{
            const tx=await rpc.getTransaction(row.signature,{maxSupportedTransactionVersion:1});
            value=decode(row,tx,String(key));
            if(value.kind!=='Unavailable'){
              if(cache.size>=180)cache.delete(cache.keys().next().value);
              cache.set(id,value);
            }
          }catch{value={...row,kind:'Unavailable'}}
        }
        if(value.kind==='Unavailable')partial=true;
        decoded[i]={...value,confirmationStatus:row.confirmationStatus};
        if(valid())progress(decoded.filter(Boolean).length,list.length);
      }
    }
    await Promise.all([worker(),worker()]);
    if(valid())return {rows:group(decoded),partial};
  }
}
export function notices(before,assets){
  const map=new Map(before.map(a=>[String(a.source||'SOL'),a.balance]));
  return assets.flatMap(a=>{
    const diff=a.balance-(map.get(String(a.source||'SOL'))||0n);
    return diff>0n?['Received '+amount(diff,a.decimals)+' '+a.label]:[];
  });
}
