import json, re, sys, html as H
out_json, html_file = sys.argv[1], sys.argv[2]
raw = open(html_file, encoding='utf-8', errors='replace').read()
raw = re.sub(r'<(script|style)[^>]*>.*?</\1>', ' ', raw, flags=re.S)
T = H.unescape(re.sub(r'<[^>]+>', '', raw)).replace('⁠', '')
T = re.sub(r'\s+', ' ', T)
# T2 = 꺾쇠 낱말(<보기> 등) 뺀 글 + 위치표
TOK = re.compile(r'[<＜][^<>＜＞]{1,25}[>＞]')
T2, pos, ins = [], [], {}   # ins[T2 위치] = 그 앞에 들어갈 꺾쇠 낱말
i = 0
for m in TOK.finditer(T):
    for k in range(i, m.start()): T2.append(T[k]); pos.append(k)
    ins.setdefault(len(T2), []).append(m.group()); i = m.end()
for k in range(i, len(T)): T2.append(T[k]); pos.append(k)
T2 = ''.join(T2)
def nz(s): return re.sub(r'\s+', '', s)
# 공백 없는 T2와 위치표
NS, NSidx = [], []
for k, c in enumerate(T2):
    if not c.isspace(): NS.append(c); NSidx.append(k)
NS = ''.join(NS)
insNS = {}
for k2, toks in ins.items():
    # T2 위치 k2 앞 → NS 위치(그 위치 이후 첫 글자)
    j = next((j for j, v in enumerate(NSidx) if v >= k2), len(NSidx)) if False else None
import bisect
for k2, toks in ins.items():
    insNS.setdefault(bisect.bisect_left(NSidx, k2), []).extend(toks)
def esc(t): return t.replace('<', '&lt;').replace('>', '&gt;').replace('＜', '&lt;').replace('＞', '&gt;')
r = json.load(open(out_json))
fixed = nf = 0; still = []
for p in r:
    for it in p['items']:
        e = it['data']['expl']
        # e 의 글자(태그·엔티티 건너뜀) 목록
        chars = []   # (e 안 위치, 글자)
        k = 0
        while k < len(e):
            if e[k] == '<':
                j = e.find('>', k); k = j + 1; continue
            if e[k] == '&':
                m = re.match(r'&(lt|gt|amp|quot|#\d+);', e[k:])
                if m:
                    ch = H.unescape(m.group()); chars.append((k, ch)); k += len(m.group()); continue
            if not e[k].isspace(): chars.append((k, e[k]))
            k += 1
        s = ''.join(c for _, c in chars)
        if len(s) < 15: continue
        at = NS.find(s)
        if at < 0:
            nf += 1; still.append((p['id'], it['ord'], '해설을 HTML에서 못 찾음')); continue
        adds = []
        for t in range(len(s)):
            if at + t in insNS and t > 0: adds.append((chars[t][0], insNS[at + t]))
        if at + len(s) in insNS: adds.append((len(e), insNS[at + len(s)]))
        if adds:
            for k2, toks in sorted(adds, reverse=True):
                e = e[:k2] + ''.join(esc(x) for x in toks) + e[k2:]
            it['data']['expl'] = e; fixed += 1
json.dump(r, open(out_json, 'w'), ensure_ascii=False)
print('되살린 해설', fixed, '· HTML에서 못 찾음', nf)
for x in still: print(' ', x)
