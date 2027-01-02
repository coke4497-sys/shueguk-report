# 사용: python3 -I tools/wkly/conv_wk.py <고1·고2 주간지 표준 JSON> <reading.json> [그림 폴더] [교사용.dc.html]
# WKLY SHUEGUK 고1·고2 n주차(2주차부터) → Shuefit 독서·문학 단원(reading_load 형식)  (2026-12-17 고1·고2 2주차에 처음 씀)
#   · DAY 복습 빈칸 = 절마다 지문 하나(id …-D01문1-k, 번호는 절마다 1부터 — 인쇄 교재와 같게), 빈칸마다 단답(blank)
#   · DAY 백지 테스트 = 서술형 한 문항(예시 답 + 평가 기준) — 글이 있으면 지문으로
#   · DAY03~05 문학·독서 = 지문 + 5지(서술형이면 essay, 답 = 예시 답)
#   · 수업교재 지문은 내지 않는다(1주차와 같음). 문법은 따로(conv_wk_g*.py), 어휘는 슈국 어휘 자료.
#   그림 폴더 = JSON images 의 이름(그림1.png …) 그대로 둔 폴더 — 〈보기〉의 [그림: 이름] 자리에 넣는다.
#   교사용 html = 시의 연 구분(빈 줄)은 JSON 에 없어 html 의 <div class="gap"> 자리로 되살린다(연마다 블록 하나 — '1연·4연'을 묻는 문항).
import json, re, sys, os, base64, statistics, html as H
src, out_r = sys.argv[1], sys.argv[2]
IMGDIR = sys.argv[3] if len(sys.argv) > 3 else ''
d = json.load(open(src))
GAPS = set()
def lkey(x): return re.sub(r'\s+|<[^>]+>', '', H.unescape(re.sub(r'<[^>]+>', '', x)))
if len(sys.argv) > 4:
    hx = open(sys.argv[4], encoding='utf8').read()
    for m in re.finditer(r'<div class="line">((?:(?!</div>).)*)</div><div class="gap"></div>(?=<div class="line">((?:(?!</div>).)*)</div>)', hx):
        GAPS.add((lkey(m.group(1)), lkey(m.group(2))))
GRADE = d['grade']; WEEK = int(re.search(r'\d+', d['week']).group())
OK = re.compile(r'</?(u|b)>')
def esc(t):
    t = t.replace('&', '&amp;'); o, i = [], 0
    for m in re.finditer(r'<[^<>]*>', t):
        o.append(t[i:m.start()]); g = m.group()
        o.append(g if OK.fullmatch(g) else g.replace('<', '&lt;').replace('>', '&gt;')); i = m.end()
    o.append(t[i:]); return ''.join(o)
def plain(h): return re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', h))).strip()
probs, res = [], []
def blks(label):
    return [b for b in d['blocks'] if b['label'] == label]
def unit(pid, subject, title, area, where, blocks, items, works=None, imgs=None):
    lit = subject == '문학'
    lv, code, sec = ('교과서', '13', 'WKLY 문항') if lit else ('공통', '00', '원 기출')
    its = []
    for i, it in enumerate(items):
        its.append({'level': lv, 'code': code, 'sec_name': sec, 'v': 1, 'ord': i + 1, 'kind': it['kind'], 'data': it,
                    'plain': plain(' '.join([it['stem']] + it.get('opts', []) + [b.get('p', '') for b in it.get('box', [])] + [it['ans'], it.get('expl', '')]))})
    works = works or []
    res.append({'id': 'wkly-%s-%d-%s' % (GRADE, WEEK, pid), 'title': title, 'src': 'WKLY%s-%d' % (GRADE, WEEK),
                'srcname': 'WKLY SHUEGUK %s %d주차 · %s' % (GRADE, WEEK, where), 'kind': 'WKLY', 'area': area, 'grade': GRADE,
                'subject': subject, 'review': '완료', 'uploaded_by': '',
                'data': {'passage': {'blocks': blocks}, 'notes': [], 'analysis': [], 'keys': [], 'works': works,
                         'author': ', '.join(w['author'] for w in works if w['author']), 'levels': [lv],
                         'wkly': {'grade': GRADE, 'week': WEEK, 'label': where, 'no': pid}},
                'imgs': imgs or {}, 'plain': plain(title + ' ' + ' '.join(b.get('p', '') for b in blocks)), 'items': its})
def ak_starts(prefix):
    return [a for a in d['answer_key'] if a['title'].startswith(prefix)]

