import http from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {HAClient} from './lib/ha.mjs';
import {compile} from './lib/compiler.mjs';
import {discover,eventFromState,newDraft} from './lib/model.mjs';
import {hash,saveAutomation,enableAutomation} from './lib/save.mjs';
import {DraftStore,atomicJSON} from './lib/drafts.mjs';
import {VerificationStore} from './lib/verification.mjs';
import {normalizeDraft,activeButtons} from './public/layout.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const dataDir=process.env.DATA_DIR || path.join(root,'../.data');
const drafts=new DraftStore(dataDir),verification=new VerificationStore(dataDir);
const supervisor=!!process.env.SUPERVISOR_TOKEN;
const token=process.env.HA_TOKEN || process.env.SUPERVISOR_TOKEN;
const ha=token ? new HAClient({url:supervisor?'http://supervisor/core':process.env.HA_URL||'http://homeassistant.local:8123',token,supervisor}) : null;
const csrf=randomUUID(), clients=new Set(), observed=new Map(), saving=new Set();
let status={connected:false,preview:!ha,eventsReceived:0}, devices=[];
await mkdir(dataDir,{recursive:true});
let storageId;
try {storageId=(await readFile(path.join(dataDir,'.studio-id'),'utf8')).trim();}
catch(e){if(e.code!=='ENOENT')throw e;storageId=randomUUID();await writeFile(path.join(dataDir,'.studio-id'),storageId,{mode:0o600,flag:'wx'});}
const demo={ieee:'0x000fff0000000000',name:'Living Room Scene Right · preview',model:'C4-KC120277',eventEntity:'event.preview_control4_events',ready:false};
function broadcast(type,data) {for(const res of clients) res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);}
if(ha) {
  ha.on('status',s=>{status={...status,...s};broadcast('status',status);});
  ha.on('event',e=>{
    const event=eventFromState(e);if(!event)return;
    status.eventsReceived++;observed.set(`${event.ieee}:${event.wire}`,event);broadcast('key',event);
  });
  ha.connect();
}
async function jsonBody(req) {
  let body='';for await(const chunk of req){body+=chunk;if(body.length>500000)throw new Error('Request is too large');}
  return JSON.parse(body||'{}');
}
const atomic=atomicJSON;
function send(res,statusCode,data) {res.writeHead(statusCode,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
function validIEEE(ieee) {if(!/^0x[0-9a-f]{16}$/.test(ieee??''))throw new Error('Invalid keypad identity');return ieee;}
async function deviceFor(ieee) {
  const d=devices.find(d=>d.ieee===ieee);if(!d)throw new Error('Discover and select the keypad first');return d;
}
async function refresh() {
  if(!ha)return {devices:[demo],entities:[],services:[]};
  const [ds,es,states,services]=await Promise.all([ha.command('config/device_registry/list'),ha.command('config/entity_registry/list'),ha.rest('states'),ha.rest('services')]);
  devices=discover(ds,es,states);
  return {devices,entities:states.map(s=>({id:s.entity_id,name:s.attributes.friendly_name||s.entity_id,state:s.state})),
    services:services.flatMap(d=>Object.keys(d.services).map(s=>`${d.domain}.${s}`))};
}
const server=http.createServer(async(req,res)=>{
  try {
    const host=req.headers.host||'';
    if(supervisor) {
      if(!['172.30.32.2','::ffff:172.30.32.2'].includes(req.socket.remoteAddress))return send(res,403,{error:'Ingress access only'});
    } else if(!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host))return send(res,403,{error:'Local access only'});
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    const url=new URL(req.url,'http://localhost'), route=url.pathname;
    if(!['GET','HEAD'].includes(req.method) && req.headers['x-studio-token']!==csrf)return send(res,403,{error:'Refresh Studio before saving'});
    if(route==='/api/status')return send(res,200,{...status,csrf,storageId});
    if(route==='/api/discover')return send(res,200,await refresh());
    if(route==='/api/events') {
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});
      res.write(`event: status\ndata: ${JSON.stringify(status)}\n\n`);clients.add(res);
      const heartbeat=setInterval(()=>res.write(': heartbeat\n\n'),20000);
      req.on('close',()=>{clients.delete(res);clearInterval(heartbeat);});return;
    }
    if(route==='/api/draft' && req.method==='GET') {
      const ieee=validIEEE(url.searchParams.get('ieee'));
      const saved=await drafts.read(ieee);
      if(saved)return send(res,200,saved);
      // Recover Studio settings from HA only when there is no newer local draft.
      if(ha?.connected){
        const config=await ha.rest(`config/automation/config/c4ks_${ieee.slice(2)}`);
        if(config?.variables?.c4ks_config)return send(res,200,await drafts.save({draft:config.variables.c4ks_config,hash:hash(config),expectedRevision:null}));
      }
      return send(res,200,{draft:newDraft(ha?await deviceFor(ieee):demo),hash:null,revision:null});
    }
    if(route==='/api/draft' && req.method==='POST') {
      const body=await jsonBody(req);validIEEE(body.draft?.ieee);
      const record=await drafts.save(body);
      return send(res,200,{saved:true,revision:record.revision});
    }
    if(route==='/api/automation' && req.method==='GET') {
      if(!ha?.connected)throw new Error('Home Assistant is not connected');
      const ieee=validIEEE(url.searchParams.get('ieee'));await deviceFor(ieee);
      const config=await ha.rest(`config/automation/config/c4ks_${ieee.slice(2)}`);
      return send(res,200,{config,hash:config?hash(config):null});
    }
    if(route==='/api/learn' && req.method==='POST') {
      const {ieee,wire}=await jsonBody(req);validIEEE(ieee);
      const event=observed.get(`${ieee}:${wire}`);
      if(!event)throw new Error('No live event received for this wire in this session');
      await verification.record(ieee,wire);
      return send(res,200,{event,verified:true});
    }
    if(route==='/api/compile' && req.method==='POST') {
      const {draft}=await jsonBody(req);return send(res,200,{automation:compile(draft)});
    }
    if(route==='/api/test-led' && req.method==='POST') {
      if(!ha?.connected)throw new Error('Home Assistant is not connected');
      const {ieee,slot}=await jsonBody(req);validIEEE(ieee);await deviceFor(ieee);
      if(!Number.isInteger(slot)||slot<1||slot>12)throw new Error('Choose one LED slot from 1 to 12');
      await ha.rest('services/mqtt/publish',{method:'POST',body:{topic:`control4/${ieee}/set`,retain:false,qos:0,
        payload:JSON.stringify({led_effect:{buttons:[slot],effect:'blink',color:'#ffffff',brightness:40,count:3,interval:0.4,duration:3,restore:true}})}});
      return send(res,200,{sent:true,message:'Three-second identification request sent. Observe the keypad to confirm the output; delivery is not a hardware acknowledgement.'});
    }
    if(route==='/api/save' && req.method==='POST') {
      if(!ha?.connected)throw new Error('Home Assistant is not connected');
      const body=await jsonBody(req),draft=normalizeDraft(body.draft),expectedHash=body.expectedHash;validIEEE(draft?.ieee);
      const d=await deviceFor(draft.ieee);
      if(draft.eventEntity!==d.eventEntity)throw new Error('The event entity does not belong to the selected keypad');
      const automation=compile(draft);
      // Require live proof, previously recorded observations, or an existing Studio automation.
      const existing=await ha.rest(`config/automation/config/${automation.id}`);
      const proof=await verification.read(draft.ieee);
      let prior=[];
      if(existing?.variables?.c4ks_config){const saved=normalizeDraft(existing.variables.c4ks_config);prior=Object.values(saved.hardware.positions).filter(m=>m.verified);}
      for(const b of activeButtons(draft))if(!proof[b.wire]&&!observed.has(`${draft.ieee}:${b.wire}`)&&!prior.some(m=>m.wire===b.wire))throw new Error(`Verify wire ${b.wire} using a live press before the first save`);
      if(saving.has(draft.ieee))throw new Error('A save for this keypad is already in progress');
      saving.add(draft.ieee);
      try {return await drafts.locked(draft.ieee,async()=>{
        drafts.check(await drafts.read(draft.ieee),body.expectedRevision);
        const result=await saveAutomation(ha,automation,{expectedHash,backup:async config=>atomic(path.join(dataDir,`${draft.ieee}-backup-${Date.now()}.json`),config)});
        const record=await drafts.write({draft,hash:result.hash});
        const enabled=await enableAutomation(ha,automation.id);
        return send(res,200,{...result,...enabled,revision:record.revision});
      });} finally {saving.delete(draft.ieee);}
    }
    if(route.startsWith('/api/'))return send(res,404,{error:'Unknown endpoint'});
    const files={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/selects.js':'selects.js','/autosave.mjs':'autosave.mjs','/layout.mjs':'layout.mjs','/style.css':'style.css'};
    if(!files[route])return send(res,404,{error:'Not found'});
    const mime=/\.m?js$/.test(route)?'text/javascript':route.endsWith('.css')?'text/css':'text/html';
    res.writeHead(200,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-cache'});res.end(await readFile(path.join(root,'public',files[route])));
  } catch(e) {send(res,e.status||400,{error:e.message});}
});
server.listen(Number(process.env.PORT||8099),process.env.HOST||(supervisor?'0.0.0.0':'127.0.0.1'),()=>console.log(`Keypad Studio: http://localhost:${process.env.PORT||8099} (${ha?'Home Assistant connection configured':'offline preview'})`));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{ha?.close();for(const c of clients)c.end();server.close(()=>process.exit(0));});
