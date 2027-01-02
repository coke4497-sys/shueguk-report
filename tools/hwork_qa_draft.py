#!/usr/bin/env python3
"""H WORK 질문 답장 초안 — 클로슈 순찰용 (2026-11-24 원장님 "질문에 대한 답을 자동으로 클로슈가 … 답장을 전송하기 전 제가 한번 확인").

  python3 tools/hwork_qa_draft.py feed [--days 30] > feed.json
      답장을 기다리는 학생 질문(그 문항의 마지막 글이 학생, 그 뒤 [잘 고쳤습니다] 없음, 그 글에 쓴 초안 없음)마다
      문제·지문·정답·해설·학생 답·오답하기 기록·대화 + 원장님 답장 예시를 묶어 낸다. 없으면 {"items": []}.
      student.call = 부르는 이름(성 떼고 받침에 맞춘 꼴 — '보검아'·'보검이가'). 한 번 부르고, 첫머리 '보검아,'는 20% 정도만(나머지는 문장 속)
      (2026-12-17 원장님 "정답은 3번입니다. 보검이가 처음 선택한 선지부터 함께 볼게요" · "보검아, 이 문제는~").
  python3 tools/hwork_qa_draft.py put drafts.json
      drafts.json = [{"sub_id", "q", "after_id", "kind": "초안"|"확인 필요", "body", "note"}] → 표 hwork_qa_drafts(리포트 092).
      학생에게는 가지 않는다 — 선생님이 채점·질문 확인 화면(H WORK hwork_result.html)에서 고쳐 [답장 보내기]를 눌러야 간다.
  python3 tools/hwork_qa_draft.py photos <그림 폴더> [--days 30] > photos.json
      학생이 올린 서술형 사진 답안(리포트 100 hwork_answer_photos) 중 아직 첨삭 초안이 없는 문항 — 사진을 <그림 폴더>에
      파일로 내려 두고(Read 로 본다) 문제·예시 답(answer_key)·학생이 적은 글과 함께 낸다. 초안의 after_id 는 -(마지막 사진 id).
      사진 없이 칸에 직접 적은 답(복습 빈칸·백지 테스트)도 함께 — photos 가 빈 item, after_id = -2000000000, student_text 로 평가
      — 학생이 사진을 새로 올리면 새 초안. put 으로 같은 표에 올린다(2026-12-09 원장님 "학생이 올린 사진을 클로슈가 첨삭 —
      확인하고, 순찰 때"). 문항에 mark('count' 맞힌 수 / 'abcf')가 있으면 초안에 "mark"('12/16' 또는 A·B·C·F)를 함께 넣는다
      — 선생님 화면에 '클로슈 제안'으로 보이고, 선생님이 눌러야 검사 기록(hwork_submissions.marks)이 된다.
  python3 tools/hwork_qa_draft.py list
      아직 쓰지 않은 초안.

로그인은 tools/reading_load.py(클로슈 전용 계정 — 환경 비밀값 CLOSHU_TOKEN)를 그대로 쓴다.
"""
import html as H
import json
import os
import re
import sys
import urllib.parse as U
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import reading_load as R  # noqa: E402

KST = timezone(timedelta(hours=9))


def plain(h):
    t = re.sub(r'<br\s*/?>|</p>|</div>|</li>|</tr>', '\n', str(h or ''), flags=re.I)
    t = H.unescape(re.sub(r'<[^>]+>', ' ', t))
    t = re.sub(r'[ \t ]+', ' ', t)
    return re.sub(r'\n\s*\n+', '\n', t).strip()


def q_in(vals):
    return 'in.(' + ','.join('"' + str(v).replace('"', '') + '"' for v in vals) + ')'


def kst(ts):
    try:
        return datetime.fromisoformat(str(ts).replace('Z', '+00:00')).astimezone(KST).strftime('%Y-%m-%d %H:%M')
    except Exception:
        return str(ts or '')


def get_all(path):
    out, off = [], 0
    while True:
        rows = R.rest('GET', path + ('&' if '?' in path else '?') + 'limit=1000&offset=%d' % off) or []
        out += rows
        if len(rows) < 1000:
            return out
        off += 1000


