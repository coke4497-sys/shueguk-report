#!/usr/bin/env node
/* 학생 페이지 — 2027 시간표 미리 보기(2026-12-12, 110 plan27_mine) 검증.
 *   LC_ALL=C.UTF-8 NODE_PATH=$(npm root -g) node tools/p27-mine-e2e.js [캡처 폴더]
 * 가짜 plan27_mine 응답으로 내 수업 정보 카드의 '2027 시간표 · 12/14(월)부터' 표와 지금 시간표 표기, 12/14부터 숨김을 본다. */
const path = require('path'), fs = require('fs'), http = require('http');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..'), SHOT = process.argv[2] || '';
let pass = 0, fail = 0;
const ok = (m, c, x) => { c ? (pass++, console.log('  ✓ ' + m)) : (fail++, console.log('  ✗ ' + m + (x ? ' ' + x : ''))); };
const PLANS = { '27전체-정규': { ga: 'hj-g01', na: 'hj-n03', classes: [
    { id: 'hj-g01', part: '가', day: '수', start: '5:30', end: '7:00', center: '화정센터' },
    { id: 'hj-n03', part: '나', day: '토', start: '11:00', end: '12:30', center: '화정센터' }] },
  '27전체-내신': { ga: 'Nhj-g01', na: '', classes: [{ id: 'Nhj-g01', part: '가', day: '수', start: '5:30', end: '7:00', center: '화정센터' }] } };
(async () => {
  const srv = await new Promise(res => { const s = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, ''));
    fs.readFile(f, (e, b) => e ? (r.writeHead(404), r.end()) : (r.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8' }), r.end(b)));
  }).listen(0, () => res(s)); });
  const port = srv.address().port;
  const br = await chromium.launch();
  const run = async (when) => {
    const ctx = await br.newContext({ viewport: { width: 420, height: 900 } });
    const pg = await ctx.newPage();
    await pg.clock.setFixedTime(new Date(when));
    let perr = 0; pg.on('pageerror', e => { perr++; console.log('  ✗ pageerror', e.message); });
    const calls = [];
    await pg.route('**/*', rt => {
      const u = rt.request().url();
      if (u.startsWith('http://127.0.0.1:' + port)) return rt.continue();
      const m = /\/rest\/v1\/rpc\/(\w+)/.exec(u);
      const json = o => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
      if (m) calls.push({ fn: m[1], p: (JSON.parse(rt.request().postData() || '{}').p) || {} });
      if (m && m[1] === 'plan27_mine') return json({ ok: true, plans: PLANS, from: '2026-12-14' });
      if (m) return json({ ok: false });
      return rt.fulfill({ status: 204, body: '' });
    });
    await pg.goto('http://127.0.0.1:' + port + '/s.html', { waitUntil: 'domcontentloaded' });
    await pg.waitForTimeout(300);
    await pg.evaluate(() => {
      KEY = 'tok-new'; IS_ID = false;
      STATE.info = { name: '김신입', school: '화정중', grade: '2026 중등 3학년', id: '12345678', classA: '토6:00', checkup: '' };
      STATE.notices = []; STATE.analyses = []; STATE.homework = []; STATE.lhist = []; STATE.ahist = []; STATE.review = []; STATE.plan = null;
      STATE.smock = { grade: '중3', open: [], entries: [] }; STATE.stars = { total: 0, breakdown: {} };
      renderHub();
    });
    await pg.waitForTimeout(500);
    const r = await pg.evaluate(() => ({ t: $('infoCard').textContent.replace(/\s+/g, ' '), shown: $('infoCard').style.display, p27: !!document.querySelector('#infoCard .p27') }));
    return { pg, ctx, r, calls, perr };
  };
  console.log('① 12/12 — 2027 시간표 보임');
  let a = await run('2026-12-12T03:00:00Z');
  ok('plan27_mine 을 접근코드로', a.calls.some(c => c.fn === 'plan27_mine' && c.p.key === 'tok-new'));
  ok('2027 시간표 상자', a.r.p27 && /2027 시간표 12\/14\(월\)부터/.test(a.r.t), a.r.t);
  ok('정규 가·나 — 요일 시각·센터', /가 수업수 5:30~7:00화정센터/.test(a.r.t) && /나 수업토 11:00~12:30/.test(a.r.t), a.r.t);
  ok('내신 — 가 수업', /내신 기간 시간표.*가 수업수 5:30~7:00/.test(a.r.t));
  ok('지금 시간표는 12/13까지로', /지금 정규 시간표 · 12\/13까지/.test(a.r.t) && /정규 수업토6:00/.test(a.r.t), a.r.t);
  ok('페이지 오류 없음', a.perr === 0);
  if (SHOT){ fs.mkdirSync(SHOT, { recursive: true }); await a.pg.locator('#infoCard').screenshot({ path: path.join(SHOT, 'p27-mine.png') }); }
  await a.ctx.close();
  console.log('② 12/14 — 숨김');
  let b = await run('2026-12-14T03:00:00Z');
  ok('12/14부터는 2027 상자 없음·조회 안 함', !b.r.p27 && !b.calls.some(c => c.fn === 'plan27_mine') && /정규 기간 시간표/.test(b.r.t), b.r.t);
  await b.ctx.close();
  await br.close(); srv.close();
  console.log((fail ? '실패 ' + fail : '모두 통과') + ' / ' + (pass + fail) + '건');
  process.exit(fail ? 1 : 0);
})();
