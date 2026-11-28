import test from 'node:test';
import assert from 'node:assert/strict';
import {newDraft,eventFromState,discover,GESTURES} from '../keypad_studio/lib/model.mjs';
import {compile,validateDraft} from '../keypad_studio/lib/compiler.mjs';
import {physicalPositions,positionBinding,setPositionBinding} from '../keypad_studio/public/layout.mjs';
export function fixture(){const d=newDraft({ieee:'0x000fff0000000001',name:'Living Room Scene Right',eventEntity:'event.control4'});physicalPositions(d).forEach((p,i)=>setPositionBinding(d,p.key,{...positionBinding(d,p.key),wire:i,verified:true}));return d;}
test('raw wires 0 and 1 remain independently actionable despite the same published button name',()=>{
  const d=fixture();d.buttons.forEach((b,i)=>{b.actions.single={kind:'toggle',targets:[`light.key_${i}`],data:{},step:10};});
  const a=compile(d);assert.equal(a.actions[0].choose.length,6);
  a.actions[0].choose.forEach((b,i)=>{assert.match(b.conditions[1].value_template,new RegExp(`== ${i} and`));assert.deepEqual(b.sequence[0].target.entity_id,[`light.key_${i}`]);});
  assert.equal(a.mode,'parallel');assert.ok(!('initial_state' in a));assert.equal(a.id,'c4ks_000fff0000000001');assert.ok(!JSON.stringify(a.triggers).includes('fast_'));assert.ok(!JSON.stringify(a.triggers).includes('tap_known'));
});
test('all six gestures on all six keys produce 36 independent branches',()=>{
  const d=fixture();for(const b of d.buttons)for(const g of Object.keys(GESTURES))b.actions[g]={kind:'on',targets:['light.test'],data:{}};
  const a=compile(d);assert.equal(a.actions[0].choose.length,36);assert.equal(new Set(a.actions[0].choose.map(b=>b.conditions[1].value_template)).size,36);
});
test('LEDs address explicit numeric 1-based slots with separate colors and brightness',()=>{
  const d=fixture();Object.assign(positionBinding(d,'r1h1').side,{slot:12,confirmed:true});Object.assign(d.buttons[0].side,{on:'#123456',brightness:33,watch:'light.test'});Object.assign(positionBinding(d,'r1h1').text,{slot:2,confirmed:true});Object.assign(d.buttons[0].text,{on:'#abcdef',brightness:67});
  const a=compile(d);const leds=a.actions[1].then;
  assert.deepEqual(JSON.parse(leds[0].then[0].data.payload).led_status,{buttons:[12],color:'#123456',brightness:33});
  assert.deepEqual(JSON.parse(leds[1].data.payload).led_status,{buttons:[2],color:'#abcdef',brightness:67});
  assert.equal(leds[0].then[0].data.retain,false);assert.equal(a.triggers.filter(t=>t.trigger==='state').length,1);
});
test('unassigned LED channels are never broadcast to all slots',()=>{const a=compile(fixture());assert.equal(a.actions.length,1);assert.ok(!JSON.stringify(a).includes('led_status'));});
test('rejects duplicate wires, duplicate LED assignments, and unverified outputs',()=>{
  const d=fixture();positionBinding(d,'r2h1').wire=0;Object.assign(positionBinding(d,'r1h1').side,{slot:1});Object.assign(positionBinding(d,'r2h1').text,{slot:1});
  const errors=validateDraft(d).join(' ');assert.match(errors,/wire 0 is already/);assert.match(errors,/assigned twice/);assert.match(errors,/confirm the observed/);
});
test('rejects invalid target, brightness and malformed custom actions',()=>{const d=fixture();d.buttons[0].actions.hold={kind:'dim',targets:['switch.test'],step:101};d.buttons[1].actions.single={kind:'custom',targets:[],service:'invalid',data:[]};assert.match(validateDraft(d).join(' '),/dimming requires/);assert.match(validateDraft(d).join(' '),/brightness must/);assert.match(validateDraft(d).join(' '),/JSON data/);});
test('hold dim is a single step per hardware report, without an unbounded repeat loop',()=>{const d=fixture();d.buttons[0].actions.hold={kind:'dim',targets:['light.test'],step:5};const seq=compile(d).actions[0].choose[0].sequence;assert.deepEqual(seq,[{action:'light.turn_on',target:{entity_id:['light.test']},data:{brightness_step_pct:-5,transition:0.3}}]);});
test('event decoder retains raw button ID and rejects other models, removed states and invalid IDs',()=>{
  const e={time_fired:'2026-11-28T12:00:00Z',data:{new_state:{entity_id:'event.control4',attributes:{model:'C4-KC120277',ieee:'0x000fff0000000001',button_id:1,button:'button_1',gesture:'press'}}}};
  assert.equal(eventFromState(e).wire,1);e.data.new_state.attributes.button_id=-1;assert.equal(eventFromState(e),null);assert.equal(eventFromState({data:{new_state:null}}),null);
});
test('discovery resolves unusual event entity names by device and IEEE',()=>{
  const ds=[{id:'device',name:'Living Room',model_id:'C4-KC120277',identifiers:[['mqtt','zigbee2mqtt_0x000fff0000000001']]}];
  const es=[{device_id:'device',entity_id:'event.mosquitto_broker_control4_events'}];
  const states=[{entity_id:es[0].entity_id,state:'now',attributes:{ieee:'0x000fff0000000001'}}];
  assert.equal(discover(ds,es,states)[0].eventEntity,es[0].entity_id);es[0].disabled_by='user';assert.equal(discover(ds,es,states)[0].ready,false);
});
