#!/usr/bin/env node
/* 슈퍼스타 주간 리포트 검증 (2026-09-28, 수파베이스 034).
 *   NODE_PATH=$(npm root -g) node tools/class-report-e2e.js
 * ① 정규 가 수업 — 카드 [수업 기록] → 왼쪽 창(가 수업 표시·학생·출석·숙제 검사 별점·코멘트)
 *    별을 누르면 hwcheck_records 저장(최근 수요일 주차·모든 항목·%) + 시트 사본 hwcheckSave,
 *    쓰던 진도가 별을 눌러도 남음, 미제출 → 대책 칸, [저장] class_notes(part 가), [리포트 생성] 요청 글에 '가 수업'
 * ② 내신 진도 수업 — 시험범위 입력(공유 키 공유:고2|화정) → 단원 고르기(클리어) → [저장] 시 naeshin 주차 기록 + units, 안내 문구
 * ③ 내신 확인 수업 — '확인 수업'·'숙제 검사', 진도 없이도 생성 가능
 * ④ 수정 요청 목록에서 '수업 리포트' 요청은 뺀다
 * ⑦ 수업 태도 3단계 알약 — comments.__태도 저장·다시 누르면 지움·닫아도 저장
 * ⑧-1·⑧-3 출석 기록 탭(041 attendance_history) — 요약·줄·보충 표시·거르기·더 보기·탭 기억·리포트 없이 출석만 있을 때
 * ⑧ 학생 페이지 수업 리포트(040 — 주간 리포트와 합침, 클로슈가 쓴 수업별 카드) — 허브 카드·요약·달별·수업 카드·더 보기·주간 리포트 카드 없음 */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const srv = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const port = srv.address().port;
const TODAY = new Intl.DateTimeFormat('ko-KR', { weekday: 'narrow', timeZone: 'Asia/Seoul' }).format(new Date());
const TODAYSTR = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const pad = n => String(n).padStart(2, '0');
const SHOT = process.env.SHOT || '';   // SHOT=폴더 면 수업 기록 창을 캡처한다
const shot = async (page, name, sel) => { if (!SHOT) return; const el = sel ? await page.$(sel) : null; await (el || page).screenshot({ path: path.join(SHOT, name + '.png') }); };
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const P = TODAYSTR.split('-'), T0 = new Date(+P[0], +P[1] - 1, +P[2]);
const PREVWED = (() => { const d = new Date(T0); d.setDate(d.getDate() - ((d.getDay() + 4) % 7)); return ymd(d); })();   // 숙제 검사 주차
// 내신 시험범위 기간 — 창이 범위가 없을 때 기본으로 고르는 '다가오는 시험'(timetable reqNsDefaultPeriod 와 같은 규칙)
const UPCOMING = (() => { const m = +P[1], sy = m >= 3 ? +P[0] : +P[0] - 1, sem = (m >= 3 && m <= 7) ? 1 : 2, yy = String(sy).slice(2);
  return yy + '-' + sem + '-' + (((m >= 8 && m <= 9) || (m >= 3 && m <= 4)) ? '중간' : '기말'); })();
const D7 = (() => { const d = new Date(T0); d.setDate(d.getDate() - 7); return ymd(d); })(), D14 = (() => { const d = new Date(T0); d.setDate(d.getDate() - 14); return ymd(d); })();
const L1 = '3(3) 조선 시대 문학 · 사미인곡(정철)', L2 = '3(3) 조선 시대 문학 · 유충렬전(작자 미상)';   // 비상(강호영) 문학(VL) 목차 — textbook-toc.json
const PREVWED7 = (() => { const p = PREVWED.split('-'); const d = new Date(+p[0], +p[1] - 1, +p[2] - 7); return ymd(d); })();
const WEDS = []; for (let k = -21; k <= 21; k += 7){ const d = new Date(T0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 2 + k); WEDS.push(ymd(d)); }
const row = (id, name, t, roster) => ({ class_id: id, day: TODAY, start_time: '5:30', end_time: '7:00', location: '민초센터', teacher: t, name, roster, kind: '' });
const STUDENTS = [
  { name: '박보검', school: '화정고', grade: '2026 고등 2학년', code: 'k-park', enrolled: '재원' },
  { name: '김하늘', school: '화정고', grade: '2026 고등 2학년', code: 'k-kim', enrolled: '재원' },
  { name: '최다은', school: '화정고', grade: '2026 고등 2학년', code: 'k-choi', enrolled: '재원' },
];

