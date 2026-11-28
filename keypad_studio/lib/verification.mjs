import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {atomicJSON} from './drafts.mjs';
// Live evidence is kept separately from importable/editable drafts.
export class VerificationStore {
  constructor(directory){this.directory=path.join(directory,'verified-inputs');this.queue=Promise.resolve();}
  file(ieee){if(!/^0x[0-9a-f]{16}$/.test(ieee))throw new Error('Invalid keypad identity');return path.join(this.directory,`${ieee}.json`);}
  async read(ieee){try{return JSON.parse(await readFile(this.file(ieee),'utf8'));}catch(e){if(e.code==='ENOENT')return {};throw e;}}
  record(ieee,wire){
    if(!Number.isInteger(wire)||wire<0||wire>6)throw new Error('Invalid input wire');
    const task=this.queue.catch(()=>{}).then(async()=>{const saved=await this.read(ieee);saved[wire]=new Date().toISOString();await mkdir(this.directory,{recursive:true});await atomicJSON(this.file(ieee),saved);});
    this.queue=task;return task;
  }
}
