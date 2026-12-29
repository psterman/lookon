import {
  detectUiLang,
  normalizeUiLang,
  setUiLang,
  t,
  UI_LANGS,
} from '../src/i18n/i18n.js';
import {
  buildPrompt,
  builtinInstruction,
  isMagicQuestion,
  allBuiltinInstructionTexts,
} from '../src/providers/kimi-core.js';

if (
  normalizeUiLang('ja') !== 'ja' ||
  normalizeUiLang('zh-TW') !== 'zh-TW' ||
  normalizeUiLang('ru') !== 'ru' ||
  normalizeUiLang('xx')
) {
  console.error('fail normalize');
  process.exit(1);
}
if (UI_LANGS.length < 7 || !UI_LANGS.some((L) => L.id === 'ru')) {
  console.error('fail langs', UI_LANGS);
  process.exit(1);
}

const d = detectUiLang();
if (!['zh', 'zh-TW', 'en', 'ja', 'ko', 'es', 'ru'].includes(d)) {
  console.error('fail detect', d);
  process.exit(1);
}

setUiLang('zh');
if (t('brandName') !== '过目' || t('readActionsLabel') !== '阅读动作') {
  console.error('fail zh brand', t('brandName'), t('readActionsLabel'));
  process.exit(1);
}
setUiLang('en');
if (t('brandName') !== 'Lookon' || t('readActionsLabel') !== 'Reading actions') {
  console.error('fail en brand', t('brandName'), t('readActionsLabel'));
  process.exit(1);
}
if (t('reconnect') !== 'Re-enable' || t('prov_kilo') !== 'Kilo public') {
  console.error('fail en lane', t('reconnect'), t('prov_kilo'));
  process.exit(1);
}
if (t('tplZh') !== 'Translate' || t('qZh') !== 'Translate' || t('pageTipZh') !== 'Translate') {
  console.error('fail en translate labels', t('tplZh'), t('qZh'), t('pageTipZh'));
  process.exit(1);
}
if (t('silentOnToggle').includes('可点上方') || !t('silentOnToggle').includes('tap')) {
  console.error('fail silent toggle', t('silentOnToggle'));
  process.exit(1);
}

setUiLang('zh');
if (t('silentHintOn').includes('可点上方')) {
  console.error('fail tip still has close hint');
  process.exit(1);
}

if (!isMagicQuestion('__page_interpret__') || isMagicQuestion('hello')) {
  console.error('fail magic');
  process.exit(1);
}

const zhInstr = builtinInstruction('__page_interpret__', 'zh');
const enInstr = builtinInstruction('__page_interpret__', 'en');
if (!zhInstr.includes('页面解读') || !enInstr.includes('concise English')) {
  console.error('fail instr', zhInstr.slice(0, 40), enInstr.slice(0, 40));
  process.exit(1);
}
const enTr = builtinInstruction('__translate_zh__', 'en');
const jaTr = builtinInstruction('__translate_zh__', 'ja');
const koTr = builtinInstruction('__translate_zh__', 'ko');
const esTr = builtinInstruction('__translate_zh__', 'es');
if (!/English/i.test(enTr) || /Chinese|中文/i.test(enTr)) {
  console.error('fail en translate target', enTr.slice(0, 80));
  process.exit(1);
}
if (!/日本語/.test(jaTr) || /中国語|簡体|Chinese/i.test(jaTr)) {
  console.error('fail ja translate target', jaTr.slice(0, 80));
  process.exit(1);
}
if (!/한국어/.test(koTr) || /중국어/.test(koTr)) {
  console.error('fail ko translate target', koTr.slice(0, 80));
  process.exit(1);
}
if (!/español/i.test(esTr) || /chino|Chinese/i.test(esTr)) {
  console.error('fail es translate target', esTr.slice(0, 80));
  process.exit(1);
}
if (!allBuiltinInstructionTexts('__page_interpret__').includes(zhInstr)) {
  console.error('fail all texts');
  process.exit(1);
}

