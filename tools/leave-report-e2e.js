#!/usr/bin/env node
/* 퇴원보고서 — 쓰기(leave_report.html) → 알림톡 → 학생 페이지 팝업(s.html). 자료는 모두 가짜.
 *   NODE_PATH=$(npm root -g) LC_ALL=C.UTF-8 node tools/leave-report-e2e.js [캡처 폴더] */
const path = require('path'), fs = require('fs'), http = require('http'), { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..'), SHOT = process.argv[2]; let pass = 0, fail = 0;
const ok = (m, c, x) => { c ? (pass++, console.log('  ✓ ' + m)) : (fail++, console.log('  ✗ ' + m, x === undefined ? '' : JSON.stringify(x))); };
const srv = http.createServer((q, r) => fs.readFile(path.join(ROOT, q.url.split('?')[0]), (e, b) => e ? (r.writeHead(404), r.end()) : (r.writeHead(200, { 'Content-Type': q.url.split('?')[0].endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8' }), r.end(b))));
const les = (ymd, summary, attend, o) => ({ ymd, part: '가', class_name: '고2 가', body: Object.assign({ summary, attend, attitude: '좋음', units: [], hw: { none: true } }, o) });
(async () => {
  await new Promise(r => srv.listen(0, r)); const base = 'http://127.0.0.1:' + srv.address().port, br = await chromium.launch();
  let row = null, low = false, sj = false, att = [], enrolled = '퇴원', ready = true, okAll = true; const sends = [], dialogs = [];
  const cx = await br.newContext({ viewport: { width: 1200, height: 900 } });
  await cx.addInitScript(() => localStorage.setItem('shueguk_teacher_session_v2', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() / 1000 + 864000, user: { id: 'u' } })));
  const handler = rt => { const q = rt.request(), u = decodeURIComponent(q.url()), m = q.method(), j = (o, s) => rt.fulfill({ status: s || 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.startsWith(base)) return rt.continue(); if (q.resourceType() === 'script') return rt.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
    if (/teacher_accounts/.test(u)) return j([{ display_name: '이수경', login_id: 'lee', role: 'admin', active: true }]);
    if (/rpc\/leave_report_get/.test(u)) { const k = JSON.parse(q.postData()).p.key; return j(row && row.published_at && k === 'cc' ? { ok: true, name: row.name, school: row.school, grade: row.grade, teacher: row.teacher, from: row.from_ymd, to: row.to_ymd, progress: row.progress, good: row.good, improve: row.improve, greet: row.greet, date: '2026-12-25', until: '2027-01-24' } : { ok: false }); }
    if (/rpc\/student_bundle/.test(u)) return j({ found: true, me: { name: '강구현A', school: '백양고', grade: '2027 고등 2학년', enrolled: '퇴원', code: 'cc', left_until: '2027-01-24' }, notices: [{ date: '2026-12-24', title: '새 공지', body: '내용', type: '전체', target: '', hidden: false }] });
    if (/\/rpc\//.test(u)) return j({ ok: false });
    if (/\/students\?/.test(u)) return j([{ id: 7, name: '강구현A', school: '백양고', grade: '2027 고등 2학년', teacher: '이수경', code: 'cc', left_on: '2026-12-25', enrolled, phone_student: '010-1111-1111', phone_parent1: '010-2222-2222', phone_parent2: '' }]);
    if (/\/attendance\?/.test(u)) return j(att);
    if (/\/tt_classes\?/.test(u)) return j([{ class_id: 'w261209a', kind: '직보' }, { class_id: 'w261212a', kind: '' }]);
    if (/\/class_reports\?/.test(u)) return j(sj ? [les('2026-12-25', '고3 주간지 2주차 독서(과학기술) 지문을 다뤘습니다.', '출석'), les('2026-12-18', '「춘향전」을 읽었습니다.', '출석', { units: ['[문학] 춘향전'] }), les('2026-12-11', '한글 맞춤법을 마무리했습니다.', '출석', { hw: { pct: 30, items: [{ name: '가 (수행 평가)', score: 1, max: 3 }] } }), les('2026-12-10', 'ㄷ', '출석', { hw: { pct: 40, items: [{ name: '가 (수행 평가)', score: 3, max: 3 }, { name: '나 (수행 평가)', score: 2, max: 3 }], missing_items: ['다'] } })] : low ? [les('2026-12-16', '이번 수업에서는 설화를 읽었습니다.', '출석', { hw: { pct: 40 } }), Object.assign(les('2026-12-12', 'ㄱ', '출석', { hw: { pct: 0, missing: true } }), { part: '진도' }), les('2026-12-09', 'ㄴ', '결석')] : [les('2026-12-20', '결석한 수업 내용', '결석'), les('2026-12-16', '이번 수업에서는 <설화>를 읽었습니다.', '출석', { comment: '질문을 열심히 합니다.', hw: { pct: 80 } }), les('2026-11-29', '', '지각', { units: ['누룩'] }), les('2026-11-19', '4주 첫날', '출석'), les('2026-11-18', '범위 밖', '출석')]);
    if (/\/leave_reports/.test(u)) { if (m === 'GET') return j(row ? [row] : []); if (!okAll) return j({}, 500); row = Object.assign({ id: 1, published_at: null, sent: [] }, row, JSON.parse(q.postData())); return j([row]); }
    if (/script\.google/.test(u)) { if (m === 'POST') { const b = JSON.parse(q.postData()); sends.push({ b, pub: row && row.published_at }); return j({ result: 'success', sent: b.items.map(x => ({ who: x.who, ok: true })) }); } return j({ ready: true, templates: { leaverep: { ready } } }); }
    return rt.fulfill({ status: 204, body: '' }); }; await cx.route('**/*', handler);
  await cx.clock.setFixedTime(new Date('2026-12-25T12:00:00Z')); const pg = await cx.newPage(); let yes = true; pg.on('pageerror', e => { if (pg.url() !== 'about:blank') ok('화면 오류 ' + e.message, false); }); pg.on('dialog', d => { dialogs.push(d.message()); yes ? d.accept() : d.dismiss(); });
  const go = async () => { await pg.goto('about:blank'); await pg.goto(base + '/leave_report.html?code=cc'); await pg.waitForSelector('#ed:not([hidden])'); await pg.waitForTimeout(300); };
  await go();
  const v = await pg.$$eval('#prog textarea', a => a.map(x => [x.dataset.m, x.value]));
  ok('진도 — 달마다, 마지막 등원일까지 4주, 결석 수업 빼고, 요약 없으면 단원', JSON.stringify(v) === JSON.stringify([['2026-11', '11/19 4주 첫날\n11/29 누룩'], ['2026-12', '12/16 <설화>를 읽었습니다.']]), v);
  const g0 = await pg.inputValue('#good'), i0 = await pg.inputValue('#improve');
  ok('인사말과 잘한 점 초안 — 출석률·과제 수행률', /강구현 학생/.test(await pg.inputValue('#greet')) && g0 === '최근 4주 출석률은 100%(3회 중 3회)로, 수업에 꾸준히 참여했습니다.\n과제 수행률은 평균 80%로, 맡은 과제를 성실하게 해냈습니다.', g0);
  ok('보완할 점이 없으면 현재 진도를 이어 가길 바람', i0 === '최근 수업에서는 <설화>를 읽었습니다. 이 부분을 앞으로도 잘 이어 가길 바랍니다.', i0);
  await pg.fill('#good', ''); await pg.fill('#improve', '');
  ok('참고 기록 — 코멘트·과제 평균', /질문을 열심히/.test(await pg.textContent('#ref')) && /80%/.test(await pg.textContent('#ref')));
  ok('받는 분 — 학부모님만 체크, 번호 없는 분 잠김', JSON.stringify(await pg.$$eval('#ws input', a => a.map(x => [x.checked, x.disabled]))) === '[[true,false],[false,true],[false,false]]');
  await pg.click('#send'); ok('빈 칸이 있으면 보내지 않음', !sends.length && /잘한 점 · 보완할 점/.test(await pg.textContent('#mst')));
  await pg.fill('#good', '수업에 꾸준히 참여했습니다.'); await pg.fill('#improve', '문학 개념어를 다시 정리하면 좋습니다.');
  ok('미리보기에 바로 반영, 태그는 글자로', /문학 개념어/.test(await pg.textContent('#view')) && /<설화>/.test(await pg.textContent('#view')));
  await pg.click('#save'); await pg.waitForTimeout(200); ok('저장만으로는 링크가 열리지 않음', row && !row.published_at && row.updated_by_name === '이수경', row);
  const ma = await (await br.newContext({ viewport: { width: 390, height: 844 } })).newPage(); await ma.context().route('**/*', handler); await ma.clock.setFixedTime(new Date('2026-12-25T12:00:00Z')); ma.on('pageerror', e => ok('학생 페이지 오류 ' + e.message, false));
  const pop = async () => { await ma.goto(base + '/s.html?key=cc'); await ma.waitForSelector('#hubView', { state: 'visible' }); await ma.waitForTimeout(500); return ma.isVisible('#lvModal'); };
  ok('보내기 전에는 학생 페이지에 뜨지 않고, 퇴원생에게 공지 팝업도 없음', !await pop() && !await ma.isVisible('#ntModal'));
  const mn = await ma.$$eval('#menu h3', a => a.map(x => x.textContent.replace(/\s/g, '')));
  ok('메뉴는 셋만', mn.length === 3 && ['수업리포트', '모의고사리포트', '지필고사데이터'].every(k => mn.some(x => x.includes(k))) && !await ma.isVisible('#infoCard') && !await ma.isVisible('#starSec'), mn);
  yes = false; await pg.click('#send'); await pg.waitForTimeout(100); ok('확인 창에서 취소하면 보내지 않음', !sends.length); yes = true;
  okAll = false; await pg.click('#send'); await pg.waitForTimeout(200); ok('저장이 실패하면 알림톡도 보내지 않음', !sends.length && /확인하지 못했습니다/.test(await pg.textContent('#mst'))); okAll = true;
  await pg.click('#send'); await pg.waitForTimeout(400); const s = sends[0];
  ok('보고서를 연 뒤 알림톡 한 건 — 학부모님1', sends.length === 1 && !!s.pub && s.b.kind === 'leaverep' && s.b.items.length === 1 && s.b.items[0].who === '학부모1' && s.b.items[0].vars.접근코드 === 'cc' && s.b.items[0].vars.학생명 === '강구현' && s.b.by === '이수경', s);
  ok('보낸 기록이 남음', row.sent.length === 1 && row.sent[0].who[0] === '학부모님1', row.sent);
  if (SHOT) await pg.screenshot({ path: SHOT + '/write.png', fullPage: true });
  ok('학생 페이지를 열면 팝업', await pop()); const t = await ma.textContent('#lvBody');
  ok('네 부분, 이름 알파벳 없음, 30일 안내', ['최근 진도 상황', '잘한 점', '보완할 점', '인사말', '2027. 1. 24.까지'].every(x => t.includes(x)) && t.includes('강구현 학생') && !t.includes('강구현A'), t);
  const g = await ma.evaluate(() => { const c = document.querySelector('.lv-card').getBoundingClientRect(), b = document.querySelector('#lvModal .mc-ok').getBoundingClientRect(), s = document.getElementById('lvBody'); return [document.documentElement.scrollWidth <= innerWidth, c.top >= 0 && c.bottom <= innerHeight, b.bottom <= c.bottom, s.scrollHeight > s.clientHeight]; });
  ok('휴대폰 — 화면 안에 들고 글만 스크롤', g.every(Boolean), g); if (SHOT) await ma.screenshot({ path: SHOT + '/popup.png' });
  await ma.evaluate(() => { window.print = () => {}; lvPrint(); }); await ma.emulateMedia({ media: 'print' });
  ok('인쇄에는 보고서만', !await ma.isVisible('#hubView') && await ma.isVisible('#lvBody') && !await ma.isVisible('#lvModal .mc-ok')); await ma.emulateMedia({ media: 'screen' }); await ma.evaluate(() => dispatchEvent(new Event('afterprint')));
  await ma.click('#lvModal .mc-ok'); ok('닫으면 메뉴', !await ma.isVisible('#lvModal')); if (SHOT) await ma.screenshot({ path: SHOT + '/menu.png' });
  await ma.click('#lvAgain'); ok('[퇴원보고서 다시 보기]', await ma.isVisible('#lvModal'));
  await pg.click('#close'); await pg.waitForTimeout(200); ok('내리면 뜨지 않음', !await pop());
  await pg.click('#redraft'); ok('초안 다시 쓰기', await pg.inputValue('#good') === g0 && await pg.inputValue('#improve') === i0);
  const keep = row; row = null; low = true; await go(); const g1 = await pg.inputValue('#good'), i1 = await pg.inputValue('#improve');
  ok('잘한 점이 없으면 수업 집중을, 낮은 수치는 보완할 점에(진도 수업 0%는 뺌)', g1 === '매 수업에서 해야 할 것들을 집중하며 이행했습니다.' && /출석률은 67%\(3회 중 2회\)였습니다/.test(i1) && /수행률은 평균 40%였습니다/.test(i1), [g1, i1]); low = false; row = keep;
  await go(); ok('저장한 보고서는 초안으로 덮지 않음', await pg.inputValue('#good') === '수업에 꾸준히 참여했습니다.');
  const k2 = row; row = null; sj = true; await go(); const i2 = (await pg.inputValue('#improve')).split('\n');
  ok('공부한 과목마다 공부법 — 최근 과목부터', i2.length === 4 && /^독서는 최근에 과학·기술 지문을 공부했습니다\. /.test(i2[1]) && /^문학은 최근에 고전 소설을 공부했습니다\. /.test(i2[2]) && /^문법은 최근에 한글 맞춤법을 공부했습니다\. /.test(i2[3]), i2); ok('과제 수행률 — 검사한 과제마다 가장 잘한 결과, 미제출은 0', /평균 56%였습니다/.test(await pg.inputValue('#improve'))); sj = false; row = k2;
  enrolled = '재원'; await go(); ok('퇴원 처리 전에는 알림톡 잠김', await pg.isDisabled('#send') && /퇴원 처리하지 않은/.test(await pg.textContent('#top')));
  enrolled = '퇴원'; ready = false; await go(); ok('카카오 심사 전에는 알림톡 잠김', await pg.isDisabled('#send') && /심사/.test(await pg.textContent('#ast')));
  // ── 아웃 슈스 안에 펼치기(box=1, 2026-12-26) — 바로 만들어 저장하고 보낼지만 고른다
  enrolled = '퇴원'; ready = true; row = null; sj = false; sends.length = 0; const at = (date, status, c, o) => Object.assign({ date, status, class_id: c, book: '정규', makeup_done: '', student_plain: '강구현A' }, o);
  att = [at('2026-12-25', '결석', 'r2'), at('2026-12-19', '출석', 'r2'), at('2026-12-16', '출석', 'r1'), at('2026-12-12', '지각', 'w261212a'), at('2026-12-09', '출석', 'w261209a'), at('2026-12-02', '결석', 'r1', { makeup_done: '1' })];
  const box = async () => { await pg.goto('about:blank'); await pg.goto(base + '/leave_report.html?box=1&code=cc'); await pg.waitForSelector('#ed:not([hidden])'); await pg.waitForTimeout(400); };
  await box();
  ok('펼치면 초안을 바로 저장 — 아직 뜨지 않음', row && !row.published_at && /^자동 초안 · 이수경/.test(row.updated_by_name) && row.to_ymd === '2026-12-19', row);
  ok('출석은 출석 기록으로 — 마지막 등원 뒤 결석은 빼고 보충한 결석은 잘한 점에', /수업 5회 중 4회에 참여했고, 결석한 1회는 보충으로/.test(row.good), row.good);
  ok('리포트 없는 직전보강은 참여 줄, 그 밖은 안내', row.progress.some(p => p.lines.includes('12/9 시험 직전 보강에 참여했습니다.')) && /12\/12, 12\/19 수업은 리포트가 아직/.test(await pg.textContent('#miss')), [row.progress, await pg.textContent('#miss')]);
  ok('보이는 것은 보고서와 두 단추, 글 칸은 접힘', await pg.isVisible('#go') && await pg.isVisible('#skip') && await pg.isVisible('#view') && !await pg.isVisible('#good') && !await pg.isVisible('#find'));
  if (SHOT) await pg.screenshot({ path: SHOT + '/box.png', fullPage: true });
  att = [at('2026-12-16', '출석', 'r1')]; await box(); ok('고르기 전에는 다시 열 때 새 기록으로 다시 씀', row.to_ymd === '2026-12-16' && /1회 중 1회/.test(row.good), row.good);
  att = [at('2026-12-16', '출석', 'r1'), at('2026-12-09', '결석', 'r1', { makeup_done: '1', makeup_plan: '당일 결석 (보충 없음)' })]; await box(); ok('보충 없음으로 처리한 결석은 보충으로 세지 않음', !/보충으로 채웠/.test(row.good) && /2회 중 1회/.test(row.improve), row);
  await pg.click('#fix'); await pg.fill('#good', '직접 고친 글'); await pg.click('#save'); await pg.waitForTimeout(200); await box(); ok('[글 고치기]로 고친 글은 덮지 않음', row.good === '직접 고친 글' && row.updated_by_name === '이수경', row);
  await pg.click('#skip'); await pg.waitForTimeout(200); ok('[보내지 않기] — 기록만 남고 뜨지 않음', row.sent.length === 1 && row.sent[0].skip && !row.published_at && !sends.length && /보내지 않기로 했습니다/.test(await pg.textContent('#mst')) && await pg.isDisabled('#skip'), row.sent);
  await pg.click('#go'); await pg.waitForTimeout(400); ok('나중에 [알림톡 보내기]', sends.length === 1 && !!row.published_at && row.sent.length === 2, row.sent);
  await br.close(); srv.close(); console.log(`\n${pass} 통과, ${fail} 실패`); process.exit(fail ? 1 : 0);
})();
