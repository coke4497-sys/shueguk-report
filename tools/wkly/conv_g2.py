# 사용: python3 -I tools/wkly/conv_g2.py <고2 주간지 표준 JSON> <reading.json> <gbank_src.json> [그림 폴더]  (2026-12-03 고2 1주차에 처음 씀 — 문법 id_from 은 주차마다 고칠 것)
# 그림 폴더 = JSON images 의 이름(그림1.png …) 그대로 둔 폴더 — [그림: 이름] 자리에 넣는다.
# WKLY SHUEGUK 고2 1주차 → Shuefit 독서·문학 단원(reading_load 형식) + 문법 은행 src(gbank_manual 형식)
import json, re, sys, html as H
import os, base64
src, out_r, out_g = sys.argv[1], sys.argv[2], sys.argv[3]
IMGDIR = sys.argv[4] if len(sys.argv) > 4 else ''
d = json.load(open(src))
GRADE = d['grade']; WEEK = int(re.search(r'\d+', d['week']).group())
B = {b['label'] + '|' + b['title']: b for b in d['blocks']}
def blk(label, title=None):
    xs = [b for b in d['blocks'] if b['label'] == label and (title is None or b['title'] == title)]
    assert len(xs) == 1, (label, title, len(xs)); return xs[0]
OK = re.compile(r'</?(u|b)>')
def esc(t):
    t = t.replace('&', '&amp;'); o, i = [], 0
    for m in re.finditer(r'<[^<>]*>', t):
        o.append(t[i:m.start()]); g = m.group()
        o.append(g if OK.fullmatch(g) else g.replace('<', '&lt;').replace('>', '&gt;')); i = m.end()
    o.append(t[i:]); return ''.join(o)
def plain(h): return re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', h))).strip()
probs = []
res = []
def unit(tag, subject, title, area, where, blocks, items, works=None, imgs=None):
    lit = subject == '문학'
    lv, code, sec = ('교과서', '13', 'WKLY 문항') if lit else ('공통', '00', '원 기출')
    its = []
    for i, it in enumerate(items):
        its.append({'level': lv, 'code': code, 'sec_name': sec, 'v': 1, 'ord': i + 1, 'kind': it['kind'], 'data': it,
                    'plain': plain(' '.join([it['stem']] + it.get('opts', []) + [b.get('p', '') for b in it.get('box', [])] + [it['ans'], it.get('expl', '')]))})
    works = works or []
    res.append({'id': 'wkly-%s-%d-%s' % (GRADE, WEEK, tag), 'title': title, 'src': 'WKLY%s-%d' % (GRADE, WEEK),
                'srcname': 'WKLY SHUEGUK %s %d주차 · %s' % (GRADE, WEEK, where), 'kind': 'WKLY', 'area': area, 'grade': GRADE,
                'subject': subject, 'review': '완료', 'uploaded_by': '',
                'data': {'passage': {'blocks': blocks}, 'notes': [], 'analysis': [], 'keys': [], 'works': works,
                         'author': ', '.join(w['author'] for w in works if w['author']), 'levels': [lv],
                         'wkly': {'grade': GRADE, 'week': WEEK, 'label': where, 'no': tag}},
                'imgs': imgs or {}, 'plain': plain(title + ' ' + ' '.join(b.get('p', '') for b in blocks)), 'items': its})

