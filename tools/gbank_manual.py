#!/usr/bin/env python3
"""Shuefit 문법 — 슈국 자체 자료(문법 매뉴얼 TEST 등)를 문항 은행(gbank_items)에 더한다 (2026-11-25, 093).

모의고사 문항(gbank_load.py — 작업 폴더 shueguk_mogo, 번호 0~99999)과 따로, 번호 100000 부터 쓴다.
문항 종류(qtype) = choice5(5지선다) · ox(O/X) · short(단답 — 예시 답과 비교). 원문 자료는 저장소에 두지 않는다.

  python3 -I tools/gbank_manual.py build <src.json> <out.json>   # 자료 → 문항 HTML(검사 포함)
  python3 -I tools/gbank_manual.py check <out.json>
  python3 -I tools/gbank_manual.py put <out.json>                # 올리기(같은 번호 덮어씀, 같은 출처에서 빠진 번호는 숨김)

src.json = {set, src, area, lvl, kind, year, id_from, items:[{no, type, stem, answer|ans, box?, boxlabel?, box2?,
            opts?[5] | head?[칸 이름] + rows?[5][칸], good, bad?[],
            hw?'text'(단답 자동 채점) · btns?[버튼 말] (short 만)}]} — 글은 HTML(<u>·<b>), 옛한글은 그대로 적으면
            <span class="oh"> 로 감싼다(oh.js 와 같은 모양).
"""
import json
import re
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gbank_load as G  # noqa: E402

CHS = '①②③④⑤'
QTYPES = ('choice5', 'ox', 'short')
# 품사·문장 성분 칸 채우기(type 'grid' — 2026-12-02 원장님 "어휘 문법은 간단히 버튼을 눌러 해결") — 은행에는 qtype 'short'
#   (답 글 = 어절마다 '[품사 품사]성분', 줄은 ' | ')로 두고, HTML 의 data-grid 에 정답 없는 짜임을 싣는다.
#   Shuefit 문법이 H WORK 으로 낼 때 단답(text) + grid 로 바꿔 학생은 버튼으로 칸을 채운다(hwork.html).
#   원문 줄 = '아기[[명]]가[[조]][[주]]웃는다[[동]][[서]]' — 단어 뒤 [[품사]], 바로 이어진 [[성분]]이 어절을 닫는다.
GRID_P = [['명', '명사'], ['대', '대명사'], ['수', '수사'], ['동', '동사'], ['형', '형용사'], ['관', '관형사'],
          ['부', '부사'], ['감', '감탄사'], ['조', '조사'], ['접', '접사']]
GRID_S = [['주', '주어'], ['목', '목적어'], ['보', '보어'], ['서', '서술어'], ['관', '관형어'], ['부', '부사어'], ['독', '독립어']]
GTOK = re.compile(r'([^\[\]]*)\[\[(.)\]\](?:\[\[(.)\]\])?')


def grid_parse(lines):
    """원문 줄 → (짜임 lines[[{w:[단어], e:0|1}]], 값 vals[[{p:[품사], e:성분}]])"""
    L, V = [], []
    for line in lines:
        rest, cur, cv, row, rv = line.strip(), None, None, [], []
        pos = 0
        for m in GTOK.finditer(rest):
            if m.start() != pos:
                raise SystemExit('문법 칸 원문을 읽지 못했습니다: ' + line)
            pos = m.end()
            if cur is None:
                cur, cv = {'w': [], 'e': 0}, {'p': [], 'e': ''}
            cur['w'].append(m.group(1).strip()); cv['p'].append(m.group(2))
            if m.group(3):
                cur['e'], cv['e'] = 1, m.group(3)
                row.append(cur); rv.append(cv); cur = None
        if pos != len(rest):
            raise SystemExit('문법 칸 원문 끝을 읽지 못했습니다: ' + line)
        if cur is not None:
            row.append(cur); rv.append(cv)
        L.append(row); V.append(rv)
    for x in [p for r in V for e in r for p in e['p']]:
        if x not in [a for a, _ in GRID_P]:
            raise SystemExit('모르는 품사 줄임말 ' + x)
    for x in [e['e'] for r in V for e in r if e['e']]:
        if x not in [a for a, _ in GRID_S]:
            raise SystemExit('모르는 성분 줄임말 ' + x)
    return L, V


