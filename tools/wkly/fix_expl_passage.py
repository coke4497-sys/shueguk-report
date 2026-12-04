# 해설 안의 빈자리(공백 + 조사) 앞뒤 글이 지문·보기 글에 있으면 그 자리의 꺾쇠 낱말을 넣는다
import json, re, sys, html as H
r = json.load(open(sys.argv[1]))
TOK = r'(?:&lt;[^&]{1,20}&gt;|『[^』]{1,20}』)'
n = 0; left = []
for p in r:
    ref = ' '.join(b.get('p', '') for b in p['data']['passage']['blocks'])
    ref_all = ref + ' ' + ' '.join(b.get('p', '') for it in p['items'] for b in it['data'].get('box', []))
    ref_all = re.sub(r'<[^>]+>', '', ref_all)
    for it in p['items']:
        e = it['data']['expl']
        def rep(m):
            global n
            pre, post = m.group(1), m.group(2)
            ctxb = re.sub(r'<[^>]+>', '', e[:m.start(2)])[-8:].strip()
            ctxa = re.sub(r'<[^>]+>', '', e[m.start(2):])[:10]
            cands = set()
            for mm in re.finditer(TOK, ref_all):
                a = ref_all[mm.end():mm.end() + len(ctxa)]
                if a == ctxa: cands.add(mm.group())
            if len(cands) == 1:
                n += 1; return pre + cands.pop() + post
            left.append((p['id'], it['ord'], e[max(0, m.start()-20):m.end()+20].replace('\n', ' '), sorted(cands)))
            return m.group()
        e = re.sub(r'((?:^|[\s(,.\]])) ?(?=(에서|의|와|과|를|을|는|은|에|로|으로)\s)()', lambda m: m.group(), e)  # no-op 자리표
        e2 = re.sub(r'(^|(?<=[\s(,.\]]))()(?=(?:에서|의|와|과|를|을|는|은|에|로|으로|에서는|에는)\s)', rep, e)
        it['data']['expl'] = e2
json.dump(r, open(sys.argv[1], 'w'), ensure_ascii=False)
print('채움', n)
for x in left: print(' 남음', x)
