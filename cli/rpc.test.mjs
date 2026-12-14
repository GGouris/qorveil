import test from 'node:test';
import assert from 'node:assert/strict';
import { rpcFetch } from './rpc.mjs';
import { wrapLine } from './menu.mjs';
const params = method => ({body: JSON.stringify({method})});
test('read retries respect Retry-After and JSON rate limits', async () => {
  const replies = [new Response('',{status:429,headers:{'Retry-After':'3'}}),
    Response.json({error:{code:429}}), Response.json({result:7})];
  const delays = [];
  const res = await rpcFetch('',params('getBalance'),()=>replies.shift(),ms=>delays.push(ms));
  assert.deepEqual(delays,[3000,2000]);
  assert.equal((await res.json()).result,7);
});
for (const method of ['sendTransaction','requestAirdrop','getSlot']) {
  test(method + ' has bounded attempts',async()=>{
    let n=0;
    await assert.rejects(rpcFetch('',params(method),()=>{
      n++; return new Response('',{status:429});
    },async()=>{}), /rate limit/);
    assert.equal(n,method==='getSlot'?4:1);
  });
}
test('addresses and links remain intact when space permits',()=>{
  const key='A'.repeat(44);
  assert.deepEqual(wrapLine('Authorize 0.001 SOL to '+key,60),['Authorize 0.001 SOL to',key]);
  const url='https://explorer.solana.com/tx/'+key.repeat(2)+'?cluster=devnet';
  for(const width of [24,44,64,138]) assert.equal(wrapLine(url,width).join(''),url);
});
