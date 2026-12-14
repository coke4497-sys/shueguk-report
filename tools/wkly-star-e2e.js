// 주간 과제(wkly) 별 — 학생 페이지 별 조각·91% 별(106 rv, wkly-star.js) + 슈퍼스타 관리 computeRanking. LC_ALL=C.UTF-8 NODE_PATH=$(npm root -g) node tools/wkly-star-e2e.js
// (틀은 hwork-star-stop-e2e.js) H WORK 별 +1 중지(2026-11-22) — 학생 페이지 별 집계가 11/21까지 낸 H WORK 만 세는지(091 ts 기준, ts 없으면 옛 제출로 셈). LC_ALL=C.UTF-8 NODE_PATH=$(npm root -g) node tools/hwork-star-stop-e2e.js
const { chromium } = require('playwright');
const path = require('path'), http = require('http'), fs = require('fs');
const root = require('path').resolve(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, m){ if (c){ pass++; console.log('✓', m); } else { fail++; console.log('✗', m); } }
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/javascript' });
  r.end(fs.readFileSync(f));
});
const me = { student_id:'12345678', name:'박보검', school:'화정고', grade:'2026 고등 2학년', enrolled:'재원', class_a:'수5:30', class_b:'', naeshin_a:'수5:30', naeshin_b:'목5:30', code:'tok-park', teacher:'이현지' };
function bundle(hw, asg){
  return { found:true, me, share_count:1, name_dup_count:1, notices:[], notice_reads:[], star_bonus:[], hwcheck:[], submissions:[], exams:[], exam_questions:[],
    clinic_settings:[], gramma_results:[], gramma_sets:[], review_done:[], smock_entries:[], avail_responses:[], signup_settings:[], mock_signups:[], voca_results:[], hwork_submissions:hw, hwork_homeworks:[], assignments:asg||[], config:[] };
}
(async () => {
  await new Promise(res => srv.listen(0, res));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const br = await chromium.launch();
  async function run(hw, asg){
    const ctx = await br.newContext(); const pg = await ctx.newPage();
    await pg.route(/supabase\.co\/rest\/v1\//, rt => rt.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    await pg.route(/supabase\.co\/rest\/v1\/rpc\/student_bundle/, rt => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(bundle(hw, asg)) }));
    await pg.route(/script\.google/, rt => { const m = rt.request().url().match(/callback=([^&]+)/); const payload = { result:'error', message:'x' };
      if (m) return rt.fulfill({ status:200, contentType:'text/javascript', body: m[1] + '(' + JSON.stringify(payload) + ')' }); rt.fulfill({ status:200, contentType:'application/json', body: JSON.stringify(payload) }); });
    await pg.route(/fonts\.|coke4497-sys\.github\.io/, rt => rt.fulfill({ status: 200, body: '' }));
    await pg.goto(base + '/s.html?key=tok-park'); await pg.waitForTimeout(1500);
    const r = await pg.evaluate(() => ({ total: STATE.stars && STATE.stars.total, hwork: STATE.stars && STATE.stars.breakdown && STATE.stars.breakdown.hwork, label: (document.body.innerText.match(/H-work 과제[^\n]*/) || [''])[0],
      wk: STATE.stars && STATE.stars.breakdown && STATE.stars.breakdown.wkly, card: (document.querySelector('.st-wk')||{}).innerText || '',
      src: (document.body.innerText.match(/주간 과제 91% 달성[^\n]*/) || [''])[0] }));
    await ctx.close(); return r;
  }
  const W = (d, u) => 'wkly shueguk 고2 1호 · DAY0' + d + ' · 0' + u + ' 과제';
  const asg = []; for (let d = 1; d <= 5; d++) for (let u = 1; u <= 2; u++) asg.push({ seq: asg.length + 1, tool:'H WORK', item:'이수경 / ' + W(d, u), type:'학년', target:'고2', date:'2026-12-16', due:'' });
  const sub = (code, rv) => ({ teacher:'이수경', code, name:'박보검', school:'화정고', grade:'고2', ts:'2026-12-17 10:00', rv });
  const codes = asg.map(a => a.item.split(' / ')[1]);
  let r = await run(codes.slice(0, 5).map(c => sub(c, true)).concat([sub(codes[5], false)]), asg);
  ok(r.wk === 0 && r.total === 0, '5/10 끝냄(50%) — 별 없음: ' + JSON.stringify([r.wk, r.total]));
  ok(/별 조각 2 \/ 5/.test(r.card) && /DAY01/.test(r.card) && /5 \/ 10개/.test(r.card) && /10개를 끝내면/.test(r.card), '조각 2/5 · 5/10 · 10개 안내: ' + r.card.replace(/\n/g, ' '));
  r = await run(codes.slice(0, 9).map(c => sub(c, true)), asg);
  ok(r.wk === 0 && /별 조각 4 \/ 5/.test(r.card), '9/10 끝냄(90%) — 91% 아래라 별 없음: ' + JSON.stringify([r.wk, r.total]));
  r = await run(codes.map(c => sub(c, true)), asg);
  ok(r.wk === 1 && r.total === 1, '10/10 끝냄(100%) — 별 +1: ' + JSON.stringify([r.wk, r.total]));
  ok(/별 완성/.test(r.card) && /주간 과제 91% 달성/.test(r.src), '별 완성 표시·별 내역 줄: ' + r.src);
  r = await run(codes.slice(0, 9).map(c => sub(c, false)), asg);
  ok(r.wk === 0, '제출만 하고 오답하기를 안 끝내면 별 없음');
  r = await run(codes.map(c => sub(c, true)), asg.map(a => Object.assign({}, a, { target:'고1' })));
  ok(r.wk === 0 && !r.card, '배정 대상이 아니면 칸도 별도 없음');
  r = await run(codes.map(c => ({ teacher:'이수경', code:c, name:'박보검', school:'화정고', grade:'고2', ts:'2026-12-17', got: 10, total: 10 })), asg);
  ok(r.wk === 1, 'rv 칸이 없어도(106 전) 만점이면 끝낸 것으로 셈');
  await br.close(); srv.close();
  console.log('통과', pass, '· 실패', fail); process.exit(fail ? 1 : 0);
})();
