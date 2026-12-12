/**
 * ESM named exports over LookonDomToMd (classic IIFE in dom-to-md.js).
 */
import './dom-to-md.js';

const D = () => globalThis.LookonDomToMd;

export function domToMarkdown(...args) {
  return D().domToMarkdown(...args);
}
export function readable(...args) {
  return D().readable(...args);
}
export function toSearchText(...args) {
  return D().toSearchText(...args);
}
export function tableToGfm(...args) {
  return D().tableToGfm(...args);
}
