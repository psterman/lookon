import './saved-core.js';
const { canonicalUrl } = globalThis.LookonSavedCore;
export const DB_NAME = 'lookon-saved-answers';
export const DB_VERSION = 3;
/** Kimi bookmarks store a short quote + ids only — not the full answer body. */
export const POINTER_QUOTE_MAX = 280;
export const POINTER_QUESTION_MAX = 500;

export function openSavedDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('answers')) {
        const store = db.createObjectStore('answers', { keyPath: 'id' });
        store.createIndex('dedupe', 'dedupe', { unique: true });
      }
      if (!db.objectStoreNames.contains('folders')) {
        db.createObjectStore('folders', { keyPath: 'id' });
      }
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(Error('blocked'));
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
  });
}

async function transaction(stores, mode, fn) {
  const names = Array.isArray(stores) ? stores : [stores];
  const db = await openSavedDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error || Error('storage'));
      const fail = (error) => {
        reject(error);
        try {
          tx.abort();
        } catch {
          /* ignore */
        }
      };
      try {
        const bag = Object.fromEntries(names.map((n) => [n, tx.objectStore(n)]));
        fn(bag, (value) => {
          result = value;
        }, fail);
      } catch (error) {
        fail(error);
      }
    });
  } finally {
    db.close();
  }
}

const answersTx = (mode, fn) =>
  transaction('answers', mode, (bag, done, fail) => fn(bag.answers, done, fail));

export const POINTER_PLATFORMS = new Set([
  'kimi',
  'chatgpt',
  'gemini',
  'deepseek',
  'doubao',
  'yuanbao',
]);

export async function makeRecord(raw) {
  if (!raw || typeof raw.answer !== 'string' || !raw.answer.trim()) throw Error('empty');
  const pointer = POINTER_PLATFORMS.has(raw.platform) || raw.kind === 'pointer';
  const platform = POINTER_PLATFORMS.has(raw.platform)
    ? raw.platform
    : (pointer && globalThis.LookonSavedCore?.platformFromUrl?.(raw.url)) || 'selection';
  if (!pointer && raw.answer.length > 2_000_000) throw Error('tooLarge');
  const url = canonicalUrl(raw.url);
  const str = (x, max = 2000) => (typeof x === 'string' ? x.slice(0, max) : null);
  const locator = raw.locator || {};
  const messageId = str(raw.messageId);
  const full = raw.answer.trim();
  const answer = pointer ? full.slice(0, POINTER_QUOTE_MAX) : full;
  const question = str(raw.question, pointer ? POINTER_QUESTION_MAX : 100_000);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(answer)))]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
  // Pointers dedupe on conversation message id when present; otherwise quote+order.
  const dedupe = pointer
    ? JSON.stringify(messageId ? [url, messageId] : [url, hash, locator.order ?? null, question])
    : JSON.stringify([url, messageId, hash, question, messageId ? null : locator.order ?? null]);
  const order = Number.isInteger(locator.order) ? locator.order : null;
  const dimsIn = raw.dims && typeof raw.dims === 'object' ? raw.dims : {};
  const folderId = typeof raw.folderId === 'string' && raw.folderId.trim() ? raw.folderId.trim() : null;
  return {
    schemaVersion: pointer ? 2 : 1,
    kind: pointer ? 'pointer' : 'text',
    id: crypto.randomUUID(),
    platform: pointer ? platform : 'selection',
    url,
    title: str(raw.title) || '',
    conversationId: str(raw.conversationId),
    messageId,
    answer,
    question,
    questionStatus: question ? 'captured' : 'unavailable',
    savedAt: Date.now(),
    folderId,
    locator: {
      quote: answer.slice(0, 240),
      before: str(locator.before, 240),
      after: str(locator.after, 240),
      order,
    },
    dims: {
      chars: Number.isInteger(dimsIn.chars) ? dimsIn.chars : full.length,
      turn: Number.isInteger(dimsIn.turn) ? dimsIn.turn : order != null ? order + 1 : null,
      hasCode: Boolean(dimsIn.hasCode),
      hasTable: Boolean(dimsIn.hasTable),
    },
    contentHash: hash,
    completeness: pointer ? 'pointer' : raw.completeness === 'stable' ? 'stable' : 'possibly-incomplete',
    attachments: { status: 'not-saved', detected: Boolean(raw.attachments?.detected) },
    dedupe,
  };
}

export async function saveRecord(raw) {
  const record = await makeRecord(raw);
  return answersTx('readwrite', (store, done, fail) => {
    const req = store.index('dedupe').get(record.dedupe);
    req.onsuccess = () => {
      try {
        if (req.result) {
          // Keep existing id/dedupe; optionally attach to a folder if newly requested.
          const existing = req.result;
          if (record.folderId && !existing.folderId) {
            existing.folderId = record.folderId;
            store.put(existing);
          }
          done({ record: existing, duplicate: true });
        } else {
          store.add(record);
          done({ record, duplicate: false });
        }
      } catch (error) {
        fail(error);
      }
    };
  });
}

export const listRecords = () =>
  answersTx('readonly', (s, done) => {
    s.getAll().onsuccess = (e) => done(e.target.result || []);
  });
export const getRecord = (id) =>
  answersTx('readonly', (s, done) => {
    s.get(id).onsuccess = (e) => done(e.target.result);
  });
export const deleteRecord = (id) =>
  answersTx('readwrite', (s, done) => {
    s.delete(id);
    done(true);
  });

