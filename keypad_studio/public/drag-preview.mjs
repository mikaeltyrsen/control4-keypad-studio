import {editLayout,TYPES} from './layout.mjs';

// Preview and drop use the same layout rules. The original draft is never edited.
export function previewLayout(draft,operation){
  try{
    const next=editLayout(draft,operation);
    const moving=operation.kind==='add'
      ?next.layout.pieces.find(p=>p.buttonIds.includes(next.buttons.at(-1).id))?.id
      :operation.id;
    let row=1;
    const pieces=next.layout.pieces.map(p=>{
      const start=p.type==='split'?6:row;row=start+TYPES[p.type].rows;
      return {id:p.id,type:p.type,row:start,rows:TYPES[p.type].rows,moving:p.id===moving,
        labels:p.buttonIds.map(id=>next.buttons.find(b=>b.id===id).label)};
    });
    return {pieces,error:null};
  }catch(error){return {pieces:[],error:error.message};}
}
