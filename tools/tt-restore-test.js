#!/usr/bin/env node
/* 편집 도구 [반 되살리기] (timetable.html, 2026-12-08 원장님 "되살리기 버튼")
 *   NODE_PATH=$(npm root -g) LC_ALL=C.UTF-8 node tools/tt-restore-test.js
 * ① 목록: 반삭제 기록 중 지금 없는 반만(같은 반은 최근 것 하나, w* 제외), snap 이 있으면 요일·시간·담당·센터
 * ② 되살리기: 같은 반ID로 POST(명단 빈 값) · 적용일 변경 end 기록만 지움(before/after 는 남김) · 반추가 기록 · 시트 사본
 * ③ 그 ID를 다른 반이 쓰고 있으면 새 반ID, end 기록은 건드리지 않음
 * ④ snap 없는 옛 기록: 요일·시작만 채워지고 나머지는 빈 칸 */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const srv = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': (/\.js$/.test(f) ? 'text/javascript' : 'text/html') + ';charset=utf-8' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const port = srv.address().port;
const spec = (t, o) => t + '\n#spec ' + JSON.stringify(o);
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log('  ✗ ' + n + (x ? ' — ' + x : '')); } };

(async () => {
  const b = await chromium.launch();
  async function open(classes){
    const writes = [], legacy = [];
    const DEL = [
      { id: 50, at: '2026-12-05T11:00:00+09:00', from_class_id: 'r107', from_class: '논술B 수학', reason: '수업 종료', author: '클로슈' },
      { id: 40, at: '2026-11-01T11:00:00+09:00', from_class_id: 'r090', from_class: '고2 가 (토2:00)', reason: '', author: '김지원' },
      { id: 30, at: '2026-10-01T11:00:00+09:00', from_class_id: 'r107', from_class: '옛 검증 반 (수1:00)', reason: '', author: '' },
      { id: 20, at: '2026-10-01T10:00:00+09:00', from_class_id: 'w261001a', from_class: '이 주만 (수1:00)', reason: '', author: '' },
      { id: 10, at: '2026-09-01T10:00:00+09:00', from_class_id: 'r01', from_class: '고1 가 (수5:30)', reason: '', author: '' }];
    const SPANS = [
      { id: 61, book: '정규', from_class_id: 'r107', apply_date: '2026-11-21', reason: spec('종료', { end: true, snap: { day: '수', start: '8:30', end: '10:00', location: '정리정독', teacher: '언호', name: '논술B 수학', roster: '김선우' } }) },
      { id: 62, book: '정규', from_class_id: 'r107', apply_date: '2026-10-01', reason: spec('담당 변경', { before: { teacher: '슈' }, after: { teacher: '언호' } }) }];
    const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, timezoneId: 'Asia/Seoul' });
    await ctx.route(/fonts\.g/, r => r.abort());
    await ctx.route(/script\.google\.com|googleusercontent/, r => {
      try { legacy.push(JSON.parse(r.request().postData() || 'null')); } catch (e) {}
      r.fulfill({ status: 200, contentType: 'application/json', body: '{"result":"success"}' });
    });
    await ctx.route(/supabase\.co/, r => {
      const req = r.request(), u = decodeURIComponent(req.url()), m = req.method();
      const json = (x, st) => r.fulfill({ status: st || 200, contentType: 'application/json', body: JSON.stringify(x) });
      if (/\/auth\/v1\/token/.test(u)) return json({ access_token: 't', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u' } });
      if (m !== 'GET'){
        let body = null; try { body = JSON.parse(req.postData() || 'null'); } catch (e) {}
        writes.push({ m, u: u.replace(/^.*\/rest\/v1/, ''), body });
        return json([], 201);
      }
      if (/\/tt_classes/.test(u)) return json(classes.filter(c => /book=eq\.정규/.test(u) ? c.book === '정규' : true));
      if (/\/tt_log/.test(u)){
        if (/kind=eq\.반삭제/.test(u)) return json(DEL);
        if (/kind=eq\.적용일변경/.test(u)) return json(/from_class_id=eq\.r107/.test(u) ? SPANS : (/book=eq\.정규/.test(u) ? SPANS : []));
        return json([]);
      }
      return json([]);
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log('PAGE ERROR', e.message));
    await page.addInitScript(() => {
      sessionStorage.setItem('tt_mode', 'all'); sessionStorage.setItem('tt_book', '정규');
      sessionStorage.setItem('tt_chopen', '0'); sessionStorage.setItem('tt_vmopen', '0'); sessionStorage.setItem('tt_editopen', '1');
    });
    await page.goto('http://127.0.0.1:' + port + '/timetable.html');
    await page.waitForSelector('#e-restore', { state: 'attached', timeout: 30000 });
    await page.waitForTimeout(800);
    return { page, ctx, writes, legacy };
  }
  const CUR = [{ class_id: 'r01', book: '정규', day: '수', start_time: '5:30', end_time: '7:00', location: '본원', teacher: '현정', name: '고1 가', roster: '가나', kind: '' }];

  /* ① 목록 */
  let { page, ctx, writes, legacy } = await open(CUR);
  ok('편집 도구에 [반 되살리기]', await page.$eval('#e-restore', e => e.textContent.trim() === '반 되살리기'));
  await page.evaluate(() => openRestoreClass());
  await page.waitForSelector('.rs-row', { timeout: 10000 });
  const rows = await page.$$eval('.rs-row', e => e.map(x => x.textContent));
  ok('목록 두 줄(r107 최근 것·r090, w*·지금 있는 r01 제외)', rows.length === 2, JSON.stringify(rows));
  ok('r107 줄은 snap 값', /논술B 수학/.test(rows[0]) && /수 8:30~10:00/.test(rows[0]) && /언호T · 정리정독/.test(rows[0]) && /클로슈/.test(rows[0]), rows[0]);
  ok('r090 줄은 기록 글에서 요일·시작', /고2 가/.test(rows[1]) && /토 2:00/.test(rows[1]), rows[1]);

  /* ② 같은 ID로 되살리기 */
  await page.click('[data-rs="0"]');
  await page.waitForSelector('#nc-cls');
  ok('폼에 snap 값', await page.evaluate(() => $('nc-cls').value === '논술B 수학' && $('nc-day').value === '수' && $('nc-teacher').value === '언호' && $('nc-loc').value === '정리정독' && mins($('nc-start').value) === mins('8:30')));
  ok('지울 때 명단 안내', /김선우/.test(await page.textContent('#modal-box')));
  await page.click('#modal-box button.primary');
  for (let i = 0; i < 40 && !writes.some(w => w.m === "POST" && /\/tt_log/.test(w.u)); i++) await page.waitForTimeout(250);
  const post = writes.find(w => w.m === 'POST' && /^\/tt_classes/.test(w.u));
  ok('같은 반ID·빈 명단으로 POST', post && post.body.class_id === 'r107' && post.body.roster === '' && post.body.teacher === '언호' && post.body.end_time === '밤10:00', JSON.stringify(post && post.body));
  const del = writes.find(w => w.m === 'DELETE' && /\/tt_log/.test(w.u));
  ok('end 기록만 지움(61, 62 남김)', del && /id=in\.\(61\)/.test(del.u), del && del.u);
  const lg = writes.find(w => w.m === 'POST' && /\/tt_log/.test(w.u));
  ok('반추가 기록', lg && lg.body.kind === '반추가' && lg.body.to_class_id === 'r107' && /되살리기/.test(lg.body.reason), JSON.stringify(lg && lg.body));
  await page.waitForTimeout(500);
  const lc = legacy.find(x => x && x.action === 'timetableAddClass');
  ok('시트 사본에 같은 ID', lc && lc.id === 'r107', JSON.stringify(lc));
  await ctx.close();

  /* ③ ID가 쓰이는 중이면 새 ID */
  ({ page, ctx, writes } = await open(CUR.concat([{ class_id: 'r107', book: '정규', day: '목', start_time: '5:30', end_time: '7:00', location: '본원', teacher: '슈', name: '다른 반', roster: '', kind: '' }])));
  await page.evaluate(() => openRestoreClass());
  await page.waitForSelector('#modal-box h3');
  await page.waitForTimeout(800);
  const rows3 = await page.$$eval('.rs-row', e => e.map(x => x.textContent));
  ok('지금 있는 r107 은 목록에서 빠짐', rows3.length === 1 && /고2 가/.test(rows3[0]), JSON.stringify(rows3));
  const r3 = await page.evaluate(() => new Promise(res => post({ action: 'timetableRestoreClass', book: '정규', classId: 'r107', day: '수', start: '8:30', end: '10:00', loc: '정리정독', teacher: '언호', cls: '논술B 수학' }, '', res)));
  ok('새 반ID r108', r3 && r3.result === 'success' && r3.id === 'r108' && r3.sameId === false, JSON.stringify(r3));
  ok('새 ID면 end 기록 안 지움', !writes.some(w => w.m === 'DELETE'));
  await ctx.close();

  /* ④ snap 없는 옛 기록 */
  ({ page, ctx } = await open(CUR));
  await page.evaluate(() => openRestoreClass());
  await page.waitForSelector('.rs-row');
  await page.click('[data-rs="1"]');
  await page.waitForSelector('#nc-cls');
  ok('옛 기록: 이름·요일·시작만', await page.evaluate(() => $('nc-cls').value === '고2 가' && $('nc-day').value === '토' && $('nc-teacher').value === '' && $('nc-loc').value === ''));
  ok('옛 기록 안내 문구', /끝 시간·담당·센터를 채워/.test(await page.textContent('#modal-box')));
  await ctx.close();

  await b.close(); srv.close();
  console.log((fail ? '실패 ' + fail + ' / ' : '') + '통과 ' + pass + '건');
  process.exit(fail ? 1 : 0);
})();
