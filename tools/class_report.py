#!/usr/bin/env python3
"""수업 리포트 — 클로슈(클로드 세션)가 학생마다 **수업 한 번에 한 장** 리포트를 쓸 때 쓰는 도구
(2026-09-28 주간 리포트로 시작 → 2026-10-01 수업마다 한 장으로 바꿈, 수파베이스 034·040).

흐름(CLAUDE.md '수업 리포트' 절):
  1) python3 tools/class_report.py pending
       → 리포트 요청(report_status='요청')이 걸린 수업 목록
  2) python3 tools/class_report.py data 내신 n081 2026-09-27 > /tmp/…/data.json
       → 그 수업의 진도·단원·과제 + 출석 기록이 있는 학생마다 출석·태도·코멘트·과제 검사·접근코드
  3) 클로슈가 data.json 을 읽고 학생마다 body 를 쓴 publish.json 을 만든다
       {"book","class_id","ymd","reports":[{"code","body":{attend,attend_note,attitude,summary,units,homework,hw,comment}}],"note"}
  4) python3 tools/class_report.py publish publish.json
       → class_reports 에 저장(같은 수업·학생은 덮어씀) + 그 수업 class_notes 상태 '공개'
     못 쓰는 경우: python3 tools/class_report.py hold 내신 n081 2026-09-27 "이유"
     다시 요청됐는데 바뀐 게 없는 경우: python3 tools/class_report.py same 내신 n081 2026-09-27 ["메모"]
       → 이미 공개된 리포트는 그대로 두고 상태만 '공개'로 되돌린다(이걸 안 하면 버튼이 '기록 완료'에 머문다)

교사 인증은 클로슈 전용 계정(closhu@shueguk.internal, 비밀번호는 CLOSHU_TOKEN 에서)을 쓴다 — 학생 페이지에는 넣지 않는 값.
"""
import datetime as dt
import json
import re
import sys
import urllib.parse
import urllib.request

SB = 'https://bangdbhqpphqqdwcledg.supabase.co'
KEY = 'sb_publishable_dE9d1KIbpgYaQkaS2MSrlg_-7SiRJuT'
T_ID = 'closhu@shueguk.internal'   # 클로슈 전용 계정(2026-11-22 공용 교사 계정 폐지) — 비밀번호는 환경 비밀값 CLOSHU_TOKEN 에서 만든다
T_PW = __import__('hashlib').sha256(('shueguk-closhu-sb:' + (__import__('os').environ.get('CLOSHU_TOKEN') or (_ for _ in ()).throw(SystemExit('환경 비밀값 CLOSHU_TOKEN 이 없습니다 — 클로슈 계정으로 로그인할 수 없어요')))).encode()).hexdigest()
LEFT_RE = re.compile(r'^(퇴원|n|no|off|x|중단|비재원|졸업)$', re.I)
_tok = None


def token():
    global _tok
    if _tok:
        return _tok
    req = urllib.request.Request(SB + '/auth/v1/token?grant_type=password', method='POST',
                                 data=json.dumps({'email': T_ID, 'password': T_PW}).encode(),
                                 headers={'apikey': KEY, 'Content-Type': 'application/json'})
    _tok = json.load(urllib.request.urlopen(req, timeout=30))['access_token']
    return _tok


def rest(method, path, body=None, prefer=None):
    h = {'apikey': KEY, 'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json'}
    if prefer:
        h['Prefer'] = prefer
    if method == 'GET':
        h['Range'] = '0-9999'
    req = urllib.request.Request(SB + '/rest/v1' + path, method=method, headers=h,
                                 data=None if body is None else json.dumps(body).encode())
    raw = urllib.request.urlopen(req, timeout=60).read().decode()
    return json.loads(raw) if raw.strip() else None


def q(v):
    return urllib.parse.quote(str(v), safe='')


def ymd_of(s):
    return dt.date.fromisoformat(str(s)[:10])


def week_wed(d):
    """시간표 규칙: 월~일 달력 주의 수요일(월·화는 다가오는 수요일)"""
    return d - dt.timedelta(days=d.weekday()) + dt.timedelta(days=2)


def plain(nm):
    s = re.sub(r'^\s*\([^)]*\)\s*', '', str(nm or ''))
    return re.sub(r'\(.*\)$', '', s).strip()


