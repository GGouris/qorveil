import test from 'node:test';
import assert from 'node:assert/strict';
import core from './core.cjs';
import {checkRecipient, minutes, mintWarnings, simulate} from '../wallet/security.mjs';

test('Timeout accepts only defined intervals',()=>{
  for (const n of [1,3,5,10,15]) assert.equal(minutes(String(n)),n);
  for (const n of [null,0,Infinity,100,'NaN']) assert.equal(minutes(n),5);
});
test('Simulation rejects errors, missing fields and unrelated responses',async()=>{
  for(const answer of [{id:1,error:{code:-1}},{id:1,result:{value:{err:'Failure'}}},{},{id:2,result:{value:{err:null}}}])
    await assert.rejects(simulate({},'AA==',async()=>Response.json(answer)),/Simulation failed/);
  await assert.rejects(simulate({},'AA==',async()=>new Response('',{status:429})),/not sent/);
});
test('Recipient rejects unsafe destinations and supports Qorveil vaults',()=>{
  const pk=n=>new core.PublicKey(new Uint8Array(32).fill(n));
  const opts={system:pk(0),vault:pk(1),program:pk(2),onCurve:false,tokens:[pk(3)]};
  const dest=pk(4);
  for(const key of [opts.system,opts.program,opts.vault])assert.throws(()=>checkRecipient(key,null,opts));
  for(const info of [null,{executable:true},{owner:pk(3)},{owner:pk(9)}])
    assert.throws(()=>checkRecipient(dest,info,opts));
  assert.match(checkRecipient(dest,{owner:pk(2),data:Buffer.alloc(40)},opts),/vault/);
  assert.match(checkRecipient(dest,null,{...opts,onCurve:true}),/New address/);
});
test('Token warnings cover minting, freezing and unsupported extensions',()=>{
  const data=Buffer.alloc(82);
  assert.equal(mintWarnings({data}).length,1);
  data[0]=data[46]=1;
  assert.equal(mintWarnings({data}).length,3);
  assert.throws(()=>mintWarnings({data:Buffer.alloc(90)}));
});
test('Local verification detects wrong passwords, damage and other wallets without replacement',async()=>{
  const create=()=>core.createCore({status:()=>{},rpc:{},localStorage:{}});
  const a=create(),b=create(),pw=crypto.randomUUID();
  const record=await a.open(pw),vault=String(a.vault);
  assert.equal(await a.verifyBackup(record,pw),true);
  await assert.rejects(a.verifyBackup(record,crypto.randomUUID()),/password/);
  const damaged=JSON.parse(record);
  damaged.data=(damaged.data[0]==='0'?'1':'0')+damaged.data.slice(1);
  await assert.rejects(a.verifyBackup(JSON.stringify(damaged),pw),/damaged/);
  await assert.rejects(a.verifyBackup(await b.open(pw),pw),/different wallet/);
  assert.equal(String(a.vault),vault);
  a.lock();b.lock();
});