def question_of(sub, q, cache):
    """그 과제 n번의 문제·지문·정답·해설(있는 만큼)."""
    key = (sub['teacher'], sub['code'])
    if key not in cache:
        hw = R.rest('GET', '/hwork_homeworks?select=data&teacher=eq.%s&code=eq.%s&limit=1'
                    % (U.quote(sub['teacher']), U.quote(sub['code']))) or []
        d = (hw[0]['data'] if hw else {}) or {}
        info = {'items': d.get('items') or {}, 'bank': d.get('bank') or {}, 'src': {}, 'gb': {}, 'pas': {}}
        if info['bank']:
            ids = sorted({int(v) for v in info['bank'].values() if str(v).isdigit()})
            if ids:
                for g in R.rest('GET', '/gbank_items?select=id,html,pid,ans,good,bad,area,lvl,src&id=in.(%s)'
                                % ','.join(map(str, ids))) or []:
                    info['gb'][g['id']] = g
                pids = {g['pid'] for g in info['gb'].values() if g.get('pid')}
                if pids:
                    for p in R.rest('GET', '/gbank_passages?select=pid,html&pid=' + U.quote(q_in(pids))) or []:
                        info['pas'][p['pid']] = p['html']
        else:
            rows = R.rest('GET', '/hwork_src_items?select=no,html,pid,ans,type,expl,wrong,err&code=eq.'
                          + U.quote(sub['code'])) or []
            for x in rows:
                info['src'][str(x['no'])] = x
            pids = {x['pid'] for x in rows if x.get('pid')}
            if pids:
                for p in R.rest('GET', '/hwork_src_passages?select=pid,html&pid=' + U.quote(q_in(pids))) or []:
                    info['pas'][p['pid']] = p['html']
        cache[key] = info
    info = cache[key]
    it = info['items'].get(str(q)) or {}
    out = {'type': it.get('type', ''), 'answer_key': it.get('ans', ''), 'source': ''}
    gid = info['bank'].get(str(q))
    if gid is not None and int(gid) in info['gb']:
        g = info['gb'][int(gid)]
        out.update(source='문법 문항 은행 %s (%s·%s · %s)' % (g['id'], g.get('area', ''), g.get('lvl', ''), g.get('src', '')),
                   question=plain(g['html']), passage=plain(info['pas'].get(g.get('pid'), '')),
                   answer=str(g.get('ans', '')), explanation=plain(g.get('good')),
                   wrong_explanations=[plain(b) for b in (g.get('bad') or [])])
    elif str(q) in info['src']:
        x = info['src'][str(q)]
        out.update(source='교재 원문(hwork_src_items)', question=plain(x['html']),
                   passage=plain(info['pas'].get(x.get('pid'), '')), answer=x.get('ans', ''),
                   explanation=x.get('expl') or '', wrong_explanations=[x['wrong']] if x.get('wrong') else [],
                   marked_error=bool(x.get('err')))
    else:
        out.update(question='', passage='', answer=str(it.get('ans', '')), explanation='',
                   note='문제 원문이 DB 에 없는 과제 — 학생 질문·정답만으로 답한다(지어내지 말 것).')
    return out


def style_examples(n=4):
    rows = R.rest('GET', '/hwork_qa?select=name,body,at&who=eq.%s&order=id.desc&limit=80' % U.quote('선생님')) or []
    ex = [r for r in rows if len(r['body'] or '') >= 250 and '수업 시간에 직접 설명' not in r['body']]
    return [{'name': r['name'], 'at': kst(r['at']), 'body': r['body']} for r in ex[:n]]


LAZY_RE = re.compile(r'^(모르겠|몰라|모름|그냥|글쎄|없음|없다|잘\s*모르|아무거나|ㅇ+|ㄴ+|ㅁ+|ㅋ+|ㅎ+|[?？!.·…\-_~ ]+)')


def lazy_text(t):
    """점만 찍기·'모르겠어요'·한두 글자 같은 성의 없는 글인가(2026-12-11 원장님 — 답장에서 짚고 지적한다)."""
    t = re.sub(r'\s+', ' ', str(t or '')).strip()
    if not t:
        return '빈칸'
    core = re.sub(r'[\s.·…,?!~\-_ㅋㅎㅠㅜ]', '', t)
    if len(core) <= 2:
        return '내용 없음(%s)' % t[:10]
    m = LAZY_RE.match(t)
    # 첫 말 뒤에 실제 질문·이유가 이어지면('그냥과 단지의 차이가 뭔가요?'·'없다는 뜻이므로') 성의 없는 글이 아니다(2026-12-16 Codex 검토)
    if m and len(core) <= 12 and len(re.sub(r'[\s.·…,?!~\-_ㅋㅎㅠㅜ]', '', t[m.end():])) <= 4:
        return '모르겠다는 말만(%s)' % t[:20]
    if len(set(core)) <= 2:
        return '같은 글자 반복(%s)' % t[:10]
    return ''


