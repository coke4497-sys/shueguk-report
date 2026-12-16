#!/usr/bin/env python3
"""2027 시간표 개편 — 허브 「2027 전체 시간표 계획」을 실제 시간표(tt_classes)로 옮긴다.
2026-12-04 원장님 결정: 12/14부터 새 반 · 고3·중3도 정규/내신 분리 · 정원 칸 · 지난 데이터는 남김.

  python3 tools/tt_2027_apply.py plan  <백업폴더>            # 무엇이 바뀌는지만 (쓰지 않음)
  python3 tools/tt_2027_apply.py apply <백업폴더> [--force]   # 2026-12-14(한국 날짜)부터만

하는 일(apply):
 1. 지금 tt_classes 를 <백업폴더>/tt_classes_<시각>.json 에 저장.
 2. 지금 반(정규 r### · 내신 n###, 이 주만 w* 제외)마다 tt_log '적용일변경' {end:true, snap} (apply_date 2026-12-14)
    + '반삭제' 기록 뒤 반 행을 지운다 — 12/13까지의 주차별·출석·수강료 화면은 snap 으로 옛 모습 그대로.
 3. 계획 반마다 새 반 행(정규 r109부터 · 내신 n119부터, cap 포함) + '반추가' 기록
    + 숨김 기록 두 줄(2000-01-01 {end} · 2026-12-14 {after:{}}) — 12/13까지의 날짜에는 새 반이 보이지 않는다.
    반 이름: 정규 고3 문학 = '고3 가(화정A)', 독서 = '고3 나(내신확인)'(2026-12-04 원장님). 그 밖은 계획 이름 그대로.
    센터: 민초센터 → '민트초코'(시간표 저장 값), 나머지 그대로.
 4. 명단 이름: 학생정보와 이름·학년(2027)·학교가 하나로 맞으면 그 학생 이름(동명이인 알파벳 포함),
    못 찾으면 '이름(입학예정)'(이미 괄호가 있으면 그대로 — 학생과 잇지 않는 등록 전 표기).
 5. 이어진 학생의 학생정보 정규가/나(class_a/b)·내신진도/확인(naeshin_a/b)을 새 반 '요일+시작'으로.
 6. 시트 사본 '정규시간표'·'내신시간표' 탭을 새 반으로 통째로 바꾼다(백엔드 timetableSaveAll).
 7. 계획 화면에서 기록한 1회 이동(안 메타 once — 2026-12-12 원장님 "2027 시간표에도 주차별 1회이동")을
    새 반 번호로 바꿔 tt_log '1회'로 옮긴다(12/14 뒤 날짜만, 슈국 스케쥴 1회 이동과 같은 줄).
 8. 계획 화면에서 기록한 결석·지각(안 메타 att — 2026-12-12 원장님 "2027 시간표에 주차별 결석 반영")을
    새 반 번호로 바꿔 출석 기록(attendance)으로 옮긴다(12/14 뒤 날짜만, 같은 날·반·학생은 덮어씀).
"""
import datetime, json, os, re, sys, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gbank_load import rest  # noqa: E402

EXEC = 'https://script.google.com/macros/s/AKfycbzhCncBwn-JlqXARC3wfrWUCuNHzlNK2df0bdhx-w78Xr8mzYUcIYZOJdRi9N4bHtsb/exec'
DAY = '2026-12-14'
PLANS = {'정규': '27전체-정규', '내신': '27전체-내신'}
LOC = {'민초센터': '민트초코'}
LEFT = {'퇴원', '졸업', 'n', 'no', 'off', 'x', '중단', '비재원'}
LAD = ['초등 4학년', '초등 5학년', '초등 6학년', '중등 1학년', '중등 2학년', '중등 3학년', '고등 1학년', '고등 2학년', '고등 3학년']
SH = dict(zip(LAD, ['초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3']))
AUTHOR = '클로슈(2027 시간표 개편)'
q = urllib.parse.quote


def kst():
    return datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=9)


def all_rows(path):
    out, off = [], 0
    while True:
        part = rest('GET', path + ('&' if '?' in path else '?') + 'limit=1000&offset=%d' % off) or []
        out += part
        if len(part) < 1000:
            return out
        off += 1000


