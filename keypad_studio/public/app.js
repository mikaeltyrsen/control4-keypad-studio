import {DraftAutosave} from './autosave.mjs';
import {enhanceSelects} from './selects.js';
import {previewLayout} from './drag-preview.mjs';
import {TYPES,normalizeDraft,activeButtons,usedRows,pieceFor,editLayout,ALL_POSITIONS,physicalPositions,positionName,positionBinding,setPositionBinding,learnPosition,waitsForTapCount} from './layout.mjs';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const gestures={single:'Single',double:'Double',triple:'Triple',hold:'Hold',release:'Hold release',tap_release:'Tap release'};
const kinds={none:'Do nothing',toggle:'Toggle targets',on:'Turn on',off:'Turn off',brightness:'Set brightness',scene:'Activate scene',brighten:'Brighten one step',dim:'Dim one step',volume_down:'Volume down',volume_up:'Volume up',custom:'Custom service'};
let draft,selected=0,gesture='single',entities=[],services=[],devices=[],connection={},csrf='',configHash=null,view='studio',learnKey=null,events=[],dirty=false;
let jsonInvalid=false,autosaver=null,storageNamespace='',loadingDevice=0;
const browserStorage={getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value),removeItem:key=>localStorage.removeItem(key)};
let drag=null,suppressClick=false,setupPosition=null,learnQueue=[],learningGeneration=0,learningBusy=false;
function cancelLearning(){learnKey=null;learnQueue=[];learningBusy=false;learningGeneration++;}
async function api(route,body) {
  const request=()=>fetch(`api/${route}`,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Studio-Token':csrf},body:JSON.stringify(body)});
  let response=await request();
  if(response.status===403&&route==='draft'){
    const fresh=await fetch('api/status');if(fresh.ok){csrf=(await fresh.json()).csrf;response=await request();}
  }
  const data=await response.json();if(!response.ok){const error=new Error(data.error||'Request failed');error.status=response.status;throw error;}return data;
}
function error(e){$('#error').textContent=e.message||String(e);$('#error').hidden=false;}
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('show');setTimeout(()=>$('#toast').classList.remove('show'),3000);}
async function run(fn){$('#error').hidden=true;try{await fn();}catch(e){error(e);}}
function changed(){dirty=true;autosaver?.edit({draft,hash:configHash});$('#configPreview').textContent='Settings changed. Generate configuration to refresh this review.';renderKeys();updateSave();}
function draftStatus(state){if(state.ieee!==draft?.ieee)return;dirty=state.pending;const el=$('#draftStatus');el.textContent=state.conflict?'Conflicting edits':state.error?(state.browserSaved?'Saved in browser · retrying':'Not saved · retrying'):state.pending?'Saving…':'All changes saved';el.title=state.error||'Draft changes save automatically. Apply automation to update Home Assistant.';el.dataset.state=state.conflict||state.error?'error':state.pending?'pending':'saved';$('#draftConflict').hidden=!state.conflict;}
function hasUnfinishedJSON(){return draft&&activeButtons(draft).some(b=>Object.values(b.actions).some(a=>a.kind==='custom'&&a.rawData!==undefined));}
function updateSave(){$('#saveBtn').disabled=!connection.connected||!draft||jsonInvalid||hasUnfinishedJSON()||usedRows(draft)!==6||activeButtons(draft).some(b=>!b.verified||b.wire===null);}
function status(s){connection={...connection,...s};
  if(!s.connected)cancelLearning();if(draft)renderMapping();$('#notice').hidden=!!s.connected;$('#notice').textContent=s.connected?'':s.preview?'Offline preview — settings work locally. Device discovery, live events and automation saving need a Home Assistant connection.':'Home Assistant is disconnected. Live verification and saving are unavailable.';updateSave();}