(async () => {
  const b = await chromium.launch();
  let pass = 0, fail = 0, perr = 0;
  const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log('  ✗ ' + n + (x ? ' — ' + x : '')); } };
  async function ctxOf(opt){
    const st = { writes: [], gas: [], notes: {}, ns: [] };
    Object.assign(st.notes, opt.notes || {});
    const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, timezoneId: 'Asia/Seoul' });
    await ctx.addInitScript(() => { try { localStorage.setItem('shueguk_teacher_session_v2', JSON.stringify({ access_token: 'T', refresh_token: 'R', expires_at: Math.floor(Date.now() / 1000) + 3600 })); } catch (e) {} });   // 허브 개인 로그인(2026-11-22 공용 교사 계정 폐지)
    await ctx.route(/fonts\.g/, r => r.abort());
    await ctx.route(/script\.google\.com|googleusercontent/, r => {
      const req = r.request();
      if (req.method() === 'POST'){ try { st.gas.push(JSON.parse(req.postData() || '{}')); } catch (e) {} }
      return r.fulfill({ status: 200, contentType: 'application/json', body: '{"result":"success"}' });
    });
    await ctx.route(/supabase\.co/, r => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method();
      const json = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (/\/auth\/v1\//.test(u)) return json(200, { access_token: 't', expires_in: 3600 });
      let body = null; try { body = JSON.parse(r.request().postData() || 'null'); } catch (e) {}
      if (m !== 'GET') st.writes.push({ m, u, body });
      if (/\/class_notes/.test(u)){
        if (m === 'POST'){ const x = body[0]; const k = x.book + '|' + x.class_id; st.notes[k] = Object.assign({ id: 1, report_status: '' }, st.notes[k] || {}, x); return json(201, [st.notes[k]]); }
        const cid = (u.match(/class_id=eq\.([^&]+)/) || [])[1];
        const ins = (u.match(/class_id=in\.\(([^)]*)\)/) || [])[1];
        if (ins && /ymd=lt\./.test(u)){ (st.histGets = st.histGets || []).push(u); return json(200, opt.hist || []); }   // [지난 메모]
        if (ins){
          const ids = ins.split(',').map(x => x.replace(/"/g, ''));
          if (/progress/.test(u)){ (st.sibGets = st.sibGets || []).push(u); return json(200, Object.values(st.notes).filter(n => ids.includes(n.class_id))); }
          (st.srcGets = st.srcGets || []).push(u);   // 지난 과제 조회(과제별 검사)
          return json(200, (opt.prev || []).filter(n => ids.includes(n.class_id)));
        }
        return json(200, Object.values(st.notes).filter(n => !cid || n.class_id === cid));
      }
      if (/\/class_reports\?/.test(u) && m === 'GET') return json(200, opt.reports || []);
      if (/\/naeshin_records/.test(u)){ if (m === 'GET'){ (st.nsGets = st.nsGets || []).push(u); return json(200, st.ns); } return r.fulfill({ status: 201, body: '' }); }
      if (/\/hwcheck_records/.test(u) && m === 'POST' && opt.noMissCol && body && body[0] && 'missing_items' in body[0])
        return json(400, { code: 'PGRST204', message: "Could not find the 'missing_items' column of 'hwcheck_records' in the schema cache" });
      if (/\/hwcheck_records/.test(u) && m === 'GET' && /token=eq\./.test(u)){ (st.hwHistGets = st.hwHistGets || []).push(u); return json(200, opt.hwHist || []); }
      if (/\/hwcheck_records/.test(u) && m === 'GET' && /token=in\./.test(u)){ (st.hwPrevGets = st.hwPrevGets || []).push(decodeURIComponent(u)); if (opt.hwPrevDelay) return new Promise(f => setTimeout(f, opt.hwPrevDelay)).then(() => json(200, opt.hwPrev || [])); return json(200, opt.hwPrev || []); }
      if (/\/hwcheck_records/.test(u)){ if (m === 'GET'){ (st.hwGets = st.hwGets || []).push(decodeURIComponent(u)); return json(200, opt.hw || []); } return r.fulfill({ status: 201, body: '' }); }
      if (/\/tt_log\?/.test(u) && m === 'GET') return json(200, opt.log || []);
      if (/\/report_config/.test(u)) return json(200, [{ value: '숙제 수행, 오답 처리' }]);
      if (opt.sfBreak && opt.sfBreak.on && /\/hwork_submissions\?/.test(u)) return json(500, { message: 'x' });
      if (/\/assignments\?/.test(u)){ (st.asgGets = st.asgGets || []).push(u); return json(200, opt.asg || []); }
      if (/\/hwork_submissions\?/.test(u)) return json(200, opt.sfSubs || []);
      if (/\/students\?/.test(u)) return json(200, STUDENTS);
      if (/\/tt_period/.test(u)) return json(200, WEDS.map(w => ({ week_wednesday: w, book: opt.book })));
      if (/\/attendance\?/.test(u)) return json(200, opt.att.map(a => Object.assign({ date: TODAYSTR, book: opt.book, memo: '' }, a)));
      if (m !== 'GET') return json(201, []);
      if (/\/tt_classes\?/.test(u)){
        if (u.indexOf('book=eq.' + opt.book) < 0 && /class_id=not\.like/.test(u)) { (st.twinGets = st.twinGets || []).push(decodeURIComponent(u)); return json(200, opt.twin || []); }
        if (/class_id=like\./.test(u)) return json(200, []);
        return json(200, u.indexOf('book=eq.' + opt.book) >= 0 ? opt.rows : []);
      }
      return json(200, []);
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => { perr++; console.log('  ✗ pageerror', e.message); });
    page.on('dialog', d => d.accept());
    await page.addInitScript(() => { window.__crWkFrom = '2999-12-31'; });   // 주간지·간단 검사는 ⑦-0w·⑦-0s 에서만 켠다(실제 날짜가 12/23 을 넘은 뒤에도 다른 절이 옛 검사 화면을 보게)
    await page.addInitScript(o => { sessionStorage.setItem('tt_mode', o.mode || 'today'); sessionStorage.setItem('tt_book', o.bk); localStorage.clear(); localStorage.setItem('shueguk_teacher_session_v2', JSON.stringify({ access_token: 'T', refresh_token: 'R', expires_at: Math.floor(Date.now() / 1000) + 3600 })); }, { bk: opt.book, mode: opt.mode });
    await page.goto('http://127.0.0.1:' + port + '/timetable.html' + (opt.qs || ''));
    // 고1·고2 예외 기간(CR_NS_SPLIT — 2026-10-12~11-03, 내신 시간표로 정규 수업)은 날짜에 묶여 있어 검사에서는 기본으로 끈다(②-2b 가 따로 켠다)
    await page.evaluate(() => { if (typeof CR_NS_SPLIT_FROM !== 'undefined'){ CR_NS_SPLIT_FROM = '2000-01-01'; CR_NS_SPLIT_TO = '2000-01-02'; CR_NS_HW_SPLIT_TO = '2000-01-02'; } });
    // 기말 과제 끊기(CR_HW_RESET, 2026-12-12)는 날짜에 묶여 있어 기본으로 끈다(⑫ 가 따로 켠다)
    await page.evaluate(r => { if (typeof CR_HW_RESET !== 'undefined') CR_HW_RESET = r || '2999-12-31'; }, opt.reset || '');
    // 학생 목록 → 세부 화면(2026-11-19)은 ⑦-5 에서 따로 검사 — 나머지는 카드를 한 번에 펼친 옛 화면으로
    if (!opt.list) await page.evaluate(() => { if (typeof CR_STU_LIST !== 'undefined') CR_STU_LIST = false; });
    return { ctx, page, st };
  }
  const openCard = async (page, name) => {
    await page.waitForFunction(n => [...document.querySelectorAll('.blk')].some(x => x.textContent.indexOf(n) >= 0 && x.querySelector('.crbtn')), name, { timeout: 15000 });
    await page.evaluate(n => [...document.querySelectorAll('.blk')].find(x => x.textContent.indexOf(n) >= 0).querySelector('.crbtn').click(), name);
    await page.waitForSelector('#crpanel:not([hidden]) .cr-card', { timeout: 8000 });
  };

  // ① 정규 가 수업 — 지난주 같은 반 과제를 과제별로 검사(2026-09-29)
  const LASTWK = (() => { const d = new Date(T0); d.setDate(d.getDate() - 7); return ymd(d); })();
  let { ctx, page, st } = await ctxOf({ book: '정규',
    rows: [row('r001', '고2 가', '지원', '박보검 김하늘 최다은')],
    att: [{ class_id: 'r001', student: '박보검', status: '출석' }, { class_id: 'r001', student: '김하늘', status: '지각' }],
    prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지\n오답 노트' }],
    hw: [{ token: 'k-kim', scores: { '관동별곡 학습지 (학습량)': 5, '관동별곡 학습지 (채점)': 2, '관동별곡 학습지 (학습 분석)': 2, '관동별곡 학습지 (오답 분석)': 2, '오답 노트 (학습량)': 0 }, pct: 50, pub: '옛 공개 메모', priv: '', missing: false, plan: '' }] });
  await openCard(page, '고2 가');
  let r = await page.evaluate(() => ({ kind: document.getElementById('cr-kind').textContent, left: document.getElementById('crpanel').getBoundingClientRect().left,
    cards: [...document.querySelectorAll('.cr-card')].map(c => ({ nm: c.querySelector('.cr-top b').textContent, at: c.querySelector('.cr-chip').textContent,
      pct: c.querySelector('.cr-top').textContent, rows: c.querySelectorAll('.cr-item').length, tasks: [...c.querySelectorAll('.cr-tname')].map(x => x.textContent),
      src: (c.querySelector('.cr-src') || {}).textContent || '', stars: c.querySelectorAll('.cr-stars button').length, on: c.querySelectorAll('.cr-stars .on').length,
      lv: c.querySelectorAll('.cr-lvp').length, lvOn: [...c.querySelectorAll('.cr-lvp.on')].map(x => x.textContent), cp: c.querySelectorAll('.cr-cpb').length })),
    hint: (document.querySelector('.cr-hint') || {}).textContent, head: document.querySelector('.cr-sh').textContent }));
  ok('정규 가: 왼쪽 창·"가 수업" 표시', r.kind === '가 수업' && r.left === 0, JSON.stringify(r));
  const card = n => r.cards.find(x => x.nm === n) || {};
  ok('학생 3명·출석 칩', r.cards.length === 3 && card('박보검').at === '출석' && card('김하늘').at === '지각' && card('최다은').at === '미체크', JSON.stringify(r.cards));
  ok('지난주 같은 반 과제 2개 × 학습량·채점·학습 분석·오답 분석 = 8줄, 학습량 별 5개 + 3단계 알약 3개씩 + 베낌 의심', card('박보검').tasks.join('|') === '관동별곡 학습지|오답 노트' && card('박보검').rows === 8 && card('박보검').stars === 10 &&
     card('박보검').lv === 18 && card('박보검').cp === 2 && card('박보검').lvOn.length === 0 &&
     /과제/.test(card('박보검').src), JSON.stringify(card('박보검')));
  // 다 한 과제는 숨김(2026-11-18 원장님) — 김하늘 관동별곡 학습지(별 5·완벽 3)는 접혀 있고 [완료한 과제 1개 보기]
  {
    const iK = await page.evaluate(() => CR.names.map(x => x.p).indexOf('김하늘'));
    const hid = await page.evaluate(i => ({ tasks: [...document.querySelectorAll('.cr-card[data-i="' + i + '"] .cr-tname')].map(x => x.textContent),
      btn: (document.querySelector('[data-tfshow="' + i + '"]') || {}).textContent }), iK);
    ok('다 한 과제 숨김 + [완료한 과제 1개 보기]', hid.tasks.join('|') === '오답 노트' && hid.btn === '완료한 과제 1개 보기', JSON.stringify(hid));
    await page.click(`[data-tfshow="${iK}"]`);
    const shown = await page.evaluate(i => ({ tasks: [...document.querySelectorAll('.cr-card[data-i="' + i + '"] .cr-tname')].map(x => x.textContent),
      btn: document.querySelector('[data-tfshow="' + i + '"]').textContent }), iK);
    ok('[완료한 과제 보기] → 다 한 과제가 "완료" 표시와 함께 보이고 버튼은 [숨기기]', /^관동별곡 학습지.*완료/.test(shown.tasks[0]) && shown.tasks.length === 2 && shown.btn === '완료한 과제 숨기기', JSON.stringify(shown));
    r.cards = await page.evaluate(() => [...document.querySelectorAll('.cr-card')].map(c => ({ nm: c.querySelector('.cr-top b').textContent, at: c.querySelector('.cr-chip').textContent,
      pct: c.querySelector('.cr-top').textContent, on: c.querySelectorAll('.cr-stars .on').length, lvOn: [...c.querySelectorAll('.cr-lvp.on')].map(x => x.textContent) })));
  }
  ok('지난 과제 조회 = 같은 반·지난 3주', (st.srcGets || []).some(u => /class_id=in\.\("r001"\)/.test(u) && /ymd=gte\./.test(u)), JSON.stringify(st.srcGets));
  ok('기존 기록 50%·별 5개·완벽 3개 켜짐(없는 3단계 키는 미체크) · 없는 학생 미검사', /50%/.test(card('김하늘').pct) && card('김하늘').on === 5 && card('김하늘').lvOn.join() === '완벽,완벽,완벽' && /미검사/.test(card('박보검').pct), JSON.stringify(r.cards));
  ok('창에 "숙제"라는 말이 없다', await page.$eval('#crpanel', e => !/숙제/.test(e.textContent)));
  ok('안내·머리 문구', /이 수업 과제 검사/.test(r.head) && /학습량을 별 5개로/.test(r.hint) && /안함\/일부함\/완벽/.test(r.hint) && /별 5개·완벽이면 슈퍼스타 별/.test(r.hint), r.hint);
  await page.fill('#cr-prog', '문학 — 「사미인곡」');
  await page.fill('#cr-task', '비교 학습지 1장\n오답 노트');
  const iPark = await page.evaluate(() => CR.names.map(x => x.p).indexOf('박보검'));
  await page.fill('#cr-c-' + iPark, '정서 변화를 정확히 짚음');
  await page.click(`[data-star="${iPark}|0|5"]`);
  await page.click(`[data-hlv="${iPark}|1|1"]`);
  r = await page.evaluate(i => ({ prog: document.getElementById('cr-prog').value, cm: document.getElementById('cr-c-' + i).value }), iPark);
  ok('별을 눌러도 쓰던 진도·코멘트가 남는다', r.prog === '문학 — 「사미인곡」' && r.cm === '정서 변화를 정확히 짚음', JSON.stringify(r));
  await page.waitForFunction(() => /저장됨/.test(document.querySelector('.cr-dot.ok') ? document.querySelector('.cr-dot.ok').textContent : ''), null, { timeout: 5000 });
  let hwW = st.writes.filter(w => /hwcheck_records/.test(w.u)).pop();
  const CID = await page.evaluate(() => CR.c.id);
  ok('과제 검사는 이 수업 것만 읽는다(class_id)', (st.hwGets || []).some(g => g.includes('class_id=eq.' + CID)), JSON.stringify(st.hwGets));
  ok('수업마다 한 줄 — 반ID·가·반이름, on_conflict=week,token,class_id', hwW && /on_conflict=week,token,class_id/.test(hwW.u) && hwW.body[0].class_id === CID && hwW.body[0].part === '가' && !!hwW.body[0].class_name, JSON.stringify(hwW && hwW.body));
  ok('별·3단계 → 과제별 키·만점 22·27%(고르지 않은 3단계는 저장 안 함)', hwW && hwW.body[0].week === PREVWED && hwW.body[0].token === 'k-park' &&
     hwW.body[0].scores['관동별곡 학습지 (학습량)'] === 5 && hwW.body[0].scores['관동별곡 학습지 (채점)'] === 1 && hwW.body[0].scores['오답 노트 (학습량)'] === 0 &&
     !('관동별곡 학습지 (학습 분석)' in hwW.body[0].scores) && !('오답 노트 (채점)' in hwW.body[0].scores) &&
     hwW.body[0].max === 22 && hwW.body[0].pct === 27, JSON.stringify(hwW && hwW.body));
  ok('시트 사본 hwcheckSave(반ID·수업·항목별 만점 maxes)', st.gas.some(g => g.action === 'hwcheckSave' && g.token === 'k-park' && g.week === PREVWED && g.cls === CID && g.part === '가' &&
     g.maxes && g.maxes['관동별곡 학습지 (학습량)'] === 5 && g.maxes['관동별곡 학습지 (채점)'] === 2), JSON.stringify(st.gas.filter(g => g.action === 'hwcheckSave').pop()));
  await page.evaluate(() => { const o = window.crBurst; window.crBurst = function(el, opt){ if (opt && opt.plus) window.__sb = { n: opt.n, plus: opt.plus, at: el && el.id }; return o.apply(this, arguments); }; });
  await page.click(`[data-hlv="${iPark}|1|2"]`); await page.click(`[data-hlv="${iPark}|2|2"]`); await page.click(`[data-hlv="${iPark}|3|2"]`);
  await page.click(`[data-star="${iPark}|4|5"]`); await page.click(`[data-hlv="${iPark}|5|2"]`); await page.click(`[data-hlv="${iPark}|6|2"]`); await page.click(`[data-hlv="${iPark}|7|2"]`);
  await page.waitForTimeout(1000);
  hwW = st.writes.filter(w => /hwcheck_records/.test(w.u) && w.body[0].token === 'k-park').pop();
  r = await page.evaluate(i => document.getElementById('cr-pct-' + i).textContent, iPark);
  const sbBurst = await page.evaluate(() => window.__sb);
  ok('모든 과제 별 5개·완벽 → 100% 🏆(슈퍼스타 별 대상)', hwW && hwW.body[0].pct === 100 && /100%/.test(r) && /🏆/.test(r), JSON.stringify([hwW && hwW.body[0].pct, r]));
  ok('100%가 되는 순간 — "★ 별 +1" 칩(팡) + 금색 별과 "★ +1"', /★ 별 \+1/.test(r) && await page.evaluate(i => !!document.querySelector('#cr-star1-' + i), iPark) && sbBurst.at === 'cr-star1-' + iPark &&
     sbBurst && sbBurst.n === 12 && sbBurst.plus === '★ +1', JSON.stringify(sbBurst));
  const iKim = await page.evaluate(() => CR.names.map(x => x.p).indexOf('김하늘'));
  await page.click(`[data-star="${iKim}|4|1"]`);
  await page.waitForTimeout(1000);
  hwW = st.writes.filter(w => /hwcheck_records/.test(w.u) && w.body[0].token === 'k-kim').pop();
  ok('기존 공개 메모는 그대로 싣는다', hwW && hwW.body[0].pub === '옛 공개 메모' && hwW.body[0].scores['오답 노트 (학습량)'] === 1, JSON.stringify(hwW && hwW.body));
  // 과제마다 미제출(2026-10-01)
  r = await page.evaluate(i => [...document.querySelectorAll(`[data-tmiss^="${i}|"]`)].map(x => x.textContent), iKim);
  ok('과제마다 [미제출] 버튼(과제 2개 → 2개) + 카드 [전체 미제출]', r.length === 2 && r.every(t => t === '미제출') && /전체 미제출/.test(await page.$eval(`[data-miss="${iKim}"]`, e => e.textContent)), JSON.stringify(r));
  await page.click(`[data-tmiss="${iKim}|1"]`);
  await page.waitForTimeout(1000);
  hwW = st.writes.filter(w => /hwcheck_records/.test(w.u) && w.body[0].token === 'k-kim').pop();
  r = await page.evaluate(i => ({ plan: !document.getElementById('cr-plan-' + i).hidden, pct: document.getElementById('cr-pct-' + i).textContent,
    dim: document.querySelectorAll('.cr-card[data-i="' + i + '"] .cr-task.miss').length }), iKim);
  ok('오답 노트만 미제출 → missing_items·그 과제 0점·나머지로 50%·전체 미제출 아님', hwW && JSON.stringify(hwW.body[0].missing_items) === '["오답 노트"]' &&
     hwW.body[0].scores['오답 노트 (학습량)'] === 0 && hwW.body[0].scores['오답 노트 (채점)'] === 0 && hwW.body[0].scores['관동별곡 학습지 (채점)'] === 2 && hwW.body[0].pct === 50 && hwW.body[0].missing === false, JSON.stringify(hwW && hwW.body));
  ok('화면 — 대책 칸 열림·"미제출 1"·그 과제 흐림', r.plan && /50%/.test(r.pct) && /미제출 1/.test(r.pct) && r.dim === 1, JSON.stringify(r));
  await page.click(`[data-hlv="${iKim}|5|0"]`);
  await page.waitForTimeout(1000);
  hwW = st.writes.filter(w => /hwcheck_records/.test(w.u) && w.body[0].token === 'k-kim').pop();
  ok('그 과제에 3단계(안함)를 고르면 미제출이 풀리고 안함=0이 저장된다', hwW && hwW.body[0].missing_items.length === 0 && hwW.body[0].scores['오답 노트 (채점)'] === 0, JSON.stringify(hwW && hwW.body));
  await page.click(`[data-hlv="${iKim}|5|0"]`);
  await page.click(`[data-star="${iKim}|4|3"]`);
  await page.waitForTimeout(1000);
  hwW = st.writes.filter(w => /hwcheck_records/.test(w.u) && w.body[0].token === 'k-kim').pop();
  ok('같은 알약을 다시 누르면 미체크(키 없음) · 별 3개', hwW && !('오답 노트 (채점)' in hwW.body[0].scores) && hwW.body[0].scores['오답 노트 (학습량)'] === 3, JSON.stringify(hwW && hwW.body));
  // 베낌 의심(비공개) — 과제 검사 기록이 아니라 class_notes.comments['__베낌']
  const nCp = st.writes.filter(w => /class_notes/.test(w.u)).length;
  await page.click(`[data-cp="${iKim}|0"]`);
  await page.waitForTimeout(1300);
  let cpW = st.writes.filter(w => /class_notes/.test(w.u)).slice(nCp).pop();
  ok('베낌 의심 → class_notes.comments.__베낌 = {김하늘:[관동별곡 학습지]} · 과제 검사 기록에는 없음', cpW && JSON.stringify(cpW.body[0].comments['__베낌']) === '{"김하늘":["관동별곡 학습지"]}' &&
     !st.writes.filter(w => /hwcheck_records/.test(w.u)).some(w => /베낌/.test(JSON.stringify(w.body))) &&
     await page.$eval(`[data-cp="${iKim}|0"]`, e => e.classList.contains('on')), JSON.stringify(cpW && cpW.body[0].comments));
  const iChoi = await page.evaluate(() => CR.names.map(x => x.p).indexOf('최다은'));
  await page.click(`[data-miss="${iChoi}"]`);
  r = await page.evaluate(i => ({ plan: !document.getElementById('cr-plan-' + i).hidden, pct: document.getElementById('cr-pct-' + i).textContent }), iChoi);
  ok('미제출 → 대책 칸·"미제출" 표시', r.plan && /미제출/.test(r.pct), JSON.stringify(r));
  r = await page.evaluate(i => ({ note: (document.getElementById('cr-auto-' + i) || {}).textContent || '', hid: (document.getElementById('cr-auto-' + i) || {}).hidden,
    ph: document.getElementById('cr-c-' + i).placeholder }), iChoi);
  ok('전체 미제출·코멘트 비면 "최다은 친구는 과제 제출을 하지 않았습니다!!!!"로 기록된다고 표시', /최다은 친구는 과제 제출을 하지 않았습니다!!!!로 기록됩니다/.test(r.note) && !r.hid && /비워 두면/.test(r.ph), JSON.stringify(r));
  await page.evaluate(i => crPvOpen(i), iChoi);
  ok('미리보기 코멘트에도 그 문장', /선생님 코멘트최다은 친구는 과제 제출을 하지 않았습니다!!!!/.test(await page.$eval('#crpv-box', e => e.textContent)));
  await page.evaluate(() => crPvClose());
  await page.type('#cr-c-' + iChoi, '다음엔 꼭');
  ok('코멘트를 적으면 안내 줄이 숨는다', await page.evaluate(i => document.getElementById('cr-auto-' + i).hidden, iChoi));
  await page.fill('#cr-c-' + iChoi, '');
  await page.type('#cr-c-' + iChoi, 'a'); await page.keyboard.press('Backspace');
  ok('다시 비우면 안내 줄이 보인다', await page.evaluate(i => !document.getElementById('cr-auto-' + i).hidden, iChoi));
  await page.fill('#cr-plan-' + iChoi, '9/30 재검사');
  await page.click('#cr-save');
  await page.waitForFunction(() => /저장했어요/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
  hwW = st.writes.filter(w => /hwcheck_records/.test(w.u) && w.body[0].token === 'k-choi').pop();
  ok('전체 미제출·대책 저장(0%, 과제 2개 모두 목록에)', hwW && hwW.body[0].missing === true && hwW.body[0].plan === '9/30 재검사' && hwW.body[0].pct === 0 && hwW.body[0].missing_items.length === 2, JSON.stringify(hwW && hwW.body));
  let nw = st.writes.filter(w => /class_notes/.test(w.u)).pop();
  ok('저장 → class_notes(part 가·진도·과제·코멘트 하나)', nw && nw.body[0].part === '가' && /사미인곡/.test(nw.body[0].progress) && nw.body[0].homework.split('\n').length === 2 &&
     nw.body[0].comments['박보검'] === '정서 변화를 정확히 짚음' && Object.keys(nw.body[0].comments).filter(k => k[0] !== '_').length === 1 && !!nw.body[0].comments['__베낌'] && !('report_status' in nw.body[0]), JSON.stringify(nw && nw.body));
  ok('정규는 naeshin 기록을 안 건드림', !st.writes.some(w => /naeshin_records/.test(w.u)));
  await page.click('#cr-gen');
  await page.waitForFunction(() => /마쳤습니다/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
  const rq = st.gas.filter(g => g.action === 'editReqAdd').pop();
  ok('생성 → 요청 글(가 수업·반ID·날짜)', rq && rq.screen === '수업 리포트' && rq.text.indexOf('[수업 리포트] 정규 r001 ' + TODAYSTR) === 0 && /가 수업/.test(rq.text), rq && rq.text);
  ok('생성 성공 → 창의 [리포트 생성] 버튼에서 하트 14개', await page.evaluate(() => { const l = document.querySelector('.cr-hb'); return !!l && l.querySelectorAll('.heart svg').length === 14; }));
  ok('창 안내 = 수업 기록을 마쳤습니다', /수업 기록을 마쳤습니다/.test(await page.$eval('#crpanel', e => e.textContent)));
  await page.waitForTimeout(1900);
  { const acts = st.writes.filter(w => /\/functions\/v1\/activity/.test(w.u)).flatMap(w => (w.body && w.body.rows) || []);
    ok('활동 알림 — 수업 기록 저장·리포트 생성은 묶음(urgent false)으로 보냄', acts.some(a => a.what === '수업 기록' && a.action === '리포트 생성' && a.urgent === false && / 가 · /.test(a.target)), JSON.stringify(acts)); }
  ok('하트는 잠시 뒤 사라진다', !(await page.$('.cr-hb')));
  await page.evaluate(() => crClose());
  r = await page.evaluate(() => { const b = document.querySelector('.blk .crbtn'); const l = document.querySelector('.cr-hb');
    return { t: b.textContent, fin: b.classList.contains('fin'), pop: b.classList.contains('popin'), hearts: l ? l.querySelectorAll('.heart').length : 0 }; });
  ok('창을 닫으면 카드 버튼 [기록 완료 ✓]·완료 색·팡 + 하트', r.t === '기록 완료 ✓' && r.fin && r.pop && r.hearts === 14, JSON.stringify(r));
  await page.evaluate(() => render());
  r = await page.evaluate(() => document.querySelector('.blk .crbtn').classList.contains('popin'));
  ok('다시 그리면 팡은 한 번만(완료 표시는 유지)', !r && await page.$eval('.blk .crbtn', e => e.textContent) === '기록 완료 ✓');
  // ④
  r = await page.evaluate(() => { var d = document.createElement('div'); d.id = 'req-list'; document.body.appendChild(d);
    reqRows = [{ ts: 'a', screen: '수업 리포트', text: 'x', status: '접수됨' }, { ts: 'b', screen: '오늘의 시간표', text: '명단 확인', status: '접수됨' }];
    reqRenderList(); const t = d.textContent; d.remove(); return t; });
  ok('수정 요청 목록에서 수업 리포트 요청은 뺀다', /명단 확인/.test(r) && !/수업 리포트/.test(r), r);
  await ctx.close();

  // ② 내신 진도 수업 + ③ 확인 수업 (2026-10-26 — 시험범위는 저장된 것을 보여 주고, 없으면 수정 요청함 안내 + [직접 입력])
  ({ ctx, page, st } = await ctxOf({ book: '내신',
    rows: [row('n001', '고2 화정A(비상 문학)', '주혜', '박보검 김하늘'), Object.assign(row('n002', '고2 확인', '연주', '(화정)박보검 (화정)김하늘'), { start_time: '7:30', end_time: '9:00' })],
    att: [{ class_id: 'n001', student: '박보검', status: '출석' }, { class_id: 'n001', student: '김하늘', status: '출석' }], hw: [],
    hist: [{ class_id: 'n001', ymd: D7, part: '진도', class_name: '고2 화정A(비상 문학)', teacher: '주혜', comments: { '박보검': '표현 방식 이해 굿', '__태도': { '박보검': '좋음' }, '__베낌': { '박보검': ['학습지 1'] } } },
           { class_id: 'n002', ymd: D14, part: '확인', class_name: '고2 확인', teacher: '연주', comments: { '김하늘': '서술형 꼼꼼' } }],
    hwHist: [{ week: PREVWED7, class_id: 'n002', class_name: '고2 확인', part: '확인', pct: 73, missing: false, missing_items: ['학습지 1'], pub: '', priv: '집중 부족', plan: '10/20 재검사' }] }));
  await openCard(page, '화정A');
  r = await page.evaluate(() => ({ kind: document.getElementById('cr-kind').textContent, open: document.getElementById('cr-scope').open,
    sum: document.querySelector('#cr-scope summary').textContent, hint: document.querySelector('.cr-hint').textContent, body: document.getElementById('cr-scope').textContent,
    req: !!document.getElementById('cr-ns-req'), edit: !!document.getElementById('cr-ns-edit'), unit: !!document.querySelector('.cr-ptab'), lab: document.querySelector('label[for=cr-prog]').textContent,
    per: [...document.querySelectorAll('.cr-per button')].map(x => x.textContent + (x.classList.contains('on') ? '*' : '')) }));
  ok('내신 진도: "진도 수업"·시험범위 없어 펼침 + 수정 요청함 안내·[직접 입력]·단원 칸 없음·오늘 진도 칸', r.kind === '진도 수업' && r.open && /아직 없어요/.test(r.sum) && /슈콩이 요청/.test(r.body) && r.req && r.edit && !r.unit && /오늘 진도/.test(r.lab), JSON.stringify(r));
  const stPill = await page.evaluate(() => (document.querySelector('#cr-scope summary .sc-st') || {}).className);
  ok('수업 기록 창 시험범위 요약 줄에 입력 상태 알약(범위 없음 = "아직 없어요" 회색)', stPill === 'sc-st no', JSON.stringify(stPill));
  ok('진도 수업 과제 검사 안내 문구(학생 목록 위 한 번)', /과제 검사를 하지 않습니다/.test(r.hint) && /반 전체 검사 과제 추가/.test(r.hint), r.hint);
  ok('기간 알약 둘 · 다가오는 시험이 기본', r.per.length === 2 && r.per.includes(UPCOMING + '*'), JSON.stringify(r.per));
  ok('범위 조회 = 두 기간 한 번에 · 반ID + 공유 키', (st.nsGets || []).some(u => /period=in\.\(/.test(u) && /중간/.test(u) && /기말/.test(u) && /"n001"/.test(u) && /공유:고2\|화정/.test(u)), JSON.stringify(st.nsGets));
  await page.click('#cr-ns-edit');
  await page.waitForSelector('#cr-ns-toc select.toc-unit', { timeout: 8000 });   // 교과서 목차(textbook-toc.json)를 받아 그린다
  r = await page.evaluate(() => ({ book: document.querySelector('#cr-ns-toc .toc-book').value, bookTxt: document.querySelector('#cr-ns-toc .toc-book option:checked').textContent,
    books: [...document.querySelectorAll('#cr-ns-toc .toc-book option')].map(o => o.textContent), groups: document.querySelectorAll('#cr-ns-toc .toc-unit optgroup').length,
    all: [...document.querySelectorAll('#cr-ns-toc .toc-unit option')].filter(o => /^__u\|/.test(o.value)).length, inTa: !!document.getElementById('cr-ns-in'), out: !!document.querySelector('#cr-ns-outp .toc-area') && !document.getElementById('cr-ns-out'),
    areas: [...document.querySelectorAll('#cr-ns-outp .toc-area option')].map(o => o.value) }));
  ok('[직접 입력] → 교과서 목차 고르기: 반이름 괄호(비상 문학)·고2·화정고로 비상 문학이 기본, 고2 책만, 대단원 묶음·"모두 더하기", 교과서 외 범위는 직접 적는 칸',
     r.book === 'VL' && /비상\(강호영\) 문학/.test(r.bookTxt) && r.books.every(b => !/공통국어|국어[12]-/.test(b)) && r.books.some(b => /목록에 없는 교과서/.test(b)) && r.groups >= 4 && r.all >= 4 && !r.inTa && r.out && r.areas.join() === '문법,문학,독서,화법,작문,기타', JSON.stringify(r));
  await page.selectOption('#cr-ns-toc .toc-unit', L1);
  await page.selectOption('#cr-ns-toc .toc-unit', L2);
  r = await page.evaluate(() => ({ chips: [...document.querySelectorAll('#cr-ns-toc .toc-chip')].map(x => x.firstChild.textContent), dis: [...document.querySelectorAll('#cr-ns-toc .toc-unit option:disabled')].map(o => o.value) }));
  ok('고른 단원은 칩으로 · 드롭다운에서는 잠김', r.chips.join('|') === L1 + '|' + L2 && r.dis.join('|') === L1 + '|' + L2, JSON.stringify(r));
  await page.selectOption('#cr-ns-outp .toc-area', '기타');
  await page.fill('#cr-ns-outp .toc-title', '학습지 1');
  await page.press('#cr-ns-outp .toc-title', 'Enter');
  await page.selectOption('#cr-ns-outp .toc-area', '독서');
  await page.fill('#cr-ns-outp .toc-title', '2503 고1 독서(사회) 형사법과 민사법');
  await page.click('#cr-ns-outp .toc-add');
  r = await page.evaluate(() => ({ chips: [...document.querySelectorAll('#cr-ns-outp .toc-chip')].map(x => x.textContent.replace(/×$/, '')), title: document.querySelector('#cr-ns-outp .toc-title').value }));
  ok('교과서 외 범위 = 영역 드롭다운 + 제목 → [더하기]/Enter 로 칩("[영역] 제목")', r.chips.join('|') === '기타학습지 1|독서2503 고1 독서(사회) 형사법과 민사법' && r.title === '', JSON.stringify(r));
  await page.click('#cr-ns-outp .toc-chip:last-child button');
  await shot(page, '0-진도수업-시험범위-직접입력(목차 고르기)', '#cr-scope');
  await page.click('#cr-ns-save');
  await page.waitForFunction(() => /시험범위를 저장했어요/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
  let sw = st.writes.filter(w => /naeshin_records/.test(w.u)).pop();
  ok('시험범위 → naeshin_records(공유:고2|화정·범위·다가오는 기간)', sw && sw.body[0].class_key === '공유:고2|화정' && sw.body[0].kind === '범위' && sw.body[0].period === UPCOMING && JSON.parse(sw.body[0].text1).inRange === L1 + '\n' + L2 && JSON.parse(sw.body[0].text1).book === '비상 문학' && JSON.parse(sw.body[0].text1).outRange === '[기타] 학습지 1' && /교과서 외 범위: \[기타\] 학습지 1/.test(sw.body[0].text2), JSON.stringify(sw && sw.body));
  ok('시트 사본 naeshinSet(scopeKey)', st.gas.some(g => g.action === 'naeshinSet' && g.kind === '범위' && g.scopeKey === '공유:고2|화정'));
  r = await page.evaluate(() => ({ edit: !!document.getElementById('cr-ns-in'), view: (document.querySelector('.cr-scope-view') || {}).textContent || '', sum: document.querySelector('#cr-scope summary').textContent, unit: !!document.querySelector('.cr-ptab'),
    open: document.getElementById('cr-scope').open, rows: [...document.querySelectorAll('.cr-ptab tbody tr:not(:has(.sec))')].map(t => t.children[0].textContent + '=' + t.querySelector('.pst').textContent), adds: document.querySelectorAll('[data-unadd]').length, bar: document.querySelector('.cr-pbar').textContent }));
  ok('저장 뒤 = 시험범위·진행 상황 표(교과서·단원마다 아직·[이번 주 나감])가 펼쳐져 한눈에', !r.edit && r.open && /비상 문학/.test(r.view) && r.unit && r.rows.join('|') === L1 + '=아직|' + L2 + '=아직|기타학습지 1=아직' && r.adds === 3 &&
     /3개 항목/.test(r.sum) && /완료 0/.test(r.sum) && /공유/.test(r.sum) && /완료 0 · 이번 주 0 · 남은 3 \/ 전체 3/.test(r.bar), JSON.stringify(r));
  await shot(page, '1-진도수업-시험범위-진행상황', '#crpanel');
  await page.click('[data-unadd="' + L1 + '"]');
  await page.waitForFunction(() => document.querySelectorAll('.cr-unit').length === 1, null, { timeout: 5000 });
  await shot(page, '2-진도수업-이번주나감', '#crpanel');
  r = await page.evaluate(() => ({ rows: [...document.querySelectorAll('.cr-ptab tbody tr:not(:has(.sec))')].map(t => t.children[0].textContent + '=' + t.querySelector('.pst').textContent), rm: document.querySelectorAll('.cr-ptab [data-unrm]').length, sum: document.querySelector('#cr-scope summary').textContent, chips: [...document.querySelectorAll('.cr-units .cr-unit')].map(x => x.firstChild.textContent) }));
  ok('[이번 주 나감] → 표에 "이번 주" + [빼기] · 요약 "이번 주 1" · 오늘 나간 단원 칩', r.rows.join('|') === L1 + '=이번 주|' + L2 + '=아직|기타학습지 1=아직' && r.rm === 1 && /이번 주 1/.test(r.sum) && r.chips.join() === L1, JSON.stringify(r));
  sw = st.writes.filter(w => /naeshin_records/.test(w.u)).pop();
  ok('단원 고르기 → 클리어 기록(반ID·이번 주)', sw && sw.body[0].kind === '클리어' && sw.body[0].class_key === 'n001' && JSON.parse(sw.body[0].text1)[L1].s === PREVWED, JSON.stringify(sw && sw.body));
  r = await page.evaluate(() => ({ hint: document.querySelector('.cr-hint').textContent, ph: document.querySelector('.cr-card input[id^="cr-c-"]').placeholder, pbtn: document.querySelectorAll('[data-pshow]').length, hbtn: document.querySelectorAll('[data-hist]').length }));
  ok('코멘트 안내 — 키워드로 적어도 클로슈가 문장으로 다듬어 올린다 · 진도 수업 카드엔 [지난 메모]만(진도반 단추 없음)', /키워드/.test(r.hint) && /다듬어/.test(r.hint) && /키워드만 적어도/.test(r.ph) && /학생 페이지에 보여요/.test(r.ph) && r.pbtn === 0 && r.hbtn === 2, JSON.stringify(r));
  await page.fill('#cr-prog', '표현 방식 비교');
  await page.fill('#cr-task', '교과서 1~6번');
  await page.click('#cr-save');
  await page.waitForFunction(() => /저장했어요/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
  nw = st.writes.filter(w => /class_notes/.test(w.u)).pop();
  ok('저장 → class_notes(part 진도·units)', nw && nw.body[0].part === '진도' && JSON.stringify(nw.body[0].units) === JSON.stringify([L1]) && nw.body[0].progress === '표현 방식 비교', JSON.stringify(nw && nw.body));
  sw = st.writes.filter(w => /naeshin_records/.test(w.u) && w.body && w.body[0].kind === '주차').pop();
  ok('저장 → 내신 주차 기록(메모·과제)', sw && sw.body[0].week === PREVWED && sw.body[0].text1 === '표현 방식 비교' && sw.body[0].text2 === '교과서 1~6번', JSON.stringify(sw && sw.body));
  await page.click('.cr-x');
  // ③ 확인 수업 — 범위가 없으면 참고 블록 없음, 있으면 명단 학교별 참고
  await openCard(page, '고2 확인');
  r = await page.evaluate(() => ({ kind: document.getElementById('cr-kind').textContent, head: document.querySelector('.cr-sh').textContent,
    names: [...document.querySelectorAll('.cr-top b')].map(x => x.textContent), chk: document.querySelector('.cr-check').textContent, scope: !!document.getElementById('cr-scope') }));
  ok('확인 수업: 표시·숙제 검사·앞 괄호 뗀 이름·(범위 없음) 시험범위 칸 없음', r.kind === '확인 수업' && /과제 검사/.test(r.head) && !/숙제/.test(r.head) && r.names.join() === '김하늘,박보검' && !r.scope && !/진도/.test(r.chk), JSON.stringify(r));
  await page.click('.cr-x');
  st.ns.push({ period: UPCOMING, class_key: '공유:고2|화정', kind: '범위', week: '', student: '', text1: JSON.stringify({ book: '비상 문학', inRange: '사미인곡\n속미인곡', extra: '', outRange: '학습지 1' }), text2: '' });
  const nsW0 = st.writes.filter(w => /naeshin_records/.test(w.u)).length;
  await openCard(page, '고2 확인');
  r = await page.evaluate(() => ({ sum: (document.querySelector('#cr-scope summary') || {}).textContent || '', body: (document.getElementById('cr-scope') || {}).textContent || '',
    unit: !!document.querySelector('[data-unadd]'), open: (document.getElementById('cr-scope') || {}).open, lab: document.querySelector('label[for=cr-prog]').textContent,
    tab: document.querySelectorAll('#cr-scope .cr-ptab').length, pbtn: document.querySelectorAll('[data-pshow]').length }));
  ok('확인 수업: 학생들의 진도반(고2 화정A 2명)의 범위·진행 표를 참고로(읽기만) — 접힘·확인 수업 내용 칸·학생마다 [진도반 범위·진행]',
     /진도반 진행 상황/.test(r.sum) && /화정A\(비상 문학\) 2명/.test(r.sum) && /완료 0\/3/.test(r.sum) && /사미인곡/.test(r.body) && /학습지 1/.test(r.body) && r.tab === 1 && !r.unit && !r.open && /확인 수업 내용/.test(r.lab) && r.pbtn === 2, JSON.stringify(r));
  ok('확인 수업 조회 = 반ID + 진도반 ID·공유 키', (st.nsGets || []).some(u => /"n002"/.test(u) && /"n001"/.test(u) && /공유:고2\|화정/.test(u)), JSON.stringify(st.nsGets));
  await page.click('.cr-card[data-i="0"] [data-pshow]');
  await page.waitForSelector('.cr-card[data-i="0"] .cr-pbox');
  r = await page.evaluate(() => ({ box: document.querySelector('.cr-card[data-i="0"] .cr-pbox').textContent, others: document.querySelectorAll('.cr-pbox').length, btn: document.querySelector('.cr-card[data-i="0"] [data-pshow]').textContent }));
  if (SHOT){ await page.evaluate(() => { document.getElementById('cr-scope').open = true; }); await shot(page, '3-확인수업-진도반진행상황(상단)', '#cr-scope'); await shot(page, '3b-확인수업-학생카드-진도반범위진행', '.cr-card[data-i="0"]'); }
  ok('[진도반 범위·진행] → 그 학생 카드에 진도반 이름·교과서·진행 표', /고2 화정A/.test(r.box) && /주혜T/.test(r.box) && /비상 문학/.test(r.box) && /속미인곡/.test(r.box) && r.others === 1 && /접기/.test(r.btn), JSON.stringify(r));
  r = await page.evaluate(() => ({ sum: document.querySelector('#cr-scope summary').textContent, ref: [...document.querySelectorAll('.cr-ref b .sc-st')].map(x => x.className + ':' + x.textContent), box: [...document.querySelectorAll('.cr-card[data-i="0"] .cr-pbox b .sc-st')].map(x => x.className + ':' + x.textContent) }));
  ok('확인 수업 — 진도반 요약·진도반 머리·학생 카드 [진도반 범위·진행]에 입력 상태(일부 기록 — done 없는 범위)', /화정A\(비상 문학\) 2명 · 일부 기록 · 완료 0\/3/.test(r.sum) && r.ref.join() === 'sc-st part:일부 기록' && r.box.join() === 'sc-st part:일부 기록', JSON.stringify(r));
  await page.click('.cr-card[data-i="0"] [data-hist]');
  await page.waitForFunction(() => { const t = (document.querySelector('.cr-card[data-i="0"] .cr-hbox') || {}).textContent || ''; return !!t && !/불러오는 중/.test(t); }, null, { timeout: 8000 });   // 머리글에도 '코멘트'가 있어 조회가 끝났는지로 본다
  r = await page.evaluate(() => ({ box: document.querySelector('.cr-card[data-i="0"] .cr-hbox').textContent, items: document.querySelectorAll('.cr-card[data-i="0"] .cr-hitem').length, nm: document.querySelector('.cr-card[data-i="0"] .cr-top b').textContent }));
  if (SHOT){ await page.evaluate(() => { document.getElementById('cr-scope').open = false; CR.pshow[0] = false; crRender(); }); await page.waitForSelector('.cr-card[data-i="0"] .cr-hbox'); await shot(page, '4-확인수업-학생카드-지난메모', '.cr-card[data-i="0"]'); }
  ok('[지난 메모] → 최근 8주 그 학생의 코멘트·태도·베낌 의심(비공개)·과제 검사(%·미제출·대책·비공개 메모) 날짜순', r.nm === '김하늘' && r.items === 2 && /서술형 꼼꼼/.test(r.box) && /73%/.test(r.box) && /미제출 학습지 1/.test(r.box) && /집중 부족/.test(r.box) && /10\/20 재검사/.test(r.box) && !/표현 방식 이해 굿/.test(r.box), JSON.stringify(r));
  ok('지난 메모 조회 = 이 반 + 그 학생이 든 반 · 오늘 전 8주 · 과제 검사는 접근코드로', (st.histGets || []).some(u => /"n002"/.test(u) && /"n001"/.test(u) && /ymd=lt\./.test(u) && /ymd=gte\./.test(u)) && (st.hwHistGets || []).some(u => /token=eq\.k-kim/.test(u)), JSON.stringify([st.histGets, st.hwHistGets]));
  await page.click('.cr-card[data-i="1"] [data-hist]');
  await page.waitForFunction(() => /표현 방식 이해 굿/.test((document.querySelector('.cr-card[data-i="1"] .cr-hbox') || {}).textContent || ''), null, { timeout: 8000 });
  r = await page.evaluate(() => document.querySelector('.cr-card[data-i="1"] .cr-hbox').textContent);
  ok('다른 학생의 지난 메모는 그 학생 것만(코멘트·태도·베낌 의심 표시)', /박보검/.test(r) && /표현 방식 이해 굿/.test(r) && /좋음/.test(r) && /베낌 의심/.test(r) && !/서술형 꼼꼼/.test(r), r);
  await page.fill('#cr-task', '서술형 오답 다시 쓰기');
  await page.click('#cr-save');
  await page.waitForFunction(() => /저장했어요/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
  ok('확인 수업 저장은 내신 주차 기록을 안 쓴다(units 빈 목록)', st.writes.filter(w => /naeshin_records/.test(w.u)).length === nsW0 && JSON.stringify(st.writes.filter(w => /class_notes/.test(w.u)).pop().body[0].units) === '[]');
  ok('확인 수업에도 다음 수업까지 숙제 칸', !!(await page.$('#cr-task')) && /다음 수업까지 과제/.test(await page.$eval('label[for=cr-task]', e => e.textContent)));
  await page.fill('#cr-task', '서술형 오답 다시 쓰기');
  await page.click('#cr-gen');
  await page.waitForFunction(() => /마쳤습니다/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
  ok('확인 수업 숙제도 저장', st.writes.some(w => /class_notes/.test(w.u) && w.body && w.body[0] && w.body[0].homework === '서술형 오답 다시 쓰기'));
  ok('확인 수업은 진도 없이도 생성', st.gas.some(g => g.action === 'editReqAdd' && /n002/.test(g.text) && /확인 수업/.test(g.text)));
  await ctx.close();

  // ②-8 '이 주만' 옮긴 내신 진도 수업(w…) — 진도 단원·주차 기록은 원래 반ID로 읽고 쓴다
  //      (2026-11-20 원장님 "무원고2 진도가 기록되지 않았네요" — 11/21 복사본 창이 원래 반 진도를 못 읽었다)
  {
    const WID = 'w' + TODAYSTR.slice(2).replace(/-/g, '') + 'a';
    ({ ctx, page, st } = await ctxOf({ book: '내신',
      rows: [Object.assign(row(WID, '고2 무원B(창비 화언)', '슈', ''), { start_time: '7:30', end_time: '9:45' }), Object.assign(row('n078', '고2 무원B(창비 화언)', '슈', '박보검'), { day: '월' })],
      log: [{ id: 9, at: TODAYSTR + 'T00:00:00+09:00', book: '내신', kind: '주간반이동', student: '', from_class_id: 'n078', to_class_id: WID, from_class: '고2 무원B(창비 화언)', to_class: '', apply_date: TODAYSTR, reason: '진도 보충' }],
      att: [], hw: [] }));
    st.ns.push({ period: UPCOMING, class_key: '공유:고2|무원', kind: '범위', week: '', student: '', text1: JSON.stringify({ book: '창비 화법과 언어', inRange: '단원 가\n단원 나', extra: '', outRange: '' }), text2: '' },
      { period: UPCOMING, class_key: 'n078', kind: '클리어', week: '', student: '', text1: JSON.stringify({ '단원 가': { s: PREVWED7, d: PREVWED7 } }), text2: '' });
    await page.waitForFunction(() => typeof openClassNote === 'function' && typeof classes !== 'undefined' && classes.length, null, { timeout: 15000 });
    await page.evaluate(id => openClassNote(classes.find(c => c.id === id)), WID);
    await page.waitForSelector('#crpanel:not([hidden]) .cr-ptab', { timeout: 8000 });
    r = await page.evaluate(() => ({ own: CR.ns.own, rows: [...document.querySelectorAll('.cr-ptab tbody tr:not(:has(.sec))')].map(t => t.children[0].textContent + '=' + t.querySelector('.pst').textContent) }));
    ok('②-8 복사본 창 = 원래 반(n078)의 진도 단원을 읽는다', r.own === 'n078' && /단원 가=완료/.test(r.rows.join('|')), JSON.stringify(r));
    await page.click('[data-unadd="단원 나"]');
    await page.waitForFunction(() => document.querySelectorAll('.cr-unit').length === 1, null, { timeout: 5000 });
    const cw = st.writes.filter(w => /naeshin_records/.test(w.u)).pop();
    ok('②-8 단원 고르기 → 원래 반ID(n078) 클리어 기록', cw && cw.body[0].class_key === 'n078' && JSON.parse(cw.body[0].text1)['단원 가'] && JSON.parse(cw.body[0].text1)['단원 나'], JSON.stringify(cw && cw.body));
    await ctx.close();
  }

  // ③-2 확인 수업 — 학생 카드를 진도반별로 묶고(머리 = 진도반·진행 요약, 누르면 진도표), 카드마다 진도반 한 줄 요약,
  //      진도표에 주차별 누적 진도, 학교가 다른 같은 이름은 잇지 않는다(2026-11-05 원장님 ①+② · "주차별 누적 진도가 보여야")
  {
    ({ ctx, page, st } = await ctxOf({ book: '내신',
      rows: [row('n001', '고2 화정A(비상 문학)', '주혜', '박보검 김하늘'), row('n003', '고2 능곡B(천재 문학)', '지원', '최다은 박보검'),
             Object.assign(row('n002', '고2 확인', '연주', '(화정)박보검 (화정)김하늘 (능곡)최다은 (행신)이도윤'), { start_time: '7:30', end_time: '9:00' })],
      att: [], hw: [] }));
    st.ns.push({ period: UPCOMING, class_key: '공유:고2|화정', kind: '범위', week: '', student: '', text1: JSON.stringify({ book: '비상 문학', inRange: '사미인곡\n속미인곡\n관동별곡', extra: '', outRange: '' }), text2: '' },
      { period: UPCOMING, class_key: 'n001', kind: '클리어', week: '', student: '', text1: JSON.stringify({ '사미인곡': { s: PREVWED7, d: PREVWED7 }, '속미인곡': { s: PREVWED7, d: PREVWED } }), text2: '' },
      { period: UPCOMING, class_key: 'n001', kind: '주차', week: PREVWED7, student: '', text1: '사미인곡 표현 정리', text2: '학습지 1' },
      { period: UPCOMING, class_key: 'n001', kind: '주차', week: PREVWED, student: '', text1: '속미인곡 마무리', text2: '' },
      { period: UPCOMING, class_key: '공유:고2|능곡', kind: '범위', week: '', student: '', text1: JSON.stringify({ book: '천재 문학', inRange: '청산별곡', extra: '', outRange: '' }), text2: '' });
    await openCard(page, '고2 확인');
    r = await page.evaluate(() => [...document.querySelectorAll('.cr-pg')].map(g => ({ head: g.querySelector('.cr-pgh').textContent,
      names: [...g.querySelectorAll('.cr-card .cr-top b')].map(x => x.textContent), none: g.classList.contains('none') })));
    ok('진도반별 묶음 — 화정A(2명) · 능곡B(1명) · 진도반 확인 필요(이도윤) 순', r.length === 3 && /고2 화정A/.test(r[0].head) && /주혜T/.test(r[0].head) && /2명/.test(r[0].head) && r[0].names.slice().sort().join() === '김하늘,박보검' &&
       /능곡B/.test(r[1].head) && r[1].names.join() === '최다은' && r[2].none && /진도반 확인 필요/.test(r[2].head) && r[2].names.join() === '이도윤', JSON.stringify(r));
    ok('묶음 머리 진행 요약 — 완료 1 / 3 · 이번 주 1', /완료 1 \/ 3 · 이번 주 1/.test(r[0].head), r[0].head);
    r = await page.evaluate(() => [...document.querySelectorAll('.cr-card')].map(c => ({ nm: c.querySelector('.cr-top b').textContent, line: (c.querySelector('.cr-pline') || {}).textContent || '', none: !!c.querySelector('.cr-pline.none') })));
    const pk = r.find(x => x.nm === '박보검'), ld = r.find(x => x.nm === '이도윤');
    ok('카드 한 줄 요약 — 진도반 이름·완료·이번 주 · 진도반 없는 학생은 분홍 안내', /고2 화정A.*완료 1 \/ 3 · 이번 주 1/.test(pk.line) && /진도표 보기/.test(pk.line) && ld.none && /찾지 못했어요/.test(ld.line), JSON.stringify(r));
    ok('학교가 다른 같은 이름(능곡B 명단의 박보검)은 화정 박보검에 잇지 않는다', !/능곡/.test(pk.line), pk.line);
    await page.click('.cr-pg .cr-pgh[data-gopen="n001"]');
    await page.waitForSelector('.cr-pgbody .cr-wtab');
    r = await page.evaluate(() => [...document.querySelectorAll('.cr-pgbody .cr-wtab tbody tr')].map(t => [...t.children].map(td => td.textContent)));
    ok('진도표 펼침 — 주차별 누적 진도(지난주: 사미인곡·속미인곡 2/3 · 메모 / 이번 주: 속미인곡 이어서 2/3)', r.length === 2 &&
       /사미인곡/.test(r[0][1]) && /속미인곡/.test(r[0][1]) && /사미인곡 표현 정리/.test(r[0][1]) && /과제: 학습지 1/.test(r[0][1]) && /^2 \/ 3/.test(r[0][2]) &&
       /이번 주/.test(r[1][0]) && /속미인곡/.test(r[1][1]) && !/사미인곡/.test(r[1][1]) && /속미인곡 마무리/.test(r[1][1]) && /^2 \/ 3/.test(r[1][2]), JSON.stringify(r));
    await page.click('.cr-card .cr-pline[data-pshow]');
    await page.waitForSelector('.cr-card .cr-pbox .cr-wtab');
    r = await page.evaluate(() => ({ box: document.querySelector('.cr-card .cr-pbox').textContent, line: document.querySelector('.cr-card .cr-pline').textContent }));
    ok('카드 한 줄을 누르면 그 학생 진도표(주차별 누적 포함) · 줄 글씨 "진도표 접기"', /주차별 누적 진도/.test(r.box) && /관동별곡/.test(r.box) && /접기/.test(r.line), JSON.stringify(r));
    if (SHOT){ await shot(page, '3c-확인수업-진도반별묶음', '.cr-stu'); }
    await ctx.close();
  }

  // ②-2 내신(중학교) — 확인 수업이 학생마다 지난 진도 수업 과제를 검사한다(2026-09-29 · 고1·고2는 2026-10-15부터 따로 — ②-2b)
  {
    const D3 = (() => { const d = new Date(PREVWED + 'T00:00:00'); d.setDate(d.getDate() - 1); return ymd(d); })();   // 지난주(내신은 지난주까지 낸 과제만 검사)
    ({ ctx, page, st } = await ctxOf({ book: '내신',
      rows: [row('n001', '중2 화정A(비상)', '주혜', '박보검'), Object.assign(row('n002', '중2 확인', '연주', '(화정)박보검 (화정)김하늘'), { start_time: '7:30', end_time: '9:00' })],
      att: [], hw: [], prev: [{ class_id: 'n001', ymd: D3, homework: '교과서 1~6번\n서술형 정리' }] }));
    await openCard(page, '중2 확인');
    r = await page.evaluate(() => [...document.querySelectorAll('.cr-card')].map(c => ({ nm: c.querySelector('.cr-top b').textContent,
      tasks: [...c.querySelectorAll('.cr-tname')].map(x => x.textContent), rows: c.querySelectorAll('.cr-item').length,
      src: (c.querySelector('.cr-src') || {}).textContent || '', txt: c.textContent })));
    const pk = r.find(x => x.nm === '박보검') || {}, kh = r.find(x => x.nm === '김하늘') || {};
    ok('내신 확인: 박보검은 진도 수업 과제 2개 × 수행 평가 1줄(2026-11-08)', pk.tasks.join('|') === '교과서 1~6번|서술형 정리' && pk.rows === 2 && /진도/.test(pk.src), JSON.stringify(pk));
    ok('내신 확인: 진도 반이 없는 김하늘은 검사할 과제 없음 안내', kh.rows === 0 && /지난 수업에 적힌 과제가 없습니다/.test(kh.txt), JSON.stringify(kh));
    ok('내신 과제 조회 = 학생들의 내신 반 전체', (st.srcGets || []).some(u => /"n001"/.test(u) && /"n002"/.test(u)), JSON.stringify(st.srcGets));
    await ctx.close();
  }

  // ②-2b 고1·고2는 진도·확인이 다른 과목 — 진도 수업은 지난 진도 과제만, 확인 과제는 잇지 않는다(2026-10-15 원장님)
  {
    // 내신은 지난주까지 낸 과제만 검사한다(2026-10-16) — 두 날짜 모두 이번 주 수요일 전
    const D1 = (() => { const d = new Date(PREVWED + 'T00:00:00'); d.setDate(d.getDate() - 1); return ymd(d); })();
    const D6 = (() => { const d = new Date(PREVWED + 'T00:00:00'); d.setDate(d.getDate() - 6); return ymd(d); })();
    ({ ctx, page, st } = await ctxOf({ book: '내신',
      rows: [row('n001', '고1 화정B(천재수 공통국어2)', '현지', '박보검'), Object.assign(row('n002', '고1 확인', '연주', '(화정)박보검'), { start_time: '7:30', end_time: '9:00' })],
      att: [], hw: [], prev: [{ class_id: 'n002', ymd: D1, homework: '100인의 지혜 문학\n과제집 w14' }, { class_id: 'n001', ymd: D6, homework: '독서 지문 3개' }] }));
    await page.evaluate(t => { CR_NS_SPLIT_FROM = t; CR_NS_SPLIT_TO = t; CR_NS_HW_SPLIT_TO = t; }, TODAYSTR);   // 오늘이 '따로 잇는 기간'
    await openCard(page, '고1 화정B(천재수 공통국어2)');
    await page.waitForFunction(() => document.querySelector('.cr-tname') || /지난 수업에 적힌 과제가 없습니다/.test(document.getElementById('crpanel').textContent), null, { timeout: 8000 }).catch(() => {});
    r = await page.evaluate(() => [...document.querySelectorAll('.cr-card')].map(c => ({ nm: c.querySelector('.cr-top b').textContent,
      tasks: [...c.querySelectorAll('.cr-tname')].map(x => x.textContent) })));
    const sy = r.find(x => x.nm === '박보검') || {};
    const r2 = await page.evaluate(() => ({ scope: !!document.getElementById('cr-scope'), lab: document.querySelector('label[for=cr-prog]').textContent, ns: !!(typeof CR !== 'undefined' && CR.ns), nsGets: (window.__nsGets || 0) }));
    ok('예외 기간(정규 수업 중) 고1 진도 수업: 시험범위·진행 상황 칸 없이 오늘 진도·과제 칸만(11/4(수)부터 적용 — 2026-10-26 원장님)', !r2.scope && /오늘 진도/.test(r2.lab) && !r2.ns && !(st.nsGets || []).length, JSON.stringify([r2, st.nsGets]));
    ok('고1 진도 수업 조회 = 진도 반만(확인 반 n002 제외)', (st.srcGets || []).some(u => /"n001"/.test(u)) && !(st.srcGets || []).some(u => /"n002"/.test(u)), JSON.stringify(st.srcGets));
    ok('고1 진도 수업: 확인(문학) 과제가 아니라 지난 진도(독서) 과제', sy.tasks && sy.tasks.join('|') === '독서 지문 3개', JSON.stringify(r));
    // 진도 수업에서 [미제출]을 눌러 0% 기록이 생겨도 리포트·미리보기는 안내 문장(2026-10-28 원장님 "진도 수업에 과제 검사 안내가 나가기로 했는데 미리보기에서 안 보여요")
    {
      const iP = await page.evaluate(() => CR.names.findIndex(x => x.p === '박보검'));
      const nt = await page.evaluate(() => ({ top: /내신 진도 수업은 과제 검사를 하지 않습니다/.test((document.getElementById('cr-ns-hwnote') || {}).textContent || ''),
        cards: [...document.querySelectorAll('.cr-card')].filter(c => /과제 검사를 하지 않습니다/.test(c.textContent)).length }));
      ok('진도 수업 과제 검사 안내는 학생 목록 위 한 번만 — 학생 카드마다 되풀이하지 않음(2026-11-07 원장님)', nt.top && nt.cards === 0, JSON.stringify(nt));
      await page.click(`[data-tmiss="${iP}|0"]`);
      await page.waitForTimeout(900);
      await page.evaluate(i => crPvOpen(i), iP);
      const t = await page.$eval('#crpv-box .rc', e => e.textContent);   // 카드만(아래 안내문에 '미제출 대책'이라는 말이 있다)
      ok('진도 수업 미리보기 — 미제출로 찍어도 "내신대비 기간에는 확인 수업에서 과제 검사를 진행합니다…" · 0%·미제출·정해 둔 미제출 코멘트 없음',
         /확인 수업에서/.test(t) && /내신대비 기간에는 확인 수업에서 과제 검사를 진행합니다\. 이번 정규 수업에서는 과제 기록이 없습니다\./.test(t) && !/0%/.test(t) && !/미제출/.test(t) && !/하지 않았습니다!!!!/.test(t), t);
      await page.evaluate(() => crPvClose());
    }
    await ctx.close();
    ({ ctx, page, st } = await ctxOf({ book: '내신',
      rows: [row('n001', '고1 화정B(천재수 공통국어2)', '현지', '박보검'), Object.assign(row('n002', '고1 확인', '연주', '(화정)박보검'), { start_time: '7:30', end_time: '9:00' })],
      att: [], hw: [], prev: [{ class_id: 'n001', ymd: D1, homework: '독서 지문 3개' }, { class_id: 'n002', ymd: D6, homework: '과제집 w14' }] }));
    await page.evaluate(t => { CR_NS_SPLIT_FROM = t; CR_NS_SPLIT_TO = t; CR_NS_HW_SPLIT_TO = t; }, TODAYSTR);   // 오늘이 '따로 잇는 기간'
    await openCard(page, '고1 확인');
    await page.waitForFunction(() => document.querySelector('.cr-tname') || /지난 수업에 적힌 과제가 없습니다/.test(document.getElementById('crpanel').textContent), null, { timeout: 8000 }).catch(() => {});
    r = await page.evaluate(() => [...document.querySelectorAll('.cr-card')].map(c => ({ nm: c.querySelector('.cr-top b').textContent,
      tasks: [...c.querySelectorAll('.cr-tname')].map(x => x.textContent) })));
    const sy2 = r.find(x => x.nm === '박보검') || {};
    ok('예외 기간 고1 확인 수업: 진도반 범위·진행 단추 없음', !(await page.$('[data-pshow]')) && !(await page.$('#cr-scope')));
    ok('고1 확인 수업: 진도(독서) 과제가 아니라 지난 확인(문학) 과제', sy2.tasks && sy2.tasks.join('|') === '과제집 w14', JSON.stringify(r));
    await ctx.close();
    // 예외 기간에는 정규처럼 주차 단위 — 이번 주(수요일부터)에 받은 과제는 다음 주 몫(2026-10-16 원장님 · 현지T)
    ({ ctx, page, st } = await ctxOf({ book: '내신',
      rows: [row('n001', '고1 화정B(천재수 공통국어2)', '현지', '박보검'), Object.assign(row('n002', '고1 확인', '연주', '(화정)박보검'), { start_time: '7:30', end_time: '9:00' })],
      att: [], hw: [], prev: [{ class_id: 'n001', ymd: PREVWED, homework: '이번 주 과제' }, { class_id: 'n001', ymd: D6, homework: '독서 지문 3개' }] }));
    await page.evaluate(t => { CR_NS_SPLIT_FROM = t; CR_NS_SPLIT_TO = t; CR_NS_HW_SPLIT_TO = t; }, TODAYSTR);
    await openCard(page, '고1 화정B(천재수 공통국어2)');
    await page.waitForFunction(() => document.querySelector('.cr-tname'), null, { timeout: 8000 }).catch(() => {});
    r = await page.evaluate(() => [...document.querySelectorAll('.cr-tname')].map(x => x.textContent));
    ok('예외 기간 진도 수업: 이번 주 과제는 빼고 지난주 진도 과제만', r.join('|') === '독서 지문 3개', JSON.stringify(r));
    await ctx.close();
    // 기간 밖(10/26부터)은 진도·확인·지난 주차가 모두 이어진다 — 지난주 수요일부터 받은 과제를 모두 합쳐 검사(2026-10-16 원장님)
    const D10 = (() => { const d = new Date(PREVWED + 'T00:00:00'); d.setDate(d.getDate() - 10); return ymd(d); })();
    ({ ctx, page, st } = await ctxOf({ book: '내신',
      rows: [row('n001', '고1 화정B(천재수 공통국어2)', '현지', '박보검'), Object.assign(row('n002', '고1 확인', '연주', '(화정)박보검'), { start_time: '7:30', end_time: '9:00' })],
      att: [], hw: [], prev: [{ class_id: 'n002', ymd: D1, homework: '과제집 w14' }, { class_id: 'n001', ymd: D6, homework: '독서 지문 3개' }, { class_id: 'n002', ymd: D10, homework: '옛 과제' }] }));
    await page.evaluate(() => { CR_NS_SPLIT_FROM = '2000-01-01'; CR_NS_SPLIT_TO = '2000-01-02'; CR_NS_HW_SPLIT_TO = '2000-01-02'; });
    await openCard(page, '고1 화정B(천재수 공통국어2)');
    await page.waitForFunction(() => document.querySelector('.cr-tname'), null, { timeout: 8000 }).catch(() => {});
    r = await page.evaluate(() => [...document.querySelectorAll('.cr-tname')].map(x => x.textContent));
    ok('기간 밖 고1 진도 수업: 내신 기간 시작부터 진도·확인 과제를 모두(2026-11-08 원장님 — 앞 주 과제도 누적)', r.join('|') === '옛 과제|독서 지문 3개|과제집 w14', JSON.stringify(r));
    await ctx.close();
    // ②-2c 10/28~11/3 주: 과제 검사는 보통 내신처럼 진도·확인을 모두 잇되(2026-10-28 원장님 "지난주의 모든 수업의 남은 과제를 확인 수업에서 검사"),
    // 시험범위·진행 상황 칸은 아직 없다(11/4부터) — 두 기간이 따로다(crNsHwSplitAt ≠ crNsSplitAt)
    ({ ctx, page, st } = await ctxOf({ book: '내신',
      rows: [row('n001', '고1 화정B(천재수 공통국어2)', '현지', '박보검'), Object.assign(row('n002', '고1 확인', '연주', '(화정)박보검'), { start_time: '7:30', end_time: '9:00' })],
      att: [], hw: [], prev: [{ class_id: 'n001', ymd: PREVWED, homework: '이번 주 진도 과제' }, { class_id: 'n002', ymd: D1, homework: '100인의 지혜 11·12\n과제집 w15' }, { class_id: 'n001', ymd: D6, homework: '독서 지문 3개\n과제집 w15' }, { class_id: 'n002', ymd: D10, homework: '옛 과제' }] }));
    await page.evaluate(t => { CR_NS_SPLIT_FROM = '2000-01-01'; CR_NS_SPLIT_TO = t; CR_NS_HW_SPLIT_TO = '2000-01-02'; }, TODAYSTR);   // 범위·진행 칸은 아직 끔, 과제 잇기는 보통 내신
    await openCard(page, '고1 확인');
    await page.waitForFunction(() => document.querySelector('.cr-tname'), null, { timeout: 8000 }).catch(() => {});
    r = await page.evaluate(() => ({ tasks: [...document.querySelectorAll('.cr-tname')].map(x => x.textContent), src: (document.querySelector('.cr-src') || {}).textContent || '',
      scope: !!document.getElementById('cr-scope'), pshow: !!document.querySelector('[data-pshow]'), ns: !!(typeof CR !== 'undefined' && CR.ns) }));
    ok('10/28 주 고1 확인 수업: 지난주 진도·확인 과제를 모두(앞 주 과제·이번 주 진도 과제는 빼고 — 2026-10-29 "다음 주 확인 수업 과제는 이번 주 목록에서 빼주세요") — 진도·확인에서 이름이 같은 과제는 둘 다(독서·문학 접두, 2026-10-28 "4권 중 3권만" · "가 독서, 나 문학")',
       r.tasks.map(t => t.replace(/ *(완료|지난 검사 이어받음)$/, '')).join('|') === '옛 과제|독서 지문 3개|독서 · 과제집 w15|100인의 지혜 11·12|문학 · 과제집 w15', JSON.stringify(r));
    ok('10/28 주 고1 확인 수업: 출처에 진도·확인 수업이 함께', /진도/.test(r.src) && /확인/.test(r.src), r.src);
    ok('10/28 주 고1 확인 수업: 시험범위·진행 상황 칸은 아직 없음(11/4부터)', !r.scope && !r.pshow && !r.ns, JSON.stringify(r));
    ok('10/28 주 고1 과제 조회 = 진도·확인 반 모두', (st.srcGets || []).some(u => /"n001"/.test(u) && /"n002"/.test(u)), JSON.stringify(st.srcGets));
    await ctx.close();
    // ⑫ 기말 과제 끊기(2026-12-12 원장님 "더이상 기말고사 과제가 이어지면 안됩니다") — 그 날 이후 수업은 그 전에 받은 과제·지난 점수를 잇지 않는다
    ({ ctx, page, st } = await ctxOf({ book: '내신', reset: TODAYSTR,
      rows: [row('n001', '고1 화정B(천재수 공통국어2)', '현지', '박보검'), Object.assign(row('n002', '고1 확인', '연주', '(화정)박보검'), { start_time: '7:30', end_time: '9:00' })],
      att: [{ class_id: 'n002', student: '(화정)박보검', status: '출석' }], hw: [],
      prev: [{ class_id: 'n002', ymd: D1, homework: '과제집 w15' }, { class_id: 'n002', ymd: D10, homework: '옛 과제' }],
      hwPrev: [{ week: PREVWED7, token: 'k-park', class_id: 'n002', missing_items: [], scores: { '과제집 w15 (학습량)': 3 } }] }));
    await page.evaluate(() => { CR_NS_SPLIT_FROM = '2000-01-01'; CR_NS_SPLIT_TO = '2000-01-02'; CR_NS_HW_SPLIT_TO = '2000-01-02'; });
    await openCard(page, '고1 확인');
    await page.waitForTimeout(1500);
    r = await page.evaluate(() => ({ tn: [...document.querySelectorAll('.cr-tname')].map(x=>x.textContent), tasks: document.querySelectorAll('.cr-tname').length, ns: (CR.src && CR.src.by && Object.keys(CR.src.by).map(k => CR.src.by[k] && CR.src.by[k].tasks.length).join()) || '' }));
    ok('기말 과제 끊기: 끊은 날 이후 수업에는 지난 과제가 없음', r.tasks === 0, JSON.stringify(r));
    ok('기말 과제 끊기: 과제 조회도 끊은 날부터', (st.srcGets || []).every(u => u.indexOf('ymd=gte.' + TODAYSTR) >= 0), JSON.stringify(st.srcGets));
    await ctx.close();
    // ②-2d 내신 기간 누적(2026-11-08 원장님 "한주한주의 수행이 아니라 얼마나 완성해가는지가 중요") — 지난 검사 점수를 이어받고 [저장] 때 이 수업 기록으로 저장
    ({ ctx, page, st } = await ctxOf({ book: '내신',
      rows: [row('n001', '고1 화정B(천재수 공통국어2)', '현지', '박보검'), Object.assign(row('n002', '고1 확인', '연주', '(화정)박보검'), { start_time: '7:30', end_time: '9:00' })],
      att: [{ class_id: 'n002', student: '(화정)박보검', status: '출석' }], hw: [],
      prev: [{ class_id: 'n002', ymd: D1, homework: '과제집 w15' }, { class_id: 'n002', ymd: D10, homework: '옛 과제' }],
      hwPrev: [{ week: PREVWED7, token: 'k-park', class_id: 'n002', missing_items: [],
                 scores: { '옛 과제 (학습량)': 5, '옛 과제 (채점)': 2, '옛 과제 (학습 분석)': 2, '옛 과제 (오답 분석)': 2, '과제집 w15 (학습량)': 3 } }] }));
    await page.evaluate(() => { CR_NS_SPLIT_FROM = '2000-01-01'; CR_NS_SPLIT_TO = '2000-01-02'; CR_NS_HW_SPLIT_TO = '2000-01-02'; });
    await openCard(page, '고1 확인');
    await page.waitForFunction(() => document.querySelector('[data-tfshow]'), null, { timeout: 8000 }).catch(() => {});
    r = await page.evaluate(() => ({ tasks: [...document.querySelectorAll('.cr-tname')].map(x => x.textContent), btn: (document.querySelector('[data-tfshow]') || {}).textContent }));
    ok('누적: 지난 검사에서 끝낸 과제는 숨김 + [완료한 과제 1개 보기]', r.tasks.length === 1 && /^과제집 w15/.test(r.tasks[0]) && r.btn === '완료한 과제 1개 보기', JSON.stringify(r));
    await page.click('[data-tfshow]');
    r = await page.evaluate(() => ({ tasks: [...document.querySelectorAll('.cr-tname')].map(x => x.textContent), pct: (document.querySelector('.cr-pct') || {}).textContent || '',
      cum: (document.querySelector('.cr-pct.cum') || {}).textContent || '',
      on1: ([...document.querySelectorAll('.cr-task')][1] && ([...document.querySelectorAll('.cr-task')][1].querySelector('.cr-lvp.on') || {}).textContent) || '' }));
    ok('누적: 지난 검사에서 끝낸 과제는 완료, 일부만 한 과제는 진행 중으로 이어받음', r.tasks[0] === '옛 과제 완료' && r.tasks[1] === '과제집 w15 지난 검사 이어받음' && r.on1 === '진행 중', JSON.stringify(r));
    ok('누적: 수행률은 내신 기간 전체 과제 기준(매우 잘함 3 + 진행 중 1 / 6 = 67%)', r.pct === '67%' && /완료 1 \/ 2/.test(r.cum), JSON.stringify(r));
    ok('누적: 지난 점수 조회는 내신 기간 시작부터', (st.hwPrevGets || []).some(u => /token=in\.\("k-park"\)/.test(u) && /week=gte\./.test(u)), JSON.stringify(st.hwPrevGets));
    await page.click('#cr-save');
    await page.waitForTimeout(800);
    const hp = ((st.writes.filter(w => /hwcheck_records/.test(w.u) && w.m === 'POST').slice(-1)[0] || {}).body || [])[0];
    ok('누적: [저장]하면 이어받은 점수가 이 수업 기록으로 저장(옛 방식으로 끝낸 과제 = 수행 평가 매우 잘함)', !!hp && hp.class_id === 'n002' && hp.scores['옛 과제 (수행 평가)'] === 3 && hp.scores['과제집 w15 (수행 평가)'] === 1 && hp.pct === 67, JSON.stringify(hp));
    // 내신 기간 과제 검사 모양(2026-11-08 원장님) — 과제마다 [미제출] + 수행 평가 부족·잘함·매우 잘함, 아래 공개·비공개 메모
    r = await page.evaluate(() => { const c = document.querySelector('.cr-card'); return {
      lv: [...c.querySelectorAll('.cr-task')][1] ? [...[...c.querySelectorAll('.cr-task')][1].querySelectorAll('.cr-lvp')].map(x => x.textContent) : [],
      stars: c.querySelectorAll('[data-star]').length, miss: c.querySelectorAll('[data-tmiss]').length,
      pub: !!c.querySelector('#cr-pub-0'), priv: !!c.querySelector('#cr-priv-0') }; });
    ok('내신 검사: 과제마다 미제출 + 수행 평가 4단계, 별 없음, 공개·비공개 메모 칸', r.lv.join('|') === '부족|진행 중|잘함|매우 잘함' && r.stars === 0 && r.miss === 2 && r.pub && r.priv, JSON.stringify(r));
    await page.evaluate(() => { const b = [...document.querySelectorAll('.cr-task')][1].querySelector('.cr-lvp.p2'); b.click(); });
    await page.fill('#cr-pub-0', '오답 정리가 꼼꼼했어요');
    await page.fill('#cr-priv-0', '다음 주 재확인');
    await page.click('#cr-save');
    await page.waitForTimeout(1200);
    const hp2 = ((st.writes.filter(w => /hwcheck_records/.test(w.u) && w.m === 'POST').slice(-1)[0] || {}).body || [])[0];
    ok('내신 검사: 수행 평가·공개·비공개 메모 저장(잘함 = 2, 매우 잘함 3 + 잘함 2 / 6 = 83%)', !!hp2 && hp2.scores['과제집 w15 (수행 평가)'] === 2 && hp2.pct === 83 && hp2.pub === '오답 정리가 꼼꼼했어요' && hp2.priv === '다음 주 재확인', JSON.stringify(hp2));
    await ctx.close();
  }

  // ②-7 슈핏 문법 H WORK 과제 → 수업 기록 과제 검사 목록(2026-11-18 원장님) — 배정 학생·기간 안·제출 결과 표시·다른 학교 제출은 잇지 않음
  {
    const FUT = (() => { const d = new Date(T0); d.setDate(d.getDate() + 5); return ymd(d); })(), D16 = (() => { const d = new Date(T0); d.setDate(d.getDate() - 16); return ymd(d); })();
    const WK = 'Shuefit 문법: 음운 기본 (10)', SF = 'wkly shueguk 고2 1호 · DAY01 · 03 어휘 1주차', SF2 = 'wkly shueguk 고2 1호 · DAY02 · 03 문법', SF3 = 'wkly shueguk 고2 1호 · DAY03 · 01 진달래꽃';
    ({ ctx, page, st } = await ctxOf({ book: '정규',
      rows: [row('r001', '고2 가', '지원', '박보검 김하늘 최다은')], att: [], hw: [], prev: [],
      asg: [{ seq: 1, date: D7, type: '일부', target: '박보검, 김하늘', item: '이수경 / ' + SF, due: FUT },
            { seq: 2, date: D16, type: '일부', target: '최다은', item: '이수경 / ' + SF2, due: '' },
            { seq: 3, date: D7, type: '일부', target: '최다은|서정고|2026 고등 2학년', item: '이수경 / ' + SF3, due: '' },
            { seq: 4, date: D7, type: '일부', target: '최다은', item: '이수경 / 문장 1권 01', due: '' },
            { seq: 5, date: D16, type: '일부', target: '김하늘', item: '이수경 / ' + SF2, due: '' },
            { seq: 6, date: D7, type: '일부', target: '최다은', item: '이수경 / ' + WK, due: '' },
            { seq: 7, date: D16, type: '일부', target: '김하늘', item: '이수경 / ' + SF3, due: D7 },
            { seq: 8, date: ymd(T0), type: '일부', target: '박보검', item: '이수경 / wkly shueguk 고2 2호 · DAY01 · 01 다음 주 과제', due: FUT }],
      sfSubs: [{ id: 5, ts: '2026-11-01 10:00', teacher: '이수경', code: SF, school: '서정고', grade: '고2', name: '박보검', got: 2, total: 10, detail: {}, review: {} },
               { id: 7, ts: '2026-11-02 10:00', teacher: '이수경', code: SF, school: '화정고', grade: '고2', name: '박보검', got: 9, total: 10,
                 detail: { '1': { ok: true }, '3': { ok: false } }, review: { '3': { cleared_at: '2026-11-02 10:10' } } },
               // 마감일이 없는 배정은 기한이 남은 것으로 본다
               { id: 9, ts: ymd(T0) + ' 10:00', teacher: '이수경', code: SF2, school: '화정고', grade: '고2', name: '최다은', got: 30, total: 33, detail: {}, review: {}, review_at: ymd(T0) + ' 10:40' },
               { id: 11, ts: D16 + ' 10:00', teacher: '이수경', code: SF2, school: '화정고', grade: '고2', name: '김하늘', got: 30, total: 33, detail: {}, review: {} }] }));
    await openCard(page, '고2 가');
    await page.waitForFunction(() => document.querySelector('.cr-sf'), null, { timeout: 8000 }).catch(() => {});
    r = await page.evaluate(() => [...document.querySelectorAll('.cr-card')].map(c => ({ nm: c.querySelector('.cr-top b').textContent,
      tasks: [...c.querySelectorAll('.cr-tname')].map(x => x.textContent), src: (c.querySelector('.cr-src') || {}).textContent || '', items: c.querySelectorAll('.cr-item').length })));
    const cd = n => r.find(x => x.nm === n) || {};
    ok('슈핏: 배정 학생 검사 목록에 H WORK 과제 이름 그대로 + 제출 결과(점수·오답하기 클리어)', cd('박보검').tasks.length === 1 && cd('박보검').tasks[0].indexOf(SF + ' H WORK · 제출 · 9/10점 · 오답하기 클리어 1/1') === 0 && /H WORK 과제/.test(cd('박보검').src) && cd('박보검').items === 4, JSON.stringify(r));
    ok('슈핏: 아직 안 낸 학생은 미제출 표시', (cd('김하늘').tasks || []).indexOf(SF + ' H WORK · 미제출') >= 0 && cd('김하늘').tasks[0].indexOf(SF2) === 0, JSON.stringify(cd('김하늘')));
    ok('슈핏: 마감 지난 과제·마감 없는 오래된 배정도 보임 · 다른 학교 토큰·슈핏이 아닌 과제는 넣지 않음', cd('최다은').tasks.length === 1 && cd('최다은').tasks[0].indexOf(SF2 + ' H WORK · 제출 · 30/33점') === 0, JSON.stringify(cd('최다은')));
    ok('주간지: 마감일이 없는 배정은 보이고 마감 지난 배정은 빠짐 — 김하늘은 두 과제(2026-12-16 원장님 "제출 기한이 남아있는 hwork")', cd('김하늘').tasks.length === 2 && !(cd('김하늘').tasks || []).some(t => t.indexOf(SF3) === 0), JSON.stringify(cd('김하늘')));
    const nxt = await page.evaluate(() => [...document.querySelectorAll('.cr-sfnext li')].map(li => li.textContent));
    ok('주간지: 이번 주에 받은 과제는 검사 목록에서 빠지고 "다음 수업까지 H WORK 과제"에 보임(2026-12-16 원장님 "과제는 다음주에 검사")',
       !(cd('박보검').tasks || []).some(t => /다음 주 과제/.test(t)) && nxt.length === 1 && /고2 2호 · DAY01 · 01 다음 주 과제/.test(nxt[0]) && /받은 학생 1명/.test(nxt[0]), JSON.stringify([cd('박보검'), nxt]));
    ok('주간지: 배정 조회 = H WORK·wkly', (st.asgGets || []).some(u => /tool=eq\.H WORK/.test(u) && /item=ilike\.\*wkly\*/.test(u)), JSON.stringify(st.asgGets));
    ok('슈핏 과제는 수업 기록에 넣지 않음(2026-12-16 원장님 "주간지 과제만")', !(cd('최다은').tasks || []).some(t => t.indexOf(WK) === 0), JSON.stringify(cd('최다은')));
    // 제출했는데 아직 평가하지 않은 H WORK → 이름 옆 빨간 원 숫자(2026-11-19 원장님)
    const dots = () => page.evaluate(() => { const o = {}; document.querySelectorAll('.cr-card, .cr-row').forEach(c => { const b = c.querySelector('b'); o[b.textContent] = (c.querySelector('.cr-nb') || {}).textContent || ''; }); return o; });
    r = await dots();
    ok('슈핏: 제출했는데 평가 전이면 이름 옆 빨간 원 1', r['박보검'] === '1' && r['김하늘'] === '1' && r['최다은'] === '1', JSON.stringify(r));
    const iP = await page.evaluate(() => CR.names.map(x => x.p).indexOf('박보검'));
    await page.evaluate(() => { CR_STU_LIST = true; crRender(); });
    r = await dots();
    ok('슈핏: 학생 목록 줄에도 같은 빨간 원', r['박보검'] === '1' && r['김하늘'] === '1', JSON.stringify(r));
    await page.click(`.cr-row[data-sel="${iP}"]`);
    await page.click(`.cr-card [data-star^="${iP}|"]`);
    r = await dots();
    ok('슈핏: 별을 매기면 빨간 원이 사라진다', r['박보검'] === '', JSON.stringify(r));
    await ctx.close();
  }

  // ②-4 중3·고3은 내신 기간에도 정규 수업(2026-10-01 사용자) — 진도/확인 구분·시험범위 없음, 지난 과제는 정규 짝 반에서도 찾는다
  {
    const D7 = (() => { const d = new Date(T0); d.setDate(d.getDate() - 7); return ymd(d); })();
    const base = row('n015', '고3파이널A', '슈', '박보검 김하늘');
    ({ ctx, page, st } = await ctxOf({ book: '내신', rows: [base],
      twin: [{ class_id: 'r020', name: '고3파이널A', day: base.day, start_time: base.start_time, teacher: '슈' }],
      att: [], hw: [], prev: [{ class_id: 'r020', ymd: D7, homework: '2-4회차 모의고사' }] }));
    await openCard(page, '고3파이널A');
    r = await page.evaluate(() => ({ kind: document.getElementById('cr-kind').textContent, scope: !!document.getElementById('cr-scope'),
      tasks: [...document.querySelectorAll('.cr-card')][0] ? [...[...document.querySelectorAll('.cr-card')][0].querySelectorAll('.cr-tname')].map(x => x.textContent) : [] }));
    ok('고3 내신 주: "정규 수업"(진도 아님)·시험범위 칸 없음', r.kind === '정규 수업' && !r.scope, JSON.stringify(r));
    ok('고3 내신 주: 지난주 정규 짝 반(r020) 과제로 검사', r.tasks.join('|') === '2-4회차 모의고사', JSON.stringify(r));
    ok('짝 반 찾기 = 정규 같은 이름 반 · 과제 조회 = 두 시간표·두 반', (st.twinGets || []).some(u => /book=eq\.정규/.test(u)) &&
       (st.srcGets || []).some(u => /"n015"/.test(u) && /"r020"/.test(u) && /book=in\./.test(u)), JSON.stringify([st.twinGets, st.srcGets]));
    await ctx.close();
  }

  // ②-3 반 전체 검사 과제 추가(교재 데일리 과제 등) — 지난 과제가 없는 진도 수업(2026-09-29)
  {
    const D7 = (() => { const d = new Date(T0); d.setDate(d.getDate() - 7); return ymd(d); })();
    ({ ctx, page, st } = await ctxOf({ book: '내신',
      rows: [row('n001', '고2 화정A(비상 문학)', '주혜', '박보검 김하늘')],
      att: [], hw: [], prev: [{ class_id: 'n001', ymd: D7, homework: '', comments: { '__검사과제': '데일리 독해 1회\n어휘 10개' } }] }));
    await openCard(page, '화정A');
    r = await page.evaluate(() => ({ box: !!document.querySelector('.cr-xt'), last: (document.getElementById('cr-xt-last') || {}).textContent || '',
      rows: document.querySelectorAll('.cr-item').length, note: [...document.querySelectorAll('.cr-card .cr-note')].length }));
    ok('반 전체 과제 칸·지난번 과제 버튼·처음엔 별 칸 없음(진도 수업 카드엔 안내 글도 없음)', r.box && /데일리 독해 1회/.test(r.last) && r.rows === 0 && r.note === 0, JSON.stringify(r));
    await page.fill('#cr-xt', '교재 p.12~15');
    await page.click('#cr-xt-add');
    await page.waitForFunction(() => /추가했습니다/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
    let nw2 = st.writes.filter(w => /class_notes/.test(w.u)).pop();
    r = await page.evaluate(() => ({ rows: document.querySelectorAll('.cr-item').length, head: (document.querySelector('.cr-src') || {}).textContent || '',
      chips: [...document.querySelectorAll('.cr-xt .cr-unit')].map(x => x.firstChild.textContent) }));
    ok('추가 → 학생마다 과제당 수행 평가 1줄(내신) · 반 전체 추가 과제 표시', r.rows === 2 && /반 전체에 추가한 과제/.test(r.head) && r.chips.join() === '교재 p.12~15', JSON.stringify(r));
    ok('추가한 과제는 class_notes.comments 예약 키에 저장', nw2 && nw2.body[0].comments['__검사과제'] === '교재 p.12~15', JSON.stringify(nw2 && nw2.body));
    await page.click('#cr-xt-last');
    await page.waitForFunction(() => document.querySelectorAll('.cr-xt .cr-unit').length === 3, null, { timeout: 8000 });
    nw2 = st.writes.filter(w => /class_notes/.test(w.u)).pop();
    ok('지난번 과제 다시 넣기 → 3개', nw2.body[0].comments['__검사과제'] === '교재 p.12~15\n데일리 독해 1회\n어휘 10개' && !(await page.$('#cr-xt-last')), JSON.stringify(nw2.body[0].comments));
    const iP = await page.evaluate(() => CR.names.map(x => x.p).indexOf('박보검'));
    await page.click(`[data-hlv="${iP}|0|3"]`);
    await page.waitForFunction(() => /저장됨/.test(document.querySelector('.cr-dot.ok') ? document.querySelector('.cr-dot.ok').textContent : ''), null, { timeout: 5000 });
    const hw2 = st.writes.filter(w => /hwcheck_records/.test(w.u)).pop();
    ok('추가 과제 수행 평가 저장 — 키·만점 9(과제 3개 × 3)', hw2 && hw2.body[0].scores['교재 p.12~15 (수행 평가)'] === 3 && hw2.body[0].max === 9 && hw2.body[0].class_id === 'n001', JSON.stringify(hw2 && hw2.body));
    await ctx.close();
  }


  // ②-5 배부된 과제 하나씩 빼기(2026-10-29 원장님 "수업 기록의 배부된 과제를 하나하나 삭제가능하게") — [빼기] → 학생 모두에게서 빠지고 '__검사제외'에 저장, 매긴 별은 % 다시 저장, [되살리기]
  {
    ({ ctx, page, st } = await ctxOf({ book: '정규',
      rows: [row('r001', '고2 가', '지원', '박보검 김하늘')],
      att: [{ class_id: 'r001', student: '박보검', status: '출석' }],
      prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지\n오답 노트' }],
      hw: [{ token: 'k-kim', scores: { '관동별곡 학습지 (학습량)': 5, '오답 노트 (학습량)': 3 }, pct: 36, pub: '', priv: '', missing: false, plan: '' }] }));
    await openCard(page, '고2 가');
    const iP = await page.evaluate(() => CR.names.map(x => x.p).indexOf('박보검'));
    const snap = () => page.evaluate(() => ({ rm: document.querySelectorAll('[data-trm]').length, tasks: [...document.querySelectorAll('.cr-card')].map(c => [...c.querySelectorAll('.cr-tname')].map(x => x.textContent).join('|')),
      head: (document.querySelector('.cr-src') || {}).textContent || '', chips: [...document.querySelectorAll('.cr-xt-rm .cr-unit')].map(x => x.firstChild.textContent),
      note: [...document.querySelectorAll('.cr-card .cr-note')].map(x => x.textContent).join(' ') }));
    r = await snap();
    ok('과제마다 [모두 빼기] 버튼(학생 2명 × 과제 2개) + [이 학생만 빼기]', r.rm === 4 && r.tasks.join() === '관동별곡 학습지|오답 노트,관동별곡 학습지|오답 노트' && r.chips.length === 0, JSON.stringify(r));
    await page.click(`[data-trm="${iP}|1"]`);
    await page.waitForFunction(() => /뺐습니다/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
    let nw5 = st.writes.filter(w => /class_notes/.test(w.u)).pop();
    r = await snap();
    ok('[빼기] → 학생 모두에게서 빠짐 · 머리에 (1개 뺌) · 뺀 과제 칩', r.tasks.join() === '관동별곡 학습지,관동별곡 학습지' && /1개 뺌/.test(r.head) && r.chips.join() === '오답 노트', JSON.stringify(r));
    await shot(page, '2-5-배부된과제-빼기', '#crpanel');
    ok("뺀 과제는 class_notes.comments['__검사제외']에 저장", nw5 && nw5.body[0].comments['__검사제외'] === '오답 노트' && !('__검사과제' in nw5.body[0].comments), JSON.stringify(nw5 && nw5.body[0].comments));
    await page.waitForTimeout(1500);
    const hw5 = st.writes.filter(w => /hwcheck_records/.test(w.u) && w.body && w.body[0].token === 'k-kim').pop();
    ok('이미 별을 매긴 학생은 %를 다시 저장 — 뺀 과제 점수 없음·만점 11·45%', hw5 && hw5.body[0].max === 11 && !('오답 노트 (학습량)' in hw5.body[0].scores) && hw5.body[0].scores['관동별곡 학습지 (학습량)'] === 5 && hw5.body[0].pct === 45, JSON.stringify(hw5 && hw5.body));
    await page.click('[data-xrs="오답 노트"]');
    await page.waitForFunction(() => /되살렸습니다/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
    nw5 = st.writes.filter(w => /class_notes/.test(w.u)).pop();
    r = await snap();
    ok('[되살리기] → 과제 2개로 · 예약 키 없음', r.tasks.join() === '관동별곡 학습지|오답 노트,관동별곡 학습지|오답 노트' && r.chips.length === 0 && !('__검사제외' in nw5.body[0].comments), JSON.stringify([r, nw5.body[0].comments]));
    await page.click(`[data-trm="${iP}|0"]`);
    await page.waitForFunction(() => /뺐습니다/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
    await page.click(`[data-trm="${iP}|0"]`);
    await page.waitForFunction(() => document.querySelectorAll('.cr-xt-rm .cr-unit').length === 2, null, { timeout: 8000 });
    r = await snap();
    ok('모두 빼면 안내 + 뺀 과제 칩 2개', r.rm === 0 && /모두 뺐습니다/.test(r.note) && r.chips.join() === '관동별곡 학습지,오답 노트', JSON.stringify(r));
    await page.fill('#cr-xt', '오답 노트');
    await page.click('#cr-xt-add');
    await page.waitForFunction(() => /추가했습니다/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
    nw5 = st.writes.filter(w => /class_notes/.test(w.u)).pop();
    r = await snap();
    ok('뺀 과제를 반 전체 추가로 다시 적으면 되살아난다', r.tasks.join() === '오답 노트,오답 노트' && nw5.body[0].comments['__검사제외'] === '관동별곡 학습지' && nw5.body[0].comments['__검사과제'] === '오답 노트', JSON.stringify([r, nw5.body[0].comments]));
    await ctx.close();
  }

  // ②-6 학생 한 명만 빼기(2026-10-29 원장님 "학생 한 명만 빼는 것도 가능하게") — [이 학생만 빼기] → 그 학생 카드에서만 빠지고 '__검사제외학생'에 저장, 그 학생만 % 다시 저장, [되살리기]
  {
    ({ ctx, page, st } = await ctxOf({ book: '정규',
      rows: [row('r001', '고2 가', '지원', '박보검 김하늘')],
      att: [{ class_id: 'r001', student: '박보검', status: '출석' }],
      prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지\n오답 노트' }],
      hw: [{ token: 'k-kim', scores: { '관동별곡 학습지 (학습량)': 5, '오답 노트 (학습량)': 3 }, pct: 36, pub: '', priv: '', missing: false, plan: '' },
           { token: 'k-park', scores: { '관동별곡 학습지 (학습량)': 4, '오답 노트 (학습량)': 4 }, pct: 36, pub: '', priv: '', missing: false, plan: '' }] }));
    await openCard(page, '고2 가');
    const iK = await page.evaluate(() => CR.names.map(x => x.p).indexOf('김하늘'));
    const snap6 = () => page.evaluate(() => ({ me: document.querySelectorAll('[data-trmme]').length, cards: [...document.querySelectorAll('.cr-card')].map(c => ({ nm: c.querySelector('.cr-top b').textContent,
      tasks: [...c.querySelectorAll('.cr-tname')].map(x => x.textContent).join('|'), head: (c.querySelector('.cr-src') || {}).textContent || '', chips: [...c.querySelectorAll('.cr-xrm-me .cr-unit')].map(x => x.firstChild.textContent), note: (c.querySelector('.cr-note') || {}).textContent || '' })),
      cls: document.querySelectorAll('.cr-xt-rm:not(.cr-xrm-me) .cr-unit').length }));
    r = await snap6();
    ok('과제마다 [이 학생만 빼기] 버튼', r.me === 4, JSON.stringify(r));
    const n0 = st.writes.filter(w => /hwcheck_records/.test(w.u)).length;
    await page.click(`[data-trmme="${iK}|1"]`);
    await page.waitForFunction(() => /학생에게서 뺐습니다/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
    let nw6 = st.writes.filter(w => /class_notes/.test(w.u)).pop();
    r = await snap6();
    const kim = r.cards.find(c => c.nm === '김하늘'), park = r.cards.find(c => c.nm === '박보검');
    ok('[이 학생만 빼기] → 김하늘만 과제 1개 · 머리 (이 학생 1개 뺌) · 카드 안 되살리기 칩, 박보검은 2개 그대로, 반 전체 칩 없음',
       kim.tasks === '관동별곡 학습지' && /이 학생 1개 뺌/.test(kim.head) && kim.chips.join() === '오답 노트' && park.tasks === '관동별곡 학습지|오답 노트' && park.chips.length === 0 && r.cls === 0, JSON.stringify(r));
    await shot(page, '2-6-학생한명만빼기', '#crpanel');
    ok("학생별로 뺀 과제는 comments['__검사제외학생']에 {이름: 목록} · '__검사제외' 없음", nw6 && nw6.body[0].comments['__검사제외학생'] && nw6.body[0].comments['__검사제외학생']['김하늘'] === '오답 노트' && !('__검사제외' in nw6.body[0].comments), JSON.stringify(nw6 && nw6.body[0].comments));
    await page.waitForTimeout(1500);
    const hwK = st.writes.filter(w => /hwcheck_records/.test(w.u)).slice(n0);
    ok('그 학생만 % 다시 저장(김하늘 만점 11 · 박보검은 다시 저장 안 함)', hwK.length === 1 && hwK[0].body[0].token === 'k-kim' && hwK[0].body[0].max === 11 && !('오답 노트 (학습량)' in hwK[0].body[0].scores), JSON.stringify(hwK.map(w => w.body[0])));
    await page.click(`[data-trmme="${iK}|0"]`);
    await page.waitForFunction(() => /학생에게서 뺐습니다/.test(document.getElementById('cr-msg').textContent) && document.querySelectorAll('.cr-xrm-me .cr-unit').length === 2, null, { timeout: 8000 });
    r = await snap6();
    ok('다 빼면 그 학생 카드에 안내 + 되살리기 칩 2개', /이 학생의 검사할 과제를 모두 뺐습니다/.test(r.cards.find(c => c.nm === '김하늘').note) && r.cards.find(c => c.nm === '김하늘').chips.length === 2, JSON.stringify(r));
    await page.click(`[data-xrsme="${iK}|오답 노트"]`);
    await page.waitForFunction(() => /학생에게 되살렸습니다/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
    nw6 = st.writes.filter(w => /class_notes/.test(w.u)).pop();
    r = await snap6();
    ok('[되살리기] → 그 학생 목록에 돌아오고 저장 목록도 줄어든다', r.cards.find(c => c.nm === '김하늘').tasks === '오답 노트' && nw6.body[0].comments['__검사제외학생']['김하늘'] === '관동별곡 학습지', JSON.stringify([r, nw6.body[0].comments]));
    await page.click(`[data-xrsme="${iK}|관동별곡 학습지"]`);
    await page.waitForFunction(() => document.querySelectorAll('.cr-xrm-me .cr-unit').length === 0, null, { timeout: 8000 });
    nw6 = st.writes.filter(w => /class_notes/.test(w.u)).pop();
    ok('모두 되살리면 예약 키 없음', !('__검사제외학생' in nw6.body[0].comments) && (await snap6()).cards.every(c => c.tasks === '관동별곡 학습지|오답 노트'), JSON.stringify(nw6.body[0].comments));
    await ctx.close();
  }

  // ⑥ 같은 이름 반 기록 가져오기 (2026-09-29)
  ({ ctx, page, st } = await ctxOf({ book: '정규',
    rows: [row('r001', '고2 가', '지원', '박보검 김하늘'), Object.assign(row('r002', '고2 가', '은지', '최다은'), { start_time: '7:30', end_time: '9:00' }),
           Object.assign(row('r003', '고1 가', '슈', '최다은'), { start_time: '2:00', end_time: '3:30' })],
    att: [{ class_id: 'r001', student: '박보검', status: '출석' }] }));
  st.notes['정규|r002'] = { id: 2, book: '정규', class_id: 'r002', ymd: TODAYSTR, progress: '문학 — 관동별곡 1~3연', homework: '관동별곡 학습지', report_status: '', comments: { '__검사과제': '슈주간지 1002\n어휘 30개' } };
  st.notes['정규|r003'] = { id: 3, book: '정규', class_id: 'r003', ymd: TODAYSTR, progress: '다른 반 진도', homework: '', report_status: '' };
  await page.waitForSelector('.blk[data-cid="r001"] .crbtn', { timeout: 15000 });
  await page.evaluate(() => document.querySelector('.blk[data-cid="r001"] .crbtn').click());
  await page.waitForSelector('#crpanel:not([hidden]) .cr-card', { timeout: 8000 });
  r = await page.evaluate(() => ({ bar: (document.querySelector('.cr-sib') || {}).textContent || '', opts: document.querySelectorAll('#cr-sib-sel option').length,
    p: document.getElementById('cr-prog').value, t: document.getElementById('cr-task').value }));
  ok('빈 반이어도 같은 이름 반 기록을 미리 채우지 않는다(2026-11-11 원장님 — [가져오기]로만)', r.p === '' && r.t === '' && !/불러왔습니다/.test(r.bar), JSON.stringify(r));
  const rx = await page.evaluate(() => ({ xt: [...document.querySelectorAll('.cr-xt .cr-unit')].map(x => x.firstChild.textContent), pend: (document.querySelector('.cr-xt-pend') || {}).textContent || '', bar: (document.querySelector('.cr-sib') || {}).textContent || '' }));
  ok('반 전체 검사 과제도 미리 채우지 않는다(2026-11-11)', !rx.xt.length && !rx.pend, JSON.stringify(rx));
  ok('미리 채우기만으로는 저장하지 않는다', !st.writes.some(w => /class_notes/.test(w.u)));
  ok('같은 이름 반(고2 가 · 은지T) 기록만 보이고 다른 반(고1 가)은 없다', /같은 수업 반 기록/.test(r.bar) && /은지T/.test(r.bar) && /관동별곡/.test(r.bar) && r.opts === 1 && !/다른 반 진도/.test(r.bar), JSON.stringify(r));
  ok('조회는 같은 이름 반 ID만 · 이번 주 범위', (st.sibGets || []).some(u => /class_id=in\.\("r002"\)/.test(u) && /ymd=gte\./.test(u) && /ymd=lte\./.test(u)), JSON.stringify(st.sibGets));
  await page.fill('#cr-prog', '임시로 적은 내용');
  await page.click('#cr-sib-go');
  r = await page.evaluate(() => ({ p: document.getElementById('cr-prog').value, t: document.getElementById('cr-task').value, msg: document.getElementById('cr-msg').textContent }));
  ok('[가져오기] → 수업 내용·과제가 채워진다(덮어쓰기 확인 뒤)', r.p === '문학 — 관동별곡 1~3연' && r.t === '관동별곡 학습지' && /가져왔습니다/.test(r.msg), JSON.stringify(r));
  ok('가져오기만으로는 저장하지 않는다', !st.writes.some(w => /class_notes/.test(w.u)));
  await page.click('#cr-save');
  await page.waitForFunction(() => /저장했어요/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
  const sibW = st.writes.filter(w => /class_notes/.test(w.u)).pop();
  ok('[저장] → 이 반(r001)에만 저장, 원래 반(r002)은 그대로', sibW && sibW.body[0].class_id === 'r001' && sibW.body[0].progress === '문학 — 관동별곡 1~3연' && st.notes['정규|r002'].homework === '관동별곡 학습지', JSON.stringify(sibW && sibW.body));
  ok('[저장] → 불러온 반 전체 검사 과제도 이 반에 저장 · 안내 사라짐', (sibW.body[0].comments || {})['__검사과제'] === '슈주간지 1002\n어휘 30개' && !(await page.$('.cr-xt-pend')), JSON.stringify(sibW.body[0].comments));
  await ctx.close();
  ({ ctx, page, st } = await ctxOf({ book: '정규',
    rows: [row('r001', '고2 가', '지원', '박보검'), Object.assign(row('r002', '고2 가', '은지', '최다은'), { start_time: '7:30', end_time: '9:00' })], att: [] }));
  st.notes['정규|r001'] = { id: 1, book: '정규', class_id: 'r001', ymd: TODAYSTR, progress: '이 반이 적은 진도', homework: '', report_status: '', comments: { '__검사과제': '이 반 과제' } };
  st.notes['정규|r002'] = { id: 2, book: '정규', class_id: 'r002', ymd: TODAYSTR, progress: '문학 — 관동별곡 1~3연', homework: '관동별곡 학습지', report_status: '', comments: { '__검사과제': '슈주간지 1002' } };
  await page.waitForSelector('.blk[data-cid="r001"] .crbtn', { timeout: 15000 });
  await page.evaluate(() => document.querySelector('.blk[data-cid="r001"] .crbtn').click());
  await page.waitForSelector('#crpanel:not([hidden]) .cr-card', { timeout: 8000 });
  r = await page.evaluate(() => ({ p: document.getElementById('cr-prog').value, bar: (document.querySelector('.cr-sib') || {}).textContent || '' }));
  ok('이미 적은 반은 미리 채우지 않는다', r.p === '이 반이 적은 진도' && !/불러왔습니다/.test(r.bar) && /같은 수업 반 기록/.test(r.bar), JSON.stringify(r));
  r = await page.evaluate(() => [...document.querySelectorAll('.cr-xt .cr-unit')].map(x => x.firstChild.textContent));
  ok('이 반에 반 전체 검사 과제가 있으면 그대로 둔다', r.join('|') === '이 반 과제' && !(await page.$('.cr-xt-pend')), JSON.stringify(r));
  await ctx.close();
  // ⑥-1 내신 — 시험범위 연동 끔 + 고1·고2는 학교가 달라도 같은 학년·같은 수업 구분이면 불러온다(2026-10-14 원장님)
  ({ ctx, page, st } = await ctxOf({ book: '내신',
    rows: [row('n001', '고2 화수A(동아 문학)', '지원', '박보검'),
           Object.assign(row('n002', '고2 화정B(비상 문학)', '은지', '최다은'), { start_time: '7:30', end_time: '9:00' }),
           Object.assign(row('n003', '고2 확인', '연주', '(화정)김하늘'), { start_time: '2:00', end_time: '3:30' }),
           Object.assign(row('n004', '고1 화정A', '슈', '최다은'), { start_time: '3:30', end_time: '5:00' }),
           Object.assign(row('n005', '고2 확인', '현지', '(화수)박보검'), { start_time: '9:00', end_time: '10:30' }),
           Object.assign(row('n006', '정리정독 중2', '선주', '최다은'), { start_time: '10:30', end_time: '12:00' }),
           Object.assign(row('n007', '정리정독 중2', '승연', '김하늘'), { start_time: '12:00', end_time: '13:30' })], att: [] }));
  st.notes['내신|n002'] = { id: 2, book: '내신', class_id: 'n002', ymd: TODAYSTR, progress: '고2 공통 진도 — 관동별곡', homework: '관동별곡 학습지', report_status: '' };
  st.notes['내신|n003'] = { id: 3, book: '내신', class_id: 'n003', ymd: TODAYSTR, progress: '확인 수업 내용', homework: '서술형 오답', report_status: '' };
  st.notes['내신|n004'] = { id: 4, book: '내신', class_id: 'n004', ymd: TODAYSTR, progress: '고1 진도', homework: '', report_status: '' };
  st.notes['내신|n006'] = { id: 6, book: '내신', class_id: 'n006', ymd: TODAYSTR, progress: '중2 진도', homework: '', report_status: '' };
  await page.waitForSelector('.blk[data-cid="n001"] .crbtn', { timeout: 15000 });
  await page.evaluate(() => document.querySelector('.blk[data-cid="n001"] .crbtn').click());
  await page.waitForSelector('#crpanel:not([hidden]) .cr-card', { timeout: 8000 });
  r = await page.evaluate(() => ({ kind: document.getElementById('cr-kind').textContent, scope: !!document.getElementById('cr-scope'), unit: !!document.querySelector('.cr-ptab'),
    p: (document.getElementById('cr-prog') || {}).value || '', t: (document.getElementById('cr-task') || {}).value || '',
    lab: (document.querySelector('label[for=cr-prog]') || {}).textContent || '', bar: (document.querySelector('.cr-sib') || {}).textContent || '', opts: document.querySelectorAll('#cr-sib-sel option').length }));
  ok('내신 진도: 범위가 없으면 안내만(단원 칸 없음) + 오늘 진도·과제 칸', r.kind === '진도 수업' && r.scope && !r.unit && /오늘 진도/.test(r.lab) && !st.ns.length, JSON.stringify(r));
  ok('고2 진도: 다른 학교 진도 반(화정B) 기록은 목록에만 — 미리 채우지 않는다', r.p === '' && r.t === '' && !/불러왔습니다/.test(r.bar) && /고2 화정B/.test(r.bar), JSON.stringify(r));
  ok('고2 진도: 확인 반·고1 반은 목록에 없다', r.opts === 1 && !/확인 수업 내용|고1 진도/.test(r.bar), JSON.stringify(r));
  ok('조회 = 같은 학년 진도 반 ID만', (st.sibGets || []).some(u => /class_id=in\.\("n002"\)/.test(u)), JSON.stringify(st.sibGets));
  await page.fill('#cr-prog', '고친 진도');
  await page.click('#cr-save');
  await page.waitForFunction(() => /저장했어요/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
  const nsW = st.writes.filter(w => /class_notes/.test(w.u)).pop();
  const nsWk = st.writes.filter(w => /naeshin_records/.test(w.u) && w.body && w.body[0].kind === '주차').pop();   // 2026-10-26부터 진도 수업 저장은 내신대비 피드백 주차 기록도 함께(같은 페이지에서 보이게)
  ok('[저장] → 이 반에만(part 진도) · 내신 주차 기록은 이 반(n001)에만', nsW && nsW.body[0].class_id === 'n001' && nsW.body[0].part === '진도' && nsW.body[0].progress === '고친 진도' &&
     nsWk && nsWk.body[0].class_key === 'n001' && nsWk.body[0].text1 === '고친 진도' && !st.writes.some(w => /naeshin_records/.test(w.u) && w.body && w.body[0].class_key === 'n002') &&
     st.notes['내신|n002'].progress === '고2 공통 진도 — 관동별곡', JSON.stringify(nsW && nsW.body));
  await page.click('.cr-x');
  st.sibGets = [];
  await page.evaluate(() => document.querySelector('.blk[data-cid="n005"] .crbtn').click());
  await page.waitForSelector('#crpanel:not([hidden]) .cr-card', { timeout: 8000 });
  r = await page.evaluate(() => ({ p: (document.getElementById('cr-prog') || {}).value || '', t: (document.getElementById('cr-task') || {}).value || '', bar: (document.querySelector('.cr-sib') || {}).textContent || '' }));
  ok('고2 확인: 다른 확인 반 기록만 목록에', r.p === '' && /확인 수업 내용/.test(r.bar) && !/관동별곡/.test(r.bar) && (st.sibGets || []).some(u => /class_id=in\.\("n003"\)/.test(u)), JSON.stringify(r));
  await page.click('.cr-x');
  st.sibGets = [];
  await page.evaluate(() => document.querySelector('.blk[data-cid="n007"] .crbtn').click());
  await page.waitForSelector('#crpanel:not([hidden]) .cr-card', { timeout: 8000 });
  ok('중2 내신 반은 이름이 같아도 불러오지 않는다', !(await page.$('.cr-sib')) && !(st.sibGets || []).length);
  await ctx.close();
  ({ ctx, page, st } = await ctxOf({ book: '정규', rows: [row('r001', '고2 가', '지원', '박보검')], att: [] }));
  await page.waitForSelector('.blk[data-cid="r001"] .crbtn', { timeout: 15000 });
  await page.evaluate(() => document.querySelector('.blk[data-cid="r001"] .crbtn').click());
  await page.waitForSelector('#crpanel:not([hidden]) .cr-card', { timeout: 8000 });
  ok('같은 이름 반이 없으면 가져오기 줄도 없다', !(await page.$('.cr-sib')) && !(st.sibGets || []).length);
  await ctx.close();

  // ⑥-2 같은 수업(정규 같은 이름 반)의 지난주 과제를 이번 주 검사 과제로 잇는다(2026-10-02)
  {
    const D14 = (() => { const d = new Date(T0); d.setDate(d.getDate() - 14); return ymd(d); })();
    const sibRows = [row('r001', '고2 가', '지원', '박보검'), Object.assign(row('r002', '고2 가', '은지', '최다은'), { start_time: '7:30', end_time: '9:00' })];
    const tasksOf = () => page.evaluate(() => ({ t: [...document.querySelectorAll('.cr-card .cr-tname')].map(x => x.textContent), src: (document.querySelector('.cr-card .cr-src') || {}).textContent || '' }));
    ({ ctx, page, st } = await ctxOf({ book: '정규', rows: sibRows, att: [],
      prev: [{ class_id: 'r002', ymd: LASTWK, homework: '사미인곡 학습지' }, { class_id: 'r002', ymd: TODAYSTR, homework: '이번 주 다른 반 과제' }] }));
    await openCard(page, '고2 가');
    r = await tasksOf();
    ok('이 반 기록이 없으면 같은 이름 반의 지난주 과제로 검사(이번 주 것은 아님)', r.t.join('|') === '사미인곡 학습지' && /은지T/.test(r.src), JSON.stringify(r));
    ok('지난 과제 조회에 같은 이름 반 ID 포함', (st.srcGets || []).some(u => /"r001"/.test(u) && /"r002"/.test(u)), JSON.stringify(st.srcGets));
    await ctx.close();
    ({ ctx, page, st } = await ctxOf({ book: '정규', rows: sibRows, att: [],
      prev: [{ class_id: 'r001', ymd: LASTWK, homework: '이 반 과제' }, { class_id: 'r002', ymd: LASTWK, homework: '사미인곡 학습지' }] }));
    await openCard(page, '고2 가');
    r = await tasksOf();
    ok('이 반이 지난주 기록을 남겼으면 이 반 과제 그대로', r.t.join('|') === '이 반 과제', JSON.stringify(r));
    await ctx.close();
    ({ ctx, page, st } = await ctxOf({ book: '정규', rows: sibRows, att: [],
      prev: [{ class_id: 'r001', ymd: D14, homework: '2주 전 과제' }, { class_id: 'r002', ymd: LASTWK, homework: '사미인곡 학습지' }] }));
    await openCard(page, '고2 가');
    r = await tasksOf();
    ok('이 반 기록이 같은 이름 반보다 한 주 이상 오래됐으면 같은 이름 반 과제', r.t.join('|') === '사미인곡 학습지', JSON.stringify(r));
    await ctx.close();
  }

  // ⑥-3 고3파이널A~F = 같은 수업(끝 알파벳만 다름, 2026-10-02) — B 창에서 A 기록을 미리 채우고, 지난 과제도 다른 시간표의 같은 수업에서 잇는다
  {
    const D7 = (() => { const d = new Date(T0); d.setDate(d.getDate() - 7); return ymd(d); })();
    const B = row('n029', '고3파이널B', '슈', '박보검');
    const A = Object.assign(row('n015', '고3파이널A', '슈', '최다은'), { start_time: '2:00', end_time: '3:30' });
    ({ ctx, page, st } = await ctxOf({ book: '내신', rows: [B, A, row('n050', '고2 가', '지원', '김하늘')],
      twin: [{ class_id: 'r015', name: '고3파이널B', day: B.day, start_time: B.start_time, teacher: '슈' },
             { class_id: 'r009', name: '고3파이널A', day: B.day, start_time: '2:00', teacher: '슈' }],
      att: [], hw: [], prev: [{ class_id: 'r009', ymd: D7, homework: '2-5회차 모의고사' }] }));
    st.notes['내신|n015'] = { id: 5, book: '내신', class_id: 'n015', ymd: TODAYSTR, progress: '상상 모의고사 복기', homework: '이매진 1주차', report_status: '' };
    await openCard(page, '고3파이널B');
    r = await page.evaluate(() => ({ p: document.getElementById('cr-prog').value, t: document.getElementById('cr-task').value, bar: (document.querySelector('.cr-sib') || {}).textContent || '',
      tasks: [...document.querySelectorAll('.cr-card .cr-tname')].map(x => x.textContent) }));
    ok('고3파이널B: 고3파이널A 기록이 목록에 있다(미리 채우지 않음)', r.p === '' && /상상 모의고사 복기/.test(r.bar) && !/불러왔습니다/.test(r.bar), JSON.stringify(r));
    ok('고3파이널B: 지난주 정규 고3파이널A 과제로 검사', r.tasks.join('|') === '2-5회차 모의고사', JSON.stringify(r));
    await ctx.close();
  }

  // ⑦-0 기록 완료/부족 구분(2026-10-02) — 출석·태도·과제 검사가 다 된 학생은 '기록 완료', 부족하면 빠진 것을 표시
  {
    const full = {}; ['학습량', '채점', '학습 분석', '오답 분석'].forEach(d => { full['관동별곡 학습지 (' + d + ')'] = d === '학습량' ? 5 : 2; });
    ({ ctx, page, st } = await ctxOf({ book: '정규', rows: [row('r001', '고2 가', '지원', '박보검 김하늘 최다은')],
      att: [{ class_id: 'r001', student: '박보검', status: '출석' }, { class_id: 'r001', student: '김하늘', status: '출석' }, { class_id: 'r001', student: '최다은', status: '결석' }],
      prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지' }],
      hw: [{ token: 'k-park', class_id: 'r001', scores: full, pct: 100, pub: '', priv: '', missing: false, plan: '' },
           { token: 'k-kim', class_id: 'r001', scores: { '관동별곡 학습지 (학습량)': 3 }, pct: 30, pub: '', priv: '', missing: false, plan: '' }] }));
    st.notes['정규|r001'] = { id: 1, book: '정규', class_id: 'r001', ymd: TODAYSTR, progress: '', homework: '', report_status: '', comments: { '__태도': { '박보검': '좋음' } } };
    await openCard(page, '고2 가');
    const cards = () => page.evaluate(() => { const o = {}; CR.names.forEach((x, i) => { const c = document.querySelector('.cr-card[data-i="' + i + '"]');
      o[x.p] = c ? { done: c.classList.contains('done'), off: c.classList.contains('off'),
        tag: (c.querySelector('.cr-offtag') || {}).textContent || '',
        tags: [...c.querySelectorAll('.cr-dtag')].map(e => e.textContent).join('|'), all: !!c.querySelector('.cr-dall'), vis: c.offsetParent !== null } : null; }); return o; });
    r = await cards();
    ok('출석·태도·과제 검사 다 된 박보검은 기록 완료', r['박보검'].done && r['박보검'].all && r['박보검'].tags === '출석 ✓|태도 ✓|과제 검사 ✓', JSON.stringify(r));
    ok('김하늘은 태도 미입력·과제 검사 0/1로 부족', !r['김하늘'].done && r['김하늘'].tags === '출석 ✓|태도 미입력|과제 검사 0/1', JSON.stringify(r));
    // 오늘 안 온 친구(결석)는 목록에서 접어 둔다 — 2026-10-09 원장님
    ok('결석한 최다은 카드는 목록에 없음', r['최다은'] === null, JSON.stringify(r));
    ok('[오늘 안 온 친구 1명 보기] 줄', /오늘 안 온 친구 1명 보기/.test(await page.$eval('#cr-off-tog', e => e.textContent)));
    ok('위에 기록 완료 1명 · 부족 1명(안 온 친구는 안 셈)', /기록 완료 1명/.test(await page.$eval('#cr-donebar', e => e.textContent)) && /부족 1명/.test(await page.$eval('#cr-donebar', e => e.textContent)));
    ok('리포트 준비 확인도 온 친구 2명 기준', /출석 2명 모두 체크/.test(await page.$eval('.cr-check', e => e.textContent)), await page.$eval('.cr-check', e => e.textContent));
    await page.click('#cr-off-tog');
    r = await cards();
    ok('펼치면 결석 표시와 함께 보인다', r['최다은'] && r['최다은'].vis && r['최다은'].off && r['최다은'].tag === '결석' && /결석이라/.test(r['최다은'].tags), JSON.stringify(r));
    await page.click('#cr-off-tog');
    ok('다시 누르면 접힌다', await page.evaluate(() => !document.querySelector('.cr-off-list')));
    await page.click('#cr-only-todo');
    r = await cards();
    ok('[부족한 친구만 보기] → 완료 카드는 숨고 김하늘만', !r['박보검'].vis && r['김하늘'].vis, JSON.stringify(r));
    const iK = await page.evaluate(() => CR.names.map(x => x.p).indexOf('김하늘'));
    await page.click(`[data-att="${iK}"][data-lv="1"]`);
    r = await cards();
    ok('태도를 고르면 바로 태도 ✓(과제 검사는 아직 부족)', r['김하늘'].tags === '출석 ✓|태도 ✓|과제 검사 0/1' && r['김하늘'].vis, JSON.stringify(r));
    await ctx.close();
  }

  // ⑦-0w 주간지 제출 검사(2026-12-20 원장님) — 고1~고3 과제 검사 목록 맨 위, 노력 필요·잘함·매우 잘함, 안 누르면 미제출
  {
    ({ ctx, page, st } = await ctxOf({ book: '정규', rows: [row('r001', '고2 가', '지원', '박보검 김하늘'), row('r090', '중2 가', '은지', '최다은')],
      att: [{ class_id: 'r001', student: '박보검', status: '출석' }, { class_id: 'r001', student: '김하늘', status: '출석' }],
      prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지' }], hw: [] }));
    await page.evaluate(() => { window.__crWkFrom = '2000-01-01'; });
    await openCard(page, '고2 가');
    const names = () => page.evaluate(() => [...document.querySelectorAll('.cr-card')].map(c => [...c.querySelectorAll('.cr-tname')].map(x => x.textContent.trim())));
    r = await names();
    ok('고2: 과제 검사 맨 위에 주간지 제출', r.length === 2 && r.every(t => /^주간지 제출/.test(t[0]) && /관동별곡/.test(t[1] || '')), JSON.stringify(r));
    r = await page.evaluate(() => { const c = document.querySelector('.cr-card[data-i="0"]'); return { lv: [...c.querySelectorAll('.cr-task')[0].querySelectorAll('.cr-lvp')].map(b => b.textContent),
      miss: !!c.querySelectorAll('.cr-task')[0].querySelector('.cr-tmiss'), note: (c.querySelector('.wkmiss') || {}).textContent || '' }; });
    ok('주간지 제출 = 노력 필요·잘함·매우 잘함 버튼, [미제출] 버튼 없이 안내', r.lv.join('|') === '노력 필요|잘함|매우 잘함' && !r.miss && /미제출/.test(r.note), JSON.stringify(r));
    r = await page.evaluate(() => { const t = document.querySelector('.cr-card[data-i="0"]').querySelectorAll('.cr-task')[0];
      return { op: getComputedStyle(t.querySelector('.cr-item')).opacity, wk: (t.querySelector('.cr-twk.wkw') || {}).textContent || '', exp: crWeekName(crWeekOf(crWkCheckedWed(CR.ymd))) + ' 주간지' }; });
    ok('주간지 버튼은 흐리지 않음 + 몇 주차 주간지인지 표시', r.op === '1' && r.wk && r.wk === r.exp, JSON.stringify(r));
    r = await page.evaluate(() => [crWkCheckedWed('2026-12-23'), crWkCheckedWed('2026-12-27'), crWkCheckedWed('2026-12-28'), crWeekName(crWeekOf('2026-12-16')), crWeekName(crWeekOf('2026-12-23')), crWeekName(crWeekOf('2026-11-24'))]);
    ok('수 12/23·일 12/27 = 12/16 주(정규 1주차), 월 12/28 = 12/23 주(정규 2주차)', r.join('|') === '2026-12-16|2026-12-16|2026-12-23|정규 1주차|정규 2주차|4주차', JSON.stringify(r));
    const iP = await page.evaluate(() => CR.names.map(x => x.p).indexOf('박보검'));
    await page.evaluate(i => document.querySelector('.cr-card[data-i="' + i + '"]').querySelectorAll('.cr-task')[0].querySelectorAll('.cr-lvp')[1].click(), iP);
    await page.waitForTimeout(1200);
    let w = st.writes.filter(x => /hwcheck_records/.test(x.u) && x.body[0].token === 'k-park').pop();
    ok('잘함 → 주간지 제출 (주간지 검사) = 1 저장, 미제출 아님', w && w.body[0].scores['주간지 제출 (주간지 검사)'] === 1 && !(w.body[0].missing_items || []).includes('주간지 제출') && w.body[0].max === 2 && w.body[0].pct === 67, JSON.stringify(w && w.body[0]));
    r = await page.evaluate(() => { const xs = CR.names, P = xs.find(x => x.p === '박보검'), K = xs.find(x => x.p === '김하늘');
      CR.sf = CR.sf || {}; CR.sf[P.stu.code] = [{ code: 'wkly a', sub: { review_at: '2026-12-20 10:00' } }, { code: 'wkly b', sub: { got: 3, total: 5 } }, { code: 'wkly c', sub: null }];
      const t = crWkRowTags(P, P.stu.code), dn = crDoneOf(K, { status: '출석' });
      const d = document.createElement('div'); d.innerHTML = crWkRowBtns(xs.indexOf(P), P, P.stu.code) + '|' + crWkRowBtns(xs.indexOf(K), K, K.stu.code);
      const bp = [...d.querySelectorAll('.cr-rwk')].map(w => [...w.querySelectorAll('.cr-lvp')].map(b => b.textContent + (b.classList.contains('on') ? '*' : '')).join(',') + (w.querySelector('.wkmiss') ? '/미' : ''));
      delete CR.sf[P.stu.code]; return { t, bp, hwOk: dn.hwOk }; });
    ok('학생 목록 줄 — 이름 아래 주간지 버튼(박보검 잘함 켜짐, 김하늘 안 누름)·H WORK 수행 1/3 (33%)·안 누르면 과제 검사 미완', /H WORK 수행 1\/3 \(33%\)/.test(r.t) && r.bp[0] === '노력 필요,잘함*,매우 잘함' && r.bp[1] === '노력 필요,잘함,매우 잘함/미' && !r.hwOk, JSON.stringify(r));
    // ⑦-0s 고1~고3 = 과제마다 [미제출]·H WORK 표시만(2026-12-23 원장님 "학습량, 채점, 오답분석등의 검사는 불필요")
    r = await page.evaluate(i => { const t = document.querySelector('.cr-card[data-i="' + i + '"]').querySelectorAll('.cr-task')[1];
      return { name: t.querySelector('.cr-tname').textContent, stars: t.querySelectorAll('[data-star]').length, lv: t.querySelectorAll('.cr-lvp').length, items: t.querySelectorAll('.cr-item').length,
        cp: document.querySelectorAll('.cr-card[data-i="' + i + '"] .cr-cpb').length, miss: !!t.querySelector('.cr-tmiss') }; }, iP);
    ok('고2 과제 = 학습량·채점·학습 분석·오답 분석·베낌 의심 없음, [미제출]만', /관동별곡/.test(r.name) && !r.stars && !r.lv && !r.items && !r.cp && r.miss, JSON.stringify(r));
    r = await page.evaluate(i => { const x = CR.names[i], c = x.stu.code; CR.sf = CR.sf || {}; const old = CR.sf[c]; CR.sf[c] = [{ code: 'wkly shueguk 고2 1호 · DAY01', sub: null }];
      const d = document.createElement('div'); d.innerHTML = crStarsHtml(i, c); if (old) CR.sf[c] = old; else delete CR.sf[c];
      const t = [...d.querySelectorAll('.cr-task')]; return { n: t.length, trm: d.querySelectorAll('.cr-trm').length, miss: t.filter(e => e.querySelector('.cr-tmiss')).map(e => e.querySelector('.cr-tname').textContent) }; }, iP);
    ok('고2 줄마다 빼기 버튼 없음 · H WORK 과제는 [미제출]도 없음(손으로 적은 과제만)', r.n === 3 && r.trm === 0 && r.miss.length === 1 && /관동별곡/.test(r.miss[0]), JSON.stringify(r));
    // 같은 주 다른 수업(가)에서 한 주간지 검사를 나 수업에서도(2026-12-24 원장님 "두번째 등원일에 새로 제출하지 않습니다")
    {
      const c3 = await ctxOf({ book: '정규', rows: [row('r001', '고2 가', '지원', '박보검 김하늘')],
        att: [{ class_id: 'r001', student: '박보검', status: '출석' }, { class_id: 'r001', student: '김하늘', status: '출석' }],
        prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지' }], hw: [],
        hwPrev: [{ token: 'k-park', class_id: 'r002', class_name: '고2 나', part: '나', scores: { '주간지 제출 (주간지 검사)': 2 }, missing_items: [], at: '2026-12-23T10:00:00Z' },
          { token: 'k-kim', class_id: 'r002', class_name: '고2 나', part: '나', scores: {}, missing_items: ['주간지 제출'], at: '2026-12-23T10:00:00Z' }] });
      const p3 = c3.page, s3 = c3.st;
      await p3.evaluate(() => { window.__crWkFrom = '2000-01-01'; });
      await openCard(p3, '고2 가');
      await p3.waitForTimeout(500);
      const q = await p3.evaluate(() => CR.names.map((x, i) => { const t = document.querySelector('.cr-card[data-i="' + i + '"] .cr-task.wk');
        return { p: x.p, on: [...t.querySelectorAll('.cr-lvp')].filter(b => b.classList.contains('on')).map(b => b.textContent).join(), tag: (t.querySelector('.cr-tst') || {}).textContent || '' }; }));
      const P = q.find(x => x.p === '박보검'), K = q.find(x => x.p === '김하늘');
      ok('같은 주 나 수업에서 매우 잘함 → 가 수업에도 매우 잘함 + "고2 나에서 검사함"', P.on === '매우 잘함' && /고2 나.*검사/.test(P.tag), JSON.stringify(q));
      ok('나 수업에서 미제출이면 가 수업에도 미제출 표시', !K.on && /미제출/.test(K.tag), JSON.stringify(q));
      ok('조회는 같은 주차·다른 수업만', (s3.hwPrevGets || []).some(u => /class_id=neq\.r001/.test(u) && /week=eq\./.test(u)), JSON.stringify(s3.hwPrevGets));
      await p3.click('#cr-save'); await p3.waitForTimeout(1300);
      const v = s3.writes.filter(x => /hwcheck_records/.test(x.u) && x.body[0].token === 'k-park').pop();
      ok('[저장] 때 이어받은 주간지 점수가 이 수업 기록으로', v && v.body[0].scores['주간지 제출 (주간지 검사)'] === 2 && !(v.body[0].missing_items || []).includes('주간지 제출'), JSON.stringify(v && v.body[0]));
      await c3.ctx.close();
    }
    // Codex 검토: 늦게 와도 쓰던 글이 남는지 · 전체 미제출로 저장된 학생도 %가 오르는지
    {
      const c4 = await ctxOf({ book: '정규', rows: [row('r001', '고2 가', '지원', '박보검 김하늘')],
        att: [{ class_id: 'r001', student: '박보검', status: '출석' }, { class_id: 'r001', student: '김하늘', status: '출석' }],
        prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지' }],
        hw: [{ token: 'k-park', class_id: 'r001', scores: {}, missing: true, missing_items: [], pct: 0 }],
        hwPrevDelay: 1500,
        hwPrev: [{ token: 'k-park', class_id: 'r002', class_name: '고2 나', part: '나', scores: { '주간지 제출 (주간지 검사)': 2 }, missing_items: [], at: '2026-12-23T10:00:00Z' }] });
      const p4 = c4.page;
      await p4.evaluate(() => { window.__crWkFrom = '2000-01-01'; });
      await openCard(p4, '고2 가');
      await p4.fill('#cr-prog', '늦게 와도 남는 진도');
      await p4.waitForTimeout(2200);
      const q4 = await p4.evaluate(() => { const i = CR.names.findIndex(x => x.p === '박보검'), x = CR.names[i], h = CR.hw[x.stu.code];
        return { prog: document.getElementById('cr-prog').value, tag: (document.querySelector('.cr-card[data-i="' + i + '"] .cr-task.wk .cr-tst') || {}).textContent || '', pct: crPctNow(i), missing: !!h.missing }; });
      ok('다른 수업 검사가 늦게 와도 그 사이 적은 진도는 그대로', q4.prog === '늦게 와도 남는 진도' && /검사/.test(q4.tag), JSON.stringify(q4));
      ok('전체 미제출로 저장된 학생도 주간지를 이어받으면 전체 미제출이 풀리고 %가 0보다 큼', !q4.missing && q4.pct > 0, JSON.stringify(q4));
      await c4.ctx.close();
    }
    // 옛 화면이 0%로 저장한 기록 다시 세기 · H WORK 를 못 읽으면 저장 안 함 · 새 버전 안내(2026-12-25 원장님 "수업 기록 화면 고치기")
    {
      const WK = 'wkly shueguk 고2 1호 · DAY01', brk = { on: false };
      const o5 = { book: '정규', rows: [row('r001', '고2 가', '지원', '박보검 김하늘 최다은')], sfBreak: brk,
        att: ['박보검', '김하늘', '최다은'].map(n => ({ class_id: 'r001', student: n, status: '출석' })),
        prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지' }],
        asg: [{ seq: 1, date: LASTWK, type: '전체', target: '', item: '이수경 / ' + WK, due: '2999-12-31' }],
        sfSubs: ['박보검', '김하늘'].map((n, i) => ({ id: i + 1, teacher: '이수경', code: WK, school: '화정고', grade: '고2', name: n, got: 3, total: 3 })),
        hw: [{ token: 'k-park', class_id: 'r001', scores: {}, missing: false, missing_items: ['주간지 제출'], pct: 0 },
          { token: 'k-choi', class_id: 'r001', scores: {}, missing: false, missing_items: ['주간지 제출', WK], pct: 0 }] };
      const hwW = s => s.writes.filter(x => /hwcheck_records/.test(x.u)).map(x => x.body[0]);
      let c5 = await ctxOf(o5), p5 = c5.page, s5 = c5.st;
      await p5.evaluate(() => { window.__crWkFrom = '2000-01-01'; });
      await openCard(p5, '고2 가'); await p5.waitForTimeout(400);
      ok('새 버전이 아니면 안내 없음', !(await p5.$('#cr-old')) && !(await p5.$('#cr-sffail')));
      await p5.click('#cr-save'); await p5.waitForTimeout(900);
      let w5 = hwW(s5), pk = w5.find(x => x.token === 'k-park');
      ok('0%로 저장된 학생: H WORK 를 냈으면 [저장] 때 33%로 다시', pk && pk.pct === 33 && pk.missing === false && pk.missing_items.join() === '주간지 제출', JSON.stringify(w5));
      ok('맞게 저장된 0% 학생은 다시 저장하지 않음', !w5.some(x => x.token === 'k-choi'), JSON.stringify(w5));
      const n5 = w5.length; await p5.click('#cr-save'); await p5.waitForTimeout(900);
      ok('한 번 더 [저장]해도 되풀이해 저장하지 않음', hwW(s5).length === n5, String(hwW(s5).length));
      await p5.fill('#cr-prog', '진도'); await p5.route('**/tt-save-ver.json*', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"v":99}' }));
      await p5.evaluate(() => crVerCheck());
      ok('새 버전이면 새로고침 안내, 쓰던 진도는 그대로', !!(await p5.$('#cr-old')) && (await p5.inputValue('#cr-prog')) === '진도');
      await c5.ctx.close();
      brk.on = true; c5 = await ctxOf(o5); p5 = c5.page; s5 = c5.st;
      await p5.evaluate(() => { window.__crWkFrom = '2000-01-01'; });
      await openCard(p5, '고2 가'); await p5.waitForTimeout(600);
      ok('H WORK 를 못 읽으면 안내', !!(await p5.$('#cr-sffail')));
      await p5.fill('#cr-prog', '진도'); await p5.click('#cr-save'); await p5.waitForTimeout(900);
      ok('못 읽었으면 손대지 않은 학생을 0%로 저장하지 않음(진도는 저장)', !hwW(s5).length && s5.writes.some(x => /class_notes/.test(x.u)), JSON.stringify(hwW(s5)));
      await p5.click('#cr-gen'); await p5.waitForTimeout(700);
      ok('못 읽었으면 [리포트 생성]도 보내지 않음', !s5.gas.some(x => x.action === 'editReqAdd') && /불러오지 못했/.test(await p5.textContent('#cr-msg')), await p5.textContent('#cr-msg'));
      brk.on = false; await p5.click('#cr-sfretry'); await p5.waitForTimeout(700);
      ok('[다시 불러오기] → 안내가 사라지고 쓰던 진도는 그대로', !(await p5.$('#cr-sffail')) && (await p5.inputValue('#cr-prog')) === '진도');
      await p5.click('#cr-gen'); await p5.waitForTimeout(1200);
      w5 = hwW(s5); pk = w5.find(x => x.token === 'k-kim');
      ok('다시 불러온 뒤 [리포트 생성] → %까지 저장하고 요청', pk && pk.pct === 33 && w5.find(x => x.token === 'k-park').pct === 33 && s5.gas.some(x => x.action === 'editReqAdd'), JSON.stringify(w5));
      await c5.ctx.close();
    }
    // 수업 때 기준(2026-12-25 원장님) — 수업이 끝난 뒤 낸 H WORK 는 이 수업에서는 미제출, 다음 수업에서 제출
    {
      const WK = 'wkly shueguk 고2 1호 · DAY01', T = TODAYSTR;
      const o6 = { book: '정규', rows: [row('r001', '고2 가', '지원', '박보검 김하늘')],
        att: ['박보검', '김하늘'].map(n => ({ class_id: 'r001', student: n, status: '출석' })),
        prev: [{ class_id: 'r001', ymd: LASTWK, homework: '' }],
        asg: [{ seq: 1, date: LASTWK, type: '전체', target: '', item: '이수경 / ' + WK, due: '2999-12-31' }],
        sfSubs: [['박보검', T + ' 00:01'], ['김하늘', T + ' 23:59']].map((n, i) => ({ id: i + 1, ts: n[1], teacher: '이수경', code: WK, school: '화정고', grade: '고2', name: n[0], got: 3, total: 3 })), hw: [] };
      const c6 = await ctxOf(o6), p6 = c6.page;
      await p6.evaluate(() => { window.__crWkFrom = '2000-01-01'; });
      await openCard(p6, '고2 가'); await p6.waitForTimeout(400);
      await p6.click('#cr-save'); await p6.waitForTimeout(900);
      const w6 = c6.st.writes.filter(x => /hwcheck_records/.test(x.u)).map(x => x.body[0]), a6 = w6.find(x => x.token === 'k-park'), b6 = w6.find(x => x.token === 'k-kim');
      ok('수업 전에 낸 H WORK 는 제출로 셈', a6 && a6.pct === 33, JSON.stringify(w6));
      ok('수업이 끝난 뒤 낸 H WORK 는 이 수업에서 미제출', b6 && b6.pct === 0 && b6.missing_items.includes(WK), JSON.stringify(w6));
      ok('수업 뒤 제출 표시', /수업 뒤 제출/.test(await p6.evaluate(() => { const x = CR.names.find(o => o.nm === '김하늘' || (o.stu && o.stu.name === '김하늘')); return crSfBadge(x, 'wkly shueguk 고2 1호 · DAY01'); })));
      const nx = await p6.evaluate(() => { const d = { asg: [{ date: '2026-12-16', type: '전체', target: '', item: '이수경 / wkly shueguk 고2 9호', due: '2999-12-31' }], subs: CR.names.map((x, i) => ({ id: i + 1, ts: '2027-01-06 23:59', teacher: '이수경', code: 'wkly shueguk 고2 9호', school: x.stu.school, grade: x.stu.grade, name: x.stu.name })) };
        const r = []; ['2027-01-06', '2027-01-07'].forEach(y => { crSfApply(d, y); r.push(Object.values(CR.sf).map(l => l[0].sub ? 1 : 0).join('')); }); return r.join(); });
      ok('그다음 수업에서는 제출로 잡힘', nx === '00,11', nx);
      await c6.ctx.close();
    }
    ok('tt-save-ver.json 과 CR_SAVE_VER 가 같음', JSON.parse(fs.readFileSync(path.join(ROOT, 'tt-save-ver.json'), 'utf8')).v === +(fs.readFileSync(path.join(ROOT, 'timetable.html'), 'utf8').match(/CR_SAVE_VER = (\d+)/) || [])[1]);
    // H WORK 미제출 자동 계산(2026-12-24 원장님 "자동으로 계산") — 따로 띄운 화면에서
    {
      const c2 = await ctxOf({ book: '정규', rows: [row('r001', '고2 가', '지원', '박보검 김하늘')],
        att: [{ class_id: 'r001', student: '박보검', status: '출석' }, { class_id: 'r001', student: '김하늘', status: '출석' }],
        prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지' }], hw: [] });
      const p2 = c2.page, s2 = c2.st, last = k => s2.writes.filter(x => /hwcheck_records/.test(x.u) && x.body[0].token === k).pop();
      await p2.evaluate(() => { window.__crWkFrom = '2000-01-01'; });
      await openCard(p2, '고2 가');
      const A = 'wkly shueguk 고2 1호 · DAY01', B = 'wkly shueguk 고2 1호 · DAY02';
      const ip = await p2.evaluate(([A, B]) => { CR.sf = {}; CR.names.forEach(x => { CR.sf[x.stu.code] = [{ code: A, sub: x.p === '박보검' ? { got: 5, total: 5 } : null }, { code: B, sub: null }]; }); crRender(); return CR.names.map(x => x.p).indexOf('박보검'); }, [A, B]);
      await p2.evaluate(i => document.querySelector('.cr-card[data-i="' + i + '"] .cr-task.wk').querySelectorAll('.cr-lvp')[2].click(), ip);
      await p2.waitForTimeout(1100);
      let v = last('k-park').body[0];
      ok('주간지만 눌러도 안 낸 H WORK 는 미제출로 — (2 + 낸 과제 2) ÷ 5 = 80%', v.pct === 80 && v.missing === false && v.missing_items.join() === B, JSON.stringify(v));
      const q = await p2.evaluate(i => { const c = document.querySelector('.cr-card[data-i="' + i + '"]'); return { b: c.querySelectorAll('.cr-tmiss').length, pct: c.querySelector('.cr-pct').textContent }; }, ip);
      ok('미제출로 계산된 H WORK 에도 [미제출] 버튼 없음 · 화면 80%', q.b === 1 && /80%/.test(q.pct), JSON.stringify(q));
      await p2.click('#cr-save'); await p2.waitForTimeout(1300);
      v = last('k-kim').body[0];
      ok('손대지 않은 학생도 [저장] 때 주간지·H WORK 미제출로 — 전체 미제출(정해 둔 코멘트)은 아님', v.pct === 0 && v.missing === false && v.missing_items.join('|') === '주간지 제출|' + A + '|' + B, JSON.stringify(v));
      const n0 = s2.writes.filter(x => /hwcheck_records/.test(x.u)).length;
      await p2.evaluate(i => { CR.sf[CR.names[i].stu.code][1].sub = { got: 1, total: 2 }; crRender(); }, ip);
      await p2.click('#cr-save'); await p2.waitForTimeout(1300);
      v = last('k-park').body[0];
      ok('뒤늦게 내면 다시 [저장]할 때 100%로, 바뀐 학생만 다시 저장', v.pct === 100 && !v.missing_items.length && s2.writes.filter(x => /hwcheck_records/.test(x.u)).length === n0 + 1, JSON.stringify(v));
      await p2.evaluate(i => crMiss(i), ip); await p2.waitForTimeout(1100);
      v = last('k-park').body[0];
      ok('[전체 미제출]은 선생님이 누른 대로 유지(자동 계산이 덮지 않음)', v.missing === true && v.pct === 0, JSON.stringify(v));
      await c2.ctx.close();
    }
    await page.evaluate(i => document.querySelector('.cr-card[data-i="' + i + '"]').querySelectorAll('.cr-task')[1].querySelector('.cr-tmiss').click(), iP);
    await page.waitForTimeout(1200);
    w = st.writes.filter(x => /hwcheck_records/.test(x.u) && x.body[0].token === 'k-park').pop();
    ok('과제 [미제출] → missing_items 에 그 과제 · % = (주간지 1 + 낸 과제 0) ÷ 3 = 33', w && (w.body[0].missing_items || []).includes('관동별곡 학습지') && w.body[0].pct === 33 && w.body[0].missing === false, JSON.stringify(w && w.body[0]));
    await page.evaluate(i => document.querySelector('.cr-card[data-i="' + i + '"]').querySelectorAll('.cr-task')[1].querySelector('.cr-tmiss').click(), iP);
    await page.waitForTimeout(1200);
    await page.click('#cr-save');
    await page.waitForTimeout(1500);
    w = st.writes.filter(x => /hwcheck_records/.test(x.u) && x.body[0].token === 'k-kim').pop();
    ok('안 누른 김하늘은 [저장] 때 주간지 미제출로 저장(다른 과제는 미검사 그대로)', w && JSON.stringify(w.body[0].missing_items) === '["주간지 제출"]' && Object.keys(w.body[0].scores).length === 0 && w.body[0].missing === false, JSON.stringify(w && w.body[0]));
    r = await page.evaluate(() => { CR_PV.i = CR.names.map(x => x.p).indexOf('박보검'); return rcHwTable({ items: [{ name: '주간지 제출 (주간지 검사)', score: 2, max: 2 }, { name: 'A (학습량)', score: 5, max: 5 }], missing_items: [] }, rcHwTasks({ items: [{ name: '주간지 제출 (주간지 검사)', score: 2, max: 2 }, { name: 'A (학습량)', score: 5, max: 5 }], missing_items: [] }), {}); });
    ok('리포트 카드 표 — 주간지 제출 줄이 맨 위 · 매우 잘함', /rc-tr perf wk[^]*매우 잘함[^]*A/.test(r), r);
    r = await page.evaluate(() => rcHwTable({ items: [], missing_items: ['주간지 제출'] }, rcHwTasks({ items: [], missing_items: ['주간지 제출'] }), {}));
    ok('리포트 카드 표 — 안 누른 주간지는 미제출 한 줄', /주간지 제출[^]*미제출/.test(r) && !/학습량/.test(r), r);
    await ctx.close();
    ({ ctx, page, st } = await ctxOf({ book: '정규', rows: [row('r090', '중2 가', '은지', '최다은')], att: [{ class_id: 'r090', student: '최다은', status: '출석' }],
      prev: [{ class_id: 'r090', ymd: LASTWK, homework: '문법 학습지' }], hw: [] }));
    await page.evaluate(() => { window.__crWkFrom = '2000-01-01'; });
    await openCard(page, '중2 가');
    r = await names();
    ok('중2는 주간지 제출 없음', r.length === 1 && r[0].join('|') === '문법 학습지', JSON.stringify(r));
    await ctx.close();
    ({ ctx, page, st } = await ctxOf({ book: '정규', rows: [row('r001', '고2 가', '지원', '박보검')], att: [{ class_id: 'r001', student: '박보검', status: '출석' }],
      prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지' }], hw: [] }));
    await openCard(page, '고2 가');
    r = await names();
    ok('12/23 전 수업에는 주간지 제출 없음', r[0].join('|') === '관동별곡 학습지', JSON.stringify(r));
    await ctx.close();
  }

  // ⑦ 수업 태도 3단계 알약(2026-10-01) — 누르면 comments.__태도 로 저장, 다시 누르면 지움
  ({ ctx, page, st } = await ctxOf({ book: '정규', rows: [row('r001', '고2 가', '지원', '박보검 김하늘')], att: [{ class_id: 'r001', student: '박보검', status: '출석' }] }));
  await openCard(page, '고2 가');
  r = await page.evaluate(() => [...document.querySelectorAll('.cr-card')].map(c => [...c.querySelectorAll('.cr-attp')].map(x => x.textContent).join('|')));
  ok('학생마다 태도 알약 3개', r.length === 2 && r.every(x => x === '매우 좋음|좋음|노력 필요'), JSON.stringify(r));
  ok('코멘트 칸 안내 — 학생 페이지에 보여요', await page.$eval('.cr-card input[id^="cr-c-"]', e => /학생 페이지에 보여요/.test(e.placeholder)));
  const iA = await page.evaluate(() => CR.names.map(x => x.p).indexOf('박보검'));
  const iB = await page.evaluate(() => CR.names.map(x => x.p).indexOf('김하늘'));
  await page.fill('#cr-prog', '태도 저장 전에 쓰던 진도');
  await page.click(`[data-att="${iA}"][data-lv="0"]`);
  await page.click(`[data-att="${iB}"][data-lv="2"]`);
  await page.waitForFunction(() => /수업 태도를 저장했어요/.test(document.getElementById('cr-msg').textContent), null, { timeout: 6000 });
  let aw = st.writes.filter(w => /class_notes/.test(w.u));
  ok('두 번 눌러도 한 번에 저장(0.7초 모음)', aw.length === 1, aw.length);
  aw = aw.pop();
  ok('comments.__태도 = {박보검: 매우 좋음, 김하늘: 노력 필요} + 진도도 함께', aw && aw.body[0].comments['__태도']['박보검'] === '매우 좋음' && aw.body[0].comments['__태도']['김하늘'] === '노력 필요' &&
     aw.body[0].progress === '태도 저장 전에 쓰던 진도' && !aw.body[0].report_status, JSON.stringify(aw && aw.body));
  r = await page.evaluate(i => ({ on: document.querySelector(`[data-att="${i}"].on`).textContent, prog: document.getElementById('cr-prog').value }), iA);
  ok('고른 알약 표시·쓰던 진도 유지', r.on === '매우 좋음' && r.prog === '태도 저장 전에 쓰던 진도', JSON.stringify(r));
  await page.click(`[data-att="${iA}"][data-lv="0"]`);
  await page.waitForFunction(n => document.querySelectorAll('.cr-attp.on').length === 1, null, { timeout: 3000 });
  await page.waitForTimeout(1200);
  aw = st.writes.filter(w => /class_notes/.test(w.u)).pop();
  ok('같은 알약을 다시 누르면 지운다', !aw.body[0].comments['__태도']['박보검'] && aw.body[0].comments['__태도']['김하늘'] === '노력 필요', JSON.stringify(aw.body[0].comments));
  await page.click(`[data-att="${iA}"][data-lv="1"]`);
  await page.evaluate(() => crClose());
  await page.waitForTimeout(800);
  aw = st.writes.filter(w => /class_notes/.test(w.u)).pop();
  ok('창을 바로 닫아도 태도가 저장된다', aw.body[0].comments['__태도']['박보검'] === '좋음', JSON.stringify(aw.body[0].comments));
  await ctx.close();

  // ⑦-2 039 적용 전(missing_items 열 없음) — 한 번 실패하면 열을 빼고 다시 저장, 점수는 남는다
  ({ ctx, page, st } = await ctxOf({ book: '정규', noMissCol: true, rows: [row('r001', '고2 가', '지원', '박보검')], att: [{ class_id: 'r001', student: '박보검', status: '출석' }],
    prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지\n오답 노트' }] }));
  await openCard(page, '고2 가');
  await page.click('[data-tmiss="0|1"]');
  await page.waitForFunction(() => /저장됨/.test((document.getElementById('cr-dot-0') || {}).textContent || ''), null, { timeout: 6000 });
  let hw3 = st.writes.filter(w => /hwcheck_records/.test(w.u));
  ok('열이 없으면 빼고 다시 저장(점수 0·missing 거짓)·안내', hw3.length === 2 && !('missing_items' in hw3[1].body[0]) && hw3[1].body[0].scores['오답 노트 (채점)'] === 0 &&
     /039/.test(await page.$eval('#cr-msg', e => e.textContent)), JSON.stringify(hw3.map(w => w.body[0])));
  await ctx.close();

  // ⑦-3 학생별 리포트 미리보기 — 저장 전 입력값으로 학습 이력 카드를 그린다
  ({ ctx, page, st } = await ctxOf({ book: '정규', rows: [row('r001', '고2 가', '지원', '박보검 김하늘 최다은')],
    att: [{ class_id: 'r001', student: '박보검', status: '출석' }, { class_id: 'r001', student: '김하늘', status: '지각' }],
    prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지\n오답 노트' }] }));
  await openCard(page, '고2 가');
  const iP2 = await page.evaluate(() => CR.names.map(x => x.p).indexOf('박보검'));
  await page.fill('#cr-prog', '「사미인곡」 정리');
  await page.fill('#cr-task', '비교 학습지 1장');
  await page.fill('#cr-c-' + iP2, '집중이 좋았어요');
  await page.click(`[data-att="${iP2}"][data-lv="0"]`);
  await page.click(`[data-star="${iP2}|0|5"]`);
  await page.click(`[data-tmiss="${iP2}|1"]`);
  const wBefore = st.writes.length;
  await page.click(`[data-pv="${iP2}"]`);
  r = await page.evaluate(() => ({ open: !document.getElementById('crpv').hidden, t: document.getElementById('crpv-box').textContent,
    z: +getComputedStyle(document.getElementById('crpv')).zIndex }));
  ok('카드의 [리포트 미리보기] → 그 학생 카드(진도·과제·태도·코멘트·과제 검사·과제별 미제출)', r.open && /박보검/.test(r.t) && /사미인곡/.test(r.t) && /비교 학습지 1장/.test(r.t) &&
     /수업 태도 ?매우 좋음/.test(r.t) && /집중이 좋았어요/.test(r.t) && /관동별곡 학습지5\/5/.test(r.t) && /오답 노트미제출/.test(r.t) && /과제 검사23%2건 중 1건 미제출/.test(r.t) && r.z > 81, r.t);
  ok('과제 검사 % 아래 안내 한 줄(무엇을 다 하면 100%인지)', /채점·학습 분석·오답 분석을 '완벽'으로 마치면 100%예요/.test(r.t), r.t);
  await page.waitForTimeout(900);
  ok('미리보기는 리포트를 요청하지 않는다', !st.gas.some(g => g.action === 'editReqAdd') && st.writes.slice(wBefore).every(w => !w.body || !w.body[0] || !w.body[0].report_status));
  await page.keyboard.press('Escape');
  ok('Esc → 미리보기만 닫힘(창은 그대로)', await page.evaluate(() => document.getElementById('crpv').hidden && !document.getElementById('crpanel').hidden));
  await page.click('#cr-pv');
  r = await page.evaluate(() => document.getElementById('crpv-box').textContent);
  ok('아래 [미리보기] → 첫 학생부터 · 1 / 3명', /1 \/ 3명/.test(r), r);
  const iC = await page.evaluate(() => CR.names.map(x => x.p).indexOf('최다은'));
  await page.evaluate(i => crPvOpen(i), iC);
  r = await page.evaluate(() => document.getElementById('crpv-box').textContent);
  ok('출석 미체크 학생은 "리포트에서 빠져요" 안내', /출석을 체크하지 않아/.test(r) && /최다은/.test(r), r);
  await page.click('.crpv-nav button[aria-label="앞 학생"]');
  r = await page.evaluate(() => document.querySelector('.crpv-nav b').textContent);
  ok('‹ 로 앞 학생', !/최다은/.test(r), r);
  await page.evaluate(() => crClose());
  ok('창을 닫으면 미리보기도 닫힘', await page.evaluate(() => document.getElementById('crpv').hidden));
  await ctx.close();

  // ⑦-5 1회 이동해 온 학생 — 원래 반이 이번 주에 낸 과제(다음 주 몫)는 검사하지 않는다(2026-10-02 민서연 고3파이널A → B)
  {
    const thisWk = PREVWED < TODAYSTR ? PREVWED : TODAYSTR;
    const B = row('n029', '고3파이널B', '슈', '박보검');
    const A = Object.assign(row('n015', '고3파이널A', '슈', '최다은'), { start_time: '2:00', end_time: '3:30' });
    const mv = [{ id: 9, kind: '1회', at: new Date().toISOString(), apply_date: TODAYSTR, student: '최다은', from_class_id: 'n015', to_class_id: 'n029', reason: '개인 사정', book: '내신' }];
    const names = () => page.evaluate(() => { const o = {}; CR.names.forEach((x, i) => { o[x.p] = [...document.querySelectorAll('.cr-card[data-i="' + i + '"] .cr-tname')].map(e => e.textContent); }); return o; });
    ({ ctx, page, st } = await ctxOf({ book: '내신', rows: [B, A], att: [], log: mv,
      prev: [{ class_id: 'n015', ymd: LASTWK, homework: 'A 지난주 과제' }, { class_id: 'n015', ymd: thisWk, homework: 'A 다음 주 과제' }] }));
    await openCard(page, '고3파이널B');
    r = await names();
    ok('1회 이동 학생: 원래 반의 이번 주 과제는 빼고 지난주 과제로', JSON.stringify(r['최다은']) === '["A 지난주 과제"]', JSON.stringify(r));
    await ctx.close();
    ({ ctx, page, st } = await ctxOf({ book: '내신', rows: [B, A], att: [], log: mv,
      prev: [{ class_id: 'n015', ymd: thisWk, homework: 'A 다음 주 과제' }] }));
    await openCard(page, '고3파이널B');
    r = await names();
    ok('1회 이동 학생: 원래 반 지난주 기록이 없으면 다음 주 과제를 가져오지 않는다', JSON.stringify(r['최다은']) === '[]', JSON.stringify(r));
    await ctx.close();
  }

  // ⑦-4 학생마다 과제 + 정규 1회 이동 학생은 원래 반 과제(2026-10-01 원장님)
  ({ ctx, page, st } = await ctxOf({ book: '정규',
    rows: [row('r001', '고2 가', '지원', '박보검 김하늘'), Object.assign(row('r002', '고2 가', '은지', '최다은'), { start_time: '7:30', end_time: '9:00' })],
    att: [{ class_id: 'r001', student: '박보검', status: '출석' }, { class_id: 'r001', student: '최다은', status: '출석' }],
    log: [{ id: 9, kind: '1회', at: new Date().toISOString(), apply_date: TODAYSTR, student: '최다은', from_class_id: 'r002', to_class_id: 'r001', reason: '개인 사정', book: '정규' }],
    prev: [{ class_id: 'r001', ymd: LASTWK, homework: '반 과제 A', comments: { '__개별과제': { '박보검': '오답 노트 다시 쓰기' } } },
           { class_id: 'r002', ymd: LASTWK, homework: '원래 반 과제 B' }] }));
  await openCard(page, '고2 가');
  r = await page.evaluate(() => { const o = {}; CR.names.forEach((x, i) => { o[x.p] = [...document.querySelectorAll('.cr-card[data-i="' + i + '"] .cr-tname')].map(e => e.textContent); }); return o; });
  ok('지난주 박보검에게만 준 과제는 박보검 검사 목록에만', JSON.stringify(r['박보검']) === '["반 과제 A","오답 노트 다시 쓰기"]' && JSON.stringify(r['김하늘']) === '["반 과제 A"]', JSON.stringify(r));
  ok('정규 1회 이동해 온 최다은은 원래 반(r002) 과제로 검사', JSON.stringify(r['최다은']) === '["원래 반 과제 B"]', JSON.stringify(r));
  ok('지난 과제 조회에 원래 반 ID도 포함', (st.srcGets || []).some(u => /"r002"/.test(u) && /"r001"/.test(u)), JSON.stringify(st.srcGets));
  const iK = await page.evaluate(() => CR.names.map(x => x.p).indexOf('김하늘'));
  await page.fill('#cr-prog', '진도');
  await page.fill('#cr-task', '비교 학습지 1장');
  await page.fill('#cr-ih-' + iK, '서술형 3문항 다시 쓰기\n\n어휘 정리');
  await page.click('#cr-save');
  await page.waitForFunction(() => /저장했어요/.test(document.getElementById('cr-msg').textContent), null, { timeout: 8000 });
  let nw4 = st.writes.filter(w => /class_notes/.test(w.u)).pop();
  ok('이 학생만 과제 → comments.__개별과제(빈 줄 정리, 그 학생만)', nw4 && JSON.stringify(nw4.body[0].comments['__개별과제']) === JSON.stringify({ '김하늘': '서술형 3문항 다시 쓰기\n어휘 정리' }) && nw4.body[0].homework === '비교 학습지 1장', JSON.stringify(nw4 && nw4.body[0].comments));
  await page.evaluate(i => crPvOpen(i), iK);
  r = await page.evaluate(() => [...document.querySelectorAll('#crpv-box li')].map(e => e.textContent));
  ok('미리보기 과제 = 반 과제 + 그 학생 과제', JSON.stringify(r) === '["비교 학습지 1장","서술형 3문항 다시 쓰기","어휘 정리"]', JSON.stringify(r));
  await page.evaluate(() => crPvClose());
  await page.fill('#cr-ih-' + iK, '');
  await page.click('#cr-save');
  await page.waitForTimeout(800);
  nw4 = st.writes.filter(w => /class_notes/.test(w.u)).pop();
  ok('비우면 개별 과제 키가 사라진다', nw4 && !('__개별과제' in nw4.body[0].comments), JSON.stringify(nw4 && nw4.body[0].comments));
  await ctx.close();

  // ⑧ 학생 페이지 — 학습 이력(039 class_history)
  const B = (o) => o;
  const HIST = [
    { ymd: '2026-09-30', book: '정규', part: '가', cls: '고2 가', teacher: '지원', time: '수 5:30~7:00', body: B({ attend: '출석', attitude: '매우 좋음',
      summary: '「사미인곡」의 표현상 특징을 정리했습니다.', units: [], homework: ['비교 학습지 1장', '오답 노트'],
      hw: { items: [{ name: '관동별곡 학습지 (학습량)', score: 5, max: 5 }, { name: '관동별곡 학습지 (깊이)', score: 4, max: 5 }, { name: '관동별곡 학습지 (채점)', score: 1, max: 2 }, { name: '오답 노트 (학습량)', score: 0, max: 5 }, { name: '오답 노트 (깊이)', score: 0, max: 5 }],
            pct: 45, missing: false, missing_items: ['오답 노트'], text: '학습지는 충실히 해 왔고 오답 노트는 제출하지 않았습니다.' },
      comment: '집중이 좋았습니다.' }) },
    { ymd: '2026-09-28', book: '정규', part: '나', cls: '고2 나', teacher: '현지', time: '월 5:30~7:00', body: B({ attend: '결석', attend_note: '가족 행사로 결석했습니다.',
      summary: '이번 수업에서는 「속미인곡」을 다뤘습니다.', hw: { items: [], pct: 0, missing: true, text: '' }, comment: '박보검 친구는 과제 제출을 하지 않았습니다!!!!',
      // 2026-11-27: 받은 날 열쇠는 선생님 원문(homework_raw) — 다듬은 문장(homework)은 검사 항목 이름과 달라 주차가 안 붙었다
      homework: ['「관동별곡」 학습지를 풀어 옵니다.'], homework_raw: ['관동별곡 학습지'] }) },
    // 이 규칙 전에 공개된 진도 수업 리포트(0%·전체 미제출)도 학생 화면에서는 안내 문장으로(2026-10-28)
    { ymd: '2026-08-29', book: '내신', part: '진도', cls: '고2 화정A', teacher: '주혜', time: '토 2:00~4:00', body: B({ attend: '지각', attitude: '노력 필요', units: ['사미인곡'],
      hw: { items: [{ name: '과제 (학습량)', score: 0, max: 5 }], pct: 0, missing: true, missing_items: ['과제'], text: '' } }) },
  ];
  const OLD = [{ ymd: '2026-08-20', book: '정규', part: '가', cls: '고2 가', teacher: '지원', time: '목 5:30~7:00', body: { attend: '출석', summary: '옛 수업',
    hw: { items: [{ name: '독서 학습지 (학습량)', score: 5, max: 5 }, { name: '독서 학습지 (채점)', score: 2, max: 2 }, { name: '독서 학습지 (학습 분석)', score: 2, max: 2 }, { name: '독서 학습지 (오답 분석)', score: 2, max: 2 }],
          pct: 100, missing: false, missing_items: [], text: '모든 과제를 완벽하게 했습니다.' } } }];
  const AH = [
    { ymd: '2026-09-30', book: '정규', class_id: 'r010', cls: '고2 가', day: '수', time: '5:30', status: '출석', makeup: null },
    { ymd: '2026-09-28', book: '정규', class_id: 'r011', cls: '고2 나', day: '월', time: '5:30', status: '결석', makeup: false },
    { ymd: '2026-09-26', book: '내신', class_id: 'n050', cls: '고2 확인', day: '토', time: '4:00', status: '지각', makeup: null },
    { ymd: '2026-08-29', book: '내신', class_id: 'w260829a', cls: '', day: '', time: '', status: '결석', makeup: true },
  ];
  const AH_OLD = [{ ymd: '2026-08-20', book: '정규', class_id: 'r010', cls: '고2 가', day: '목', time: '5:30', status: '출석', makeup: null }];
  const acalls = [];
  const c3 = await b.newContext();
  const hp = await c3.newPage();
  const hcalls = [];
  hp.on('pageerror', e => { perr++; console.log('  ✗ pageerror(s.html 학습 이력)', e.message); });
  await hp.route('**/*', rt => {
    const u = rt.request().url();
    const j = (o, stt) => rt.fulfill({ status: stt || 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.startsWith('http://127.0.0.1:' + port)) return rt.continue();
    if (/\/rpc\/class_history/.test(u)){ const p = JSON.parse(rt.request().postData()).p; hcalls.push(p);
      if (p.key !== 'abc') return j({ ok: false, error: 'no_student' });
      return j(p.before ? { ok: true, items: OLD, more: false } : { ok: true, items: HIST, more: true }); }
    if (/\/rpc\/attendance_history/.test(u)){ const p = JSON.parse(rt.request().postData()).p; acalls.push(p);
      return j(p.before ? { ok: true, items: AH_OLD, more: false, counts: { 출석: 2, 지각: 1, 결석: 2 } } : { ok: true, items: AH, more: true, counts: { 출석: 2, 지각: 1, 결석: 2 } }); }
    if (/\/rpc\//.test(u)) return j({ error: 'nope' }, 500);
    if (/supabase/.test(u)) return rt.fulfill({ status: 204, body: '' });
    if (/script\.google/.test(u)){
      const q = new URL(u).searchParams;
      if (q.get('key')) return j({ result: 'success', info: { name: '박보검', id: '30000001', school: '화정고', grade: '2026 고등 2학년', teacher: '주혜', enrolled: '재원', classA: '수 5:30', classB: '' },
        authed: false, examCount: 0, notices: [], homework: [], analyses: [], clinic: null, stars: { total: 3 }, mockGates: { grades: [], open: false }, clinicEligible: false, vocaTaken: false, mockSignups: [] });
      return j({ result: 'success' });
    }
    return rt.fulfill({ status: 204, body: '' });
  });
  await hp.goto('http://127.0.0.1:' + port + '/s.html?key=abc', { waitUntil: 'domcontentloaded' });
  await hp.waitForFunction(() => /수업 리포트최근/.test((document.getElementById('menu') || {}).textContent || ''), null, { timeout: 15000 });
  r = await hp.evaluate(() => { const c = [...document.querySelectorAll('#menu .card')].find(x => /수업 리포트/.test(x.textContent)); return c && c.textContent; });
  ok('수업 리포트 카드는 알려드립니다 바로 다음', await hp.evaluate(() => { const t = [...document.querySelectorAll('#menu .card h3')].map(x => x.textContent); return t.indexOf('수업 리포트') === t.indexOf('알려드립니다') + 1; }));
  ok('허브 카드 — 수업 리포트 · 최근 수업', /최근 9\/30 \(수\) · 가 수업/.test(r), r);
  ok('본인 확인은 접근코드', hcalls.length >= 1 && hcalls[0].key === 'abc' && !hcalls[0].before, JSON.stringify(hcalls));
  await hp.evaluate(() => openLearnHist());
  await hp.waitForSelector('#lhList .rc', { timeout: 8000 });
  r = await hp.evaluate(() => ({ sum: [...document.querySelectorAll('.lh-sum > div')].map(x => x.textContent), months: [...document.querySelectorAll('.lh-month')].map(x => x.textContent),
    items: [...document.querySelectorAll('.rc')].map(x => x.textContent), tags: [...document.querySelectorAll('.lh-tag')].map(x => x.className + ':' + x.textContent),
    li: [...document.querySelectorAll('.rc')][0].querySelectorAll('li').length, more: !!document.getElementById('lhMoreBtn') }));
  ok('요약 — 수업 3 · 출석·지각 2 · 과제 검사 평균 23% · 매우 좋음 1', r.sum.join('/') === '3수업 리포트/2출석·지각/23%과제 검사 평균/1태도 매우 좋음', JSON.stringify(r.sum));
  ok('주간 리포트 카드·화면은 없다(수업 리포트로 합침)', await hp.evaluate(() => !document.getElementById('crView') && ![...document.querySelectorAll('#menu .card')].some(x => /주간 리포트/.test(x.textContent))));
  ok('달별 묶음 — 9월·8월', r.months.join('|') === '2026년 9월|2026년 8월', JSON.stringify(r.months));
  ok('9/30 — 날짜·가 수업·반·선생님·출석·태도·클로슈가 쓴 내용·과제 2줄·과제 검사 문장·코멘트', /9\/30수/.test(r.items[0]) && /가 수업/.test(r.items[0]) && /고2 가 · 지원T/.test(r.items[0]) && /출석/.test(r.items[0]) &&
     /수업 태도 ?매우 좋음/.test(r.items[0]) && /표현상 특징을 정리했습니다/.test(r.items[0]) && r.li === 2 && /과제 검사45%2건 중 1건 미제출/.test(r.items[0]) && /관동별곡 학습지깊이 4\/55\/5일부함——(\d+\/\d+|\d+주차)?오답 노트미제출/.test(r.items[0]) && /이번주 과제 검사과제학습량채점학습 분석오답 분석/.test(r.items[0]) &&
     /충실히 해 왔고/.test(r.items[0]) && /집중이 좋았습니다/.test(r.items[0]), r.items[0]);
  ok('수업 태도 타일 — 매우 좋음 · 노력 필요', /수업 태도매우 좋음/.test(r.items[0]) && r.items.some(t => /수업 태도노력 필요/.test(t)), JSON.stringify(r.items.map(t => t.slice(0, 60))));
  ok('9/28 — 결석·결석 안내·전체 미제출·정해 둔 코멘트, 태도 없으면 줄도 없음', /결석/.test(r.items[1]) && /가족 행사로/.test(r.items[1]) && /미제출/.test(r.items[1]) && !/수업 태도/.test(r.items[1]) &&
     /박보검 친구는 과제 제출을 하지 않았습니다!!!!/.test(r.items[1]), r.items[1]);
  ok('8/29 내신 진도 — 수업 진도 타일·과제 검사 없음은 "내신대비 기간에는 확인 수업에서 과제 검사를 진행합니다…"(2026-10-28 원장님 문장, 학부모님 오해 방지)',
     /진도 수업/.test(r.items[2]) && /수업 진도사미인곡/.test(r.items[2]) && /내신대비 기간에는 확인 수업에서 과제 검사를 진행합니다\. 이번 정규 수업에서는 과제 기록이 없습니다\./.test(r.items[2]) && !/확인할 것이 없습니다/.test(r.items[2]) && /확인 수업에서/.test(r.items[2]) && !/%/.test(r.items[2]) && !/미제출/.test(r.items[2]), r.items[2]);
  ok('9/30 과제 검사의 관동별곡 학습지에 받은 날(9/28, 9/28 리포트의 선생님 원문 homework_raw 로 찾음) 알약', /9\/28관동별곡 학습지/.test(r.items[0]), r.items[0]);
  ok('"숙제"라는 말이 없다', !r.items.some(t => /숙제/.test(t)));
  ok('100% 아닌 수업에는 별 +1 표시·효과가 없다', await hp.evaluate(() => !document.querySelector('.lh-star1') && !document.querySelector('.rc-star1') && !document.querySelector('.lh-sb')));
  await hp.click('#lhMoreBtn');
  await hp.waitForFunction(() => document.querySelectorAll('.rc').length === 4, null, { timeout: 5000 });
  await hp.waitForTimeout(400);
  r = await hp.evaluate(() => ({ chip: [...document.querySelectorAll('.lh-star1')].map(x => x.textContent + (x.classList.contains('popin') ? '/pop' : '')),
    box: (document.querySelector('.rc-star1') || {}).textContent || '', layer: document.querySelectorAll('.lh-sb i').length, plus: (document.querySelector('.lh-sb b') || {}).textContent || '',
    seen: JSON.parse(localStorage.getItem('lh_star_seen') || '[]') }));
  ok('과제 검사 100% 수업 — 머리에 "★ 별 +1"(팡) · 과제 검사 상자에 "슈퍼스타 별 +1" · 금색 별 12개와 "★ +1"이 떠오름 · 본 것으로 기억',
     r.chip.join() === '★ 별 +1/pop' && /슈퍼스타 별 \+1/.test(r.box) && r.layer === 12 && r.plus === '★ +1' && r.seen.length === 1 && /2026-08-20/.test(r.seen[0]), JSON.stringify(r));
  await hp.waitForTimeout(1900);
  await hp.evaluate(() => lhRender());
  await hp.waitForTimeout(400);
  ok('이미 본 별은 다시 그려도 효과가 다시 나오지 않는다', await hp.evaluate(() => !document.querySelector('.lh-sb') && !document.querySelector('.lh-star1.popin') && !!document.querySelector('.lh-star1')));
  ok('[지난 수업 더 보기] — before=마지막 날짜로 이어 받고 버튼이 사라진다', hcalls.some(p => p.before === '2026-08-29') && !(await hp.$('#lhMoreBtn')), JSON.stringify(hcalls));
  // ⑧-1 출석 기록 탭(041 attendance_history — 사용자 "학습이력에 출석 지각 내역도 기록하고 싶어요")
  ok('탭 두 개 — 수업 리포트(선택)·출석 기록', await hp.evaluate(() => [...document.querySelectorAll('#lhTabs button')].map(x => x.textContent + (x.classList.contains('on') ? '*' : '')).join('|') === '수업 리포트*|출석 기록'));
  await hp.click('#lhTabs button[data-t="att"]');
  await hp.waitForSelector('.ah-row', { timeout: 5000 });
  r = await hp.evaluate(() => ({ sum: [...document.querySelectorAll('.lh-sum > div')].map(x => x.textContent), rows: [...document.querySelectorAll('.ah-row')].map(x => x.textContent),
    chips: [...document.querySelectorAll('.ah-row .crp-at')].map(x => x.className), months: [...document.querySelectorAll('.lh-month')].map(x => x.textContent),
    note: (document.querySelector('.ah-note') || {}).textContent || '', items: document.querySelectorAll('.rc').length, more: !!document.getElementById('ahMoreBtn') }));
  ok('출석 기록 요약 — 출석 2 · 지각 1 · 결석 2 · 출석률 60%', r.sum.join('/') === '2출석/1지각/2결석/60%출석률', JSON.stringify(r.sum));
  ok('줄마다 날짜·시간·반·상태 칩(내신 표시·지운 반은 "수업")', r.rows.length === 4 && /^9\/30 \(수\)5:30고2 가출석$/.test(r.rows[0]) && /4:00고2 확인내신지각/.test(r.rows[2]) && /^8\/29 \(토\)수업내신/.test(r.rows[3]) &&
     r.chips.join() === 'crp-at ok,crp-at abs,crp-at late,crp-at abs' && r.items === 0, JSON.stringify(r.rows));
  ok('결석은 보충 전/보충 완료 표시', /보충 전결석/.test(r.rows[1]) && /보충 완료결석/.test(r.rows[3]), JSON.stringify(r.rows));
  ok('달별 묶음·안내 문구·더 보기 버튼', r.months.join('|') === '2026년 9월|2026년 8월' && /선생님이 수업 시간표에 기록한 그대로/.test(r.note) && r.more, JSON.stringify(r));
  r = await hp.evaluate(() => ({ n: [...document.querySelectorAll('.lh-month.ahm')].map(x => x.getAttribute('data-n')), sat: !!document.querySelector('.ah-row .d.sat'),
    bar: (document.querySelector('.ah-sum .k-rate .bar i') || {}).style?.width, tm: document.querySelectorAll('.ah-row .c .tm').length, bk: document.querySelectorAll('.ah-row .c .bk').length,
    chip: [...document.querySelectorAll('.ah-chips button')].map(x => x.textContent).join('|') }));
  ok('디자인 — 달마다 n회·토요일 색·출석률 막대·시간 알약·내신 꼬리표·거르기 개수', r.n.join() === '3회,1회' && r.sat && r.bar === '60%' && r.tm === 3 && r.bk === 2 && r.chip === '전체|지각만1|결석만2', JSON.stringify(r));
  if (SHOT){ await hp.setViewportSize({ width: 420, height: 900 }); await shot(hp, '8-출석기록'); await hp.setViewportSize({ width: 1100, height: 900 }); }
  await hp.click('.ah-chips button:nth-child(2)');
  r = await hp.evaluate(() => [...document.querySelectorAll('.ah-row')].map(x => x.textContent));
  ok('[지각만] 거르기', r.length === 1 && /고2 확인/.test(r[0]), JSON.stringify(r));
  await hp.click('.ah-chips button:nth-child(1)');
  await hp.click('#ahMoreBtn');
  await hp.waitForFunction(() => document.querySelectorAll('.ah-row').length === 5, null, { timeout: 5000 });
  ok('[지난 기록 더 보기] — before=마지막 날짜, 버튼 사라짐', acalls.some(p => p.before === '2026-08-29' && p.key === 'abc') && !(await hp.$('#ahMoreBtn')), JSON.stringify(acalls));
  ok('고른 탭을 기억', await hp.evaluate(() => sessionStorage.getItem('lh_tab') === 'att'));
  await hp.click('#lhTabs button[data-t="rep"]');
  ok('수업 리포트 탭으로 돌아오면 카드가 다시 보인다', await hp.evaluate(() => document.querySelectorAll('.rc').length === 4 && !document.querySelector('.ah-row')));
  await hp.evaluate(() => closeLearnHist());
  ok('닫으면 허브로', await hp.evaluate(() => document.getElementById('lhView').style.display === 'none' && document.getElementById('hubView').style.display !== 'none'));
  await c3.close();

  // ⑧-2 공개된 리포트가 없으면 같은 자리에 비활성 카드
  {
    const c4 = await b.newContext(), ep = await c4.newPage();
    ep.on('pageerror', e => { perr++; console.log('  ✗ pageerror(s.html 빈 수업 리포트)', e.message); });
    await ep.route('**/*', rt => {
      const u = rt.request().url();
      const j = (o, stt) => rt.fulfill({ status: stt || 200, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.startsWith('http://127.0.0.1:' + port)) return rt.continue();
      if (/\/rpc\/class_history/.test(u)) return j({ ok: true, items: [], more: false });
      if (/\/rpc\//.test(u)) return j({ error: 'nope' }, 500);
      if (/supabase/.test(u)) return rt.fulfill({ status: 204, body: '' });
      if (/script\.google/.test(u) && new URL(u).searchParams.get('key')) return j({ result: 'success', info: { name: '박보검', id: '30000001', school: '화정고', grade: '2026 고등 2학년', teacher: '주혜', enrolled: '재원' },
        authed: false, examCount: 0, notices: [], homework: [], analyses: [], clinic: null, stars: { total: 3 }, mockGates: { grades: [], open: false }, clinicEligible: false, vocaTaken: false, mockSignups: [] });
      return /script\.google/.test(u) ? j({ result: 'success' }) : rt.fulfill({ status: 204, body: '' });
    });
    await ep.goto('http://127.0.0.1:' + port + '/s.html?key=abc', { waitUntil: 'domcontentloaded' });
    await ep.waitForFunction(() => /아직 없음/.test((document.getElementById('menu') || {}).textContent || ''), null, { timeout: 15000 });
    r = await ep.evaluate(() => { const cs = [...document.querySelectorAll('#menu .card')], t = cs.map(x => (x.querySelector('h3') || {}).textContent);
      const c = cs[t.indexOf('수업 리포트')]; return { pos: t.indexOf('수업 리포트') - t.indexOf('알려드립니다'), tag: c.tagName, cls: c.className, txt: c.textContent }; });
    ok('리포트가 없으면 알려드립니다 다음에 비활성 카드(누를 수 없음)', r.pos === 1 && r.tag === 'DIV' && /pending/.test(r.cls) && /아직 없음/.test(r.txt), JSON.stringify(r));
    await c4.close();
  }

  // ⑧-3 리포트는 없지만 출석 기록이 있으면 카드가 열리고 출석 기록 탭부터
  {
    const c5 = await b.newContext(), ap = await c5.newPage();
    ap.on('pageerror', e => { perr++; console.log('  ✗ pageerror(s.html 출석 기록만)', e.message); });
    await ap.route('**/*', rt => {
      const u = rt.request().url();
      const j = (o, stt) => rt.fulfill({ status: stt || 200, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.startsWith('http://127.0.0.1:' + port)) return rt.continue();
      if (/\/rpc\/class_history/.test(u)) return j({ ok: true, items: [], more: false });
      if (/\/rpc\/attendance_history/.test(u)) return j({ ok: true, items: AH.slice(0, 2), more: false, counts: { 출석: 1, 지각: 0, 결석: 1 } });
      if (/\/rpc\//.test(u)) return j({ error: 'nope' }, 500);
      if (/supabase/.test(u)) return rt.fulfill({ status: 204, body: '' });
      if (/script\.google/.test(u) && new URL(u).searchParams.get('key')) return j({ result: 'success', info: { name: '박보검', id: '30000001', school: '화정고', grade: '2026 고등 2학년', teacher: '주혜', enrolled: '재원' },
        authed: false, examCount: 0, notices: [], homework: [], analyses: [], clinic: null, stars: { total: 3 }, mockGates: { grades: [], open: false }, clinicEligible: false, vocaTaken: false, mockSignups: [] });
      return /script\.google/.test(u) ? j({ result: 'success' }) : rt.fulfill({ status: 204, body: '' });
    });
    await ap.goto('http://127.0.0.1:' + port + '/s.html?key=abc', { waitUntil: 'domcontentloaded' });
    await ap.waitForFunction(() => /출석 기록 2회/.test((document.getElementById('menu') || {}).textContent || ''), null, { timeout: 15000 });
    r = await ap.evaluate(() => { const c = [...document.querySelectorAll('#menu .card')].find(x => /수업 리포트/.test(x.textContent)); return { tag: c.tagName, txt: c.textContent }; });
    ok('리포트 없이 출석 기록만 있으면 카드가 열린다 — "출석 기록 2회 · 최근 9/30 (수)"', r.tag === 'BUTTON' && /출석 기록 2회 · 최근 9\/30 \(수\)/.test(r.txt), JSON.stringify(r));
    await ap.evaluate(() => openLearnHist());
    await ap.waitForSelector('.ah-row', { timeout: 5000 });
    ok('열면 출석 기록 탭부터', await ap.evaluate(() => document.querySelector('#lhTabs button.on').getAttribute('data-t') === 'att' && document.querySelectorAll('.ah-row').length === 2));
    await c5.close();
  }

  // ⑧-4 중3·고3은 정규·내신 짝 반이라 출석 기록에 '내신' 표기를 붙이지 않는다(2026-10-06)
  {
    const c6 = await b.newContext(), gp = await c6.newPage();
    gp.on('pageerror', e => { perr++; console.log('  ✗ pageerror(s.html 고3 출석 기록)', e.message); });
    const G3 = [{ ymd: '2026-10-04', book: '내신', class_id: 'n015', cls: '고3파이널E', day: '일', time: '11:00', status: '출석', makeup: null },
                { ymd: '2026-08-23', book: '정규', class_id: 'r081', cls: '고3파이널E', day: '일', time: '11:00', status: '출석', makeup: null }];
    await gp.route('**/*', rt => {
      const u = rt.request().url();
      const j = (o, stt) => rt.fulfill({ status: stt || 200, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.startsWith('http://127.0.0.1:' + port)) return rt.continue();
      if (/\/rpc\/class_history/.test(u)) return j({ ok: true, items: [], more: false });
      if (/\/rpc\/attendance_history/.test(u)) return j({ ok: true, items: G3, more: false, counts: { 출석: 2, 지각: 0, 결석: 0 } });
      if (/\/rpc\//.test(u)) return j({ error: 'nope' }, 500);
      if (/supabase/.test(u)) return rt.fulfill({ status: 204, body: '' });
      if (/script\.google/.test(u) && new URL(u).searchParams.get('key')) return j({ result: 'success', info: { name: '박보검', id: '30000001', school: '화정고', grade: '2026 고등 3학년', teacher: '주혜', enrolled: '재원' },
        authed: false, examCount: 0, notices: [], homework: [], analyses: [], clinic: null, stars: { total: 3 }, mockGates: { grades: [], open: false }, clinicEligible: false, vocaTaken: false, mockSignups: [] });
      return /script\.google/.test(u) ? j({ result: 'success' }) : rt.fulfill({ status: 204, body: '' });
    });
    await gp.goto('http://127.0.0.1:' + port + '/s.html?key=abc', { waitUntil: 'domcontentloaded' });
    await gp.waitForFunction(() => /출석 기록 2회/.test((document.getElementById('menu') || {}).textContent || ''), null, { timeout: 15000 });
    await gp.evaluate(() => openLearnHist());
    await gp.waitForSelector('.ah-row', { timeout: 5000 });
    r = await gp.evaluate(() => [...document.querySelectorAll('.ah-row .c')].map(x => x.textContent));
    ok('고3 — 내신 기간 기록도 "11:00 · 고3파이널E"로만(내신 표기 없음)', r.length === 2 && r.every(t => t === '11:00고3파이널E'), JSON.stringify(r));
    await c6.close();
  }

  // ⑨ 지난 날짜 수업 — 수업 기록 보기의 [이 수업 기록하기](timetable.html?cr=시간표|반ID|날짜, 2026-10-03)
  {
    const PAST = (() => { const d = new Date(T0); d.setDate(d.getDate() - 9); return ymd(d); })();
    const PASTWED = (() => { const d = new Date(T0); d.setDate(d.getDate() - 9); d.setDate(d.getDate() - ((d.getDay() + 4) % 7)); return ymd(d); })();
    const pm = PAST.split('-'), PASTMD = (+pm[1]) + '/' + (+pm[2]);
    const c9 = await ctxOf({ book: '정규', qs: '?cr=' + encodeURIComponent('정규|r001|' + PAST),
      rows: [row('r001', '고2 가', '지원', '박보검 김하늘 최다은')],
      att: [{ class_id: 'r001', student: '박보검', status: '출석' },                                   // 오늘 기록 — 지난 창에는 안 쓰인다
            { date: PAST, class_id: 'r001', student: '박보검', status: '결석', memo: '병결' },
            { date: PAST, class_id: 'r001', student: '김하늘', status: '출석' }] });
    await c9.page.waitForSelector('#crpanel:not([hidden]) .cr-card', { timeout: 15000 });
    r = await c9.page.evaluate(() => ({ meta: document.getElementById('cr-meta').textContent, url: location.search,
      cards: [...document.querySelectorAll('.cr-card')].map(c => c.querySelector('.cr-top b').textContent + ':' + c.querySelector('.cr-chip').textContent),
      ymd: CR.ymd, wk: CR.hwWeek }));
    ok('⑨ ?cr= 로 그 날짜 창이 바로 열림 — 머리에 날짜·"지난 수업", 주소의 cr 은 지움', r.meta.indexOf(PASTMD) >= 0 && /지난 수업/.test(r.meta) && !/cr=/.test(r.url) && r.ymd === PAST, JSON.stringify(r));
    ok('⑨ 출석은 그 날 기록(오늘 기록 아님) — 결석한 박보검은 안 온 친구로 접힘', r.cards.includes('김하늘:출석') && r.cards.includes('최다은:미체크') && !r.cards.includes('박보검:결석'), JSON.stringify(r.cards));
    ok('⑨ 과제 검사 주차 = 그 날의 수요일', r.wk === PASTWED, r.wk + ' / ' + PASTWED);
    await c9.page.click('#cr-off-tog');
    const off9 = await c9.page.evaluate(() => [...document.querySelectorAll('.cr-off-list .cr-card')].map(c => c.querySelector('.cr-top b').textContent + ':' + c.querySelector('.cr-chip').textContent));
    ok('⑨ 펼치면 그 날 결석한 박보검', off9.join() === '박보검:결석', JSON.stringify(off9));
    const iKim = await c9.page.evaluate(() => CR.names.map(x => x.p).indexOf('김하늘'));
    await c9.page.click(`.cr-attp[data-att="${iKim}"][data-lv="0"]`);
    await c9.page.waitForTimeout(1200);
    const nw = c9.st.writes.filter(w => /class_notes/.test(w.u) && w.m === 'POST').pop();
    ok('⑨ 수업 태도 → 그 날짜 class_notes 에 저장', nw && nw.body[0].ymd === PAST && nw.body[0].class_id === 'r001' && nw.body[0].comments && nw.body[0].comments.__태도 && nw.body[0].comments.__태도['김하늘'], JSON.stringify(nw && nw.body));
    await c9.page.evaluate(() => crClose());
    ok('⑨ 창을 닫으면 지난 날짜 상태도 풀린다', await c9.page.evaluate(() => CRX === null));
    await c9.ctx.close();
  }

  // ⑩ 이미 생성·공개한 수업 — 공개 완료 띠·[리포트 다시 생성]·확인 창·자동 갱신(2026-10-03 원장님)
  {
    const AT = new Date(T0.getTime() - 3600e3).toISOString();
    const c10 = await ctxOf({ book: '정규', rows: [row('r001', '고2 가', '지원', '박보검 김하늘')],
      att: [{ class_id: 'r001', student: '박보검', status: '출석' }, { class_id: 'r001', student: '김하늘', status: '출석' }],
      notes: { '정규|r001': { id: 1, book: '정규', class_id: 'r001', ymd: TODAYSTR, part: '가', progress: '사미인곡', homework: '', comments: {}, report_status: '공개', reported_at: AT } },
      reports: [{ code: 'k-park' }, { code: 'k-kim' }] });
    const p10 = c10.page;
    await p10.waitForFunction(() => { const b = document.querySelector('.blk .crbtn'); return b && /리포트 공개/.test(b.textContent); }, null, { timeout: 15000 });
    ok('⑩ 카드 버튼 [리포트 공개 ✓]', await p10.$eval('.blk .crbtn', e => e.textContent) === '리포트 공개 ✓');
    await openCard(p10, '고2 가');
    await p10.waitForFunction(() => /학생 2명/.test((document.getElementById('cr-st') || {}).textContent || ''), null, { timeout: 8000 });
    r = await p10.evaluate(() => ({ st: document.getElementById('cr-st').textContent, pub: document.getElementById('cr-st').classList.contains('pub'), gen: document.getElementById('cr-gen').textContent }));
    ok('⑩ 창 맨 위 "리포트 공개 완료" 띠·시각·학생 수', r.pub && /리포트 공개 완료/.test(r.st) && /학생 2명/.test(r.st), JSON.stringify(r));
    ok('⑩ 버튼 이름 [리포트 다시 생성]', r.gen === '리포트 다시 생성', r.gen);
    p10.removeAllListeners('dialog');
    let msg = '';
    p10.once('dialog', d => { msg = d.message(); d.dismiss(); });
    await p10.click('#cr-gen');
    await p10.waitForTimeout(400);
    ok('⑩ 다시 생성 전 확인 창(이미 생성해 공개) — 취소하면 요청 안 감', /이미 리포트를 생성해 공개/.test(msg) && /학생 2명/.test(msg) && !c10.st.gas.some(g => g.action === 'editReqAdd'), msg);
    p10.on('dialog', d => d.accept());
    // 작성 중 → 공개로 바뀌면 띠·버튼이 저절로 바뀐다
    await p10.evaluate(() => { CR.note.report_status = '요청'; document.getElementById('cr-st').outerHTML = crStateHtml(CR.note); crGenLabel(); });
    ok('⑩ 작성 중 띠·버튼', await p10.evaluate(() => /리포트 작성 중/.test(document.getElementById('cr-st').textContent) && document.getElementById('cr-gen').textContent === '리포트 작성 중'));
    await p10.evaluate(() => crWatchState());
    await p10.waitForFunction(() => document.getElementById('cr-st').classList.contains('pub'), null, { timeout: 8000 });
    ok('⑩ 공개되면 창 띠·버튼이 바뀐다(창은 다시 안 그림)', await p10.evaluate(() => document.getElementById('cr-gen').textContent === '리포트 다시 생성' && /공개됐습니다/.test(document.getElementById('cr-msg').textContent)));
    await p10.evaluate(() => crClose());
    await p10.evaluate(() => { crToday.map['정규|r001'].st = '요청'; render(); });
    ok('⑩ (가정) 카드가 작성 중', await p10.$eval('.blk .crbtn', e => e.textContent) === '기록 완료 ✓');
    await p10.evaluate(() => crTodayPoll());
    await p10.waitForFunction(() => document.querySelector('.blk .crbtn').textContent === '리포트 공개 ✓', null, { timeout: 8000 });
    ok('⑩ 카드도 새로고침 없이 [리포트 공개 ✓]로', true);
    await c10.ctx.close();
  }

  // ⑪ 주차별 시간표에서도 [수업 기록] (2026-10-14 원장님) — 오늘·지난 날짜 카드에만, 그 날 기록을 따로 받아 연다
  {
    const DN = ['일','월','화','수','목','금','토'], TMR = DN[(T0.getDay() + 1) % 7];
    const c11 = await ctxOf({ book: '정규', mode: 'week',
      rows: [row('r001', '고2 가', '지원', '박보검 김하늘'), Object.assign(row('r002', '고1 나', '지원', '최다은'), { day: TMR })],
      att: [{ class_id: 'r001', student: '박보검', status: '출석' }] });
    const p11 = c11.page;
    await p11.waitForFunction(() => typeof weekZoomDay !== 'undefined' && document.querySelector('.wk-mini'), null, { timeout: 15000 });
    await p11.evaluate(d => { weekZoomDay = d; render(); }, TODAY);
    await p11.waitForFunction(() => [...document.querySelectorAll('.blk')].some(x => /고2 가/.test(x.textContent) && x.querySelector('.crbtn')), null, { timeout: 8000 });
    r = await p11.evaluate(() => ({ btn: document.querySelector('.blk .crbtn').textContent }));
    ok('⑪ 주차별 확대 카드에 [수업 기록]', r.btn === '수업 기록', JSON.stringify(r));
    await openCard(p11, '고2 가');
    r = await p11.evaluate(() => ({ meta: document.getElementById('cr-meta').textContent, ymd: CR.ymd, crx: !!CRX,
      cards: [...document.querySelectorAll('.cr-card')].map(c => c.querySelector('.cr-top b').textContent + ':' + c.querySelector('.cr-chip').textContent) }));
    ok('⑪ 그 날짜 창이 열림 — 오늘이면 "지난 수업" 표시 없음, 출석은 그 날 기록', r.ymd === TODAYSTR && r.crx && !/지난 수업/.test(r.meta) && r.cards.includes('박보검:출석'), JSON.stringify(r));
    await p11.fill('#cr-prog', '사미인곡');
    await p11.click('#cr-save');
    await p11.waitForTimeout(800);
    const w11 = c11.st.writes.filter(w => /class_notes/.test(w.u) && w.m === 'POST').pop();
    ok('⑪ 저장 = 그 날짜·그 반 class_notes', w11 && w11.body[0].ymd === TODAYSTR && w11.body[0].class_id === 'r001' && w11.body[0].progress === '사미인곡', JSON.stringify(w11 && w11.body));
    await p11.evaluate(() => crClose());
    await p11.waitForFunction(() => { const b = [...document.querySelectorAll('.blk')].find(x => /고2 가/.test(x.textContent)); return b && b.querySelector('.crbtn').textContent === '기록함'; }, null, { timeout: 5000 }).catch(() => {});
    ok('⑪ 닫으면 카드 버튼이 [기록함]', await p11.evaluate(() => [...document.querySelectorAll('.blk')].find(x => /고2 가/.test(x.textContent)).querySelector('.crbtn').textContent === '기록함'));
    if (TODAY !== '일'){
      await p11.evaluate(d => { weekZoomDay = d; render(); }, TMR);
      await p11.waitForFunction(() => [...document.querySelectorAll('.blk')].some(x => /고1 나/.test(x.textContent)), null, { timeout: 5000 });
      ok('⑪ 이번 주 앞날 카드에도 [수업 기록] (2026-11-04)', await p11.evaluate(() => !![...document.querySelectorAll('.blk')].find(x => /고1 나/.test(x.textContent)).querySelector('.crbtn')));
    }
    await c11.ctx.close();
  }

  // ⑪-2 주차별에서 연 창 — 다른 날 반으로 1회 이동해 나간 학생은 목록에 없다(2026-10-16 윤예준 금 B → 토 D, 적용일 = 토요일)
  {
    const o = new Date(T0); o.setDate(o.getDate() + (T0.getDay() === 0 ? -1 : 1));
    const OTHER = o.getFullYear() + '-' + String(o.getMonth() + 1).padStart(2, '0') + '-' + String(o.getDate()).padStart(2, '0');
    const c12 = await ctxOf({ book: '정규', mode: 'week',
      rows: [row('r001', '고2 가', '지원', '박보검 김하늘'), row('r002', '고2 가', '현정', '최다은')],
      att: [{ class_id: 'r001', student: '박보검', status: '출석' }],
      log: [{ id: 21, kind: '1회', at: new Date().toISOString(), apply_date: OTHER, student: '김하늘', from_class_id: 'r001', to_class_id: 'r002', reason: '면접연습', book: '정규' }] });
    const p12 = c12.page;
    await p12.waitForFunction(() => typeof weekZoomDay !== 'undefined' && document.querySelector('.wk-mini'), null, { timeout: 15000 });
    await p12.evaluate(d => crOpenAt('정규', 'r001', d, true), TODAYSTR);
    await p12.waitForFunction(() => !!CRX && document.querySelectorAll('.cr-card').length, null, { timeout: 8000 });
    r = await p12.evaluate(() => [...document.querySelectorAll('.cr-card')].map(c => c.querySelector('.cr-top b').textContent));
    ok('⑪-2 다른 날로 1회 이동해 나간 학생은 수업 기록 목록에 없다', r.includes('박보검') && !r.includes('김하늘'), JSON.stringify(r));
    await c12.ctx.close();
  }

  // ⑦-5 학생 목록 → 학생 세부 화면(2026-11-19 원장님) — 목록에서 출석·태도·과제 검사가 보이고, 이름을 누르면 그 학생 화면
  {
    const full = {}; ['학습량', '채점', '학습 분석', '오답 분석'].forEach(d => { full['관동별곡 학습지 (' + d + ')'] = d === '학습량' ? 5 : 2; });
    const c5 = await ctxOf({ book: '정규', list: true, rows: [row('r001', '고2 가', '지원', '박보검 김하늘 최다은')],
      att: [{ class_id: 'r001', student: '박보검', status: '출석' }, { class_id: 'r001', student: '김하늘', status: '지각' }, { class_id: 'r001', student: '최다은', status: '결석' }],
      prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지' }],
      hw: [{ token: 'k-park', class_id: 'r001', scores: full, pct: 100, pub: '', priv: '', missing: false, plan: '' }] });
    const p5 = c5.page;
    c5.st.notes['정규|r001'] = { id: 1, book: '정규', class_id: 'r001', ymd: TODAYSTR, progress: '', homework: '', report_status: '', comments: { '__태도': { '박보검': '좋음' } } };
    await p5.waitForFunction(() => [...document.querySelectorAll('.blk')].some(x => /고2 가/.test(x.textContent) && x.querySelector('.crbtn')), null, { timeout: 15000 });
    await p5.evaluate(() => [...document.querySelectorAll('.blk')].find(x => /고2 가/.test(x.textContent)).querySelector('.crbtn').click());
    await p5.waitForSelector('#crpanel:not([hidden]) .cr-row', { timeout: 8000 });
    const rows = () => p5.evaluate(() => [...document.querySelectorAll('.cr-row')].map(e => ({ nm: e.querySelector('b').textContent,
      chip: e.querySelector('.cr-chip').textContent, tags: [...e.querySelectorAll('.cr-dtag')].map(t => t.textContent).join('|'), done: e.classList.contains('done'), vis: e.offsetParent !== null })));
    r = (await rows()).sort((x, y) => x.nm < y.nm ? 1 : -1);   // 박보검, 김하늘
    const ix = n => p5.evaluate(n => CR.names.map(x => x.p).indexOf(n), n);
    const iK = await ix('김하늘');
    ok('⑦-5 목록 = 학생마다 한 줄, 카드는 없다', r.length === 2 && !(await p5.$('.cr-card')), JSON.stringify(r));
    ok('⑦-5 줄에 출석·태도·과제 검사·기록 완료', r[0].nm === '박보검' && r[0].chip === '출석' && r[0].tags === '태도 좋음|과제 검사 ✓' && r[0].done &&
      r[1].chip === '지각' && r[1].tags === '태도 미입력|과제 검사 0/1' && !r[1].done, JSON.stringify(r));
    ok('⑦-5 진도·과제 칸과 기록 완료 줄은 목록 위에 그대로', !!(await p5.$('#cr-prog')) && !!(await p5.$('#cr-donebar')));
    const spg = await p5.evaluate(() => [...document.querySelectorAll('.cr-row')].map(e => { const a = e.querySelector('a.cr-spg'); return a ? a.getAttribute('href') + '|' + a.target : ''; }));
    ok('⑦-5 목록 줄마다 [학생 페이지] 링크(접근코드·새 탭)', spg.length === 2 && spg.every(h => /s\.html\?key=.+\|_blank$/.test(h)), JSON.stringify(spg));
    await p5.evaluate(() => { const a = document.querySelector('.cr-row a.cr-spg'); a.addEventListener('click', ev => ev.preventDefault(), { once: true }); a.click(); });
    ok('⑦-5 링크를 눌러도 세부 화면으로 넘어가지 않는다', !(await p5.$('#cr-back')) && (await p5.evaluate(() => CR.sel)) == null);
    await p5.fill('#cr-prog', '사미인곡 정리');
    await p5.click(`.cr-row[data-sel="${iK}"]`);
    ok('⑦-5 세부 화면 위에도 [학생 페이지]', /s\.html\?key=/.test(await p5.$eval('.cr-dbar a.cr-spg', e => e.getAttribute('href'))));
    ok('⑦-5 이름을 누르면 그 학생 세부 화면(카드 하나 + 학생 목록 버튼)', (await p5.$$eval('.cr-card', e => e.length)) === 1 &&
      (await p5.$eval('.cr-card .cr-top b', e => e.textContent)) === '김하늘' && !!(await p5.$('#cr-back')) && !(await p5.$('#cr-prog')));
    ok('⑦-5 세부 화면 위치(목록 순서 그대로)', /1 \/ 3/.test(await p5.$eval('.cr-dpos', e => e.textContent)) && /박보검/.test(await p5.$eval('#cr-dnext', e => e.textContent)));
    await p5.click('#cr-dnext');
    ok('⑦-5 [다음] 학생', (await p5.$eval('.cr-card .cr-top b', e => e.textContent)) === '박보검');
    await p5.click('#cr-dprev');
    await p5.click(`[data-att="${iK}"][data-lv="0"]`);
    await p5.fill(`#cr-c-${iK}`, '집중 좋음');
    await p5.click('#cr-dnext'); await p5.click('#cr-dnext');
    ok('⑦-5 [다음] = 안 온 친구(최다은)도 차례로', (await p5.$eval('.cr-card .cr-top b', e => e.textContent)) === '최다은' && !!(await p5.$('#cr-dnext:disabled')));
    await p5.click('#cr-back');
    await p5.focus(`.cr-row[data-sel="${iK}"]`); await p5.keyboard.press('Enter');
    ok('⑦-5 목록 줄은 Enter로도 열린다', !!(await p5.$('#cr-back')));
    await p5.click('#cr-back');
    r = (await rows()).sort((x, y) => x.nm < y.nm ? 1 : -1);
    ok('⑦-5 돌아오면 고른 태도가 목록 줄에 보인다', r[1].tags === '태도 매우 좋음|과제 검사 0/1', JSON.stringify(r));
    ok('⑦-5 목록으로 돌아와도 쓰던 진도·코멘트가 남는다', (await p5.$eval('#cr-prog', e => e.value)) === '사미인곡 정리' && (await p5.evaluate(() => CR.note.comments['김하늘'])) === '집중 좋음');
    await p5.click('#cr-only-todo');
    r = (await rows()).sort((x, y) => x.nm < y.nm ? 1 : -1);
    ok('⑦-5 [부족한 친구만 보기] → 완료 줄은 숨는다', !r[0].vis && r[1].vis, JSON.stringify(r));
    await p5.setViewportSize({ width: 390, height: 800 });
    ok('⑦-5 휴대폰에서 목록 가로 넘침 없음', await p5.evaluate(() => { const b = document.getElementById('cr-body'); return b.scrollWidth <= b.clientWidth + 1; }));
    await c5.ctx.close();
  }
  // ⑦-6 학생 목록 줄 이름 아래 주간지 현장 검사 버튼(2026-12-23 원장님)
  {
    const c6 = await ctxOf({ book: '정규', list: true, rows: [row('r001', '고2 가', '지원', '박보검 김하늘')],
      att: [{ class_id: 'r001', student: '박보검', status: '출석' }, { class_id: 'r001', student: '김하늘', status: '출석' }],
      prev: [{ class_id: 'r001', ymd: LASTWK, homework: '관동별곡 학습지' }], hw: [] });
    const p6 = c6.page;
    await p6.evaluate(() => { window.__crWkFrom = '2000-01-01'; });
    await p6.waitForFunction(() => [...document.querySelectorAll('.blk')].some(x => /고2 가/.test(x.textContent) && x.querySelector('.crbtn')), null, { timeout: 15000 });
    await p6.evaluate(() => [...document.querySelectorAll('.blk')].find(x => /고2 가/.test(x.textContent)).querySelector('.crbtn').click());
    await p6.waitForSelector('#crpanel:not([hidden]) .cr-row .cr-rwk', { timeout: 8000 });
    r = await p6.evaluate(() => [...document.querySelectorAll('.cr-row')].map(e => [...e.querySelectorAll('.cr-rwk .cr-lvp')].map(b => b.textContent).join(',')));
    ok('⑦-6 목록 줄마다 주간지 노력 필요·잘함·매우 잘함', r.length === 2 && r.every(t => t === '노력 필요,잘함,매우 잘함'), JSON.stringify(r));
    await p6.evaluate(() => { const row = [...document.querySelectorAll('.cr-row')].find(e => e.querySelector('b').textContent === '박보검'); row.querySelectorAll('.cr-rwk .cr-lvp')[2].click(); });
    await p6.waitForTimeout(1300);
    const w6 = c6.st.writes.filter(x => /hwcheck_records/.test(x.u) && x.body[0].token === 'k-park').pop();
    r = await p6.evaluate(() => ({ sel: CR.sel, on: [...document.querySelectorAll('.cr-row')].find(e => e.querySelector('b').textContent === '박보검').querySelector('.cr-rwk .cr-lvp.on').textContent }));
    ok('⑦-6 목록에서 [매우 잘함] → 저장(2)·목록 그대로·버튼 켜짐', w6 && w6.body[0].scores['주간지 제출 (주간지 검사)'] === 2 && r.sel === null && r.on === '매우 잘함', JSON.stringify([r, w6 && w6.body[0].scores]));
    await p6.setViewportSize({ width: 390, height: 800 });
    ok('⑦-6 휴대폰에서 목록 가로 넘침 없음', await p6.evaluate(() => { const b = document.getElementById('cr-body'); return b.scrollWidth <= b.clientWidth + 1; }));
    if (process.env.SHOT) await p6.screenshot({ path: process.env.SHOT + '/cr-wk-row.png' });
    await c6.ctx.close();
  }

  ok('페이지 오류 없음', perr === 0);
  console.log((fail ? '실패 ' + fail + ' / ' : '') + '통과 ' + pass + '건');
  await b.close(); srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
