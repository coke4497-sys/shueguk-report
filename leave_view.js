/* 퇴원보고서 그리기 — 학부모님 화면(leave.html)과 선생님 미리보기(leave_report.html)가 함께 쓴다 (2026-12-25 원장님) */
(function (g) {
  var CSS = '.lv{background:#fff;border-radius:20px;padding:30px 26px;color:#2A332F;font-family:"Gowun Dodum","Apple SD Gothic Neo",sans-serif;font-size:15.5px;line-height:1.75;word-break:keep-all;overflow-wrap:anywhere}' +
    '.lv .br{font-family:"Gowun Batang",serif;font-size:13px;color:#4C6E66;margin:0}' +
    '.lv h1{font-family:"Do Hyeon",sans-serif;font-weight:400;font-size:32px;line-height:1.25;margin:4px 0 14px}' +
    '.lv .who{background:#EAF1EC;border-radius:14px;padding:14px 16px;margin:0 0 24px}' +
    '.lv .who b{font-family:"Gowun Batang",serif;font-size:19px}.lv .who span{display:block;font-size:14px;color:#4F5C56}' +
    '.lv h2{font-family:"Gowun Batang",serif;font-size:18px;margin:26px 0 10px;color:#33443C}' +
    '.lv h3{font-family:"Do Hyeon",sans-serif;font-weight:400;font-size:17px;color:#4C6E66;margin:14px 0 4px}' +
    '.lv ul{list-style:none;margin:0;padding:0}.lv li{display:flex;gap:12px;padding:6px 0;border-bottom:1px solid #EEF2EF}.lv li:last-child{border:0}' +
    '.lv li i{font-style:normal;flex:none;min-width:44px;font-family:"Do Hyeon",sans-serif;color:#65726B}' +
    '.lv .bx{border-radius:14px;padding:14px 16px;white-space:pre-wrap}.lv .g{background:#EAF1EC}.lv .m{background:#F9F3E0}.lv .t{background:#F3EEF8}.lv .pg{background:#F2F5F3;margin-top:14px;font-size:14.5px}.lv .pg a{display:block;width:max-content;margin-top:8px;background:#EDE4F4;color:#5A4A6A;border-radius:999px;padding:8px 18px;font-weight:700;text-decoration:none}' +
    '.lv .sg{text-align:right;margin:18px 0 0;font-family:"Gowun Batang",serif}.lv .no{color:#8a958f}' +
    '@media print{.lv .pg a{display:none}.lv{border-radius:0;padding:0}.lv .bx,.lv .who{-webkit-print-color-adjust:exact;print-color-adjust:exact}.lv li,.lv .bx{break-inside:avoid}}';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function plain(n) { return String(n || '').replace(/[A-Z]$/, ''); }
  function day(y) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(y || ''); return m ? m[1] + '. ' + (+m[2]) + '. ' + (+m[3]) + '.' : ''; }
  function html(r) {
    var h = '<div class="lv"><p class="br">이수경국어학원</p><h1>퇴원보고서</h1><div class="who"><b>' + esc(plain(r.name)) + ' 학생</b><span>' +
      [esc(r.school), esc(r.grade), r.teacher ? '담당 ' + esc(r.teacher) + ' 선생님' : ''].filter(Boolean).join(' · ') + '</span>' +
      (r.from && r.to ? '<span>' + day(r.from) + ' ~ ' + day(r.to) + '</span>' : '') + '</div>';
    var ms = (r.progress || []).filter(function (x) { return x && (x.lines || []).length; });
    h += '<h2>최근 진도 상황</h2>' + (ms.length ? '' : '<p class="no">아직 적은 내용이 없습니다.</p>');
    ms.forEach(function (x) {
      h += '<h3>' + (+String(x.m).slice(5, 7)) + '월</h3><ul>' + x.lines.map(function (l) {
        var m = /^(\d{1,2}\/\d{1,2})\s+([\s\S]+)$/.exec(l);
        return '<li>' + (m ? '<i>' + esc(m[1]) + '</i><span>' + esc(m[2]) + '</span>' : '<span>' + esc(l) + '</span>') + '</li>';
      }).join('') + '</ul>';
    });
    // 학생 페이지는 퇴원 뒤 1달 동안 열려 있다 — 상세 진도 안내(2026-12-25 원장님)
    if (r.until) h += '<div class="bx pg">상세한 진도 상황은 학생 페이지의 [수업 리포트]에서 확인하실 수 있습니다.\n학생 페이지는 퇴원 후 1달 동안, ' + day(r.until) + '까지 열려 있어요.' +
      (r.page ? '<a href="https://coke4497-sys.github.io/shueguk-report/s.html?key=' + encodeURIComponent(r.page) + '" target="_blank" rel="noopener">학생 페이지 열기</a>' : '') + '</div>';
    [['잘한 점', r.good, 'g'], ['보완할 점', r.improve, 'm'], ['인사말', r.greet, 't']].forEach(function (b) {
      if (String(b[1] || '').trim()) h += '<h2>' + b[0] + '</h2><div class="bx ' + b[2] + '">' + esc(String(b[1]).trim()) + '</div>';
    });
    return h + '<p class="sg">' + (r.date ? day(r.date) + '<br>' : '') + '이수경국어학원' + (r.teacher ? ' ' + esc(r.teacher) + ' 드림' : '') + '</p></div>';
  }
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  g.LeaveView = { html: html, esc: esc, plain: plain };
})(window);
