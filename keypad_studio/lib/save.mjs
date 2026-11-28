import {createHash} from 'node:crypto';
export function hash(value) {return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');}
function canonical(v) {return Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;}
export async function saveAutomation(ha, automation, {expectedHash = null, backup = async()=>{}} = {}) {
  const path = `config/automation/config/${automation.id}`;
  const existing = await ha.rest(path);
  if (existing && (!existing.variables?.c4ks_config || hash(existing) !== expectedHash)) throw new Error('Automation changed or was not created by Studio. Reload its configuration before saving.');
  if (!existing && expectedHash) throw new Error('Automation was removed. Reload before saving.');
  if (existing) await backup(existing);
  await ha.rest(path,{method:'POST',body:automation});
  const saved = await ha.rest(path);
  if (!saved || hash(saved) !== hash(automation)) throw new Error('Write completed but read-back differed. Inspect the HA automation before retrying.');
  return {id:automation.id,hash:hash(saved),config:saved};
}
