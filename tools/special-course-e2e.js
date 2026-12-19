// 방학 특강 신청(120) — 학생 페이지 [특강 신청] 카드·화면·신청/옮기기 + 외부 공개 신청 페이지(special_apply.html).
// LC_ALL=C.UTF-8 NODE_PATH=$(npm root -g) node tools/special-course-e2e.js [캡처 폴더]
const { chromium } = require('playwright');
const path = require('path'), http = require('http'), fs = require('fs');
const root = path.resolve(__dirname, '..'), SHOT = process.argv[2] || '';
let pass = 0, fail = 0;
function ok(c, m){ if (c){ pass++; console.log('✓', m); } else { fail++; console.log('✗', m); } }
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/javascript' });
  r.end(fs.readFileSync(f));
});
const me = { student_id:'12345678', name:'박보검', school:'화정고', grade:'2027 고등 1학년', enrolled:'재원', code:'tok-park' };
const bundle = { found:true, me, share_count:1, name_dup_count:1, notices:[], notice_reads:[], star_bonus:[], hwcheck:[], submissions:[], exams:[], exam_questions:[],
  clinic_settings:[], gramma_results:[], gramma_sets:[], review_done:[], smock_entries:[], avail_responses:[], signup_settings:[], mock_signups:[], voca_results:[], hwork_submissions:[], hwork_homeworks:[], assignments:[], config:[] };
const NOTE = '안녕하세요 :-) 2027 슈국 고1 친구들! 수경쌤입니다.\n\n<고1> 여러분에게 꼭 필요한 특강 수업을 소개합니다.';
function course(mine, cntA){ return { id: 7, season:'2027 겨울', title:'문법(형태소, 단어, 품사) 특강', memo:'담당 김사명 선생님 · 16만 원(4주)', starts:'2027-01-06', ends:'2027-01-28', open:true, mine,
  classes:[{ id: 21, label:'A반', day:'수', start:'2:00', end:'4:00', teacher:'사명', location:'화정센터', cap: 12, cnt: cntA },
           { id: 22, label:'B반', day:'목', start:'2:00', end:'4:00', teacher:'사명', location:'화정센터', cap: 12, cnt: 3 }] }; }
function course8(mine){ return { id: 8, season:'2027 겨울', title:'고전시가의 흐름 PART1', starts:'2027-01-06', ends:'2027-01-28', open:true, mine, grades:['고1'],
  classes:[{ id: 31, label:'A반', day:'수', start:'12:00', end:'2:00', teacher:'승연', location:'화정센터', cap: 12, cnt: 0 },
           { id: 32, label:'B반', day:'목', start:'2:00', end:'4:00', teacher:'승연', location:'화정센터', cap: 12, cnt: 0 }] }; }
