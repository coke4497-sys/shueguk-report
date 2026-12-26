// 수업 기록 창 '아직 등원 전' 판정(crNotYet) — 12월에 적은 '1/9부터'는 내년 1월 (2026-12-26)
const s=require('fs').readFileSync(require('path').join(__dirname,'..','timetable.html'),'utf8');
const f=s.match(/function crNotYet[\s\S]*?\n\}/)[0];
const nameNote=n=>{const m=String(n).match(/\((.+)\)\s*$/);return m?m[1]:''};
eval(f+';globalThis.F=crNotYet');
const T=[['최정우(1/9부터)','2026-12-26',true],['최정우(1/9부터)','2027-01-08',true],['최정우(1/9부터)','2027-01-09',false],['소리엘(12/26부터)','2026-12-26',false],['가(12/28부터)','2026-12-26',true],['가(12/20부터)','2026-12-26',false],['가(12/28부터)','2027-01-03',false],['가(8/23부터)','2026-11-01',false],['가(10/13부터)','2026-10-09',true],['가','2026-12-26',false]];
let ok=0;for(const[n,y,e]of T){const r=F(n,y);console.log(r===e?'통과':'실패',n,y,r);ok+=r===e}console.log(ok+'/'+T.length)
const off = new Function(s.match(/function crOffOf\(x, a\)\{[\s\S]*?\n\}/)[0] + ';return crOffOf')();
const O = [[{off:'1/1부터 등원'},{status:'출석'},''],[{off:'1/1부터 등원'},undefined,'1/1부터 등원'],[{off:'1/1부터 등원'},{status:'결석'},'결석'],[{off:'이 주 빠짐'},{status:'출석'},'이 주 빠짐'],[{off:''},{status:'지각'},'']];
const bad = O.filter(o => off(o[0], o[1]) !== o[2]);
console.log('온 학생 판정 ' + (O.length - bad.length) + '/' + O.length);
process.exit(ok===T.length && !bad.length ? 0 : 1);
