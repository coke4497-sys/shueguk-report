"""tt_2027_apply.py 이름 잇기 검사 — 가짜 rest 로 build() 만 돌린다(DB 안 건드림).
  python3 tools/tt-2027-apply-test.py
"""
import os
import sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tt_2027_apply as t
STU=[{'id':1,'name':'김가나','school':'화정고','grade':'2026 고등 1학년','enrolled':'재원'},
     {'id':2,'name':'박다라A','school':'백양고','grade':'2026 고등 1학년','enrolled':'재원'},
     {'id':3,'name':'이마바','school':'화정고','grade':'2026 중등 3학년','enrolled':'재원'},
     {'id':4,'name':'최사아','school':'화정중','grade':'2026 중등 3학년','enrolled':'재원'}]
CLS=[{'id':'g1','day':'수','start':'5:30','end':'7:00','center':'본원','teacher':'슈','name':'고2 가','grade':'고2','part':'가'},
     {'id':'h1','day':'토','start':'5:30','end':'7:00','center':'화정센터','teacher':'지원','name':'고1 가','grade':'고1','part':'가'}]
STS=[{'student':'김가나(입학예정)','school':'화정고','ga':'g1'},{'student':'박다라B','school':'백양고','ga':'g1'},
     {'student':'박다라','school':'백양고','ga':'g1'},{'student':'이마바','school':'화정중','ga':'h1'},
     {'student':'최사아','school':'화정중학교','ga':'h1'},{'student':'김가나','school':'화정','ga':'g1'}]
def rest(m,path,*a,**k):
    if path.startswith('/students'): return STU if 'offset=0' in path else []
    if path.startswith('/tt_classes'): return [] 
    if path.startswith('/tt_plan_config'): return [{'classes':CLS,'cap':9}]
    if path.startswith('/tt_plan_students'): return STS if '정규' in __import__('urllib.parse').parse.unquote(path) else []
    return []
t.rest=rest
olds,new,slots,unreg,warn=t.build()[:5]
ros = {n['name']: n['roster'].split() for n in new if n['book'] == '정규'}
ok = 0
def chk(c, m):
    global ok
    print(('ok  ' if c else 'FAIL ') + m); ok += bool(c)
    if not c: raise SystemExit(1)
chk('김가나(입학예정)' in ros['고2 가'], '등록 전 표기는 재원생과 잇지 않음')
chk('박다라B(입학예정)' in ros['고2 가'], 'B 는 떼지 않음(A 학생과 잇지 않음)')
chk('박다라A' in ros['고2 가'], '이름만 적으면 A 붙여서 잇기')
chk('이마바(입학예정)' in ros['고1 가'], '화정중 ↔ 화정고는 다른 학교')
chk('최사아' in ros['고1 가'], "'화정중학교' = '화정중'")
chk('김가나' in ros['고2 가'], "학교 '화정'(구분 없음)은 이름 부분으로")
chk(sorted(slots) == [1, 2, 4], '학생정보 바꿀 학생 = 이어진 학생만')
print('%d건 통과' % ok)