def front_school(nm):
    m = re.match(r'^\s*\(([^)]*)\)', str(nm or ''))
    return m.group(1) if m else ''


def note_of(nm):
    m = re.search(r'\((.+)\)\s*$', str(nm or ''))
    return m.group(1) if m else ''


def cmd_pending():
    rows = rest('GET', '/class_notes?report_status=eq.' + q('요청') +
                '&select=book,class_id,ymd,class_name,class_time,teacher,requested_at&order=requested_at')
    print(json.dumps(rows, ensure_ascii=False, indent=1))


def find_student(tok, studs):
    """시간표 이름 → students 한 줄. 정확히 → 끝의 A 떼고 → A 붙여서, 동명이인은 앞 괄호 학교로."""
    if re.search(r'\(([^()]*(입학|예비|미정|입테|상담|체험)[^()]*)\)\s*$', str(tok or '')):
        return []   # 등록 전 학생은 다른 학생과 잇지 않는다(2026-10-24 원장님 "학교가 다른 데이터를 연결하지 마세요")
    p = plain(tok)
    cands = [s for s in studs if s['name'] == p]
    if not cands and p.endswith('A'):
        cands = [s for s in studs if s['name'] == p[:-1]]
    if not cands:
        cands = [s for s in studs if s['name'] == p + 'A']
    sch = front_school(tok)
    if sch:   # 앞 괄호 학교와 다른 학생은 잇지 않는다
        cands = [s for s in cands if str(s['school']).startswith(sch)]
    return cands


DOW = '월화수목금토일'


ALWAYS_REG = re.compile(r'고3|중3|논술')   # 중3·고3은 내신 기간에도 정규 수업(timetable crRuleBook 과 같은 규칙)


def part_of(name, book, ymd=''):
    n = str(name or '').strip()
    # 2026-12-14부터 2027 시간표 — 고3·중3도 정규·내신을 나눈다(2026-12-04 원장님). 그 전 수업만 옛 규칙
    if ALWAYS_REG.search(n) and (ymd or __import__('datetime').date.today().isoformat()) < '2026-12-14':
        return '정규'   # 중3·고3 반 = '정규 수업' 표시
    if book == '내신':
        return '확인' if '확인' in n else '진도'
    m = re.search(r'(가|나|문학|독서)$', re.sub(r'\(.*\)\s*$', '', n).strip())
    return {'문학': '가', '독서': '나'}.get(m.group(1), m.group(1)) if m else ''   # 고3 '문학'=가·'독서'=나 (2026-12-15)


NS_HW_NOTE = '내신대비 기간에는 확인 수업에서 과제 검사를 진행합니다. 이번 정규 수업에서는 과제 기록이 없습니다.'


def ns_hw_skip(part, h):
    """내신 진도 수업은 과제 검사를 하지 않는다(확인 수업에서 — 2026-10-28 원장님). 기록이 없거나 미제출·0점(점수를 하나도 안 매김)이면
    리포트에는 NS_HW_NOTE 로 — 0% 미제출로 나가면 학부모님이 과제를 하나도 안 한 것으로 오해한다(같은 날 원장님 "미리보기에서 안 보여요").
    timetable.html·s.html 의 rcNsNone 과 같은 규칙(고치면 셋 다). 점수를 실제로 매긴 기록은 선생님이 검사한 것이라 그대로."""
    if str(part or '') != '진도':
        return False
    if not h or h.get('none') or h.get('missing'):
        return True
    sc = h.get('scores') if isinstance(h.get('scores'), dict) else None
    if sc is not None:
        return not any(int(v or 0) > 0 for v in sc.values())
    return not any(int((x or {}).get('score') or 0) > 0 for x in (h.get('items') or []))


def roster_has(roster, p):
    for t in str(roster or '').split():
        q_ = plain(t)
        if q_ == p or (q_.endswith('A') and q_[:-1] == p) or q_ == p + 'A':
            return True
    return False


