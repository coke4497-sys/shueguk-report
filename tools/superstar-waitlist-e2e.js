#!/usr/bin/env node
/* 슈퍼스타 관리 → 대기 슈스(2026-10-29 원장님 — 예비 슈스 대기 명단 · 재원 슈스 반 이동 대기 명단) 검증.
 *   NODE_PATH=$(npm root -g) node tools/superstar-waitlist-e2e.js
 * 가짜 수파베이스(student_waitlist·tt_classes·students)·가짜 백엔드(roster·addStudent)로 실제 superstar.html 을 띄워
 * 메뉴 카드·종류 알약·반 드롭다운 인원·정원 자동 채움·저장 본문·대기 시작일 순서·이동 가능 초록 줄·재원 학생 고르기·
 * 고치기(PATCH)·상태 바꾸기(입학·입테탈락·블랙·회신없음·의사없음)·삭제·지난 기록·다시 대기로·등록으로 전환(신입 폼 채움 → 등록 → 입학)·표 없음 안내까지 확인한다. */
const path = require('path'), fs = require('fs'), http = require('http');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const ok = (m, c, x) => { c ? (pass++, console.log('  ✓ ' + m)) : (fail++, console.log('  ✗ ' + m + (x ? ' ' + x : ''))); };
function serve(){
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, ''));
      fs.readFile(f, (e, b) => e ? (r.writeHead(404), r.end()) : (r.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8' }), r.end(b)));
    }).listen(0, () => res(s));
  });
}
(async () => {
  const srv = await serve(), port = srv.address().port;
  const br = await chromium.launch();
  const STU = [   // 수파베이스 students — 명단(SGETS.roster)과 재원 학생 찾기가 같은 표를 읽는다
    { id: 1, name: '박보검', school: '화정고', grade: '2026 고등 1학년', teacher: '이수경', enrolled: '', phone_parent1: '01011112222', class_a: '금5:30', class_b: '일11:00', naeshin_a: '', naeshin_b: '' },
    { id: 2, name: '김하늘', school: '화정고', grade: '2026 고등 1학년', teacher: '이수경', enrolled: '', phone_parent1: '01033334444', class_a: '금5:30', class_b: '', naeshin_a: '', naeshin_b: '' },
    { id: 3, name: '최유리', school: '서정중', grade: '2026 중등 2학년', teacher: '이은지', enrolled: '', phone_parent1: '', class_a: '', class_b: '', naeshin_a: '', naeshin_b: '' },
    { id: 4, name: '이퇴원', school: '능곡고', grade: '2026 고등 3학년', teacher: '이수경', enrolled: '퇴원', phone_parent1: '', class_a: '', class_b: '', naeshin_a: '', naeshin_b: '' }];
  const TT = [
    { book: '정규', class_id: 'r001', name: '고1 가', day: '금', start_time: '5:30', teacher: '지원', roster: '박보검 김하늘 a b c d e f g h i j' },   // 12명
    { book: '정규', class_id: 'r002', name: '고1 나', day: '일', start_time: '11:00', teacher: '승연', roster: '박보검 a b' },                       // 3명
    { book: '내신', class_id: 'n001', name: '고1 화정A(천재 공통국어2)', day: '수', start_time: '5:30', teacher: '현지', roster: 'a b c d' },        // 4명
    { book: '내신', class_id: 'n002', name: '고1 확인', day: '토', start_time: '2:00', teacher: '지원', roster: 'a' },
    { book: '정규', class_id: 'r010', name: '정리정독 중3', day: '토', start_time: '11:00', teacher: '승연', roster: 'p q' },
    { book: '내신', class_id: 'n010', name: '정리정독 중3', day: '토', start_time: '11:00', teacher: '승연', roster: 'p q' },
    { book: '정규', class_id: 'w261101a', name: '이 주만', day: '일', start_time: '1:00', teacher: '슈', roster: 'x' }];   // w* 는 안 보여야
  let WL = [   // 이미 있는 대기 줄 — 대기 시작일이 늦은 줄을 먼저 넣어 순서 검사
    { id: 11, kind: '예비', name: '늦은대기', year: 2027, grade: '고1', school: '백양고', phone_parent: '01055556666', student_id: null, want_book: '정규', want_class_id: 'r001', want_class_name: '고1 가 · 금 5:30 · 지원T', cap: 12, memo: '', started_on: '2026-10-20', status: '대기', done_at: null, done_by_name: '', done_note: '', author_name: '고희주', created_at: '2026-10-20T01:00:00Z', updated_at: '2026-10-20T01:00:00Z', updated_by_name: '' },
    { id: 12, kind: '예비', name: '이른대기', year: 2027, grade: '고1', school: '화수고', phone_parent: '', student_id: null, want_book: '정규', want_class_id: 'r001', want_class_name: '고1 가 · 금 5:30 · 지원T', cap: 13, memo: '슈톡에서 올림', started_on: '2026-10-01', status: '대기', done_at: null, done_by_name: '', done_note: '', author_name: '이은지', created_at: '2026-10-01T01:00:00Z', updated_at: '2026-10-01T01:00:00Z', updated_by_name: '' },
    { id: 13, kind: '재원', name: '김하늘', year: 2026, grade: '고1', school: '화정고', phone_parent: '01033334444', student_id: 2, want_book: '정규', want_class_id: 'r002', want_class_name: '고1 나 · 일 11:00 · 승연T', cap: 3, memo: '일요일로 옮기고 싶어요', started_on: '2026-10-15', status: '대기', done_at: null, done_by_name: '', done_note: '', author_name: '고희주', created_at: '2026-10-15T01:00:00Z', updated_at: '2026-10-15T01:00:00Z', updated_by_name: '' },
    { id: 14, kind: '예비', name: '지난완료', year: 2026, grade: '중2', school: '서정중', phone_parent: '', student_id: null, want_book: '', want_class_id: '', want_class_name: '', cap: null, memo: '', started_on: '2026-09-01', status: '완료', done_at: '2026-09-20T01:00:00Z', done_by_name: '고희주', done_note: '신입 등록 전환', author_name: '고희주', created_at: '2026-09-01T01:00:00Z', updated_at: '2026-09-20T01:00:00Z', updated_by_name: '고희주' }];
  let nwReady = true; const alims = [];
  const MEMBERS = [{ user_id: 'u-park', name: '박언호대표님', role: 'teacher' }, { user_id: 'u-ej', name: '이은지', role: 'teacher' }, { user_id: 'u-nj', name: '남주혜', role: 'teacher' }, { user_id: 'u-hj', name: '김현지', role: 'teacher' }];
  const notes = [], pushes = [];
  let wlMissing = false, nextId = 100;
  const posts = [], patches = [], regs = [], acts = [], dels = [], ttPatches = [], ttLogs = [], ttAdds = []; let dialogs = [], promptAnswer = '', confirmNo = false;
  const pg = await (await br.newContext({ viewport: { width: 1100, height: 900 } })).newPage();
  // 대기 슈스는 [대기 리스트 확인]/[대기 등록] 화면이 나뉜다(2026-12-07) — 폼 칸을 누르면 등록 화면, 명단을 누르면 리스트 화면으로 먼저 옮긴다
  const FORM_RE = /^#(wt-|wtSave|wtBook|wtStu)/, LIST_RE = /^#(wtList|wtQ|wtFilt|wtGrp|wtSort|wtPast|wtSelBar|wtAgenda|wtGradeBars|wtSchList)|^\.wt-(row|cspan)|#wtList /;
  const autoMode = async (sel) => { if (typeof sel !== 'string') return; if (/data-act/.test(sel)) await pg.evaluate(() => document.querySelectorAll('.wt-more').forEach(d => { d.open = true; })).catch(() => {}); const m = FORM_RE.test(sel) ? 'add' : LIST_RE.test(sel) ? 'list' : ''; if (m) await pg.evaluate(x => { if (window.wtSetMode && document.getElementById('tab-wait') && document.getElementById('tab-wait').style.display !== 'none' && (window.WT || {}).mode !== x) wtSetMode(x); }, m).catch(() => {}); };
  for (const fn of ['click', 'fill', 'selectOption', 'check', 'uncheck', 'type', 'press', 'waitForSelector']){ const orig = pg[fn].bind(pg); pg[fn] = async (sel, ...rest) => { await autoMode(sel); return orig(sel, ...rest); }; }
  let perr = 0; pg.on('pageerror', e => { perr++; console.log('  ✗ pageerror', e.message); });
  pg.on('dialog', d => { dialogs.push(d.message()); d.type() === 'prompt' ? d.accept(promptAnswer) : (confirmNo && d.type() === 'confirm' ? d.dismiss() : d.accept()); });
  await pg.route('**/*', rt => {
    const u = rt.request().url(), m = rt.request().method();
    const j = (o, st) => rt.fulfill({ status: st || 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.startsWith('http://127.0.0.1:' + port)) return rt.continue();
    if (/\/auth\/v1\/token/.test(u)) return j({ access_token: 'tok', expires_in: 3600, refresh_token: 'r' });
    if (/\/functions\/v1\/activity/.test(u)){ acts.push(JSON.parse(rt.request().postData() || '{}')); return j({ digest: 'none' }); }
    if (/\/rest\/v1\/teacher_accounts/.test(u)) return j([{ display_name: '김현지', login_id: 'hj' }]);
    if (/\/rest\/v1\/rpc\/msg_members/.test(u)) return j(MEMBERS);
    if (/\/rest\/v1\/rpc\/msg_note_send/.test(u)){ const b = JSON.parse(rt.request().postData()); notes.push(b); if (b.p_to.includes('u-hj')) return j({ code: 'P0001', message: 'no_recipient' }, 400); return j([{ id: 900 + notes.length, assignee: b.p_to[0] }]); }
    if (/\/functions\/v1\/msg-push/.test(u)){ pushes.push(JSON.parse(rt.request().postData() || '{}')); return j({ ok: true }); }
    if (/\/rest\/v1\/students/.test(u)) return j(STU);
    if (/\/rest\/v1\/tt_period/.test(u)) return j([]);
    if (/\/rest\/v1\/tt_log/.test(u) && m === 'POST'){ ttLogs.push(JSON.parse(rt.request().postData())); return rt.fulfill({ status: 201, body: '' }); }
    if (/\/rest\/v1\/tt_classes/.test(u)){
      if (m === 'PATCH'){ ttPatches.push([u, JSON.parse(rt.request().postData())]); return j([{ ok: 1 }]); }
      if (/select=roster/.test(u)){ const id = decodeURIComponent((/class_id=eq\.([^&]+)/.exec(u) || [])[1] || ''); const c = TT.find(x => x.class_id === id); return j(c ? [{ roster: c.roster }] : []); }
      return j(/not\.like\.w/.test(u) ? TT.filter(c => !/^w/.test(c.class_id)) : TT);
    }
    if (/\/rest\/v1\/student_waitlist/.test(u)){
      if (wlMissing) return j({ code: 'PGRST205', message: "Could not find the table 'public.student_waitlist' in the schema cache" }, 404);
      if (m === 'POST'){ const b = JSON.parse(rt.request().postData()); posts.push(b); const row = Object.assign({ id: nextId++, status: '대기', done_at: null, done_by_name: '', done_note: '', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), updated_by_name: '', cs_mode: '', test_loc: '' }, b); WL.push(row); return j([row], 201); }
      if (m === 'PATCH'){ const id = +(/id=eq\.(\d+)/.exec(u) || [])[1], b = JSON.parse(rt.request().postData()); patches.push([id, b]); const r = WL.find(x => x.id === id); if (!r) return j([]);
        if (b.status && b.status !== r.status){ if (b.status === '대기'){ b.done_at = null; b.done_by_name = ''; b.done_note = ''; } else b.done_at = new Date().toISOString(); }   // 트리거 흉내
        Object.assign(r, b, { updated_at: new Date().toISOString() }); return j([r]); }
      if (m === 'DELETE'){ const id = +(/id=eq\.(\d+)/.exec(u) || [])[1]; dels.push(id); WL = WL.filter(x => x.id !== id); return rt.fulfill({ status: 204, body: '' }); }
      return j(WL.slice().sort((a, b) => a.started_on.localeCompare(b.started_on) || a.id - b.id));
    }
    if (/\/rest\/v1\//.test(u)) return j([]);
    if (/script\.google/.test(u)){
      if (m === 'POST'){
        const b = JSON.parse(rt.request().postData());
        if (b.action === 'addStudent'){ regs.push(b); return j({ result: 'success', name: b.name, token: 'tok-' + regs.length }); }
        if (b.action === 'timetableAdd'){ ttAdds.push(b); return j({ result: 'success' }); }
        if (b.action === 'alimSend'){ alims.push(b); return j({ result: 'success', okCount: b.items.length, sent: b.items.map(it => ({ student: it.student, who: it.who, ok: true })) }); }
        return j({ result: 'success' });
      }
      if (/action=alimConfig/.test(u)) return j({ result: 'success', ready: true, templates: { newstu: { ready: nwReady, label: '신입생 등록 안내' } } });
      if (/action=roster/.test(u)) return j({ result: 'success', students: STU.filter(s => !s.enrolled).map(s => ({ name: s.name, school: s.school, grade: s.grade, teacher: s.teacher })) });
      if (/action=newStudents/.test(u)) return j({ result: 'success', students: [] });
      return j({ result: 'success', students: [], list: [] });
    }
    return rt.fulfill({ status: 204, body: '' });
  });
  await pg.addInitScript(() => { try { localStorage.setItem('shueguk_teacher_session_v2', JSON.stringify({ access_token: 'me', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id: 'u-hj' } })); } catch (e) {} });
  await pg.goto('http://127.0.0.1:' + port + '/superstar.html', { waitUntil: 'domcontentloaded' });
  await pg.waitForFunction(() => document.querySelectorAll('#schoolList option').length >= 2, null, { timeout: 8000 });
  const today = await pg.evaluate(() => todayYmdKST());

  // ① 첫 화면 메뉴 → 대기 슈스
  let r = await pg.evaluate(() => [...document.querySelectorAll('#menuGrid .mcard .mt')].map(e => e.textContent));
  ok('첫 화면 메뉴 순서 — 대기·신입 / 아웃·별 더하기 / 슈스 링크(한 단)', r.join(',') === '대기 슈스,신입 슈스,아웃 슈스,별 더하기,슈스 링크', r.join(','));
  r = await pg.evaluate(() => { const c = document.getElementById('statCard'), b = c.querySelector('.stat-body'); const closed = getComputedStyle(b).display === 'none'; document.getElementById('statToggle').click(); return { closed, open: getComputedStyle(b).display !== 'none', wide: getComputedStyle(document.querySelector('#menuGrid .mcard[data-tab=link]')).gridColumnStart }; });
  ok('슈스 현황은 접혀 있다가 누르면 펼침 · 슈스 링크 한 단', r.closed && r.open && r.wide !== 'auto', JSON.stringify(r));
  await pg.click('#menuGrid .mcard[data-tab="wait"]');
  await pg.waitForTimeout(500);
  r = await pg.evaluate(() => { const v = id => getComputedStyle(document.getElementById(id)).display !== 'none'; return { list: v('wtListCard'), stat: v('wtStatCard'), form: v('wtFormCard'), pick: getComputedStyle(document.querySelector('.wt-pick')).display !== 'none', on: document.querySelectorAll('#wtKinds button.on').length, btn: document.querySelectorAll('#wtKinds button[data-wmode]').length }; });
  ok('처음엔 명단·현황·등록 폼 모두 닫혀 있고 안내 한 줄 · 카드마다 [명단 보기][대기 등록] 버튼', !r.list && !r.stat && !r.form && r.pick && r.on === 0 && r.btn === 4, JSON.stringify(r));
  if (process.env.SHOT) await pg.locator('#tab-wait').screenshot({ path: path.join(process.env.SHOT, 'wait-first.png') });
  await pg.click('#wtKinds button[data-kind="예비"][data-wmode="list"]');
  await pg.waitForFunction(() => document.querySelectorAll('#wtList .wt-row').length >= 2, null, { timeout: 8000 });
  r = await pg.evaluate(() => ({ hash: location.hash, on: document.querySelector('#wtKinds .wk.on').textContent + '|' + document.querySelector('#wtKinds button.on').textContent, title: document.getElementById('wtListTitle').textContent, tab: document.getElementById('tabWaitBtn').classList.contains('on'),
    names: [...document.querySelectorAll('#wtList .wt-row .wt-l1 b')].map(e => e.textContent), no: [...document.querySelectorAll('#wtList .wt-row .wt-no')].map(e => e.textContent),
    can: [...document.querySelectorAll('#wtList .wt-row')].map(e => e.classList.contains('can')), cnt: document.getElementById('wtCount').textContent,
    who: document.getElementById('wt-who').value, year: document.getElementById('wt-year').value, start: document.getElementById('wt-start').value, past: document.getElementById('wtPast').textContent }));
  ok('주소 #wait · 예비 슈스가 기본 · 탭 켜짐', r.hash === '#wait' && /^예비 슈스 대기[^]*\|명단 보기$/.test(r.on) && r.title === '2027 예비 슈스 대기 명단' && r.tab, JSON.stringify(r));
  ok('예비 대기 2명 — 기본 정렬 최근(늦은대기 → 이른대기), 완료 줄은 안 보임 · [최근] 켜짐', r.names.join(',') === '늦은대기,이른대기' && r.no.join(',') === '1,2' && (await pg.$eval('#wtSort button.on', e => e.textContent)) === '최근', r.names.join(','));
  // 정렬 알약(2026-12-07 원장님 "최근 오래된 가나다") — 가나다 확인 뒤 아래 검사는 오래된 순으로
  await pg.click('#wtSort button[data-sort="name"]');
  ok('[가나다] → 이름 순(늦은대기 → 이른대기)', (await pg.$$eval('#wtList .wt-row .wt-l1 b', es => es.map(e => e.textContent))).join(',') === '늦은대기,이른대기');
  await pg.click('#wtSort button[data-sort="old"]');
  r.names = await pg.$$eval('#wtList .wt-row .wt-l1 b', es => es.map(e => e.textContent));
  r.can = await pg.$$eval('#wtList .wt-row', es => es.map(e => e.classList.contains('can')));
  ok('[오래된] → 대기 시작일 빠른 순(이른대기 → 늦은대기) · 이 기기에 기억', r.names.join(',') === '이른대기,늦은대기' && (await pg.evaluate(() => localStorage.getItem('wt_sort'))) === 'old', r.names.join(','));
  ok('이른대기(정원 13 > 12명)는 초록 줄, 늦은대기(정원 12)는 아님', r.can.join(',') === 'true,false', r.can.join(','));
  ok('머리 "대기 2명 · 이동 가능 1명 · 지난 기록 1건"', /대기 2명 · 이동 가능 1명 · 지난 기록 1건/.test(r.cnt), r.cnt);
  const kstNow = new Date(Date.now() + 9 * 3600e3), nextYr = kstNow.getUTCMonth() + 1 >= 3 ? kstNow.getUTCFullYear() + 1 : kstNow.getUTCFullYear();
  ok('적는 사람 = 허브 로그인 이름 · 연도 = 다음 학년도(3월부터 내년) · 대기 시작일 오늘', r.who === '김현지' && +r.year === nextYr && r.start === today, JSON.stringify([r.who, r.year, r.start]));
  ok('[지난 기록 보기 (1)]', r.past === '지난 기록 보기 (1)', r.past);
  // 대기 현황 그래프 + 학년·학교 거르기(2026-10-29 원장님 "학년별 학교별로 볼 수 있어야" · "대기생도 이런 그래프를")
  r = await pg.evaluate(() => ({ shown: document.getElementById('wtStatCard').style.display, title: document.getElementById('wtStatTitle').textContent, total: document.getElementById('wtStatTotal').textContent,
    bars: [...document.querySelectorAll('#wtGradeBars .vcol')].map(e => e.querySelector('.vgl').textContent + ':' + e.querySelector('.vc').textContent + (e.classList.contains('on') ? '*' : '')),
    sl: document.getElementById('wtSlTitle').textContent, rows: [...document.querySelectorAll('#wtSchList .srow')].map(e => e.querySelector('.sn').textContent + ':' + e.querySelector('.sc2').textContent),
    one: document.querySelector('#wtSchList .wt-one .t') ? document.querySelector('#wtSchList .wt-one .t').textContent : '', chips: [...document.querySelectorAll('#wtSchList .wt-one .chip')].map(e => e.textContent),
    filt: [...document.querySelectorAll('#wtFilt .wt-filt button')].map(b => b.textContent.replace(/\s+/g, ' ').trim()).join('|'), sel: [...document.querySelectorAll('#wtFilt select[data-f="fs"] option')].map(o => o.textContent).join('|') }));
  ok('대기 현황 그래프 — 제목에 연도(2027 예비 슈스)·대기 2명·학년 막대는 초4~고3 전부(고2·고3도 0으로 자리) · 고1 2명(선택)', r.shown === 'block' && r.title === '2027 예비 슈스 대기 현황' && r.total === '2' && r.bars.join(',') === '초4:0,초5:0,초6:0,중1:0,중2:0,중3:0,고1:2명*,고2:0,고3:0', JSON.stringify(r));
  ok('고른 학년의 학교별 — 2명 이상은 막대 줄(없음), 1명인 학교는 상자에 칩으로(백양고·화수고, 가나다)', /^2027 고1 학교별 대기 인원/.test(r.sl) && r.rows.length === 0 && /1명인 학교 2곳/.test(r.one) && r.chips.join(',') === '백양고,화수고', JSON.stringify([r.rows, r.one, r.chips]));
  ok('학년 거르기 = 칩(전체 + 대기 줄의 학년·인원) · 학교 = 드롭다운(전체 학교 n곳 + 학교 · n명)', r.filt === '전체|고12' && r.sel === '전체 학교 (2곳)|백양고 · 1명|화수고 · 1명', r.filt + ' / ' + r.sel);
  let g = await pg.evaluate(() => ({ opts: [...document.querySelectorAll('#wt-grade option')].map(o => o.value + '=' + o.textContent), hint: document.getElementById('wtYearHint').textContent, year: document.getElementById('wt-year').value }));
  ok('학년 선택지 = 연도(2027) 기준 + 지금 학년(고2 · 지금 고1, 고3 · 지금 고2, 중1 · 지금 초6) · 묶음 제목 안내', g.year === '2027' && g.opts.join('|') === '=미정|초4=초4 · 지금 초3|초5=초5 · 지금 초4|초6=초6 · 지금 초5|중1=중1 · 지금 초6|중2=중2 · 지금 중1|중3=중3 · 지금 중2|고1=고1 · 지금 중3|고2=고2 · 지금 고1|고3=고3 · 지금 고2' && /2027 학년도 기준 — 예\) 2027 고2 = 지금 고1, 2027 고3 = 지금 고2/.test(g.hint), JSON.stringify(g));
  await pg.fill('#wt-year', '2026');
  g = await pg.evaluate(() => ({ opts: [...document.querySelectorAll('#wt-grade option')].map(o => o.textContent).slice(7, 10).join('|'), hint: document.getElementById('wtYearHint').textContent }));
  ok('연도를 2026(지금 학년도)으로 바꾸면 지금 학년 표기 없이 고1|고2|고3 · 안내 "지금 학년 그대로"', g.opts === '고1|고2|고3' && /2026 학년도 기준 — 지금 학년 그대로/.test(g.hint), JSON.stringify(g));
  await pg.fill('#wt-year', '2027');
  await pg.click('#wtSchList [data-s="백양고"]');
  r = await pg.evaluate(() => ({ names: [...document.querySelectorAll('#wtList .wt-row .wt-l1 b')].map(e => e.textContent), cnt: document.getElementById('wtCount').textContent, on: document.querySelector('#wtSchList [data-s].on').textContent, sel: document.querySelector('#wtFilt select[data-f="fs"]').value, clr: !!document.querySelector('#wtFilt .clr') }));
  ok('학교 칩을 누르면 그 학교만 — 늦은대기(백양고) · "보는 중 1명 · 대기 2명" · 칩 선택 표시 · 드롭다운도 백양고 + [전체로]', r.names.join(',') === '늦은대기' && /보는 중 1명 · 대기 2명/.test(r.cnt) && r.on === '백양고' && r.sel === '백양고' && r.clr, JSON.stringify(r));
  await pg.click('#wtSchList [data-s="백양고"]');
  r = await pg.evaluate(() => [...document.querySelectorAll('#wtList .wt-row .wt-l1 b')].map(e => e.textContent));
  ok('같은 학교 칩을 다시 누르면 전체(학년 고1 거르기는 남음)', r.join(',') === '이른대기,늦은대기', r.join(','));
  await pg.selectOption('#wtFilt select[data-f="fs"]', '화수고');
  r = await pg.evaluate(() => [...document.querySelectorAll('#wtList .wt-row .wt-l1 b')].map(e => e.textContent));
  ok('학교 드롭다운에서 화수고를 고르면 이른대기만', r.join(',') === '이른대기', r.join(','));
  await pg.click('#wtFilt .clr');
  r = await pg.evaluate(() => ({ n: document.querySelectorAll('#wtList .wt-row').length, sel: document.querySelector('#wtFilt select[data-f="fs"]').value }));
  ok('[전체로]를 누르면 학교 거르기 해제', r.n === 2 && r.sel === '', JSON.stringify(r));
  await pg.click('#wtFilt button[data-f="fg"][data-v=""]');   // 학교 줄로 켜진 고1 을 먼저 풀고(학년 칩은 누르면 켜고 끄는 여러 개 고르기)
  await pg.click('#wtFilt button[data-f="fg"][data-v="고1"]');
  r = await pg.evaluate(() => ({ n: document.querySelectorAll('#wtList .wt-row').length, bar: document.querySelector('#wtGradeBars .vcol.on .vgl').textContent, fgOn: document.querySelector('#wtFilt button[data-f="fg"].on').textContent.trim() }));
  ok('학년 알약 고1 → 고1만(2명) · 막대 선택 유지', r.n === 2 && r.bar === '고1' && /고1/.test(r.fgOn), JSON.stringify(r));
  await pg.click('#wtGradeBars .vcol[data-g="고1"]');
  r = await pg.evaluate(() => document.querySelector('#wtFilt button[data-f="fg"].on').textContent.trim());
  ok('선택된 학년 막대를 다시 누르면 학년 거르기 해제(전체)', r === '전체', r);
  r = await pg.evaluate(() => document.querySelector('#wtList .wt-row[data-id="12"] .wt-l2').textContent);
  ok('희망 반 줄 — 반 이름·시간·담당T·12명 / 정원 13 · 자리 있음', /정규 고1 가 · 금 5:30 · 지원T/.test(r) && /12명 \/ 정원 13 · 자리 있음/.test(r), r);
  r = await pg.evaluate(() => { const e = document.querySelector('#wtList .wt-row[data-id="12"]'); const ks = [...e.querySelectorAll('.wt-info .k')].map(x => x.textContent); const d = e.querySelector('.wt-days');
    return { ks, days: d.textContent, long: d.classList.contains('long'), memo: (e.querySelector('.wt-memo') || {}).textContent, acts: [...e.querySelectorAll('.wt-acts button,.wt-acts select')].map(b => b.tagName === 'SELECT' ? '[' + [...b.options].map(o => o.textContent).join('/') + ']' : b.textContent.trim()), start: (() => { const ks = [...e.querySelectorAll('.wt-info .k')]; return ks[ks.findIndex(x => x.textContent === '대기 시작')].nextElementSibling.textContent; })() }; });
  ok('카드(디자인 1d) — 정보 표 희망 반·학부모님·대기 시작·작성자 · 대기 일수 배지 · 메모 띠 · 액션 [삭제][상태 바꾸기…: 등록·불합격·입학 의사 없음·블랙][고치기][등록으로 전환]', r.ks.join(',') === '희망 반,대기 시작,작성자' && /일째/.test(r.days) && !r.long && r.memo === '슈톡에서 올림' && r.acts.join(',') === '등록으로 전환,고치기,[상태 바꾸기…/등록/등록 안 함 · 불합격/등록 안 함 · 입학 의사 없음/등록 안 함 · 입학 제한],삭제' && r.start === '2026.10.1', JSON.stringify(r));

  // ② 반 드롭다운(인원) · 정원 자동
  r = await pg.evaluate(() => [...document.querySelectorAll('#wt-class option')].map(o => o.textContent));
  ok('정규 반 드롭다운 = 미정 + 정규 반(인원 표시, w* 제외)', r.join('|') === '미정|고1 가 · 금 5:30 · 지원T · 12명|고1 나 · 일 11:00 · 승연T · 3명|정리정독 중3 · 토 11:00 · 승연T · 2명', r.join('|'));
  await pg.selectOption('#wt-class', 'r001');
  r = await pg.evaluate(() => document.getElementById('wt-cap').value);
  ok('반을 고르면 정원 칸이 지금 인원(12)으로', r === '12', r);
  await pg.click('#wtBook button[data-book="내신"]');
  r = await pg.evaluate(() => ({ opts: [...document.querySelectorAll('#wt-class option')].map(o => o.textContent), cap: document.getElementById('wt-cap').value }));
  ok('내신으로 바꾸면 내신 반만 · 정원 비움', r.opts.length === 4 && /고1 화정A.*4명/.test(r.opts[1]) && r.cap === '', JSON.stringify(r));
  await pg.selectOption('#wt-class', 'n001');
  await pg.fill('#wt-cap', '6');
  await pg.selectOption('#wt-class', 'n002');
  r = await pg.evaluate(() => document.getElementById('wt-cap').value);
  ok('정원을 손으로 고친 뒤에는 반을 바꿔도 그대로(6)', r === '6', r);

  // ③ 예비 저장 — 빈 이름 거절 → POST 본문
  await pg.click('#wtSave');
  r = await pg.evaluate(() => document.getElementById('wtStatus').textContent);
  ok('이름 없이 올리면 거절', /이름을 적어/.test(r), r);
  await pg.fill('#wt-name', '새대기'); await pg.fill('#wt-school', '능곡고'); await pg.selectOption('#wt-grade', '고2'); await pg.fill('#wt-year', '2027');
  await pg.fill('#wt-phone', '010-7777-8888'); await pg.fill('#wt-memo', '2월 입학 희망'); await pg.fill('#wt-start', '2026-10-10');
  await pg.click('#wtSave');
  await pg.waitForFunction(() => /✓/.test(document.getElementById('wtStatus').textContent), null, { timeout: 5000 });
  const b = posts[0];
  ok('POST 본문 — 예비·연도·학년·학교·연락처(숫자만)·희망 반(내신 n002)·정원 6·메모·적은 사람·대기 시작일', b && b.kind === '예비' && b.year === 2027 && b.grade === '고2' && b.school === '능곡고' && b.phone_parent === '01077778888' && b.want_book === '내신' && b.want_class_id === 'n002' && /고1 확인/.test(b.want_class_name) && b.cap === 6 && b.memo === '2월 입학 희망' && b.author_name === '김현지' && b.started_on === '2026-10-10' && b.student_id === null, JSON.stringify(b));
  r = await pg.evaluate(() => ({ names: [...document.querySelectorAll('#wtList .wt-row .wt-l1 b')].map(e => e.textContent), name: document.getElementById('wt-name').value, memo: document.getElementById('wt-memo').value, cls: document.getElementById('wt-class').value, can: document.querySelector('#wtList .wt-row[data-id="100"]').classList.contains('can') }));
  ok('목록에 대기 시작일 순으로 끼어듦(이른대기 → 새대기 → 늦은대기) · 칸 비움', r.names.join(',') === '이른대기,새대기,늦은대기' && r.name === '' && r.memo === '' && r.cls === '', JSON.stringify(r));
  ok('새대기(고1 확인 1명 < 정원 6)는 초록 줄', r.can);
  await pg.waitForTimeout(900);   // activity.js 는 0.5초 모아 보낸다
  ok('활동 알림 묶음(urgent false)으로 보냄', acts.length >= 1 && /대기 슈스/.test(JSON.stringify(acts)) && !/"urgent":true/.test(JSON.stringify(acts)), JSON.stringify(acts[0]));

  // ④ 고치기 → PATCH → 줄 색
  await pg.click('#wtList .wt-row[data-id="11"] button[data-act="edit"]');
  r = await pg.evaluate(() => ({ sel: document.querySelector('#wtList .wt-row[data-id="11"] .e-cls').value, cap: document.querySelector('#wtList .wt-row[data-id="11"] .e-cap').value }));
  ok('고치기 폼에 지금 희망 반·정원이 채워짐', r.sel === 'r001' && r.cap === '12', JSON.stringify(r));
  const E = '#wtList .wt-row[data-id="11"] ';
  r = await pg.evaluate((E) => ({ nm: document.querySelector(E + '.e-name').value, yr: document.querySelector(E + '.e-year').value, g: document.querySelector(E + '.e-grade').value,
    lbl: document.querySelector(E + '.e-grade option[value="고2"]').textContent }), E);
  ok('고치기 폼에 이름·연도·학년이 채워지고 학년 표기는 \'고2 · 지금 고1\'', r.nm === '늦은대기' && r.yr === '2027' && r.g === '고1' && r.lbl === '고2 · 지금 고1', JSON.stringify(r));
  await pg.fill(E + '.e-year', '2026');
  r = await pg.evaluate((E) => ({ g: document.querySelector(E + '.e-grade').value, lbl: document.querySelector(E + '.e-grade option[value="고2"]').textContent }), E);
  ok('연도를 지금 학년도로 바꾸면 \'지금\' 표기가 빠지고 고른 학년은 그대로', r.g === '고1' && r.lbl === '고2', JSON.stringify(r));
  await pg.fill(E + '.e-year', '2027'); await pg.selectOption(E + '.e-grade', '고1');
  await pg.fill('#wtList .wt-row[data-id="11"] .e-cap', '14');
  await pg.fill('#wtList .wt-row[data-id="11"] .e-memo', '정원 늘려 주심');
  await pg.click('#wtList .wt-row[data-id="11"] button[data-act="save"]');
  await pg.waitForFunction(() => document.querySelector('#wtList .wt-row[data-id="11"]').classList.contains('can'), null, { timeout: 5000 });
  let p = patches[patches.length - 1];
  ok('PATCH 정원 14·메모 → 늦은대기도 초록 줄', p[0] === 11 && p[1].cap === 14 && p[1].memo === '정원 늘려 주심' && p[1].want_class_id === 'r001' && p[1].updated_by_name === '김현지' && p[1].name === '늦은대기' && p[1].year === 2027 && p[1].grade === '고1', JSON.stringify(p));

  // ⑤ 묶음 탭(2026-12-07 원장님 — 입학 진행중 · 계속 대기 · 등록 · 불합격 · 입학 의사 없음 · 블랙) + 상태 바꾸기 → 삭제
  const tabs = () => pg.evaluate(() => [...document.querySelectorAll('#wtGrp button')].map(b => b.textContent.replace(/\s+/g, ' ').trim() + (b.classList.contains('on') ? '*' : '')));
  r = await tabs();
  ok('예비 명단 단계 탭 여섯 개(2026-12-08 — NEW 입학 문의·통화함(상담 칸 없는 DB는 대기)·입테 예정·입테 완료·등록·등록 안 함) · 옛 완료 줄은 등록에', r.length === 6 && r[0] === 'NEW 입학 문의 0' && /^대기 \d+\*$/.test(r[1]) && r[2] === '입테 예정 0' && r[3] === '입테 완료 0' && r[4] === '등록 1' && r[5] === '등록 안 함 0', JSON.stringify(r));
  promptAnswer = '다른 학원 등록'; dialogs = [];
  await pg.selectOption('#wtList .wt-row[data-id="11"] select[data-act="status"]', '의사없음');
  await pg.waitForFunction(() => !document.querySelector('#wtList .wt-row[data-id="11"]'), null, { timeout: 5000 });
  p = patches[patches.length - 1];
  ok('상태 드롭다운 입학 의사 없음 → 메모 묻고 PATCH status 의사없음·메모·누가 → 계속 대기에서 빠짐', /「입학 의사 없음」/.test(dialogs[0] || '') && /비워도/.test(dialogs[0] || '') && p[0] === 11 && p[1].status === '의사없음' && p[1].done_note === '다른 학원 등록' && p[1].done_by_name === '김현지', JSON.stringify(p));
  await pg.click('#wtGrp button[data-grp="종료"]');
  r = await pg.evaluate(() => ({ rows: [...document.querySelectorAll('#wtList .wt-row')].map(e => e.getAttribute('data-id') + ':' + e.querySelector('.wt-stg').textContent + ':' + e.querySelector('.wt-stg').title),
    acts: [...document.querySelectorAll('#wtList .wt-row[data-id="11"] .wt-acts button,#wtList .wt-row[data-id="11"] .wt-acts select')].map(b => b.tagName === 'SELECT' ? '[' + [...b.options].map(o => o.textContent).join('/') + ']' : b.textContent.trim()) }));
  ok('등록 안 함 탭 — 단계 알약 「등록 안 함 · 입학 의사 없음」(메모는 title) · 다음 할 일 [다시 대기로] + [⋯](단계 바꾸기·삭제)', r.rows.length === 1 && r.rows[0] === '11:등록 안 함입학 의사 없음:다른 학원 등록' && r.acts.join(',') === '다시 대기로,[상태 바꾸기…/다시 대기로/등록/등록 안 함 · 불합격/등록 안 함 · 입학 제한],삭제', JSON.stringify(r));
  promptAnswer = ''; dialogs = [];
  await pg.selectOption('#wtList .wt-row[data-id="11"] select[data-act="status"]', '블랙');
  await pg.waitForFunction(() => /입학 제한/.test((document.querySelector('#wtList .wt-row[data-id="11"] .wt-stg') || {}).textContent || ''), null, { timeout: 5000 });
  p = patches[patches.length - 1];
  await pg.click('#wtGrp button[data-grp="종료"]');
  r = await pg.evaluate(() => document.querySelector('#wtList .wt-row[data-id="11"] .wt-stg').textContent);
  ok('블랙(화면 이름 입학 제한)으로 바꾸면 등록 안 함 · 입학 제한(메모 비움)', p[0] === 11 && p[1].status === '블랙' && p[1].done_note === '' && r === '등록 안 함입학 제한', JSON.stringify(p) + ' ' + r);
  const actBefore = acts.length;
  await pg.click('#wtList .wt-row[data-id="11"] button[data-act="restore"]');
  await pg.waitForFunction(() => !document.querySelector('#wtList .wt-row[data-id="11"]'), null, { timeout: 5000 });
  await pg.click('#wtGrp button[data-grp="통화"]');
  ok('[다시 대기로] → status 대기 · 대기 탭에 다시', patches[patches.length - 1][1].status === '대기' && !!(await pg.$('#wtList .wt-row[data-id="11"]')));
  await pg.click('#wtGrp button[data-grp="등록"]');
  r = await pg.evaluate(() => (document.querySelector('#wtList .wt-row[data-id="14"] .wt-stg') || {}).textContent || '');
  ok('등록 탭 — 옛 완료 줄은 「등록」으로', r === '등록', r);
  dialogs = []; confirmNo = true;
  await pg.click('#wtList .wt-row[data-id="14"] button[data-act="del"]');
  await pg.waitForTimeout(300);
  r = await pg.evaluate(() => !!document.querySelector('#wtList .wt-row[data-id="14"]'));
  ok('[삭제] 확인 창에서 취소하면 그대로', /지울까요/.test(dialogs[0] || '') && /되돌릴 수 없|기록이 남지/.test(dialogs[0] || '') && r && dels.length === 0, JSON.stringify(dialogs));
  confirmNo = false;
  await pg.click('#wtList .wt-row[data-id="14"] button[data-act="del"]');
  await pg.waitForFunction(() => !document.querySelector('#wtList .wt-row[data-id="14"]'), null, { timeout: 5000 });
  await pg.waitForTimeout(700);
  r = await pg.evaluate(() => ({ empty: (document.querySelector('#wtList .mgr-empty') || {}).textContent || '', tab: document.querySelector('#wtGrp button[data-grp="등록"]').textContent }));
  ok('[삭제] 확인 → DELETE id=14 → 등록 탭 비어 있음', dels.join(',') === '14' && /등록에 학생이 없어요/.test(r.empty) && /등록 0/.test(r.tab), JSON.stringify(r) + ' ' + dels.join(','));
  ok('상태 바꾸기·삭제는 티쳐스 활동 알림 묶음으로', acts.slice(actBefore).some(a => JSON.stringify(a).includes('삭제')) && acts.some(a => /상태 입학 제한/.test(JSON.stringify(a))), JSON.stringify(acts.slice(-2)).slice(0, 200));
  await pg.click('#wtGrp button[data-grp="통화"]');

  // ⑥ 재원 슈스 반 이동 대기
  await pg.click('#wtKinds button[data-kind="재원"]');
  r = await pg.evaluate(() => ({ year: document.getElementById('wt-year').value, g: [...document.querySelectorAll('#wt-grade option')].map(o => o.textContent).slice(7, 10).join('|') }));
  ok('재원 종류로 바꾸면 연도 = 지금 학년도(2026) · 학년 표기 그대로', r.year === '2026' && r.g === '고1|고2|고3', JSON.stringify(r));
  r = await pg.evaluate(() => ({ title: document.getElementById('wtListTitle').textContent, stu: document.getElementById('wtStuRow').style.display, names: [...document.querySelectorAll('#wtList .wt-row .wt-l1 b')].map(e => e.textContent),
    l2: document.querySelector('#wtList .wt-row[data-id="13"] .wt-info').textContent, can: document.querySelector('#wtList .wt-row[data-id="13"]').classList.contains('can'), opts: [...document.querySelectorAll('#wtStuList option')].map(o => o.value) }));
  ok('재원 명단 — 김하늘 1명 · 이동 희망 반 + 지금 반 · 정원 3 = 3명이라 아직 아님', r.title === '재원 슈스 반 이동 대기 명단' && r.names.join(',') === '김하늘' && /이동 희망정규 고1 나 · 일 11:00 · 승연T 3명 \/ 정원 3/.test(r.l2) && /지금 반가 금5:30/.test(r.l2) && !r.can, JSON.stringify(r));
  ok('학생 찾기 목록 = 재원생만(퇴원 제외) 이름 · 학교 · 학년', r.stu === 'flex' && r.opts.join('|') === '박보검 · 화정고 · 고1|김하늘 · 화정고 · 고1|최유리 · 서정중 · 중2', r.opts.join('|'));
  await pg.click('#wtSave');
  r = await pg.evaluate(() => document.getElementById('wtStatus').textContent);
  ok('학생을 안 고르면 거절', /학생을 골라/.test(r), r);
  await pg.fill('#wt-stu', '박보검 · 화정고 · 고1');
  await pg.dispatchEvent('#wt-stu', 'change');
  r = await pg.evaluate(() => ({ name: document.getElementById('wt-name').value, school: document.getElementById('wt-school').value, grade: document.getElementById('wt-grade').value, phone: document.getElementById('wt-phone').value, info: document.getElementById('wtStuInfo').textContent }));
  ok('학생을 고르면 이름·학교·학년·학부모님 연락처·지금 반이 채워짐', r.name === '박보검' && r.school === '화정고' && r.grade === '고1' && r.phone === '01011112222' && /지금 반: 가 금5:30 · 나 일11:00/.test(r.info), JSON.stringify(r));
  await pg.click('#wtBook button[data-book="정규"]');
  await pg.selectOption('#wt-class', 'r002');
  await pg.fill('#wt-memo', '승연T 반으로');
  await pg.click('#wtSave');
  await pg.waitForFunction(() => /✓|거절|주세요|못했/.test(document.getElementById('wtStatus').textContent), null, { timeout: 5000 });
  console.log('    상태:', await pg.evaluate(() => document.getElementById('wtStatus').textContent));
  const b2 = posts[posts.length - 1];
  ok('POST — 재원·student_id 1·이동 희망 r002·정원 = 지금 인원 3', b2.kind === '재원' && b2.student_id === 1 && b2.want_class_id === 'r002' && b2.cap === 3 && b2.memo === '승연T 반으로', JSON.stringify(b2));
  // 반에서 한 명 빠지면(명단 갱신) 초록으로
  TT[1].roster = '박보검 a';
  await pg.click('#wtListCard .wt-head .bt .wt-pill:last-child');
  await pg.waitForFunction(() => document.querySelector('#wtList .wt-row[data-id="13"]') && document.querySelector('#wtList .wt-row[data-id="13"]').classList.contains('can'), null, { timeout: 5000 });
  r = await pg.evaluate(() => ({ l2: document.querySelector('#wtList .wt-row[data-id="13"] .wt-l2').textContent, btn: document.querySelector('#wtList .wt-row[data-id="13"] button[data-act="moved"]').className, cnt: document.getElementById('wtCount').textContent }));
  ok('새로고침 뒤 고1 나 2명 < 정원 3 → 초록 줄 · 자리 있음 · [이동 완료] 초록', /2명 \/ 정원 3 · 자리 있음/.test(r.l2) && /ok/.test(r.btn) && /이동 가능 2명/.test(r.cnt), JSON.stringify(r));
  r = await pg.evaluate(() => [...document.querySelectorAll('#wtList .wt-row[data-id="13"] .wt-acts button,#wtList .wt-row[data-id="13"] .wt-acts select')].map(b => b.tagName === 'SELECT' ? 'SELECT' : b.textContent.trim()).join(','));
  ok('재원 줄 액션은 [삭제][대기 취소][고치기][이동 완료] — 상태 드롭다운 없음(종전 그대로)', r === '삭제,대기 취소,고치기,이동 완료', r);
  dialogs = [];
  await pg.click('#wtList .wt-row[data-id="13"] button[data-act="moved"]');
  await pg.waitForFunction(() => !document.querySelector('#wtList .wt-row[data-id="13"]:not(.done)'), null, { timeout: 5000 });
  p = patches[patches.length - 1];
  ok('[이동 완료] → 확인 창(전체 시간표에서 따로) → status 완료 · 반 이동 완료', /전체 시간표/.test(dialogs[0] || '') && p[0] === 13 && p[1].status === '완료' && p[1].done_note === '반 이동 완료', JSON.stringify(p));

  // ⑦ 등록으로 전환 → 신입 폼 → 등록 → 완료
  await pg.evaluate(() => { location.hash = '#new'; });
  await pg.evaluate(() => showTab('new'));
  await pg.selectOption('#f-grade', '2026 중등 3학년');
  await pg.waitForFunction(() => [...document.getElementById('f-classA').options].every(o => !o.value || /중3/.test(o.textContent)));
  r = await pg.evaluate(() => ({ lab: document.getElementById('f-classA-l').textContent, b: getComputedStyle(document.getElementById('f-classB-w')).display, ns: getComputedStyle(document.getElementById('f-ns-row')).display, note: document.getElementById('f-once-note').textContent, a: [...document.getElementById('f-classA').options].map(o => o.value) }));
  ok('중3 = 주 1회 — 정규 수업 반 하나만(나 반·내신 칸 숨김, 짝 반 안내) · 반 목록은 중3 반만', r.lab === '정규 수업 반 (주 1회)' && r.b === 'none' && r.ns === 'none' && /내신 시간표의 같은 반/.test(r.note) && r.a.join(',') === ',r010', JSON.stringify(r));
  await pg.selectOption('#f-grade', '2026 고등 1학년');
  await pg.waitForFunction(() => [...document.getElementById('f-classA').options].some(o => o.value === 'r001'));
  r = await pg.evaluate(() => ({ lab: document.getElementById('f-classA-l').textContent, b: getComputedStyle(document.getElementById('f-classB-w')).display, a: [...document.getElementById('f-classA').options].map(o => o.value) }));
  ok('고1 = 가·나 칸 그대로 · 반 목록은 고1 반만', r.lab === '정규 가 반' && r.b !== 'none' && !r.a.includes('r010') && r.a.includes('r002'), JSON.stringify(r));
  // 2027 학년은 지금(2026) 학년 기준 — '2027 고등 1학년'은 지금 중3이라 중3 반·주 1회 (2026-11-10 원장님 "지금은 2026 기준")
  await pg.evaluate(() => { const sel = document.getElementById('f-grade'); const v = [...sel.options].map(o => o.value).find(x => /^20\d\d 고등 1학년$/.test(x) && +x.slice(0, 4) > wtNowYear()); sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); });
  await pg.waitForFunction(() => [...document.getElementById('f-classA').options].every(o => !o.value || /중3/.test(o.textContent)));
  r = await pg.evaluate(() => ({ lab: document.getElementById('f-classA-l').textContent, note: document.getElementById('f-once-note').textContent, a: [...document.getElementById('f-classA').options].map(o => o.value), key: fGradeKey() }));
  ok('다음 학년도 고1 = 지금 중3 → 중3 반만·주 1회·안내', r.key === '중3' && r.lab === '정규 수업 반 (주 1회)' && r.a.join(',') === ',r010' && /지금\(\d{4}\) 중3이라 중3 반에서/.test(r.note), JSON.stringify(r));
  await pg.selectOption('#f-grade', '');
  await pg.evaluate(() => showTab('wait'));
  r = await pg.evaluate(() => { const sel = document.getElementById('f-grade'); return { tag: sel.tagName, opts: [...sel.options].map(o => o.value), groups: [...sel.querySelectorAll('optgroup')].map(g => g.label) }; });
  ok('신입 슈스 학년 = 드롭다운(2026-11-10) — 2026 중등 3학년 포함, 이번·다음 학년도 중1~고3', r.tag === 'SELECT' && r.opts.includes('2026 중등 3학년') && r.opts.includes('2027 고등 1학년') && r.opts.includes('2026 중등 1학년') && r.groups[0] === '2026학년도 (지금)' && r.groups[1] === '2027학년도 (예비)', JSON.stringify(r));
  await pg.click('#wtKinds button[data-kind="예비"]');
  ok('예비로 돌아오면 연도 = 다음 학년도(2027)', await pg.$eval('#wt-year', e => e.value) === '2027');
  await pg.click('#wtList .wt-row[data-id="12"] button[data-act="conv"]');
  r = await pg.evaluate(() => ({ hash: location.hash, name: document.getElementById('f-name').value, school: document.getElementById('f-school').value, grade: document.getElementById('f-grade').value, pp1: document.getElementById('f-pp1').value, clsA: document.getElementById('f-classA').value, memo: document.getElementById('f-memo').value, st: document.getElementById('regStatus').textContent, open: document.querySelector('#formCard details.extra').open }));
  ok('[등록으로 전환] → 신입 슈스 폼에 이름·학교·2027 고등 1학년·희망 반(정규 가 r001) 채움 + 안내', r.hash === '#new' && r.name === '이른대기' && r.school === '화수고' && r.grade === '2027 고등 1학년' && r.clsA === 'r001' && r.memo === '슈톡에서 올림' && r.open && /학생 휴대폰 번호를 넣고/.test(r.st), JSON.stringify(r));
  await pg.fill('#f-pstu', '01099990000'); await pg.fill('#f-pp1', '01012341234');
  { // 이미 등록된 같은 학생(이름·학부모님 번호·학교) — 새로 등록하지 않고 '그대로 등록'도 없다 (2026-12-12)
    const dup = { id: 777, seq: 1, name: '이른대기', school: '화수고등학교', grade: '2026 중등 3학년', student_id: '12341234', enrolled: '', code: 'dupcode001', teacher: '' };
    STU.push(dup); const n0 = regs.length;
    await pg.click('#regBtn');
    await pg.waitForFunction(() => /이미 등록된 학생/.test(document.getElementById('warnList').textContent), null, { timeout: 8000 });
    r = await pg.evaluate(() => ({ force: getComputedStyle(document.getElementById('wbForce')).display, link: !!document.getElementById('wbLink'), st: document.getElementById('regStatus').textContent, done: getComputedStyle(document.getElementById('doneCard')).display }));
    ok('이미 등록된 같은 학생 — 등록하지 않음 · [그대로 등록] 숨김 · 대기 줄 연결 버튼', regs.length === n0 && r.force === 'none' && r.link && /새로 등록하지 않았/.test(r.st) && r.done === 'none', JSON.stringify(r));
    STU.splice(STU.indexOf(dup), 1); await pg.evaluate(() => hideWarn()); }
  await pg.click('#regBtn');
  await pg.waitForFunction(() => /입학으로 바꿨/.test(document.getElementById('doneWait').textContent), null, { timeout: 8000 });
  p = patches[patches.length - 1];
  // ⑦-8b 신입생 등록 안내 알림톡(2026-11-10) — 등록 완료 화면에서 눌러서 보낸다
  await pg.waitForFunction(() => !document.getElementById('nwGo').disabled, null, { timeout: 5000 });
  r = await pg.evaluate(() => ({ first: document.getElementById('nwFirst').value, place: document.getElementById('nwPlace').value, pv: document.getElementById('nwPv').textContent,
    whos: [...document.querySelectorAll('.nw-w')].map(x => x.value + ':' + (x.checked ? 1 : 0) + (x.disabled ? 'x' : '')) }));
  ok('신입 안내 — 첫 수업은 고른 반(금 5:30 고1 가)의 다음 날짜 · 받는 분 학생·학부모님1 체크(학부모님2 번호 없음) · 미리보기에 이름', /^\d{1,2}\/\d{1,2}\(금\) 5:30 고1 가$/.test(r.first) && r.whos.join(',') === '학생:1,학부모1:1,학부모2:0x' && /이른대기 학생의 등록이 완료/.test(r.pv) && /첫 수업: \d/.test(r.pv), JSON.stringify(r));
  // 첫 수업은 그 주 시간표(정규/내신·학년 예외)에 맞는 반만 — 오늘 지난 수업은 건너뜀 (2026-11-10 점검)
  r = await pg.evaluate(() => {
    const t = todayYmdKST(), base = new Date(t + 'T00:00:00Z');
    const wed = d => nwYmd(nwWed(d)), dayCh = i => NW_DAYS.charAt(new Date(base.getTime() + i * 864e5).getUTCDay());
    const P = {}; for (let i = 0; i < 35; i += 7){ const d = new Date(base.getTime() + i * 864e5); P[wed(d)] = { book: '내신', overrides: { 중2: '정규' } }; }
    const reg = { book: '정규', day: dayCh(1), start_time: '5:30', name: '고1 가', location: '화정센터' };
    const ns = { book: '내신', day: dayCh(2), start_time: '5:30', name: '고1 화정A', location: '민트초코' };
    const a = nwFirstClass([reg, ns], P, '고1');           // 내신 주 → 정규 반은 건너뛰고 내신 반
    const b = nwFirstClass([reg, ns], P, '중2');           // 중2는 예외로 정규
    const c = nwFirstClass([reg, ns], null, '고1');        // 기간을 못 읽으면 반 구분 없이 가장 이른 수업
    const once = nwFirstClass([{ book: '정규', day: dayCh(3), start_time: '11:00', name: '정리정독 중3', location: '본원' }], P, '중3');   // 중3은 짝 반이라 그대로
    const past = nwFirstClass([{ book: '내신', day: dayCh(0), start_time: '오전7:00', name: '이른 수업', location: '본원' }], P, '고1');  // 오늘 아침 수업은 지남 → 다음 주
    return { a: a && a.text, ap: a && a.place, b: b && b.text, c: c && c.text, once: once && once.text, past: past && past.text, pastExpect: (d => (d.getUTCMonth()+1)+'/'+d.getUTCDate())(new Date(base.getTime() + 7*864e5)),
      kst: new Date(Date.now() + 9*3600e3).getUTCHours() };
  });
  ok('첫 수업 — 내신 주는 내신 반·장소, 중2 예외는 정규 반, 기간 모르면 가장 이른 수업, 중3은 짝 반 그대로',
    /고1 화정A$/.test(r.a) && /민트초코센터/.test(r.ap) && /고1 가$/.test(r.b) && /고1 가$/.test(r.c) && /정리정독 중3$/.test(r.once), JSON.stringify(r));
  ok('오늘 이미 시작한 수업은 첫 수업으로 잡지 않음', r.kst < 7 || (r.past && r.past.indexOf(r.pastExpect + '(') === 0), JSON.stringify(r));
  await pg.click('#nwGo');
  ok('수업 장소가 비면 보내지 않음', alims.length === 0 && /장소/.test(await pg.textContent('#nwMsg')));
  await pg.fill('#nwPlace', '대감빌딩 5층 이수경 국어 본원');
  await pg.click('#nwGo');
  await pg.waitForFunction(() => /보냈습니다/.test(document.getElementById('nwMsg').textContent), null, { timeout: 5000 });
  const ab = alims[0], it0 = ab && ab.items[0];
  ok('alimSend 본문 — 종류 newstu·두 분·변수(학생명·첫수업·장소·접근코드)·중복 키 N:오늘|신입', ab && ab.kind === 'newstu' && ab.items.length === 2 && it0.to === '01099990000' && it0.who === '학생' && it0.vars['학생명'] === '이른대기' && it0.vars['장소'] === '대감빌딩 5층 이수경 국어 본원' && it0.vars['접근코드'] && it0.vars['접근코드'] === ab.items[1].vars['접근코드'] && /^N:\d{4}-\d{2}-\d{2}\|신입$/.test(it0.date) && /고1 가/.test(it0.vars['첫수업']), JSON.stringify(ab));
  nwReady = false;
  await pg.evaluate(() => nwOpen({ name: '김심사', token: 't', picks: [], pstu: '01011112222', pp1: '', pp2: '' }));
  await pg.waitForFunction(() => /심사/.test(document.getElementById('nwState').textContent), null, { timeout: 5000 });
  ok('템플릿 준비 전이면 버튼 잠금 + 심사 안내', await pg.isDisabled('#nwGo'));
  nwReady = true;
  ok('등록 성공 → 대기 줄 12 입학(신입 등록 전환) + 등록 완료 카드 안내', regs.length === 1 && regs[0].name === '이른대기' && p[0] === 12 && p[1].status === '입학' && p[1].done_note === '신입 등록 전환', JSON.stringify(p));
  await pg.click('#tabWaitBtn');
  await pg.waitForFunction(() => document.querySelectorAll('#wtList .wt-row').length >= 2, null, { timeout: 5000 });   // 탭을 다시 열면 새로 받는다
  r = await pg.evaluate(() => [...document.querySelectorAll('#wtList .wt-row:not(.done) .wt-l1 b')].map(e => e.textContent));
  ok('대기 슈스로 돌아오면 전환한 학생은 대기 명단에서 빠짐', r.join(',') === '새대기,늦은대기', r.join(','));

  // ⑦-10 입학 예정자(2026-11-29 원장님 "신입 슈스 입력에 입학 예정자 기능") — 등원 시작일을 고르면 명단 토큰 '이름(M/D부터)' + 알림톡 첫 수업도 그 날부터
  await pg.evaluate(() => { showTab('new'); resetForm(); });
  r = await pg.evaluate(() => ({ chk: document.getElementById('f-pending').checked, dis: document.getElementById('f-start').disabled, note: document.getElementById('f-pend-note').textContent }));
  ok('입학 예정 칸 — 기본은 꺼짐·날짜 잠김·안내', !r.chk && r.dis && /바로 등원하는 학생은 비워 두세요/.test(r.note), JSON.stringify(r));
  await pg.fill('#f-name', '예정학생'); await pg.fill('#f-school', '화정고'); await pg.selectOption('#f-grade', '2026 고등 1학년');
  await pg.fill('#f-pstu', '01077778888'); await pg.fill('#f-pp1', '01012345678'); await pg.fill('#f-memo', '소개로 옴');
  await pg.waitForFunction(() => [...document.getElementById('f-classA').options].some(o => o.value === 'r001'));
  await pg.selectOption('#f-classA', 'r001');
  await pg.check('#f-pending');
  r = await pg.evaluate(() => ({ dis: document.getElementById('f-start').disabled, min: document.getElementById('f-start').min, note: document.getElementById('f-pend-note').textContent }));
  ok('체크하면 날짜 칸이 열리고 오늘이 최소 날짜', !r.dis && r.min === today && /첫 등원 날짜를 골라/.test(r.note), JSON.stringify(r));
  await pg.click('#regBtn');
  ok('날짜 없이 등록하면 막힘', regs.length === 1 && /등원 시작일을 오늘보다 뒤/.test(await pg.textContent('#regStatus')));
  await pg.fill('#f-start', today); await pg.evaluate(() => fPendSync());
  ok('오늘 날짜는 거절(오늘부터면 체크를 풀라는 안내)', await pg.evaluate(() => fStartYmd() === '' && /오늘보다 뒤여야/.test(document.getElementById('f-pend-note').textContent)));
  const stDay = new Date(new Date(today + 'T00:00:00Z').getTime() + 10 * 864e5), stYmd = stDay.toISOString().slice(0, 10), stMd = stDay.getUTCMonth() + 1 + '/' + stDay.getUTCDate();
  await pg.fill('#f-start', stYmd); await pg.evaluate(() => fPendSync());
  ok('뒤 날짜를 고르면 안내에 M/D부터 · 토큰 표기', new RegExp(stMd + '부터 등원').test(await pg.textContent('#f-pend-note')) && await pg.evaluate(() => fStartYmd()) === stYmd);
  ttPatches.length = 0; ttLogs.length = 0; ttAdds.length = 0;
  await pg.click('#regBtn');
  await pg.waitForFunction(() => /시간표 배정 완료/.test(document.getElementById('doneTT').textContent), null, { timeout: 8000 });
  await pg.waitForFunction(() => document.getElementById('nwFirst').value, null, { timeout: 5000 });
  for (let w = 0; w < 40 && !(ttLogs.length && ttAdds.length); w++) await pg.waitForTimeout(100);   // 기록 요청은 화면 안내보다 조금 늦게 올 수 있다
  r = await pg.evaluate(() => ({ tt: document.getElementById('doneTT').textContent, first: document.getElementById('nwFirst').value }));
  const reg2 = regs[regs.length - 1], rp = ttPatches[0];
  ok('등록 본문 — 메모에 "등원 M/D부터"가 붙음(쓴 메모 뒤)', reg2 && reg2.name === '예정학생' && reg2.memo === '소개로 옴 · 등원 ' + stMd + '부터', JSON.stringify(reg2 && reg2.memo));
  ok('명단 토큰 = 예정학생(M/D부터) — r001 명단 끝에 붙음', rp && /class_id=eq\.r001/.test(rp[0]) && rp[1].roster === TT[0].roster + ' 예정학생(' + stMd + '부터)', JSON.stringify(rp));
  ok('tt_log 사유 "신입 등록 · M/D부터 등원" · 백엔드 timetableAdd 도 같은 토큰', ttLogs.length === 1 && ttLogs[0].student === '예정학생' && ttLogs[0].reason === '신입 등록 · ' + stMd + '부터 등원' && ttAdds.length === 1 && ttAdds[0].student === '예정학생(' + stMd + '부터)' && ttAdds[0].book === '정규', JSON.stringify([ttLogs, ttAdds]));
  ok('등록 완료 안내에 토큰 표기와 자동 삭제 설명', new RegExp('예정학생\\(' + stMd + '부터\\)').test(r.tt) && /저절로 지워져요/.test(r.tt), r.tt);
  const firstMd = (/^(\d{1,2})\/(\d{1,2})\(/.exec(r.first) || []), fDay = firstMd[1] && new Date(Date.UTC(stDay.getUTCFullYear() + (+firstMd[1] < stDay.getUTCMonth() + 1 ? 1 : 0), +firstMd[1] - 1, +firstMd[2]));
  ok('신입 안내 알림톡 첫 수업은 등원 시작일 이후 첫 금요일 수업', fDay && fDay.getTime() >= stDay.getTime() && fDay.getTime() < stDay.getTime() + 7 * 864e5 && /\(금\) 5:30 고1 가$/.test(r.first), r.first);
  ok('활동 기록에 입학 예정 표시', await (async () => { await pg.waitForTimeout(800); return acts.some(b => JSON.stringify(b).includes('입학 예정 · ' + stMd + '부터 등원')); })(), JSON.stringify(acts.slice(-1)));
  await pg.evaluate(() => resetForm());
  ok('새 학생 등록으로 돌아오면 입학 예정 칸이 비워짐', await pg.evaluate(() => !document.getElementById('f-pending').checked && document.getElementById('f-start').disabled && document.getElementById('f-start').value === ''));
  await pg.click('#tabWaitBtn');
  await pg.waitForFunction(() => document.querySelectorAll('#wtList .wt-row').length >= 2, null, { timeout: 5000 });

  // ⑦-9 학년(·학교)으로 거른 학생 전부의 학부모님 연락처를 엑셀로(2026-11-06 원장님 — 고르기 칸 없이 거른 학생 모두)
  r = await pg.evaluate(() => ({ bar: document.getElementById('wtSelBar').textContent, ck: document.querySelectorAll('#wtList input[type=checkbox]').length, rows: document.querySelectorAll('#wtList .wt-row:not(.done)').length }));
  ok('고르기 칸 없음 · "계속 대기 n명"(지금 묶음) + [n명 엑셀로 받기]', r.ck === 0 && new RegExp('(대기|통화함) ' + r.rows + '명').test(r.bar) && new RegExp(r.rows + '명 엑셀로 받기').test(r.bar), JSON.stringify(r));
  await pg.click('#wtFilt button[data-f="fg"][data-v="고1"]');
  r = await pg.evaluate(() => ({ bar: document.getElementById('wtSelBar').textContent, names: [...document.querySelectorAll('#wtList .wt-row:not(.done) .wt-l1 b')].map(e => e.textContent), ph: [...document.querySelectorAll('#wtList .wt-row:not(.done) a[href^="tel:"]')].map(e => e.textContent) }));
  ok('학년 고1을 고르면 "고1 n명" — 보이는 학생 수와 같음', new RegExp('고1 ' + r.names.length + '명').test(r.bar) && r.names.length >= 1, JSON.stringify(r));
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#wtSelBar [data-sb="xlsx"]')]);
  const xf = path.join(process.env.WT_XLSX_DIR || require('os').tmpdir(), 'wt-' + Date.now() + '.xlsx'); await dl.saveAs(xf);
  const py = require('child_process').execFileSync('python3', ['-I', '-c', "import sys,zipfile,re;z=zipfile.ZipFile(sys.argv[1]);x=z.read('xl/worksheets/sheet1.xml').decode();print(z.testzip() is None, len(re.findall('<row ',x)));print('|'.join(re.findall(r'<t xml:space=\"preserve\">([^<]*)</t>',x)))", xf]).toString().split('\n');
  ok('파일 이름 = 대기슈스_예비_대기_고1_학부모님연락처_날짜.xlsx', /^대기슈스_예비_대기_고1_학부모님연락처_\d{4}-\d{2}-\d{2}\.xlsx$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  ok('엑셀 = 깨지지 않은 zip · 머리 + 고1 학생 수만큼', py[0] === 'True ' + (r.names.length + 1), py[0]);
  ok('머리글·이름·연락처(하이픈 글자)가 들어감', /^번호\|이름\|연도\|학년\|학교\|학부모님 연락처\|희망 반\|대기 시작일\|상태\|메모\|작성자\|/.test(py[1]) && r.names.every(n => py[1].includes('|' + n + '|')) && r.ph.every(p => py[1].includes(p)), py[1]);
  await pg.waitForTimeout(900);
  ok('엑셀 받기는 활동 기록(묶음)에 이름 없이 인원만', acts.some(b => JSON.stringify(b).includes('연락처 엑셀 받기')), JSON.stringify(acts.slice(-1)));
  await pg.click('#wtFilt button[data-f="fg"][data-v=""]');

  // 학년 여러 개 — 명단 위 학년 거르기에서 여러 개(같은 날 원장님 "선택창이 두 개라 혼란스러워요" → 엑셀 줄의 학년 칩은 없앰)
  r = await pg.evaluate(() => ({ xg: document.querySelectorAll('#wtSelBar button[data-xg]').length, gs: [...document.querySelectorAll('#wtFilt button[data-f="fg"]')].map(b => b.getAttribute('data-v')).filter(Boolean) }));
  ok('엑셀 줄에는 학년 칩이 없음(고르는 곳은 위 하나)', r.xg === 0 && r.gs.length >= 2, JSON.stringify(r));
  const gs = r.gs;
  for (const g of gs) await pg.click('#wtFilt button[data-f="fg"][data-v="' + g + '"]');
  r = await pg.evaluate(() => ({ bar: document.getElementById('wtSelBar').textContent, on: [...document.querySelectorAll('#wtFilt button[data-f="fg"].on')].map(b => b.getAttribute('data-v')), n: document.querySelectorAll('#wtList .wt-row:not(.done)').length }));
  if (process.env.SHOT) await pg.locator('#wtListCard').screenshot({ path: path.join(process.env.SHOT, 'wait-multi-grade.png') });
  ok('학년 칩 여러 개가 함께 켜지고 명단·엑셀 줄이 그 학년 모두 — "' + gs.join('·') + ' n명"', r.on.join(',') === gs.join(',') && new RegExp(gs.join('·') + ' ' + r.n + '명').test(r.bar), JSON.stringify(r));
  const [dl2] = await Promise.all([pg.waitForEvent('download'), pg.click('#wtSelBar [data-sb="xlsx"]')]);
  const xf2 = path.join(process.env.WT_XLSX_DIR || require('os').tmpdir(), 'wt2-' + Date.now() + '.xlsx'); await dl2.saveAs(xf2);
  const py2 = require('child_process').execFileSync('python3', ['-I', '-c', "import sys,zipfile,re;z=zipfile.ZipFile(sys.argv[1]);print(len(re.findall('<row ',z.read('xl/worksheets/sheet1.xml').decode())))", xf2]).toString().trim();
  ok('파일 이름에 학년들 · 줄 수 = 머리 + 보이는 학생', dl2.suggestedFilename().includes('_' + gs.join('·') + '_') && +py2 === r.n + 1, dl2.suggestedFilename() + ' ' + py2);
  await pg.click('#wtFilt button[data-f="fg"][data-v=""]');
  r = await pg.evaluate(() => document.querySelectorAll('#wtFilt button[data-f="fg"].on').length === 1 && document.querySelector('#wtFilt button[data-f="fg"].on').getAttribute('data-v') === '');
  ok('[전체]를 누르면 학년 고르기가 모두 풀림', r);

  // ⑦-9 이름 찾기(2026-11-12 원장님 "대기생 이름을 검색할 수 있도록")
  await pg.evaluate(() => wtSetKind('예비'));
  await pg.fill('#wtQ', '늦은');
  r = await pg.evaluate(() => ({ n: document.querySelectorAll('#wtList .wt-row').length, nm: [...document.querySelectorAll('#wtList .wt-row .wt-l1 b')].map(b => b.textContent), mark: (document.querySelector('#wtList .wt-row mark') || {}).textContent || '', note: document.getElementById('wtQNote').textContent, x: !document.getElementById('wtQx').hidden, foc: document.activeElement.id }));
  ok('이름 일부로 찾으면 그 학생만 · 찾은 글자 표시 · 입력칸 그대로', r.nm.length >= 1 && r.nm.every(n => n.includes('늦은')) && r.mark === '늦은' && /찾은 결과/.test(r.note) && r.x && r.foc === 'wtQ', JSON.stringify(r));
  await pg.fill('#wtQ', '5666');
  r = await pg.evaluate(() => [...document.querySelectorAll('#wtList .wt-row .wt-l1 b')].map(b => b.textContent));
  ok('연락처 뒤 4자리로도 찾음', r.length === 1 && r[0] === '늦은대기', JSON.stringify(r));
  await pg.fill('#wtQ', '김하늘');
  r = await pg.evaluate(() => ({ n: document.querySelectorAll('#wtList .wt-row').length, note: document.getElementById('wtQNote').textContent }));
  ok('다른 명단(재원)에 있으면 알려 줌', r.n === 0 && /재원 슈스 반 이동 대기 명단에도 1명/.test(r.note), JSON.stringify(r));
  await pg.click('#wtQNote button[data-kind]');
  r = await pg.evaluate(() => [...document.querySelectorAll('#wtList .wt-row .wt-l1 b')].map(b => b.textContent));
  ok('알림을 누르면 그 명단으로 넘어가 찾은 학생이 보임', r.length === 1 && r[0] === '김하늘', JSON.stringify(r));
  await pg.click('#wtQx');
  r = await pg.evaluate(() => ({ q: document.getElementById('wtQ').value, note: document.getElementById('wtQNote').textContent, x: document.getElementById('wtQx').hidden }));
  ok('[지우기]로 찾기를 풂', r.q === '' && r.note === '' && r.x, JSON.stringify(r));
  await pg.evaluate(() => wtSetKind('예비'));

  // ⑦-10 입학상담(2026-12-06 원장님 — 문의 → 상담 → 입학테스트 → 결과 안내, 허브 마이그레이션 202612060001)
  r = await pg.evaluate(() => ({ btn: document.querySelectorAll('#wtList button[data-act="cs"]').length, via: document.getElementById('wtViaRow').style.display }));
  ok('마이그레이션 전(cs_* 칸 없음)에는 [입학상담]·문의 경로가 숨음', r.btn === 0 && r.via === 'none', JSON.stringify(r));
  const tmr = new Date(Date.parse(today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
  const CS0 = { cs_stage: '', cs_via: '', cs_by: null, cs_by_name: '', cs_at: null, cs_note: '', test_by: null, test_by_name: '', test_at: null, test_score: '', test_result: '', test_note: '', result_note: '', cs_log: [], cs_mode: '', test_loc: '' };
  WL.forEach(x => Object.assign(x, JSON.parse(JSON.stringify(CS0)), x.id === 11 ? { cs_stage: '상담 예정', cs_via: '카카오톡', cs_by: 'u-ej', cs_by_name: '이은지', cs_at: tmr + 'T07:00:00Z' } : {}));
  await pg.click('#wtListCard .wt-head .bt .wt-pill:last-child');
  await pg.waitForFunction(() => /^NEW 입학 문의 [1-9]/.test((document.querySelector('#wtGrp button[data-grp="문의"]') || {}).textContent || ''), null, { timeout: 6000 });
  r = await pg.evaluate(() => [...document.querySelectorAll('#wtGrp button')].map(b => b.textContent.replace(/\s+/g, ' ').trim()));
  ok('묶음 탭 맨 앞 「NEW 입학 문의」 — 통화 기록이 없는 대기 학생', /^NEW 입학 문의 [1-9]/.test(r[0] || ''), JSON.stringify(r));
  await pg.click('#wtGrp button[data-grp="문의"]');
  await pg.waitForFunction(() => document.querySelectorAll('#wtList .wt-l1 a.wt-nm').length >= 1, null, { timeout: 6000 });
  r = await pg.evaluate(() => { const row = document.querySelector('#wtList .wt-row'); const id = row.getAttribute('data-id');
    return { id, nm: row.querySelector('.wt-l1 a.wt-nm').getAttribute('href'), menu: [...row.querySelectorAll('.wt-more .mm a')].map(a => a.textContent + '|' + a.getAttribute('href')), cs: row.querySelectorAll('button[data-act="cs"]').length, conv: row.querySelectorAll('[data-act="conv"]').length }; });
  ok('학생 이름 = 입학 화면 링크 · ⋯ 메뉴 [입학 화면 열기 ↗] · [입학상담]·[신입 폼으로 등록] 버튼 없음', /admission\.html\?w=/.test(r.nm) && r.nm.endsWith('?w=' + r.id) && r.menu.length === 1 && /^입학 화면 열기 ↗\|.*admission\.html\?w=/.test(r.menu[0]) && r.cs === 0 && r.conv === 0, JSON.stringify(r));
  r = await pg.evaluate(() => { const o = window.open; let got = ''; window.open = u => { got = u; }; wtCsOpen(11); window.open = o; return got; });
  ok('다가오는 일정·오늘 할 일에서 학생을 누르면 입학 화면이 새 창으로', /admission\.html\?w=11$/.test(r), r);
  r = await pg.evaluate(() => {
    const row = [...document.querySelectorAll('#wtList .wt-row')].find(e => e.querySelector('.wt-l1 > :first-child').textContent === '늦은대기');
    return { pill: (row.querySelector('.wt-stg') || {}).textContent, info: row.querySelector('.wt-info').textContent, via: document.getElementById('wtViaRow').style.display,
      ag: [...document.querySelectorAll('#wtAgenda button')].map(b => b.textContent), agh: (document.querySelector('#wtAgenda .ah') || {}).textContent,
      st: [...document.querySelectorAll('#wtFilt button[data-f="fst"]')].map(b => b.textContent.replace(/\s+/g, ' ').trim()) };
  });
  ok('단계 알약 「NEW 입학 문의」(통화 전) · 정보에 문의 경로·상담 일시(오후 4:00)·이은지 팀장님', r.pill === 'NEW 입학 문의' && /문의카카오톡/.test(r.info) && /상담.*오후 4:00 · 이은지 팀장님/.test(r.info), JSON.stringify(r));
  ok('다가오는 상담·입학테스트 1건 — 날짜·상담·이름·맡은 분', r.ag.length === 1 && /상담/.test(r.ag[0]) && /늦은대기/.test(r.ag[0]) && /이은지 팀장님/.test(r.ag[0]) && /1건/.test(r.agh), JSON.stringify(r.ag));
  ok('옛 상담 단계 칩은 없음(위 단계 탭으로) · 등록 폼에 문의 경로', r.st.length === 0 && r.via === 'flex', JSON.stringify(r));
  // 문의 접수로 등록
  await pg.fill('#wt-name', '문의학생'); await pg.selectOption('#wt-via', '전화'); await pg.click('#wtSave');
  await pg.waitForFunction(() => /문의학생/.test(document.getElementById('wtStatus').textContent));
  let pb = posts[posts.length - 1];
  ok('문의 경로를 고르고 올리면 cs_stage 문의 · cs_via 전화 · 기록 한 줄', pb.cs_stage === '문의' && pb.cs_via === '전화' && pb.cs_log.length === 1 && /문의 접수 · 전화/.test(pb.cs_log[0].what) && pb.cs_log[0].by === '김현지', JSON.stringify(pb));
  // 입학상담 창 — 상담 잡기 + DM
  const openCs = async name => { await pg.evaluate(n => { const row = [...document.querySelectorAll('#wtList .wt-row')].find(e => e.querySelector('.wt-l1 > :first-child').textContent === n); WT.cs = +row.getAttribute('data-id'); wtRender(); }, name); await pg.waitForSelector('#wtList .wt-cspan'); };
  await openCs('문의학생'); const qid = WL.find(x => x.name === '문의학생').id;
  r = await pg.evaluate(() => ({ steps: [...document.querySelectorAll('.wt-cspan .cs-steps button')].map(b => b.textContent), by: [...document.querySelectorAll('.wt-cspan .c-by optgroup')].map(g => g.label + ':' + [...g.querySelectorAll('option')].map(o => o.textContent).join(',')) }));
  ok('입학상담 창 — 단계 6개 · 맡은 분 드롭다운 맨 위 입학상담 세 분', r.steps.join(',') === '문의,상담 예정,상담 완료,입테 예정,입테 완료,결과 안내' && r.by[0] === '입학상담:박언호 대표님,이은지 팀장님,남주혜 센터장님' && /그 밖의 선생님:김현지/.test(r.by[1]), JSON.stringify(r));
  await pg.selectOption('.wt-cspan .c-by', 'u-park'); await pg.selectOption('.wt-cspan .c-via', '방문');
  const n0 = patches.length;
  await pg.click('.wt-cspan button[data-act="cssave"]');
  await pg.waitForFunction(() => /저장했습니다/.test((document.querySelector('.wt-cspan .c-st') || {}).textContent || ''), null, { timeout: 5000 });
  await pg.waitForTimeout(300);
  let pt = patches.slice(n0).find(x => x[0] === qid)[1];
  ok('저장 PATCH — 상담 일시 칸 없음 · 단계 「상담 예정」 · 맡은 분 id·이름 · 기록', !(await pg.$('.wt-cspan .c-at')) && pt.cs_stage === '상담 예정' && !pt.cs_at && pt.cs_by === 'u-park' && pt.cs_by_name === '박언호대표님' && pt.cs_via === '방문' && pt.cs_log.length === 2 && /상담 예정 · 문의 경로 방문 · 상담 박언호 대표님/.test(pt.cs_log[1].what), JSON.stringify(pt));
  let nt = notes[notes.length - 1];
  ok('맡은 분께 슈톡 DM(msg_note_send) — 첫 줄 「[입학상담] 문의학생 상담 맡음」 · 300자 안', notes.length === 1 && nt.p_to.join() === 'u-park' && /^\[입학상담\] 문의학생 상담 맡음/.test(nt.p_text) && nt.p_text.length <= 300 && /문의 경로: 방문/.test(nt.p_text), JSON.stringify(nt));
  ok('DM 할 일의 휴대폰 알림(msg-push hand)', pushes.some(x => x.action === 'hand' && x.task_id === 901), JSON.stringify(pushes));
  r = await pg.evaluate(() => ({ st: document.querySelector('.wt-cspan .c-st').textContent, log: document.querySelector('.wt-cspan .cs-log').textContent }));
  ok('저장 안내에 DM 보낸 것 · 창 아래 기록', /박언호 대표님 상담 일정을 슈톡 DM으로 알렸어요/.test(r.st) && /김현지 · 상담 예정/.test(r.log), JSON.stringify(r));
  // 같은 내용으로 다시 저장 — 바뀐 게 없으면 저장·DM 없음
  const n1 = patches.length; await pg.click('.wt-cspan button[data-act="cssave"]'); await pg.waitForTimeout(300);
  r = await pg.evaluate(() => document.querySelector('.wt-cspan .c-st').textContent);
  ok('바뀐 게 없으면 저장하지 않음', patches.length === n1 && notes.length === 1 && /바뀐 내용이 없어요/.test(r), r);
  // 입학테스트를 내가 맡음 — 본인에게는 DM 없음
  await pg.fill('.wt-cspan .c-note', '모의고사 3등급, 문학 약함'); await pg.selectOption('.wt-cspan .c-tby', 'u-hj'); await pg.fill('.wt-cspan .c-tat', tmr + 'T17:00');
  await pg.click('.wt-cspan button[data-act="cssave"]');
  await pg.waitForFunction(() => /본인이 맡은/.test((document.querySelector('.wt-cspan .c-st') || {}).textContent || ''), null, { timeout: 5000 });
  pt = patches[patches.length - 1][1];
  ok('상담 내용 + 테스트 일정 → 단계 「입테 예정」 · 상담 DM은 다시 안 감 · 본인 테스트는 DM 없다고 안내', pt.cs_stage === '입테 예정' && pt.test_by_name === '김현지' && notes.length === 2 && notes[1].p_to.join() === 'u-hj', JSON.stringify([pt.cs_stage, notes.length]));
  r = await pg.evaluate(() => [...document.querySelectorAll('#wtGrp button')].map(b => b.textContent.replace(/\s+/g, ' ').trim() + (b.classList.contains('on') ? '*' : '')));
  ok('입학테스트 일정을 잡으면 저절로 「입테 예정」 탭으로 옮겨 가고 열린 창도 따라감', /^입테 예정 [1-9]\d*\*$/.test(r[2]) && !!(await pg.$('.wt-cspan')), JSON.stringify(r));
  r = await pg.evaluate(() => ({ steps: !!document.querySelector('.wt-cspan .cs-steps:not([hidden])'), next: [...document.querySelectorAll('#wtList .wt-row')].map(e => { const a = e.querySelector('.wt-acts > a.pri'); return a ? a.textContent + '|' + a.getAttribute('href') : ''; }).filter(Boolean) }));
  ok('입학상담 창에 단계 알약을 고르는 칸이 없음 · 입테 예정 줄의 다음 할 일 = [입테 진행하기 ↗](입학 화면 ?w=)', !r.steps && r.next.length >= 1 && /^입테 진행하기 ↗\|https:\/\/coke4497-sys\.github\.io\/shueguk-hub\/admission\.html\?w=\d+$/.test(r.next[0]), JSON.stringify(r));
  // 단계 바꾸기 드롭다운 — 입테 전으로 되돌리기 ↔ 입테 예정으로(2026-12-08 단계 통일)
  const csRow = () => pg.evaluate(() => { const row = [...document.querySelectorAll('#wtList .wt-row')].find(e => e.querySelector('.wt-cspan')) || null; return row && row.getAttribute('data-id'); });
  let cid = await csRow();
  r = await pg.evaluate(id => [...document.querySelector('#wtList .wt-row[data-id="' + id + '"] select[data-act="status"]').options].map(o => o.textContent).join('/'), cid);
  ok('입테 예정 줄의 단계 바꾸기 = 입테 전으로 되돌리기 · 등록 · 등록 안 함 셋', r === '상태 바꾸기…/입테 전으로 되돌리기/등록/등록 안 함 · 불합격/등록 안 함 · 입학 의사 없음/등록 안 함 · 입학 제한', r);
  await pg.selectOption('#wtList .wt-row[data-id="' + cid + '"] select[data-act="status"]', '대기'); await pg.waitForTimeout(400);
  pt = patches[patches.length - 1][1];
  r = await pg.evaluate(() => [...document.querySelectorAll('#wtGrp button')].map(b => b.textContent.replace(/\s+/g, ' ').trim() + (b.classList.contains('on') ? '*' : '')));
  ok('「입테 전으로 되돌리기」 → 상태 대기 · 단계 상담 완료 · 통화함 탭으로', pt.status === '대기' && pt.cs_stage === '상담 완료' && /입테 전으로/.test(JSON.stringify(pt.cs_log)) && /^통화함 [1-9]\d*\*$/.test(r[1]), JSON.stringify([pt.status, pt.cs_stage, r]));
  r = await pg.evaluate(id => [...document.querySelector('#wtList .wt-row[data-id="' + id + '"] select[data-act="status"]').options].map(o => o.textContent).join('/'), cid);
  ok('통화함 줄의 단계 바꾸기 맨 위 「입테 예정으로」', /^상태 바꾸기…\/입테 예정으로\/등록/.test(r), r);
  await pg.selectOption('#wtList .wt-row[data-id="' + cid + '"] select[data-act="status"]', '진행'); await pg.waitForTimeout(400);
  pt = patches[patches.length - 1][1];
  ok('「입테 예정으로」 → 단계 입테 예정 · 기록 한 줄', pt.status === '대기' && pt.cs_stage === '입테 예정' && /입테 예정으로/.test(JSON.stringify(pt.cs_log)), JSON.stringify([pt.status, pt.cs_stage]));
  if (!(await pg.$('#wtList .wt-cspan'))) await openCs(await pg.evaluate(id => document.querySelector('#wtList .wt-row[data-id="' + id + '"] .wt-l1 b').textContent, cid));
  // 상담 방식·테스트 장소 (2026-12-07 원장님 — 일정은 대기 슈스에서 잡는다)
  await pg.click('.wt-cspan .cs-mode button[data-mode="전화"]'); await pg.selectOption('.wt-cspan .c-tloc', '화정센터'); await pg.selectOption('.wt-cspan .c-tby', 'u-park');
  const nn = notes.length; await pg.click('.wt-cspan button[data-act="cssave"]');
  await pg.waitForFunction(() => /저장했습니다/.test((document.querySelector('.wt-cspan .c-st') || {}).textContent || ''), null, { timeout: 5000 });
  pt = patches[patches.length - 1][1];
  // 상담 방식만 바뀌어도 상담 맡은 분께 DM(2026-12-08 Codex 검토) — 상담·입학테스트 두 통
  const nnew = notes.slice(nn).map(n => n.p_text);
  ok('상담 방식 전화 · 테스트 장소 화정센터 저장 · DM 첫 줄에 장소 · 방식 바뀐 상담 DM', pt.cs_mode === '전화' && pt.test_loc === '화정센터' && nnew.length === 2 && nnew.some(t => /입학테스트 .* · 화정센터\n/.test(t)) && nnew.some(t => /상담 .*· 전화\n/.test(t)) && /상담 방식 전화/.test(pt.cs_log[pt.cs_log.length - 1].what), JSON.stringify([pt.cs_mode, pt.test_loc, nnew]));
  // 탈락 → 상태 입테탈락
  dialogs = [];
  await pg.fill('.wt-cspan .c-score', '41점'); await pg.selectOption('.wt-cspan .c-tres', '탈락');
  await pg.click('.wt-cspan button[data-act="cssave"]');
  await pg.waitForFunction(() => !document.querySelector('.wt-cspan'), null, { timeout: 5000 });
  pt = patches[patches.length - 1];
  ok('테스트 결과 탈락 → 「입테탈락으로 바꿀까요?」 확인 뒤 상태 입테탈락(메모 점수)', dialogs.some(d => /입테탈락/.test(d)) && pt[0] === qid && pt[1].status === '입테탈락' && /41점/.test(pt[1].done_note) && patches[patches.length - 2][1].cs_stage === '입테 완료', JSON.stringify(pt));
  // 통화 기록(2026-12-08 원장님 "이미 통화한 계속 대기자와 한번도 연락하지 않은 신규 대기자가 구분되지 않아요")
  await pg.click('#wtGrp button[data-grp="문의"]'); await pg.waitForTimeout(200);
  r = await pg.evaluate(() => [...document.querySelectorAll('#wtList .wt-sec')].map(e => e.textContent));
  ok('NEW 입학 문의 묶음 머리 · 줄마다 단계 알약 · 다음 할 일 [통화했어요]', /^NEW 입학 문의 \d+명/.test(r[0] || '') && (await pg.$eval('#wtList .wt-stg.s-문의', e => e.textContent)) === 'NEW 입학 문의' && /^통화 결과 기록/.test(await pg.$eval('#wtList .wt-row .wt-acts > a.pri', e => e.textContent)) && /admission\.html\?w=\d+&call=1$/.test(await pg.$eval('#wtList .wt-row .wt-acts > a.pri', e => e.getAttribute('href'))), JSON.stringify(r));
  const calRow = await pg.evaluate(() => { const e = document.querySelector('#wtList .wt-stg.s-문의'); return e && e.closest('.wt-row').getAttribute('data-id'); });
  promptAnswer = '1월부터 원함';
  await pg.click('#wtList .wt-row[data-id="' + calRow + '"] button[data-act="call"]'); await pg.waitForTimeout(400);
  pt = patches[patches.length - 1][1];
  const gone = await pg.evaluate(id => !document.querySelector('#wtList .wt-row[data-id="' + id + '"]'), calRow);
  await pg.click('#wtGrp button[data-grp="통화"]'); await pg.waitForTimeout(200);
  r = await pg.evaluate(id => { const row = document.querySelector('#wtList .wt-row[data-id="' + id + '"]'); return row && [row.querySelector('.wt-stg').textContent, (row.querySelector('.wt-acts > .pri') || {}).textContent, (row.querySelector('.wt-acts > a.pri') || { getAttribute(){ return ''; } }).getAttribute('href')]; }, calRow);
  ok('[통화했어요] → 기록에 「통화 · 메모」 · 통화함에 「통화함 M/D · 누가」 · 다음 할 일 [입테 일정 잡기 ↗](입학 화면)', /^통화 · 1월부터 원함$/.test(pt.cs_log[pt.cs_log.length - 1].what) && gone && /^통화함\d+\/\d+ · 김현지$/.test((r || [])[0] || '') && (r || [])[1] === '입테 일정 잡기 ↗' && /admission\.html\?w=\d+&call=1$/.test((r || [])[2] || ''), JSON.stringify([pt.cs_log, gone, r]));
  // ④ 오늘 할 일(2026-12-08) — 오늘 입학테스트 · 안내 전화할 학생
  const tdRow = WL.find(x => x.kind === '예비' && x.status === '대기' && x.id !== +calRow && x.cs_stage !== '입테 예정');
  Object.assign(tdRow, { cs_stage: '입테 예정', test_at: today + 'T08:00:00Z', test_loc: '본원' });
  Object.assign(WL.find(x => x.id === +calRow), { cs_log: [], cs_stage: '' });   // 안내 전화할 학생 하나
  await pg.click('#wtListCard .wt-head .bt .wt-pill:last-child'); await pg.waitForTimeout(500);
  r = await pg.evaluate(() => { const t = document.getElementById('wtToday'); return { hidden: t.hidden, txt: t.textContent, links: [...t.querySelectorAll('a')].map(a => a.getAttribute('href')), tgo: [...t.querySelectorAll('button[data-tgo]')].map(b => b.getAttribute('data-tgo')) }; });
  ok('오늘 할 일 — 오늘 입학테스트(오후 5:00 · 본원 · 입테 진행하기 ↗) + 안내 전화할 학생 줄', !r.hidden && /오늘 입학테스트·상담 1/.test(r.txt) && /오후 5:00입테 · 본원/.test(r.txt) && r.links.some(h => h.endsWith('admission.html?w=' + tdRow.id)) && r.tgo.indexOf('문의') >= 0, JSON.stringify(r));
  await pg.click('#wtToday button[data-tgo="문의"]'); await pg.waitForTimeout(200);
  r = await pg.evaluate(() => ({ on: (document.querySelector('#wtGrp button.on') || {}).getAttribute && document.querySelector('#wtGrp button.on').getAttribute('data-grp'), mode: WT.mode }));
  ok('[안내 전화할 학생]을 누르면 명단의 NEW 입학 문의 탭', r.on === '문의' && r.mode === 'list', JSON.stringify(r));
  await pg.evaluate(() => wtSetMode('add'));
  ok('등록 화면에서는 오늘 할 일을 숨김', await pg.evaluate(() => document.getElementById('wtToday').hidden || getComputedStyle(document.getElementById('wtToday')).display === 'none'));
  await pg.evaluate(() => wtSetMode('list'));
  promptAnswer = '';
  if (process.env.SHOT){
    await pg.locator('#wtToday').screenshot({ path: path.join(process.env.SHOT, 'wait-today.png') });
    await pg.click('#wtGrp button[data-grp="입테예정"]'); await pg.waitForTimeout(200);
    await pg.evaluate(() => { const d = document.querySelector('#wtList .wt-more'); if (d) d.open = true; });
    await pg.locator('#wtListCard').screenshot({ path: path.join(process.env.SHOT, 'wait-stage.png') });
    await openCs(tdRow.name); await pg.locator('#wtListCard').screenshot({ path: path.join(process.env.SHOT, 'wait-consult.png') }); await pg.click('.wt-cspan button[data-act="cs"]');
  }

  // ⑧ 표 없음(마이그레이션 전)
  wlMissing = true;
  await pg.click('#wtListCard .wt-head .bt .wt-pill:last-child');
  await pg.waitForFunction(() => /202610290001/.test(document.getElementById('wtList').textContent), null, { timeout: 5000 });
  r = await pg.evaluate(() => document.getElementById('wtSave').disabled);
  ok('표가 없으면 마이그레이션 안내 + 올리기 잠김', r);

  // 2026-12-07 대기 리스트 확인 / 대기 등록 화면 나눔
  r = await pg.evaluate(() => { wtSetMode('list'); const v = id => getComputedStyle(document.getElementById(id)).display !== 'none'; const a = { form: v('wtFormCard'), list: v('wtListCard') }; wtSetMode('add'); a.form2 = v('wtFormCard'); a.list2 = v('wtListCard'); a.on = document.querySelector('#wtKinds button.on').textContent + '|' + document.querySelector('#wtKinds button.on').getAttribute('data-kind'); wtSetKind('재원'); a.lbl = document.querySelector('#wtKinds button.on').getAttribute('data-kind'); a.keep = WT.mode; wtSetMode(''); a.none = !v('wtFormCard') && !v('wtListCard') && !v('wtStatCard'); wtSetKind('예비'); wtSetMode('list'); return a; });
  ok('[명단 보기]는 현황·명단만 · [대기 등록]은 등록 폼만 · 종류를 바꾸면 그 카드 버튼이 켜짐 · 다시 닫으면 모두 닫힘', !r.form && r.list && r.form2 && !r.list2 && r.on === '대기 등록|예비' && r.lbl === '재원' && r.keep === 'add' && r.none, JSON.stringify(r));
  // 예비 명단을 연 채 재원 [명단 보기]를 누르면 접지 않고 재원 명단을 연다 · 같은 버튼을 다시 누르면 접힘 (2026-12-08 Codex 검토)
  await pg.click('#wtKinds button[data-kind="재원"][data-wmode="list"]'); await pg.waitForTimeout(150);
  r = await pg.evaluate(() => WT.kind + '|' + WT.mode);
  await pg.click('#wtKinds button[data-kind="재원"][data-wmode="list"]'); await pg.waitForTimeout(150);
  const r2 = await pg.evaluate(() => WT.kind + '|' + WT.mode);
  ok('다른 종류 [명단 보기]는 열고 · 같은 버튼 다시 누르면 접힘', r === '재원|list' && r2 === '재원|', JSON.stringify([r, r2]));
  await pg.evaluate(() => { wtSetKind('예비'); wtSetMode('list'); });
  ok('페이지 오류 없음', perr === 0);
  await br.close(); srv.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
