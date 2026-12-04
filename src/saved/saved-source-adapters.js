/**
 * Local session source adapters — metadata + detect hints.
 * Scan/parse stay in saved-panel (File System Access + import modules);
 * new platforms only need a registry entry + import parser.
 */

export const SOURCE_ADAPTERS = {
  codex: {
    id: 'codex',
    label: 'Codex',
    defaultName: 'Codex Sessions',
    pathHint: '%USERPROFILE%\\.codex\\sessions',
    pathHintDisplay: '~/.codex/sessions',
    detectBlurbKey: 'sourceDetectCodex',
    platform: 'codex',
    handleKey: 'codex-sessions-v3',
    pickerId: 'lookon-codex-sessions-v3',
    dirNameKey: 'lookon_codex_dir_name',
    autoKey: 'lookon_memory_auto_local_jsonl',
    stampKey: 'lookon_memory_auto_local_jsonl_at',
    icon: 'codex',
  },
  workbuddy: {
    id: 'workbuddy',
    label: 'WorkBuddy',
    defaultName: 'WorkBuddy Projects',
    pathHint: '%USERPROFILE%\\.workbuddy\\projects',
    pathHintDisplay: '~/.workbuddy/projects',
    detectBlurbKey: 'sourceDetectWorkbuddy',
    platform: 'workbuddy',
    handleKey: 'workbuddy-projects-v1',
    pickerId: 'lookon-workbuddy-projects-v1',
    dirNameKey: 'lookon_wb_dir_name',
    autoKey: 'lookon_memory_auto_workbuddy_jsonl',
    stampKey: 'lookon_memory_auto_workbuddy_jsonl_at',
    icon: 'workbuddy',
  },
  dsh: {
    id: 'dsh',
    label: 'DeepSeek Harness',
    defaultName: 'DeepSeek Harness',
    pathHint: '%USERPROFILE%\\.dsh\\sessions',
    pathHintDisplay: '~/.dsh/sessions',
    detectBlurbKey: 'sourceDetectDsh',
    platform: 'dsh',
    handleKey: 'dsh-sessions-v1',
    pickerId: 'lookon-dsh-sessions-v1',
    dirNameKey: 'lookon_dsh_dir_name',
    autoKey: 'lookon_memory_auto_dsh_jsonl',
    stampKey: 'lookon_memory_auto_dsh_jsonl_at',
    icon: 'dsh',
  },
  minimax: {
    id: 'minimax',
    label: 'MiniMax',
    defaultName: 'MiniMax',
    pathHint: '%USERPROFILE%\\.minimax\\v2\\sessions',
    pathHintDisplay: '~/.minimax/v2/sessions',
    detectBlurbKey: 'sourceDetectMinimax',
    platform: 'minimax',
    handleKey: 'minimax-sessions-v1',
    pickerId: 'lookon-minimax-sessions-v1',
    dirNameKey: 'lookon_mm_dir_name',
    autoKey: 'lookon_memory_auto_minimax_jsonl',
    stampKey: 'lookon_memory_auto_minimax_jsonl_at',
    icon: 'minimax',
  },
  claude: {
    id: 'claude',
    label: 'Claude Code',
    defaultName: 'Claude Code',
    pathHint: '%USERPROFILE%\\.claude\\projects',
    pathHintDisplay: '~/.claude/projects',
    detectBlurbKey: 'sourceDetectClaude',
    platform: 'claude',
    handleKey: 'claude-projects-v1',
    pickerId: 'lookon-claude-projects-v1',
    dirNameKey: 'lookon_claude_dir_name',
    autoKey: 'lookon_memory_auto_claude_jsonl',
    stampKey: 'lookon_memory_auto_claude_jsonl_at',
    icon: 'claude',
  },
  cursor: {
    id: 'cursor',
    label: 'Cursor Agent',
    defaultName: 'Cursor Agent',
    pathHint: '%USERPROFILE%\\.cursor\\projects',
    pathHintDisplay: '~/.cursor/projects',
    detectBlurbKey: 'sourceDetectCursor',
    platform: 'cursor',
    handleKey: 'cursor-projects-v1',
    pickerId: 'lookon-cursor-projects-v1',
    dirNameKey: 'lookon_cursor_dir_name',
    autoKey: 'lookon_memory_auto_cursor_jsonl',
    stampKey: 'lookon_memory_auto_cursor_jsonl_at',
    icon: 'cursor',
  },
  codebuddy: {
    id: 'codebuddy',
    label: 'CodeBuddy',
    defaultName: 'CodeBuddy',
    pathHint: '%USERPROFILE%\\.codebuddy\\projects',
    pathHintDisplay: '~/.codebuddy/projects',
    detectBlurbKey: 'sourceDetectCodebuddy',
    platform: 'codebuddy',
    handleKey: 'codebuddy-projects-v1',
    pickerId: 'lookon-codebuddy-projects-v1',
    dirNameKey: 'lookon_codebuddy_dir_name',
    autoKey: 'lookon_memory_auto_codebuddy_jsonl',
    stampKey: 'lookon_memory_auto_codebuddy_jsonl_at',
    icon: 'codebuddy',
  },
  qwen: {
    id: 'qwen',
    label: 'Qwen Code',
    defaultName: 'Qwen Code',
    pathHint: '%USERPROFILE%\\.qwen\\projects',
    pathHintDisplay: '~/.qwen/projects/*/chats',
    detectBlurbKey: 'sourceDetectQwen',
    platform: 'qwen',
    handleKey: 'qwen-projects-v1',
    pickerId: 'lookon-qwen-projects-v1',
    dirNameKey: 'lookon_qwen_dir_name',
    autoKey: 'lookon_memory_auto_qwen_jsonl',
    stampKey: 'lookon_memory_auto_qwen_jsonl_at',
    icon: 'qwen',
  },
  marvis: {
    id: 'marvis',
    label: 'Marvis',
    defaultName: 'Marvis',
    // Paste into the *file* picker address bar, then open …/database/data.db.
    // Directory picker cannot open AppData (Chrome: "contains system files").
    pathHint: '%USERPROFILE%\\Desktop\\marvis_qa_export',
    pathHintDisplay: 'Desktop\\marvis_qa_export\\marvis_qa.jsonl（或复制出的 data.db）',
    detectBlurbKey: 'sourceDetectMarvis',
    platform: 'marvis',
    handleKey: 'marvis-export-v1',
    pickerId: 'lookon-marvis-export-v1',
    dirNameKey: 'lookon_marvis_dir_name',
    autoKey: 'lookon_memory_auto_marvis_jsonl',
    stampKey: 'lookon_memory_auto_marvis_jsonl_at',
    icon: 'marvis',
  },
  custom: {
    id: 'custom',
    label: 'Custom JSONL',
    defaultName: 'Custom JSONL',
    pathHint: '',
    pathHintDisplay: '',
    detectBlurbKey: 'sourceDetectCustom',
    platform: '',
    handleKey: '',
    pickerId: 'lookon-custom-jsonl-v1',
    dirNameKey: '',
    autoKey: '',
    stampKey: '',
    icon: 'codex',
    multi: true,
  },
};

