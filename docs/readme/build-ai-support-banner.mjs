/**
 * Build a self-contained HTML banner of the 17 syncable AI/Agents,
 * then print the output path for screenshot capture.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const providers = join(root, 'icons/providers');
const logoSvg = readFileSync(join(root, 'icons/logo.svg'), 'utf8');

// Coding / Agent tools first, then general chat AIs.
const items = [
  { label: 'Cursor', file: 'Cursor.png' },
  { label: 'Claude', file: 'Claude.png' },
  { label: 'OpenCode', file: 'opencode.png' },
  { label: 'Orca', file: 'orca.png' },
  { label: 'CodeBuddy', file: 'workbuddy.png' },
  { label: 'Qwen', file: 'Qwen.png' },
  { label: 'Marvis', file: 'Marvis.png' },
  { label: 'WorkBuddy', file: 'workbuddy.png' },
  { label: 'DeepSeek Harness', file: 'Dsh.png' },
  { label: 'MiniMax', file: 'MiniMax.png' },
  { label: 'ChatGPT', file: 'ChatGPT.png' },
  { label: 'Gemini', file: 'Gemini.png' },
  { label: 'Kimi', file: 'kimi.png' },
  { label: 'DeepSeek', file: 'DeepSeekHarness.png' },
  { label: '豆包', file: '豆包.png' },
  { label: '元宝', file: '元宝.png' },
  { label: 'Perplexity', file: 'Perplexity.png' },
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
    </div>`,
  )
  .join('');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>过目 · 17 AI 支持</title>
<style>
  @font-face {
    font-family: 'LookonUI';
    src: local('Segoe UI'), local('PingFang SC'), local('Microsoft YaHei');
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 520px;
    overflow: hidden;
    background: #06140f;
    font-family: 'LookonUI', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
    color: #edf2ed;
  }
  .banner {
    position: relative;
    width: 1200px;
    height: 520px;
    padding: 36px 44px 32px;
    background:
      radial-gradient(900px 420px at 88% 18%, rgba(74, 222, 128, 0.28), transparent 58%),
      radial-gradient(700px 380px at 8% 90%, rgba(20, 83, 45, 0.55), transparent 60%),
      linear-gradient(145deg, #071a12 0%, #0c2a1b 42%, #123d27 100%);
    overflow: hidden;
  }
  .banner::before {
    content: '';
    position: absolute;
    inset: auto -80px -120px auto;
    width: 520px;
    height: 520px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(97,200,142,.22), transparent 68%);
    pointer-events: none;
  }
  .wave {
    position: absolute;
    left: 0; right: 0; bottom: -2px;
    height: 90px;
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
    margin-bottom: 28px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .brand-mark {
    width: 48px;
    height: 48px;
    border-radius: 14px;
    background: rgba(255,255,255,0.08);
    border: 1px solid rgba(167,243,208,0.28);
    display: grid;
    place-items: center;
    box-shadow: 0 10px 30px rgba(0,0,0,0.25);
  }
  .brand-mark svg { width: 30px; height: 30px; }
  .brand-text .title {
    font-size: 34px;
    font-weight: 720;
    letter-spacing: 0.02em;
    line-height: 1.1;
  }
  .brand-text .sub {
    margin-top: 6px;
    font-size: 15px;
    color: rgba(220, 245, 228, 0.78);
    letter-spacing: 0.01em;
  }
  .badge {
    flex: 0 0 auto;
    padding: 10px 16px;
    border-radius: 999px;
    background: rgba(34, 197, 94, 0.16);
    border: 1px solid rgba(134, 239, 172, 0.35);
    color: #bbf7d0;
    font-size: 14px;
    font-weight: 620;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }
  .grid {
    position: relative;
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 14px 12px;
  }
  .cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 14px 8px 12px;
    border-radius: 18px;
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(167, 243, 208, 0.16);
    backdrop-filter: blur(10px);
    box-shadow: 0 8px 24px rgba(0,0,0,0.18);
    min-height: 112px;
  }
  .cell:nth-child(n+13) {
    /* last row of 5: center visually by spanning via empty slots handled below */
  }
  .ico {
    width: 46px;
    height: 46px;
    border-radius: 12px;
    overflow: hidden;
    background: rgba(255,255,255,0.92);
    display: grid;
    place-items: center;
    box-shadow: 0 4px 14px rgba(0,0,0,0.2);
  }
  .ico img {
    width: 34px;
    height: 34px;
    object-fit: contain;
  }
  .name {
    font-size: 12.5px;
    font-weight: 600;
    text-align: center;
    line-height: 1.25;
    color: rgba(237, 242, 237, 0.92);
    max-width: 100%;
    padding: 0 2px;
  }
  .foot {
    position: absolute;
    left: 44px;
    right: 44px;
    bottom: 18px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 12px;
    color: rgba(187, 247, 208, 0.62);
    letter-spacing: 0.02em;
    z-index: 2;
  }
</style>
</head>
<body>
  <div class="banner" id="banner">
    <div class="top">
      <div class="brand">
        <div class="brand-mark">${logoSvg}</div>
        <div class="brand-text">
          <div class="title">过目已支持 17 个 AI / Agent</div>
          <div class="sub">网页对话自动入库 · 本机 Agent 授权导入 · 跨平台搜索回看</div>
        </div>
      </div>
      <div class="badge">会话记忆同步</div>
    </div>
    <div class="grid">
      ${cells}
    </div>
    <div class="wave"></div>
    <div class="foot">
      <span>Lookon · 本机保存，跨 AI 找回</span>
      <span>Cursor · Claude · OpenCode · Orca · CodeBuddy …</span>
    </div>
  </div>
</body>
</html>`;

const outDir = join(root, 'docs/readme');
mkdirSync(outDir, { recursive: true });
const outHtml = join(outDir, 'ai-support-banner.html');
writeFileSync(outHtml, html, 'utf8');
console.log(outHtml);
