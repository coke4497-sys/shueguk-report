// 주간 과제 별 — 슈퍼스타 관리 computeRanking(배정 풀기·끝낸 과제·91%) + 형제 번호 공유(학교 다른 기록 잇지 않음) 검증. LC_ALL=C.UTF-8 NODE_PATH=$(npm root -g) node tools/wkly-star-rank-e2e.js
const { chromium } = require('playwright');
const path = require('path'), http = require('http'), fs = require('fs');
const root = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, m){ if (c){ pass++; console.log('✓', m); } else { fail++; console.log('✗', m); } }
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/javascript' });
  r.end(fs.readFileSync(f));
});
const W = (d, u) => 'wkly shueguk 고2 1호 · DAY0' + d + ' · 0' + u;
const codes = []; for (let d = 1; d <= 5; d++) for (let u = 1; u <= 2; u++) codes.push(W(d, u));
const T = {
  students: [
    { student_id:'1', name:'박보검', school:'화정고', grade:'2026 고등 2학년', enrolled:'재원', code:'a1' },
    { student_id:'2', name:'김하늘', school:'화정고', grade:'2026 고등 2학년', enrolled:'재원', code:'a2' },
    { student_id:'3', name:'이바다', school:'능곡고', grade:'2026 고등 1학년', enrolled:'재원', code:'a3' },
    { student_id:'99', name:'백서이', school:'무원고', grade:'2026 고등 1학년', enrolled:'재원', code:'a4' },
    { student_id:'99', name:'백소이', school:'백양고', grade:'2026 고등 3학년', enrolled:'졸업', code:'a5' },
    { student_id:'77', name:'최가람', school:'화정고', grade:'2026 고등 2학년', enrolled:'재원', code:'a6' }],
  omr_responses: [
    { id:1, submitted_at:'2026-10-01 10:00', student_id:'99', name:'백소이', school:'백양고', exam:'r1', grade:'3' },
    { id:2, submitted_at:'2026-10-08 10:00', student_id:'99', name:'백소이', school:'백양고', exam:'r2', grade:'3' },
    { id:3, submitted_at:'2026-10-08 10:00', student_id:'77', name:'최가람', school:'화정고', exam:'r2', grade:'2' },
    { id:4, submitted_at:'2026-10-09 10:00', student_id:'77', name:'최가람A', school:'다른고', exam:'r3', grade:'1' }],
  hwork_submissions: [].concat(
    codes.map((c, i) => ({ id:i+1, ts:'2026-12-17 10:0' + i, teacher:'이수경', code:c, name:'박보검', school:'화정고', grade:'고2', review_at:'2026-12-17 11:00' })),
    codes.slice(0, 9).map((c, i) => ({ id:20+i, ts:'2026-12-17 10:00', teacher:'이수경', code:c, name:'김하늘', school:'화정고', grade:'고2', got:5, total:5 })),
    codes.map((c, i) => ({ id:40+i, ts:'2026-12-17 10:00', teacher:'이수경', code:c, name:'이바다', school:'능곡고', grade:'고1', review_at:'x' }))),
  assignments: codes.map((c, i) => ({ seq:i+1, tool:'H WORK', item:'이수경 / ' + c, type:'학년', target:'고2' }))
};
(async () => {
  await new Promise(res => srv.listen(0, res));
  const br = await chromium.launch(); const pg = await br.newPage();
  await pg.addInitScript(() => { localStorage.setItem('shueguk_teacher_session_v2', JSON.stringify({ access_token:'x', refresh_token:'y', expires_at: Date.now()/1000 + 3600, user:{ id:'u' } })); });
  await pg.route(/supabase\.co\/rest\/v1\/([a-z_]+)/, rt => {
    const t = rt.request().url().match(/rest\/v1\/([a-z_]+)/)[1];
    const fr = (rt.request().headers()['range'] || '0-').split('-')[0];
    rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fr === '0' ? (T[t] || []) : []) });
  });
  await pg.route(/script\.google|fonts\.|coke4497-sys\.github\.io/, rt => rt.fulfill({ status: 200, body: '' }));
  await pg.goto('http://127.0.0.1:' + srv.address().port + '/superstar.html'); await pg.waitForTimeout(800);
  const out = await pg.evaluate(() => window.__sbComputeRanking().then(r => r.map(x => [x.name, x.breakdown.wkly, x.total])));
  const by = Object.fromEntries(out.map(x => [x[0], x]));
  ok(by['박보검'] && by['박보검'][1] === 1 && by['박보검'][2] === 1, '10/10 끝냄 → 주간 별 1: ' + JSON.stringify(by['박보검']));
  ok(by['김하늘'] && by['김하늘'][1] === 0, '9/10(만점 9개) = 90% → 91% 아래라 별 없음: ' + JSON.stringify(by['김하늘']));
  ok(by['이바다'] && by['이바다'][1] === 0, '배정 대상(고2)이 아니면 별 없음: ' + JSON.stringify(by['이바다']));
  ok(by['백서이'] && by['백서이'][2] === 0, '졸업한 언니(같은 학부모님 번호·다른 학교)의 실전 모의고사를 붙이지 않음: ' + JSON.stringify(by['백서이']));
  ok(by['최가람'] && by['최가람'][2] === 1, '번호만 맞고 학교·학년이 다른 기록은 잇지 않음(번호+이름 1건만): ' + JSON.stringify(by['최가람']));
  const src = await pg.evaluate(() => document.documentElement.innerHTML.indexOf("'주간 과제 91% 달성'") >= 0);
  ok(src, '별 내역 목록에 주간 과제 줄');
  await br.close(); srv.close();
  console.log('통과', pass, '· 실패', fail); process.exit(fail ? 1 : 0);
})();
