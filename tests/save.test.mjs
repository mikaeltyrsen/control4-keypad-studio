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
