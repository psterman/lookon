/**
 * Banner: 11 local client / directory import sources for Lookon.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const providers = join(root, 'icons/providers');
const logoSvg = readFileSync(join(root, 'icons/logo.svg'), 'utf8');

const items = [
  { label: 'Codex', file: 'Codex.png', hint: '~/.codex' },
  { label: 'Claude Code', file: 'Claude.png', hint: '~/.claude' },
  { label: 'Qwen Code', file: 'Qwen.png', hint: '~/.qwen' },
  { label: 'WorkBuddy', file: 'workbuddy.png', hint: '~/.workbuddy' },
  { label: 'MiniMax', file: 'MiniMax.png', hint: '~/.minimax' },
  { label: 'DeepSeek Harness', file: 'Dsh.png', hint: '~/.dsh' },
  { label: 'Cursor', file: 'Cursor.png', hint: 'state.vscdb' },
  { label: 'CodeBuddy', file: 'CodeBuddy.png', hint: '~/.codebuddy' },
  { label: 'Marvis', file: 'Marvis.png', hint: 'data.db' },
  { label: 'OpenCode', file: 'opencode.png', hint: 'opencode.db' },
  { label: 'Orca', file: 'orca.png', hint: 'journal.db' },
];

function dataUrl(file) {
  const buf = readFileSync(join(providers, file));
  return `data:image/png;base64,${buf.toString('base64')}`;
}

const cells = items
  .map(
    (it) => `
    <div class="cell">
      <div class="ico"><img src="${dataUrl(it.file)}" alt="${it.label}" /></div>
      <div class="name">${it.label}</div>
      <div class="hint">${it.hint}</div>
    </div>`,
  )
  .join('');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>过目 · 本机导入</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 480px;
    overflow: hidden;
    background: #06140f;
    font-family: 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
    color: #edf2ed;
  }
  .banner {
    position: relative;
    width: 1200px;
    height: 480px;
    padding: 34px 44px 28px;
    background:
      radial-gradient(860px 400px at 90% 12%, rgba(74, 222, 128, 0.26), transparent 58%),
      radial-gradient(640px 340px at 6% 92%, rgba(20, 83, 45, 0.55), transparent 60%),
      linear-gradient(145deg, #071a12 0%, #0c2a1b 42%, #123d27 100%);
    overflow: hidden;
  }
  .wave {
    position: absolute;
    left: 0; right: 0; bottom: -2px;
    height: 80px;
    background: linear-gradient(180deg, transparent, rgba(16, 90, 52, 0.55));
    clip-path: polygon(0 48%, 12% 36%, 24% 52%, 38% 28%, 52% 46%, 66% 22%, 80% 40%, 100% 18%, 100% 100%, 0 100%);
    opacity: 0.85;
    pointer-events: none;
  }
  .top {
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 24px;
    margin-bottom: 26px;
    z-index: 1;
  }
  .brand { display: flex; align-items: center; gap: 14px; }
  .brand-mark {
    width: 48px; height: 48px; border-radius: 14px;
    background: rgba(255,255,255,0.08);
    border: 1px solid rgba(167,243,208,0.28);
    display: grid; place-items: center;
    box-shadow: 0 10px 30px rgba(0,0,0,0.25);
  }
  .brand-mark svg { width: 30px; height: 30px; }
  .title { font-size: 32px; font-weight: 720; letter-spacing: 0.02em; line-height: 1.15; }
  .sub { margin-top: 6px; font-size: 15px; color: rgba(220, 245, 228, 0.78); }
  .badge {
    padding: 10px 16px; border-radius: 999px;
    background: rgba(34, 197, 94, 0.16);
    border: 1px solid rgba(134, 239, 172, 0.35);
    color: #bbf7d0; font-size: 14px; font-weight: 620;
    letter-spacing: 0.04em; white-space: nowrap;
  }
  .grid {
    position: relative; z-index: 1;
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 12px 10px;
  }
  .cell {
    display: flex; flex-direction: column; align-items: center; gap: 6px;
    padding: 14px 8px 12px; border-radius: 18px;
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(167, 243, 208, 0.16);
    backdrop-filter: blur(10px);
    box-shadow: 0 8px 24px rgba(0,0,0,0.18);
    min-height: 118px;
  }
  .ico {
    width: 46px; height: 46px; border-radius: 12px; overflow: hidden;
    background: rgba(255,255,255,0.92);
    display: grid; place-items: center;
    box-shadow: 0 4px 14px rgba(0,0,0,0.2);
  }
  .ico img { width: 34px; height: 34px; object-fit: contain; }
  .name {
    font-size: 12.5px; font-weight: 650; text-align: center;
    line-height: 1.2; color: rgba(237, 242, 237, 0.94);
  }
  .hint {
    font-size: 10.5px; color: rgba(187, 247, 208, 0.55);
    text-align: center; line-height: 1.2;
    max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .foot {
    position: absolute; left: 44px; right: 44px; bottom: 16px;
    display: flex; justify-content: space-between; align-items: center;
    font-size: 12px; color: rgba(187, 247, 208, 0.62); z-index: 2;
  }
</style>
</head>
<body>
  <div class="banner" id="banner">
    <div class="top">
      <div class="brand">
        <div class="brand-mark">${logoSvg}</div>
        <div>
          <div class="title">本机客户端导入 · 11 个源</div>
          <div class="sub">授权一次目录 / 多选数据库 · 增量同步 · 只读不改原文件</div>
        </div>
      </div>
      <div class="badge">电脑版 / Agent</div>
    </div>
    <div class="grid">${cells}</div>
    <div class="wave"></div>
    <div class="foot">
      <span>Lookon · 本机保存，跨 AI 找回</span>
      <span>Codex · Claude Code · Cursor · OpenCode · Orca …</span>
    </div>
  </div>
</body>
</html>`;

const outDir = join(root, 'docs/readme');
mkdirSync(outDir, { recursive: true });
const outHtml = join(outDir, 'local-import-banner.html');
writeFileSync(outHtml, html, 'utf8');
console.log(outHtml);
