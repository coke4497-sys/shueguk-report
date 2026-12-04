# 사용: python3 -I tools/wkly/conv_g1.py <고1 주간지 표준 JSON> <reading.json> <gbank_src.json>  (2026-12-03 고1 1주차에 처음 씀 — 문법 id_from·문항 글은 주차마다 고칠 것)
# WKLY SHUEGUK 고1 1주차 → Shuefit 독서·문학 단원(reading_load 형식) + 문법 은행 src(gbank_manual 형식)
import json, re, sys, html as H
src, out_r, out_g = sys.argv[1], sys.argv[2], sys.argv[3]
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
def unit(tag, subject, title, area, where, blocks, items, works=None):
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
                'imgs': {}, 'plain': plain(title + ' ' + ' '.join(b.get('p', '') for b in blocks)), 'items': its})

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
i2 = blank_unit('DAY02 독서 빈칸', 'D02독1', '독서', 'DAY02 독서', '융합'); check_blanks(i2, 'DAY 02 · 독서 복습 빈칸')

# ── 백지 테스트 — 서술형 1문항(예시 답 + 평가 기준) ──
def essay_parts(t):
    q, rest = t.split('[[예시 답]]')
    q = re.sub(r'^1(근거 찾기)', r'', q.strip())
    ex, crit = rest.split('\n평가 기준\n', 1)
    crit, how = crit.split('\n평가 방법\n', 1)
    cl = [re.sub(r'^<b>(\d)</b>([^가-힣]*[가-힣 ]+?)(?=[‘’\'"가-힣])', '', c) for c in crit.split('\n')]
    crit_lines = []
    for c in crit.split('\n'):
        m = re.match(r'^<b>(\d)</b>(.+)$', c)
        if m:
            nm = next((x for x in ('유형 판단', '근거 제시', '한 문단 쓰기', '전개 방식') if m.group(2).startswith(x)), '')
            crit_lines.append('%s) %s%s' % (m.group(1), (nm + ' : ') if nm else '', m.group(2)[len(nm):]))
        else: crit_lines.append(c)
    ans = ex.strip() + '\n\n[평가 기준]\n' + '\n'.join(crit_lines) + '\n\n[평가 방법] ' + how.strip()
    return q.strip(), ans
b7 = blk('DAY01 백지 테스트')
q, ans = essay_parts(b7['text'][0])
mor = d['passages'][1]['paragraphs']   # 수업교재 02 확인 (가) 〈모란이 피기까지는〉
k = mor.index('<b>(나)</b>') if '<b>(나)</b>' in mor else len(mor)
poem = [x for x in mor[1:k] if not x.startswith('-') and '*' not in x[:5]]
fn = [x for x in mor[1:k] if '*' in x[:5]]
srcl = [x for x in mor[1:k] if x.startswith('-')]
blocks = [{'p': '<b>근거 찾기</b> · 수업교재 22쪽 (가)의 시를 다시 읽고 답하세요.'}, {'label': '(가)'}, {'p': '<br>'.join(esc(x) for x in poem)}]
if srcl: blocks.append({'p': esc(srcl[0]), 'src': True})
blocks += [{'p': esc(x)} for x in fn]
q = re.sub(r'^\d*근거 찾기', '', q)
unit('D01문2', '문학', '백지 테스트 · 화자의 세 모습', '현대시', 'DAY01 백지 테스트', blocks,
     [{'kind': 'essay', 'stem': '[근거 찾기] ' + esc(q) + '<br>답을 한 문단으로 쓰시오.', 'ans': ans, 'expl': '', 'src': 'WKLY %s %d주차 DAY01 백지 테스트' % (GRADE, WEEK)}],
     [{'title': '모란이 피기까지는', 'author': '김영랑'}])
b11 = blk('DAY02 백지 테스트')
psg, qt = b11['text'][0], b11['text'][1]
q, ans = essay_parts(qt); q = re.sub(r'^\d*근거 찾기', '', q)
unit('D02독2', '독서', '백지 테스트 · 내용 전개 방식', '과학', 'DAY02 백지 테스트', [{'p': esc(x)} for x in psg.split('\n')],
     [{'kind': 'essay', 'stem': '[근거 찾기] ' + esc(q) + '<br>답을 한 문단으로 쓰시오.', 'ans': ans, 'expl': '', 'src': 'WKLY %s %d주차 DAY02 백지 테스트' % (GRADE, WEEK)}])

