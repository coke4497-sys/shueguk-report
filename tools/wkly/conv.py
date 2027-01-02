import json, re, sys, statistics
src_json, out = sys.argv[1], sys.argv[2]
IMGDIR = sys.argv[3] if len(sys.argv) > 3 else ''   # 그림 폴더 — 〈보기〉의 [그림: 이름] 자리에 넣는다(2026-12-17 고3 2주차)
import os, base64
IMGS = {}; probs = []
def img_block(name):
    fp = os.path.join(IMGDIR, name)
    if not os.path.exists(fp): probs.append('그림 없음: ' + name); return None
    IMGS[name] = base64.b64encode(open(fp, 'rb').read()).decode(); return {'img': name}
def bogi_blocks(bs):   # 글 사이·뒤에 붙은 [그림: 이름]도 그 자리에 그림으로(2027-01-02 고3 3주차)
    out_ = []
    for x in bs:
        for k, part in enumerate(re.split(r'\[그림: ([^\]]+)\]', x)):
            if k % 2:
                b = img_block(part)
                if b: out_.append(b)
            else: out_ += [{'p': esc(y.strip())} for y in part.split('\n') if y.strip()]
    return out_
d = json.load(open(src_json))
GRADE = d['grade']; WEEK = int(re.search(r'\d+', d['week']).group())
TITLE_FIX = {  # 원본 JSON 제목에서 <책 이름>이 지워진 것 — 지문 글로 되살림
    '한비자와 유학자들의 에 대한 이해': '<한비자>와 유학자들의 <노자>에 대한 이해',
    '에 담긴 육가의 사상 / 에 담긴 세종과 편찬자들의 사상': '『신어』에 담긴 육가의 사상 / 『치평요람』에 담긴 세종과 편찬자들의 사상',
}
OK_TAG = re.compile(r'</?(u|b)>')
def esc(t):
    t = t.replace('&', '&amp;')
    out, i = [], 0
    for m in re.finditer(r'<[^<>]*>', t):
        out.append(t[i:m.start()]); g = m.group()
        out.append(g if OK_TAG.fullmatch(g) else g.replace('<', '&lt;').replace('>', '&gt;')); i = m.end()
    out.append(t[i:]); return ''.join(out)
def plain(h):
    import html as H
    return re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', h))).strip()
LAB = re.compile(r'^\(([가-하])\)\s*(.*)$', re.S)
SRC = re.compile(r'^[-－–]\s*(.+)$')
def works_of(title):
    ws = []
    for part in title.split(' / '):
        m = re.match(r'^(.*?)\s+-\s+([^-]+)$', part.strip())
        ws.append({'title': m.group(1).strip(), 'author': m.group(2).strip()} if m else {'title': part.strip(), 'author': ''})
    return ws
def conv_passage(p):
    lit = p['kind'] == '문학'
    raw = []   # (type, value)
    for x in p['paragraphs']:
        if isinstance(x, dict):
            raw.append(('brk', x)); continue
        s = x.strip()
        m = re.fullmatch(r'\[그림: ([^\]]+)\]', s)
        if m:
            b = img_block(m.group(1))
            if b: raw.append(('img', b))
            continue
        m = LAB.match(s)
        if m:
            raw.append(('lab', '(%s)' % m.group(1)))
            if m.group(2): raw.append(('t', m.group(2)))
            continue
        if lit and SRC.match(s) and re.search(r'[<＜「『]', s):
            raw.append(('src', s)); continue
        raw.append(('t', s))
    blocks = []
    if not lit:
        n = 0
        body = [v for k, v in raw if k == 't']; numbered = len(body) > 1 and body[0].startswith('1') and body[1].startswith('2')
        for k, v in raw:
            if k == 'lab': n = 0; blocks.append({'label': v}); continue
            if k == 'img': blocks.append(v); continue
            if k == 'brk':
                n += 1; blocks.append({'bracket': v['bracket'], 'p': esc(' '.join(v['paragraphs']))}); continue
            n += 1
            if numbered and v.startswith(str(n)): v = v[len(str(n)):]   # '51) 눈 굴절력' = 5 + 각주
            b = {'p': esc(v)}
            if re.match(r'^(\d{1,2}\)|\*)\s*\S', v) and len(v) < 200: b['cap'] = True
            blocks.append(b)
        return blocks
    # 문학: 작품 단위(이름표·출처 줄로 끊음)마다 시/산문을 가른다
    segs, cur = [], []
    for k, v in raw:
        if k in ('lab', 'src'):
            if cur: segs.append(('body', cur)); cur = []
            segs.append((k, v))
        else: cur.append((k, v))
    if cur: segs.append(('body', cur))
    for k, v in segs:
        if k == 'lab': blocks.append({'label': v}); continue
        if k == 'src': blocks.append({'p': esc(v), 'src': True}); continue
        lens = [len(x) for t, x in v if t == 't'] + [len(l) for t, x in v if t == 'brk' for l in x['paragraphs']]
        poem = (statistics.median(lens) < 45 if lens else False) if p['field'] not in ('현대소설', '고전소설') else False
        if p['field'] == '현대시': poem = True
        run = []
        def flush():
            if run: blocks.append({'p': '<br>'.join(esc(r) for r in run)}); run.clear()
        for t, x in v:
            if t == 'brk':
                flush(); blocks.append({'bracket': x['bracket'], 'p': ('<br>' if poem else ' ').join(esc(l) for l in x['paragraphs'])}); continue
            if re.fullmatch(r'\d{1,2}', x):
                flush(); blocks.append({'p': x, 'sub': True}); continue
            if poem: run.append(x)
            else: blocks.append({'p': esc(x)})
        flush()
    return blocks
