/** ponytail: host-permission error wording must stay recognizable for sidepanel guidance */
function isRestrictedScriptError(err) {
  const msg = String((err && err.message) || err || '');
  return /extensions gallery cannot be scripted|Cannot access a chrome:|Cannot access contents of url ["']?(chrome|edge|devtools|chrome-extension):/i.test(
    msg
  );
}

function isHostPermissionError(err) {
  const msg = String((err && err.message) || err || '');
  if (isRestrictedScriptError(msg)) return false;
  return /Cannot access contents|must request permission|Missing host permission/i.test(msg);
}

const samples = [
  [
    true,
    "Cannot access contents of url \"https://www.4d4y.com/x\". Extension manifest must request permission to access this host.",
  ],
  [true, 'needs_host_permission'],
  [false, 'empty_article'],
  [false, 'not_logged_in'],
  [false, 'The extensions gallery cannot be scripted.'],
  [false, 'Cannot access a chrome:// URL'],
];

for (const [want, msg] of samples) {
  const got = msg === 'needs_host_permission' || isHostPermissionError(msg);
  if (got !== want) {
    console.error('fail', { msg, want, got });
    process.exit(1);
  }
}
console.log('ok host-permission msg');
