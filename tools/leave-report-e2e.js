#!/usr/bin/env node
/* 퇴원보고서 — 쓰기(leave_report.html) → 알림톡 → 학부모님 화면(leave.html). 자료는 모두 가짜.
 *   NODE_PATH=$(npm root -g) LC_ALL=C.UTF-8 node tools/leave-report-e2e.js [캡처 폴더] */
const path = require('path'), fs = require('fs'), http = require('http'), { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..'), SHOT = process.argv[2]; let pass = 0, fail = 0;
const ok = (m, c, x) => { c ? (pass++, console.log('  ✓ ' + m)) : (fail++, console.log('  ✗ ' + m, x === undefined ? '' : JSON.stringify(x))); };
const srv = http.createServer((q, r) => fs.readFile(path.join(ROOT, q.url.split('?')[0]), (e, b) => e ? (r.writeHead(404), r.end()) : (r.writeHead(200, { 'Content-Type': q.url.split('?')[0].endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8' }), r.end(b))));
const TK = 'a'.repeat(32), les = (ymd, summary, attend, o) => ({ ymd, part: '가', class_name: '고2 가', body: Object.assign({ summary, attend, attitude: '좋음', units: [], hw: { none: true } }, o) });
(async () => {
  await new Promise(r => srv.listen(0, r)); const base = 'http://127.0.0.1:' + srv.address().port, br = await chromium.launch();
  let row = null, enrolled = '퇴원', ready = true, okAll = true; const sends = [], dialogs = [];
  const cx = await br.newContext({ viewport: { width: 1200, height: 900 } });
  await cx.addInitScript(() => localStorage.setItem('shueguk_teacher_session_v2', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() / 1000 + 864000, user: { id: 'u' } })));
  await cx.route('**/*', rt => { const q = rt.request(), u = decodeURIComponent(q.url()), m = q.method(), j = (o, s) => rt.fulfill({ status: s || 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.startsWith(base)) return rt.continue();
    if (/teacher_accounts/.test(u)) return j([{ display_name: '이수경', login_id: 'lee', role: 'admin', active: true }]);
    if (/rpc\/leave_report_get/.test(u)) { const k = JSON.parse(q.postData()).p.k; return j(row && row.published_at && k === TK ? { ok: true, name: row.name, school: row.school, grade: row.grade, teacher: row.teacher, from: row.from_ymd, to: row.to_ymd, progress: row.progress, good: row.good, improve: row.improve, greet: row.greet, date: '2026-12-25', page: 'cc', until: '2027-01-25' } : { ok: false }); }
    if (/\/students\?/.test(u)) return j([{ id: 7, name: '강구현A', school: '백양고', grade: '2027 고등 2학년', teacher: '이수경', code: 'cc', left_on: '2026-12-25', enrolled, phone_student: '010-1111-1111', phone_parent1: '010-2222-2222', phone_parent2: '' }]);
    if (/\/class_reports\?/.test(u)) return j([les('2026-12-20', '결석한 수업 내용', '결석'), les('2026-12-16', '이번 수업에서는 <설화>를 읽었습니다.', '출석', { comment: '질문을 열심히 합니다.', hw: { pct: 80 } }), les('2026-11-29', '', '지각', { units: ['누룩'] }), les('2026-11-19', '4주 첫날', '출석'), les('2026-11-18', '범위 밖', '출석')]);
    if (/\/leave_reports/.test(u)) { if (m === 'GET') return j(row ? [row] : []); if (!okAll) return j({}, 500); row = Object.assign({ id: 1, token: TK, published_at: null, sent: [] }, row, JSON.parse(q.postData())); return j([row]); }
    if (/script\.google/.test(u)) { if (m === 'POST') { const b = JSON.parse(q.postData()); sends.push({ b, pub: row && row.published_at }); return j({ result: 'success', sent: b.items.map(x => ({ who: x.who, ok: true })) }); } return j({ ready: true, templates: { leaverep: { ready } } }); }
    return rt.fulfill({ status: 204, body: '' }); });
  await cx.clock.setFixedTime(new Date('2026-12-25T12:00:00Z')); const pg = await cx.newPage(); let yes = true; pg.on('pageerror', e => { if (pg.url() !== 'about:blank') ok('화면 오류 ' + e.message, false); }); pg.on('dialog', d => { dialogs.push(d.message()); yes ? d.accept() : d.dismiss(); });
  const go = async () => { await pg.goto('about:blank'); await pg.goto(base + '/leave_report.html?code=cc'); await pg.waitForSelector('#ed:not([hidden])'); await pg.waitForTimeout(300); };
  await go();
  const v = await pg.$$eval('#prog textarea', a => a.map(x => [x.dataset.m, x.value]));
  ok('진도 — 달마다, 마지막 등원일까지 4주, 결석 수업 빼고, 요약 없으면 단원', JSON.stringify(v) === JSON.stringify([['2026-11', '11/19 4주 첫날\n11/29 누룩'], ['2026-12', '12/16 <설화>를 읽었습니다.']]), v);
  ok('인사말은 채워지고 잘한 점·보완할 점은 비어 있음', /강구현 학생/.test(await pg.inputValue('#greet')) && !await pg.inputValue('#good') && !await pg.inputValue('#improve'));
  ok('참고 기록 — 코멘트·과제 평균', /질문을 열심히/.test(await pg.textContent('#ref')) && /80%/.test(await pg.textContent('#ref')));
  ok('받는 분 — 학부모님만 체크, 번호 없는 분 잠김', JSON.stringify(await pg.$$eval('#ws input', a => a.map(x => [x.checked, x.disabled]))) === '[[true,false],[false,true],[false,false]]');
  await pg.click('#send'); ok('빈 칸이 있으면 보내지 않음', !sends.length && /잘한 점 · 보완할 점/.test(await pg.textContent('#mst')));
  await pg.fill('#good', '수업에 꾸준히 참여했습니다.'); await pg.fill('#improve', '문학 개념어를 다시 정리하면 좋습니다.');
  ok('미리보기에 바로 반영, 태그는 글자로', /문학 개념어/.test(await pg.textContent('#view')) && /<설화>/.test(await pg.textContent('#view')));
  await pg.click('#save'); await pg.waitForTimeout(200); ok('저장만으로는 링크가 열리지 않음', row && !row.published_at && row.updated_by_name === '이수경', row);
  const ma = await cx.newPage(); await ma.goto(base + '/leave.html?k=' + TK); await ma.waitForTimeout(200); ok('보내기 전 학부모님 화면은 닫힘', /열 수 없는/.test(await ma.textContent('#box')));
  yes = false; await pg.click('#send'); await pg.waitForTimeout(100); ok('확인 창에서 취소하면 보내지 않음', !sends.length); yes = true;
  okAll = false; await pg.click('#send'); await pg.waitForTimeout(200); ok('저장이 실패하면 알림톡도 보내지 않음', !sends.length && /확인하지 못했습니다/.test(await pg.textContent('#mst'))); okAll = true;
  await pg.click('#send'); await pg.waitForTimeout(400); const s = sends[0];
  ok('보고서를 연 뒤 알림톡 한 건 — 학부모님1', sends.length === 1 && !!s.pub && s.b.kind === 'leaverep' && s.b.items.length === 1 && s.b.items[0].who === '학부모1' && s.b.items[0].vars.보고서키 === TK && s.b.items[0].vars.학생명 === '강구현' && s.b.by === '이수경', s);
  ok('보낸 기록이 남음', row.sent.length === 1 && row.sent[0].who[0] === '학부모님1', row.sent);
  if (SHOT) await pg.screenshot({ path: SHOT + '/write.png', fullPage: true });
  await ma.setViewportSize({ width: 390, height: 844 }); await ma.reload(); await ma.waitForTimeout(400); const t = await ma.textContent('#box');
  ok('학부모님 화면 — 네 부분, 이름 알파벳 없음', ['최근 진도 상황', '잘한 점', '보완할 점', '인사말'].every(x => t.includes(x)) && t.includes('강구현 학생') && !t.includes('강구현A'));
  ok('상세 진도 안내 — 1달 뒤 날짜와 학생 페이지 링크', /2027\. 1\. 25\.까지/.test(t) && await ma.getAttribute('.pg a', 'href') === 'https://coke4497-sys.github.io/shueguk-report/s.html?key=cc', t);
  ok('휴대폰 가로 넘침 없음', await ma.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (SHOT) await ma.screenshot({ path: SHOT + '/parent.png', fullPage: true });
  await pg.click('#close'); await pg.waitForTimeout(200); await ma.reload(); await ma.waitForTimeout(200); ok('링크를 닫으면 다시 안 열림', /열 수 없는/.test(await ma.textContent('#box')));
  enrolled = '재원'; await go(); ok('퇴원 처리 전에는 알림톡 잠김', await pg.isDisabled('#send') && /퇴원 처리하지 않은/.test(await pg.textContent('#top')));
  enrolled = '퇴원'; ready = false; await go(); ok('카카오 심사 전에는 알림톡 잠김', await pg.isDisabled('#send') && /심사/.test(await pg.textContent('#ast')));
  await br.close(); srv.close(); console.log(`\n${pass} 통과, ${fail} 실패`); process.exit(fail ? 1 : 0);
})();
