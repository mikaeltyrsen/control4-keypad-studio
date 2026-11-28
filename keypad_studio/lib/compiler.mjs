import {GESTURES} from './model.mjs';
import {normalizeDraft,layoutErrors,activeButtons,pieceFor,gestureEvent} from '../public/layout.mjs';
const entityRE = /^[a-z_]+\.[a-z0-9_]+$/;
const serviceRE = /^[a-z_]+\.[a-z0-9_]+$/;
export function validateDraft(d, {requireVerified = true} = {}) {
  try {d=normalizeDraft(d);} catch(e){return [e.message];}
  const errors = [];
  if (!/^0x[0-9a-f]{16}$/.test(d?.ieee ?? '')) errors.push('A supported keypad identity is required.');
  if (!/^event\.[a-z0-9_]+$/.test(d?.eventEntity ?? '')) errors.push('Select the keypad’s Control4 events entity.');
  errors.push(...layoutErrors(d,{complete:true}));
  const wires = new Set(), slots = new Set();
  activeButtons(d).forEach((b, i) => {
    const prefix = `Key ${i + 1}`;
    if (!Number.isInteger(b.wire) || b.wire < 0 || b.wire > 6) errors.push(`${prefix}: learn a physical event first.`);
    else if (wires.has(b.wire)) errors.push(`${prefix}: wire ${b.wire} is already assigned.`);
    wires.add(b.wire);
    if (requireVerified && !b.verified) errors.push(`${prefix}: physical event has not been verified.`);
    if (typeof b.label !== 'string' || !b.label.trim() || b.label.length > 48) errors.push(`${prefix}: label must be 1–48 characters.`);
    for (const g of Object.keys(GESTURES)) {
      const a = b.actions?.[g];
      if (!a || !['none','toggle','on','off','brightness','scene','custom','brighten','dim','volume_up','volume_down'].includes(a.kind)) { errors.push(`${prefix}: invalid ${g} action.`); continue; }
      if (!Array.isArray(a.targets) || a.targets.some(e => !entityRE.test(e))) {errors.push(`${prefix}: invalid entity target.`);continue;}
      if (a.kind !== 'none' && a.kind !== 'custom' && !a.targets?.length) errors.push(`${prefix}: choose targets for ${g}.`);
      if (['brightness','brighten','dim'].includes(a.kind) && a.targets?.some(e => !e.startsWith('light.'))) errors.push(`${prefix}: dimming requires light targets.`);
      if (a.kind === 'scene' && a.targets?.some(e => !e.startsWith('scene.'))) errors.push(`${prefix}: scene actions require scene targets.`);
      if (['volume_up','volume_down'].includes(a.kind) && a.targets.some(e=>!e.startsWith('media_player.'))) errors.push(`${prefix}: volume actions require media player targets.`);
      if (['brightness','brighten','dim'].includes(a.kind) && (!Number.isFinite(a.step) || a.step < 1 || a.step > 100)) errors.push(`${prefix}: brightness must be 1–100%.`);
      if (a.kind === 'custom' && a.rawData !== undefined) errors.push(`${prefix}: finish the ${g} custom JSON before applying.`);
      if (a.kind === 'custom' && (!serviceRE.test(a.service ?? '') || !a.data || typeof a.data !== 'object' || Array.isArray(a.data))) errors.push(`${prefix}: enter a service and JSON data object.`);
    }
    if (pieceFor(d,b.id).type === 'split') return;
    for (const name of ['side','text']) {
      const c = b[name];
      if (!c) { errors.push(`${prefix}: missing ${name} channel.`); continue; }
      if (c.slot !== null) {
        if (!Number.isInteger(c.slot) || c.slot < 1 || c.slot > 12) errors.push(`${prefix}: ${name} slot must be 1–12.`);
        if (slots.has(c.slot)) errors.push(`${prefix}: LED slot ${c.slot} is assigned twice.`);
        slots.add(c.slot);
        if (requireVerified && !c.confirmed) errors.push(`${prefix}: confirm the observed ${name} LED slot.`);
      }
      if (c.watch && !entityRE.test(c.watch)) errors.push(`${prefix}: invalid feedback entity.`);
      for (const f of ['on','off']) if (!/^#[0-9a-f]{6}$/i.test(c[f] ?? '')) errors.push(`${prefix}: invalid ${name} color.`);
      for (const f of ['brightness','offBrightness']) if (!Number.isFinite(c[f]) || c[f] < 0 || c[f] > 100) errors.push(`${prefix}: ${name} brightness must be 0–100%.`);
    }
  });
  return errors;
}
export function actionSequence(a) {
  if (a.kind === 'none') return [];
  const action = {toggle:'homeassistant.toggle',on:'homeassistant.turn_on',off:'homeassistant.turn_off',brightness:'light.turn_on',scene:'scene.turn_on',brighten:'light.turn_on',dim:'light.turn_on',volume_up:'media_player.volume_up',volume_down:'media_player.volume_down'}[a.kind] || a.service;
  const data = a.kind === 'custom' ? structuredClone(a.data) : a.kind === 'brightness' ? {brightness_pct:a.step} : ['brighten','dim'].includes(a.kind) ? {brightness_step_pct:a.step * (a.kind === 'dim' ? -1 : 1), transition:0.3} : {};
  return [{action, ...(a.targets.length ? {target:{entity_id:a.targets}} : {}), data}];
}
export function compile(d, options) {
  d=normalizeDraft(d);
  const errors = validateDraft(d, options);
  if (errors.length) throw new Error(errors.join('\n'));
  const id = `c4ks_${d.ieee.slice(2)}`;
  const topic = `control4/${d.ieee}/set`;
  const branches = [];
  const buttons=activeButtons(d);
  const eventTypes=new Set();
  buttons.forEach((b,i)=>{
    // A tap release precedes tap_known and bypasses the extension's shared-name
    // tap counter. Do not also match the later fast/native single confirmations.
    // Single and explicit tap-release actions can share one event: group them so
    // HA's first-matching choose branch does not silently drop either action.
    const byEvent=new Map();
    for(const g of Object.keys(GESTURES)){
      const sequence=actionSequence(b.actions[g]);if(!sequence.length)continue;
      const type=gestureEvent(b,g),group=byEvent.get(type)??{gestures:[],sequence:[]};
      group.gestures.push(g);group.sequence.push(...sequence);byEvent.set(type,group);
    }
    for(const [type,group] of byEvent){
      eventTypes.add(type);
      branches.push({alias:`Key ${i+1} · ${b.label} · ${group.gestures.join(' + ')}`,
        conditions:[{condition:'trigger',id:'key'},{condition:'template',value_template:`{{ trigger.to_state.attributes.get('button_id', -1) == ${b.wire} and trigger.to_state.attributes.get('event_type', '') == '${type}' }}`}],sequence:group.sequence});
    }
  });
  const ledActions = [];
  const watches = new Set();
  for (const [i,b] of buttons.entries()) for (const name of ['side','text']) {
    if (pieceFor(d,b.id).type === 'split') continue;
    const c = b[name];
    if (c.slot === null) continue;
    const paint = (on) => ({alias:`Key ${i+1} ${name} · slot ${c.slot}`,action:'mqtt.publish',data:{topic,retain:false,qos:0,payload:JSON.stringify({led_status:{buttons:[c.slot],color:on?c.on:c.off,brightness:on?c.brightness:c.offBrightness}})}});
    if (c.watch) {
      watches.add(c.watch);
      ledActions.push({if:[{condition:'state',entity_id:c.watch,state:'on'}],then:[paint(true)],else:[paint(false)]});
    } else ledActions.push(paint(true));
  }
  const triggers = [{trigger:'event.received',target:{entity_id:d.eventEntity},options:{event_type:eventTypes.size?[...eventTypes]:[GESTURES.tap_release]},id:'key'}];
  if (ledActions.length) {
    if (watches.size) triggers.push({trigger:'state',entity_id:[...watches],to:null,id:'feedback'});
    triggers.push({trigger:'homeassistant',event:'start',id:'feedback'}, {trigger:'event',event_type:'automation_reloaded',id:'feedback'},
      {trigger:'event.received',target:{entity_id:d.eventEntity},options:{event_type:['led_notification_end']},id:'feedback'});
  }
  // Tray settings stay in the local draft, not in automation variables (which HA renders).
  const savedConfig={...structuredClone(d),buttons:structuredClone(d.buttons.filter(b=>buttons.some(active=>active.id===b.id))),layout:{pieces:structuredClone(d.layout.pieces),parked:[]}};
  return {id,alias:`Keypad Studio · ${d.name}`,description:`${buttons.length} physical inputs matched by raw button_id. Single taps run on tap release unless that button has double/triple actions; those buttons use the native final count. Later confirmations never repeat an immediate single action. Hold actions step on each hardware hold repeat.`,
    mode:'parallel',max:30,trace:{stored_traces:30},
    variables:{c4ks_config:savedConfig}, triggers,conditions:[],
    actions:[{choose:branches}, ...(ledActions.length ? [{if:[{condition:'trigger',id:'feedback'}],then:ledActions}] : [])]};
}
