import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import core from './core.cjs';
import {fundVault} from './fund.mjs';
import {tokenCards,describe,metadata} from './tokens.mjs';

test('Fee -> Vault uses only the active vault and requires approval',async t=>{
  let sent=0, amount='1', approved=false, fee=5000;
  const wallet=core.createCore({rpc:{},status:()=>{},localStorage:{getItem:()=>null}});
  await wallet.open(randomUUID());
  const session={vault:wallet.vault,payer:wallet.payer,active:false,refresh:async()=>{},confirmTx:async sig=>assert.equal(sig,'ok')};
  const rpc={
    getBalance:async()=>2000000000,getMinimumBalanceForRentExemption:async()=>890880,
    getLatestBlockhash:async()=>({blockhash:String(wallet.vault)}),
    getFeeForMessage:async()=>({value:fee}), getGenesisHash:async()=>core.genesis,
    sendRawTransaction:async bytes=>{
      sent++;
      const tx=core.Transaction.from(bytes);
      assert.ok(tx.verifySignatures());
      assert.equal(tx.instructions.length,1);
      const ix=tx.instructions[0];
      assert.ok(ix.programId.equals(core.SystemProgram.programId));
      assert.ok(ix.keys[0].pubkey.equals(wallet.payer.publicKey));
      assert.ok(ix.keys[1].pubkey.equals(wallet.vault));
      assert.equal(ix.data.readUInt32LE(),2);
      assert.equal(ix.data.readBigUInt64LE(4),1000000000n);
      return 'ok';
    }
  };
  const ui={guard(){},view(){},read:async()=>amount,confirm:async text=>{
    assert.ok(text.includes(String(wallet.vault)));
    assert.match(text,/0\.000005000 SOL/);
    return approved;
  }};
  const run=()=>fundVault(session,rpc,ui);
  await assert.rejects(run(),/Activate/);
  session.active=true;
  assert.equal(await run(),undefined);
  approved=true;
  amount='2';
  await assert.rejects(run(),/Leave/);
  amount='0';
  await assert.rejects(run(),/balance/);
  amount='1';
  fee=null;
  await assert.rejects(run(),/Invalid/);
  fee=5000;
  await assert.rejects(fundVault(session,{...rpc,getGenesisHash:async()=>'other'},ui),/Devnet/);
  assert.equal(sent,0);
  let invalid=true
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    const body=JSON.parse(opts.body)
    assert.equal(body.method,'simulateTransaction')
    const unsigned=core.Transaction.from(Buffer.from(body.params[0],'base64'))
    assert.equal(unsigned.signature,null)
    return Response.json({id:1,result:{value:{err:invalid?'InsufficientFunds':null}}})
  })
  await assert.rejects(run(),/Simulation failed/)
  assert.equal(sent,0)
  invalid=false
  assert.equal(await run(),'ok');
  assert.equal(sent,1);
  wallet.lock();
});
test('Token cards preserve amounts and handle unavailable or untrusted metadata',async()=>{
  const mint=new core.PublicKey('AG7w7yEf2nzU6DW974yczmzNxZyjwdAMR27EyAM3CxF3');
  const asset={label:'SPL ',mint,source:mint,decimals:6,balance:9000000n};
  const [card]=await tokenCards([asset],{getMultipleParsedAccounts:async()=>{throw Error()}},core.PublicKey);
  assert.equal(card.label,'9  SPL Token  AG7w7y…3CxF3');
  assert.ok(card.details.includes(String(mint)));
  const data=Buffer.alloc(96);
  data[0]=4;
  mint.toBuffer().copy(data,33);
  data.writeUInt32LE(4,65);data.write('Test',69);
  data.writeUInt32LE(3,73);data.write('TST',77);
  const meta=metadata({data,owner:'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s'},mint);
  assert.match(describe(asset,meta).label,/Test \(TST\)/);
  assert.doesNotMatch(describe(asset,{name:'\x1b[2J'}).label,/\x1b/);
});
