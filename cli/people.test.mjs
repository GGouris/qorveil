import test from 'node:test';
import assert from 'node:assert/strict';
import {people, icons, maxAmount} from '../wallet/people.mjs';
import core from './core.cjs';
const a='4Uq5oxvvQJECybyTAyoATZ9Y53cG3MtyTx5fSXv4BZJf',b='AhxLNukijTSAxMWastPzGm6ejxgwKmZnq4S3JUXswCUR';
function fixture(){
 let raw;
 return people(()=>raw,v=>raw=v,core.PublicKey);
}
test('MAX keeps base units exact',()=>{
 assert.equal(maxAmount({balance:18446744073709551615n,decimals:9}),'18446744073.709551615');
 assert.equal(maxAmount({balance:1n,decimals:0}),'1');
 assert.throws(()=>maxAmount({balance:0n,decimals:9}));
});
test('Local wallet profiles stay independent',()=>{
 const p=fixture();
 p.rename(a,'Основной',icons[2]);
 p.toggle();
 assert.equal(p.hidden,true);
 assert.equal(p.profile(a).name,'Основной');
 assert.equal(p.profile(b).name,'');
 assert.throws(()=>p.rename(a,'Bad\nname',icons[0]));
 p.forget(a);
 assert.equal(p.profile(a).name,'');
});
test('Contacts validate, reject duplicates and sort favorites first',()=>{
 const p=fixture();
 p.add('Alpha',a);
 p.add('Beta',b);
 assert.throws(()=>p.add('Other',a));
 assert.throws(()=>p.add('Bad','abc'));
 p.favorite(b);
 assert.equal(p.list()[0].address,b);
 p.remove(b);
 assert.equal(p.list().length,1);
});
