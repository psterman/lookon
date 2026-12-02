/** ponytail: gallery / store pages must map to restricted_page, not raw Chrome jargon */

function isBrowserProtectedUrl(url) {
  const s = String(url || '').toLowerCase();
  if (/chrome\.google\.com\/webstore|chromewebstore\.google\.com/.test(s)) return true;
  if (/microsoftedge\.microsoft\.com\/addons/.test(s)) return true;
  if (/addons\.mozilla\.org/.test(s)) return true;
  return false;
}

function isRestrictedScriptError(err) {
  const msg = String((err && err.message) || err || '');
  return /extensions gallery cannot be scripted|Cannot access a chrome:|Cannot access contents of url ["']?(chrome|edge|devtools|chrome-extension):/i.test(
    msg
  );
}

function assertReadableTabUrl(url) {
  const s = String(url || '');
  if (!/^https?:\/\//i.test(s) || isBrowserProtectedUrl(s)) {
    throw Object.assign(new Error('restricted_page'), { code: 'restricted_page' });
  }
}

function isRestrictedPageFail(msg) {
  const m = String(msg || '').trim();
  if (m === 'restricted_page') return true;
  return /extensions gallery cannot be scripted|Cannot access a chrome:|Cannot access contents of url ["']?(chrome|edge|devtools|chrome-extension):/i.test(
    m
  );
}

function isHostPermissionError(err) {
  const msg = String((err && err.message) || err || '');
  if (isRestrictedScriptError(msg)) return false;
  return /Cannot access contents|must request permission|Missing host permission/i.test(msg);
}

const urlCases = [
  [true, 'https://chromewebstore.google.com/detail/foo'],
  [true, 'https://chrome.google.com/webstore/detail/foo'],
  [true, 'https://microsoftedge.microsoft.com/addons/detail/foo'],
  [true, 'https://addons.mozilla.org/en-US/firefox/addon/foo'],
  [false, 'https://example.com/article'],
  [true, 'chrome://extensions'],
  [true, 'file:///tmp/a.html'],
];

for (const [wantRestricted, url] of urlCases) {
  let got = false;
  try {
    assertReadableTabUrl(url);
  } catch (e) {
    got = e && e.code === 'restricted_page';
  }
  if (got !== wantRestricted) {
    console.error('fail url', { url, wantRestricted, got });
    process.exit(1);
  }
}

const msgCases = [
  [true, 'The extensions gallery cannot be scripted.'],
  [true, 'Cannot access a chrome:// URL'],
  [true, 'restricted_page'],
  [false, 'empty_article'],
  [false, 'openai_chat_429'],
];

for (const [want, msg] of msgCases) {
  if (isRestrictedPageFail(msg) !== want) {
    console.error('fail msg', { msg, want, got: isRestrictedPageFail(msg) });
    process.exit(1);
  }
}

if (isHostPermissionError('The extensions gallery cannot be scripted.')) {
  console.error('fail gallery must not be host-permission');
  process.exit(1);
}
if (
  !isHostPermissionError(
    'Cannot access contents of url "https://www.4d4y.com/x". Extension manifest must request permission to access this host.'
  )
) {
  console.error('fail real host permission still recognized');
  process.exit(1);
}

console.log('ok restricted-page');
