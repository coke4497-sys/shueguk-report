// 승급(12월 둘째 월요일) 전 기록이 승급 뒤에도 그 학생 별로 세어지는지 — s.html·superstar.html 의 gradeSame 두 벌을 떼어 대조. node tools/grade-promo-star-test.js
const fs = require('fs'), path = require('path'), root = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, m){ if (c){ pass++; console.log('✓', m); } else { fail++; console.log('✗', m); } }
function cut(src, name){ const i = src.indexOf('  function ' + name + '('); if (i < 0) throw new Error(name); return src.slice(i, src.indexOf('\n  }\n', i) + 5); }
[['s.html', 'gradeDigit', 'schoolMatch'], ['superstar.html', 'gradeD_', 'schMatch_']].forEach(([f, dig, sm]) => {
  const src = fs.readFileSync(path.join(root, f), 'utf8');
  const mk = now => new Function('Date', sm, [dig, 'gradePromoN', 'gradeIdx', 'gradeSame'].map(n => cut(src, n)).join('\n') + '\nreturn { gradeSame, gradePromoN };')(
    Object.assign(function(x){ return new Date(x); }, { now: () => Date.parse(now), parse: Date.parse, UTC: Date.UTC }), (a, b) => a.slice(0, 2) === b.slice(0, 2));
  const G = mk('2026-12-26T12:00:00+09:00'), s = G.gradeSame, old = '2026-10-01T10:00:00+00:00';
  ok(s('고1', '서정고', old, '2027 고등 2학년', '서정고'), f + ' 고1 때 기록 → 승급한 고2');
  ok(s('중3', '고양중', old, '2027 고등 1학년', '화정고'), f + ' 중3 → 고1 은 학교가 달라도');
  ok(s('3', '고양중학교', old, '2027 고등 1학년', '화정고'), f + ' 학년이 숫자만이면 학교 이름으로 중·고를 가름');
  ok(!s('고3', '서정고', old, '2027 고등 1학년', '서정고'), f + ' 고3 기록은 고1 에게 붙지 않음');
  ok(!s('3', '서정고', old, '2027 고등 1학년', '서정고'), f + ' 고교 3학년(숫자) 기록도 고1 에게 붙지 않음');
  ok(!s('고1', '화정고', old, '2027 고등 2학년', '서정고'), f + ' 학교가 다르면 올려 맞추지 않음');
  ok(!s('고1', '서정고', '2026-12-20 10:00', '2027 고등 2학년', '서정고'), f + ' 승급 뒤 낸 고1 기록은 고2 에게 붙지 않음');
  ok(s('고2', '서정고', '2026-12-20 10:00', '2027 고등 2학년', '서정고'), f + ' 승급 뒤 같은 학년');
  ok(s('고1', '서정고', undefined, '2027 고등 2학년', '서정고'), f + ' 시각이 없는 기록(어휘)은 한 번 승급까지 인정');
  ok(G.gradePromoN('2026-12-13 23:59') === 1 && G.gradePromoN('2026-12-14 00:01') === 0 || G.gradePromoN('2026-12-13 23:59', Date.parse('2026-12-26')) === 1 && G.gradePromoN('2026-12-14 00:01', Date.parse('2026-12-26')) === 0, f + ' 승급일 12/14 경계');
  ok(G.gradePromoN(old, Date.parse('2027-12-13T00:01:00+09:00')) === 2 && G.gradePromoN(old, Date.parse('2027-12-12T12:00:00+09:00')) === 1, f + ' 2027-12-13 에 한 번 더');
});
console.log('통과', pass, '· 실패', fail); process.exit(fail ? 1 : 0);
