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

// Enabling attaches the triggers; never call automation.trigger to test a save.
// Resolve the entity by config ID, so renamed automation entities still work.
export async function enableAutomation(ha, id, {attempts=12, pause=()=>new Promise(resolve=>setTimeout(resolve,250))}={}) {
  try {
    for(let i=0;i<attempts;i++){
      const states=await ha.rest('states');
      const entity=states?.find(s=>s.entity_id?.startsWith('automation.')&&s.attributes?.id===id);
      if(entity&&['on','off'].includes(entity.state)){
        await ha.rest('services/automation/turn_on',{method:'POST',body:{entity_id:entity.entity_id}});
        const verified=await ha.rest(`states/${entity.entity_id}`);
        if(verified?.state==='on'&&verified.attributes?.id===id)return {enabled:true,entityId:entity.entity_id};
      }
      if(i<attempts-1)await pause();
    }
    return {enabled:false,enableError:'The configuration was saved, but Home Assistant did not confirm it is enabled. Check the automation in Home Assistant, including its entity Enabled setting, then apply again.'};
  }catch(error){return {enabled:false,enableError:`The configuration was saved, but enabling could not be verified: ${error.message}`};}
}
