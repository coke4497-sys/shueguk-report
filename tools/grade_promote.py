#!/usr/bin/env python3
"""재원생 학년 한 칸 올리기 — 2026-12-04 원장님 "12/14부터 학년 승급, 해마다 12월 둘째 주".

  python3 tools/grade_promote.py plan [표.csv]   # 바뀔 학생 목록만 (쓰지 않음)
  python3 tools/grade_promote.py apply [--force] # 원본(수파베이스 students) + 시트 사본(백엔드 studentGradeSet)

- 대상: 재원(enrolled '재원' 또는 빈 값)이고 학년이 '<지금 학년도> 중등|고등 n학년' 인 학생.
  '2026 고등 2학년' → '2027 고등 3학년', '2026 중등 3학년' → '2027 고등 1학년'. 고3·졸업·퇴원·이미 다음 학년도 표기는 그대로.
- 지금 학년도 = 12월 둘째 월요일 전이면 그 해(화면 wtNowYear 와 같은 규칙). apply 는 그날(한국 날짜) 전에는 --force 없이 거절.
- 원본 PATCH 는 grade=eq.<옛 값> 조건이라 두 번 돌려도 한 번만 오른다. 시트 사본도 from 대조.
"""
import csv, datetime, json, os, sys, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gbank_load import rest  # noqa: E402

EXEC = 'https://script.google.com/macros/s/AKfycbzhCncBwn-JlqXARC3wfrWUCuNHzlNK2df0bdhx-w78Xr8mzYUcIYZOJdRi9N4bHtsb/exec'
LEFT = {'퇴원', 'n', 'no', 'off', 'x', '중단', '비재원', '졸업'}
LADDER = ['초등 4학년', '초등 5학년', '초등 6학년', '중등 1학년', '중등 2학년', '중등 3학년', '고등 1학년', '고등 2학년', '고등 3학년']


def kst_today():
    return (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=9)).date()


def second_monday_dec(y):
    d = datetime.date(y, 12, 1)
    return d + datetime.timedelta(days=(7 - d.weekday()) % 7 + 7)


def school_year(day):
    return day.year + 1 if day >= second_monday_dec(day.year) else day.year


def targets(from_year):
    rows, off = [], 0
    while True:
        part = rest('GET', '/students?select=id,code,name,school,grade,enrolled&order=id&limit=1000&offset=%d' % off) or []
        rows += part
        if len(part) < 1000:
            break
        off += 1000
    out = []
    for r in rows:
        if (r.get('enrolled') or '').strip().lower() in LEFT:
            continue
        g = (r.get('grade') or '').strip()
        if not g.startswith('%d ' % from_year):
            continue
        rest_ = g[5:].strip()
        if rest_ not in LADDER or rest_ == LADDER[-1]:
            continue
        new = '%d %s' % (from_year + 1, LADDER[LADDER.index(rest_) + 1])
        out.append(dict(r, new=new))
    return out


def post(body):
    data = json.dumps(body, ensure_ascii=False).encode()
    req = urllib.request.Request(EXEC, data=data, headers={'Content-Type': 'text/plain;charset=utf-8'}, method='POST')
    opener = urllib.request.build_opener(urllib.request.HTTPRedirectHandler())
    return json.loads(opener.open(req, timeout=120).read().decode())


def main():
    a = sys.argv[1:]
    if not a or a[0] not in ('plan', 'apply'):
        raise SystemExit(__doc__)
    today = kst_today()
    switch = second_monday_dec(today.year if today.month == 12 else today.year - 1)
    from_year = switch.year   # 올리기 전 학년도(그 해 12월 둘째 월요일에 바뀜)
    ts = targets(from_year)
    cnt = {}
    for t in ts:
        cnt[(t['grade'], t['new'])] = cnt.get((t['grade'], t['new']), 0) + 1
    print('학년 승급 기준일 %s · 대상 %d명' % (switch, len(ts)))
    for (o, n), c in sorted(cnt.items()):
        print('  %s → %s : %d명' % (o, n, c))
    if a[0] == 'plan':
        if len(a) > 1:
            with open(a[1], 'w', newline='', encoding='utf-8-sig') as f:
                w = csv.writer(f)
                w.writerow(['이름', '학교', '지금 학년', '바뀔 학년', '재원'])
                for t in sorted(ts, key=lambda x: (x['grade'], x['school'] or '', x['name'])):
                    w.writerow([t['name'], t['school'], t['grade'], t['new'], t.get('enrolled') or ''])
            print('표:', a[1])
        return
    if today < switch and '--force' not in a:
        raise SystemExit('%s 전이라 바꾸지 않았습니다(--force 로만).' % switch)
    ok, fail = [], []
    for t in ts:
        try:
            rest('PATCH', '/students?id=eq.%s&grade=eq.%s' % (t['id'], urllib.parse.quote(t['grade'])), {'grade': t['new']}, prefer='return=minimal')
            ok.append(t)
        except Exception as e:  # noqa: BLE001
            fail.append((t['name'], str(e)[:80]))
    print('원본 바꿈 %d명 · 실패 %d' % (len(ok), len(fail)))
    for f in fail:
        print('  실패', f)
    sheet = {'done': 0, 'missing': 0, 'skipped': 0}
    for i in range(0, len(ok), 200):
        items = [{'code': t['code'], 'grade': t['new'], 'from': t['grade']} for t in ok[i:i + 200] if t.get('code')]
        try:
            r = post({'action': 'studentGradeSet', 'pw': 'sh', 'items': items})
        except Exception as e:  # noqa: BLE001
            r = {'result': 'error', 'message': str(e)[:120]}
        if r.get('result') != 'success':
            print('시트 사본 실패:', r.get('message'))
            break
        for k in sheet:
            sheet[k] += len(r.get(k) or [])
    print('시트 사본', sheet)


if __name__ == '__main__':
    main()
