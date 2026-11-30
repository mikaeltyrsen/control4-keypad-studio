// Shared by the editor and server: keycap geometry never determines a wire ID.
export const GESTURES = {
  single:'remote_button_short_press',double:'remote_button_double_press',triple:'remote_button_triple_press',
  hold:'remote_button_long_press',release:'remote_button_long_release',tap_release:'remote_button_short_release'
};
// Count only when this particular button has a double/triple action.
export function waitsForTapCount(button){return ['double','triple'].some(g=>button.actions?.[g]?.kind && button.actions[g].kind!=='none');}
export function gestureEvent(button,gesture){return gesture==='single'&&!waitsForTapCount(button)?GESTURES.tap_release:GESTURES[gesture];}
export const TYPES = {single:{name:'Single',rows:1,inputs:1},double:{name:'Double',rows:2,inputs:1},triple:{name:'Triple',rows:3,inputs:1},split:{name:'Down / up',rows:1,inputs:2}};
export const PRESETS = {six:['single','single','single','single','single','single'],three:['double','double','double'],two:['triple','triple'],reference:['double','single','single','single','split'],seven:['single','single','single','single','single','split']};
export const channel=()=>({watch:'',on:'#a7d95a',off:'#182312',brightness:75,offBrightness:15});
export function newButton(id,label){return {id,label,actions:Object.fromEntries(Object.keys(GESTURES).map(g=>[g,{kind:'none',targets:[],data:{},step:10}])),side:channel(),text:{...channel(),on:'#4c6450',brightness:100}};}
function uid(){
  if(typeof globalThis.crypto.randomUUID==='function')return globalThis.crypto.randomUUID();
  // LAN HTTP pages lack randomUUID, but still provide getRandomValues.
  const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&0x0f)|0x40;bytes[8]=(bytes[8]&0x3f)|0x80;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
