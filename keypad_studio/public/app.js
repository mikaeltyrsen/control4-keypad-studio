const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const gestures={single:'Single',double:'Double',triple:'Triple',hold:'Hold',release:'Hold release',tap_release:'Tap release'};
const kinds={none:'Do nothing',toggle:'Toggle targets',on:'Turn on',off:'Turn off',brightness:'Set brightness',scene:'Activate scene',brighten:'Brighten one step',dim:'Dim one step',custom:'Custom service'};
let draft,selected=0,gesture='single',entities=[],services=[],devices=[],connection={},csrf='',configHash=null,view='studio',learnKey=null,events=[],dirty=false;
let jsonInvalid=false;
async function api(route,body) {
  const response=await fetch(`api/${route}`,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Studio-Token':csrf},body:JSON.stringify(body)});
  const data=await response.json();if(!response.ok)throw new Error(data.error||'Request failed');return data;
}
function error(e){$('#error').textContent=e.message||String(e);$('#error').hidden=false;}
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('show');setTimeout(()=>$('#toast').classList.remove('show'),3000);}
async function run(fn){$('#error').hidden=true;try{await fn();}catch(e){error(e);}}
function changed(){dirty=true;$('#configPreview').textContent='Settings changed. Generate configuration to refresh this review.';renderKeys();updateSave();}
function updateSave(){$('#saveBtn').disabled=!connection.connected||!draft||jsonInvalid||draft.buttons.some(b=>!b.verified||b.wire===null);}
function status(s){connection={...connection,...s};$('#connectionBadge').textContent=s.connected?'HA API connected':s.preview?'Offline preview':'Disconnected';$('#connectionFoot').textContent=$('#connectionBadge').textContent;
  $('#notice').textContent=s.connected?'Home Assistant API connected. Learn all six keys before saving. No automation has been saved by this session.':s.preview?'Offline preview — settings work locally. Device discovery, live events and automation saving need a Home Assistant connection.':'Home Assistant is disconnected. Live verification and saving are unavailable.';updateSave();}