def grid_answer(V):
    return ' | '.join(' '.join('[' + ' '.join(e['p']) + ']' + e['e'] for e in r) for r in V)


def grid_html(L):
    g = json.dumps({'lines': L, 'P': GRID_P, 'S': GRID_S}, ensure_ascii=False).replace('&', '&amp;').replace('"', '&quot;')
    rows = ''
    for r in L:
        rows += '<div class="gl">' + ''.join(
            '<div class="ej"><div class="ws">' + ''.join(
                f'<div class="wd"><span class="wt">{w}</span><span class="gc"></span></div>' for w in e['w'])
            + '</div>' + ('<span class="gc s"></span>' if e['e'] else '') + '</div>' for e in r) + '</div>'
    return f'<div class="gg" data-grid="{g}">{rows}</div>'

# 옛한글 — 조합형 자모(첫·가·끝소리, 확장 A·B)와 방점
OH = re.compile('[ᄀ-ᇿꥠ-꥿ힰ-퟿〮〯]+')


def oh(s):
    return OH.sub(lambda m: '<span class="oh">' + m.group() + '</span>', s or '')


def box(inner, label='보기'):
    return f'<div class="box"><div class="bl"><span>{label}</span></div>{oh(inner)}</div>'


def render(it):
    h = f'<div class="qh"><div class="stem">{oh(it["stem"])}</div></div>'
    if it.get('box'):
        h += box(it['box'], it.get('boxlabel') or '보기')
    if it.get('box2'):
        h += box(it['box2'], '보기 2')
    t = it['type']
    if t == 'grid':
        return h + grid_html(grid_parse(it['lines'])[0])
    if t == 'ox':
        h += '<div class="oxr"><span class="cn" data-d="O">O</span><span class="cn" data-d="X">X</span></div>'
    elif t == 'short':
        # H WORK 자동 채점(2026-12-03 원장님 — 단답 1~4번 · 버튼 고르기): hw 'text' 면 예시 답 비교(서술형) 대신 단답 채점,
        # btns 가 있으면 그 말을 버튼으로(누른 말이 곧 답 글). 허브 shufit_grammar.html hwItem 이 이 표시를 읽는다.
        attr = ''
        if it.get('hw') == 'text' or it.get('btns'):
            attr = ' data-hw="text"'
            if it.get('btns'):
                attr += ' data-btns="' + '|'.join(str(x).replace('"', '&quot;').replace('|', '／') for x in it['btns']) + '"'
            if it.get('multi'):
                attr += ' data-multi="1"'   # 모두 고르기 — H WORK 가 여러 개를 골라 쉼표로 잇고 꼭 같은 모음이어야 정답(2026-12-09, 리포트 102)
        h += f'<div class="sa"{attr}><span class="sal">답</span><span class="sat"></span></div>'
    elif it.get('rows'):
        head = ''.join(f'<th>{oh(c)}</th>' for c in it['head'])
        body = ''.join(f'<tr><td class="cc"><span class="cn" data-d="{k + 1}">{CHS[k]}</span></td>'
                       + ''.join(f'<td>{oh(c)}</td>' for c in r) + '</tr>' for k, r in enumerate(it['rows']))
        h += f'<div class="tw"><table class="ot chtab"><tr><th></th>{head}</tr>{body}</table></div>'
    else:
        h += '<div class="ch">' + ''.join(
            f'<div class="c"><span class="cn" data-d="{k + 1}">{CHS[k]}</span><span class="ct">{oh(o)}</span></div>'
            for k, o in enumerate(it['opts'])) + '</div>'
    return h