def lazy_of(tries, msgs):
    out = []
    for n, tr in enumerate(tries or [], 1):
        # '정답 이유' 칸은 2026-12-12에 없앴다 — 비어 있어도 학생이 채울 수 없으므로 보지 않는다
        r = lazy_text(tr.get('why_wrong'))
        if r:
            out.append('오답하기 %d번째 틀린 이유: %s' % (n, r))
    for m in msgs:
        if m.get('who') == '학생':
            r = lazy_text(m.get('body'))
            if r:
                out.append('질문 글: %s' % r)
    return out


# 학생 부르는 이름(2026-12-17 원장님 — 초안에 학생 이름을 한 번: "보검이가 처음 선택한 선지부터 함께 볼게요", "보검아, 이 문제는~")
# 성을 떼고(남궁·황보 등 두 글자 성 포함, 두 글자 이름은 그대로), 끝 알파벳(동명이인 표시)·괄호를 뗀 뒤 받침에 맞는 꼴을 붙인다
TWO_SUR = ('남궁', '황보', '제갈', '선우', '독고', '사공', '서문', '동방', '어금')
def call_of(name):
    n = re.sub(r'\([^)]*\)', '', str(name or '')).strip()
    n = re.sub(r'[A-Za-z]+$', '', n).strip()
    if not n or not re.fullmatch(r'[\uAC00-\uD7A3]+', n):
        return {}
    g = n[2:] if len(n) >= 4 and n[:2] in TWO_SUR else (n[1:] if len(n) >= 3 else n)
    bat = (ord(g[-1]) - 0xAC00) % 28 != 0
    return {'이름': g, '부를 때': g + ('아' if bat else '야'), '이/가': g + ('이가' if bat else '가'),
            '은/는': g + ('이는' if bat else '는'), '을/를': g + ('이를' if bat else '를')}


def feed(days=30):
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    qa = get_all('/hwork_qa?select=id,sub_id,q,who,name,body,mine,at&at=gte.%s&order=id' % U.quote(since))
    by = {}
    for m in qa:
        by.setdefault((m['sub_id'], str(m['q'])), []).append(m)
    wait = {k: v for k, v in by.items() if v[-1]['who'] == '학생'}
    if not wait:
        return {'items': []}
    subs = {}
    sids = sorted({k[0] for k in wait})
    for i in range(0, len(sids), 100):
        for s in R.rest('GET', '/hwork_submissions?select=id,name,school,grade,teacher,code,detail,review,checked&id=in.(%s)'
                        % ','.join(map(str, sids[i:i + 100]))) or []:
            subs[s['id']] = s
    done = set()
    try:
        for d in get_all('/hwork_qa_drafts?select=sub_id,q,after_id&sub_id=in.(%s)' % ','.join(map(str, sids))):
            done.add((d['sub_id'], str(d['q']), d['after_id']))
    except Exception as e:  # 092 전
        raise SystemExit('hwork_qa_drafts 표가 없습니다(리포트 마이그레이션 092 적용 전): %s' % e)
    cache, items = {}, []
    for (sid, q), msgs in sorted(wait.items(), key=lambda kv: kv[1][-1]['id']):
        last = msgs[-1]
        s = subs.get(sid)
        if not s or (sid, q, last['id']) in done:
            continue
        chk = ((s.get('checked') or {}).get(q) or {}).get('at')
        if chk and chk >= kst(last['at']):
            continue
        det = (s.get('detail') or {}).get(q) or {}
        rv = (s.get('review') or {}).get(q) or {}
        items.append({
            'sub_id': sid, 'q': q, 'after_id': last['id'],
            'student': {'name': s['name'], 'school': s['school'], 'grade': s['grade'], 'call': call_of(s['name'])},
            'teacher': s['teacher'], 'homework': s['code'],
            'first_answer': {'mine': det.get('mine'), 'ok': det.get('ok'), 'key': det.get('ans')},
            'retry': {'tries': rv.get('tries') or [], 'cleared_at': rv.get('cleared_at'), 'help': rv.get('help')},
            'lazy': lazy_of(rv.get('tries'), msgs),   # 성의 없는 오답·질문 — 답장에서 짚고 무엇을 썼어야 했는지 지적
            'thread': [{'who': m['who'], 'name': m['name'], 'at': kst(m['at']), 'body': m['body'], 'mine_then': m.get('mine') or ''}
                       for m in msgs],
            'item': question_of(s, q, cache),
        })
    return {'items': items, 'style_examples': style_examples() if items else []}


