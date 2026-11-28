// Shared by the editor and server: keycap geometry never determines a wire ID.
export const GESTURES = {
  single:'remote_button_short_press',double:'remote_button_double_press',triple:'remote_button_triple_press',
  hold:'remote_button_long_press',release:'remote_button_long_release',tap_release:'remote_button_short_release'
};
export const TYPES = {single:{name:'Single',rows:1,inputs:1},double:{name:'Double',rows:2,inputs:1},triple:{name:'Triple',rows:3,inputs:1},split:{name:'Down / up',rows:1,inputs:2}};
export const PRESETS = {six:['single','single','single','single','single','single'],three:['double','double','double'],two:['triple','triple'],reference:['double','single','single','single','split'],seven:['single','single','single','single','single','split']};
export const channel=()=>({slot:null,confirmed:false,watch:'',on:'#a7d95a',off:'#182312',brightness:75,offBrightness:15});
export function newButton(id,label){return {id,label,wire:null,verified:false,actions:Object.fromEntries(Object.keys(GESTURES).map(g=>[g,{kind:'none',targets:[],data:{},step:10}])),side:channel(),text:{...channel(),on:'#4c6450',brightness:100}};}
const uid=()=>globalThis.crypto.randomUUID();
export function normalizeDraft(raw){
  const d=structuredClone(raw);
  if(d?.version===1){
    if(!Array.isArray(d.buttons)||d.buttons.length!==6)throw new Error('Legacy drafts must contain six keys.');
    d.buttons.forEach((b,i)=>b.id=`legacy-key-${i+1}`);
    d.version=2;d.layout={pieces:d.buttons.map((b,i)=>({id:`legacy-piece-${i+1}`,type:'single',buttonIds:[b.id]})),parked:[]};
  }
  const errors=layoutErrors(d);
  if(errors.length)throw new Error(errors.join('\n'));
  return d;
}
export function layoutErrors(d,{complete=false}={}){
  if(d?.version!==2||!Array.isArray(d.buttons)||!Array.isArray(d.layout?.pieces)||!Array.isArray(d.layout?.parked))return ['Invalid keypad layout.'];
  if(d.buttons.length>128)return ['The button tray is full (128 inputs). Export a backup before starting a new draft.'];
  const errors=[],ids=new Set(),used=new Set(),pieces=new Set();
  for(const b of d.buttons){if(!b||typeof b.id!=='string'||!b.id||ids.has(b.id))errors.push('Each input needs a unique identity.');else ids.add(b.id);}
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
export function activeButtons(d){return d.layout.pieces.flatMap(p=>p.buttonIds.map(id=>d.buttons.find(b=>b.id===id)));}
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
  else if(op.kind==='restore'){const i=tray.findIndex(p=>p.id===op.id);if(i<0)throw new Error('Button is not in the tray.');insert(tray.splice(i,1)[0],op.index);}
  else if(op.kind==='move'){const i=board.findIndex(p=>p.id===op.id);if(i<0)throw new Error('Button is not on the keypad.');const p=board[i];if(p.type==='split')throw new Error('The down/up pair stays at the bottom.');board.splice(i,1);insert(p,op.index>i?op.index-1:op.index);}
  else if(op.kind==='resize'){const p=board.find(p=>p.id===op.id);if(!p||p.type==='split'||!['single','double','triple'].includes(op.type))throw new Error('Resize a single, double or triple button.');p.type=op.type;}
  else throw new Error('Unknown layout operation.');
  const errors=layoutErrors(d);if(errors.length)throw new Error(errors.join('\n'));return d;
}
export function createDraft(device){
  const d={version:2,ieee:device.ieee,name:device.name,eventEntity:device.eventEntity,buttons:[],layout:{pieces:[],parked:[]}};
  const result=editLayout(d,{kind:'preset',name:'six'});result.buttons.forEach((b,i)=>b.label=`Button ${i+1}`);return result;
}