# ── 복습 빈칸 — 절마다 머리 + 줄, 빈칸은 이어서 번호(1~n), 문항 = 빈칸마다 단답(blank) ──
BL = re.compile(r'(\d{1,2})\)\[\[(.+?)\]\]')
def blank_unit(label, tag, subject, where, area):
    b = blk(label); blocks, items, n = [], [], 0
    blocks.append({'p': '<b>빈칸은 이렇게 채워요</b> 수업 시간에 학습한 내용을 떠올리며 씁니다. 채우지 못한 빈칸은 수업교재를 찾아보며 채우고, 그래도 모르는 빈칸은 선생님께 질문하세요.'})
    for sec in b['text'][1:]:
        lines = sec.split('\n'); head = lines[0]
        blocks.append({'sub': True, 'p': '<b>' + esc(head) + '</b>'})
        k = 0
        while k < len(lines) - 1:
            k += 1; ln = lines[k]
            if not BL.search(ln) and k + 1 < len(lines) and BL.search(lines[k + 1]) and len(ln) <= 20:
                # 짧은 머리 줄 + 다음 내용 줄을 한 줄로
                body = lines[k + 1]; k += 1; hd = ln
            else:
                hd, body = '', ln
            nums = []
            def rep(m):
                nonlocal n
                n += 1; nums.append((n, m.group(2))); return '\u0001%d\u0002' % n
            raw = BL.sub(rep, body)
            shown = esc(raw).replace('\u0001', '<b>( ').replace('\u0002', ' )</b>')
            blocks.append({'p': ('<b>' + esc(hd) + '</b> · ' if hd else '') + shown})
            for no, ans in nums:
                ctx = esc(raw)
                ctx = re.sub('\u0001%d\u0002' % no, '<u>(　　　)</u>', ctx)
                ctx = re.sub('\u0001(\\d+)\u0002', lambda m: '( %s )' % m.group(1), ctx)
                items.append({'kind': 'blank', 'stem': '빈칸 %d에 들어갈 말을 쓰시오. <b>[%s%s]</b><br>%s' % (no, esc(head), (' · ' + esc(hd)) if hd else '', ctx),
                              'ans': ans.strip(), 'expl': '', 'src': 'WKLY %s %d주차 %s 빈칸 %d' % (GRADE, WEEK, where, no)})
    unit(tag, subject, '%s 복습 빈칸 채우기' % subject, area, where + ' 빈칸', blocks, items)
    return items

def ak(title):
    xs = [a for a in d['answer_key'] if a['title'] == title]; assert len(xs) == 1, title; return xs[0]['items']
# 빈칸 정답 대조
def check_blanks(items, title):
    exp = []
    for it in ak(title):
        exp += [x.strip() for x in re.split(r'<b>\d+\)</b>', it['explanation']) if x.strip()]
    got = [x['ans'] for x in items]
    if exp != got: probs.append('%s 빈칸 정답 다름: %s' % (title, [(a, b) for a, b in zip(got, exp) if a != b] or (len(got), len(exp))))

i1 = blank_unit('DAY01 문학 빈칸', 'D01문1', '문학', 'DAY01 문학', '갈래 복합'); check_blanks(i1, 'DAY 01 · 문학 복습 빈칸')
i2 = blank_unit('DAY02 독서 빈칸', 'D02독1', '독서', 'DAY02 독서', '기술'); check_blanks(i2, 'DAY 02 · 독서 복습 빈칸')

# ── 백지 테스트 — 서술형 1문항(예시 답 + 평가 기준) ──
CRIT = ('개념', '예시 · 근거', '한 문단 쓰기', '넘버링', '판정 기준', '유형 판단', '근거 제시', '전개 방식')
def essay_parts(t):
    q, rest = t.split('[[예시 답]]')
    m = re.match(r'^1(.+?)(?=[‘’\'"]|[0-9]문단|\d|$)', q.strip())
    q = q.strip()
    lab = ''
    for c in ('개념 + 예시', '과정 넘버링', '근거 찾기'):
        if q.startswith('1' + c): lab, q = c, q[len(c) + 1:]
    ex, crit = rest.split('\n평가 기준\n', 1)
    crit, how = crit.split('\n평가 방법\n', 1)
    lines = []
    for c in crit.split('\n'):
        m = re.match(r'^<b>(\d)</b>(.+)$', c)
        if m:
            nm = next((x for x in sorted(CRIT, key=len, reverse=True) if m.group(2).startswith(x)), '')
            lines.append('%s) %s%s' % (m.group(1), (nm + ' : ') if nm else '', m.group(2)[len(nm):]))
        else: lines.append(c)
    ans = ex.strip() + '\n\n[평가 기준]\n' + '\n'.join(lines) + '\n\n[평가 방법] ' + how.strip()
    return lab, q.strip(), ans
b = blk('DAY01 백지 테스트')
lab, q, ans = essay_parts(b['text'][0])
unit('D01문2', '문학', '백지 테스트 · 청자와 시적 대상', '현대시', 'DAY01 백지 테스트',
     [{'p': '<b>' + lab + '</b> · 수업교재를 덮고 떠올려 쓴 뒤, 막히면 수업교재를 펼쳐 보며 한 문단으로 완성하세요.'}],
     [{'kind': 'essay', 'stem': '[%s] %s' % (lab, esc(q)), 'ans': ans, 'expl': '', 'src': 'WKLY %s %d주차 DAY01 백지 테스트' % (GRADE, WEEK)}])
