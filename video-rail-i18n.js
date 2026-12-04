/**
 * Shared UI strings for bili-rail / yt-rail content scripts (classic IIFE).
 * Mirrors lookon_ui_lang packs used by the sidepanel.
 */
(() => {
  const UI_LANG_KEY = 'lookon_ui_lang';

  const PACKS = {
    zh: {
      segCount: '共 {n} 条',
      foundCount: '找到 {n} 条',
      foundNone: '无匹配',
      followPaused: '已暂停跟随',
      searchNone: '无',
      searchNoneTitle: '无匹配结果',
      searchHitTitle: '找到 {n} 条',
      searchMeta: '找到 {n} 条 · 当前第 {i} 条',
      langOrig: '原文',
      langZh: '中文',
      langBi: '双语',
      pause: '暂停',
      resume: '恢复',
      pauseTitle: '暂停自动跟随播放位置',
      resumeTitle: '恢复后跳到当前播放字幕',
      selectAll: '全选',
      selectVisible: '可见',
      clearSel: '清空',
      seekPlay: '跳播',
      timestamp: '时间戳',
      askSelected: '提问已选',
      exportSubs: '导出字幕',
      exportFmt: '保存格式',
      exportWhere: '保存位置',
      exportDownload: '下载到本地',
      exportClipboard: '复制到剪贴板',
      exportFilename: '文件名',
      cancel: '取消',
      save: '保存',
      searchPh: '搜索字幕…',
      notePrompt: '当前进度备注',
      followOn: '已恢复跟随',
      followOff: '已暂停自动跳动',
      visiblePicked: '已勾选可视区 {n} 句',
      visibleNone: '当前没有可视字幕',
      pickFirst: '先勾选字幕',
      openPanel: '请打开侧栏',
      quotedPanel: '已引用到侧栏',
      noExport: '暂无字幕可导出',
      noSubs: '暂无字幕',
      saved: '已保存',
      downloadStarted: '已开始下载',
      copiedClip: '已复制到剪贴板',
      copyFail: '复制失败',
      noteSaveFail: '时间戳未保存',
    },
    en: {
      segCount: '{n} cues',
      foundCount: '{n} found',
      foundNone: 'no match',
      followPaused: 'follow paused',
      searchNone: '0',
      searchNoneTitle: 'No matches',
      searchHitTitle: '{n} matches',
      searchMeta: '{n} matches · #{i}',
      langOrig: 'Original',
      langZh: 'Chinese',
      langBi: 'Bilingual',
      pause: 'Pause',
      resume: 'Resume',
      pauseTitle: 'Pause auto-follow playback',
      resumeTitle: 'Resume and jump to the current cue',
      selectAll: 'All',
      selectVisible: 'Visible',
      clearSel: 'Clear',
      seekPlay: 'Seek',
      timestamp: 'Stamp',
      askSelected: 'Ask selected',
      exportSubs: 'Export subtitles',
      exportFmt: 'Format',
      exportWhere: 'Save to',
      exportDownload: 'Download',
      exportClipboard: 'Copy to clipboard',
      exportFilename: 'File name',
      cancel: 'Cancel',
      save: 'Save',
      searchPh: 'Search subtitles…',
      notePrompt: 'Note at current time',
      followOn: 'Follow resumed',
      followOff: 'Auto-follow paused',
      visiblePicked: 'Selected {n} visible cues',
      visibleNone: 'No visible cues',
      pickFirst: 'Select cues first',
      openPanel: 'Open the side panel',
      quotedPanel: 'Quoted in side panel',
      noExport: 'Nothing to export',
      noSubs: 'No subtitles',
      saved: 'Saved',
      downloadStarted: 'Download started',
      copiedClip: 'Copied to clipboard',
      copyFail: 'Copy failed',
      noteSaveFail: 'Timestamp not saved',
    },
    'zh-TW': {
      segCount: '共 {n} 條',
      foundCount: '找到 {n} 條',
      foundNone: '無匹配',
      followPaused: '已暫停跟隨',
      searchNone: '無',
      searchNoneTitle: '無匹配結果',
      searchHitTitle: '找到 {n} 條',
      searchMeta: '找到 {n} 條 · 目前第 {i} 條',
      langOrig: '原文',
      langZh: '中文',
      langBi: '雙語',
      pause: '暫停',
      resume: '恢復',
      pauseTitle: '暫停自動跟隨播放位置',
      resumeTitle: '恢復後跳到目前播放字幕',
      selectAll: '全選',
      selectVisible: '可見',
      clearSel: '清空',
      seekPlay: '跳播',
      timestamp: '時間戳',
      askSelected: '提問已選',
      exportSubs: '匯出字幕',
      exportFmt: '儲存格式',
      exportWhere: '儲存位置',
      exportDownload: '下載到本機',
      exportClipboard: '複製到剪貼簿',
      exportFilename: '檔名',
      cancel: '取消',
      save: '儲存',
      searchPh: '搜尋字幕…',
      notePrompt: '目前進度備註',
      followOn: '已恢復跟隨',
      followOff: '已暫停自動跳動',
      visiblePicked: '已勾選可視區 {n} 句',
      visibleNone: '目前沒有可視字幕',
      pickFirst: '先勾選字幕',
      openPanel: '請打開側欄',
      quotedPanel: '已引用到側欄',
      noExport: '暫無字幕可匯出',
      noSubs: '暫無字幕',
      saved: '已儲存',
      downloadStarted: '已開始下載',
      copiedClip: '已複製到剪貼簿',
      copyFail: '複製失敗',
      noteSaveFail: '時間戳未儲存',
    },
    ja: {
      segCount: '全 {n} 件',
      foundCount: '{n} 件ヒット',
      foundNone: '一致なし',
      followPaused: '追従一時停止',
      searchNone: '無',
      searchNoneTitle: '一致なし',
      searchHitTitle: '{n} 件ヒット',
      searchMeta: '{n} 件 · {i} 件目',
      langOrig: '原文',
      langZh: '中国語',
      langBi: '対訳',
      pause: '一時停止',
      resume: '再開',
      pauseTitle: '再生位置の自動追従を止める',
      resumeTitle: '再開して現在の字幕へ',
      selectAll: '全選択',
      selectVisible: '表示中',
      clearSel: 'クリア',
      seekPlay: 'シーク',
      timestamp: 'タイムスタンプ',
      askSelected: '選択を質問',
      exportSubs: '字幕を書き出し',
      exportFmt: '形式',
      exportWhere: '保存先',
      exportDownload: 'ダウンロード',
      exportClipboard: 'クリップボードへ',
      exportFilename: 'ファイル名',
      cancel: 'キャンセル',
      save: '保存',
      searchPh: '字幕を検索…',
      notePrompt: '現在位置のメモ',
      followOn: '追従を再開',
      followOff: '自動ジャンプを一時停止',
      visiblePicked: '表示中 {n} 件を選択',
      visibleNone: '表示中の字幕なし',
      pickFirst: '先に字幕を選択',
      openPanel: 'サイドパネルを開いてください',
      quotedPanel: 'サイドパネルに引用済み',
      noExport: '書き出す字幕がありません',
      noSubs: '字幕なし',
      saved: '保存しました',
      downloadStarted: 'ダウンロード開始',
      copiedClip: 'コピーしました',
      copyFail: 'コピー失敗',
      noteSaveFail: 'タイムスタンプ未保存',
    },
    ko: {
      segCount: '총 {n}개',
      foundCount: '{n}개 찾음',
      foundNone: '일치 없음',
      followPaused: '따라가기 일시정지',
      searchNone: '없음',
      searchNoneTitle: '일치 없음',
      searchHitTitle: '{n}개 찾음',
      searchMeta: '{n}개 · {i}번째',
      langOrig: '원문',
      langZh: '중국어',
      langBi: '이중',
      pause: '일시정지',
      resume: '재개',
      pauseTitle: '재생 위치 자동 따라가기 중지',
      resumeTitle: '재개 후 현재 자막으로',
      selectAll: '전체',
      selectVisible: '보이는',
      clearSel: '지우기',
      seekPlay: '이동',
      timestamp: '타임스탬프',
      askSelected: '선택 질문',
      exportSubs: '자막 내보내기',
      exportFmt: '형식',
      exportWhere: '저장 위치',
      exportDownload: '다운로드',
      exportClipboard: '클립보드 복사',
      exportFilename: '파일 이름',
      cancel: '취소',
      save: '저장',
      searchPh: '자막 검색…',
      notePrompt: '현재 위치 메모',
      followOn: '따라가기 재개',
      followOff: '자동 이동 일시정지',
      visiblePicked: '보이는 {n}개 선택',
      visibleNone: '보이는 자막 없음',
      pickFirst: '먼저 자막을 선택하세요',
      openPanel: '사이드 패널을 여세요',
      quotedPanel: '사이드 패널에 인용됨',
      noExport: '내보낼 자막 없음',
      noSubs: '자막 없음',
      saved: '저장됨',
      downloadStarted: '다운로드 시작',
      copiedClip: '클립보드에 복사됨',
      copyFail: '복사 실패',
      noteSaveFail: '타임스탬프 저장 실패',
    },
    es: {
      segCount: '{n} subtítulos',
      foundCount: '{n} encontrados',
      foundNone: 'sin coincidencias',
      followPaused: 'seguimiento en pausa',
      searchNone: '0',
      searchNoneTitle: 'Sin coincidencias',
      searchHitTitle: '{n} coincidencias',
      searchMeta: '{n} coincidencias · #{i}',
      langOrig: 'Original',
      langZh: 'Chino',
      langBi: 'Bilingüe',
      pause: 'Pausa',
      resume: 'Reanudar',
      pauseTitle: 'Pausar seguimiento automático',
      resumeTitle: 'Reanudar y saltar al subtítulo actual',
      selectAll: 'Todo',
      selectVisible: 'Visibles',
      clearSel: 'Limpiar',
      seekPlay: 'Ir',
      timestamp: 'Marca',
      askSelected: 'Preguntar',
      exportSubs: 'Exportar subtítulos',
      exportFmt: 'Formato',
      exportWhere: 'Guardar en',
      exportDownload: 'Descargar',
      exportClipboard: 'Copiar al portapapeles',
      exportFilename: 'Nombre de archivo',
      cancel: 'Cancelar',
      save: 'Guardar',
      searchPh: 'Buscar subtítulos…',
      notePrompt: 'Nota en el momento actual',
      followOn: 'Seguimiento reanudado',
      followOff: 'Seguimiento en pausa',
      visiblePicked: 'Seleccionados {n} visibles',
      visibleNone: 'No hay subtítulos visibles',
      pickFirst: 'Selecciona subtítulos primero',
      openPanel: 'Abre el panel lateral',
      quotedPanel: 'Citado en el panel',
      noExport: 'Nada que exportar',
      noSubs: 'Sin subtítulos',
      saved: 'Guardado',
      downloadStarted: 'Descarga iniciada',
      copiedClip: 'Copiado al portapapeles',
      copyFail: 'Error al copiar',
      noteSaveFail: 'Marca no guardada',
    },
    ru: {
      segCount: '{n} реплик',
      foundCount: 'найдено {n}',
      foundNone: 'нет совпадений',
      followPaused: 'следование на паузе',
      searchNone: '0',
      searchNoneTitle: 'Нет совпадений',
      searchHitTitle: 'найдено {n}',
      searchMeta: 'найдено {n} · #{i}',
      langOrig: 'Оригинал',
      langZh: 'Китайский',
      langBi: 'Двуязычно',
      pause: 'Пауза',
      resume: 'Продолжить',
      pauseTitle: 'Остановить автоследование',
      resumeTitle: 'Продолжить и перейти к текущей реплике',
      selectAll: 'Все',
      selectVisible: 'Видимые',
      clearSel: 'Сброс',
      seekPlay: 'Перейти',
      timestamp: 'Метка',
      askSelected: 'Спросить',
      exportSubs: 'Экспорт субтитров',
      exportFmt: 'Формат',
      exportWhere: 'Куда сохранить',
      exportDownload: 'Скачать',
      exportClipboard: 'В буфер обмена',
      exportFilename: 'Имя файла',
      cancel: 'Отмена',
      save: 'Сохранить',
      searchPh: 'Поиск субтитров…',
      notePrompt: 'Заметка на текущем времени',
      followOn: 'Следование возобновлено',
      followOff: 'Автопереход на паузе',
      visiblePicked: 'Выбрано видимых: {n}',
      visibleNone: 'Нет видимых реплик',
      pickFirst: 'Сначала выберите реплики',
      openPanel: 'Откройте боковую панель',
      quotedPanel: 'Добавлено в панель',
      noExport: 'Нечего экспортировать',
      noSubs: 'Нет субтитров',
      saved: 'Сохранено',
      downloadStarted: 'Загрузка началась',
      copiedClip: 'Скопировано',
      copyFail: 'Ошибка копирования',
      noteSaveFail: 'Метка не сохранена',
    },
  };

  function normalizeLang(raw) {
    const s = String(raw || '')
      .trim()
      .replace('_', '-');
    if (!s) return 'zh';
    if (PACKS[s]) return s;
    const base = s.split('-')[0].toLowerCase();
    if (base === 'zh') {
      if (/tw|hk|hant/i.test(s)) return 'zh-TW';
      return 'zh';
    }
    if (PACKS[base]) return base;
    return 'en';
  }

  let uiLang = 'zh';

  function pack() {
    return PACKS[uiLang] || PACKS.en || PACKS.zh;
  }

  function t(key, vars) {
    let s = pack()[key];
    if (s == null && uiLang !== 'en') s = PACKS.en[key];
    if (s == null) s = PACKS.zh[key];
    if (s == null) s = key;
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach((k) => {
        s = String(s).split(`{${k}}`).join(String(vars[k]));
      });
    }
    return s;
  }

  function setLang(lang) {
    uiLang = normalizeLang(lang);
    return uiLang;
  }

  function load() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(UI_LANG_KEY, (data) => {
          setLang((data && data[UI_LANG_KEY]) || 'zh');
          resolve(uiLang);
        });
      } catch {
        setLang('zh');
        resolve(uiLang);
      }
    });
  }

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[UI_LANG_KEY]) return;
      setLang(changes[UI_LANG_KEY].newValue || 'zh');
      try {
        globalThis.dispatchEvent?.(
          new CustomEvent('lookon-video-rail-lang', { detail: { lang: uiLang } }),
        );
      } catch {
        /* ignore */
      }
    });
  } catch {
    /* ignore */
  }

  load();

  globalThis.LookonVideoRailI18n = {
    t,
    load,
    setLang,
    getLang: () => uiLang,
  };
})();
