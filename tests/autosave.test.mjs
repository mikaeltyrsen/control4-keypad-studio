import test from 'node:test';
import assert from 'node:assert/strict';
import {DraftAutosave} from '../keypad_studio/public/autosave.mjs';
const A='0x000fff0000000001',B='0x000fff0000000002';
const record=(ieee=A,label='Original',revision='r0')=>({draft:{ieee,label},hash:null,revision});
const memory=()=>{const data=new Map();return {getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};};
const gate=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function setup(t,save=async()=>({revision:'r1'}),storage=memory()){
 const statuses=[];const autosave=new DraftAutosave({save,storage,namespace:'test',delay:60000,retryDelay:60000,onStatus:s=>statuses.push(s)});
 t.after(()=>autosave.dispose());return {autosave,storage,statuses};
}
test('edits survive immediate close before the autosave timer runs',async t=>{
 const {autosave,storage}=setup(t);autosave.open(A,record());autosave.edit({draft:{ieee:A,label:'Latest'},hash:null});autosave.dispose();
 const next=setup(t,undefined,storage).autosave;const restored=next.open(A,record());assert.equal(restored.draft.label,'Latest');assert.equal(restored.recovered,true);
 await next.flush(A);assert.equal(next.pending(A),false);assert.equal(storage.getItem(next.key(A)),null);
});
test('an older save response cannot discard edits made while it was in flight',async t=>{
 const first=gate(),calls=[];const {autosave,storage}=setup(t,async body=>{calls.push(body);return calls.length===1?first.promise:{revision:'r2'};});
 autosave.open(A,record());autosave.edit({draft:{ieee:A,label:'First'},hash:null});const pending=autosave.flush(A);await Promise.resolve();
 autosave.edit({draft:{ieee:A,label:'Second'},hash:null});first.resolve({revision:'r1'});await pending;
 assert.equal(calls.length,2);assert.equal(calls[1].draft.label,'Second');assert.equal(calls[1].expectedRevision,'r1');assert.equal(autosave.pending(A),false);assert.equal(storage.getItem(autosave.key(A)),null);
});
test('failed saves retain a recoverable copy and retry successfully',async t=>{
 let fail=true;const {autosave,storage,statuses}=setup(t,async()=>{if(fail)throw Error('Offline');return {revision:'r1'};});
 autosave.open(A,record());autosave.edit({draft:{ieee:A,label:'Keep me'},hash:null});await assert.rejects(autosave.flush(A),/Offline/);
 assert.equal(statuses.at(-1).browserSaved,true);assert.match(storage.getItem(autosave.key(A)),/Keep me/);
 fail=false;await autosave.flush(A);assert.equal(autosave.pending(A),false);
});
test('a lost response is reconciled against the identical server draft on reopen',t=>{
 const storage=memory();const {autosave}=setup(t,undefined,storage);autosave.open(A,record());autosave.edit({draft:{ieee:A,label:'Latest'},hash:null});
 const next=setup(t,undefined,storage).autosave;const restored=next.open(A,record(A,'Latest','r1'));assert.equal(restored.conflict,false);assert.equal(next.pending(A),false);
});
test('different keypads keep independent draft data and revisions',async t=>{
 const calls=[];const {autosave}=setup(t,async body=>{calls.push(body);return {revision:body.draft.ieee};});
 autosave.open(A,record());autosave.open(B,record(B));autosave.edit({draft:{ieee:A,label:'A changed'},hash:null});autosave.edit({draft:{ieee:B,label:'B changed'},hash:null});
 assert.equal(autosave.open(A,record()).draft.label,'A changed');await autosave.flushAll();assert.deepEqual(calls.map(c=>c.draft.label).sort(),['A changed','B changed']);
});
test('blocked browser storage does not claim edits are safe before server acknowledgement',async t=>{
 const broken={getItem:()=>null,setItem:()=>{throw Error('Quota');},removeItem:()=>{}};
 const {autosave}=setup(t,undefined,broken);autosave.open(A,record());autosave.edit({draft:{ieee:A,label:'Latest'},hash:null});assert.equal(autosave.unsafeToLeave(),true);await autosave.flush(A);assert.equal(autosave.unsafeToLeave(),false);
});
test('newer server edits are never silently overwritten by browser recovery',async t=>{
 const storage=memory();const original=setup(t,undefined,storage).autosave;original.open(A,record());original.edit({draft:{ieee:A,label:'Local version'},hash:null});
 const calls=[];const next=setup(t,async body=>{calls.push(body);return {revision:'r3'};},storage).autosave;
 assert.equal(next.open(A,record(A,'Server version','r2')).conflict,true);await assert.rejects(next.flush(A));assert.equal(calls.length,0);
 next.resolve(A,record(A,'Server version','r2'),true);await next.flush(A);assert.equal(calls[0].expectedRevision,'r2');assert.equal(calls[0].draft.label,'Local version');
});
test('applying an automation preserves edits made during the application request',async t=>{
 const calls=[],apply=gate();const {autosave}=setup(t,async body=>{calls.push(body);return {revision:'after-edit'};});autosave.open(A,record());
 const pending=autosave.exclusive(A,()=>apply.promise);await Promise.resolve();await Promise.resolve();
 autosave.edit({draft:{ieee:A,label:'Edited while applying'},hash:null});apply.resolve({revision:'applied',hash:'automation-hash'});await pending;await autosave.flush(A);
 assert.equal(calls[0].expectedRevision,'applied');assert.equal(calls[0].hash,'automation-hash');assert.equal(calls[0].draft.label,'Edited while applying');
});