function setView(next){if(next!=='events')cancelLearning();view=next;for(const v of ['studio','events','automation'])$(`#${v}View`).hidden=v!==next;$$('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===next));if(next==='events')renderMapping();}
async function loadDevice(ieee){
  const generation=++loadingDevice;const data=await api(`draft?ieee=${ieee}`);if(generation!==loadingDevice)return;
  const restored=autosaver.open(ieee,data);draft=normalizeDraft(restored.draft);configHash=restored.hash;
  cancelLearning();setupPosition=null;jsonInvalid=false;selected=firstActiveIndex();dirty=autosaver.pending(ieee);
  try{browserStorage.setItem(storageNamespace+':last-keypad',ieee);}catch{}
  if(![...$('#deviceSelect').options].some(option=>option.value===ieee))$('#deviceSelect').add(new Option(draft.name,ieee));
  $('#deviceSelect').value=ieee;render();autosaver.report(autosaver.entries.get(ieee));
  if(restored.recovered)toast('Restored your latest edits.');
}
async function refresh(){const data=await api('discover');devices=data.devices;entities=data.entities;services=data.services;
  $('#deviceSelect').innerHTML=devices.length?devices.map(d=>`<option value="${esc(d.ieee)}">${esc(d.name)}</option>`).join(''):'<option>No supported keypads found</option>';
  if(draft&&devices.some(d=>d.ieee===draft.ieee))$('#deviceSelect').value=draft.ieee;
  else if(devices.length)await loadDevice(devices[0].ieee);
  if(!devices.length&&!draft){draft=null;$('#editor').innerHTML='<p>No supported Control4 keypad was found in the MQTT device registry.</p>';$('#keyGrid').innerHTML='';updateSave();}}
function render(){if(!draft)return;$('#deviceInfo').textContent=`${devices.find(d=>d.ieee===draft.ieee)?.model||draft.model||'C4-KC120277'} · ${draft.ieee} · ${draft.eventEntity||'No Control4 event entity discovered'}`;
  $('#automationName').textContent=`Keypad Studio · ${draft.name}`;renderKeys();renderEditor();renderMapping();updateSave();}
function firstActiveIndex(){const b=activeButtons(draft)[0];return b?draft.buttons.findIndex(x=>x.id===b.id):-1;}
function cap(b,part=''){
  const i=draft.buttons.indexOf(b);
  return `<button class="key physical-key ${i===selected?'selected':''} ${part?'split-key':''}" data-key="${i}" aria-pressed="${i===selected}" aria-label="${esc(b.label)}${part?' · '+part:''}" style="--side:${part?'transparent':esc(b.side.on)};--label:${part?'#656b73':esc(b.text.on)}"><span class="key-content"><span class="key-name" style="opacity:${part?1:b.text.brightness/100}">${part?`<span class="chevron ${part}" aria-hidden="true"></span><span class="split-caption">${esc(b.label)}</span>`:esc(b.label)}</span></span>${part?'':`<i class="side-led" style="opacity:${b.side.brightness/100}"></i>`}</button>`;
}
function renderKeys(){
  if(!draft)return;
  let row=1;
  $('#keyGrid').innerHTML=draft.layout.pieces.map((p,i)=>{
    const start=p.type==='split'?6:row;row=start+TYPES[p.type].rows;
    const buttons=p.buttonIds.map(id=>draft.buttons.find(b=>b.id===id));
    return `<div class="layout-piece ${p.type==='split'?'split-piece':''}" data-piece="${p.id}" style="grid-row:${start} / span ${TYPES[p.type].rows}"><div class="insert-target" data-drop-index="${i}" aria-hidden="true"></div><button class="piece-grip" data-drag-piece="${p.id}" aria-label="Move ${esc(buttons.map(b=>b.label).join(' / '))}" title="Drag to reorder; use the editor arrows for keyboard movement">⠿</button>${buttons.map((b,j)=>cap(b,p.type==='split'?(j===0?'down':'up'):'')).join('')}<div class="insert-target after" data-drop-index="${i+1}" aria-hidden="true"></div></div>`;
  }).join('');
  const normalRows=draft.layout.pieces.filter(p=>p.type!=='split').reduce((n,p)=>n+TYPES[p.type].rows,0);
  const limit=draft.layout.pieces.some(p=>p.type==='split')?5:6;
  for(let r=normalRows+1;r<=limit;r++)$('#keyGrid').insertAdjacentHTML('beforeend',`<div class="empty-slot" data-drop-index="${draft.layout.pieces.filter(p=>p.type!=='split').length}" style="grid-row:${r}"><span>Drop a button</span></div>`);
  $('#layoutCount').textContent=`${activeButtons(draft).length} inputs`;
  $('#spaceCount').textContent=`${usedRows(draft)} of 6 height units filled`;
  $('#clearLayout').disabled=!draft.layout.pieces.length;
  $('#trayCount').textContent=`${draft.layout.parked.length} saved pieces`;
  $('#trayItems').innerHTML=draft.layout.parked.length?draft.layout.parked.map(p=>`<div class="tray-piece"><button class="tray-grip" data-drag-tray="${p.id}" aria-label="Drag ${esc(p.buttonIds.map(id=>draft.buttons.find(b=>b.id===id).label).join(' / '))} from tray">⠿</button><span><strong>${esc(p.buttonIds.map(id=>draft.buttons.find(b=>b.id===id).label).join(' / '))}</strong><small>${TYPES[p.type].name}</small></span><button class="btn small" data-restore="${p.id}">Place</button><button class="btn small" data-delete-piece="${p.id}" aria-label="Delete ${esc(p.buttonIds.map(id=>draft.buttons.find(b=>b.id===id).label).join(' / '))}">${p.type==='split'?'Delete pair':'Delete'}</button></div>`).join(''):'<p class="muted smalltext">Drop a button here to keep its settings for later.</p>';
}
function changeLayout(op){
  if(jsonInvalid)throw new Error('Fix the custom JSON before changing the layout.');
  const selectedId=draft.buttons[selected]?.id;
  draft=editLayout(draft,op);cancelLearning();
  selected=activeButtons(draft).some(b=>b.id===selectedId)?draft.buttons.findIndex(b=>b.id===selectedId):firstActiveIndex();
  if(op.kind==='add'||op.kind==='restore'){const p=op.kind==='restore'?draft.layout.pieces.find(p=>p.id===op.id):draft.layout.pieces.find(p=>p.buttonIds.includes(draft.buttons.at(-1).id));selected=draft.buttons.findIndex(b=>b.id===p.buttonIds[0]);}
  changed();renderEditor();renderMapping();
  const message=op.kind==='delete'?'Button deleted.':op.kind==='park'||op.kind==='clear'||op.kind==='preset'?'Layout updated. Previous buttons are safe in the tray.':'Layout updated. Each button uses the hardware mapping at its new position.';
  $('#layoutStatus').textContent=message;toast(message);
}
function selectKey(i){if(jsonInvalid)throw new Error('Fix the custom JSON data before changing keys.');selected=i;renderKeys();renderEditor();}
function entityOptions(current,emptyLabel='Choose an entity…'){const list=[...entities];if(current&&!list.some(e=>e.id===current))list.push({id:current,name:current});return `<option value="">${emptyLabel}</option>`+list.map(e=>`<option value="${esc(e.id)}" ${e.id===current?'selected':''}>${esc(e.name)} · ${esc(e.id)}</option>`).join('');}
function renderEditor(){if(!draft)return;const b=draft.buttons[selected];if(!b){$('#editorTitle').textContent='Button setup';$('#editor').innerHTML='<div class="empty-editor"><h3>Build your layout</h3><p>Drag a button onto the plate, or select a shape above.</p></div>';return;}const a=b.actions[gesture],piece=pieceFor(draft,b.id),position=draft.layout.pieces.findIndex(p=>p.id===piece.id);$('#editorTitle').textContent=`${b.label} setup`;
  $('#editor').innerHTML=`<div class="field"><label for="labelInput">Button label</label><input id="labelInput" maxlength="48" value="${esc(b.label)}"></div><div class="piece-settings"><div class="field"><label for="buttonSize">Button size</label>${piece.type==='split'?'<div class="size-note">Split down/up · bottom position</div>':`<select id="buttonSize">${['single','double','triple'].map(t=>`<option value="${t}" ${piece.type===t?'selected':''}>${TYPES[t].name} height</option>`).join('')}</select>`}</div><div class="piece-actions"><button class="btn small" id="moveUp" aria-label="Move button up" ${position===0||piece.type==='split'?'disabled':''}>↑</button><button class="btn small" id="moveDown" aria-label="Move button down" ${piece.type==='split'||position===draft.layout.pieces.length-1||draft.layout.pieces[position+1]?.type==='split'?'disabled':''}>↓</button><button class="btn small" id="parkPiece">Move to tray</button><button class="btn small" id="deletePiece">${piece.type==='split'?'Delete pair':'Delete button'}</button></div></div>
  <div class="section"><div class="section-title"><strong>Press actions</strong><span>${waitsForTapCount(b)?'Single tap waits for double/triple':'Single tap responds on release'}</span></div><div class="press-tabs">${Object.entries(gestures).map(([g,name])=>`<button data-gesture="${g}" class="${g===gesture?'active':''}" aria-pressed="${g===gesture}">${name}</button>`).join('')}</div>
  <div class="field actionfield"><label for="actionKind">${gestures[gesture]} action${gesture==='hold'?' · each hold report':''}</label><select id="actionKind">${Object.entries(kinds).map(([k,n])=>`<option value="${k}" ${a.kind===k?'selected':''}>${n}</option>`).join('')}</select></div>
  ${a.kind!=='none'?`<div class="section-title targettitle"><strong>Targets</strong></div><div id="targets">${a.targets.map(id=>`<div class="target-row"><span>${esc(entities.find(e=>e.id===id)?.name||id)}<small>${esc(id)}</small></span><button class="remove" data-remove="${esc(id)}" aria-label="Remove ${esc(id)}">×</button></div>`).join('')}</div><div class="field actionfield"><label for="addTarget">Add target</label><select id="addTarget">${entityOptions('')}</select></div>`:''}
  ${['brightness','brighten','dim'].includes(a.kind)?`<div class="field actionfield"><label for="step">${a.kind==='brightness'?'Brightness':'Step per report'} (%)</label><input type="number" min="1" max="100" id="step" value="${a.step}"></div>`:''}
  ${a.kind==='custom'?`<div class="field actionfield"><label for="service">Home Assistant service</label><input id="service" list="services" value="${esc(a.service||'')}" placeholder="light.turn_on"><datalist id="services">${services.map(s=>`<option value="${esc(s)}"></option>`).join('')}</datalist><label for="customData">Service data · JSON object</label><textarea id="customData" rows="5">${esc(a.rawData??JSON.stringify(a.data,null,2))}</textarea></div>`:''}
  ${gesture==='hold'?'<p class="muted smalltext">Brighten / dim steps once per hardware hold report. There is no background ramp to leave running after release.</p>':''}</div>
  ${piece.type==='split'?'':`<div class="section"><div class="section-title"><strong>LED feedback</strong><span>Separate output channels</span></div><div class="led-row">${renderChannel('side','Side indicator',b.side)}${renderChannel('text','Colored text',b.text)}</div><p class="muted smalltext">Unassigned channels are visual previews only. Leave text unassigned if the hardware only supports the shared backlight.</p></div>`}
  `;
  $('#labelInput').oninput=e=>{b.label=e.target.value;$('#editorTitle').textContent=`${b.label} setup`;changed();};
  if($('#buttonSize'))$('#buttonSize').onchange=e=>run(()=>{try{changeLayout({kind:'resize',id:piece.id,type:e.target.value});}catch(err){e.target.value=piece.type;throw err;}});
  $('#moveUp').onclick=()=>run(()=>changeLayout({kind:'move',id:piece.id,index:position-1}));
  $('#moveDown').onclick=()=>run(()=>changeLayout({kind:'move',id:piece.id,index:position+2}));
  $('#parkPiece').onclick=()=>run(()=>changeLayout({kind:'park',id:piece.id}));
  $('#deletePiece').onclick=()=>run(()=>changeLayout({kind:'delete',id:piece.id}));
  $$('[data-gesture]').forEach(btn=>btn.onclick=()=>run(()=>{if(jsonInvalid)throw new Error('Fix the custom JSON first.');gesture=btn.dataset.gesture;renderEditor();}));
  $('#actionKind').onchange=e=>{a.kind=e.target.value;if(a.kind!=='custom')delete a.rawData;jsonInvalid=false;changed();renderEditor();};
  const add=id=>{if(!entities.some(entity=>entity.id===id))throw new Error('Choose an entity from Home Assistant.');if(!a.targets.includes(id))a.targets.push(id);changed();renderEditor();};
  if($('#addTarget'))$('#addTarget').onchange=e=>run(()=>{if(e.target.value)add(e.target.value);});
  $$('[data-remove]').forEach(btn=>btn.onclick=()=>{a.targets=a.targets.filter(id=>id!==btn.dataset.remove);changed();renderEditor();});
  if($('#step'))$('#step').oninput=e=>{a.step=Number(e.target.value);changed();};
  if($('#service'))$('#service').oninput=e=>{a.service=e.target.value;changed();};
  jsonInvalid=a.kind==='custom'&&a.rawData!==undefined;if($('#customData'))$('#customData').setCustomValidity(jsonInvalid?'Enter a JSON object':'');
  if($('#customData'))$('#customData').oninput=e=>{try{const v=JSON.parse(e.target.value);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();a.data=v;delete a.rawData;jsonInvalid=false;e.target.setCustomValidity('');}catch{a.rawData=e.target.value;jsonInvalid=true;e.target.setCustomValidity('Enter a JSON object');}changed();};
  $$('[data-channel]').forEach(el=>el[el.type==='number'||el.type==='color'?'oninput':'onchange']=()=>{const c=b[el.dataset.channel],field=el.dataset.field;c[field]=el.type==='number'?Number(el.value):el.value;changed();});
}
function renderChannel(name,title,c){return `<div class="led-box"><div class="led-head"><div class="led-icon ${name==='text'?'text':''}">${name==='text'?'Aa':'▮'}</div><strong>${title}</strong></div>
  <div class="field actionfield"><label for="${name}Watch">Follow entity state</label><select id="${name}Watch" data-channel="${name}" data-field="watch">${entityOptions(c.watch,'Always use ON color')}</select></div>
  <div class="field-grid actionfield">${[['on','ON color'],['off','OFF color']].map(([f,label])=>`<div class="field"><label for="${name}${f}">${label}</label><input type="color" id="${name}${f}" value="${esc(c[f])}" data-channel="${name}" data-field="${f}"></div>`).join('')}</div>
  <div class="field-grid actionfield">${[['brightness','ON %'],['offBrightness','OFF %']].map(([f,label])=>`<div class="field"><label for="${name}${f}">${label}</label><input type="number" min="0" max="100" id="${name}${f}" value="${c[f]}" data-channel="${name}" data-field="${f}"></div>`).join('')}</div></div>`;}
function mappingPositions(){return $('#mappingScope').value==='all'?ALL_POSITIONS:physicalPositions(draft);}
function armLearn(key,queue=[]){
  if(!connection.connected)throw new Error('Connect Studio to Home Assistant to map physical inputs.');
  cancelLearning();learnKey=key;learnQueue=queue;setupPosition=key;renderMapping();
}
function renderOutputMapping(name,title,m){return `<div class="led-box"><strong>${title}</strong><div class="field actionfield"><label for="map-${name}">Output slot</label><select id="map-${name}" data-hardware-channel="${name}" data-field="slot"><option value="">Unassigned</option>${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${m.slot===i+1?'selected':''}>LED slot ${i+1}</option>`).join('')}</select></div>${m.slot!==null?`<button class="btn small" data-identify="${name}" ${connection.connected?'':'disabled'}>Identify slot · 3 seconds</button><label class="check"><input type="checkbox" data-hardware-channel="${name}" data-field="confirmed" ${m.confirmed?'checked':''}> I observed this output</label>`:''}</div>`;}
function renderMapping(){
  if(!draft)return;
  const fitted=physicalPositions(draft),list=mappingPositions(),mapped=fitted.filter(p=>positionBinding(draft,p.key).verified).length;
  $('#hardwareSummary').textContent=`${mapped} of ${fitted.length} fitted inputs mapped`;
  $('#mappingProgress').textContent=`${mapped} of ${fitted.length} fitted inputs mapped`;
  if(!list.some(p=>p.key===setupPosition))setupPosition=list[0]?.key??null;
  $('#mappingGrid').innerHTML=list.map(p=>{const m=positionBinding(draft,p.key);return `<button class="mapping-position ${setupPosition===p.key?'active':''}" data-map-position="${p.key}" aria-pressed="${setupPosition===p.key}"><strong>${positionName(p)}</strong><span>${m.verified?`Mapped · wire ${m.wire}`:'Not mapped'}</span></button>`;}).join('')||'<p class="muted">Add buttons to the layout first, or view all positions.</p>';
  $$('[data-map-position]').forEach(btn=>btn.onclick=()=>{cancelLearning();setupPosition=btn.dataset.mapPosition;renderMapping();});
  const p=ALL_POSITIONS.find(p=>p.key===setupPosition),m=p?positionBinding(draft,p.key):null;
  $('#mappingDetail').innerHTML=p?`<div class="mapping-diagram" aria-label="${positionName(p)} highlighted on keypad">${Array.from({length:6},(_,i)=>`<div style="grid-row:${i+1};grid-column:1 / 3">${i+1}</div>`).join('')}<div class="mapping-highlight" style="grid-row:${p.row} / span ${p.rows};grid-column:${p.part==='down'?'1':p.part==='up'?'2':'1 / 3'}"></div></div><h3>${positionName(p)}</h3><p class="muted">${m.verified?`Mapped to raw input ${m.wire}.`:'Press the highlighted position to identify its input.'}</p><div class="actions wrap"><button id="learnPosition" class="btn" ${connection.connected&&!learningBusy?'':'disabled'}>${learnKey===p.key?'Waiting for press…':m.verified?'Remap position':'Identify position'}</button>${learnKey?'<button class="btn" id="cancelLearning">Cancel</button>':''}${m.wire!==null?'<button class="btn" id="clearInputMapping">Clear input</button>':''}</div>${p.part?'<p class="muted smalltext">The split pair has no lighting.</p>':`<div class="section"><div class="section-title"><strong>Physical outputs</strong></div><div class="led-row">${renderOutputMapping('side','Side indicator',m.side)}${renderOutputMapping('text','Colored text',m.text)}</div></div>`}`:'';
  $('#learnAll').disabled=!connection.connected||!fitted.length||learningBusy;
  $('#learningPrompt').textContent=learnKey?`Press ${positionName(ALL_POSITIONS.find(p=>p.key===learnKey)).toLowerCase()} once.${learnQueue.length?` Then ${learnQueue.length} more.`:''}`:'Mappings stay on the keypad when you move labels, actions and colors.';
  $('#learnPosition')?.addEventListener('click',()=>run(()=>armLearn(p.key)));
  $('#cancelLearning')?.addEventListener('click',()=>{cancelLearning();renderMapping();});
  $('#clearInputMapping')?.addEventListener('click',()=>{cancelLearning();setPositionBinding(draft,p.key,{...positionBinding(draft,p.key),wire:null,verified:false});changed();renderMapping();});
  $$('[data-hardware-channel]').forEach(el=>el.onchange=()=>{
    const next=structuredClone(positionBinding(draft,p.key)),c=next[el.dataset.hardwareChannel];
    if(el.dataset.field==='slot'){c.slot=el.value===''?null:Number(el.value);c.confirmed=false;}else c.confirmed=el.checked;
    setPositionBinding(draft,p.key,next);changed();renderMapping();
  });
  $$('[data-identify]').forEach(btn=>btn.onclick=()=>run(async()=>{const r=await api('test-led',{ieee:draft.ieee,slot:m[btn.dataset.identify].slot});toast(r.message);}));
}
async function receive(e){if(!draft||e.ieee!==draft.ieee)return;events.unshift(e);events=events.slice(0,50);$('#eventCount').textContent=`${connection.eventsReceived=(connection.eventsReceived||0)+1} events this session`;
  $('#eventLog').innerHTML=events.map(v=>`<details><summary><time>${esc(new Date(v.at).toLocaleTimeString())}</time> <b>Wire ${v.wire}</b> · ${esc(v.gesture)} <span class="muted">${esc(v.button)}</span></summary><pre>${esc(JSON.stringify(v.raw,null,2))}</pre></details>`).join('');
  if(learnKey!==null&&!learningBusy&&e.gesture==='press'){
    const key=learnKey,generation=learningGeneration,learningDraft=draft;
    // Check duplicate fitted wires before accepting a live observation.
    learnPosition(structuredClone(draft),key,e.wire);
    learningBusy=true;renderMapping();
    try{
      await api('learn',{ieee:draft.ieee,wire:e.wire});
      if(draft!==learningDraft||generation!==learningGeneration)return;
      learnPosition(draft,key,e.wire);changed();
      learnKey=learnQueue.shift()??null;setupPosition=learnKey??key;
      if(!learnKey)toast('Keypad input mapping saved.');
    }finally{if(generation===learningGeneration){learningBusy=false;renderMapping();}}
  }
}
$('#mappingScope').onchange=()=>{cancelLearning();setupPosition=null;renderMapping();};
$('#learnAll').onclick=()=>run(()=>{
  $('#mappingScope').value='current';const remaining=physicalPositions(draft).filter(p=>!positionBinding(draft,p.key).verified).map(p=>p.key);
  if(!remaining.length){toast('All fitted inputs are already mapped. Select a position to remap it.');renderMapping();return;}
  armLearn(remaining[0],remaining.slice(1));
});
$('#setupKeypad').onclick=()=>setView('events');
async function saveDraft(){if(draft)await autosaver.flush(draft.ieee);}
async function review(){if(jsonInvalid)throw new Error('Fix the custom JSON first.');const result=await api('compile',{draft});$('#configPreview').textContent=JSON.stringify(result.automation,null,2);return result.automation;}
$$('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
$('#keyGrid').onclick=e=>run(()=>{if(suppressClick)return;const b=e.target.closest('[data-key]');if(b)selectKey(Number(b.dataset.key));});
$('#palette').innerHTML=Object.entries(TYPES).map(([type,t])=>`<button class="palette-button" data-add-type="${type}" data-drag-type="${type}" aria-label="Add ${t.name} button"><span class="shape-icon shape-${type}">${type==='split'?'⌄':''}</span><strong>${t.name}</strong></button>`).join('');
$('#palette').onclick=e=>{if(suppressClick)return;const button=e.target.closest('[data-add-type]');if(button)run(()=>changeLayout({kind:'add',type:button.dataset.addType}));};
$$('[data-preview-light]').forEach(button=>button.onclick=()=>{const mode=button.dataset.previewLight;$('.keypad-wrap').dataset.light=mode;$$('[data-preview-light]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));});
$('#clearLayout').onclick=()=>run(()=>changeLayout({kind:'clear'}));
$('#trayItems').onclick=e=>{if(suppressClick)return;const b=e.target.closest('[data-restore],[data-delete-piece]');if(b)run(()=>changeLayout(b.hasAttribute('data-delete-piece')?{kind:'delete',id:b.dataset.deletePiece}:{kind:'restore',id:b.dataset.restore}));};
$('#deviceSelect').onchange=e=>run(async()=>{const ieee=e.target.value;if(dirty)await saveDraft().catch(error);await loadDevice(ieee);});
$('#refreshBtn').onclick=()=>run(refresh);
$('#clearEvents').onclick=()=>{events=[];$('#eventLog').textContent='Event log cleared.';};
$('#reviewBtn').onclick=()=>run(review);
$('#saveBtn').onclick=()=>run(async()=>{
  const btn=$('#saveBtn');btn.disabled=true;
  const ieee=draft.ieee;
  try {
    await review();
    const result=await autosaver.exclusive(ieee,(snapshot,expectedRevision)=>api('save',{draft:snapshot.draft,expectedHash:snapshot.hash,expectedRevision}));
    if(draft.ieee===ieee)configHash=result.hash;
    $('#saveResult').textContent=result.enabled?`Applied and enabled in Home Assistant: ${result.entityId}.`:`Saved to Home Assistant: ${result.id}. ${result.enableError}`;
    setView('automation');toast(result.enabled?'Automation applied and enabled.':'Automation saved; enabling needs attention.');
  } finally{updateSave();}
});
$$('[data-resolve-draft]').forEach(button=>button.onclick=()=>run(async()=>{
  const ieee=draft.ieee,record=await api(`draft?ieee=${ieee}`);
  const restored=autosaver.resolve(ieee,record,button.dataset.resolveDraft==='local');
  draft=normalizeDraft(restored.draft);configHash=restored.hash;selected=firstActiveIndex();cancelLearning();jsonInvalid=false;render();
}));
$('#exportBtn').onclick=()=>run(()=>{if(jsonInvalid)throw new Error('Fix the custom JSON first.');const url=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`keypad-studio-${draft.ieee}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$('#importFile').onchange=e=>run(async()=>{if(!e.target.files[0])return;const imported=normalizeDraft(JSON.parse(await e.target.files[0].text()));if(imported.ieee!==draft.ieee)throw new Error('Import must match the selected keypad.');if(dirty)await saveDraft();for(const m of Object.values(imported.hardware.positions)){m.verified=false;for(const n of ['side','text'])m[n].confirmed=false;}draft=imported;selected=firstActiveIndex();cancelLearning();setupPosition=null;jsonInvalid=false;changed();render();toast('Imported. Verify physical inputs and LED assignments before saving.');});
window.addEventListener('beforeunload',e=>{if(autosaver?.unsafeToLeave()){e.preventDefault();e.returnValue='';}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)autosaver?.flushAll();});
window.addEventListener('pagehide',()=>autosaver?.flushAll());
window.addEventListener('online',()=>autosaver?.flushAll());
// Pointer dragging works with mouse, pen and touch; palette buttons and arrow controls
// offer the same operations without dragging. Only grips capture pointer input.
function clearDragPreview(){
  $('#keyGrid').classList.remove('drop-preview-active');
  $('#keyGrid .drop-preview')?.remove();
}
function showDragPreview(operation){
  const key=JSON.stringify(operation);if(drag.previewKey===key)return;
  drag.previewKey=key;clearDragPreview();drag.dropOp=null;
  if(!operation){drag.ghost.textContent='Drag onto the keypad';$('#layoutStatus').textContent='Drag onto the keypad to preview placement.';return;}
  const preview=previewLayout(draft,operation);
  drag.ghost.textContent=preview.error||'Release to place';
  if(preview.error){$('#layoutStatus').textContent=preview.error;return;}
  drag.dropOp=operation;
  const overlay=document.createElement('div');overlay.className='drop-preview';overlay.setAttribute('aria-hidden','true');
  overlay.innerHTML=preview.pieces.map(p=>`<div class="preview-piece ${p.moving?'preview-landing':''} ${p.type==='split'?'preview-split':''}" style="grid-row:${p.row} / span ${p.rows}">${p.labels.map(label=>`<span>${esc(label)}</span>`).join('')}${p.moving?'<small>Drop here</small>':''}</div>`).join('');
  $('#keyGrid').append(overlay);$('#keyGrid').classList.add('drop-preview-active');
  const landing=preview.pieces.find(p=>p.moving);
  $('#layoutStatus').textContent=landing?`Release to place ${landing.labels.join(' / ')} at row ${landing.row}${landing.rows>1?'–'+(landing.row+landing.rows-1):''}.`:'Release to move to tray.';
}
document.addEventListener('pointerdown',e=>{
  const source=e.target.closest('[data-drag-type],[data-drag-piece],[data-drag-tray]');
  if(!source||e.button!==0||!draft)return;
  if(jsonInvalid){error(new Error('Fix the custom JSON before changing the layout.'));return;}
  const piece=source.dataset.dragPiece?draft.layout.pieces.find(p=>p.id===source.dataset.dragPiece):null;
  if(piece?.type==='split'){toast('The down/up pair stays at the bottom. Use Move to tray or Delete pair to remove it.');return;}
  drag={source,pointerId:e.pointerId,x:e.clientX,y:e.clientY,started:false,op:source.dataset.dragType?{kind:'add',type:source.dataset.dragType}:source.dataset.dragTray?{kind:'restore',id:source.dataset.dragTray}:{kind:'move',id:source.dataset.dragPiece}};
  source.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove',e=>{
  if(!drag||drag.pointerId!==e.pointerId)return;
  if(!drag.started&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
  if(!drag.started){drag.started=true;drag.ghost=document.createElement('div');drag.ghost.className='drag-ghost';drag.ghost.textContent=drag.op.type?`${TYPES[drag.op.type].name} button`:'Move button';document.body.append(drag.ghost);document.body.classList.add('layout-dragging');}
  e.preventDefault();drag.ghost.style.left=`${e.clientX+14}px`;drag.ghost.style.top=`${e.clientY+14}px`;
  $$('.drop-hover').forEach(el=>el.classList.remove('drop-hover'));
  const hit=document.elementFromPoint(e.clientX,e.clientY);
  drag.target=hit?.closest('[data-drop-index],.layout-piece,[data-drop-tray]');
  if(drag.target?.matches('.layout-piece')){
    const rect=drag.target.getBoundingClientRect();
    drag.target=drag.target.querySelector(e.clientY<rect.top+rect.height/2?'.insert-target:not(.after)':'.insert-target.after');
  }
  drag.target?.classList.add('drop-hover');
  showDragPreview(!drag.target?null:drag.target.hasAttribute('data-drop-tray')
    ?(drag.op.kind==='move'?{kind:'park',id:drag.op.id}:null)
    :{...drag.op,index:Number(drag.target.dataset.dropIndex)});
  if(e.clientY>window.innerHeight-65)window.scrollBy(0,12);else if(e.clientY<65)window.scrollBy(0,-12);
},{passive:false});
function finishDrag(cancel=false){
  if(!drag)return;const current=drag;drag=null;
  if(current.source.hasPointerCapture(current.pointerId))current.source.releasePointerCapture(current.pointerId);
  current.ghost?.remove();document.body.classList.remove('layout-dragging');$$('.drop-hover').forEach(el=>el.classList.remove('drop-hover'));
  clearDragPreview();
  if(!current.started)return;
  suppressClick=true;setTimeout(()=>suppressClick=false,0);
  if(cancel||!current.dropOp){$('#layoutStatus').textContent='Layout unchanged.';return;}
  run(()=>changeLayout(current.dropOp));
}
document.addEventListener('pointerup',()=>finishDrag());
document.addEventListener('pointercancel',()=>finishDrag(true));
document.addEventListener('keydown',e=>{if(e.key==='Escape')finishDrag(true);});
await run(async()=>{const s=await api('status');csrf=s.csrf;storageNamespace='c4ks:'+s.storageId;
  autosaver=new DraftAutosave({save:body=>api('draft',body),storage:browserStorage,namespace:storageNamespace,onStatus:draftStatus});
  status(s);
  let last;try{last=browserStorage.getItem(storageNamespace+':last-keypad');}catch{}
  if(last)await run(()=>loadDevice(last));
  await run(refresh);const stream=new EventSource('api/events');stream.addEventListener('status',e=>status(JSON.parse(e.data)));stream.addEventListener('key',e=>run(()=>receive(JSON.parse(e.data))));stream.onerror=()=>status({connected:false,preview:connection.preview});});

enhanceSelects();