b = blk('DAY02 백지 테스트')
lab, q, ans = essay_parts(b['text'][1])
unit('D02독2', '독서', '백지 테스트 · 혈액형 판정 과정', '과학', 'DAY02 백지 테스트', [{'p': esc(x)} for x in b['text'][0].split('\n')],
     [{'kind': 'essay', 'stem': '[%s] %s' % (lab, esc(q)), 'ans': ans, 'expl': '', 'src': 'WKLY %s %d주차 DAY02 백지 테스트' % (GRADE, WEEK)}])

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
            if m.group(2).strip(): out.append({'p': esc(m.group(2).strip())})
        else: out.append({'p': esc(x)})
    return out

# ── DAY03~05 문학·독서 지문 + 5지 문항 ──
SRC = re.compile(r'^[-－–]\s*(.+?),\s*[〈<](.+?)[〉>]\s*$')
NOTE = re.compile(r'^<b>(\*|\d+\))')
for p in d['passages']:
    if p['area'] != 'DAY': continue
    dn = re.search(r'\d+', p['label']).group(); lit = p['kind'] == '문학'
    blocks, works, run = [], [], []
    def flush():
        if run: blocks.append({'p': '<br>'.join(esc(r) for r in run)}); run.clear()
    n = 0
    for x in p['paragraphs']:
        if isinstance(x, dict):
            flush(); n += 1
            ps = [re.sub('^%d' % n, '', y, count=1) if k == 0 else y for k, y in enumerate(x['paragraphs'])]
            blocks.append({'bracket': x['bracket'], 'p': ' '.join(esc(y) for y in ps)}); continue
        x = x.strip()
        if x in ('<b></b>', ''): continue
        m = re.fullmatch(r'<b>\(([가-하])\)</b>', x)
        if m: flush(); blocks.append({'label': '(%s)' % m.group(1)}); continue
        if NOTE.match(x): flush(); blocks.append({'p': esc(x), 'cap': True}); continue
        m = SRC.match(x)
        if m:
            flush(); works.append({'title': m.group(2), 'author': m.group(1).replace('작자 미상', '')})
            blocks.append({'p': esc(x).replace('&lt;', '〈').replace('&gt;', '〉'), 'src': True}); continue
        if lit:
            if p['field'] == '현대시': run.append(x)
            else: blocks.append({'p': esc(x)})
        else:
            n += 1
            if x.startswith(str(n)): x = x[len(str(n)):]
            else: probs.append('%s 문단 번호 %d 없음: %s' % (p['label'], n, x[:20]))
            blocks.append({'p': esc(x)})
    flush()
    items = []
    for q in p['questions']:
        if q['type'] != '객관식' or len(q['choices']) != 5: probs.append('%s %s번 5지 아님' % (p['label'], q['no']))
        it = {'kind': 'choice', 'stem': esc(q['stem']), 'opts': [esc(c) for c in q['choices']], 'ans': q['answer'].strip(),
              'expl': esc(q['explanation']), 'src': 'WKLY %s %d주차 DAY%s %s %d번' % (GRADE, WEEK, dn, p['kind'], q['no'])}
        if q['bogi']: it['box'] = [{'label': '〈보기〉'}] + bogi_blocks(q['bogi'])
        items.append(it)
    kk = [a for a in d['answer_key'] if a['title'].startswith('DAY %s · %s' % (dn, p['kind']))]
    if kk:
        got = {x['no']: x['answer'] for x in kk[0]['items']}
        for q in p['questions']:
            if str(got.get(q['no'])).strip() != q['answer'].strip(): probs.append('DAY%s %s %s번 답지 %s / 문항 %s' % (dn, p['kind'], q['no'], got.get(q['no']), q['answer']))
    else: probs.append('DAY%s %s 답지 없음' % (dn, p['kind']))
    if lit:
        title = ' / '.join(('%s - %s' % (w['title'], w['author'])) if w['author'] else w['title'] for w in works)
        area = '현대시' if p['field'] == '현대시' else '갈래 복합'
    else:
        title = p['title']; area = '기술'
    unit('D%s%s1' % (dn, '문' if lit else '독'), p['kind'], title, area, 'DAY%s %s' % (dn, p['kind']), blocks, items, works,
         {k: IMGS[k] for k in IMGS if any(b.get('img') == k for it in items for b in it.get('box', []))})

