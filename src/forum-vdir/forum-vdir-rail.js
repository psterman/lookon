/**
 * Forum virtual directory — Guomu single-column outer rail + preview card.
 *
 * Layout (code_artifact.html Guomu dock):
 *   one right column · top pill · page ruler (non-overlapping chips) + viewPage ticks
 *   sparse page anchors + gap scrub segments · idle fades opacity (stays on-screen)
 *   page change flashes top pill + active badge
 *
 * Scrub changes viewPage only (DOM listPage stays put).
 * Expects LookonForumVdirCore on globalThis. Exposes LookonForumVdirRail.
 */
(function (root) {
  'use strict';

  const Core = () => root.LookonForumVdirCore;

  const HOST_ID = 'lookon-forum-vdir-host';
  const STYLE = `
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
:host {
  all: initial;
  display: block !important;
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  pointer-events: none !important;
  z-index: 2147483000 !important;
  overflow: visible !important;
}
* { box-sizing: border-box; font-family: Inter, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
:host {
  /* Soft Green — align ui (4).html tab 3 */
  --accent: #059669;
  --accent-dark: #047857;
  --accent-soft: #ecfdf5;
  --accent-ring: #a7f3d0;
  --ink: #0f172a;
  --muted: #64748b;
  --line: #e2e8f0;
  --slate: #94a3b8;
  --soft-btn-bg: #ecfdf5;
  --soft-btn-border: #a7f3d0;
  --soft-btn-fg: #047857;
  --ghost-btn-bg: #ffffff;
  --ghost-btn-border: #e2e8f0;
  --ghost-btn-fg: #475569;
}
.wrap {
  position: absolute;
  right: 6px;
  top: 44px;
  bottom: 16px;
  width: 56px;
  z-index: 1;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 10px 6px;
  border-radius: 16px;
  /* ui(4): transparent rail — no frosted track */
  background: transparent;
  border: 1px solid transparent;
  overflow: visible;
  transition: opacity 0.32s ease;
  opacity: 0.72;
  filter: drop-shadow(0 0 1px rgba(100, 116, 139, 0.45));
}
.wrap.is-hot {
  opacity: 1;
  background: transparent;
  border-color: transparent;
  box-shadow: none;
  filter: drop-shadow(0 0 1.5px rgba(100, 116, 139, 0.55));
}
.wrap.is-idle { opacity: 0.72; }
.wrap.is-dim { opacity: 0.8; }
.top-pill {
  pointer-events: auto;
  cursor: pointer;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /* Compact P2/32 — avoid「目录 ·」overflow clip */
  font-size: 10px;
  font-weight: 700;
  color: #0f172a;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  padding: 2px 8px;
  border-radius: 999px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
  margin-bottom: 8px;
  letter-spacing: 0.01em;
  transition: background 0.2s ease, color 0.2s ease, border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
  white-space: nowrap;
  max-width: 100%;
}
.wrap.is-hot .top-pill {
  background: #ffffff;
  color: #0f172a;
  border-color: #cbd5e1;
}
.top-pill.is-flash {
  animation: vdir-page-flash 0.7s ease;
}
@keyframes vdir-page-flash {
  0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(5, 150, 105, 0.4); }
  35% { transform: scale(1.08); box-shadow: 0 0 0 6px rgba(5, 150, 105, 0.18); border-color: #a7f3d0; }
  100% { transform: scale(1); box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08); }
}
.rail-canvas {
  pointer-events: auto;
  flex: 1 1 auto;
  width: 100%;
  min-height: 120px;
  touch-action: none;
  cursor: pointer;
  background: transparent !important;
  display: block;
}
.edge-hit {
  pointer-events: auto;
  position: absolute;
  right: 0;
  top: 44px;
  bottom: 16px;
  width: 10px;
  z-index: 0;
  background: transparent;
}
.preview.is-xhs .pv-actions, .preview.is-xhs .gesture, .preview.is-xhs .jump-panel { display: none !important; }
.preview {
  pointer-events: none;
  position: fixed;
  z-index: 2147483001;
  width: 360px;
  max-width: min(360px, calc(100vw - 80px));
  padding: 18px 18px 16px;
  border-radius: 16px;
  background: #ffffff;
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid #e2e8f0;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.04);
  color: var(--ink);
  opacity: 0;
  transform: translateX(8px) scale(0.97);
  transition: opacity 0.15s ease, transform 0.15s cubic-bezier(0.2, 0.8, 0.2, 1), border-color 0.12s, filter 0.12s;
  --arrow-top: 26px;
}
.preview.is-on {
  opacity: 1;
  transform: translateX(0) scale(1);
  pointer-events: auto;
}
.preview::after {
  content: '';
  position: absolute;
  right: -6px;
  top: var(--arrow-top, 26px);
  width: 11px;
  height: 11px;
  background: #fff;
  border-top: 1px solid var(--line);
  border-right: 1px solid var(--line);
  transform: translateY(-50%) rotate(45deg);
}
.preview.is-tier-bg {
  border-color: var(--accent-ring);
  box-shadow: 0 14px 36px rgba(5, 150, 105, 0.16), 0 0 0 1px rgba(255,255,255,0.5) inset;
}
.preview.is-tier-cancel {
  border: 1.5px dashed #dc2626;
  opacity: 0.55;
  filter: grayscale(0.7);
  transform: scale(0.96) rotate(-1.5deg);
}
.preview .card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}
.preview .card-head-left {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.preview .card-page-tag {
  flex: 0 0 auto;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 600;
  border-radius: 6px;
  background: var(--soft-btn-bg);
  color: var(--soft-btn-fg);
  border: 1px solid var(--soft-btn-border);
}
.preview .card-badge {
  flex: 0 0 auto;
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 600;
  border-radius: 6px;
  background: #fef2f2;
  color: #dc2626;
}
.preview .card-badge.is-hot {
  background: #fffbeb;
  color: #d97706;
}
.preview .card-badge[hidden] { display: none; }
.preview .card-stats {
  font-size: 11px;
  color: #9ca3af;
  font-weight: 500;
  white-space: nowrap;
}
.preview .title {
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
  color: #0f172a;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
  margin-bottom: 4px;
}
.preview.is-tier-cancel .title { text-decoration: line-through; }
.preview.is-pinned {
  width: 360px;
  max-width: min(360px, calc(100vw - 80px));
  box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.06), 0 8px 10px -6px rgba(0, 0, 0, 0.03);
  border-color: #e5e7eb;
}
.preview .pv-rate {
  margin: 4px 0 0;
  padding: 0 2px;
  font: 500 11px/1.4 system-ui, sans-serif;
  color: #94a3b8;
}
.preview .pv-rate[hidden] { display: none !important; }
.preview .pv-rate .sig-hid {
  margin-left: 6px;
  color: #94a3b8;
  font-weight: 500;
}
.preview .pv-body {
  margin: 8px 0 0;
  padding: 0;
  border: 0;
  font-size: 13px;
  line-height: 1.55;
  color: #64748b;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 140px;
  overflow: auto;
}
.preview .pv-body[hidden],
.preview .pv-videos[hidden],
.preview .pv-hots[hidden],
.preview .pv-nav[hidden] { display: none !important; }
.preview .pv-videos {
  margin: 8px 0 0;
  display: grid;
  gap: 6px;
}
.preview .pv-video {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #0f172a;
  color: #e2e8f0;
  font-size: 12px;
}
.preview .pv-video-badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 4px;
  background: #334155;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
}
.preview .pv-video[data-platform="bilibili"] .pv-video-badge { background: #00a1d6; }
.preview .pv-video[data-platform="youtube"] .pv-video-badge { background: #ff0000; }
.preview .pv-video[data-platform="douyin"] .pv-video-badge { background: #fe2c55; }
.preview .pv-video[data-platform="xhs"] .pv-video-badge { background: #ff2442; }
.preview .pv-video-play {
  border: 0;
  border-radius: 999px;
  padding: 4px 12px;
  background: #22c55e;
  color: #052e16;
  font: 700 12px/1.2 system-ui, sans-serif;
  cursor: pointer;
}
.preview .pv-video-play:hover { filter: brightness(1.05); }
.preview .pv-video-play:disabled { opacity: 0.55; cursor: wait; }
.preview .pv-video-open {
  color: #93c5fd;
  text-decoration: none;
  margin-left: auto;
}
.preview .pv-video-open:hover { text-decoration: underline; }
.preview .pv-video-status {
  flex: 1 1 100%;
  color: #94a3b8;
  font-size: 11px;
}
.preview .pv-hots {
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid #f1f5f9;
  border-radius: 12px;
  background: rgba(248, 250, 252, 0.9);
}
.preview .pv-hots .h {
  font-size: 11px;
  font-weight: 600;
  color: #94a3b8;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  margin-bottom: 6px;
}
.preview .pv-hots ul {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 6px;
}
.preview .pv-hots li {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
  color: #475569;
  line-height: 1.35;
}
.preview .pv-hots .likes {
  flex: 0 0 auto;
  color: #d97706;
  font-weight: 650;
  font-size: 11px;
}
.preview .pv-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid #f1f5f9;
}
.preview .pv-nav button {
  appearance: none;
  border: 1px solid #e2e8f0;
  background: #fff;
  color: #64748b;
  border-radius: 10px;
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.preview .pv-nav button:hover { background: #f1f5f9; color: #0f172a; border-color: #cbd5e1; }
.preview .pv-nav button[data-nav-open] {
  background: var(--soft-btn-bg);
  border-color: var(--soft-btn-border);
  color: var(--soft-btn-fg);
}
.preview .pv-nav button[data-nav-open]:hover {
  background: #d1fae5; border-color: #6ee7b7; color: var(--soft-btn-fg);
}
.preview .pv-nav .cnt {
  margin-left: auto;
  font-size: 11px;
  color: #94a3b8;
  font-weight: 600;
}
.preview .pv-expand {
  appearance: none;
  border: 1px solid currentColor;
  border-radius: 7px;
  background: transparent;
  color: var(--accent-dark);
  font: 650 11px system-ui, sans-serif;
  cursor: pointer;
  padding: 4px 9px;
}
.preview .pv-actions { display: flex; gap: 6px; margin-top: 8px; }
.preview.is-page-jump .pv-actions { display: none; }
.preview .pv-expand[hidden] { display: none !important; }
.preview.is-page-jump .pv-body,
.preview.is-page-jump .pv-videos,
.preview.is-page-jump .pv-hots,
.preview.is-page-jump .pv-nav,
.preview.is-page-jump .pv-expand { display: none !important; }
.preview .pv-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 4px 0 2px;
  align-items: center;
}
.preview .pv-tags[hidden] { display: none !important; }
.preview .pv-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 650;
  line-height: 1.2;
  max-width: 11em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.preview .pv-tag.is-category {
  padding: 2px 7px 2px 5px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--pv-cat-color, #64748b) 14%, #fff);
  color: #0f172a;
}
.preview .pv-tag.is-category::before {
  content: "";
  width: 8px;
  height: 8px;
  border-radius: 2px;
  flex: 0 0 auto;
  background: var(--pv-cat-color, #64748b);
}
.preview .pv-tag.is-category.has-icon::before { display: none; }
.preview .pv-tag.is-dtag {
  padding: 1px 8px;
  border-radius: 10px;
  background: #eef2f7;
  color: #334155;
}
.preview .pv-tag-icon {
  width: 1em;
  height: 1em;
  flex: 0 0 auto;
  fill: currentColor;
}
.preview .pv-category-icon {
  width: 10px;
  height: 10px;
  flex: 0 0 auto;
  fill: currentColor;
}
.preview .pv-tag.is-sticky {
  padding: 1px 8px;
  border-radius: 6px;
  background: #fff1f2;
  color: #be123c;
}
:host(.is-dark) .preview .pv-tag.is-category {
  background: color-mix(in srgb, var(--pv-cat-color, #94a3b8) 22%, #18181b);
  color: #e4e4e7;
}
:host(.is-dark) .preview .pv-tag.is-dtag {
  background: #27272a;
  color: #d4d4d8;
}
:host(.is-dark) .preview .pv-tag.is-sticky {
  background: rgba(244, 63, 94, 0.14);
  color: #fb7185;
}
.preview .meta {
  font-size: 11px;
  color: #6b7280;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  margin-bottom: 4px;
}
.preview .meta:empty { display: none; }
.preview .meta .pv-node {
  display: inline-block;
  margin-inline-end: 6px;
  padding: 1px 7px;
  border: 1px solid currentColor;
  border-radius: 999px;
  color: inherit;
  text-decoration: none;
}
.preview .meta .pv-node:hover,
.preview .card-last a:hover { text-decoration: underline; }
.preview .card-last a { color: inherit; }
.preview .card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 10px;
  border-top: 0;
  font-size: 11px;
  color: #6b7280;
}
.preview .card-foot-left {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.preview .av {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  object-fit: cover;
  background: #ecfdf5;
  border: 1px solid rgba(167, 243, 208, 0.6);
  display: block;
  flex: 0 0 auto;
}
.preview .av-fallback {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid rgba(167, 243, 208, 0.6);
  font-size: 11px;
  font-weight: 600;
  flex: 0 0 auto;
}
.preview .av-fallback[hidden], .preview .av[hidden] { display: none; }
.preview .av-author {
  font-weight: 600;
  color: #374151;
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.preview .av.is-link,
.preview .av-fallback.is-link,
.preview .av-author.is-link {
  cursor: pointer;
}
.preview .av.is-link:hover,
.preview .av-fallback.is-link:hover {
  box-shadow: 0 0 0 2px rgba(22, 163, 74, 0.35);
}
.preview .av-author.is-link:hover {
  color: var(--accent-dark);
  text-decoration: underline;
}
.preview .card-time { color: #9ca3af; }
.preview .xhs-cover-wrap {
  position: relative;
  width: 100%;
  margin: 6px 0;
  border-radius: 14px;
  overflow: hidden;
  background: #e2e8f0;
  aspect-ratio: 3 / 4;
}
.preview .xhs-cover-wrap[hidden] { display: none !important; }
.preview .xhs-cover-wrap img[data-cover] {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 14px;
  margin: 0;
}
.preview .xhs-cover-wrap img[data-cover][hidden] { display: none !important; }
.preview .xhs-cover-wrap .xhs-gal-prev,
.preview .xhs-cover-wrap .xhs-gal-next {
  display: none !important;
}
.preview .xhs-cover-wrap .xhs-gal-count[hidden],
.preview .xhs-cover-stack[hidden] {
  display: none !important;
}
.preview .xhs-cover-wrap .xhs-gal-count {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 3;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.55);
  color: #fff;
  font: 650 11px/1.2 system-ui, sans-serif;
  pointer-events: none;
}
.preview .xhs-cover-stack {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  margin: 0 0 8px;
  background: #0f172a;
  border-radius: 0 0 14px 14px;
  overflow: hidden;
}
.preview .xhs-cover-stack img {
  display: block;
  width: 100%;
  height: auto;
  max-height: 280px;
  object-fit: contain;
  background: #0f172a;
  border: 0;
}
.preview.is-xhs-stack .xhs-cover-wrap {
  aspect-ratio: auto;
  border-radius: 14px 14px 0 0;
}
.preview.is-xhs-stack .xhs-cover-wrap img[data-cover] {
  max-height: 240px;
  height: auto;
  object-fit: contain;
  background: #0f172a;
}
.preview .xhs-cover-metrics {
  position: absolute;
  left: 10px;
  bottom: 10px;
  z-index: 2;
  display: inline-flex;
  align-items: stretch;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
  color: #fff;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}
.preview .xhs-cover-metrics[hidden] { display: none !important; }
.preview .xhs-cm {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  min-width: 28px;
  line-height: 1.15;
}
.preview .xhs-cm[hidden] { display: none !important; }
.preview .xhs-cm small {
  font-size: 10px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.78);
}
.preview .xhs-cm b {
  font-size: 13px;
  font-weight: 750;
  color: #fff;
}
.preview .xhs-cm[data-cm="likes"] b { color: #fecdd3; }
.preview .card-user-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  margin: 8px 0 0;
  padding: 0;
}
.preview.is-xhs .card-user-metrics { display: none !important; }
.preview .card-user-metrics[hidden] { display: none !important; }
.preview .card-metric {
  display: inline-flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  text-decoration: none;
  color: inherit;
  cursor: default;
}
.preview a.card-metric { cursor: pointer; }
.preview .card-metric small {
  font-size: 10px;
  font-weight: 500;
  color: #64748b;
  line-height: 1.2;
}
.preview .card-metric b {
  font-size: 12px;
  font-weight: 700;
  color: #166534;
  line-height: 1.25;
  max-width: 7.5em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.preview a.card-metric:hover b { text-decoration: underline; }
.preview .card-last {
  color: #9ca3af;
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.preview .card-last strong { color: #4b5563; font-weight: 600; }
.preview:not(.is-post) .card-last::before { content: '最后: '; }
.preview-bridge {
  pointer-events: none;
  position: fixed;
  z-index: 2147483000;
  width: 20px;
  background: transparent;
}
.preview-bridge.is-on { pointer-events: auto; }
.preview.is-page-jump .card-head,
.preview.is-page-jump .title,
.preview.is-page-jump .meta,
.preview.is-page-jump .card-foot,
.preview.is-page-jump .gesture { display: none; }
.preview.is-page-jump .jump-panel { display: block; }
.jump-panel {
  display: none;
}
.jump-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 700;
  color: var(--ink);
  margin-bottom: 10px;
}
.jump-panel-head .jump-page-badge {
  flex: none;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  background: var(--soft-btn-bg);
  border: 1px solid var(--soft-btn-border);
  color: var(--soft-btn-fg);
}
.jump-modes {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  margin-bottom: 8px;
}
.jump-modes button {
  appearance: none;
  border: 1px solid var(--soft-btn-border);
  background: var(--soft-btn-bg);
  color: var(--soft-btn-fg);
  border-radius: 8px;
  padding: 6px 8px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.jump-modes button.is-on {
  /* Soft Green — not solid emerald + white */
  background: #d1fae5;
  color: var(--soft-btn-fg);
  border-color: #6ee7b7;
}
/* List pages: hide mode row (ui4 jump card has input only); posts keep page/floor */
.jump-modes[data-floor-off] { display: none; }
.jump-input-row {
  display: flex;
  gap: 8px;
  align-items: center;
}
.jump-input-row input {
  flex: 1 1 auto;
  min-width: 0;
  height: 36px;
  border-radius: 12px;
  border: 1px solid #cbd5e1;
  padding: 0 12px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  background: #f8fafc;
  outline: none;
}
.jump-input-row input:focus {
  border-color: #6ee7b7;
  background: #fff;
  box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.15);
}
.jump-input-row button[data-jump-go] {
  flex: 0 0 auto;
  height: 36px;
  padding: 0 14px;
  border: 1px solid var(--soft-btn-border);
  border-radius: 12px;
  background: var(--soft-btn-bg);
  color: var(--soft-btn-fg);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.jump-input-row button[data-jump-go]:hover {
  background: #d1fae5;
  border-color: #6ee7b7;
}
.jump-tip {
  margin-top: 8px;
  font-size: 11px;
  color: #94a3b8;
  text-align: left;
  line-height: 1.4;
}
.jump-chrome {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid #e2e8f0;
}
.jump-chrome button {
  appearance: none;
  border: 1px solid var(--ghost-btn-border);
  background: var(--ghost-btn-bg);
  color: var(--ghost-btn-fg);
  border-radius: 8px;
  padding: 7px 4px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  line-height: 1.2;
}
.jump-chrome button:hover:not(:disabled) {
  border-color: #cbd5e1;
  background: #f1f5f9;
  color: #0f172a;
}
.jump-chrome button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
  color: #94a3b8;
}
.gesture {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid #f1f5f9;
}
.gesture-track {
  position: relative;
  min-height: 40px;
  border-radius: 0;
  background: transparent;
  overflow: visible;
  border: 0;
}
.gesture-hand {
  position: absolute;
  top: 0;
  left: 0;
  width: 0;
  height: 0;
  opacity: 0;
  pointer-events: none;
  z-index: 0;
}
.gesture-hand.is-snap { transition: none; }
.gesture-hand svg { display: none; }
.preview.is-tier-bg .gesture-hand,
.preview.is-tier-cancel .gesture-hand { opacity: 0; }
.gesture-segs {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  z-index: 1;
}
.gesture-segs button {
  appearance: none;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin: 0;
  height: 40px;
  border-radius: 12px;
  text-align: center;
  font-size: 13px;
  font-weight: 600;
  color: #64748b;
  cursor: pointer;
  pointer-events: auto;
  transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease, transform 0.1s ease;
}
.gesture-segs button[data-tier="0"] {
  flex: 1 1 auto;
  background: var(--soft-btn-bg);
  border-color: var(--soft-btn-border);
  color: var(--soft-btn-fg);
}
.gesture-segs button[data-tier="0"]:hover,
.gesture-segs button[data-tier="0"].is-on {
  background: #d1fae5;
  border-color: #6ee7b7;
  color: var(--soft-btn-fg);
}
.gesture-segs button[data-tier="1"] {
  flex: 0 0 auto;
  padding: 0 14px;
}
.gesture-segs button[data-tier="1"]:hover,
.gesture-segs button[data-tier="1"].is-on {
  background: #f1f5f9;
  color: #0f172a;
  border-color: #cbd5e1;
}
.gesture-segs button[data-tier="2"] {
  flex: 0 0 auto;
  width: 40px;
  padding: 0;
  font-size: 16px;
  font-weight: 500;
  line-height: 1;
}
.gesture-segs button[data-tier="2"]:hover,
.gesture-segs button[data-tier="2"].is-on {
  background: #f1f5f9;
  color: #0f172a;
  border-color: #cbd5e1;
}
.gesture-segs button:active { transform: scale(0.98); }
.gesture-tip {
  margin-top: 8px;
  font-size: 11px;
  color: #94a3b8;
  text-align: center;
  line-height: 1.45;
}
.gesture-tip kbd {
  display: inline-block;
  padding: 1px 6px;
  margin: 0 1px;
  border-radius: 4px;
  border: 1px solid #e2e8f0;
  background: #f1f5f9;
  color: #64748b;
  font: 500 11px/1.4 system-ui, sans-serif;
}
.preview.is-tier-bg .gesture-tip { color: var(--soft-btn-fg); font-weight: 600; }
.preview.is-tier-cancel .gesture-tip { color: #b91c1c; }
/* —— Soft Green dark (lookon_appearance) —— */
:host(.is-dark) {
  --accent: #6ee7b7;
  --accent-dark: #6ee7b7;
  --accent-soft: rgba(16, 185, 129, 0.14);
  --accent-ring: rgba(52, 211, 153, 0.45);
  --ink: #f4f4f5;
  --muted: #a1a1aa;
  --line: #27272a;
  --slate: #71717a;
  --soft-btn-bg: rgba(16, 185, 129, 0.14);
  --soft-btn-border: rgba(16, 185, 129, 0.35);
  --soft-btn-fg: #6ee7b7;
  --ghost-btn-bg: #27272a;
  --ghost-btn-border: #3f3f46;
  --ghost-btn-fg: #e4e4e7;
  color: #e4e4e7;
}
:host(.is-dark) .wrap {
  filter: drop-shadow(0 0 1.2px rgba(161, 161, 170, 0.55));
}
:host(.is-dark) .wrap.is-hot {
  background: transparent;
  border-color: transparent;
  box-shadow: none;
  filter: drop-shadow(0 0 1.6px rgba(161, 161, 170, 0.7));
}
:host(.is-dark) .top-pill,
:host(.is-dark) .wrap.is-hot .top-pill {
  background: #18181b;
  color: #f4f4f5;
  border-color: #3f3f46;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
}
:host(.is-dark) .preview {
  background: #18181b;
  border-color: #27272a;
  color: #e4e4e7;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.45), 0 8px 10px -6px rgba(0, 0, 0, 0.2);
}
:host(.is-dark) .jump-panel-head { color: #f4f4f5; }
:host(.is-dark) .jump-panel-head .jump-page-badge {
  background: var(--soft-btn-bg);
  border-color: var(--soft-btn-border);
  color: var(--soft-btn-fg);
}
:host(.is-dark) .jump-tip { color: #71717a; }
:host(.is-dark) .preview::after {
  background: #18181b;
  border-top-color: #27272a;
  border-right-color: #27272a;
}
:host(.is-dark) .preview .card-page-tag {
  background: rgba(16, 185, 129, 0.14);
  color: #6ee7b7;
  border-color: rgba(52, 211, 153, 0.32);
}
:host(.is-dark) .preview .card-stats,
:host(.is-dark) .preview .pv-rate,
:host(.is-dark) .preview .meta,
:host(.is-dark) .preview .card-foot,
:host(.is-dark) .preview .card-time,
:host(.is-dark) .preview .card-last { color: #a1a1aa; }
:host(.is-dark) .preview .card-metric small { color: #71717a; }
:host(.is-dark) .preview .card-metric b { color: #6ee7b7; }
:host(.is-dark) .preview .title { color: #f4f4f5; }
:host(.is-dark) .preview .pv-body { color: #a1a1aa; }
:host(.is-dark) .preview .pv-hots {
  background: rgba(32, 32, 36, 0.9);
  border-color: #27272a;
}
:host(.is-dark) .preview .pv-hots .h { color: #71717a; }
:host(.is-dark) .preview .pv-hots li { color: #d4d4d8; }
:host(.is-dark) .preview .pv-hots .likes { color: #fbbf24; }
:host(.is-dark) .preview .pv-nav { border-top-color: #27272a; }
:host(.is-dark) .preview .pv-nav button {
  background: #202024;
  border-color: #2e2e33;
  color: #d4d4d8;
}
:host(.is-dark) .preview .pv-nav button:hover {
  background: #27272a;
  color: #fff;
  border-color: #3f3f46;
}
:host(.is-dark) .preview .pv-nav button[data-nav-open] {
  background: rgba(16, 185, 129, 0.14);
  border-color: rgba(52, 211, 153, 0.35);
  color: #6ee7b7;
}
:host(.is-dark) .preview .pv-nav button[data-nav-open]:hover {
  background: rgba(16, 185, 129, 0.22);
  border-color: rgba(52, 211, 153, 0.5);
}
:host(.is-dark) .preview .av,
:host(.is-dark) .preview .av-fallback {
  background: rgba(16, 185, 129, 0.14);
  color: #6ee7b7;
  border-color: rgba(52, 211, 153, 0.32);
}
:host(.is-dark) .preview .av-author { color: #e4e4e7; }
:host(.is-dark) .preview .card-last strong { color: #d4d4d8; }
:host(.is-dark) .jump-modes button {
  background: rgba(16, 185, 129, 0.14);
  border-color: rgba(52, 211, 153, 0.35);
  color: #6ee7b7;
}
:host(.is-dark) .jump-modes button.is-on {
  /* Soft Green — translucent emerald, not solid fill + white text */
  background: rgba(16, 185, 129, 0.22);
  border-color: rgba(52, 211, 153, 0.55);
  color: #6ee7b7;
}
:host(.is-dark) .jump-input-row input {
  background: #09090b;
  border-color: #2e2e33;
  color: #f4f4f5;
  caret-color: #6ee7b7;
}
:host(.is-dark) .jump-input-row input::selection {
  background: rgba(52, 211, 153, 0.35);
  color: #f4f4f5;
}
:host(.is-dark) .jump-input-row input::-moz-selection {
  background: rgba(52, 211, 153, 0.35);
  color: #f4f4f5;
}
:host(.is-dark) .jump-input-row input:focus {
  border-color: rgba(52, 211, 153, 0.5);
  box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.2);
}
:host(.is-dark) .jump-input-row button[data-jump-go] {
  background: rgba(16, 185, 129, 0.14);
  border: 1px solid rgba(52, 211, 153, 0.35);
  color: #6ee7b7;
}
:host(.is-dark) .jump-input-row button[data-jump-go]:hover {
  background: rgba(16, 185, 129, 0.22);
  border-color: rgba(52, 211, 153, 0.55);
}
:host(.is-dark) .jump-chrome { border-top-color: #27272a; }
:host(.is-dark) .jump-chrome button {
  background: #27272a;
  border-color: #3f3f46;
  color: #e4e4e7;
}
:host(.is-dark) .jump-chrome button:hover:not(:disabled) {
  background: rgba(16, 185, 129, 0.14);
  border-color: rgba(52, 211, 153, 0.35);
  color: #6ee7b7;
}
:host(.is-dark) .jump-chrome button:disabled {
  opacity: 0.45;
  color: #71717a;
  background: #202024;
  border-color: #2e2e33;
}
:host(.is-dark) .gesture { border-top-color: #27272a; }
:host(.is-dark) .gesture-segs button {
  background: #202024;
  border-color: #2e2e33;
  color: #a1a1aa;
}
:host(.is-dark) .gesture-segs button[data-tier="0"] {
  background: rgba(16, 185, 129, 0.14);
  border-color: rgba(52, 211, 153, 0.35);
  color: #6ee7b7;
}
:host(.is-dark) .gesture-segs button[data-tier="0"]:hover,
:host(.is-dark) .gesture-segs button[data-tier="0"].is-on {
  background: rgba(16, 185, 129, 0.22);
  border-color: rgba(52, 211, 153, 0.5);
  color: #6ee7b7;
}
:host(.is-dark) .gesture-segs button[data-tier="1"]:hover,
:host(.is-dark) .gesture-segs button[data-tier="1"].is-on,
:host(.is-dark) .gesture-segs button[data-tier="2"]:hover,
:host(.is-dark) .gesture-segs button[data-tier="2"].is-on {
  background: #27272a;
  color: #fff;
  border-color: #3f3f46;
}
:host(.is-dark) .gesture-tip { color: #71717a; }
:host(.is-dark) .gesture-tip kbd {
  background: #27272a;
  border-color: #3f3f46;
  color: #a1a1aa;
}
:host(.is-dark) .preview.is-tier-bg .gesture-tip { color: #6ee7b7; }
`;

  function tagLabel(id) {
    if (id === 'digest') return '精华';
    if (id === 'popular') return '热议';
    if (id === 'neu') return '新帖';
    if (id === 'grave') return '坟帖';
    return id;
  }

  function tagIcon(id) {
    if (id === 'digest') return '★';
    if (id === 'popular') return '↑';
    if (id === 'neu') return '新';
    if (id === 'grave') return '坟';
    return '';
  }

  function tagIconHtml(id) {
    return `<span class="tag-ico" aria-hidden="true">${tagIcon(id)}</span>`;
  }

  /**
   * @param {{
   *   shadow: ShadowRoot,
   *   getThreads: () => any[],
   *   getOpts: () => { thresholds?: object, graveEnabled?: boolean, readSet?: Set<string> },
   *   onJump: (thread: any, index: number) => void,
   *   onBackground: (thread: any) => void,
   *   onReply?: (thread: any) => void,
   *   onProfile?: (thread: any) => void,
   *   onAuthorSearch?: (thread: any) => void,
   *   onFollow?: (thread: any) => void,
   *   onBlock?: (thread: any) => void,
   *   onLoadMore?: (opts?: { pages?: number, untilPage?: number, retryPage?: number }) => Promise<any> | void,
   *   onRetryPage?: (page: number) => Promise<any> | void,
   *   getPageMeta?: () => { page: number, lastPage: number, loadedThrough: number, pageStates?: Record<number|string, string> },
   *   freezeList: (on: boolean, ghostEl?: Element | null) => void,
   * }} api
   */
  function createRail(api) {
    const C = Core();
    if (!C) throw new Error('LookonForumVdirCore missing');

    /** Guomu single-column width (code_artifact). */
    const RAIL_W = 62;
    /** Fisheye sigma in CSS px (Guomu wave). */
    const FISH_SIGMA_PX = 38;
    const RIGHT_INSET = 6;
    /**
     * Page ruler (dedicated top band) + directory ticks below.
     * Labeled chips never overlap (PAGE_CHIP_STEP). Skipped ranges become
     * page-gap scrub segments so far pages stay reachable without a card stack.
     */
    const PAGE_CHIP_STEP = 24;
    const PAGE_GAP_MIN = 10;
    const PAGE_BAND_MAX_FRAC = 0.4;
    const PAGE_BAND_PAD = 4;
    const PAGE_HIT_MIN = 22;
    const PAGE_BADGE_H = 22;
    const PAGE_BADGE_H_NEAR = 20;
    const PAGE_FLASH_MS = 720;
    /** Soft wake when pointer nears right edge. */
    const EDGE_REVEAL_PX = 18;

    const edgeHit = document.createElement('div');
    edgeHit.className = 'edge-hit';
    edgeHit.title = '过目目录';
    api.shadow.appendChild(edgeHit);

    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    wrap.innerHTML = `
      <button type="button" class="top-pill" data-top-pill aria-label="打开过目论坛目录">过目目录 · P1/1</button>
      <canvas class="rail-canvas" aria-label="过目虚拟页码与目录"></canvas>
    `;
    api.shadow.appendChild(wrap);
    const topPill = wrap.querySelector('[data-top-pill]');
    topPill.addEventListener('click', () => api.onOpenDirectory?.());

    const keyHelp = document.createElement('div');
    keyHelp.className = 'vdir-key-help';
    keyHelp.innerHTML = '<b>目录快捷键</b><span>Space　固定预览卡片（再按取消）</span><span>J / K　固定后上下扫帖 · 悬停时也可移动焦点</span><span>Enter　打开或定位</span><span>Esc　取消固定 / 关预览 / 关帮助</span><span>S　收藏 · I　忽略</span><small>鼠标在轨道上或已固定时生效 · 长按 D 显示本帮助</small>';
    keyHelp.style.cssText = 'position:fixed;right:70px;top:50%;transform:translateY(-50%);z-index:2147483002;display:none;min-width:220px;padding:12px 14px;border:1px solid #dbe3e8;border-radius:12px;background:#fff;color:#243244;box-shadow:0 8px 28px #0f172a2b;font:12px/1.6 system-ui,sans-serif;pointer-events:auto';
    api.shadow.appendChild(keyHelp);
    const keyStyle = document.createElement('style');
    keyStyle.textContent = '.vdir-key-help.is-on{display:grid!important;gap:3px}.vdir-key-help b{font-size:13px;margin-bottom:3px}.vdir-key-help small{color:#778397;margin-top:4px}';
    api.shadow.appendChild(keyStyle);

    const style = document.createElement('style');
    style.textContent = STYLE;
    api.shadow.appendChild(style);

    const canvas = wrap.querySelector('.rail-canvas');
    canvas.tabIndex = 0;
    const ctx = canvas.getContext('2d');
    /** Bottom-zone / gate prefetch: one in-flight batch at a time. */
    let prefetchBusy = false;
    let helpTimer = 0;
    let helpDown = false;
    function onHelpKeyDown(e) {
      const key = String(e?.key || '').toLowerCase();
      if (!key) return;
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey ||
          e.composedPath().some((node) => node.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName || ''))) return;
      if (key === 'escape' && keyHelp.classList.contains('is-on')) {
        keyHelp.classList.remove('is-on');
        e.preventDefault();
        return;
      }
      if (api.shadow.activeElement === canvas || pinned) {
        if (key === 'j' || key === 'k') {
          const indices = idxsForPage(viewPage);
          if (!indices.length) return;
          const index = indices.indexOf(focusIdx);
          focusIdx = indices[index < 0 ? (key === 'j' ? 0 : indices.length - 1) :
            Math.max(0, Math.min(indices.length - 1, index + (key === 'j' ? 1 : -1)))];
          pageFocus = 0;
          gateFocus = null;
          cancelHidePreview();
          showRail();
          showPreview(focusIdx, 0, 0, pinned ? 3 : Math.max(2, previewLevel || 2));
          paint();
        } else if (key === ' ' && focusIdx >= 0 && !e.repeat) {
          if (pinned) {
            pinned = false;
            previewLevel = 2;
            showPreview(focusIdx, 0, 0, 2);
          } else {
            pinPreview();
          }
        } else if (key === 'enter' && focusIdx >= 0 && !e.repeat) actOnFocus(0);
        else if (key === 's' && focusIdx >= 0 && !e.repeat) starButton?.click();
        else if (key === 'i' && focusIdx >= 0 && !e.repeat) {
          const list = threads();
          const t = list[focusIdx];
          if (t) api.onToggleIgnore?.(t);
          showPreview(focusIdx, 0, 0, pinned ? 3 : Math.max(2, previewLevel || 2));
          paint();
        } else if (key === 'escape') {
          if (pinned) {
            pinned = false;
            previewLevel = 2;
            showPreview(focusIdx, 0, 0, 2);
          } else {
            hidePreview(true);
          }
        } else if (key !== 'd') return;
        if (key !== 'd') {
          e.preventDefault();
          return;
        }
      }
      if (key !== 'd' || e.repeat) return;
      helpDown = true;
      clearTimeout(helpTimer);
      helpTimer = setTimeout(() => {
        if (!helpDown) return;
        showRail();
        canvas.focus({ preventScroll: true });
        keyHelp.classList.add('is-on');
      }, 550);
    }
    function onHelpKeyUp(e) {
      if (String(e?.key || '').toLowerCase() === 'd') { helpDown = false; clearTimeout(helpTimer); }
      if (e.key === 'Escape') keyHelp.classList.remove('is-on');
    }
    function onHelpPointer(e) { if (!keyHelp.contains(e.target)) keyHelp.classList.remove('is-on'); }
    window.addEventListener('keydown', onHelpKeyDown, true);
    window.addEventListener('keyup', onHelpKeyUp, true);
    window.addEventListener('pointerdown', onHelpPointer, true);

    const previewBridge = document.createElement('div');
    previewBridge.className = 'preview-bridge';
    api.shadow.appendChild(previewBridge);

    const preview = document.createElement('div');
    preview.className = 'preview';
    preview.innerHTML = `
      <div class="card-head">
        <div class="card-head-left">
          <span class="card-page-tag" data-page-tag>P1 · #01</span>
          <span class="card-badge" data-badge hidden></span>
        </div>
        <span class="card-stats" data-stats></span>
        <button type="button" data-star aria-label="收藏帖子" title="收藏帖子" style="border:0;background:transparent;color:#cbd5e1;font:16px system-ui;cursor:pointer;padding:2px;border-radius:8px">☆</button>
      </div>
      <div class="xhs-cover-wrap" data-cover-wrap hidden>
        <img data-cover alt="" referrerpolicy="no-referrer" hidden />
        <span class="xhs-gal-count" data-gal-count hidden></span>
        <div class="xhs-cover-metrics" data-cover-metrics hidden>
          <span class="xhs-cm" data-cm="likes"><small>赞</small><b></b></span>
          <span class="xhs-cm" data-cm="comments" hidden><small>评</small><b></b></span>
          <span class="xhs-cm" data-cm="collects" hidden><small>藏</small><b></b></span>
        </div>
      </div>
      <div class="xhs-cover-stack" data-cover-stack hidden></div>
      <div class="title" data-title></div>
      <div class="pv-tags" data-tags hidden></div>
      <div class="meta" data-meta></div>
      <div class="pv-actions">
        <button type="button" class="pv-expand" data-expand hidden>预览</button>
        <button type="button" class="pv-expand" data-ignore hidden>忽略</button>
      </div>
      <div class="pv-body" data-body hidden></div>
      <div class="pv-videos" data-videos hidden></div>
      <div class="xhs-acts" data-xhs-acts hidden style="display:none;gap:8px;margin-top:12px;flex-wrap:wrap">
        <button type="button" data-xhs-act="collect" style="flex:1;min-width:120px;border:none;background:#ff2442;color:#fff;border-radius:999px;padding:11px 0;font-size:13px;font-weight:700;cursor:pointer">一键脱水收藏</button>
        <button type="button" data-xhs-act="download" style="flex:1;min-width:120px;border:1px solid #dcfce7;background:#f0fdf4;color:#166534;border-radius:999px;padding:11px 0;font-size:13px;font-weight:700;cursor:pointer">无水印下载</button>
        <button type="button" data-xhs-act="copy" style="flex:0 0 auto;border:1px solid #e2e8f0;background:#fff;color:#334155;border-radius:999px;padding:11px 14px;font-size:13px;font-weight:600;cursor:pointer">复制文案</button>
        <button type="button" data-xhs-act="cover" style="flex:0 0 auto;border:1px solid #e2e8f0;background:#fff;color:#334155;border-radius:999px;padding:11px 14px;font-size:13px;font-weight:600;cursor:pointer">查看封面</button>
        <button type="button" data-xhs-act="exportmd" style="flex:0 0 auto;border:1px solid #e2e8f0;background:#fff;color:#334155;border-radius:999px;padding:11px 14px;font-size:13px;font-weight:600;cursor:pointer">导出 MD</button>
        <button type="button" data-xhs-act="block" style="flex:0 0 auto;border:1px solid #e2e8f0;background:#fff;color:#334155;border-radius:999px;padding:11px 14px;font-size:13px;font-weight:600;cursor:pointer">屏蔽作者</button>
        <button type="button" data-xhs-close style="flex:0 0 auto;border:1px solid #e2e8f0;background:#fff;color:#64748b;border-radius:999px;padding:11px 14px;font-size:13px;font-weight:600;cursor:pointer">关闭</button>
      </div>
      <div data-xhs-dl-progress hidden style="display:none;margin-top:8px;height:6px;border-radius:999px;background:#e2e8f0;overflow:hidden">
        <i data-xhs-dl-bar style="display:block;height:100%;width:0%;border-radius:999px;background:#166534;transition:width .2s ease"></i>
      </div>
      <div data-xhs-download-error role="status" style="font-size:12px;line-height:1.5;margin-top:6px;overflow-wrap:anywhere"></div>
      <label data-xhs-autoplay-wrap hidden style="display:none;align-items:center;gap:6px;margin-top:8px;font-size:12px;cursor:pointer">
        <input type="checkbox" data-xhs-autoplay> 自动播放时下载
      </label>
      <div class="pv-rate" data-rate hidden></div>
      <div class="pv-hots" data-hots hidden>
        <div class="h">热门回复</div>
        <ul data-hot-list></ul>
      </div>
      <div class="card-foot">
        <div class="card-foot-left">
          <img class="av" data-av alt="" width="32" height="32" referrerpolicy="no-referrer" />
          <div class="av-fallback" data-av-fallback hidden>U</div>
          <span class="av-author" data-author></span>
          <span class="card-time" data-time></span>
        </div>
        <div class="card-last"><strong data-last></strong></div>
      </div>
      <div class="card-user-metrics" data-user-metrics hidden></div>
      <div class="pv-nav" data-nav hidden>
        <button type="button" data-nav-prev>← 上一帖</button>
        <button type="button" data-nav-open>打开</button>
        <button type="button" data-nav-next>下一帖 →</button>
        <span class="cnt" data-nav-cnt></span>
      </div>
      <div class="gesture">
        <div class="gesture-track">
          <div class="gesture-segs">
            <button type="button" data-tier="0">跳转</button>
            <button type="button" data-tier="1">后台打开</button>
            <button type="button" data-tier="2" title="取消" aria-label="取消">×</button>
          </div>
          <div class="gesture-hand" aria-hidden="true"></div>
        </div>
        <div class="gesture-tip" data-gesture-tip>按 <kbd>Space</kbd> 固定卡片，再用 <kbd>J/K</kbd> 上下扫</div>
      </div>
      <div class="jump-panel" data-jump-panel>
        <div class="jump-panel-head" data-jump-head>
          <span>快捷跳转</span>
          <span class="jump-page-badge" data-jump-page-badge>P1 / 1</span>
        </div>
        <div class="jump-modes" data-jump-modes>
          <button type="button" data-jump-mode="page" class="is-on">跳到页</button>
          <button type="button" data-jump-mode="floor">跳到楼</button>
        </div>
        <div class="jump-input-row">
          <input data-jump-input type="text" inputmode="numeric" autocomplete="off" spellcheck="false" placeholder="输入数字" />
          <button type="button" data-jump-go>前往</button>
        </div>
        <div class="jump-tip" data-jump-tip>输入页码后回车前往该页目录</div>
        <div class="jump-chrome" data-jump-chrome>
          <button type="button" data-chrome="back" title="后退">后退</button>
          <button type="button" data-chrome="forward" title="前进">前进</button>
          <button type="button" data-chrome="reload" title="刷新">刷新</button>
          <button type="button" data-chrome="close" title="关闭此标签">关闭</button>
        </div>
      </div>
    `;
    api.shadow.appendChild(preview);
    const gestureHand = preview.querySelector('.gesture-hand');
    const gestureTip = preview.querySelector('[data-gesture-tip]');
    const gestureSegs = preview.querySelectorAll('.gesture-segs button');
    const starButton = preview.querySelector('[data-star]');
    const expandBtn = preview.querySelector('[data-expand]');
    const ignoreBtn = preview.querySelector('[data-ignore]');
    const bodyEl = preview.querySelector('[data-body]');
    const videosEl = preview.querySelector('[data-videos]');
    const rateEl = preview.querySelector('[data-rate]');
    const hotsEl = preview.querySelector('[data-hots]');
    const hotListEl = preview.querySelector('[data-hot-list]');
    const userMetricsEl = preview.querySelector('[data-user-metrics]');
    let pinTipShown = false;
    let pinTipTimer = 0;
    const navEl = preview.querySelector('[data-nav]');
    const navPrevBtn = preview.querySelector('[data-nav-prev]');
    const navOpenBtn = preview.querySelector('[data-nav-open]');
    const navNextBtn = preview.querySelector('[data-nav-next]');
    const navCntEl = preview.querySelector('[data-nav-cnt]');
    const jumpModesEl = preview.querySelector('[data-jump-modes]');
    const jumpInput = preview.querySelector('[data-jump-input]');
    const jumpGoBtn = preview.querySelector('[data-jump-go]');
    const jumpTip = preview.querySelector('[data-jump-tip]');
    const jumpPageBadge = preview.querySelector('[data-jump-page-badge]');
    const jumpChrome = preview.querySelector('[data-jump-chrome]');
    const chromeBackBtn = preview.querySelector('[data-chrome="back"]');
    const chromeFwdBtn = preview.querySelector('[data-chrome="forward"]');
    /** @type {'page' | 'floor'} */
    let jumpMode = 'page';
    /** 0 off · 1 hover summary · 2 body+hots · 3 Space-pinned scan */
    let previewLevel = 0;
    let pinned = false;

    let scrubbing = false;
    let focusIdx = -1;
    /** @type {null | 'prev' | 'next'} */
    let gateFocus = null;
    /** Hovered page pill (directory jump — does not move DOM). */
    let pageFocus = 0;
    /** Directory page expanded in the dock (independent of DOM listPage). */
    let viewPage = 0;
    /** Pointer over dock → frost glass. */
    let marksHot = false;
    /** Finger Y in canvas CSS px for Gaussian fisheye. */
    let scrubFingerY = -1;
    let fingerY = 0;
    let originX = 0;
    let leftPush = 0;
    let idleTimer = 0;
    let hideTimer = 0;
    let overPreview = false;
    let raf = 0;
    let flashRaf = 0;
    /** performance.now() deadline for page-change pulse. */
    let pageFlashUntil = 0;
    let dpr = 1;
    /** @type {Array<{ kind: string, page?: number, index?: number, top: number, h: number, mid: number, baseWidth?: number }>} */
    let lastTicks = [];

    function threads() {
      return api.getThreads() || [];
    }

    function opts() {
      return api.getOpts() || {};
    }

    function pageOf(t) {
      const n = Number(t && t.listPage);
      return Number.isFinite(n) && n > 0 ? n : 1;
    }

    function pageMeta() {
      const m = (api.getPageMeta && api.getPageMeta()) || {};
      return {
        page: Number(m.page) || 1,
        lastPage: Number(m.lastPage) || 1,
        loadedThrough: Number(m.loadedThrough) || 1,
        pageStates: m.pageStates && typeof m.pageStates === 'object' ? m.pageStates : {},
      };
    }

    function pageStateOf(page) {
      const st = pageMeta().pageStates || {};
      return st[page] || st[String(page)] || '';
    }

    /** Sorted unique listPage values present in the loaded thread set. */
    function loadedPageList() {
      const set = new Set();
      for (const t of threads()) set.add(pageOf(t));
      return Array.from(set).sort((a, b) => a - b);
    }

    function ensureViewPage() {
      const pages = loadedPageList();
      const meta = pageMeta();
      const last = Math.max(meta.lastPage, meta.loadedThrough, pages[pages.length - 1] || 1, 1);
      if (!viewPage || viewPage < 1) {
        viewPage = pages.includes(meta.page) ? meta.page : pages[0] || meta.page || 1;
      } else if (viewPage > last) {
        viewPage = last;
      }
      // Allow viewPage on not-yet-loaded scrub targets (thread/list page management)
      return pages;
    }

    /**
     * Labeled page chips: full list when short; otherwise sparse anchors
     * (1 · near view · last). Intervals become gap scrub segments in layout.
     */
    function scrubPageList() {
      ensureViewPage();
      const meta = pageMeta();
      const last = Math.max(meta.lastPage, meta.loadedThrough, viewPage, 1);
      if (last <= 6) {
        const out = [];
        for (let p = 1; p <= last; p++) out.push(p);
        return out;
      }
      const keep = new Set([1, last, viewPage]);
      for (let d = 1; d <= 1; d++) {
        if (viewPage - d >= 1) keep.add(viewPage - d);
        if (viewPage + d <= last) keep.add(viewPage + d);
      }
      // One extra neighbor when total is moderate so the ruler stays dense enough.
      if (last <= 20) {
        if (viewPage - 2 >= 1) keep.add(viewPage - 2);
        if (viewPage + 2 <= last) keep.add(viewPage + 2);
      }
      return Array.from(keep).sort((a, b) => a - b);
    }

    /** Build page-ruler items: labeled chips + gap scrub ranges between anchors. */
    function pageRulerItems(scrub, pages) {
      /** @type {Array<{ kind: string, page?: number, fromPage?: number, toPage?: number, loaded?: boolean, error?: boolean, loading?: boolean, pageDist?: number }>} */
      const items = [];
      for (let i = 0; i < scrub.length; i++) {
        const p = scrub[i];
        if (i > 0) {
          const prev = scrub[i - 1];
          if (p - prev > 1) {
            items.push({ kind: 'page-gap', fromPage: prev + 1, toPage: p - 1 });
          }
        }
        const st = pageStateOf(p);
        items.push({
          kind: 'page',
          page: p,
          loaded: pages.includes(p) || st === 'ok',
          error: st === 'error',
          loading: st === 'loading',
          pageDist: Math.abs(p - viewPage),
        });
      }
      return items;
    }

    /** Map Y inside a gap scrub segment to a concrete page. */
    function pageFromGapTick(tick, y) {
      const from = Math.max(1, Number(tick.fromPage) || 1);
      const to = Math.max(from, Number(tick.toPage) || from);
      if (to <= from) return from;
      const h = Math.max(1, Number(tick.h) || 1);
      const t = Math.max(0, Math.min(1, (y - tick.top) / h));
      return Math.round(from + t * (to - from));
    }

    function idxsForPage(page) {
      const list = threads();
      const idxs = [];
      for (let i = 0; i < list.length; i++) {
        if (pageOf(list[i]) === page) idxs.push(i);
      }
      return idxs;
    }

    /**
     * Tick base width from content length.
     * Posts: log-scale of full body textLen (short ≈12px, long ≈48px).
     * List threads: title length (existing rhythm).
     */
    function tickBaseWidth(t) {
      if (t && (t.kind === 'post' || t.floor != null || t.textLen != null)) {
        const n = Math.max(
          0,
          Number(t.textLen) || String(t.excerpt || t.title || '').length,
        );
        // 20→~16, 120→~26, 500→~34, 2k→~42, 8k+→~48
        const norm = Math.min(1, Math.log10(1 + n) / Math.log10(1 + 5000));
        return Math.round(12 + 36 * norm);
      }
      const titleLen = String((t && t.title) || '').length;
      return Math.min(34, Math.max(14, Math.floor(titleLen * 0.85)));
    }

    /** "2026-12-28 12:52" → "12-28 12:52" (forum-list style). */
    function formatShortTime(raw) {
      const s = String(raw || '').trim();
      if (!s) return '';
      const m = s.match(
        /^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{1,2})(?::\d{1,2})?)?$/,
      );
      if (!m) {
        // Already short / relative — keep as-is, trim seconds if present
        return s.replace(/^(\d{1,2}-\d{1,2}\s+\d{1,2}:\d{1,2}):\d{1,2}$/, '$1');
      }
      const mm = String(Number(m[2])).padStart(2, '0');
      const dd = String(Number(m[3])).padStart(2, '0');
      if (m[4] == null) return `${mm}-${dd}`;
      const hh = String(Number(m[4])).padStart(2, '0');
      const mi = String(Number(m[5])).padStart(2, '0');
      return `${mm}-${dd} ${hh}:${mi}`;
    }

    function setRailWidth() {
      wrap.style.right = RIGHT_INSET + 'px';
      wrap.style.width = RAIL_W + 'px';
      wrap.classList.toggle('is-hot', marksHot);
      wrap.classList.toggle('is-idle', !marksHot);
    }

    function showRail() {
      setRailWidth();
    }

    function hideRail() {
      if (scrubbing || overPreview || pinned || focusIdx >= 0 || gateFocus || pageFocus) return;
      marksHot = false;
      setRailWidth();
      paint();
    }

    function flashPageChange() {
      pageFlashUntil = performance.now() + PAGE_FLASH_MS;
      if (topPill) {
        topPill.classList.remove('is-flash');
        // restart CSS animation
        void topPill.offsetWidth;
        topPill.classList.add('is-flash');
      }
      if (flashRaf) cancelAnimationFrame(flashRaf);
      const tick = () => {
        paint();
        if (performance.now() < pageFlashUntil) flashRaf = requestAnimationFrame(tick);
        else {
          flashRaf = 0;
          if (topPill) topPill.classList.remove('is-flash');
        }
      };
      flashRaf = requestAnimationFrame(tick);
    }

    function resize() {
      setRailWidth();
      wrap.style.top = '44px';
      wrap.style.bottom = '16px';
      wrap.style.height = '';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.flex = '1 1 auto';

      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const cssW = Math.max(rect.width || 0, RAIL_W - 8);
      const cssH = Math.max(rect.height || 0, Math.floor(window.innerHeight * 0.55));
      canvas.width = Math.max(1, Math.floor(cssW * dpr));
      canvas.height = Math.max(1, Math.floor(cssH * dpr));
      paint();
    }

    /**
     * Page ruler (non-overlapping chips + gap scrub) above directory ticks.
     */
    function layoutTicks() {
      const cssW = Math.max(1, canvas.width / dpr);
      const h = Math.max(1, canvas.height / dpr);
      const pages = ensureViewPage();
      const meta = pageMeta();
      const scrub = scrubPageList();
      const list = threads();
      const threadIdxs = idxsForPage(viewPage);
      const pageItems = pageRulerItems(scrub, pages);

      const pad = PAGE_BAND_PAD;
      const avail = Math.max(40, h - pad * 2);
      const nChips = pageItems.filter((it) => it.kind === 'page').length;
      const nGaps = pageItems.filter((it) => it.kind === 'page-gap').length;
      const chipNeed = nChips * PAGE_CHIP_STEP;
      const gapNeed = nGaps * PAGE_GAP_MIN;
      const maxBand = threadIdxs.length
        ? Math.max(chipNeed * 0.55, avail * PAGE_BAND_MAX_FRAC)
        : avail;
      let pageBandH = Math.min(maxBand, Math.max(chipNeed * 0.75, chipNeed + gapNeed));
      if (!threadIdxs.length) pageBandH = Math.min(avail, Math.max(pageBandH, chipNeed + gapNeed));

      let chipH = PAGE_CHIP_STEP;
      let gapBudget = pageBandH - nChips * chipH;
      if (nGaps > 0 && gapBudget < nGaps * PAGE_GAP_MIN) {
        const shrink = (pageBandH - nGaps * PAGE_GAP_MIN) / Math.max(1, nChips);
        chipH = Math.max(18, Math.min(PAGE_CHIP_STEP, shrink));
        gapBudget = pageBandH - nChips * chipH;
      }
      const gapH = nGaps > 0 ? Math.max(PAGE_GAP_MIN, gapBudget / nGaps) : 0;
      // Reconcile actual band height to allocated slots
      pageBandH = nChips * chipH + nGaps * gapH;

      const fishY = scrubFingerY >= 0 ? scrubFingerY : -1;
      /** @type {typeof lastTicks} */
      const ticks = [];
      let y = pad;
      for (const it of pageItems) {
        const slotH = it.kind === 'page-gap' ? gapH : chipH;
        const mid = y + slotH / 2;
        const dist = fishY < 0 ? 999 : Math.abs(fishY - mid);
        const weight =
          fishY < 0 ? 0 : Math.exp(-(dist * dist) / (2 * FISH_SIGMA_PX * FISH_SIGMA_PX));
        if (it.kind === 'page-gap') {
          ticks.push({
            kind: 'page-gap',
            fromPage: it.fromPage,
            toPage: it.toPage,
            top: y,
            h: slotH,
            mid,
            gain: weight,
          });
        } else {
          const pageDist = it.pageDist || 0;
          // Hit box = slot (non-overlapping) so neighboring chips stay precisely selectable.
          ticks.push({
            kind: 'page',
            page: it.page,
            loaded: it.loaded,
            error: !!it.error,
            loading: !!it.loading,
            pageDist,
            top: y,
            h: slotH,
            mid,
            baseWidth: 26,
            gain: weight,
          });
        }
        y += slotH;
      }

      const threadTop = pad + pageBandH + (threadIdxs.length ? 8 : 0);
      const threadSpan = Math.max(12, h - pad - threadTop);
      const nTh = threadIdxs.length;
      if (nTh) {
        const slotH = threadSpan / nTh;
        for (let i = 0; i < nTh; i++) {
          const gi = threadIdxs[i];
          const mid = threadTop + slotH * (i + 0.5);
          const dist = fishY < 0 ? 999 : Math.abs(fishY - mid);
          const weight =
            fishY < 0 ? 0 : Math.exp(-(dist * dist) / (2 * FISH_SIGMA_PX * FISH_SIGMA_PX));
          ticks.push({
            kind: 'thread',
            page: viewPage,
            index: gi,
            indexInPage: i + 1,
            top: threadTop + slotH * i,
            h: slotH,
            mid,
            baseWidth: tickBaseWidth(list[gi]),
            gain: weight,
          });
        }
      }

      lastTicks = ticks;
      if (topPill) {
        const total = Math.max(meta.lastPage, meta.loadedThrough, viewPage, 1);
        topPill.textContent = `P${viewPage}/${total}`;
        topPill.title = '打开过目侧栏，查看版块统计与帖子目录';
      }
      return {
        h,
        cssW,
        pages,
        meta,
        scrub,
        ticks,
        threadIdxs,
        pageBandH,
        domPage: meta.page,
        marksHot,
      };
    }

    function isRailDark() {
      try {
        return !!(api.shadow && api.shadow.host && api.shadow.host.classList.contains('is-dark'));
      } catch {
        return false;
      }
    }

    function paint() {
      const list = threads();
      const o = opts();
      const th = C.normalizeThresholds(o.thresholds);
      const hPx = canvas.height;
      ctx.clearRect(0, 0, canvas.width, hPx);
      if (hPx < 8) return;

      setRailWidth();
      const bands = layoutTicks();
      const { cssW } = bands;
      const now = performance.now();
      const flashT = pageFlashUntil > now ? (pageFlashUntil - now) / PAGE_FLASH_MS : 0;
      const idleDim = !marksHot;
      const dark = isRailDark();
      const pageProgress = new Map();
      const pageUpdates = new Map();
      const layersAll = o.viewPrefs?.layers || {};
      if (o.mode === 'list' && (layersAll.progress !== false || layersAll.pageNew !== false)) {
        for (const thread of list) {
          const page = pageOf(thread);
          const state = o.getThreadState?.(thread) || {};
          if (layersAll.progress !== false) {
            const counts = pageProgress.get(page) || { read: 0, total: 0 };
            counts.total += 1;
            if (state.read === 'read') counts.read += 1;
            pageProgress.set(page, counts);
          }
          if (layersAll.pageNew !== false && Number(state.newReplies || thread.newReplies) > 0) {
            pageUpdates.set(page, (pageUpdates.get(page) || 0) + 1);
          }
        }
      }

      for (const tick of bands.ticks) {
        const weight = tick.gain || 0;

        if (tick.kind === 'page-gap') {
          // Scrub track between labeled anchors — click/drag maps to a page.
          const right = cssW - 4;
          const trackW = 5 + weight * 4;
          const left = right - trackW;
          const top = tick.top + 1;
          const gh = Math.max(2, tick.h - 2);
          const hoverGap =
            pageFocus >= Number(tick.fromPage) && pageFocus <= Number(tick.toPage);
          ctx.globalAlpha = idleDim && !hoverGap ? 0.35 : hoverGap || weight > 0.2 ? 0.85 : 0.55;
          // High-contrast scrub track (ui4 transparent rail)
          ctx.fillStyle = hoverGap
            ? dark
              ? 'rgba(16, 185, 129, 0.55)'
              : 'rgba(16, 185, 129, 0.45)'
            : dark
              ? 'rgba(113, 113, 122, 0.85)'
              : 'rgba(100, 116, 139, 0.7)';
          if (ctx.roundRect) {
            ctx.beginPath();
            ctx.roundRect(left * dpr, top * dpr, trackW * dpr, gh * dpr, 2 * dpr);
            ctx.fill();
          } else {
            ctx.fillRect(left * dpr, top * dpr, trackW * dpr, gh * dpr);
          }
          // Hash marks hint density of skipped pages
          const span = Math.max(1, Number(tick.toPage) - Number(tick.fromPage) + 1);
          const marks = Math.min(6, span);
          ctx.fillStyle = hoverGap
            ? dark
              ? 'rgba(244,244,245,0.85)'
              : 'rgba(255,255,255,0.9)'
            : dark
              ? 'rgba(244,244,245,0.45)'
              : 'rgba(255,255,255,0.7)';
          for (let m = 0; m < marks; m++) {
            const my = top + ((m + 0.5) / marks) * gh;
            ctx.fillRect((left + 1) * dpr, my * dpr, (trackW - 2) * dpr, 1.2 * dpr);
          }
          ctx.globalAlpha = 1;
          continue;
        }

        if (tick.kind === 'page') {
          const isView = tick.page === viewPage;
          const hover = pageFocus === tick.page && !isView;
          const isDom = bands.domPage === tick.page;
          const label = String(tick.page);
          const pageDist = Number(tick.pageDist) || Math.abs(tick.page - viewPage);
          const near = isView || hover || pageDist <= 1;
          const scale = 1 + weight * 0.12;
          const baseH = near ? PAGE_BADGE_H : PAGE_BADGE_H_NEAR;
          const pw =
            Math.max(near ? 26 : 22, (near ? 14 : 12) + label.length * (near ? 7 : 6)) * scale;
          const ph = Math.min(tick.h - 2, baseH * Math.min(1.1, scale));
          const right = cssW - 2;
          const left = right - pw - weight * 2;
          const top = tick.mid - ph / 2;
          const rx = ph / 2;

          if (isView && flashT > 0) {
            const pulse = Math.sin(flashT * Math.PI);
            ctx.strokeStyle = `rgba(22, 163, 74, ${0.25 + pulse * 0.55})`;
            ctx.lineWidth = (1.5 + pulse * 2) * dpr;
            ctx.beginPath();
            if (ctx.roundRect) {
              ctx.roundRect(
                (left - 3) * dpr,
                (top - 3) * dpr,
                (pw + 6) * dpr,
                (ph + 6) * dpr,
                (rx + 2) * dpr,
              );
            } else {
              ctx.rect((left - 3) * dpr, (top - 3) * dpr, (pw + 6) * dpr, (ph + 6) * dpr);
            }
            ctx.stroke();
          }

          // ui(4): solid emerald current badge + white label; idle = surface pill
          if (tick.error) {
            ctx.fillStyle = dark
              ? hover || isView
                ? '#7f1d1d'
                : '#450a0a'
              : hover || isView
                ? '#fecaca'
                : '#fee2e2';
          } else if (tick.loading) {
            ctx.fillStyle = dark
              ? hover || isView
                ? '#78350f'
                : '#451a03'
              : hover || isView
                ? '#fde68a'
                : '#fef3c7';
          } else if (isView || hover) {
            ctx.fillStyle = hover && !isView ? '#10b981' : '#059669';
          } else {
            ctx.fillStyle = dark
              ? tick.loaded
                ? '#18181b'
                : 'rgba(24, 24, 27, 0.85)'
              : tick.loaded
                ? '#ffffff'
                : 'rgba(255, 255, 255, 0.88)';
          }
          // Drop-shadow so badges stay readable on any page bg
          ctx.shadowColor = isView || hover
            ? 'rgba(5, 150, 105, 0.35)'
            : dark
              ? 'rgba(0, 0, 0, 0.45)'
              : 'rgba(15, 23, 42, 0.12)';
          ctx.shadowBlur = (isView || hover ? 6 : 3) * dpr;
          ctx.shadowOffsetY = 1 * dpr;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(left * dpr, top * dpr, pw * dpr, ph * dpr, Math.min(rx, 10) * dpr);
          else ctx.rect(left * dpr, top * dpr, pw * dpr, ph * dpr);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          ctx.strokeStyle = isView || hover
            ? dark
              ? 'rgba(255, 255, 255, 0.28)'
              : 'rgba(255, 255, 255, 0.85)'
            : isDom
              ? dark
                ? 'rgba(52, 211, 153, 0.45)'
                : 'rgba(16, 185, 129, 0.55)'
              : dark
                ? '#3f3f46'
                : '#cbd5e1';
          ctx.lineWidth = (isView || hover ? 1.5 : 1) * dpr;
          ctx.stroke();
          if (isView && flashT > 0) {
            ctx.shadowColor = 'rgba(5, 150, 105, 0.45)';
            ctx.shadowBlur = (4 + flashT * 10) * dpr;
            ctx.fill();
            ctx.shadowBlur = 0;
          }
          ctx.fillStyle =
            tick.error
              ? dark
                ? '#fecaca'
                : '#991b1b'
              : tick.loading
                ? dark
                  ? '#fde68a'
                  : '#92400e'
                : isView || hover
                  ? '#ffffff'
                  : isDom
                    ? dark
                      ? '#6ee7b7'
                      : '#047857'
                    : dark
                      ? '#a1a1aa'
                      : '#475569';
          const fontPx = Math.max(10, (near ? 11 : 10) * dpr * Math.min(1.08, scale));
          ctx.font = `${isView || hover ? 700 : 600} ${fontPx}px Inter, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, (left + pw / 2) * dpr, tick.mid * dpr + 0.5 * dpr);
          const progress = pageProgress.get(tick.page);
          if (tick.loaded && progress?.read) {
            const height = ph * progress.read / progress.total;
            ctx.fillStyle = dark ? '#71717a' : '#94a3b8';
            ctx.fillRect(Math.max(1, left - 4) * dpr, (top + ph - height) * dpr, 2 * dpr, height * dpr);
          }
          if (tick.loaded && pageUpdates.get(tick.page)) {
            ctx.globalAlpha = 1;
            ctx.fillStyle = '#fb7185';
            ctx.beginPath();
            ctx.arc((left - 7) * dpr, (top + 3) * dpr, 2.2 * dpr, 0, Math.PI * 2);
            ctx.fill();
          }
          continue;
        }

        const t = list[tick.index];
        if (!t) continue;
        const state = o.getThreadState?.(t) || {};
        const cls = C.classifyThread(t, { thresholds: th, graveEnabled: o.graveEnabled });
        const layers = o.viewPrefs?.layers || {};
        const focused = focusIdx === tick.index && !pageFocus;
        const barW = (tick.baseWidth || 18) + (layers.heat === false ? 0 : weight * 22);
        const barH = focused || weight > 0.45 ? 3.5 : 2.5;
        const right = cssW - 2;
        const left = right - barW;
        // ui(4) high-contrast ticks: slate / emerald / amber (+ drop-shadow via wrap)
        let fill = dark ? '#71717a' : '#64748b';
        let alpha = (idleDim ? 0.55 : 0.82) + weight * 0.18;
        if (t.isSticky) {
          fill = '#fb7185';
          alpha = focused || weight > 0.3 ? 0.95 : idleDim ? 0.55 : 0.85;
        } else if (cls.isPopular) {
          fill = '#f59e0b';
          alpha = focused || weight > 0.3 ? 0.95 : idleDim ? 0.55 : 0.85;
        } else if (focused) {
          fill = '#10b981';
          alpha = 1;
        } else if (weight > 0.35) {
          fill = '#10b981';
          alpha = 0.95;
        } else if (weight > 0.15) {
          fill = dark ? '#34d399' : '#059669';
          alpha = idleDim ? 0.55 : 0.85;
        }
        if (t.__vdirDim) alpha *= 0.3;
        if (state.ignored) alpha *= 0.22;
        if (layers.tags === false && !focused) {
          fill = dark ? '#71717a' : '#94a3b8';
          alpha = idleDim ? 0.45 : 0.7;
        }
        if (layers.read !== false && (state.read || o.readSet?.has(String(t.tid)))) alpha *= 0.48;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = fill;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(left * dpr, (tick.mid - barH / 2) * dpr, barW * dpr, barH * dpr, barH * dpr);
        } else {
          ctx.rect(left * dpr, (tick.mid - barH / 2) * dpr, barW * dpr, barH * dpr);
        }
        ctx.fill();
        if (layers.star !== false && o.isStarred?.(t)) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(Math.max(2, left - 4) * dpr, tick.mid * dpr, 2.2 * dpr, 0, Math.PI * 2);
          ctx.fill();
        }
        if (layers.new !== false && Number(state.newReplies || t.newReplies) > 0) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#fb7185';
          ctx.beginPath();
          ctx.arc(Math.max(2, left - 4) * dpr, (tick.mid + 4) * dpr, 2.1 * dpr, 0, Math.PI * 2);
          ctx.fill();
        }
        if (focused) {
          ctx.shadowColor = 'rgba(16, 185, 129, 0.45)';
          ctx.shadowBlur = 8 * dpr;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
        ctx.globalAlpha = 1;
      }
    }

    /**
     * @returns {{ kind: 'gate', dir: 'prev'|'next', page: number } | { kind: 'page', page: number } | { kind: 'thread', index: number } | { kind: 'none' }}
     */
    function hitAtClient(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const cssH = Math.max(1, canvas.height / dpr);
      const scaleY = cssH / Math.max(1, rect.height);
      const y = (clientY - rect.top) * scaleY;
      scrubFingerY = y;
      const bands = layoutTicks();

      // Prefer labeled page chips / gap scrub over nearby thread ticks
      let bestPage = null;
      let bestPageD = 1e9;
      let bestThread = null;
      let bestThreadD = 1e9;
      for (const tick of bands.ticks) {
        const d = Math.abs(tick.mid - y);
        if (tick.kind === 'page') {
          if (y >= tick.top && y < tick.top + tick.h) return { kind: 'page', page: tick.page };
          if (d < bestPageD) {
            bestPageD = d;
            bestPage = { kind: 'page', page: tick.page, mid: tick.mid };
          }
        } else if (tick.kind === 'page-gap') {
          if (y >= tick.top && y < tick.top + tick.h) {
            return { kind: 'page', page: pageFromGapTick(tick, y) };
          }
          if (d < bestPageD) {
            bestPageD = d;
            bestPage = { kind: 'page', page: pageFromGapTick(tick, tick.mid), mid: tick.mid };
          }
        } else if (tick.kind === 'thread') {
          if (y >= tick.top && y < tick.top + tick.h) {
            bestThread = tick;
            bestThreadD = 0;
          } else if (d < bestThreadD) {
            bestThreadD = d;
            bestThread = tick;
          }
        }
      }
      if (bestPage && bestPageD < PAGE_HIT_MIN) {
        return { kind: 'page', page: bestPage.page };
      }
      if (bestThread && bestThreadD < 16) {
        return { kind: 'thread', index: bestThread.index };
      }
      if (bestPage && bestPageD < 28) {
        return { kind: 'page', page: bestPage.page };
      }
      return { kind: 'none' };
    }

    function syncCursor(hit) {
      if (hit.kind === 'page' || hit.kind === 'gate') canvas.style.cursor = 'pointer';
      else if (hit.kind === 'thread') canvas.style.cursor = 'pointer';
      else canvas.style.cursor = 'default';
    }

    function applyHit(hit) {
      if (hit.kind === 'gate') {
        gateFocus = hit.dir;
        pageFocus = 0;
        focusIdx = -1;
      } else if (hit.kind === 'page') {
        gateFocus = null;
        pageFocus = hit.page;
        focusIdx = -1;
      } else if (hit.kind === 'thread') {
        gateFocus = null;
        pageFocus = 0;
        focusIdx = hit.index;
      } else {
        gateFocus = null;
        pageFocus = 0;
        focusIdx = -1;
      }
      syncCursor(hit);
    }

    async function goToPage(page, { fromWheel = false } = {}) {
      const target = Math.max(1, Number(page) || 1);
      const prevView = viewPage;
      pageFocus = target;
      gateFocus = null;
      focusIdx = -1;
      fingerY = fingerY || window.innerHeight * 0.45;
      showRail();
      marksHot = true;
      setRailWidth();
      showPageJumpPreview(target);
      paint();

      const pages = loadedPageList();
      const failed = pageStateOf(target) === 'error';
      if ((failed || !pages.includes(target)) && (api.onRetryPage || api.onLoadMore)) {
        prefetchBusy = true;
        try {
          if (failed && api.onRetryPage) {
            await Promise.resolve(api.onRetryPage(target));
          } else if (api.onLoadMore) {
            const meta = pageMeta();
            const need = Math.max(1, Math.abs(target - (meta.loadedThrough || meta.page || 1)));
            await Promise.resolve(
              api.onLoadMore({
                pages: Math.max(1, Math.min(8, need + 2)),
                untilPage: target,
              }),
            );
          }
        } catch {
          /* ignore */
        } finally {
          prefetchBusy = false;
        }
      }
      // Keep scrub target even if fetch still pending — layout shows empty ticks
      viewPage = target;
      const nextPages = loadedPageList();
      if (!nextPages.includes(target) && nextPages.length && target > pageMeta().lastPage) {
        viewPage = nextPages[nextPages.length - 1];
      }

      if (viewPage !== prevView) flashPageChange();

      // Keep browsing: land on first thread of the directory page when available
      const idxs = idxsForPage(viewPage);
      if (idxs.length) {
        pageFocus = 0;
        focusIdx = idxs[0];
        showPreview(focusIdx, 0, 0);
      } else {
        pageFocus = viewPage;
        showPageJumpPreview(viewPage);
      }
      paint();
      scheduleIdleDim();
    }

    function setAvatar(url, author) {
      const av = preview.querySelector('[data-av]') || preview.querySelector('.av');
      const fb = preview.querySelector('[data-av-fallback]') || preview.querySelector('.av-fallback');
      const letter = String(author || '?').trim().slice(0, 1).toUpperCase() || '?';
      const showFallback = () => {
        av.hidden = true;
        av.removeAttribute('src');
        fb.hidden = false;
        fb.textContent = letter;
      };
      if (!url) {
        showFallback();
        return;
      }
      av.onload = () => {
        av.hidden = false;
        fb.hidden = true;
      };
      av.onerror = showFallback;
      av.hidden = false;
      fb.hidden = true;
      if (av.src !== url) av.src = url;
    }

    function setAuthorProfileLink(thread) {
      const av = preview.querySelector('[data-av]');
      const fb = preview.querySelector('[data-av-fallback]');
      const authorEl = preview.querySelector('[data-author]');
      const can = !!(
        thread &&
        api.onProfile &&
        (thread.authorUrl || thread.authorId || thread.author || thread.authorName)
      );
      [av, fb, authorEl].forEach((el) => {
        if (!el) return;
        el.classList.toggle('is-link', can);
        if (can) {
          el.setAttribute('role', 'link');
          el.setAttribute('title', '查看资料');
          el.tabIndex = 0;
        } else {
          el.removeAttribute('role');
          el.removeAttribute('title');
          el.removeAttribute('tabIndex');
        }
      });
    }

    function openPreviewProfile() {
      const list = threads();
      const t = list[focusIdx];
      if (!t || !api.onProfile) return;
      if (!(t.authorUrl || t.authorId || t.author || t.authorName)) return;
      api.onProfile(t);
    }

    function joinYearOf(raw) {
      return String(raw || '').match(/(\d{4})/)?.[1] || '';
    }

    function isV2exSite() {
      return String(opts().siteId || '') === 'v2ex';
    }
    function isXhsSite() {
      return String(opts().siteId || '') === 'xiaohongshu';
    }

    /**
     * Listen for background download progress (fetch + chrome.downloads).
     * @returns {() => void} unsubscribe
     */
    function watchXhsDownloadProgress(tid, onProgress) {
      const noteId = String(tid || '');
      const handler = (msg) => {
        if (msg?.type !== 'forum-vdir:xhs-download-progress') return;
        if (noteId && msg.tid && String(msg.tid) !== noteId) return;
        try {
          onProgress?.(msg);
        } catch {
          /* ignore */
        }
      };
      try {
        chrome.runtime.onMessage.addListener(handler);
      } catch {
        /* ignore */
      }
      return () => {
        try {
          chrome.runtime.onMessage.removeListener(handler);
        } catch {
          /* ignore */
        }
      };
    }

    async function lookonXhsDownloadMedia(candidates, filename, opts = {}) {
      const urls = [...new Set((candidates || []).filter((u) => /^https:\/\//i.test(u || '')))];
      if (!urls.length) throw new Error('no_candidates');
      let res = null;
      try {
        res = await chrome.runtime.sendMessage({
          type: 'forum-vdir:xhs-download',
          urls,
          filename,
          tid: String(opts.tid || ''),
        });
      } catch (e) {
        res = { ok: false, error: String(e?.message || e) };
      }
      if (res?.ok) return res;
      if (res?.error !== 'offscreen_unavailable') {
        throw new Error('下载失败（' + (res?.error || 'unknown') + '）');
      }
      // Fallback for browsers without offscreen: page-context blob loop.
      let last = new Error('下载失败');
      for (const url of urls) {
        try {
          const r = await fetch(url, { credentials: 'omit' });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const blob = await r.blob();
          if (!blob.size) throw new Error('empty');
          const objectUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = objectUrl;
          a.download = filename;
          a.click();
          setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
          return { ok: true, size: blob.size };
        } catch (e) { last = e; }
      }
      throw last;
    }

    /** Resolve note-scoped xsec_token / xsec_source for feed API (list cards). */
    function lookonXhsNoteAuth(t) {
      const Parse = globalThis.LookonForumVdirParse;
      const fromUrl = (raw) => Parse?.xhsAuthFromUrl?.(raw, location.href) || { token: '', source: '' };
      const card = fromUrl(t?.url);
      const page = fromUrl(location.href);
      // Live DOM hrefs stay fresher than snapshot URLs (SPA rewrites query tokens).
      // Prefer a.cover — that is the activate target users used to click manually.
      let live = { token: '', source: '' };
      const tid = String(t?.tid || '');
      if (/^[0-9a-f]{24}$/i.test(tid)) {
        const anchors = [
          ...document.querySelectorAll(
            `a.cover[href*="/explore/${tid}"], a.cover[href*="/discovery/item/${tid}"],` +
              `a[href*="/explore/${tid}"], a[href*="/discovery/item/${tid}"]`,
          ),
        ];
        const a = anchors.find((el) => el.classList.contains('cover')) || anchors[0];
        if (a?.href) live = fromUrl(a.href);
      }
      // Prefer live MAIN state (SPA-updated); frozen script tags lag after in-place opens.
      let fromState = '';
      try {
        if (window.__INITIAL_STATE__ && tid) {
          const walk = (node, depth, seen) => {
            if (fromState || !node || typeof node !== 'object' || depth > 10) return;
            if (seen.has(node)) return;
            seen.add(node);
            const id = node.id || node.noteId || node.note_id;
            const token = node.xsecToken || node.xsec_token;
            if (
              id === tid &&
              typeof token === 'string' &&
              token &&
              (node.noteCard || node.note_card || node.modelType === 'note')
            ) {
              fromState = token;
              return;
            }
            for (const v of Object.values(node)) walk(v, depth + 1, seen);
          };
          walk(window.__INITIAL_STATE__, 0, new Set());
        }
      } catch {
        /* ignore */
      }
      if (!fromState) {
        const stateScript = [...document.scripts].find((sc) =>
          (sc.textContent || '').includes('__INITIAL_STATE__'));
        fromState = stateScript
          ? (Parse?.extractXhsToken?.(stateScript.textContent || '', tid) || '')
          : '';
      }
      const source =
        live.source || card.source || String(t?.xsecSource || '') || page.source || '';
      return {
        token: live.token || card.token || String(t?.xsecToken || '') || fromState || page.token || '',
        // Cover hrefs often ship empty xsec_source= — default like the explore feed.
        source: source || 'pc_feed',
      };
    }

    function lookonXhsFeedWithTimeout(msg, ms = 20000) {
      return Promise.race([
        chrome.runtime.sendMessage(msg).catch((e) => ({ ok: false, error: String(e?.message || e) })),
        new Promise((resolve) => setTimeout(() => resolve({ ok: false, error: 'feed_timeout' }), ms)),
      ]);
    }

    /**
     * Preview metrics: LOCAL ONLY (script state + engage-bar DOM).
     * Never call signed /feed here — sidepanel owns the one careful feed.
     * When local hydrate fills 评/藏, notify page so sidepanel snapshot matches.
     */
    function enrichXhsPreviewMetrics(t, postMode) {
      if (!isXhsSite() || !t) return;
      const tid = String(t.tid || '');
      if (!/^[0-9a-f]{24}$/i.test(tid)) return;
      const before = `${t.commentsLabel || ''}|${t.collectsLabel || ''}|${t.xhsMetricsHydrated ? 1 : 0}`;
      try {
        globalThis.LookonForumVdirParse?.xhsApplyLiveMetrics?.(t, document, tid);
      } catch {
        /* ignore */
      }
      fillPreviewUserMetrics(t, postMode);
      const after = `${t.commentsLabel || ''}|${t.collectsLabel || ''}|${t.xhsMetricsHydrated ? 1 : 0}`;
      if (after !== before && (t.xhsMetricsHydrated || t.commentsLabel !== '' || t.collectsLabel !== '')) {
        try {
          api.onXhsMetricsLocal?.(t);
        } catch {
          /* ignore */
        }
      }
    }

    const XHS_COLLECT_LABEL = '一键脱水收藏';
    const XHS_DOWNLOAD_LABEL = '无水印下载';
    /** @type {Set<string>} */
    const xhsDownloadedTids = new Set();
    const xhsBlockedAuthors = new Set();
    try { chrome.storage.local.get(['lookonXhsDownloaded','lookonXhsBlockedAuthors'],(d)=>{ (d?.lookonXhsDownloaded||[]).forEach(x=>xhsDownloadedTids.add(String(x))); (d?.lookonXhsBlockedAuthors||[]).forEach(x=>xhsBlockedAuthors.add(String(x))); hideBlockedXhsCards(); setInterval(hideBlockedXhsCards,2000); }); } catch {}
    async function fetchXhsBodyText(t){
      const local=getXhsBodyText(t);
      if(local && local.length>20) return local;
      try{
        const feed=await chrome.runtime.sendMessage({type:'forum-vdir:xhs-feed',tid:t.tid,token:t.xsecToken||'',xsecSource:t.xsecSource||'pc_feed',wantComments:false,needBody:true});
        const desc=String(feed?.note?.desc||feed?.note?.description||'').trim();
        if(desc){ t.excerpt=desc; return desc; }
        if(feed?.error) lookonXhsToast('正文获取失败：'+feed.error);
      }catch(e){ lookonXhsToast('正文获取失败：'+(e?.message||e)); }
      // Fallback: fetch note page HTML (logged-in, same origin) and parse desc.
      try{
        const url=t.url||('https://www.xiaohongshu.com/explore/'+t.tid);
        const html=await (await fetch(url,{credentials:'include'})).text();
        const m=html.match(/"desc"\s*:\s*"((?:[^"\\]|\\.){20,})"/);
        if(m){ const desc=JSON.parse('"'+m[1]+'"').trim(); if(desc){ t.excerpt=desc; return desc; } }
      }catch{}
      return local;
    }
    function getXhsBodyText(t){
      const ex=String(t?.excerpt||'').trim();
      if(ex && ex!==String(t?.title||'').trim() && ex.length>10) return ex;
      const urlTid=(location.pathname.match(/\/(?:explore|discovery\/item)\/([0-9a-f]{24})/i)||[])[1]||''; const sels=urlTid&&String(t?.tid||'')===urlTid?['#detail-desc','.note-content .desc','#noteContainer .desc']:[];
      for(const sel of sels){ const el=document.querySelector(sel); const txt=(el?.innerText||el?.textContent||'').trim(); if(txt && txt.length>10) return txt; }
      return ex;
    }
    function hideBlockedXhsCards(){ if(!xhsBlockedAuthors.size) return; document.querySelectorAll('section.note-item,.note-item,section[data-index]').forEach(c=>{ const txt=c.textContent||''; for(const n of xhsBlockedAuthors){ if(n && txt.includes(n)){ c.style.display='none'; break; } } }); }
    function persistXhsState(){ try{ chrome.storage.local.set({lookonXhsDownloaded:[...xhsDownloadedTids].slice(-2000),lookonXhsBlockedAuthors:[...xhsBlockedAuthors]}); }catch{} }
    /** After risk_461, skip background resolve for a short cool-down. */
    let xhsRiskUntil = 0;

    function lookonXhsFeedFailMessage(err) {
      const e = String(err || '');
      if (/page_blocked_404/i.test(e)) {
        return '小红书页已跳到风控 404，请先回到推荐流再下载';
      }
      if (/risk_461|api_461|\b461\b/i.test(e)) {
        return '小红书风控（461）：请刷新推荐流，手动点开该笔记预览后再下；勿连续重试';
      }
      if (/headers_not_captured|missing_b1|sign_fn_missing|signer_missing|api_406|feed_timeout/i.test(e)) {
        return '接口解析失败（' + e + '），请刷新小红书页面后再试';
      }
      if (/missing_xsec_token/i.test(e)) {
        return '缺少分享令牌，请先在推荐流点开预览一次，或刷新页面';
      }
      if (/feed_no_stream/i.test(e)) {
        return '未解析到视频流，可能是图文，或请先点开预览后再下载';
      }
      return e ? '接口解析失败（' + e + '）' : '接口解析失败';
    }

    function lookonXhsImageUrls(t) {
      const urls = [];
      const push = (u) => {
        const s = String(u || '')
          .trim()
          .replace(/^http:/i, 'https:');
        if (!/^https:\/\//i.test(s) || urls.includes(s)) return;
        urls.push(s);
      };
      if (Array.isArray(t?.imageUrls)) {
        for (const u of t.imageUrls) push(u);
      }
      push(t?.coverUrl);
      return urls;
    }

    function lookonXhsImageExt(url) {
      try {
        const path = new URL(String(url || '')).pathname;
        const m = /\.(jpe?g|png|webp|gif|heic|bmp)$/i.exec(path);
        if (m) return m[1].toLowerCase().replace('jpeg', 'jpg');
      } catch {
        /* ignore */
      }
      return 'jpg';
    }

    /** Resolve + download one note (rail button and cover hotspot share this). */
    async function lookonXhsDownloadNote(t) {
      const tid = String(t?.tid || '');
      const Parse = globalThis.LookonForumVdirParse;
      let media = {
        videoUrl: t?.videoUrl,
        videoUrls: t?.videoUrls,
        videoKeys: t?.videoKeys,
        title: t?.title,
        coverUrl: t?.coverUrl,
        imageUrls: Array.isArray(t?.imageUrls) ? t.imageUrls.slice() : [],
      };
      let candidates = Parse?.xhsCdnCandidates?.(media) || [];
      let feedError = '';
      if (!candidates.length && tid) {
        const auth = lookonXhsNoteAuth(t);
        const feed = await lookonXhsFeedWithTimeout({
          type: 'forum-vdir:xhs-feed',
          tid,
          token: auth.token,
          xsecSource: auth.source,
        });
        if (feed?.ok && feed.note) {
          media = Parse?.extractXhsMediaFromNote?.(feed.note) || media;
          candidates = Parse?.xhsCdnCandidates?.(media) || [];
          if (!candidates.length && media?.videoUrl) candidates = [media.videoUrl];
          if (
            !candidates.length &&
            feed.hasStream === false &&
            !(Array.isArray(media.imageUrls) && media.imageUrls.length)
          ) {
            feedError = 'feed_no_stream';
          }
        } else if (feed?.error) {
          feedError = String(feed.error);
          if (/risk_461|api_461|\b461\b|page_blocked_404/i.test(feedError)) {
            xhsRiskUntil = Date.now() + 60_000;
          }
          throw new Error(lookonXhsFeedFailMessage(feedError));
        }
      }
      if (!candidates.length && t?.url && Date.now() >= xhsRiskUntil) {
        const info = await chrome.runtime
          .sendMessage({ type: 'forum-video:resolve', url: t.url })
          .catch(() => null);
        if (info?.videoUrl) {
          candidates = Parse?.xhsCdnCandidates?.({ videoUrl: info.videoUrl }) || [info.videoUrl];
        }
      }
      const pics = lookonXhsImageUrls({ ...t, ...media });
      if (!candidates.length && !pics.length) {
        throw new Error(
          feedError
            ? lookonXhsFeedFailMessage(feedError)
            : '未解析到可下载媒体，请先点开预览或刷新页面后再试',
        );
      }
      const base =
        String(t?.title || media.title || 'xiaohongshu')
          .replace(/[\\/:*?"<>|]+/g, ' ')
          .trim()
          .slice(0, 60) + (tid ? '-' + tid : '');
      if (candidates.length) {
        await lookonXhsDownloadMedia(candidates, `${base}.mp4`, { tid });
      } else {
        for (let i = 0; i < pics.length; i++) {
          const ext = lookonXhsImageExt(pics[i]);
          const filename =
            pics.length > 1
              ? `${base}-${String(i + 1).padStart(2, '0')}.${ext}`
              : `${base}.${ext}`;
          setXhsDlProgress(Math.round(((i + 0.4) / pics.length) * 90), {
            text: pics.length > 1 ? `下载图片 ${i + 1}/${pics.length}` : '下载图片…',
          });
          await lookonXhsDownloadMedia([pics[i]], filename, { tid });
        }
      }
      if (tid) {
        xhsDownloadedTids.add(tid); persistXhsState();
        document.querySelectorAll(`.lookon-xhs-cover-dl[data-tid="${CSS.escape(tid)}"]`).forEach((el) => {
          el.classList.add('is-done');
          el.classList.remove('is-busy', 'is-err');
          el.title = '已下载';
          // Done mark is momentary — keep the cover free for preview again.
          setTimeout(() => el.classList.remove('is-done'), 2200);
        });
      }
      lookonXhsToast(candidates.length ? '下载完成' : pics.length > 1 ? `已下载 ${pics.length} 张图` : '下载完成');
      return { ok: true, tid };
    }

    function lookonXhsToast(text, opts = {}) {
      const msg = String(text || '').trim();
      if (!msg || !document.body) return;
      let host = document.getElementById('lookon-xhs-toast-host');
      if (!host) {
        host = document.createElement('div');
        host.id = 'lookon-xhs-toast-host';
        host.setAttribute('aria-live', 'polite');
        host.style.cssText =
          'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483646;' +
          'display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;';
        document.body.appendChild(host);
      }
      host.querySelectorAll('.lookon-xhs-toast').forEach((n) => n.remove());
      const note = document.createElement('div');
      note.className = 'lookon-xhs-toast' + (opts.err ? ' is-err' : '');
      note.setAttribute('role', 'status');
      note.textContent = msg;
      note.style.cssText =
        'pointer-events:none;max-width:min(86vw,360px);padding:10px 16px;border-radius:999px;' +
        'font:600 13px/1.4 system-ui,sans-serif;color:#fff;text-align:center;' +
        'background:' + (opts.err ? 'rgba(153,27,27,0.92)' : 'rgba(22,101,52,0.94)') + ';' +
        'box-shadow:0 8px 24px rgba(0,0,0,0.28);opacity:0;transform:translateY(8px);' +
        'transition:opacity .18s ease,transform .18s ease;';
      host.appendChild(note);
      requestAnimationFrame(() => {
        note.style.opacity = '1';
        note.style.transform = 'translateY(0)';
      });
      setTimeout(() => {
        note.style.opacity = '0';
        note.style.transform = 'translateY(6px)';
        setTimeout(() => note.remove(), 220);
      }, opts.err ? 3200 : 2400);
    }

    function setXhsDlProgress(pct, { done = false, err = false } = {}) {
      const wrap = preview.querySelector('[data-xhs-dl-progress]');
      const bar = preview.querySelector('[data-xhs-dl-bar]');
      if (!wrap || !bar) return;
      if (pct == null && !done && !err) {
        wrap.hidden = true;
        wrap.style.display = 'none';
        bar.style.width = '0%';
        return;
      }
      wrap.hidden = false;
      wrap.style.display = 'block';
      const n = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
      bar.style.width = `${done ? 100 : n}%`;
      bar.style.background = err ? '#991b1b' : done ? '#166534' : '#22c55e';
    }

    function resetXhsPreviewActions(t) {
      const xhsActs = preview.querySelector('[data-xhs-acts]');
      if (!xhsActs) return;
      const collect = xhsActs.querySelector('[data-xhs-act="collect"]');
      const download = xhsActs.querySelector('[data-xhs-act="download"]');
      if (collect) {
        collect.disabled = false;
        collect.textContent = XHS_COLLECT_LABEL;
      }
      if (download) {
        download.disabled = false;
        const tid = String(t?.tid || '');
        download.textContent = tid && xhsDownloadedTids.has(tid) ? '✓ 已下载' : XHS_DOWNLOAD_LABEL;
      }
      const errorEl = preview.querySelector('[data-xhs-download-error]');
      if (errorEl) errorEl.textContent = '';
      setXhsDlProgress(null);
    }

    /** Download button only after a note page is open (thread / post mode). */
    function xhsNoteOpened() {
      return isPostMode() || /\/explore\/[0-9a-f]{24}/i.test(location.pathname || '');
    }

    /**
     * Corner download chip on explore covers.
     * Must NOT touch section.note-item position — XHS waterfall uses absolute cards;
     * forcing relative on the card collapses the feed into black empty space.
     * Chip stays off the cover center so click-to-preview / play keeps working.
     */
    function installXhsCoverDownloadHotspots() {
      // Bump when hotspot CSS/DOM contract changes so old page sessions rebind.
      const HOTSPOT_REV = 2;
      if (globalThis.__lookonXhsCoverHotspots === HOTSPOT_REV) return;
      globalThis.__lookonXhsCoverHotspots = HOTSPOT_REV;
      let style = document.getElementById('lookon-xhs-cover-hotspot-style');
      if (!style) {
        style = document.createElement('style');
        style.id = 'lookon-xhs-cover-hotspot-style';
        (document.head || document.documentElement).appendChild(style);
      }
      style.textContent = `
          /* Only the cover link — never the waterfall card host. */
          a.cover.lookon-xhs-cover-host,
          a.mask.lookon-xhs-cover-host {
            position: relative;
          }
          .lookon-xhs-cover-dl {
            appearance: none; border: 0; padding: 0; margin: 0;
            position: absolute; right: 8px; bottom: 8px; left: auto; top: auto;
            width: 32px; height: 32px; border-radius: 999px;
            background: rgba(0,0,0,0.55);
            box-shadow: 0 1px 4px rgba(0,0,0,0.35);
            cursor: pointer; z-index: 5;
            opacity: 0; pointer-events: none;
            transition: opacity .15s ease, background .15s ease, transform .15s ease;
            transform: scale(0.94);
          }
          .lookon-xhs-cover-dl::before {
            content: '↓';
            position: absolute; inset: 0;
            display: flex; align-items: center; justify-content: center;
            color: #fff; font: 700 15px/1 system-ui,sans-serif;
          }
          .lookon-xhs-cover-host:hover > .lookon-xhs-cover-dl,
          .lookon-xhs-cover-dl.is-busy,
          .lookon-xhs-cover-dl.is-done,
          .lookon-xhs-cover-dl.is-err,
          .lookon-xhs-cover-dl:focus-visible {
            opacity: 1; pointer-events: auto;
            transform: scale(1);
          }
          .lookon-xhs-cover-dl:hover { background: rgba(0,0,0,0.72); }
          .lookon-xhs-cover-dl.is-busy { opacity: 0.9; cursor: wait; }
          .lookon-xhs-cover-dl.is-done { background: #166534; }
          .lookon-xhs-cover-dl.is-done::before { content: '✓'; }
          .lookon-xhs-cover-dl.is-err { background: #991b1b; }
          .lookon-xhs-cover-dl.is-err::before { content: '!'; }
        `;

      // Undo older builds that forced position:relative on waterfall cards.
      const scrubLegacyHosts = () => {
        document.querySelectorAll('.lookon-xhs-cover-host').forEach((el) => {
          if (el.matches?.('a.cover, a.mask')) return;
          el.classList.remove('lookon-xhs-cover-host');
          el.querySelectorAll(':scope > .lookon-xhs-cover-dl').forEach((b) => b.remove());
        });
      };

      const ensureBtn = (cover) => {
        if (!(cover instanceof Element)) return null;
        if (!/xiaohongshu\.com/i.test(location.hostname)) return null;
        if (!cover.matches?.('a.cover, a.mask')) return null;
        const href = cover.getAttribute('href') || cover.href || '';
        const tid = (href.match(/\/(?:explore|discovery\/item)\/([0-9a-f]{24})/i) || [])[1];
        if (!tid) return null;
        // Bind to the cover link only — keeps note-item absolute layout intact.
        const host = cover;
        host.classList.add('lookon-xhs-cover-host');
        let btn = host.querySelector(':scope > .lookon-xhs-cover-dl');
        if (btn) {
          btn.dataset.tid = tid;
          btn.dataset.href = href;
          return btn;
        }
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lookon-xhs-cover-dl';
        btn.dataset.tid = tid;
        btn.dataset.href = href;
        btn.title = '无水印下载';
        btn.setAttribute('aria-label', '下载视频');
        btn.addEventListener(
          'click',
          async (e) => {
            // Only the chip intercepts — rest of cover still opens preview.
            e.preventDefault();
            e.stopPropagation();
            if (btn.classList.contains('is-busy')) return;
            const noteTid = btn.dataset.tid || tid;
            const noteHref = btn.dataset.href || href;
            const card =
              host.closest('section.note-item, .note-item, [data-index]') || host.parentElement;
            btn.classList.remove('is-err', 'is-done');
            btn.classList.add('is-busy');
            btn.title = '下载中…';
            lookonXhsToast('正在下载…');
            try {
              await lookonXhsDownloadNote({
                tid: noteTid,
                url: noteHref.startsWith('http')
                  ? noteHref
                  : new URL(noteHref, location.origin).href,
                title: card?.querySelector?.('.title, .footer .title')?.textContent || '',
              });
              btn.classList.remove('is-busy');
              btn.classList.add('is-done');
              btn.title = '已下载';
              setTimeout(() => btn.classList.remove('is-done'), 2200);
            } catch (err) {
              btn.classList.remove('is-busy');
              btn.classList.add('is-err');
              const reason = String(err?.message || err || '下载失败');
              btn.title = reason;
              lookonXhsToast(reason, { err: true });
              setTimeout(() => btn.classList.remove('is-err'), 2500);
            }
          },
          true,
        );
        host.appendChild(btn);
        return btn;
      };

      const scan = () => {
        if (!/xiaohongshu\.com/i.test(location.hostname)) return;
        scrubLegacyHosts();
        document
          .querySelectorAll(
            'a.cover[href*="/explore/"], a.cover[href*="/discovery/item/"], a.mask[href*="/explore/"]',
          )
          .forEach((a) => ensureBtn(a));
      };

      document.addEventListener(
        'pointerover',
        (e) => {
          const cover = e.target?.closest?.(
            'a.cover[href*="/explore/"], a.cover[href*="/discovery/item/"], a.mask[href*="/explore/"]',
          );
          if (cover) ensureBtn(cover);
        },
        true,
      );

      scrubLegacyHosts();
      scan();
      const mo = new MutationObserver(() => {
        if (mo._lookonSched) return;
        mo._lookonSched = true;
        requestAnimationFrame(() => {
          mo._lookonSched = false;
          scan();
        });
      });
      mo.observe(document.documentElement, { childList: true, subtree: true });
    }

    installXhsCoverDownloadHotspots();

    /** @type {Map<string, { at: number, activityRank?: string, joinedDate?: string, memberNumber?: string, authorUrl?: string }>} */
    const v2exAuthorCache = new Map();
    /** @type {Map<string, Promise<void>>} */
    const v2exAuthorInflight = new Map();

    function applyV2exAuthorCache(t) {
      const name = String(t?.author || t?.authorName || '').trim();
      if (!name) return false;
      const hit = v2exAuthorCache.get(name);
      if (!hit) return false;
      let changed = false;
      if (hit.activityRank && t.activityRank !== hit.activityRank) { t.activityRank = hit.activityRank; changed = true; }
      if (hit.joinedDate && t.authorJoined !== hit.joinedDate) { t.authorJoined = hit.joinedDate; changed = true; }
      if (hit.memberNumber && t.memberNumber !== hit.memberNumber) { t.memberNumber = hit.memberNumber; changed = true; }
      for (const key of ['topicCount', 'topicUrl', 'onlineStatus']) {
        if (hit[key] && t[key] !== hit[key]) { t[key] = hit[key]; changed = true; }
      }
      if (hit.authorUrl && !t.authorUrl) { t.authorUrl = hit.authorUrl; changed = true; }
      return changed;
    }

    async function enrichV2exAuthor(t) {
      // Cache-only: per-author /api/members + /member fetches caused IP bans.
      return applyV2exAuthorCache(t);
    }

    /** Paint 赞/评/藏 onto the cover glass chip (XHS only). */
    function fillXhsCoverMetrics(t, noteOpen) {
      const coverMetrics = preview.querySelector('[data-cover-metrics]');
      if (!coverMetrics || !t) {
        if (coverMetrics) coverMetrics.hidden = true;
        return;
      }
      const countText = (keys, fallbackNum) => {
        for (const key of keys) {
          const raw = t?.[key];
          if (raw == null) continue;
          const s = String(raw).replace(/\s+/g, '').trim();
          if (s === '0' || s === '0.0') return '0';
          if (s && /[\d]/.test(s)) return s;
        }
        const n = Number(fallbackNum);
        if (!Number.isFinite(n) || n < 0) return '';
        if (n === 0 && t?.xhsMetricsHydrated) return '0';
        return n > 0 ? String(n) : '';
      };
      let likes = countText(['likesLabel', 'likes'], t.likes);
      if (!likes && t.tid) {
        try {
          const a = document.querySelector(`a[href*="/explore/${t.tid}"],a[href*="/discovery/item/${t.tid}"]`);
          const card = a?.closest('section.note-item,.note-item');
          const likeEl = card?.querySelector('.like-wrapper .count,.like .count,[class*="like"] .count');
          const txt = (likeEl?.textContent || '').trim();
          if (/\d/.test(txt)) likes = txt;
        } catch {}
      }
      const comments = countText(
        ['commentsLabel', 'commentCount', 'replies'],
        Number(t.replies) ||
          (Array.isArray(t.hotComments) ? t.hotComments.length : 0) ||
          (Array.isArray(t.comments) ? t.comments.length : 0) ||
          0,
      );
      const collects = countText(
        ['collectsLabel', 'collectedCount', 'collectCount', 'collects'],
        t.collects,
      );
      const hydrated = !!t.xhsMetricsHydrated;
      // List skim: likes only. Note page: 赞/评/藏.
      const showLikes = !!(likes || (noteOpen && hydrated));
      const showComments = !!(noteOpen && (comments || hydrated));
      const showCollects = !!(noteOpen && (collects || hydrated));
      const setCm = (key, value, show) => {
        const el = coverMetrics.querySelector(`[data-cm="${key}"]`);
        if (!el) return;
        const b = el.querySelector('b');
        if (b) b.textContent = value || (hydrated ? '0' : '');
        el.hidden = !show || !(value || (hydrated && noteOpen));
      };
      setCm('likes', likes || (hydrated ? '0' : ''), showLikes || !!likes);
      setCm('comments', comments || (hydrated ? '0' : ''), showComments);
      setCm('collects', collects || (hydrated ? '0' : ''), showCollects);
      const any =
        [...coverMetrics.querySelectorAll('.xhs-cm')].some((el) => !el.hidden);
      coverMetrics.hidden = !any;
    }

    function fillPreviewUserMetrics(t, postMode) {
      if (!userMetricsEl || !t) {
        if (userMetricsEl) {
          userMetricsEl.hidden = true;
          userMetricsEl.replaceChildren();
        }
        return;
      }
      // XHS metrics live on the cover glass chip — keep foot strip empty.
      if (isXhsSite()) {
        userMetricsEl.replaceChildren();
        userMetricsEl.hidden = true;
        fillXhsCoverMetrics(t, xhsNoteOpened() || !!postMode);
        return;
      }
      if (isV2exSite()) applyV2exAuthorCache(t);
      const rows = [];
      const push = (label, value, href) => {
        const v = String(value || '').trim();
        if (!v) return;
        rows.push({ label, value: v, href: href || '' });
      };
      const wallHref = String(t.authorUrl || '').trim()
        || (isV2exSite() && (t.author || t.authorName)
          ? `${location.origin}/member/${encodeURIComponent(String(t.author || t.authorName).trim())}`
          : '');
      // 「数据墙」= this metrics strip. Never render a separate 数据墙/打开 cell.
      if (isV2exSite()) {
        push('会员编号', t.memberNumber, wallHref);
        push('活跃排名', t.activityRank);
        push('加入', joinYearOf(t.authorJoined || t.joinedDate));
        push('主题数', t.topicCount, t.topicUrl);
        push('在线状态', t.onlineStatus);
      } else {
        push('在线', t.authorOnline);
        push('积分', t.authorPoints);
        push('发帖数', t.authorPosts);
        push('发帖数级别', t.authorLevel);
        push('加入', joinYearOf(t.authorJoined) || t.authorJoined);
        push('今日活跃', t.authorTodayActive);
      }
      userMetricsEl.replaceChildren();
      if (!rows.length) {
        userMetricsEl.hidden = true;
        return;
      }
      userMetricsEl.hidden = false;
      for (const m of rows) {
        const el = document.createElement(m.href ? 'a' : 'span');
        el.className = 'card-metric';
        if (m.href) {
          el.href = m.href;
          el.target = '_blank';
          el.rel = 'noopener noreferrer';
          el.title = '打开资料';
          el.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (api.onProfile) api.onProfile({ ...t, authorUrl: m.href });
          });
        }
        el.innerHTML = '<small></small><b></b>';
        el.querySelector('small').textContent = m.label;
        el.querySelector('b').textContent = m.value;
        userMetricsEl.appendChild(el);
      }
      // List hover already shows author in foot — drop duplicate username cell.
      if (!postMode && isV2exSite()) {
        const userCell = [...userMetricsEl.querySelectorAll('.card-metric')].find(
          (el) => el.querySelector('small')?.textContent === '用户',
        );
        userCell?.remove();
        if (!userMetricsEl.childElementCount) userMetricsEl.hidden = true;
      }
    }

    function setGestureTip(html) {
      if (!gestureTip) return;
      gestureTip.innerHTML = html;
    }

    function idleGestureTip(pinnedNow) {
      return pinnedNow
        ? '<kbd>J/K</kbd> 上下扫 · <kbd>Space</kbd> 取消固定 · <kbd>Enter</kbd> 打开'
        : '按 <kbd>Space</kbd> 固定卡片，再用 <kbd>J/K</kbd> 上下扫';
    }

    function updateGesture(tier, leftPx) {
      const t = Math.max(0, Math.min(2, Number(tier) || 0));
      let activeTier = t;
      const dragging = scrubbing && leftPx != null;
      if (dragging) {
        const th = C.normalizeThresholds(opts().thresholds);
        const max = th.releaseCancelPx || 104;
        const p = Math.min(1, Math.max(0, (Number(leftPx) || 0) / max));
        activeTier = Math.max(0, Math.min(2, Math.floor(p * 3)));
        gestureHand.classList.remove('is-snap');
      } else {
        gestureHand.classList.add('is-snap');
      }
      // Soft buttons no longer use a sliding capsule hand — keep highlight only.
      gestureHand.style.width = '0';
      gestureHand.style.left = '0';
      gestureSegs.forEach((seg) => {
        seg.classList.toggle('is-on', Number(seg.getAttribute('data-tier')) === activeTier);
      });
      if (scrubbing) {
        if (isPostMode()) {
          if (activeTier === 0) setGestureTip('松手 → 跳转楼层');
          else if (activeTier === 1) {
            setGestureTip(isV2exSite() ? '松手 → 关注' : '松手 → 回复');
          } else {
            setGestureTip(isV2exSite() ? '松手 → Block' : '松手 → 搜索帖子');
          }
        } else if (activeTier === 0) setGestureTip('松手 → 打开此帖');
        else if (activeTier === 1) setGestureTip('松手 → 后台打开');
        else setGestureTip('松手 → 取消');
      } else {
        setGestureTip(idleGestureTip(pinned));
      }
    }

    function placePreview() {
      const rect = canvas.getBoundingClientRect();
      const cardW = preview.offsetWidth || 360;
      const cardH = preview.offsetHeight || 160;
      // Keep a tight gap so the pointer can cross into the card
      let left = rect.left - cardW - 4;
      if (left < 8) left = 8;

      // Align action row (gesture / chrome) with the cursor for horizontal click-through
      const isPageJump = preview.classList.contains('is-page-jump');
      const rowEl = isPageJump
        ? preview.querySelector('.jump-chrome') || preview.querySelector('.jump-input-row')
        : preview.querySelector('.gesture-track');
      let rowMid = 28;
      if (rowEl) {
        rowMid = rowEl.offsetTop + rowEl.offsetHeight / 2;
      }
      let idealTop = fingerY - rowMid;
      const maxTop = window.innerHeight - cardH - 12;
      const top = Math.max(52, Math.min(idealTop, maxTop));
      // Arrow still aims at the rail tick under the finger
      const arrowOffset = Math.max(16, Math.min(cardH - 16, fingerY - top));
      preview.style.left = left + 'px';
      preview.style.top = top + 'px';
      preview.style.setProperty('--arrow-top', `${arrowOffset}px`);
      // Invisible bridge between card and rail (fills the gap for hover enter)
      const bridgeLeft = left + cardW;
      const bridgeW = Math.max(8, rect.left - bridgeLeft + 2);
      previewBridge.style.left = bridgeLeft + 'px';
      previewBridge.style.top = Math.min(fingerY - 20, top + cardH - 40) + 'px';
      previewBridge.style.width = bridgeW + 'px';
      previewBridge.style.height = '40px';
      previewBridge.classList.toggle('is-on', preview.classList.contains('is-on'));
    }

    function isPostMode() {
      const o = opts();
      if (o.siteId === 'v2ex') return o.mode === 'thread';
      if (o.mode === 'thread') return true;
      const list = threads();
      return !!(list[0] && (list[0].kind === 'post' || list[0].floor != null));
    }

    function syncChromeButtons() {
      let canBack = true;
      let canFwd = true;
      try {
        const nav = typeof navigation !== 'undefined' ? navigation : null;
        if (nav && typeof nav.canGoBack === 'boolean') {
          canBack = !!nav.canGoBack;
          canFwd = !!nav.canGoForward;
        } else {
          // Fallback: history.length alone can't prove forward; keep forward enabled
          canBack = (window.history && window.history.length > 1) || window.history.state != null;
        }
      } catch {
        /* keep defaults */
      }
      if (chromeBackBtn) chromeBackBtn.disabled = !canBack;
      if (chromeFwdBtn) chromeFwdBtn.disabled = !canFwd;
    }

    function syncJumpPanel(seedPage) {
      const postMode = isPostMode();
      const meta = pageMeta();
      const seed = Number(seedPage) || viewPage || 1;
      const total = Math.max(meta.lastPage, meta.loadedThrough, viewPage, seed, 1);
      if (jumpPageBadge) {
        jumpPageBadge.textContent = `P${seed} / ${total}`;
      }
      if (jumpModesEl) {
        if (postMode) jumpModesEl.removeAttribute('data-floor-off');
        else {
          jumpModesEl.setAttribute('data-floor-off', '');
          jumpMode = 'page';
        }
        jumpModesEl.querySelectorAll('button[data-jump-mode]').forEach((btn) => {
          btn.classList.toggle('is-on', btn.getAttribute('data-jump-mode') === jumpMode);
        });
      }
      if (jumpTip) {
        jumpTip.textContent = postMode
          ? jumpMode === 'floor'
            ? '输入楼层号后回车 · 未载入楼层会先预读'
            : '输入页码后回车 · 可切「跳到楼」'
          : '输入页码后回车前往该页目录';
      }
      if (jumpInput) {
        if (!jumpInput.value || document.activeElement !== jumpInput) {
          jumpInput.value = String(seed);
          jumpInput.select?.();
        }
        jumpInput.placeholder = jumpMode === 'floor' ? '楼层号' : '页码';
      }
      syncChromeButtons();
    }

    function showPageJumpPreview(page) {
      const postMode = isPostMode();
      if (!postMode) jumpMode = 'page';
      preview.classList.add('is-on', 'is-page-jump');
      preview.classList.remove('is-tier-bg', 'is-tier-cancel', 'is-post');
      setAuthorProfileLink(null);
      syncJumpPanel(page);
      placePreview();
      // Second pass after layout so chrome row aligns to cursor; then focus input
      requestAnimationFrame(() => {
        placePreview();
        try {
          jumpInput && jumpInput.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
      });
    }

    function commitJumpInput() {
      const raw = String((jumpInput && jumpInput.value) || '').trim();
      const n = Math.max(1, parseInt(raw.replace(/[^\d]/g, ''), 10) || 0);
      if (!n) return;
      if (jumpMode === 'floor' && isPostMode()) {
        jumpToFloorNumber(n);
        return;
      }
      goToPage(n).catch(() => {});
    }

    function jumpToFloorNumber(floorNo) {
      const want = Math.max(1, Number(floorNo) || 1);
      const list = threads();
      let bestIdx = -1;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        if (!t) continue;
        const f = t.floor != null ? Number(t.floor) : -1;
        if (f === want) {
          bestIdx = i;
          break;
        }
      }
      if (bestIdx < 0) {
        // Rough page guess then load — Discuz often ~10–15 floors/page
        const guess = Math.max(1, Math.ceil(want / 12));
        goToPage(guess)
          .then(() => {
            const again = threads();
            for (let i = 0; i < again.length; i++) {
              if (Number(again[i].floor) === want) {
                focusIdx = i;
                pageFocus = 0;
                viewPage = pageOf(again[i]);
                api.onJump(again[i], i);
                hidePreview(true);
                paint();
                return;
              }
            }
            showPageJumpPreview(viewPage);
          })
          .catch(() => {});
        return;
      }
      focusIdx = bestIdx;
      pageFocus = 0;
      gateFocus = null;
      viewPage = pageOf(list[bestIdx]);
      api.onJump(list[bestIdx], bestIdx);
      overPreview = false;
      hidePreview(true);
      paint();
      scheduleIdleDim();
    }

    /**
     * True only for the OP's opening floor (第一楼). Later floors posted by the
     * same author ("楼主补充") are not 第一楼 and must not repeat 热门回复.
     * V2EX numbers its OP as floor 0 and replies from 1.
     */
    function isFirstFloorPost(t) {
      if (!t) return false;
      const fl = Number(t.floor);
      if (isV2exSite()) return fl === 0 && (!!t.isOp || String(t.pid || '') === 'op');
      return fl === 1;
    }

    function previewBodyText(t, postMode, level) {
      const base = String(t.excerpt || t.title || '').trim();
      if (!base) return postMode ? '（本楼暂无摘要）' : '悬停摘要 · 展开可看更多';
      if (level < 3) return base.length > 220 ? base.slice(0, 218) + '…' : base;
      return base;
    }

    function previewOpenVideoLabel(platform) {
      if (platform === 'bilibili') return '在B站打开';
      if (platform === 'xhs') return '在小红书打开';
      if (platform === 'youtube') return '在 YouTube 打开';
      return '在抖音打开';
    }

    /** Collect video shares for the rail card — same sources as sidepanel. */
    function previewVideoShares(t) {
      const api = globalThis.LookonForumVideo;
      if (!api || !t || isXhsSite()) return [];
      const found = [];
      const seen = Object.create(null);
      const push = (info) => {
        if (!info?.url) return;
        const key = api.dedupeKey ? api.dedupeKey(info) : info.url;
        if (!key || seen[key] || seen[info.url]) return;
        seen[key] = true;
        seen[info.url] = true;
        found.push(info);
      };
      if (Array.isArray(t.videoUrls) && api.extract) {
        for (const raw of t.videoUrls) push(api.extract(raw));
      }
      if (api.findInText) {
        const text = [t.excerpt, t.title, t.threadTitle].filter(Boolean).join('\n');
        for (const info of api.findInText(text)) push(info);
      }
      const preferDy =
        found.find((info) => info.platform === 'douyin' && info.id) ||
        found.find((info) => info.platform === 'douyin') ||
        null;
      const out = [];
      let dyPicked = false;
      for (const info of found) {
        if (info.platform === 'douyin') {
          if (dyPicked || info !== preferDy) continue;
          dyPicked = true;
        }
        out.push(info);
      }
      return out.slice(0, 4);
    }

    function fillPreviewVideos(t, show) {
      if (!videosEl) return;
      if (!show || isXhsSite()) {
        videosEl.hidden = true;
        videosEl.replaceChildren();
        return;
      }
      const shares = previewVideoShares(t);
      if (!shares.length) {
        videosEl.hidden = true;
        videosEl.replaceChildren();
        return;
      }
      const api = globalThis.LookonForumVideo;
      const prevKeys = [...videosEl.querySelectorAll('.pv-video')]
        .map((el) => el.dataset.dedupeKey || el.dataset.videoUrl || '')
        .join('\n');
      const nextKeys = shares
        .map((s) => (api?.dedupeKey ? api.dedupeKey(s) : '') || s.url)
        .join('\n');
      if (prevKeys === nextKeys && videosEl.querySelector('.pv-video')) {
        videosEl.hidden = false;
        return;
      }
      videosEl.replaceChildren();
      for (const share of shares) {
        const box = document.createElement('div');
        box.className = 'pv-video';
        box.dataset.platform = share.platform || '';
        box.dataset.videoUrl = share.url || '';
        box.dataset.dedupeKey = (api?.dedupeKey ? api.dedupeKey(share) : '') || share.url || '';
        const badge = document.createElement('span');
        badge.className = 'pv-video-badge';
        badge.textContent = api?.platformLabel?.(share) || '视频';
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = 'pv-video-play';
        playBtn.textContent = '播放';
        const status = document.createElement('div');
        status.className = 'pv-video-status';
        status.textContent = '点播放：帖内定位，失败则贴边播放';
        playBtn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          playBtn.disabled = true;
          status.textContent = '正在打开播放…';
          const payload = {
            url: share.url || '',
            videoId: share.videoId || share.bvid || share.id || '',
          };
          const finish = (ok, text) => {
            playBtn.disabled = false;
            status.textContent = text;
            if (!ok) status.style.color = '#fca5a5';
            else status.style.color = '';
          };
          chrome.runtime
            .sendMessage({ type: 'forum-video:focus-page-player', ...payload })
            .then((res) => {
              if (res?.ok) {
                finish(true, '已定位到帖内播放器');
                return null;
              }
              status.textContent = '改用贴边播放…';
              return chrome.runtime.sendMessage({
                type: 'forum-video:play-floating',
                ...payload,
                reason: 'rail_preview',
              });
            })
            .then((floated) => {
              if (floated == null) return;
              if (floated?.ok) finish(true, '已在页面贴边播放');
              else finish(false, floated?.error || '播放失败，请点右侧外链');
            })
            .catch((err) => finish(false, String(err?.message || err || '播放失败')));
        });
        const open = document.createElement('a');
        open.className = 'pv-video-open';
        open.href = share.url;
        open.target = '_blank';
        open.rel = 'noopener noreferrer';
        open.textContent = previewOpenVideoLabel(share.platform);
        open.addEventListener('click', (event) => event.stopPropagation());
        box.append(badge, playBtn, open, status);
        videosEl.appendChild(box);
      }
      videosEl.hidden = false;
    }

    const nativeSpriteCache = new Map();
    async function inlineNativeSprite(icon, href) {
      try {
        // The caller adds the chip to the card after starting icon resolution.
        await Promise.resolve();
        const url = new URL(href, location.href);
        if (url.origin !== location.origin || !url.hash) return;
        const id = decodeURIComponent(url.hash.slice(1));
        let source = document.getElementById(id);
        if (!source && (url.pathname !== location.pathname || url.search !== location.search)) {
          const resource = url.href.split('#')[0];
          if (!nativeSpriteCache.has(resource)) {
            nativeSpriteCache.set(resource, fetch(resource, { credentials: 'include' })
              .then((response) => { if (!response.ok) throw new Error('sprite'); return response.text(); })
              .then((text) => new DOMParser().parseFromString(text, 'image/svg+xml'))
              .catch(() => null));
          }
          source = (await nativeSpriteCache.get(resource))?.getElementById(id);
        }
        if (!source || !icon.isConnected) return;
        const paths = Array.from(source.querySelectorAll('path'));
        if (!paths.length) return;
        icon.setAttribute('viewBox', source.getAttribute('viewBox') || '0 0 512 512');
        icon.replaceChildren();
        for (const item of paths) {
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', item.getAttribute('d') || '');
          const rule = item.getAttribute('fill-rule');
          if (rule === 'evenodd' || rule === 'nonzero') path.setAttribute('fill-rule', rule);
          icon.appendChild(path);
        }
      } catch { /* Keep the original reference when the sprite is unavailable. */ }
    }

    function nativeIconHref(raw, iconId) {
      const fallback = /^[a-z0-9-]{1,80}$/i.test(String(iconId || '')) ? `#${iconId}` : '';
      const href = String(raw || '').trim();
      if (!href) return fallback;
      if (/^#[\w-]+$/.test(href)) return href;
      try {
        const resolved = new URL(href, location.href);
        return resolved.origin === location.origin ? resolved.href : fallback;
      } catch {
        return fallback;
      }
    }

    function fillHotList(t, postMode) {
      if (!hotListEl) return;
      hotListEl.replaceChildren();
      const titleKey = String(t.title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      const excerptKey = String(t.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      const hotLimit = isXhsSite() ? 8 : 3;
      const real = Array.isArray(t.hotComments)
        ? t.hotComments
            .slice(0, hotLimit)
            .map((x) => ({
              text: String(x.text || x || '').trim(),
              likes: Number(x.likes) || 0,
              author: String(x.author || x.authorName || '').trim(),
            }))
            .filter((x) => {
              if (!x.text) return false;
              // Drop hot lines that just echo the topic title/OP body.
              const key = x.text.replace(/\s+/g, ' ').trim().slice(0, 80);
              if (titleKey && key === titleKey) return false;
              if (excerptKey && key === excerptKey) return false;
              return true;
            })
        : [];
      /** @type {Array<{ text: string, likes: number }>} */
      let lines = real;
      if (!lines.length) {
        if (postMode) {
          const qc = Number(t.quoteCount) || 0;
          lines = [
            {
              text: qc > 0 ? `本楼被引用 ${qc} 次` : '本页暂无被引用楼层',
              likes: qc,
            },
          ];
        } else if (t._previewStatus === 'loading' || t.previewStatus === 'loading') {
          lines = [{ text: '加载摘要中…', likes: 0 }];
        } else if (
          t._previewStatus === 'err' ||
          t._previewStatus === 'error' ||
          t.previewStatus === 'error'
        ) {
          lines = [{ text: '摘要加载失败', likes: 0 }];
        } else {
          // No distinct hot replies — hide the block instead of filler copy.
          if (hotsEl) hotsEl.hidden = true;
          return;
        }
      }
      for (const row of lines) {
        if (!row.text) continue;
        const li = document.createElement('li');
        const span = document.createElement('span');
        span.textContent = row.author ? `${row.author}：${row.text}` : row.text;
        const likes = document.createElement('span');
        likes.className = 'likes';
        likes.textContent = row.likes ? `▲ ${row.likes}` : '';
        li.append(span, likes);
        hotListEl.appendChild(li);
      }
    }

    function flashPinTip() {
      if (pinTipShown) return;
      pinTipShown = true;
      const tip = document.createElement('div');
      tip.textContent = isXhsSite()
        ? '卡片已固定 · 可查看资料/下载，点「关闭」或 Esc 收起'
        : '已固定 · J/K 连续扫帖';
      tip.style.cssText =
        'position:fixed;right:70px;bottom:28px;z-index:2147483003;padding:8px 12px;border-radius:10px;background:#245842;color:#fff;font:600 12px/1.4 system-ui,sans-serif;box-shadow:0 6px 20px #0003;pointer-events:none';
      api.shadow.appendChild(tip);
      clearTimeout(pinTipTimer);
      pinTipTimer = setTimeout(() => tip.remove(), 2400);
    }

    function movePinnedFocus(dir) {
      const indices = idxsForPage(viewPage);
      if (!indices.length) return;
      const index = indices.indexOf(focusIdx);
      const next = indices[
        index < 0
          ? dir > 0
            ? 0
            : indices.length - 1
          : Math.max(0, Math.min(indices.length - 1, index + dir))
      ];
      focusIdx = next;
      pageFocus = 0;
      gateFocus = null;
      showPreview(focusIdx, 0, 0, 3);
      paint();
    }

    function pinPreview() {
      if (focusIdx < 0) return;
      pinned = true;
      previewLevel = 3;
      cancelHidePreview();
      showRail();
      canvas.focus({ preventScroll: true });
      showPreview(focusIdx, 0, 0, 3);
      flashPinTip();
      paint();
    }

    function refreshFocusPreview() {
      if (focusIdx < 0 && !pinned) return;
      showPreview(focusIdx, 0, 0, pinned ? 3 : Math.max(2, previewLevel || 2));
    }

    function showPreview(idx, tier, leftPx, level) {
      if (gateFocus) {
        pinned = false;
        previewLevel = 0;
        const page = gateFocus === 'prev' ? viewPage - 1 : viewPage + 1;
        showPageJumpPreview(page);
        return;
      }
      if (pageFocus) {
        pinned = false;
        previewLevel = 0;
        showPageJumpPreview(pageFocus);
        return;
      }
      const list = threads();
      const t = list[idx];
      if (!t) {
        preview.classList.remove('is-on', 'is-tier-bg', 'is-tier-cancel', 'is-page-jump', 'is-pinned');
        previewLevel = 0;
        return;
      }
      const wantLevel = pinned ? 3 : Math.max(2, Number(level) || previewLevel || 2);
      previewLevel = wantLevel;
      const o = opts();
      const state = o.getThreadState?.(t) || {};
      const cls = C.classifyThread(t, {
        thresholds: o.thresholds,
        graveEnabled: o.graveEnabled,
      });
      const title = preview.querySelector('[data-title]');
      const metaEl = preview.querySelector('[data-meta]');
      const pageTag = preview.querySelector('[data-page-tag]');
      const badge = preview.querySelector('[data-badge]');
      const stats = preview.querySelector('[data-stats]');
      const authorEl = preview.querySelector('[data-author]');
      const timeEl = preview.querySelector('[data-time]');
      const lastEl = preview.querySelector('[data-last]');
      if (starButton) {
        const starred = !!o.isStarred?.(t);
        starButton.textContent = starred ? '★' : '☆';
        starButton.style.color = starred ? '#f59e0b' : '#cbd5e1';
        starButton.title = starred ? '取消收藏' : '收藏帖子';
        starButton.onclick = (e) => { e.preventDefault(); e.stopPropagation(); api.onToggleStar?.(t); paint(); };
      }

      const page = pageOf(t);
      const idxs = idxsForPage(page);
      const local = idxs.indexOf(idx);
      const postMode = o.siteId === 'v2ex' ? o.mode === 'thread' : (t.kind === 'post' || t.floor != null || o.mode === 'thread');
      const floorNo = t.floor != null ? Number(t.floor) : local >= 0 ? local + 1 : 1;
      // Prefetch only when we still need a body — never on every refreshFocusPreview,
      // or cache-hit ↔ refresh forms an infinite main-thread loop.
      if (
        !postMode &&
        api.onPrefetchPreview &&
        String(t.previewStatus || t._previewStatus || '') !== 'ok' &&
        String(t.previewStatus || t._previewStatus || '') !== 'loading'
      ) {
        api.onPrefetchPreview(t);
      }
      setAvatar(t.avatarUrl, t.author);
      setAuthorProfileLink(t);
      if (pageTag) {
        pageTag.textContent = postMode
          ? `P${page} · #${String(floorNo).padStart(2, '0')}`
          : `P${page} · #${String(local >= 0 ? local + 1 : 1).padStart(2, '0')}`;
      }
      if (badge) {
        if (postMode && (t.isSticky || floorNo === 1)) {
          badge.hidden = false;
          badge.textContent = '楼主';
          badge.classList.remove('is-hot');
        } else if (t.isSticky) {
          badge.hidden = false;
          badge.textContent = '置顶';
          badge.classList.remove('is-hot');
        } else if (cls.isPopular) {
          badge.hidden = false;
          badge.textContent = '热议';
          badge.classList.add('is-hot');
        } else if (cls.isDigest) {
          badge.hidden = false;
          badge.textContent = '精华';
          badge.classList.remove('is-hot');
        } else {
          badge.hidden = true;
        }
      }
      if (stats) {
        if (postMode) {
          stats.textContent = `#${floorNo}`;
        } else {
          const r = cls.replies != null ? cls.replies : '–';
          const v = cls.views != null ? cls.views : '–';
          stats.textContent = t.likes ? `❤️ ${t.likes}` : `💬 ${r}  ·  👁 ${v}`;
        }
      }
      if (title) {
        title.textContent = postMode
          ? t.excerpt || t.title || ''
          : t.title || '';
      }
      const tagsEl = preview.querySelector('[data-tags]');
      if (tagsEl) {
        tagsEl.replaceChildren();
        if (!postMode) {
          const tagName = (raw) => {
            if (raw == null) return '';
            if (typeof raw === 'string' || typeof raw === 'number') {
              const s = String(raw).trim();
              return !s || s === '[object Object]' ? '' : s;
            }
            if (typeof raw === 'object') {
              const s = String(raw.name || raw.text || raw.title || raw.tag_name || raw.slug || '').trim();
              return !s || s === '[object Object]' ? '' : s;
            }
            return '';
          };
          const catTitle = tagName(t.category || t.node?.title || '');
          if (catTitle) {
            const chip = document.createElement('span');
            chip.className = 'pv-tag is-category';
            const color = String(t.categoryColor || t.node?.color || '').trim();
            if (color) {
              chip.style.setProperty(
                '--pv-cat-color',
                color.startsWith('#') || color.includes('(') ? color : `#${color.replace(/^#/, '')}`,
              );
            }
            const categoryIconId = String(t.categoryIconId || '').trim();
            const categoryIconData = t.categoryIconData;
            const categoryHref = nativeIconHref(t.categoryIconHref, categoryIconId);
            if (categoryHref || (Array.isArray(categoryIconData?.paths) && categoryIconData.paths.length)) {
              chip.classList.add('has-icon');
              const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
              icon.classList.add('pv-category-icon');
              icon.setAttribute('aria-hidden', 'true');
              const iconData = categoryIconData;
              if (iconData && Array.isArray(iconData.paths) && iconData.paths.length) {
                icon.setAttribute('viewBox', String(iconData.viewBox || '0 0 24 24'));
                for (const item of iconData.paths.slice(0, 8)) {
                  if (!item || typeof item.d !== 'string' || !item.d) continue;
                  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                  path.setAttribute('d', item.d);
                  if (item.fillRule === 'evenodd' || item.fillRule === 'nonzero') path.setAttribute('fill-rule', item.fillRule);
                  icon.appendChild(path);
                }
              } else {
                const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
                use.setAttribute('href', categoryHref);
                icon.appendChild(use);
              }
              if (color) icon.style.color = color.startsWith('#') || color.includes('(') ? color : `#${color.replace(/^#/, '')}`;
              chip.appendChild(icon);
              if (!iconData?.paths?.length && categoryHref) void inlineNativeSprite(icon, categoryHref);
            }
            const label = document.createElement('span');
            label.textContent = catTitle;
            chip.appendChild(label);
            tagsEl.appendChild(chip);
          }
          if (t.isSticky) {
            const chip = document.createElement('span');
            chip.className = 'pv-tag is-sticky';
            chip.textContent = '置顶';
            tagsEl.appendChild(chip);
          }
          const classifyIds = new Set(['digest', 'popular', 'neu', 'grave']);
          for (const raw of Array.isArray(t.tags) ? t.tags : []) {
            const name = tagName(raw);
            if (!name || classifyIds.has(name) || name === catTitle) continue;
            const chip = document.createElement('span');
            chip.className = 'pv-tag is-dtag';
            const metadata = t.tagIcons?.[name] || raw;
            const paths = metadata.paths || metadata.iconPaths || [];
            const iconHref = nativeIconHref(metadata.iconHref, metadata.iconId);
            if (iconHref || paths.length) {
              const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
              icon.classList.add('pv-tag-icon');
              icon.setAttribute('aria-hidden', 'true');
              if (paths.length) {
                icon.setAttribute('viewBox', String(metadata.viewBox || metadata.iconViewBox || '0 0 24 24'));
                for (const item of paths.slice(0, 8)) {
                  if (!item || typeof item.d !== 'string' || !item.d) continue;
                  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                  path.setAttribute('d', item.d);
                  if (item.fillRule === 'evenodd' || item.fillRule === 'nonzero') path.setAttribute('fill-rule', item.fillRule);
                  icon.appendChild(path);
                }
              } else {
                const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
                use.setAttribute('href', iconHref);
                icon.appendChild(use);
              }
              if (metadata.iconColor) icon.style.color = metadata.iconColor;
              chip.appendChild(icon);
              if (!paths.length && iconHref) void inlineNativeSprite(icon, iconHref);
            }
            const label = document.createElement('span');
            label.textContent = name;
            chip.appendChild(label);
            tagsEl.appendChild(chip);
          }
        }
        tagsEl.hidden = !tagsEl.childElementCount;
      }
      if (metaEl) {
        const bits = [];
        if (!postMode && cls.isNeu) bits.push('新帖');
        if (state.read === 'read' || (o.readSet && o.readSet.has(t.tid))) bits.push('已读');
        else if (state.read === 'partial' || Number(state.lastFloor) > 0) {
          bits.push(`读到 ${Number(state.lastFloor) || '?'} 楼`);
        }
        if (Number(state.newReplies || t.newReplies) > 0) {
          bits.push(`+${Number(state.newReplies || t.newReplies)} 新回复`);
        }
        if (state.ignored) bits.push('已忽略');
        if (o.repliedSet && o.repliedSet.has(t.tid)) bits.push('你回复过');
        metaEl.textContent = bits.join(' · ');
        if (!postMode && isV2exSite() && /^[\w-]+$/.test(t.node?.name || '')) {
          const node = document.createElement('a');
          node.className = 'pv-node';
          node.href = new URL(`/go/${t.node.name}`, location.origin).href;
          node.target = '_blank';
          node.rel = 'noopener';
          node.textContent = t.node.title || t.node.name;
          metaEl.prepend(node);
        }
      }
      preview.classList.toggle('is-xhs', isXhsSite());
      const noteOpen = isXhsSite() && xhsNoteOpened();
      const autoplayWrap = preview.querySelector('[data-xhs-autoplay-wrap]');
      const autoplayBox = preview.querySelector('[data-xhs-autoplay]');
      // Auto-download checkbox only after the note page is open.
      if (autoplayWrap) {
        autoplayWrap.hidden = !noteOpen;
        autoplayWrap.style.display = noteOpen ? 'flex' : 'none';
      }
      if (autoplayBox && noteOpen) {
        chrome.storage.local.get('lookonXhsAutoDownloadOnPlay', (d) => {
          autoplayBox.checked = !!d?.lookonXhsAutoDownloadOnPlay;
        });
        autoplayBox.onchange = () => {
          chrome.storage.local.set({ lookonXhsAutoDownloadOnPlay: autoplayBox.checked });
        };
        if (!globalThis.__lookonXhsAutoplayBound) {
          globalThis.__lookonXhsAutoplayBound = true;
          const done = new Set();
          const failedAt = new Map();
          document.addEventListener('play', async (ev) => {
            const video = ev.target;
            if (!video || video.tagName !== 'VIDEO') return;
            const enabled = await new Promise((r) =>
              chrome.storage.local.get('lookonXhsAutoDownloadOnPlay', (d) => r(!!d?.lookonXhsAutoDownloadOnPlay)));
            if (!enabled) return;
            // Match the note link of the playing card, never the first link on the page.
            const noteHref =
              (/\/explore\/[0-9a-f]{24}/i.test(location.pathname) && location.href) ||
              video.closest('a[href*="/explore/"], a[href*="/discovery/item/"]')?.href ||
              video.closest('section, article, .note-item, .note-card, [data-note-id]')
                ?.querySelector('a[href*="/explore/"], a[href*="/discovery/item/"]')?.href ||
              video.parentElement?.parentElement
                ?.querySelector('a[href*="/explore/"], a[href*="/discovery/item/"]')?.href || '';
            const tid = noteHref.match(/\/(?:explore|discovery\/item)\/([0-9a-f]{24})/i)?.[1] || '';
            if (!tid || done.has(tid) || Date.now() - (failedAt.get(tid) || 0) < 30000) return;
            try {
              const Parse = globalThis.LookonForumVdirParse;
              const auth = lookonXhsNoteAuth({ tid, url: noteHref || location.href });
              const feed = await lookonXhsFeedWithTimeout({
                type: 'forum-vdir:xhs-feed',
                tid,
                token: auth.token,
                xsecSource: auth.source,
              });
              if (!feed?.ok || !feed.note) throw new Error(feed?.error || 'feed_failed');
              const media = Parse?.extractXhsMediaFromNote?.(feed.note);
              const candidates = Parse?.xhsCdnCandidates?.(media) || [];
              if (!candidates.length) throw new Error('no_candidates');
              const name = String(media.title || 'xiaohongshu').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) + '-' + tid + '.mp4';
              await lookonXhsDownloadMedia(candidates, name);
              done.add(tid);
              xhsDownloadedTids.add(tid); persistXhsState();
              failedAt.delete(tid);
              lookonXhsToast('下载完成');
            } catch { failedAt.set(tid, Date.now()); }
          }, true);
        }
      }
      const xhsActs = preview.querySelector('[data-xhs-acts]');
      if (xhsActs) {
        // List skim: only「关闭」. Note page: collect + download + close.
        const collectBtn = xhsActs.querySelector('[data-xhs-act="collect"]');
        const downloadBtn = xhsActs.querySelector('[data-xhs-act="download"]');
        if (isXhsSite()) {
          xhsActs.hidden = false;
          xhsActs.style.display = 'flex';
          if (collectBtn) {
            collectBtn.hidden = !noteOpen;
            collectBtn.style.display = noteOpen ? '' : 'none';
          }
          if (downloadBtn) {
            downloadBtn.hidden = !noteOpen;
            downloadBtn.style.display = noteOpen ? '' : 'none';
          }
          // Copy/export need body: only after opening the note (safer, no /feed burst).
          xhsActs.querySelectorAll('[data-xhs-act="copy"],[data-xhs-act="exportmd"]').forEach((b) => {
            b.hidden = !noteOpen;
            b.style.display = noteOpen ? '' : 'none';
          });
        } else {
          xhsActs.hidden = true;
          xhsActs.style.display = 'none';
        }
        // Shared preview DOM — always reset labels for THIS note so "✓ 已下载"
        // from another card does not stick on every float window.
        if (noteOpen) resetXhsPreviewActions(t);
        const dlProgress = preview.querySelector('[data-xhs-dl-progress]');
        if (dlProgress && !noteOpen) {
          dlProgress.hidden = true;
          dlProgress.style.display = 'none';
        }
        const dlErr = preview.querySelector('[data-xhs-download-error]');
        if (dlErr && !noteOpen) dlErr.textContent = '';
        xhsActs.querySelectorAll('[data-xhs-act]').forEach((btn) => {
          btn.onclick = async (e) => {
            e.stopPropagation();
            const act = btn.dataset.xhsAct;
            const boundTid = String(t.tid || '');
            if (act === 'copy') {
              btn.textContent='取正文中…'; const text = [t.title, await fetchXhsBodyText(t), t.url].filter(Boolean).join('\n\n');
              try { await navigator.clipboard.writeText(text); btn.textContent='✓ 已复制'; } catch { btn.textContent='复制失败'; }
              setTimeout(()=>{btn.textContent='复制文案';},3000);
            } else if (act === 'cover') {
              const u = t.coverUrl || (Array.isArray(t.imageUrls)&&t.imageUrls[0]) || '';
              if (u) window.open(u,'_blank','noopener'); else btn.textContent='无封面';
            } else if (act === 'exportmd') {
              btn.textContent='取正文中…'; const md = '# '+(t.title||'')+'\n\n'+(await fetchXhsBodyText(t))+'\n\n- 作者: '+(t.authorName||t.author||'')+'\n- 链接: '+(t.url||'')+'\n';
              const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([md],{type:'text/markdown'})); a.download=(t.title||'xiaohongshu').slice(0,40)+'.md'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),4000); btn.textContent='✓ 已导出'; setTimeout(()=>{btn.textContent='导出 MD';},3000);
            } else if (act === 'block') {
              const name = String(t.authorName||t.author||'').trim();
              if (name) { xhsBlockedAuthors.add(name); persistXhsState(); hideBlockedXhsCards(); btn.textContent='✓ 已屏蔽'; lookonXhsToast?.('已屏蔽作者 '+name); }
            } else if (act === 'download') {
              if (!xhsNoteOpened()) return;
              const errorEl = preview.querySelector('[data-xhs-download-error]');
              if (errorEl) errorEl.textContent = '';
              btn.disabled = true;
              btn.textContent = '解析中…';
              setXhsDlProgress(8);
              let stopWatch = null;
              try {
                stopWatch = watchXhsDownloadProgress(boundTid, (p) => {
                  if (String(threads()[focusIdx]?.tid || '') !== boundTid) return;
                  if (p.phase === 'fetch') {
                    btn.textContent = '下载中…';
                    setXhsDlProgress(Math.max(12, p.pct || 20));
                  } else if (p.phase === 'save') {
                    btn.textContent = `下载中 ${p.pct || 0}%`;
                    setXhsDlProgress(Math.max(30, p.pct || 30));
                  } else if (p.phase === 'done') {
                    btn.textContent = '✓ 已下载';
                    setXhsDlProgress(100, { done: true });
                  } else if (p.phase === 'error') {
                    setXhsDlProgress(100, { err: true });
                  }
                });
                await lookonXhsDownloadNote(t);
                // Only paint success if preview still shows the same note.
                if (String(threads()[focusIdx]?.tid || '') === boundTid) {
                  btn.textContent = '✓ 已下载';
                  setXhsDlProgress(100, { done: true });
                }
              } catch (error) {
                if (String(threads()[focusIdx]?.tid || '') === boundTid) {
                  btn.textContent = '下载失败，点击重试';
                  if (errorEl) errorEl.textContent = String(error?.message || error);
                  setXhsDlProgress(100, { err: true });
                }
              } finally {
                stopWatch?.();
                btn.disabled = false;
                setTimeout(() => {
                  if (String(threads()[focusIdx]?.tid || '') !== boundTid) return;
                  btn.textContent = xhsDownloadedTids.has(boundTid)
                    ? '✓ 已下载'
                    : XHS_DOWNLOAD_LABEL;
                  if (xhsDownloadedTids.has(boundTid)) setXhsDlProgress(100, { done: true });
                  else setXhsDlProgress(null);
                }, 4000);
              }
            } else if (act === 'collect') {
              btn.textContent = '打包中…';
              const body = getXhsBodyText(t);
              const hots = (t.hotComments || []).map((c,i)=>`${i+1}. ${c.author||''}：${c.text||c}（赞 ${c.likes||0}）`).join('\n');
              const md = '# '+(t.title||'')+'\n\n'+body+'\n\n## 热评\n\n'+(hots||'（无）')+'\n\n- 作者: '+(t.authorName||t.author||'')+'\n- 链接: '+(t.url||'')+'\n';
              const urls = [...new Set([...(t.imageUrls||[]), t.coverUrl, t.videoUrl].filter(Boolean))];
              const res = await chrome.runtime.sendMessage({ type:'forum-vdir:xhs-download', tid:t.tid, urls, filename:(t.title||'xiaohongshu').slice(0,40)+'.zip', textFiles:[{name:'note.md',text:md}] }).catch(e=>({ok:false,error:String(e?.message||e)}));
              btn.textContent = res?.ok ? '✓ 已打包' : '打包失败';
              if (!res?.ok) lookonXhsToast('打包失败：'+(res?.error||'unknown'));
              setTimeout(()=>{btn.textContent=XHS_COLLECT_LABEL;},4000);
            } else {
              chrome.runtime
                .sendMessage({ type: 'forum-vdir:xhs-act', act, tid: t.tid, title: t.title, url: t.url })
                .catch(() => {});
              if (String(threads()[focusIdx]?.tid || '') === boundTid) {
                btn.textContent = '✓ 已收藏';
                setTimeout(() => {
                  if (String(threads()[focusIdx]?.tid || '') === boundTid) {
                    btn.textContent = XHS_COLLECT_LABEL;
                  }
                }, 4000);
              }
            }
          };
        });
        const closeBtn = preview.querySelector('[data-xhs-close]');
        if (closeBtn) {
          closeBtn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            hidePreview(true);
            try {
              window.__lookonXhsPinnedTid = '';
            } catch {
              /* ignore */
            }
            paint();
            scheduleIdleDim();
          };
        }
      }
      const coverWrap = preview.querySelector('[data-cover-wrap]');
      const coverEl = preview.querySelector('[data-cover]');
      const galCount = preview.querySelector('[data-gal-count]');
      const coverStack = preview.querySelector('[data-cover-stack]');
      if (coverWrap && coverEl) {
        const pics = isXhsSite() ? lookonXhsImageUrls(t) : [];
        if (isXhsSite() && (pics.length || t.coverUrl)) {
          coverWrap.hidden = false;
          preview.dataset.tid = String(t.tid || '');
          coverEl.src = pics[0] || t.coverUrl || '';
          coverEl.hidden = !coverEl.src;
          const multi = pics.length > 1;
          const stackOpen = multi && xhsNoteOpened();
          if (galCount) {
            galCount.hidden = !multi;
            galCount.textContent = multi ? `${pics.length}图` : '';
          }
          if (coverStack) {
            if (stackOpen) {
              const rest = pics.slice(1);
              const existing = [...coverStack.querySelectorAll('img')];
              const same =
                existing.length === rest.length &&
                existing.every((img, i) => img.getAttribute('data-src') === rest[i]);
              if (!same) {
                coverStack.replaceChildren();
                for (let i = 0; i < rest.length; i++) {
                  const img = document.createElement('img');
                  img.loading = 'lazy';
                  img.referrerPolicy = 'no-referrer';
                  img.alt = `图 ${i + 2}/${pics.length}`;
                  img.dataset.src = rest[i];
                  img.src = rest[i];
                  coverStack.appendChild(img);
                }
              }
              coverStack.hidden = false;
              preview.classList.add('is-xhs-stack');
            } else {
              coverStack.hidden = true;
              coverStack.replaceChildren();
              preview.classList.remove('is-xhs-stack');
            }
          }
        } else if (t.coverUrl && !isXhsSite()) {
          // Non-XHS: keep legacy bare img if present outside wrap — hide wrap.
          coverWrap.hidden = true;
          coverEl.hidden = true;
          if (galCount) galCount.hidden = true;
          if (coverStack) {
            coverStack.hidden = true;
            coverStack.replaceChildren();
          }
          preview.classList.remove('is-xhs-stack');
        } else {
          coverWrap.hidden = true;
          coverEl.src = '';
          coverEl.hidden = true;
          if (galCount) galCount.hidden = true;
          if (coverStack) {
            coverStack.hidden = true;
            coverStack.replaceChildren();
          }
          preview.classList.remove('is-xhs-stack');
          const coverMetrics = preview.querySelector('[data-cover-metrics]');
          if (coverMetrics) coverMetrics.hidden = true;
        }
      }
      if (authorEl) authorEl.textContent = t.author || t.authorName || '';
      // 4d4y comment previews drop the post time; list cards keep last-update time.
      if (timeEl) {
        if (postMode && !isV2exSite()) timeEl.textContent = '';
        else timeEl.textContent = formatShortTime(t.timeCreate || t.timeUpdate || '');
      }
      if (lastEl) {
        const lastAuthor = String(t.lastPostAuthor || '').trim();
        const author = String(t.author || t.authorName || '').trim();
        lastEl.textContent = postMode
          ? `第 ${page} 页`
          : lastAuthor !== author ? lastAuthor : '';
        lastEl.parentElement.hidden = !lastEl.textContent;
        if (!postMode && isV2exSite() && lastEl.textContent && /^[\w-]+$/.test(lastAuthor)) {
          const link = document.createElement('a');
          link.href = new URL(`/member/${lastAuthor}`, location.origin).href;
          link.target = '_blank';
          link.rel = 'noopener';
          link.textContent = lastAuthor;
          lastEl.replaceChildren(link);
        }
      }
      // XHS: merge live state + engage-bar + sidepanel-hydrated stash before painting.
      // Sidepanel may already have 评/藏 while the float card is still empty.
      if (isXhsSite()) {
        try {
          globalThis.LookonForumVdirParse?.xhsApplyLiveMetrics?.(t, document, t.tid);
        } catch {
          /* ignore */
        }
        try {
          api.applyXhsMetricsCache?.([t]);
        } catch {
          /* ignore */
        }
      }
      fillPreviewUserMetrics(t, postMode);
      if (isXhsSite()) {
        enrichXhsPreviewMetrics(t, postMode);
      }
      if (isV2exSite() && (t.author || t.authorName)) {
        enrichV2exAuthor(t).then((changed) => {
          if (!changed) return;
          const still = threads()[focusIdx];
          if (still && String(still.tid) === String(t.tid)) fillPreviewUserMetrics(still, postMode);
        }).catch(() => {});
      }

      const showBody = wantLevel >= 2;
      const showNav = wantLevel >= 3;
      if (bodyEl) {
        bodyEl.hidden = !showBody;
        if (showBody) bodyEl.textContent = previewBodyText(t, postMode, wantLevel);
      }
      fillPreviewVideos(t, showBody);
      if (rateEl) {
        const rate = String(t.rateSummary || '').trim();
        if (showBody && rate) {
          rateEl.hidden = false;
          rateEl.replaceChildren();
          if (rate) {
            const main = document.createElement('span');
            main.textContent = `评分 · ${rate}`;
            rateEl.appendChild(main);
          }
        } else {
          rateEl.hidden = true;
          rateEl.replaceChildren();
        }
      }
      if (hotsEl) {
        // XHS: comments only after the note page is open. Other sites: list hots as before,
        // but on floor cards only 第一楼 keeps 热门回复 — later floors show just the reply.
        const showHots = isXhsSite()
          ? noteOpen &&
            showBody &&
            Array.isArray(t.hotComments) &&
            t.hotComments.length
          : showBody &&
            (!postMode ||
              (isFirstFloorPost(t) &&
                Array.isArray(t.hotComments) &&
                t.hotComments.length));
        hotsEl.hidden = !showHots;
        if (showHots) {
          const hLabel = hotsEl.querySelector('.h');
          if (hLabel) hLabel.textContent = isXhsSite() ? '评论 / 热评' : '热门回复';
          fillHotList(t, postMode);
        } else if (hotListEl) hotListEl.replaceChildren();
      }
      // XHS list skim: keep body collapsed until the note is opened.
      if (isXhsSite() && bodyEl && !noteOpen) {
        bodyEl.hidden = true;
        bodyEl.textContent = '';
      }
      if (expandBtn) {
        // V2EX keeps the body preview visible by default. The button remains
        // available so the user can pin the card and inspect hot replies.
        expandBtn.hidden = postMode && !isV2exSite();
        expandBtn.textContent = showNav ? '收起预览' : '预览';
        expandBtn.setAttribute('aria-expanded', String(showNav));
        expandBtn.onclick = (event) => {
          event.stopPropagation();
          pinned = !showNav;
          showPreview(idx, tier, leftPx, pinned ? 3 : 2);
        };
      }
      if (ignoreBtn) {
        const nativeIgnore = !postMode && api.getNativeIgnoreButton?.(t);
        ignoreBtn.hidden = postMode || (!nativeIgnore && !api.onToggleIgnore);
        ignoreBtn.textContent = nativeIgnore ? '隐藏帖子' : state.ignored ? '取消本地忽略' : '本地忽略';
        ignoreBtn.onclick = (event) => {
          event.stopPropagation();
          if (nativeIgnore) {
            const control = api.getNativeIgnoreButton?.(t);
            if (control) {
              control.click();
              hidePreview(true);
            }
            return;
          }
          api.onToggleIgnore?.(t);
          showPreview(idx, tier, leftPx, wantLevel);
        };
      }
      if (navEl) {
        navEl.hidden = !showNav;
        if (showNav && navCntEl) {
          navCntEl.textContent = `${Math.max(1, local + 1)}/${Math.max(1, idxs.length)}`;
        }
      }
      if (navPrevBtn) navPrevBtn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); movePinnedFocus(-1); };
      if (navNextBtn) navNextBtn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); movePinnedFocus(1); };
      if (navOpenBtn) {
        navOpenBtn.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          actOnFocus(0);
        };
      }

      preview.classList.add('is-on');
      preview.classList.remove('is-page-jump');
      preview.classList.toggle('is-post', postMode);
      preview.classList.toggle('is-pinned', pinned || wantLevel >= 3);
      preview.classList.toggle('is-tier-bg', !postMode && tier === 1);
      preview.classList.toggle('is-tier-cancel', !postMode && tier === 2);
      updateGesture(tier, leftPx);
      const gestureBox = preview.querySelector('.gesture');
      if (gestureBox) gestureBox.hidden = wantLevel >= 3;
      const b0 = preview.querySelector('.gesture-segs button[data-tier="0"]');
      const b1 = preview.querySelector('.gesture-segs button[data-tier="1"]');
      const b2 = preview.querySelector('.gesture-segs button[data-tier="2"]');
      if (postMode) {
        if (b0) b0.textContent = '跳转';
        if (isV2exSite()) {
          if (b1) b1.textContent = '关注';
          if (b2) {
            b2.textContent = 'Block';
            b2.title = 'Block';
            b2.setAttribute('aria-label', 'Block');
          }
        } else {
          if (b1) b1.textContent = '回复';
          if (b2) {
            b2.textContent = '搜索帖子';
            b2.title = '搜索该用户发过的帖';
            b2.setAttribute('aria-label', '搜索帖子');
          }
        }
        if (!scrubbing) setGestureTip(idleGestureTip(pinned));
      } else {
        if (b0) b0.textContent = '跳转';
        if (b1) b1.textContent = '后台打开';
        if (b2) {
          b2.textContent = '×';
          b2.title = '取消';
          b2.setAttribute('aria-label', '取消');
        }
        if (!scrubbing) setGestureTip(idleGestureTip(pinned));
      }
      try {
        canvas.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
      placePreview();
      requestAnimationFrame(() => placePreview());
    }

    function hidePreview(force) {
      if (pinned && !force) return;
      pinned = false;
      previewLevel = 0;
      preview.classList.remove('is-on', 'is-tier-bg', 'is-tier-cancel', 'is-page-jump', 'is-post', 'is-pinned');
      previewBridge.classList.remove('is-on');
      if (bodyEl) bodyEl.hidden = true;
      if (videosEl) {
        videosEl.hidden = true;
        videosEl.replaceChildren();
      }
      if (rateEl) {
        rateEl.hidden = true;
        rateEl.replaceChildren();
      }
      if (hotsEl) hotsEl.hidden = true;
      if (navEl) navEl.hidden = true;
      if (expandBtn) expandBtn.hidden = true;
      if (userMetricsEl) {
        userMetricsEl.hidden = true;
        userMetricsEl.replaceChildren();
      }
      const gestureBox = preview.querySelector('.gesture');
      if (gestureBox) gestureBox.hidden = false;
    }

    function scheduleIdleDim() {
      clearTimeout(idleTimer);
      const ms = C.normalizeThresholds(opts().thresholds).idleFadeMs;
      idleTimer = setTimeout(() => {
        if (!scrubbing && !pinned && focusIdx < 0 && !gateFocus && !pageFocus && !overPreview) {
          marksHot = false;
          hideRail();
        }
      }, ms);
    }

    function schedulePaintPreview(tier, leftPx) {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        paint();
        if (gateFocus || pageFocus || focusIdx >= 0 || overPreview || pinned) {
          showPreview(focusIdx, tier, leftPx, pinned ? 3 : Math.max(2, previewLevel || 2));
        } else hidePreview();
      });
    }

    function cancelHidePreview() {
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = 0;
      }
    }

    function scheduleHidePreview() {
      cancelHidePreview();
      // Longer grace so the pointer can cross the gap into the preview card
      hideTimer = setTimeout(() => {
        hideTimer = 0;
        if (scrubbing || overPreview || pinned) return;
        focusIdx = -1;
        gateFocus = null;
        pageFocus = 0;
        hidePreview(true);
        paint();
        scheduleIdleDim();
      }, 420);
    }

    /**
     * Near next gate / scrubbing unloaded pages → prefetch upcoming pages.
     */
    function maybePrefetchMore() {
      if (!api.onLoadMore || prefetchBusy) return;
      const meta = pageMeta();
      if (meta.loadedThrough >= meta.lastPage) return;
      const wantingNext =
        gateFocus === 'next' ||
        (pageFocus && pageFocus > meta.loadedThrough) ||
        viewPage >= meta.loadedThrough;
      if (!wantingNext) return;
      prefetchBusy = true;
      Promise.resolve(api.onLoadMore({ pages: 3 }))
        .catch(() => {})
        .finally(() => {
          prefetchBusy = false;
        });
    }

    /** Reveal frost dock on pointer contact. */
    function updateMarksHot() {
      showRail();
      if (marksHot) return false;
      marksHot = true;
      setRailWidth();
      return true;
    }

    function onHoverMove(e) {
      if (scrubbing) return;
      cancelHidePreview();
      fingerY = e.clientY;
      updateMarksHot();
      applyHit(hitAtClient(e.clientX, e.clientY));
      schedulePaintPreview(0, 0);
      maybePrefetchMore();
    }

    function onHoverLeave() {
      if (scrubbing) return;
      scrubFingerY = -1;
      canvas.style.cursor = 'default';
      scheduleHidePreview();
      scheduleIdleDim();
    }

    function onEdgeReveal() {
      showRail();
      marksHot = true;
      setRailWidth();
      scheduleIdleDim();
    }

    function onWindowEdgeMove(e) {
      if (scrubbing || overPreview) return;
      if (e.clientX < window.innerWidth - EDGE_REVEAL_PX) return;
      onEdgeReveal();
    }

    function actOnFocus(tier) {
      if (gateFocus) {
        const page = gateFocus === 'prev' ? viewPage - 1 : viewPage + 1;
        goToPage(page).catch(() => {});
        return;
      }
      if (pageFocus) {
        goToPage(pageFocus).catch(() => {});
        return;
      }
      const list = threads();
      const t = list[focusIdx];
      if (!t) return;
      viewPage = pageOf(t);
      const postMode = isPostMode() || t.kind === 'post' || (opts().siteId !== 'v2ex' && t.floor != null);
      if (postMode) {
        if (tier === 0) api.onJump(t, focusIdx);
        else if (tier === 1) {
          if (isV2exSite() && api.onFollow) api.onFollow(t);
          else if (api.onReply) api.onReply(t);
        } else if (tier === 2) {
          if (isV2exSite() && api.onBlock) api.onBlock(t);
          else if (api.onAuthorSearch) api.onAuthorSearch(t);
          else if (api.onProfile) api.onProfile(t);
        }
      } else {
        if (tier === 0) api.onJump(t, focusIdx);
        else if (tier === 1) api.onBackground(t);
      }
      overPreview = false;
      focusIdx = -1;
      gateFocus = null;
      pageFocus = 0;
      hidePreview(true);
      paint();
      scheduleIdleDim();
    }

    gestureSegs.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const tier = Number(btn.getAttribute('data-tier'));
        // List mode: tier 2 = cancel. Thread mode: tier 2 = 搜索帖子 (Discuz) / Block (V2EX)
        if (tier === 2 && !isPostMode()) {
          overPreview = false;
          focusIdx = -1;
          gateFocus = null;
          pageFocus = 0;
          hidePreview(true);
          paint();
          scheduleIdleDim();
          return;
        }
        actOnFocus(tier);
      });
    });

    if (jumpModesEl) {
      jumpModesEl.querySelectorAll('button[data-jump-mode]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const mode = btn.getAttribute('data-jump-mode') === 'floor' ? 'floor' : 'page';
          if (!isPostMode() && mode === 'floor') return;
          jumpMode = mode;
          syncJumpPanel(pageFocus || viewPage);
          try {
            jumpInput && jumpInput.focus({ preventScroll: true });
          } catch {
            /* ignore */
          }
        });
      });
    }
    if (jumpGoBtn) {
      jumpGoBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        commitJumpInput();
      });
    }
    if (jumpInput) {
      jumpInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          commitJumpInput();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          overPreview = false;
          pageFocus = 0;
          hidePreview(true);
          paint();
        }
      });
      jumpInput.addEventListener('pointerdown', (e) => e.stopPropagation());
    }
    const profileHit = (e) => {
      const el = e.target && e.target.closest
        ? e.target.closest('.av.is-link, .av-fallback.is-link, .av-author.is-link')
        : null;
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      openPreviewProfile();
    };
    preview.addEventListener('click', profileHit);
    preview.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const el = e.target && e.target.closest
        ? e.target.closest('.av.is-link, .av-fallback.is-link, .av-author.is-link')
        : null;
      if (!el) return;
      e.preventDefault();
      openPreviewProfile();
    });

    if (jumpChrome) {
      jumpChrome.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-chrome]') : null;
        if (!btn || btn.disabled) return;
        e.preventDefault();
        e.stopPropagation();
        const act = btn.getAttribute('data-chrome');
        if (act === 'back') {
          try {
            history.back();
          } catch {
            /* ignore */
          }
          setTimeout(syncChromeButtons, 80);
        } else if (act === 'forward') {
          try {
            history.forward();
          } catch {
            /* ignore */
          }
          setTimeout(syncChromeButtons, 80);
        } else if (act === 'reload') {
          try {
            location.reload();
          } catch {
            /* ignore */
          }
        } else if (act === 'close') {
          try {
            chrome.runtime.sendMessage({ type: 'forum-vdir:close-tab' }, () => {
              try {
                window.close();
              } catch {
                /* ignore */
              }
            });
          } catch {
            try {
              window.close();
            } catch {
              /* ignore */
            }
          }
        }
      });
    }

    function armPreviewHover() {
      overPreview = true;
      cancelHidePreview();
      showRail();
      marksHot = true;
      setRailWidth();
    }

    preview.addEventListener('pointerenter', armPreviewHover);
    previewBridge.addEventListener('pointerenter', armPreviewHover);
    preview.addEventListener('pointerleave', (e) => {
      const to = e.relatedTarget;
      if (to && (preview.contains(to) || to === previewBridge || previewBridge.contains(to))) return;
      overPreview = false;
      if (!scrubbing) scheduleHidePreview();
    });
    previewBridge.addEventListener('pointerleave', (e) => {
      const to = e.relatedTarget;
      if (to && (to === preview || preview.contains(to))) return;
      overPreview = false;
      if (!scrubbing) scheduleHidePreview();
    });

    edgeHit.addEventListener('pointerenter', onEdgeReveal);
    edgeHit.addEventListener('pointerdown', onEdgeReveal);
    window.addEventListener('mousemove', onWindowEdgeMove, { passive: true });

    function onPointerDown(e) {
      if (e.button != null && e.button !== 0) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      fingerY = e.clientY;
      updateMarksHot();
      applyHit(hitAtClient(e.clientX, e.clientY));
      // Page gates / scrubber: tap to jump — no list freeze / scrub tiers
      if (gateFocus || pageFocus) {
        scrubbing = true;
        originX = e.clientX;
        leftPush = 0;
        showPreview(focusIdx, 0, 0);
        paint();
        return;
      }
      scrubbing = true;
      originX = e.clientX;
      leftPush = 0;
      const list = threads();
      const ghost = list[focusIdx] && list[focusIdx].element;
      api.freezeList(true, ghost || null);
      showPreview(focusIdx, 0, 0);
      paint();
    }

    function onPointerMove(e) {
      fingerY = e.clientY;
      if (!scrubbing) {
        updateMarksHot();
        applyHit(hitAtClient(e.clientX, e.clientY));
        schedulePaintPreview(0, 0);
        maybePrefetchMore();
        return;
      }
      // Scrubber vertical drag: retarget page under finger (only while edge-armed)
      if (pageFocus) {
        const hit = hitAtClient(e.clientX, e.clientY);
        if (hit.kind === 'page') {
          pageFocus = hit.page;
          schedulePaintPreview(0, 0);
        }
        return;
      }
      if (gateFocus) {
        leftPush = Math.max(0, originX - e.clientX);
        schedulePaintPreview(0, leftPush);
        return;
      }
      applyHit(hitAtClient(e.clientX, e.clientY));
      leftPush = Math.max(0, originX - e.clientX);
      const tier = C.releaseTier(leftPush, opts().thresholds);
      schedulePaintPreview(tier, leftPush);
      maybePrefetchMore();
    }

    function onPointerUp(e) {
      if (!scrubbing) return;
      scrubbing = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      const wasGate = gateFocus;
      const wasPage = pageFocus;
      const gatePage = wasGate === 'prev' ? viewPage - 1 : wasGate === 'next' ? viewPage + 1 : 0;
      const list = threads();
      const idx = focusIdx;
      const t = list[idx];
      const tier = C.releaseTier(leftPush, opts().thresholds);
      api.freezeList(false, null);

      if (wasGate || wasPage) {
        if (tier !== 2) {
          goToPage(wasGate ? gatePage : wasPage).catch(() => {});
        } else {
          gateFocus = null;
          pageFocus = 0;
          paint();
          scheduleIdleDim();
        }
        return;
      }

      // Keep hover preview if pointer still over rail / pinned
      const over = canvas.matches(':hover') || overPreview || pinned;
      if (!over) {
        focusIdx = -1;
        gateFocus = null;
        pageFocus = 0;
        hidePreview(true);
      } else {
        applyHit(hitAtClient(e.clientX, e.clientY));
        showPreview(focusIdx, 0, 0, pinned ? 3 : Math.max(2, previewLevel || 2));
      }
      paint();
      scheduleIdleDim();
      if (!t) return;
      viewPage = pageOf(t);
      const postMode = isPostMode() || t.kind === 'post' || t.floor != null;
      if (postMode) {
        if (tier === 0) api.onJump(t, idx);
        else if (tier === 1) {
          if (isV2exSite() && api.onFollow) api.onFollow(t);
          else if (api.onReply) api.onReply(t);
        } else if (tier === 2) {
          if (isV2exSite() && api.onBlock) api.onBlock(t);
          else if (api.onAuthorSearch) api.onAuthorSearch(t);
          else if (api.onProfile) api.onProfile(t);
        }
      } else {
        if (tier === 0) api.onJump(t, idx);
        else if (tier === 1) api.onBackground(t);
      }
    }

    function onAuxClick(e) {
      if (e.button !== 1) return;
      e.preventDefault();
      const hit = hitAtClient(e.clientX, e.clientY);
      if (hit.kind === 'gate' || hit.kind === 'page') {
        goToPage(hit.page).catch(() => {});
        return;
      }
      if (hit.kind !== 'thread') return;
      const t = threads()[hit.index];
      if (!t) return;
      if (isPostMode() || t.kind === 'post') {
        if (api.onReply) api.onReply(t);
      } else {
        api.onBackground(t);
      }
    }

    function onMouseDownMiddle(e) {
      if (e.button === 1) e.preventDefault();
    }

    function onWheel(e) {
      const hit = hitAtClient(e.clientX, e.clientY);
      // Page ruler / gates: wheel steps one page (including through gap scrub pages)
      if (hit.kind === 'gate' || hit.kind === 'page') {
        e.preventDefault();
        fingerY = e.clientY;
        applyHit(hit);
        const base =
          hit.kind === 'page'
            ? hit.page
            : hit.dir === 'prev'
              ? viewPage - 1
              : viewPage + 1;
        const delta = e.deltaY > 0 ? 1 : e.deltaY < 0 ? -1 : 0;
        if (delta) goToPage(base + delta, { fromWheel: true }).catch(() => {});
      }
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerenter', onHoverMove);
    canvas.addEventListener('pointerleave', onHoverLeave);
    canvas.addEventListener('auxclick', onAuxClick);
    canvas.addEventListener('mousedown', onMouseDownMiddle);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    const APPEARANCE_KEY = 'lookon_appearance';
    function applyRailAppearance(raw) {
      const host = api.shadow && api.shadow.host;
      if (!host) return;
      const dark = String(raw || '') === 'dark';
      host.classList.toggle('is-dark', dark);
      // CSS updates instantly; canvas must be redrawn explicitly.
      paint();
      if (dark) {
        keyHelp.style.background = '#18181b';
        keyHelp.style.color = '#e4e4e7';
        keyHelp.style.borderColor = '#27272a';
      } else {
        keyHelp.style.background = '#fff';
        keyHelp.style.color = '#243244';
        keyHelp.style.borderColor = '#dbe3e8';
      }
    }
    function syncRailAppearance(raw) {
      if (raw !== undefined) {
        applyRailAppearance(raw);
        return;
      }
      try {
        chrome.storage.local.get(APPEARANCE_KEY, (data) => {
          applyRailAppearance(data && data[APPEARANCE_KEY]);
        });
      } catch {
        applyRailAppearance('light');
      }
    }
    function onAppearanceChanged(changes, area) {
      if (area !== 'local' || !changes[APPEARANCE_KEY]) return;
      applyRailAppearance(changes[APPEARANCE_KEY].newValue);
    }
    try {
      chrome.storage.onChanged.addListener(onAppearanceChanged);
    } catch {
      /* ignore */
    }
    syncRailAppearance();

    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
    ro.observe(wrap);
    const onWinResize = () => resize();
    window.addEventListener('resize', onWinResize);
    resize();
    // Second pass after host/layout settles (Discuz late CSS can collapse first paint)
    requestAnimationFrame(() => resize());
    setTimeout(() => resize(), 120);
    scheduleIdleDim();

    return {
      wrap,
      paint,
      resize,
      scheduleIdleDim,
      refreshFocusPreview,
      /** Close / unpin floating card without clearing rail ticks. */
      unpinPreview() {
        pinned = false;
        previewLevel = 2;
        focusIdx = -1;
        gateFocus = null;
        pageFocus = 0;
        hidePreview(true);
        paint();
        scheduleIdleDim();
      },
      showThread(t, opts = {}) {
        const list = threads() || [];
        let idx = list.findIndex((x) => String(x?.tid) === String(t?.tid));
        // Note just opened: list may still be feed rows — prefer OP / matching URL.
        if (idx < 0 && t?.tid) {
          idx = list.findIndex(
            (x) =>
              String(x?.tid) === String(t.tid) ||
              (x?.url && t.url && String(x.url).includes(String(t.tid))),
          );
        }
        if (idx < 0 && isXhsSite() && (isPostMode() || opts.pin)) {
          idx = list.findIndex((x) => x.isOp || x.floor === 1);
          if (idx < 0) idx = 0;
        }
        if (idx < 0 || !list[idx]) return;
        focusIdx = idx;
        const doPin = opts.pin !== false;
        if (doPin) {
          pinned = true;
          previewLevel = 3;
          cancelHidePreview();
          showRail();
          flashPinTip();
        }
        showPreview(idx, 0, 0, doPin ? 3 : Math.max(2, previewLevel || 2));
        paint();
      },
      goToPage,
      jumpToFloorNumber,
      setDimFilter(active) {
        wrap.classList.toggle('is-dim', !!active);
      },
      destroy() {
        clearTimeout(idleTimer);
        clearTimeout(helpTimer);
        clearTimeout(pinTipTimer);
        window.removeEventListener('keydown', onHelpKeyDown, true);
        window.removeEventListener('keyup', onHelpKeyUp, true);
        window.removeEventListener('pointerdown', onHelpPointer, true);
        try {
          chrome.storage.onChanged.removeListener(onAppearanceChanged);
        } catch {
          /* ignore */
        }
        cancelHidePreview();
        if (flashRaf) cancelAnimationFrame(flashRaf);
        pageFlashUntil = 0;
        window.removeEventListener('resize', onWinResize);
        window.removeEventListener('mousemove', onWindowEdgeMove);
        ro.disconnect();
        wrap.remove();
        keyHelp.remove();
        keyStyle.remove();
        edgeHit.remove();
        previewBridge.remove();
        preview.remove();
      },
    };
  }

  function ensureHost() {
    let host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      host.className = 'lookon-forum-vdir-host';
      document.documentElement.appendChild(host);
    }
    // Belt-and-suspenders: page CSS must not collapse the host
    host.style.cssText = [
      'all:unset',
      'display:block',
      'position:fixed',
      'inset:0',
      'width:100vw',
      'height:100vh',
      'pointer-events:none',
      'z-index:2147483000',
      'overflow:visible',
      'margin:0',
      'padding:0',
      'border:0',
      'background:transparent',
    ].join(';');
    return host;
  }

  root.LookonForumVdirRail = {
    HOST_ID,
    STYLE,
    tagLabel,
    tagIcon,
    tagIconHtml,
    createRail,
    ensureHost,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