(async () => {
  await new Promise(res => srv.listen(0, res));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const br = await chromium.launch();
  const errs = [];
  // ① 학생 페이지
  {
    const ctx = await br.newContext({ viewport: { width: 420, height: 900 } }); const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push(String(e)));
    let picks = [], state = { mine: null, cntA: 12 };
    await pg.route(/supabase\.co\/rest\/v1\//, rt => rt.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    await pg.route(/rpc\/student_bundle/, rt => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(bundle) }));
    await pg.route(/rpc\/sc_mine/, rt => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, grade:'고1', notes:[{ season:'2027 겨울', grade:'고1', body: NOTE }], items:[course(state.mine, state.cntA), course8(null)] }) }));
    await pg.route(/rpc\/sc_pick/, rt => { const b = JSON.parse(rt.request().postData()); picks.push(b.p); state.mine = b.p.class_id || null;
      rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, notes: [], items:[course(state.mine, state.cntA), course8(null)] }) }); });
    await pg.route(/script\.google/, rt => { const m = rt.request().url().match(/callback=([^&]+)/); const payload = { result:'error', message:'x' };
      if (m) return rt.fulfill({ status:200, contentType:'text/javascript', body: m[1] + '(' + JSON.stringify(payload) + ')' }); rt.fulfill({ status:200, contentType:'application/json', body: JSON.stringify(payload) }); });
    await pg.route(/fonts\.|coke4497-sys\.github\.io/, rt => rt.fulfill({ status: 200, body: '' }));
    pg.on('dialog', d => d.accept());
    await pg.goto(base + '/s.html?key=tok-park'); await pg.waitForTimeout(1500);
    const card = await pg.evaluate(() => [...document.querySelectorAll('#hubView .card')].map(c => c.innerText).filter(t => /특강 신청/.test(t))[0] || '');
    ok(/특강 신청/.test(card) && /선착순/.test(card), '허브에 [특강 신청] 카드: ' + card.replace(/\n/g, ' '));
    await pg.evaluate(() => openSc()); await pg.waitForTimeout(400);
    const body = await pg.innerText('#scBody');
    ok(/수경쌤입니다/.test(body), '안내 글이 맨 위에');
    ok(await pg.$$eval('#scBody .sc-ico', e => e.map(x => x.className + '|' + x.title).join()) === 'sc-ico gr|문법,sc-ico li|문학', '특강 영역 아이콘: 문법·문학');
    ok(/A반 · 수 2:00~4:00/.test(body) && /마감/.test(body), 'A반 정원 참 = 마감');
    ok(await pg.$eval('#scView [data-sc="21"]', b => b.disabled), '마감 반은 못 누름');
    ok(/남은 자리 9/.test(body), 'B반 남은 자리 9');
    if (SHOT) await pg.screenshot({ path: SHOT + '/sc-student.png', fullPage: true });
    await pg.click('#scView [data-sc="22"]'); await pg.waitForTimeout(400);
    ok(picks[0] && picks[0].course_id === 7 && picks[0].class_id === 22 && picks[0].key === 'tok-park', 'sc_pick 본문(과정·반·접근코드): ' + JSON.stringify(picks[0]));
    const b2 = await pg.innerText('#scView');
    ok(/신청한 반 · B반/.test(b2) && /신청을 마쳤어요/.test(b2), '신청 뒤 내 반 표시');
    ok(await pg.$eval('#scView [data-sc="32"]', b => b.disabled && /시간이 겹쳐요/.test(b.innerText)), '목 2:00 고전 B반 = 겹침으로 잠김');
    ok(await pg.$eval('#scView [data-sc="31"]', b => !b.disabled), '수 12:00 고전 A반은 열림');
    await pg.click('#scView [data-scx="7"]'); await pg.waitForTimeout(400);
    ok(picks[1] && picks[1].class_id === '' , '신청 취소 = class_id 빈 값');
    // ①-2 알려드립니다 안 특강 신청 줄 (2026-12-19)
    await pg.evaluate(() => scBack()); await pg.waitForTimeout(200);
    await pg.evaluate(() => openNotices()); await pg.waitForTimeout(300);
    const nl = await pg.$('#noticeList .sc-nline');
    const nt = nl ? await nl.innerText() : '';
    ok(!!nl && /방학 특강 신청/.test(nt) && /문법\(형태소/.test(nt) && /고전시가의 흐름/.test(nt), '알려드립니다에 특강 신청 줄: ' + nt.replace(/\n/g, ' '));
    ok(/2/.test(await pg.$eval('#noticeList .sc-ndot', e => e.innerText)), '안 한 특강 수 표시');
    const cta = await pg.$eval('#noticeList .sc-nline .sc-ncta', e => { const r = e.getBoundingClientRect(); return { t: e.innerText, h: r.height, w: r.width, pw: e.parentElement.getBoundingClientRect().width }; });
    ok(/특강 신청하러 가기/.test(cta.t) && cta.h >= 40 && cta.w >= cta.pw * 0.8, '큰 신청 버튼: ' + JSON.stringify(cta));
    if (SHOT) await pg.screenshot({ path: SHOT + '/sc-notice.png', fullPage: true });
    await nl.click(); await pg.waitForTimeout(400);
    ok(await pg.$eval('#scView', e => e.style.display === 'block') && await pg.$eval('#noticeView', e => getComputedStyle(e).display === 'none') && /알려드립니다/.test(await pg.innerText('#scBackBtn')), '줄을 누르면 특강 신청 화면 · 돌아가기 = 알려드립니다');
    await pg.click('#scBackBtn'); await pg.waitForTimeout(300);
    ok(await pg.$eval('#noticeView', e => e.style.display === 'block'), '돌아가면 알려드립니다로');
    await ctx.close();
  }
  // ② 외부 공개 신청
  {
    const ctx = await br.newContext({ viewport: { width: 400, height: 900 } }); const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push(String(e)));
    let sent = null;
    await pg.route(/fonts\./, rt => rt.fulfill({ status: 200, body: '' }));
    await pg.route(/rpc\/sc_public/, rt => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, notes:[{ body: NOTE }],
      items:[Object.assign(course(null, 2), { grades:['고1'] }), course8(null)] }) }));
    await pg.route(/rpc\/sc_apply/, rt => { sent = JSON.parse(rt.request().postData()).p; rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items:[{ course:'문법 특강', class:'A반', when:'수 2:00~4:00' }] }) }); });
    await pg.goto(base + '/special_apply.html'); await pg.waitForTimeout(500);
    ok(/수경쌤입니다/.test(await pg.innerText('#notes')), '공개 페이지 안내 글');
    await pg.selectOption('#grade', '중3'); await pg.waitForTimeout(100);
    ok(/신청할 수 있는 특강이 없습니다/.test(await pg.innerText('#courses')), '대상 학년이 아니면 숨김');
    await pg.selectOption('#grade', '고1');
    await pg.fill('#name', '홍길동'); await pg.selectOption('#school', '화정중'); await pg.fill('#pp', '01012345678');
    await pg.click('#go'); ok(/반을 하나 이상/.test(await pg.innerText('#msg')), '반 안 고르면 막음');
    await pg.click('[data-k="22"]'); await pg.waitForTimeout(100);
    ok(await pg.$eval('[data-k="32"]', b => b.disabled && /겹칩니다/.test(b.innerText)), '공개 페이지: 고른 목 2:00과 겹치는 반 잠김');
    await pg.click('[data-k="22"]'); await pg.waitForTimeout(100);
    ok(await pg.$eval('[data-k="32"]', b => !b.disabled), '고른 것을 풀면 다시 열림');
    await pg.click('[data-k="21"]');
    if (SHOT) await pg.screenshot({ path: SHOT + '/sc-public.png', fullPage: true });
    await pg.click('#go'); await pg.waitForTimeout(300);
    ok(sent && sent.picks.length === 1 && sent.picks[0].class_id === 21 && sent.phone_parent === '010-1234-5678' && sent.grade === '고1', 'sc_apply 본문: ' + JSON.stringify(sent));
    ok(!(await pg.$eval('#done', e => e.hidden)) && /A반/.test(await pg.innerText('#done')), '접수 화면');
    await ctx.close();
  }
  ok(!errs.length, '스크립트 오류 없음 ' + errs.join(' | '));
  await br.close(); srv.close();
  console.log('통과', pass, '· 실패', fail); process.exit(fail ? 1 : 0);
})();
