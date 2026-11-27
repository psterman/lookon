/** ponytail: accordion items + day-key filter (no date grouping) */
function dayKeyFromTs(ts) {
  const d = new Date(Number(ts) || Date.now());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function paintShape(list) {
  return list.map((h, i) => ({
    kind: 'hist-item',
    open: i === 0,
    title: h.question || '解读',
  }));
}

function filterByDay(list, dayKey) {
  if (!dayKey) return list.slice();
  return list.filter((h) => dayKeyFromTs(h.at) === dayKey);
}

const today = Date.now();
const yday = today - 86400000;
const list = [
  { id: '1', question: '页面解读', at: today },
  { id: '2', question: '脑图展示', at: yday },
];
const got = paintShape(list);
if (got.length !== 2 || got[0].kind !== 'hist-item' || !got[0].open || got[1].open) {
  console.error('fail', got);
  process.exit(1);
}
if (got.some((x) => x.kind === 'hist-day')) {
  console.error('fail date-group', got);
  process.exit(1);
}

const kToday = dayKeyFromTs(today);
const kYday = dayKeyFromTs(yday);
if (kToday === kYday) {
  console.error('fail day keys collide', kToday);
  process.exit(1);
}
const onlyToday = filterByDay(list, kToday);
if (onlyToday.length !== 1 || onlyToday[0].id !== '1') {
  console.error('fail day filter', onlyToday);
  process.exit(1);
}
if (filterByDay(list, '').length !== 2) {
  console.error('fail day all');
  process.exit(1);
}
console.log('ok history-item-accordion + day-filter');