# ── 복습 빈칸 — 절마다 지문 하나 ──
BL = re.compile(r'(\d{1,2})\)\[\[(.+?)\]\]')
INTRO = {'p': '<b>빈칸은 이렇게 채워요</b> 수업 시간에 학습한 내용을 떠올리며 씁니다. 채우지 못한 빈칸은 수업교재를 찾아보며 채우고, 그래도 모르는 빈칸은 선생님께 질문하세요.'}
def blank_units(label, tag, subject, area):
    bs = blks(label)
    if not bs: return
    dn = label[3:5]; where = 'DAY%s %s 빈칸' % (dn, subject)
    secs = [s for s in bs[0]['text'] if not s.startswith('빈칸은 이렇게')]
    akx = ak_starts('DAY %s · %s 복습 빈칸' % (dn, subject))
    exp_secs = [[x.strip() for x in re.split(r'<b>\d+\)</b>', it['explanation']) if x.strip()] for it in (akx[0]['items'] if akx else [])]
    if len(exp_secs) != len(secs): probs.append('%s 답지 절 수 %d / 본문 %d' % (label, len(exp_secs), len(secs)))
    for k, sec in enumerate(secs, 1):
        lines = sec.split('\n'); head = lines[0]
        blocks, items, n = [INTRO, {'sub': True, 'p': '<b>' + esc(head) + '</b>'}], [], 0
        j = 0
        while j < len(lines) - 1:
            j += 1; ln = lines[j]
            if not BL.search(ln) and j + 1 < len(lines) and BL.search(lines[j + 1]) and len(ln) <= 20:
                body = lines[j + 1]; j += 1; hd = ln
            else:
                hd, body = '', ln
            nums = []
            def rep(m):
                nonlocal n
                n += 1
                if int(m.group(1)) != n: probs.append('%s %s 빈칸 번호 %s (기대 %d)' % (label, head, m.group(1), n))
                nums.append((n, m.group(2))); return '\u0001%d\u0002' % n
            raw = BL.sub(rep, body)
            blocks.append({'p': ('<b>' + esc(hd) + '</b> · ' if hd else '') + esc(raw).replace('\u0001', '<b>( ').replace('\u0002', ' )</b>')})
            for no, ans in nums:
                ctx = re.sub('\u0001%d\u0002' % no, '<u>(　　　)</u>', esc(raw))
                ctx = re.sub('\u0001(\\d+)\u0002', lambda m: '( %s )' % m.group(1), ctx)
                items.append({'kind': 'blank', 'stem': '빈칸 %d에 들어갈 말을 쓰시오. <b>[%s%s]</b><br>%s' % (no, esc(head), (' · ' + esc(hd)) if hd else '', ctx),
                              'ans': ans.strip(), 'expl': '', 'src': 'WKLY %s %d주차 %s %d' % (GRADE, WEEK, where, no)})
        if k - 1 < len(exp_secs) and exp_secs[k - 1] != [x['ans'] for x in items]:
            probs.append('%s %s 정답 다름 %s' % (label, head, [(a['ans'], b) for a, b in zip(items, exp_secs[k - 1]) if a['ans'] != b] or (len(items), len(exp_secs[k - 1]))))
        unit('%s-%d' % (tag, k), subject, '빈칸 · ' + head, area, where, blocks, items)

# ── 백지 테스트 ──
LABS = ('과정 · 공통점 · 차이점', '표제 · 부제 만들기', '공통점 · 차이점', '개념 + 예시', '과정 넘버링', '근거 찾기')
CRIT = ('과정 · 양적 관계', '공통점 · 차이점', '표제 · 부제', '예시', '예시 · 한 문단', '예시 · 근거', '한 문단 쓰기', '속성 대비', '유형 판단', '근거 제시', '전개 방식', '판정 기준', '넘버링', '공통점', '차이점', '개념')
def essay_parts(t):
    q, rest = t.split('[[예시 답]]'); q = q.strip(); lab = ''
    for c in LABS:
        if q.startswith('1' + c): lab, q = c, q[len(c) + 1:]
    if not lab: probs.append('백지 테스트 머리 못 읽음: ' + q[:20])
    ex, crit = rest.split('\n평가 기준\n', 1)
    crit, how = crit.split('\n평가 방법\n', 1)
    lines = []
    for c in crit.split('\n'):
        m = re.match(r'^<b>(\d)</b>(.+)$', c)
        if m:
            nm = next((x for x in sorted(CRIT, key=len, reverse=True) if m.group(2).startswith(x)), '')
            if not nm: probs.append('평가 기준 이름 못 읽음: ' + m.group(2)[:20])
            lines.append('%s) %s%s' % (m.group(1), (nm + ' : ') if nm else '', m.group(2)[len(nm):]))
        else: lines.append(c)
    return lab, q.strip(), ex.strip() + '\n\n[평가 기준]\n' + '\n'.join(lines) + '\n\n[평가 방법] ' + how.strip()