def cmd_data(book, cid, ymd):
    """그 수업 한 번(반·날짜)에 출석 기록이 있는 학생마다 이 수업의 기록을 모은다(040 — 수업마다 리포트 한 장)."""
    d = ymd_of(ymd)
    note = (rest('GET', '/class_notes?book=eq.%s&class_id=eq.%s&ymd=eq.%s&select=*' % (q(book), q(cid), ymd)) or [None])[0]
    if not note:
        sys.exit('수업 기록(class_notes)이 없어요: %s %s %s' % (book, cid, ymd))
    att = rest('GET', '/attendance?date=eq.%s&book=eq.%s&class_id=eq.%s&select=student,status,memo,makeup_plan,makeup_done' % (ymd, q(book), q(cid))) or []
    studs = [s for s in (rest('GET', '/students?select=name,school,grade,code,student_id,enrolled') or [])
             if not LEFT_RE.match(str(s.get('enrolled') or '').strip())]
    hwk = d - dt.timedelta(days=(d.weekday() - 2) % 7)   # 과제 검사 주차 = 가장 최근 수요일(월·화는 지난주)
    hws = rest('GET', '/hwcheck_records?week=eq.%s&class_id=eq.%s&select=*' % (hwk, q(cid))) or []
    hw_by = {h['token']: h for h in hws if h.get('token')}
    prev = rest('GET', '/class_reports?book=eq.%s&class_id=eq.%s&ymd=eq.%s&select=code,body' % (q(book), q(cid), ymd)) or []
    prev_by = {r['code']: r['body'] for r in prev}
    cm = note.get('comments') or {}
    att_map = (cm.get('__태도') or {}) if isinstance(cm.get('__태도'), dict) else {}
    ih_map = cm.get('__개별과제') if isinstance(cm.get('__개별과제'), dict) else {}
    out, seen = [], set()
    for a in att:
        p = plain(a['student'])
        if not p or p in seen:
            continue
        seen.add(p)
        c = find_student(a['student'], studs)
        s = c[0] if len(c) == 1 else None
        h = hw_by.get(s['code']) if s else None
        comment = str(cm.get(p) or '').strip()
        auto = False
        if h and ns_hw_skip(note.get('part'), h):
            h = None   # 진도 수업의 미제출·0점 기록은 검사한 것이 아니다 — hw 없음으로(정해 둔 미제출 코멘트도 안 붙음)
        if not comment and h and h.get('missing'):
            # 전체 미제출인데 코멘트가 비면 정해 둔 문장(원장님 지정 — timetable crMissComment 와 같은 문장, 다듬지 말 것)
            comment, auto = re.sub(r'[A-Z]$', '', p) + ' 친구는 과제 제출을 하지 않았습니다!!!!', True
        hw = None
        if h:
            hw = {k: h.get(k) for k in ('scores', 'pct', 'missing', 'pub', 'max', 'missing_items')}
            if s and stale_zero(h, s, ymd):
                hw['warn'] = STALE_MSG
            hw['checks'] = checks_of(h)   # 과제마다 학습량·채점·학습 분석·오답 분석을 읽기 쉬운 말로(2026-10-01)
        out.append({
            'token': a['student'], 'name': p, 'note': note_of(a['student']),
            'code': s['code'] if s else '', 'match': 'ok' if s else ('동명이인' if len(c) > 1 else '명단에 없음'),
            'attend': {'status': a['status'], 'memo': a['memo'], 'makeup_plan': a['makeup_plan']},
            'attitude': att_map.get(p, ''), 'comment': comment, 'comment_auto': auto,
            # 이 학생만 받은 과제(2026-10-01 '__개별과제') — body.homework = 반 과제 + 이것
            'homework_extra': [t for t in (x.strip() for x in str(ih_map.get(p) or '').split('\n')) if t],
            'hw': hw, 'prev_body': prev_by.get(s['code']) if s else None,
        })
    print(json.dumps({
        'book': book, 'class_id': cid, 'ymd': ymd, 'part': note.get('part', ''), 'cls': note.get('class_name', ''),
        'teacher': note.get('teacher', ''), 'time': note.get('class_time', ''),
        'progress': note.get('progress', ''), 'units': note.get('units') or [],
        'homework': [t for t in (x.strip() for x in str(note.get('homework') or '').split('\n')) if t],
        'students': out,
    }, ensure_ascii=False, indent=1))


