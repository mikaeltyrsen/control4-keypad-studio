import test from 'node:test';
import assert from 'node:assert/strict';
import {createDraft,normalizeDraft,restoreAutomation,editLayout,activeButtons,usedRows,layoutErrors,PRESETS} from '../keypad_studio/public/layout.mjs';
import {compile} from '../keypad_studio/lib/compiler.mjs';
const device={ieee:'0x000fff0000000001',name:'Test keypad',eventEntity:'event.test_keypad'};
const configured=()=>{const d=createDraft(device);d.buttons.forEach((b,i)=>{b.wire=i;b.verified=true;b.actions.single={kind:'toggle',targets:[`light.test_${i}`],data:{}};});return d;};
function learn(d){activeButtons(d).forEach((b,i)=>{b.wire=i;b.verified=true;});return d;}

test('reordering preserves identities, targets, learned wires and LED settings',()=>{
  const d=configured(),id=d.layout.pieces[0].id;
  Object.assign(d.buttons[0].side,{slot:1,confirmed:true});
  const moved=editLayout(d,{kind:'move',id,index:6});
  assert.deepEqual(activeButtons(moved).at(-1),d.buttons[0]);
  assert.deepEqual(d.layout.pieces[0].id,id); // no mutation of original
  const branch=compile(moved).actions[0].choose.at(-1);
  assert.match(branch.conditions[1].value_template,/== 0 and/);assert.deepEqual(branch.sequence[0].target.entity_id,['light.test_0']);
});
test('tray buttons retain settings but cannot trigger actions or paint LEDs',()=>{
  const d=configured();Object.assign(d.buttons[0].side,{slot:1,confirmed:true});
  let next=editLayout(d,{kind:'park',id:d.layout.pieces[0].id});next=editLayout(next,{kind:'add',type:'single',index:0});
  const newKey=activeButtons(next)[0];newKey.wire=6;newKey.verified=true;
  const a=compile(next);assert.equal(a.actions[0].choose.length,5);assert.equal(a.actions.length,1);
  assert.ok(!a.variables.c4ks_config.buttons.some(b=>b.id===d.buttons[0].id));assert.equal(next.layout.parked.length,1);
  const fresh=next.layout.pieces[0];next=editLayout(next,{kind:'park',id:fresh.id});next=editLayout(next,{kind:'restore',id:d.layout.pieces[0].id,index:0});
  assert.deepEqual(activeButtons(next)[0],d.buttons[0]);
});
test('two triple-height buttons compile as exactly two independent inputs',()=>{
  const d=learn(editLayout(configured(),{kind:'preset',name:'two'}));
  activeButtons(d).forEach(b=>b.actions.single={kind:'on',targets:['light.test'],data:{}});
  const a=compile(d);assert.equal(a.actions[0].choose.length,2);assert.equal(a.variables.c4ks_config.buttons.length,2);assert.equal(d.layout.parked.length,6);assert.equal(usedRows(d),6);
});
test('bottom split pair has independent down/up actions including volume',()=>{
  const d=learn(editLayout(configured(),{kind:'preset',name:'seven'}));const buttons=activeButtons(d);
  buttons[5].actions.hold={kind:'volume_down',targets:['media_player.test'],data:{}};
  buttons[6].actions.hold={kind:'volume_up',targets:['media_player.test'],data:{}};
  const a=compile(d);assert.equal(buttons.length,7);assert.equal(a.actions[0].choose[0].sequence[0].action,'media_player.volume_down');assert.equal(a.actions[0].choose[1].sequence[0].action,'media_player.volume_up');
  assert.match(a.actions[0].choose[0].conditions[1].value_template,/== 5 and/);assert.match(a.actions[0].choose[1].conditions[1].value_template,/== 6 and/);
});
test('split pair is bottom-only and duplicate split pieces are rejected',()=>{
  let d=editLayout(createDraft(device),{kind:'clear'});d=editLayout(d,{kind:'add',type:'split',index:0});d=editLayout(d,{kind:'add',type:'double',index:10});
  assert.equal(d.layout.pieces.at(-1).type,'split');assert.throws(()=>editLayout(d,{kind:'move',id:d.layout.pieces.at(-1).id,index:0}),/bottom/);
  assert.throws(()=>editLayout(d,{kind:'add',type:'split'}),/bottom/);
});
test('overfilled layouts reject changes atomically; partial drafts save locally but cannot compile',()=>{
  const d=configured();assert.throws(()=>editLayout(d,{kind:'add',type:'single'}),/full/);assert.throws(()=>editLayout(d,{kind:'resize',id:d.layout.pieces[0].id,type:'double'}),/full/);assert.equal(usedRows(d),6);
  const empty=editLayout(d,{kind:'clear'});assert.deepEqual(layoutErrors(empty),[]);assert.throws(()=>compile(empty),/Fill all six/);
});
test('resizing an existing cap keeps its one input and all configured behavior',()=>{
  let d=configured();const b=structuredClone(d.buttons[0]);d=editLayout(d,{kind:'park',id:d.layout.pieces[1].id});d=editLayout(d,{kind:'resize',id:d.layout.pieces[0].id,type:'double'});
  assert.deepEqual(activeButtons(d)[0],b);assert.equal(activeButtons(d).length,5);assert.equal(usedRows(d),6);
});
test('v1 drafts migrate without remapping events, actions, colors or brightness',()=>{
  const original=configured();const v1={...original,version:1,layout:'grid',buttons:original.buttons.map(({id,...b})=>b)};
  const migrated=normalizeDraft(v1);assert.equal(migrated.version,2);assert.equal(migrated.layout.pieces.length,6);
  migrated.buttons.forEach(({id,...b},i)=>assert.deepEqual(b,v1.buttons[i]));
  assert.deepEqual(normalizeDraft(migrated),migrated);assert.equal(compile(v1).actions[0].choose.length,6);
});
test('all 37 manufacturer layouts fit the model (24 plain plus 13 with bottom pair)',()=>{
  const compositions=n=>n===0?[[]]:[1,2,3].filter(v=>v<=n).flatMap(v=>compositions(n-v).map(rest=>[v,...rest]));
  let count=0;
  for(const split of [false,true])for(const sizes of compositions(split?5:6)){
    let d=editLayout(createDraft(device),{kind:'clear'});
    for(const size of sizes)d=editLayout(d,{kind:'add',type:['','single','double','triple'][size]});
    if(split)d=editLayout(d,{kind:'add',type:'split'});
    assert.deepEqual(layoutErrors(d,{complete:true}),[]);assert.ok(activeButtons(d).length>=2&&activeButtons(d).length<=7);count++;
  }
  assert.equal(count,37);
});
test('JSON draft round-trip retains tray and layout order; invalid identity references fail',()=>{
  const d=editLayout(configured(),{kind:'preset',name:'reference'});assert.deepEqual(normalizeDraft(JSON.parse(JSON.stringify(d))),d);
  d.layout.pieces[0].buttonIds[0]=d.layout.parked[0].buttonIds[0];assert.throws(()=>normalizeDraft(d),/exactly one|missing/);
});

 test('loading saved automation keeps the local tray and unsaved replacement pieces',()=>{
  const original=configured(),saved=compile(original).variables.c4ks_config;
  let local=editLayout(original,{kind:'park',id:original.layout.pieces[0].id});
  local=editLayout(local,{kind:'add',type:'single'});
  const merged=restoreAutomation(saved,local);
  assert.deepEqual(activeButtons(merged),original.buttons);
  assert.equal(merged.layout.parked.length,1);
  assert.equal(merged.layout.parked[0].buttonIds[0],local.buttons.at(-1).id);
  assert.deepEqual(restoreAutomation(saved,merged),merged);
});
 test('malformed pieces and unsafe imported identities are rejected',()=>{
  const d=configured();d.layout.pieces[0]=null;assert.throws(()=>normalizeDraft(d),/Invalid/);
  const other=configured();other.layout.pieces[0].id='bad" onclick="x';assert.throws(()=>normalizeDraft(other),/Invalid/);
});

test('split down/up inputs never validate or emit lighting commands from older drafts',()=>{
 const d=learn(editLayout(configured(),{kind:'preset',name:'seven'}));
 for(const b of activeButtons(d).slice(-2)){b.side.slot=1;b.side.confirmed=false;b.text.slot=2;b.text.confirmed=false;}
 const automation=compile(d);assert.equal(automation.actions.length,1);assert.doesNotMatch(JSON.stringify(automation.actions),/mqtt.publish/);
});
test('unfinished custom JSON is retained in drafts but cannot be applied',()=>{
 const d=configured();d.buttons[0].actions.single={kind:'custom',targets:[],service:'light.turn_on',data:{},rawData:'{"unfinished":'};
 assert.equal(normalizeDraft(d).buttons[0].actions.single.rawData,'{"unfinished":');assert.throws(()=>compile(d),/finish the single custom JSON/);
});
