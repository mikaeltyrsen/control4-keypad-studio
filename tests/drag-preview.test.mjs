import test from 'node:test';
import assert from 'node:assert/strict';
import {createDraft,editLayout,physicalPositions} from '../keypad_studio/public/layout.mjs';
import {previewLayout} from '../keypad_studio/public/drag-preview.mjs';

const device={ieee:'0x000fff0000000001',name:'Preview',eventEntity:'event.preview'};
function matchesDrop(draft,op){
  const before=structuredClone(draft),preview=previewLayout(draft,op),dropped=editLayout(draft,op);
  assert.equal(preview.error,null);assert.deepEqual(draft,before);
  const positions=physicalPositions(dropped);
  assert.deepEqual(preview.pieces.map(p=>({type:p.type,row:p.row,rows:p.rows,labels:p.labels})),dropped.layout.pieces.map(p=>{
    const position=positions.find(pos=>pos.pieceId===p.id);
    return {type:p.type,row:position.row,rows:position.rows,labels:p.buttonIds.map(id=>dropped.buttons.find(b=>b.id===id).label)};
  }));
  return preview;
}
test('reorder preview matches every destination in mixed-height layouts',()=>{
  const d=editLayout(createDraft(device),{kind:'preset',name:'reference'});
  for(const p of d.layout.pieces.filter(p=>p.type!=='split'))for(let index=0;index<=d.layout.pieces.length;index++){
    const preview=matchesDrop(d,{kind:'move',id:p.id,index});
    assert.equal(preview.pieces.filter(p=>p.moving).length,1);
    assert.equal(preview.pieces.find(p=>p.moving).id,p.id);
    assert.equal(preview.pieces.at(-1).row,6);
  }
});
test('palette and tray previews occupy the full height of the incoming button',()=>{
  const d=editLayout(createDraft(device),{kind:'clear'});
  for(const type of ['single','double','triple','split']){
    const preview=matchesDrop(d,{kind:'add',type,index:0}),landing=preview.pieces.find(p=>p.moving);
    assert.equal(landing.type,type);assert.equal(landing.row,type==='split'?6:1);
  }
  const p=d.layout.parked[0];assert.equal(matchesDrop(d,{kind:'restore',id:p.id,index:0}).pieces[0].moving,true);
});
test('full plate rejects incoming caps without changing the draft or showing a false landing',()=>{
  const d=createDraft(device),before=structuredClone(d);
  const preview=previewLayout(d,{kind:'add',type:'double',index:2});
  assert.match(preview.error,/full/);assert.deepEqual(preview.pieces,[]);assert.deepEqual(d,before);
});
test('tray hover previews removal while retaining remaining positions',()=>{
  const d=createDraft(device);const preview=matchesDrop(d,{kind:'park',id:d.layout.pieces[2].id});
  assert.equal(preview.pieces.length,5);assert.equal(preview.pieces.some(p=>p.moving),false);
});
