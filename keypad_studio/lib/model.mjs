export {GESTURES,channel,createDraft as newDraft} from '../public/layout.mjs';
const SUPPORTED_MODELS = new Set(['C4-KC120277', 'C4-KD120']);
function keypadModel(device) {
  const model = device.model_id || device.model;
  if (SUPPORTED_MODELS.has(model)) return model;
  // Older MQTT registry entries may have only the extension's description.
  if (!device.model_id && /configurable keypad/i.test(device.model ?? '')) return 'C4-KC120277';
  return null;
}
export function eventFromState(event) {
  const s = event?.data?.new_state;
  if (!s?.entity_id?.startsWith('event.') || !/^0x[0-9a-f]{16}$/i.test(s.attributes?.ieee ?? '')) return null;
  const a = s.attributes;
  if (!SUPPORTED_MODELS.has(a.model) || !Number.isInteger(a.button_id) || a.button_id < 0 || a.button_id > 6) return null;
  return {entity: s.entity_id, ieee: a.ieee.toLowerCase(), wire: a.button_id, button: a.button,
    gesture: a.gesture, eventType: a.event_type, action: a.action, at: event.time_fired, raw: a};
}
export function discover(devices, entities, states) {
  const byId = new Map(states.map(s => [s.entity_id, s]));
  return devices.filter(d => !d.disabled_by && keypadModel(d)).flatMap(d => {
    const ieee = d.identifiers?.find(([domain, id]) => domain === 'mqtt' && /^zigbee2mqtt_0x[0-9a-f]{16}$/i.test(id))?.[1].replace('zigbee2mqtt_', '').toLowerCase();
    if (!ieee) return [];
    const eventEntity = entities.find(e => e.device_id === d.id && !e.disabled_by && e.entity_id.startsWith('event.') &&
      (e.unique_id?.toLowerCase() === `${ieee}_control4_event` || e.unique_id?.startsWith('control4_') || byId.get(e.entity_id)?.attributes?.ieee?.toLowerCase() === ieee))?.entity_id;
    return [{id: d.id, ieee, name: d.name_by_user || d.name, model: keypadModel(d), eventEntity: eventEntity || '',
      ready: !!eventEntity, lastEvent: byId.get(eventEntity)?.state ?? null}];
  });
}
