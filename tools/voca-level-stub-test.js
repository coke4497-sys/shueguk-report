/* 어휘 테스트 중등/고등 분리(2026-12-16) 왕복 검증 — 가짜 시트로 backend-createReport.gs를 그대로 실행.
 * 실행: node tools/voca-level-stub-test.js */
const stub = require('./tt-twin-stub');
let n = 0, bad = 0;
function ok(c, label) { n++; if (!c) { bad++; console.error('  ✗', label); } else console.log('  ✓', label); }
const F = stub.fns;
const PW = F.TEACHER_PW;
const ss = () => SpreadsheetApp.getActiveSpreadsheet();
stub.mkSheet('설정', [['항목', '값'], ['어휘 테스트', '열림'], ['어휘 주차', '7']]);
function status(g){ return stub.J(F.doGet({ parameter: { action: 'vocaStatus', grade: g || '' } })); }
function set(p){ return stub.J(F.doGet({ parameter: Object.assign({ pw: PW }, p) })); }

/* 1) 급 항목이 없으면 공통 값 */
let s = status('고1');
ok(s.open === true && s.week === 7, '급 항목 없음 → 공통 값(열림·7주차)');
ok(s.levels && s.levels['중등'].week === 7 && s.levels['고등'].week === 7, 'levels 둘 다 공통 값');
ok(F.vocaLevel_('고1') === '고등' && F.vocaLevel_('2027 중등 2학년') === '중등' && F.vocaLevel_('h1') === '고등' && F.vocaLevel_('m2') === '중등' && F.vocaLevel_('') === '' && F.vocaLevel_('중등') === '중등', 'vocaLevel_ — 학년 글·학년 코드·급 이름');

/* 2) 고등만 8주차로, 중등은 끄기 */
ok(set({ action: 'setVocaWeek', level: '고등', w: '8' }).week === 8, '고등 주차 8 저장');
ok(set({ action: 'setVoca', level: '중등', open: '0' }).open === false, '중등 끄기');
s = status('고2'); ok(s.open === true && s.week === 8, '고등 학생 → 열림·8주차');
s = status('중3'); ok(s.open === false && s.week === 7, '중등 학생 → 꺼짐·주차는 공통 7');
s = status('');    ok(s.open === true && s.week === 7, '학년 없음 → 공통 값 그대로');
ok(s.levels['고등'].week === 8 && s.levels['중등'].open === false, 'levels에 급별 값');
const cfg = stub.SHEETS['설정'].map(r => r[0] + '=' + r[1]);
ok(cfg.includes('어휘 주차 고등=8') && cfg.includes('어휘 테스트 중등=중단') && cfg.includes('어휘 테스트=열림') && cfg.includes('어휘 주차=7'), "설정 탭: 급 항목 추가, 공통 항목은 그대로");

/* 3) level 없이 저장하면 옛날처럼 공통 항목 (옛 화면 호환) */
ok(set({ action: 'setVocaWeek', w: '9' }).week === 9, '공통 주차 9');
ok(status('중1').week === 9 && status('고1').week === 8, '중등은 공통 9를 따라가고 고등은 8 유지');

/* 4) 비밀번호 없으면 거절 */
ok(stub.J(F.doGet({ parameter: { action: 'setVoca', level: '고등', open: '0' } })).result === 'error', '비밀번호 없는 저장 거절');

/* 5) 설정 로그에 급 항목 이름으로 남음 */
const log = (stub.SHEETS['설정로그'] || []).map(r => r[1] + '=' + r[2]);
ok(log.includes('어휘 주차 고등=8') && log.includes('어휘 테스트 중등=중단'), '설정로그에 급 항목 기록');

console.log(bad ? `\n실패 ${bad}/${n}` : `\n전체 통과 (${n}건)`);
process.exit(bad ? 1 : 0);