DIM_RE = re.compile(r' \((학습량|깊이|채점|학습 분석|오답 분석|수행 평가|주간지 검사)\)$')
LV = ('안함', '일부함', '완벽')
PERF_LV = ('부족', '진행 중', '잘함', '매우 잘함')   # 내신 기간 과제 검사 '수행 평가'(2026-11-08 원장님)
WK_LV = ('노력 필요', '잘함', '매우 잘함')   # 주간지 제출 검사 '주간지 제출 (주간지 검사)'(2026-12-20 원장님) — 안 누르면 missing_items


def item_max(name):
    m = DIM_RE.search(str(name))
    return 6 if not m else (5 if m.group(1) in ('학습량', '깊이') else 3 if m.group(1) == '수행 평가' else 2)


def checks_of(h):
    """과제 검사 한 줄 → [{task, missing, 학습량:'4/5', 채점:'완벽', …}] — 3단계 키가 없으면 '미체크'.
    베낌 의심(class_notes.comments['__베낌'])은 비공개라 여기 넣지 않는다."""
    sc, mi, out, by = h.get('scores') or {}, h.get('missing_items') or [], [], {}
    for k, v in sc.items():
        m = DIM_RE.search(k)
        t = DIM_RE.sub('', k) if m else k
        if t not in by:
            by[t] = {'task': t, 'missing': t in mi or (bool(h.get('missing')) and not mi)}
            out.append(by[t])
        mx, v = item_max(k), max(0, min(item_max(k), int(v or 0)))
        lv = PERF_LV if (m and m.group(1) == '수행 평가') else WK_LV if (m and m.group(1) == '주간지 검사') else LV
        by[t][m.group(1) if m else '점수'] = lv[v] if (mx == 2 or lv is PERF_LV) else '%d/%d' % (v, mx)
    for t in mi:   # 점수 없이 미제출로만 남은 과제(주간지 제출을 안 누름 등)
        if t not in by:
            by[t] = {'task': t, 'missing': True}
            out.append(by[t])
    for c in out:
        if any(d in c for d in ('채점', '학습 분석', '오답 분석', '학습량')):
            for d in ('채점', '학습 분석', '오답 분석'):
                if d not in c and '깊이' not in c:
                    c[d] = '미체크'
    return out


def stale_zero(h, s, ymd=''):
    """업데이트 전 화면이 주간지만 보고 0%로 저장한 기록(2026-12-25) — 미제출은 주간지뿐인데 0%이고, 낸 주간지 H WORK 가 있으면 참."""
    if h.get('pct') != 0 or h.get('missing') or (h.get('missing_items') or []) != ['주간지 제출']:
        return False
    nm, sch = str(s.get('name') or ''), str(s.get('school') or '')
    subs = rest('GET', '/hwork_submissions?select=school,ts&code=ilike.*wkly*&name=eq.%s&limit=200' % q(nm)) or []
    return any(str(x.get('school') or '')[:2] == sch[:2]
               and (not ymd or str(x.get('ts') or '')[:10] < ymd) for x in subs)   # 수업 뒤에 낸 것은 다음 수업 몫 — 수업 전날까지 낸 것만 본다


STALE_MSG = 'H WORK 를 냈는데 0%로 저장된 기록이에요 — 선생님이 수업 기록 화면을 새로고침해 [저장]한 뒤 다시 만들어야 해요'


BODY_KEYS = ('attend', 'attend_note', 'attitude', 'summary', 'units', 'homework', 'hw', 'comment')


def homework_raw(note, name):
    """선생님이 적은 과제 원문 줄 — 반 과제 + 반 전체 검사 과제('__검사과제') + 이 학생만 과제('__개별과제').
    학생 페이지가 과제 검사 항목의 '받은 날'(주차 알약)을 찾는 열쇠다 — body.homework 는 다듬은 문장이라 항목 이름과 글자가 달라서(2026-11-27)."""
    cm = note.get('comments') if isinstance(note.get('comments'), dict) else {}
    def lines(v):
        return [t for t in (x.strip() for x in str(v or '').split('\n')) if t]
    out = lines(note.get('homework')) + lines(cm.get('__검사과제'))
    ih = cm.get('__개별과제') if isinstance(cm.get('__개별과제'), dict) else {}
    base = re.sub(r'[A-Z]$', '', plain(name))
    for k, v in ih.items():
        if re.sub(r'[A-Z]$', '', plain(k)) == base:
            out += lines(v)
    seen, uniq = set(), []
    for t in out:
        if t not in seen:
            seen.add(t); uniq.append(t)
    return uniq