const enPrompt = buildPrompt({
  title: 'Hello',
  text: 'World',
  question: '__page_interpret__',
  lang: 'en',
});
if (!enPrompt.includes(enInstr) || /简洁中文/.test(enPrompt)) {
  console.error('fail en prompt');
  process.exit(1);
}

// 编辑器展示文案 ≠ magic token
if (enInstr.startsWith('__') || zhInstr.startsWith('__')) {
  console.error('fail instr still token');
  process.exit(1);
}

setUiLang('ja');
if (
  t('settings') !== '設定' ||
  t('sendKeyHint').includes('Send shortcut') ||
  t('boostMaster').includes('Reading') ||
  t('builtin') !== '内蔵' ||
  !t('tplLabelPh').includes('短い') ||
  !t('confirmSilentOff').includes('オフ')
) {
  console.error('fail ja full', t('sendKeyHint'), t('boostMaster'), t('builtin'));
  process.exit(1);
}
if (
  t('scrollTitle') !== '長文のスクロール' ||
  t('streamFxTitle') !== 'メッセージ流の効果' ||
  t('reopenNew') !== '常に新しい会話を開始' ||
  t('streamFxClassic') === 'Classic'
) {
  console.error('fail ja chat prefs', t('scrollTitle'), t('streamFxTitle'), t('reopenNew'));
  process.exit(1);
}
setUiLang('ko');
if (
  t('settings') !== '설정' ||
  t('sendKeyHint').includes('Send shortcut') ||
  t('builtin') !== '내장' ||
  !t('confirmSilentOff').includes('끌까요')
) {
  console.error('fail ko full', t('sendKeyHint'), t('builtin'));
  process.exit(1);
}
// Chat prefs: no EN/KO mix on visible titles.
if (
  t('scrollTitle') !== '긴 답변 스크롤' ||
  t('streamFxTitle') !== '메시지 스트림 효과' ||
  t('streamFxClassic') !== '클래식' ||
  t('reopenNew') !== '항상 새 대화 시작' ||
  t('autoQuoteTitle').startsWith('Auto-quote')
) {
  console.error('fail ko chat prefs', t('scrollTitle'), t('streamFxTitle'), t('reopenNew'));
  process.exit(1);
}
setUiLang('zh-TW');
if (t('settings') !== '設定' || t('tplPage') !== '頁面解讀') {
  console.error('fail zh-TW', t('settings'), t('tplPage'));
  process.exit(1);
}
// Chat prefs page must be traditional — not simplified drip from zh base.
if (
  t('scrollTitle') !== '長回覆滾動' ||
  t('streamFxTitle') !== '訊息流效果' ||
  t('streamFxPlain') !== '純文字' ||
  t('reopenNew') !== '始終開始新對話' ||
  t('prefGroupQuote') !== '劃選引用'
) {
  console.error('fail zh-TW chat prefs', t('scrollTitle'), t('streamFxTitle'), t('reopenNew'));
  process.exit(1);
}
const twInstr = builtinInstruction('__page_interpret__', 'zh-TW');
if (!twInstr.includes('繁體中文') && !twInstr.includes('頁面解讀')) {
  console.error('fail zh-TW instr', twInstr.slice(0, 60));
  process.exit(1);
}
setUiLang('es');
if (t('settings') !== 'Ajustes' || t('prov_kilo') !== 'Kilo público') {
  console.error('fail es', t('settings'), t('prov_kilo'));
  process.exit(1);
}
if (
  t('scrollTitle') !== 'Desplazamiento de respuestas largas' ||
  t('streamFxTitle') !== 'Efecto del flujo de mensajes' ||
  t('reopenNew') !== 'Siempre empezar un chat nuevo' ||
  t('streamFxPlain') !== 'Texto plano'
) {
  console.error('fail es chat prefs', t('scrollTitle'), t('streamFxTitle'), t('reopenNew'));
  process.exit(1);
}
const esInstr = builtinInstruction('__page_interpret__', 'es');
if (!/español/i.test(esInstr)) {
  console.error('fail es instr', esInstr.slice(0, 60));
  process.exit(1);
}