# ── DAY03~05 문학 지문 + 5지 문항 ──
SRC = re.compile(r'^[-－–]\s*(.+?),\s*[〈<](.+?)[〉>]\s*$')
for p in d['passages']:
    if p['area'] != 'DAY': continue
    dn = re.search(r'\d+', p['label']).group()
    blocks, works, run = [], [], []
    def flush():
        if run: blocks.append({'p': '<br>'.join(esc(r) for r in run)}); run.clear()
    paras = p['paragraphs']; j = 0
    while j < len(paras):
        x = paras[j].strip()
        m = re.fullmatch(r'<b>\(([가-하])\)</b>', x)
        if m: flush(); blocks.append({'label': '(%s)' % m.group(1)}); j += 1; continue
        if x == '<b>' and j + 1 < len(paras):   # '<b>' + '* 광음</b> : …' 각주
            flush(); blocks.append({'p': esc('<b>' + paras[j + 1].strip())}); j += 2; continue
        m = SRC.match(x)
        if m:
            flush(); works.append({'title': m.group(2), 'author': m.group(1)})
            blocks.append({'p': esc(x).replace('&lt;', '〈').replace('&gt;', '〉'), 'src': True}); j += 1; continue
        run.append(x); j += 1
    flush()
    items = []
    for q in p['questions']:
        if q['type'] != '객관식' or len(q['choices']) != 5: probs.append('%s %s번 5지 아님' % (p['label'], q['no']))
        it = {'kind': 'choice', 'stem': esc(q['stem']), 'opts': [esc(c) for c in q['choices']], 'ans': q['answer'].strip(),
              'expl': esc(q['explanation']), 'src': 'WKLY %s %d주차 DAY%s 문학 %d번' % (GRADE, WEEK, dn, q['no'])}
        if q['bogi']: it['box'] = [{'label': '〈보기〉'}] + [{'p': esc(b)} for b in q['bogi']]
        items.append(it)
    kk = [a for a in d['answer_key'] if a['title'].startswith('DAY %s · 문학' % dn)]
    if kk:
        got = {x['no']: x['answer'] for x in kk[0]['items']}
        for q in p['questions']:
            if str(got.get(q['no'], got.get(str(q['no'])))).strip() != q['answer'].strip(): probs.append('DAY%s 문학 %s번 답지 %s / 문항 %s' % (dn, q['no'], got.get(q['no']), q['answer']))
    else: probs.append('DAY%s 문학 답지 없음' % dn)
    title = ' / '.join('%s - %s' % (w['title'], w['author']) for w in works)
    unit('D%s문1' % dn, '문학', title, p['field'] if p['field'] in ('현대시',) else '갈래 복합', 'DAY%s 문학' % dn, blocks, items, works)

# ── DAY03~05 독서 OX — 기출 문장·문단은 문항마다 〈보기〉 칸으로 ──
ST = re.compile(r'(?:^|\n)(\d{2})(.+?)\[\[([OX])\]\]', re.S)
for lab in ('DAY03 독서', 'DAY04 독서', 'DAY05 독서'):
    b = blk(lab); dn = lab[3:5]; items = []
    for t in b['text']:
        srcn, body = t.split('\n', 1)
        L = body.split('\n'); exc, sts, k = [], [], 0
        while k < len(L):
            ln = L[k]
            m = re.match(r'^(\d{2})(.*?)\[\[([OXox])\]\]$', ln)
            if not m and re.match(r'^\d{2}\D', ln) and k + 1 < len(L) and re.fullmatch(r'\[\[([OXox])\]\]', L[k + 1].strip()):
                m = re.match(r'^(\d{2})(.*)()$', ln); a = L[k + 1].strip()[2]; k += 1
            elif m: a = m.group(3)
            if m: sts.append((m.group(1), m.group(2).strip(), a.upper()))
            elif not sts: exc.append(ln)
            else: probs.append('%s 문항 뒤 글: %s' % (lab, ln[:30]))
            k += 1
        if not sts: probs.append('%s OX 못 읽음: %s' % (lab, t[:40])); continue
        for no, stmt, a in sts:
            note = ''
            mm = re.match(r'^(.*?[.?!])(\*.+)$', stmt, re.S)
            if mm: stmt, note = mm.group(1), mm.group(2).strip()
            box = [{'label': esc(srcn)}] + [{'p': esc(x)} for x in exc if x.strip()]
            if note: box.append({'p': esc(note)})
            items.append({'kind': 'ox', 'stem': esc(stmt), 'box': box, 'ans': a, 'expl': '',
                          'src': 'WKLY %s %d주차 DAY%s 독서 %s번 · %s' % (GRADE, WEEK, dn, no, srcn)})
    nos = [re.search(r'독서 (\d+)번', x['src']).group(1) for x in items]
    if nos != ['%02d' % (k + 1) for k in range(len(nos))]: probs.append('%s 번호 %s' % (lab, nos))
    akx = [a for a in d['answer_key'] if a['title'].startswith('DAY %s · 독서' % dn)]
    if akx:
        exp = re.findall(r'[OX]', re.sub(r'<b>\d+\)</b>', ' ', akx[0]['items'][0]['explanation']).upper())
        if exp and exp != [x['ans'] for x in items]: probs.append('%s OX 답지 다름 %s / %s' % (lab, exp, [x['ans'] for x in items]))
    unit('D%s독1' % dn, '독서', b['title'], '융합', 'DAY%s 독서' % dn,
         [{'p': '<b>' + esc(b['title']) + '</b>'}, {'p': esc(b['instruction'])}], items)

