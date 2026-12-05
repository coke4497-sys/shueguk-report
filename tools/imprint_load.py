#!/usr/bin/env python3
"""오답각인 리포트 — 반 명단의 H WORK 배정·첫 제출을 단원별로 모아 imprint_reports(100)에 올린다.

  python3 tools/imprint_load.py build <설정.json> <out.json>     # 집계만(올리지 않음) — 반별 수치를 출력
  python3 tools/imprint_load.py put <out.json> [content.json]    # 올리기(content.json 을 주면 개념·OX 줄도)
  python3 tools/imprint_load.py get <set_key> <폴더>             # 올라간 줄 내려받기(content 를 고칠 때)

설정 = tools/data/imprint-*.config.json (반·명단 반ID·단원·기준일). 규칙:
  · 수행률 = 기준일(cut) 전에 배정한 과제 중 낸 과제, 오답률 = 첫 제출에서 틀린 문항 ÷ 채점 문항(서술형 제외).
  · 오류 문항은 뺀다 — 정답 '*'(모두 정답)·교재 원문 err·숨긴 은행 문항.
  · 반 설정 exclude_bank = 그 반 학교 수업에서 다루지 않은 은행 문항(오류 문항처럼 뺀다), content = 그 반만 바꿀 개념
    (concepts_replace {앞글자: 새 문장}).
  · 학생 ↔ 제출은 이름(끝 알파벳 뗌)·학교 줄임 이름이 맞을 때만(학교가 다르면 잇지 않음).
content.json = {"단원": {"concepts": [...], "ox": [[문장, "O"|"X", 해설], ...]}} — 학생이 보는 글이라 저장소에 두지 않는다.
로그인은 클로슈 계정(환경 비밀값 CLOSHU_TOKEN).
"""
import collections
import json
import os
import re
import sys
import urllib.parse
import urllib.request

SB = 'https://bangdbhqpphqqdwcledg.supabase.co'
KEY = 'sb_publishable_dE9d1KIbpgYaQkaS2MSrlg_-7SiRJuT'
T_ID = 'closhu@shueguk.internal'
_tok = None
UNIT_KEYS = [('협상', '화법: 협상'), ('토론', '화법: 토론'), ('문법 요소', '문법 요소'), ('음운', '음운'), ('형태소', '형태소'),
             ('단어 형성', '단어 형성'), ('단어의 짜임', '단어 형성'), ('맞춤법', '한글 맞춤법'), ('국어사', '국어사'),
             ('중세 국어', '국어사'), ('문장', '문장')]


def token():
    global _tok
    if not _tok:
        t = os.environ.get('CLOSHU_TOKEN') or sys.exit('환경 비밀값 CLOSHU_TOKEN 이 없습니다')
        pw = __import__('hashlib').sha256(('shueguk-closhu-sb:' + t).encode()).hexdigest()
        req = urllib.request.Request(SB + '/auth/v1/token?grant_type=password', method='POST',
                                     data=json.dumps({'email': T_ID, 'password': pw}).encode(),
                                     headers={'apikey': KEY, 'Content-Type': 'application/json'})
        _tok = json.load(urllib.request.urlopen(req, timeout=30))['access_token']
    return _tok


def rest(method, path, body=None, prefer=None):
    h = {'apikey': KEY, 'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json'}
    if prefer:
        h['Prefer'] = prefer
    req = urllib.request.Request(SB + '/rest/v1' + path, method=method, headers=h,
                                 data=None if body is None else json.dumps(body).encode())
    raw = urllib.request.urlopen(req, timeout=90).read().decode()
    return json.loads(raw) if raw.strip() else None


def all_rows(path):
    out, off = [], 0
    while True:
        sep = '&' if '?' in path else '?'
        part = rest('GET', path + sep + 'limit=1000&offset=%d' % off)
        out += part
        if len(part) < 1000:
            return out
        off += 1000


def q(v):
    return urllib.parse.quote(v, safe='')


def unit_of(code):
    if '모의 기말' in code:
        return '모의 기말'
    for k, u in UNIT_KEYS:
        if k in code:
            return u
    return '기타'


def base(n):
    return re.sub(r'[A-Z]$', '', n or '')


def plain(tok):
    return re.sub(r'\([^)]*\)', '', tok).strip()


def strip(h):
    if isinstance(h, list):
        h = ' '.join(map(str, h))
    h = re.sub(r'<[^>]+>', ' ', h or '')
    return re.sub(r'\s+', ' ', __import__('html').unescape(h)).strip()


def short(code):
    c = re.sub(r'^SHUEGUK REAL 내신 기출 ', 'REAL ', code)
    c = re.sub(r'\(기본·실력\) |\(기본\) ', '', c)
    return re.sub(r'^(\[\d+\])?Shuefit 문법: ', 'Shuefit ', c)


