import test from 'node:test';
import assert from 'node:assert/strict';
import {saveAutomation,hash} from '../keypad_studio/lib/save.mjs';
function mock(initial=null){let current=initial;const writes=[];return {writes,rest:async(path,opts)=>{if(opts){writes.push({path,...opts});current=opts.body;return {result:'ok'};}return current;}};}
const automation={id:'c4ks_000fff0000000001',variables:{c4ks_config:{version:1}},actions:[],initial_state:false};
test('create writes one deterministic automation then reads it back',async()=>{const ha=mock();const r=await saveAutomation(ha,automation);assert.equal(ha.writes.length,1);assert.equal(r.hash,hash(automation));});
test('an update needs the current hash and preserves a backup',async()=>{const old={...automation,alias:'old'},ha=mock(old);let backup;await saveAutomation(ha,automation,{expectedHash:hash(old),backup:async v=>{backup=v;}});assert.deepEqual(backup,old);assert.equal(ha.writes.length,1);});
test('refuses concurrent changes and non-Studio configs without a write',async()=>{for(const existing of [automation,{id:automation.id,alias:'unrelated'}]){const ha=mock(existing);await assert.rejects(saveAutomation(ha,automation,{expectedHash:'stale'}),/changed|not created/);assert.equal(ha.writes.length,0);}});
test('read-back mismatch is explicitly reported without retrying POST',async()=>{let writes=0;const ha={rest:async(p,o)=>{if(o){writes++;return {};}return writes?{id:'different'}:null;}};await assert.rejects(saveAutomation(ha,automation),/read-back differed/);assert.equal(writes,1);});
test('hash tolerates object key order but preserves action ordering',()=>{assert.equal(hash({a:1,b:2}),hash({b:2,a:1}));assert.notEqual(hash([1,2]),hash([2,1]));});

import {enableAutomation} from '../keypad_studio/lib/save.mjs';
test('enable resolves by config ID, including renamed entities, and verifies on without triggering actions',async()=>{
 const calls=[],entity={entity_id:'automation.renamed_by_user',attributes:{id:automation.id},state:'off'};
 const ha={rest:async(path,options)=>{calls.push({path,options});if(path==='states')return [{entity_id:'automation.unrelated',attributes:{id:'other'},state:'off'},entity];if(options){entity.state='on';return [];}return entity;}};
 assert.deepEqual(await enableAutomation(ha,automation.id),{enabled:true,entityId:entity.entity_id});
 assert.equal(calls.filter(c=>c.options).length,1);assert.equal(calls[1].path,'services/automation/turn_on');assert.deepEqual(calls[1].options.body,{entity_id:'automation.renamed_by_user'});
 assert.ok(!calls.some(c=>c.path.includes('trigger')));
});
test('enable waits for asynchronous HA reload, with a bounded retry',async()=>{
 let reads=0,pauses=0;const entity={entity_id:'automation.new',attributes:{id:automation.id},state:'on'};
 const ha={rest:async(path,options)=>path==='states'?(++reads<3?[]:[entity]):options?[]:entity};
 assert.equal((await enableAutomation(ha,automation.id,{pause:async()=>pauses++})).enabled,true);assert.equal(pauses,2);
});
test('unavailable, missing, wrong-ID and failed enable outcomes never claim success',async()=>{
 for(const state of ['unavailable','missing','wrong','off','error']){
  let writes=0;const entity={entity_id:'automation.test',attributes:{id:automation.id},state};
  const ha={rest:async(path,opts)=>{if(path==='states')return state==='missing'?[]:[{...entity,state:state==='wrong'||state==='error'?'off':state}];if(opts){writes++;if(state==='error')throw Error('service failed');return [];}return {...entity,state:state==='wrong'?'on':state,attributes:{id:state==='wrong'?'another':automation.id}};}};
  const result=await enableAutomation(ha,automation.id,{attempts:2,pause:async()=>{}});
  assert.equal(result.enabled,false);assert.match(result.enableError,/saved/);if(['missing','unavailable'].includes(state))assert.equal(writes,0);
 }
});
