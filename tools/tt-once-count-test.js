// 1회 이동 드롭다운 반 인원 표시(onceCountTxt) — timetable.html 함수를 떼어 실행
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'timetable.html'), 'utf8');
function grab(name){
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('no ' + name);
  let d = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++){ if (src[k] === '{') d++; else if (src[k] === '}'){ d--; if (!d) return src.slice(i, k + 1); } }
}
const ctx = { mode: 'week', todayStr: () => '2026-12-22',
  onceAdOf: (t) => t.ad,
  awayStateOf: (t) => ({ awayOf: t.away || {}, temps: t.temps || [] }) };
vm.createContext(ctx);
vm.runInContext(grab('onceCountTxt') + ';' + grab('onceOptLabel'), ctx);
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if (!c) fail++; };
ok(ctx.onceCountTxt({ students: ['a','b','c'], cap: 9, ad: '2026-12-25' }) === ' · 3명 / 정원 9', '명단 3 · 정원 9');
ok(ctx.onceCountTxt({ students: ['a','b','c'], cap: 3, ad: 'x' }) === ' · 3명 / 정원 3 (마감)', '정원 찼으면 마감');
ok(ctx.onceCountTxt({ students: ['a','b'], away: { a: 1 }, temps: [1, 2], ad: 'x' }) === ' · 3명', '빠진 1 · 온 2 반영, 정원 없음');
ok(ctx.onceOptLabel({ day: '토', start: '11:00', teacher: '현정', loc: '본원', students: ['a'], cap: 9, ad: 'x' }) === '토 11:00 · 현정T · 본원 · 1명 / 정원 9', '드롭다운 글');
ctx.mode = 'today';
ok(ctx.onceCountTxt({ students: ['a','b'], away: { a: 1 }, ad: '2026-12-26' }) === ' · 2명', '오늘 보기에서 다른 날짜는 명단 수만');
ok(ctx.onceCountTxt({ students: ['a','b'], away: { a: 1 }, ad: '2026-12-22' }) === ' · 1명', '오늘 보기의 오늘은 빠진 학생 반영');
process.exit(fail ? 1 : 0);