def gd(g):
    m = re.search(r'(\d)\s*학년|[고중](\d)', g or '')
    return (m.group(1) or m.group(2)) if m else ''


def matches(a, s):
    t, tg = (a.get('type') or '').strip(), (a.get('target') or '').strip()
    if '전체' in t or (t == '' and tg == ''):
        return True
    if '학년' in t:
        mine = gd(s['grade'])
        return any((gd(x) in ('', mine)) and ('중' not in x) == ('고' in s['grade'] or '중' not in s['grade'])
                   for x in re.split(r'[,\n;/·]+', tg) if x.strip())
    for x in [x.strip() for x in re.split(r'[,\n;/·\s]+', tg) if x.strip()]:
        if '|' in x:
            p = x.split('|')
            if p[0] == s['name'] and (len(p) < 2 or not p[1] or p[1][:2] in s['school']):
                return True
        elif x in (s['name'], s['code']):
            return True
    return False


def build(cfg):
    cut, tch = cfg['cut'], cfg['teacher']
    students = all_rows('/students?select=id,name,school,grade,code,enrolled')
    assigns = all_rows("/assignments?tool=eq.H%20WORK&select=seq,date,item,type,target")
    hws = {h['code']: h['data'] for h in all_rows('/hwork_homeworks?teacher=eq.' + q(tch) + '&select=code,data')}
    out = {'set': cfg['set'], 'title': cfg['title'], 'classes': {}, 'students': []}
    bank_ids, src_codes, perq = set(), set(), []
    for cls, cc in cfg['classes'].items():
        row = rest('GET', '/tt_classes?book=eq.' + q(cfg['book']) + '&class_id=eq.' + cc['class_id'] + '&select=roster')
        names = [plain(t) for t in (row[0]['roster'] if row else '').split() if plain(t)]
        subs = all_rows('/hwork_submissions?school=ilike.*' + q(cc['school']) + '*&grade=ilike.*2*&teacher=eq.' + q(tch) +
                        '&select=id,ts,code,school,grade,name,detail,review_at')
        for nm in names:
            st = [s for s in students if s['name'] == nm and cc['school'] in (s['school'] or '')]
            if len(st) != 1:
                print('명단 확인 필요:', cls, nm, len(st))
                continue
            s = st[0]
            asg = {}
            for a in assigns:
                if not matches(a, s):
                    continue
                code = a['item'].split(' / ', 1)[1].strip() if ' / ' in a['item'] else a['item'].strip()
                asg[code] = min(asg.get(code, '9999'), a['date'] or '9999')
            first = {}
            for x in subs:
                if base(x['name']) != base(nm) or (x['name'] != nm and base(x['name']) != x['name']):
                    continue
                if x['code'] not in first or x['ts'] < first[x['code']]['ts']:
                    first[x['code']] = x
            rec = {'name': nm, 'code': s['code'], 'cls': cls,
                   'units': {u: {'asg': 0, 'sub': 0, 'n': 0, 'w': 0, 'fixT': 0, 'fixD': 0} for u in cc['units']},
                   'wrong': {u: [] for u in cc['units']}}
            for code, d in asg.items():
                u = unit_of(code)
                if d >= cut or u not in rec['units']:
                    continue
                rec['units'][u]['asg'] += 1
                x = first.get(code)
                if not x:
                    continue
                rec['units'][u]['sub'] += 1
                bank = (hws.get(code) or {}).get('bank') or {}
                if code.startswith('SHUEGUK'):
                    src_codes.add(code)
                for qn, it in (x['detail'] or {}).items():
                    if it.get('ok') is None or str(it.get('ans', '')).strip() in ('*', '모두 정답'):
                        continue
                    key = ('g', bank[qn]) if qn in bank else ('s', code, qn)
                    if key[0] == 'g':
                        bank_ids.add(bank[qn])
                    perq.append((rec, u, code, qn, key, bool(it['ok']), bool(x.get('review_at'))))
            out['students'].append(rec)
    gb = {}
    ids = sorted(bank_ids)
    for i in range(0, len(ids), 150):
        for r in rest('GET', '/gbank_items?id=in.(' + ','.join(map(str, ids[i:i + 150])) + ')&select=id,html,active'):
            gb[r['id']] = r
    src = {}
    for c in src_codes:
        for r in rest('GET', '/hwork_src_items?code=eq.' + q(c) + '&select=code,no,html,err'):
            src[(r['code'], str(r['no']))] = r
    agg = collections.defaultdict(lambda: {'n': 0, 'w': 0})
    meta = {}
    for rec, u, code, qn, key, okk, done in perq:
        if key[0] == 's' and (src.get((code, qn)) or {}).get('err'):
            continue
        if key[0] == 'g' and gb.get(key[1]) and not gb[key[1]]['active']:
            continue
        if key[0] == 'g' and key[1] in set(cfg['classes'][rec['cls']].get('exclude_bank') or []):
            continue   # 그 반 학교 수업에서 다루지 않은 내용(설정 exclude_note)
        uu = rec['units'][u]
        uu['n'] += 1
        a = agg[(rec['cls'], u, key)]
        a['n'] += 1
        meta[(rec['cls'], u, key)] = (code, qn)
        if not okk:
            uu['w'] += 1
            a['w'] += 1
            rec['wrong'][u].append({'src': short(code), 'q': qn, 'done': done})
    for rec in out['students']:
        for u, L in rec['wrong'].items():
            codes = {(w['src']) for w in L}
            rec['units'][u]['fixT'] = len(codes)
            rec['units'][u]['fixD'] = len({w['src'] for w in L if w['done']})
            L.sort(key=lambda w: (w['src'], int(re.sub(r'\D', '', w['q']) or 0)))
    for cls, cc in cfg['classes'].items():
        tops = {}
        for u in cc['units']:
            L = [(k, v) for k, v in agg.items() if k[0] == cls and k[1] == u and v['w']]
            L.sort(key=lambda kv: (-kv[1]['w'], -kv[1]['w'] / kv[1]['n']))
            tl = []
            for k, v in L[:6]:
                code, qn = meta[k]
                body = strip(gb[k[2][1]]['html']) if k[2][0] == 'g' else strip((src.get((code, qn)) or {}).get('html'))
                stem = body.split('?')[0][:110] + ('?' if '?' in body[:111] else '')
                tl.append({'src': short(code) + ' · ' + qn + '번', 'stem': stem, 'w': v['w'], 'n': v['n']})
            tops[u] = tl
        out['classes'][cls] = {'units': cc['units'], 'tops': tops, 'content': cc.get('content') or {}}
    return out


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'build':
        cfg = json.load(open(sys.argv[2], encoding='utf-8'))
        out = build(cfg)
        json.dump(out, open(sys.argv[3], 'w', encoding='utf-8'), ensure_ascii=False)
        for cls in cfg['classes']:
            S = [s for s in out['students'] if s['cls'] == cls]
            print(cls, len(S), '명')
            for u in cfg['classes'][cls]['units']:
                t = {k: sum(s['units'][u][k] for s in S) for k in ('asg', 'sub', 'n', 'w')}
                print('  %s 수행 %d%% 오답 %d%%' % (u, 100 * t['sub'] // max(t['asg'], 1), 100 * t['w'] // max(t['n'], 1)))
    elif cmd == 'put':
        d = json.load(open(sys.argv[2], encoding='utf-8'))
        st, at = d['set'], __import__('datetime').datetime.now().strftime('%Y-%m-%d')
        rows = []
        if len(sys.argv) > 3:
            c = json.load(open(sys.argv[3], encoding='utf-8'))
            for u, v in c.items():
                if len(v.get('ox', [])) != 15 or any(x[1] not in ('O', 'X') for x in v['ox']):
                    sys.exit('OX 는 단원마다 15문항, 답은 O/X: ' + u)
            rows.append({'key': 'content:' + st, 'set_key': st, 'kind': 'content', 'data': {'title': d['title'], 'units': c}})
        for cls, v in d['classes'].items():
            rows.append({'key': 'class:' + st + ':' + cls, 'set_key': st, 'kind': 'class', 'cls': cls, 'data': v})
        for s in d['students']:
            rows.append({'key': 'student:' + st + ':' + s['code'], 'set_key': st, 'kind': 'student', 'cls': s['cls'],
                         'student_code': s['code'], 'data': {'name': s['name'], 'cls': s['cls'], 'at': at,
                                                             'units': s['units'], 'wrong': s['wrong']}})
        for r in rows:
            r.setdefault('cls', '')
            r.setdefault('student_code', '')
            r['updated_by'] = '클로슈'
        rest('POST', '/imprint_reports?on_conflict=key', rows, 'resolution=merge-duplicates,return=minimal')
        print('올림', len(rows), '줄')
    elif cmd == 'get':
        os.makedirs(sys.argv[3], exist_ok=True)
        rows = rest('GET', '/imprint_reports?set_key=eq.' + q(sys.argv[2]) + '&select=*')
        json.dump(rows, open(os.path.join(sys.argv[3], 'rows.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(len(rows), '줄')
    else:
        print(__doc__)


if __name__ == '__main__':
    main()