def g2027(g):
    m = re.match(r'(\d{4}) (.+)', (g or '').strip())
    if not m or m.group(2) not in LAD:
        return ''
    i = LAD.index(m.group(2)) + (2027 - int(m.group(1)))
    return SH[LAD[i]] if 0 <= i < len(LAD) else ''


def snorm(s):
    """학교 이름 표기만 통일한다 — '화정고등학교'→'화정고'. 초·중·고 구분은 남긴다(학교가 다르면 잇지 않는다)."""
    s = re.sub(r'\s+', '', s or '')
    return re.sub(r'(고|중|초)등?학교$', r'\1', s)


def same_school(a, b):
    a, b = snorm(a), snorm(b)
    if not a or not b:
        return False
    if a == b:
        return True
    # 한쪽이 '화정'처럼 초·중·고 없이 적혔을 때만 이름 부분으로 비교한다
    ka, kb = re.search(r'[고중초]$', a), re.search(r'[고중초]$', b)
    if ka and kb:
        return False
    return re.sub(r'[고중초]$', '', a) == re.sub(r'[고중초]$', '', b)


PENDING = re.compile(r'\(([^()]*)\)\s*$')
PENDING_WORD = re.compile(r'입학|예비|미정|입테|상담|체험')


def pending(n):
    """등록 전 표기('김가나(입학예정)')면 참 — 어떤 학생과도 잇지 않는다."""
    m = PENDING.search(n or '')
    return bool(m and PENDING_WORD.search(m.group(1)))


def front_school(n):
    m = re.match(r'\s*\(([^()]+)\)', n or '')
    return m.group(1).strip() if m else ''


def plain(n):
    return re.sub(r'\(.*?\)', '', n or '').strip()


def real_name(c, book):
    n = c.get('name', '')
    if book == '정규' and c.get('grade') == '고3' and c.get('part') in ('문학', '독서'):
        if c['part'] == '독서':
            return '고3 나(내신확인)'
        m = re.match(r'고3\s*([^(]+?)\s*(\(|$)', n)
        tag = (m.group(1).strip() if m else '') or '진도'
        if tag == '문학':
            tag = '진도'
        return '고3 가(%s)' % tag
    return n