json.dump(res, open(out_r, 'w'), ensure_ascii=False)
for x in res: print(x['id'], '|', x['subject'], x['area'], '|', x['title'][:40], '| 블록', len(x['data']['passage']['blocks']), '문항', len(x['items']), sorted(set(i['kind'] for i in x['items'])))

# ── DAY02 문법 — 은행(gbank_manual) src ──
G = []
def g(no, typ, stem, answer, good='', box=None):
    it = {'no': no, 'type': typ, 'stem': stem, 'answer': answer, 'good': good}
    if box: it['box'] = box
    G.append(it)
g('1', 'short', '빈칸에 알맞은 말을 쓰시오.<br>(　　　) : 일정한 뜻을 가진 가장 작은 말의 단위', '형태소')
g('2', 'short', '빈칸에 알맞은 말을 차례로 쓰시오.<br>홀로 쓰일 수 있는 형태소를 (　㉠　) 형태소, 반드시 다른 말에 기대어 쓰이는 형태소를 (　㉡　) 형태소라고 함.', '㉠ 자립, ㉡ 의존')
g('3', 'short', '빈칸에 알맞은 말을 쓰시오.<br>(　　　) : 단어에서 실질적인 의미를 나타내는 중심 부분', '어근')
g('4', 'short', '빈칸에 알맞은 말을 쓰시오.<br>(　　　) : 단어를 형성할 때 어근에 붙어 그 뜻을 더하거나 어근의 품사를 바꾸는 부분', '접미사')
M5 = '다음 형태소 중에서 찾아 모두 쓰시오.<br><b>바다　먹-　-었-　매우　-다　예쁘-　-답다</b><br>'
g('5-1', 'short', M5 + '(1) 자립 형태소 (2개)', '바다, 매우')
g('5-2', 'short', M5 + '(2) 의존 형태소 (5개)', '먹-, -었-, -다, 예쁘-, -답다')
g('5-3', 'short', M5 + '(3) 실질 형태소 (4개)', '바다, 먹-, 매우, 예쁘-')
g('5-4', 'short', M5 + '(4) 형식 형태소 (3개)', '-었-, -다, -답다')
M6 = '다음 단어를 설명에 따라 구분하여 쓰시오.<br><b>배나무　햇배　하늘　치솟다　돌다리</b><br>'
g('6-1', 'short', M6 + '(1) 어근만으로 이루어진 단어 (3개)', '배나무, 하늘, 돌다리')
g('6-2', 'short', M6 + '(2) 어근에 접사가 붙은 단어 (2개)', '햇배, 치솟다')
g('7', 'ox', '더 이상 쪼개면 그 뜻을 잃어버리는 가장 작은 말의 단위를 ‘단어’라고 한다.', 'X', '가장 작은 말의 단위는 ‘형태소’입니다.')
g('8', 'ox', '단어를 형성할 때 어근에 붙어 특정한 뜻을 더하는 말을 ‘접사’라고 한다.', 'O')
g('9', 'short', '왼쪽 말과 알맞은 개념을 이으시오. (하나의 개념에 두 개씩 이어져요)<br><b>예쁜　예쁘　큰　크</b><br>개념 : 용언의 관형사형 / 용언의 어간', '예쁜 – 용언의 관형사형, 예쁘 – 용언의 어간, 큰 – 용언의 관형사형, 크 – 용언의 어간')
T10 = [('논<u>밭</u>', '자립, 실질'), ('<u>새</u>파랗다', '의존, 형식'), ('덥<u>구나</u>', '의존, 형식'), ('정부<u>에서</u>', '의존, 형식'),
       ('<u>맨</u>발', '의존, 형식'), ('헌 <u>옷</u>', '자립, 실질'), ('부채<u>질</u>', '의존, 형식'), ('<u>웃</u>다', '의존, 실질'),
       ('<u>햇</u>고구마', '의존, 형식'), ('먹<u>었</u>다', '의존, 형식'), ('뛰었<u>다</u>', '의존, 형식'), ('행복<u>이다</u>', '의존, 형식')]