json.dump(res, open(out_r, 'w'), ensure_ascii=False)
for x in res: print(x['id'], '|', x['subject'], x['area'], '|', x['title'][:40], '| 블록', len(x['data']['passage']['blocks']), '문항', len(x['items']), sorted(set(i['kind'] for i in x['items'])), '그림', list(x['imgs']))

# ── DAY02 문법 — 슈국 문법 매뉴얼 1-1 형태소의 종류 → 은행(gbank_manual) src ──
AKG = ak('DAY 02 · 문법 매뉴얼 1-1 형태소의 종류')
def gx(e): return e.replace('\n<b>오답 풀이</b>', '<br><b>오답 풀이</b>').replace('\n', '<br>')
def bx(s): return s.replace('<보기>', '〈보기〉').replace('<학습 활동>', '〈학습 활동〉')
G = []
ox = blk('DAY02 문법')['text'][1].split('\n')[1:]
for k, ln in enumerate(ox):
    m = re.match(r'^(\d{2})(.+?)O(\[\[\]\])? / X(\[\[\]\])?$', ln)
    a = 'O' if m.group(3) else 'X'
    ka = AKG[k]; mm = re.match(r'OX 체크 (\d{2}) · ([OX])', ka['answer'])
    if mm.group(1) != m.group(1) or mm.group(2) != a: probs.append('문법 OX %s 답지 다름' % m.group(1))
    G.append({'no': m.group(1), 'type': 'ox', 'stem': esc(m.group(2).strip()), 'answer': a, 'good': esc(ka['explanation'])})
TABLE = '<table class="ot"><tr><th>구분</th><th>자립 형태소</th><th>의존 형태소</th></tr><tr><th>실질 형태소</th><td>㉠</td><td>㉡</td></tr><tr><th>형식 형태소</th><td>╳</td><td>㉢</td></tr></table>'
for k, t in enumerate(blk('DAY02 문법 실전')['text'][1:]):
    L = [x for x in t.split('\n') if x.strip()]
    no = re.match(r'^(\d{2})', L[0]).group(1); stem = L[0][2:]
    a = re.fullmatch(r'\[\[정답 ([①-⑤])\]\]', L[-1]).group(1)
    opts = [re.sub(r'^[①-⑤]', '', x) for x in L[-6:-1]]
    assert all(re.match(r'^[①-⑤]', x) for x in L[-6:-1]), no
    mid = L[1:-6]; it = {'no': no, 'type': 'choice5', 'stem': esc(bx(stem)), 'ans': '①②③④⑤'.index(a) + 1, 'opts': [esc(o) for o in opts]}
    if no == '18':
        it['box'] = '형태소는 자립성의 유무와 의미의 유형에 따라 다음과 같이 구분된다.' + TABLE + '다음 문장의 형태소를 ㉠, ㉡, ㉢으로 분류한 후, 그 결과를 정리해 보자.<br><b>우리는 비를 맞고 바람에 맞서다가 드디어 길을 찾아냈다.</b>'
        it['boxlabel'] = '학습 활동'
    elif mid: it['box'] = '<br>'.join(esc(x) for x in mid)
    ka = AKG[10 + k]; mm = re.match(r'(\d{2}) · 정답 ([①-⑤])', ka['answer'])
    if mm.group(1) != no or mm.group(2) != a: probs.append('문법 %s 답지 다름' % no)
    it['good'] = gx(esc(ka['explanation']))
    G.append(it)
json.dump({'set': '슈국 매뉴얼', 'src': 'WKLY SHUEGUK %s %d주차 · 슈국 문법 매뉴얼 1-1 · 형태소의 종류' % (GRADE, WEEK), 'area': '형태소', 'lvl': '기본',
           'kind': '슈국', 'year': '', 'id_from': 101201, 'items': G}, open(out_g, 'w'), ensure_ascii=False)
print('문법', len(G), [(x['no'], x['type'], x.get('answer', x.get('ans'))) for x in G])
print('문제:', probs or '없음')
