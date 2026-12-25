// 지필 리포트 자동 배정 — 12월 승급 뒤에도 시험 당시 학년으로 고르는지 (node tools/m-assign-grade-test.js)
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'm.html'), 'utf8');
const a = src.indexOf('function asgGradeDigit('), b = src.indexOf('function renderAutoAssign(');
if (a < 0 || b < a) throw new Error('m.html 자동 배정 함수를 찾지 못했습니다');
const el = { f_title: { value: '' }, f_school: { value: '' }, f_gradeN: { value: '' } };
const S = (name, school, grade) => ({ name, school, grade });
const run = new Function('document', 'ROSTER', src.slice(a, b) + '\nreturn autoAssignSel;');
let ok = 0, ng = 0;
function t(label, title, school, n, roster, want, moved) {
  el.f_title.value = title; el.f_school.value = school; el.f_gradeN.value = n;
  const r = run({ getElementById: id => el[id] }, roster)();
  const got = r.target; const pass = got === want && (moved === undefined || !!r.moved === moved);
  pass ? ok++ : ng++; console.log((pass ? 'ok  ' : 'NG  ') + label + (pass ? '' : ' → ' + got + ' moved=' + r.moved));
}
const R = [S('가', '고양중', '2027 고등 1학년'), S('나', '고양중', '2027 중등 3학년'), S('다', '화수고', '2027 고등 3학년'),
  S('라', '화수고', '2027 고등 2학년'), S('마', '화수중', '2027 고등 1학년'), S('바', '화수고등학교', '2027 고등 1학년'),
  S('사', '화수중', '2027 중등 1학년'), S('아', '화수중', '2027 중등 2학년')];
t('26년 시험 고양중3 = 지금 고1', '26-2-기말-고양중3-국어', '고양중', '3', R, '가', true);
t('26년 시험 화수고2 = 지금 고3', '26-2-기말-화수고2-화법과 언어', '화수고', '2', R, '다', true);
t('26년 시험 화수중3 — 화수고로 진학한 학생은 섞이지 않음', '26-2-기말-화수중3-국어', '화수중', '3', R, '마', true);
t('26년 시험 화수중1 = 지금 중2', '26-2-기말-화수중1-국어', '화수중', '1', R, '아', true);
t('수정 모드 — 제목에서 학교·학년', '26-2-기말-화수고1-공통국어2', '', '', R, '라', true);
t('27년 시험은 지금 학년 그대로', '27-1-중간-화수고2-문학', '화수고', '2', R, '라', false);
t('27년 시험 고1 — 학교 전체 이름', '27-1-중간-화수고1-공통국어1', '화수고', '1', R, '바', false);
t('기간 없는 제목은 지금 학년', '', '화수고', '3', R, '다', false);
const O = [S('자', '화정고', '2026 고등 1학년'), S('차', '화정고', '고1'), S('이동명', '화정고', '2027 고등 2학년'), S('이동명', '서정고', '2027 고등 2학년')];
t('승급 전 표기·연도 없는 표기·동명이인 토큰은 지금 학년 글자', '26-2-기말-화정고1-공통국어2', '화정고', '1', O, '이동명|화정고|2027고등2학년, 자, 차', true);
console.log(`통과 ${ok} · 실패 ${ng}`); process.exit(ng ? 1 : 0);