export function normalizeDraft(raw){
  const d=structuredClone(raw);
  if(d?.version===1){
    if(!Array.isArray(d.buttons)||d.buttons.length!==6)throw new Error('Legacy drafts must contain six keys.');
    d.buttons.forEach((b,i)=>b.id=`legacy-key-${i+1}`);
    d.version=2;d.layout={pieces:d.buttons.map((b,i)=>({id:`legacy-piece-${i+1}`,type:'single',buttonIds:[b.id]})),parked:[]};
  }
  // v1/v2 attached wiring to the designed button. Migrate fitted geometry only;
  // parked caps do not establish where a physical input lives.
  if(d?.version===2){
    const errors=layoutErrors(d,{legacy:true});if(errors.length)throw new Error(errors.join('\n'));
    d.hardware={positions:{}};
    for(const p of physicalPositions(d)){
      const b=d.buttons.find(b=>b.id===p.buttonId);
      d.hardware.positions[p.key]={wire:b.wire??null,verified:!!b.verified,side:{slot:b.side?.slot??null,confirmed:!!b.side?.confirmed},text:{slot:b.text?.slot??null,confirmed:!!b.text?.confirmed}};
    }
    d.version=3;
  }
  if(d?.version===3){
    for(const b of d.buttons||[]){delete b.wire;delete b.verified;for(const n of ['side','text'])if(b[n]){delete b[n].slot;delete b[n].confirmed;}}
  }
  const errors=layoutErrors(d);
  if(errors.length)throw new Error(errors.join('\n'));
  return d;
}
export function layoutErrors(d,{complete=false,legacy=false}={}){
  if(d?.version!==(legacy?2:3)||!Array.isArray(d.buttons)||!Array.isArray(d.layout?.pieces)||!Array.isArray(d.layout?.parked))return ['Invalid keypad layout.'];
  if(d.buttons.length>128)return ['The button tray is full (128 inputs). Export a backup before starting a new draft.'];
  const errors=[],ids=new Set(),used=new Set(),pieces=new Set();
  for(const b of d.buttons){if(!b||typeof b.id!=='string'||!b.id||ids.has(b.id))errors.push('Each input needs a unique identity.');else ids.add(b.id);}
  if(!legacy){
    const positions=d.hardware?.positions;
    if(!positions||typeof positions!=='object'||Array.isArray(positions))errors.push('Missing keypad hardware map.');
    else for(const [key,m] of Object.entries(positions)){
      if(!ALL_POSITIONS.some(p=>p.key===key)||!m||!((m.wire===null)||(Number.isInteger(m.wire)&&m.wire>=0&&m.wire<=6))||typeof m.verified!=='boolean')errors.push('Invalid physical input mapping.');
      for(const n of ['side','text'])if(!m?.[n]||!(m[n].slot===null||(Number.isInteger(m[n].slot)&&m[n].slot>=1&&m[n].slot<=12))||typeof m[n].confirmed!=='boolean')errors.push('Invalid physical LED mapping.');
    }
  }
  const active=d.layout.pieces;
  for(const p of [...active,...d.layout.parked]){
    if(!p||!TYPES[p.type]||typeof p.id!=='string'||! /^[a-zA-Z0-9_-]{1,100}$/.test(p.id)||pieces.has(p.id)){errors.push('Invalid or duplicate button piece.');continue;}
    pieces.add(p.id);
    if(!Array.isArray(p.buttonIds)||p.buttonIds.length!==TYPES[p.type].inputs){errors.push('A split pair needs two inputs; other buttons need one.');continue;}
    for(const id of p.buttonIds){if(!ids.has(id)||used.has(id))errors.push('Every input must belong to exactly one button piece.');used.add(id);}
  }
  if(used.size!==ids.size)errors.push('An input is missing its button piece.');
  const rows=active.reduce((sum,p)=>sum+(TYPES[p?.type]?.rows||0),0);
  if(rows>6)errors.push('The keypad is full. Move a button to the tray to make room.');
  if(active.filter(p=>p?.type==='split').length>1||active.some((p,i)=>p?.type==='split'&&i!==active.length-1))errors.push('The down/up pair fits only in the bottom position.');
  if(complete&&rows!==6)errors.push('Fill all six height units before saving the automation.');
  return errors;
}
const blankBinding=()=>({wire:null,verified:false,side:{slot:null,confirmed:false},text:{slot:null,confirmed:false}});
export const ALL_POSITIONS=Object.freeze([
  ...['single','double','triple'].flatMap(type=>Array.from({length:7-TYPES[type].rows},(_,i)=>({key:`r${i+1}h${TYPES[type].rows}`,row:i+1,rows:TYPES[type].rows,type,part:''}))),
  ...['down','up'].map(part=>({key:`r6${part}`,row:6,rows:1,type:'split',part}))
]);
export function positionName(p){return p.part?`Bottom ${p.part==='down'?'left · down':'right · up'}`:`${p.rows===1?`Row ${p.row}`:`Rows ${p.row}–${p.row+p.rows-1}`} · ${TYPES[p.type].name.toLowerCase()}`;}
export function physicalPositions(d){
  let row=1;
  return d.layout.pieces.flatMap(piece=>{
    const start=piece.type==='split'?6:row;row=start+TYPES[piece.type].rows;
    return piece.buttonIds.map((buttonId,i)=>{
      const key=piece.type==='split'?`r6${i===0?'down':'up'}`:`r${start}h${TYPES[piece.type].rows}`;
      return {...ALL_POSITIONS.find(p=>p.key===key),key,buttonId,pieceId:piece.id};
    });
  });
}
export function positionBinding(d,key){
  if(!ALL_POSITIONS.some(p=>p.key===key))throw new Error('Unknown physical position.');
  return d.hardware.positions[key]??blankBinding();
}
export function setPositionBinding(d,key,binding){
  if(!ALL_POSITIONS.some(p=>p.key===key))throw new Error('Unknown physical position.');
  d.hardware.positions[key]=binding;
}
export function learnPosition(d,key,wire){
  if(!Number.isInteger(wire)||wire<0||wire>6)throw new Error('Invalid input wire.');
  const active=physicalPositions(d);
  if(active.some(p=>p.key===key)&&active.some(p=>p.key!==key&&positionBinding(d,p.key).verified&&positionBinding(d,p.key).wire===wire))throw new Error(`Wire ${wire} is already assigned to another fitted position.`);
  setPositionBinding(d,key,{...positionBinding(d,key),wire,verified:true});
}
// Resolved read views: behavior travels with the cap; wiring stays at its destination.
export function activeButtons(d){return physicalPositions(d).map(p=>{
  const b=d.buttons.find(b=>b.id===p.buttonId),m=positionBinding(d,p.key);
  return {...b,wire:m.wire,verified:m.verified,side:{...b.side,...m.side},text:{...b.text,...m.text}};
});}
export function usedRows(d){return d.layout.pieces.reduce((sum,p)=>sum+TYPES[p.type].rows,0);}
export function pieceFor(d,buttonId){return [...d.layout.pieces,...d.layout.parked].find(p=>p.buttonIds.includes(buttonId));}
// Automation variables contain only fitted inputs. Keep local spare pieces on reload.
export function restoreAutomation(saved,local){
  const d=normalizeDraft(saved),previous=normalizeDraft(local);
  if(d.ieee!==previous.ieee)throw new Error('Saved automation belongs to a different keypad.');
  const ids=new Set(d.buttons.map(b=>b.id)),pieces=new Set([...d.layout.pieces,...d.layout.parked].map(p=>p.id));
  for(const p of [...previous.layout.pieces,...previous.layout.parked]){
    if(p.buttonIds.some(id=>ids.has(id)))continue;
    const copy=structuredClone(p);if(pieces.has(copy.id))copy.id=uid();
    d.layout.parked.push(copy);pieces.add(copy.id);
    for(const id of p.buttonIds){d.buttons.push(previous.buttons.find(b=>b.id===id));ids.add(id);}
  }
  return normalizeDraft(d);
}
export function editLayout(raw,op){
  const d=normalizeDraft(raw),board=d.layout.pieces,tray=d.layout.parked;
  function make(type){if(!TYPES[type])throw new Error('Unknown button size.');const p={id:uid(),type,buttonIds:[]};for(let i=0;i<TYPES[type].inputs;i++){const id=uid();p.buttonIds.push(id);d.buttons.push(newButton(id,type==='split'?(i===0?'Down':'Up'):`${TYPES[type].name} button`));}return p;}
  function insert(p,index){if(p.type==='split')board.push(p);else{const split=board.findIndex(p=>p.type==='split');board.splice(Math.max(0,Math.min(index??board.length,split<0?board.length:split)),0,p);}}
  if(op.kind==='add')insert(make(op.type),op.index);
  else if(op.kind==='preset'){if(!PRESETS[op.name])throw new Error('Unknown layout.');tray.push(...board.splice(0));for(const type of PRESETS[op.name])board.push(make(type));}
  else if(op.kind==='clear')tray.push(...board.splice(0));
  else if(op.kind==='park'){const i=board.findIndex(p=>p.id===op.id);if(i<0)throw new Error('Button is not on the keypad.');tray.push(...board.splice(i,1));}
  else if(op.kind==='delete'){
    const source=board.some(p=>p.id===op.id)?board:tray,i=source.findIndex(p=>p.id===op.id);
    if(i<0)throw new Error('Button was not found.');
    const [piece]=source.splice(i,1);d.buttons=d.buttons.filter(b=>!piece.buttonIds.includes(b.id));
  }
  else if(op.kind==='restore'){const i=tray.findIndex(p=>p.id===op.id);if(i<0)throw new Error('Button is not in the tray.');insert(tray.splice(i,1)[0],op.index);}
  else if(op.kind==='move'){const i=board.findIndex(p=>p.id===op.id);if(i<0)throw new Error('Button is not on the keypad.');const p=board[i];if(p.type==='split')throw new Error('The down/up pair stays at the bottom.');board.splice(i,1);insert(p,op.index>i?op.index-1:op.index);}
  else if(op.kind==='resize'){const p=board.find(p=>p.id===op.id);if(!p||p.type==='split'||!['single','double','triple'].includes(op.type))throw new Error('Resize a single, double or triple button.');p.type=op.type;}
  else throw new Error('Unknown layout operation.');
  const errors=layoutErrors(d);if(errors.length)throw new Error(errors.join('\n'));return d;
}
export function createDraft(device){
  const d={version:3,model:device.model||'C4-KC120277',hardware:{positions:{}},ieee:device.ieee,name:device.name,eventEntity:device.eventEntity,buttons:[],layout:{pieces:[],parked:[]}};
  const result=editLayout(d,{kind:'preset',name:'six'});result.buttons.forEach((b,i)=>b.label=`Button ${i+1}`);return result;
}
