#!/usr/bin/env python3
"""공지 등록 → 확인 → 알림톡(전체 재원생) 을 정한 시각에 한 번 진행한다.

  python3 tools/notice_alim.py plan <job.json>   # 읽기만: 받는 인원·건수·문구
  python3 tools/notice_alim.py run  <job.json>   # 공지 등록 뒤 알림톡 발송

허브 alimtalk.html [전체] · 리포트 notice.html 과 같은 규칙이다(같은 번호는 한 통, 접근코드 없으면 제외,
중복 키 'N:날짜|제목'). 다시 돌려도 공지는 하나, 알림톡은 이미 받은 분을 건너뛴다.
job.at(한국 시각) 전이거나 late_min 분 넘게 지났으면 run 을 거절한다. 공지가 안 올라가면 알림톡을 보내지 않는다.
"""
import datetime, json, os, re, sys, time, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import reading_load as R

API = 'https://script.google.com/macros/s/AKfycbzhCncBwn-JlqXARC3wfrWUCuNHzlNK2df0bdhx-w78Xr8mzYUcIYZOJdRi9N4bHtsb/exec'
PW = 'sh'
KST = datetime.timezone(datetime.timedelta(hours=9))
PHONE = {'학생': 'phone_student', '학부모1': 'phone_parent1', '학부모2': 'phone_parent2'}
LEFT = re.compile(r'^(퇴원|n|no|off|x|중단|비재원|졸업)$', re.I)


def now():
    return datetime.datetime.now(KST)


def get(action, **q):
    q.update(action=action, pw=PW, t=int(time.time()))
    for i in range(4):
        try:
            with urllib.request.urlopen(API + '?' + urllib.parse.urlencode(q), timeout=90) as r:
                return json.loads(r.read())
        except Exception:
            if i == 3:
                raise
            time.sleep(5)


def post(body):
    req = urllib.request.Request(API, data=json.dumps(dict(body, pw=PW)).encode(),
                                 headers={'Content-Type': 'text/plain;charset=utf-8'})
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.loads(r.read())


def targets(whos):
    rows = R.rest('GET', '/students?select=name,code,enrolled,phone_student,phone_parent1,phone_parent2&order=seq,id&limit=1000')
    items, seen, nocode, nophone, same, people = [], set(), [], [], 0, 0
    for s in rows:
        if not (s['name'] or '').strip() or LEFT.match((s['enrolled'] or '').strip()):
            continue
        if not s['code']:
            nocode.append(s['name']); continue
        tos = [(w, re.sub(r'\D', '', s[PHONE[w]] or '')) for w in whos]
        tos = [(w, t) for w, t in tos if re.match(r'^01\d{8,9}$', t)]
        if not tos:
            nophone.append(s['name']); continue
        people += 1
        for w, t in tos:
            if t in seen:
                same += 1; continue
            seen.add(t)
            items.append({'student': s['name'], 'to': t, 'who': w, 'code': s['code']})
    return items, people, nocode, nophone, same


def find_notice(job):
    d = get('noticeList')
    if d.get('result') != 'success':
        raise SystemExit('공지 목록을 읽지 못했습니다: %s' % d)
    return next((n for n in d['notices'] if n['title'] == job['notice']['title'] and n['body'].strip() == job['notice']['body'].strip()), None)


def put_notice(job):
    n = find_notice(job)
    if not n:
        try:
            print('공지 등록:', post(dict(action='addNotice', type='전체', target='', hidden=False, **job['notice'])))
        except Exception as e:      # 답만 못 받았을 수 있다 — 아래에서 목록으로 확인
            print('등록 답을 읽지 못함:', e)
        n = find_notice(job)
    if not n:
        raise SystemExit('공지가 올라가지 않아 알림톡을 보내지 않았습니다.')
    if n.get('hidden'):
        raise SystemExit('공지가 숨김 상태라 멈췄습니다.')
    t = urllib.parse.quote(n['title'])
    if not R.rest('GET', '/notices?select=id&title=eq.%s' % t):   # 학생 페이지가 읽는 사본
        R.rest('POST', '/notices', [dict(seq=n['rowIndex'], date=str(n['date']), type=n['type'], target=n['target'],
                                         title=n['title'], body=n['body'], hidden=False)], 'return=minimal')
    assert R.rest('GET', '/notices?select=id&title=eq.%s' % t)
    print('공지 확인:', n['date'], n['title'])


def send(job, items):
    a = job['alim']
    ref = 'N:%s|%s' % (now().strftime('%Y-%m-%d'), a['title'])
    ok, dup, bad = 0, 0, []
    for i in range(0, len(items), 50):
        ch = [dict(student=x['student'], to=x['to'], who=x['who'], cls='공지', date=ref,
                   vars={'학생명': x['student'], '제목': a['title'], '접근코드': x['code']}) for x in items[i:i + 50]]
        for k in range(3):
            try:
                r = post(dict(action='alimSend', kind=a['kind'], by=a['by'], items=ch))
                if r.get('result') != 'success' or not isinstance(r.get('sent'), list):
                    raise ValueError(r.get('message') or r)
                ok += r.get('okCount') or 0
                for x in r['sent']:
                    if x.get('dup'):
                        dup += 1
                    elif not x.get('ok'):
                        bad.append('%s %s (%s)' % (x['student'], x.get('who'), x.get('message')))
                break
            except Exception as e:
                if k == 2:
                    bad.append('%d번째 묶음 %d건 (%s)' % (i // 50 + 1, len(ch), e))
                else:
                    time.sleep(6)
        print('  %d/%d' % (min(i + 50, len(items)), len(items)), flush=True)
    print('보냄 %d · 이미 받음 %d · 실패 %d' % (ok, dup, len(bad)))
    for b in bad:
        print('  실패:', b)


def main():
    cmd, job = sys.argv[1], json.load(open(sys.argv[2]))
    a = job['alim']
    tpl = get('alimConfig')['templates'][a['kind']]
    items, people, nocode, nophone, same = targets(a['whos'])
    print('종류 %s · 준비 %s · 학생 %d명 · %d건 · 같은 번호 생략 %d · 코드 없음 %s · 연락처 없음 %s'
          % (tpl['label'], tpl['ready'], people, len(items), same, nocode, nophone))
    print(tpl['text'].replace('#{제목}', a['title']))
    assert tpl['ready'] and len(a['title']) <= 60
    if cmd == 'plan':
        print('같은 공지가 이미 있음:', bool(find_notice(job)))
        return
    late = (now() - datetime.datetime.strptime(job['at'], '%Y-%m-%d %H:%M').replace(tzinfo=KST)).total_seconds() / 60
    if cmd != 'run' or late < 0 or late > job['late_min']:
        raise SystemExit('정한 시각(%s)이 아니라 멈췄습니다. 지금 %s' % (job['at'], now().strftime('%m-%d %H:%M')))
    put_notice(job)
    send(job, items)


main()
