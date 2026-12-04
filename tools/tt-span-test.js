#!/usr/bin/env node
/* 적용일 변경 검증 (timetable.html, 2026-11-01 원장님 — 정연주T 반을 11/7부터 슈T로, 고3파이널은 11/7부터 없음,
 * 그 전 날짜의 시간표는 그대로) — NODE_PATH=$(npm root -g) LC_ALL=C.UTF-8 node tools/tt-span-test.js
 * 가짜 반 목록(캐시) + window.__ttSpans로 오늘(변경 전)·다음 주(변경 뒤)·전체 시간표를 확인한다. */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const srv = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const port = srv.address().port;
const kst = new Date(Date.now() + 9 * 3600e3);
const ymd = d => d.toISOString().slice(0, 10);
const TODAY = ['일','월','화','수','목','금','토'][kst.getUTCDay()];
const TOM = ymd(new Date(kst.getTime() + 86400e3));   // 변경일 = 내일
const mk = (id, t, loc, cls, stu) => ({ id, day: TODAY, start: '5:30', end: '7:00', loc, teacher: t, cls, students: stu });
const CLASSES = [
  mk('r01', '연주', '민트초코', '고2 가', ['가나', '다라']),   // 내일부터 슈T·본원
  mk('r02', '슈', '본원', '고3파이널A', ['마바']),              // 내일부터 없음
  mk('r03', '지원', '화정센터', '고1 가', ['사아']),
];
const SPANS = { '정규': {
  r01: [{ d: TOM, before: { teacher: '연주', location: '민트초코' }, after: { teacher: '슈', location: '본원' } }],
  r02: [{ d: TOM, end: true, snap: null }],
  r09: [{ d: TOM, end: true, snap: { day: TODAY, start: '7:00', end: '9:00', location: '본원', teacher: '슈', name: '고3파이널Z', roster: '자차 카타' } }],
} };
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log('  ✗ ' + n + (x ? ' — ' + x : '')); } };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, timezoneId: 'Asia/Seoul' });
  await ctx.route(/script\.google\.com|supabase\.co|googleusercontent/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"result":"error"}' }));
  await ctx.route(/fonts\.g/, r => r.abort());
  async function open(mode){
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log('PAGE ERROR', e.message));
    await page.addInitScript(({ cls, sp, mode }) => {
      sessionStorage.setItem('tt_mode', mode); sessionStorage.setItem('tt_book', '정규');
      sessionStorage.setItem('tt_vmopen', '0'); sessionStorage.setItem('tt_chopen', '0');
      localStorage.setItem('ttc:list:정규', JSON.stringify({ t: Date.now(), d: { classes: cls, onceMoves: [] } }));
      window.__ttSpans = sp;
    }, { cls: CLASSES, sp: SPANS, mode });
    await page.goto('http://127.0.0.1:' + port + '/timetable.html');
    await page.waitForSelector('.vfil', { timeout: 15000 });
    await page.waitForTimeout(500);
    return page;
  }
  /* ① 오늘(변경 전) — 옛 담당·종강 전 반·지운 반(snap)까지 */
  let page = await open('today');
  let cids = await page.$$eval('.grid.fitgrid .blk', e => e.map(x => x.getAttribute('data-cid')).sort());
  let ths = await page.$$eval('.stickhead .thead b', e => e.map(x => x.textContent).sort());
  ok('오늘: 네 반(지운 r09도 snap으로)', JSON.stringify(cids) === JSON.stringify(['r01','r02','r03','r09']), JSON.stringify(cids));
  ok('오늘: 강사 열 = 연주·슈·지원(+늘 보이는 예솔 칸)', JSON.stringify(ths.filter(x => x !== '예솔')) === JSON.stringify(['슈','연주','지원']), JSON.stringify(ths));
  ok('오늘: r01은 연주 열', await page.evaluate(() => classesOn(viewYmd()).find(c => c.id === 'r01').teacher === '연주'));
  ok('오늘: snap 반 명단', await page.evaluate(() => classesOn(viewYmd()).find(c => c.id === 'r09').students.join() === '자차,카타'));
  /* ①-2 다른 시간표의 변경 기록은 지운 반으로 보지 않는다 (2026-11-01 칸이 나뉜 일) */
  const twin = await page.evaluate(() => {
    window.__ttSpans['내신'] = { n09: [{ d: '2999-01-01', end: true, snap: { day: classes[0].day, start: '7:00', end: '9:00', location: '본원', teacher: '슈', name: '고3파이널Y', roster: '' } }] };
    classes[0].book = '정규';
    var ids = classesOn(viewYmd()).map(c => c.id);
    delete window.__ttSpans['내신']; delete classes[0].book;
    return ids;
  });
  ok('다른 시간표 기록은 snap으로 그리지 않음', twin.indexOf('n09') < 0, JSON.stringify(twin));
  const dup = await page.evaluate(() => {
    window.__ttSpans['정규'].r08 = [{ d: '2999-01-01', end: true, snap: { day: classes[0].day, start: '5:30', end: '7:00', location: '본원', teacher: '슈', name: '고2 가', roster: '' } }];
    var ids = classesOn(viewYmd()).map(c => c.id);
    delete window.__ttSpans['정규'].r08;
    return ids;
  });
  ok('같은 수업이 이미 있으면 snap을 겹쳐 그리지 않음', dup.indexOf('r08') < 0, JSON.stringify(dup));
  /* ② 변경일(내일) 기준 */
  const after = await page.evaluate(t => classesOn(t).map(c => c.id + ':' + c.teacher + ':' + c.loc).sort(), TOM);
  ok('내일: r01 슈·본원, r02·r09 없음', JSON.stringify(after) === JSON.stringify(['r01:슈:본원', 'r03:지원:화정센터']), JSON.stringify(after));
  ok('내일: 원래 반 객체는 그대로(연주)', await page.evaluate(() => classes.find(c => c.id === 'r01').teacher === '연주'));
  ok('날짜 없으면 classes 그대로', await page.evaluate(() => classesOn(null) === classes));
  /* ②-2 2027 개강 옮기기(2026-12-04) — 새로 연 반(start)은 변경일 전에는 없고, 담당 변경 기록이 앞에 있는 반을 지워도(end+snap) 끝 전까지 그 날짜 담당으로 보인다 */
  const mv = await page.evaluate(t => {
    var sp = window.__ttSpans['정규'];
    var y0 = viewYmd(), far = '2999-01-01';
    classes.push({ id: 'r50', day: classes[0].day, start: '8:00', end: '9:30', loc: '본원', teacher: '예솔', cls: '정리정독 중1', students: ['새학생'] });
    sp.r50 = [{ d: t, start: true }];
    sp.r60 = [{ d: '2000-01-01', before: { teacher: '연주', location: '민트초코' }, after: { teacher: '슈', location: '본원' } },
              { d: t, end: true, snap: { day: classes[0].day, start: '9:00', end: '10:00', location: '본원', teacher: '슈', name: '고2 나', roster: '하나' } }];
    var r = { today: classesOn(y0).map(c => c.id + ':' + c.teacher).sort(), tom: classesOn(t).map(c => c.id).sort(), old: classesOn('1999-12-31').filter(c => c.id === 'r60').map(c => c.teacher) };
    classes.pop(); delete sp.r50; delete sp.r60;
    return r;
  }, TOM);
  ok('새로 연 반(start): 변경일 전에는 없음', mv.today.indexOf('r50:예솔') < 0, JSON.stringify(mv.today));
  ok('새로 연 반(start): 변경일부터 보임 · 지운 반은 변경일부터 없음', mv.tom.indexOf('r50') >= 0 && mv.tom.indexOf('r60') < 0, JSON.stringify(mv.tom));
  ok('담당 변경 뒤 지운 반: 변경일 전 날짜는 바뀐 담당(슈)으로 snap', mv.today.indexOf('r60:슈') >= 0, JSON.stringify(mv.today));
  ok('담당 변경 뒤 지운 반: 담당 변경 전 날짜는 옛 담당(연주)', mv.old.join() === '연주', JSON.stringify(mv.old));
  /* ③ 오늘 날짜를 내일로(지난 날짜 이동 기능 흉내) */
  await page.evaluate(t => { dayYmd = t; keepScroll = false; render(); }, TOM);
  await page.waitForTimeout(300);
  const ths2 = await page.$$eval('.stickhead .thead b', e => e.map(x => x.textContent).sort());
  ok('내일 화면: 연주 열 없음', ths2.indexOf('연주') < 0, JSON.stringify(ths2));
  await page.close();
  /* ④ 주차별 — 다음 주는 바뀐 값 */
  page = await open('week');
  await page.evaluate(() => { weekStart = new Date(weekStart.getTime() + 7 * 86400e3); keepScroll = false; render(); });
  await page.waitForTimeout(300);
  const ids = await page.$$eval('.wk-mini', e => e.map(x => x.textContent));
  ok('다음 주 개요: 고3파이널 없음', !ids.some(t => /고3파이널/.test(t)), JSON.stringify(ids));
  ok('다음 주 개요: 고2 가는 슈T', ids.some(t => /슈T/.test(t) && /고2 가/.test(t)), JSON.stringify(ids));
  await page.close();
  await b.close(); srv.close();
  console.log(fail ? '✗ ' + fail + '건 실패 / ' + pass + '건 통과' : '✓ ' + pass + '건 통과');
  process.exit(fail ? 1 : 0);
})();