def blank_test(label, tag, subject, area):
    bs = blks(label)
    if not bs: return
    t = bs[0]['text']; dn = label[3:5]
    lab, q, ans = essay_parts(t[-1])
    if len(t) > 1: blocks = [{'p': esc(x)} for x in '\n'.join(t[:-1]).split('\n') if x.strip()]
    else: blocks = [{'p': '<b>' + lab + '</b> · ' + esc(bs[0]['instruction'])}]
    unit(tag, subject, '백지 테스트 · ' + lab, area, 'DAY%s 백지 테스트' % dn, blocks,
         [{'kind': 'essay', 'stem': '[%s] %s' % (lab, esc(q)), 'ans': ans, 'expl': '', 'src': 'WKLY %s %d주차 DAY%s 백지 테스트' % (GRADE, WEEK, dn)}])

blank_units('DAY01 문학 빈칸', 'D01문1', '문학', '갈래 복합')
blank_test('DAY01 백지 테스트', 'D01문2', '문학', '갈래 복합')
blank_units('DAY02 독서 빈칸', 'D02독1', '독서', '융합')
blank_test('DAY02 백지 테스트', 'D02독2', '독서', '융합')

# ── 그림 ──
IMGS = {}
def img_of(name):
    if name not in IMGS:
        fp = os.path.join(IMGDIR, name)
        if not os.path.exists(fp): probs.append('그림 없음: ' + name); return None
        IMGS[name] = base64.b64encode(open(fp, 'rb').read()).decode()
    return name
def bogi_blocks(bs):
    out = []
    for x in bs:
        m = re.match(r'^\[그림: ([^\]]+)\](.*)$', x, re.S)
        if m:
            n = img_of(m.group(1))
            if n: out.append({'img': n})
            rest = m.group(2).strip()
            if rest: out += [{'p': esc(y)} for y in rest.split('\n') if y.strip()]
        else: out += [{'p': esc(y)} for y in x.split('\n') if y.strip()]
    return out

# ── DAY03~ 문학·독서 지문 + 문항 ──
SRC = re.compile(r'^[-－–]\s*(.+?),\s*[〈<](.+?)[〉>]\s*$|^[-－–]\s+(작자 미상|[가-힣]{2,4}),\s*([^〈<]+?)\s*$')
NOTE = re.compile(r'^(<b>)?(\*|\d+\))')
def rd_area(f):
    for k, a in (('인문', '인문'), ('윤리', '인문'), ('역사', '인문'), ('사회', '사회'), ('경제', '사회'), ('법', '사회'),
                 ('과학', '과학'), ('기술', '기술'), ('예술', '예술')):
        if k in f: return a
    return '융합'
