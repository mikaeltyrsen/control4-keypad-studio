import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {VerificationStore} from '../keypad_studio/lib/verification.mjs';
const ieee='0x000fff0000000001';
test('live wire evidence survives restart, concurrent learning, and stays isolated per keypad',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'c4ks-proof-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const store=new VerificationStore(dir);await Promise.all([store.record(ieee,0),store.record(ieee,1)]);
 const reopened=new VerificationStore(dir);assert.deepEqual(Object.keys(await reopened.read(ieee)),['0','1']);
 assert.deepEqual(await reopened.read('0x000fff0000000002'),{});assert.throws(()=>store.record(ieee,7),/Invalid/);await assert.rejects(store.read('../bad'),/Invalid/);
});
