// 출석 현황 — 찍힌 출석 기록은 명단·칸과 상관없이 모두 센다 (2026-12-26 원장님 "출석 현황 화면 고쳐 주세요")
// node tools/as-leftover-test.js
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'timetable.html'), 'utf8');
function grab(n){ const i = html.indexOf('function ' + n + '('); if (i < 0) throw n; let d = 0; for (let k = html.indexOf('{', i);; k++){ if (html[k] == '{') d++; else if (html[k] == '}' && !--d) return html.slice(i, k + 1); } }
global.window = { __ttSpans: {}, __ttRosterLog: {} };
var spanClone = {}, rosterClone = {}, AS_DOW = ['월','화','수','목','금','토','일'], LIST = {}, periods = {};
var asRoster = { '김하나': { school:'화정고', grade:'2027 고등 1학년' }, '박둘': { school:'화정고', grade:'2027 고등 1학년' }, '최셋': {}, '정넷': {}, '한다섯': {} };
function ymdOf(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function asClassList(bk){ return LIST[bk] || []; }
function effBook(){ return '정규'; }
function isJb(){ return false; }
function todayStr(){ return '2026-12-30'; }
function esc(s){ return String(s); }
function exsMdN(d){ return String(d).slice(5); }
eval(['plainName','spansOf','spanAt','spanApply','spanSnapClass','rosterAt','weekClassYmdOf','asClassesAt','asDateOf','asKey','asClassOf','asSlotOf','asSlotTime','asIsNonsul','asIsJikbo','asGrade','labelOf',
  'asRecClass','asCount','asLeftover','asBuild','asExtraCell'].map(grab).join('\n'));
let ok = 0, bad = 0; const t = (c, m) => { c ? ok++ : (bad++, console.log('✗', m)); };
const C = (id, day, start, cls, st, bk) => ({ id, day, start, cls, teacher:'사명', students: st, book: bk || '정규' });
LIST['정규'] = [C('r1','수','5:30','고1 나',['김하나','최셋']), C('r2','일','12:30','고1 가',['김하나']), C('r3','토','3:00','고1 가',[]),
               C('w261220a','일','2:00','직전보강',[]), C('r9','일','8:30','논술B 국어',[])];
LIST['내신'] = [C('n1','수','5:30','고1 확인',[], '내신')];
// 담당이 한 번 바뀐 뒤 지운 반 — 바뀐 날과 지운 날 사이 주에도 있어야 한다
window.__ttSpans['정규'] = { r8: [{ d:'2026-12-10', before:{teacher:'연주'}, after:{teacher:'슈'} }, { d:'2026-12-28', end:true, snap:{ day:'금', start:'8:30', end:'10:00', name:'고2 가', teacher:'슈', roster:'한다섯' } }] };
const A = (student, date, classId, status, memo) => ({ student, date, classId, status, memo: memo || '' });
const weeks = [{ k:'2026-12-16', mon:'2026-12-14', sun:'2026-12-20' }, { k:'2026-12-23', mon:'2026-12-21', sun:'2026-12-27' }];
const reg = { result:'success',
  attend: [A('김하나','2026-12-16','r1','출석'), A('김하나','2026-12-20','w261220a','결석','병결'),
           A('박둘','2026-12-23','r1','결석'), A('박둘','2026-12-20','r9','출석'),
           A('최셋','2026-12-19','r3','지각','5분'), A('정넷','2026-12-18','r7','출석'), A('한다섯','2026-12-25','r8','출석'),
           A('김하나','2026-12-27','r3','출석')],
  onceMoves: [{ student:'김하나', date:'2026-12-20', toId:'w261220a', kind:'주간추가', reason:'직보' }, { student:'최셋', date:'2026-12-19', fromId:'r1', toId:'r3', kind:'1회' }] };
const nae = { result:'success', attend: [A('김하나','2026-12-16','n1','출석')], onceMoves: [] };
const D = asBuild(weeks, reg, nae, [{ result:'success', list:[{ student:'김하나', date:'2026-12-20', classId:'w261220a', plan:'영상보충: 12/22', done:true }] }, null]);
const S = n => D.list.find(x => x.n === n), T = n => [S(n).t.att, S(n).t.late, S(n).t.abs].join();
t(T('김하나') === '2,0,1', "'이 주만' 반 결석을 센다 · 같은 수업이 두 시간표에 찍혀도 한 번 — " + T('김하나'));
const x = S('김하나').wk[0].extra; t(x.length === 1 && x[0].status === '결석' && x[0].memo === '병결' && x[0].done, '이동 줄에 결석·메모·보충이 붙는다');
t(/as-mv2/.test(asExtraCell(S('김하나').wk[0])) && /결석<\/b> \(병결\)/.test(asExtraCell(S('김하나').wk[0])), '보충 및 이동 칸에 결석이 보인다');
t(S('김하나').i.some(i => i.k === '결석' && i.plan), '날짜별 내역에도 결석');
t(T('박둘') === '0,0,1' && S('박둘').wk[1].extra[0].kind === '기록', '그 날 명단에서 빠진 학생(퇴원 당일)의 결석');
t(T('최셋') === '0,1,0' && S('최셋').wk[0].extra.length === 0, '1회 이동해 간 수업 지각 — 세고, 칸에는 한 번만');
t(T('정넷') === '1,0,0' && /수업/.test(asExtraCell(S('정넷').wk[0])), '찾을 수 없는 반의 기록도 센다');
t(T('한다섯') === '1,0,0' && S('한다섯').wk[1].slots[0].length === 1 && !S('한다섯').wk[1].extra.length, '담당이 바뀐 뒤 지운 반도 원래 칸에 보인다');
t(!S('박둘').wk[0].extra.length, '일요일 논술은 세지 않는다');
t(D.list.every(s => [0, 1, 2].every(i => s.w.reduce((a, w) => a + w[i], 0) === [s.t.att, s.t.late, s.t.abs][i])), '주차별 숫자 합 = 학생 합계');
console.log(bad ? `✗ ${bad}건 실패 / ${ok}건 통과` : `✓ ${ok}건 통과`); process.exit(bad ? 1 : 0);
