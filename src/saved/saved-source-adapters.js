/**
 * Local session source adapters — metadata + detect hints.
 * Scan/parse stay in saved-panel (File System Access + import modules);
 * new platforms only need a registry entry + import parser.
 */

/** Default connect-guide for ~/.… JSONL trees (folder picker primary). */
const DIR_CONNECT_GUIDE = {
  mode: 'directory',
  allowFiles: true,
  allowFolder: true,
  stepsKey: 'connectGuideStepsDir',
  selectHintKey: 'connectGuideSelectDir',
};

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
    connectGuide: DIR_CONNECT_GUIDE,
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
    connectGuide: DIR_CONNECT_GUIDE,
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
    connectGuide: DIR_CONNECT_GUIDE,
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
    connectGuide: DIR_CONNECT_GUIDE,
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
    connectGuide: DIR_CONNECT_GUIDE,
  },
  cursor: {
    id: 'cursor',
    label: 'Cursor Agent',
    defaultName: 'Cursor Agent',
    // Prefer state.vscdb under globalStorage (paged via wa-sqlite). JSONL under
    // ~/.cursor/projects remains a fallback when the DB folder is not linked.
    pathHint: '%APPDATA%\\Cursor\\User\\globalStorage',
    pathHintDisplay: '多选 state.vscdb + WAL（勿选 AppData 文件夹）',
    detectBlurbKey: 'sourceDetectCursor',
    platform: 'cursor',
    handleKey: 'cursor-projects-v1',
    pickerId: 'lookon-cursor-globalstorage-v1',
    dirNameKey: 'lookon_cursor_dir_name',
    autoKey: 'lookon_memory_auto_cursor_jsonl',
    stampKey: 'lookon_memory_auto_cursor_jsonl_at',
    icon: 'cursor',
    // Chrome blocks AppData folder picker — file multi-select only.
    connectGuide: {
      mode: 'files',
      allowFiles: true,
      allowFolder: false,
      stepsKey: 'connectGuideStepsCursor',
      selectHintKey: 'connectGuideSelectCursor',
    },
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
    connectGuide: DIR_CONNECT_GUIDE,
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
    connectGuide: DIR_CONNECT_GUIDE,
  },
  marvis: {
    id: 'marvis',
    label: 'Marvis',
    defaultName: 'Marvis',
    // Paste into the *file* picker address bar → largest user\database\
    // → multi-select data.db + data.db-wal. Directory picker cannot open AppData.
    pathHint: '%APPDATA%\\Tencent\\Marvis\\User',
    pathHintDisplay: 'AppData\\…\\Marvis\\User\\<最大用户>\\database（多选 data.db + WAL）',
    detectBlurbKey: 'sourceDetectMarvis',
    platform: 'marvis',
    handleKey: 'marvis-export-v1',
    pickerId: 'lookon-marvis-export-v1',
    dirNameKey: 'lookon_marvis_dir_name',
    autoKey: 'lookon_memory_auto_marvis_jsonl',
    stampKey: 'lookon_memory_auto_marvis_jsonl_at',
    icon: 'marvis',
    // File multi-select for AppData; folder OK for Desktop copies.
    connectGuide: {
      mode: 'files',
      allowFiles: true,
      allowFolder: true,
      stepsKey: 'connectGuideStepsMarvis',
      selectHintKey: 'connectGuideSelectMarvis',
    },
  },
  opencode: {
    id: 'opencode',
    label: 'OpenCode',
    defaultName: 'OpenCode',
    pathHint: '%USERPROFILE%\\.local\\share\\opencode',
    pathHintDisplay: '多选 opencode.db + WAL（%USERPROFILE%\\.local\\share\\opencode）',
    detectBlurbKey: 'sourceDetectOpencode',
    platform: 'opencode',
    handleKey: 'opencode-db-v1',
    pickerId: 'lookon-opencode-db-v1',
    dirNameKey: 'lookon_opencode_dir_name',
    autoKey: 'lookon_memory_auto_opencode_jsonl',
    stampKey: 'lookon_memory_auto_opencode_jsonl_at',
    icon: 'opencode',
    connectGuide: {
      mode: 'files',
      allowFiles: true,
      allowFolder: true,
      stepsKey: 'connectGuideStepsOpencode',
      selectHintKey: 'connectGuideSelectOpencode',
    },
  },
  orca: {
    id: 'orca',
    label: 'Orca',
    defaultName: 'Orca',
    pathHint: '%APPDATA%\\orca',
    pathHintDisplay: '多选 agent-session-journal.db + WAL（%APPDATA%\\orca）',
    detectBlurbKey: 'sourceDetectOrca',
    platform: 'orca',
    handleKey: 'orca-journal-v1',
    pickerId: 'lookon-orca-journal-v1',
    dirNameKey: 'lookon_orca_dir_name',
    autoKey: 'lookon_memory_auto_orca_jsonl',
    stampKey: 'lookon_memory_auto_orca_jsonl_at',
    icon: 'orca',
    connectGuide: {
      mode: 'files',
      allowFiles: true,
      allowFolder: true,
      stepsKey: 'connectGuideStepsOrca',
      selectHintKey: 'connectGuideSelectOrca',
    },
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
  'opencode',
  'orca',
];

/** Types still parseable for existing folders, but not offered in 添加 AI. */
export const RETIRED_ADDABLE_SOURCE_TYPES = new Set(['trae']);

export function getSourceAdapter(type) {
  return SOURCE_ADAPTERS[String(type || '')] || null;
}

export function listAddableAdapters() {
  // Custom first — otherwise it sits under a long list of built-ins and feels buried.
  return ['custom', ...BUILTIN_SOURCE_TYPES]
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
