/**
 * SHUEGUK 시험 복기 — 통합 Apps Script 웹앱 v5
 *  (읽기 + 제출 수집 + 제출결과 조회 + 시험 등록 / 시험범위·세부유형·지문그룹 지원)
 *
 *  (1) 보고서 읽기   : ?id=서정고3화작 → 제목·시험범위·총평·문항(영역·세부유형·형식·난도·내용·지문그룹) 반환
 *  (2) 제출 수집     : 학생 '선생님께 제출' → '제출결과' 탭에 한 행씩 저장
 *  (3) 제출결과 조회 : ?results=서정고3화작 → 제출 학생 목록 반환
 *  (4) 보고서 목록   : ?list=1 → 등록된 시험 목록 반환
 *  (5) 시험 등록     : m.html POST(action:createReport) → '보고서목록'·'문항' 탭에 저장
 *  (6) 학생 개별페이지: ?key=토큰 → 학생 식별(성적 잠금). ?key=토큰&pw=부모님8자리 → 성적까지 반환 (s.html)
 *      · 접근코드(토큰) 생성: 편집기에서 assignAccessCodes() 한 번 실행 → '학생정보' L열 자동 채움
 *  (7) 선생님 한마디 저장: t.html POST(action:saveTeacherNote, rowIndex, name, note) → '제출결과' I열 기록
 *
 * ───────────────────────────────────────────────────────────────
 * [시트 탭 / 열]  ※ v4에서 새 열을 "뒤에 추가"만 했으므로 기존 시험도 그대로 동작합니다.
 *  ① 보고서목록   A:ID | B:제목 | C:총평 | D:시험범위                                  ★D 신규
 *  ② 문항         A:보고서ID | B:번호 | C:영역(상위) | D:형식(객/서술) | E:난도 | F:내용 | G:세부유형(하위) | H:지문그룹   ★G·H 신규
 *  ③ 제출결과     제출일시 | 시험 | 학교 | 학년 | 이름 | 틀린문항수 | 틀린문항·반성 | 다음시험다짐 | 선생님의한마디 | 예상점수 | 부모님연락처   ★K 신규(010 제외 8자리 · 학생 매칭 키)
 *  ④ 학생정보     A:학생ID(부모님8자리=비밀번호) | B:이름 | C:학교 | D:학년 | E:담당교사 | F:메모 | G:정규가 | H:정규나 | I:내신진도 | J:내신확인 | K:재원여부 | L:접근코드(토큰) | M:학생연락처(8자리, 선택)   ★신규 탭
 *  ⑤ 공지         A:작성일 | B:대상유형(전체/학년/개인/일부) | C:대상 | D:제목 | E:내용 | F:게시(빈칸=노출, N/숨김/off=숨김)   ★알려드립니다 탭
 *
 * [업데이트] 기존 코드를 전부 지우고 이 코드로 교체 → 저장
 *   → 배포 → 배포 관리 → 기존 배포 옆 연필(편집) → 버전 '새 버전' → 배포  (같은 URL 유지)
 *   ※ '보고서목록'·'문항' 탭의 새 열 머리글(D / G·H)은 시험을 한 번 등록하면 자동으로 채워집니다.
 * ───────────────────────────────────────────────────────────────
 */

var TAB_LIST     = '보고서목록';
var TAB_ITEMS    = '문항';
var TAB_RESULT   = '제출결과';
var TAB_STUDENTS = '학생정보';   // 학생 명단 (A:학생ID=부모님번호8자리 | B:이름 | C:학교 | D:학년 | E:담당교사 | F:메모 | G~J:시간표 | K:재원여부)
var TAB_NOTICE   = '공지';        // 알려드립니다 (A:작성일 | B:대상유형(전체/학년/개인/일부) | C:대상 | D:제목 | E:내용 | F:게시)
var TAB_ASSIGN   = '배정';        // 도구별 배정 (A:작성일 | B:도구 | C:항목 | D:대상유형 | E:대상 | F:마감 | G:비고) — H WORK·클리닉·주말 공용
var ANALYSIS_TOOL = '지필고사 분석지';   // '배정' 탭에서 지필고사 분석지 배정을 구분하는 도구명 (항목=시험ID)

// 클리닉 신청(별도 스프레드시트) — 학생 페이지에 '내 클리닉 신청'을 토큰으로 조회해 표시
var CLINIC_SHEET_ID = '1q-D_cGhSpVgX5epGKIVy-HH9P26ygj-TeT9yrMaHAO8';
var CLINIC_TAB      = '응답';     // 제출시각|이름|학교|전화뒤4|클리닉시간|유형|영역|구체내용|질문개수|메모|토큰(신규)

// ── 슈퍼스타 별(경험치) 시스템 ─────────────────────────────
// 별 적립 규칙(자동): 지필 평가지 시험당 +2 / 클리닉 주·시간대당 +1 / 어휘 주차당 +1 / 과제 항목당 +1
// (모든 항목이 '단위' 기준 — 같은 것을 여러 번 제출·신청해도 별은 1회분만)
// 깜짝 보너스(수동): '별' 탭에 로그로 기록 (star.html에서 부여)
var TAB_STARS  = '별';   // A:일시 B:학생ID C:이름 D:학교 E:별 F:사유
var STAR_RULES = { exam: 2, clinic: 1, voca: 1, hwork: 1, notice: 1, mock: 1, hwcheck: 1, gramma: 1 };   // notice = 공지 확인 1건당, mock = 모의고사 응시 회차당, hwcheck = 숙제 검사 만점(100%) 수업당(2026-09-28 — 가·나 수업 각각, 한 주 최대 2개), gramma = 문법 세트 클리어당(2026-09-16 — 스테이지 5개를 모두 70% 이상, 옛 '회차마다 90%' 규칙 대체)
// 문법 세트 규칙(폴백 집계용 — 원본은 수파베이스 gramma_sets, 029 마이그레이션. 문법 저장소 stage.js와 같은 값): 통과 70%, 세트 = 회차 5개씩(마지막은 남는 만큼).
// GRAMMA_ROUNDS = 카테고리(unit 라벨)별 전체 회차 수 — 마지막 세트가 5개 미만일 때 판정에 필요. **문법 manifest에 회차를 더하면 여기도 갱신할 것**(모르는 카테고리는 5개 꽉 찬 세트만 센다).
var GRAMMA_PASS = 70, GRAMMA_SET = 5;
var GRAMMA_ROUNDS = { '음운': 20, '형태소': 10, '형태소 레벨2': 10, '한글 맞춤법': 32, '한글 맞춤법 레벨2': 222 };
// 문법 테스트 결과 시트(shueguk-gramma Code.gs가 쓰는 스프레드시트) ID — 비우면 이 폴백 경로에서 문법 별은 0으로 계산된다.
// 원본 집계는 수파베이스 gramma_results(리포트 027 마이그레이션)로 학생 페이지(student_bundle)·순위(superstar computeRanking)가 한다.
var GRAMMA_SHEET_ID = '1aofZTG14J7Teqyi7He_oC0itMd-9HcNA_RavRvdrdkw';   // 2026-09-13 사용자 제공 — 첫 탭 머리글 time·name·school·grade·phone8·unit·round·score·details
var GRAMMA_STAR_FROM = '2026-09-13';   // 이 날짜(제출 시각 time 열, yyyy-MM-dd) 이후 제출만 별로 센다 — 수파베이스 gramma_results(원본)가 이 날부터 쌓이므로 폴백도 같은 범위. 지난 기록도 세려면 원본에 백필하고 이 값을 비울 것.
var HWORK_STAR_UNTIL = '2026-11-21';   // H WORK 별 +1 은 2026-11-22 부터 중지(2026-11-22 원장님) — 이 날짜(제출시각, yyyy-MM-dd)까지 낸 제출만 별로 센다. 시각이 없으면 센다. s.html·superstar.html 과 세 벌.
var TAB_NOTICE_READ = '공지확인';   // A:일시 B:학생ID C:이름 D:학교 E:공지키(작성일|제목)
// 어휘·H WORK·주말 모의고사 자동 적립용 스프레드시트 ID (비우면 그 항목은 0으로 계산)
var VOCA_SHEET_ID  = '1AVDyKpBj9kSW5hzSzOieVIZpV6FnIpcFMjsjUyuGAbE';   // 어휘 결과 시트
var HWORK_SHEET_ID = '1nFZ2HVAnCyCv_NOoAPXhA1VC_T7BBqwUWNWBta4-qFE';   // H WORK 시트
var HWORK_TAB      = '제출기록';   // H WORK 제출 기록 탭 이름 (H WORK 백엔드의 SHEET_SUB와 동일)
var OMR_SHEET_ID   = '1hd1huZpppBue5rlBVMZc2-wAbZ91PitFiBGT12Cq7YQ';   // 주말 모의고사 점수입력(OMR) 시트
var OMR_TAB        = '응답';       // OMR 제출 기록 탭 (omr_code.gs의 응답 시트)
var SIGNUP_SHEET_ID = '1pB05VXT__-kJHoNpQxQSxbm4PhlB6XuJ7EvVG79pW14'; // 주말 모의고사 신청 시트 (퇴원 정리 검색용)
var SIGNUP_TAB      = '신청';

// 설정 탭 — 학생 페이지 기능 켜고/끄기 (A:항목 | B:값). 예: '어휘 테스트' | '중단'
var TAB_CONFIG = '설정';
var TEACHER_PW = 'sh';   // 티쳐스 페이지에서 어휘 켜기/끄기 할 때 쓰는 비밀번호 (원하면 변경)

// ── 숙제 검사 (정규 수업 기간, hwcheck.html) ─────────────────
// '숙제검사' 탭: A일시 B주차(수~일 단위 주의 수요일 yyyy-MM-dd) C접근코드 D이름 E학교 F학년
//               G항목점수(JSON) H만점 I점수% J공개메모 K비공개메모 L상태('미제출'/빈칸) M대책 N대책완료('완료'/빈칸)
// 항목 목록은 '설정' 탭의 '숙제검사 항목'(쉼표 구분). 주차·학생당 1행(덮어쓰기).
// 미제출이면 점수 0% + 이후 대책(재검사 약속 등)을 기록. 대책은 교사 화면에만 보이고,
// 교사 화면의 '미제출 대책' 목록에서 확인(완료) 표시로 처리 여부를 관리한다.
// 만점(100%) 주차는 슈퍼스타 별 1개로 집계(STAR_RULES.hwcheck).
var TAB_HWCHECK = '숙제검사';

// ── 정규 시간표 (timetable.html) ──────────────────────────────
// '정규시간표' 탭이 반 편성의 원본. 학생 이동 시 '학생정보'의 정규가/나 열도 함께 갱신되어
// 학생 개별 페이지(s.html)·숙제 검사(hwcheck.html)에 자동 반영된다.
var TAB_TIMETABLE = '정규시간표';   // A:반ID B:요일 C:시작 D:끝 E:위치 F:담당T G:반이름 H:학생명단(공백 구분)
var TAB_TIMETABLE_EXAM = '내신시간표';   // 내신 대비 시간표 — 구조 동일, 학생정보 정규가/나에는 반영하지 않음
var TAB_TT_LOG = '시간표이동기록';  // A:일시 B:구분(영구/1회/추가/빼기) C:학생 D:from반ID E:from반 F:to반ID G:to반 H:사유 I:시간표(정규/내신)
var TT_ONCE_DAYS = 8;               // 1회 이동을 시간표에 표시하는 기간(일)
var TAB_ATTEND = '출석기록';        // A:날짜(yyyy-MM-dd) B:시간표(정규/내신) C:반ID D:학생 E:상태(출석/지각/결석) F:메모 G:기록일시
var TAB_TT_MEMO = '시간표메모';     // A:날짜(yyyy-MM-dd) B:메모(오늘의 이슈) C:기록일시
var TAB_TT_PERIOD = '기간설정';     // A:주차수요일(yyyy-MM-dd) B:구분(정규/내신) C:기록일시 D:학년예외(JSON {학년:구분}, 2026-10-11) — 슈국 캘린더 주별 기간
var TAB_EXAM_SCHED = '지필일정';    // A:유형(기간/과목) B:학교 C:시작일(과목은 해당일) D:종료일 E:내용 F:기록일시 — 슈국 캘린더 지필고사 일정
var TAB_EDIT_REQ = '수정요청';
var TAB_ALIM = '알림톡기록';       // A:기록일시 B:종류(결석) C:학생 D:받는분(학부모1/학부모2/학생) E:번호 F:반 G:수업일 H:결과(성공/실패) I:메시지 J:그룹ID — 카카오 알림톡 발송 기록 (2026-09-11)      // A:기록일시 B:작성자 C:화면 D:내용 E:상태(접수됨/처리 완료/보류) F:처리메모 G:처리일시 — 티쳐스 수정 요청함

var HWCHECK_ITEMS_KEY = '숙제검사 항목';
var HWCHECK_DEFAULT_ITEMS = ['숙제 수행', '오답 처리'];
var HWCHECK_STARS_MAX = 6;   // 항목당 별 0~6개

/* ── 접속 폭주 대비 (성능) ─────────────────────────────────────
 * 학생 개인 페이지 요청 1건이 시트를 10번 넘게(외부 스프레드시트 4개 포함) 읽어
 * 접속이 몰리면 서버가 밀리던 문제를 줄인다.
 *  ① tabValues_ : 한 요청 안에서 같은 탭을 여러 번 읽지 않는 실행 단위 메모.
 *     (Apps Script는 요청마다 전역이 초기화되므로 요청 사이에는 남지 않는다)
 *  ② extSnap_ : 외부 스프레드시트(클리닉·어휘·H WORK·OMR)를 필요한 문자열만
 *     압축해 짧게 캐시 — 전 학생이 같은 스냅샷을 공유한다. 캐시 실패(용량 초과 등)
 *     시에는 그냥 매번 읽으므로 동작은 같고 속도만 떨어진다.
 *     ※ 새 제출은 캐시 수명(어휘·H WORK·OMR 60초, 클리닉 30초) 안에만 늦게 보인다. */
var MEMO_ = {};
/* 학생 페이지가 매번 읽는 탭은 짧게 캐시해 전 학생이 공유한다.
 * (제출결과는 크기·최신성 때문에 캐시하지 않고 요청 내 메모만 사용)
 * 관리 기능이 해당 탭을 고치면 dropTab_ 으로 즉시 비워 반영이 늦지 않게 한다.
 * ※ 캐시를 거친 값은 날짜가 ISO 문자열로 돌아오는데, 이 탭들의 소비처는 모두
 *   String()/new Date() 변환을 거치므로 표시·판정이 달라지지 않는다. */
var TAB_CACHE_TTL_ = {};
TAB_CACHE_TTL_[TAB_STUDENTS] = 60;
TAB_CACHE_TTL_[TAB_NOTICE] = 60;
TAB_CACHE_TTL_[TAB_NOTICE_READ] = 60;
TAB_CACHE_TTL_[TAB_ASSIGN] = 60;
TAB_CACHE_TTL_[TAB_CONFIG] = 60;
TAB_CACHE_TTL_[TAB_STARS] = 60;
TAB_CACHE_TTL_[TAB_LIST] = 120;
TAB_CACHE_TTL_[TAB_ITEMS] = 120;
TAB_CACHE_TTL_[TAB_HWCHECK] = 60;
TAB_CACHE_TTL_[TAB_RESULT] = 60;   // 학생 페이지가 열릴 때마다 전체 읽기 — 지필 제출이 쌓여도 느려지지 않게 (제출 시 즉시 무효화)
function tabValues_(ss, tab) {
  var k = 'tab:' + tab;
  if (k in MEMO_) return MEMO_[k];
  var ttl = TAB_CACHE_TTL_[tab];
  if (ttl) {
    try {
      var hit = CacheService.getScriptCache().get(k);
      if (hit) return (MEMO_[k] = JSON.parse(hit));
    } catch (e) {}
  }
  var sh = ss.getSheetByName(tab);
  var v = sh ? sh.getDataRange().getValues() : null;
  if (ttl && v) { try { CacheService.getScriptCache().put(k, JSON.stringify(v), ttl); } catch (e) {} }  // 100KB 초과 등이면 캐시 없이 진행
  return (MEMO_[k] = v);
}
function dropTab_(tab) {
  delete MEMO_['tab:' + tab];
  try { CacheService.getScriptCache().remove('tab:' + tab); } catch (e) {}
}
/* ── 큰 기록 시트 꼬리 읽기 (성능) ─────────────────────────────
 * '출석기록'·'시간표이동기록'은 매일 행이 쌓여 전체 읽기가 갈수록 느려진다.
 * 두 시트 모두 기록일시 순으로 아래에 쌓이므로, 아래(최신)에서 위로 900행씩 읽다가
 * 기록일시가 since보다 오래된 행을 만나면 멈춘다. (미래 날짜 선기록·소급 기록을 위해
 * 호출부는 since에 넉넉한 여유를 둘 것 — 출석 14일, 이동기록 60일)
 * 반환 { rows, start }: rows[0]의 시트 행번호가 start (행번호 계산·수정용). */
function sheetTail_(sh, tsCol0, sinceMs) {
  var last = sh.getLastRow(), cols = sh.getLastColumn();
  if (last < 2 || cols < 1) return { rows: [], start: 2 };
  var CHUNK = 900, end = last, out = [];
  while (end >= 2) {
    var start = Math.max(2, end - CHUNK + 1);
    var v = sh.getRange(start, 1, end - start + 1, cols).getValues();
    out = v.concat(out);
    var ts = v[0][tsCol0];
    var t = (ts && ts.getTime) ? ts.getTime() : Date.parse(String(ts || ''));
    if (start === 2 || (t && t < sinceMs)) return { rows: out, start: start };
    end = start - 1;
  }
  return { rows: out, start: 2 };
}
function daysAgoMs_(baseYmd, days) {
  var t = Date.parse(String(baseYmd || '')) || Date.now();
  return t - days * 24 * 3600 * 1000;
}

/** 검증→쓰기를 한 덩어리로 묶는 잠금 래퍼. 행 번호로 지우거나 고치는 함수는 반드시 이걸 통과시킬 것.
 *  (잠금 없이 "행 확인 → 삭제"를 하면, 그 사이 다른 사람이 앞 행을 지웠을 때 엉뚱한 행이 지워진다.) */
function withLock_(fn, waitMs) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(waitMs || 10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try { return fn(); } finally { try { lock.releaseLock(); } catch (e) {} }
}
function extSnap_(key, ttlSec, build) {
  var mk = 'snap:' + key;
  if (MEMO_[mk]) return MEMO_[mk];
  try {
    var hit = CacheService.getScriptCache().get(key);
    if (hit) return (MEMO_[mk] = JSON.parse(hit));
  } catch (e) {}
  var snap = build();
  try { CacheService.getScriptCache().put(key, JSON.stringify(snap), ttlSec); } catch (e) {}
  return (MEMO_[mk] = snap);
}

/* H WORK '제출기록' 스냅샷 — 행: [강사, 제목, 이름, 학교, 학년] (모두 문자열) */
function hworkSnap_() {
  return extSnap_('hworkSnap', 60, function () {
    var snap = { ok: false, has: {}, rows: [] };
    if (!HWORK_SHEET_ID) return snap;
    var sh = null;
    try {
      var hss = SpreadsheetApp.openById(HWORK_SHEET_ID);
      if (HWORK_TAB) sh = hss.getSheetByName(HWORK_TAB);
      if (!sh) {   // 탭 이름이 비어 있으면 '제출시각'+'이름' 머리글이 있는 탭을 자동 탐색
        var all = hss.getSheets();
        for (var t = 0; t < all.length; t++) {
          if (all[t].getLastRow() < 1) continue;
          var head = all[t].getRange(1, 1, 1, Math.max(all[t].getLastColumn(), 1)).getValues()[0]
            .map(function (h) { return String(h || '').trim().toLowerCase(); });
          if (idxOfAny_(head, ['이름', 'name']) >= 0 && idxOfAny_(head, ['제출시각', '제출일시', 'time']) >= 0) { sh = all[t]; break; }
        }
      }
    } catch (e) { return snap; }
    if (!sh) return snap;
    var v = sh.getDataRange().getValues();
    snap.ok = true;
    if (v.length < 2) return snap;
    var H = v[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
    var iName = idxOfAny_(H, ['name', '이름']), iSchool = idxOfAny_(H, ['school', '학교']);
    var iTitle = idxOfAny_(H, ['제목', 'title']), iTeach = idxOfAny_(H, ['강사']), iGrade = idxOfAny_(H, ['학년', 'grade']);
    var iTs = idxOfAny_(H, ['제출시각', '제출일시', 'time', '일시']);
    snap.has = { name: iName >= 0, school: iSchool >= 0, title: iTitle >= 0, teacher: iTeach >= 0, grade: iGrade >= 0, ts: iTs >= 0 };
    for (var i = 1; i < v.length; i++) {
      snap.rows.push([
        iTeach  >= 0 ? String(v[i][iTeach]  || '') : '',
        iTitle  >= 0 ? String(v[i][iTitle]  || '') : '',
        iName   >= 0 ? String(v[i][iName]   || '') : '',
        iSchool >= 0 ? String(v[i][iSchool] || '') : '',
        iGrade  >= 0 ? String(v[i][iGrade]  || '') : '',
        iTs     >= 0 ? hworkYmd_(v[i][iTs]) : ''      // 제출 날짜 yyyy-MM-dd (별 중지 날짜 대조용)
      ]);
    }
    return snap;
  });
}

/* 어휘 결과 시트 스냅샷 — 행: [이름, 주차, 학년, 학교] */
function vocaSnap_() {
  return extSnap_('vocaSnap', 60, function () {
    var snap = { ok: false, has: {}, rows: [] };
    if (!VOCA_SHEET_ID) return snap;
    var sh;
    try { sh = SpreadsheetApp.openById(VOCA_SHEET_ID).getSheets()[0]; } catch (e) { return snap; }
    if (!sh) return snap;
    var v = sh.getDataRange().getValues();
    snap.ok = true;
    if (v.length < 2) return snap;
    var H = v[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
    var iName = idxOfAny_(H, ['name', '이름']), iRound = idxOfAny_(H, ['round', '주차', '회차']), iGrade = idxOfAny_(H, ['grade', '학년']), iSchool = idxOfAny_(H, ['school', '학교']);
    snap.has = { name: iName >= 0, round: iRound >= 0, grade: iGrade >= 0, school: iSchool >= 0 };
    for (var i = 1; i < v.length; i++) {
      snap.rows.push([
        iName   >= 0 ? String(v[i][iName]   || '') : '',
        iRound  >= 0 ? String(v[i][iRound]  || '') : '',
        iGrade  >= 0 ? String(v[i][iGrade]  || '') : '',
        iSchool >= 0 ? String(v[i][iSchool] || '') : ''
      ]);
    }
    return snap;
  });
}

/* 주말 모의고사(OMR) 응답 스냅샷 — 행: [학생ID, 이름, 학교, 회차, 학년] */
function omrSnap_() {
  return extSnap_('omrSnap', 60, function () {
    var snap = { ok: false, has: {}, rows: [] };
    if (!OMR_SHEET_ID) return snap;
    var sh;
    try { sh = SpreadsheetApp.openById(OMR_SHEET_ID).getSheetByName(OMR_TAB); } catch (e) { return snap; }
    if (!sh) return snap;
    snap.ok = true;
    if (sh.getLastRow() < 2) return snap;
    var v = sh.getDataRange().getValues();
    var H = v[0];
    var iId = H.indexOf('학생ID'), iN = H.indexOf('이름'), iS = H.indexOf('학교'), iE = H.indexOf('회차'), iG = H.indexOf('학년');
    snap.has = { id: iId >= 0, name: iN >= 0, school: iS >= 0, round: iE >= 0, grade: iG >= 0 };
    for (var i = 1; i < v.length; i++) {
      snap.rows.push([
        iId >= 0 ? String(v[i][iId] || '') : '',
        iN  >= 0 ? String(v[i][iN]  || '') : '',
        iS  >= 0 ? String(v[i][iS]  || '') : '',
        iE  >= 0 ? String(v[i][iE]  || '') : '',
        iG  >= 0 ? String(v[i][iG]  || '') : ''
      ]);
    }
    return snap;
  });
}

/* 클리닉 '응답' 스냅샷 — 행: [토큰, 학생ID, 클리닉시간, 신청주키, 제출시각문자열]
 * (신청주키·제출시각은 원본 셀 값으로 미리 계산해 두어 기존 표시·집계와 동일) */
function clinicSnap_() {
  // 캐시 키 clinicSnap2: 행 형식이 바뀌어(요청 상세 추가) 옛 캐시와 충돌하지 않게 함
  return extSnap_('clinicSnap2', 30, function () {
    var snap = { ok: false, has: {}, rows: [] };
    var sh;
    try { sh = SpreadsheetApp.openById(CLINIC_SHEET_ID).getSheetByName(CLINIC_TAB); } catch (e) { return snap; }
    if (!sh) return snap;
    var v = sh.getDataRange().getValues();
    snap.ok = true;
    if (v.length < 2) return snap;
    var H = v[0];
    var iTok = H.indexOf('토큰'), iSid = H.indexOf('학생ID'), iDate = H.indexOf('제출시각'), iTime = H.indexOf('클리닉시간');
    var iType = H.indexOf('유형'), iArea = H.indexOf('영역'), iCont = H.indexOf('구체내용'),
        iCnt = H.indexOf('질문개수'), iMemo = H.indexOf('메모');
    snap.has = { tok: iTok >= 0, sid: iSid >= 0, date: iDate >= 0, time: iTime >= 0 };
    // 시트가 제출시각을 날짜 값으로 바꿔둔 경우도 "yyyy-MM-dd HH:mm" 문자열로 통일
    function ts(x) {
      if (x instanceof Date && !isNaN(x.getTime())) return Utilities.formatDate(x, 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
      return String(x || '').trim();
    }
    function cell(idx, i) { return idx >= 0 ? String(v[i][idx] || '').trim() : ''; }
    for (var i = 1; i < v.length; i++) {
      snap.rows.push([
        iTok  >= 0 ? String(v[i][iTok]  || '') : '',
        iSid  >= 0 ? String(v[i][iSid]  || '') : '',
        iTime >= 0 ? String(v[i][iTime] || '') : '',
        clinicWeekKey_(iDate >= 0 ? v[i][iDate] : ''),
        ts(iDate >= 0 ? v[i][iDate] : ''),
        cell(iType, i), cell(iArea, i), cell(iCont, i), cell(iCnt, i), cell(iMemo, i)
      ]);
    }
    return snap;
  });
}

/* ── 주말 모의고사 신청 조회 (학생 개별 페이지용) ─────────────────
 * 학생 페이지가 신청 서버(JSONP)를 따로 부를 때 시간 초과로 '신청함' 표시가
 * 오락가락하던 문제를 없애기 위해, 리포트 응답에 이번 주 신청 내역을 함께 담는다.
 * 매칭·주차 규칙은 신청 백엔드(signup_code.gs mySignups)와 동일. */
var SIGNUP_SHEET_ID = '1pB05VXT__-kJHoNpQxQSxbm4PhlB6XuJ7EvVG79pW14';
var SIGNUP_TAB = '신청';

// 화요일 시작 주 키 (신청 백엔드 weekKey_와 동일 규칙 · Asia/Seoul)
function signupWeekKey_(v) {
  var d;
  if (v instanceof Date) d = v;
  else {
    var s = String(v || '').trim();
    if (!s) return '';
    d = new Date(s.indexOf('T') > -1 ? s : s.replace(' ', 'T'));
  }
  if (!d || isNaN(d.getTime())) return '';
  var ymd = Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd').split('-');
  var dow = new Date(Date.UTC(+ymd[0], +ymd[1] - 1, +ymd[2], 12)).getUTCDay(); // 0=일..6=토
  var since = (dow - 2 + 7) % 7;                                               // 화요일(2)로부터 지난 날 수
  var tue = new Date(Date.UTC(+ymd[0], +ymd[1] - 1, +ymd[2] - since, 12));
  return Utilities.formatDate(tue, 'Asia/Seoul', 'yyyy-MM-dd');
}
// 주 키(화요일)와 요일로 실제 응시 날짜 라벨 (토=화+4, 일=화+5 — 신청 백엔드와 동일)
function signupDateLabel_(weekKey, day) {
  var p = String(weekKey || '').split('-');
  if (p.length !== 3) return '';
  var offset = (day === '토요일') ? 4 : (day === '일요일') ? 5 : 0;
  var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + offset, 12));
  return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일';
}

/* 신청 시트 스냅샷 — 행: [이름, 학교, 학생ID, 응시요일, 신청주키] */
function signupSnap_() {
  return extSnap_('signupSnap', 30, function () {
    var snap = { ok: false, rows: [] };
    var sh;
    try { sh = SpreadsheetApp.openById(SIGNUP_SHEET_ID).getSheetByName(SIGNUP_TAB); } catch (e) { return snap; }
    if (!sh) return snap;
    var v = sh.getDataRange().getValues();
    snap.ok = true;
    if (v.length < 2) return snap;
    var H = v[0];
    var iN = H.indexOf('이름'), iS = H.indexOf('학교'), iId = H.indexOf('학생ID'),
        iDay = H.indexOf('응시요일'), iT = H.indexOf('제출시각');
    for (var i = 1; i < v.length; i++) {
      snap.rows.push([
        iN   >= 0 ? String(v[i][iN]   || '') : '',
        iS   >= 0 ? String(v[i][iS]   || '') : '',
        iId  >= 0 ? String(v[i][iId]  || '') : '',
        iDay >= 0 ? String(v[i][iDay] || '') : '',
        signupWeekKey_(iT >= 0 ? v[i][iT] : '')
      ]);
    }
    return snap;
  });
}

/* 모의고사 신청 게이트 — 신청 서버가 시트 '설정' 탭에 기록해 둔 신청받기·가능 학년을
 * 읽는다(60초 캐시). 아직 기록이 없으면 null → 학생 페이지가 기존 직접 조회로 폴백.
 * (UrlFetch는 새 권한 승인이 필요해 쓰지 않는다 — 시트 미러 방식, 2026-08-19) */
function mockGates_() {
  return extSnap_('mockGates', 60, function () {
    try {
      var sh = SpreadsheetApp.openById(SIGNUP_SHEET_ID).getSheetByName('설정');
      if (!sh) return null;
      var v = sh.getRange(1, 1, 2, 2).getValues();
      if (String(v[0][0]) !== '신청받기') return null;
      var grades = [];
      try { grades = JSON.parse(String(v[1][1] || '[]')); } catch (e) {}
      if (!grades || !grades.length) return null;
      return { open: String(v[0][1]).trim() === '1', grades: grades.map(String) };
    } catch (e2) { return null; }
  });
}

/* 어휘 응시 여부 — 어휘 서버의 checkTaken_와 같은 규칙(이름+주차 일치 → 응시)을
 * 리포트가 이미 읽는 어휘 스냅샷으로 계산한다 (서버 간 호출 없음). */
function vocaTakenLocal_(name, week) {
  try {
    name = String(name || '').trim();
    var round = String(week == null ? '' : week).trim();
    if (!name || !round) return false;
    var snap = vocaSnap_();
    if (!snap.ok || !snap.has.name || !snap.has.round) return null;   // 조회 불가 → 페이지가 직접 조회
    for (var i = 0; i < snap.rows.length; i++) {
      if (snap.rows[i][1].trim() !== round) continue;
      if (snap.rows[i][0].trim() === name) return true;
    }
    return false;
  } catch (e) { return null; }
}

/* 이번 주 모의고사 신청 내역 [{day, date}] — 없으면 [], 시트 접근 실패 시 null */
function collectMockSignups_(info) {
  try {
    var name = String((info && info.name) || '').trim();
    if (!name) return [];
    var school = String((info && info.school) || '').trim();
    var sid = String((info && info.id) || '').trim();
    var uniq = info && info.nameDup === false;   // 이름이 유일하면 학생ID 불일치는 무시
    var snap = signupSnap_();
    if (!snap.ok) return null;
    var week = signupWeekKey_(new Date());
    var days = ['토요일', '일요일'];
    var seen = {}, out = [];
    for (var i = 0; i < snap.rows.length; i++) {
      var r = snap.rows[i];
      var rn = r[0].trim();
      if (rn !== name && rn !== baseName_(name)) continue;   // 접미사 동명이인(김은수A) 대비
      var rs = r[1].trim();
      if (school && rs && !schoolMatch_(rs, school)) continue;
      var rid = r[2].replace(/^'/, '').trim();
      if (!uniq && rid && sid && rid !== sid) continue;      // 동명이인 구분(양쪽에 ID 있을 때만)
      if (r[4] !== week) continue;                           // 이번 주만
      var day = r[3].trim();
      if (days.indexOf(day) === -1 || seen[day]) continue;
      seen[day] = true;                                      // 같은 요일 중복 신청은 1건으로
      out.push({ day: day, date: signupDateLabel_(week, day) });
    }
    return out;
  } catch (e) { return null; }
}

function doGet(e) {
  var p = (e && e.parameter) ? e.parameter : {};
  // 어휘 테스트 켜짐 상태 + 열린 주차 조회 (티쳐스 페이지 토글·주차 드롭다운용)
  //  grade(학년 '고1'·학년 코드 'h1'·'중등'/'고등')를 주면 그 급의 값, 없으면 공통 값.
  //  levels에 중등·고등 둘 다 담는다(티쳐스 화면용). — 2026-12-16 중등/고등 분리
  if (p.action === 'vocaStatus') {
    var ssv = SpreadsheetApp.getActiveSpreadsheet();
    var stv = vocaCfg_(ssv, vocaLevel_(p.grade));
    return json({ result:'success', open: stv.open, week: stv.week,
                  levels: { '중등': vocaCfg_(ssv, '중등'), '고등': vocaCfg_(ssv, '고등') } });
  }
  // 어휘 테스트 켜기/끄기 (비밀번호 필요) — '설정' 탭에 열림/중단 기록
  //  level('중등'|'고등')을 주면 그 급의 항목('어휘 테스트 중등'), 없으면 공통 항목(옛 화면 호환)
  if (p.action === 'setVoca') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    var vopen = (p.open === '1' || p.open === 'true');
    var ssv2 = SpreadsheetApp.getActiveSpreadsheet();
    var vkey = vocaCfgKey_('어휘 테스트', p.level);
    setConfig_(ssv2, vkey, vopen ? '열림' : '중단');
    logConfig_(ssv2, vkey, vopen ? '열림' : '중단');
    return json({ result:'success', open: vopen, level: vocaLevel_(p.level) || '' });
  }
  // 열린 어휘 주차 지정 (비밀번호 필요) — '설정' 탭에 주차 번호 기록 (level은 setVoca와 같음)
  if (p.action === 'setVocaWeek') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    var wset = parseInt(p.w, 10);
    if (!(wset >= 1)) return json({ result:'error', message:'bad week' });
    var ssw = SpreadsheetApp.getActiveSpreadsheet();
    var wkey = vocaCfgKey_('어휘 주차', p.level);
    setConfig_(ssw, wkey, String(wset));
    logConfig_(ssw, wkey, String(wset));
    return json({ result:'success', week: wset, level: vocaLevel_(p.level) || '' });
  }
  // 학생 명단(roster) — 티쳐스 공지·선택 위젯용. 민감정보(학생ID=비밀번호)는 제외.
  if (p.action === 'roster')     { return getRoster(); }
  // 문항 내용 패턴 — 지금까지 등록된 문항에서 반복 유형을 빈도순으로 (m.html 드롭다운용)
  if (p.action === 'txtPatterns') { return getTxtPatterns(); }
  // 공지 목록(관리용) — 비밀번호 필요
  if (p.action === 'noticeList') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getNoticeList();
  }
  // 학생 개인 페이지 링크 목록(관리용, links.html) — 비밀번호 필요 (접근코드 포함이므로 공개 금지)
  if (p.action === 'studentLinks') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getStudentLinks();
  }
  // 통합 부팅 조회 (timetable.html) — 비밀번호 필요
  if (p.action === 'ttBoot') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return ttBoot(p);
  }
  // 통합 부팅 조회 (hwcheck.html) — 비밀번호 필요
  if (p.action === 'hwcheckBoot') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return hwcheckBoot(p);
  }
  // 정규 시간표 조회(교사용, timetable.html) — 비밀번호 필요
  if (p.action === 'timetableList') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getTimetable(p.book);
  }
  // 정규 시간표 이동 기록 (timetable.html) — 비밀번호 필요
  if (p.action === 'timetableLog') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getTimetableLog();
  }
  // 결석자 영상보충 목록 (timetable.html) — 비밀번호 필요
  if (p.action === 'attendAbsentList') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getAttendAbsentList(p.book);
  }
  // 출석 기록 조회 (timetable.html 오늘의 시간표) — 비밀번호 필요
  if (p.action === 'attendList') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getAttendList(p.date, p.book);
  }
  // 학생 한 명의 출석 이력 (timetable.html 학생 출석 이력) — 정규+내신·보충 처리·1회 이동을 왕복 1번에
  if (p.action === 'attendStudent') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getAttendStudent(p.name, p.from, p.to);
  }
  // 출석 비성실 경고 대상자 (timetable.html) — 기간 내 전 학생의 지각·결석·1회 이동 집계
  if (p.action === 'attendWarnList') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getAttendWarnList(p.from, p.to);
  }
  // 주차 조회 (timetable.html 주차별 시간표) — 비밀번호 필요
  if (p.action === 'timetableWeek') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getTimetableWeek(p.from, p.to, p.book);
  }
  // 주별 기간(정규/내신) 조회 (timetable.html 슈국 캘린더) — 비밀번호 필요
  if (p.action === 'ttPeriodList') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getTtPeriodList();
  }
  // 지필고사 일정 조회 (슈국 캘린더) — ?action=examSched&pw=&from=yyyy-MM-dd&to=yyyy-MM-dd
  if (p.action === 'examSched') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getExamSched(p.from, p.to);
  }
  // 오늘의 이슈 메모 조회 (timetable.html) — 비밀번호 필요
  if (p.action === 'ttMemoList') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getTtMemoList(p.from, p.to);
  }
  // 알림톡 — 설정 상태(값 없이 있다/없다만)·템플릿 문구 / 발송 기록 (timetable.html) — 비밀번호 필요
  if (p.action === 'alimConfig') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return alimConfigGet();
  }
  if (p.action === 'alimLog') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return alimLogGet(p.from, p.to, p.limit);
  }
  // 시간표 수정 요청 목록 (timetable.html 수정 요청함 — 클로드 코드 세션도 이 액션으로 읽음) — 비밀번호 필요
  if (p.action === 'editReqList') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getEditReqList();
  }
  // 내신 대비 기록 조회 (naeshin.html) — 비밀번호 필요. ?action=naeshinGet&period=26-2-중간&classId=n001[&scopeKey=공유:고1|화정]
  if (p.action === 'naeshinGet') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getNaeshin(p.period, p.classId, p.scopeKey);
  }
  // 별 보너스 로그(관리용) — 비밀번호 필요
  // 슈퍼스타 TOP 10 순위 — 전 재원생 별 집계 (비밀번호 필요)
  if (p.action === 'starRank') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getStarRanking();
  }
  // 슈퍼스타 TOP 30 (학생 공개 — s.html 공지사항 메뉴, 비밀번호 불필요)
  if (p.action === 'starRankTop30') { return getStarRankingPublic(); }
  if (p.action === 'starLog') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getStarLog();
  }
  // 이번 달 신입 슈스 목록 (superstar.html) — 비밀번호 필요
  if (p.action === 'newStudents') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getNewStudents(p.month);
  }
  // 별 더하기 탭 통합 조회 — 순위+선물 기록 한 번에 (superstar.html, 접속 지연 대책)
  if (p.action === 'starBoot') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    var srk = starRankingData_();
    return json({ result:'success', top: (srk || []).slice(0, 30), log: starLogData_() });
  }
  // 퇴원 정리 — 전 시트에서 학생 기록 검색 (개인정보 포함이므로 비밀번호 필요)
  if (p.action === 'exitScan') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return exitScan(p.name, p.sid);
  }
  // 배정 목록(도구별) — 비밀번호 필요. ?action=assignList&tool=H WORK[&item=...]
  if (p.action === 'assignList') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getAssignList(p.tool ? String(p.tool).trim() : '', p.item ? String(p.item).trim() : '');
  }
  // 숙제 검사 — 주차별 기록·항목 조회 (hwcheck.html) — 비밀번호 필요. ?action=hwcheckData[&week=yyyy-MM-dd]
  if (p.action === 'hwcheckData') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getHwcheckData(p.week);
  }
  // 숙제 검사 — 미제출 대책 목록(전 주차) — 비밀번호 필요
  if (p.action === 'hwcheckPlans') {
    if (String(p.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
    return getHwcheckPlans();
  }
  if (p.list)    { return getList(); }
  if (p.results) { return getResults(String(p.results).trim()); }
  if (p.key)     { return getStudent({ key: p.key, pw: p.pw }); }     // ?key=토큰[&pw=번호] → 학생 허브
  if (p.student) { return getStudent({ id: p.student, pw: p.pw }); }  // (테스트용) ?student=학생ID[&pw=번호]
  var id = p.id ? String(p.id).trim() : '';
  if (!id) {
    return json({ result: 'error', message: 'id 파라미터가 없습니다. 예: ?id=서정고3화작' });
  }
  return getReport(id);
}

/* ===== (4) 보고서 목록 전체 ===== */
function getList() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_LIST);
  var reports = [];
  if (sh) {
    var v = sh.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      var id = String(v[i][0]||'').trim();
      if (!id) continue;
      reports.push({ id: id, title: String(v[i][1]||'').trim(), school: String(v[i][4]||'').trim(), grade: String(v[i][5]||'').trim() });
    }
  }
  return json({ result:'success', reports: reports });
}

/* ===== (1) 보고서 읽기 ===== */
function getReport(id) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var listSh = ss.getSheetByName(TAB_LIST);
  var title = '', review = '', scope = '', found = false;
  if (listSh) {
    var lv = listSh.getDataRange().getValues();
    for (var i = 1; i < lv.length; i++) {
      if (String(lv[i][0]).trim() === id) {
        title  = String(lv[i][1] || '');
        review = String(lv[i][2] || '');
        scope  = String(lv[i][3] || '');   // D열: 시험범위
        found = true;
        break;
      }
    }
  }
  if (!found) {
    return json({ result: 'error', message: "'" + id + "' 보고서를 찾을 수 없습니다." });
  }
  var itemSh = ss.getSheetByName(TAB_ITEMS);
  var questions = [];
  if (itemSh) {
    var iv = itemSh.getDataRange().getValues();
    for (var j = 1; j < iv.length; j++) {
      if (String(iv[j][0]).trim() === id) {
        questions.push({
          no:     String(iv[j][1]||''),
          area:   String(iv[j][2]||''),          // C: 영역(상위)
          type:   String(iv[j][3]||''),          // D: 형식(객/서술)
          lv:     String(iv[j][4]||'').trim(),   // E: 난도
          txt:    String(iv[j][5]||''),          // F: 내용
          detail: String(iv[j][6]||''),          // G: 세부유형(하위)
          group:  String(iv[j][7]||''),          // H: 지문그룹
          multi:  isMulti_(iv[j][8]),            // I: 복수선택 유형
          pts:    ptsNum_(iv[j][9])              // J: 배점 (046 — 복기 점수 자동 계산, 0 = 미지정)
        });
      }
    }
  }
  var reviewArr = review.split(/\n\s*\n/).map(function(s){return s.trim();}).filter(Boolean);
  return json({ result:'success', title:title, scope:scope, review:reviewArr, questions:questions });
}

/* ===== (3) 제출결과 조회 ===== */
function getResults(reportId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_RESULT);
  if (!sh) return json({ result:'success', students: [] });

  var matchTitle = '';
  if (reportId && reportId !== 'ALL') {
    var listSh = ss.getSheetByName(TAB_LIST);
    if (listSh) {
      var lv = listSh.getDataRange().getValues();
      for (var k = 1; k < lv.length; k++) {
        if (String(lv[k][0]).trim() === reportId) { matchTitle = String(lv[k][1]||'').trim(); break; }
      }
    }
  }

  // 학생정보 매핑(접근코드·학생ID 조회용): 부모님번호(A) 우선, 이름(B) 보조
  var byPhone = {}, byName = {}, byPhoneName = {}, phoneCount = {}, byBase = {};
  var stSh = ss.getSheetByName(TAB_STUDENTS);
  if (stSh) {
    var stv = stSh.getDataRange().getValues();
    var codeColR = findHeaderCol_(stv[0], '접근코드', STU_CODE_COL);
    for (var s = 1; s < stv.length; s++) {
      var sId = String(stv[s][0] || '').trim();
      var sNm = String(stv[s][1] || '').trim();
      var code = String(stv[s][codeColR] || '').trim();
      if (sId) {
        phoneCount[sId] = (phoneCount[sId] || 0) + 1;
        byPhone[sId] = { code: code, id: sId };
        if (sNm) byPhoneName[sId + '|' + sNm] = { code: code, id: sId };   // 형제 공유번호 구분용
      }
      if (sNm && !byName[sNm]) byName[sNm] = { code: code, id: sId };   // 동명이인은 첫 행만
      // 접미사 제거 이름(이수빈A→이수빈)으로도 찾을 수 있게 — 후보가 여럿이면 번호로 구분
      var bn = baseName_(sNm);
      if (bn && bn !== sNm) { (byBase[bn] = byBase[bn] || []).push({ code: code, id: sId }); }
    }
  }

  var v = sh.getDataRange().getValues();
  // 헤더: 0제출일시 1시험 2학교 3학년 4이름 5틀린문항수 6틀린문항·반성 7다짐 8선생님의한마디 9예상점수 10부모님연락처
  var students = [];
  for (var i = 1; i < v.length; i++) {
    var row = v[i];
    if (!row[4]) continue;
    var examVal = String(row[1]).trim();
    if (reportId && reportId !== 'ALL') {
      if (examVal !== reportId && examVal !== matchTitle) continue;
    }
    var phone = String(row[10] || '').trim();
    var nm = String(row[4] || '').trim();
    // 번호+이름 → 이름 → 번호(그 번호의 학생이 1명일 때만) 순으로 매칭.
    // 형제가 같은 번호를 공유해도 이름으로 구분돼 다른 형제의 링크가 잡히지 않는다.
    var roster = (phone && byPhoneName[phone + '|' + nm])
              || byName[nm]
              || basePick_(byBase[nm], phone)
              || ((phone && phoneCount[phone] === 1) ? byPhone[phone] : null);
    students.push({
      rowIndex: i + 1,
      submittedAt: row[0] ? Utilities.formatDate(new Date(row[0]), 'GMT+9', 'yyyy-MM-dd HH:mm') : '',
      title: String(row[1]||''),
      school: String(row[2]||''),
      grade: String(row[3]||''),
      name: String(row[4]||''),
      wrongCount: row[5] || 0,
      wrongText: String(row[6]||''),
      vow: String(row[7]||''),
      teacherNote: String(row[8]||''),
      score: String(row[9]||''),
      parentPhone: phone,                          // K: 부모님 연락처(010 제외 8자리)
      studentId: roster ? roster.id : phone,       // 학생정보의 학생ID
      accessCode: roster ? roster.code : ''        // 개별 페이지 링크용 토큰
    });
  }
  return json({ result:'success', students: students });
}

/* ===== (6) 학생 개별 페이지 (비밀 링크 + 비밀번호) =====
 *  s.html?key=<접근코드>            → 학생 식별(1차). info(이름·학교·시간표 등)만 반환, 성적은 미포함.
 *  s.html?key=<접근코드>&pw=<번호>  → 비밀번호(=부모님 8자리=학생ID) 일치 시 exams(성적)까지 반환.
 *  (테스트용) ?student=<학생ID> 로도 동일하게 동작. pw 없으면 잠금 상태(authed:false).
 *
 *  '학생정보' 탭 열: 0학생ID(=부모님8자리,비밀번호) 1이름 2학교 3학년 4담당교사 5메모
 *                    6정규가 7정규나 8내신진도 9내신확인 10재원여부 11접근코드(토큰)
 */
var STU_CODE_COL = 11;   // L열: 접근코드(토큰). 헤더로 못 찾으면 이 위치를 사용.

function getStudent(opts) {
  opts = opts || {};
  var key = String(opts.key || '').trim();
  var id  = String(opts.id  || '').trim();
  var pw  = String(opts.pw  || '').trim();
  if (!key && !id) return json({ result:'error', message:'학생 식별 정보가 없습니다.' });

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sv = tabValues_(ss, TAB_STUDENTS);
  if (!sv) return json({ result:'error', message:"'" + TAB_STUDENTS + "' 탭이 없습니다." });
  var codeCol = findHeaderCol_(sv[0], '접근코드', STU_CODE_COL);

  // 학생 행 찾기 (토큰 우선, 없으면 학생ID)
  var r = null;
  for (var i = 1; i < sv.length; i++) {
    var matchRow = key ? (String(sv[i][codeCol] || '').trim() === key)
                       : (String(sv[i][0] || '').trim() === id);
    if (matchRow) { r = sv[i]; break; }
  }
  if (!r) return json({ result:'error', message: key ? '유효하지 않은 링크입니다.' : '학생을 찾을 수 없습니다.' });

  var sid = String(r[0] || '').trim();   // 학생ID(=부모님 8자리)=비밀번호
  var info = {
    id:       sid,
    name:     String(r[1]  || '').trim(),
    school:   String(r[2]  || ''),
    grade:    String(r[3]  || ''),
    teacher:  String(r[4]  || ''),
    memo:     String(r[5]  || ''),
    classA:   String(r[6]  || ''),
    classB:   String(r[7]  || ''),
    progress: String(r[8]  || ''),
    checkup:  String(r[9]  || ''),
    enrolled: String(r[10] || '')
  };

  // 형제 구분: 같은 부모님 8자리(=학생ID)를 가진 학생이 2명 이상이면 '공유 번호'.
  // 이 경우 성적 매칭에 이름까지 확인해 형제 기록이 섞이지 않게 한다.
  var shareCount = 0;
  for (var s2 = 1; s2 < sv.length; s2++) {
    if (String(sv[s2][0] || '').trim() === sid) shareCount++;
  }
  var siblingShared = shareCount > 1;

  // 동명이인 여부: 접미사를 뗀 이름(이승준A→이승준)이 같은 재원 학생이 2명 이상이면 true.
  // 모의고사 신청·성적 조회에서 '이름이 유일하면 8자리 오타가 있어도 매칭'하기 위한 신호
  // (신청서·OMR에 번호를 잘못 적는 경우가 있어, 동명이인일 때만 ID를 엄격 대조).
  // 접미사 등록(이승준A/B/C)도 실명 제출 기록은 '이승준'으로 오므로 같은 가족으로 센다.
  var myBase = baseName_(info.name), nameDupCount = 0;
  for (var n3 = 1; n3 < sv.length; n3++) {
    var rn3 = String(sv[n3][1] || '').trim();
    if (!rn3 || baseName_(rn3) !== myBase) continue;
    if (/^(퇴원|n|no|off|x|중단|비재원|졸업)$/i.test(String(sv[n3][10] || '').trim())) continue;
    nameDupCount++;
  }
  info.nameDup = nameDupCount > 1;

  // 비밀번호 검증: 입력값이 학생ID(부모님 8자리)와 일치해야 성적 공개
  var pwTried = pw !== '';
  var authed  = pwTried && pw === sid;

  var resp = { result:'success', info: info, authed: authed, pwTried: pwTried };
  // 알려드립니다: 이 학생에게 해당하는 공지(비밀번호 없이 key만으로 표시)
  resp.notices = collectNotices_(ss, info, key);
  // 배정된 H WORK: 이 학생에게 배정된 과제만 (학생 개인 페이지용)
  resp.homework = collectAssignments_(ss, info, key, 'H WORK');
  // 제출 여부 표시: H WORK '제출기록'과 대조해 각 과제에 done을 붙인다
  var hwDone = hworkDoneSet_(info.name, String(info.school || '').trim(), String(info.grade || ''));
  resp.homework.forEach(function(h){
    var t = String(h.teacher || '').trim(), c = String(h.code || '').trim();
    h.done = !!(hwDone.byKey[t + '|' + c] || (!t && hwDone.byCode[c]));
  });
  // 지필고사 분석지: 배정(전체/학년/개인/일부) 또는 학교·학년 일치 시험만(최신순). done=복기 제출 여부
  resp.analyses = collectAnalyses_(ss, info, key, siblingShared);
  // 클리닉 신청: 이 학생의 신청 내역 목록(토큰, 토큰 없는 옛 행은 학생ID로 매칭. 없거나 실패 시 null)
  resp.clinic = collectClinic_(key, info.id);
  // 주말 모의고사: 이번 주 신청 내역 — 학생 페이지가 신청 서버를 따로 부르지 않아도 되도록
  // 리포트 응답에 함께 담는다 (실패 시 null → 학생 페이지가 기존 직접 조회로 폴백)
  resp.mockSignups = collectMockSignups_(info);
  // 숙제 검사: 주차별 점수 %와 공개 메모 (비공개 메모는 절대 포함하지 않음)
  resp.hwcheck = collectHwchecks_(ss, key);
  // 슈퍼스타 별: 총 별 개수 + 출처별 내역 + 최근 깜짝 보너스
  resp.stars = collectStars_(ss, info, key, siblingShared);
  // 어휘 테스트 켜짐/꺼짐 (설정 탭의 '어휘 테스트' 값. 기본 열림)
  //  중등/고등을 따로 켠다(2026-12-16) — 학생 학년의 급 항목이 있으면 그것, 없으면 공통 항목
  var vcfg = vocaCfg_(ss, vocaLevel_(info.grade));
  resp.vocaOpen = vcfg.open;
  // 어휘 주차: 교사가 연 주차(없으면 null → 학생 카드 준비 중)
  resp.vocaWeek = vcfg.week;
  // 접속 지연 대책(2026-08-19): 학생 페이지가 따로 묻던 것들을 함께 담는다 (실패 시 null → 직접 조회 폴백)
  resp.mockGates = mockGates_();                 // 모의고사 신청 가능 학년·요일 (60초 공유 캐시)
  if (resp.vocaOpen !== false && resp.vocaWeek) {
    resp.vocaTaken = vocaTakenLocal_(info.name, resp.vocaWeek);   // 어휘 응시 여부 (스냅샷 계산)
  }
  if (authed) {
    var exams = collectExams_(ss, sid, info.name, siblingShared, String(info.school || '').trim(), !info.nameDup, String(info.grade || ''));
    // 각 시험에 보고서 상세(시험범위·총평·문항)를 붙여 PDF/HTML 리포트와 동일하게 표시
    var idx = getReportsIndex_(ss);
    exams.forEach(function(x){
      var key = String(x.title || '').trim();
      var rep = idx.byTitle[key] || idx.byId[key] || null;
      x.scope     = rep ? rep.scope : '';
      x.review    = rep ? rep.review : [];
      x.questions = rep ? rep.questions : [];
    });
    resp.exams = exams;
  } else {
    resp.examCount = countExams_(ss, sid, info.name, siblingShared, String(info.school || '').trim());   // 잠금 상태에선 개수만 안내
  }
  return json(resp);
}

/** '보고서목록'+'문항'을 한 번에 읽어 제목/ID로 조회 가능한 인덱스 생성. */
function getReportsIndex_(ss) {
  var byId = {}, byTitle = {};
  var lv = tabValues_(ss, TAB_LIST);
  if (lv) {
    for (var i = 1; i < lv.length; i++) {
      var id = String(lv[i][0] || '').trim();
      if (!id) continue;
      var rec = {
        id: id,
        title: String(lv[i][1] || '').trim(),
        review: String(lv[i][2] || '').split(/\n\s*\n/).map(function(s){return s.trim();}).filter(Boolean),
        scope: String(lv[i][3] || ''),
        questions: []
      };
      byId[id] = rec;
      if (rec.title) byTitle[rec.title] = rec;
    }
  }
  var iv = tabValues_(ss, TAB_ITEMS);
  if (iv) {
    for (var j = 1; j < iv.length; j++) {
      var rid = String(iv[j][0] || '').trim();
      if (!byId[rid]) continue;
      byId[rid].questions.push({
        no:   String(iv[j][1]||''),
        area: String(iv[j][2]||''),
        type: String(iv[j][3]||''),
        lv:   String(iv[j][4]||'').trim(),
        txt:  String(iv[j][5]||''),
        detail: String(iv[j][6]||''),
        group:  String(iv[j][7]||''),
        multi:  isMulti_(iv[j][8]),
        pts:    ptsNum_(iv[j][9])
      });
    }
  }
  return { byId: byId, byTitle: byTitle };
}

/** 제출결과 행 매칭 규칙 — collectExams_와 압축 색인(countExams_)이 완전히 같은 판정을 쓴다. */
function examRowMatch_(phone, nm, rsc, rgdRaw, sid, name, strictName, school, uniq, myGd) {
  // 동명이인(uniq=false): 기록의 번호가 본인 번호와 다르면 다른 학생의 것으로 보고 제외.
  if (!uniq && phone && sid && phone !== sid) return false;
  var nameSchoolOk = (nm === name || (nm !== '' && nm === baseName_(name))) && (uniq || !rsc || !school || schoolMatch_(rsc, school));
  var match;
  if (strictName) {
    match = phone ? ((phone === sid && nm === name) || nameSchoolOk) : (nm === name);
  } else {
    match = (phone && phone === sid) || nameSchoolOk;
  }
  if (!match) return false;
  // 학년 모순 차단: 번호가 정확히 일치하지 않는 기록이 학년까지 다르면 다른 동명이인의 것
  if (!(phone && sid && phone === sid) && myGd) {
    var rGd = gradeDigit_(rgdRaw);
    if (rGd && rGd !== myGd) return false;
  }
  return true;
}

/** 제출결과 압축 색인 — [시험명, 학교, 학년, 이름, 번호]만 뽑아 60초 캐시.
 *  잠금 전 화면(별 집계·기록 개수)은 이 색인만 쓰므로 큰 제출결과 탭을 매번 읽지 않는다.
 *  (비밀번호 입력 후 상세 조회는 기존대로 전체를 읽는다 — 새 제출 즉시 반영) */
function examIndex_(ss) {
  var mk = 'snap:examIdx';
  if (MEMO_[mk]) return MEMO_[mk];
  try {
    var hit = CacheService.getScriptCache().get('examIdx');
    if (hit) return (MEMO_[mk] = JSON.parse(hit));
  } catch (e) {}
  var rows = [];
  var v = tabValues_(ss, TAB_RESULT);
  if (v) for (var i = 1; i < v.length; i++) {
    if (!v[i][4]) continue;
    rows.push([String(v[i][1] || ''), String(v[i][2] || '').trim(),
               String(v[i][3] == null ? '' : v[i][3]), String(v[i][4] || '').trim(),
               String(v[i][10] || '').trim()]);
  }
  try { CacheService.getScriptCache().put('examIdx', JSON.stringify(rows), 60); } catch (e) {}
  return (MEMO_[mk] = rows);
}
function dropExamIdx_() {
  dropTab_(TAB_RESULT);   // 60초 캐시 즉시 무효화 — 방금 제출한 결과가 바로 보이게
  delete MEMO_['snap:examIdx'];
  try { CacheService.getScriptCache().remove('examIdx'); } catch (e) {}
}

/** 제출결과에서 이 학생의 시험 기록을 모은다(최신순).
 *  기본: 부모님번호 매칭(옛 기록은 이름 보조). 단 strictName=true(형제가 같은 번호 공유)면
 *  번호가 같아도 이름까지 일치해야 인정 → 형제 성적이 섞이지 않는다.
 *  uniq=true(이름이 명단에서 유일)면 학교 표기 차이(오타 등)가 있어도 인정 — TOP10 순위와 동일 규칙.
 *  단, 기록의 학년이 학생의 학년(grade)과 모순되면 명단 밖 동명이인으로 보고 불인정
 *  (번호가 정확히 일치하는 기록은 본인 확실 → 예외). */
function collectExams_(ss, sid, name, strictName, school, uniq, grade) {
  var myGd = gradeDigit_(grade);
  var exams = [];
  var rv = tabValues_(ss, TAB_RESULT);
  if (rv) {
    // 0제출일시 1시험 2학교 3학년 4이름 5틀린문항수 6틀린문항·반성 7다짐 8선생님의한마디 9예상점수 10부모님연락처
    for (var j = 1; j < rv.length; j++) {
      var row = rv[j];
      if (!row[4]) continue;
      var phone = String(row[10] || '').trim();
      var nm    = String(row[4]  || '').trim();
      var rsc   = String(row[2]  || '').trim();
      if (!examRowMatch_(phone, nm, rsc, row[3], sid, name, strictName, school, uniq, myGd)) continue;
      exams.push({
        submittedAt: row[0] ? Utilities.formatDate(new Date(row[0]), 'GMT+9', 'yyyy-MM-dd HH:mm') : '',
        title:       String(row[1] || ''),
        school:      String(row[2] || ''),
        grade:       String(row[3] || ''),
        wrongCount:  row[5] || 0,
        wrongText:   String(row[6] || ''),
        vow:         String(row[7] || ''),
        teacherNote: String(row[8] || ''),
        score:       String(row[9] || '')
      });
    }
  }
  exams.sort(function(a, b){ return a.submittedAt < b.submittedAt ? 1 : (a.submittedAt > b.submittedAt ? -1 : 0); });
  return exams;
}

function countExams_(ss, sid, name, strictName, school, uniq, grade) {
  // 시험명 단위 중복 제거 — 같은 리포트를 여러 번 제출해도 별은 시험당 1회분(×2)만.
  // 압축 색인 사용(60초 캐시) — 잠금 전 화면에서 큰 제출결과 탭을 매번 읽지 않는다.
  var myGd = gradeDigit_(grade);
  var idx = examIndex_(ss);
  var set = {};
  for (var i = 0; i < idx.length; i++) {
    var r = idx[i];   // [시험명, 학교, 학년, 이름, 번호]
    if (!examRowMatch_(r[4], r[3], r[1], r[2], sid, name, strictName, school, uniq, myGd)) continue;
    var t = r[0].replace(/\s+/g, '');
    set[t || ('r' + i)] = true;
  }
  return Object.keys(set).length;
}

/* ===== 알려드립니다(공지) =====
 *  '공지' 탭에서 이 학생에게 해당하는 공지만 골라 최신순으로 반환.
 *  열(헤더로 찾고, 없으면 A~F 고정): A작성일 B대상유형 C대상 D제목 E내용 F게시
 *  대상유형:  전체 → 모든 학생 / 학년 → C열 학년과 일치 / 개인·일부 → C열 명단(이름·ID·접근코드)에 포함
 *  게시: 'N'·'숨김'·'off'·'x'면 숨김, 그 외(빈칸 포함)는 노출
 */
function collectNotices_(ss, info, key) {
  var v = tabValues_(ss, TAB_NOTICE);
  if (!v || v.length < 2) return [];

  var H = v[0];
  var cDate  = findHeaderCol_(H, '작성일',   0);
  var cType  = findHeaderCol_(H, '대상유형', 1);
  var cTarget= findHeaderCol_(H, '대상',     2);
  var cTitle = findHeaderCol_(H, '제목',     3);
  var cBody  = findHeaderCol_(H, '내용',     4);
  var cShow  = findHeaderCol_(H, '게시',     5);

  var stu = {
    sid:    String(info.id     || '').trim(),
    name:   String(info.name   || '').trim(),
    grade:  String(info.grade  || '').trim(),
    school: String(info.school || '').trim(),
    code:   String(key         || '').trim()
  };

  var out = [];
  for (var i = 1; i < v.length; i++) {
    var row = v[i];
    var title = String(row[cTitle] || '').trim();
    var body  = String(row[cBody]  || '').trim();
    if (!title && !body) continue;

    var show = String(row[cShow] || '').trim().toLowerCase();
    if (show === 'n' || show === 'no' || show === '숨김' || show === 'off' || show === 'x') continue;

    var type   = String(row[cType]   || '').trim();
    var target = String(row[cTarget] || '').trim();
    if (!noticeMatches_(type, target, stu)) continue;

    var d = row[cDate], dateStr = '';
    if (d) {
      try { dateStr = Utilities.formatDate(new Date(d), 'GMT+9', 'yyyy-MM-dd'); }
      catch (e) { dateStr = String(d).trim(); }
    }
    out.push({ date: dateStr, type: type, title: title, body: body, _row: i });
  }

  // 최신순: 작성일 내림차순, 같으면 시트에서 나중에 입력한 행이 위로
  out.sort(function(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return b._row - a._row;
  });
  out.forEach(function(o) { delete o._row; });

  // 확인 여부 표시 — '확인했습니다' 버튼(1건당 별 1개)용
  var checks = readNoticeChecks_(ss, stu.sid, stu.name, stu.school, info.nameDup === false);   // 유일 이름일 때만 완화
  out.forEach(function(o) { o.key = noticeKey_(o.date, o.title); o.checked = !!checks[o.key]; });
  return out;
}

/* ===== 배정된 항목(도구별) 조회 ===== 학생 개인 페이지(s.html)
 *  '배정' 탭에서 이 학생에게 해당하는 항목만(공지와 동일한 noticeMatches_ 규칙) 최신순 반환.
 *  열: A작성일 B도구 C항목 D대상유형 E대상 F마감 G비고.  항목 "강사 / 제목" → teacher·code로 분리.
 */
function collectAssignments_(ss, info, key, tool) {
  var v = tabValues_(ss, TAB_ASSIGN);
  if (!v || v.length < 2) return [];

  var H = v[0];
  var cDate  = findHeaderCol_(H, '작성일',   0);
  var cTool  = findHeaderCol_(H, '도구',     1);
  var cItem  = findHeaderCol_(H, '항목',     2);
  var cType  = findHeaderCol_(H, '대상유형', 3);
  var cTarget= findHeaderCol_(H, '대상',     4);
  var cDue   = findHeaderCol_(H, '마감',     5);
  var cMemo  = findHeaderCol_(H, '비고',     6);

  var stu = {
    sid:    String(info.id     || '').trim(),
    name:   String(info.name   || '').trim(),
    grade:  String(info.grade  || '').trim(),
    school: String(info.school || '').trim(),
    code:   String(key         || '').trim()
  };

  var out = [];
  for (var i = 1; i < v.length; i++) {
    var row = v[i];
    if (tool && String(row[cTool] || '').trim() !== tool) continue;
    var type   = String(row[cType]   || '').trim();
    var target = String(row[cTarget] || '').trim();
    if (!noticeMatches_(type, target, stu)) continue;

    var item = String(row[cItem] || '').trim();
    var teacher = '', code = item, idx = item.indexOf(' / ');
    if (idx >= 0) { teacher = item.slice(0, idx).trim(); code = item.slice(idx + 3).trim(); }

    out.push({
      teacher: teacher, code: code, item: item,
      due:  fmtCellDate_(row[cDue]),
      memo: String(row[cMemo] || '').trim(),
      date: fmtCellDate_(row[cDate]),
      _row: i
    });
  }
  out.sort(function(a, b){ if (a.date !== b.date) return a.date < b.date ? 1 : -1; return b._row - a._row; });
  out.forEach(function(o){ delete o._row; });
  return out;
}

/** 날짜 셀을 yyyy-MM-dd 문자열로 (빈값·문자열도 안전) */
/** 마감일 칸 → 'yyyy-MM-dd'. 날짜 값·이미 글자로 굳은 영어 날짜('Wed Nov 25 2026 …') 모두 (2026-11-19) */
function dueYmd_(v) {
  if (v instanceof Date) return fmtCellDate_(v);
  var t = String(v || '').trim();
  if (!t || /^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  var m = t.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/);
  if (m) {
    var mo = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1]) / 3 + 1;
    return m[3] + '-' + (mo < 10 ? '0' : '') + mo + '-' + (m[2].length < 2 ? '0' : '') + m[2];
  }
  return t;
}

function fmtCellDate_(d) {
  if (!d) return '';
  try { return (d instanceof Date) ? Utilities.formatDate(d, 'GMT+9', 'yyyy-MM-dd') : String(d).trim(); }
  catch (e) { return String(d).trim(); }
}

/** 공지 한 건이 이 학생에게 해당하는지 판단. */
function noticeMatches_(type, target, stu) {
  type   = String(type   || '').trim();
  target = String(target || '').trim();

  // 전체 (유형이 '전체'이거나, 유형·대상이 모두 비어 있으면 전체로 간주)
  if (type.indexOf('전체') >= 0) return true;
  if (type === '' && target === '') return true;

  // 대상 명단을 토큰으로 분리 (쉼표·줄바꿈·세미콜론·슬래시·가운뎃점·공백 구분)
  var tokens = target.split(/[,\n;\/·\s]+/).map(function(s){ return s.trim(); }).filter(Boolean);
  if (!tokens.length) return false;

  // 학년: 학생의 학년이 대상 토큰과 일치.
  // ⚠️ 공백을 구분자로 쓰면 '2026 고등 2학년'이 ['2026','고등','2학년']으로 쪼개져
  //    '2026'·'고등'이 전 학년에 부분일치 → 전 학년 노출 버그 (2026-07 수정).
  //    학년 토큰은 쉼표류로만 나누고, 학년 숫자·중/고가 모순되는 토큰은 제외한다.
  if (type.indexOf('학년') >= 0) {
    var g  = stu.grade.replace(/\s+/g, '');
    var sg = (stu.school + stu.grade).replace(/\s+/g, '');
    var gd = gradeDigit_(stu.grade);
    var ng = normGrade_(stu.grade);                               // '고1' 등 줄임 표기
    var lvS = /중/.test(g) ? '중' : (/고/.test(g) ? '고' : '');
    var gTokens = target.split(/[,\n;\/·]+/).map(function(s){ return s.trim(); }).filter(Boolean);
    return gTokens.some(function(t){
      var tt = t.replace(/\s+/g, '');
      if (!tt) return false;
      var td = gradeDigit_(tt);
      if (td && gd && td !== gd) return false;                    // 학년 숫자 모순 → 제외
      var lvT = /중/.test(tt) ? '중' : (/고/.test(tt) ? '고' : '');
      if (lvT && lvS && lvT !== lvS) return false;                // 중·고 모순 → 제외
      if (ng && normGrade_(tt) === ng) return true;               // '고1' ↔ '2026 고등 1학년'
      return tt === g || sg.indexOf(tt) >= 0 || g.indexOf(tt) >= 0;
    });
  }

  // 개인 · 일부 (그 외 유형 포함): 이름·ID·접근코드 중 하나라도 일치하면 노출.
  // 동명이인 구분 토큰 '이름|학교|학년' (student-picker가 이름이 겹칠 때 저장)은
  // 이름 + 학교(느슨 비교) + 학년까지 모두 맞아야 노출된다.
  return tokens.some(function(t){
    if (t.indexOf('|') >= 0) {
      var p = t.split('|');
      var tn = (p[0] || '').trim(), ts = (p[1] || '').trim(), tg = (p[2] || '').trim();
      if (!tn || tn !== stu.name) return false;
      if (ts && stu.school && !schoolMatch_(ts, stu.school)) return false;
      if (tg && stu.grade && tg.replace(/\s+/g, '') !== stu.grade.replace(/\s+/g, '')) return false;
      return true;
    }
    return t === stu.name || t === stu.sid || t === stu.code;
  });
}

/* ===== 클리닉 신청 조회 =====
 *  별도 스프레드시트(CLINIC_SHEET_ID)의 '응답' 탭에서 이 학생(토큰)의 신청을 찾아
 *  최근 신청 1건과 총 신청 수를 반환. '토큰' 열이 아직 없으면(클리닉 미배포) null.
 *  같은 제출시각+시간대는 한 '신청'으로 묶고, 요청 줄 수를 센다.
 */
function collectClinic_(token, sid) {
  token = String(token || '').trim();
  sid   = String(sid   || '').trim();
  if (!token && !sid) return null;
  var snap = clinicSnap_();
  if (!snap.ok || !snap.rows.length) return null;   // 권한·접근 실패 시 조용히 건너뜀(학생 페이지는 정상 동작)

  var apps = {};   // key: 제출시각|시간 → { date, time, count, requests, memo }
  for (var i = 0; i < snap.rows.length; i++) {
    var r = snap.rows[i];
    var tk = r[0].trim();
    var id = r[1].replace(/^'/, '').trim();
    // 토큰이 기록된 행은 토큰으로만, 토큰 없는 행(직접 링크·옛 신청)은 학생ID로 매칭
    // (countClinicApps_와 동일 규칙 — 쌍둥이는 학생ID가 같아 토큰 행을 ID로 잡으면 형제 신청까지 섞임)
    var match = tk ? (token && tk === token) : (sid && id === sid);
    if (!match) continue;
    var date = r[4];
    var time = r[2].trim();
    var k = date + '|' + time;
    if (!apps[k]) apps[k] = { date: date, time: time, count: 0, requests: [], memo: '' };
    apps[k].count++;
    var req = { type: r[5] || '', area: r[6] || '', content: r[7] || '', qcount: r[8] || '' };
    if (req.type || req.area || req.content) apps[k].requests.push(req);
    if (!apps[k].memo && r[9]) apps[k].memo = r[9];
  }
  var list = Object.keys(apps).map(function (k) { return apps[k]; });
  if (!list.length) return null;
  list.sort(function (a, b) { return a.date < b.date ? 1 : (a.date > b.date ? -1 : 0); });

  return { latest: list[0], total: list.length, list: list.slice(0, 20) };
}

/* ===== 지필고사 분석지(학생 개별 페이지) =====
 *  교사가 '배정'한 학생에게만 해당 분석지를 최신순으로 반환.
 *  배정은 '배정' 탭(도구=지필고사 분석지, 항목=시험ID)에 기록되며, 공지와 동일한
 *  noticeMatches_ 규칙(전체/학년/개인/일부)으로 이 학생 해당 여부를 판단한다.
 *  (학교+학년 자동배정은 선택과목 차이로 오배정 위험이 있어 사용하지 않는다.)
 *  각 시험에 done(이 학생이 이미 복기를 제출했는지)을 표시 → '복기 입력하기'/'입력 완료' 구분.
 */
function collectAnalyses_(ss, info, key, siblingShared) {
  var av = tabValues_(ss, TAB_ASSIGN);
  if (!av || av.length < 2) return [];

  var stu = {
    sid:    String(info.id     || '').trim(),
    name:   String(info.name   || '').trim(),
    grade:  String(info.grade  || '').trim(),
    school: String(info.school || '').trim(),
    code:   String(key         || '').trim()
  };

  var AH = av[0];
  var acTool  = findHeaderCol_(AH, '도구',     1);
  var acItem  = findHeaderCol_(AH, '항목',     2);
  var acType  = findHeaderCol_(AH, '대상유형', 3);
  var acTarget= findHeaderCol_(AH, '대상',     4);

  // 이 학생에게 배정된 분석지 ID (중복 제거)
  var assigned = {};
  for (var a = 1; a < av.length; a++) {
    if (String(av[a][acTool] || '').trim() !== ANALYSIS_TOOL) continue;
    var itemId = String(av[a][acItem] || '').trim();
    if (!itemId || assigned[itemId]) continue;
    if (noticeMatches_(String(av[a][acType]||''), String(av[a][acTarget]||''), stu)) assigned[itemId] = true;
  }
  if (!Object.keys(assigned).length) return [];

  // 보고서목록에서 제목 조회
  var titleById = {};
  var lv = tabValues_(ss, TAB_LIST);
  if (lv) {
    for (var i = 1; i < lv.length; i++) {
      var lid = String(lv[i][0] || '').trim();
      if (lid) titleById[lid] = String(lv[i][1] || '').trim();
    }
  }

  var done = submittedTitles_(ss, info, siblingShared);   // 이 학생이 제출한 시험(제목·ID) 집합
  var order = getListOrder_(ss);           // 보고서목록 등록 순서(최신순 정렬용)

  var out = [];
  Object.keys(assigned).forEach(function(id){
    var title = titleById[id] || id;
    out.push({
      id: id,
      title: title,
      done: !!(done[id] || (title && done[title])),
      _ord: (typeof order[id] === 'number') ? order[id] : -1
    });
  });
  // 최신순: 보고서목록에서 나중에 등록된 것이 위로
  out.sort(function(a, b){ return b._ord - a._ord; });
  out.forEach(function(o){ delete o._ord; });
  return out;
}

/** 보고서목록에서 각 ID의 행 위치(등록 순서)를 반환 { id: rowIndex }. 최신순 정렬용. */
function getListOrder_(ss) {
  var order = {};
  var lv = tabValues_(ss, TAB_LIST);
  if (!lv) return order;
  for (var i = 1; i < lv.length; i++) {
    var id = String(lv[i][0] || '').trim();
    if (id) order[id] = i;
  }
  return order;
}

/** 이 학생이 '제출결과'에 복기를 낸 시험(제목·ID)의 집합을 만든다.
 *  매칭: 부모님번호(K)=학생ID 또는 이름(E)=학생 이름. 값은 시험명(제출결과 B열). */
function submittedTitles_(ss, info, siblingShared) {
  var set = {};
  var sid  = String(info.id   || '').trim();
  var name = String(info.name || '').trim();
  var idx = examIndex_(ss);   // 압축 색인(60초 캐시)
  for (var i = 0; i < idx.length; i++) {
    var phone = idx[i][4], nm = idx[i][3];
    var nmOk = nm && (nm === name || nm === baseName_(name));
    // 형제가 같은 학부모님 번호를 쓰면 번호만으로 잇지 않는다(2026-12-11 — s.html 과 같은 규칙)
    var match = siblingShared ? nmOk : ((phone && phone === sid) || nmOk);
    if (!match) continue;
    var t = idx[i][0].trim();   // 시험명(=제목 또는 ID)
    if (t) set[t] = true;
  }
  return set;
}

/** 학년 문자열을 '고1/고2/고3/중1..' 형태로 정규화.
 *  "2026 고등 1학년"→"고1", "고3"→"고3", "1"→"" (학교급 불명은 빈값). */
function normGrade_(s) {
  s = String(s == null ? '' : s).trim();
  if (!s) return '';
  var lv = /고/.test(s) ? '고' : (/중/.test(s) ? '중' : (/초/.test(s) ? '초' : ''));
  if (!lv) return '';
  // "1학년"을 우선 매칭 — "2026 고등 1학년"의 연도 숫자(2)를 학년으로 오인하지 않게 (2026-08-14 수정)
  var m = s.match(/([1-6])\s*학년/) || s.match(/(?:고|중|초)\s*([1-6])/);
  return m ? lv + m[1] : '';
}

/* ===== 숙제 검사 (정규 수업 기간) ===== hwcheck.html
 *  조교·교사가 수업 중 학생별로 항목(기본: 숙제 수행·오답 처리)마다 별 0~6개를 매기면
 *  %로 환산한 주차 점수가 기록된다. 공개 메모는 학생 개별 페이지에 보이고,
 *  비공개 메모는 교사 화면에만 보인다. 주차 키 = 그 주 월요일(yyyy-MM-dd).
 */
function hwcheckSheet_(ss) {
  var sh = ss.getSheetByName(TAB_HWCHECK);
  if (!sh) {
    sh = ss.insertSheet(TAB_HWCHECK);
    sh.appendRow(['일시', '주차', '접근코드', '이름', '학교', '학년', '항목점수(JSON)', '만점', '점수%', '공개메모', '비공개메모', '상태', '대책', '대책완료', '반ID', '수업', '반이름']);
    sh.getRange(1, 1, 1, 17).setFontWeight('bold').setBackground('#DDE5E1');
  } else if (String(sh.getRange(1, 15).getValue() || '') !== '반ID') {
    // 2026-09-28(035): 숙제 검사를 수업마다 따로 — O반ID·P수업·Q반이름 열 보충(옛 줄은 빈 값 = 반 구분 전 기록)
    sh.getRange(1, 15, 1, 3).setValues([['반ID', '수업', '반이름']]).setFontWeight('bold').setBackground('#DDE5E1');
  }
  return sh;
}
/** 검사 항목 목록 — '설정' 탭 '숙제검사 항목'(쉼표 구분), 없으면 기본 2개 */
function hwcheckItems_(ss) {
  var raw = configVal_(ss, HWCHECK_ITEMS_KEY, '');
  var items = raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  return items.length ? items : HWCHECK_DEFAULT_ITEMS.slice();
}
/** 주차 셀 값 정규화 — 시트가 'yyyy-MM-dd'를 날짜 값으로 바꿔둔 경우도 문자열로 통일 */
function hwcheckWeekStr_(v) {
  if (v instanceof Date && !isNaN(v.getTime())) return Utilities.formatDate(v, 'GMT+9', 'yyyy-MM-dd');
  return String(v == null ? '' : v).trim();
}
/** 정규 수업 주차 키 — 수요일 시작(수목토일 단위 주), 그 주 수요일 yyyy-MM-dd */
function hwcheckWeekKey_(d) {
  var dt = (d instanceof Date) ? new Date(d.getTime()) : new Date();
  dt.setHours(0, 0, 0, 0);
  dt.setDate(dt.getDate() - ((dt.getDay() + 4) % 7));   // 수요일(3)로부터 지난 날 수
  return Utilities.formatDate(dt, 'GMT+9', 'yyyy-MM-dd');
}
/** 주차별 기록·항목 조회 (교사 화면). 비공개 메모 포함 — pw 확인 뒤에만 호출된다. */
/** 대책·메모 셀 값 → 문자열. 시트가 "8/16 일 11:00" 같은 문구를 날짜 값으로 바꿔버린 옛 기록은
 *  자연스러운 한국어(월/일 요일 시:분)로 복원한다. */
function hwcheckTextStr_(v) {
  if (v && v.getTime) {
    var dow = '일월화수목금토'.charAt(v.getDay());
    var h = v.getHours(), m = v.getMinutes();
    var base = (v.getMonth() + 1) + '/' + v.getDate() + ' ' + dow;
    if (!h && !m) return base;
    var h12 = h % 12 === 0 ? 12 : h % 12;   // 학원 표기(5:30=오후)에 맞춰 12시간제
    return base + ' ' + h12 + ':' + ('0' + m).slice(-2);
  }
  return String(v == null ? '' : v);
}
function hwcheckData_(weekParam) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var week = String(weekParam || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) week = hwcheckWeekKey_(new Date());
  var byKey = {}, records = {};
  var v = tabValues_(ss, TAB_HWCHECK);
  if (v) for (var i = 1; i < v.length; i++) {
    if (hwcheckWeekStr_(v[i][1]) !== week) continue;
    var tok = String(v[i][2] || '').trim();
    if (!tok) continue;
    var cls = String(v[i][14] || '').trim();
    var scores = {}; try { scores = JSON.parse(v[i][6] || '{}'); } catch (e) {}
    byKey[tok + '|' + cls] = { tok: tok, cls: cls, part: String(v[i][15] || '').trim(), clsName: String(v[i][16] || '').trim(),
                     scores: scores, pct: Number(v[i][8]) || 0,
                     pub: hwcheckTextStr_(v[i][9]), priv: hwcheckTextStr_(v[i][10]),
                     missing: String(v[i][11] || '').trim() === '미제출',
                     plan: hwcheckTextStr_(v[i][12]) };   // 뒤 행이 최신(같은 키 중복 대비)
  }
  // 학생마다 수업별 기록 목록(2026-09-28 — 숙제 검사 페이지는 보기 전용, 가·나 수업을 한 줄씩)
  Object.keys(byKey).forEach(function (k) { var r = byKey[k]; (records[r.tok] = records[r.tok] || []).push(r); delete r.tok; });
  return { week: week, items: hwcheckItems_(ss), records: records };
}
function getHwcheckData(weekParam) {
  var d = hwcheckData_(weekParam);
  return json({ result: 'success', week: d.week, items: d.items, records: d.records });
}
/** 한 학생·한 수업의 주차 기록 저장(덮어쓰기). { pw, week, token, cls, part, clsName, name, school, grade, scores:{항목:0~6}, pub, priv }
 *  2026-09-28(035): 기준이 (주차, 학생) → (주차, 학생, 반ID). cls 가 없으면 반 구분 전 기록(빈 반ID) 한 줄. */
function hwcheckSave(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result: 'error', message: 'unauthorized' });
  var week = String(data.week || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return json({ result: 'error', message: '주차가 올바르지 않습니다.' });
  var token = String(data.token || '').trim();
  if (!token) return json({ result: 'error', message: '학생 식별 정보(접근코드)가 없습니다.' });
  var scores = {}, sum = 0, n = 0;
  var raw = (data.scores && typeof data.scores === 'object') ? data.scores : {};
  // 과제별 검사(2026-09-29)는 항목마다 별 5개 — 화면이 itemMax 를 보낸다(없으면 옛 6개)
  var itemMax = parseInt(data.itemMax, 10); if (!(itemMax >= 1 && itemMax <= HWCHECK_STARS_MAX)) itemMax = HWCHECK_STARS_MAX;
  // 2026-10-01: 항목마다 만점이 다를 수 있다(학습량 5 · 채점·학습 분석·오답 분석 2) — 화면이 maxes{항목:만점}을 함께 보낸다
  var maxes = (data.maxes && typeof data.maxes === 'object') ? data.maxes : {}, full = 0;
  Object.keys(raw).forEach(function (k) {
    var name = String(k).trim(); if (!name) return;
    var mx = parseInt(maxes[k], 10); if (!(mx >= 1 && mx <= HWCHECK_STARS_MAX)) mx = itemMax;
    var s = parseInt(raw[k], 10); if (isNaN(s)) s = 0;
    s = Math.max(0, Math.min(mx, s));
    scores[name] = s; sum += s; full += mx; n++;
  });
  if (!n) return json({ result: 'error', message: '검사 항목 점수가 없습니다.' });
  var missing = (data.missing === true || data.missing === '1');
  var pct = missing ? 0 : Math.round(sum / full * 100);   // 미제출은 0%
  // 주차는 "'" 접두로 텍스트 저장 — 시트가 날짜 값으로 바꿔 조회가 어긋나는 것 방지
  var row = [new Date(), "'" + week, token, String(data.name || '').trim(), String(data.school || '').trim(),
             String(data.grade || '').trim(), JSON.stringify(scores), full, pct,
             String(data.pub || ''), String(data.priv || ''),
             missing ? '미제출' : '', String(data.plan || '')];
  var cls = String(data.cls || '').trim();
  var lock = LockService.getScriptLock();
  try { lock.waitLock(8000); } catch (e) { return json({ result: 'error', message: '잠시 후 다시 시도해 주세요.' }); }
  try {
    var sh = hwcheckSheet_(SpreadsheetApp.getActiveSpreadsheet());
    var at = -1, last = sh.getLastRow();
    if (last > 1) {
      var keys = sh.getRange(2, 2, last - 1, 2).getValues();   // B주차·C접근코드만 읽어 가볍게 탐색
      var clsCol = sh.getRange(2, 15, last - 1, 1).getValues();  // O반ID
      for (var i = 0; i < keys.length; i++) {
        if (hwcheckWeekStr_(keys[i][0]) === week && String(keys[i][1] || '').trim() === token &&
            String(clsCol[i][0] || '').trim() === cls) { at = i + 2; break; }
      }
    }
    row.push(at > 0 ? String(sh.getRange(at, 14).getValue() || '') : '');   // N대책완료는 저장 시 유지 (완료 표시는 별도 API)
    row.push(cls, String(data.part || '').trim(), String(data.clsName || '').trim());   // O반ID·P수업·Q반이름
    // J공개·K비공개·M대책 등 문구 열은 '@'(텍스트)로 강제 — 시트가 "8/16 일 11:00"을 날짜로 바꾸는 것 방지
    var rg = sh.getRange(at > 0 ? at : sh.getLastRow() + 1, 1, 1, 17);
    rg.setNumberFormats([['yyyy-mm-dd hh:mm','@','@','@','@','@','@','0','0','@','@','@','@','@','@','@','@']]);
    rg.setValues([row]);
    dropTab_(TAB_HWCHECK);
    return json({ result: 'success', week: week, pct: pct });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
/** 검사 항목 목록 변경. { pw, items: ['숙제 수행', ...] } (항목 이름에 쉼표는 쓸 수 없음) */
function hwcheckSetItems(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result: 'error', message: 'unauthorized' });
  var items = (Array.isArray(data.items) ? data.items : []).map(function (s) {
    return String(s || '').replace(/,/g, ' ').trim();
  }).filter(Boolean);
  if (!items.length) return json({ result: 'error', message: '항목이 비어 있습니다.' });
  if (items.length > 8) return json({ result: 'error', message: '항목은 8개까지만 둘 수 있어요.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  setConfig_(ss, HWCHECK_ITEMS_KEY, items.join(', '));
  return json({ result: 'success', items: items });
}
/** 미제출 대책 목록(전 주차) — 미제출이거나 대책이 적힌 기록을 최신 주차부터 반환. */
function getHwcheckPlans() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var v = tabValues_(ss, TAB_HWCHECK);
  var out = [];
  if (v) for (var i = 1; i < v.length; i++) {
    var missing = String(v[i][11] || '').trim() === '미제출';
    var plan = hwcheckTextStr_(v[i][12]).trim();
    if (!missing && !plan) continue;
    out.push({ week: hwcheckWeekStr_(v[i][1]), token: String(v[i][2] || '').trim(),
               name: String(v[i][3] || '').trim(), school: String(v[i][4] || '').trim(),
               grade: String(v[i][5] || '').trim(), plan: plan, missing: missing,
               done: String(v[i][13] || '').trim() === '완료',
               cls: String(v[i][14] || '').trim(), part: String(v[i][15] || '').trim(), clsName: String(v[i][16] || '').trim() });
  }
  out.sort(function (a, b) { return a.week < b.week ? 1 : (a.week > b.week ? -1 : a.name.localeCompare(b.name, 'ko')); });
  return json({ result: 'success', plans: out });
}
/** 대책 완료/취소 표시. { pw, week, token, cls, done: '1'|'0' } — cls = 반ID(없으면 반 구분 전 기록) */
function hwcheckPlanDone(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result: 'error', message: 'unauthorized' });
  var week = String(data.week || '').trim(), token = String(data.token || '').trim();
  if (!week || !token) return json({ result: 'error', message: '기록 식별 정보가 없습니다.' });
  return withLock_(function () {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TAB_HWCHECK);
    if (!sh) return json({ result: 'error', message: '기록이 없습니다.' });
    var last = sh.getLastRow();
    var keys = last > 1 ? sh.getRange(2, 2, last - 1, 2).getValues() : [];
    var clsCol = last > 1 ? sh.getRange(2, 15, last - 1, 1).getValues() : [];
    var cls = String(data.cls || '').trim();
    for (var i = 0; i < keys.length; i++) {
      if (hwcheckWeekStr_(keys[i][0]) === week && String(keys[i][1] || '').trim() === token &&
          String(clsCol[i][0] || '').trim() === cls) {
        sh.getRange(i + 2, 14).setValue(String(data.done || '') === '1' ? '완료' : '');
        dropTab_(TAB_HWCHECK);
        return json({ result: 'success' });
      }
    }
    return json({ result: 'error', message: '기록을 찾을 수 없습니다. 새로고침 후 다시 시도해 주세요.' });
  }, 8000);
}
/** 학생 개별 페이지용 — 주차·수업별 점수 %·항목 점수·공개 메모(최신순 40줄). 비공개 메모 제외.
 *  2026-09-28(035): (주차, 반ID)마다 한 줄 — 만점이면 수업마다 별 1개(countHwcheckPerfect_). */
function collectHwchecks_(ss, key) {
  key = String(key || '').trim();
  if (!key) return [];
  var v = tabValues_(ss, TAB_HWCHECK);
  if (!v) return [];
  var byWeek = {};
  for (var i = 1; i < v.length; i++) {
    if (String(v[i][2] || '').trim() !== key) continue;
    var wk = hwcheckWeekStr_(v[i][1]);
    if (!wk) continue;
    var cls = String(v[i][14] || '').trim();
    var scores = {}; try { scores = JSON.parse(v[i][6] || '{}'); } catch (e) {}
    byWeek[wk + '|' + cls] = { week: wk, cls: cls, part: String(v[i][15] || '').trim(), clsName: String(v[i][16] || '').trim(),
                   pct: Number(v[i][8]) || 0, scores: scores, pub: String(v[i][9] || '').trim(),
                   missing: String(v[i][11] || '').trim() === '미제출' };   // 대책(M열)은 교사용 — 학생에겐 보내지 않음
  }
  return Object.keys(byWeek).sort().reverse().slice(0, 40).map(function (k) { return byWeek[k]; });
}
/** 만점(100%) 주차 수 — 슈퍼스타 별 집계용 */
function countHwcheckPerfect_(ss, key) {
  var list = collectHwchecks_(ss, key);
  var n = 0;
  for (var i = 0; i < list.length; i++) { if (list[i].pct >= 100) n++; }
  return n;
}

/** 학교명 느슨한 일치: 공백 제거 후 완전 일치 또는 한쪽이 다른 쪽을 포함(예: "화정고"↔"화정고등학교"). */
/* ===== 슈퍼스타 TOP 10 순위 ===== star.html
 *  전 재원생의 별을 시트별 1회 읽기로 집계해 상위 10명을 반환.
 *  매칭 규칙은 학생 개인 페이지와 동일: 번호+이름 → 이름(명단에서 유일하면 학교 오타 무관 인정,
 *  동명이인은 학생ID→학교로 구분) → 접미사 이름 → 고유 번호.
 */
function starRankingData_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var stSh = ss.getSheetByName(TAB_STUDENTS);
  if (!stSh) return null;
  var sv = stSh.getDataRange().getValues();
  var codeCol = findHeaderCol_(sv[0], '접근코드', STU_CODE_COL);
  var stus = [], byIdName = {}, byName = {}, byBase = {}, byId = {}, idCount = {}, byToken = {};
  for (var i = 1; i < sv.length; i++) {
    var nm = String(sv[i][1] || '').trim();
    if (!nm) continue;
    if (/^(퇴원|n|no|off|x|중단|비재원|졸업)$/i.test(String(sv[i][10] || '').trim())) {   // 번호는 센다 — 졸업한 형제와 같은 번호면 번호만으로 잇지 않게
      var lid = String(sv[i][0] || '').trim(); if (lid) idCount[lid] = (idCount[lid] || 0) + 1;
      continue;
    }
    var id = String(sv[i][0] || '').trim();
    var k = stus.length;
    stus.push({ id: id, name: nm, school: String(sv[i][2] || '').trim(), grade: String(sv[i][3] || '').trim(),
                exam: {}, clinic: {}, voca: {}, hwork: {}, mock: {}, notice: {}, hwcheck: {}, bonus: 0, bonusTs: 0 });
    if (id) { idCount[id] = (idCount[id] || 0) + 1; byId[id] = k; byIdName[id + '|' + nm] = k; }
    (byName[nm] = byName[nm] || []).push(k);
    var bn = baseName_(nm);
    if (bn && bn !== nm) { (byBase[bn] = byBase[bn] || []).push(k); }
    var tk = String(sv[i][codeCol] || '').trim();
    if (tk) byToken[tk] = k;
  }
  function resolve(id, nm, school, grade) {
    id = String(id || '').replace(/^'/, '').trim(); nm = String(nm || '').trim(); school = String(school || '').trim();
    if (id && nm && byIdName[id + '|' + nm] != null) return byIdName[id + '|' + nm];
    var gd = gradeDigit_(grade);
    // 후보 = 정확 이름 일치 + 접미사 이름(이승준A/B/C ← 실명 '이승준' 기록) — 한 목록으로 합쳐 같은 규칙 적용
    var cands = nm ? (byName[nm] || []).concat(byBase[nm] || []) : [];
    if (cands.length === 1) {
      // 이름이 명단에서 유일 → 학교 표기 차이(오타 등)가 있어도 인정 (개인 페이지와 동일 완화).
      // 단 기록의 학년이 그 학생의 학년과 모순되면 명단 밖 동명이인으로 보고 불인정.
      var kg = gradeDigit_(stus[cands[0]].grade);
      if (!(gd && kg && gd !== kg)) return cands[0];
    }
    if (cands.length > 1) {                          // 동명이인 → 학생ID → 학교+학년 → 학교 순으로 구분
      for (var j1 = 0; j1 < cands.length; j1++) { if (id && stus[cands[j1]].id === id) return cands[j1]; }
      // 기록의 번호가 후보의 번호와 다르면 그 후보 제외 (같은 학교·학년 동명이인은 번호로만 구분)
      function idClash(k) { return id && stus[k].id && stus[k].id !== id; }
      if (gd) { for (var j3 = 0; j3 < cands.length; j3++) {
        if (idClash(cands[j3])) continue;
        if (school && stus[cands[j3]].school && schoolMatch_(stus[cands[j3]].school, school) && gradeDigit_(stus[cands[j3]].grade) === gd) return cands[j3];
      } }
      for (var j2 = 0; j2 < cands.length; j2++) {
        if (idClash(cands[j2])) continue;
        if (school && stus[cands[j2]].school && schoolMatch_(stus[cands[j2]].school, school)) {
          var kg2 = gradeDigit_(stus[cands[j2]].grade);
          if (!(gd && kg2 && gd !== kg2)) return cands[j2];   // 학년 모순이면 다음 후보로
        }
      }
    }
    // 학생ID만 맞는 경우 — 형제가 학부모님 번호를 같이 쓰면 다른 학생이다. 기록의 학교·학년이 그 학생과 다르면 잇지 않는다
    // (2026-12-11 원장님 신고 — 졸업한 언니 백소이(백양고3)의 실전 모의고사 18회가 같은 번호의 백서이(무원고1)에게 붙었다)
    if (id && byId[id] != null && idCount[id] === 1) {
      var ko = stus[byId[id]], kgo = gradeDigit_(ko.grade);
      if (school && ko.school && !schoolMatch_(ko.school, school)) return -1;
      if (gd && kgo && gd !== kgo) return -1;
      return byId[id];
    }
    return -1;
  }
  // 각 단위(시험·주차 등)의 '획득 시각' = 그 단위의 첫 제출 시각. 중복 제출해도 처음 시각 유지.
  function tsOf_(v) {
    if (v instanceof Date) return v.getTime();
    if (!v) return 0;
    var t = new Date(String(v)).getTime();
    return isNaN(t) ? 0 : t;
  }
  function mark_(set, key, ts) { if (set[key] == null || ts < set[key]) set[key] = ts; }
  // 지필 제출 (시험명 단위 — 같은 리포트 중복 제출은 1개)
  var rSh = ss.getSheetByName(TAB_RESULT);
  if (rSh) {
    var rv = rSh.getDataRange().getValues();
    for (var r = 1; r < rv.length; r++) {
      if (!rv[r][4]) continue;
      var kr = resolve(rv[r][10], rv[r][4], rv[r][2], rv[r][3]);
      if (kr >= 0) mark_(stus[kr].exam, String(rv[r][1] || '').replace(/\s+/g, '') || ('r' + r), tsOf_(rv[r][0]));
    }
  }
  // 클리닉 신청 (신청 단위)
  try {
    var csh = SpreadsheetApp.openById(CLINIC_SHEET_ID).getSheetByName(CLINIC_TAB);
    if (csh) {
      var cv = csh.getDataRange().getValues(), CH = cv[0];
      var cT = CH.indexOf('토큰'), cS = CH.indexOf('학생ID'), cD = CH.indexOf('제출시각'), cTm = CH.indexOf('클리닉시간'), cN = CH.indexOf('이름');
      for (var c2 = 1; c2 < cv.length; c2++) {
        var kc = -1, tk2 = cT >= 0 ? String(cv[c2][cT] || '').trim() : '';
        if (tk2 && byToken[tk2] != null) kc = byToken[tk2];
        if (kc < 0) kc = resolve(cS >= 0 ? cv[c2][cS] : '', cN >= 0 ? cv[c2][cN] : '', '');
        if (kc < 0) continue;
        mark_(stus[kc].clinic, clinicWeekKey_(cD >= 0 ? cv[c2][cD] : '') + '|' + String(cv[c2][cTm] || ''), tsOf_(cD >= 0 ? cv[c2][cD] : ''));
      }
    }
  } catch (e) {}
  // 어휘 제출 (주차 단위)
  if (VOCA_SHEET_ID) { try {
    var vsh = SpreadsheetApp.openById(VOCA_SHEET_ID).getSheets()[0];
    var vv = vsh.getDataRange().getValues();
    var VH = vv[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
    var vN = idxOfAny_(VH, ['name', '이름']), vR = idxOfAny_(VH, ['round', '주차', '회차']), vS = idxOfAny_(VH, ['school', '학교']), vT = idxOfAny_(VH, ['time', '제출시각', '일시']), vG = idxOfAny_(VH, ['grade', '학년']);
    if (vN >= 0) for (var v2 = 1; v2 < vv.length; v2++) {
      var kv = resolve('', vv[v2][vN], vS >= 0 ? vv[v2][vS] : '', vG >= 0 ? vv[v2][vG] : '');
      if (kv < 0) continue;
      mark_(stus[kv].voca, vR >= 0 ? String(vv[v2][vR] || '').trim() : String(v2), tsOf_(vT >= 0 ? vv[v2][vT] : ''));
    }
  } catch (e) {} }
  // 과제 제출
  if (HWORK_SHEET_ID) { try {
    var hss = SpreadsheetApp.openById(HWORK_SHEET_ID);
    var hsh = HWORK_TAB ? hss.getSheetByName(HWORK_TAB) : hss.getSheets()[0];
    if (hsh) {
      var hv = hsh.getDataRange().getValues();
      var HH = hv[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
      var hN = idxOfAny_(HH, ['name', '이름']), hS = idxOfAny_(HH, ['school', '학교']);
      var hC = idxOfAny_(HH, ['제목', 'title']), hT = idxOfAny_(HH, ['강사']), hTs = idxOfAny_(HH, ['제출시각', '제출일시', 'time', '일시']), hG = idxOfAny_(HH, ['학년', 'grade']);
      if (hN >= 0) for (var h2 = 1; h2 < hv.length; h2++) {
        var kh = resolve('', hv[h2][hN], hS >= 0 ? hv[h2][hS] : '', hG >= 0 ? hv[h2][hG] : '');
        if (kh < 0) continue;
        if (hTs >= 0 && !hworkStarOk_(hv[h2][hTs])) continue;   // 2026-11-22 부터 낸 H WORK 는 별 없음
        var ht = hC >= 0 ? String(hv[h2][hC] || '').trim() : '';
        mark_(stus[kh].hwork, ht ? ((hT >= 0 ? String(hv[h2][hT] || '').trim() : '') + '|' + ht) : ('r' + h2), tsOf_(hTs >= 0 ? hv[h2][hTs] : ''));
      }
    }
  } catch (e) {} }
  // 주말 모의고사 응시 (회차 단위)
  if (OMR_SHEET_ID) { try {
    var osh = SpreadsheetApp.openById(OMR_SHEET_ID).getSheetByName(OMR_TAB);
    if (osh && osh.getLastRow() > 1) {
      var ov = osh.getDataRange().getValues(), OH = ov[0];
      var oId = OH.indexOf('학생ID'), oN = OH.indexOf('이름'), oS = OH.indexOf('학교'), oE = OH.indexOf('회차'), oT = OH.indexOf('제출시각'), oG = OH.indexOf('학년');
      if (oN >= 0) for (var o2 = 1; o2 < ov.length; o2++) {
        var ko = resolve(oId >= 0 ? ov[o2][oId] : '', ov[o2][oN], oS >= 0 ? ov[o2][oS] : '', oG >= 0 ? ov[o2][oG] : '');
        if (ko < 0) continue;
        mark_(stus[ko].mock, (oE >= 0 && String(ov[o2][oE] || '').trim()) || String(o2), tsOf_(oT >= 0 ? ov[o2][oT] : ''));
      }
    }
  } catch (e) {} }
  // 깜짝 보너스
  var bsh = ss.getSheetByName(TAB_STARS);
  if (bsh) {
    var bv = bsh.getDataRange().getValues();
    for (var b2 = 1; b2 < bv.length; b2++) {
      var kb = resolve(bv[b2][1], bv[b2][2], bv[b2][3], bv[b2].length > 6 ? bv[b2][6] : '');
      if (kb < 0) continue;
      stus[kb].bonus += (parseInt(bv[b2][4], 10) || 0);
      var bt = tsOf_(bv[b2][0]);
      if (bt > stus[kb].bonusTs) stus[kb].bonusTs = bt;
    }
  }
  // 공지 확인 (공지키 단위 — 같은 공지 중복 확인 행은 1개)
  var nsh2 = ss.getSheetByName(TAB_NOTICE_READ);
  if (nsh2) {
    var nv = nsh2.getDataRange().getValues();
    for (var n2 = 1; n2 < nv.length; n2++) {
      var kn = resolve(nv[n2][1], nv[n2][2], nv[n2][3]);
      if (kn >= 0) mark_(stus[kn].notice, String(nv[n2][4] || '').trim() || ('r' + n2), tsOf_(nv[n2][0]));
    }
  }
  // 숙제 검사 만점(100%) 주차 — 접근코드(토큰)로 매칭
  var hcSh = ss.getSheetByName(TAB_HWCHECK);
  if (hcSh && hcSh.getLastRow() > 1) {
    var hcv = hcSh.getDataRange().getValues();
    for (var hc = 1; hc < hcv.length; hc++) {
      if (!(Number(hcv[hc][8]) >= 100)) continue;
      var htk = String(hcv[hc][2] || '').trim();
      if (!htk || byToken[htk] == null) continue;
      var hwk = hwcheckWeekStr_(hcv[hc][1]);   // 수업마다(주차+반ID) 별 1개 — 2026-09-28(035)
      mark_(stus[byToken[htk]].hwcheck, hwk ? hwk + '|' + String(hcv[hc][14] || '').trim() : ('r' + hc), tsOf_(hcv[hc][0]));
    }
  }
  // 문법 세트 클리어 — 회차별 최고 정답률을 모아 세트(5개 모두 70% 이상)를 센다. GRAMMA_SHEET_ID 비면 건너뜀
  var gsnap = grammaSnap_();
  if (gsnap.ok && gsnap.has.name) {
    for (var gi = 0; gi < gsnap.rows.length; gi++) {
      var gr = gsnap.rows[gi];
      if (!gr[0].trim() || !grammaInRange_(gr[7])) continue;
      var kg = resolve(gr[3], gr[0], gr[1], gr[2]);
      if (kg < 0) continue;
      if (!stus[kg].grammaBest) stus[kg].grammaBest = {};
      var gk = gr[4].trim() + '|' + gr[5].trim(), gp = grammaPct_(gr[6]);
      if (!(gk in stus[kg].grammaBest) || gp > stus[kg].grammaBest[gk]) stus[kg].grammaBest[gk] = gp;
    }
  }
  // 동점 처리: '지금의 별 수에 먼저 도달한' 학생이 위 — 마지막 별의 획득 시각(earnedAt)이 이른 순.
  function setMax_(set, m) { for (var k in set) { if (set[k] > m) m = set[k]; } return m; }
  var out = stus.map(function (s) {
    var earnedAt = s.bonusTs;
    earnedAt = setMax_(s.exam, earnedAt); earnedAt = setMax_(s.clinic, earnedAt);
    earnedAt = setMax_(s.voca, earnedAt); earnedAt = setMax_(s.hwork, earnedAt);
    earnedAt = setMax_(s.mock, earnedAt); earnedAt = setMax_(s.notice, earnedAt);
    earnedAt = setMax_(s.hwcheck, earnedAt);
    var bd = { exam: Object.keys(s.exam).length, clinic: Object.keys(s.clinic).length,
               voca: Object.keys(s.voca).length, hwork: Object.keys(s.hwork).length,
               mock: Object.keys(s.mock).length, notice: Object.keys(s.notice).length,
               hwcheck: Object.keys(s.hwcheck).length, gramma: grammaSetCount_(s.grammaBest || {}), bonus: s.bonus };
    return { name: s.name, school: s.school, grade: s.grade, earnedAt: earnedAt, breakdown: bd,
      total: bd.exam * STAR_RULES.exam + bd.clinic * STAR_RULES.clinic
           + bd.voca * STAR_RULES.voca + bd.hwork * STAR_RULES.hwork
           + bd.mock * STAR_RULES.mock + bd.hwcheck * STAR_RULES.hwcheck
           + bd.notice * STAR_RULES.notice + bd.gramma * STAR_RULES.gramma + bd.bonus };
  });
  out.sort(function (a, b) { return b.total - a.total || a.earnedAt - b.earnedAt || a.name.localeCompare(b.name, 'ko'); });
  return out;
}
function getStarRanking() {
  var out = starRankingData_();
  if (!out) return json({ result:'error', message:"'" + TAB_STUDENTS + "' 탭이 없습니다." });
  return json({ result: 'success', top: out.slice(0, 30) });
}
/** 학생 공개용 슈퍼스타 TOP 30 — s.html 알려드립니다의 '슈퍼스타 TOP 30' 메뉴.
 *  이름·학교·별 수만 공개, 5분 캐시. 이 목록을 보는 것은 공지 확인 별 적립과 무관. */
function getStarRankingPublic() {
  var cache = CacheService.getScriptCache();
  try { var hit = cache.get('starTop30v2'); if (hit) return json(JSON.parse(hit)); } catch (e) {}
  var out = starRankingData_();
  if (!out) return json({ result:'error', message:'명단이 없습니다.' });
  var res = { result:'success', top: out.slice(0, 30).map(function (s) {
    return { name: s.name, school: s.school, grade: s.grade, total: s.total };
  }) };
  try { cache.put('starTop30v2', JSON.stringify(res), 300); } catch (e) {}
  return json(res);
}

/** 접미사 이름 후보 중 선택: 1명이면 그 학생, 여럿이면 부모님 번호가 일치하는 학생. */
function basePick_(cands, phone) {
  if (!cands || !cands.length) return null;
  if (cands.length === 1) return cands[0];
  for (var i = 0; i < cands.length; i++) { if (phone && cands[i].id === phone) return cands[i]; }
  return null;
}

/** 동명이인 구분용 접미사(이수빈A → 이수빈) 제거 — 학생이 제출 시 실제 이름만 적는 경우 대비 */
function baseName_(s) {
  return String(s == null ? '' : s).trim().replace(/[A-Za-z]$/, '');
}

function schoolMatch_(a, b) {
  a = String(a || '').replace(/\s+/g, '');
  b = String(b || '').replace(/\s+/g, '');
  if (!a || !b) return false;
  if (a === b) return true;
  // '고등학교'·'고' 접미어 차이를 흡수해 비교
  var na = a.replace(/(등학교|고등학교|중학교|학교|고|중)$/,'');
  var nb = b.replace(/(등학교|고등학교|중학교|학교|고|중)$/,'');
  if (na && nb && na === nb) return true;
  return a.indexOf(b) >= 0 || b.indexOf(a) >= 0;
}

/* ===== 슈퍼스타 별(경험치) 집계 =====
 *  총 별 = 지필 시험당×2 + 클리닉 주·시간대당×1 + 어휘 주차당×1 + 과제 항목당×1 + 모의고사 회차당×1 + 깜짝 보너스 합.
 *  모두 '단위' 기준 중복 제거 — 같은 것을 여러 번 제출해도 별은 1회분만.
 *  등급 계산(12단계)은 학생 페이지(s.html)가 총 별 개수로 수행한다.
 */
function collectStars_(ss, info, key, siblingShared) {
  var sid  = String(info.id   || '').trim();
  var name = String(info.name || '').trim();
  var uniq = !info.nameDup;   // 이름이 명단에서 유일 → 학교 표기 차이 허용 (TOP10 순위와 동일 규칙)
  var grade = String(info.grade || '');
  var exam   = countExams_(ss, sid, name, siblingShared, String(info.school || '').trim(), uniq, grade);   // 지필 평가지 제출 수
  var clinic = countClinicApps_(key, sid);                     // 클리닉 신청 수(신청 단위)
  var voca   = countVoca_(name, grade, String(info.school || ''), uniq);   // 어휘 제출 수(주차 단위)
  var hwork  = countHwork_(name, String(info.school || ''), uniq, grade);   // 과제 제출 수
  var mock   = countMock_(name, String(info.school || ''), sid, uniq, grade);   // 모의고사 응시 수(회차 단위)
  var hwcheck = countHwcheckPerfect_(ss, key);                 // 숙제 검사 만점(100%) 주차 수
  var gramma = countGramma_(name, String(info.school || ''), sid, uniq, grade);   // 문법 세트 클리어 수(스테이지 5개 모두 70% 이상)
  var bonus  = sumBonus_(ss, sid, name, String(info.school || ''), String(info.grade || ''), uniq);   // {sum, latest}
  var noticeN = Object.keys(readNoticeChecks_(ss, sid, name, String(info.school || '').trim(), uniq)).length;   // 공지 확인 수
  var total = exam * STAR_RULES.exam + clinic * STAR_RULES.clinic
            + voca * STAR_RULES.voca + hwork * STAR_RULES.hwork
            + mock * STAR_RULES.mock + hwcheck * STAR_RULES.hwcheck
            + noticeN * STAR_RULES.notice + gramma * STAR_RULES.gramma + bonus.sum;
  return {
    total: total,
    breakdown: { exam: exam, clinic: clinic, voca: voca, hwork: hwork, mock: mock, hwcheck: hwcheck, notice: noticeN, gramma: gramma, bonus: bonus.sum },
    latestBonus: bonus.latest   // {stars, reason, date} 또는 null
  };
}

/* 문법 테스트 결과 스냅샷 — 행: [이름, 학교, 학년, 8자리, 카테고리, 회차, 점수('19 / 21'), 제출시각] (시트 머리글 name·school·grade·phone8·unit·round·score·time) */
function grammaSnap_() {
  return extSnap_('grammaSnap', 60, function () {
    var snap = { ok: false, has: {}, rows: [] };
    if (!GRAMMA_SHEET_ID) return snap;
    var sh;
    try { sh = SpreadsheetApp.openById(GRAMMA_SHEET_ID).getSheets()[0]; } catch (e) { return snap; }
    if (!sh) return snap;
    snap.ok = true;
    if (sh.getLastRow() < 2) return snap;
    var v = sh.getDataRange().getValues();
    var H = v[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
    var iN = idxOfAny_(H, ['name', '이름']), iS = idxOfAny_(H, ['school', '학교']), iG = idxOfAny_(H, ['grade', '학년']),
        iP = idxOfAny_(H, ['phone8']), iU = idxOfAny_(H, ['unit']), iR = idxOfAny_(H, ['round']), iSc = idxOfAny_(H, ['score']), iT = idxOfAny_(H, ['time', '제출시각']);
    snap.has = { name: iN >= 0, school: iS >= 0, grade: iG >= 0, phone8: iP >= 0, unit: iU >= 0, round: iR >= 0, score: iSc >= 0, time: iT >= 0 };
    for (var i = 1; i < v.length; i++) {
      snap.rows.push([
        iN >= 0 ? String(v[i][iN] || '') : '', iS >= 0 ? String(v[i][iS] || '') : '', iG >= 0 ? String(v[i][iG] || '') : '',
        iP >= 0 ? String(v[i][iP] || '').replace(/[^0-9]/g, '') : '', iU >= 0 ? String(v[i][iU] || '') : '',
        iR >= 0 ? String(v[i][iR] || '') : '', iSc >= 0 ? String(v[i][iSc] || '') : '',
        iT >= 0 ? grammaTimeStr_(v[i][iT]) : ''
      ]);
    }
    return snap;
  });
}
/** 제출 시각 칸 → 'yyyy-MM-dd…' 문자열(시트가 날짜로 바꿔 둔 칸도 읽는다 — 시트 자동 변환 주의 메모 참고). */
function grammaTimeStr_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  return String(v || '').trim();
}
/** H WORK 제출 시각 → 한국 날짜 yyyy-MM-dd (Date 든 '2026-11-22 15:11' 글자든). 모르면 ''. */
function hworkYmd_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  var s = String(v || '').trim();
  var m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  var t = new Date(s);
  return isNaN(t.getTime()) ? '' : Utilities.formatDate(t, 'Asia/Seoul', 'yyyy-MM-dd');
}
/** HWORK_STAR_UNTIL 뒤에 낸 H WORK 는 별로 세지 않는다(날짜를 모르면 센다). */
function hworkStarOk_(v) {
  if (!HWORK_STAR_UNTIL) return true;
  var d = hworkYmd_(v);
  return !d || d <= HWORK_STAR_UNTIL;
}
/** GRAMMA_STAR_FROM 이전 제출은 별로 세지 않는다(시각이 없으면 센다). */
function grammaInRange_(timeStr) {
  if (!GRAMMA_STAR_FROM) return true;
  var t = String(timeStr || '').slice(0, 10);
  return !/^\d{4}-\d{2}-\d{2}$/.test(t) || t >= GRAMMA_STAR_FROM;
}
/** 점수 문자열 '19 / 21' → 정답률(정수 %). 모양이 다르면 -1. */
function grammaPct_(score) {
  var m = String(score || '').match(/(\d+)\s*\/\s*(\d+)/);
  if (!m || !(+m[2] > 0)) return -1;
  return Math.round(+m[1] * 100 / +m[2]);
}
/** 회차별 최고 정답률 {'단원|회차': pct} → 클리어한 세트 수(세트 = 회차 5개씩, 모두 GRAMMA_PASS 이상). 전체 회차 수를 모르는 단원은 5개 꽉 찬 세트만 센다. */
function grammaSetCount_(best) {
  var byUnit = {};
  Object.keys(best).forEach(function (k) {
    var p = k.split('|'), r = parseInt(p[1], 10);
    if (!(r > 0) || best[k] < GRAMMA_PASS) return;
    (byUnit[p[0]] = byUnit[p[0]] || {})[r] = true;
  });
  var n = 0;
  Object.keys(byUnit).forEach(function (u) {
    var total = GRAMMA_ROUNDS[u] || 0, passed = byUnit[u];
    var maxR = total || Math.max.apply(null, Object.keys(passed).map(Number));
    for (var s = 1; (s - 1) * GRAMMA_SET < maxR; s++) {
      var a = (s - 1) * GRAMMA_SET + 1, b = Math.min(s * GRAMMA_SET, maxR);
      if (!total && b - a + 1 < GRAMMA_SET) break;
      var ok = true;
      for (var r = a; r <= b; r++) if (!passed[r]) { ok = false; break; }
      if (ok) n++;
    }
  });
  return n;
}
/** 문법 세트 클리어 수(폴백 — 시트의 회차별 최고 정답률로 계산). 8자리가 양쪽에 있으면 대조, 없으면 어휘와 같은 이름·학교·학년 규칙. GRAMMA_SHEET_ID 비면 0. */
function countGramma_(name, school, sid, uniq, grade) {
  if (!GRAMMA_SHEET_ID || !name) return 0;
  var snap = grammaSnap_();
  if (!snap.ok || !snap.rows.length || !snap.has.name) return 0;
  var best = {}, myGd = gradeDigit_(grade), base = baseName_(name);
  for (var i = 0; i < snap.rows.length; i++) {
    var r = snap.rows[i];
    if (!grammaInRange_(r[7])) continue;
    var rn = r[0].trim();
    if (rn !== name && rn !== base) continue;
    if (r[3] && sid && r[3] !== sid) continue;
    if (!uniq && school && r[1].trim() && !schoolMatch_(r[1].trim(), school)) continue;
    if (myGd) { var rGd = gradeDigit_(r[2]); if (rGd && rGd !== myGd) continue; }
    var k = r[4].trim() + '|' + r[5].trim(), p = grammaPct_(r[6]);
    if (!(k in best) || p > best[k]) best[k] = p;
  }
  return grammaSetCount_(best);
}

/** 주말 모의고사 응시 수(회차 단위 — 같은 회차 중복 제출은 1개).
 *  이름+학교 1차(느슨 비교), 학생ID(부모님 8자리)는 동명이인 구분 보조 (studentReports와 동일 규칙).
 *  uniq=true(이름 유일)면 학교·ID 오타가 있어도 인정. 단 학년 모순 기록은 불인정(ID 정확 일치는 예외). */
function countMock_(name, school, sid, uniq, grade) {
  if (!OMR_SHEET_ID || !name) return 0;
  var set = {}, myGd = gradeDigit_(grade);
  var snap = omrSnap_();
  if (!snap.ok || !snap.rows.length || !snap.has.name) return 0;
  for (var i = 0; i < snap.rows.length; i++) {
    var r = snap.rows[i];
    var rn = r[1].trim();
    if (!rn || (rn !== name && rn !== baseName_(name))) continue;   // 접미사 이름(이수빈A) 대비
    var rs = r[2].trim();
    if (!uniq && school && rs && !schoolMatch_(rs, school)) continue;
    var rid = r[0].replace(/^'/, '').trim();
    if (!uniq && rid && sid && rid !== sid) continue;   // 동명이인 구분(양쪽에 ID 있을 때만)
    if (!(rid && sid && rid === sid) && myGd && snap.has.grade) {   // 학년 모순 차단 (명단 밖 동명이인)
      var rGd = gradeDigit_(r[4]);
      if (rGd && rGd !== myGd) continue;
    }
    set[r[3].trim() || String(i + 1)] = true;
  }
  return Object.keys(set).length;
}

/* ===== 공지 '확인했습니다' — 확인 1건당 별 1개 =====
 *  '공지확인' 탭에 학생별 확인 로그를 남기고, 별 집계에 반영한다.
 *  공지키 = 작성일|제목. 공지가 나중에 삭제돼도 이미 받은 별은 유지된다.
 */
function noticeKey_(dateStr, title) { return String(dateStr || '') + '|' + String(title || ''); }

/** 이 학생이 확인한 공지키 집합. 학생ID(+이름) 우선, ID 없는 행은 이름+학교로 매칭.
 *  uniq=true(이름 유일)면 학교 표기 차이 허용. */
function readNoticeChecks_(ss, sid, name, school, uniq) {
  var set = {};
  var v = tabValues_(ss, TAB_NOTICE_READ);
  if (!v) return set;
  for (var i = 1; i < v.length; i++) {
    var rid = String(v[i][1] || '').replace(/^'/, '').trim();
    var rnm = String(v[i][2] || '').trim();
    var rsc = String(v[i][3] || '').trim();
    var match;
    if (rid) { match = (sid && rid === sid) && (!rnm || rnm === name); }   // 형제 공유번호 대비 이름까지
    else { match = (rnm === name); if (match && !uniq && rsc && school) match = schoolMatch_(rsc, school); }
    if (!match) continue;
    var k = String(v[i][4] || '').trim();
    if (k) set[k] = true;
  }
  return set;
}

/** 학생이 공지 확인 버튼을 눌렀을 때. { key(토큰) 또는 student(학생ID), noticeKey } */
function checkNotice(data) {
  var key  = String(data.key || '').trim();
  var id   = String(data.student || '').trim();
  var nKey = String(data.noticeKey || '').trim();
  if ((!key && !id) || !nKey) return json({ result: 'error', message: '요청 정보가 부족합니다.' });

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var stSh = ss.getSheetByName(TAB_STUDENTS);
  if (!stSh) return json({ result: 'error', message: "'" + TAB_STUDENTS + "' 탭이 없습니다." });
  var sv = stSh.getDataRange().getValues();
  var codeCol = findHeaderCol_(sv[0], '접근코드', STU_CODE_COL);
  var r = null;
  for (var i = 1; i < sv.length; i++) {
    var m = key ? (String(sv[i][codeCol] || '').trim() === key) : (String(sv[i][0] || '').trim() === id);
    if (m) { r = sv[i]; break; }
  }
  if (!r) return json({ result: 'error', message: '학생을 확인할 수 없습니다.' });
  var info = { id: String(r[0] || '').trim(), name: String(r[1] || '').trim(), school: String(r[2] || ''), grade: String(r[3] || '') };

  // 이 학생에게 실제로 보이는 공지인지 확인 (임의 키로 별을 쌓는 것 방지)
  var notices = collectNotices_(ss, info, key);
  var target = null;
  for (var n = 0; n < notices.length; n++) { if (notices[n].key === nKey) { target = notices[n]; break; } }
  if (!target) return json({ result: 'error', message: '해당 공지를 찾을 수 없습니다.' });
  if (target.checked) return json({ result: 'success', already: true });

  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) {}
  try {
    dropTab_(TAB_NOTICE_READ);   // 잠금 안에서는 메모·캐시를 버리고 반드시 새로 읽는다
    var checks = readNoticeChecks_(ss, info.id, info.name, String(info.school || '').trim());
    if (checks[nKey]) return json({ result: 'success', already: true });   // 동시 클릭 대비 재확인
    var sh = ss.getSheetByName(TAB_NOTICE_READ);
    if (!sh) {
      sh = ss.insertSheet(TAB_NOTICE_READ);
      sh.appendRow(['일시', '학생ID', '이름', '학교', '공지키']);
      sh.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#DDE5E1');
    }
    sh.appendRow([new Date(), info.id ? "'" + info.id : '', info.name, String(info.school || '').trim(), nKey]);
    dropTab_(TAB_NOTICE_READ);
    return json({ result: 'success', already: false });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/** 신청 주(월요일 시작) 키 — 같은 주에 같은 시간대를 중복 신청해도 별은 1개만. */
function clinicWeekKey_(d) {
  var dt = (d instanceof Date) ? new Date(d.getTime()) : new Date(String(d || ''));
  if (isNaN(dt.getTime())) return String(d || '');
  dt.setHours(0, 0, 0, 0);
  dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));   // 그 주 월요일로
  return Utilities.formatDate(dt, 'GMT+9', 'yyyy-MM-dd');
}

/** 클리닉 신청 수 — 토큰 또는 학생ID가 일치하는 행을 '신청 주|시간대' 단위로 센다(중복 신청 1개). */
function countClinicApps_(token, sid) {
  token = String(token || '').trim(); sid = String(sid || '').trim();
  if (!token && !sid) return 0;
  var snap = clinicSnap_();
  if (!snap.ok) return 0;
  var apps = {};
  for (var i = 0; i < snap.rows.length; i++) {
    var r = snap.rows[i];
    var tk = r[0].trim();
    var id = r[1].replace(/^'/, '').trim();
    // 토큰이 기록된 행은 토큰으로만(쌍둥이는 학생ID가 같아 ID로는 형제 신청까지 잡힘), 옛 행만 ID로.
    var match = tk ? (token && tk === token) : (sid && id === sid);
    if (!match) continue;
    apps[r[3] + '|' + r[2]] = true;
  }
  return Object.keys(apps).length;
}

/** 어휘 제출 수 — 어휘 결과 시트에서 이름이 일치하는 행의 주차(round)를 중복 없이 센다.
 *  접미사 이름(이승준A)은 실명(이승준) 기록도 인정. 동명이인(uniq=false)은 학교까지 대조.
 *  학년 모순 기록은 명단 밖 동명이인으로 보고 불인정. */
function countVoca_(name, grade, school, uniq) {
  if (!VOCA_SHEET_ID || !name) return 0;
  var myGd = gradeDigit_(grade), base = baseName_(name);
  var snap = vocaSnap_();
  if (!snap.ok || !snap.rows.length || !snap.has.name) return 0;
  var rounds = {}, n = 0;
  for (var i = 0; i < snap.rows.length; i++) {
    var r = snap.rows[i];
    var rn = r[0].trim();
    if (rn !== name && rn !== base) continue;
    if (!uniq && school && snap.has.school) {
      var rs = r[3].trim();
      if (rs && !schoolMatch_(rs, school)) continue;
    }
    if (myGd && snap.has.grade) {
      var rGd = gradeDigit_(r[2]);
      if (rGd && rGd !== myGd) continue;
    }
    if (snap.has.round) { rounds[r[1].trim()] = true; }
    else { n++; }
  }
  return snap.has.round ? Object.keys(rounds).length : n;
}

/** 과제(H WORK) 제출 수 — '강사|제목' 단위 중복 제거(같은 과제 재제출은 1개). HWORK_SHEET_ID 비면 0.
 *  탭 이름(HWORK_TAB)이 비어 있으면 '제출시각'+'이름' 머리글이 있는 제출 기록 탭을 자동으로 찾는다.
 *  uniq=true(이름 유일)면 학교 표기 차이 허용. 접미사 이름은 실명 기록도 인정. 학년 모순 기록은 불인정. */
function countHwork_(name, school, uniq, grade) {
  if (!HWORK_SHEET_ID || !name) return 0;
  var snap = hworkSnap_();
  if (!snap.ok || !snap.rows.length || !snap.has.name) return 0;
  var set = {}, myGd = gradeDigit_(grade), base = baseName_(name);
  for (var i = 0; i < snap.rows.length; i++) {
    var r = snap.rows[i];
    if (snap.has.ts && !hworkStarOk_(r[5])) continue;   // 2026-11-22 부터 낸 H WORK 는 별 없음
    var rn = r[2].trim();
    if (rn !== name && rn !== base) continue;
    if (myGd && snap.has.grade) {
      var rGd = gradeDigit_(r[4]);
      if (rGd && rGd !== myGd) continue;
    }
    if (!uniq && school && snap.has.school) {
      var sc = r[3].replace(/\s+/g, '');
      if (sc && school.replace(/\s+/g, '') && sc.indexOf(school.replace(/\s+/g, '')) < 0 && school.replace(/\s+/g, '').indexOf(sc) < 0) continue;
    }
    var t = snap.has.title ? r[1].trim() : '';
    set[t ? ((snap.has.teacher ? r[0].trim() : '') + '|' + t) : ('r' + (i + 1))] = true;
  }
  return Object.keys(set).length;
}

/** 이 학생이 제출한 H WORK 집합 — '제출기록'에서 이름(+학교 보조) 매칭.
 *  접미사 이름은 실명 기록도 인정, 학년 모순 기록은 제외.
 *  byKey: '강사|제목' / byCode: '제목' (배정 항목에 강사가 없을 때 보조) */
function hworkDoneSet_(name, school, grade) {
  var out = { byKey: {}, byCode: {} };
  if (!HWORK_SHEET_ID || !name) return out;
  var snap = hworkSnap_();
  if (!snap.ok || !snap.rows.length || !snap.has.title || !snap.has.name) return out;
  var sc = String(school || '').replace(/\s+/g, '');
  var base = baseName_(name), myGd = gradeDigit_(grade);
  for (var i = 0; i < snap.rows.length; i++) {
    var r = snap.rows[i];
    var rn = r[2].trim();
    if (rn !== name && rn !== base) continue;
    if (myGd && snap.has.grade) {
      var rGd = gradeDigit_(r[4]);
      if (rGd && rGd !== myGd) continue;
    }
    if (sc && snap.has.school) {
      var rs = r[3].replace(/\s+/g, '');
      if (rs && rs.indexOf(sc) < 0 && sc.indexOf(rs) < 0) continue;
    }
    var t = snap.has.teacher ? r[0].trim() : '';
    var c = r[1].trim();
    out.byKey[t + '|' + c] = true;
    out.byCode[c] = true;
  }
  return out;
}

function idxOfAny_(headerRow, names) {
  for (var i = 0; i < names.length; i++) {
    var at = headerRow.indexOf(names[i]);
    if (at >= 0) return at;
  }
  return -1;
}

/** 학년에서 1~3 숫자 추출 — '2026 고등 2학년'·'고3' 등 표기 차이 흡수 (마지막 학년 숫자). */
function gradeDigit_(s) {
  s = String(s || '').replace(/\s+/g, '');
  var m = s.match(/([1-3])학년/) || s.match(/고([1-3])/);
  if (m) return m[1];
  var a = s.match(/[1-3]/g);
  return a ? a[a.length - 1] : '';
}

/** '별' 탭에서 이 학생의 깜짝 보너스 합계와 최근 1건.
 *  학생ID가 기록된 행은 ID+이름(쌍둥이는 번호가 같아 이름까지 대조), 없으면 이름+학교(+학년)로 매칭.
 *  uniq=true(이름 유일)면 학교·학년 표기 차이 허용. */
function sumBonus_(ss, sid, name, school, grade, uniq) {
  var out = { sum: 0, latest: null };
  var v = tabValues_(ss, TAB_STARS);
  if (!v) return out;
  for (var i = 1; i < v.length; i++) {
    var rid = String(v[i][1] || '').replace(/^'/, '').trim();
    var rnm = String(v[i][2] || '').trim();
    var rsc = String(v[i][3] || '').trim();
    var match;
    if (rid) { match = (sid && rid === sid) && (!rnm || rnm === name); }
    else {
      match = (rnm === name);
      if (match && !uniq && rsc && school) match = schoolMatch_(rsc, school);   // 동명이인 구분
      if (match && !uniq) {                                                     // 같은 학교 동명이인은 학년으로 구분
        var rg = gradeDigit_(v[i].length > 6 ? v[i][6] : ''), mg = gradeDigit_(grade);
        if (rg && mg && rg !== mg) match = false;
      }
    }
    if (!match) continue;
    var n = parseInt(v[i][4], 10) || 0;
    out.sum += n;
    out.latest = { stars: n, reason: String(v[i][5] || '').trim(), date: fmtCellDate_(v[i][0]),
                   giver: String(v[i].length > 7 ? v[i][7] : '').trim() };
  }
  return out;
}

/** '별' 탭이 없으면 만든다. 옛 시트에 '학년'(G열)·'보낸사람'(H열) 머리글이 없으면 추가. */
function ensureStarsSheet_(ss) {
  var sh = ss.getSheetByName(TAB_STARS);
  if (!sh) {
    sh = ss.insertSheet(TAB_STARS);
    sh.appendRow(['일시', '학생ID', '이름', '학교', '별', '사유', '학년', '보낸사람']);
    sh.getRange(1, 1, 1, 8).setFontWeight('bold').setBackground('#DDE5E1');
  } else {
    if (String(sh.getRange(1, 7).getValue() || '').trim() !== '학년')
      sh.getRange(1, 7).setValue('학년').setFontWeight('bold').setBackground('#DDE5E1');
    if (String(sh.getRange(1, 8).getValue() || '').trim() !== '보낸사람')
      sh.getRange(1, 8).setValue('보낸사람').setFontWeight('bold').setBackground('#DDE5E1');
  }
  return sh;
}

/** 깜짝 보너스 부여 (star.html). { pw, name, school, grade, stars, reason } */
function addStarBonus(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result: 'error', message: 'unauthorized' });
  var stars = parseInt(data.stars, 10);
  var name = String(data.name || '').trim();
  if (!name || !stars || stars < 1 || stars > 50) return json({ result: 'error', message: '학생과 별 개수(1~50)를 확인해주세요.' });
  var school = String(data.school || '').trim(), reason = String(data.reason || '').trim();
  // H열 '보낸사람' = 별을 준 선생님(허브 로그인 이름, 2026-10-14 원장님 — 학생 페이지 '○○ 선생님이 별을 선물하셨어요')
  var giver = String(data.by || '').trim().slice(0, 40);
  var row = [new Date(), String(data.id || '').trim() ? "'" + String(data.id).trim() : '', name, school, stars, reason, String(data.grade || '').trim(), giver];
  // dedupe:'1' — 같은 학생(이름·학교)·같은 사유가 이미 있으면 다시 쓰지 않는다(시험 별 한꺼번에 주기, 2026-10-06).
  // 중복 확인과 추가를 잠금 안에서 함께 해 두 조교가 동시에 눌러도 한 번만 들어간다. 시트는 캐시가 아니라 바로 읽는다(60초 캐시는 방금 쓴 줄을 모른다).
  if (String(data.dedupe || '') === '1' && reason) {
    return withLock_(function () {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var sh = ensureStarsSheet_(ss);
      var v = sh.getDataRange().getValues();
      var key = starKey_(name) + '|' + school + '|' + reason;
      for (var i = 1; i < v.length; i++) {
        if (starKey_(v[i][2]) + '|' + String(v[i][3] || '').trim() + '|' + String(v[i][5] || '').trim() === key)
          return json({ result: 'success', dup: true });
      }
      sh.appendRow(row);
      dropTab_(TAB_STARS);
      return json({ result: 'success' });
    }, 20000);
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureStarsSheet_(ss);
  sh.appendRow(row);
  dropTab_(TAB_STARS);
  return json({ result: 'success' });
}
/** 별 중복 대조용 이름 — 앞뒤 괄호를 떼고 동명이인 표기의 끝 A만 뗀다(superstar.html exNorm 과 같은 규칙 — 고치면 둘 다). */
function starKey_(n) {
  var t = String(n == null ? '' : n).replace(/^\s*\([^)]*\)\s*/, '').replace(/\([^)]*\)\s*$/, '').trim();
  return (t.length > 1 && /A$/.test(t)) ? t.slice(0, -1) : t;
}

/** 보너스 로그(관리용, 최근이 위로). pw 필요. */
function starLogData_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var v = tabValues_(ss, TAB_STARS);   // 60초 캐시 — 랭킹과 같은 탭을 두 번 읽지 않게
  var out = [];
  if (v) {
    for (var i = 1; i < v.length; i++) {
      if (!String(v[i][2] || '').trim()) continue;
      out.push({
        rowIndex: i + 1, date: fmtCellDate_(v[i][0]),
        name: String(v[i][2] || '').trim(), school: String(v[i][3] || '').trim(),
        grade: String(v[i].length > 6 ? v[i][6] : '').trim(),
        stars: parseInt(v[i][4], 10) || 0, reason: String(v[i][5] || '').trim(),
        giver: String(v[i].length > 7 ? v[i][7] : '').trim()
      });
    }
  }
  out.reverse();
  return out.slice(0, 50);
}
function getStarLog() {
  return json({ result: 'success', log: starLogData_() });
}

/** 보너스 한 건 삭제(실수 정정용). { pw, rowIndex, name[, school, stars] }
 *  이름 + (보내온 경우) 학교·별 개수까지 대조 — 목록이 낡았으면 삭제 대신 안내. */
function deleteStarBonus(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result: 'error', message: 'unauthorized' });
  var rowIndex = parseInt(data.rowIndex, 10);
  if (!rowIndex || rowIndex < 2) return json({ result: 'error', message: '잘못된 행입니다.' });
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TAB_STARS);
    if (!sh || rowIndex > sh.getLastRow()) return json({ result: 'error', message: '존재하지 않는 행입니다.' });
    var stale = false;
    if (data.name && String(sh.getRange(rowIndex, 3).getValue()).trim() !== String(data.name).trim()) stale = true;
    if (!stale && data.school != null && String(data.school).trim() &&
        String(sh.getRange(rowIndex, 4).getValue()).trim() !== String(data.school).trim()) stale = true;
    if (!stale && data.stars && (parseInt(sh.getRange(rowIndex, 5).getValue(), 10) || 0) !== parseInt(data.stars, 10)) stale = true;
    if (stale) return json({ result: 'error', message: '목록이 변경되었습니다. 새로고침 후 다시 시도하세요.' });
    sh.deleteRow(rowIndex);
    dropTab_(TAB_STARS);
    return json({ result: 'success' });
  });
}

/* ===== 퇴원 정리 도구 (exit.html) =====
 *  이름(+선택 8자리)으로 전 시트에서 그 학생의 기록을 찾아 목록으로 반환하고,
 *  선택한 행들을 한 번에 삭제한다. 학생정보 행이 지워지면 개인 페이지 링크도 즉시 무효화된다.
 */
function exitSheets_() {
  return [
    { src: 'report', tab: TAB_STUDENTS,    label: '학생정보(명단)' },
    { src: 'report', tab: TAB_RESULT,      label: '지필 제출결과' },
    { src: 'report', tab: TAB_STARS,       label: '별(보너스)' },
    { src: 'report', tab: TAB_NOTICE_READ, label: '공지확인' },
    { src: 'omr',    tab: OMR_TAB,         label: '모의고사 OMR 응답' },
    { src: 'signup', tab: SIGNUP_TAB,      label: '모의고사 신청' },
    { src: 'clinic', tab: CLINIC_TAB,      label: '클리닉 신청' },
    { src: 'voca',   tab: '',              label: '어휘 결과' },
    { src: 'hwork',  tab: HWORK_TAB,       label: 'H WORK 제출기록' }
  ];
}
function exitOpen_(src, tab) {
  var ss;
  if (src === 'report')      ss = SpreadsheetApp.getActiveSpreadsheet();
  else if (src === 'omr')    ss = SpreadsheetApp.openById(OMR_SHEET_ID);
  else if (src === 'signup') ss = SpreadsheetApp.openById(SIGNUP_SHEET_ID);
  else if (src === 'clinic') ss = SpreadsheetApp.openById(CLINIC_SHEET_ID);
  else if (src === 'voca')   { ss = SpreadsheetApp.openById(VOCA_SHEET_ID); return ss.getSheets()[0] || null; }
  else if (src === 'hwork')  ss = SpreadsheetApp.openById(HWORK_SHEET_ID);
  else return null;
  return tab ? ss.getSheetByName(tab) : null;
}
function exitNameIdCols_(H) {
  var HL = H.map(function (h) { return String(h || '').trim().toLowerCase(); });
  return {
    n: idxOfAny_(HL, ['이름', 'name']),
    id: idxOfAny_(HL, ['학생id', '부모님연락처', '전화', 'phone4', '전화뒤4', '연락처'])
  };
}
function exitScan(name, sid) {
  name = String(name || '').trim(); sid = String(sid || '').trim();
  if (!name) return json({ result: 'error', message: '이름을 입력하세요.' });
  var base = baseName_(name), sid4 = sid.slice(-4);
  var items = [];
  exitSheets_().forEach(function (cfg) {
    var sh; try { sh = exitOpen_(cfg.src, cfg.tab); } catch (e) { sh = null; }
    if (!sh) return;
    var v = sh.getDataRange().getValues();
    if (v.length < 2) return;
    var cols = exitNameIdCols_(v[0]);
    if (cols.n < 0) return;
    for (var i = 1; i < v.length; i++) {
      var rn = String(v[i][cols.n] || '').trim();
      if (!rn) continue;
      // 실명·접미사 양방향 인정 (이승준 검색 → '이승준A' 행도, 이승준A 검색 → '이승준' 행도)
      if (rn !== name && rn !== base && baseName_(rn) !== name && baseName_(rn) !== base) continue;
      var rid = cols.id >= 0 ? String(v[i][cols.id] || '').replace(/^'/, '').trim() : '';
      var idMatch = null;   // null = 판단 불가(번호 없음), true/false = 8자리 대조 결과
      if (sid && rid) idMatch = (rid === sid || (rid.length === 4 && sid4 && rid === sid4));
      var parts = [];
      for (var c = 0; c < Math.min(v[i].length, 8) && parts.length < 4; c++) {
        if (c === cols.n || c === cols.id) continue;
        var cell = v[i][c];
        if (cell === '' || cell == null) continue;
        var s = (cell instanceof Date) ? Utilities.formatDate(cell, 'GMT+9', 'yyyy-MM-dd') : String(cell);
        s = s.replace(/\s+/g, ' ').trim();
        if (!s) continue;
        if (s.length > 22) s = s.slice(0, 22) + '…';
        parts.push(s);
      }
      items.push({ src: cfg.src, tab: sh.getName(), label: cfg.label, row: i + 1,
                   name: rn, id: rid, idMatch: idMatch, desc: parts.join(' · ') });
    }
  });
  return json({ result: 'success', items: items });
}
/** 선택한 행들을 삭제. { pw, items:[{src,tab,row,name}] } — 이름 재대조 후 큰 행부터 삭제(행 밀림 안전). */
function exitDelete(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result: 'error', message: 'unauthorized' });
  var items = (data.items || []).filter(function (it) { return it && it.src && it.tab && it.row; });
  if (!items.length) return json({ result: 'error', message: '삭제할 항목이 없습니다.' });
  if (items.length > 300) return json({ result: 'error', message: '한 번에 300건까지만 삭제할 수 있어요.' });
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { return json({ result: 'error', message: '다른 작업이 진행 중이에요. 잠시 후 다시 시도해 주세요.' }); }
  try {
    var groups = {};
    items.forEach(function (it) { var k = String(it.src) + '::' + String(it.tab); (groups[k] = groups[k] || []).push(it); });
    var deleted = 0, skipped = 0;
    Object.keys(groups).forEach(function (k) {
      var p = k.split('::'), group = groups[k];
      var sh; try { sh = exitOpen_(p[0], p[1]); } catch (e) { sh = null; }
      if (!sh || sh.getName() !== p[1]) { skipped += group.length; return; }
      var cols = exitNameIdCols_(sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0]);
      if (cols.n < 0) { skipped += group.length; return; }
      group.sort(function (a, b) { return b.row - a.row; });   // 큰 행부터 — 삭제로 행이 밀려도 안전
      group.forEach(function (it) {
        var r = parseInt(it.row, 10);
        if (!r || r < 2 || r > sh.getLastRow()) { skipped++; return; }
        var cellName = String(sh.getRange(r, cols.n + 1).getValue() || '').trim();
        if (cellName !== String(it.name || '').trim()) { skipped++; return; }   // 목록이 낡았으면 건너뜀
        sh.deleteRow(r); deleted++;
      });
    });
    // 삭제된 기록이 캐시에 남지 않게 관련 캐시를 전부 비운다
    [TAB_STUDENTS, TAB_STARS, TAB_NOTICE_READ].forEach(dropTab_);
    dropExamIdx_();
    ['hworkSnap', 'vocaSnap', 'omrSnap', 'clinicSnap2', 'signupSnap'].forEach(function (k) {
      delete MEMO_['snap:' + k];
      try { CacheService.getScriptCache().remove(k); } catch (e) {}
    });
    return json({ result: 'success', deleted: deleted, skipped: skipped });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/* ===== 신입생 등록 (register.html) =====
 *  학생정보 탭에 새 행 추가 + 접근코드 자동 생성 → 개인 페이지 링크 즉시 발급.
 *  동명이인·번호 중복은 경고로 돌려주고, force='1'이면 그대로 등록(쌍둥이·접미사 등록용).
 */
function addStudent(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result: 'error', message: 'unauthorized' });
  var name    = String(data.name    || '').trim();
  var school  = String(data.school  || '').trim();
  var grade   = String(data.grade   || '').trim();
  var sid     = String(data.sid     || '').trim();
  var sphone  = String(data.sphone  || '').trim();
  var teacher = String(data.teacher || '').trim();
  var memo    = String(data.memo    || '').trim();
  var classA  = String(data.classA  || '').trim();
  var classB  = String(data.classB  || '').trim();
  var progress= String(data.progress|| '').trim();
  var checkup = String(data.checkup || '').trim();
  if (!name) return json({ result: 'error', message: '이름을 입력하세요.' });
  if (!/^\d{8}$/.test(sid)) return json({ result: 'error', message: '부모님 연락처 8자리(숫자)를 입력하세요. 성적 확인 비밀번호로 쓰여요.' });
  if (sphone && !/^\d{8}$/.test(sphone)) return json({ result: 'error', message: '학생 연락처는 숫자 8자리로 입력하세요. (없으면 비워두세요)' });
  if (!school || !grade) return json({ result: 'error', message: '학교와 학년을 입력하세요.' });

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_STUDENTS);
  if (!sh) return json({ result: 'error', message: "'" + TAB_STUDENTS + "' 탭이 없습니다." });
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result: 'error', message: '잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var codeCol = findHeaderCol_(v[0], '접근코드', STU_CODE_COL);
    // 중복 검사 (재원생만) — 동명이인은 접미사 등록 안내, 같은 번호는 형제 확인
    var warns = [], base = baseName_(name), used = {};
    for (var i = 1; i < v.length; i++) {
      var tk = String(v[i][codeCol] || '').trim();
      if (tk) used[tk] = true;
      var rn = String(v[i][1] || '').trim();
      if (!rn) continue;
      if (/^(퇴원|n|no|off|x|중단|비재원|졸업)$/i.test(String(v[i][10] || '').trim())) continue;
      var rid = String(v[i][0] || '').replace(/^'/, '').trim();
      var who = rn + ' (' + String(v[i][2] || '') + ' ' + String(v[i][3] || '') + ')';
      if (rn === name) warns.push('같은 이름의 재원생이 이미 있어요: ' + who + ' — 동명이인이면 이름 뒤에 A·B 접미사를 붙여 등록하세요 (예: ' + name + 'B).');
      else if (baseName_(rn) === base) warns.push('접미사 동명이인이 있어요: ' + who + ' — 이 학생도 접미사를 붙여 등록하는 것을 권장해요.');
      if (rid && rid === sid) warns.push('같은 번호(8자리)의 재원생이 있어요: ' + who + ' — 형제(쌍둥이)라면 그대로 등록하세요.');
    }
    if (warns.length && String(data.force || '') !== '1') return json({ result: 'warn', warns: warns });

    // 접근코드 생성 (기존 코드와 충돌 없게) — 페이지가 만들어 보낸 코드(token)가 있으면
    // 그대로 쓴다 (2026-08-26 신입 등록 원본 전환: 수파베이스에 먼저 등록한 뒤 시트 사본을
    // 보내는 구조라, 사본이 원본과 같은 접근코드를 가져야 한다). 형식이 다르거나 이미
    // 쓰인 코드면 종전대로 새로 만든다.
    var token = String(data.token || '').trim();
    if (!/^[a-z0-9]{10}$/.test(token) || used[token]) {
      token = '';
      do { token = randTok_(); } while (used[token]);
    }
    // 학생 연락처 열(M) — 헤더가 없으면 만든다
    var phoneCol = Math.max(codeCol + 1, 12);
    if (String(v[0][phoneCol] || '').trim() !== '학생연락처') sh.getRange(1, phoneCol + 1).setValue('학생연락처');
    // 등록일 열 — '이번 달 신입 슈스' 목록용. 헤더가 없으면 만든다
    var regCol = findHeaderCol_(v[0], '등록일', -1);
    if (regCol < 0) {
      regCol = Math.max(phoneCol + 1, v[0].length);
      sh.getRange(1, regCol + 1).setValue('등록일');
    }
    var row = [];
    for (var c = 0; c <= Math.max(codeCol, phoneCol, regCol); c++) row.push('');
    row[0] = "'" + sid; row[1] = name; row[2] = school; row[3] = grade;
    row[4] = teacher; row[5] = memo;
    row[6] = classA; row[7] = classB; row[8] = progress; row[9] = checkup;
    row[codeCol] = token;
    row[phoneCol] = sphone ? "'" + sphone : '';
    row[regCol] = "'" + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
    sh.appendRow(row);
    dropTab_(TAB_STUDENTS);
    return json({ result: 'success', name: name, token: token });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
function randTok_() {
  var chars = 'abcdefghijklmnopqrstuvwxyz0123456789', s = '';
  for (var i = 0; i < 10; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}

/** '설정' 탭에서 label 항목(A열)의 값(B열) 원문을 반환(없으면 dflt). */
function configVal_(ss, label, dflt) {
  var v = tabValues_(ss, TAB_CONFIG);
  if (!v) return dflt;
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0] || '').trim() === label) return String(v[i][1] || '').trim();
  }
  return dflt;
}

/* ── 어휘 테스트 중등/고등 분리 (2026-12-16 원장님 "중등 고등으로 구분") ──
 * 설정 항목: '어휘 테스트 중등'·'어휘 테스트 고등'·'어휘 주차 중등'·'어휘 주차 고등'.
 * 급 항목이 비어 있으면(아직 안 정함) 공통 항목 '어휘 테스트'·'어휘 주차'를 그대로 쓴다 —
 * 바꾸는 중에도 종전처럼 동작. 같은 규칙이 s.html(수파베이스 경로)·voca_submit(SQL)에도 있다. */
function vocaLevel_(g) {
  var s = String(g == null ? '' : g).trim();
  if (!s) return '';
  if (s === '중등' || s === '고등') return s;
  var lo = s.toLowerCase();
  if (lo === 'm' || /^m[1-3]$/.test(lo)) return '중등';
  if (lo === 'h' || /^h[1-3]$/.test(lo)) return '고등';
  if (s.indexOf('중') >= 0) return '중등';
  if (s.indexOf('고') >= 0) return '고등';
  return '';
}
function vocaCfgKey_(base, level) {
  var lv = vocaLevel_(level);
  return lv ? (base + ' ' + lv) : base;
}
function vocaCfg_(ss, level) {
  var lv = vocaLevel_(level);
  var openKey = '어휘 테스트', weekKey = '어휘 주차';
  if (lv) {
    if (configVal_(ss, '어휘 테스트 ' + lv, '') !== '') openKey = '어휘 테스트 ' + lv;
    if (configVal_(ss, '어휘 주차 ' + lv, '') !== '') weekKey = '어휘 주차 ' + lv;
  }
  var wk = configVal_(ss, weekKey, '');
  return { open: configOpen_(ss, openKey, true), week: wk ? (parseInt(wk, 10) || null) : null };
}

/** '설정' 탭에서 label 항목(A열)의 값(B열)을 보고 켜짐/꺼짐 판단.
 *  값이 중단·off·n·no·x·0·닫힘·꺼짐이면 false(끄기), 그 외/빈칸/항목없음은 dflt. */
function configOpen_(ss, label, dflt) {
  var v = tabValues_(ss, TAB_CONFIG);
  if (!v) return dflt;
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0] || '').trim() === label) {
      var s = String(v[i][1] || '').trim().toLowerCase();
      if (s === '') return dflt;
      return !(s === '중단' || s === 'off' || s === 'n' || s === 'no' || s === 'x' || s === '0' || s === '닫힘' || s === '꺼짐');
    }
  }
  return dflt;
}

/** '설정' 탭에 label(A열) 항목의 값(B열)을 기록(없으면 행 추가).
 *  ⚠️ 1행부터 훑고, 일치하는 행을 '전부' 갱신한다 — 예전 버전은 2행부터만 찾아서
 *  머리글이 없거나 항목이 1행에 있으면 아래에 중복 행을 만들고, 읽기(configVal_)는
 *  여전히 첫 행의 옛 값을 돌려주는 버그가 있었다 (2026-07 어휘 주차가 1로 되돌아가던 원인). */
function setConfig_(ss, label, value) {
  var sh = ss.getSheetByName(TAB_CONFIG);
  if (!sh) { sh = ss.insertSheet(TAB_CONFIG); sh.appendRow(['항목', '값']); sh.getRange(1,1,1,2).setFontWeight('bold'); }
  var v = sh.getDataRange().getValues();
  var found = false;
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0] || '').trim() !== label) continue;
    sh.getRange(i + 1, 2).setValue(value);   // 중복 행이 있어도 전부 같은 값으로 (읽기와 어긋나지 않게)
    found = true;
  }
  if (!found) sh.appendRow([label, value]);
  dropTab_(TAB_CONFIG);
}

/** 설정 변경 로그 — '설정로그' 탭에 일시·항목·값을 남긴다.
 *  설정이 저절로 되돌아가는 문제(2026-07 어휘 주차 2→1) 추적용:
 *  값이 바뀌었는데 여기에 기록이 없으면 페이지 저장이 아니라 시트에서 직접 바뀐 것(실행취소 등). */
function logConfig_(ss, label, value) {
  try {
    var sh = ss.getSheetByName('설정로그');
    if (!sh) { sh = ss.insertSheet('설정로그'); sh.appendRow(['일시', '항목', '값']); sh.getRange(1,1,1,3).setFontWeight('bold'); }
    sh.appendRow([new Date(), label, value]);
  } catch (e) {}
}

/** 머리글 행에서 label과 일치하는 열 인덱스를 찾고, 없으면 fallback 인덱스를 반환. */
/** 날짜 칸을 'yyyy-MM-dd' 문자열로 — 시트가 날짜 값으로 바꿔둔 경우까지 읽는다 */
function ymdCell_(v) {
  if (v && v.getTime) return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  return String(v == null ? '' : v).replace(/^'/, '').trim();
}
function findHeaderCol_(headerRow, label, fallback) {
  if (headerRow) {
    for (var c = 0; c < headerRow.length; c++) {
      if (String(headerRow[c] || '').trim() === label) return c;
    }
  }
  return fallback;
}

/* ===== 접근코드(토큰) 일괄 생성 =====
 * Apps Script 편집기에서 이 함수를 한 번 실행하면 '학생정보' L열에
 * 비어 있는 학생마다 무작위 접근코드를 채운다(기존 코드는 보존).
 * 실행: 편집기 상단 함수 선택 → assignAccessCodes → 실행.
 */
function assignAccessCodes() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_STUDENTS);
  if (!sh) throw new Error("'" + TAB_STUDENTS + "' 탭이 없습니다.");
  var last = sh.getLastRow();
  if (last < 2) return;

  var headerRow = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), STU_CODE_COL + 1)).getValues()[0];
  var codeCol = findHeaderCol_(headerRow, '접근코드', STU_CODE_COL);   // 0-base
  // 머리글 보장
  if (String(sh.getRange(1, codeCol + 1).getValue()).trim() === '') {
    sh.getRange(1, codeCol + 1).setValue('접근코드');
  }

  var rng = sh.getRange(2, codeCol + 1, last - 1, 1);
  var vals = rng.getValues();
  // 학생ID(A)·이름(B)을 함께 읽어, 둘 다 비어 있는 '구분용 빈 행'은 코드 생성에서 제외
  var idName = sh.getRange(2, 1, last - 1, 2).getValues();
  var used = {};
  for (var i = 0; i < vals.length; i++) { var c = String(vals[i][0] || '').trim(); if (c) used[c] = true; }

  var made = 0;
  for (var r = 0; r < vals.length; r++) {
    if (String(vals[r][0] || '').trim() !== '') continue;   // 이미 코드가 있으면 건너뜀
    var hasStudent = String(idName[r][0] || '').trim() !== '' || String(idName[r][1] || '').trim() !== '';
    if (!hasStudent) continue;                               // 이름·ID 둘 다 없는 빈 행은 건너뜀
    var code;
    do { code = genAccessCode_(); } while (used[code]);
    used[code] = true;
    vals[r][0] = code;
    made++;
  }
  rng.setValues(vals);
  SpreadsheetApp.getActive().toast(made + '개의 접근코드를 생성했습니다.', '완료', 5);
}

function genAccessCode_() {
  var charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';   // 헷갈리는 0,O,1,I,l 제외
  var s = '';
  for (var i = 0; i < 12; i++) { s += charset.charAt(Math.floor(Math.random() * charset.length)); }
  return s;
}

/* ===== (2) 제출 수집 / (5) 시험 등록 ===== */
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    TT_SP_IDS_ = {};
    if (data && data.spIds && data.spIds.forEach) data.spIds.forEach(function(x){ TT_SP_IDS_[String(x).trim()] = true; });

    // (5) 시험 등록 요청이면 등록 처리로 분기 (m.html)
    if (data && data.action === 'createReport') {
      return createReport(data);
    }

    // (7) '선생님의 한 마디' 저장 (t.html) → '제출결과' I열에 기록
    if (data && data.action === 'saveTeacherNote') {
      return saveTeacherNote(data);
    }

    // (8) 알려드립니다(공지) 입력·관리 (notice.html)
    if (data && data.action === 'addNotice')     { return addNotice(data); }
    if (data && data.action === 'setNoticeShow') { return setNoticeShow(data); }
    if (data && data.action === 'deleteNotice')  { return deleteNotice(data); }

    // (9) 도구별 배정 입력·삭제 (hwork_assign.html 등)
    if (data && data.action === 'addAssignment')    { return addAssignment(data); }
    if (data && data.action === 'deleteAssignment') { return deleteAssignment(data); }
    if (data && data.action === 'assignSetDue')     { return assignSetDue(data); }

    // (10) 지필고사 분석지 배정 관리 (analyses.html) — 지난 분석지에 학생 배정/해제
    if (data && data.action === 'setAnalysisAssign')    { return setAnalysisAssign(data); }
    if (data && data.action === 'deleteAnalysisAssign') { return deleteAnalysisAssign(data); }

    // (11) 리포트 완전 삭제 (analyses.html) — 보고서목록·문항·배정에서 모두 제거
    if (data && data.action === 'deleteReport')         { return deleteReport(data); }

    // (12) 슈퍼스타 별 — 깜짝 보너스 부여/삭제 (star.html)
    if (data && data.action === 'addStarBonus')    { return addStarBonus(data); }
    if (data && data.action === 'deleteStarBonus') { return deleteStarBonus(data); }
    if (data && data.action === 'exitDelete')      { return exitDelete(data); }
    if (data && data.action === 'addStudent')      { return addStudent(data); }
    if (data && data.action === 'updateStudent')   { return updateStudent(data); }
    if (data && data.action === 'studentRename')   { return studentRename(data); }
    if (data && data.action === 'studentEnrolledSet') { return studentEnrolledSet(data); }
    if (data && data.action === 'studentGradeSet') { return studentGradeSet(data); }
    if (data && data.action === 'submissionBlankDelete') { return submissionBlankDelete(data); }

    // (12-1) 정규 시간표 (timetable.html) — 학생 반 이동/추가/빼기, 전체 교체(가져오기·재동기화)
    if (data && data.action === 'timetableMove')    { return timetableMove(data); }
    if (data && data.action === 'timetableAdd')     { return timetableAdd(data); }
    if (data && data.action === 'timetableRemove')  { return timetableRemove(data); }
    if (data && data.action === 'timetableRenameStudent') { return timetableRenameStudent(data); }
    if (data && data.action === 'timetableOnceCancel') { return timetableOnceCancel(data); }
    if (data && data.action === 'timetableOnceEdit')   { return timetableOnceEdit(data); }
    if (data && data.action === 'attendSet')        { return attendSet(data); }
    if (data && data.action === 'attendSetBulk')    { return attendSetBulk(data); }
    if (data && data.action === 'attendMakeupSet')  { return attendMakeupSet(data); }
    if (data && data.action === 'ttMemoSet')        { return ttMemoSet(data); }
    if (data && data.action === 'editReqAdd')       { return editReqAdd(data); }
    if (data && data.action === 'grammaReport')     { return grammaReport(data); }
    if (data && data.action === 'hworkReport')      { return hworkReport(data); }
    if (data && data.action === 'editReqSet')       { return editReqSet(data); }
    if (data && data.action === 'editReqTokenSet')  { return editReqTokenSet(data); }
    if (data && data.action === 'alimSend')         { return alimSend(data); }
    if (data && data.action === 'alimCancel')       { return alimCancel(data); }
    if (data && data.action === 'alimLogDelete')    { return alimLogDelete(data); }
    if (data && data.action === 'alimConfigSet')    { return alimConfigSet(data); }
    if (data && data.action === 'alimDiscover')     { return alimDiscover(data); }
    if (data && data.action === 'naeshinSet')       { return naeshinSet(data); }
    if (data && data.action === 'ttPeriodSet')      { return ttPeriodSet(data); }
    if (data && data.action === 'examSchedSet')     { return examSchedSet(data); }
    if (data && data.action === 'timetableMoveClass') { return timetableMoveClass(data); }
    if (data && data.action === 'timetableAddClass')  { return timetableAddClass(data); }
    if (data && data.action === 'timetableDeleteClass') { return timetableDeleteClass(data); }
    if (data && data.action === 'timetableSaveAll') { return timetableSaveAll(data); }

    // (13) 공지 '확인했습니다' — 확인 1건당 별 1개 (s.html, 토큰으로 학생 확인)
    if (data && data.action === 'checkNotice')     { return checkNotice(data); }

    // (14) 숙제 검사 (hwcheck.html) — 한 학생의 주차 기록 저장 / 검사 항목 목록 변경 / 대책 완료 표시
    if (data && data.action === 'hwcheckSave')     { return hwcheckSave(data); }
    if (data && data.action === 'hwcheckItems')    { return hwcheckSetItems(data); }
    if (data && data.action === 'hwcheckPlanDone') { return hwcheckPlanDone(data); }

    // (2) 학생 제출 수집
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TAB_RESULT);
    if (!sh) {
      sh = ss.insertSheet(TAB_RESULT);
      sh.appendRow(['제출일시','시험','학교','학년','이름','틀린문항수','틀린문항 · 반성','다음 시험 다짐','선생님의 한 마디','예상 점수','부모님 연락처']);
      sh.getRange(1,1,1,11).setFontWeight('bold').setBackground('#DDE5E1');
    }
    ensureHeader_(sh, 11, '부모님 연락처');   // K열 머리글 보장(기존 시트 호환)
    sh.appendRow([
      new Date(), data.title||'', data.school||'', data.grade||'',
      data.name||'', data.wrongCount||0, data.wrongText||'', data.vow||'', '', data.score||'',
      String(data.parentPhone||'')   // K: 부모님 연락처(010 제외 8자리) — 학생 매칭 키
    ]);
    dropExamIdx_();   // 새 제출이 별 집계·복기 표시에 바로 반영되게 색인 갱신
    return json({ result: 'success' });
  } catch (err) {
    return json({ result: 'error', message: String(err) });
  }
}

/* ===== (7) '선생님의 한 마디' 저장 ===== t.html
 * payload: { action:'saveTeacherNote', rowIndex, name, note }
 * '제출결과' 탭 rowIndex 행의 I열(9)에 note를 기록한다. 안전을 위해 그 행의
 * 이름(E열)이 전달된 name과 같을 때만 저장(목록 로드 후 행 변동 방지).
 */
var RESULT_NOTE_COL = 9;   // I열: 선생님의 한 마디

function saveTeacherNote(data) {
  try {
    var rowIndex = parseInt(data.rowIndex, 10);
    if (!rowIndex || rowIndex < 2) return json({ result:'error', message:'잘못된 행 번호입니다.' });
    return withLock_(function () {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var sh = ss.getSheetByName(TAB_RESULT);
      if (!sh) return json({ result:'error', message:"'" + TAB_RESULT + "' 탭이 없습니다." });
      if (rowIndex > sh.getLastRow()) return json({ result:'error', message:'존재하지 않는 행입니다.' });

      // 행 검증: 이름(E열)이 일치해야 저장
      if (data.name) {
        var nameCell = String(sh.getRange(rowIndex, 5).getValue()).trim();
        if (nameCell !== String(data.name).trim()) {
          return json({ result:'error', message:'행 정보가 바뀌었습니다. 목록을 새로고침한 뒤 다시 시도해주세요.' });
        }
      }
      sh.getRange(rowIndex, RESULT_NOTE_COL).setValue(String(data.note || ''));
      return json({ result:'success', rowIndex: rowIndex });
    });
  } catch (err) {
    return json({ result:'error', message:String(err) });
  }
}

/* ===== (8) 학생 명단 + 알려드립니다(공지) 입력·관리 ===== notice.html / student-picker.js
 *  roster      : '학생정보'에서 이름·학교·학년만 반환(학생ID=비밀번호는 절대 노출 안 함). 재원 학생만.
 *  noticeList  : '공지' 탭 전체(관리용, 최신순). 행번호 포함.
 *  addNotice   : '공지' 탭에 한 줄 추가  [작성일, 대상유형, 대상, 제목, 내용, 게시]
 *  setNoticeShow / deleteNotice : 게시(노출/숨김) 토글 · 삭제
 *  쓰기·관리 작업은 pw === TEACHER_PW 필요.
 */
/** 이번 달 신입 슈스 목록 (superstar.html 신입 탭). GET action=newStudents&pw=[&month=yyyy-MM]
 *  등록일(addStudent가 기록)이 그 달인 재원생 — 이름·학교·학년·배정 시간표.
 *  ※ 등록일 열이 생기기 전(2026-08-19 이전)에 등록한 학생은 나오지 않는다. */
function getNewStudents(monthParam) {
  var month = String(monthParam || '').trim();
  if (!/^\d{4}-\d{2}$/.test(month)) month = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var v = tabValues_(ss, TAB_STUDENTS);
  if (!v) return json({ result:'error', message:"'" + TAB_STUDENTS + "' 탭이 없습니다." });
  var regCol = findHeaderCol_(v[0], '등록일', -1);
  var out = [];
  if (regCol >= 0) {
    for (var i = 1; i < v.length; i++) {
      var d = v[i][regCol];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      if (ds.slice(0, 7) !== month) continue;
      if (!String(v[i][1] || '').trim()) continue;
      if (/^(퇴원|n|no|off|x|중단|비재원|졸업)$/i.test(String(v[i][10] || '').trim())) continue;
      out.push({
        date: ds,
        name: String(v[i][1] || '').trim(), school: String(v[i][2] || '').trim(),
        grade: String(v[i][3] || '').trim(), teacher: String(v[i][4] || '').trim(),
        classA: String(v[i][6] || '').trim(), classB: String(v[i][7] || '').trim(),
        progress: String(v[i][8] || '').trim(), checkup: String(v[i][9] || '').trim()
      });
    }
  }
  out.sort(function(a, b){ return a.date < b.date ? 1 : -1; });   // 최근 등록이 위로
  return json({ result:'success', month: month, students: out });
}

function getRoster() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var v = tabValues_(ss, TAB_STUDENTS);   // 60초 캐시 — 학생 등록·수정 시 즉시 갱신
  if (!v) return json({ result:'error', message:"'" + TAB_STUDENTS + "' 탭이 없습니다." });
  // 0학생ID(=비밀번호, 제외) 1이름 2학교 3학년 4담당교사 ... 10재원여부(K)
  var out = [];
  for (var i = 1; i < v.length; i++) {
    var name = String(v[i][1] || '').trim();
    if (!name) continue;
    var enrolled = String(v[i][10] || '').trim();   // K: 재원여부
    if (/^(퇴원|n|no|off|x|중단|비재원|졸업)$/i.test(enrolled)) continue;   // 퇴원 등은 제외
    out.push({
      name: name,
      school: String(v[i][2] || '').trim(),
      grade:  String(v[i][3] || '').trim(),
      teacher:String(v[i][4] || '').trim()
    });
  }
  return json({ result:'success', students: out });
}

/** 학생 개인 페이지 링크 목록 (재원생의 이름·학교·학년·담당·접근코드).
 *  교사용 links.html 전용 — 접근코드가 포함되므로 반드시 pw 확인 뒤에만 호출된다. */
function studentLinksData_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var v = tabValues_(ss, TAB_STUDENTS);   // 60초 캐시 — 숙제 검사 등에서 자주 불려 캐시 사용
  if (!v) return null;
  var codeCol = findHeaderCol_(v[0], '접근코드', STU_CODE_COL);
  var regCol = findHeaderCol_(v[0], '등록일', -1);
  var out = [];
  for (var i = 1; i < v.length; i++) {
    var name = String(v[i][1] || '').trim();
    if (!name) continue;
    if (/^(퇴원|n|no|off|x|중단|비재원|졸업)$/i.test(String(v[i][10] || '').trim())) continue;
    out.push({
      name:   name,
      sid:    String(v[i][0] || '').replace(/^'/, '').trim(),   // 학생ID(부모님 8자리 = 비밀번호)
      school: String(v[i][2] || '').trim(),
      grade:  String(v[i][3] || '').trim(),
      teacher:String(v[i][4] || '').trim(),
      memo:    String(v[i][5] || '').trim(),
      classA:  String(v[i][6] || '').trim(),
      classB:  String(v[i][7] || '').trim(),
      progress:String(v[i][8] || '').trim(),
      checkup: String(v[i][9] || '').trim(),
      code:   String(v[i][codeCol] || '').trim(),  // 빈칸이면 assignAccessCodes() 미실행 학생
      regDate: (regCol >= 0) ? ymdCell_(v[i][regCol]) : ''   // '이번 달 신입 슈스' 기준일
    });
  }
  return out;
}
function getStudentLinks() {
  var out = studentLinksData_();
  if (!out) return json({ result:'error', message:"'" + TAB_STUDENTS + "' 탭이 없습니다." });
  return json({ result:'success', students: out });
}

/** 재원생 정보 수정 (superstar.html 슈스 링크 탭). 접근코드로 행을 찾아
 *  학교·학년·담당교사·메모·시간표(정규가/나·내신진도/확인)만 갱신 — 이름·8자리·재원여부는 건드리지 않음.
 *  regDate(등록일)는 보낸 경우에만 갱신 — 이미 명단에 있던 학생을 '이번 달 신입'으로 잡기 위해
 *  (2026-08-23 사용자 요청: 반 배정만 한 학생은 신입 목록에 안 떠서). */
/** 학생 이름 표기 변경 (동명이인 A/B 구분 등). { pw, code(접근코드), to(새 이름) }
 *  '학생정보' 탭 B열만 바꾼다 — 접근코드·8자리·시간표 열은 그대로라 학생 개인 페이지 링크는 유지된다.
 *  시간표의 이름은 timetableRenameStudent로 따로 바꿔야 한다(명단과 맞춰둘 것). */
/* 재원여부(K열)만 고친다 — 2026-10-29 원장님 "시트 학생정보 재원 칸도 채워주세요"(수파베이스의 빈 값 23명을 '재원'으로 채운 뒤 시트 사본도 맞춤).
 * POST { pw, items:[{code, enrolled}] } — 접근코드로 찾고, enrolled 는 '재원'/'퇴원'/'' 같은 글 그대로. 다른 열은 건드리지 않는다. */
function studentEnrolledSet(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result: 'error', message: 'unauthorized' });
  var items = Array.isArray(data.items) ? data.items : [];
  if (!items.length || items.length > 200) return json({ result: 'error', message: '고칠 학생이 없거나 너무 많아요(200명까지).' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_STUDENTS);
  if (!sh) return json({ result: 'error', message: "'" + TAB_STUDENTS + "' 탭이 없습니다." });
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result: 'error', message: '잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var codeCol = findHeaderCol_(v[0], '접근코드', STU_CODE_COL);
    var enrCol = findHeaderCol_(v[0], '재원 여부', findHeaderCol_(v[0], '재원여부', 10));   // 실제 머리글은 '재원 여부'(띄어쓰기) — 둘 다 보고 없으면 K열
    var rowOf = {};
    for (var i = 1; i < v.length; i++) { var c = String(v[i][codeCol] || '').trim(); if (c && rowOf[c] === undefined) rowOf[c] = i + 1; }
    var done = [], missing = [];
    items.forEach(function (it) {
      var code = String(it && it.code || '').trim(), val = String(it && it.enrolled || '').trim();
      if (!code) return;
      var row = rowOf[code];
      if (!row) { missing.push(code); return; }
      var rg = sh.getRange(row, enrCol + 1);
      rg.setNumberFormat('@');
      rg.setValue(val);
      done.push({ code: code, name: String(v[row - 1][1] || '').trim(), enrolled: val });
    });
    if (done.length) dropTab_(TAB_STUDENTS);
    return json({ result: 'success', done: done, missing: missing });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/* 학생정보 '학년' 칸(D열)만 접근코드로 찾아 고친다 — 2026-12-04 원장님 "12/14부터 학년 승급, 해마다 12월 둘째 주".
 * items = [{code, grade, from}] — from 이 있으면 지금 값이 from 일 때만 바꾼다(두 번 돌려도 한 번만 오름). 원본은 수파베이스 students. */
function studentGradeSet(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result: 'error', message: 'unauthorized' });
  var items = Array.isArray(data.items) ? data.items : [];
  if (!items.length || items.length > 200) return json({ result: 'error', message: '고칠 학생이 없거나 너무 많아요(200명까지).' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_STUDENTS);
  if (!sh) return json({ result: 'error', message: "'" + TAB_STUDENTS + "' 탭이 없습니다." });
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result: 'error', message: '잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var codeCol = findHeaderCol_(v[0], '접근코드', STU_CODE_COL);
    var grCol = findHeaderCol_(v[0], '학년', 3);
    var rowOf = {};
    for (var i = 1; i < v.length; i++) { var c = String(v[i][codeCol] || '').trim(); if (c && rowOf[c] === undefined) rowOf[c] = i + 1; }
    var done = [], missing = [], skipped = [];
    items.forEach(function (it) {
      var code = String(it && it.code || '').trim(), val = String(it && it.grade || '').trim(), from = String(it && it.from || '').trim();
      if (!code || !val) return;
      var row = rowOf[code];
      if (!row) { missing.push(code); return; }
      var cur = String(v[row - 1][grCol] || '').trim();
      if (from && cur !== from) { skipped.push({ code: code, grade: cur }); return; }
      var rg = sh.getRange(row, grCol + 1);
      rg.setNumberFormat('@');
      rg.setValue(val);
      done.push({ code: code, name: String(v[row - 1][1] || '').trim(), grade: val });
    });
    if (done.length) dropTab_(TAB_STUDENTS);
    return json({ result: 'success', done: done, missing: missing, skipped: skipped });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/* '제출결과' 탭의 빈 줄(시험·이름이 모두 빈 줄)만 지운다 — 2026-10-29: 배포 직후 옛 버전이 받은 studentEnrolledSet 호출이 복기 제출 기본 분기로
 * 떨어져 생긴 줄을 치우려고. 실제 제출(시험이나 이름이 있는 줄)은 절대 건드리지 않는다. POST { pw } → { result, deleted:[{row, ts}] } */
function submissionBlankDelete(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result: 'error', message: 'unauthorized' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_RESULT);
  if (!sh) return json({ result: 'error', message: "'" + TAB_RESULT + "' 탭이 없습니다." });
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result: 'error', message: '잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues(), deleted = [];
    for (var i = v.length - 1; i >= 1; i--) {   // 아래부터 지워야 행 번호가 안 밀린다
      var title = String(v[i][1] || '').trim(), name = String(v[i][4] || '').trim();
      if (!title && !name) { sh.deleteRow(i + 1); deleted.push({ row: i + 1, ts: String(v[i][0] || '') }); }
    }
    if (deleted.length) dropExamIdx_();
    return json({ result: 'success', deleted: deleted });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function studentRename(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result: 'error', message: 'unauthorized' });
  var code = String(data.code || '').trim();
  var to = String(data.to || '').trim().replace(/\s+/g, '');
  if (!code) return json({ result: 'error', message: '학생 식별 정보(접근코드)가 없습니다.' });
  if (!to) return json({ result: 'error', message: '새 이름이 필요합니다.' });
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TAB_STUDENTS);
    if (!sh) return json({ result: 'error', message: "'" + TAB_STUDENTS + "' 탭이 없습니다." });
    var v = sh.getDataRange().getValues();
    var codeCol = findHeaderCol_(v[0], '접근코드', STU_CODE_COL);
    var row = -1, from = '';
    for (var i = 1; i < v.length; i++) {
      if (String(v[i][codeCol] || '').trim() === code) { row = i + 1; from = String(v[i][1] || '').trim(); break; }
    }
    if (row < 0) return json({ result: 'error', message: '학생을 찾을 수 없어요.' });
    // 같은 이름이 이미 있으면 거절 (동명이인 구분이 목적이므로)
    for (var j = 1; j < v.length; j++) {
      if (j + 1 !== row && String(v[j][1] || '').trim() === to) {
        return json({ result: 'error', message: "'" + to + "' 이름이 이미 있어요. 다른 표기를 써주세요." });
      }
    }
    var rg = sh.getRange(row, 2);
    rg.setNumberFormat('@');
    rg.setValue(to);
    dropTab_(TAB_STUDENTS);
    return json({ result: 'success', from: from, to: to });
  });
}
function updateStudent(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result: 'error', message: 'unauthorized' });
  var code = String(data.code || '').trim();
  if (!code) return json({ result: 'error', message: '학생 식별 정보(접근코드)가 없습니다.' });
  var school = String(data.school || '').trim(), grade = String(data.grade || '').trim();
  if (!school || !grade) return json({ result: 'error', message: '학교와 학년은 비울 수 없어요.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_STUDENTS);
  if (!sh) return json({ result: 'error', message: "'" + TAB_STUDENTS + "' 탭이 없습니다." });
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result: 'error', message: '잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var codeCol = findHeaderCol_(v[0], '접근코드', STU_CODE_COL);
    var row = -1;
    for (var i = 1; i < v.length; i++) {
      if (String(v[i][codeCol] || '').trim() === code) { row = i + 1; break; }
    }
    if (row < 0) return json({ result: 'error', message: '학생을 찾을 수 없어요. 새로고침 후 다시 시도해 주세요.' });
    // C학교 D학년 E담당교사 F메모 G정규가 H정규나 I내신진도 J내신확인 (이름·8자리·재원여부·접근코드는 유지)
    sh.getRange(row, 3, 1, 8).setValues([[
      school, grade,
      String(data.teacher || '').trim(), String(data.memo || '').trim(),
      String(data.classA || '').trim(), String(data.classB || '').trim(),
      String(data.progress || '').trim(), String(data.checkup || '').trim()
    ]]);
    if (data.regDate !== undefined && data.regDate !== null) {
      var rd = String(data.regDate).trim();
      if (rd && !/^\d{4}-\d{2}-\d{2}$/.test(rd)) {
        return json({ result: 'error', message: '등록일은 2026-08-23 형태로 적어주세요.' });
      }
      var regCol = findHeaderCol_(v[0], '등록일', -1);
      if (regCol < 0) {   // 열이 아직 없으면 만든다 (addStudent와 같은 규칙)
        regCol = v[0].length;
        sh.getRange(1, regCol + 1).setValue('등록일');
      }
      // 시트가 날짜 값으로 바꾸면 목록이 못 읽으므로 텍스트로 강제
      var rc = sh.getRange(row, regCol + 1);
      rc.setNumberFormat('@');
      rc.setValue(rd);
    }
    dropTab_(TAB_STUDENTS);
    return json({ result: 'success' });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/* ===== 정규 시간표 (timetable.html) =====
 * '정규시간표' 탭이 반 편성의 원본: A:반ID B:요일 C:시작 D:끝 E:위치 F:담당T G:반이름 H:학생명단(공백 구분)
 * 반이름 끝의 '가/나'에 따라 학생정보 G열(정규가)/H열(정규나)을 갱신한다.
 * 고3파이널·정리정독 등 단일 수업은 '정규가' 열 사용, '논술'은 학생정보에 반영하지 않는다. */
function ttBook_(v) { return (String(v || '').trim() === '내신') ? '내신' : '정규'; }
function ensureTimetableSheet_(ss, book) {
  var name = (ttBook_(book) === '내신') ? TAB_TIMETABLE_EXAM : TAB_TIMETABLE;
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(['반ID', '요일', '시작', '끝', '위치', '담당T', '반이름', '학생명단']);
  }
  return sh;
}
/** 시트가 시간을 날짜로 바꿔둔 경우까지 "5:30" 형태 문자열로 정규화 */
function ttTime_(v) {
  if (v && v.getTime) return Utilities.formatDate(v, 'Asia/Seoul', 'H:mm');
  return String(v == null ? '' : v).trim();
}
/** 반이름 → 학생정보 반영 종류: 'A'(정규가) / 'B'(정규나) / 'S'(단일→정규가) / ''(미반영) */
/* 특강 반 ID — 화면(timetable.html legacyBg)이 보낸 spIds. 시트 '정규시간표' 탭에는 반 종류(kind) 칸이 없어
 * 이름에 '특강'이 없는 특강 반('고3 문법 A반'·'고3 약술 C반')을 가리지 못했다(2026-12-23 수정 요청 1738 고희주). */
var TT_SP_IDS_ = {};
function ttKind_(cls, id) {
  if (id != null && TT_SP_IDS_[String(id).trim()]) return '';
  // 끝 괄호는 떼고 본다 — 2027 고3 '고3 가(화정A)'·'고3 나(내신확인)'(2026-12-04 원장님)
  var c = String(cls || '').trim().replace(/\s*\([^()]*\)\s*$/, '').trim();
  if (/논술|특강/.test(c)) return '';   // 방학 특강 반(120)은 정규가/나에 넣지 않는다
  if (/(가|문학)$/.test(c)) return 'A';   // 2026-12-15 원장님 — 고3 '문학'=가·'독서'=나
  if (/(나|독서)$/.test(c)) return 'B';
  return 'S';
}
/* 내신 반 → 학생정보 열 종류: '확인' 포함 = 내신확인(J), 그 외 = 내신진도(I), 논술 제외.
 * (2026-08-27 사용자 요청 — 내신 이동도 학생 페이지 '내 수업 정보'에 반영) */
function ttNKind_(cls) {
  var c = String(cls || '').trim();
  if (/논술/.test(c)) return '';
  return /확인/.test(c) ? 'NB' : 'NA';
}
/* 학생정보 열 번호 (1-based): 정규가 G=7 · 정규나 H=8 · 내신진도 I=9 · 내신확인 J=10 */
function ttKindCol_(k) {
  return (k === 'B') ? 8 : (k === 'NA') ? 9 : (k === 'NB') ? 10 : 7;
}
/* ── 정규 ↔ 내신 짝 반 (중3·고3) ───────────────────────────────────────────
 * 중3·고3은 정규 기간이든 내신 기간이든 같은 반으로 움직인다(사용자 확정, 2026-08-25).
 * 그런데 두 시간표는 반ID가 달라(r### / n###) 명단이 서로 남남이라, 한쪽에서 옮기면
 * 다른 쪽엔 옛 명단이 그대로 남았다 — 8/20 전민성 영구 이동(고3파이널A→E)이
 * 내신에 안 들어가 내신 주에 엉뚱한 반에 이름이 남아 있었다.
 * 그래서 명단·반 시간을 바꾸는 저장은 짝 반에도 같이 적용한다.
 *
 * 짝 판단은 '반이름 + 요일 + 시작시간'. 담당T·위치는 시트 기준으로 서로 다른 경우가
 * 있어(정리정독 중3 금8:00 = 정규 은지 / 내신 선주) 짝 조건에 넣지 않고, 같은 이름·시간의
 * 병렬 반이 둘 이상일 때 가려내는 데만 쓴다. 그래도 못 가리면 건드리지 않는다.
 * 고1·고2·중2는 내신 반이름이 아예 달라('고1 가' ↔ '고1 확인') 짝이 잡히지 않는다. */
function ttTwinBook_(book) { return (ttBook_(book) === '내신') ? '정규' : '내신'; }
/** 짝 시간표의 시트와 값 — 호출부에서 한 번만 읽어 돌려 쓴다 */
function ttTwinCtx_(ss, book) {
  var tb = ttTwinBook_(book), tsh = ensureTimetableSheet_(ss, tb);
  return { book: tb, sh: tsh, v: tsh.getDataRange().getValues() };
}
/** 원본 시간표의 row(0-based)에 해당하는 짝 반 행. 없거나 못 가리면 -1 */
function ttTwinRowOf_(t, v, row) {
  if (row < 0) return -1;
  // 2026-12-14부터 2027 시간표 — 고3·중3도 정규·내신을 따로 둔다(원장님 "내신 정규반을 분리합니다")
  if (Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd') >= '2026-12-14') return -1;
  var cls = String(v[row][6] || '').trim(), day = String(v[row][1] || '').trim();
  var start = ttTime_(v[row][2]), teacher = String(v[row][5] || '').trim();
  if (!cls || !day || !start) return -1;
  var hits = [];
  for (var i = 1; i < t.v.length; i++) {
    var id = String(t.v[i][0] || '').trim();
    if (!id || id.charAt(0) === 'w') continue;          // '이 주만' 반은 짝 대상이 아니다
    if (String(t.v[i][6] || '').trim() === cls &&
        String(t.v[i][1] || '').trim() === day &&
        ttTime_(t.v[i][2]) === start) hits.push(i);
  }
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) {
    var byT = [];
    for (var k = 0; k < hits.length; k++) if (String(t.v[hits[k]][5] || '').trim() === teacher) byT.push(hits[k]);
    if (byT.length === 1) return byT[0];
  }
  return -1;
}
function ttListAt_(v, row) { return String(v[row][7] || '').trim().split(/\s+/).filter(String); }
function ttWriteRoster_(sh, v, row, list) {
  var rg = sh.getRange(row + 1, 8);
  rg.setNumberFormat('@');
  rg.setValue(list.join(' '));
  v[row][7] = list.join(' ');
}
/** 명단에서 같은 학생의 자리(괄호 표기가 달라도 매칭). 없으면 -1 */
function ttIdxOf_(list, name) {
  var p = String(name || '').replace(/\(.*\)$/, '');
  for (var i = 0; i < list.length; i++) {
    if (list[i] === name || list[i].replace(/\(.*\)$/, '') === p) return i;
  }
  return -1;
}
/** 짝 반 명단 동기화. fromRow/toRow는 원본 시간표의 행(0-based, 없으면 -1).
 *  돌려주는 값: { book, synced, msg } — msg가 있으면 화면에 그대로 보여 준다. */
function ttTwinRoster_(ss, book, v, fromRow, toRow, name) {
  var out = { book: '', synced: false, msg: '' };
  var t = ttTwinCtx_(ss, book);
  var fr = ttTwinRowOf_(t, v, fromRow), tr = ttTwinRowOf_(t, v, toRow);
  if (fr < 0 && tr < 0) return out;                    // 짝이 없는 반(고1·고2·중2) — 정상
  if ((fromRow >= 0 && fr < 0) || (toRow >= 0 && tr < 0)) {
    // 한쪽만 짝이 있으면 반쪽만 고쳐 어긋나므로 손대지 않는다
    out.msg = t.book + ' 시간표에는 짝 반이 없어 반영하지 못했어요 — ' + t.book + '에서 직접 옮겨 주세요.';
    return out;
  }
  if (fr >= 0) {
    var fl = ttListAt_(t.v, fr), fi = ttIdxOf_(fl, name);
    if (fi >= 0) { fl.splice(fi, 1); ttWriteRoster_(t.sh, t.v, fr, fl); out.synced = true; }
  }
  if (tr >= 0) {
    var tl = ttListAt_(t.v, tr);
    if (ttIdxOf_(tl, name) < 0) { tl.push(name); ttWriteRoster_(t.sh, t.v, tr, tl); out.synced = true; }
  }
  if (out.synced) {
    out.book = t.book;
    out.msg = t.book + ' 시간표에도 함께 반영했어요.';
    // 짝이 정규 시간표면 그 학생의 리포트 시간(학생정보 정규가/나)도 따라가야 한다
    // — 내신 시간표에서 옮겼을 때 이 경로로만 갱신된다.
    if (t.book === '정규') {
      var pn = String(name || '').replace(/\(.*\)$/, '');
      if (tr >= 0) {
        var tk = ttKind_(t.v[tr][6], t.v[tr][0]);
        if (tk) ttRosterSet_(ss, pn, tk, String(t.v[tr][1] || '').trim() + ttTime_(t.v[tr][2]), name);
      } else if (fr >= 0) {
        var fk = ttKind_(t.v[fr][6], t.v[fr][0]);
        if (fk) ttRosterSet_(ss, pn, fk, '', name);
      }
    }
  }
  return out;
}

function ensureTtLogSheet_(ss) {
  var sh = ss.getSheetByName(TAB_TT_LOG);
  if (!sh) {
    sh = ss.insertSheet(TAB_TT_LOG);
    sh.appendRow(['일시', '구분', '학생', 'from반ID', 'from반', 'to반ID', 'to반', '사유']);
  }
  return sh;
}
function ttLog_(ss, kind, student, fromId, fromCls, toId, toCls, reason, book, applyDate) {
  // applyDate(J열, yyyy-MM-dd): 1회 이동이 적용되는 날짜 — 미래 주차 예약 이동용. 빈값이면 기록일 기준(기존 동작).
  // J열은 '@'(텍스트)로 강제 — 시트가 날짜 값으로 바꾸면 ttApplyYmd_가 텍스트를 못 읽어 기록일로 후퇴한다.
  var sh = ensureTtLogSheet_(ss);
  var rg = sh.getRange(sh.getLastRow() + 1, 1, 1, 10);
  rg.setNumberFormats([['yyyy-mm-dd hh:mm', '@', '@', '@', '@', '@', '@', '@', '@', '@']]);
  rg.setValues([[new Date(), kind, student, fromId, fromCls, toId, toCls, String(reason || '').trim(), ttBook_(book), String(applyDate || '').trim()]]);
}
/** 이동 기록 행의 적용 날짜(yyyy-MM-dd) — J열이 있으면 그 값, 없으면 기록일.
 *  시트가 J열을 날짜 값으로 바꿔버린 기록도 그대로 읽는다. */
function ttApplyYmd_(row) {
  var raw = row.length > 9 ? row[9] : '';
  if (raw && raw.getTime) return Utilities.formatDate(raw, 'Asia/Seoul', 'yyyy-MM-dd');
  var ad = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(ad)) return ad;
  var d = row[0];
  return (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim().slice(0, 10);
}
function ttListData_(book) {
  book = ttBook_(book);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureTimetableSheet_(ss, book);
  var v = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < v.length; i++) {
    if (!String(v[i][0] || '').trim()) continue;
    out.push({
      id: String(v[i][0]).trim(), day: String(v[i][1] || '').trim(),
      start: ttTime_(v[i][2]), end: ttTime_(v[i][3]),
      loc: String(v[i][4] || '').trim(), teacher: String(v[i][5] || '').trim(),
      cls: String(v[i][6] || '').trim(),
      students: String(v[i][7] || '').trim().split(/\s+/).filter(String)
    });
  }
  // 최근 1회 이동 — 오늘의 시간표 '1회' 표시용. 적용일(ymd) 기준 오늘 전후 TT_ONCE_DAYS 이내만.
  // (기록일 기준으로 자르면 8일 이상 앞서 예약한 이동이 정작 당일에 목록에서 빠진다)
  var once = [];
  var lsh = ss.getSheetByName(TAB_TT_LOG);
  if (lsh) {
    var tail = sheetTail_(lsh, 0, Date.now() - 60 * 24 * 3600 * 1000);   // 최근 60일 기록만 훑기
    var lv = tail.rows;
    var span = TT_ONCE_DAYS * 24 * 3600 * 1000, nowMs = Date.now();
    for (var j = 0; j < lv.length; j++) {
      if (String(lv[j][1] || '').trim() !== '1회') continue;
      if (ttBook_(lv[j][8]) !== book) continue;   // 기존 기록(9열 없음)은 '정규'로 취급
      var aYmd = ttApplyYmd_(lv[j]);
      var am = Date.parse(aYmd);
      if (!am || Math.abs(am - nowMs) > span) continue;
      var d = lv[j][0];
      once.push({ row: tail.start + j, date: fmtCellDate_ ? fmtCellDate_(d) : String(d),
        ymd: aYmd,
        student: String(lv[j][2] || '').trim(),
        fromId: String(lv[j][3] || '').trim(), toId: String(lv[j][5] || '').trim(),
        reason: String(lv[j][7] || '').trim() });
    }
  }
  return { classes: out, onceMoves: once };
}
function getTimetable(book) {
  var d = ttListData_(book);
  return json({ result:'success', classes: d.classes, onceMoves: d.onceMoves });
}
/** 이동 기록 목록 (최신 100건). GET action=timetableLog&pw= */
function getTimetableLog() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_TT_LOG);
  if (!sh) return json({ result:'success', log: [] });
  // 최신 100건만 필요하므로 시트 끝 100행만 읽는다 (전체 읽기 금지 — 계속 쌓이는 시트)
  var last = sh.getLastRow(), out = [];
  if (last >= 2) {
    var startRow = Math.max(2, last - 99);
    var v = sh.getRange(startRow, 1, last - startRow + 1, Math.max(9, sh.getLastColumn())).getValues();
    for (var i = 0; i < v.length; i++) {
      out.push({ row: startRow + i, date: fmtCellDate_ ? fmtCellDate_(v[i][0]) : String(v[i][0]),
        kind: String(v[i][1] || '').trim(), student: String(v[i][2] || '').trim(),
        fromCls: String(v[i][4] || '').trim(), toCls: String(v[i][6] || '').trim(),
        fromId: String(v[i][3] || '').trim(), toId: String(v[i][5] || '').trim(),
        reason: String(v[i][7] || '').trim(), book: ttBook_(v[i][8]) });
    }
  }
  out.reverse();
  return json({ result:'success', log: out });
}
/** 1회 이동 취소(기록 삭제). { pw, row, student } */
function timetableOnceCancel(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var row = parseInt(data.row, 10);
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TAB_TT_LOG);
    if (!sh || !row || row < 2 || row > sh.getLastRow()) return json({ result:'error', message:'기록을 찾을 수 없어요.' });
    var v = sh.getRange(row, 1, 1, 8).getValues()[0];
    if (String(v[1]).trim() !== '1회' || String(v[2]).trim() !== String(data.student || '').trim()) {
      return json({ result:'error', message:'기록이 달라졌어요. 새로고침 후 다시 시도해 주세요.' });
    }
    sh.deleteRow(row);
    return json({ result:'success' });
  });
}
/** 학생 반 이동. { pw, student, fromId, toId, moveType:'perm'|'once', reason }
 *  영구(perm): 시간표 탭에서 옮기고 학생정보의 정규가/나 열도 갱신 + 기록.
 *  1회(once): 반 명단·학생정보는 그대로, 이동 기록만 남긴다(사유 필수). */
function timetableMove(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var name = String(data.student || '').trim();
  var fromId = String(data.fromId || '').trim(), toId = String(data.toId || '').trim();
  var moveType = (String(data.moveType || 'perm') === 'once') ? 'once' : 'perm';
  var reason = String(data.reason || '').trim();
  var applyDate = String(data.date || '').trim();   // 1회 이동 적용일 (미래 주차 예약 가능, 빈값=기록일)
  var book = ttBook_(data.book);
  if (!name || !fromId || !toId) return json({ result:'error', message:'이동 정보가 부족합니다.' });
  if (fromId === toId) return json({ result:'error', message:'같은 반입니다.' });
  if (moveType === 'once' && !reason) return json({ result:'error', message:'1회 이동은 사유를 적어주세요.' });
  if (applyDate && !/^\d{4}-\d{2}-\d{2}$/.test(applyDate)) return json({ result:'error', message:'적용 날짜 형식이 올바르지 않아요.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureTimetableSheet_(ss, book);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var fromRow = -1, toRow = -1;
    for (var i = 1; i < v.length; i++) {
      var id = String(v[i][0] || '').trim();
      if (id === fromId) fromRow = i;
      if (id === toId) toRow = i;
    }
    if (fromRow < 0 || toRow < 0) return json({ result:'error', message:'반을 찾을 수 없어요. 새로고침 후 다시 시도해 주세요.' });
    var fromList = String(v[fromRow][7] || '').trim().split(/\s+/).filter(String);
    var toList   = String(v[toRow][7]  || '').trim().split(/\s+/).filter(String);
    var plain = name.replace(/\(.*\)$/, '');
    var idx = -1;
    for (var k = 0; k < fromList.length; k++) {
      if (fromList[k] === name || fromList[k].replace(/\(.*\)$/, '') === plain) { idx = k; break; }
    }
    if (idx < 0) return json({ result:'error', message:'이동할 학생이 원래 반에 없어요. 새로고침 후 다시 시도해 주세요.' });
    for (var k2 = 0; k2 < toList.length; k2++) {
      if (toList[k2].replace(/\(.*\)$/, '') === plain) return json({ result:'error', message:'이미 그 반에 있는 학생이에요.' });
    }

    // 1회 이동: 명단·학생정보는 그대로 두고 기록만 남긴다
    if (moveType === 'once') {
      ttLog_(ss, '1회', fromList[idx], fromId, String(v[fromRow][6] || ''), toId, String(v[toRow][6] || ''), reason, book, applyDate);
      // 이 이동이 결석 보충이면(같은 반에 미완료 결석이 있으면) 결석자 관리 자동 완료
      var mkPlan = mkAutoComplete_(ss, book, fromList[idx], fromId,
        String(v[toRow][6] || ''), String(v[toRow][1] || ''), ttTime_(v[toRow][2]), String(v[toRow][5] || ''), applyDate);
      return json({ result:'success', moved: fromList[idx], once: true, date: applyDate, makeupDone: mkPlan, rosterUpdated: false, rosterMsg: '' });
    }

    var moved = fromList.splice(idx, 1)[0];
    toList.push(moved);
    sh.getRange(fromRow + 1, 8).setValue(fromList.join(' '));
    sh.getRange(toRow + 1, 8).setValue(toList.join(' '));
    ttLog_(ss, '영구', moved, fromId, String(v[fromRow][6] || ''), toId, String(v[toRow][6] || ''), reason, book);

    // 학생정보(정규가/나) 반영 — 이동한 반의 종류에 따라
    var fk = (book === '내신') ? ttNKind_(v[fromRow][6]) : ttKind_(v[fromRow][6], v[fromRow][0]);
    var tk = (book === '내신') ? ttNKind_(v[toRow][6]) : ttKind_(v[toRow][6], v[toRow][0]);
    var slot = String(v[toRow][1] || '').trim() + ttTime_(v[toRow][2]);   // 예: 토6:00
    var rosterUpdated = false, rosterMsg = '';
    if (tk && ttPendingName_(moved)) {
      rosterMsg = TT_PENDING_MSG;
    } else if (tk) {
      var colOf = ttKindCol_;   // 정규가 G=7 · 정규나 H=8 · 내신진도 I=9 · 내신확인 J=10
      var ssh = ss.getSheetByName(TAB_STUDENTS);
      var sv = ssh ? ssh.getDataRange().getValues() : null;
      var rowN = -1, cnt = 0;
      if (sv) for (var s = 1; s < sv.length; s++) {
        if (String(sv[s][1] || '').trim() === plain) { rowN = s; cnt++; }
      }
      if (cnt === 1) {
        ssh.getRange(rowN + 1, colOf(tk)).setValue(slot);
        if (fk && colOf(fk) !== colOf(tk)) ssh.getRange(rowN + 1, colOf(fk)).setValue('');
        dropTab_(TAB_STUDENTS);
        rosterUpdated = true;
      } else {
        rosterMsg = (cnt === 0) ? '학생정보 명단에 없는 이름이라 리포트에는 반영되지 않았어요.'
                                : '같은 이름이 여러 명이라 리포트에는 반영되지 않았어요. 슈스 링크 탭에서 직접 확인해 주세요.';
      }
    } else {
      rosterMsg = '논술 수업은 리포트 시간표에 반영하지 않아요.';
    }
    // 중3·고3은 정규·내신이 같은 반 — 짝 반 명단도 함께 옮긴다
    var twin = ttTwinRoster_(ss, book, v, fromRow, toRow, moved);
    return json({ result:'success', moved: moved, rosterUpdated: rosterUpdated, rosterMsg: rosterMsg,
                  twinBook: twin.book, twinMsg: twin.msg });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
/** 아직 등록 전인 학생 표기('박서연(입학예정)'·'(미정)'·'(입테)' 등)인가.
 *  괄호를 떼면 같은 이름의 재원생과 겹쳐 그 학생의 학생정보를 덮어썼다(2026-10-16 수정 요청함 189 — 박서연 무원중3).
 *  'M/D부터'처럼 등록을 마친 학생의 표기는 해당 없음. */
function ttPendingName_(raw) {
  var m = String(raw || '').trim().match(/\(([^()]*)\)\s*$/);
  return !!m && /입학|예비|미정|입테|상담|체험/.test(m[1]);
}
var TT_PENDING_MSG = '입학 예정 등 아직 등록 전 표기라 리포트에는 반영하지 않았어요.';
/** 학생정보의 정규가/나 열 갱신 (이름 유일 매칭일 때만). kind: 'A'/'B'/'S', slot 빈 문자열이면 비우기.
 *  raw(명단의 원래 표기)가 등록 전 표기면 건드리지 않는다. */
function ttRosterSet_(ss, plainName, kind, slot, raw) {
  if (!kind) return { updated: false, msg: '논술 수업은 리포트 시간표에 반영하지 않아요.' };
  if (raw && ttPendingName_(raw)) return { updated: false, msg: TT_PENDING_MSG };
  var ssh = ss.getSheetByName(TAB_STUDENTS);
  if (!ssh) return { updated: false, msg: "'학생정보' 탭이 없습니다." };
  var sv = ssh.getDataRange().getValues();
  var rowN = -1, cnt = 0;
  for (var s = 1; s < sv.length; s++) {
    if (String(sv[s][1] || '').trim() === plainName) { rowN = s; cnt++; }
  }
  if (cnt !== 1) {
    return { updated: false, msg: (cnt === 0) ? '학생정보 명단에 없는 이름이라 리포트에는 반영되지 않았어요.'
                                              : '같은 이름이 여러 명이라 리포트에는 반영되지 않았어요. 슈스 링크 탭에서 직접 확인해 주세요.' };
  }
  ssh.getRange(rowN + 1, ttKindCol_(kind)).setValue(slot);
  dropTab_(TAB_STUDENTS);
  return { updated: true, msg: '' };
}
/** 반에 학생 추가. { pw, student, toId } — 학생정보의 정규가/나 열도 갱신 */
function timetableAdd(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var name = String(data.student || '').trim().replace(/\s+/g, '');
  var toId = String(data.toId || '').trim();
  if (!name || !toId) return json({ result:'error', message:'학생 이름과 반이 필요합니다.' });
  var book = ttBook_(data.book);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureTimetableSheet_(ss, book);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var toRow = -1;
    for (var i = 1; i < v.length; i++) if (String(v[i][0] || '').trim() === toId) { toRow = i; break; }
    if (toRow < 0) return json({ result:'error', message:'반을 찾을 수 없어요. 새로고침 후 다시 시도해 주세요.' });
    var toList = String(v[toRow][7] || '').trim().split(/\s+/).filter(String);
    var plain = name.replace(/\(.*\)$/, '');
    for (var k = 0; k < toList.length; k++) {
      if (toList[k].replace(/\(.*\)$/, '') === plain) return json({ result:'error', message:'이미 그 반에 있는 학생이에요.' });
    }
    toList.push(name);
    sh.getRange(toRow + 1, 8).setValue(toList.join(' '));
    var tk = (book === '내신') ? ttNKind_(v[toRow][6]) : ttKind_(v[toRow][6], v[toRow][0]);
    var slot = String(v[toRow][1] || '').trim() + ttTime_(v[toRow][2]);
    var r = ttRosterSet_(ss, plain, tk, slot, name);
    ttLog_(ss, '추가', name, '', '', toId, String(v[toRow][6] || ''), String(data.reason || ''), book);
    var twin = ttTwinRoster_(ss, book, v, -1, toRow, name);
    return json({ result:'success', added: name, rosterUpdated: r.updated, rosterMsg: r.msg,
                  twinBook: twin.book, twinMsg: twin.msg });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
/** 반에서 학생 빼기. { pw, student, fromId } — 학생정보의 해당 열은 비운다 */
function timetableRemove(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var name = String(data.student || '').trim();
  var fromId = String(data.fromId || '').trim();
  if (!name || !fromId) return json({ result:'error', message:'학생 이름과 반이 필요합니다.' });
  var book = ttBook_(data.book);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureTimetableSheet_(ss, book);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var fromRow = -1;
    for (var i = 1; i < v.length; i++) if (String(v[i][0] || '').trim() === fromId) { fromRow = i; break; }
    if (fromRow < 0) return json({ result:'error', message:'반을 찾을 수 없어요. 새로고침 후 다시 시도해 주세요.' });
    var fromList = String(v[fromRow][7] || '').trim().split(/\s+/).filter(String);
    var plain = name.replace(/\(.*\)$/, '');
    var idx = -1;
    for (var k = 0; k < fromList.length; k++) {
      if (fromList[k] === name || fromList[k].replace(/\(.*\)$/, '') === plain) { idx = k; break; }
    }
    if (idx < 0) return json({ result:'error', message:'그 반에 없는 학생이에요. 새로고침 후 다시 시도해 주세요.' });
    var removed = fromList.splice(idx, 1)[0];
    sh.getRange(fromRow + 1, 8).setValue(fromList.join(' '));
    var fk = (book === '내신') ? ttNKind_(v[fromRow][6]) : ttKind_(v[fromRow][6], v[fromRow][0]);
    var r = ttRosterSet_(ss, plain, fk, '', removed);   // 해당 열 비우기
    ttLog_(ss, '빼기', removed, fromId, String(v[fromRow][6] || ''), '', '', String(data.reason || ''), book);
    var twin = ttTwinRoster_(ss, book, v, fromRow, -1, removed);
    return json({ result:'success', removed: removed, rosterUpdated: r.updated, rosterMsg: r.msg,
                  twinBook: twin.book, twinMsg: twin.msg });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
/** 학생 이름 표기(괄호 특이사항) 수정. { pw, book, from, to }
 *  그 시간표의 모든 반 명단에서 from 토큰을 to로 교체 (가/나 두 반 모두 반영).
 *  괄호 안 특이사항만 바꾸는 용도 — 학생정보 탭은 건드리지 않음. */
function timetableRenameStudent(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var from = String(data.from || '').trim();
  var to = String(data.to || '').trim().replace(/\s+/g, '');
  if (!from || !to) return json({ result:'error', message:'수정할 이름이 필요합니다.' });
  var book = ttBook_(data.book);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureTimetableSheet_(ss, book);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var changed = 0, hitRows = [];
    for (var i = 1; i < v.length; i++) {
      var list = String(v[i][7] || '').trim().split(/\s+/).filter(String);
      var hit = false;
      for (var k = 0; k < list.length; k++) if (list[k] === from) { list[k] = to; hit = true; }
      if (hit) {
        var rg = sh.getRange(i + 1, 8);
        rg.setNumberFormat('@');
        rg.setValue(list.join(' '));
        changed++;
        hitRows.push(i);
      }
    }
    if (!changed) return json({ result:'error', message:'그 이름을 명단에서 찾지 못했어요. 새로고침 후 다시 시도해 주세요.' });
    // 중3·고3 짝 반(정규↔내신)은 같은 반이므로 표기도 함께 바꾼다.
    // 짝 쪽 표기가 이미 어긋나 있어도(옛 특이사항이 남아 있어도) 이름으로 찾아 맞춘다.
    var twin = ttTwinCtx_(ss, book), twinRows = 0, twinIds = {};
    for (var h = 0; h < hitRows.length; h++) {
      var trow = ttTwinRowOf_(twin, v, hitRows[h]);
      if (trow < 0) continue;
      var tlist = ttListAt_(twin.v, trow), ti = ttIdxOf_(tlist, from);
      if (ti < 0 || tlist[ti] === to) continue;
      tlist[ti] = to;
      ttWriteRoster_(twin.sh, twin.v, trow, tlist);
      twinRows++;
      twinIds[String(twin.v[trow][0] || '').trim()] = true;
    }
    // 최근 출석 기록(60일 꼬리)의 이름도 함께 바꿔 기록이 학생을 따라가게 한다
    // (출석부에는 표기와 무관하게 출석 기록이 보여야 함 — 2026-08-21 사용자 확정)
    var fromPlain = from.replace(/\(.*\)$/, '');
    var ash = ss.getSheetByName(TAB_ATTEND);
    var attFixed = 0;
    if (ash) {
      var atail = sheetTail_(ash, 6, Date.now() - 60 * 24 * 3600 * 1000);
      var av = atail.rows;
      for (var a = 0; a < av.length; a++) {
        if (ttBook_(av[a][1]) !== book) continue;
        var tok = String(av[a][3] || '').trim();
        if (tok === from || tok.replace(/\(.*\)$/, '') === fromPlain) {
          var acell = ash.getRange(atail.start + a, 4);
          acell.setNumberFormat('@');
          acell.setValue(to);
          attFixed++;
        }
      }
    }
    // 짝 반 쪽 출석 기록도 같은 학생이므로 함께 바꾼다 (바꾼 짝 반의 기록만)
    if (twinRows && ash) {
      var ttail = sheetTail_(ash, 6, Date.now() - 60 * 24 * 3600 * 1000);
      var tv2 = ttail.rows;
      for (var b2 = 0; b2 < tv2.length; b2++) {
        if (ttBook_(tv2[b2][1]) !== twin.book) continue;
        if (!twinIds[String(tv2[b2][2] || '').trim()]) continue;
        var tok2 = String(tv2[b2][3] || '').trim();
        if (tok2 === from || tok2.replace(/\(.*\)$/, '') === fromPlain) {
          var tcell = ash.getRange(ttail.start + b2, 4);
          tcell.setNumberFormat('@');
          tcell.setValue(to);
          attFixed++;
        }
      }
    }
    ttLog_(ss, '표기수정', from, '', '', '', '', from + ' → ' + to, book);
    return json({ result:'success', classes: changed, attendFixed: attFixed,
                  twinBook: twinRows ? twin.book : '',
                  twinMsg: twinRows ? (twin.book + ' 시간표에도 함께 반영했어요.') : '' });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
/** 반 통째 이동(빈 자리로). { pw, book, classId, day, start, end, teacher, loc }
 *  반의 요일·시간·위치·담당을 바꾸고, 정규 시간표면 소속 학생 전원의 정규가/나 열도 새 시간으로 갱신. */
function timetableMoveClass(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var book = ttBook_(data.book);
  var classId = String(data.classId || '').trim();
  var newDay = String(data.day || '').trim();
  var newStart = String(data.start || '').trim(), newEnd = String(data.end || '').trim();
  var newTeacher = String(data.teacher || '').trim(), newLoc = String(data.loc || '').trim();
  if (!classId || !newDay || !newStart || !newEnd) return json({ result:'error', message:'이동 정보가 부족합니다.' });
  if ('월화수목금토일'.indexOf(newDay) < 0) return json({ result:'error', message:'요일이 올바르지 않아요.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureTimetableSheet_(ss, book);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var row = -1;
    for (var i = 1; i < v.length; i++) if (String(v[i][0] || '').trim() === classId) { row = i; break; }
    if (row < 0) return json({ result:'error', message:'반을 찾을 수 없어요. 새로고침 후 다시 시도해 주세요.' });
    var oldLabel = String(v[row][6] || '') + ' (' + String(v[row][1] || '') + ttTime_(v[row][2]) + ')';
    // 짝 반은 옮기기 '전' 요일·시간으로 찾아 둔다 (옮기고 나면 짝 조건이 달라져 못 찾는다)
    var twin = ttTwinCtx_(ss, book), twinRow = ttTwinRowOf_(twin, v, row);
    var rg = sh.getRange(row + 1, 2, 1, 5);
    rg.setNumberFormat('@');
    rg.setValues([[newDay, newStart, newEnd, newLoc, newTeacher]]);
    // 소속 학생 전원 리포트 반영 (정규 + 가/나/단일만)
    var kind = (book === '내신') ? ttNKind_(v[row][6]) : ttKind_(v[row][6], v[row][0]);
    var updated = 0, skipped = [];
    if (kind) {
      var slot = newDay + newStart;
      var names = String(v[row][7] || '').trim().split(/\s+/).filter(String);
      for (var n = 0; n < names.length; n++) {
        var plain = names[n].replace(/\(.*\)$/, '');
        var r = ttRosterSet_(ss, plain, kind, slot, names[n]);
        if (r.updated) updated++; else skipped.push(plain);
      }
    }
    // 중3·고3 짝 반은 같은 수업이므로 시간도 함께 옮긴다.
    // 위치·담당T는 시간표마다 다르게 두는 경우가 있어(정리정독 중3 금8:00) 그대로 둔다.
    var twinMsg = '', twinBook = '';
    if (twinRow >= 0) {
      var trg = twin.sh.getRange(twinRow + 1, 2, 1, 3);
      trg.setNumberFormat('@');
      trg.setValues([[newDay, newStart, newEnd]]);
      twinBook = twin.book;
      twinMsg = twin.book + ' 시간표의 같은 반도 함께 옮겼어요.';
      // 짝이 정규 시간표면 그 반 학생들의 리포트 시간(정규가/나)도 새 시간으로
      var tkind = (twin.book === '내신') ? ttNKind_(twin.v[twinRow][6]) : ttKind_(twin.v[twinRow][6], twin.v[twinRow][0]);
      if (tkind) {
        var tnames = ttListAt_(twin.v, twinRow);
        for (var tn = 0; tn < tnames.length; tn++) {
          ttRosterSet_(ss, tnames[tn].replace(/\(.*\)$/, ''), tkind, newDay + newStart, tnames[tn]);
        }
      }
    }
    ttLog_(ss, '반이동', '(반 전체 ' + String(v[row][7] || '').split(/\s+/).filter(String).length + '명)',
           classId, oldLabel, classId, String(v[row][6] || '') + ' (' + newDay + newStart + ')', String(data.reason || ''), book);
    return json({ result:'success', rosterUpdated: updated, rosterSkipped: skipped,
                  twinBook: twinBook, twinMsg: twinMsg });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/** 1회 이동 사유 수정. { pw, row, student, reason } */
function timetableOnceEdit(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var row = parseInt(data.row, 10);
  var reason = String(data.reason || '').trim();
  if (!reason) return json({ result:'error', message:'사유를 적어주세요.' });
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TAB_TT_LOG);
    if (!sh || !row || row < 2 || row > sh.getLastRow()) return json({ result:'error', message:'기록을 찾을 수 없어요.' });
    var v = sh.getRange(row, 1, 1, 8).getValues()[0];
    if (String(v[1]).trim() !== '1회' || String(v[2]).trim() !== String(data.student || '').trim()) {
      return json({ result:'error', message:'기록이 달라졌어요. 새로고침 후 다시 시도해 주세요.' });
    }
    sh.getRange(row, 8).setValue(reason);
    return json({ result:'success', reason: reason });
  });
}
/** 반 추가. { pw, book, day, start, end, loc, teacher, cls } */
function timetableAddClass(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var book = ttBook_(data.book);
  var d = String(data.day || '').trim(), st = String(data.start || '').trim(), en = String(data.end || '').trim();
  var loc = String(data.loc || '').trim(), teacher = String(data.teacher || '').trim(), cls = String(data.cls || '').trim();
  if (!d || !st || !en || !cls) return json({ result:'error', message:'요일·시간·반이름을 입력해 주세요.' });
  if ('월화수목금토일'.indexOf(d) < 0) return json({ result:'error', message:'요일이 올바르지 않아요.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureTimetableSheet_(ss, book);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    // 페이지(수파베이스 원본)가 만들어 보낸 반ID가 있으면 그대로 쓴다 (2026-08-26 원본 전환 —
    // 시트 사본이 원본과 같은 ID를 가져야 한다). 형식이 다르거나 이미 있으면 새로 만든다.
    var id = String(data.id || '').trim(), used = {};
    for (var u = 1; u < v.length; u++) used[String(v[u][0] || '').trim()] = true;
    // 내신 반ID는 n### — r만 허용하던 옛 검증이 내신 사본 ID를 거절해 원본과 어긋났다
    // (2026-09-20 논술B 수학 이전에서 발견 — n118 사본이 r002로 적힘).
    var pre = (book === '내신') ? 'n' : 'r';
    if (!/^[rn]\d{3,4}$/.test(id) || used[id]) {
      var preRe = new RegExp('^' + pre + '(\\d+)$');
      var maxN = 0;
      for (var i = 1; i < v.length; i++) {
        var m = String(v[i][0] || '').trim().match(preRe);
        if (m) maxN = Math.max(maxN, parseInt(m[1], 10));
      }
      id = pre + ('000' + (maxN + 1)).slice(-3);
    }
    var rg = sh.getRange(sh.getLastRow() + 1, 1, 1, 8);
    rg.setNumberFormat('@');
    rg.setValues([[id, d, st, en, loc, teacher, cls, '']]);
    ttLog_(ss, '반추가', '(새 반)', '', '', id, cls + ' (' + d + st + ')', String(data.reason || ''), book);
    return json({ result:'success', id: id });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
/** 반 삭제(빈 반만). { pw, book, classId } */
function timetableDeleteClass(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var book = ttBook_(data.book);
  var classId = String(data.classId || '').trim();
  if (!classId) return json({ result:'error', message:'반 정보가 없습니다.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureTimetableSheet_(ss, book);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var row = -1;
    for (var i = 1; i < v.length; i++) if (String(v[i][0] || '').trim() === classId) { row = i; break; }
    if (row < 0) return json({ result:'error', message:'반을 찾을 수 없어요. 새로고침 후 다시 시도해 주세요.' });
    var names = String(v[row][7] || '').trim().split(/\s+/).filter(String);
    if (names.length) return json({ result:'error', message:'학생이 남아 있는 반은 삭제할 수 없어요. 먼저 학생을 이동하거나 빼주세요. (' + names.length + '명)' });
    var label = String(v[row][6] || '') + ' (' + String(v[row][1] || '') + ttTime_(v[row][2]) + ')';
    sh.deleteRow(row + 1);
    ttLog_(ss, '반삭제', '(빈 반)', classId, label, '', '', String(data.reason || ''), book);
    return json({ result:'success' });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/* ── 출석 체크 (오늘의 시간표) ── */
function ensureAttendSheet_(ss) {
  var sh = ss.getSheetByName(TAB_ATTEND);
  if (!sh) {
    sh = ss.insertSheet(TAB_ATTEND);
    sh.appendRow(['날짜', '시간표', '반ID', '학생', '상태', '메모', '기록일시', '보충일정', '보충완료', '보충메모']);
  } else {
    if (String(sh.getRange(1, 8).getValue() || '') !== '보충일정') {
      sh.getRange(1, 8, 1, 2).setValues([['보충일정', '보충완료']]);   // 기존 탭에 보충 열 보강
    }
    if (String(sh.getRange(1, 10).getValue() || '') !== '보충메모') {
      sh.getRange(1, 10).setValue('보충메모');   // 결석 건 메모(약속 변경·태도 등) 열 보강
    }
  }
  return sh;
}
/** 결석자 목록 (영상보충 관리). GET action=attendAbsentList&pw=&book= */
/** 1회 이동이 결석 보충이면 결석자 관리 자동 완료.
 *  같은 반(fromId)·같은 학생의 미완료 결석 중 적용일과 가장 가까운 것(±14일)을 완료 처리.
 *  (보충이 결석보다 앞설 수도 있어 — 8/22 결석을 8/21에 미리 보충 — 양방향으로 본다.)
 *  완료한 경우 보충 문구를, 해당 없으면 빈 문자열을 돌려준다. J열(보충메모)은 건드리지 않는다. */
function mkAutoComplete_(ss, book, student, fromId, toCls, toDay, toStart, toTeacher, applyYmd) {
  var sh = ss.getSheetByName(TAB_ATTEND);
  if (!sh) return '';
  var plain = String(student).replace(/\(.*\)$/, '');
  var v = sh.getDataRange().getValues();
  var best = -1, bestGap = 15;
  var am = Date.parse(String(applyYmd || '').trim());
  if (!am) am = Date.now();
  for (var i = 1; i < v.length; i++) {
    if (String(v[i][4] || '').trim() !== '결석') continue;
    if (ttBook_(v[i][1]) !== book) continue;
    if (String(v[i][2] || '').trim() !== fromId) continue;
    if (String(v[i][3] || '').trim().replace(/\(.*\)$/, '') !== plain) continue;
    if (String(v[i][8] || '').trim() === '1') continue;   // 이미 완료된 결석
    var d = v[i][0];
    var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
    var gap = Math.abs((Date.parse(ds) - am) / 86400000);
    if (gap < bestGap) { bestGap = gap; best = i; }
  }
  if (best < 0) return '';
  var plan = '반 이동 보충: ' + toCls + ' ' + toDay + toStart + ' (' + toTeacher + 'T)' +
             (String(applyYmd || '').trim() ? ' · ' + String(applyYmd).slice(5).replace('-', '/') + ' 보충' : '');
  var rg = sh.getRange(best + 1, 8, 1, 2);
  rg.setNumberFormat('@');
  rg.setValues([[plan, '1']]);
  return plan;
}
function getAttendAbsentList(book) {
  book = ttBook_(book);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_ATTEND);
  var out = [];
  if (sh) {
    var v = sh.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      if (String(v[i][4] || '').trim() !== '결석') continue;
      if (ttBook_(v[i][1]) !== book) continue;
      var d = v[i][0];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      out.push({ date: ds, classId: String(v[i][2] || '').trim(), student: String(v[i][3] || '').trim(),
                 memo: String(v[i][5] || '').trim(),
                 plan: String(v[i].length > 7 ? v[i][7] || '' : '').trim(),
                 done: String(v[i].length > 8 ? v[i][8] || '' : '').trim() === '1',
                 mkMemo: String(v[i].length > 9 ? v[i][9] || '' : '').trim() });
    }
  }
  return json({ result:'success', list: out });
}
/** 결석 보충 일정·완료 기록. { pw, book, date, classId, student, plan, done('1'|'') } */
function attendMakeupSet(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var book = ttBook_(data.book);
  var dateStr = String(data.date || '').trim();
  var classId = String(data.classId || '').trim();
  var student = String(data.student || '').trim();
  if (!dateStr || !classId || !student) return json({ result:'error', message:'대상 정보가 부족합니다.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureAttendSheet_(ss);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var tail = sheetTail_(sh, 6, daysAgoMs_(dateStr, 14));   // 결석 행은 그 날짜에 만들어져 끝쪽에 있다
    var v = tail.rows;
    for (var i = 0; i < v.length; i++) {
      var d = v[i][0];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      if (ds === dateStr && ttBook_(v[i][1]) === book &&
          String(v[i][2] || '').trim() === classId && String(v[i][3] || '').trim() === student) {
        var rg = sh.getRange(tail.start + i, 8, 1, 3);
        rg.setNumberFormat('@');
        rg.setValues([[String(data.plan || '').trim(), String(data.done || '') === '1' ? '1' : '',
                       String(data.mkMemo == null ? '' : data.mkMemo).trim()]]);
        return json({ result:'success' });
      }
    }
    return json({ result:'error', message:'해당 결석 기록을 찾을 수 없어요. 새로고침 후 다시 시도해 주세요.' });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
/** 특정 날짜의 출석 기록. GET action=attendList&pw=&date=yyyy-MM-dd&book= */
function attendListData_(dateStr, book) {
  book = ttBook_(book);
  dateStr = String(dateStr || '').trim();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_ATTEND);
  var out = [];
  if (sh && dateStr) {
    var v = sheetTail_(sh, 6, daysAgoMs_(dateStr, 14)).rows;   // G기록일시 기준 최근분만
    for (var i = 0; i < v.length; i++) {
      var d = v[i][0];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      if (ds !== dateStr || ttBook_(v[i][1]) !== book) continue;
      out.push({ classId: String(v[i][2] || '').trim(), student: String(v[i][3] || '').trim(),
                 status: String(v[i][4] || '').trim(), memo: String(v[i][5] || '').trim() });
    }
  }
  return out;
}
function getAttendList(dateStr, book) {
  dateStr = String(dateStr || '').trim();
  if (!dateStr) return json({ result:'error', message:'날짜가 필요합니다.' });
  return json({ result:'success', date: dateStr, attend: attendListData_(dateStr, book) });
}
/** 학생 한 명의 출석 이력 — 기간 내 출석 기록(H~J 보충 처리 포함)과 1회 이동을 정규+내신 함께.
 *  GET action=attendStudent&pw=&name=&from=yyyy-MM-dd&to=yyyy-MM-dd
 *  이름은 괄호(특이사항) 제거 후 정확 일치. 시트 꼬리만 읽고 서버에서 걸러 응답이 작다 —
 *  학생 출석 이력 조회가 왕복 1번에 끝난다 (2026-08-22 지연 최소화). */
function getAttendStudent(name, fromStr, toStr) {
  var nm = String(name || '').replace(/\(.*\)$/, '').trim();
  fromStr = String(fromStr || '').trim(); toStr = String(toStr || '').trim();
  if (!nm || !fromStr || !toStr) return json({ result:'error', message:'이름과 기간이 필요합니다.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var attend = [];
  var ash = ss.getSheetByName(TAB_ATTEND);
  if (ash) {
    var av = sheetTail_(ash, 6, daysAgoMs_(fromStr, 14)).rows;   // G기록일시 기준 최근분만
    for (var i = 0; i < av.length; i++) {
      if (String(av[i][3] || '').replace(/\(.*\)$/, '').trim() !== nm) continue;
      var d = av[i][0];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      if (ds < fromStr || ds > toStr) continue;
      attend.push({ date: ds, book: ttBook_(av[i][1]), classId: String(av[i][2] || '').trim(),
                    status: String(av[i][4] || '').trim(), memo: String(av[i][5] || '').trim(),
                    plan: String(av[i].length > 7 ? av[i][7] || '' : '').trim(),
                    done: String(av[i].length > 8 ? av[i][8] || '' : '').trim() === '1',
                    mkMemo: String(av[i].length > 9 ? av[i][9] || '' : '').trim() });
    }
  }
  var once = [];
  var lsh = ss.getSheetByName(TAB_TT_LOG);
  if (lsh) {
    var lv = sheetTail_(lsh, 0, daysAgoMs_(fromStr, 60)).rows;   // 예약 이동 여유 60일
    for (var j = 0; j < lv.length; j++) {
      if (String(lv[j][1] || '').trim() !== '1회') continue;
      if (String(lv[j][2] || '').replace(/\(.*\)$/, '').trim() !== nm) continue;
      var lds = ttApplyYmd_(lv[j]);   // 적용일(J열) 우선
      if (lds < fromStr || lds > toStr) continue;
      once.push({ date: lds, book: ttBook_(lv[j][8]), fromId: String(lv[j][3] || '').trim(),
                  toId: String(lv[j][5] || '').trim(), reason: String(lv[j][7] || '').trim() });
    }
  }
  return json({ result:'success', name: nm, from: fromStr, to: toStr, attend: attend, once: once });
}
/** 출석 비성실 경고 대상자 — 기간 내 전 학생의 지각·결석·1회 이동을 학생별로 집계 (2026-08-22 사용자 요청).
 *  GET action=attendWarnList&pw=&from=yyyy-MM-dd&to=yyyy-MM-dd
 *  정규+내신 함께, 이름은 괄호(특이사항) 제거 기준 합산. 지각/결석/이동 내역(items)과 참고용 출석 횟수 포함.
 *  attendStudent와 같은 꼬리 읽기 + 서버 집계라 왕복 1번·작은 응답. */
function getAttendWarnList(fromStr, toStr) {
  fromStr = String(fromStr || '').trim(); toStr = String(toStr || '').trim();
  if (!fromStr || !toStr) return json({ result:'error', message:'기간이 필요합니다.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var agg = {};
  function of_(nm) { return agg[nm] || (agg[nm] = { name: nm, att: 0, late: 0, abs: 0, absDone: 0, move: 0, items: [] }); }
  var ash = ss.getSheetByName(TAB_ATTEND);
  if (ash) {
    var av = sheetTail_(ash, 6, daysAgoMs_(fromStr, 14)).rows;   // G기록일시 기준 최근분만
    for (var i = 0; i < av.length; i++) {
      var d = av[i][0];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      if (ds < fromStr || ds > toStr) continue;
      var nm = String(av[i][3] || '').replace(/\(.*\)$/, '').trim();
      if (!nm) continue;
      var st = String(av[i][4] || '').trim();
      var s = of_(nm);
      if (st === '출석') { s.att++; continue; }
      if (st !== '지각' && st !== '결석') continue;
      var it = { date: ds, kind: st, book: ttBook_(av[i][1]), classId: String(av[i][2] || '').trim(),
                 memo: String(av[i][5] || '').trim() };
      if (st === '지각') s.late++;
      else {
        s.abs++;
        it.plan = String(av[i].length > 7 ? av[i][7] || '' : '').trim();
        it.done = String(av[i].length > 8 ? av[i][8] || '' : '').trim() === '1';
        it.mkMemo = String(av[i].length > 9 ? av[i][9] || '' : '').trim();
        if (it.done) s.absDone++;
      }
      s.items.push(it);
    }
  }
  var lsh = ss.getSheetByName(TAB_TT_LOG);
  if (lsh) {
    var lv = sheetTail_(lsh, 0, daysAgoMs_(fromStr, 60)).rows;   // 예약 이동 여유 60일
    for (var j = 0; j < lv.length; j++) {
      if (String(lv[j][1] || '').trim() !== '1회') continue;
      var lds = ttApplyYmd_(lv[j]);   // 적용일(J열) 우선
      if (lds < fromStr || lds > toStr) continue;
      var mn = String(lv[j][2] || '').replace(/\(.*\)$/, '').trim();
      if (!mn) continue;
      var m = of_(mn);
      m.move++;
      m.items.push({ date: lds, kind: '이동', book: ttBook_(lv[j][8]), fromId: String(lv[j][3] || '').trim(),
                     toId: String(lv[j][5] || '').trim(), reason: String(lv[j][7] || '').trim() });
    }
  }
  var list = [];
  for (var k in agg) if (agg[k].late + agg[k].abs + agg[k].move > 0) list.push(agg[k]);
  return json({ result:'success', from: fromStr, to: toStr, list: list });
}
/** 주차 조회 — 기간 내 출석 기록 + 1회 이동. GET action=timetableWeek&pw=&book=&from=yyyy-MM-dd&to=yyyy-MM-dd */
function ttWeekData_(fromStr, toStr, book) {
  book = ttBook_(book);
  fromStr = String(fromStr || '').trim(); toStr = String(toStr || '').trim();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var attend = [];
  var ash = ss.getSheetByName(TAB_ATTEND);
  if (ash) {
    var av = sheetTail_(ash, 6, daysAgoMs_(fromStr, 14)).rows;   // G기록일시 기준 최근분만
    for (var i = 0; i < av.length; i++) {
      var d = av[i][0];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      if (ds < fromStr || ds > toStr || ttBook_(av[i][1]) !== book) continue;
      attend.push({ date: ds, classId: String(av[i][2] || '').trim(), student: String(av[i][3] || '').trim(),
                    status: String(av[i][4] || '').trim(), memo: String(av[i][5] || '').trim() });
    }
  }
  var once = [];
  var lsh = ss.getSheetByName(TAB_TT_LOG);
  if (lsh) {
    var tail = sheetTail_(lsh, 0, daysAgoMs_(fromStr, 60));   // 예약 이동 여유 60일
    var lv = tail.rows;
    for (var j = 0; j < lv.length; j++) {
      if (String(lv[j][1] || '').trim() !== '1회') continue;
      if (ttBook_(lv[j][8]) !== book) continue;
      var lds = ttApplyYmd_(lv[j]);   // 적용일(J열) 우선 — 미래 주차 예약 이동 지원
      if (lds < fromStr || lds > toStr) continue;
      once.push({ row: tail.start + j, date: lds, student: String(lv[j][2] || '').trim(),
                  fromId: String(lv[j][3] || '').trim(), toId: String(lv[j][5] || '').trim(),
                  reason: String(lv[j][7] || '').trim() });
    }
  }
  return { attend: attend, onceMoves: once };
}
function getTimetableWeek(fromStr, toStr, book) {
  fromStr = String(fromStr || '').trim(); toStr = String(toStr || '').trim();
  if (!fromStr || !toStr) return json({ result:'error', message:'기간이 필요합니다.' });
  var d = ttWeekData_(fromStr, toStr, book);
  return json({ result:'success', from: fromStr, to: toStr, attend: d.attend, onceMoves: d.onceMoves });
}
/* ── 내신 대비 기록 (naeshin.html) — 시험기간·내신반 단위 기록 ──
 *  '내신기록' 탭: A:기간(26-2-중간) B:반ID C:구분(범위/주차/학생) D:주차 E:학생 F:내용1 G:내용2 H:기록일시
 *   · 범위: 반의 시험범위 (F) — 지필고사 리포트 제작 때 자동으로 가져다 씀
 *   · 주차: 주차별 진도(F)·과제(G)
 *   · 학생: 주차별 학생 메모 — 과제 수행/질문 사항 (F)
 *  키(기간+반+구분+주차+학생)가 같으면 덮어쓰기. 빈 내용 저장 = 그 기록 삭제. */
var TAB_NAESHIN = '내신기록';
function naeshinSheet_(ss) {
  var sh = ss.getSheetByName(TAB_NAESHIN);
  if (!sh) {
    sh = ss.insertSheet(TAB_NAESHIN);
    sh.appendRow(['기간', '반ID', '구분', '주차', '학생', '내용1', '내용2', '기록일시']);
  }
  return sh;
}
function getNaeshin(period, classId, scopeKey) {
  period = String(period || '').trim(); classId = String(classId || '').trim();
  scopeKey = String(scopeKey || '').trim();
  if (!period || !classId) return json({ result:'error', message:'기간과 반이 필요합니다.' });
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TAB_NAESHIN);
  // 시험범위는 학교·학년 공유 키(scopeKey)로 저장 — 같은 학교·학년의 병렬 반이 한 번만 입력하면 되게.
  // 공유 키 행이 없으면 반 단위(옛 기록)로 대체.
  var scope = '', scopeShared = null, scopeLegacy = null, weeks = {}, notes = {}, cleared = {}, hwdone = {};
  if (sh) {
    var v = sh.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      if (String(v[i][0] || '').trim() !== period) continue;
      var b = String(v[i][1] || '').trim();
      var kind = String(v[i][2] || '').trim();
      var wk = String(v[i][3] || '').trim();
      if (kind === '범위') {
        var sv = { f: String(v[i][5] || ''), g: String(v[i][6] || '') };
        if (scopeKey && b === scopeKey) scopeShared = sv;
        else if (b === classId) scopeLegacy = sv;
        continue;
      }
      if (b !== classId) continue;
      if (kind === '주차') weeks[wk] = { prog: String(v[i][5] || ''), hw: String(v[i][6] || '') };
      else if (kind === '학생') {
        var snm = String(v[i][4] || '').trim();
        (notes[wk] = notes[wk] || {})[snm] = String(v[i][5] || '');
        // G열: 그 학생이 클리어한 과제 항목 목록(JSON 배열)
        var hj = String(v[i][6] || '').trim();
        if (hj) { try { (hwdone[wk] = hwdone[wk] || {})[snm] = JSON.parse(hj) || []; } catch (e) {} }
      }
      else if (kind === '클리어') { try { cleared = JSON.parse(String(v[i][5] || '{}')) || {}; } catch (e) {} }
    }
  }
  scope = scopeShared || scopeLegacy || '';
  // 시험범위 — 세분화(F열 JSON: book/inRange/extra/outRange) 또는 옛 단일 문자열 둘 다 지원.
  // scope는 읽기 좋은 문자열(G열 우선), scopeParts는 세분화 값.
  var scopeText = '', scopeParts = null;
  if (scope) {
    if (/^\s*\{/.test(scope.f)) {
      try { scopeParts = JSON.parse(scope.f); } catch (e) {}
    }
    scopeText = scope.g || (scopeParts ? '' : scope.f);
    if (!scopeText && scopeParts) {
      scopeText = [['교과서', scopeParts.book], ['교과서 내 범위', scopeParts.inRange],
                   ['추가 자료', scopeParts.extra], ['교과서 외 범위', scopeParts.outRange]]
        .filter(function (x) { return x[1]; }).map(function (x) { return x[0] + ': ' + x[1]; }).join('\n');
    }
  }
  return json({ result:'success', period: period, classId: classId, scope: scopeText, scopeParts: scopeParts,
                weeks: weeks, notes: notes, cleared: cleared, hwdone: hwdone });
}
/** 저장(덮어쓰기). { pw, period, classId, kind(범위/주차/학생), week, student, text1, text2, scopeKey }
 *  kind '범위'는 scopeKey(학교·학년 공유 키)가 오면 그 키로 저장해 병렬 반과 공유한다. */
function naeshinSet(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var period = String(data.period || '').trim(), classId = String(data.classId || '').trim();
  var kind = String(data.kind || '').trim();
  if (kind === '범위' && String(data.scopeKey || '').trim()) classId = String(data.scopeKey).trim();
  var week = String(data.week || '').trim(), student = String(data.student || '').trim();
  var t1 = String(data.text1 == null ? '' : data.text1).trim();
  var t2 = String(data.text2 == null ? '' : data.text2).trim();
  if (!period || !classId) return json({ result:'error', message:'기간과 반이 필요합니다.' });
  if (['범위','주차','학생','클리어'].indexOf(kind) < 0) return json({ result:'error', message:'구분이 올바르지 않습니다.' });
  var needWeek = (kind === '주차' || kind === '학생');
  if (needWeek && !week) return json({ result:'error', message:'주차가 필요합니다.' });
  if (kind === '학생' && !student) return json({ result:'error', message:'학생 이름이 필요합니다.' });
  return withLock_(function () {
    var sh = naeshinSheet_(SpreadsheetApp.getActiveSpreadsheet());
    var v = sh.getDataRange().getValues();
    var at = -1;
    for (var i = 1; i < v.length; i++) {
      if (String(v[i][0] || '').trim() === period && String(v[i][1] || '').trim() === classId &&
          String(v[i][2] || '').trim() === kind &&
          String(v[i][3] || '').trim() === (needWeek ? week : '') &&
          String(v[i][4] || '').trim() === (kind === '학생' ? student : '')) { at = i + 1; break; }
    }
    if (!t1 && !t2) {           // 빈 값 저장 = 기록 삭제
      if (at > 0) sh.deleteRow(at);
      return json({ result:'success', cleared: true });
    }
    var row = [period, classId, kind, needWeek ? week : '', kind === '학생' ? student : '', t1, t2, new Date()];
    var rg = sh.getRange(at > 0 ? at : sh.getLastRow() + 1, 1, 1, 8);
    rg.setNumberFormats([['@','@','@','@','@','@','@','yyyy-mm-dd hh:mm']]);
    rg.setValues([row]);
    return json({ result:'success' });
  });
}

/* ── 오늘의 이슈 메모 (timetable.html) — 날짜별 1건, 주차별 보기에서 모아 봄 ── */
function ttMemoSheet_(ss) {
  var sh = ss.getSheetByName(TAB_TT_MEMO);
  if (!sh) {
    sh = ss.insertSheet(TAB_TT_MEMO);
    sh.appendRow(['날짜', '메모', '기록일시']);
  }
  return sh;
}
/** 기간 내 메모 조회. GET action=ttMemoList&pw=&from=yyyy-MM-dd&to=yyyy-MM-dd (to 생략 시 from 하루) */
function ttMemoData_(fromStr, toStr) {
  fromStr = String(fromStr || '').trim();
  toStr = String(toStr || '').trim() || fromStr;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_TT_MEMO);
  var out = [];
  if (sh) {
    var v = sh.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      var d = v[i][0];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      if (ds < fromStr || ds > toStr) continue;
      var m = String(v[i][1] || '').trim();
      if (m) out.push({ date: ds, memo: m });
    }
  }
  return out;
}
function getTtMemoList(fromStr, toStr) {
  fromStr = String(fromStr || '').trim();
  toStr = String(toStr || '').trim() || fromStr;
  if (!fromStr) return json({ result:'error', message:'기간이 필요합니다.' });
  return json({ result:'success', from: fromStr, to: toStr, memos: ttMemoData_(fromStr, toStr) });
}
/* ── 슈국 캘린더: 주별 기간(정규/내신) ── */
function ttPeriodSheet_(ss) {
  var sh = ss.getSheetByName(TAB_TT_PERIOD);
  if (!sh) {
    sh = ss.insertSheet(TAB_TT_PERIOD);
    sh.appendRow(['주차수요일', '구분', '기록일시', '학년예외']);
  }
  if (String(sh.getRange(1, 4).getValue() || '').trim() !== '학년예외') sh.getRange(1, 4).setValue('학년예외');   // 옛 시트에 D열 머리글 보충
  return sh;
}
/* 학년별 예외 {학년: '정규'|'내신'} — 모양을 검사해 돌려준다(아니면 null) */
function ttPeriodOv_(v) {
  if (!v || typeof v !== 'object') return null;
  var out = {};
  for (var k in v) {
    if (!/^[중고][1-3]$/.test(k)) return null;
    var b = String(v[k] || '').trim();
    if (!b) continue;
    if (b !== '정규' && b !== '내신') return null;
    out[k] = b;
  }
  return out;
}
/** 저장된 주별 기간 전체. GET action=ttPeriodList&pw= */
function ttPeriodData_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_TT_PERIOD);
  var out = [];
  if (sh) {
    var v = sh.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      var d = v[i][0];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      var b = String(v[i][1] || '').trim();
      var ov = {};
      try { ov = ttPeriodOv_(JSON.parse(String(v[i][3] || '') || '{}')) || {}; } catch (e) { ov = {}; }
      if (ds && (b === '정규' || b === '내신')) out.push({ week: ds, book: b, ov: ov });
    }
  }
  return out;
}
function getTtPeriodList() {
  return json({ result:'success', periods: ttPeriodData_() });
}
/* ── 시간표 수정 요청함 (timetable.html) — 조교가 남긴 수정 요청을 클로드 코드 세션이 읽어 처리 ── */
function editReqSheet_(ss) {
  var sh = ss.getSheetByName(TAB_EDIT_REQ);
  if (!sh) {
    sh = ss.insertSheet(TAB_EDIT_REQ);
    sh.appendRow(['기록일시', '작성자', '화면', '내용', '상태', '처리메모', '처리일시']);
    sh.getRange(1, 1, 1, 7).setFontWeight('bold').setBackground('#DDE5E1');
  }
  return sh;
}
/** 요청 전체 조회(최신순). GET action=editReqList&pw= */
function getEditReqList() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_EDIT_REQ);
  var out = [];
  if (sh) {
    var v = sh.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      var text = String(v[i][3] || '').trim();
      if (!text) continue;
      var ts = v[i][0], dts = v[i][6];
      out.push({
        row: i + 1,
        ts: (ts && ts.getTime) ? Utilities.formatDate(ts, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : String(ts || '').trim(),
        writer: String(v[i][1] || '').trim(),
        screen: String(v[i][2] || '').trim(),
        text: text,
        status: String(v[i][4] || '').trim() || '접수됨',
        note: String(v[i][5] || '').trim(),
        doneTs: (dts && dts.getTime) ? Utilities.formatDate(dts, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : String(dts || '').trim()
      });
    }
  }
  out.reverse();   // 최신이 위로
  return json({ result:'success', reqs: out });
}
/** 요청 등록. { pw, writer, screen, text } */
function editReqAdd(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var text = String(data.text || '').trim();
  if (!text) return json({ result:'error', message:'내용을 적어 주세요.' });
  return editReqAppend_(String(data.writer || '').trim(), String(data.screen || '').trim(), text);
}
/** '수정요청' 탭에 한 줄 추가 + 즉시 알림 — editReqAdd(교사)·grammaReport(학생) 공용 */
function editReqAppend_(writer, screen, text) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = editReqSheet_(ss);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var row = sh.getLastRow() + 1;
    var rg = sh.getRange(row, 1, 1, 7);
    rg.setNumberFormats([['yyyy-mm-dd hh:mm', '@', '@', '@', '@', '@', '@']]);
    rg.setValues([[new Date(), writer, screen, text, '접수됨', '', '']]);
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
  // 등록 직후 클로드 자동 호출 — 실패해도 등록은 이미 끝난 뒤라 무해 (2026-08-28)
  try { editReqNotify_(writer, screen, text); } catch (e) {}
  return json({ result:'success' });
}
/** 문법 테스트 오류 제보(2026-09-18 사용자 "수정 요청함처럼 문법 테스트 오류 제보 메뉴" + "클로슈가 읽고 알려 주면 수정 여부는 함께 결정").
 *  학생 플레이 화면(shueguk-gramma play.html·test.html)에서 오므로 비밀번호 없음 — 대신 길이 제한·내용 필수.
 *  { name, school, grade, cat, level, round, qno, start, kind, text, mine, answer, preview }
 *  → '수정요청' 탭에 화면 '문법 테스트'로 한 줄(작성자 '이름 (학교 학년)' 또는 '선생님(미리보기)'). 처리 정책은 CLAUDE.md '시간표 수정 요청함' 절. */
var GRAMMA_REPORT_SCREEN = '문법 테스트';
function grammaReport(data) {
  var cut = function(v, n) { return String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, n); };
  var text = String(data.text || '').trim().slice(0, 500);
  if (!text) return json({ result:'error', message:'어떤 점이 이상한지 적어 주세요.' });
  var writer = data.preview ? '선생님(미리보기)' : (cut(data.name, 20) || '(이름 없음)');
  if (!data.preview && (cut(data.school, 20) || cut(data.grade, 10))) writer += ' (' + [cut(data.school, 20), cut(data.grade, 10)].filter(function(x) { return x; }).join(' ') + ')';
  var where = [cut(data.cat, 20) + (cut(data.level, 10) ? ' ' + cut(data.level, 10) : ''), '스테이지 ' + cut(data.round, 6), cut(data.qno, 6) + '번' + (cut(data.start, 60) ? ' ' + cut(data.start, 60) : '')].join(' · ');
  var body = '[' + where + ']\n종류: ' + (cut(data.kind, 30) || '기타') + '\n내용: ' + text;
  if (cut(data.mine, 120) || cut(data.answer, 120)) body += '\n내 답: ' + (cut(data.mine, 120) || '-') + ' / 정답: ' + (cut(data.answer, 120) || '-');
  return editReqAppend_(writer, GRAMMA_REPORT_SCREEN, body);
}
/** H WORK 문항 오류 신고(2026-11-11 원장님 "문항 오류 신고도 수정 요청함으로 가게").
 *  학생 오답하기 화면(shueguk-h-work hwork.html)에서 오므로 비밀번호 없음 — 대신 길이 제한·내용 필수.
 *  원본 기록은 수파베이스 hwork_submissions.review[q].error(hwork_flag) — 여기는 수정 요청함 알림용 사본.
 *  { name, school, grade, teacher, code, qno, mine, text } → '수정요청' 탭에 화면 'H WORK 오류 신고'로 한 줄. */
var HWORK_REPORT_SCREEN = 'H WORK 오류 신고';
function hworkReport(data) {
  var cut = function(v, n) { return String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, n); };
  var text = String(data.text || '').trim().slice(0, 300);
  if (!text) return json({ result:'error', message:'어떤 점이 이상한지 적어 주세요.' });
  var code = cut(data.code, 160), qno = cut(data.qno, 6);
  if (!code || !qno) return json({ result:'error', message:'과제와 문항 번호가 필요합니다.' });
  var writer = cut(data.name, 20) || '(이름 없음)';
  if (cut(data.school, 20) || cut(data.grade, 10)) writer += ' (' + [cut(data.school, 20), cut(data.grade, 10)].filter(function(x) { return x; }).join(' ') + ')';
  var body = '[' + code + ' · ' + qno + '번 · 담당 ' + (cut(data.teacher, 20) || '-') + ']\n내용: ' + text;
  if (cut(data.mine, 120)) body += '\n학생이 고른 답: ' + cut(data.mine, 120);
  return editReqAppend_(writer, HWORK_REPORT_SCREEN, body);
}
/** 요청 접수 즉시 클로드 호출 — 알림 채널 PR(#329, 항상 열어 두는 PR)에 댓글을 달면
 *  그 PR을 구독 중인 클로드 세션이 댓글 이벤트로 깨어나 요청함을 바로 처리한다
 *  (매시 순찰의 최대 1시간 대기 해소, 순찰은 안전망으로 유지).
 *  스크립트 속성 GH_TOKEN(이 저장소 이슈·PR 쓰기 권한 토큰)이 없으면 조용히 건너뛴다.
 *  토큰·PR 번호 저장은 editReqTokenSet 액션으로(값은 절대 응답에 담지 않음).
 *  주의: UrlFetchApp — 소유자가 편집기에서 권한승인()을 실행해 외부 요청 권한을
 *  승인해야 실제로 동작(어휘 스크립트의 2026-08-25 절차와 동일, 승인 전에는 조용히 실패). */
var GH_NOTIFY_PR_DEFAULT = '329';
function editReqNotify_(writer, screen, text) {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('GH_TOKEN');
  if (!token) return;
  var pr = props.getProperty('GH_NOTIFY_PR') || GH_NOTIFY_PR_DEFAULT;
  UrlFetchApp.fetch('https://api.github.com/repos/coke4497-sys/shueguk-report/issues/' + pr + '/comments', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json' },
    muteHttpExceptions: true,
    payload: JSON.stringify({
      body: (screen === GRAMMA_REPORT_SCREEN ? '[문법 오류 제보 접수] 문법 테스트 화면에서 오류 제보가 들어왔습니다(CLAUDE.md 「시간표 수정 요청함」 절의 \'문법 테스트 오류 제보\' 정책 — 데이터를 고치지 말고 확인 결과만 보류로 남긴다).\n\n' :
             screen === HWORK_REPORT_SCREEN ? '[H WORK 오류 신고 접수] 학생 오답하기 화면에서 문항 오류 신고가 들어왔습니다(CLAUDE.md 「시간표 수정 요청함」 절의 \'H WORK 오류 신고\' 정책 — 정답 데이터를 고치지 말고 확인 결과만 보류로 남긴다).\n\n' : '[수정 요청 접수] 티쳐스 \'수정 요청함\'에 새 요청이 등록됐습니다.\n\n') +
            '- 작성자: ' + (writer || '(미기재)') + ' / 화면: ' + (screen || '-') + '\n' +
            '- 내용: ' + text + '\n\n' +
            "구독 세션 처리 안내: CLAUDE.md 「시간표 수정 요청함」 절의 '자동 순찰(Routine)' 정책 그대로 — " +
            "editReqList로 '접수됨' 목록을 다시 조회해(이미 처리돼 없으면 아무것도 안 해도 됨) 각 건을 처리/보류하고 " +
            'editReqSet으로 결과를 남긴다. 판단 필요·데이터 삭제 건은 보류. 이 댓글에는 답글을 달지 않는다.'
    })
  });
}
/** 알림용 토큰·PR 번호 저장(쓰기 전용 — 값은 어떤 경로로도 되돌려주지 않는다).
 *  { pw, token?, prNum? } — 토큰 값을 지우려면 token:'' */
function editReqTokenSet(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var props = PropertiesService.getScriptProperties();
  var saved = [];
  if (data.token != null) {
    var t = String(data.token).trim();
    if (t) props.setProperty('GH_TOKEN', t); else props.deleteProperty('GH_TOKEN');
    saved.push('token');
  }
  if (data.prNum != null) { props.setProperty('GH_NOTIFY_PR', String(data.prNum).trim()); saved.push('prNum'); }
  return json({ result:'success', saved: saved });
}
/** 편집기에서 한 번 실행 — 외부 요청(UrlFetchApp) 권한 승인용. 승인 창이 뜨면 허용. */
function 권한승인() {
  var r = UrlFetchApp.fetch('https://api.github.com', { muteHttpExceptions: true });
  Logger.log('연결 확인: ' + r.getResponseCode() + ' (200이면 성공)');
}
/* ══════════════════════════════════════════════════════════════════════
 *  카카오 알림톡 (2026-09-11 사용자 결정 "솔라피로 할게요. 결석 알림부터")
 *  발송은 이 백엔드 한 곳에서만 — 화면(timetable.html)은 확인 창을 띄우고 alimSend를 부른다.
 *  솔라피(solapi.com) API v4, 인증은 HMAC-SHA256. 키·비밀·발신번호·채널 pfId·템플릿 ID는
 *  스크립트 속성에만 두고(alimConfigSet, 쓰기 전용), 어떤 응답에도 값을 담지 않는다.
 *  템플릿 문구는 아래 ALIM_TPL_ 한 곳 — 솔라피에 심사 등록한 문구와 글자 하나까지 같아야
 *  한다(다르면 솔라피가 발송을 거절). 문구를 고치면 솔라피 템플릿도 새로 심사받을 것.
 *  주의: UrlFetchApp — 외부 요청 권한은 2026-08-28 승인됨(editReqNotify_ 참고).
 * ══════════════════════════════════════════════════════════════════════ */
var ALIM_PROP_ = { key:'SOLAPI_KEY', secret:'SOLAPI_SECRET', from:'SOLAPI_FROM', pfId:'KAKAO_PFID' };
/* 공지 종류 템플릿 한 벌 — 이름(제목 줄·둘째 줄)과 속성 이름만 다르다. 템플릿 버튼(2026-09-16 사용자 "학생 페이지
 * 열기 버튼을 템플릿에 추가"): 솔라피 템플릿 등록 때 이 버튼을 같이 넣는다 — 종류 웹링크(WL), 모바일·PC 링크 모두
 * 아래 주소(도메인은 고정, 변수는 #{접근코드} 자리만). 알림톡(ATA)은 버튼이 템플릿에 붙어 있어 보낼 때 따로 싣지
 * 않고 variables로 #{접근코드}만 채운다. 접근코드 = 학생 페이지 링크(s.html?key=)의 키. */
var ALIM_STU_LINK_ = 'https://coke4497-sys.github.io/shueguk-report/s.html?key=#{접근코드}';
// 주소 줄은 문구에서 뺐다(2026-09-29 사용자 "링크 말고 버튼으로 등록") — 학생 페이지는 [학생 페이지 열기] 버튼으로만 연다.
// 버튼 주소에 #{접근코드}가 쓰이므로 변수는 그대로 둔다.
function alimTail_(line) { return line; }
// body(선택) = ▶ 제목 줄과 마지막 줄 사이에 넣는 고정 안내 문단, extra(선택) = 그 문단이 쓰는 변수(화면이 입력 칸을 만든다).
function alimNoticeTpl_(name, prop, tail, btnName, body, extra) {
  return {
    label: name, prop: prop, notice: true,
    vars: ['학생명', '제목'].concat(extra || [], ['접근코드']),
    text: '[이수경국어학원] ' + name + '\n' +
          '#{학생명} 학생에게 ' + name + '가 도착했어요.\n' +
          '\n' +
          '▶ #{제목}' +
          (body ? '\n\n' + body : '') +
          // 마지막 줄만 종류별로 다르게 둘 수 있다(사용자 지정 문구). tail 이 null 이면 마지막 줄 없이 ▶ 제목 줄로 끝난다
          // (2026-10-29 원장님 '수업 일정 안내(학생페이지 안내 없음)' — 뒤 줄이 없으니 ▶ 줄 뒤 빈 줄도 없다).
          (tail === null ? '' : '\n\n' + (tail || '학생 페이지에서 내용을 확인해 주세요.')),
    buttons: [{ name: btnName || '학생 페이지 링크', type: 'WL', linkMo: ALIM_STU_LINK_, linkPc: ALIM_STU_LINK_ }]
  };
}
function alimAvailText_(who) {
  return '[이수경국어학원] ' + who + ' 스케쥴 조사 안내\n' +
         '#{학생명} 학생, 학부모님 안녕하세요.\n' +
         '효율적인 학습 시간표 구성을 위해 학생이 수업에 참여하기 어려운 시간을 조사합니다.\n' +
         '\n' +
         '▶ #{제목}\n' +
         '▶ 마감: #{마감일}\n' +
         '슈퍼스타 페이지의 시간표 조사 메뉴에서 수업에 참여할 수 없는 시간을 모두 골라 제출해 주세요. 학생과 학부모님이 같은 응답을 함께 수정할 수 있습니다.';
}
var ALIM_TPL_ = {
  absent: {
    label: '결석 안내',
    prop: 'ALIM_TPL_ABSENT',              // 스크립트 속성: 솔라피 템플릿 ID(KA01TP…)
    vars: ['학생명', '수업일', '반이름'],
    text: '[이수경국어학원] 결석 안내\n' +
          '#{학생명} 학생이 #{수업일} #{반이름} 수업에 결석했습니다.'
  },
  /* 결석 예고(2026-10-16 원장님 "내일 결석 친구가 오늘 결석 통보를 해서 기록하면 바로 보낼 수 있도록").
   * 슈국 스케쥴에서 앞날(오늘 뒤) 수업에 결석을 기록하면 결석 안내 대신 이 창이 뜬다 — 자동 발송 없음.
   * 문구는 2026-09-16 '결석 예정 확인'(원장님 지정, 그때는 쓰지 않기로 해 뺐다)을 이름만 '결석 예고'로 바꿔 되살렸다. */
  preabsent: {
    label: '결석 예고 안내',
    prop: 'ALIM_TPL_PREABSENT',
    // 알린분 = 결석 연락을 누구에게 받았는지(창의 라디오 — 2026-10-16 원장님 "학부모님이 알려주신 경우는요?" → 템플릿 하나 + 알린 분 고르기)
    // 사유 = 학생·학부모님이 말한 사유(조교 입력), 보충안내 = 아래 둘 중 하나
    vars: ['학생명', '수업일', '반이름', '알린분', '사유', '보충안내'],
    text: '[이수경국어학원] 결석 예고 안내\n' +
          '#{학생명} 학생이 #{수업일} #{반이름} 수업에 결석한다는 연락을 #{알린분} 받았습니다.\n' +
          '사유: #{사유}\n' +
          '#{보충안내}\n' +
          '내용이 다르면 학원으로 연락 부탁드립니다.',
    /* 선택지 — 화면 라디오, 문구는 여기와 timetable.html ALIM_MK_OPTS·ALIM_FROM_OPTS 가 같아야 한다 */
    options: { '알린분': ['학부모님께', '학생에게'],
               '보충안내': ['보충 일정은 별도 안내드립니다.', '당일 결석이므로 보충을 진행하지 않습니다.'] }
  },
  /* 미등원 안내(2026-10-29 원장님 "수업이 시작했는데 친구가 등원하지 않았고 전화를 받지 않았고 학부모님께도 전화드렸으나
   * 부재중인 경우 … 알림톡을 보내고 싶어요" — 문구는 원장님 승인 그대로). 슈국 스케쥴 출석 창의 [미등원 알림톡]으로만 보낸다
   * (자동 발송 없음, 출석 기록은 바꾸지 않음). 중복 키는 다른 종류와 같이 학생·수업일·받는 분. */
  /* #{학원번호} = 그 수업 센터의 전화번호(2026-10-30 원장님 — 화면 ALIM_CENTER_TEL: 본원·화정센터·민트초코·정리정독·도래울) */
  noshow: {
    label: '미등원 안내',
    prop: 'ALIM_TPL_NOSHOW',
    vars: ['학생명', '수업일', '반이름', '학원번호'],
    text: '[이수경국어학원] 미등원 안내\n' +
          '#{학생명} 학생이 #{수업일} #{반이름} 수업 시간에 아직 등원하지 않았습니다.\n' +
          '학생과 학부모님께 연락을 드렸으나 연결되지 않았습니다.\n' +
          '확인 후 학원(#{학원번호})으로 연락 부탁드립니다.'
  },
  /* 지각 등원 안내(같은 날 원장님 "미등원 친구가 뒤늦게 등원했을 경우" — 이름은 2026-10-30 원장님 "지각 등원 안내로"; 처음 '등원 안내'. 원장님 "미등원 친구가 뒤늦게 등원했을 경우 지금 등원했습니다 알림톡도") — 미등원 안내를 보낸 학생이
   * 뒤늦게 와서 출석·지각을 찍으면 출석 창·확인 창이 이 종류를 연다. #{등원시각} = 화면이 보내는 그 순간의 시각('오후 5:52'). */
  arrived: {
    label: '지각 등원 안내',
    prop: 'ALIM_TPL_ARRIVED',
    vars: ['학생명', '수업일', '반이름', '등원시각'],
    text: '[이수경국어학원] 지각 등원 안내\n' +
          '#{학생명} 학생이 #{수업일} #{반이름} 수업에 지금 등원했습니다. (#{등원시각} 도착)\n' +
          '앞서 보내 드린 미등원 안내는 확인하지 않으셔도 됩니다.'
  },
  /* 공지 알림(2026-09-15 사용자 "공지사항을 올릴 때 푸시 팝업" → 알림톡 + 학생 페이지 팝업으로 결정).
   * 공지 등록 화면(notice.html)이 대상 학생(또는 학부모1)에게 보낸다. 중복 키(수업일 칸)는
   * 'N:날짜|제목' — 같은 공지를 두 번 보내지 않되, 같은 날 다른 공지는 따로 간다.
   * 종류(2026-09-17): 솔라피/카카오가 '새 공지' 하나짜리 템플릿을 "제목이 너무 포괄적 — 용도가 특정되는
   * 제목으로 나눌 것"으로 반려해서(2026-09-16), 공지 화면에서 종류를 고르고 그 종류의 템플릿으로 보낸다.
   * 처음 넷(수업 일정·시험·과제·학원 운영)으로 나눴다가 같은 날 사용자가 아래 여덟으로 정했다(결석 안내까지 합쳐 9종).
   * 문구 모양은 모두 같고 제목 줄·둘째 줄의 종류 이름만 다르다. 변수·버튼은 종류마다 동일. */
  /* 마지막 줄은 종류마다 '어느 메뉴에서 무엇을 하면 되는지'를 적고(2026-09-17 사용자 "학생 페이지에서 내용을 확인해 주세요를 좀더
   * 명확하게"), 그 아래 학생 페이지 주소를 한 줄 더 둔다(주소의 키 자리는 #{접근코드} — 버튼과 같은 주소). 메뉴 이름은 s.html 카드 이름. */
  /* 수업 일정 안내는 2026-09-17 솔라피 등록·승인본에 맞춘다(2026-09-29 원장님 캡처 — 마지막 줄 '학생 페이지에서 내용을
   * 확인해 주세요.', 버튼 이름 '학생 페이지 링크'). 다시 심사받지 않으려고 코드 쪽을 등록본에 맞췄다 — 바꾸지 말 것. */
  notice_sched:    alimNoticeTpl_('수업 일정 안내',              'ALIM_TPL_NOTICE_SCHED',
                     '학생 페이지에서 내용을 확인해 주세요.', '학생 페이지 링크'),
  /* 같은 문구에서 마지막 줄 '학생 페이지에서 내용을 확인해 주세요.'만 뺀 종류(2026-10-29 원장님 "그 표현이 들어가지 않아도
   * 될 것 같아요" → 기존 템플릿은 그대로 두고 솔라피에 '수업 일정 안내(학생페이지 안내 없음)'으로 따로 등록해 심사 중).
   * 제목 줄·둘째 줄은 '수업 일정 안내' 그대로라 화면 이름만 다르다. 자동 가져오기는 문구 대조라 두 템플릿이 섞이지 않는다. */
  notice_sched2:   Object.assign(alimNoticeTpl_('수업 일정 안내',              'ALIM_TPL_NOTICE_SCHED2', null, '학생 페이지 링크'),
                     { label: '수업 일정 안내 (학생 페이지 안내 없음)' }),
  /* 주말 실전 모의고사는 안내 네 줄을 문구에 넣는다(2026-09-29 원장님 "이 내용이 추가되어야 해요" — 원장님 안내문 그대로).
   * ▶ 제목 = '2027학년도 수능대비 실전 모의고사'처럼 회차 이름, #{신청일} = '3/14(토), 3/15(일)'처럼 매번 바뀌는 신청 요일,
   * #{장소} = '대감빌딩 5층 이수경 국어 본원'(같은 날 원장님 "장소를 변수로" — 화면이 이 값을 기본으로 채운다),
   * #{정원} = 요일마다 받는 인원 숫자('35' — 같은 날 "35명도 변수로", 기본 35). */
  notice_mock:     alimNoticeTpl_('주말 실전 모의고사 신청 안내', 'ALIM_TPL_NOTICE_MOCK',
                     alimTail_('학생 페이지의 주말 실전 모의고사 메뉴에서 신청할 수 있습니다.'), '',
                     '1. #{장소}에서 실시합니다.\n' +
                     '2. 8:30까지 등원하여 8:40-10:00까지, 모의수능시험에 응시합니다. 8:35분이 지나면 출입을 통제하고 이후 입실이 <불가>합니다.\n' +
                     '3. #{신청일} 중 택1하여 신청합니다. 마감되면 설문을 종료합니다.\n' +
                     '4. 장소가 협소하므로 각 요일 #{정원}명 선착순으로 마감합니다. 임의로 요일을 이동할 수 없습니다.',
                     ['장소', '신청일', '정원']),
  // 'H WORK 안내'는 카카오가 "'안내'만으로는 내용을 알 수 없다"로 반려(2026-09-30) → 원장님이 'H WORK 과제 안내'로 정함
  notice_hwork:    alimNoticeTpl_('H WORK 과제 안내',           'ALIM_TPL_NOTICE_HWORK',
                     alimTail_('학생 페이지의 H-work 메뉴에서 과제를 확인하고 제출해 주세요.')),
  notice_report:   alimNoticeTpl_('지필고사 리포트 제작 안내',   'ALIM_TPL_NOTICE_REPORT',
                     alimTail_('학생 페이지의 지필고사 데이터 메뉴에서 시험 복기를 입력해 주세요.')),
  notice_reportup: alimNoticeTpl_('지필고사 리포트 업데이트 안내', 'ALIM_TPL_NOTICE_REPORTUP',
                     alimTail_('학생 페이지의 지필고사 데이터 메뉴에서 새로 올라온 리포트를 확인해 주세요.')),
  notice_voca:     alimNoticeTpl_('어휘 테스트 참여 안내',       'ALIM_TPL_NOTICE_VOCA',
                     alimTail_('학생 페이지의 어휘 테스트 메뉴에서 이번 주 테스트에 참여해 주세요.')),
  notice_gramma:   alimNoticeTpl_('문법 테스트 참여 안내',       'ALIM_TPL_NOTICE_GRAMMA',
                     alimTail_('학생 페이지의 문법 테스트 메뉴에서 배정된 테스트에 참여해 주세요.')),
  /* 예비 고1 학교 분석(2026-11-03 원장님 — 학생 페이지 [예비 고1 학교 분석] 메뉴를 학생·학부모님께 알리는 알림톡).
   * 둘째 줄부터 원장님이 쓴 문장 그대로라 alimNoticeTpl_ 를 쓰지 않는다(▶ #{제목} 줄 없음 — 변수는 학생명·접근코드뿐,
   * 허브 화면의 제목 칸은 중복 막는 열쇠로만 쓰인다). 솔라피 등록·심사 뒤 [솔라피에서 가져오기]로 ID 저장. */
  notice_pre1: {
    label: '고1 국어 미리보기 안내', prop: 'ALIM_TPL_NOTICE_PRE1', notice: true,
    vars: ['학생명', '접근코드'],
    text: '[이수경국어학원] 고1 국어 미리보기 안내\n' +
          '#{학생명} 학생, 학부모님 안녕하세요.\n' +
          '\n' +
          '고등학교 입학을 앞두고 내가 입학할 학교의 국어시험은 과연 어떤 모습일지 궁금하기도 하고 떨리기도 할 것 같아요! 그래서 수경쌤이 자세히 준비했습니다.\n' +
          '\n' +
          '덕양구 8개 주요 학교의 1학기 중간고사의 모습이 어떤지 학생페이지의 <덕양구 8개 주요학교 고1 국어 미리보기>에서 확인하세요.',
    buttons: [{ name: '학생 페이지 링크', type: 'WL', linkMo: ALIM_STU_LINK_, linkPc: ALIM_STU_LINK_ }]
  },
  /* 교육청·평가원 모의고사 리포트(2026-10-21 원장님 — 10월 경기도교육청 학력평가 뒤 "결과를 입력하는 알림톡").
   * 문구는 원장님이 정한 그대로(옛 문자 '[이수경 국어 고2 / 26년 9월 모의고사 리포트 제출]'을 참고해 함께 다듬음) —
   * 둘째 줄부터 모양이 다른 공지 템플릿과 달라 alimNoticeTpl_ 를 쓰지 않는다. #{제목} = '26년 10월 학력평가',
   * #{마감일} = '10/25(일)'. 학생 페이지 입력 메뉴는 아직 없다(원장님 "알림톡만 준비").
   * 2026-10-22 승인본(솔라피 '…(사본)')에 맞춤 — '선택 입력해 주세요. 채점한…'은 한 줄(줄바꿈 없음), 버튼 '학생 개인 페이지'. */
  notice_mockrep: {
    label: '교육청·평가원 모의고사 리포트 제출 안내', prop: 'ALIM_TPL_NOTICE_MOCKREP', notice: true,
    vars: ['학생명', '제목', '마감일', '접근코드'],
    text: '[이수경국어학원] 교육청·평가원 모의고사 리포트 제출 안내\n' +
          '#{학생명} 학생, #{제목}를 성실하게 치러 내느라 정말 고생 많았습니다.\n' +
          '\n' +
          '학생 페이지의 교육청·평가원 모의고사 리포트 메뉴에서 틀린 문제를 선택 입력해 주세요. 채점한 시험지를 준비했다면 1분이면 끝나요!\n' +
          '\n' +
          '▶ 제출 기한: #{마감일}\n' +
          '\n' +
          '애타게 기다리고 있을 선생님들의 마음을 헤아려 얼른 제출해 주세요.',
    buttons: [{ name: '학생 개인 페이지', type: 'WL', linkMo: ALIM_STU_LINK_, linkPc: ALIM_STU_LINK_ }]   // 승인본 버튼 이름
  }
  ,
  /* 스케쥴 조사 안내 두 종류(2026-11-05 원장님 문구 그대로 — 시간표 조사 062). 재원생용·신입생용은 제목 줄만 다르다.
   * #{제목} = 조사 제목('화정고1 겨울방학 새 시간표 조사'), #{마감일} = '11/12(목)'. 학생 페이지 메뉴 이름은 '시간표 조사'. */
  notice_avail: {
    label: '재원생 스케쥴 조사 안내', prop: 'ALIM_TPL_NOTICE_AVAIL', notice: true,
    vars: ['학생명', '제목', '마감일', '접근코드'],
    text: alimAvailText_('재원생'),
    buttons: [{ name: '학생 페이지 링크', type: 'WL', linkMo: ALIM_STU_LINK_, linkPc: ALIM_STU_LINK_ }]
  },
  notice_avail_new: {
    label: '신입생 스케쥴 조사 안내', prop: 'ALIM_TPL_NOTICE_AVAIL_NEW', notice: true,
    vars: ['학생명', '제목', '마감일', '접근코드'],
    text: alimAvailText_('신입생'),
    buttons: [{ name: '학생 페이지 링크', type: 'WL', linkMo: ALIM_STU_LINK_, linkPc: ALIM_STU_LINK_ }]
  }
  ,
  /* 신입생 등록 안내(2026-11-10 원장님 "신입전용 알림톡을 연결해주세요" — 문구는 원장님이 솔라피에 등록한 그대로).
   * 슈퍼스타 관리 → 신입 슈스 등록이 끝난 화면의 [신입생 안내 알림톡 보내기]로만 보낸다(자동 발송 없음).
   * #{첫수업} = '11/14(토) 11:00 정리정독 중3'(등록 때 고른 반에서 화면이 채움), #{장소} = 그 반 센터(고칠 수 있음).
   * 중복 키(수업일 칸)는 'N:등록일|신입' — 같은 학생·받는 분에게 하루 한 번. */
  // H WORK 질문 답장 안내 (2026-11-17 원장님 "질문에 답변이 등록되었다는 것을 알림톡으로 학생에게" — 과제마다 한 번, 학생에게)
  // 보내는 곳 = H WORK 채점 결과 화면(hwork_result.html) '과제 검사' 상자. 중복 키(수업일 칸) = 'H:제출번호|마지막 답장 번호'.
  hwork_reply: {
    label: 'H WORK 질문 답장 안내', prop: 'ALIM_TPL_HWORK_REPLY',
    vars: ['학생명', '과제', '접근코드'],
    text: '[이수경국어학원] H WORK 질문 답장 안내\n' +
          '#{학생명} 학생이 남긴 H WORK 질문에 선생님 답장이 등록되었습니다.\n' +
          '\n' +
          '▶ #{과제}\n' +
          '\n' +
          '슈퍼스타 페이지의 H WORK 메뉴에서 답장을 확인해 주세요.',
    buttons: [{ name: '슈퍼스타 페이지', type: 'WL', linkMo: ALIM_STU_LINK_, linkPc: ALIM_STU_LINK_ }]
  },
  // H WORK 과제 미완료 안내 (같은 날 원장님 "과제가 완료되지 않았습니다. 선생님이 기다리고 있어요. 알림톡 필요")
  // 보내는 곳 = hwork_result.html '과제 검사' 상자(오답하기를 아직 다 마치지 않은 제출). 중복 키 = 'T:제출번호|날짜' — 하루 한 번.
  hwork_todo: {
    label: 'H WORK 과제 미완료 안내', prop: 'ALIM_TPL_HWORK_TODO',
    vars: ['학생명', '과제', '접근코드'],
    text: '[이수경국어학원] H WORK 과제 미완료 안내\n' +
          '#{학생명} 학생의 H WORK 과제가 아직 완료되지 않았습니다.\n' +
          '선생님이 기다리고 있어요.\n' +
          '\n' +
          '▶ #{과제}\n' +
          '\n' +
          '슈퍼스타 페이지의 H WORK 메뉴에서 과제를 마무리해 주세요.',
    buttons: [{ name: '슈퍼스타 페이지', type: 'WL', linkMo: ALIM_STU_LINK_, linkPc: ALIM_STU_LINK_ }]
  },
  newstu: {
    label: '신입생 등록 안내', prop: 'ALIM_TPL_NEWSTU',
    vars: ['학생명', '첫수업', '장소', '접근코드'],
    text: '[이수경국어학원] 신입생 등록 안내\n' +
          '#{학생명} 학생의 등록이 완료되었습니다.\n' +
          '\n' +
          '▶ 첫 수업: #{첫수업}\n' +
          '▶ 수업 장소: #{장소}\n' +
          '\n' +
          '학생 페이지에서 공지, 수업 리포트, 테스트를 확인할 수 있습니다.',
    buttons: [{ name: '학생 페이지 링크', type: 'WL', linkMo: ALIM_STU_LINK_, linkPc: ALIM_STU_LINK_ }]
  },
  /* 입학테스트 일정 안내(2026-12-08 원장님 "입학테스트 일정 안내 만들어주세요"). 받는 분 = 예비 학생 학부모님(대기 슈스 예비 줄).
   * 아직 등록 전이라 접근코드가 없어 버튼은 두지 않는다. #{일시} = '12/12(토) 오후 4:00', #{장소} = 센터 이름과 주소,
   * 소요 시간은 '1시간' 고정(같은 날 원장님 고친 문구). 2026-12-09 카카오 반려(수신자의 어떤 행동으로 발송되는지 불명확) →
   * '입학 상담을 신청하신'과 마지막 ※ 줄을 더함. #{학원번호} = 그 센터 전화번호. 중복 키 = 'A:대기줄번호|일시'. */
  admtest: {
    label: '입학테스트 일정 안내', prop: 'ALIM_TPL_ADMTEST',
    vars: ['학생명', '일시', '장소', '학원번호'],
    text: '[이수경국어학원] 입학테스트 일정 안내\n' +
          '입학 상담을 신청하신 #{학생명} 학생의 입학테스트 일정을 안내드립니다.\n' +
          '\n' +
          '▶ 일시: #{일시}\n' +
          '▶ 장소: #{장소}\n' +
          '▶ 소요 시간: 1시간\n' +
          '\n' +
          '테스트 당일에는 학부모님 상담도 함께 진행합니다.\n' +
          '변경이 필요하신 경우 학원(#{학원번호})으로 연락 부탁드립니다.\n' +
          '\n' +
          '※ 이 메시지는 이수경국어학원에 입학 상담을 신청하신 분께 발송됩니다.'
  }
  ,
  /* 퇴원보고서 안내(2026-12-25 원장님 "퇴원보고서 알림톡을 만들어주세요" — 최근 4주 진도·잘한 것·보완할 것·인사는 보고서 페이지에).
   * 보내는 곳 = leave_report.html(퇴원 처리한 학생만, 자동 발송 없음). 학생 페이지는 퇴원 뒤 1달만 열리므로 접근코드 대신
   * 보고서마다 만든 열쇠(leave_reports.token)로 leave.html 을 연다. 중복 키 = 'L:열쇠'. */
  leaverep: {
    label: '퇴원보고서 안내', prop: 'ALIM_TPL_LEAVEREP',
    vars: ['학생명', '담당', '보고서키'],
    text: '[이수경국어학원] 퇴원보고서 안내\n' +
          '퇴원하신 #{학생명} 학생의 퇴원보고서가 완성되었습니다.\n' +
          '\n' +
          '▶ 담당 선생님: #{담당}\n' +
          '▶ 내용: 최근 진도 상황, 잘한 점, 보완할 점\n' +
          '\n' +
          '아래 버튼을 누르면 보고서를 확인하실 수 있습니다.\n' +
          '학생 페이지도 퇴원 후 1달 동안 열려 있어 상세한 진도 상황을 확인하실 수 있습니다.\n' +
          '그동안 이수경국어학원과 함께해 주셔서 감사합니다.\n' +
          '\n' +
          '※ 이 메시지는 퇴원 처리가 완료된 학생의 학부모님께 발송됩니다.',
    buttons: [{ name: '퇴원보고서 보기', type: 'WL', linkMo: 'https://coke4497-sys.github.io/shueguk-report/leave.html?k=#{보고서키}',
                linkPc: 'https://coke4497-sys.github.io/shueguk-report/leave.html?k=#{보고서키}' }]
  }
  // 행사 안내(notice_event)는 2026-09-29 사용자 "행사 안내는 삭제"로 뺐다 — 공지 알림은 일곱 종류(결석까지 8종).
};
function alimProps_() { return PropertiesService.getScriptProperties(); }
function alimSheet_(ss) {
  var sh = ss.getSheetByName(TAB_ALIM);
  if (!sh) {
    sh = ss.insertSheet(TAB_ALIM);
    sh.appendRow(['기록일시', '종류', '학생', '받는분', '번호', '반', '수업일', '결과', '메시지', '그룹ID', '보낸사람', '예약시각', '내용']);
    sh.getRange(1, 1, 1, 13).setFontWeight('bold').setBackground('#DDE5E1');
  } else {
    if (String(sh.getRange(1, 11).getValue() || '').trim() !== '보낸사람') {
      // 옛 시트(A~J)에 K열 머리글 보충 — 2026-10-03 '누가 보냈는지'를 남기기 시작
      sh.getRange(1, 11).setValue('보낸사람').setFontWeight('bold').setBackground('#DDE5E1');
    }
    if (String(sh.getRange(1, 12).getValue() || '').trim() !== '예약시각') {
      // L열 — 예약 발송(2026-10-18). 결과 '예약'/'예약 취소' 줄의 보낼 시각(yyyy-MM-dd HH:mm, 한국 시각)
      sh.getRange(1, 12).setValue('예약시각').setFontWeight('bold').setBackground('#DDE5E1');
    }
    if (String(sh.getRange(1, 13).getValue() || '').trim() !== '내용') {
      // M열 — 실제로 보낸 글(템플릿에 변수를 채운 것, 2026-11-11 원장님 "알림톡 뭐라고 보냈는지 발송내역에서 확인")
      sh.getRange(1, 13).setValue('내용').setFontWeight('bold').setBackground('#DDE5E1');
    }
  }
  return sh;
}
/** 설정 상태 — 값은 절대 담지 않고 '있다/없다'만. 화면은 이걸로 알림 창을 띄울지 정한다. */
function alimConfigGet() {
  var props = alimProps_();
  var has = function(k){ return !!String(props.getProperty(k) || '').trim(); };
  var tpls = {};
  Object.keys(ALIM_TPL_).forEach(function(k) {
    var t = ALIM_TPL_[k];
    tpls[k] = { label: t.label, text: t.text, vars: t.vars, buttons: t.buttons || [], options: t.options || {}, notice: !!t.notice, ready: has(t.prop) };
  });
  var ready = has(ALIM_PROP_.key) && has(ALIM_PROP_.secret) && has(ALIM_PROP_.pfId);
  return json({ result:'success', ready: ready,
    has: { key: has(ALIM_PROP_.key), secret: has(ALIM_PROP_.secret), from: has(ALIM_PROP_.from), pfId: has(ALIM_PROP_.pfId) },
    smsFallback: has(ALIM_PROP_.from), templates: tpls });
}
/** 설정 저장(쓰기 전용). { pw, apiKey?, apiSecret?, from?, pfId?, tpl?:{absent:'KA01TP…'} } — 빈 문자열이면 지움. */
function alimConfigSet(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var props = alimProps_(), saved = [];
  var put = function(prop, v, name) {
    if (v == null) return;
    v = String(v).trim();
    if (v) props.setProperty(prop, v); else props.deleteProperty(prop);
    saved.push(name);
  };
  put(ALIM_PROP_.key, data.apiKey, 'apiKey');
  put(ALIM_PROP_.secret, data.apiSecret, 'apiSecret');
  put(ALIM_PROP_.from, data.from == null ? null : String(data.from).replace(/\D/g, ''), 'from');
  put(ALIM_PROP_.pfId, data.pfId, 'pfId');
  if (data.tpl && typeof data.tpl === 'object') {
    Object.keys(data.tpl).forEach(function(k) { if (ALIM_TPL_[k]) put(ALIM_TPL_[k].prop, data.tpl[k], 'tpl.' + k); });
  }
  return json({ result:'success', saved: saved });
}
/** 솔라피 HMAC-SHA256 인증 헤더 값 */
function alimAuthHeader_(key, secret) {
  var date = new Date().toISOString();
  var salt = Utilities.getUuid().replace(/-/g, '');
  var sig = Utilities.computeHmacSha256Signature(date + salt, secret).map(function(b) {
    return ('0' + (b & 0xff).toString(16)).slice(-2);
  }).join('');
  return 'HMAC-SHA256 apiKey=' + key + ', date=' + date + ', salt=' + salt + ', signature=' + sig;
}
function alimFmtTs_(d) { return Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); }
/* 수업일 칸 — 시트가 날짜로 바꿔 놓아도 yyyy-MM-dd 문자열로 (시트 자동 변환 주의 절 참고) */
function alimYmd_(v) {
  if (v && v.getTime) return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  var s = String(v || '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;   // 날짜가 아닌 키('N:날짜|제목' — 공지)는 통째로
}
/** 발송. { pw, kind:'absent', items:[{ student, to, who, vars:{학생명,수업일,반이름}, cls, date }], force? }
 *  한 학생에게 받는 분(학생·학부모1·학부모2)마다 item 하나씩. 같은 종류·학생·수업일·받는 분으로 이미 성공한 기록이 있으면 force가 아니면 건너뛴다(dup) — 조교 둘이 겹쳐 눌러도 두 번 안 감.
 *  응답: { result:'success', sent:[{student,ok,message,dup}], okCount, failCount } */
function alimSend(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var kind = String(data.kind || '').trim(), tpl = ALIM_TPL_[kind];
  if (!tpl) return json({ result:'error', message:'모르는 알림 종류예요: ' + kind });
  var items = (data.items || []).filter(function(it) { return it && it.student && it.to; });
  if (!items.length) return json({ result:'error', message:'보낼 학생·번호가 없어요.' });
  if (items.length > 50) return json({ result:'error', message:'한 번에 50명까지만 보낼 수 있어요.' });
  var props = alimProps_();
  var key = String(props.getProperty(ALIM_PROP_.key) || '').trim();
  var secret = String(props.getProperty(ALIM_PROP_.secret) || '').trim();
  var pfId = String(props.getProperty(ALIM_PROP_.pfId) || '').trim();
  var from = String(props.getProperty(ALIM_PROP_.from) || '').replace(/\D/g, '');
  var tplId = String(props.getProperty(tpl.prop) || '').trim();
  if (!key || !secret || !pfId) return json({ result:'error', message:'알림톡 설정(API 키·채널)이 아직 없어요. [알림톡] 설정에서 넣어 주세요.' });
  if (!tplId) return json({ result:'error', message:"'" + tpl.label + "' 템플릿 ID가 아직 없어요. 솔라피 심사가 끝나면 [알림톡] 설정에 넣어 주세요." });
  var sched = alimSchedule_(data.schedule);
  if (sched && sched.error) return json({ result:'error', message: sched.error });
  if (sched && ['absent', 'noshow', 'arrived'].indexOf(kind) >= 0) return json({ result:'error', message: tpl.label + '는 예약하지 않고 바로 보냅니다.' });
  data._sched = sched;
  // 중복 확인 → 발송 → 기록을 한 잠금 안에서 — 조교 둘이 같은 결석을 거의 동시에 보내면 둘 다 중복 확인을 통과해 두 번 갔다(2026-10-03)
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); }
  catch (e) { return json({ result:'error', message:'다른 알림톡 발송이 진행 중이에요. 잠시 뒤 다시 눌러 주세요.' }); }
  try { return alimSendLocked_(data, kind, tpl, items, key, secret, pfId, from, tplId); }
  finally { lock.releaseLock(); }
}
function alimSendLocked_(data, kind, tpl, items, key, secret, pfId, from, tplId) {
  var by = String(data.by || '').trim().slice(0, 40);   // 보낸 사람(허브에 로그인한 선생님) — 없으면 빈 값
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = alimSheet_(ss);
  // 중복 확인 — 최근 7일 꼬리만 읽는다
  var done = {};
  if (String(data.force || '') !== '1') {
    var tail = sheetTail_(sh, 0, Date.now() - 7 * 24 * 3600 * 1000).rows;
    tail.forEach(function(r) {
      // 받는 분(D열)까지 키에 넣는다 — 학생·학부모에게 함께 보내므로(2026-09-29 사용자 "학생, 학부모님 모두에게")
      // 한 사람에게 간 기록이 다른 사람 발송을 막지 않게.
      // 예약해 둔 것도 보낸 것으로 본다(예약 취소한 것은 아님) — 같은 알림이 예약과 바로 보내기로 두 번 가지 않게
      if (String(r[1]) === kind && (String(r[7]) === '성공' || String(r[7]) === '예약')) done[String(r[2]).trim() + '|' + alimYmd_(r[6]) + '|' + String(r[3]).trim()] = true;
    });
  }
  var msgs = [], sent = [], pending = [];
  items.forEach(function(it) {
    var student = String(it.student).trim(), date = String(it.date || '').trim(), who = String(it.who || '').trim();
    var to = String(it.to).replace(/\D/g, '');
    if (done[student + '|' + date + '|' + who]) { sent.push({ student: student, who: who, ok: true, dup: true, message: '이미 보냈어요' }); return; }
    if (!/^01\d{8,9}$/.test(to)) { sent.push({ student: student, who: who, ok: false, message: '휴대폰 번호 형식이 아니에요: ' + to }); return; }
    var vars = {};
    tpl.vars.forEach(function(v) { vars['#{' + v + '}'] = String((it.vars || {})[v] || '').trim(); });
    // 종류별 추가 변수(모의고사 #{신청일} 등)가 비면 빈칸 문구가 나가므로 보내지 않는다
    var empty = tpl.vars.filter(function(v) { return ['학생명', '제목', '접근코드', '수업일', '반이름'].indexOf(v) < 0 && !vars['#{' + v + '}']; });
    if (empty.length) { sent.push({ student: student, who: who, ok: false, message: empty.join('·') + ' 칸이 비어 있어요' }); return; }
    var m = { to: to, type: 'ATA', kakaoOptions: { pfId: pfId, templateId: tplId, variables: vars, disableSms: !from } };
    if (from) m.from = from;
    msgs.push(m);
    var body = String(tpl.text || '').replace(/#\{([^}]+)\}/g, function(_, k) { return vars['#{' + k + '}'] != null ? vars['#{' + k + '}'] : '#{' + k + '}'; });
    pending.push({ student: student, to: to, who: who, cls: String(it.cls || '').trim(), date: date, text: body.slice(0, 2000) });
  });
  var groupId = '';
  if (msgs.length) {
    var res, code, body;
    try {
      res = UrlFetchApp.fetch('https://api.solapi.com/messages/v4/send-many/detail', {
        method: 'post', contentType: 'application/json',
        headers: { 'Authorization': alimAuthHeader_(key, secret) },
        muteHttpExceptions: true,
        payload: JSON.stringify(data._sched ? { messages: msgs, scheduledDate: data._sched.iso } : { messages: msgs })
      });
      code = res.getResponseCode();
      try { body = JSON.parse(res.getContentText() || '{}'); } catch (e) { body = {}; }
    } catch (e) {
      code = 0; body = { errorMessage: '솔라피 연결 실패: ' + e };
    }
    var failedByTo = {};
    if (code === 200) {
      groupId = String((body.groupInfo && body.groupInfo._id) || '');
      (body.failedMessageList || []).forEach(function(f) { failedByTo[String(f.to || '')] = String(f.statusMessage || f.errorMessage || '실패'); });
    }
    var errAll = code === 200 ? '' : ('솔라피 오류 ' + (code || '') + ' ' + String(body.errorMessage || body.message || '')).trim();
    pending.forEach(function(p) {
      var err = errAll || failedByTo[p.to] || '';
      sent.push({ student: p.student, who: p.who, ok: !err, message: err || (data._sched ? '예약했어요' : '보냈어요') });
    });
    // 기록 — 학생마다 한 줄
    var rows = pending.map(function(p) {
      var err = errAll || failedByTo[p.to] || '';
      var res = err ? '실패' : (data._sched ? '예약' : '성공');
      return [new Date(), kind, p.student, p.who, p.to, p.cls, p.date, res, err, groupId, by, data._sched ? data._sched.text : '', p.text];
    });
    var r0 = sh.getLastRow() + 1;
    var rg = sh.getRange(r0, 1, rows.length, 13);
    rg.setNumberFormats(rows.map(function() { return ['yyyy-mm-dd hh:mm', '@', '@', '@', '@', '@', '@', '@', '@', '@', '@', '@', '@']; }));
    rg.setValues(rows);
  }
  var okCount = sent.filter(function(x) { return x.ok && !x.dup; }).length;
  var failCount = sent.filter(function(x) { return !x.ok; }).length;
  return json({ result:'success', sent: sent, okCount: okCount, failCount: failCount, groupId: groupId,
                scheduled: data._sched ? data._sched.text : '' });
}
/* 예약 시각 — 'yyyy-MM-dd HH:mm'(한국 시각). 없으면 null(바로 보내기).
 * 30분 단위(사용자 결정 2026-10-18) · 지금부터 10분 뒤 ~ 30일 안. 솔라피에는 ISO(+09:00)로 넘긴다. */
function alimSchedule_(v) {
  var s = String(v || '').trim();
  if (!s) return null;
  var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(s);
  if (!m) return { error: '예약 시각 형식이 맞지 않아요: ' + s };
  if (+m[5] % 30 !== 0) return { error: '예약 시각은 30분 단위로 골라 주세요.' };
  var iso = m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':00+09:00';
  var t = Date.parse(iso);
  if (isNaN(t)) return { error: '예약 시각을 읽지 못했어요: ' + s };
  if (t < Date.now() + 10 * 60 * 1000) return { error: '예약 시각은 지금부터 10분 뒤 이후로 골라 주세요.' };
  if (t > Date.now() + 30 * 24 * 3600 * 1000) return { error: '예약은 30일 안까지만 할 수 있어요.' };
  return { iso: iso, text: m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5], at: t };
}
/** 예약 취소. { pw, groupId } — 솔라피 그룹 예약을 지우고(DELETE groups/{id}/schedule) 그 그룹의 '예약' 줄을 '예약 취소'로.
 *  보낼 시각이 지났으면 거절(이미 나갔을 수 있다). */
function alimCancel(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var gid = String(data.groupId || '').trim();
  if (!/^[A-Za-z0-9_-]{2,80}$/.test(gid)) return json({ result:'error', message:'예약 묶음 번호가 없어요.' });
  var props = alimProps_();
  var key = String(props.getProperty(ALIM_PROP_.key) || '').trim();
  var secret = String(props.getProperty(ALIM_PROP_.secret) || '').trim();
  if (!key || !secret) return json({ result:'error', message:'알림톡 설정(API 키)이 아직 없어요.' });
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { return json({ result:'error', message:'다른 알림톡 작업이 진행 중이에요. 잠시 뒤 다시 눌러 주세요.' }); }
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = alimSheet_(ss);
    // 예약은 30일 안까지라 기록일시 31일 꼬리만 본다
    var tail = sheetTail_(sh, 0, Date.now() - 31 * 24 * 3600 * 1000);
    var hit = [], schedAt = 0;
    tail.rows.forEach(function(r, i) {
      if (String(r[9]).trim() === gid && String(r[7]).trim() === '예약') {
        hit.push(tail.start + i);
        var st = alimSchedule_parse_(r[11]); if (st) schedAt = st;
      }
    });
    if (!hit.length) return json({ result:'error', message:'취소할 예약이 없어요. 이미 취소했거나 보낸 알림톡이에요.' });
    if (schedAt && schedAt <= Date.now() + 60 * 1000) return json({ result:'error', message:'보낼 시각이 지나 취소할 수 없어요.' });
    var res, code, body;
    try {
      res = UrlFetchApp.fetch('https://api.solapi.com/messages/v4/groups/' + encodeURIComponent(gid) + '/schedule', {
        method: 'delete', headers: { 'Authorization': alimAuthHeader_(key, secret) }, muteHttpExceptions: true });
      code = res.getResponseCode();
      try { body = JSON.parse(res.getContentText() || '{}'); } catch (e) { body = {}; }
    } catch (e) { code = 0; body = { errorMessage: '솔라피 연결 실패: ' + e }; }
    if (code !== 200) return json({ result:'error', message: ('솔라피에서 예약을 취소하지 못했어요 ' + (code || '') + ' ' + String(body.errorMessage || body.message || '')).trim() });
    var by = String(data.by || '').trim().slice(0, 40);
    hit.forEach(function(row) {
      sh.getRange(row, 8, 1, 2).setNumberFormat('@').setValues([['예약 취소', '취소함' + (by ? ' · ' + by : '')]]);
    });
    return json({ result:'success', canceled: hit.length });
  } finally { lock.releaseLock(); }
}
function alimSchedule_parse_(v) {
  if (v && v.getTime) return v.getTime();
  var m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(v || '').trim());
  return m ? Date.parse(m[1] + 'T' + m[2] + ':00+09:00') : 0;
}
/** 솔라피에서 채널(pfId)·승인된 템플릿 ID를 읽어 와 저장 — 원장님이 콘솔에서 값을 찾아 옮겨 적지 않아도 되게.
 *  { pw } — 저장된 API 키·비밀로 GET kakao/v1/plus-friends, kakao/v1/templates 를 부른다.
 *  응답 모양이 바뀌어도 견디도록 JSON을 통째로 훑어 KA01PF…/KA01TP… 값을 찾는다(alimWalk_).
 *  채널이 정확히 하나면 KAKAO_PFID 저장, 여럿이면 목록만 돌려주고 사용자가 고른다(pfId·템플릿 ID는 비밀이 아니라 응답에 담아도 됨).
 *  템플릿은 문구가 ALIM_TPL_와 (공백 무시) 같고 상태가 승인이면 그 종류의 속성에 저장한다. */
function alimNorm_(t) { return String(t || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim(); }
function alimWalk_(v, fn, depth) {
  depth = depth || 0;
  if (depth > 12 || v == null) return;
  if (Array.isArray(v)) { v.forEach(function(x) { alimWalk_(x, fn, depth + 1); }); return; }
  if (typeof v === 'object') { fn(v); Object.keys(v).forEach(function(k) { alimWalk_(v[k], fn, depth + 1); }); }
}
function alimGet_(key, secret, path) {
  var res = UrlFetchApp.fetch('https://api.solapi.com' + path, {
    method: 'get', headers: { 'Authorization': alimAuthHeader_(key, secret) }, muteHttpExceptions: true });
  var code = res.getResponseCode(), body;
  try { body = JSON.parse(res.getContentText() || 'null'); } catch (e) { body = null; }
  return { code: code, body: body };
}
function alimDiscover(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var props = alimProps_();
  var key = String(props.getProperty(ALIM_PROP_.key) || '').trim();
  var secret = String(props.getProperty(ALIM_PROP_.secret) || '').trim();
  if (!key || !secret) return json({ result:'error', message:'솔라피 API Key와 Secret을 먼저 저장해 주세요.' });
  var out = { result:'success', channels: [], savedPfId: '', templates: {}, notes: [] };
  // 1) 채널
  var ch;
  try { ch = alimGet_(key, secret, '/kakao/v1/plus-friends'); } catch (e) { return json({ result:'error', message:'솔라피 연결 실패: ' + e }); }
  if (ch.code === 401 || ch.code === 403) return json({ result:'error', message:'솔라피가 API 키를 거절했어요 (' + ch.code + '). Key·Secret을 다시 확인해 주세요.' });
  if (ch.code !== 200) out.notes.push('채널 목록 조회 실패 (' + ch.code + ')');
  var seen = {};
  alimWalk_(ch.body, function(o) {
    var id = '';
    // startKey/nextKey 같은 페이지 넘김 값에도 pfId가 들어 있어(2026-09-12 확인) *Key 항목은 건너뛴다
    Object.keys(o).forEach(function(k) { var v = o[k]; if (!id && !/key$/i.test(k) && typeof v === 'string' && /^KA01PF[0-9A-Za-z]+$/.test(v)) id = v; });
    if (!id || seen[id]) return;
    seen[id] = true;
    out.channels.push({ pfId: id, name: String(o.name || o.channelName || o.plusFriendName || o.pfName || ''),
                        searchId: String(o.searchId || o.plusFriendId || o.searchName || ''), status: String(o.status || '') });
    if (String(data.debug || '') === '1') (out.channelKeys = out.channelKeys || []).push(Object.keys(o));
  });
  var cur = String(props.getProperty(ALIM_PROP_.pfId) || '').trim();
  if (out.channels.length === 1) { props.setProperty(ALIM_PROP_.pfId, out.channels[0].pfId); out.savedPfId = out.channels[0].pfId; }
  else if (out.channels.length > 1 && cur && out.channels.some(function(c) { return c.pfId === cur; })) out.savedPfId = cur;
  else if (out.channels.length > 1) out.notes.push('연동된 채널이 ' + out.channels.length + '개예요. 아래에서 하나를 골라 주세요.');
  else if (ch.code === 200) out.notes.push('연동된 카카오 채널을 찾지 못했어요. 솔라피 콘솔에서 채널 연동이 끝났는지 확인해 주세요.');
  // 2) 템플릿 — 문구가 같고 승인된 것
  var pf = out.savedPfId || cur;
  var tp;
  try { tp = alimGet_(key, secret, '/kakao/v1/templates?limit=500' + (pf ? '&pfId=' + encodeURIComponent(pf) : '')); } catch (e) { tp = { code: 0, body: null }; }
  if (tp.code !== 200) out.notes.push('템플릿 목록 조회 실패 (' + (tp.code || '연결') + ')');
  var found = [];
  alimWalk_(tp.body, function(o) {
    var id = '';
    Object.keys(o).forEach(function(k) { var v = o[k]; if (!id && typeof v === 'string' && /^KA01TP[0-9A-Za-z]+$/.test(v)) id = v; });
    if (!id) return;
    var text = String(o.content || o.text || o.templateContent || '');
    if (!text) return;
    // 상태 항목 이름을 모르므로 이름에 status/state/inspection/approval 이 들어간 문자열 항목을 모두 모은다
    // 상태 항목 이름을 모르므로 이름에 status/state/inspect 가 들어간 항목을 깊이 2까지(codes[] 안까지) 모은다
    var sts = [], vals = [];
    var grab = function(obj, prefix, depth) {
      if (!obj || typeof obj !== 'object' || depth > 2) return;
      Object.keys(obj).forEach(function(k) {
        var v = obj[k];
        if (/status|state|inspect|approv|검수|승인/i.test(k) && v != null && typeof v !== 'object') { sts.push(prefix + k + '=' + String(v)); vals.push(String(v)); }
        else if (v && typeof v === 'object' && !/comment|button|variable|replacement/i.test(k)) {
          if (Array.isArray(v)) v.forEach(function(x, i) { grab(x, prefix + k + '[' + i + '].', depth + 1); });
          else grab(v, prefix + k + '.', depth + 1);
        }
      });
    };
    grab(o, '', 0);
    var approved = vals.some(function(v) { return /APPROV|승인/i.test(v); }) &&
                   !vals.some(function(v) { return /REJECT|반려|PENDING|INSPECT|검수|심사/i.test(v); });
    found.push({ id: id, text: alimNorm_(text), status: sts.join(' '), approved: approved, name: String(o.name || o.templateName || '') });
    if (String(data.debug || '') === '1') {
      (out.templateKeys = out.templateKeys || []).push(Object.keys(o));
      (out.templateCodes = out.templateCodes || []).push(JSON.stringify(o.codes || o.status || null).slice(0, 600));
    }
  });
  Object.keys(ALIM_TPL_).forEach(function(k) {
    var t = ALIM_TPL_[k], want = alimNorm_(t.text);
    var hits = found.filter(function(f) { return f.text === want; });
    var pick = hits.filter(function(f) { return f.approved; })[0] || null;   // 상태를 못 읽으면 저장하지 않는다(승인 전 ID로는 발송이 거절되므로)
    if (pick) props.setProperty(t.prop, pick.id);
    out.templates[k] = { label: t.label, saved: pick ? pick.id : '', status: (pick || hits[0] || {}).status || '',
                         pending: !pick && hits.length ? true : false, found: hits.length };
    if (!pick && hits.length) out.notes.push("'" + t.label + "' 템플릿이 아직 승인 전이에요" + (hits[0].status ? ' (' + hits[0].status + ')' : ' (상태를 읽지 못함)') + " — 승인되면 다시 눌러 주세요.");
    if (!hits.length && tp.code === 200) out.notes.push("'" + t.label + "' 문구와 똑같은 템플릿이 없어요 — 솔라피 템플릿 등록 문구가 화면의 문구와 한 글자도 다르지 않은지 확인해 주세요.");
  });
  return json(out);
}
/** 발송 기록 조회. GET action=alimLog&pw=&from=yyyy-MM-dd&to=yyyy-MM-dd[&limit=] — 수업일(G) 기준, 최신순 */
function alimLogGet(from, to, limit) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_ALIM);
  var out = [];
  if (sh) {
    from = String(from || '').trim(); to = String(to || '').trim();
    var since = from ? (Date.parse(from) - 3 * 24 * 3600 * 1000) : (Date.now() - 30 * 24 * 3600 * 1000);
    var rows = sheetTail_(sh, 0, since).rows;
    rows.forEach(function(r) {
      var ymd = alimYmd_(r[6]);
      if (from && ymd && ymd < from) return;
      if (to && ymd && ymd > to) return;
      out.push({ ts: (r[0] && r[0].getTime) ? alimFmtTs_(r[0]) : String(r[0] || ''), kind: String(r[1] || ''),
                 student: String(r[2] || '').trim(), who: String(r[3] || ''), to: String(r[4] || ''),
                 cls: String(r[5] || ''), date: ymd, ok: String(r[7] || '') === '성공', message: String(r[8] || ''), by: String(r[10] || '').trim(),
                 res: String(r[7] || '').trim(), groupId: String(r[9] || '').trim(),
                 sched: (r[11] && r[11].getTime) ? alimFmtTs_(r[11]) : String(r[11] || '').trim(),
                 text: String(r[12] == null ? '' : r[12]) });
    });
  }
  out.reverse();
  var lim = Math.max(1, Math.min(2000, parseInt(limit, 10) || 300));
  return json({ result:'success', rows: out.slice(0, lim) });
}
/** 실패한 발송 기록 지우기(2026-10-22 원장님 "실패 내역은 지워주세요"). { pw, items:[{ts, kind, student, who, to}] }
 *  결과가 '실패'인 줄만, 기록일시(분까지)·종류·학생·받는 분·번호가 모두 맞을 때만 지운다 — 성공·예약 기록은 지우지 않는다. */
function alimLogDelete(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var items = Array.isArray(data.items) ? data.items.slice(0, 200) : [];
  if (!items.length) return json({ result:'error', message:'지울 기록이 없습니다.' });
  var want = {};
  items.forEach(function(it) {
    want[[String(it.ts || '').trim(), String(it.kind || '').trim(), String(it.student || '').trim(),
          String(it.who || '').trim(), String(it.to || '').replace(/\D/g, '')].join('|')] = true;
  });
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TAB_ALIM);
  if (!sh || sh.getLastRow() < 2) return json({ result:'success', deleted: 0 });
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var n = sh.getLastRow() - 1, vals = sh.getRange(2, 1, n, 8).getValues(), hit = [];
    vals.forEach(function(r, i) {
      if (String(r[7] || '').trim() !== '실패') return;
      var ts = (r[0] && r[0].getTime) ? alimFmtTs_(r[0]) : String(r[0] || '').trim();
      var k = [ts, String(r[1] || '').trim(), String(r[2] || '').trim(), String(r[3] || '').trim(), String(r[4] || '').replace(/\D/g, '')].join('|');
      if (want[k]) hit.push(i + 2);
    });
    for (var j = hit.length - 1; j >= 0; j--) sh.deleteRow(hit[j]);
    return json({ result:'success', deleted: hit.length });
  } finally { lock.releaseLock(); }
}
/** 요청 상태·처리메모 변경(클로드 코드 세션·페이지 공용). { pw, row, ts, status, note, del }
 *  ts = 그 줄의 기록일시(목록 응답의 값 그대로) — 줄이 지워져 행이 밀렸을 때 엉뚱한 줄을 고치지 않기 위한 대조.
 *  del이 참이면 그 줄 삭제(잘못 넣은 요청 지우기). */
function editReqSet(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var row = parseInt(data.row, 10);
  if (!row || row < 2) return json({ result:'error', message:'row가 필요합니다.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_EDIT_REQ);
  if (!sh || row > sh.getLastRow()) return json({ result:'error', message:'그 요청을 찾지 못했어요. 목록을 새로고침해 주세요.' });
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var ts = sh.getRange(row, 1).getValue();
    var tss = (ts && ts.getTime) ? Utilities.formatDate(ts, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : String(ts || '').trim();
    if (String(data.ts || '').trim() && String(data.ts).trim() !== tss)
      return json({ result:'error', message:'그 요청의 자리가 바뀌었어요. 목록을 새로고침해 주세요.' });
    if (data.del) { sh.deleteRow(row); return json({ result:'success', deleted:true }); }
    var status = String(data.status || '').trim();
    if (status) sh.getRange(row, 5).setNumberFormat('@').setValue(status);
    if (data.note != null) sh.getRange(row, 6).setNumberFormat('@').setValue(String(data.note));
    sh.getRange(row, 7).setNumberFormat('@').setValue(Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'));
    return json({ result:'success' });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/* ── 통합 부팅 조회 (접속 지연 대책, 2026-08-19) ─────────────────
 * 페이지 첫 화면이 서버를 여러 번 부르지 않도록 필요한 것을 한 번에 담아 준다.
 * (Apps Script는 요청 1건마다 왕복 비용이 커서 요청 수 줄이기가 가장 효과적) */
/** 슈국 스케쥴 부팅. GET action=ttBoot&pw=&book=&date=[&wfrom=&wto=][&mfrom=&mto=]
 *  → 시간표+1회이동, date의 출석, 메모(mfrom~mto), 주별 기간, (wfrom 있으면) 주간 출석·이동 */
function ttBoot(p) {
  var book = ttBook_(p.book);
  var dateStr = String(p.date || '').trim();
  var mfrom = String(p.mfrom || '').trim() || dateStr;
  var mto = String(p.mto || '').trim() || mfrom;
  var d = ttListData_(book);
  var out = { result: 'success', book: book, date: dateStr,
              classes: d.classes, onceMoves: d.onceMoves,
              attend: dateStr ? attendListData_(dateStr, book) : [],
              memos: mfrom ? ttMemoData_(mfrom, mto) : [],
              periods: ttPeriodData_() };
  var wfrom = String(p.wfrom || '').trim(), wto = String(p.wto || '').trim();
  if (wfrom && wto) out.week = ttWeekData_(wfrom, wto, book);
  return json(out);
}
/** 숙제 검사 부팅. GET action=hwcheckBoot&pw=&week=yyyy-MM-dd
 *  → 명단 + 그 주 검사 기록 + 정규 시간표 + 그 주(수~일) 출석·1회 이동 */
function hwcheckBoot(p) {
  var hw = hwcheckData_(p.week);
  var week = hw.week;
  var to = Utilities.formatDate(new Date(Date.parse(week) + 4 * 24 * 3600 * 1000), 'Asia/Seoul', 'yyyy-MM-dd');
  var tt = ttListData_('정규');
  var wk = ttWeekData_(week, to, '정규');
  return json({ result: 'success', week: week, items: hw.items, records: hw.records,
                students: studentLinksData_() || [],
                classes: tt.classes,
                weekAttend: wk.attend, weekOnce: wk.onceMoves });
}
/** 주별 기간 저장. { pw, week(수요일 yyyy-MM-dd), book('정규'|'내신'|'' 빈값=삭제) } */
/* ── 지필고사 일정 (슈국 캘린더 아래 접이식 메뉴) ──
 * '지필일정' 탭: A:유형(기간/과목) B:학교 C:시작일(과목은 해당일) D:종료일(기간만) E:내용 F:기록일시
 * 학교별 시험 기간은 직접 입력(중학교 등 과목 없이 기간만 아는 경우가 많음), 날짜별 과목은 선택 입력. */
function examSchedSheet_(ss) {
  var sh = ss.getSheetByName(TAB_EXAM_SCHED);
  if (!sh) {
    sh = ss.insertSheet(TAB_EXAM_SCHED);
    sh.appendRow(['유형', '학교', '시작일', '종료일', '내용', '기록일시']);
  }
  return sh;
}
function examYmd_(v) {
  if (v && v.getTime) return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  var s = String(v || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}
/** 조회 범위와 겹치는 기간·과목. GET action=examSched&pw=&from=&to= */
function getExamSched(fromStr, toStr) {
  fromStr = String(fromStr || '').trim(); toStr = String(toStr || '').trim();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_EXAM_SCHED);
  var periods = [], subjects = [];
  if (sh && sh.getLastRow() > 1) {
    var v = sh.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      var kind = String(v[i][0] || '').trim();
      var school = String(v[i][1] || '').trim();
      if (!school) continue;
      var s = examYmd_(v[i][2]);
      if (!s) continue;
      var e = examYmd_(v[i][3]) || s;
      if (kind === '과목') {
        if ((fromStr && s < fromStr) || (toStr && s > toStr)) continue;
        subjects.push({ row: i + 1, school: school, date: s, text: String(v[i][4] || '').trim() });
      } else {
        if ((fromStr && e < fromStr) || (toStr && s > toStr)) continue;
        periods.push({ row: i + 1, school: school, start: s, end: e, text: String(v[i][4] || '').trim() });
      }
    }
  }
  return json({ result:'success', periods: periods, subjects: subjects });
}
/** 지필 일정 추가/수정/삭제. { pw, row?, del?, kind(기간|과목), school, start, end, text }
 *  row 없으면 추가, row 있으면 그 행 수정, del=1이면 삭제(학교명 일치 확인). */
function examSchedSet(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = examSchedSheet_(ss);
  var row = parseInt(data.row, 10) || 0;
  return withLock_(function () {
    if (data.del) {
      if (row < 2 || row > sh.getLastRow()) return json({ result:'error', message:'행을 찾을 수 없어요.' });
      if (String(sh.getRange(row, 2).getValue() || '').trim() !== String(data.school || '').trim()) {
        return json({ result:'error', message:'내용이 달라졌어요. 새로고침 후 다시 시도해 주세요.' });
      }
      sh.deleteRow(row);
      return json({ result:'success', deleted: true });
    }
    var kind = (String(data.kind || '').trim() === '과목') ? '과목' : '기간';
    var school = String(data.school || '').trim().slice(0, 20);
    var start = String(data.start || '').trim();
    var end = String(data.end || '').trim();
    var text = String(data.text || '').trim().slice(0, 200);
    if (!school || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return json({ result:'error', message:'학교와 날짜가 필요합니다.' });
    if (kind === '기간') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) end = start;
      if (end < start) { var t0 = start; start = end; end = t0; }
    } else {
      end = '';
      if (!text) return json({ result:'error', message:'과목 내용을 적어주세요.' });
    }
    var target = (row >= 2 && row <= sh.getLastRow()) ? row : sh.getLastRow() + 1;
    var rg = sh.getRange(target, 1, 1, 6);
    rg.setNumberFormats([['@','@','@','@','@','yyyy-mm-dd hh:mm']]);
    rg.setValues([[kind, school, start, end, text, new Date()]]);
    return json({ result:'success', row: target });
  });
}
function ttPeriodSet(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var week = String(data.week || '').trim();
  var bk = String(data.book || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return json({ result:'error', message:'주차(yyyy-MM-dd)가 필요합니다.' });
  if (bk && bk !== '정규' && bk !== '내신') return json({ result:'error', message:'구분은 정규/내신만 가능해요.' });
  // 학년별 예외(2026-10-11) — 보낸 경우에만 D열을 바꾼다(안 보내면 그대로)
  var hasOv = data.ov !== undefined && data.ov !== null;
  var ov = hasOv ? ttPeriodOv_(data.ov) : null;
  if (hasOv && !ov) return json({ result:'error', message:'학년 예외는 {학년: 정규/내신} 모양이어야 해요.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ttPeriodSheet_(ss);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var row = 0;
    for (var i = 1; i < v.length; i++) {
      var d = v[i][0];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      if (ds === week) { row = i + 1; break; }
    }
    if (!bk) {
      if (row) sh.deleteRow(row);
      return json({ result:'success', deleted: !!row });
    }
    var isNew = !row;
    if (!row) row = sh.getLastRow() + 1;
    var rg = sh.getRange(row, 1, 1, 3);
    rg.setNumberFormats([['@', '@', 'yyyy-mm-dd hh:mm']]);
    rg.setValues([[week, bk, new Date()]]);
    if (hasOv || isNew) {
      var cell = sh.getRange(row, 4);
      cell.setNumberFormat('@');
      cell.setValue(ov && Object.keys(ov).length ? JSON.stringify(ov) : '');
    }
    return json({ result:'success' });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/** 날짜별 메모 저장/수정/삭제. { pw, date, memo } — memo 빈값이면 그 날짜 메모 삭제 */
function ttMemoSet(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var dateStr = String(data.date || '').trim();
  var memo = String(data.memo == null ? '' : data.memo).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return json({ result:'error', message:'날짜(yyyy-MM-dd)가 필요합니다.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ttMemoSheet_(ss);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var row = 0;
    for (var i = 1; i < v.length; i++) {
      var d = v[i][0];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      if (ds === dateStr) { row = i + 1; break; }
    }
    if (!memo) {
      if (row) sh.deleteRow(row);
      return json({ result:'success', deleted: !!row });
    }
    if (!row) row = sh.getLastRow() + 1;
    var rg = sh.getRange(row, 1, 1, 3);
    rg.setNumberFormats([['@', '@', 'yyyy-mm-dd hh:mm']]);
    rg.setValues([[dateStr, memo, new Date()]]);
    return json({ result:'success' });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
/** 반 일괄 출석 처리. { pw, book, date, classId, students:[이름...], status, overwrite }
 *  status '출석'(기본)/'결석': 기록. overwrite='1'이면 기존 기록도 덮어씀, 아니면 기록 없는 학생만.
 *  status ''(빈값): 해당 학생들의 기록 삭제(일괄 취소). */
function attendSetBulk(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var book = ttBook_(data.book);
  var dateStr = String(data.date || '').trim();
  var classId = String(data.classId || '').trim();
  var students = (data.students || []).map(function (s) { return String(s || '').trim(); }).filter(String);
  var status = String(data.status == null ? '출석' : data.status).trim();
  var overwrite = String(data.overwrite || '') === '1';
  if (!dateStr || !classId || !students.length) return json({ result:'error', message:'날짜·반·학생 명단이 필요합니다.' });
  if (status && ['출석', '결석'].indexOf(status) < 0) return json({ result:'error', message:'일괄 처리는 출석/결석/지우기만 가능해요. (지각은 메모가 필요해 개별로)' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureAttendSheet_(ss);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var v = sh.getDataRange().getValues();
    var haveRow = {};   // 이름(괄호 제외) → 시트 행 번호(1-based) — 표기가 달라도 같은 학생 매칭
    var plainOf = function (s) { return String(s || '').trim().replace(/\(.*\)$/, ''); };
    for (var i = 1; i < v.length; i++) {
      var d = v[i][0];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      if (ds === dateStr && ttBook_(v[i][1]) === book && String(v[i][2] || '').trim() === classId) {
        haveRow[plainOf(v[i][3])] = i + 1;
      }
    }
    // 일괄 삭제(취소)
    if (!status) {
      var del = [];
      students.forEach(function (nm) { if (haveRow[plainOf(nm)]) del.push(haveRow[plainOf(nm)]); });
      del.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
      return json({ result:'success', cleared: del.length, clearedNames: students.filter(function (nm) { return !!haveRow[plainOf(nm)]; }) });
    }
    var now = new Date(), rows = [], marked = [];
    students.forEach(function (nm) {
      if (haveRow[plainOf(nm)]) {
        if (!overwrite) return;
        sh.getRange(haveRow[plainOf(nm)], 5, 1, 3).setValues([[status, '', now]]);
        marked.push(nm);
      } else {
        rows.push([dateStr, book, classId, nm, status, '', now]);
        marked.push(nm);
      }
    });
    if (rows.length) {
      var rg = sh.getRange(sh.getLastRow() + 1, 1, rows.length, 7);
      rg.setNumberFormats(rows.map(function () { return ['@','@','@','@','@','@','yyyy-mm-dd hh:mm']; }));
      rg.setValues(rows);
    }
    return json({ result:'success', marked: marked, skipped: students.length - marked.length });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
/** 출석 기록/변경/삭제. { pw, book, date, classId, student, status(출석|지각|결석|''), memo }
 *  status ''(빈값)이면 기록 삭제. 지각은 메모 필수. */
function attendSet(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var book = ttBook_(data.book);
  var dateStr = String(data.date || '').trim();
  var classId = String(data.classId || '').trim();
  var student = String(data.student || '').trim();
  var status = String(data.status || '').trim();
  var memo = String(data.memo || '').trim();
  if (!dateStr || !classId || !student) return json({ result:'error', message:'날짜·반·학생 정보가 필요합니다.' });
  if (status && ['출석','지각','결석'].indexOf(status) < 0) return json({ result:'error', message:'상태는 출석/지각/결석 중 하나여야 해요.' });
  if (status === '지각' && !memo) return json({ result:'error', message:'지각은 메모를 적어주세요. (미리 연락 여부, 몇 분 지각 등)' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureAttendSheet_(ss);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    var tail = sheetTail_(sh, 6, daysAgoMs_(dateStr, 14));   // 해당 날짜 행은 시트 끝쪽에 있다
    var v = tail.rows;
    // 학생 매칭은 괄호(특이사항) 제외 이름 기준 — 표기가 바뀌어도 같은 학생이면 한 기록으로 합친다
    var plain = student.replace(/\(.*\)$/, '');
    var row = -1;
    for (var i = 0; i < v.length; i++) {
      var d = v[i][0];
      var ds = (d && d.getTime) ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d || '').trim();
      if (ds !== dateStr || ttBook_(v[i][1]) !== book || String(v[i][2] || '').trim() !== classId) continue;
      var tok = String(v[i][3] || '').trim();
      if (tok === student || tok.replace(/\(.*\)$/, '') === plain) { row = tail.start + i; break; }
    }
    if (!status) {
      if (row > 0) sh.deleteRow(row);
      return json({ result:'success', cleared: true });
    }
    if (row > 0) {
      var nmCell = sh.getRange(row, 4);
      nmCell.setNumberFormat('@');
      nmCell.setValue(student);   // 기록의 이름 표기를 현재 명단 표기로 갱신
      sh.getRange(row, 5, 1, 3).setValues([[status, memo, new Date()]]);
    } else {
      var rg = sh.getRange(sh.getLastRow() + 1, 1, 1, 7);
      rg.setNumberFormats([['@','@','@','@','@','@','yyyy-mm-dd hh:mm']]);
      rg.setValues([[dateStr, book, classId, student, status, memo, new Date()]]);
    }
    return json({ result:'success', status: status });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
/** 전체 교체(최초 가져오기·재동기화용). { pw, rows:[[반ID,요일,시작,끝,위치,담당T,반이름,학생명단], ...] } */
function timetableSaveAll(data) {
  if (String(data.pw || '') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var rows = data.rows || [];
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureTimetableSheet_(ss, ttBook_(data.book));
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return json({ result:'error', message:'잠시 후 다시 시도해 주세요.' }); }
  try {
    sh.clearContents();
    var out = [['반ID', '요일', '시작', '끝', '위치', '담당T', '반이름', '학생명단']];
    for (var i = 0; i < rows.length; i++) {
      var r = (rows[i] || []).slice(0, 8).map(function (x) { return String(x == null ? '' : x); });
      while (r.length < 8) r.push('');
      out.push(r);
    }
    var rg = sh.getRange(1, 1, out.length, 8);
    rg.setNumberFormat('@');   // "5:30"이 날짜/시간으로 자동 변환되지 않게 텍스트로 저장
    rg.setValues(out);
    return json({ result:'success', saved: rows.length });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function ensureNoticeSheet_(ss) {
  var sh = ss.getSheetByName(TAB_NOTICE);
  if (!sh) {
    sh = ss.insertSheet(TAB_NOTICE);
    sh.appendRow(['작성일','대상유형','대상','제목','내용','게시']);
    sh.getRange(1,1,1,6).setFontWeight('bold').setBackground('#DDE5E1');
  }
  return sh;
}

function getNoticeList() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_NOTICE);
  var notices = [];
  if (sh) {
    var v = sh.getDataRange().getValues();
    var H = v[0] || [];
    var cDate  = findHeaderCol_(H, '작성일',   0);
    var cType  = findHeaderCol_(H, '대상유형', 1);
    var cTarget= findHeaderCol_(H, '대상',     2);
    var cTitle = findHeaderCol_(H, '제목',     3);
    var cBody  = findHeaderCol_(H, '내용',     4);
    var cShow  = findHeaderCol_(H, '게시',     5);
    for (var i = 1; i < v.length; i++) {
      var row = v[i];
      var title  = String(row[cTitle]||'').trim();
      var body   = String(row[cBody]||'').trim();
      var target = String(row[cTarget]||'').trim();
      var type   = String(row[cType]||'').trim();
      if (!title && !body && !target && !type) continue;   // 빈 줄 건너뛰기
      var d = row[cDate], dateStr = '';
      if (d) {
        try { dateStr = (d instanceof Date) ? Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(d); }
        catch(e){ dateStr = String(d); }
      }
      var show = String(row[cShow]||'').trim();
      var hidden = /^(n|숨김|off|x)$/i.test(show);
      notices.push({
        rowIndex: i + 1, date: dateStr, type: type, target: target,
        title: title, body: body, hidden: hidden
      });
    }
  }
  notices.reverse();   // 최신이 위로
  return json({ result:'success', notices: notices });
}

function addNotice(data) {
  if (String(data.pw||'') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var type  = String(data.type||'').trim();
  var title = String(data.title||'').trim();
  if (!type) return json({ result:'error', message:'대상유형이 없습니다.' });
  if (!title && !String(data.body||'').trim()) return json({ result:'error', message:'제목 또는 내용을 입력하세요.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureNoticeSheet_(ss);
  var show = (data.hidden===true || data.hidden==='1') ? 'N' : '노출';
  sh.appendRow([ new Date(), type, String(data.target||'').trim(), title, String(data.body||''), show ]);
  dropTab_(TAB_NOTICE);
  return json({ result:'success' });
}

function setNoticeShow(data) {
  if (String(data.pw||'') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var rowIndex = parseInt(data.rowIndex, 10);
  if (!rowIndex || rowIndex < 2) return json({ result:'error', message:'잘못된 행입니다.' });
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TAB_NOTICE);
    if (!sh || rowIndex > sh.getLastRow()) return json({ result:'error', message:'존재하지 않는 행입니다.' });
    var H = sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
    var cShow = findHeaderCol_(H, '게시', 5);
    sh.getRange(rowIndex, cShow + 1).setValue((data.hidden===true || data.hidden==='1') ? 'N' : '노출');
    dropTab_(TAB_NOTICE);
    return json({ result:'success' });
  });
}

function deleteNotice(data) {
  if (String(data.pw||'') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var rowIndex = parseInt(data.rowIndex, 10);
  if (!rowIndex || rowIndex < 2) return json({ result:'error', message:'잘못된 행입니다.' });
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TAB_NOTICE);
    if (!sh || rowIndex > sh.getLastRow()) return json({ result:'error', message:'존재하지 않는 행입니다.' });
    // 안전 검증: 제목이 일치할 때만 삭제(목록 로드 후 행 변동 방지)
    if (data.title) {
      var H = sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
      var cTitle = findHeaderCol_(H, '제목', 3);
      var cur = String(sh.getRange(rowIndex, cTitle + 1).getValue()).trim();
      if (cur !== String(data.title).trim()) return json({ result:'error', message:'목록이 변경되었습니다. 새로고침 후 다시 시도하세요.' });
    }
    sh.deleteRow(rowIndex);
    dropTab_(TAB_NOTICE);
    return json({ result:'success' });
  });
}

/* ===== (9) 도구별 배정 ===== hwork_assign.html 등 (H WORK·클리닉·주말 공용)
 *  배정 탭: A작성일 B도구 C항목 D대상유형(전체/학년/개인/일부) E대상 F마감 G비고
 *  '항목'은 도구 내에서 대상을 특정하는 키 (예: H WORK = "강사 / 제목").
 *  쓰기·조회 모두 pw === TEACHER_PW 필요.
 */
function ensureAssignSheet_(ss) {
  var sh = ss.getSheetByName(TAB_ASSIGN);
  if (!sh) {
    sh = ss.insertSheet(TAB_ASSIGN);
    sh.appendRow(['작성일','도구','항목','대상유형','대상','마감','비고']);
    sh.getRange(1,1,1,7).setFontWeight('bold').setBackground('#DDE5E1');
  }
  return sh;
}

function getAssignList(tool, item) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_ASSIGN);
  var out = [];
  if (sh) {
    var v = sh.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      var r = v[i];
      var t  = String(r[1]||'').trim();
      var it = String(r[2]||'').trim();
      var tg = String(r[4]||'').trim();
      if (!t && !it && !tg) continue;
      if (tool && t !== tool) continue;
      if (item && it !== item) continue;
      var d = r[0], ds = '';
      if (d) { try { ds = (d instanceof Date) ? Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(d); } catch(e){ ds = String(d); } }
      out.push({
        rowIndex: i+1, date: ds, tool: t, item: it,
        type: String(r[3]||'').trim(), target: tg,
        due: dueYmd_(r[5]), memo: String(r[6]||'').trim()
      });
    }
  }
  out.reverse();
  return json({ result:'success', assignments: out });
}

function addAssignment(data) {
  if (String(data.pw||'') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var tool = String(data.tool||'').trim();
  var type = String(data.type||'').trim();
  if (!tool) return json({ result:'error', message:'도구가 없습니다.' });
  if (!type) return json({ result:'error', message:'대상유형이 없습니다.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureAssignSheet_(ss);
  sh.appendRow([ new Date(), tool, String(data.item||'').trim(), type, String(data.target||'').trim(), String(data.due||'').trim(), String(data.memo||'').trim() ]);
  // 마감일 칸은 글자로 — 시트가 '2026-11-25'를 날짜로 바꾸면 assignList 가 영어 날짜를 돌려줬다 (2026-11-19)
  try { var lr = sh.getLastRow(); sh.getRange(lr, 6).setNumberFormat('@').setValue(String(data.due||'').trim()); } catch (e) {}
  dropTab_(TAB_ASSIGN);
  return json({ result:'success' });
}

function deleteAssignment(data) {
  if (String(data.pw||'') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var rowIndex = parseInt(data.rowIndex, 10);
  if (!rowIndex || rowIndex < 2) return json({ result:'error', message:'잘못된 행입니다.' });
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TAB_ASSIGN);
    if (!sh || rowIndex > sh.getLastRow()) return json({ result:'error', message:'존재하지 않는 행입니다.' });
    // 안전 검증: 도구·항목이 맞을 때만 삭제(목록 로드 후 행 변동 방지). 옛 페이지는 안 보내므로 왔을 때만 확인.
    if (data.tool || data.item) {
      var cur = sh.getRange(rowIndex, 2, 1, 2).getValues()[0];
      if ((data.tool && String(cur[0] || '').trim() !== String(data.tool).trim()) ||
          (data.item && String(cur[1] || '').trim() !== String(data.item).trim())) {
        return json({ result:'error', message:'목록이 변경되었습니다. 새로고침 후 다시 시도하세요.' });
      }
    }
    sh.deleteRow(rowIndex);
    dropTab_(TAB_ASSIGN);
    return json({ result:'success' });
  });
}

// 배정 마감일만 고친다 (2026-11-25 원장님 "오늘까지 마감인 미제출 과제의 기한을 27금요일로")
//   { pw, rowIndex, tool, item, due:'yyyy-MM-dd'|'' } — 도구·항목이 그 행과 같을 때만 F열을 바꾼다(행 밀림 방지).
function assignSetDue(data) {
  if (String(data.pw||'') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var rowIndex = parseInt(data.rowIndex, 10), due = String(data.due||'').trim();
  if (!rowIndex || rowIndex < 2) return json({ result:'error', message:'잘못된 행입니다.' });
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return json({ result:'error', message:'마감일은 yyyy-MM-dd 형식으로 보내 주세요.' });
  return withLock_(function () {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TAB_ASSIGN);
    if (!sh || rowIndex > sh.getLastRow()) return json({ result:'error', message:'존재하지 않는 행입니다.' });
    var cur = sh.getRange(rowIndex, 2, 1, 2).getValues()[0];
    if (String(cur[0]||'').trim() !== String(data.tool||'').trim() || String(cur[1]||'').trim() !== String(data.item||'').trim())
      return json({ result:'error', message:'목록이 변경되었습니다. 새로고침 후 다시 시도하세요.' });
    sh.getRange(rowIndex, 6).setNumberFormat('@').setValue(due);
    dropTab_(TAB_ASSIGN);
    return json({ result:'success', due: due });
  });
}

/* ===== (5) 시험 등록 =====
 * m.html payload:
 *   { action:'createReport', id, title, scope, review:[문단...],
 *     questions:[{no, group, area(상위), detail(하위), type(객/서술), lv, txt(내용)} ...] }
 * 동작: 같은 ID가 있으면 보고서목록·문항에서 기존 행을 지우고 새로 기록(덮어쓰기).
 */
function createReport(data) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var id = String(data.id || '').trim();
    if (!id) return json({ result:'error', message:'시험 ID가 비어 있습니다.' });

    // 보고서목록 탭 (없으면 생성)
    var listSh = ss.getSheetByName(TAB_LIST);
    if (!listSh) { listSh = ss.insertSheet(TAB_LIST); listSh.appendRow(['ID','제목','총평','시험범위','학교','학년']); }
    ensureHeader_(listSh, 4, '시험범위');     // D열 머리글 보장
    ensureHeader_(listSh, 5, '학교');         // E열 머리글 보장(학생 개별 페이지 매칭)
    ensureHeader_(listSh, 6, '학년');         // F열 머리글 보장

    // 문항 탭 (없으면 생성)
    var itemSh = ss.getSheetByName(TAB_ITEMS);
    if (!itemSh) { itemSh = ss.insertSheet(TAB_ITEMS); itemSh.appendRow(['보고서ID','번호','영역','형식','난도','내용','세부유형','지문그룹','복수선택','배점']); }
    ensureHeader_(itemSh, 7, '세부유형');     // G열 머리글 보장
    ensureHeader_(itemSh, 8, '지문그룹');     // H열 머리글 보장
    ensureHeader_(itemSh, 9, '복수선택');     // I열 머리글 보장(복수 선택 유형 Y/빈칸)
    ensureHeader_(itemSh, 10, '배점');        // J열 머리글 보장(배점 — 복기 점수 자동 계산, 046)

    // 같은 ID 덮어쓰기 (기존 행 제거)
    deleteRowsById_(listSh, 1, id);
    deleteRowsById_(itemSh, 1, id);

    // 총평: 문단 배열을 빈 줄로 이어 한 셀에 저장 (getReport 가 /\n\s*\n/ 로 다시 분리)
    var review = Array.isArray(data.review) ? data.review.join('\n\n') : String(data.review || '');
    var scope  = String(data.scope || '');
    listSh.appendRow([id, String(data.title || ''), review, scope, String(data.school || ''), String(data.grade || '')]);

    // 문항: 한 번에 기록  (A~J = 보고서ID·번호·영역·형식·난도·내용·세부유형·지문그룹·복수선택·배점)
    var qs = data.questions || [];
    if (qs.length) {
      var rows = qs.map(function(q){
        var pts = ptsNum_(q.pts);
        return [
          id, String(q.no||''), String(q.area||''), String(q.type||''),
          String(q.lv||''), String(q.txt||''), String(q.detail||''), String(q.group||''),
          (q.multi === true || q.multi === 'Y' || q.multi === 1) ? 'Y' : '',
          pts > 0 ? pts : ''
        ];
      });
      itemSh.getRange(itemSh.getLastRow()+1, 1, rows.length, 10).setValues(rows);
    }

    // 학생 배정: '배정' 탭에 이 분석지(도구=지필고사 분석지, 항목=시험ID)의 대상 저장.
    // 같은 시험을 다시 등록하면 기존 배정을 지우고 새로 기록(덮어쓰기).
    var assignType = String(data.assignType || '').trim();
    if (assignType) {
      var asSh = ensureAssignSheet_(ss);
      deleteAssignByToolItem_(asSh, ANALYSIS_TOOL, id);
      asSh.appendRow([ new Date(), ANALYSIS_TOOL, id, assignType, String(data.assignTarget || '').trim(), '', '' ]);
      dropTab_(TAB_ASSIGN);
    }
    dropTab_(TAB_LIST); dropTab_(TAB_ITEMS);

    return json({ result:'success', id:id, count:qs.length });
  } catch (err) {
    return json({ result:'error', message:String(err) });
  }
}

/* ===== (10) 지필고사 분석지 배정 관리 ===== analyses.html
 *  setAnalysisAssign   : { pw, id, type, target } → '배정' 탭에 (도구=지필고사 분석지, 항목=id)
 *                        기존 배정을 지우고 새 대상(type/target)으로 저장. type이 비면 배정 해제.
 *  deleteAnalysisAssign: { pw, id } → 해당 분석지의 배정을 모두 제거(전 학생에게서 내림).
 */
function setAnalysisAssign(data) {
  if (String(data.pw||'') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var id = String(data.id||'').trim();
  if (!id) return json({ result:'error', message:'시험 ID가 없습니다.' });
  var type = String(data.type||'').trim();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ensureAssignSheet_(ss);
  deleteAssignByToolItem_(sh, ANALYSIS_TOOL, id);
  if (type) {
    sh.appendRow([ new Date(), ANALYSIS_TOOL, id, type, String(data.target||'').trim(), '', '' ]);
  }
  dropTab_(TAB_ASSIGN);
  return json({ result:'success', id:id });
}

function deleteAnalysisAssign(data) {
  if (String(data.pw||'') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var id = String(data.id||'').trim();
  if (!id) return json({ result:'error', message:'시험 ID가 없습니다.' });
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TAB_ASSIGN);
    if (sh) deleteAssignByToolItem_(sh, ANALYSIS_TOOL, id);
    dropTab_(TAB_ASSIGN);
    return json({ result:'success', id:id });
  });
}

/* ===== (11) 리포트 완전 삭제 ===== analyses.html
 *  { pw, id } → '보고서목록'(리포트) + '문항' + '배정'(지필고사 분석지)에서 이 시험을 모두 제거.
 *  ※ '제출결과'(학생이 이미 낸 복기 기록)는 보존한다 — 실수 삭제 시 학생 기록까지 사라지지 않도록.
 */
function deleteReport(data) {
  if (String(data.pw||'') !== TEACHER_PW) return json({ result:'error', message:'unauthorized' });
  var id = String(data.id||'').trim();
  if (!id) return json({ result:'error', message:'시험 ID가 없습니다.' });
  return withLock_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var listSh = ss.getSheetByName(TAB_LIST);
    var itemSh = ss.getSheetByName(TAB_ITEMS);
    var asgSh  = ss.getSheetByName(TAB_ASSIGN);
    if (listSh) deleteRowsById_(listSh, 1, id);   // 보고서목록 A열=ID
    if (itemSh) deleteRowsById_(itemSh, 1, id);   // 문항 A열=보고서ID
    if (asgSh)  deleteAssignByToolItem_(asgSh, ANALYSIS_TOOL, id);   // 배정 제거
    dropTab_(TAB_LIST); dropTab_(TAB_ITEMS); dropTab_(TAB_ASSIGN);
    return json({ result:'success', id:id });
  }, 20000);   // 탭 3개를 지우므로 넉넉히
}

/** '배정' 탭에서 도구(B)+항목(C)이 일치하는 행을 모두 삭제(헤더 제외, 아래에서 위로). */
function deleteAssignByToolItem_(sheet, tool, item) {
  var last = sheet.getLastRow();
  if (last < 2) return;
  var vals = sheet.getRange(2, 1, last-1, 3).getValues();   // A작성일 B도구 C항목
  for (var r = vals.length-1; r >= 0; r--) {
    if (String(vals[r][1]).trim() === tool && String(vals[r][2]).trim() === item) { sheet.deleteRow(r+2); }
  }
}

/** col열(1-base) 머리글이 비어 있으면 label로 채운다. */
function ensureHeader_(sheet, col, label) {
  var cell = sheet.getRange(1, col);
  if (String(cell.getValue()).trim() === '') { cell.setValue(label); }
}

/** 지정한 열(col)의 값이 id와 같은 모든 행을 삭제(헤더 1행 제외). 아래에서 위로 삭제. */
function deleteRowsById_(sheet, col, id) {
  var last = sheet.getLastRow();
  if (last < 2) return;
  var vals = sheet.getRange(2, col, last-1, 1).getValues();
  for (var r = vals.length-1; r >= 0; r--) {
    if (String(vals[r][0]).trim() === id) { sheet.deleteRow(r+2); }
  }
}

/** 문항 내용(F열)에서 반복 유형을 추린다 — 2회 이상 반복분 빈도순(최대 40),
 *  반복이 하나도 없으면 상위 20개. '<보기>: …' 꼬리표는 떼고 집계. */
function getTxtPatterns() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB_ITEMS);
  var cnt = {};
  if (sh) {
    var v = sh.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      var t = String(v[i][5] || '').split(/\n?\s*[<〈]\s*보기\s*[>〉]\s*:/)[0].trim();
      if (!t) continue;
      cnt[t] = (cnt[t] || 0) + 1;
    }
  }
  var out = Object.keys(cnt).map(function (t) { return { t: t, n: cnt[t] }; });
  out.sort(function (a, b) { return b.n - a.n || a.t.localeCompare(b.t, 'ko'); });
  var rep = out.filter(function (o) { return o.n >= 2; }).slice(0, 40);
  if (!rep.length) rep = out.slice(0, 20);
  return json({ result: 'success', patterns: rep.map(function (o) { return o.t; }) });
}

/** 복수 선택 유형 여부 판정 (Y/1/복수/○ 등은 true). */
/** 배점 칸 → 숫자 (046). 빈 값·글자·음수는 0(미지정). '2.5'·2.5 모두 받는다. */
function ptsNum_(v) {
  var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.]/g, ''));
  return (isNaN(n) || n < 0) ? 0 : n;
}

function isMulti_(v) {
  return /^(y|yes|true|1|복수|○|o)/i.test(String(v == null ? '' : v).trim());
}

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