def photos(folder, days=30):
    import base64
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    try:
        ph = get_all('/hwork_answer_photos?select=id,sub_id,q,w,h,created_at&created_at=gte.%s&order=id' % U.quote(since))
    except Exception as e:  # 100 전
        raise SystemExit('hwork_answer_photos 표가 없습니다(리포트 마이그레이션 100 적용 전): %s' % e)
    by = {}
    for x in ph:
        if str(x['q']) == '0':  # 과제 댓글 사진(리포트 124) — 채점·첨삭 대상이 아니다
            continue
        by.setdefault((x['sub_id'], str(x['q'])), []).append(x)
    sids = sorted({k[0] for k in by})
    subs, done = {}, set()
    for i in range(0, len(sids), 100):
        chunk = ','.join(map(str, sids[i:i + 100]))
        for s in R.rest('GET', '/hwork_submissions?select=id,name,school,grade,teacher,code,ts,detail,checked&id=in.(%s)' % chunk) or []:
            subs[s['id']] = s
        for d in R.rest('GET', '/hwork_qa_drafts?select=sub_id,q,after_id&after_id=lt.0&sub_id=in.(%s)' % chunk) or []:
            done.add((d['sub_id'], str(d['q']), d['after_id']))
    os.makedirs(folder, exist_ok=True)
    cache, items = {}, []
    for (sid, q), L in sorted(by.items(), key=lambda kv: kv[1][-1]['id']):
        s = subs.get(sid); last = L[-1]
        if not s or (sid, q, -last['id']) in done:
            continue
        chk = ((s.get('checked') or {}).get(q) or {}).get('at')
        # 확인 시각은 분 단위라 같은 분에 다시 올린 사진은 새 사진으로 본다(빠뜨리느니 한 번 더 보는 쪽 — 2026-12-16 Codex 검토)
        if chk and chk > kst(last['created_at']):
            continue   # 선생님이 사진을 이미 보고 [잘 고쳤습니다]
        files = []
        for x in L:
            row = (R.rest('GET', '/hwork_answer_photos?select=data&id=eq.%d' % x['id']) or [{}])[0]
            m = re.match(r'data:image/(jpeg|png|webp);base64,(.*)$', row.get('data') or '', re.S)
            if not m:
                continue
            f = os.path.join(folder, 'p%d_%s_%d.%s' % (sid, q, x['id'], 'jpg' if m.group(1) == 'jpeg' else m.group(1)))
            open(f, 'wb').write(base64.b64decode(m.group(2)))
            files.append(f)
        det = (s.get('detail') or {}).get(q) or {}
        items.append({'sub_id': sid, 'q': q, 'after_id': -last['id'], 'photos': files,
                      'student': {'name': s['name'], 'school': s['school'], 'grade': s['grade'], 'call': call_of(s['name'])},
                      'teacher': s['teacher'], 'homework': s['code'], 'submitted': s.get('ts'),
                      'student_text': '' if det.get('mine') == '(사진 답안)' else det.get('mine') or '',
                      'item': question_of(s, q, cache),
                      'mark': (cache[(s['teacher'], s['code'])]['items'].get(q) or {}).get('mark') or '',   # count|abcf|'' (리포트 103)
                      'of': (cache[(s['teacher'], s['code'])]['items'].get(q) or {}).get('of') or None})
    items += typed(days, by, cache)
    return {'items': items}


TYPED = -2000000000   # 직접 입력 답 첨삭 초안의 after_id(사진 id 와 겹치지 않는 음수) — H WORK hwork_result.html TYPED 와 같은 값


