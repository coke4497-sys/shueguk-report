#!/usr/bin/env node
/* 입학 상담 신청서(consult.html) 검사 — 2026-12-08 PR #778·#779 Codex 검토
 *   LC_ALL=C.UTF-8 NODE_PATH=$(npm root -g) node tools/consult-e2e.js
 * 가짜 수파베이스(consult_apply)로 보내기 성공·실패, 홈페이지 넣기(?embed=1)의 높이 알림(늘어날 때·줄어들 때),
 * 대기 슈스 입학상담 창의 문의 경로에 '상담 신청서'가 있는지 본다. */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const PARENT = '<!doctype html><meta charset="utf-8"><body style="margin:0"><iframe id="f" src="/consult.html?embed=1" style="width:420px;height:300px;border:0"></iframe>' +
  '<script>window.H=[];addEventListener("message",function(e){if(e.data&&e.data.shuegukConsultH){H.push(e.data.shuegukConsultH);document.getElementById("f").style.height=e.data.shuegukConsultH+"px";}});</script>';
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/__parent.html'){ res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' }); return res.end(PARENT); }
  const f = path.join(ROOT, u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const port = srv.address().port, base = 'http://127.0.0.1:' + port;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c){ pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (x ? ' — ' + x : '')); } };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 420, height: 900 } });
  let mode = 'ok', bodies = [];
  await ctx.route(/fonts\.g/, r => r.abort());
  await ctx.route(/supabase\.co\/rest\/v1\/rpc\/consult_apply/, r => {
    bodies.push(JSON.parse(r.request().postData() || '{}'));
    if (mode === 'ok') return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"id":1}' });
    return r.fulfill({ status: 400, contentType: 'application/json', body: '{"message":"too_many"}' });
  });
  async function fill(pg){
    await pg.fill('#name', '시험학생'); await pg.selectOption('#school', '화정중'); await pg.selectOption('#grade', '중3');
    await pg.fill('#pp', '01012345678'); await pg.fill('#when', '수요일 5시 이후');
  }
  /* ① 보내기 성공 */
  let pg = await ctx.newPage();
  await pg.goto(base + '/consult.html');
  await pg.click('#go'); await pg.waitForTimeout(150);
  ok('빈 칸이면 보내지 않고 안내', bodies.length === 0 && /학생 이름/.test(await pg.textContent('#msg')));
  await fill(pg); await pg.click('#go');
  await pg.waitForSelector('#done:not([hidden])', { timeout: 5000 }).catch(() => {});
  ok('성공하면 접수 완료 화면', await pg.evaluate(() => !document.getElementById('done').hidden && document.getElementById('form').hidden));
  const p = (bodies[0] || {}).p || {};
  ok('보낸 내용 — 이름·학교·학년·연락처·시간', p.name === '시험학생' && p.school === '화정중' && p.grade === '중3' && p.phone_parent === '010-1234-5678' && p.when === '수요일 5시 이후', JSON.stringify(p));
  await pg.close();
  /* ② 실패(하루 3건 넘음) */
  mode = 'many'; bodies = [];
  pg = await ctx.newPage(); await pg.goto(base + '/consult.html'); await fill(pg); await pg.click('#go');
  await pg.waitForFunction(() => /이미 신청/.test(document.getElementById('msg').textContent), null, { timeout: 5000 }).catch(() => {});
  ok('실패하면 안내 · 버튼 다시 켜짐 · 신청서 그대로', /이미 신청/.test(await pg.textContent('#msg')) && !(await pg.$eval('#go', e => e.disabled)) && await pg.evaluate(() => document.getElementById('done').hidden));
  await pg.close();
  /* ③ 홈페이지 넣기 — 높이가 늘고 줄어든다 */
  mode = 'ok';
  pg = await ctx.newPage(); await pg.goto(base + '/__parent.html');
  await pg.waitForFunction(() => window.H.length > 0, null, { timeout: 5000 });
  await pg.waitForTimeout(300);
  const fr = pg.frame({ url: /consult\.html/ });
  const h0 = await pg.evaluate(() => H[H.length - 1]);
  await fr.selectOption('#school', '__other'); await pg.waitForTimeout(300);
  const h1 = await pg.evaluate(() => H[H.length - 1]);
  await fr.selectOption('#school', '화정중'); await pg.waitForTimeout(300);
  const h2 = await pg.evaluate(() => H[H.length - 1]);
  ok('다른 학교 칸을 열면 높이가 늘고 닫으면 다시 줄어든다', h1 > h0 && h2 < h1 && Math.abs(h2 - h0) <= 2, JSON.stringify([h0, h1, h2]));
  await fill(fr); await fr.click('#go');
  await fr.waitForSelector('#done:not([hidden])', { timeout: 5000 }).catch(() => {});
  await pg.waitForTimeout(300);
  const h3 = await pg.evaluate(() => H[H.length - 1]);
  ok('접수 완료 화면으로 바뀌면 높이가 줄어든다', h3 < h2, JSON.stringify([h2, h3]));
  await pg.close();
  /* ④ 대기 슈스 입학상담 창 — 문의 경로 목록에 '상담 신청서' */
  const ss = fs.readFileSync(path.join(ROOT, 'superstar.html'), 'utf8');
  const m = /var WT_CS_VIA\s*=\s*(\[[^\]]*\])/.exec(ss);
  ok("대기 슈스 문의 경로 목록에 '상담 신청서'", m && JSON.parse(m[1].replace(/'/g, '"')).indexOf('상담 신청서') >= 0, m && m[1]);
  await b.close(); srv.close();
  console.log(fail ? '✗ ' + fail + '건 실패 / ' + pass + '건 통과' : '✓ ' + pass + '건 통과');
  process.exit(fail ? 1 : 0);
})();
