/** CommonJS loader for vendored sql.js. Call only from .cjs. */
'use strict';

const path = require('path');

const root = path.join(__dirname, '..', '..');
const vendorDir = path.join(root, 'src', 'vendor', 'sqljs');
const initSqlJs = require(path.join(vendorDir, 'sql-wasm.js'));

async function createSqlJs() {
  const SQL = await initSqlJs({
    locateFile: (f) => path.join(vendorDir, f),
  });
  return {
    SQL,
    initSqlJs,
    root,
    wasmUrl: path.join(vendorDir, 'sql-wasm.wasm'),
  };
}

module.exports = { createSqlJs, root };
