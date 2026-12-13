/** Build the Lookon / 过目 hero image with real local Agent icons. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const providers = join(root, 'icons/providers');
const logoSvg = readFileSync(join(root, 'icons/logo.svg'), 'utf8');
const agents = [
  ['Codex', 'Codex.png'], ['Claude Code', 'Claude.png'], ['Qwen Code', 'Qwen.png'],
  ['WorkBuddy', 'workbuddy.png'], ['MiniMax', 'MiniMax.png'], ['DeepSeek Harness', 'Dsh.png'],
  ['Cursor', 'Cursor.png'], ['CodeBuddy', 'CodeBuddy.png'], ['Marvis', 'Marvis.png'],
  ['OpenCode', 'opencode.png'], ['Orca', 'orca.png'],
];
const dataUrl = (file) => `data:image/png;base64,${readFileSync(join(providers, file)).toString('base64')}`;
const agentCells = agents.map(([label, file]) => `<div class="agent"><div class="agent-icon"><img src="${dataUrl(file)}" alt="${label}" /></div><strong>${label}</strong></div>`).join('');

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><title>过目 · 让灵感，值得被记住</title><style>
*{box-sizing:border-box}html,body{margin:0;width:1440px;height:900px;overflow:hidden}body{font-family:"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#f7faf8;background:#071321}.hero{position:relative;width:1440px;height:900px;padding:54px 66px 42px;overflow:hidden;background:radial-gradient(900px 620px at 87% 12%,rgba(76,152,236,.28),transparent 64%),radial-gradient(620px 560px at 18% 78%,rgba(16,60,127,.32),transparent 66%),linear-gradient(116deg,#0a1425 0%,#101f36 48%,#0d2947 100%)}.hero:after{content:"";position:absolute;width:720px;height:720px;right:-250px;bottom:-330px;border-radius:50%;background:radial-gradient(circle,rgba(91,190,255,.24),transparent 68%);pointer-events:none}.top{position:relative;z-index:2;display:flex;justify-content:space-between;align-items:flex-start}.brand{display:flex;gap:16px;align-items:center}.brand-mark{width:70px;height:70px;border-radius:20px;display:grid;place-items:center;background:linear-gradient(145deg,#37a0ff,#2561d7);box-shadow:0 14px 34px rgba(38,112,227,.35)}.brand-mark svg{width:44px;height:44px;filter:brightness(0) invert(1)}h1{margin:0;font-size:42px;letter-spacing:.02em;line-height:1.05}.brand p{margin:8px 0 0;color:#a9bdd9;font-size:17px;letter-spacing:.04em}.eyebrow{padding:10px 16px;border:1px solid rgba(124,189,255,.35);border-radius:999px;color:#a8d4ff;background:rgba(70,147,239,.12);font-size:14px}.content{position:relative;z-index:1;display:grid;grid-template-columns:1.04fr .96fr;gap:40px;margin-top:46px}.browser{position:relative;height:500px;border:1px solid rgba(151,204,255,.26);border-radius:18px;background:rgba(5,15,31,.58);overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.28)}.chrome{height:58px;display:flex;align-items:center;gap:14px;padding:0 20px;border-bottom:1px solid rgba(151,204,255,.17);background:rgba(35,56,83,.82)}.traffic{display:flex;gap:7px}.traffic i{width:12px;height:12px;border-radius:50%;background:#ff6b67}.traffic i:nth-child(2){background:#ffbd44}.traffic i:nth-child(3){background:#26c85b}.url{flex:1;height:29px;border-radius:7px;padding:5px 13px;color:#95a8c2;background:rgba(9,21,39,.7);font-size:13px}.page{padding:34px}.page-title{display:flex;gap:14px;align-items:center;color:#ecf5ff;font-size:17px;font-weight:700}.page-title .dot{width:42px;height:42px;display:grid;place-items:center;border-radius:12px;background:#347fe9;font-size:19px}.page-title small{color:#8fa7c4;font-weight:400;font-size:12px}.thread{margin-top:26px;display:grid;gap:14px}.bubble{border:1px solid rgba(164,206,255,.13);border-radius:11px;background:rgba(54,75,106,.38);padding:16px 18px;color:#aebed3;font-size:14px;line-height:1.7}.bubble.user{margin-left:100px;color:#e6f2ff;background:rgba(46,110,207,.3)}.bubble strong{display:block;margin-bottom:4px;color:#eff7ff;font-size:12px}.capture{position:absolute;right:28px;bottom:24px;width:248px;padding:16px;border:1px solid rgba(160,211,255,.28);border-radius:14px;background:rgba(25,52,87,.96);box-shadow:0 20px 40px rgba(0,0,0,.35)}.capture-head{display:flex;align-items:center;gap:9px;color:#f2f8ff;font-weight:700;font-size:14px}.capture-head span{width:28px;height:28px;display:grid;place-items:center;border-radius:8px;background:#3c8af3}.chips{display:flex;flex-wrap:wrap;gap:6px;margin:14px 0}.chip{padding:5px 8px;border-radius:6px;color:#aecdff;background:rgba(93,159,241,.14);font-size:11px}.capture button{width:100%;border:0;border-radius:8px;padding:10px;color:#fff;background:#347fe9;font:inherit;font-weight:700}.features{display:grid;gap:12px;align-content:start}.feature{display:grid;grid-template-columns:54px 1fr;gap:15px;align-items:center;min-height:80px;padding:13px 18px;border:1px solid rgba(160,211,255,.18);border-radius:14px;background:rgba(42,67,101,.5)}.feature:first-child,.feature:nth-child(2){background:rgba(46,107,194,.34)}.feature-icon{width:44px;height:44px;display:grid;place-items:center;border-radius:11px;color:#fff;background:#3d8cf1;font-size:22px}.feature h2{margin:0;font-size:16px}.feature p{margin:4px 0 0;color:#9db4cf;font-size:12px}.support{margin-top:20px;color:#9db4cf;font-size:13px}.agents{display:flex;gap:10px;margin-top:10px;flex-wrap:nowrap}.agent{width:66px;text-align:center;color:#b6c8db;font-size:9px}.agent-icon{width:40px;height:40px;margin:0 auto 6px;display:grid;place-items:center;border-radius:11px;background:rgba(244,248,252,.94);overflow:hidden}.agent-icon img{width:30px;height:30px;object-fit:contain}.agent strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}.foot{position:absolute;left:66px;right:66px;bottom:28px;display:flex;justify-content:space-between;color:#7694b7;font-size:12px;letter-spacing:.03em}
</style></head><body><main class="hero"><header class="top"><div class="brand"><div class="brand-mark">${logoSvg}</div><div><h1>过目</h1><p>让灵感，值得被记住</p></div></div><div class="eyebrow">AI 对话 · 本机 Agent · 一处回看</div></header><section class="content"><div class="browser"><div class="chrome"><div class="traffic"><i></i><i></i><i></i></div><div class="url">chat.deepseek.com</div></div><div class="page"><div class="page-title"><span class="dot">✦</span><span>过目 AI 目录<br><small>把有价值的回答留在身边</small></span></div><div class="thread"><div class="bubble user"><strong>你</strong>这段对话里有哪些值得之后继续用的结论？</div><div class="bubble"><strong>DeepSeek</strong>我先按主题整理关键结论，并标出可以回到原文的位置……</div><div class="bubble"><strong>DeepSeek</strong>相关内容已保存到会话记忆，之后可以跨平台搜索和追问。</div></div></div><div class="capture"><div class="capture-head"><span>✦</span>一键收藏</div><div class="chips"><span class="chip">产品灵感</span><span class="chip">工作资料</span><span class="chip">待回看</span></div><button>保存到过目</button></div></div><div><div class="features"><article class="feature"><div class="feature-icon">▤</div><div><h2>跨 AI 会话记忆</h2><p>网页对话自动入库，跨平台搜索、回看与继续追问</p></div></article><article class="feature"><div class="feature-icon">⌁</div><div><h2>一键收藏与整理</h2><p>把每次灵感收进本机，按主题、标签和时间快速找到</p></div></article><article class="feature"><div class="feature-icon">↗</div><div><h2>本机 Agent 导入</h2><p>授权目录即可增量同步，Codex、Claude Code 等只读不改原文件</p></div></article><article class="feature"><div class="feature-icon">◉</div><div><h2>隐私留在本机</h2><p>会话与收藏默认保存在浏览器本地，不依赖过目服务器</p></div></article></div><div class="support">支持的本机 Agent / 客户端</div><div class="agents">${agentCells}</div></div></section><footer class="foot"><span>Lookon · 过目</span><span>本机保存 · 跨 AI 找回 · 随时继续</span></footer></main></body></html>`;

// Apply Lookon's brand palette and keep the original mark's white eye intact.
const brandCss = `<style>
.hero{background:radial-gradient(900px 620px at 87% 12%,rgba(34,197,94,.22),transparent 64%),radial-gradient(620px 560px at 18% 78%,rgba(21,128,61,.24),transparent 66%),linear-gradient(116deg,#071a12,#0b2418 48%,#103a27)}
.hero:after{background:radial-gradient(circle,rgba(74,222,128,.18),transparent 68%)}
.brand-mark{background:none;box-shadow:none}.brand-mark svg{width:70px;height:70px;filter:none}
.brand p,.support,.feature p,.page-title small{color:#a8c8b4}.eyebrow{color:#bbf7d0;border-color:#397b54;background:rgba(34,197,94,.12)}
.browser{border-color:#315e44;background:rgba(4,18,11,.7)}.chrome{background:#1d3b2b;border-color:#315e44}.url{background:#10251a;color:#a8c8b4}
.page-title .dot,.feature-icon,.capture-head span,.capture button{background:#16a34a}.bubble{background:#1b3829;border-color:#315e44;color:#b9d4c1}.bubble.user{background:#174d2d;color:#eefcf2}.capture{background:#193b29;border-color:#3e7952}.chip{background:#285c3b;color:#c1e9cd}.feature,.feature:first-child,.feature:nth-child(2){background:rgba(31,70,46,.68);border-color:#315e44}.agent{color:#c0d9c7}.foot{color:#83b391}.agents{gap:8px}.agent{width:66px}.agent strong{white-space:normal;overflow:visible;line-height:1.2}
.feature-icon svg,.capture-head svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
</style>`;
const icon = (paths) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const icons = [
  icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16M12 9h5M12 13h5"/>'),
  icon('<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z"/>'),
  icon('<path d="M12 3v12m-4-4 4 4 4-4M4 17v3h16v-3"/>'),
  icon('<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>'),
];
let rendered = html.replace('</style></head>', `</style>${brandCss}</head>`);
['▤', '⌁', '↗', '◉'].forEach((symbol, index) => { rendered = rendered.replace(`>${symbol}</div>`, `>${icons[index]}</div>`); });
rendered = rendered.replace('<span class="dot">✦</span>', `<span class="dot">${logoSvg}</span>`)
  .replace('<span>✦</span>一键收藏', `<span>${icons[1]}</span>一键收藏`)
  .replace('</style></head>', '</style><style>.page-title .dot{background:transparent}.page-title .dot svg{width:42px;height:42px}</style></head>');
// Use the actual extension recording for the product view, rather than a mock chat.
const recording = readFileSync(join(root, 'docs/readme/manage-ai.gif')).toString('base64');
rendered = rendered.replace(/<div class="browser">[\s\S]*?<\/div><div><div class="features">/, `<div class="browser real-product"><div class="real-chrome"><span>● ● ●</span><div>过目 · 会话记忆</div></div><img src="data:image/gif;base64,${recording}" alt="过目侧边栏管理 AI 的真实界面" /></div><div><div class="features">`);
rendered = rendered.replace('</head>', `<style>
.hero{background:radial-gradient(ellipse at 80% 12%,#d8fbe8 0%,transparent 52%),linear-gradient(125deg,#f5fff9,#e9fff2 55%,#d7f9e4);color:#122a1b}
.hero:after{background:radial-gradient(circle,rgba(34,197,94,.15),transparent 68%)}
.brand p,.support{color:#527460}.eyebrow{color:#168143;border-color:#a7e7bd;background:#f1fff6}
.content{grid-template-columns:1.04fr .96fr}.browser.real-product{height:570px;background:#fff;border:1px solid #c5ead2;box-shadow:0 20px 60px rgba(29,120,65,.13);display:flex;flex-direction:column}
.real-chrome{height:46px;flex:none;display:flex;align-items:center;gap:16px;padding:0 18px;background:#edf8f1;border-bottom:1px solid #dbefe1;color:#69a37b;font-size:12px}.real-chrome div{flex:1;background:white;border:1px solid #e0f0e5;border-radius:6px;padding:6px 12px;color:#809b88}
.real-product img{display:block;width:100%;height:524px;object-fit:contain;object-position:top center;background:#fafbfa}
.feature,.feature:first-child,.feature:nth-child(2){background:rgba(255,255,255,.85);border-color:#d2efdc;box-shadow:0 8px 24px rgba(18,121,58,.05)}.feature h2{color:#173824}.feature p{color:#64816d}.feature-icon{background:#20b65b}.agent{color:#476750}.agent-icon{background:#fff;border:1px solid #daf1e1}.foot{color:#6d9c7b}
</style></head>`);
const outDir = join(root, 'docs/readme');
// Keep the 1440×900 layout and scale it uniformly to the README asset size.
rendered = rendered.replace('</head>', '<style>html,body{width:1280px;height:800px}.hero{transform:scale(0.8888888889);transform-origin:top left}</style></head>');
mkdirSync(outDir, { recursive: true });
const outHtml = join(outDir, 'local-import-banner.html');
writeFileSync(outHtml, rendered, 'utf8');
console.log(outHtml);
