import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {DraftStore} from '../keypad_studio/lib/drafts.mjs';
import {createDraft} from '../keypad_studio/public/layout.mjs';
const device={ieee:'0x000fff0000000001',name:'Test',eventEntity:'event.test'};
async function store(t){const dir=await mkdtemp(path.join(os.tmpdir(),'c4ks-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));return new DraftStore(dir);}
test('drafts persist across store restarts, including incomplete custom JSON',async t=>{
 const first=await store(t),draft=createDraft(device);draft.buttons[0].actions.single={kind:'custom',service:'light.turn_on',targets:[],data:{},rawData:'{"unfinished":'};
 const saved=await first.save({draft,hash:null,expectedRevision:null});const read=await new DraftStore(first.directory).read(device.ieee);
 assert.deepEqual(read,saved);assert.equal(read.draft.buttons[0].actions.single.rawData,'{"unfinished":');
});
test('concurrent draft writers cannot overwrite each other with stale revisions',async t=>{
 const drafts=await store(t),draft=createDraft(device);const initial=await drafts.save({draft,expectedRevision:null});
 const a=structuredClone(draft),b=structuredClone(draft);a.buttons[0].label='A';b.buttons[0].label='B';
 const results=await Promise.allSettled([drafts.save({draft:a,expectedRevision:initial.revision}),drafts.save({draft:b,expectedRevision:initial.revision})]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.status,409);
 assert.equal((await drafts.read(device.ieee)).draft.buttons[0].label,'A');
});
test('retries of an acknowledged body are idempotent; old drafts get stable revisions',async t=>{
 const drafts=await store(t),draft=createDraft(device);await writeFile(drafts.file(device.ieee),JSON.stringify({draft,hash:null}));
 const old=await drafts.read(device.ieee);assert.equal((await drafts.read(device.ieee)).revision,old.revision);
 draft.buttons[0].label='Changed';const saved=await drafts.save({draft,hash:null,expectedRevision:old.revision});const retry=await drafts.save({draft,hash:null,expectedRevision:old.revision});assert.equal(saved.revision,retry.revision);
});
