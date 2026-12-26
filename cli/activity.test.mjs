import {test} from 'node:test';
import assert from 'node:assert/strict';
import {group,decode,select,csv,historyReader,notices} from '../wallet/activity.mjs';
const program='6xefukNPU1fXJyeei6FdSaJymmkr7V3vBRNg1BYb3k8Z';
function stage(n,id='one',err=null){
 const ix={programIdIndex:0,accountKeyIndexes:[1,2,3,4],data:[[1],[2,14],[2,18]][n-1]};
 return decode({signature:id+n,slot:n,confirmationStatus:'finalized'},{
   transaction:{message:{staticAccountKeys:[program,id,'payer','Alice','Bob'],compiledInstructions:[ix]}},
   meta:{err,fee:n===1?10000:5000,preBalances:[0,0,0,100000,0],postBalances:[0,0,0,0,100000]}
 },'Alice');
}
test('Interleaved withdrawals group by session only and add visible fees',()=>{
 const rows=group([stage(3),stage(2,'two'),stage(2),stage(1)]);
 assert.equal(rows.length,2);
 assert.equal(rows[0].label,'Outgoing 0.0001 SOL 3/3');
 assert.equal(rows[0].fee,20000);
 assert.equal(rows[1].kind,'Incomplete');
 assert.equal(select(rows,'Outgoing','one1').length,1);
 assert.equal(select(rows,'Incoming','Bob').length,0);
 assert.match(csv(rows),/one3 one2 one1/);
});
test('Failed settlement never claims a payment and successful retry includes failed fee',()=>{
 const fail=stage(3,'one',{error:true});fail.signature='failed';
 assert.equal(group([fail,stage(2)])[0].kind,'Failed');
 assert.equal(fail.amount,undefined);
 assert.equal(group([stage(3),fail,stage(2),stage(1)])[0].fee,25000);
});
test('Token credit uses owner, mint and exact base units',()=>{
 const token=(owner,accountIndex,amount)=>({owner,accountIndex,mint:'mint',programId:'Tokenz',uiTokenAmount:{amount,decimals:3}});
 const tx={transaction:{message:{staticAccountKeys:[],compiledInstructions:[]}},
 meta:{preTokenBalances:[token('Alice',0,'9007199254740993')],postTokenBalances:[token('Alice',0,'9007199254740493'),token('Bob',1,'500')]}};
 const row=decode({},tx,'Bob');
 assert.equal(row.kind,'Incoming');assert.equal(row.amount,'0.5');assert.equal(row.from,'Alice');
 assert.equal(row.asset,'Token-2022');
});
test('Duplicate signatures deduplicate, unavailable data retries and cache avoids repeat reads',async()=>{
 let reads=0;
 const load=historyReader({getSignaturesForAddress:async()=>[{signature:'abc'}],
 getTransaction:async()=>++reads===1?null:{transaction:{message:{staticAccountKeys:[],compiledInstructions:[]}},meta:{fee:5000}}});
 const first=await load('a',[{source:'b'}]);
 assert(first.partial);assert.equal(first.rows.length,1);assert.equal(first.rows[0].fee,null);
 assert.equal((await load('a')).partial,false);await load('a');assert.equal(reads,2);
});
test('CSV escapes untrusted values and balances notify on increase only',()=>{
 assert.match(csv(group([{signature:'=x',kind:'Failed'}])),/"'=x"/);
 const sol=balance=>[{balance,label:'SOL',decimals:9}];
 assert.deepEqual(notices(sol(0n),sol(1n)),['Received 0.000000001 SOL']);
 assert.deepEqual(notices(sol(1n),sol(0n)),[]);
});