COMMENT_END = re.compile(r'(다|요|죠|까|네)[.!?]+\s*$')
COMMENT_RAW = re.compile(r'(ㅋ|ㅎ|ㅠ|ㅜ|굿\b|\bok\b|\bgood\b|~~|\.\.\.)', re.I)


def comment_problem(c):
    """학생 페이지에 올라갈 코멘트가 완결 문장이 아니면 이유를 돌려준다(빈 값은 통과). 전체 미제출 지정 문구('…않았습니다!!!!')는 끝이 '다!'라 통과."""
    c = c.strip()
    if not c:
        return ''
    if not COMMENT_END.search(c):
        return '완결 문장이 아니에요(끝맺음 없음 — 키워드·메모 그대로)'
    if COMMENT_RAW.search(c):
        return '메모 말투예요(ㅋ·ㅎ·굿·… 같은 표기)'
    return ''
ATTITUDES = ('', '매우 좋음', '좋음', '노력 필요')


def cmd_publish(path):
    pub = json.load(open(path, encoding='utf-8'))
    book, cid, ymd = pub.get('book', ''), str(pub.get('class_id') or '').strip(), str(pub.get('ymd') or '').strip()
    if not book or not cid or not ymd:   # 옛 주간 형식(반ID·날짜 없음)은 학생 화면에 안 나온다 — 042도 DB에서 거절
        sys.exit('book·class_id·ymd 가 모두 있어야 해요 — 수업 한 번에 한 장 형식(CLAUDE.md 수업 리포트 절)으로 써 주세요.')
    d = ymd_of(ymd)
    wed = d - dt.timedelta(days=d.weekday()) + dt.timedelta(days=2)
    note = (rest('GET', '/class_notes?book=eq.%s&class_id=eq.%s&ymd=eq.%s&select=*' % (q(book), q(cid), ymd)) or [None])[0]
    if not note:
        sys.exit('수업 기록(class_notes)이 없어요 — 선생님이 저장한 수업만 공개할 수 있어요.')
    studs = {s['code']: s for s in rest('GET', '/students?select=name,school,code,student_id') if s.get('code')}
    hwk = d - dt.timedelta(days=(d.weekday() - 2) % 7)
    hw_by = {h['token']: h for h in (rest('GET', '/hwcheck_records?week=eq.%s&class_id=eq.%s&select=*' % (hwk, q(cid))) or []) if h.get('token')}
    rows, now = [], dt.datetime.now(dt.timezone.utc).isoformat()
    for r in pub['reports']:
        code = str(r.get('code') or '').strip()
        if code not in studs:
            sys.exit('접근코드가 명단에 없어요: %r (%s)' % (code, r.get('name', '')))
        b = r['body']
        if 'parts' in b or 'comments' in b:   # 2026-10-01 이전 주간 리포트 형식
            sys.exit('옛 주간 리포트 형식(parts·comments)이에요 — origin/main 의 CLAUDE.md 수업 리포트 절대로 body 를 써 주세요: %s' % studs[code]['name'])
        body = {k: b[k] for k in BODY_KEYS if k in b}
        body['homework_raw'] = homework_raw(note, studs[code]['name'])   # 학생 페이지 주차 알약의 열쇠(원문 그대로)
        if '베낌' in json.dumps(body, ensure_ascii=False):   # 비공개 표시가 학생 리포트로 새지 않게
            sys.exit('리포트에 비공개 표시(베낌 의심)가 들어 있어요: %s' % studs[code]['name'])
        for k in ('units', 'homework'):
            if k in body and not isinstance(body[k], list):
                sys.exit('%s 는 목록이어야 해요: %s' % (k, studs[code]['name']))
        if body.get('attitude', '') not in ATTITUDES:
            sys.exit('수업 태도는 매우 좋음/좋음/노력 필요 중 하나여야 해요: %s' % studs[code]['name'])
        hw = body.get('hw')
        if isinstance(hw, dict) and ns_hw_skip(note.get('part'), hw):
            body['hw'] = {'none': True, 'text': NS_HW_NOTE}   # 내신대비 기간 진도 수업은 과제 검사를 하지 않는다 — 기록 없음·미제출·0점 모두 이 안내(2026-10-28 원장님 문장)
            if '하지 않았습니다!!!!' in str(body.get('comment') or ''):
                sys.exit('진도 수업에는 미제출 코멘트를 넣지 않아요(과제 검사는 확인 수업에서) — 코멘트를 비우거나 다른 내용으로: %s' % studs[code]['name'])
        hw, h = body.get('hw'), hw_by.get(code)
        if isinstance(hw, dict) and not hw.get('none') and h:   # 과제 검사 숫자는 저장된 검사 기록 그대로(2026-12-25 — 93%를 50%로, 주간지만 미제출을 전체 미제출로 옮긴 일)
            if stale_zero(h, studs[code], ymd):
                sys.exit('%s: %s' % (STALE_MSG, studs[code]['name']))
            if hw.get('pct') != h.get('pct') or bool(hw.get('missing')) != bool(h.get('missing')):
                sys.exit('과제 검사가 저장된 기록과 달라요: %s — 리포트 %s%%·전체 미제출 %s / 기록 %s%%·전체 미제출 %s' % (
                    studs[code]['name'], hw.get('pct'), bool(hw.get('missing')), h.get('pct'), bool(h.get('missing'))))
        bad = comment_problem(str(body.get('comment') or ''))
        if bad:   # 선생님이 키워드로 적어도 학생 페이지에는 단정하고 예의 바른 문장으로(2026-10-26 원장님)
            sys.exit('코멘트가 %s — 뜻을 살린 존댓말 완결 문장으로 다듬어 주세요: %s 「%s」' % (bad, studs[code]['name'], body.get('comment')))
        rows.append({'week': str(wed), 'book': book, 'class_id': cid, 'ymd': ymd, 'code': code,
                     'student_id': studs[code]['student_id'], 'name': studs[code]['name'],
                     'part': note.get('part', ''), 'class_name': note.get('class_name', ''),
                     'teacher': note.get('teacher', ''), 'class_time': note.get('class_time', ''),
                     'body': body, 'published': True, 'updated_at': now})
    if rows:
        rest('POST', '/class_reports?on_conflict=book,class_id,ymd,code', rows, 'resolution=merge-duplicates,return=minimal')
    rest('PATCH', '/class_notes?id=eq.%s' % note['id'],
         {'report_status': '공개', 'report_note': pub.get('note', ''), 'reported_at': now}, 'return=minimal')
    print('수업 리포트 %d명 공개 — %s %s %s' % (len(rows), book, cid, ymd))