def typed(days, by, cache):
    """사진 없이 칸에 직접 적은 답(2026-12-10 원장님 "직접 입력한 답도 클로슈가 평가") — 검사 기록(mark)이 있는
    사진 문항인데 사진이 없고 글을 적은 제출. 사진이 있는 문항은 사진 쪽 item(student_text 포함)이 맡는다."""
    since = (datetime.now(timezone.utc) + timedelta(hours=9) - timedelta(days=days)).strftime('%Y-%m-%d')
    subs = get_all('/hwork_submissions?select=id,name,school,grade,teacher,code,ts,detail,checked,marks'
                   '&ts=gte.%s&order=id' % U.quote(since))
    want = []
    for s in subs:
        for q, d in (s.get('detail') or {}).items():
            mine = str((d or {}).get('mine') or '').strip()
            if not mine or mine == '(사진 답안)' or (s['id'], str(q)) in by:
                continue
            if ((s.get('marks') or {}).get(str(q)) or {}).get('v'):
                continue   # 선생님이 이미 검사 기록
            if ((s.get('checked') or {}).get(str(q)) or {}).get('at'):
                continue
            want.append((s, str(q), mine))
    if not want:
        return []
    done = set()
    sids = sorted({w[0]['id'] for w in want})
    for i in range(0, len(sids), 100):
        chunk = ','.join(map(str, sids[i:i + 100]))
        for d in R.rest('GET', '/hwork_qa_drafts?select=sub_id,q&after_id=eq.%d&sub_id=in.(%s)' % (TYPED, chunk)) or []:
            done.add((d['sub_id'], str(d['q'])))
    out = []
    for s, q, mine in want:
        if (s['id'], q) in done:
            continue
        it = question_of(s, q, cache)
        meta = (cache[(s['teacher'], s['code'])]['items'].get(q) or {})
        if not meta.get('mark') or not meta.get('photo'):
            continue   # 검사 기록이 있는 사진 문항(복습 빈칸·백지 테스트)만
        out.append({'sub_id': s['id'], 'q': q, 'after_id': TYPED, 'photos': [],
                    'student': {'name': s['name'], 'school': s['school'], 'grade': s['grade'], 'call': call_of(s['name'])},
                    'teacher': s['teacher'], 'homework': s['code'], 'submitted': s.get('ts'),
                    'student_text': mine, 'item': it, 'mark': meta.get('mark') or '', 'of': meta.get('of') or None})
    return out


# 학년 담당 선생님 — 리포트 111 private.hwork_grade_teachers_ · H WORK hw-teacher.js WKLY_GRADE 와 같은 표(고치면 함께)
GRADE_TEACHERS = {'고3': ['이수경', '배선주', '우현정'], '고2': ['김현지', '김덕기', '이한슬'],
                  '고1': ['김지원', '이승연', '김사명'], '중3': ['이은지', '박예솔'],
                  '중2': ['박예솔'], '중1': ['박예솔']}
# 센터 담당 — 그 센터에서 수업하는 학생만(2026-12-17 원장님 "학생이 수업하는 장소를 보면 구분이 분명합니다")
# · 리포트 119 private.hwork_center_teachers_ · hw-teacher.js CENTER 와 세 벌
CENTER_TEACHERS = {'도래울센터': ['남주혜']}


def _nm(n):
    return re.sub(r'\s', '', re.sub(r'\(.*?\)', '', n or ''))


def _sch(x):
    return re.sub(r'중학교$', '중', re.sub(r'고등학교$', '고', re.sub(r'\s', '', x or '')))


def center_map():
    """'이름|학교' → 센터 담당 선생님. 명단 이름은 학생정보에 꼭 같은 이름이 한 명일 때만 잇는다."""
    locs = ','.join(CENTER_TEACHERS)
    cls = R.rest('GET', '/tt_classes?select=class_id,location,roster&location=in.(%s)&class_id=not.like.w*'
                 % U.quote(locs)) or []
    by = {}
    for x in R.rest('GET', '/students?select=name,school') or []:
        by.setdefault(_nm(x['name']), []).append(x)
    out = {}
    for c in cls:
        for tk in (c.get('roster') or '').split():
            m = by.get(_nm(tk))
            if _nm(tk) and m and len(m) == 1:
                k = _nm(tk) + '|' + _sch(m[0]['school'])
                for n in CENTER_TEACHERS.get(c['location'], []):
                    out.setdefault(k, [])
                    if n not in out[k]:
                        out[k].append(n)
    return out
LADDER = ['초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3']


def grade_key(g, ts):
    """리포트 115 private.hwork_grade_key_ 와 같은 규칙(질문 업무와 같은 담당) — 연도가 붙은 학년은
    (2027 − 그 연도)만큼 옮기고('2026 고등 1학년' → 고2), 12/14 전 제출의 학년은 한 칸 올림. 고치면 115 도 함께."""
    x = re.sub(r'\s', '', g or '')
    m = re.search(r'(초|중|고)[등학교]*([0-9])', x)
    if not m:
        return ''
    k = m.group(1) + m.group(2)
    if re.match(r'^[0-9]{4}', x):
        if k not in LADDER:
            return ''
        i = LADDER.index(k) + (2027 - int(x[:4]))
        return LADDER[i] if 0 <= i < len(LADDER) else ''
    if ts and str(ts)[:10] < '2026-12-14':
        i = LADDER.index(k) if k in LADDER else -1
        return LADDER[i + 1] if 0 <= i < len(LADDER) - 1 else ''
    return k


