/* 주간 과제(wkly shueguk) 별 — 학생 페이지(s.html)·슈퍼스타 관리(superstar.html) 공용 (2026-12-11 원장님)
 * "주간 과제를 수행하면 별이 1/5 씩 생성되고 85% 이상 수행률을 달성하면 별 +1"
 *  · 호(= 정규 n주차)마다: 그 호의 배정된 주간 과제 중 오답하기까지 끝낸(rv) 과제 비율 ≥ 91% → 슈퍼스타 별 1개
 *  · 조각(화면 표시만): 그 호의 DAY 하나를 모두 끝내면 1/5 (고3 은 DAY01~06 이라 1/6)
 *  · rv = review_at 있음 또는 만점 — DB 106 student_bundle 의 'rv', superstar 는 표에서 직접 계산
 * 규칙을 바꾸면 이 파일 하나만. */
(function(g){
  var PCT = 0.91;   // 2026-12-11 원장님 "수행률 91%로 할게요" (처음 85%)
  function tr(s){ return String(s == null ? '' : s).trim(); }
  function of(code){
    var m = tr(code).match(/^wkly shueguk (\S+) (\d+)호(?:.*? · (DAY\s*\d+))?/i);
    if (!m) return null;
    return { grade: m[1], ho: Number(m[2]), day: m[3] ? m[3].replace(/\s+/, '').toUpperCase() : '' };
  }
  function dayTotal(grade){ return /고\s*3/.test(grade) ? 6 : 5; }
  function rvOf(r){
    if (!r) return false;
    if (r.rv === true || r.rv === false) return r.rv;
    if (tr(r.review_at)) return true;
    var got = Number(r.got) || 0, tot = Number(r.total) || 0;
    return tot > 0 && got >= tot;
  }
  /* list = 배정된 과제 [{teacher, code}] (다른 과제가 섞여도 됨), isRv(teacher, code) → 끝냈나 */
  function calc(list, isRv){
    var hos = {}, seen = {};
    (list || []).forEach(function(h){
      var w = of(h.code);
      if (!w || !(w.ho >= 1)) return;
      var key = tr(h.teacher) + '|' + tr(h.code);
      if (seen[key]) return;
      seen[key] = true;
      var o = hos[w.ho] || (hos[w.ho] = { ho: w.ho, grade: w.grade, n: 0, k: 0, days: {} });
      var done = !!isRv(tr(h.teacher), tr(h.code));
      o.n++; if (done) o.k++;
      var dk = w.day || '?';
      var d = o.days[dk] || (o.days[dk] = { day: dk, n: 0, k: 0 });
      d.n++; if (done) d.k++;
    });
    var stars = 0, cur = null;
    Object.keys(hos).forEach(function(k){
      var o = hos[k];
      o.pct = o.n ? o.k / o.n : 0;
      o.star = o.n > 0 && o.pct >= PCT - 1e-9;
      if (o.star) stars++;
      var ds = Object.keys(o.days).filter(function(x){ return x !== '?'; }).sort().map(function(x){ var d = o.days[x]; d.done = d.k >= d.n; return d; });
      o.dayList = ds;
      o.total = Math.max(dayTotal(o.grade), ds.length);
      o.pieces = ds.filter(function(d){ return d.done; }).length;
      if (!cur || o.ho > cur.ho) cur = o;
    });
    return { hos: hos, stars: stars, cur: cur };
  }
  /* 새 호는 그 주 첫 등원일부터 열린다 — 그 전에는 앞 호를 보여 준다 (2026-12-25 원장님 "첫등원일이 되어야 금주의 h work가 열리고 …")
   * n호의 주 = 2026-12-16(수) + 7(n−1), 수업을 쉬는 주(HOL)는 건너뛴다. 별 계산(calc)에는 쓰지 않는다 — 학생 화면 표시만. */
  var FIRST = '2026-12-16', HOL = ['2026-12-30'];
  function addD(ymd, n){ var a = ymd.split('-'); return new Date(Date.UTC(+a[0], a[1] - 1, +a[2] + n)).toISOString().slice(0, 10); }
  function weekStart(ho){
    var d = FIRST, k = 1;
    for (;;){ if (HOL.indexOf(d) < 0){ if (k >= ho) return d; k++; } d = addD(d, 7); }
  }
  /* o = {ho, today, days:['금','일'](정규 수업 요일), att:[{ymd,status,cls}] 또는 null, submitted}
   * → {open, at: 아직이면 다음 등원 예정일} */
  function gate(o){
    var st = weekStart(o.ho), end = addD(st, 7);
    if (o.submitted || o.today >= end) return { open: true, at: '' };
    var days = (o.days || []).map(function(x){ return '수목금토일월화'.indexOf(x); }).filter(function(i){ return i >= 0; });
    var att = (o.att || []).filter(function(a){ return a.ymd >= st && a.ymd < end && !/특강|스터디|문법|약술/.test(a.cls || ''); });
    if (att.some(function(a){ return a.ymd <= o.today && (a.status === '출석' || a.status === '지각'); })) return { open: true, at: '' };
    if (!days.length) return { open: o.today >= st, at: st };
    var next = '';
    for (var i = 0; i < days.length; i++){
      var d = addD(st, days[i]);
      if (att.some(function(a){ return a.ymd === d && a.status === '결석'; })) continue;   // 결석한 날에는 주간지를 받지 못했다
      if (d <= o.today) return { open: true, at: '' };
      if (!next || d < next) next = d;
    }
    return { open: false, at: next };
  }
  g.WKS = { PCT: PCT, of: of, rvOf: rvOf, calc: calc, dayTotal: dayTotal, weekStart: weekStart, gate: gate };
})(typeof window !== 'undefined' ? window : this);
