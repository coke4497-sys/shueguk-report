#!/usr/bin/env python3
"""Shuefit 화법·작문 — 국어공방 22개정 교과서 '변형문제 화작형(.hwp) + 비문학형(.hwpx)' 한 쌍 → 지문 하나 (2026-12-05).

화작형 .hwp = 지문 + 03-02 핵심정리 + 09-03b 화작 OX + 09-04a~d 모의고사형·내용불일치형 (코드 21~25)
비문학형 .hwpx = 01 핵심정리(→ analysis) + 02 OX ~ 08 다지선다 (독서 모의고사와 같은 코드 02~08, 원 기출 없음)
지문은 화작형 것을 쓴다(비문학형 HWPX 는 대화·표 글자가 빠진다). 학원 자료라 파일·결과는 저장소 밖에 둔다.

  python3 -I tools/reading_speech.py <화작형.hwp> <비문학형.hwpx> <out.json> --book '비상 화법과 언어' --unit '3-(3)-2' \
      --title '모두의 만족을 이끄는 협상' --area 협상 [--subject 화법] [--by 이수경]
  python3 -I tools/reading_load.py put <out.json>
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import reading_hwp5 as R5  # noqa: E402
import reading_hwpx as RH  # noqa: E402
import reading_load as RLD  # noqa: E402

R5.SECS += [('09-03a', '21', '화작 OX'), ('09-03b', '21', '화작 OX'), ('09-04a', '22', '화작 모의고사형 1'),
            ('09-04b', '23', '화작 모의고사형 2'), ('09-04c', '24', '화작 내용불일치형'), ('09-04d', '25', '화작 모의고사형 3')]
NM = {'02': 'OX', '03': '표현법·내용 확인', '04': '내용 불일치', '05': '고난도 수능형', '06': '보기형', '07': '키워드 빈칸',
      '07_2': '주관식 내신형', '08': '다지선다'}


def item(code, name, i, it):
    return {'level': '교과서', 'code': code, 'sec_name': name, 'v': 1, 'ord': i + 1, 'kind': it['kind'], 'data': it,
            'plain': RLD.item_plain(it)}


def build(hwp, hwpx, opt):
    d, x = R5.convert(hwp), RH.convert(hwpx)
    items, analysis = [], []
    for s in d['sections']:
        if s['code'] == '?':
            sys.exit('모르는 구역(화작형): ' + s['name'])
        items += [item(s['code'], s['name'], i, it) for i, it in enumerate(s['items'])]
    for s in x['sections']:
        if s['code'] == '01':
            analysis = s['notes']; continue
        items += [item(s['code'], NM.get(s['code'], s['name']), i, it) for i, it in enumerate(s.get('items', []))]
    P = d['passage']
    notes = d['notes']
    if not notes:   # '03-02 핵심정리' 머리글이 빠진 파일(3-(2)-2) — 지문 끝에 붙은 '[1문단] …'부터를 핵심정리로
        k = next((k for k, b in enumerate(P['blocks']) if re.match(r'^\[1문단\]', RLD.plain(b.get('p', '')))), None)
        if k is not None:
            notes = [{'p': b['p']} for b in P['blocks'][k:] if b.get('p')]
            P = dict(P, blocks=P['blocks'][:k])
    slug = re.sub(r'[^0-9A-Za-z가-힣]', '', opt['book'])[:20]
    unit = re.sub(r'[()]', '', opt['unit'])
    return {
        'id': '%s-%s-%s' % (opt['subject'], slug, unit), 'title': opt['title'], 'src': slug + opt['unit'],
        'srcname': '%s %s' % (opt['book'], opt['unit']), 'kind': '교과서', 'area': opt['area'], 'grade': '',
        'subject': opt['subject'], 'review': '검수 중', 'uploaded_by': opt.get('by', ''),
        'data': {'passage': P, 'notes': notes, 'analysis': analysis, 'blanks': None, 'keys': [],
                 'book': opt['book'], 'unit': opt['unit'], 'author': '', 'levels': ['교과서'],
                 'file': '국어공방 변형문제 화작형·비문학형'},
        'imgs': {}, 'plain': RLD.plain(opt['title'] + ' ' + ' '.join(b.get('p', '') for b in P['blocks'])),
        'items': items, '_removed': d['removed'], '_fixed': d['fixed'],
    }


if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) < 3:
        sys.exit(__doc__)
    opt = {'subject': '화법'}
    for k in range(3, len(a) - 1, 2):
        opt[a[k].lstrip('-')] = a[k + 1]
    for k in ('book', 'unit', 'title', 'area'):
        if not opt.get(k):
            sys.exit('--%s 가 필요합니다' % k)
    p = build(a[0], a[1], opt)
    json.dump([p], open(a[2], 'w', encoding='utf8'), ensure_ascii=False)
    c = {}
    for it in p['items']:
        c[it['code'] + ' ' + it['sec_name']] = c.get(it['code'] + ' ' + it['sec_name'], 0) + 1
    print(p['id'], '| 문항', len(p['items']), c)
    RLD.check([p])