def build():
    stu = all_rows('/students?select=id,name,school,grade,enrolled,class_a,class_b,naeshin_a,naeshin_b&order=id')
    by = {}
    for s in stu:
        if (s.get('enrolled') or '').strip().lower() in LEFT:
            continue
        by.setdefault(s['name'].strip(), []).append(s)

    def match(name, school, grade):
        # 등록 전 표기는 잇지 않는다 · 끝 알파벳은 A만 떼고 붙인다(B·C는 다른 학생) · 학교가 다르면 잇지 않는다
        if pending(name):
            return None
        school = front_school(name) or school
        nm = plain(name)
        cands = by.get(nm, []) + ([] if re.search(r'[A-Z]$', nm) else by.get(nm + 'A', []))
        if not cands and nm.endswith('A'):
            cands = by.get(nm[:-1], [])
        cands = [s for s in cands if g2027(s['grade']) == grade]
        if school:
            cands = [s for s in cands if same_school(s['school'], school)]
        return cands[0] if len(cands) == 1 else None

    cur = all_rows('/tt_classes?select=*&order=book,class_id')
    olds = [c for c in cur if not str(c['class_id']).startswith('w')]
    nmax = {'정규': 0, '내신': 0}
    for c in cur:
        m = re.match(r'[rn](\d+)$', c['class_id'])
        if m:
            b = '정규' if c['class_id'][0] == 'r' else '내신'
            nmax[b] = max(nmax[b], int(m.group(1)))
    new, slots, unreg, warn, once, att = [], {}, [], [], [], []
    noclass = []
    for book, plan in PLANS.items():
        cfg = rest('GET', '/tt_plan_config?plan=eq.%s&select=classes,cap' % q(plan))[0]
        dcap = cfg.get('cap') or None
        cls = [c for c in cfg['classes'] if c.get('id') != '__meta']
        meta = next((c for c in cfg['classes'] if c.get('id') == '__meta'), {}) or {}
        tokmap = {}
        sts = [s for s in rest('GET', '/tt_plan_students?plan=eq.%s&select=student,school,ga,na,excluded&limit=3000' % q(plan)) if not s.get('excluded')]
        if book == '내신':
            noclass = sorted(s['student'] for s in sts if not s.get('ga') and not s.get('na'))
        idmap = {}
        pre = 'r' if book == '정규' else 'n'
        for c in sorted(cls, key=lambda x: ('수목금토일월화'.find(x.get('day', '')), x.get('start', ''), x.get('center', ''), x.get('teacher', ''))):
            nmax[book] += 1
            nid = '%s%03d' % (pre, nmax[book])
            idmap[c['id']] = nid
            new.append({'book': book, 'class_id': nid, 'day': c['day'], 'start_time': c['start'], 'end_time': c['end'],
                        'location': LOC.get(c.get('loc') or c.get('center'), c.get('loc') or c.get('center') or ''),
                        'teacher': c.get('teacher', ''), 'name': real_name(c, book), 'cap': c.get('cap') or dcap,
                        '_roster': [], '_grade': c.get('grade', ''), '_part': c.get('part', ''), '_plan': c['id']})
        nb = {n['_plan']: n for n in new if n['book'] == book}
        for s in sts:
            for k in ('ga', 'na'):
                pid = s.get(k)
                if not pid:
                    continue
                n = nb.get(pid)
                if not n:
                    warn.append('%s %s: 반 %s 이 계획에 없음' % (book, s['student'], pid))
                    continue
                hit = match(s['student'], s.get('school'), n['_grade'])
                if hit:
                    tok = hit['name']
                    sl = slots.setdefault(hit['id'], {'name': hit['name']})
                    col = ('class_a' if k == 'ga' else 'class_b') if book == '정규' else ('naeshin_a' if k == 'ga' else 'naeshin_b')
                    sl[col] = n['day'] + n['start_time']
                else:
                    tok = s['student'] if '(' in s['student'] else s['student'] + '(입학예정)'
                    unreg.append((book, s['student'], n['name']))
                if tok not in n['_roster']:
                    n['_roster'].append(tok)
                tokmap.setdefault(s['student'], tok)
        for o in meta.get('once') or []:
            nf, nt = nb.get(o.get('from')), nb.get(o.get('to'))
            if (o.get('ymd') or '') < DAY:
                continue
            if not nf or not nt or o.get('s') not in tokmap:
                warn.append('%s 1회 이동 %s %s: 반이나 학생을 찾지 못해 옮기지 않음' % (book, o.get('s'), o.get('ymd')))
                continue
            once.append({'book': book, 'student': tokmap[o['s']], 'from_class_id': nf['class_id'], 'from_class': nf['name'],
                         'to_class_id': nt['class_id'], 'to_class': nt['name'], 'reason': o.get('reason') or '계획에서 기록한 1회 이동',
                         'apply_date': o['ymd'], 'by': o.get('by') or ''})
        for a in meta.get('att') or []:
            if (a.get('ymd') or '') < DAY:
                continue
            nc = nb.get(a.get('cid'))
            if not nc or a.get('s') not in tokmap or a.get('st') not in ('결석', '지각'):
                warn.append('%s %s %s %s: 반이나 학생을 찾지 못해 옮기지 않음' % (book, a.get('st'), a.get('s'), a.get('ymd')))
                continue
            att.append({'date': a['ymd'], 'book': book, 'class_id': nc['class_id'], 'student': tokmap[a['s']],
                        'status': a['st'], 'memo': a.get('memo') or '', 'author': a.get('by') or AUTHOR, '_cls': nc['name']})
    for n in new:
        n['roster'] = ' '.join(n['_roster'])
    # 미리 알려 주는 확인 세 가지 (2026-12-05 원장님 — 닫은 #767 move_2027.py 에서 옮김)
    def key(t):
        return re.sub(r'A$', '', plain(t))
    newset = {key(t) for n in new for t in n['_roster']}
    gone = {}
    for c in olds:
        for t in (c.get('roster') or '').split():
            if key(t) and key(t) not in newset:
                gone.setdefault(plain(t), []).append(c['name'])
    wk = [c for c in cur if str(c['class_id']).startswith('w') and ('20' + c['class_id'][1:7]) >= DAY.replace('-', '')]
    logs = all_rows('/tt_log?apply_date=gte.%s&kind=in.(%s)&select=id,kind,student,apply_date,to_class,from_class&order=apply_date'
                    % (DAY, ','.join(q(k) for k in ('1회', '주간추가', '주간빼기', '주간반추가', '주간반이동', '주간반보강', '주간반휴강'))))
    chk = {'gone': gone, 'noclass': noclass, 'week': wk, 'logs': logs}
    return olds, new, slots, unreg, warn, stu, chk, once, att