function setView(next){view=next;for(const v of ['studio','events','automation'])$(`#${v}View`).hidden=v!==next;$$('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===next));if(next==='events')renderMapping();}
async function loadDevice(ieee){learnKey=null;jsonInvalid=false;const data=await api(`draft?ieee=${ieee}`);draft=data.draft;configHash=data.hash;selected=0;dirty=false;render();}
async function refresh(){const data=await api('discover');devices=data.devices;entities=data.entities;services=data.services;
  $('#deviceSelect').innerHTML=devices.length?devices.map(d=>`<option value="${esc(d.ieee)}">${esc(d.name)}</option>`).join(''):'<option>No supported keypads found</option>';
  if(draft&&devices.some(d=>d.ieee===draft.ieee))$('#deviceSelect').value=draft.ieee;
  else if(devices.length)await loadDevice(devices[0].ieee);
  if(!devices.length){draft=null;$('#editor').innerHTML='<p>No C4-KC120277 device was found in the MQTT device registry.</p>';$('#keyGrid').innerHTML='';updateSave();}}
function render(){if(!draft)return;$('#layoutSelect').value=draft.layout;$('#deviceInfo').textContent=`C4-KC120277 · ${draft.ieee} · ${draft.eventEntity||'No Control4 event entity discovered'}`;
  $('#automationName').textContent=`Keypad Studio · ${draft.name}`;renderKeys();renderEditor();renderMapping();updateSave();}
function renderKeys(){if(!draft)return;$('#keyGrid').classList.toggle('stack',draft.layout==='stack');$('#keyGrid').innerHTML=draft.buttons.map((b,i)=>`<button class="key ${i===selected?'selected':''}" data-key="${i}" aria-pressed="${i===selected}" aria-label="Key ${i+1}: ${esc(b.label)}" style="--side:${esc(b.side.on)};--label:${esc(b.text.on)}"><span class="key-num">KEY ${String(i+1).padStart(2,'0')}</span><span class="key-content"><span class="key-name" style="opacity:${b.text.brightness/100}">${esc(b.label)}</span><span class="key-sub">${esc(kinds[b.actions.single.kind])}</span></span><i class="side-led" style="opacity:${b.side.brightness/100}"></i></button>`).join('');}
function selectKey(i){if(jsonInvalid)throw new Error('Fix the custom JSON data before changing keys.');selected=i;renderKeys();renderEditor();}
function entityOptions(current,emptyLabel='Choose an entity…'){const list=[...entities];if(current&&!list.some(e=>e.id===current))list.push({id:current,name:current});return `<option value="">${emptyLabel}</option>`+list.map(e=>`<option value="${esc(e.id)}" ${e.id===current?'selected':''}>${esc(e.name)} · ${esc(e.id)}</option>`).join('');}
function renderEditor(){if(!draft)return;const b=draft.buttons[selected],a=b.actions[gesture];$('#editorTitle').textContent=`Key ${selected+1} setup`;$('#wireBadge').textContent=b.verified?`Verified wire ${b.wire}`:'Event not learned';
  $('#editor').innerHTML=`<div class="field"><label for="labelInput">Button label</label><input id="labelInput" maxlength="48" value="${esc(b.label)}"></div>
  <div class="section"><div class="section-title"><strong>Press actions</strong><span>Independent for each gesture</span></div><div class="press-tabs">${Object.entries(gestures).map(([g,name])=>`<button data-gesture="${g}" class="${g===gesture?'active':''}" aria-pressed="${g===gesture}">${name}</button>`).join('')}</div>
  <div class="field actionfield"><label for="actionKind">${gestures[gesture]} action${gesture==='hold'?' · each hold report':''}</label><select id="actionKind">${Object.entries(kinds).map(([k,n])=>`<option value="${k}" ${a.kind===k?'selected':''}>${n}</option>`).join('')}</select></div>
  ${a.kind!=='none'?`<div class="section-title targettitle"><strong>Targets</strong></div><div id="targets">${a.targets.map(id=>`<div class="target-row"><span>${esc(entities.find(e=>e.id===id)?.name||id)}<small>${esc(id)}</small></span><button class="remove" data-remove="${esc(id)}" aria-label="Remove ${esc(id)}">×</button></div>`).join('')}</div><div class="field actionfield"><label for="addTarget">Add target</label><select id="addTarget">${entityOptions('')}</select></div><div class="field actionfield"><label for="manualTarget">Entity ID (for targets not listed)</label><div class="inline"><input id="manualTarget" placeholder="light.living_room"><button id="manualAdd" class="btn small">Add</button></div></div>`:''}
  ${['brightness','brighten','dim'].includes(a.kind)?`<div class="field actionfield"><label for="step">${a.kind==='brightness'?'Brightness':'Step per report'} (%)</label><input type="number" min="1" max="100" id="step" value="${a.step}"></div>`:''}
  ${a.kind==='custom'?`<div class="field actionfield"><label for="service">Home Assistant service</label><input id="service" list="services" value="${esc(a.service||'')}" placeholder="light.turn_on"><datalist id="services">${services.map(s=>`<option value="${esc(s)}"></option>`).join('')}</datalist><label for="customData">Service data · JSON object</label><textarea id="customData" rows="5">${esc(JSON.stringify(a.data,null,2))}</textarea></div>`:''}
  ${gesture==='hold'?'<p class="muted smalltext">Brighten / dim steps once per hardware hold report. There is no background ramp to leave running after release.</p>':''}</div>
  <div class="section"><div class="section-title"><strong>LED feedback</strong><span>Separate output channels</span></div><div class="led-row">${renderChannel('side','Side indicator',b.side)}${renderChannel('text','Colored text',b.text)}</div><p class="muted smalltext">Unassigned channels are visual previews only. Leave text unassigned if the hardware only supports the shared backlight.</p></div>
  <div class="bottom-actions"><span class="hint">${b.verified?`Raw button_id ${b.wire} · independent physical input`:'Learn this physical key before saving.'}</span><button class="btn small" id="learnSelected">${learnKey===selected?'Waiting for press…':'Learn next press'}</button></div>`;
  $('#labelInput').oninput=e=>{b.label=e.target.value;changed();};
  $$('[data-gesture]').forEach(btn=>btn.onclick=()=>run(()=>{if(jsonInvalid)throw new Error('Fix the custom JSON first.');gesture=btn.dataset.gesture;renderEditor();}));
  $('#actionKind').onchange=e=>{a.kind=e.target.value;jsonInvalid=false;changed();renderEditor();};
  const add=id=>{if(!/^[a-z_]+\.[a-z0-9_]+$/.test(id))throw new Error('Enter a valid entity ID.');if(!a.targets.includes(id))a.targets.push(id);changed();renderEditor();};
  if($('#addTarget'))$('#addTarget').onchange=e=>run(()=>{if(e.target.value)add(e.target.value);});
  if($('#manualAdd'))$('#manualAdd').onclick=()=>run(()=>add($('#manualTarget').value.trim()));
  $$('[data-remove]').forEach(btn=>btn.onclick=()=>{a.targets=a.targets.filter(id=>id!==btn.dataset.remove);changed();renderEditor();});
  if($('#step'))$('#step').oninput=e=>{a.step=Number(e.target.value);changed();};
  if($('#service'))$('#service').oninput=e=>{a.service=e.target.value;changed();};
  if($('#customData'))$('#customData').oninput=e=>{try{const v=JSON.parse(e.target.value);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();a.data=v;jsonInvalid=false;e.target.setCustomValidity('');}catch{jsonInvalid=true;e.target.setCustomValidity('Enter a JSON object');}changed();};
  $$('[data-channel]').forEach(el=>el[el.type==='number'||el.type==='color'?'oninput':'onchange']=()=>{const c=b[el.dataset.channel],field=el.dataset.field;c[field]=el.type==='checkbox'?el.checked:el.type==='number'||field==='slot'?(el.value===''?null:Number(el.value)):el.value;if(field==='slot')c.confirmed=false;changed();if(field==='slot')renderEditor();});
  $('#learnSelected').onclick=()=>run(()=>armLearn(selected));
  $$('[data-test-led]').forEach(btn=>btn.onclick=()=>run(async()=>{const c=b[btn.dataset.testLed];const r=await api('test-led',{ieee:draft.ieee,slot:c.slot});toast(r.message);}));
}
function renderChannel(name,title,c){return `<div class="led-box"><div class="led-head"><div class="led-icon ${name==='text'?'text':''}">${name==='text'?'Aa':'▮'}</div><strong>${title}</strong></div>
  <div class="field"><label for="${name}Slot">Output slot</label><select id="${name}Slot" data-channel="${name}" data-field="slot"><option value="">Unassigned</option>${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${c.slot===i+1?'selected':''}>LED slot ${i+1}</option>`).join('')}</select></div>
  ${c.slot!==null?`<button class="btn small actionfield" data-test-led="${name}" ${connection.connected?'':'disabled'}>Identify slot · 3 seconds</button><label class="check"><input type="checkbox" data-channel="${name}" data-field="confirmed" ${c.confirmed?'checked':''}> I observed this output</label>`:''}
  <div class="field actionfield"><label for="${name}Watch">Follow entity state</label><select id="${name}Watch" data-channel="${name}" data-field="watch">${entityOptions(c.watch,'Always use ON color')}</select></div>
  <div class="field-grid actionfield">${[['on','ON color'],['off','OFF color']].map(([f,label])=>`<div class="field"><label for="${name}${f}">${label}</label><input type="color" id="${name}${f}" value="${esc(c[f])}" data-channel="${name}" data-field="${f}"></div>`).join('')}</div>
  <div class="field-grid actionfield">${[['brightness','ON %'],['offBrightness','OFF %']].map(([f,label])=>`<div class="field"><label for="${name}${f}">${label}</label><input type="number" min="0" max="100" id="${name}${f}" value="${c[f]}" data-channel="${name}" data-field="${f}"></div>`).join('')}</div></div>`;}
function armLearn(i){if(!connection.connected)throw new Error('Live learning needs a Home Assistant connection. See README for installation or local connection settings.');learnKey=i;selected=i;renderEditor();renderMapping();toast(`Press physical key ${i+1} once.`);}
function renderMapping(){if(!draft)return;$('#mappingGrid').innerHTML=draft.buttons.map((b,i)=>`<div class="mapping-row"><strong>Key ${i+1} · ${esc(b.label)}</strong><span>${b.verified?`Verified raw wire ${b.wire}`:'Not learned'}</span><button class="btn small" data-learn="${i}">${learnKey===i?'Waiting for press…':'Learn next press'}</button></div>`).join('');$$('[data-learn]').forEach(btn=>btn.onclick=()=>run(()=>armLearn(Number(btn.dataset.learn))));}
async function receive(e){if(!draft||e.ieee!==draft.ieee)return;events.unshift(e);events=events.slice(0,50);$('#eventCount').textContent=`${connection.eventsReceived=(connection.eventsReceived||0)+1} events this session`;
  $('#eventLog').innerHTML=events.map(v=>`<details><summary><time>${esc(new Date(v.at).toLocaleTimeString())}</time> <b>Wire ${v.wire}</b> · ${esc(v.gesture)} <span class="muted">${esc(v.button)}</span></summary><pre>${esc(JSON.stringify(v.raw,null,2))}</pre></details>`).join('');
  if(learnKey!==null&&e.gesture==='press'){
    const i=learnKey;learnKey=null;
    if(draft.buttons.some((b,j)=>j!==i&&b.wire===e.wire))throw new Error(`Wire ${e.wire} is already assigned to another key. Press a different physical key.`);
    await api('learn',{ieee:draft.ieee,wire:e.wire});draft.buttons[i].wire=e.wire;draft.buttons[i].verified=true;changed();renderEditor();renderMapping();toast(`Key ${i+1} verified: wire ${e.wire}`);
  }
}
async function saveDraft(){if(jsonInvalid)throw new Error('Fix the custom JSON first.');if(!draft)throw new Error('Select a keypad first.');await api('draft',{draft,hash:configHash});dirty=false;toast('Local draft saved.');}
async function review(){if(jsonInvalid)throw new Error('Fix the custom JSON first.');const result=await api('compile',{draft});$('#configPreview').textContent=JSON.stringify(result.automation,null,2);return result.automation;}
$$('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
$('#keyGrid').onclick=e=>run(()=>{const b=e.target.closest('[data-key]');if(b)selectKey(Number(b.dataset.key));});
$('#layoutSelect').onchange=e=>{draft.layout=e.target.value;changed();};
$('#deviceSelect').onchange=e=>run(async()=>{if(dirty)await saveDraft();await loadDevice(e.target.value);});
$('#refreshBtn').onclick=()=>run(refresh);$('#listenBtn').onclick=()=>setView('events');
$('#clearEvents').onclick=()=>{events=[];$('#eventLog').textContent='Event log cleared.';};
$('#draftBtn').onclick=()=>run(saveDraft);$('#reviewBtn').onclick=()=>run(review);
$('#saveBtn').onclick=()=>run(async()=>{const btn=$('#saveBtn');btn.disabled=true;try{await review();const result=await api('save',{draft,expectedHash:configHash});configHash=result.hash;dirty=false;$('#saveResult').textContent=`Saved and read back from Home Assistant: ${result.id}. Open Settings → Automations to review and enable it.`;$('#notice').textContent='Automation saved and verified by read-back. Live event monitoring remains active.';setView('automation');toast('Automation saved to Home Assistant.');}finally{updateSave();}});
$('#reloadBtn').onclick=()=>run(async()=>{const result=await api(`automation?ieee=${draft.ieee}`);if(!result.config)throw new Error('No Studio automation has been saved for this keypad.');if(dirty)await saveDraft();const loaded=result.config.variables?.c4ks_config;if(!loaded)throw new Error('The saved automation has no Studio settings.');draft=loaded;configHash=result.hash;dirty=false;render();$('#configPreview').textContent=JSON.stringify(result.config,null,2);toast('Saved Studio settings loaded. Manual action edits remain in the review; regenerating replaces them.');});
$('#exportBtn').onclick=()=>run(()=>{if(jsonInvalid)throw new Error('Fix the custom JSON first.');const url=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`keypad-studio-${draft.ieee}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$('#importFile').onchange=e=>run(async()=>{const imported=JSON.parse(await e.target.files[0].text());if(imported.version!==1||imported.ieee!==draft.ieee||imported.buttons?.length!==6)throw new Error('Import must contain six keys for this selected keypad.');if(dirty)await saveDraft();for(const b of imported.buttons){b.verified=false;for(const n of ['side','text'])b[n].confirmed=false;}draft=imported;jsonInvalid=false;changed();render();toast('Imported. Verify physical inputs and LED assignments before saving.');});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
await run(async()=>{const s=await api('status');csrf=s.csrf;status(s);await refresh();const stream=new EventSource('api/events');stream.addEventListener('status',e=>status(JSON.parse(e.data)));stream.addEventListener('key',e=>run(()=>receive(JSON.parse(e.data))));stream.onerror=()=>status({connected:false,preview:connection.preview});});