export function makeFolder({ title, sourceUrl = null } = {}) {
  const name = String(title || '').replace(/\s+/g, ' ').trim() || '未命名对话';
  return {
    id: crypto.randomUUID(),
    title: name.slice(0, 200),
    createdAt: Date.now(),
    sourceUrl: typeof sourceUrl === 'string' ? sourceUrl.slice(0, 2000) : null,
  };
}

export const listFolders = () =>
  transaction('folders', 'readonly', (bag, done) => {
    bag.folders.getAll().onsuccess = (e) => done(e.target.result || []);
  });

export async function createFolder(raw) {
  const folder = makeFolder(raw || {});
  await transaction('folders', 'readwrite', (bag, done, fail) => {
    try {
      bag.folders.add(folder);
      done(folder);
    } catch (error) {
      fail(error);
    }
  });
  return folder;
}

export async function renameFolder(id, title) {
  const name = String(title || '').replace(/\s+/g, ' ').trim();
  if (!name) throw Error('empty');
  return transaction('folders', 'readwrite', (bag, done, fail) => {
    const req = bag.folders.get(id);
    req.onsuccess = () => {
      try {
        const folder = req.result;
        if (!folder) throw Error('missing');
        folder.title = name.slice(0, 200);
        bag.folders.put(folder);
        done(folder);
      } catch (error) {
        fail(error);
      }
    };
  });
}

/** Delete folder; unfile its records (do not delete answers). */
export async function deleteFolder(id) {
  return transaction(['folders', 'answers'], 'readwrite', (bag, done, fail) => {
    const req = bag.folders.get(id);
    req.onsuccess = () => {
      try {
        if (!req.result) {
          done(true);
          return;
        }
        bag.folders.delete(id);
        const all = bag.answers.getAll();
        all.onsuccess = () => {
          try {
            for (const row of all.result || []) {
              if (row.folderId === id) {
                row.folderId = null;
                bag.answers.put(row);
              }
            }
            done(true);
          } catch (error) {
            fail(error);
          }
        };
      } catch (error) {
        fail(error);
      }
    };
  });
}

/**
 * Move or copy records into a folder (or root when folderId is null).
 * copy=true duplicates via saveRecord with a fresh id; move updates folderId in place.
 */
export async function moveRecords({ ids = [], folderId = null, copy = false } = {}) {
  const target = typeof folderId === 'string' && folderId.trim() ? folderId.trim() : null;
  if (target) {
    const folders = await listFolders();
    if (!folders.some((f) => f.id === target)) throw Error('missing');
  }
  let moved = 0;
  let copied = 0;
  for (const id of ids) {
    const row = await getRecord(id);
    if (!row) continue;
    if (copy) {
      const { toSaveRaw } = globalThis.LookonSavedCore;
      const raw = toSaveRaw(row);
      raw.folderId = target;
      // Force new dedupe by clearing messageId collision path when same folder — use new random salt via id-only.
      // Keep content; if duplicate of existing in same conversation, skip.
      const out = await saveRecord(raw);
      if (out.duplicate) {
        // Attach existing to folder if needed.
        if (target && out.record && out.record.folderId !== target) {
          out.record.folderId = target;
          await answersTx('readwrite', (s, done, fail) => {
            try {
              s.put(out.record);
              done(true);
            } catch (e) {
              fail(e);
            }
          });
          moved += 1;
        }
      } else {
        copied += 1;
      }
    } else {
      row.folderId = target;
      await answersTx('readwrite', (s, done, fail) => {
        try {
          s.put(row);
          done(true);
        } catch (e) {
          fail(e);
        }
      });
      moved += 1;
    }
  }
  return { moved, copied };
}

export async function saveBatch(list, { folderId = null } = {}) {
  let added = 0;
  let skipped = 0;
  const records = [];
  for (const raw of Array.isArray(list) ? list : []) {
    try {
      const payload = { ...raw, folderId: folderId || raw.folderId || null };
      const out = await saveRecord(payload);
      if (out.duplicate) skipped += 1;
      else added += 1;
      records.push(out.record);
    } catch {
      skipped += 1;
    }
  }
  return { added, skipped, records };
}

/** Merge exported/mirrored rows by dedupe; never overwrite existing. */
export async function importRecords(list, { folders = [] } = {}) {
  const { toSaveRaw } = globalThis.LookonSavedCore;
  let foldersAdded = 0;
  const idMap = Object.create(null);
  for (const folder of Array.isArray(folders) ? folders : []) {
    if (!folder || typeof folder !== 'object') continue;
    const oldId = typeof folder.id === 'string' ? folder.id : null;
    try {
      const created = await createFolder({
        title: folder.title,
        sourceUrl: folder.sourceUrl || null,
      });
      if (oldId) idMap[oldId] = created.id;
      foldersAdded += 1;
    } catch {
      /* skip */
    }
  }
  let added = 0;
  let skipped = 0;
  for (const row of Array.isArray(list) ? list : []) {
    try {
      const raw = toSaveRaw(row);
      if (row.folderId && idMap[row.folderId]) raw.folderId = idMap[row.folderId];
      else if (row.folderId && !idMap[row.folderId]) raw.folderId = null;
      const out = await saveRecord(raw);
      if (out.duplicate) skipped += 1;
      else added += 1;
    } catch {
      skipped += 1;
    }
  }
  return { added, skipped, foldersAdded };
}