def checks(chk):
    g = chk['gone']
    print('\n[확인 1] 지금 시간표에 있는데 새 시간표에 없는 학생 %d명 — 12/14부터 시간표에서 빠집니다' % len(g))
    for nm in sorted(g):
        print('   - %s (%s)' % (nm, ', '.join(sorted(set(g[nm])))))
    print('[확인 2] 내신 계획에서 반이 없는 학생: %s' % (', '.join(chk['noclass']) or '없음'))
    print('[확인 3] 12/14 뒤로 미리 잡아 둔 \'이 주만\' 기록 — 옛 반을 가리키면 새 반에서 다시 잡아야 합니다')
    for c in chk['week']:
        print('   - 이 주만 반 %s %s %s %s' % (c['class_id'], c['name'], c['day'], c['start_time']))
    for l in chk['logs']:
        print('   - %s %s %s %s→%s (%s)' % (l['apply_date'], l['kind'], l.get('student') or '', l.get('from_class') or '', l.get('to_class') or '', l['id']))
    if not chk['week'] and not chk['logs']:
        print('   - 없음')


def summary(olds, new, slots, unreg, warn):
    print('지금 반(옮기기 전, 이 주만 제외) %d개 → 12/14부터 숨김(snap 기록 뒤 행 삭제)' % len(olds))
    for b in ('정규', '내신'):
        ns = [n for n in new if n['book'] == b]
        print('새 %s 반 %d개 (%s ~ %s), 명단 %d칸' % (b, len(ns), ns[0]['class_id'], ns[-1]['class_id'], sum(len(n['_roster']) for n in ns)))
    print('학생정보 시간 칸 바꿀 학생 %d명' % len(slots))
    print('등록 전 표기로 넣을 이름 %d칸: %s' % (len(unreg), ', '.join(sorted(set(u[1] for u in unreg)))))
    print('정원 없는 반 %d개' % sum(1 for n in new if not n['cap']))
    for w in warn:
        print('확인:', w)


def summary_once(once):
    print('옮길 1회 이동 %d건' % len(once))
    for o in once:
        print('  %s %s %s → %s · %s' % (o['apply_date'], o['student'], o['from_class'], o['to_class'], o['reason']))


def summary_att(att):
    print('옮길 결석·지각 %d건' % len(att))
    for a in att:
        print('  %s %s %s · %s %s' % (a['date'], a['student'], a['_cls'], a['status'], a['memo']))


def post(body):
    req = urllib.request.Request(EXEC, data=json.dumps(body, ensure_ascii=False).encode(),
                                 headers={'Content-Type': 'text/plain;charset=utf-8'}, method='POST')
    return json.loads(urllib.request.urlopen(req, timeout=300).read().decode())


def spec_reason(text, spec):
    return text + '\n#spec ' + json.dumps(spec, ensure_ascii=False)


def log(kind, book, frm='', to='', fcls='', tcls='', reason='', apply=None):
    row = {'at': kst().isoformat(), 'kind': kind, 'book': book, 'student': '', 'from_class_id': frm, 'to_class_id': to,
           'from_class': fcls, 'to_class': tcls, 'reason': reason, 'author': AUTHOR}
    if apply:
        row['apply_date'] = apply
    rest('POST', '/tt_log', row, prefer='return=minimal')