export const BUILTIN_SOURCE_TYPES = [
  'codex',
  'workbuddy',
  'dsh',
  'minimax',
  'claude',
  'cursor',
  'codebuddy',
  'qwen',
  'marvis',
];

/** Types still parseable for existing folders, but not offered in 添加 AI. */
export const RETIRED_ADDABLE_SOURCE_TYPES = new Set(['cursor', 'codebuddy', 'marvis']);

export function getSourceAdapter(type) {
  return SOURCE_ADAPTERS[String(type || '')] || null;
}

export function listAddableAdapters() {
  return [...BUILTIN_SOURCE_TYPES, 'custom']
    .filter((id) => !RETIRED_ADDABLE_SOURCE_TYPES.has(id))
    .map((id) => SOURCE_ADAPTERS[id])
    .filter(Boolean);
}

export function defaultSourceId(type, suffix = '') {
  const t = String(type || 'custom');
  if (t === 'custom') {
    return `source-custom-${suffix || Date.now().toString(36)}`;
  }
  return `source-${t}`;
}

const api = {
  SOURCE_ADAPTERS,
  BUILTIN_SOURCE_TYPES,
  RETIRED_ADDABLE_SOURCE_TYPES,
  getSourceAdapter,
  listAddableAdapters,
  defaultSourceId,
};

export default api;

if (typeof globalThis !== 'undefined') {
  globalThis.LookonSourceAdapters = api;
}
