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

// Replay the generated event subscription and first-match choose routes. This
// checks the wire/event contract and duplicate execution without running devices.
function route(automation,wire,eventType){
  if(!automation.triggers.find(t=>t.id==='key').options.event_type.includes(eventType))return [];
  const branch=automation.actions[0].choose.find(b=>{
    const match=b.conditions[1].value_template.match(/== (\d+) and .* == '([^']+)'/);
    assert.ok(match,'every key branch must match an explicit raw wire and event type');
    return Number(match[1])===wire&&match[2]===eventType;
  });
  return branch?.sequence??[];
}
const scene=id=>({kind:'scene',targets:[`scene.${id}`],data:{}});
const tapEvents=['initial_switch_press','remote_button_short_release','remote_button_tap_known','remote_button_fast_short_press','remote_button_short_press'];
test('single-only scene fires on release exactly once across every tap confirmation',()=>{
  const d=fixture();d.buttons[0].actions.single=scene('relax');const a=compile(d);
  assert.deepEqual(a.triggers[0].options.event_type,['remote_button_short_release']);
  assert.deepEqual(tapEvents.map(e=>route(a,0,e).length),[0,1,0,0,0]);
  assert.deepEqual(route(a,0,'remote_button_short_release')[0].target.entity_id,['scene.relax']);
});
for(const counted of ['double','triple'])test(`${counted} action delays only its own button and excludes early singles`,()=>{
  const d=fixture();d.buttons[0].actions.single=scene('single');d.buttons[0].actions[counted]=scene(counted);
  d.buttons[1].actions.single=scene('immediate');const a=compile(d);
  assert.deepEqual(tapEvents.map(e=>route(a,0,e).length),[0,0,0,0,1]);
  assert.deepEqual(tapEvents.map(e=>route(a,1,e).length),[0,1,0,0,0]);
  const final=`remote_button_${counted}_press`;
  const repeatedTaps=tapEvents.slice(0,3).concat(tapEvents.slice(0,3),['remote_button_fast_double_press',final]);
  assert.deepEqual(repeatedTaps.flatMap(e=>route(a,0,e)).map(s=>s.target.entity_id),[[`scene.${counted}`]]);
});
test('hold and hold release keep singles immediate without firing singles during a hold',()=>{
  const d=fixture(),b=d.buttons[0];b.actions.single=scene('tap');b.actions.hold={kind:'dim',targets:['light.test'],step:5};b.actions.release=scene('released');const a=compile(d);
  assert.equal(route(a,0,'remote_button_short_release')[0].action,'scene.turn_on');
  const hold=['initial_switch_press','remote_button_long_press','remote_button_long_press','remote_button_long_release'];
  const fired=hold.flatMap(e=>route(a,0,e));assert.equal(fired.length,3);assert.deepEqual(fired.map(s=>s.target.entity_id),[['light.test'],['light.test'],['scene.released']]);
});
test('explicit tap release and immediate single both execute once instead of shadowing each other',()=>{
  const d=fixture();d.buttons[0].actions.single=scene('single');d.buttons[0].actions.tap_release=scene('tap_release');const a=compile(d);
  assert.equal(a.actions[0].choose.length,1);
  assert.deepEqual(tapEvents.flatMap(e=>route(a,0,e)).map(s=>s.target.entity_id),[['scene.single'],['scene.tap_release']]);
});
test('removing the last multi-tap action restores immediate timing despite retained field values',()=>{
  const d=fixture(),b=d.buttons[0];b.actions.single=scene('single');b.actions.double=scene('double');b.actions.triple=scene('triple');
  b.actions.double.kind='none';assert.equal(route(compile(d),0,'remote_button_short_release').length,0);
  b.actions.triple.kind='none';const a=compile(JSON.parse(JSON.stringify(d)));
  assert.equal(route(a,0,'remote_button_short_release').length,1);assert.equal(route(a,0,'remote_button_short_press').length,0);
});
test('rapid taps on paired-name wires execute independently once per tap',()=>{
  const d=fixture();d.buttons[0].actions.single=scene('zero');d.buttons[1].actions.single=scene('one');const a=compile(d);
  const events=[[0,'initial_switch_press'],[1,'initial_switch_press'],[0,'remote_button_short_release'],[1,'remote_button_short_release'],[1,'remote_button_tap_known'],[1,'remote_button_fast_double_press'],[0,'remote_button_short_press'],[1,'remote_button_short_press']];
  assert.deepEqual(events.flatMap(([w,e])=>route(a,w,e)).map(s=>s.target.entity_id),[['scene.zero'],['scene.one']]);
});