def cmd_same(book, cid, ymd, why=''):
    # 다시 요청됐지만 기록이 바뀌지 않아 새로 쓸 것이 없을 때 — 공개된 리포트가 있어야만 상태를 '공개'로 되돌린다
    flt = 'book=eq.%s&class_id=eq.%s&ymd=eq.%s' % (q(book), q(cid), ymd)
    pub = rest('GET', '/class_reports?select=code&published=is.true&' + flt)
    if not pub:
        sys.exit('공개된 리포트가 없습니다 — data → publish 로 새로 쓰세요')
    now = dt.datetime.now(dt.timezone.utc).isoformat()
    rest('PATCH', '/class_notes?' + flt,
         {'report_status': '공개', 'report_note': why, 'reported_at': now}, 'return=minimal')
    print('기록이 그대로라 공개 상태로 되돌림(리포트 %d명 유지) — %s %s %s' % (len(pub), book, cid, ymd))


def cmd_hold(book, cid, ymd, why):
    rest('PATCH', '/class_notes?book=eq.%s&class_id=eq.%s&ymd=eq.%s' % (q(book), q(cid), ymd),
         {'report_status': '보류', 'report_note': why}, 'return=minimal')
    print('보류 — ' + why)


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[:1] == ['pending']:
        cmd_pending()
    elif a[:1] == ['data'] and len(a) == 4:
        cmd_data(a[1], a[2], a[3])
    elif a[:1] == ['publish'] and len(a) == 2:
        cmd_publish(a[1])
    elif a[:1] == ['same'] and len(a) in (4, 5):
        cmd_same(a[1], a[2], a[3], a[4] if len(a) == 5 else '')
    elif a[:1] == ['hold'] and len(a) == 5:
        cmd_hold(a[1], a[2], a[3], a[4])
    else:
        sys.exit(__doc__)