def apply(olds, new, slots, bdir, once=(), att=()):
    stamp = kst().strftime('%Y%m%d-%H%M%S')
    os.makedirs(bdir, exist_ok=True)
    with open(os.path.join(bdir, 'tt_classes_%s.json' % stamp), 'w', encoding='utf-8') as f:
        json.dump({'olds': olds, 'new': new, 'slots': slots}, f, ensure_ascii=False)
    done_old = 0
    for c in olds:
        snap = {'day': c['day'], 'start': c['start_time'], 'end': c['end_time'], 'location': c['location'],
                'teacher': c['teacher'], 'name': c['name'], 'roster': c.get('roster') or ''}
        log('적용일변경', c['book'], c['class_id'], fcls=c['name'],
            reason=spec_reason('2027 시간표 개편 — 12/13까지 수업', {'end': True, 'snap': snap}), apply=DAY)
        log('반삭제', c['book'], c['class_id'], fcls=c['name'], reason='2027 시간표 개편(12/14) · 명단: ' + (c.get('roster') or '')[:400])
        rest('DELETE', '/tt_classes?book=eq.%s&class_id=eq.%s' % (q(c['book']), q(c['class_id'])), prefer='return=minimal')
        done_old += 1
    print('옛 반 숨김·삭제', done_old)
    for n in new:
        row = {k: v for k, v in n.items() if not k.startswith('_')}
        if not row.get('cap'):
            row.pop('cap', None)
        rest('POST', '/tt_classes', row, prefer='return=minimal')
        log('반추가', n['book'], to=n['class_id'], tcls=n['name'], reason='2027 시간표 개편(12/14)')
        log('적용일변경', n['book'], n['class_id'], fcls=n['name'], reason=spec_reason('2027 새 반 — 12/14 전 날짜에는 숨김', {'end': True}), apply='2000-01-01')
        log('적용일변경', n['book'], n['class_id'], fcls=n['name'], reason=spec_reason('2027 새 반 — 12/14부터', {'after': {}}), apply=DAY)
    print('새 반', len(new))
    for sid, sl in slots.items():
        body = {k: v for k, v in sl.items() if k != 'name'}
        rest('PATCH', '/students?id=eq.%s' % sid, body, prefer='return=minimal')
    print('학생정보 시간 칸', len(slots))
    for o in once:
        row = {'at': kst().isoformat(), 'kind': '1회', 'book': o['book'], 'student': o['student'],
               'from_class_id': o['from_class_id'], 'from_class': o['from_class'], 'to_class_id': o['to_class_id'],
               'to_class': o['to_class'], 'reason': o['reason'], 'apply_date': o['apply_date'], 'author': o['by'] or AUTHOR}
        rest('POST', '/tt_log', row, prefer='return=minimal')
    print('1회 이동', len(once))
    for a in att:
        row = {k: v for k, v in a.items() if not k.startswith('_')}
        rest('POST', '/attendance?on_conflict=date,book,class_id,student_plain', row, prefer='resolution=merge-duplicates,return=minimal')
    print('결석·지각', len(att))
    for b in ('정규', '내신'):
        rows = [[n['class_id'], n['day'], n['start_time'], n['end_time'], n['location'], n['teacher'], n['name'], n['roster']]
                for n in new if n['book'] == b]
        try:
            r = post({'action': 'timetableSaveAll', 'pw': 'sh', 'book': b, 'rows': rows})
        except Exception as e:  # noqa: BLE001
            r = {'result': 'error', 'message': str(e)[:120]}
        print('시트 사본', b, r.get('result'), r.get('message', ''))


def main():
    a = sys.argv[1:]
    if len(a) < 2 or a[0] not in ('plan', 'apply'):
        raise SystemExit(__doc__)
    olds, new, slots, unreg, warn, _, chk, once, att = build()
    summary(olds, new, slots, unreg, warn)
    summary_once(once)
    summary_att(att)
    checks(chk)
    if a[0] == 'plan':
        os.makedirs(a[1], exist_ok=True)
        with open(os.path.join(a[1], 'tt_2027_plan.json'), 'w', encoding='utf-8') as f:
            json.dump({'new': new, 'slots': slots, 'unreg': unreg, 'once': once, 'att': att}, f, ensure_ascii=False, indent=1)
        return
    if kst().strftime('%Y-%m-%d') < DAY and '--force' not in a:
        raise SystemExit('%s 전이라 바꾸지 않았습니다(--force 로만).' % DAY)
    apply(olds, new, slots, a[1], once, att)


if __name__ == '__main__':
    main()
