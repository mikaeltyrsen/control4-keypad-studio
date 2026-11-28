import {readFile, writeFile, rename, mkdir, unlink} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {hash} from './save.mjs';
import {normalizeDraft} from '../public/layout.mjs';

export async function atomicJSON(file, value) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {await writeFile(temporary, JSON.stringify(value, null, 2), {mode:0o600});await rename(temporary, file);}
  finally {await unlink(temporary).catch(() => {});}
}

export class DraftStore {
  constructor(directory) {this.directory = directory;this.queues = new Map();}
  file(ieee) {
    if (!/^0x[0-9a-f]{16}$/.test(ieee)) throw new Error('Invalid keypad identity');
    return path.join(this.directory, `${ieee}.json`);
  }
  async read(ieee) {
    try {
      const raw = JSON.parse(await readFile(this.file(ieee), 'utf8'));
      return {...raw, draft:normalizeDraft(raw.draft), revision:raw.revision || hash(raw)};
    } catch (error) {if (error.code === 'ENOENT') return null;throw error;}
  }
  async locked(ieee, operation) {
    const previous = this.queues.get(ieee) || Promise.resolve();
    const result = previous.catch(() => {}).then(operation);
    this.queues.set(ieee, result);
    try {return await result;}
    finally {if (this.queues.get(ieee) === result) this.queues.delete(ieee);}
  }
  check(current, expectedRevision) {
    if (expectedRevision === undefined || expectedRevision !== (current?.revision ?? null)) {
      const error = new Error('This keypad has newer saved edits. Reopen the designer to recover your work before continuing.');
      error.status = 409;throw error;
    }
  }
  async write(body) {
    const record = {draft:normalizeDraft(body.draft), hash:body.hash ?? null, revision:randomUUID(), updatedAt:new Date().toISOString()};
    await mkdir(this.directory, {recursive:true});
    await atomicJSON(this.file(record.draft.ieee), record);
    return record;
  }
  save(body) {
    return this.locked(body.draft.ieee, async () => {
      const current = await this.read(body.draft.ieee);
      // A previous save may have succeeded even if its HTTP response was lost.
      if (current && hash({draft:current.draft, hash:current.hash}) === hash({draft:normalizeDraft(body.draft), hash:body.hash ?? null})) return current;
      this.check(current, body.expectedRevision);
      return this.write(body);
    });
  }
}