AREA_MAP = {'현대시': '현대시', '현대소설': '현대소설', '고전시가': '고전시가', '고전소설': '고전소설', '수필': '수필', '극': '극'}
res = []; dayn = {}
ak = {a['title']: a['items'] for a in d['answer_key']}
for idx, p in enumerate(d['passages']):
    lit = p['kind'] == '문학'
    title = TITLE_FIX.get(p['title'], p['title'])
    if p['area'] == '수업교재':
        tag = '교재%s' % p['no']; where = '수업교재 %s' % p['no']
    else:
        dn = re.search(r'\d+', p['label']).group(); key = (dn, p['kind']); dayn[key] = dayn.get(key, 0) + 1
        tag = 'D%s%s%d' % (dn, '문' if lit else '독', dayn[key]); where = 'DAY%s %s' % (dn, p['kind'])
    pid = 'wkly-%s-%d-%s' % (GRADE, WEEK, tag)
    blocks = conv_passage(p)
    works = works_of(title) if lit else []
    items = []
    for i, q in enumerate(p['questions']):
        if q['type'] != '객관식' or len(q['choices']) != 5: probs.append('%s %d번: 객관식 5지가 아님' % (pid, q['no']))
        it = {'kind': 'choice', 'stem': esc(q['stem']), 'opts': [esc(c) for c in q['choices']], 'ans': q['answer'].strip(),
              'expl': esc(q['explanation']), 'src': 'WKLY %s %d주차 %d번' % (GRADE, WEEK, q['no'])}
        if q['bogi']:
            it['box'] = [{'label': '〈보기〉'}] + bogi_blocks(q['bogi'])
        items.append({'level': '교과서' if lit else '공통', 'code': '13' if lit else '00',
                      'sec_name': 'WKLY 문항' if lit else '원 기출', 'v': 1, 'ord': i + 1, 'kind': 'choice', 'data': it,
                      'plain': plain(' '.join([it['stem']] + it['opts'] + [b.get('p', '') for b in it.get('box', [])] + [it['ans'], it['expl']]))})
    # 답지 대조
    kk = [a for t, a in ak.items() if t.split(' · ', 1)[-1] in (p['title'], title)]
    if kk:
        got = {x['no']: x['answer'] for x in kk[0]}
        for q in p['questions']:
            if got.get(q['no']) not in (None, q['answer']): probs.append('%s %d번 정답 다름: 문항 %s / 답지 %s' % (pid, q['no'], q['answer'], got[q['no']]))
    if lit:
        area = AREA_MAP.get(p['field'], '갈래 복합')
    else:
        area = {'문법': ''}.get(p['field'], p['field'])
    res.append({'id': pid, 'title': title, 'src': 'WKLY%s-%d' % (GRADE, WEEK),
                'srcname': 'WKLY SHUEGUK %s %d주차 · %s' % (GRADE, WEEK, where), 'kind': 'WKLY', 'area': area, 'grade': GRADE,
                'subject': '문학' if lit else '독서', 'review': '완료', 'uploaded_by': '',
                'data': {'passage': {'blocks': blocks}, 'notes': [], 'analysis': [], 'keys': [], 'works': works,
                         'author': ', '.join(w['author'] for w in works if w['author']),
                         'levels': ['교과서' if lit else '공통'], 'wkly': {'grade': GRADE, 'week': WEEK, 'label': p['label'], 'no': p['no']}},
                'imgs': {k: IMGS[k] for k in IMGS if any(b.get('img') == k for b in blocks) or any(b.get('img') == k for it in items for b in it['data'].get('box', []))}, 'plain': plain(title + ' ' + ' '.join(b.get('p', '') for b in blocks)), 'items': items})
json.dump(res, open(out, 'w'), ensure_ascii=False)
for x in res: print(x['id'], '|', x['subject'], x['area'], '|', x['title'][:40], '| 블록', len(x['data']['passage']['blocks']), '문항', len(x['items']))
print('문제:', probs or '없음')