def build(src, out):
    s = json.load(open(src, encoding='utf-8'))
    items = []
    for k, it in enumerate(s['items']):
        t = it['type']
        if t == 'choice5':
            ans, answer = int(it['ans']), CHS[int(it['ans']) - 1]
        elif t == 'ox':
            ans, answer = (1 if it['answer'] == 'O' else 2), it['answer']
        elif t == 'grid':
            ans, answer = 0, grid_answer(grid_parse(it['lines'])[1])
        else:
            ans, answer = 0, it['answer']
        html = render(it)
        items.append({'id': s['id_from'] + k, 'area': s['area'], 'lvl': it.get('lvl') or s['lvl'],
                      'src': f'{s["src"]} · {it["no"]}번', 'kind': s['kind'], 'year': s.get('year', ''), 'pid': '',
                      'ord': 900000 + s['id_from'] % 100000 + k, 'html': html, 'qtype': 'short' if t == 'grid' else t, 'ans': ans,
                      'answer': answer, 'good': oh(it.get('good', '')),
                      'bad': [oh(b) for b in it.get('bad', [])], 'plain': G.plain(html)[:600]})
    data = {'src': s['src'], 'items': items, 'passages': []}
    bad = problems(data)
    if bad:
        raise SystemExit('검사 실패:\n' + '\n'.join(bad))
    json.dump(data, open(out, 'w', encoding='utf-8'), ensure_ascii=False)
    print(f'문항 {len(items)} ({", ".join(f"{q} {sum(1 for i in items if i["qtype"] == q)}" for q in QTYPES)}, 그중 칸 채우기 {sum(1 for i in items if 'class="gg"' in i['html'])}) → {out}')


def problems(d):
    out = []
    for it in d['items']:
        i, t = it['id'], it['qtype']
        if i < 100000:
            out.append(f'{i}: 번호는 100000 부터(모의고사 문항과 겹치지 않게)')
        if t not in QTYPES:
            out.append(f'{i}: 종류 {t!r}')
        if t == 'choice5' and (it['ans'] not in (1, 2, 3, 4, 5) or it['html'].count('class="cn"') != 5):
            out.append(f'{i}: 5지선다 정답·선지 수')
        if t == 'ox' and (it['ans'] not in (1, 2) or it['answer'] not in ('O', 'X')):
            out.append(f'{i}: OX 정답')
        if t == 'short' and (it['ans'] != 0 or not it['answer'].strip()
                             or ('<span class="sat"></span>' not in it['html'] and 'class="gg"' not in it['html'])):
            out.append(f'{i}: 단답 정답·답 칸')
        if it['lvl'] not in G.LVL_ORDER:
            out.append(f'{i}: 난도 {it["lvl"]!r}')
        if 'cn ok' in it['html']:
            out.append(f'{i}: 학생용 HTML 에 정답 표시')
        if not it['good'].strip():
            out.append(f'{i}: 해설이 비었습니다')
    return out


def main():
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == 'build':
        build(args[0], args[1])
        return
    d = json.load(open(args[0], encoding='utf-8'))
    bad = problems(d)
    if bad:
        raise SystemExit('검사 실패:\n' + '\n'.join(bad))
    print(f'검사 통과 — 문항 {len(d["items"])}')
    if cmd != 'put':
        return
    rows = [dict(it, active=True) for it in d['items']]
    G.rest('POST', '/gbank_items?on_conflict=id', rows, 'resolution=merge-duplicates,return=minimal')
    ids = ','.join(str(it['id']) for it in d['items'])
    from urllib.parse import quote
    G.rest('PATCH', f'/gbank_items?id=gte.100000&src=like.{quote(d["src"])}*&id=not.in.({ids})&active=is.true',
           {'active': False}, 'return=minimal')
    print('올렸습니다.')


if __name__ == '__main__':
    main()
