/* 주간 과제(wkly shueguk) 별 — 학생 페이지(s.html)·슈퍼스타 관리(superstar.html) 공용 (2026-12-11 원장님)
 * "주간 과제를 수행하면 별이 1/5 씩 생성되고 85% 이상 수행률을 달성하면 별 +1"
 *  · 호(= 정규 n주차)마다: 그 호의 배정된 주간 과제 중 오답하기까지 끝낸(rv) 과제 비율 ≥ 91% → 슈퍼스타 별 1개
 *  · 조각(화면 표시만): 그 호의 DAY 하나를 모두 끝내면 1/5 (고3 은 DAY01~06 이라 1/6)
 *  · rv = review_at 있음 또는 만점, 채점 문항이 없는 과제(백지 테스트 등 total 0)는 내면 끝(2026-12-29) — DB 127 student_bundle 의 'rv', superstar 는 표에서 직접 계산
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
    return tot === 0 || got >= tot;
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
  g.WKS = { PCT: PCT, of: of, rvOf: rvOf, calc: calc, dayTotal: dayTotal };
})(typeof window !== 'undefined' ? window : this);
