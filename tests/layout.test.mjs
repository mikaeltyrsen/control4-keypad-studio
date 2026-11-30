import test from 'node:test';
import assert from 'node:assert/strict';
import {createDraft,normalizeDraft,restoreAutomation,editLayout,activeButtons,usedRows,layoutErrors,physicalPositions,positionBinding,setPositionBinding,learnPosition,ALL_POSITIONS} from '../keypad_studio/public/layout.mjs';
import {compile} from '../keypad_studio/lib/compiler.mjs';
const device={ieee:'0x000fff0000000001',name:'Test keypad',eventEntity:'event.test_keypad'};
function learn(d){physicalPositions(d).forEach((p,i)=>setPositionBinding(d,p.key,{...positionBinding(d,p.key),wire:i,verified:true}));return d;}
const configured=()=>{const d=learn(createDraft(device));d.buttons.forEach((b,i)=>b.actions.single={kind:'toggle',targets:[`light.test_${i}`],data:{}});return d;};
const assignLED=(d,key,name,slot)=>{const m=positionBinding(d,key);m[name]={slot,confirmed:true};setPositionBinding(d,key,m);};

test('delete removes a fitted button and its settings without erasing hardware calibration',()=>{
  const original=configured(),piece=original.layout.pieces[2];
  const d=editLayout(original,{kind:'delete',id:piece.id});
  assert.equal(d.layout.pieces.length,5);assert.equal(d.layout.parked.length,0);
  assert.deepEqual(d.buttons,original.buttons.filter(b=>!piece.buttonIds.includes(b.id)));
  assert.deepEqual(d.hardware,original.hardware);assert.equal(original.buttons.length,6);
  assert.deepEqual(normalizeDraft(JSON.parse(JSON.stringify(d))),d);
  assert.throws(()=>compile(d),/Fill all six/);
  assert.throws(()=>editLayout(d,{kind:'delete',id:piece.id}),/not found/);
});
test('delete works directly in the tray and removes both inputs of a split piece',()=>{
  let d=editLayout(configured(),{kind:'clear'});
  d=editLayout(d,{kind:'add',type:'split'});
  const pair=d.layout.pieces[0],hardware=structuredClone(d.hardware);
  d=editLayout(d,{kind:'delete',id:pair.id});
  assert.equal(d.layout.pieces.length,0);assert.equal(d.buttons.length,6);
  assert.ok(pair.buttonIds.every(id=>!d.buttons.some(b=>b.id===id)));
  for(const piece of [...d.layout.parked])d=editLayout(d,{kind:'delete',id:piece.id});
  assert.equal(d.buttons.length,0);assert.equal(d.layout.parked.length,0);
  assert.deepEqual(d.hardware,hardware);assert.deepEqual(layoutErrors(d),[]);
  d=editLayout(d,{kind:'add',type:'double'});assert.equal(d.buttons.length,1);
});

test('HTTP browser without randomUUID can drop caps and preserve existing settings',()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'crypto');
  const getRandomValues=globalThis.crypto.getRandomValues.bind(globalThis.crypto);
  Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues}});
  try{
    const original=configured();
    let d=editLayout(original,{kind:'clear'});
    for(const type of ['double','single','split'])d=editLayout(d,{kind:'add',type});
    assert.deepEqual(d.layout.pieces.map(p=>p.type),['double','single','split']);
    assert.equal(activeButtons(d).length,4);
    assert.deepEqual(d.buttons.slice(0,6),original.buttons);
    assert.deepEqual(d.hardware,original.hardware);
    const ids=[...d.buttons.map(b=>b.id),...[...d.layout.pieces,...d.layout.parked].map(p=>p.id)];
    assert.equal(new Set(ids).size,ids.length);
    for(const id of ids)assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.deepEqual(normalizeDraft(JSON.parse(JSON.stringify(d))),d);
  }finally{Object.defineProperty(globalThis,'crypto',descriptor);}
});

