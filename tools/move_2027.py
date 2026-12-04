#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
2027 개강 시간표 옮기기 — 허브 '2027 전체 시간표 계획'(tt_plan_config 27전체-정규·27전체-내신 + tt_plan_students)을
슈국 스케쥴(tt_classes)로 옮긴다. (2026-12-04 원장님 "이제 곧 2027 시간표를 슈국 스케쥴이 옮겨야 하는데 준비해줘")

하는 일(apply — 개강일 APPLY_FROM, 기본 2026-12-14):
  ① 지금 반(정규 r###·내신 n###, '이 주만' w… 제외)마다 tt_log '적용일변경' {end, snap}(apply_date = 개강일)을 남기고 반 행을 지운다.
     → 슈국 스케쥴 오늘·주차별·강사 관리·수업 기록 보기·월별 수업 회차는 개강일 전 날짜를 snap(그때 요일·시간·담당·명단)으로 그대로 보여 준다.
  ② 계획의 반마다 새 반 행을 넣는다(정규 r###·내신 n### — 지금 가장 큰 번호 다음부터) + tt_log '적용일변경' {start}(개강일 전에는 없음)
     + tt_log '반추가'. 명단 = 계획의 학생(ga·na 자리) — 이름은 학생정보에 맞춘다(아래 이름 맞추기).
  ③ 학생정보(students) 정규가/나·내신 진도/확인 칸 = 새 반의 '요일+시작'(계획에 있는 재원생만). --sheet 이면 시트 사본(updateStudent)도.
  시트 시간표 사본은 고치지 않는다(원본은 수파베이스 — 일일 점검이 보고만 한다).

이름 맞추기: 계획 이름이 학생정보에 그대로 있으면 그대로, '(입학예정)'·'(신입)'처럼 괄호 표기면 그대로(등록 전 표기 — 학생정보와 잇지 않음),
  그 밖은 끝 알파벳만 다른 학생 중 학교(고/중을 뗀 이름)가 같은 한 명이면 그 이름('이소율' 무원고 → '이소율A'). 못 맞추면 그대로 두고 알린다.

쓰는 법:
  python3 -I tools/move_2027.py plan [--date 2026-12-14]     # 바꿀 것·확인할 것 보고(쓰기 없음)
  python3 -I tools/move_2027.py apply [--date …] [--force] [--sheet]   # 실제 적용(개강일 전에는 --force 없이 거절). 다시 돌려도 남은 것만.
  python3 -I tools/move_2027.py verify [--date …]            # 옛 반이 남았는지·계획 반이 다 들어갔는지(남으면 종료 코드 1)
교사 인증은 tools/class_report.py 의 클로슈 전용 계정(CLOSHU_TOKEN)을 쓴다. 백업은 저장소 밖 .move2027_backup_*.json (커밋 금지 — 학생 이름).
"""
import sys, os, re, json, datetime, argparse, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from class_report import rest, q  # noqa: E402

PLANS = {'정규': '27전체-정규', '내신': '27전체-내신'}
PREFIX = {'정규': 'r', '내신': 'n'}
GA = re.compile(r'^(가|문학|수업|진도)$')
LOC = {'민초센터': '민트초코'}          # 계획 센터 이름 → 시간표 위치 값
CENTER_ORDER = ['본원', '화정센터', '민초센터', '정리정독', '도래울센터']
DAYS = '월화수목금토일'
AUTHOR = '클로슈'
REASON = '2027 개강 시간표로 바꿈 (원장님 지시 12/4)'
ENDPOINT = 'https://script.google.com/macros/s/AKfycbzhCncBwn-JlqXARC3wfrWUCuNHzlNK2df0bdhx-w78Xr8mzYUcIYZOJdRi9N4bHtsb/exec'


def kst_today():
    return (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=9)).date()


def now_iso():
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).strftime('%Y-%m-%dT%H:%M:%SZ')


def mins(t):
    s = str(t or '').strip()
    am, night = s.startswith('오전'), s.startswith('밤')
    p = re.sub(r'^(오전|밤)\s*', '', s).split(':')
    h, m = int(p[0] or 0), int(p[1]) if len(p) > 1 and p[1] else 0
    if am:
        return (0 if h == 12 else h) * 60 + m
    if night:
        return (24 if h == 12 else h + 12) * 60 + m
    if h < 10:
        h += 12
    return h * 60 + m


def plain(n):
    return re.sub(r'\([^)]*\)$', '', re.sub(r'^\s*\([^)]*\)\s*', '', str(n or ''))).strip()


def sch_base(s):
    return re.sub(r'(고등학교|중학교|초등학교|고|중|초)$', '', re.sub(r'\s+', '', str(s or '')))


def all_rows(path):
    out, o = [], 0
    while True:
        r = rest('GET', path + ('&' if '?' in path else '?') + 'limit=1000&offset=%d' % o) or []
        out += r
        if len(r) < 1000:
            return out
        o += 1000


def spec_of(reason):
    head, _, js = str(reason or '').partition('\n#spec ')
    try:
        return json.loads(js) if js else None
    except Exception:
        return None


def load():
    cfg = rest('GET', '/tt_plan_config?plan=in.(%s)&select=plan,classes' % ','.join(q(p) for p in PLANS.values())) or []
    pcls = {}
    for c in cfg:
        bk = [b for b, p in PLANS.items() if p == c['plan']][0]
        pcls[bk] = [x for x in (c.get('classes') or []) if x and x.get('id') and x['id'] != '__meta']
    prow = all_rows('/tt_plan_students?plan=in.(%s)&select=plan,student,school,ga,na,excluded' % ','.join(q(p) for p in PLANS.values()))
    tt = all_rows('/tt_classes?select=*')
    stu = all_rows('/students?select=id,code,name,school,grade,teacher,memo,enrolled,class_a,class_b,naeshin_a,naeshin_b')
    logs = all_rows('/tt_log?kind=eq.%s&select=id,book,from_class_id,apply_date,reason' % q('적용일변경'))
    return pcls, prow, tt, stu, logs


def name_map(prow, stu):
    names = {s['name'] for s in stu}
    by_base = collections.defaultdict(list)
    for s in stu:
        by_base[re.sub(r'[A-Z]$', '', s['name'])].append(s)
    out, notes = {}, []
    for r in prow:
        n = r['student']
        if n in out:
            continue
        if n in names or re.search(r'\(.*\)$', n):
            out[n] = n
            continue
        cands = [s for s in by_base.get(re.sub(r'[A-Z]$', '', n), []) if s['name'] != n]
        if r.get('school'):
            cands = [s for s in cands if sch_base(s['school']) == sch_base(r['school'])]
        if len(cands) == 1:
            out[n] = cands[0]['name']
            notes.append('%s(%s) → %s(%s %s)' % (n, r.get('school') or '학교 없음', cands[0]['name'], cands[0]['school'], cands[0]['grade']))
        else:
            out[n] = n
            notes.append('%s(%s) — 학생정보에서 못 찾음%s · 그대로 넣음' % (n, r.get('school') or '학교 없음', (' (후보 %d명)' % len(cands)) if cands else ''))
    return out, notes


def build(pcls, prow, tt, stu, logs):
    nm, notes = name_map(prow, stu)
    started = {}   # (book, plan id) → 이미 옮긴 새 반 id
    for g in logs:
        sp = spec_of(g.get('reason'))
        if sp and sp.get('start') and sp.get('plan_id'):
            started[(g['book'], sp['plan_id'])] = g['from_class_id']
    have_ids = {(c['book'], c['class_id']) for c in tt}
    nxt = {}
    for bk, p in PREFIX.items():
        nums = [int(c['class_id'][1:]) for c in tt if re.fullmatch(p + r'\d{3,4}', c['class_id'])]
        nums += [int(v[1:]) for (b, _), v in started.items() if b == bk and re.fullmatch(p + r'\d{3,4}', v)]
        nxt[bk] = max(nums or [0]) + 1
    new = []
    for bk in ('정규', '내신'):
        rows = [r for r in prow if r['plan'] == PLANS[bk] and not r.get('excluded')]
        cls = sorted(pcls.get(bk, []), key=lambda x: (CENTER_ORDER.index(x.get('center')) if x.get('center') in CENTER_ORDER else 9,
                                                      x.get('teacher') or '', DAYS.find(x.get('day') or ''), mins(x.get('start'))))
        for x in cls:
            side = 'ga' if GA.match(str(x.get('part') or '')) else 'na'
            members = sorted({nm[r['student']] for r in rows if r.get('ga') == x['id'] or r.get('na') == x['id']}, key=lambda s: s)
            cid = started.get((bk, x['id']))
            if not cid:
                while (bk, PREFIX[bk] + '%03d' % nxt[bk]) in have_ids:
                    nxt[bk] += 1
                cid = PREFIX[bk] + '%03d' % nxt[bk]
                nxt[bk] += 1
            new.append({'book': bk, 'class_id': cid, 'plan_id': x['id'], 'side': side, 'part': x.get('part') or '', 'grade': x.get('grade') or '',
                        'day': x.get('day') or '', 'start_time': x.get('start') or '', 'end_time': x.get('end') or '',
                        'location': LOC.get(x.get('center'), x.get('center') or x.get('loc') or ''), 'teacher': x.get('teacher') or '',
                        'name': x.get('name') or '', 'roster': ' '.join(members), 'done': (bk, x['id']) in started and (bk, cid) in have_ids})
    old = [c for c in tt if not c['class_id'].startswith('w') and not any(n['class_id'] == c['class_id'] and n['book'] == c['book'] for n in new)]
    # 학생정보 시간 칸 — 계획 학생(학생정보에 있는 이름)마다
    slot = lambda c: (c['day'] + c['start_time']) if c else ''
    by_name = {s['name']: s for s in stu}
    stu_up = []
    for s_name in sorted(set(nm.values())):
        s = by_name.get(s_name)
        if not s:
            continue
        pick = {}
        for n in new:
            if s_name in n['roster'].split():
                pick[(n['book'], n['side'])] = n
        want = {'class_a': slot(pick.get(('정규', 'ga'))), 'class_b': slot(pick.get(('정규', 'na'))),
                'naeshin_a': slot(pick.get(('내신', 'ga'))), 'naeshin_b': slot(pick.get(('내신', 'na')))}
        if any((s.get(k) or '') != v for k, v in want.items()):
            stu_up.append((s, want))
    return new, old, stu_up, notes


def report(pcls, prow, tt, stu, logs, date):
    new, old, stu_up, notes = build(pcls, prow, tt, stu, logs)
    print('== 2027 개강 시간표 옮기기 — 개강일 %s (오늘 %s)' % (date, kst_today()))
    for bk in ('정규', '내신'):
        nn = [n for n in new if n['book'] == bk]
        print('  %s: 새 반 %d개 (%s~%s), 학생 자리 %d, 빈 반 %d' % (bk, len(nn), nn[0]['class_id'] if nn else '-', nn[-1]['class_id'] if nn else '-',
              sum(len(n['roster'].split()) for n in nn), sum(1 for n in nn if not n['roster'])))
        print('       지금 반 %d개를 개강일부터 끝냄(지난 날짜는 그대로 보임)' % sum(1 for c in old if c['book'] == bk))
    print('  학생정보 시간 칸 바꿀 학생 %d명' % len(stu_up))
    cur = collections.defaultdict(set)
    for c in old:
        for t in (c.get('roster') or '').split():
            cur[plain(t)].add(c['name'])
    in_new = {plain(t) for n in new for t in n['roster'].split()}
    gone = sorted(n for n in cur if n not in in_new)
    print('\n[확인 1] 지금 시간표에 있는데 개강 시간표에 없는 학생 %d명 — 개강일부터 시간표에서 빠집니다' % len(gone))
    for n in gone:
        print('   - %s (%s)' % (n, ', '.join(sorted(cur[n]))))
    print('\n[확인 2] 이름 맞추기 %d건' % len(notes))
    for t in notes:
        print('   - ' + t)
    empty = [n for n in new if not n['roster']]
    print('\n[확인 3] 학생 없는 반 %d개 (그대로 만듭니다)' % len(empty))
    for n in empty:
        print('   - %s %s %s %s %sT' % (n['book'], n['name'], n['day'], n['start_time'], n['teacher']))
    unknown = [r['student'] for r in prow if r['plan'] == PLANS['내신'] and not r.get('ga') and not r.get('na')]
    if unknown:
        print('\n[확인 4] 내신 계획에서 반이 없는 학생: ' + ', '.join(unknown))
    d = str(date)
    w_after = [c for c in tt if c['class_id'].startswith('w') and ('20' + c['class_id'][1:3] + '-' + c['class_id'][3:5] + '-' + c['class_id'][5:7]) >= d]
    wk = all_rows('/tt_log?apply_date=gte.%s&kind=in.(%s)&select=id,kind,student,from_class_id,to_class_id,from_class,to_class,apply_date' % (d, ','.join(q(k) for k in ['1회', '주간추가', '주간빼기', '주간반이동', '주간반보강', '주간반휴강', '주간반추가'])))
    if w_after or wk:
        print('\n[확인 5] 개강일 뒤로 미리 잡아 둔 \'이 주만\' 기록 — 옛 반을 가리키면 새 반에서 다시 잡아야 합니다')
        for c in w_after:
            print('   - 이 주만 반 %s %s %s %s' % (c['class_id'], c['name'], c['day'], c['start_time']))
        for g in wk:
            print('   - %s %s %s %s→%s (%s)' % (g['apply_date'], g['kind'], g.get('student') or '', g.get('from_class') or g.get('from_class_id') or '',
                                             g.get('to_class') or g.get('to_class_id') or '', g['id']))
    per = rest('GET', '/tt_period?week_wednesday=gte.%s&select=week_wednesday,book,overrides&order=week_wednesday' % d) or []
    print('\n[확인 6] 개강 뒤 슈국 캘린더 기간: ' + (', '.join('%s %s' % (p['week_wednesday'], p['book']) for p in per) or '아직 지정 없음(정규로 봄)'))
    return new, old, stu_up


def legacy_post(body):
    import urllib.request, urllib.error
    class NR(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None
    body = dict(body); body['pw'] = 'sh'
    req = urllib.request.Request(ENDPOINT, method='POST', data=json.dumps(body, ensure_ascii=False).encode(), headers={'Content-Type': 'text/plain;charset=utf-8'})
    try:
        raw = urllib.request.build_opener(NR).open(req, timeout=60).read().decode()
    except urllib.error.HTTPError as e:
        if e.code not in (301, 302, 303, 307):
            raise
        raw = urllib.request.urlopen(e.headers.get('Location'), timeout=60).read().decode()
    try:
        return json.loads(raw)
    except Exception:
        return {'result': 'error', 'message': raw[:200]}


def snap_of(c):
    return {'day': c['day'], 'start': c['start_time'], 'end': c['end_time'], 'location': c['location'], 'teacher': c['teacher'],
            'name': c['name'], 'roster': c.get('roster') or ''}


def apply(date, force, sheet):
    if kst_today() < date and not force:
        print('아직 %s 전입니다(한국 날짜 %s). 미리 적용하려면 --force.' % (date, kst_today())); sys.exit(2)
    pcls, prow, tt, stu, logs = load()
    if not pcls.get('정규'):
        print('계획을 찾지 못했습니다.'); sys.exit(1)
    new, old, stu_up = report(pcls, prow, tt, stu, logs, date)
    bak = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '.move2027_backup_%s.json' % now_iso().replace(':', '')))
    with open(bak, 'w', encoding='utf-8') as f:
        json.dump({'tt_classes': tt, 'students': [s for s, _ in stu_up], 'new': new}, f, ensure_ascii=False, indent=1)
    print('\n백업: %s' % bak)
    d = str(date)
    # ① 지금 반 끝내기
    for c in old:
        rest('POST', '/tt_log', {'at': now_iso(), 'kind': '적용일변경', 'student': '(반 전체)', 'book': c['book'], 'from_class_id': c['class_id'],
                                 'from_class': c['name'], 'to_class_id': '', 'to_class': '', 'apply_date': d, 'author': AUTHOR,
                                 'reason': REASON + ' — 이 반은 %s부터 없음\n#spec %s' % (d, json.dumps({'end': True, 'snap': snap_of(c)}, ensure_ascii=False))},
             prefer='return=minimal')
        res = rest('DELETE', '/tt_classes?book=eq.%s&class_id=eq.%s' % (q(c['book']), q(c['class_id'])), prefer='return=representation')
        print('   %s 끝냄 %s %s %s %s%s' % ('✓' if res else '!', c['book'], c['class_id'], c['name'], c['day'], c['start_time']))
    # ② 새 반
    for n in new:
        if n['done']:
            continue
        row = {k: n[k] for k in ('book', 'class_id', 'day', 'start_time', 'end_time', 'location', 'teacher', 'name', 'roster')}
        res = rest('POST', '/tt_classes', row, prefer='return=representation')
        rest('POST', '/tt_log', {'at': now_iso(), 'kind': '적용일변경', 'student': '(반 전체)', 'book': n['book'], 'from_class_id': n['class_id'],
                                 'from_class': n['name'], 'to_class_id': '', 'to_class': '', 'apply_date': d, 'author': AUTHOR,
                                 'reason': REASON + ' — 이 반은 %s부터\n#spec %s' % (d, json.dumps({'start': True, 'plan': PLANS[n['book']], 'plan_id': n['plan_id']}, ensure_ascii=False))},
             prefer='return=minimal')
        rest('POST', '/tt_log', {'at': now_iso(), 'kind': '반추가', 'student': '(%d명)' % len(n['roster'].split()), 'book': n['book'],
                                 'from_class_id': '', 'from_class': '', 'to_class_id': n['class_id'], 'to_class': n['name'],
                                 'apply_date': None, 'author': AUTHOR, 'reason': REASON}, prefer='return=minimal')
        print('   %s 새 반 %s %s %s %s%s %sT %d명' % ('✓' if res else '!', n['book'], n['class_id'], n['name'], n['day'], n['start_time'], n['teacher'], len(n['roster'].split())))
    # ③ 학생정보
    for s, want in stu_up:
        rest('PATCH', '/students?id=eq.%s' % s['id'], want, prefer='return=minimal')
        if sheet and s.get('code'):
            legacy_post({'action': 'updateStudent', 'code': s['code'], 'school': s['school'] or '', 'grade': s['grade'] or '', 'teacher': s.get('teacher') or '',
                         'memo': s.get('memo') or '', 'classA': want['class_a'], 'classB': want['class_b'], 'progress': want['naeshin_a'], 'checkup': want['naeshin_b']})
    print('   ✓ 학생정보 시간 칸 %d명' % len(stu_up))
    print('적용 끝.')


def verify(date):
    pcls, prow, tt, stu, logs = load()
    new, old, stu_up, _ = build(pcls, prow, tt, stu, logs)
    left_new = [n for n in new if not n['done']]
    print('옛 반 남음 %d · 아직 안 들어간 계획 반 %d · 시간 칸 다른 학생 %d' % (len(old), len(left_new), len(stu_up)))
    sys.exit(1 if old or left_new else 0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['plan', 'apply', 'verify'])
    ap.add_argument('--date', default='2026-12-14')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--sheet', action='store_true')
    a = ap.parse_args()
    date = datetime.date.fromisoformat(a.date)
    if a.cmd == 'plan':
        report(*load(), date)
    elif a.cmd == 'apply':
        apply(date, a.force, a.sheet)
    else:
        verify(date)


if __name__ == '__main__':
    main()
