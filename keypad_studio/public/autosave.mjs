// Keep a synchronous browser recovery copy before starting any background request.
// One request per keypad is in flight; an older response never clears newer edits.
export class DraftAutosave {
  constructor({save, storage, namespace, onStatus = () => {}, delay = 400, retryDelay = 3000}) {
    Object.assign(this, {save, storage, namespace, onStatus, delay, retryDelay});
    this.entries = new Map();
  }
  key(ieee) {return `${this.namespace}:draft:${ieee}`;}
  report(entry) {
    this.onStatus({ieee:entry.body.draft.ieee, pending:entry.pending, saving:!!entry.inFlight,
      browserSaved:entry.browserSaved, error:entry.error, conflict:entry.conflict});
  }
  checkpoint(entry) {
    try {
      this.storage.setItem(this.key(entry.body.draft.ieee), JSON.stringify({body:entry.body, revision:entry.revision}));
      entry.browserSaved = true;
    } catch {entry.browserSaved = false;}
  }
  open(ieee, record) {
    const existing = this.entries.get(ieee);
    if (existing) {this.report(existing);return {...structuredClone(existing.body), conflict:existing.conflict};}
    const entry = {body:{draft:structuredClone(record.draft), hash:record.hash ?? null}, revision:record.revision ?? null,
      pending:false, version:0, browserSaved:false, conflict:false, error:null, timer:null, inFlight:null};
    let recovered = false;
    try {
      const cached = JSON.parse(this.storage.getItem(this.key(ieee)) || 'null');
      if (cached?.body?.draft?.ieee === ieee) {
        if (JSON.stringify(cached.body) === JSON.stringify(entry.body)) this.storage.removeItem(this.key(ieee));
        else {
          entry.body = cached.body;entry.pending = true;entry.version++;entry.browserSaved = true;recovered = true;
          if (cached.revision !== entry.revision) {
            entry.conflict = true;entry.error = 'This keypad was edited elsewhere. Your recovered edits are kept in this browser.';
          }
        }
      }
    } catch { /* A malformed or blocked cache must not prevent server drafts loading. */ }
    this.entries.set(ieee, entry);
    if (entry.pending && !entry.conflict) this.schedule(entry);
    this.report(entry);
    return {...structuredClone(entry.body), recovered, conflict:entry.conflict};
  }
  edit(body) {
    const ieee = body.draft.ieee, entry = this.entries.get(ieee);
    if (!entry) throw new Error('The keypad draft is not loaded.');
    entry.body = structuredClone(body);entry.pending = true;entry.version++;
    this.checkpoint(entry);this.schedule(entry);this.report(entry);
  }
  schedule(entry, delay = this.delay) {
    clearTimeout(entry.timer);
    if (entry.conflict) return;
    entry.timer = setTimeout(() => this.flush(entry.body.draft.ieee).catch(() => {}), delay);
  }
  async flush(ieee) {
    const entry = this.entries.get(ieee);
    if (!entry) return;
    clearTimeout(entry.timer);entry.timer = null;
    if (entry.conflict) throw new Error(entry.error);
    if (entry.inFlight) {await entry.inFlight;return this.flush(ieee);}
    if (!entry.pending) return;
    const body = structuredClone(entry.body), version = entry.version;
    entry.inFlight = Promise.resolve().then(() => this.save({...body, expectedRevision:entry.revision}));
    entry.error = null;this.report(entry);
    try {
      const result = await entry.inFlight;
      entry.revision = result.revision;
      if (entry.version === version) {
        entry.pending = false;
        // Only remove our checkpoint, not newer work written by another editor tab.
        try {
          const cached = JSON.parse(this.storage.getItem(this.key(ieee)) || 'null');
          if (JSON.stringify(cached?.body) === JSON.stringify(body)) this.storage.removeItem(this.key(ieee));
        } catch { /* Server has confirmed persistence. */ }
        entry.browserSaved = false;
      } else this.checkpoint(entry);
    } catch (error) {
      entry.error = error.message;
      entry.conflict = error.status === 409;
      this.checkpoint(entry);
      if (!entry.conflict) this.schedule(entry, this.retryDelay);
      throw error;
    } finally {entry.inFlight = null;this.report(entry);}
    if (entry.pending) return this.flush(ieee);
  }
  flushAll() {return Promise.allSettled([...this.entries.keys()].map(ieee => this.flush(ieee)));}
  revision(ieee) {return this.entries.get(ieee)?.revision ?? null;}
  resolve(ieee, record, keepLocal) {
    const entry = this.entries.get(ieee);
    if (!entry?.conflict) return;
    const local = structuredClone(entry.body);
    // Retain a recovery copy even when the user chooses the server's version.
    try {
      this.storage.setItem(`${this.key(ieee)}:recovery:${Date.now()}`, JSON.stringify(local));
      this.storage.removeItem(this.key(ieee));
    } catch {throw new Error('Export your settings before resolving this conflict; browser recovery storage is unavailable.');}
    this.entries.delete(ieee);
    const restored = this.open(ieee, record);
    if (keepLocal) {this.edit({...local, hash:record.hash ?? null});return {...local, hash:record.hash ?? null};}
    return restored;
  }
  pending(ieee) {return !!this.entries.get(ieee)?.pending;}
  unsafeToLeave() {return [...this.entries.values()].some(entry => entry.pending && !entry.browserSaved);}
  async exclusive(ieee, operation) {
    // Pause background writes while applying an automation. Edits made meanwhile
    // still checkpoint immediately and are saved after the operation returns.
    await this.flush(ieee);
    const entry = this.entries.get(ieee);
    const version = entry.version;
    entry.inFlight = Promise.resolve().then(() => operation(structuredClone(entry.body), entry.revision));
    this.report(entry);
    try {
      const result = await entry.inFlight;
      entry.revision = result.revision;
      entry.body.hash = result.hash;
      if (entry.version !== version) this.checkpoint(entry);
      return result;
    } finally {
      entry.inFlight = null;
      if (entry.pending) this.schedule(entry, 0);
      this.report(entry);
    }
  }
  dispose() {for (const entry of this.entries.values()) clearTimeout(entry.timer);}
}