def tell_teachers(rows):
    """'확인 필요' 초안 — 학년 담당 선생님(없으면 원장님)께 슈톡 알림(2026-12-17 원장님).
    허브 closhu 엣지 함수 say note(CLOSHU_TOKEN), 열쇠로 한 번만. 실패해도 초안은 그대로."""
    tok = os.environ.get('CLOSHU_TOKEN', '')
    if not rows:
        return
    if not tok:
        print('알림: CLOSHU_TOKEN 이 없어 슈톡 알림을 보내지 못했습니다(확인 필요 %d개).' % len(rows))
        return
    import urllib.request
    ids = sorted({x['sub_id'] for x in rows})
    try:
        cmap = center_map()
    except Exception as e:   # 명단을 못 읽으면 학년 담당으로
        print('알림: 센터 명단을 읽지 못했습니다(%s)' % e)
        cmap = {}
    subs = {s['id']: s for s in R.rest('GET', '/hwork_submissions?select=id,name,school,grade,code,ts&id=in.(%s)'
                                         % ','.join(map(str, ids))) or []}
    for x in rows:
        s = subs.get(x['sub_id']) or {}
        gk = grade_key(s.get('grade'), s.get('ts'))
        cen = cmap.get(_nm(s.get('name')) + '|' + _sch(s.get('school')))
        to = cen or list(GRADE_TEACHERS.get(gk) or []) or ['이수경']   # 센터 학생은 그 센터 담당만
        what = '서술형 첨삭' if x['after_id'] < 0 else '질문 답장'
        off = (x.get('note') or '').strip().startswith('문제와 관계없는 글')   # 2026-12-17 원장님 — 문제 말고 다른 이야기
        head, why = (('[H WORK 학생 글 확인]', '문제와 관계없는 글이 질문으로 올라왔어요. 학생 글을 직접 확인해 주세요.') if off else
                     ('[H WORK 확인 필요]', '정보가 부족하거나 확인이 필요해 답장을 완성하지 못했어요. 채점·질문 확인 화면에서 확인해 주세요.'))
        nm = re.sub(r'[A-Za-z]$', '', re.sub(r'\(.*?\)', '', s.get('name') or '').strip())
        text = ('%s %s(%s %s) · %s · %s번 %s\n%s\n%s\n'
                'https://coke4497-sys.github.io/shueguk-h-work/hwork_result.html?sid=%s&q=%s'
                % (head, nm, s.get('school') or '', gk or s.get('grade') or '', s.get('code') or '', x['q'], what,
                   (x.get('note') or '').strip() or '(사유 없음)', why, x['sub_id'], x['q']))[:1500]
        body = {'action': 'say', 'kind': 'note', 'text': text, 'to': to,
                'key': 'hwqa-check:%s:%s:%s' % (x['sub_id'], x['q'], x['after_id'])}
        req = urllib.request.Request('https://bangdbhqpphqqdwcledg.supabase.co/functions/v1/closhu',
                                     data=json.dumps(body).encode(), method='POST',
                                     headers={'Content-Type': 'application/json', 'x-closhu-token': tok})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                r.read()
            print('슈톡 알림: %s %s번 → %s' % (x['sub_id'], x['q'], '·'.join(to)))
        except Exception as e:  # noqa: BLE001
            print('알림: 슈톡 알림 실패 %s %s번 — %s' % (x['sub_id'], x['q'], e))


NAME_HEAD_RATE = 0.2   # 첫머리 '○○아,' 비율(2026-12-19 원장님)
NAME_HEAD_FROM = '2026-12-19T03:00:00'   # 이 규칙 전(전부 '보검아,'로 쓰던 때) 초안은 세지 않는다


