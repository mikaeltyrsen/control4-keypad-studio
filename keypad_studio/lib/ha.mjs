import {EventEmitter} from 'node:events';
export class HAClient extends EventEmitter {
  constructor({url, token, supervisor = false}) {
    super(); this.token = token; this.base = url.replace(/\/$/, ''); this.supervisor = supervisor;
    this.pending = new Map(); this.nextId = 1; this.connected = false; this.stopped = false;
  }
  async rest(path, {method = 'GET', body} = {}) {
    const res = await fetch(`${this.base}/api/${path}`, {method, headers:{Authorization:`Bearer ${this.token}`,'Content-Type':'application/json'},
      ...(body === undefined ? {} : {body:JSON.stringify(body)}), signal:AbortSignal.timeout(15000)});
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Home Assistant ${method} ${path}: ${res.status} ${(await res.text()).slice(0,800)}`);
    return res.status === 204 ? null : res.json();
  }
  connect() {
    if (this.stopped) return;
    const wsUrl = this.supervisor ? 'ws://supervisor/core/websocket' : this.base.replace(/^http/, 'ws') + '/api/websocket';
    const ws = this.ws = new WebSocket(wsUrl);
    const handshake = setTimeout(() => ws.close(), 15000);
    ws.onmessage = async ({data}) => {
      let m; try {m = JSON.parse(data);} catch {return;}
      if (m.type === 'auth_required') ws.send(JSON.stringify({type:'auth',access_token:this.token}));
      if (m.type === 'auth_invalid') {this.emit('status', {connected:false,error:'Home Assistant authentication failed'}); ws.close();}
      if (m.type === 'auth_ok') {
        clearTimeout(handshake); this.connected = true;
        try {
          await this.command('subscribe_events', {event_type:'state_changed'});
          this.emit('status', {connected:true,version:m.ha_version});
        } catch (e) {this.emit('status',{connected:false,error:e.message}); ws.close();}
      }
      if (m.type === 'event') this.emit('event',m.event);
      if (m.type === 'result' || m.type === 'pong') {
        const p = this.pending.get(m.id);
        if (p) {clearTimeout(p.timer);this.pending.delete(m.id); m.success === false ? p.reject(new Error(m.error?.message || 'HA command failed')) : p.resolve(m.result);}
      }
    };
    ws.onerror = () => this.emit('status',{connected:false,error:'Home Assistant connection failed'});
    ws.onclose = () => {
      clearTimeout(handshake); this.connected = false;
      for (const p of this.pending.values()) {clearTimeout(p.timer);p.reject(new Error('Home Assistant disconnected'));}
      this.pending.clear(); this.emit('status',{connected:false});
      if (!this.stopped) this.retry = setTimeout(() => this.connect(),5000);
    };
    this.heartbeat = setInterval(() => {if(this.connected) this.command('ping').catch(() => ws.close());},30000);
    ws.addEventListener('close',()=>clearInterval(this.heartbeat));
  }
  command(type, data = {}) {
    if (!this.connected) return Promise.reject(new Error('Home Assistant is not connected'));
    const id = this.nextId++;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error(`HA ${type} timed out`));},15000);
      this.pending.set(id,{resolve,reject,timer}); this.ws.send(JSON.stringify({id,type,...data}));
    });
  }
  close() {this.stopped=true;clearTimeout(this.retry);clearInterval(this.heartbeat);this.ws?.close();}
}
