// 명단 이력 — 퇴원·반 이동으로 빠진 학생이 지난 날짜 화면(주차별·출석 현황)에 그대로 남는지 (2026-12-16)
// node tools/tt-roster-hist-test.js
const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','timetable.html'),'utf8');
function grab(n){const i=html.indexOf('function '+n+'(');if(i<0)throw n;let d=0;for(let k=html.indexOf('{',i);;k++){if(html[k]=='{')d++;else if(html[k]=='}'&&!--d)return html.slice(i,k+1);}}
global.window={__ttSpans:{},__ttRosterLog:{}};
var spanClone={},rosterClone={},AS_DOW=['월','화','수','목','금','토','일'],LIST={};
function ymdOf(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function asClassList(bk){return LIST[bk]||[]}
eval(['plainName','spansOf','spanAt','spanApply','spanSnapClass','rosterAt','weekClassYmdOf','asClassesAt','asDateOf'].map(grab).join('\n'));
let ok=0,bad=0;const t=(c,m)=>{c?ok++:(bad++,console.log('✗',m))};
// 지금 반: n1 수 5:30 (A, B) — C는 12/10 퇴원(빼기), D는 12/8 추가, B는 12/12 영구 이동 n2로
LIST['내신']=[{id:'n1',day:'수',start:'5:30',cls:'고2 확인',students:['A','B(화수)','D']},
              {id:'n2',day:'토',start:'2:00',cls:'고2 화수A',students:['B(화수)']},
              {id:'w261209a',day:'수',start:'5:30',cls:'고2 확인',students:[]}];
window.__ttRosterLog['내신']={
  n1:[{d:'2026-12-08',dir:'in',tok:'D',id:1},{d:'2026-12-10',dir:'out',tok:'C(화수)',id:2},{d:'2026-12-12',dir:'out',tok:'B(화수)',id:3}],
  n2:[{d:'2026-12-12',dir:'in',tok:'B(화수)',id:3}]};
// 지운 반 n9 — 12/14 에 지움(snap: E), E 말고 F는 12/5 퇴원
window.__ttSpans['내신']={n9:[{d:'2026-12-14',end:true,snap:{day:'금',start:'8:30',end:'10:00',name:'고2 백양A',roster:'E'}}]};
window.__ttRosterLog['내신'].n9=[{d:'2026-12-05',dir:'out',tok:'F',id:4}];
const c1=LIST['내신'][0];
t(rosterAt('내신',c1,'2026-12-16','')===c1,'오늘은 지금 명단 그대로(같은 객체)');
const r9=rosterAt('내신',c1,'2026-12-09','').students;
t(r9.includes('C(화수)')&&r9.includes('B(화수)')&&r9.includes('D'),'12/9: 퇴원한 C·옮긴 B 그대로, 12/8 추가한 D 있음 '+r9);
const r2=rosterAt('내신',c1,'2026-12-02','').students;
t(!r2.includes('D')&&r2.includes('C(화수)'),'12/2: D는 아직 없음 '+r2);
t(!rosterAt('내신',LIST['내신'][1],'2026-12-05','').students.includes('B(화수)'),'옮겨 간 반에는 이동 전 날짜에 없음');
t(c1.students.length===3,'원래 명단은 바꾸지 않음');
const wk={mon:'2026-11-30',sun:'2026-12-06'};
const cs=asClassesAt('내신',wk);
const snap=cs.find(c=>c.id==='n9');
t(snap&&snap.students.includes('F')&&snap.students.includes('E'),'지운 반 snap + 그 전 퇴원생(F) 복원');
t(!cs.some(c=>c.id==='w261209a'),"'이 주만' 반은 그 날짜 주에만");
t(asClassesAt('내신',{mon:'2026-12-07',sun:'2026-12-13'}).some(c=>c.id==='w261209a'),"'이 주만' 반은 그 주엔 있음");
t(!asClassesAt('내신',{mon:'2026-12-14',sun:'2026-12-20'}).some(c=>c.id==='n9'),'지운 반은 지운 날 뒤엔 없음');
// 지운 원본 반을 따라가는 '이 주만' 복사본(직전보강) — snap 명단, 그 날짜 기준 (2026-12-16)
eval(grab('syncWeekClassRosters'));
var book='내신', onceMoves=[], weekOnce=[{kind:'주간반이동',fromId:'n9',toId:'w261204a'}];
var classes=[{id:'w261204a',day:'금',start:'6:30',cls:'고2 백양A',book:'내신',students:[]}];
syncWeekClassRosters();
t(classes[0].students.includes('E')&&classes[0].students.includes('F'),'지운 원본 반의 복사본 = snap 명단 + 그 날 전 퇴원생 '+classes[0].students);
console.log(bad?`✗ ${bad}건 실패 / ${ok}건 통과`:`✓ ${ok}건 통과`);process.exit(bad?1:0);
