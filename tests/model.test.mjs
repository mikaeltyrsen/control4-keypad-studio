import test from 'node:test';
import assert from 'node:assert/strict';
import {discover,eventFromState,newDraft} from '../keypad_studio/lib/model.mjs';
import {normalizeDraft} from '../keypad_studio/public/layout.mjs';

const ieee='0x000fff0000000002';
const device=(model='C4-KD120')=>({id:'keypad',name:'New keypad',model_id:model,model:'Control4 Keypad dimmer (untested)',identifiers:[['mqtt',`zigbee2mqtt_${ieee}`]]});
const entity=()=>({device_id:'keypad',entity_id:'event.broker_control4_events_2',unique_id:`${ieee}_control4_event`});

for(const model of ['C4-KD120','C4-KC120277'])test(`${model} is discovered before its first event`,()=>{
  const e=entity(),states=[{entity_id:e.entity_id,state:'unknown',attributes:{event_types:['remote_button_short_release']}}];
  const [found]=discover([device(model)],[e],states);
  assert.equal(found.model,model);assert.equal(found.eventEntity,e.entity_id);assert.equal(found.ready,true);
  assert.equal(found.lastEvent,'unknown');
  assert.equal(normalizeDraft(newDraft(found)).model,model);
  assert.equal(discover([device(model)],[e],[])[0].ready,true);
});

test('discovery does not attach another device event or mismatched IEEE',()=>{
  assert.equal(discover([device()],[{...entity(),device_id:'other'}],[])[0].ready,false);
  assert.equal(discover([device()],[{...entity(),unique_id:'0x000fff0000000003_control4_event'}],[])[0].ready,false);
});
test('disabled devices and disabled event entities are not offered as ready',()=>{
  assert.deepEqual(discover([{...device(),disabled_by:'user'}],[entity()],[]),[]);
  assert.equal(discover([device()],[{...entity(),disabled_by:'user'}],[])[0].ready,false);
});
test('unsupported dimmers, variants and non-MQTT devices are excluded',()=>{
  for(const model of ['C4-APD120','C4-KD277','C4-KD240','C4-SW120'])assert.deepEqual(discover([device(model)],[entity()],[]),[]);
  assert.deepEqual(discover([{...device(),identifiers:[['control4',ieee]]}],[entity()],[]),[]);
});
test('legacy registry descriptions and direct model names still work',()=>{
  assert.equal(discover([{...device(),model_id:undefined,model:'Control4 Configurable Keypad'}],[entity()],[])[0].model,'C4-KC120277');
  assert.equal(discover([{...device(),model_id:undefined,model:'C4-KD120'}],[entity()],[])[0].model,'C4-KD120');
});
test('KD120 input decoding preserves raw wires and excludes auxiliary inputs',()=>{
  const event=wire=>({data:{new_state:{entity_id:entity().entity_id,attributes:{ieee,model:'C4-KD120',button_id:wire,event_type:'remote_button_short_release'}}}});
  for(let wire=0;wire<=6;wire++)assert.equal(eventFromState(event(wire)).wire,wire);
  for(const wire of [-1,7,8,'1',null])assert.equal(eventFromState(event(wire)),null);
  const unsupported=event(0);unsupported.data.new_state.attributes.model='C4-APD120';
  assert.equal(eventFromState(unsupported),null);
});
