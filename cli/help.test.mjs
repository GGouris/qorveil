import test from 'node:test';
import assert from 'node:assert/strict';
import { frame, menuHelp } from './menu.mjs';

const labels = [
  'Web wallet','Terminal CLI','Updates','Exit','Continue with installed version',
  'Install side by side','Show release URL','My wallets','Demo balance','Demo tokens',
  'Demo history','Demo account','Demo explorer','Demo address','Network','Program status',
  'Back to modes','Unlock wallet','Create wallet','Import backup','RPC settings','Back',
  'Official Solana Devnet','Custom HTTPS endpoint','Overview','Receive','Send',
  'Resume withdrawal','History','Faucet','Activate vault','Export backup',
  'Close pending session','Lock / switch wallet','Vault · SOL and tokens',
  'Fee account · SOL for network fees','Fee account · for activation',
  'Vault · after activation','Vault','Fee account','Cancel','Confirm'
];
const menu = { title:'CLI', version:'0.2.1', status:'Ready', items:labels.slice(7,17).map(x=>[x]) };
const render = (index,w,h,extra={}) => frame({...menu,index,...extra},w,h).replace(/\x1b\[[0-9;]*[A-Za-z]/g,'');

test('All menu options and dynamic selectors explain their action',()=>{
  for (const label of labels) assert.ok(menuHelp('',label),label);
  assert.match(menuHelp('Select asset','1 SOL'),/transfer/);
  assert.match(menuHelp('Select vault','address'),/password/);
});
test('Selection changes the description without shifting the menu',()=>{
  const explorer=render(5,110,32);
  const address=render(6,110,32);
  assert.match(explorer,/Solana Explorer/);
  assert.match(address,/public Solana address/);
  assert.doesNotMatch(address,/Solana Explorer/);
  const row = text=>text.split('\n').findIndex(line=>line.includes('My wallets'));
  assert.equal(row(explorer),row(address));
});
test('Small windows keep the selected option, description and keys visible',()=>{
  for (const [w,h] of [[32,12],[44,14],[80,24]]) {
    for (let i=0;i<menu.items.length;i++) {
      const output=render(i,w,h);
      assert.ok(output.includes('❯  '+menu.items[i][0]));
      assert.match(output,/i  \w/);
      assert.match(output,/← Back|←  Back/);
      assert.ok(output.split('\n').length<=h);
    }
  }
});
test('Content pages and password prompts never include menu descriptions',()=>{
  for (const info of [['Transaction details'],['••••_']]) {
    assert.doesNotMatch(render(5,80,24,{info}),/Solana Explorer/);
  }
});