setUiLang('ru');
if (
  t('settings') !== 'Настройки' ||
  t('cmdOpenSide') !== 'Открыть боковую панель Lookon' ||
  t('cmdSuggested', { k: 'Alt+K' }) !== 'Предлагается Alt+K' ||
  t('scrollTitle') !== 'Прокрутка длинных ответов' ||
  t('prefGroupNewPage') !== 'Смена страницы' ||
  t('selBtnTr') !== 'Пер' ||
  t('selBtnEx') !== 'Объяснить' ||
  t('selBarInput') !== 'Поле ввода' ||
  t('tplPage') !== 'Разбор страницы' ||
  t('tplMind') !== 'Ментальная карта' ||
  t('tplMind') === 'Mind map'
) {
  console.error(
    'fail ru',
    t('settings'),
    t('selBtnTr'),
    t('tplPage'),
    t('tplMind')
  );
  process.exit(1);
}
const ruInstr = builtinInstruction('__page_interpret__', 'ru');
if (!/русск/i.test(ruInstr)) {
  console.error('fail ru instr', ruInstr.slice(0, 60));
  process.exit(1);
}

setUiLang('ja');
if (
  t('cmdOpenSide') === 'Open Lookon side panel' ||
  t('cmdSummarize').startsWith('Interpret') ||
  !t('cmdSuggested', { k: 'Alt+K' }).includes('候補')
) {
  console.error('fail ja cmd keys', t('cmdOpenSide'), t('cmdSuggested', { k: 'Alt+K' }));
  process.exit(1);
}

setUiLang('en');
if (t('shareHintQr').includes('扫码') || t('exportedMd') !== 'Exported Markdown' || t('generating') !== '(Generating…)') {
  console.error('fail en share/export', t('shareHintQr'), t('exportedMd'), t('generating'));
  process.exit(1);
}
setUiLang('ja');
if (t('tplAddChip') !== 'テンプレートを追加' || t('busyAsk').includes('please wait')) {
  console.error('fail ja chips', t('tplAddChip'), t('busyAsk'));
  process.exit(1);
}

// Reading-boost card demos must be localized (not EN drip) for every UI lang.
{
  const demoKeys = [
    'boostDemoFollowCap1',
    'boostDemoFollowResult',
    'boostDemoJinaCap3',
    'boostDemoJinaResult',
    'boostDemoBgCap1',
    'boostDemoBgResult',
    'boostDemoFailCap1',
    'boostDemoFailResult',
  ];
  setUiLang('en');
  const en = Object.fromEntries(demoKeys.map((k) => [k, t(k)]));
  for (const L of UI_LANGS) {
    if (L.id === 'en') continue;
    setUiLang(L.id);
    for (const k of demoKeys) {
      const v = t(k);
      if (!v || v === k || v === en[k]) {
        console.error('fail boostDemo i18n', L.id, k, v);
        process.exit(1);
      }
    }
  }
}

// Settings promo / privacy clear / default home / catalog rail — no EN drip.
{
  const keys = [
    'chatPromoDocs',
    'chatPromoFeatureBtn',
    'chatPromoFeatureCollapse',
    'chatPromoGithub',
    'prefGroupPrivacy',
    'privacyAckClearTitle',
    'privacyAckClearBtn',
    'reopenPageTitle',
    'reopenPageNone',
    'reopenPageMemory',
    'catalogRailPos',
    'catalogRailPosTop',
    'catalogRailPosMid',
    'catalogRailPosBottom',
  ];
  setUiLang('en');
  const en = Object.fromEntries(keys.map((k) => [k, t(k)]));
  for (const L of UI_LANGS) {
    if (L.id === 'en') continue;
    setUiLang(L.id);
    for (const k of keys) {
      const v = t(k);
      if (!v || v === k || v === en[k]) {
        console.error('fail prefs surface i18n', L.id, k, v);
        process.exit(1);
      }
    }
  }
}

console.log('ok i18n');
