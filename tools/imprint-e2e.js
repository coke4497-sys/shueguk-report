/* 오답각인 리포트 탭 (2026-12-05, 100 imprint_list) — 내 줄이 있으면 수업 리포트 셋째 탭, 단원 수치·내가 틀린 문항·반 많이 틀린 문항·OX 채점,
 * 반 설정 concepts_replace, 줄이 없으면 탭 숨김.
 * 실행: NODE_PATH=$(npm root -g) LC_ALL=C.UTF-8 node tools/imprint-e2e.js [캡처 폴더] */
const { chromium } = require('playwright');
const path = require('path'), http = require('http'), fs = require('fs');
const root = path.resolve(__dirname, '..'), SHOT = process.argv[2];
let pass = 0, fail = 0;
function ok(c, m){ if (c){ pass++; console.log('✓', m); } else { fail++; console.log('✗', m); } }
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/javascript' }); r.end(fs.readFileSync(f));
});
const OX = Array.from({ length: 15 }, (_, i) => ['문장 ' + (i + 1), i % 3 ? 'O' : 'X', '해설 ' + (i + 1)]);
const ITEMS = [
  { set: 'S', kind: 'content', cls: '', data: { title: '2학년 2학기 기말고사 오답각인 리포트', units: { '문장': { concepts: ['대칭 용언은…'], ox: OX }, '국어사': { concepts: ['명사형 전성 어미는 옛 문장', '훈민정음…'], ox: OX } } } },
  { set: 'S', kind: 'class', cls: '화정고2', data: { units: ['문장', '국어사'], tops: { '문장': [{ src: 'Shuefit 문장 심화 02 (25) · 1번', stem: '윗글을 이해한 내용으로?', w: 6, n: 6 }] },
    content: { '국어사': { concepts_replace: { '명사형 전성 어미는': '명사형 전성 어미는 반 전용 문장' } } } } },
  { set: 'S', kind: 'student', cls: '화정고2', data: { name: '테스트', cls: '화정고2', at: '2026-12-05',
    units: { '문장': { asg: 6, sub: 6, n: 100, w: 25, fixT: 4, fixD: 3 }, '국어사': { asg: 14, sub: 3, n: 50, w: 10, fixT: 2, fixD: 2 } },
    wrong: { '문장': [{ src: 'Shuefit 문장 실력 (32)', q: '2', done: true }, { src: 'Shuefit 문장 실력 (32)', q: '10', done: false }], '국어사': [] } } }];
(async () => {
  await new Promise(res => srv.listen(0, res));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const br = await chromium.launch();
  async function open(items, w){
    const pg = await (await br.newContext({ viewport: { width: w || 1000, height: 900 } })).newPage();
    const errs = []; pg.on('pageerror', e => { if (!/Unexpected token ':'/.test(e.message)) errs.push(e.message); });   // 가짜 옛 백엔드 응답(JSON)을 JSONP 로 읽는 오류는 변경 전에도 난다
    await pg.route(/supabase\.co\/rest\/v1\/rpc\/student_bundle/, rt => rt.fulfill({ status: 500, body: 'x' }));
    await pg.route(/supabase\.co\/rest\/v1\/rpc\/imprint_list/, rt => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items }) }));
    await pg.route(/supabase\.co\/rest\/v1\/rpc\/(?!student_bundle|imprint_list)/, rt => rt.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    await pg.route(/script\.google\.com/, rt => rt.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ result: 'success', info: { name: '테스트', school: '화정고', grade: '2026 고등 2학년', enrolled: '재원' }, notices: [] }) }));
    await pg.route(/fonts\.|coke4497-sys\.github\.io/, rt => rt.fulfill({ status: 200, body: '' }));
    await pg.goto(base + '/s.html?key=ABC'); await pg.waitForTimeout(1200);
    await pg.evaluate(() => openLearnHist()); await pg.waitForTimeout(600);
    return { pg, errs };
  }
  let { pg, errs } = await open(ITEMS);
  const tab = await pg.$('#lhTabImp');
  ok(tab && await tab.isVisible(), '내 줄이 있으면 셋째 탭이 보임');
  ok((await tab.textContent()) === '2학년 2학기 기말고사 오답각인 리포트', '탭 이름 = 리포트 제목');
  await tab.click(); await pg.waitForTimeout(200);
  const txt = await pg.textContent('#lhList');
  ok(/테스트 · 화정고2/.test(txt), '이름·반');
  ok(await pg.$$eval('.im-row', l => l.length) === 2, '단원 줄 2개');
  ok(/100%/.test(await pg.textContent('.im-row')) && /25%/.test(await pg.textContent('.im-row')), '문장 수행률 100% · 오답률 25%');
  ok(/가장 많이 틀린 단원은 문장/.test(txt) && /가장 덜 낸 단원은 국어사/.test(txt), '요약 문장');
  ok(await pg.$$eval('.im-unit:first-of-type .im-wl .q', l => l.map(x => x.textContent + (x.classList.contains('d') ? '+' : '')).join(',')) === '2번+,10번', '내가 틀린 문항 + 오답하기 끝냄 표시');
  ok(/6\/6명/.test(txt), '반이 많이 틀린 문항');
  ok(/반 전용 문장/.test(txt) && !/옛 문장/.test(txt), '반 설정 concepts_replace');
  const u = '.im-unit[data-u="0"]';
  await pg.click(u + ' .im-ox li:nth-child(1) [data-p=X]'); await pg.click(u + ' .im-ox li:nth-child(2) [data-p=X]');
  await pg.click(u + ' [data-act=grade]');
  ok((await pg.textContent(u + ' .sc')) === '1 / 15 · 13문항 안 고름', 'OX 채점 점수');
  ok(await pg.$eval(u + ' .im-ox li:nth-child(2) .x', e => getComputedStyle(e).display) === 'block', '틀린 문항 해설 열림');
  ok(await pg.$eval(u + ' .im-ox li:nth-child(3) .x', e => getComputedStyle(e).display) === 'none', '안 고른 문항 해설은 닫힘');
  await pg.click(u + ' [data-act=reset]');
  ok((await pg.textContent(u + ' .sc')) === '' && !(await pg.$(u + ' .k button.on')), '다시 풀기');
  ok(!errs.length, '스크립트 오류 없음 ' + errs.join(' | '));
  if (SHOT) await pg.screenshot({ path: SHOT + '/imprint-desk.png', fullPage: true });
  ({ pg, errs } = await open(ITEMS, 390));
  await pg.click('#lhTabImp'); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => document.documentElement.scrollWidth) <= 390, '휴대폰 가로 넘침 없음');
  if (SHOT) await pg.screenshot({ path: SHOT + '/imprint-phone.png', fullPage: true });
  ({ pg, errs } = await open([]));
  ok(!(await (await pg.$('#lhTabImp')).isVisible()), '내 줄이 없으면 탭 숨김');
  await br.close(); srv.close();
  console.log(pass + ' 통과, ' + fail + ' 실패'); process.exit(fail ? 1 : 0);
})();