seen = {}
for p in d['passages']:
    if p['area'] != 'DAY': continue
    dn = re.search(r'\d+', p['label']).group(); lit = p['kind'] == '문학'
    key = (dn, p['kind']); seen[key] = seen.get(key, 0) + 1
    tag = 'D%s%s%d' % (dn, '문' if lit else '독', seen[key])
    strs = [x for x in p['paragraphs'] if isinstance(x, str)]
    lens = [len(x) for x in strs] + [len(y) for x in p['paragraphs'] if isinstance(x, dict) for y in x['paragraphs']]
    poem = lit and ('시' in p['field'] or (lens and statistics.median(lens) < 45)) and '소설' not in p['field']
    blocks, works, run = [], [], []
    def flush():
        if run: blocks.append({'p': '<br>'.join(esc(r) for r in run)}); run.clear()
    n = 0; haslab = any(isinstance(x, str) and re.match(r'(?:<b>)?\([가-하]\)', x.strip()) for x in p['paragraphs'])
    first = next((x if isinstance(x, str) else x['paragraphs'][0] for x in p['paragraphs']), '').strip()
    haslab = haslab or not first.startswith('1')   # 문단 앞 번호가 아예 없는 지문(고1 3주차 DAY 독서)
    def numcut(x):   # 독서 문단 앞 번호 떼기('220세기' = 2 + '20세기'), (가)(나) 이름표 지문은 번호 없음
        nonlocal_n[0] += 1; k = str(nonlocal_n[0])
        if x.startswith(k): return x[len(k):]
        probs.append('%s 문단 번호 %s 없음: %s' % (p['label'], k, x[:20])); return x
    nonlocal_n = [0]
    for x in p['paragraphs']:
        if isinstance(x, dict):
            flush()
            ps = x['paragraphs'] if (lit or haslab) else [numcut(y) for y in x['paragraphs']]
            blocks.append({'bracket': x['bracket'], 'p': ('<br>' if (poem or not lit) else ' ').join(esc(y) for y in ps)}); continue
        x = x.strip()
        if x in ('<b></b>', '', '<b>'): continue
        if x.count('</b>') > x.count('<b>'): x = re.sub(r'^(\*\s*)?(.*?)</b>', r'\1<b>\2</b>', x, count=1)   # 여는 <b> 가 앞 칸에 떨어져 나온 각주
        m = re.fullmatch(r'(?:<b>)?\(([가-하])\)(?:</b>)?(.*)', x, re.S)
        if m:
            flush(); blocks.append({'label': '(%s)' % m.group(1)})
            x = m.group(2).strip()
            if not x: continue
        if NOTE.match(x) and len(x) < 200 and not poem or (poem and re.match(r'^(<b>)?\*', x)):
            flush(); blocks.append({'p': esc(x), 'cap': True}); continue
        m = SRC.match(x)
        if m:
            flush(); works.append({'title': m.group(2) or m.group(4), 'author': (m.group(1) or m.group(3)).replace('작자 미상', '')})
            blocks.append({'p': esc(x).replace('&lt;', '〈').replace('&gt;', '〉'), 'src': True}); continue
        if lit:
            if poem and len(x) > 80: flush(); blocks.append({'p': esc(x)})   # 시와 묶인 수필 문단
            elif poem:
                if run and (lkey(run[-1]), lkey(x)) in GAPS: flush()
                run.append(x)
            else: blocks.append({'p': esc(x)})
        else:
            blocks.append({'p': esc(x if haslab else numcut(x))})
    flush()
    items = []
    for q in p['questions']:
        if q['type'] == '객관식' and len(q['choices']) == 5:
            it = {'kind': 'choice', 'stem': esc(q['stem']), 'opts': [esc(c) for c in q['choices']], 'ans': q['answer'].strip(),
                  'expl': esc(q['explanation']).replace('\n', '<br>')}
        elif q['type'] == '서술형' and not q['choices'] and re.fullmatch(r'[①-⑤]', q['answer'].strip()) and len(re.findall(r'<u>[①-⑤]', ' '.join(q['bogi']))) == 5:
            # 〈보기〉 밑줄 ①~⑤ 중 고르기 — 선지 = 밑줄 글
            us = re.findall(r'<u>([①-⑤])(.+?)</u>', ' '.join(q['bogi']))
            it = {'kind': 'choice', 'stem': esc(q['stem']), 'opts': [esc(t.strip()) for _, t in us], 'ans': q['answer'].strip(),
                  'expl': esc(q['explanation']).replace('\n', '<br>')}
        elif q['type'] == '서술형':
            ex = q['explanation'].replace('예시 답', '', 1).strip() if q['explanation'].startswith('예시 답') else q['explanation']
            it = {'kind': 'essay', 'stem': esc(q['stem']), 'ans': esc(ex), 'expl': ''}
        else:
            probs.append('%s %s번 종류 %s' % (p['label'], q['no'], q['type'])); continue
        it['src'] = 'WKLY %s %d주차 DAY%s %s %d번' % (GRADE, WEEK, dn, p['kind'], q['no'])
        if q['bogi']: it['box'] = [{'label': '〈보기〉'}] + bogi_blocks(q['bogi'])
        items.append(it)
    kk = ak_starts('DAY %s · %s' % (dn, p['kind']))
    kk = [a for a in kk if p['title'][:6] in a['title'] or len(kk) == 1]
    if kk:
        got = {x['no']: x['answer'] for x in kk[0]['items']}
        for q in p['questions']:
            if str(got.get(q['no'])).strip() != q['answer'].strip(): probs.append('DAY%s %s %s번 답지 %s / 문항 %s' % (dn, p['kind'], q['no'], got.get(q['no']), q['answer']))
    else: probs.append('DAY%s %s 답지 없음' % (dn, p['kind']))
    if lit:
        title = ' / '.join(('%s - %s' % (w['title'], w['author'])) if w['author'] else w['title'] for w in works) or p['title']
        fl = p['field'].replace(' ', ''); area = fl if fl in ('현대시', '현대소설', '고전시가', '고전소설', '수필', '극') else '갈래 복합'
    else:
        title = p['title']; area = rd_area(p['field'])
    unit(tag, p['kind'], title, area, 'DAY%s %s' % (dn, p['kind']), blocks, items, works,
         {k: IMGS[k] for k in IMGS if any(b.get('img') == k for it in items for b in it.get('box', []))})

json.dump(res, open(out_r, 'w'), ensure_ascii=False)
for x in res: print(x['id'], '|', x['subject'], x['area'], '|', x['title'][:44], '| 블록', len(x['data']['passage']['blocks']), '문항', len(x['items']), sorted(set(i['kind'] for i in x['items'])), '그림', list(x['imgs']))
print('문제:', probs or '없음')
