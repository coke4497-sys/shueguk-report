/* 제출 결과(t.html) — 기본 시험 기간(지금 날짜), 본인 학교 시험만, 담당 학생 제출 현황·미제출 알림톡 (2026-12-10)
 *   LC_ALL=C.UTF-8 NODE_PATH=$(npm root -g) node tools/t-my-school-e2e.js */
const path = require('path'), fs = require('fs'), http = require('http');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const ok = (m, c, x) => { c ? (pass++, console.log('  ✓ ' + m)) : (fail++, console.log('  ✗ ' + m + (x ? ' ' + x : ''))); };
function serve(){ return new Promise(res => { const s = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, ''));
  fs.readFile(f, (e, b) => e ? (r.writeHead(404), r.end()) : (r.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8' }), r.end(b))); }).listen(0, () => res(s)); }); }
(async () => {
  const srv = await serve(), port = srv.address().port;
  const br = await chromium.launch();
  const ctx = await br.newContext();
  await ctx.addInitScript(() => {
    const T = new Date('2026-12-10T05:00:00Z').getTime(), RD = Date; const dn = RD.now; Date.now = () => T;
    try { localStorage.setItem('shueguk_teacher_session_v2', JSON.stringify({ access_token: 'me', refresh_token: 'r', expires_at: Math.floor(dn() / 1000) + 3600, user: { id: 'u1' } })); } catch (e) {}
  });
  const p = await ctx.newPage(); let perr = 0; p.on('pageerror', e => { perr++; console.log('  ✗ pageerror', e.message); });
  const posts = []; p.on('dialog', d => d.accept());
  const EXAMS = [
    { report_id: 'a', title: '26-2-중간-화정고1-공통국어2', school: '화정고', grade: '1' },
    { report_id: 'b', title: '26-2-기말-화정고1-공통국어2', school: '화정고', grade: '1' },
    { report_id: 'c', title: '26-2-기말-능곡고1-공통국어2', school: '능곡고', grade: '1' },
    { report_id: 'd', title: '26-2-기말-화정고2-문학', school: '화정고', grade: '2' }];
  const STU = [
    { name: '박보검', school: '화정고', grade: '2027 고등 2학년', enrolled: '재원', student_id: '11112222', code: 'c1', phone_student: '01011112222', phone_parent1: '01033334444', phone_parent2: '' },
    { name: '김하늘', school: '화정고', grade: '2027 고등 2학년', enrolled: '재원', student_id: '55556666', code: 'c2', phone_student: '', phone_parent1: '01055556666', phone_parent2: '' },
    { name: '이능곡', school: '능곡고', grade: '2027 고등 2학년', enrolled: '재원', student_id: '7', code: 'c3', phone_student: '01077778888' }];
  let SNAP = [];
  let CLS = [{ class_id: 'n1', name: '고1 화정A(천재)', teacher: '현지', roster: '박보검 김하늘' }, { class_id: 'n2', name: '고1 능곡A', teacher: '지원', roster: '이능곡' }];
  await p.route('**/*', rt => {
    const u = rt.request().url(), m = rt.request().method();
    const j = o => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.startsWith('http://127.0.0.1:' + port)) return rt.continue();
    if (/\/auth\/v1\/token/.test(u)) return j({ access_token: 'tok', expires_in: 3600 });
    if (/teacher_accounts/.test(u)) return j([{ display_name: '김현지', login_id: 'hj' }]);
    if (/tt_log/.test(u)) return j(SNAP);
    if (/tt_classes/.test(u)) return j(CLS);
    if (/\/students/.test(u)) return j(STU);
    if (/\/submissions/.test(u)) return j([{ id: 1, exam: '26-2-기말-화정고1-공통국어2', name: '박보검', school: '화정고', grade: '1', parent_phone: '11112222', wrong_count: 0, score: '100' }]);
    if (/\/exams\?report_id/.test(u)) return j([{ report_id: 'b', title: '26-2-기말-화정고1-공통국어2' }]);
    if (/\/exams/.test(u)) return j(EXAMS);
    if (/exam_questions/.test(u)) return j([]);
    if (/script\.google/.test(u)){ if (m === 'POST'){ const b = JSON.parse(rt.request().postData()); posts.push(b); return j({ result: 'success', okCount: b.items.length, sent: b.items.map(i => ({ student: i.student, ok: true })) }); } return j({ result: 'success' }); }
    return rt.fulfill({ status: 204, body: '' });
  });
  await p.goto('http://127.0.0.1:' + port + '/t.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => MY.ready && document.querySelectorAll('#reportSel option').length > 1, null, { timeout: 8000 });
  let r = await p.evaluate(() => ({ per: document.getElementById('periodSel').value, opts: [...document.querySelectorAll('#periodSel option')].map(o => o.value) }));
  ok('기본 시험 기간 = 26-2-기말(12월), 순서 기말 → 중간', r.per === '26-2-기말' && r.opts[1] === '26-2-기말' && r.opts[2] === '26-2-중간', JSON.stringify(r));
  r = await p.evaluate(() => [...document.querySelectorAll('#reportSel option')].map(o => o.value).filter(Boolean));
  ok('본인 학교·학년 시험만(화정고1 기말 하나)', JSON.stringify(r) === '["b"]', JSON.stringify(r));
  await p.check('#myAll');
  r = await p.evaluate(() => [...document.querySelectorAll('#reportSel option')].map(o => o.value).filter(Boolean));
  ok('[다른 학교 시험도 보기] — 기말 셋', r.length === 3, JSON.stringify(r));
  await p.uncheck('#myAll');
  await p.selectOption('#reportSel', 'b');
  await p.waitForFunction(() => /제출 1/.test(document.getElementById('rosterBox').textContent), null, { timeout: 8000 });
  r = await p.evaluate(() => document.getElementById('rosterBox').textContent);
  ok('담당 학생 현황 — 제출 박보검 · 미제출 김하늘', /김현지 선생님 담당 학생 2명/.test(r) && /제출한 친구 1명.*박보검/.test(r) && /제출하지 않은 친구 1명/.test(r) && /김하늘/.test(r), r);
  r = await p.evaluate(() => document.getElementById('rsGo').textContent);
  ok('알림톡 버튼 — 1명 1건(학부모님1)', /1명에게 알림톡 보내기 \(1건\)/.test(r), r);
  await p.click('#rsGo');
  await p.waitForFunction(() => /보냈습니다/.test(document.getElementById('rosterBox').textContent), null, { timeout: 8000 });
  const b = posts[0] || {};
  ok('alimSend — notice_report · 김하늘 · 제목·키', b.action === 'alimSend' && b.kind === 'notice_report' && b.by === '김현지' && b.items.length === 1 && b.items[0].student === '김하늘' &&
     b.items[0].vars['제목'] === '2학기 기말고사 화정고1 공통국어2' && b.items[0].date === 'N:2026-12-10|2학기 기말고사 화정고1 공통국어2', JSON.stringify(b));
  await p.click('[data-rsi]');
  r = await p.evaluate(() => document.getElementById('studentSel').value);
  ok('제출한 친구를 누르면 그 학생 선택', r === '0', r);
  // ④ 12/14 시간표 개편 뒤 — 지금 내 반은 2027 새 반(다른 학생), 26년 시험은 옛 반 snap 명단으로 (수정 요청 1418)
  CLS = [{ class_id: 'n200', name: '고1 화정A', teacher: '현지', roster: '새학생' }];
  SNAP = [{ apply_date: '2026-12-14', reason: '2027 개편\n#spec ' + JSON.stringify({ end: true, snap: { name: '고1 화정A(천재)', teacher: '현지', roster: '박보검 김하늘' } }) }];
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => MY.ready && document.querySelectorAll('#reportSel option').length > 1, null, { timeout: 8000 });
  r = await p.evaluate(() => [...document.querySelectorAll('#reportSel option')].map(o => o.value).filter(Boolean));
  ok('개편 뒤에도 26년 화정고1 기말 시험이 보임(옛 반 명단)', JSON.stringify(r) === '["b"]', JSON.stringify(r));
  SNAP = [];
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => MY.ready, null, { timeout: 8000 });
  await p.waitForTimeout(300);
  r = await p.evaluate(() => [...document.querySelectorAll('#reportSel option')].map(o => o.value).filter(Boolean));
  ok('옛 반 기록이 없으면 지금 반 기준(화정고1 학생 없음 → 시험 없음)', !r.includes('b'), JSON.stringify(r));
  ok('페이지 오류 없음', perr === 0);
  await br.close(); srv.close();
  console.log('\nt-my-school-e2e: ' + pass + ' 통과 / ' + fail + ' 실패'); process.exit(fail ? 1 : 0);
})();