test('Relax moves to destination wire for every gesture, with colors following and slots staying put',()=>{
  const d=configured(),id=d.layout.pieces[0].id;
  d.buttons[0].label='Relax';
  for(const g of Object.keys(d.buttons[0].actions))d.buttons[0].actions[g]={kind:'on',targets:['light.relax'],data:{}};
  Object.assign(d.buttons[0].side,{on:'#123456',brightness:33,watch:'light.relax'});
  Object.assign(d.buttons[0].text,{on:'#abcdef',brightness:67});
  assignLED(d,'r1h1','side',1);assignLED(d,'r1h1','text',2);
  assignLED(d,'r6h1','side',11);assignLED(d,'r6h1','text',12);
  const moved=editLayout(d,{kind:'move',id,index:6}),b=activeButtons(moved).at(-1);
  assert.equal(b.label,'Relax');assert.equal(b.wire,5);assert.equal(b.side.slot,11);assert.equal(b.text.slot,12);
  assert.equal(b.side.on,'#123456');assert.equal(b.side.watch,'light.relax');assert.equal(b.side.brightness,33);
  assert.deepEqual(moved.hardware,d.hardware);assert.equal(d.layout.pieces[0].id,id);
  const a=compile(moved),branches=a.actions[0].choose.filter(b=>b.alias.includes('Relax'));
  assert.equal(branches.length,6);for(const branch of branches){assert.match(branch.conditions[1].value_template,/== 5 and/);assert.deepEqual(branch.sequence[0].target.entity_id,['light.relax']);}
  assert.deepEqual(JSON.parse(a.actions[1].then.at(-2).then[0].data.payload).led_status,{buttons:[11],color:'#123456',brightness:33});
  assert.deepEqual(JSON.parse(a.actions[1].then.at(-1).data.payload).led_status,{buttons:[12],color:'#abcdef',brightness:67});
  const restored=editLayout(normalizeDraft(JSON.parse(JSON.stringify(moved))),{kind:'move',id,index:0});
  assert.deepEqual(restored,d);
});
test('tray replacement inherits physical mapping; parked behavior is excluded from automation',()=>{
  const d=configured();assignLED(d,'r1h1','side',1);
  let next=editLayout(d,{kind:'park',id:d.layout.pieces[0].id});next=editLayout(next,{kind:'add',type:'single',index:0});
  assert.equal(activeButtons(next)[0].wire,0);assert.equal(activeButtons(next)[0].side.slot,1);
  const a=compile(next);assert.equal(a.actions[0].choose.length,5);
  assert.ok(!a.variables.c4ks_config.buttons.some(b=>b.id===d.buttons[0].id));
  assert.deepEqual(next.buttons[0],d.buttons[0]);
  next=editLayout(next,{kind:'park',id:next.layout.pieces[0].id});next=editLayout(next,{kind:'restore',id:d.layout.pieces[0].id,index:0});
  assert.deepEqual(activeButtons(next),activeButtons(d));
});
test('resizing preserves behavior but never guesses a previously unseen footprint',()=>{
  let d=configured();const b=structuredClone(d.buttons[0]);d=editLayout(d,{kind:'park',id:d.layout.pieces[1].id});d=editLayout(d,{kind:'resize',id:d.layout.pieces[0].id,type:'double'});
  assert.deepEqual(d.buttons[0],b);assert.equal(activeButtons(d)[0].wire,null);assert.equal(activeButtons(d)[0].side.slot,null);
  assert.equal(activeButtons(d)[1].wire,2);assert.equal(usedRows(d),6);assert.throws(()=>compile(d),/learn a physical event/);
  learnPosition(d,'r1h2',0);const mapped=structuredClone(d.hardware);
  d=editLayout(d,{kind:'resize',id:d.layout.pieces[0].id,type:'single'});
  assert.equal(activeButtons(d)[0].wire,0);
  d=editLayout(d,{kind:'resize',id:d.layout.pieces[0].id,type:'double'});
  assert.equal(activeButtons(d)[0].verified,true);assert.deepEqual(d.hardware,mapped);assert.doesNotThrow(()=>compile(d));
});
test('two triple-height buttons compile as two independent inputs',()=>{
  const d=learn(editLayout(configured(),{kind:'preset',name:'two'}));activeButtons(d).forEach(b=>b.actions.single={kind:'on',targets:['light.test'],data:{}});
  const a=compile(d);assert.equal(a.actions[0].choose.length,2);assert.equal(a.variables.c4ks_config.buttons.length,2);assert.equal(d.layout.parked.length,6);
});
test('bottom pair keeps independent wires while buttons above move',()=>{
  let d=learn(editLayout(configured(),{kind:'preset',name:'seven'}));const buttons=activeButtons(d);
  buttons[5].actions.hold={kind:'volume_down',targets:['media_player.test'],data:{}};
  buttons[6].actions.hold={kind:'volume_up',targets:['media_player.test'],data:{}};
  d=editLayout(d,{kind:'move',id:d.layout.pieces[0].id,index:5});const a=compile(d);
  assert.equal(a.actions[0].choose[0].sequence[0].action,'media_player.volume_down');assert.equal(a.actions[0].choose[1].sequence[0].action,'media_player.volume_up');
  assert.match(a.actions[0].choose[0].conditions[1].value_template,/== 5 and/);assert.match(a.actions[0].choose[1].conditions[1].value_template,/== 6 and/);
});
test('split pair stays bottom-only, including partially filled layouts',()=>{
  let d=editLayout(createDraft(device),{kind:'clear'});d=editLayout(d,{kind:'add',type:'split'});d=editLayout(d,{kind:'add',type:'double'});
  assert.equal(physicalPositions(d).at(-1).key,'r6up');assert.throws(()=>editLayout(d,{kind:'move',id:d.layout.pieces.at(-1).id,index:0}),/bottom/);
  assert.throws(()=>editLayout(d,{kind:'add',type:'split'}),/bottom/);
});
test('overfilled layouts reject atomically; partial drafts cannot compile',()=>{
  const d=configured();assert.throws(()=>editLayout(d,{kind:'add',type:'single'}),/full/);assert.throws(()=>editLayout(d,{kind:'resize',id:d.layout.pieces[0].id,type:'double'}),/full/);assert.equal(usedRows(d),6);
  const empty=editLayout(d,{kind:'clear'});assert.deepEqual(layoutErrors(empty),[]);assert.throws(()=>compile(empty),/Fill all six/);assert.deepEqual(empty.hardware,d.hardware);
});
for(const version of [1,2])test(`v${version} migration preserves current behavior and maps wiring to physical positions`,()=>{
  const original=configured();assignLED(original,'r1h1','side',12);
  const legacy={...original,version,buttons:activeButtons(original)};delete legacy.hardware;
  if(version===1){legacy.layout='grid';legacy.buttons=legacy.buttons.map(({id,...b})=>b);}
  const migrated=normalizeDraft(legacy);assert.equal(migrated.version,3);assert.deepEqual(migrated.hardware,original.hardware);
  activeButtons(migrated).forEach(({id,...b},i)=>{const {id:ignored,...old}=legacy.buttons[i];assert.deepEqual(b,old);});
  assert.deepEqual(normalizeDraft(migrated),migrated);assert.equal(compile(legacy).actions[0].choose.length,6);
  assert.ok(migrated.buttons.every(b=>!('wire'in b)&&!('slot'in b.side)));
});
test('legacy parked caps cannot carry stale calibration into new positions',()=>{
  const original=configured(),legacy={...original,version:2,buttons:activeButtons(original)};delete legacy.hardware;
  const parked=legacy.layout.pieces.shift();legacy.layout.parked.push(parked);
  const migrated=normalizeDraft(legacy);assert.equal(positionBinding(migrated,'r1h1').wire,1);
  const restored=editLayout(migrated,{kind:'restore',id:parked.id,index:5});assert.equal(activeButtons(restored).at(-1).wire,null);
});
test('all 37 layouts use known footprints, with calibration retained across complete redesigns',()=>{
  const compositions=n=>n===0?[[]]:[1,2,3].filter(v=>v<=n).flatMap(v=>compositions(n-v).map(rest=>[v,...rest]));let count=0;
  for(const split of [false,true])for(const sizes of compositions(split?5:6)){
    let d=editLayout(configured(),{kind:'clear'});const hardware=structuredClone(d.hardware);
    for(const size of sizes)d=editLayout(d,{kind:'add',type:['','single','double','triple'][size]});
    if(split)d=editLayout(d,{kind:'add',type:'split'});
    assert.deepEqual(layoutErrors(d,{complete:true}),[]);assert.deepEqual(d.hardware,hardware);
    assert.ok(physicalPositions(d).every(p=>ALL_POSITIONS.some(known=>known.key===p.key)));count++;
  }assert.equal(count,37);
});
test('automation settings round trip preserves hardware map and local tray',()=>{
  const original=configured();const saved=compile(original).variables.c4ks_config;
  assert.deepEqual(normalizeDraft(saved),original);assert.ok(saved.buttons.every(b=>!('wire'in b)));
  let local=editLayout(original,{kind:'park',id:original.layout.pieces[0].id});local=editLayout(local,{kind:'add',type:'single'});
  const merged=restoreAutomation(saved,local);assert.deepEqual(activeButtons(merged),activeButtons(original));assert.equal(merged.layout.parked.length,1);assert.deepEqual(restoreAutomation(saved,merged),merged);
});
test('malformed pieces, unsafe identities and invalid mapping keys are rejected',()=>{
  const d=configured();d.layout.pieces[0]=null;assert.throws(()=>normalizeDraft(d),/Invalid/);
  const other=configured();other.layout.pieces[0].id='bad" onclick="x';assert.throws(()=>normalizeDraft(other),/Invalid/);
  const invalid=configured();invalid.hardware.positions.bad=positionBinding(invalid,'r1h1');assert.throws(()=>normalizeDraft(invalid),/Invalid physical/);
  assert.throws(()=>setPositionBinding(configured(),'__proto__',{}),/Unknown/);
});
test('learning rejects duplicate fitted wires but allows alternative cap footprints',()=>{
  const d=configured();assert.throws(()=>learnPosition(d,'r1h1',1),/already assigned/);
  assert.doesNotThrow(()=>learnPosition(d,'r1h2',0));assert.equal(positionBinding(d,'r1h2').verified,true);
});
test('split pair never emits lighting even with older stored output mappings',()=>{
  const d=learn(editLayout(configured(),{kind:'preset',name:'seven'}));assignLED(d,'r6down','side',1);assignLED(d,'r6up','text',2);
  const automation=compile(d);assert.equal(automation.actions.length,1);assert.doesNotMatch(JSON.stringify(automation.actions),/mqtt.publish/);
});
test('unfinished custom JSON is retained but cannot be applied',()=>{
  const d=configured();d.buttons[0].actions.single={kind:'custom',targets:[],service:'light.turn_on',data:{},rawData:'{"unfinished":'};
  assert.equal(normalizeDraft(d).buttons[0].actions.single.rawData,'{"unfinished":');assert.throws(()=>compile(d),/finish the single custom JSON/);
});
test('unverified imported wires do not block correcting keypad calibration',()=>{
 const d=configured();positionBinding(d,'r2h1').verified=false;
 learnPosition(d,'r1h1',1);assert.equal(positionBinding(d,'r1h1').wire,1);
 learnPosition(d,'r2h1',0);assert.doesNotThrow(()=>compile(d));
});
