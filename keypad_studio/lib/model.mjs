export const GESTURES = {
  single: 'remote_button_short_press', double: 'remote_button_double_press',
  triple: 'remote_button_triple_press', hold: 'remote_button_long_press',
  release: 'remote_button_long_release', tap_release: 'remote_button_short_release'
};
export const channel = () => ({slot: null, confirmed: false, watch: '', on: '#a7d95a', off: '#182312', brightness: 75, offBrightness: 15});
export function newDraft(device) {
  return {version: 1, ieee: device.ieee, name: device.name, eventEntity: device.eventEntity,
    layout: 'grid', buttons: Array.from({length: 6}, (_, i) => ({
      label: `Button ${i + 1}`, wire: null, verified: false,
      actions: Object.fromEntries(Object.keys(GESTURES).map(g => [g, {kind: 'none', targets: [], data: {}, step: 10}])),
      side: channel(), text: {...channel(), on: '#eef2ed', brightness: 50}
    }))};
}
export function eventFromState(event) {
  const s = event?.data?.new_state;
  if (!s?.entity_id?.startsWith('event.') || !/^0x[0-9a-f]{16}$/i.test(s.attributes?.ieee ?? '')) return null;
  const a = s.attributes;
  if (a.model !== 'C4-KC120277' || !Number.isInteger(a.button_id) || a.button_id < 0 || a.button_id > 6) return null;
  return {entity: s.entity_id, ieee: a.ieee.toLowerCase(), wire: a.button_id, button: a.button,
    gesture: a.gesture, eventType: a.event_type, action: a.action, at: event.time_fired, raw: a};
}
export function discover(devices, entities, states) {
  const byId = new Map(states.map(s => [s.entity_id, s]));
  return devices.filter(d => d.model_id === 'C4-KC120277' || /configurable keypad/i.test(d.model ?? '')).flatMap(d => {
    const ieee = d.identifiers?.find(([domain, id]) => domain === 'mqtt' && /^zigbee2mqtt_0x[0-9a-f]{16}$/i.test(id))?.[1].replace('zigbee2mqtt_', '').toLowerCase();
    if (!ieee) return [];
    const eventEntity = entities.find(e => e.device_id === d.id && !e.disabled_by && e.entity_id.startsWith('event.') &&
      (e.unique_id?.startsWith('control4_') || byId.get(e.entity_id)?.attributes?.ieee?.toLowerCase() === ieee))?.entity_id;
    return [{id: d.id, ieee, name: d.name_by_user || d.name, model: 'C4-KC120277', eventEntity: eventEntity || '',
      ready: !!eventEntity, lastEvent: byId.get(eventEntity)?.state ?? null}];
  });
}
