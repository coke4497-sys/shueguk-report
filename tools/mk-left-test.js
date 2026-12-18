// 결석자 관리에서 퇴원생 빼기 — timetable.html 의 mkLeftEnsure·mkNotLeft 를 떼어 검사 (2026-12-18)
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../timetable.html', 'utf8');
function grab(re){ const m = src.match(re); if (!m) throw new Error('못 찾음 ' + re); return m[0]; }
const code = [
  grab(/function plainName\(nm\)\{[^\n]*\}/),
  grab(/var mkLeft = null;[\s\S]*?function mkNotLeft\(left\)\{[^\n]*\}/)
].join('\n');
let pass = 0, fail = 0;
function ok(c, msg){ if (c){ pass++; } else { fail++; console.log('✗', msg); } }
const rows = [
  { name: '황주홍', enrolled: '퇴원' }, { name: '김선우', enrolled: '졸업' },
  { name: '양지우A', enrolled: '퇴원' }, { name: '양지우', enrolled: '재원' },
  { name: '박소율', enrolled: '' }, { name: '서지우', enrolled: '퇴원' }
];
const ctx = { fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(rows) }), console };
const f = new Function('fetch', 'console', code + '\nreturn { mkLeftEnsure, mkNotLeft };')(ctx.fetch, console);
f.mkLeftEnsure().then(left => {
  const keep = f.mkNotLeft(left);
  ok(!keep({ student: '황주홍' }), '퇴원생 빠짐');
  ok(!keep({ student: '김선우' }), '졸업생 빠짐');
  ok(!keep({ student: '(화정)서지우(10/3부터)' }), '괄호 표기도 빠짐');
  ok(keep({ student: '양지우A' }), '같은 이름 재원생이 있으면 남김');
  ok(keep({ student: '박소율' }), '재원생 남김');
  ok(keep({ student: '명단밖' }), '명단에 없는 학생 남김');
  const g = new Function('fetch', 'console', code + '\nreturn { mkLeftEnsure, mkNotLeft };')(() => Promise.reject(new Error('x')), { warn(){} });
  return g.mkLeftEnsure().then(l2 => ok(g.mkNotLeft(l2)({ student: '황주홍' }), '조회 실패면 다 보임'));
}).then(() => { console.log(fail ? `✗ ${fail}건 실패` : `✓ ${pass}건 통과`); process.exit(fail ? 1 : 0); });
