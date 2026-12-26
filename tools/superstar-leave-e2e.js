#!/usr/bin/env node
/* 슈퍼스타 관리 → 아웃 슈스 → [퇴원 처리] (2026-11-20 원장님 "퇴원생 데이터를 남기고 싶어요").
 *   NODE_PATH=$(npm root -g) LC_ALL=C.UTF-8 node tools/superstar-leave-e2e.js
 * 기록은 지우지 않고 students.enrolled 만 '퇴원'으로, 시간표 명단 정리, 시트 사본 studentEnrolledSet, 학생 페이지 링크,
 * 재원으로 되돌리기, 영구 삭제는 접혀 있음을 확인한다. */
const path = require('path'), fs = require('fs'), http = require('http');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const ok = (m, c, x) => { c ? (pass++, console.log('  ✓ ' + m)) : (fail++, console.log('  ✗ ' + m + (x ? ' ' + x : ''))); };
const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, ''));
  fs.readFile(f, (e, b) => e ? (r.writeHead(404), r.end()) : (r.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8' }), r.end(b)));
});
(async () => {
  await new Promise(res => srv.listen(0, res)); const port = srv.address().port;
  const br = await chromium.launch();
  let enrolled = '재원'; let roster = '강구현 박보검';
  const patches = [], dels = [], posts = [], logs = [], talks = [], pushes = [];
  const cx = await br.newContext();
  await cx.addInitScript(() => localStorage.setItem('shueguk_teacher_session_v2', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id: 'u-lee' } })));
  const pg = await cx.newPage();
  pg.on('pageerror', e => { fail++; console.log('  ✗ pageerror', e.message); });
  pg.on('dialog', d => d.accept());
  await pg.route('**/*', rt => {
    const q = rt.request(), u = q.url(), m = q.method();
    const j = (o, st) => rt.fulfill({ status: st || 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.startsWith('http://127.0.0.1:' + port)) return rt.continue();
    if (/\/auth\/v1\/token/.test(u)) return j({ access_token: 'tok', expires_in: 3600, refresh_token: 'r' });
    if (/\/rest\/v1\//.test(u)){
      if (m === 'DELETE'){ dels.push(u); return j([]); }
      if (m === 'PATCH'){
        const b = JSON.parse(q.postData()); patches.push({ u, b });
        if (/\/students\?/.test(u)){ enrolled = b.enrolled; return j([{ id: 7 }]); }
        if (/\/tt_classes\?/.test(u)){ roster = b.roster; return j([{ class_id: 'r001' }]); }
        if (/\/tt_plan_students\?/.test(u)){ const ids = (u.match(/id=in\.\(([^)]*)\)/)||[])[1]||''; return j(ids.split(',').map(x => ({ id: +x, excluded: true }))); }
        return j([]);
      }
      if (m === 'POST' && /\/rpc\/msg_send/.test(u)){ talks.push(JSON.parse(q.postData())); return j({ message: { id: 900 + talks.length }, tasks: [] }); }
      if (m === 'POST'){ if (/tt_log/.test(u)) logs.push(JSON.parse(q.postData())); return j([], 201); }
      if (/\/teacher_accounts\?/.test(u)) return j([{ display_name: '이수경', login_id: 'lee', role: 'admin' }]);
      if (/\/students\?select=id,name/.test(u) && !/left_on&enrolled/.test(u)) return j([{ id: 7, name: '강구현', student_id: '12345678', school: '백양고', grade: '고1', teacher: '이수경', enrolled, code: 'Mj9mS2FACpG8' }]);
      if (/\/students\?select=id,name,school,grade,code,left_on&/.test(u)) return j([['초안', '2026-12-20'], ['새퇴원', '2027-01-02'], ['옛퇴원', '2026-12-16'], ['보냄', '2026-12-20'], ['안보냄', '2026-12-20']].map((x, i) => ({ id: 50 + i, name: x[0], school: '백양고', grade: '', code: 'c' + i, left_on: x[1] })));
      if (/\/leave_reports\?select=student_id/.test(u)) return j([{ student_id: 50, published_at: null, sent: [] }, { student_id: 53, published_at: '2026-12-20', sent: [{}] }, { student_id: 54, published_at: null, sent: [{ skip: true }] }]);
      if (/\/submissions\?/.test(u)) return j([{ id: 31, name: '강구현', parent_phone: '12345678', submitted_at: '2026-10-01', exam: '26-2-중간', school: '백양고' }]);
      if (/\/tt_classes\?select=book/.test(u)) return j([{ book: '정규', class_id: 'r001', name: '고1 가', day: '수', start_time: '5:30', teacher: '슈', roster }]);
      if (/\/tt_classes\?book/.test(u)) return j([{ roster }]);
      if (/\/tt_plan_students\?/.test(u)) return j([
        { id: 11, student: '강구현', school: '백양고등학교' }, { id: 12, student: '강구현(입학예정)', school: '백양고' },
        { id: 13, student: '강구현', school: '화정고' }, { id: 14, student: '강구현A', school: '백양고' }]);
      return j([]);
    }
    if (/functions\/v1\/msg-push/.test(u)){ pushes.push({ b: JSON.parse(q.postData()), auth: q.headers()['authorization'] }); return j({ ok: true }); }
    if (/script\.google/.test(u)){
      if (m === 'POST'){ posts.push(JSON.parse(q.postData())); return j({ result: 'success', done: [] }); }
      return j({ result: 'success', students: [], top: [], log: [], list: [] });
    }
    return rt.fulfill({ status: 204, body: '' });
  });
  await pg.goto('http://127.0.0.1:' + port + '/superstar.html#out', { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(800);
  await pg.fill('#x-name', '강구현'); await pg.click('#findBtn');
  await pg.waitForSelector('#leaveBox', { state: 'visible', timeout: 8000 });
  let r = await pg.evaluate(() => ({
    checks: [...document.querySelectorAll('#list .it')].map(l => l.querySelector('.nm').textContent + '|' + l.closest('.grp').querySelector('.gt').textContent.split(' ')[0] + '|' + l.querySelector('input').checked),
    fold: document.getElementById('rmFold').open, links: document.getElementById('leaveLinks').innerHTML,
    back: getComputedStyle(document.getElementById('backBtn')).display }));
  ok('학생정보·시간표 명단만 기본 체크, 지필 제출은 체크 안 함', r.checks.some(c => /학생정보.*\|true$/.test(c)) && r.checks.some(c => /시간표.*\|true$/.test(c)) && r.checks.some(c => /지필.*\|false$/.test(c)), r.checks.join(' / '));
  ok('영구 삭제는 접혀 있음', r.fold === false);
  ok('학생 페이지 보기 링크', /s\.html\?key=Mj9mS2FACpG8/.test(r.links), r.links);
  ok('재원이면 되돌리기 버튼 숨김', r.back === 'none');
  await pg.click('#leaveBtn');
  await pg.waitForFunction(() => /✓/.test(document.getElementById('leaveStatus').textContent), null, { timeout: 8000 });
  await pg.waitForTimeout(500);
  const sp = patches.find(p => /\/students\?/.test(p.u));
  ok('students.enrolled = 퇴원 PATCH (id=7)', sp && sp.b.enrolled === '퇴원' && /id=in\.\(7\)/.test(sp.u), sp && sp.u);
  ok('기록은 하나도 지우지 않음', dels.length === 0, dels.join(' '));
  ok('시트 사본 studentEnrolledSet', posts.some(b => b.action === 'studentEnrolledSet' && b.items[0].code === 'Mj9mS2FACpG8' && b.items[0].enrolled === '퇴원'));
  ok('시간표 명단에서 빠짐 + 빼기 기록', roster === '박보검' && logs.some(l => l.kind === '빼기'), roster);
  await pg.waitForFunction(() => /슈톡에 완료 글을 올렸습니다/.test(document.getElementById('leaveStatus').textContent), null, { timeout: 5000 }).catch(() => {});
  ok('퇴원 처리 뒤 슈톡에 완료 글 — 처리한 선생님 이름으로, [퇴원] 꼬리표 없이', talks.length === 1 && /^강구현\(백양고\) 학생의 퇴원 처리가 완료되었습니다\./.test(talks[0].p_body) && /시간표 명단 1건/.test(talks[0].p_body) && !talks[0].p_reply && !/^\[퇴원\]/.test(talks[0].p_body), JSON.stringify(talks));
  ok('완료 글 휴대폰 알림(msg-push send, 개인 로그인)', pushes.length === 1 && pushes[0].b.action === 'send' && pushes[0].b.message_id === 901 && pushes[0].auth === 'Bearer t', JSON.stringify(pushes));
  ok('빼기 기록에 처리한 선생님 이름(author)', logs.some(l => l.kind === '빼기' && l.author === '이수경'), JSON.stringify(logs));
  const pp = patches.find(p => /\/tt_plan_students\?/.test(p.u));
  ok('2027 계획 — 이름·학교가 맞는 줄만 excluded (다른 학교·다른 이름 제외)', pp && pp.b.excluded === true && /id=in\.\(11,12\)/.test(pp.u), pp && pp.u);
  r = await pg.evaluate(() => ({ st: document.getElementById('leaveStatus').textContent, back: getComputedStyle(document.getElementById('backBtn')).display }));
  ok('완료 안내 — 퇴원 처리가 완료되었습니다 · 기록은 모두 남김', /퇴원 처리가 완료되었습니다/.test(r.st) && /퇴원 처리 1명/.test(r.st) && /기록은 모두 남겨/.test(r.st) && /2027 시간표 계획 2건/.test(r.st), r.st);
  ok('퇴원 뒤 다시 검색하면 [재원으로 되돌리기]가 보임', r.back !== 'none');
  await pg.click('#backBtn');
  await pg.waitForFunction(() => /재원으로 되돌림 1명/.test(document.getElementById('leaveStatus').textContent), null, { timeout: 8000 });
  ok('재원으로 되돌리기 = enrolled 재원', enrolled === '재원');
  ok('재원으로 되돌릴 때는 슈톡 글 없음', talks.length === 1);
  ok('되돌릴 때는 2027 계획을 건드리지 않음', patches.filter(p => /tt_plan_students/.test(p.u)).length === 1);
  // 슈톡 [퇴원] 정리 글의 [퇴원 처리하기] — ?leave=이름&school=학교#out 으로 열면 아웃 슈스에서 바로 찾는다(2026-12-17)
  enrolled = '재원';
  await pg.goto('http://127.0.0.1:' + port + '/superstar.html?leave=' + encodeURIComponent('강구현') + '&school=' + encodeURIComponent('백양고') + '&msg=1758#out', { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('#leaveBox', { state: 'visible', timeout: 8000 });
  await pg.waitForTimeout(200);
  r = await pg.evaluate(() => ({ nm: document.getElementById('x-name').value, out: getComputedStyle(document.getElementById('tab-out')).display,
    st: document.getElementById('leaveStatus').textContent, url: location.search + location.hash }));
  ok('슈톡에서 열면 아웃 슈스 + 이름 채워 바로 찾기', r.nm === '강구현' && r.out !== 'none', JSON.stringify(r));
  ok('슈톡 안내 — 학교·통통통은 따로', /슈톡에서 넘어왔습니다/.test(r.st) && /백양고 강구현/.test(r.st) && /통통통에서는 따로 처리해야 합니다/.test(r.st), r.st);
  ok('주소의 leave 는 지움', r.url === '#out', r.url);
  await pg.click('#leaveBtn');
  await pg.waitForFunction(() => /슈톡에 완료 글을 올렸습니다\(정리 글 답글\)/.test(document.getElementById('leaveStatus').textContent), null, { timeout: 8000 });
  ok('슈톡에서 왔으면 정리 글의 답글로 완료 글', talks.length === 2 && talks[1].p_reply === 1758, JSON.stringify(talks[1]));
  // 퇴원 처리하면 퇴원보고서가 그 자리에 펼쳐지고, 정하지 않은 보고서 목록이 뜬다(2026-12-26)
  ok('퇴원보고서가 그 자리에 펼쳐짐', await pg.isVisible('#lrOpen .lr-one iframe') && /leave_report\.html\?box=1&code=Mj9mS2FACpG8/.test(await pg.getAttribute('#lrOpen iframe', 'src')) && await pg.$$eval('#lrOpen .lr-one', a => a.length) === 1);
  await pg.evaluate(() => lrLoad()); await pg.waitForTimeout(300); const lr = await pg.$$eval('#lrWait .lr-w', a => a.map(x => x.dataset.name));
  ok('보낼지 정하지 않은 보고서만 목록에(보냄·보내지 않기·옛 퇴원생 제외)', JSON.stringify(lr) === '["초안","새퇴원"]', JSON.stringify(lr));
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '/out.png', fullPage: true });
  await br.close(); srv.close();
  console.log(pass + ' 통과, ' + fail + ' 실패'); process.exit(fail ? 1 : 0);
})();
