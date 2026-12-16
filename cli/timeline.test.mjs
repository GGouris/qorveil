import test from 'node:test';
import assert from 'node:assert/strict';
import { eventTime, eventStatus, timelineRows, frame } from './menu.mjs';

const events = Array.from({length:30}, (_,i)=>({
  blockTime: 1797100000 - Math.floor(i/7)*86400,
  slot: 1000-i, signature: 'a'.repeat(80)+i, confirmationStatus:'finalized'
}));
test('Timeline keeps the selected transaction and date in view',()=>{
  for(let room=2;room<18;room++) for(let i=0;i<events.length;i++) {
    const rows=timelineRows(events,i,80,room);
    assert.ok(rows.length<=room);
    assert.equal(rows[0].label,undefined);
    assert.ok(rows.some(row=>row.i===i));
    assert.ok(rows.at(-1).label);
  }
});
test('Status and missing timestamps',()=>{
  assert.equal(eventStatus({...events[0],err:{}}),'Failed');
  assert.equal(eventStatus(events[0]),'Finalized');
  assert.equal(eventStatus({}),'Observed');
  assert.equal(eventTime({blockTime:null})[0],'Unknown date');
  assert.equal(eventTime({blockTime:0})[1],new Date(0).toTimeString().slice(0,8));
});
test('Compact history preserves time and status without explorer URLs',()=>{
  for(const width of [35,48,80,140]) {
    const page=frame({title:'History',version:'0.2.1',status:'Local',items:[],timeline:{events,cursor:28}},width,14);
    assert.match(page,/❯  \d\d:\d\d:\d\d  Finalized/);
    assert.doesNotMatch(page,/https:|a{15}/);
  }
});