for k, (w, a) in enumerate(T10):
    g('10-%d' % (k + 1), 'short', '밑줄 친 부분의 형태소 종류를 [자립 · 의존]에서 하나, [실질 · 형식]에서 하나 골라 쓰시오. (예) <u>자</u>다 → 의존, 실질<br>(%d) %s' % (k + 1, w), a)
GOOD = {'1': '형태소는 일정한 뜻을 가진 가장 작은 말의 단위입니다. 더 쪼개면 뜻을 잃어요.',
 '2': '홀로 쓰일 수 있으면 자립 형태소, 반드시 다른 말에 기대어 쓰이면 의존 형태소입니다.',
 '3': '어근은 단어에서 실질적인 의미를 나타내는 중심 부분입니다.',
 '4': '접미사는 어근 뒤에 붙어 뜻을 더하거나 어근의 품사를 바꾸는 접사입니다.',
 '5-1': '‘바다’(명사)와 ‘매우’(부사)는 홀로 쓰입니다. 용언의 어간, 어미, 접사는 홀로 쓰이지 못해요.',
 '5-2': '용언의 어간(먹-, 예쁘-), 어미(-었-, -다), 접사(-답다)는 반드시 다른 말에 기대어 쓰입니다.',
 '5-3': '실질 형태소 = 나머지 어근(바다, 매우) + 용언의 어간(먹-, 예쁘-)입니다.',
 '5-4': '형식 형태소 = 조사 · 어미 · 접사입니다. ‘-었-’, ‘-다’는 어미, ‘-답다’는 접사예요.',
 '6-1': '‘배+나무’, ‘돌+다리’는 어근끼리 결합했고, ‘하늘’은 어근 하나로 된 단어입니다.',
 '6-2': '‘햇-+배’, ‘치-+솟다’처럼 어근에 접사(접두사)가 붙었습니다.',
 '8': '접사는 어근에 붙어 특정한 뜻을 더하거나 품사를 바꿉니다.',
 '9': '‘예쁜’, ‘큰’은 어간에 관형사형 어미 ‘-ㄴ’이 붙은 용언의 관형사형이고, ‘예쁘-’, ‘크-’는 용언의 어간입니다.'}
E10 = ['‘밭’은 홀로 쓰이는 명사(어근)입니다.', '‘새-’는 색을 짙게 하는 뜻을 더하는 접두사입니다.', '‘-구나’는 어간 뒤에 붙는 어미입니다.',
 '‘에서’는 체언 뒤에 붙는 조사입니다.', '‘맨-’은 ‘다른 것이 없는’의 뜻을 더하는 접두사입니다.', '‘옷’은 홀로 쓰이는 명사(어근)입니다.',
 '‘-질’은 ‘그 도구로 하는 일’의 뜻을 더하는 접미사입니다.', '‘웃-’은 용언의 어간이라 실질 형태소지만 홀로 쓰이지 못해 의존 형태소입니다.',
 '‘햇-’은 ‘그해에 난’의 뜻을 더하는 접두사입니다.', '‘-었-’은 과거 시제 선어말 어미입니다.', '‘-다’는 문장을 끝맺는 어미입니다.',
 '‘이다’는 서술격 조사 ‘이-’와 어미 ‘-다’로, 둘 다 의존 · 형식 형태소입니다.']
for k in range(12): GOOD['10-%d' % (k + 1)] = E10[k]
for it in G:
    if it['no'] in GOOD: it['good'] = GOOD[it['no']]
# 답지 대조
ex10 = re.findall(r'\((\d+)\) (\S+, \S+)', ak('DAY 02 · 문법 슈타트 08 형태소 (1~10)')[0]['explanation'].split('\n10)')[1])
if [a for _, a in ex10] != [a for _, a in T10]: probs.append('문법 10번 답지 다름')
json.dump({'set': '슈국 매뉴얼', 'src': 'WKLY SHUEGUK %s %d주차 · 문법 슈타트 08 · 형태소 ①' % (GRADE, WEEK), 'area': '형태소', 'lvl': '기본',
           'kind': '슈국', 'year': '', 'id_from': 101101, 'items': G}, open(out_g, 'w'), ensure_ascii=False)
print('문법', len(G))
print('문제:', probs or '없음')
