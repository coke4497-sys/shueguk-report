// 주간 과제 별 — 슈퍼스타 관리 computeRanking(배정 풀기·끝낸 과제·85%) 검증. LC_ALL=C.UTF-8 NODE_PATH=$(npm root -g) node tools/wkly-star-rank-e2e.js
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
    { student_id:'3', name:'이바다', school:'능곡고', grade:'2026 고등 1학년', enrolled:'재원', code:'a3' }],
  hwork_submissions: [].concat(
    codes.slice(0, 9).map((c, i) => ({ id:i+1, ts:'2026-12-17 10:0' + i, teacher:'이수경', code:c, name:'박보검', school:'화정고', grade:'고2', review_at:'2026-12-17 11:00' })),
    codes.slice(0, 8).map((c, i) => ({ id:20+i, ts:'2026-12-17 10:00', teacher:'이수경', code:c, name:'김하늘', school:'화정고', grade:'고2', got:5, total:5 })),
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
  ok(by['박보검'] && by['박보검'][1] === 1 && by['박보검'][2] === 1, '9/10 끝냄 → 주간 별 1: ' + JSON.stringify(by['박보검']));
  ok(by['김하늘'] && by['김하늘'][1] === 0, '8/10(만점 8개) = 80% → 별 없음: ' + JSON.stringify(by['김하늘']));
  ok(by['이바다'] && by['이바다'][1] === 0, '배정 대상(고2)이 아니면 별 없음: ' + JSON.stringify(by['이바다']));
  const src = await pg.evaluate(() => document.documentElement.innerHTML.indexOf("'주간 과제 85% 달성'") >= 0);
  ok(src, '별 내역 목록에 주간 과제 줄');
  await br.close(); srv.close();
  console.log('통과', pass, '· 실패', fail); process.exit(fail ? 1 : 0);
})();
