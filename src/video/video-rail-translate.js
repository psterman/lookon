/**
 * Shared free subtitle translation helpers for bili/yt/openvid rails.
 * Target language follows Lookon UI lang; SW does the HTTP (host perms).
 */
(() => {
  const PROVIDER_KEY = 'lookon_rail_translate_provider';
  const LABEL = {
    zh: '中文',
    'zh-TW': '繁中',
    en: 'English',
    ja: '日本語',
    ko: '한국어',
    es: 'Español',
    ru: 'Русский',
  };
  const PROVIDERS = ['auto', 'google', 'mymemory', 'llm'];
  /** @type {'auto'|'google'|'mymemory'|'llm'} */
  let provider = 'auto';

  function uiLang() {
    try {
      const api = globalThis.LookonVideoRailI18n;
      if (api && typeof api.getLang === 'function') return api.getLang() || 'zh';
    } catch {
      /* ignore */
    }
    return 'zh';
  }

  function targetLangCode() {
    const lang = uiLang();
    if (lang === 'zh-TW') return 'zh-TW';
    if (lang === 'zh') return 'zh-CN';
    return lang || 'zh-CN';
  }

  function targetLangLabel() {
    return LABEL[uiLang()] || targetLangCode();
  }

  function langModeLabel(mode) {
    if (mode === 'orig') {
      const api = globalThis.LookonVideoRailI18n;
      return api && typeof api.t === 'function' ? api.t('langOrig') : '原文';
    }
    if (mode === 'bi') {
      const api = globalThis.LookonVideoRailI18n;
      return api && typeof api.t === 'function' ? api.t('langBi') : '双语';
    }
    return targetLangLabel();
  }

  function normalizeProvider(raw) {
    const s = String(raw || '')
      .trim()
      .toLowerCase();
    return PROVIDERS.includes(s) ? /** @type {'auto'|'google'|'mymemory'|'llm'} */ (s) : 'auto';
  }

  function providerLabel(id) {
    const api = globalThis.LookonVideoRailI18n;
    const key =
      id === 'google'
        ? 'trProvGoogle'
        : id === 'mymemory'
          ? 'trProvMyMemory'
          : id === 'llm'
            ? 'trProvLlm'
            : 'trProvAuto';
    if (api && typeof api.t === 'function') {
      const s = api.t(key);
      if (s && s !== key) return s;
    }
    return id === 'google'
      ? 'Google'
      : id === 'mymemory'
        ? 'MyMemory'
        : id === 'llm'
          ? 'AI'
          : 'Auto';
  }

  function getProvider() {
    return provider;
  }

  function setProvider(next) {
    provider = normalizeProvider(next);
    try {
      chrome.storage.local.set({ [PROVIDER_KEY]: provider });
    } catch {
      /* ignore */
    }
    try {
      globalThis.dispatchEvent?.(
        new CustomEvent('lookon-video-rail-tr-provider', { detail: { provider } }),
      );
    } catch {
      /* ignore */
    }
    return provider;
  }

  function cycleProvider() {
    const i = PROVIDERS.indexOf(provider);
    return setProvider(PROVIDERS[(i + 1) % PROVIDERS.length]);
  }

  function loadProvider() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(PROVIDER_KEY, (data) => {
          provider = normalizeProvider(data && data[PROVIDER_KEY]);
          resolve(provider);
        });
      } catch {
        provider = 'auto';
        resolve(provider);
      }
    });
  }

  /**
   * @param {{ index: number, content: string }[]} items
   * @returns {Promise<{ i: number, zh: string, useLlm?: boolean }[]>}
   */
  function translateBatch(items) {
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return Promise.resolve([]);
    // auto: free rails then quiet public LLM in SW. llm: public model only.
    // (No sidepanel chat chips — do not bounce useLlm back to content-script chat.)
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          {
            type: 'rail_translate',
            payload: {
              items: list.map((b) => ({
                i: Number(b.index),
                text: String(b.content || '').replace(/\s+/g, ' ').trim(),
              })),
              target: targetLangCode(),
              provider,
            },
          },
          (res) => {
            if (chrome.runtime.lastError) {
              resolve([]);
              return;
            }
            // Legacy signal — keep for older SW builds.
            if (res && res.code === 'use_llm') {
              resolve([{ i: -1, zh: '', useLlm: true }]);
              return;
            }
            const rows = Array.isArray(res?.rows) ? res.rows : [];
            resolve(
              rows
                .map((r) => ({
                  i: Number(r?.i),
                  zh: String(r?.zh || '').trim(),
                }))
                .filter((r) => Number.isFinite(r.i) && r.i >= 0 && r.zh),
            );
          },
        );
      } catch {
        resolve([]);
      }
    });
  }

  loadProvider();
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[PROVIDER_KEY]) return;
      provider = normalizeProvider(changes[PROVIDER_KEY].newValue);
    });
  } catch {
    /* ignore */
  }

  globalThis.LookonVideoRailTranslate = {
    uiLang,
    targetLangCode,
    targetLangLabel,
    langModeLabel,
    translateBatch,
    getProvider,
    setProvider,
    cycleProvider,
    providerLabel,
    loadProvider,
    PROVIDERS,
  };
})();
