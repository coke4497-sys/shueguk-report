#!/usr/bin/env node
/* 신입 슈스 — 2027 시간표 계획 반 고르기(2026-12-04 박언호대표님 수정 요청 1197) 검증.
 *   LC_ALL=C.UTF-8 NODE_PATH=$(npm root -g) node tools/superstar-p27-e2e.js
 * 중3으로 등록해도 2027 고1 계획 반(가·나)을 고르고, 등록 뒤 tt_plan_students(정규·내신 계획)에 한 줄씩 들어가는지,
 * 같은 이름 다른 학교 줄은 건드리지 않는지, 학년이 계획에 없으면 칸이 숨는지 본다. */
const path = require('path'), fs = require('fs'), http = require('http');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const ok = (m, c, x) => { c ? (pass++, console.log('  ✓ ' + m)) : (fail++, console.log('  ✗ ' + m + (x ? ' ' + x : ''))); };
function serve(){ return new Promise(res => { const s = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, '')); fs.readFile(f, (e, b) => e ? (r.writeHead(404), r.end()) : (r.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8' }), r.end(b))); }).listen(0, () => res(s)); }); }
(async () => {
  const srv = await serve(), port = srv.address().port, br = await chromium.launch();
  const REG = [ { id: '__meta' },
    { id: 'hj-g01', center: '화정센터', teacher: '승연', grade: '고1', part: '가', name: '고1 가', day: '수', start: '5:30', end: '7:00' },
    { id: 'hj-n01', center: '화정센터', teacher: '사명', grade: '고1', part: '나', name: '고1 나', day: '수', start: '5:30', end: '7:00' },
    { id: 'hj-n18', center: '화정센터', teacher: '지원', grade: '고1', part: '나', name: '고1 나', day: '일', start: '12:30', end: '2:00' },
    { id: 'dr2-g2', center: '도래울센터', teacher: '주혜', grade: '고2', part: '가', name: '고2 가', day: '일', start: '11:30', end: '1:00' } ];
  const NS = [ { id: 'Nhj-g01' }, { id: 'Nhj-n01' } ];   // hj-n18 은 내신 짝 없음
  let PS = [ { id: 1, plan: '27전체-정규', student: 'a', ga: 'hj-g01', na: 'hj-n01' }, { id: 2, plan: '27전체-정규', student: 'b', ga: 'hj-g01', na: '' },
             { id: 3, plan: '27전체-정규', student: '동명이', school: '능곡중', ga: 'hj-g01', na: '' } ];
  const posts = [], patches = []; let nid = 10;
  const pg = await (await br.newContext({ viewport: { width: 1100, height: 900 } })).newPage();
  let perr = 0; pg.on('pageerror', e => { perr++; console.log('  ✗ pageerror', e.message); });
  pg.on('dialog', d => d.accept());
  await pg.route('**/*', rt => {
    const u = decodeURIComponent(rt.request().url()), m = rt.request().method();
    const j = (o, st) => rt.fulfill({ status: st || 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.startsWith('http://127.0.0.1:' + port)) return rt.continue();
    if (/\/auth\/v1\/token/.test(u)) return j({ access_token: 'tok', expires_in: 3600, refresh_token: 'r' });
    if (/\/functions\/v1\//.test(u)) return j({});
    if (/\/rest\/v1\/teacher_accounts/.test(u)) return j([{ display_name: '박언호대표님', login_id: 'parkeh' }]);
    if (/\/rest\/v1\/tt_plan_config/.test(u)) return j([{ plan: '27전체-정규', classes: REG }, { plan: '27전체-내신', classes: NS }]);
    if (/\/rest\/v1\/tt_plan_students/.test(u)){
      if (m === 'POST'){ const b = JSON.parse(rt.request().postData()); posts.push(b); PS.push(Object.assign({ id: nid++ }, b)); return rt.fulfill({ status: 201, body: '' }); }
      if (m === 'PATCH'){ patches.push([u, JSON.parse(rt.request().postData())]); return rt.fulfill({ status: 204, body: '' }); }
      const plan = (/plan=eq\.([^&]+)/.exec(u) || [])[1], st = (/student=eq\.([^&]+)/.exec(u) || [])[1];
      return j(PS.filter(r => (!plan || r.plan === plan) && (!st || r.student === st)));
    }
    if (/\/rest\/v1\//.test(u)) return j([]);
    if (/script\.google/.test(u)){
      if (m === 'POST'){ const b = JSON.parse(rt.request().postData()); if (b.action === 'addStudent') return j({ result: 'success', name: b.name, token: 'tok-1' }); return j({ result: 'success' }); }
      return j({ result: 'success', students: [], list: [], templates: {} });
    }
    return rt.fulfill({ status: 204, body: '' });
  });
  await pg.clock.setFixedTime(new Date('2026-12-04T10:00:00+09:00'));   // 개편 전 날짜로 고정
  await pg.addInitScript(() => { window.__p27Today = '2026-12-04'; });
  await pg.addInitScript(() => { try { localStorage.setItem('shueguk_teacher_session_v2', JSON.stringify({ access_token: 'me', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id: 'u' } })); } catch (e) {} });
  await pg.goto('http://127.0.0.1:' + port + '/superstar.html#new', { waitUntil: 'domcontentloaded' });
  await pg.waitForFunction(() => document.querySelectorAll('#f-grade option').length > 3, null, { timeout: 8000 });
  await pg.evaluate(() => { const d = document.querySelector('#formCard details.extra'); if (d) d.open = true; });

  await pg.selectOption('#f-grade', '2026 중등 2학년');
  await pg.waitForTimeout(300);
  ok('2026 중2(→2027 중3)는 계획에 중3 반이 없으면 칸이 숨는다', await pg.evaluate(() => document.getElementById('f-p27').style.display === 'none'));
  await pg.selectOption('#f-grade', '2026 중등 3학년');
  await pg.waitForFunction(() => document.getElementById('f-p27').style.display === '', null, { timeout: 4000 });
  let r = await pg.evaluate(() => ({ ga: [...document.querySelectorAll('#f-p27g option')].map(o => o.textContent), na: [...document.querySelectorAll('#f-p27n option')].map(o => o.textContent), note: document.getElementById('f-p27-note').textContent }));
  ok('중3 → 2027 고1 가 반만(고2 반 없음)·인원 표시', r.ga.length === 2 && /화정센터 · 고1 가 · 수 5:30 · 승연T · 3명/.test(r.ga[1]), r.ga.join('|'));
  ok('2027 고1 나 반 두 개(인원 1·0명)', r.na.length === 3 && /1명/.test(r.na[1]) && /0명/.test(r.na[2]), r.na.join('|'));
  ok('안내 — 지금 중3 → 2027 고1, 지금 시간표에는 넣지 않음', /지금 중3 → 2027 고1/.test(r.note) && /지금 시간표에는 넣지 않아요/.test(r.note), r.note);

  // 계획 반이 없는 학년으로 바꾸면 고른 반도 비운다 (2026-12-08 Codex 검토)
  await pg.selectOption('#f-p27g', 'hj-g01');
  await pg.selectOption('#f-grade', '2026 중등 2학년'); await pg.waitForTimeout(300);
  ok('숨긴 칸의 고른 반은 비움', await pg.evaluate(() => document.getElementById('f-p27g').value === '' && p27Picks().ga === ''));
  await pg.selectOption('#f-grade', '2026 중등 3학년'); await pg.waitForTimeout(300);
  await pg.fill('#f-name', '새학생'); await pg.fill('#f-school', '화수중');
  await pg.fill('#f-pstu', '01099990000'); await pg.fill('#f-pp1', '01012341234');
  await pg.selectOption('#f-p27g', 'hj-g01'); await pg.selectOption('#f-p27n', 'hj-n18');
  await pg.click('#regBtn');
  await pg.waitForFunction(() => /2027 시간표 계획에 넣었/.test(document.getElementById('doneP27').textContent), null, { timeout: 6000 }).catch(() => {});
  r = await pg.evaluate(() => document.getElementById('doneP27').textContent);
  ok('등록 완료 카드에 2027 계획 결과', /✓ 2027 시간표 계획에 넣었습니다: 화정센터 고1 가 수 5:30, 화정센터 고1 나 일 12:30 \(내신 계획의 같은 반에도\)/.test(r), r);
  const p1 = posts.find(p => p.plan === '27전체-정규'), p2 = posts.find(p => p.plan === '27전체-내신');
  ok('정규 계획 줄 — 이름·학교·가·나·작성자', p1 && p1.student === '새학생' && p1.school === '화수중' && p1.ga === 'hj-g01' && p1.na === 'hj-n18' && /박언호대표님/.test(p1.author), JSON.stringify(p1));
  ok('내신 계획 줄 — 짝 있는 가만 N 반, 짝 없는 나는 빈 값', p2 && p2.ga === 'Nhj-g01' && p2.na === '', JSON.stringify(p2));

  // 같은 이름 다른 학교 — 건드리지 않음
  await pg.evaluate(() => resetForm());
  await pg.evaluate(() => { const d = document.querySelector('#formCard details.extra'); if (d) d.open = true; });
  await pg.fill('#f-name', '동명이'); await pg.fill('#f-school', '화수중'); await pg.selectOption('#f-grade', '2026 중등 3학년');
  await pg.fill('#f-pstu', '01099990001'); await pg.fill('#f-pp1', '01012341235');
  await pg.waitForFunction(() => document.querySelectorAll('#f-p27g option').length > 1, null, { timeout: 4000 });
  await pg.selectOption('#f-p27g', 'hj-g01');
  const before = posts.length + patches.length;
  await pg.click('#regBtn');
  await pg.waitForFunction(() => /넣지 못했습니다/.test(document.getElementById('doneP27').textContent), null, { timeout: 6000 }).catch(() => {});
  r = await pg.evaluate(() => document.getElementById('doneP27').textContent);
  ok('같은 이름 다른 학교(능곡중)면 넣지 않고 안내', /다른 학교\(능곡중\)/.test(r) && posts.length + patches.length === before, r);
  // 12/14 개편 뒤에는 계획 반 칸을 숨긴다(2026-12-16 — 신입은 실제 시간표 반으로)
  await pg.evaluate(() => { window.__p27Today = '2026-12-16'; resetForm(); });
  await pg.selectOption('#f-grade', '2026 중등 3학년'); await pg.waitForTimeout(400);
  ok('12/14 뒤 — 2027 계획 반 칸 숨김', await pg.evaluate(() => document.getElementById('f-p27').style.display === 'none' && !p27Picks().ga));
  ok('페이지 오류 없음', perr === 0);
  console.log(`\n${pass} 통과 · ${fail} 실패`); await br.close(); srv.close(); process.exit(fail ? 1 : 0);
})();
