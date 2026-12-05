/**
 * Read-only Blob/File VFS for wa-sqlite (Asyncify).
 * Pages are fetched with blob.slice(offset, offset+n) — does not load the whole DB.
 * Shared by Marvis data.db and Cursor state.vscdb adapters.
 */
import * as VFS from '../vendor/wa-sqlite/src/VFS.js';

function basename(name) {
  const s = String(name || '').replace(/\\/g, '/');
  const q = s.indexOf('?');
  const path = q >= 0 ? s.slice(0, q) : s;
  const i = path.lastIndexOf('/');
  return i >= 0 ? path.slice(i + 1) : path;
}

/**
 * @typedef {{ kind: 'blob', blob: Blob, name: string, flags: number } | { kind: 'mem', data: Uint8Array, size: number, name: string, flags: number }} LookonFileEntry
 */

export class LookonBlobVFS extends VFS.Base {
  name = 'lookon-blob';

  /** @type {Map<string, Blob>} */
  #blobs = new Map();

  /** @type {Map<number, LookonFileEntry>} */
  #open = new Map();

  /**
   * @param {Record<string, Blob|File|null|undefined>} files map of basename → Blob
   */
  setFiles(files) {
    this.#blobs.clear();
    for (const [key, value] of Object.entries(files || {})) {
      if (!value) continue;
      const name = basename(key);
      if (!name) continue;
      this.#blobs.set(name, value);
    }
  }

  /**
   * @param {string?} name
   * @param {number} fileId
   * @param {number} flags
   * @param {DataView} pOutFlags
   */
  xOpen(name, fileId, flags, pOutFlags) {
    return this.handleAsync(async () => {
      const raw = name == null ? `null_${fileId}` : String(name);
      const base = basename(raw) || `null_${fileId}`;
      let blob = this.#blobs.get(base);

      if (!blob) {
        if (flags & VFS.SQLITE_OPEN_CREATE) {
          // Journals / temp files — keep tiny in-memory buffers, never page the main DB.
          const entry = {
            kind: 'mem',
            name: base,
            flags,
            data: new Uint8Array(0),
            size: 0,
          };
          this.#open.set(fileId, entry);
          pOutFlags.setInt32(0, flags, true);
          return VFS.SQLITE_OK;
        }
        return VFS.SQLITE_CANTOPEN;
      }

      this.#open.set(fileId, {
        kind: 'blob',
        name: base,
        flags,
        blob,
      });
      pOutFlags.setInt32(0, flags, true);
      return VFS.SQLITE_OK;
    });
  }

  xClose(fileId) {
    this.#open.delete(fileId);
    return VFS.SQLITE_OK;
  }

  /**
   * @param {number} fileId
   * @param {Uint8Array} pData
   * @param {number} iOffset
   */
  xRead(fileId, pData, iOffset) {
    return this.handleAsync(async () => {
      const file = this.#open.get(fileId);
      if (!file) return VFS.SQLITE_IOERR_READ;

      if (file.kind === 'mem') {
        const bgn = Math.min(iOffset, file.size);
        const end = Math.min(iOffset + pData.byteLength, file.size);
        const n = end - bgn;
        if (n > 0) pData.set(file.data.subarray(bgn, end));
        if (n < pData.byteLength) {
          pData.fill(0, n);
          return VFS.SQLITE_IOERR_SHORT_READ;
        }
        return VFS.SQLITE_OK;
      }

      const end = iOffset + pData.byteLength;
      const slice = file.blob.slice(iOffset, end);
      const buf = new Uint8Array(await slice.arrayBuffer());
      const n = buf.byteLength;
      if (n > 0) pData.set(buf.subarray(0, Math.min(n, pData.byteLength)));
      if (n < pData.byteLength) {
        pData.fill(0, n);
        return VFS.SQLITE_IOERR_SHORT_READ;
      }
      return VFS.SQLITE_OK;
    });
  }

  /**
   * @param {number} fileId
   * @param {Uint8Array} pData
   * @param {number} iOffset
   */
  xWrite(fileId, pData, iOffset) {
    const file = this.#open.get(fileId);
    if (!file || file.kind !== 'mem') return VFS.SQLITE_IOERR_WRITE;
    const need = iOffset + pData.byteLength;
    if (need > file.data.byteLength) {
      const next = new Uint8Array(Math.max(need, file.data.byteLength * 2 || 256));
      next.set(file.data.subarray(0, file.size));
      file.data = next;
    }
    file.data.set(pData, iOffset);
    file.size = Math.max(file.size, need);
    return VFS.SQLITE_OK;
  }

  xTruncate(fileId, iSize) {
    const file = this.#open.get(fileId);
    if (!file || file.kind !== 'mem') return VFS.SQLITE_IOERR;
    file.size = Math.min(file.size, iSize);
    return VFS.SQLITE_OK;
  }

  xSync() {
    return VFS.SQLITE_OK;
  }

  /**
   * @param {number} fileId
   * @param {DataView} pSize64
   */
  xFileSize(fileId, pSize64) {
    return this.handleAsync(async () => {
      const file = this.#open.get(fileId);
      if (!file) return VFS.SQLITE_IOERR;
      const size = file.kind === 'mem' ? file.size : Number(file.blob.size) || 0;
      pSize64.setBigInt64(0, BigInt(size), true);
      return VFS.SQLITE_OK;
    });
  }

  xDelete(name) {
    // Never delete user Blobs; ignore journal deletes.
    void name;
    return VFS.SQLITE_OK;
  }

  /**
   * @param {string} name
   * @param {number} flags
   * @param {DataView} pResOut
   */
  xAccess(name, flags, pResOut) {
    void flags;
    const base = basename(name);
    pResOut.setInt32(0, this.#blobs.has(base) ? 1 : 0, true);
    return VFS.SQLITE_OK;
  }
}

/** @deprecated use LookonBlobVFS */
export const MarvisBlobVFS = LookonBlobVFS;

export default LookonBlobVFS;
