import test from 'node:test';
import assert from 'node:assert/strict';
import {HAClient} from '../keypad_studio/lib/ha.mjs';

test('WebSocket authenticates, subscribes, forwards live events, and rejects commands on disconnect',async t=>{
  const Original=globalThis.WebSocket;
  class Socket {
    listeners={};sent=[];
    constructor(url){this.url=url;}
    send(raw){const m=JSON.parse(raw);this.sent.push(m);if(m.type==='subscribe_events')queueMicrotask(()=>this.message({id:m.id,type:'result',success:true,result:null}));}
    message(m){return this.onmessage({data:JSON.stringify(m)});}
    addEventListener(type,fn){this.listeners[type]=fn;}
    close(){this.listeners.close?.();this.onclose?.();}
  }
  globalThis.WebSocket=Socket;
  const client=new HAClient({url:'http://localhost:8123',token:'test-only-token'});
  t.after(()=>{client.close();globalThis.WebSocket=Original;});
  client.connect();await client.ws.message({type:'auth_required'});
  assert.deepEqual(client.ws.sent[0],{type:'auth',access_token:'test-only-token'});
  await client.ws.message({type:'auth_ok',ha_version:'2026.11'});
  assert.equal(client.connected,true);assert.equal(client.ws.sent[1].event_type,'state_changed');
  let received;client.once('event',e=>{received=e;});await client.ws.message({type:'event',event:{data:{wire:1}}});assert.deepEqual(received,{data:{wire:1}});
  const pending=client.command('get_config');client.close();await assert.rejects(pending,/disconnected/);
});

test('REST uses server-side bearer auth, treats 404 as absent, and exposes write failures',async t=>{
  const original=globalThis.fetch;const calls=[];
  globalThis.fetch=async(url,options)=>{calls.push({url,options});return {status:404,ok:false};};
  t.after(()=>{globalThis.fetch=original;});
  const client=new HAClient({url:'http://localhost:8123/',token:'test-only-token'});
  assert.equal(await client.rest('config/automation/config/c4ks_test'),null);
  assert.equal(calls[0].options.headers.Authorization,'Bearer test-only-token');
  assert.equal(calls[0].url,'http://localhost:8123/api/config/automation/config/c4ks_test');
  globalThis.fetch=async()=>({status:400,ok:false,text:async()=>'invalid config'});
  await assert.rejects(client.rest('config/automation/config/c4ks_test',{method:'POST',body:{}}),/400 invalid config/);
});