def put(path):
    rows = json.load(open(path, encoding='utf-8'))
    out = []
    for r in rows:
        kind = r.get('kind') or '초안'
        if kind not in ('초안', '확인 필요'):
            raise SystemExit('kind 는 초안 / 확인 필요: %r' % kind)
        body = str(r.get('body') or '').strip()
        if not body or len(body) > 5000:
            raise SystemExit('body 가 비었거나 5000자를 넘습니다: %s %s' % (r.get('sub_id'), r.get('q')))
        # 학생은 답장을 클로슈가 쓴다는 것을 모른다(2026-12-17 원장님 "몰라야 해요") — 글에 드러내지 않는다
        if re.search(r'클로슈|클로드|Claude|\bAI\b|인공지능|챗봇|자동(으로)? ?(생성|작성)|초안', body, re.I):
            raise SystemExit('답장 글에 클로슈·AI·자동 생성·초안 같은 말을 쓰지 않습니다(학생은 선생님 답장으로 압니다): %s %s' % (r.get('sub_id'), r.get('q')))
        if '—' in body:
            raise SystemExit('긴 가로줄(—)은 쓰지 않습니다(작업 메모 총평 규칙): %s %s' % (r.get('sub_id'), r.get('q')))
        # 검사 기록 제안(리포트 103, 사진 첨삭만): 문항 정보 mark 'count' → '맞힌 수/전체'(예 '12/16'), 'abcf' → A|B|C|F
        mark = str(r.get('mark') or '').strip().upper()
        if mark and not (re.fullmatch(r'[ABCF]', mark) or re.fullmatch(r'\d{1,3}/\d{1,3}', mark)):
            raise SystemExit('mark 는 A·B·C·F 또는 "맞힌 수/전체": %r' % mark)
        if mark and int(r['after_id']) >= 0:
            raise SystemExit('mark 는 사진 첨삭 초안(after_id 음수)에만: %s %s' % (r.get('sub_id'), r.get('q')))
        row = {'sub_id': int(r['sub_id']), 'q': str(r['q']), 'after_id': int(r['after_id']), 'kind': kind,   # 사진 첨삭 = 음수
               'body': body, 'note': str(r.get('note') or '')[:1000], 'made_by': '클로슈'}
        if mark:
            row['mark'] = mark
        out.append(row)
    if any('mark' in x for x in out):          # 한 번에 넣는 줄은 열쇠가 같아야 한다(PostgREST)
        for x in out:
            x.setdefault('mark', '')
    # 질문 초안(after_id 0 이상)은 학생 이름을 한 번 부른다 — 빠졌으면 알려만 준다(2026-12-17 원장님)
    ids = sorted({x['sub_id'] for x in out if x['after_id'] >= 0})
    if ids:
        nm = {s['id']: s['name'] for s in R.rest('GET', '/hwork_submissions?select=id,name&id=in.(%s)' % ','.join(map(str, ids))) or []}
        for x in out:
            g = call_of(nm.get(x['sub_id'])).get('이름') if x['after_id'] >= 0 else None
            if g and g not in x['body']:
                print('알림: 학생 이름(%s)을 부르지 않은 초안 — %s %s' % (g, x['sub_id'], x['q']))
        # 첫머리 '보검아,'는 섞어 쓰되 20% 정도만(2026-12-19 원장님 "적절하게 섞어서 사용해야 합니다. 20% 정도로")
        # — 이번 묶음 + 최근 3일 질문 초안을 합쳐 넘치면 올리지 않는다(예전 지침의 세션이 전부 '보검아,'로 덮어쓴 일 뒤)
        def head(body, g):
            return bool(g) and bool(re.match(r'\s*' + re.escape(g) + r'[아야]\s*[,.!]', body))
        mine = [x for x in out if x['after_id'] >= 0]
        hit = [x for x in mine if head(x['body'], call_of(nm.get(x['sub_id'])).get('이름'))]
        since = max((datetime.now(timezone.utc) - timedelta(days=3)).strftime('%Y-%m-%dT%H:%M:%S'), NAME_HEAD_FROM)
        keys = {(x['sub_id'], x['q'], x['after_id']) for x in mine}
        old = [r for r in (R.rest('GET', '/hwork_qa_drafts?select=sub_id,q,after_id,body&made_by=eq.%s&after_id=gte.0&created_at=gte.%s'
                                  % (U.quote('클로슈'), since)) or []) if (r['sub_id'], r['q'], r['after_id']) not in keys]
        if old:
            nm2 = {s['id']: s['name'] for s in R.rest('GET', '/hwork_submissions?select=id,name&id=in.(%s)'
                                                    % ','.join(map(str, sorted({r['sub_id'] for r in old})))) or []}
            old_hit = sum(1 for r in old if head(r['body'], call_of(nm2.get(r['sub_id'])).get('이름')))
        else:
            old_hit = 0
        total = len(mine) + len(old)
        allowed = int(total * NAME_HEAD_RATE + 0.5) - old_hit
        # 한 묶음 안에서도 20% — 최근 3일 평균에 여유가 있어도 한 번에 다 이름으로 시작하지 않게
        # (2026-12-20 [전체 답변 생성하기] 처리 세션이 8개를 모두 '호형아,'로 올려 평균 검사를 통과한 일 뒤)
        allowed = min(allowed, int(len(mine) * NAME_HEAD_RATE + 0.5))
        if len(hit) > max(allowed, 0):
            raise SystemExit('학생 이름으로 첫머리를 시작한 초안이 너무 많습니다(%d개 — 이번에 쓸 수 있는 것 %d개, 전체의 20%% 정도). '
                             '나머지는 이름을 문장 속(학생이 고른 답·생각을 다루는 자리)으로 옮기세요: %s'
                             % (len(hit), max(allowed, 0), ', '.join('%s %s' % (x['sub_id'], x['q']) for x in hit)))
    # 첫마디 상투어 — 학생 글의 맥락('아직 이해를 못했어요' 등)과 어긋나기 쉽다(2026-12-17 원장님)
    for x in out:
        # 원장님이 바꾸라고 한 낱말 (2026-12-20 — '가르면 됩니다'→'구분하면 됩니다', '짚은 것처럼'→'생각한 것처럼' · 2026-12-31 '짝짓다'→'연결하다' · 2027-01-02 '대어 보다·맞대다'→'비교하다')
        bad = re.findall(r'가르면|가릅니다|가립니다|가려 보|가려집|짚은|짚어|짚었|짝짓|짝지|짝을 (?:짓|지|이루|이룬|이뤄)|(?<![가-힣])대어 ?(?:보|봅|봐|봤|본)|맞대', x['body'])
        if bad:   # 알림만 내면 그냥 올라가므로(2026-12-20) 올리지 않는다
            raise SystemExit('쓰지 않기로 한 낱말(%s) — 가르다·가리다는 \'구분하다\', 짚다는 \'생각하다·살펴보다\', 짝짓다는 \'연결하다\', 대어 보다·맞대다는 \'비교하다\'로 고쳐 다시 올리세요: %s %s' % (', '.join(sorted(set(bad))), x['sub_id'], x['q']))
        if x['after_id'] >= 0 and re.match(r'\s*(\S+[아야],\s*)?좋은 질문', x['body']):
            print('알림: "좋은 질문" 으로 시작하는 초안 — 학생 글이 정말 질문인지 보고 첫마디를 맥락에 맞게 — %s %s' % (x['sub_id'], x['q']))
    if out:
        got = R.rest('POST', '/hwork_qa_drafts?on_conflict=sub_id,q,after_id', out,
                     prefer='resolution=ignore-duplicates,return=representation') or []
        if len(got) < len(out):   # 같은 질문에 이미 초안이 있으면 덮어쓰지 않는다
            put_keys = {(g['sub_id'], g['q'], g['after_id']) for g in got}
            print('이미 초안이 있어 건너뜀 %d개: %s' % (len(out) - len(got), ', '.join(
                '%s %s' % (x['sub_id'], x['q']) for x in out if (x['sub_id'], x['q'], x['after_id']) not in put_keys)))
        out = [x for x in out if (x['sub_id'], x['q'], x['after_id']) in {(g['sub_id'], g['q'], g['after_id']) for g in got}]
    print('초안 %d개를 올렸습니다.' % len(out))
    tell_teachers([x for x in out if x['kind'] == '확인 필요'])


def lst():
    rows = R.rest('GET', '/hwork_qa_drafts?select=id,sub_id,q,after_id,kind,created_at&used_at=is.null&dismissed_at=is.null&order=id') or []
    for r in rows:
        print(r['id'], r['sub_id'], r['q'] + '번', r['kind'], kst(r['created_at']))
    print('%d개' % len(rows))


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or a[0] not in ('feed', 'put', 'list', 'photos'):
        print(__doc__)
        sys.exit(1)
    if a[0] == 'feed':
        days = int(a[a.index('--days') + 1]) if '--days' in a else 30
        print(json.dumps(feed(days), ensure_ascii=False, indent=1))
    elif a[0] == 'photos':
        days = int(a[a.index('--days') + 1]) if '--days' in a else 30
        print(json.dumps(photos(a[1], days), ensure_ascii=False, indent=1))
    elif a[0] == 'put':
        put(a[1])
    else:
        lst()
