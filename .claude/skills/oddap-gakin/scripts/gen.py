import json,re,html,collections,sys,os
E=html.escape
it=json.load(open('items.json')); P={p['pid']:p['html'] for p in json.load(open('pas_all.json'))}
ST=json.load(open('st.json'))['stat']
SUBS=json.load(open('subs3.json'))
CL=json.load(open('cl3.json'))
real=open('/home/user/shueguk-h-work/real.css').read()
HERE=os.path.dirname(os.path.abspath(__file__))
CSS=real+open(os.path.join(HERE,'style.css')).read()+open(os.path.join(HERE,'style2.css')).read()
TFULL={'슈':'이수경','현정':'우현정','선주':'배선주'}
CODES=sorted(set(i['code'] for i in it))
def keyof(code):
    p=[i.get('pid') for i in it if i['code']==code and i.get('pid')]
    if p: return p[0].split('-')[-1]
    return 'VOC' if '어휘' in code else 'GRAM'
KEY={c:keyof(c) for c in CODES}; CODE={v:k for k,v in KEY.items()}
def area(k): return {'VOC':'어휘','GRAM':'문법'}.get(k, '문학' if '문' in k else '독서')
def day(code): return re.search(r'DAY0\d',code).group(0)
B={}
for k in KEY.values():
    f='bank/%s.json'%k
    if os.path.exists(f): B[k]=json.load(open(f))
ITEM={(i['code'],i['no']):i for i in it}
NQ=collections.Counter(i['code'] for i in it)
# ---------- korean helpers ----------
def jong(ch): c=ord(ch)-0xAC00; return 0<=c<11172 and c%28!=0
def given(name):
    n=re.sub(r'[A-Z]$','',name); return n[1:] if len(n)>=3 else n
def call(name): g=given(name); return g+('아' if jong(g[-1]) else '야')
def ref(name): g=given(name); return g+('이' if jong(g[-1]) else '')
def eun(w): return w+('은' if jong(w[-1]) else '는')
def ga(w): return w+('가' if not w.endswith('이') and not jong(w[-1]) else ('가' if w.endswith('이') else '이'))
def refga(name): r=ref(name); return r+'가'
def refneun(name): r=ref(name); return r+'는'
def school_full(s): return s+'등학교' if s.endswith('고') else s
# ---------- grammar ----------
gs={i['no']:i for i in it if '문법' in i['code']}
PN=dict(명='명사',대='대명사',수='수사',동='동사',형='형용사',관='관형사',부='부사',감='감탄사',조='조사',접='접사')
SN=dict(주='주어',목='목적어',보='보어',서='서술어',관='관형어',부='부사어',독='독립어')
def ggrid(no): return json.loads(html.unescape(re.search(r'data-grid="([^"]+)"',gs[no]['html']).group(1)))
def gsent(no): return re.search(r'<b>(.*?)</b>',gs[no]['html']).group(1)
def parse(a): return [(p.split(),s) for p,s in re.findall(r'\[([^\]]*)\](\S)',a or '')]
def gridrow(no,det,fill,mark=True):
    g=ggrid(no); A=parse(det['ans']) if det else parse(gs[no]['ans']); M=parse(det.get('mine')) if det else []
    cells=[]
    for k,ej in enumerate(g['lines'][0]):
        ps,s=A[k]; mp,ms=M[k] if k<len(M) else ([],'')
        ws=''.join('<div class="w"><b>%s</b><i>%s</i></div>'%(w,PN.get(ps[j],ps[j]) if fill else '') for j,w in enumerate(ej['w']))
        bad=fill and mark and det and (mp!=ps or ms!=s)
        cells.append('<div class="ej%s"><div class="ws">%s</div><div class="sb">%s</div></div>'%(' bad' if bad else '',ws,SN[s] if fill else ''))
    return '<div class="gr"><div class="gq2"><span class="gno">%d</span>%s</div><div class="gl2">%s</div></div>'%(no,gsent(no),''.join(cells))
GCAT=[('kwan','관형사 vs 용언의 관형사형','기본형(‘-다’)으로 바꿀 수 있으면 용언이에요. 꾸미는 역할을 해도 품사는 동사·형용사 그대로입니다.'),
('su','수사 vs 관형사','뒤에 조사가 붙으면 수사, 바로 뒤 명사를 꾸미면 관형사예요.'),
('bo','보어와 주어','서술어가 ‘되다’, ‘아니다’일 때 ‘이/가’가 붙은 말만 보어예요. 그 밖의 ‘이/가’는 주어입니다.'),
('pred','안은문장의 서술어','관형절 속 용언은 관형어예요. 문장 전체의 서술어는 맨 뒤 용언입니다.'),
('dok','독립어 vs 부사어','감탄·부름·대답만 독립어예요. ‘과연’, ‘그러나’ 같은 부사는 부사어로 봅니다.'),
('pmisc','헷갈리는 낱말의 품사','‘-게’로 끝나도 용언일 수 있고, ‘및’은 부사예요. 대명사·명사도 다시 확인해요.'),
('smisc','그 밖의 문장 성분','서술어를 먼저 찾고, 그 서술어가 꼭 요구하는 말(주어·목적어·보어)부터 정해요.')]
GDX={'kwan':('‘빠른, 할, 헌’처럼 꾸미는 말을 관형사로 골랐어요.','기본형이 있으면 용언이에요. 품사는 그대로, 역할만 관형어.'),
'su':('수사와 관형사를 바꿔 골랐어요.','뒤에 조사가 붙는지, 명사를 바로 꾸미는지 봐요.'),
'bo':('‘이/가’만 보고 보어와 주어를 바꿔 골랐어요.','보어는 서술어가 ‘되다 · 아니다’일 때만이에요.'),
'pred':('관형절 속 용언과 문장 전체의 서술어를 섞었어요.','문장 맨 끝 용언이 서술어, 꾸미는 용언은 관형어예요.'),
'dok':('독립어와 부사어를 바꿔 골랐어요.','감탄·부름·대답만 독립어예요.'),
'pmisc':('낱말의 품사를 다른 품사로 골랐어요.','활용하는지, 조사가 붙는지부터 확인해요.'),
'smisc':('문장 성분을 다른 성분으로 골랐어요.','서술어를 먼저 찾고 필수 성분부터 정해요.')}
def gerrors(det_all):
    out=collections.defaultdict(list)
    for q,d in det_all.items():
        if d.get('ok') is not False: continue
        no=int(q); g=ggrid(no); A=parse(d['ans']); M=parse(d.get('mine'))
        for k,ej in enumerate(g['lines'][0]):
            if k>=len(A): break
            ps,s=A[k]; mp,ms=M[k] if k<len(M) else ([],'')
            for j,w in enumerate(ej['w']):
                c=ps[j] if j<len(ps) else ''; m=mp[j] if j<len(mp) else ''
                if c==m or not m: continue
                if m=='관' and c in('동','형'): cat='kwan'
                elif {c,m}<= {'수','관','명'} and ('수' in(c,m)): cat='su'
                else: cat='pmisc'
                out[cat].append((no,w,PN.get(c,c),PN.get(m,m)))
            if ms and ms!=s:
                if {s,ms}=={'주','보'}: cat='bo'
                elif {s,ms}=={'관','서'}: cat='pred'
                elif {s,ms}=={'독','부'}: cat='dok'
                else: cat='smisc'
                out[cat].append((no,''.join(ej['w']),SN.get(s,s),SN.get(ms,ms)))
    return out
OX3=[("‘빠른’, ‘아름다운’처럼 활용하는 말은 관형어로 쓰여도 품사는 형용사이다.","O"),("‘저 셋이 단짝이야’의 ‘셋’은 관형사이다.","X"),("‘한 끼만 먹었다’의 ‘한’은 수사이다.","X"),("보어는 ‘되다’, ‘아니다’ 앞에서 ‘이/가’가 붙은 말이다.","O"),("‘어머나, 벌써 꽃이 피었네.’의 ‘꽃이’는 보어이다.","X"),("‘어머나’는 감탄사이며 문장 성분은 독립어이다.","O"),("‘과연 그는 훌륭한 예술가로구나.’의 ‘과연’은 독립어이다.","X"),("‘단호하게 말했다’의 ‘단호하게’는 품사가 부사이다.","X"),("‘나에게 주셨다’의 ‘나’는 대명사이다.","O"),("‘이번 대회’의 ‘이번’은 명사이고, ‘우리 학교’의 ‘우리’는 대명사이다.","O"),("‘뜬 태양’, ‘헌 집’, ‘할 만큼’의 ‘뜬’, ‘헌’, ‘할’은 동사이다.","O"),("‘하늘에 뜬 태양이 눈부시다’ 전체의 서술어는 ‘뜬’이다.","X"),("‘정치 및 경제’의 ‘및’은 조사이다.","X"),("‘아이들로’의 ‘-들’은 접사이다.","O"),("‘달리기가 제일 빠른 친구이다’의 ‘제일’은 부사이다.","O")]
# ---------- first submissions ----------
first={}
for s in sorted(SUBS,key=lambda s:s['id']):
    k=(s['code'],s['name'],s['school'])
    if k not in first and s['name']!='박보검': first[k]=s
def qstat(code,q): return ST.get(code,{'q':{}})['q'].get(str(q))
def rate(code,q):
    x=qstat(code,q); return None if not x or not x[1] else 1-x[0]/x[1]
# ---------- reasons ----------
def reason(t):
    t=t or ''
    if re.search(r'실수|잘못 눌|잘못눌|눌러|누름|착각해서 눌|클릭',t): return 3
    if re.search(r'헷갈|고민|둘 중|두 개 중|애매',t): return 1
    if re.search(r'몰라|모르|이해(가|를)? ?(안|못)|이해하지 못|개념|뜻을',t): return 2
    return 0
RN=['지문 내용과 다르게 이해','두 선지 사이에서 헷갈림','개념·내용 이해 부족','누르기 실수']
RS=['지문을 다르게 읽음','헷갈림','이해 부족','실수']
RC=['#C77B86','#A595C4','#8FB3A0','#bbb']
def foot(p): return '<div class="ft"><span><i class="sac">Shueguk</i> 이수경국어 · 오답 각인 RE:PORT</span><span>H WORK에 입력한 기록으로 만듭니다 · %s</span></div>'%p
def oxrows(L): return ''.join('<div class="ox"><span class="on">%02d</span><span class="ot">%s</span><span class="ob">O</span><span class="ob">X</span></div>'%(i+1,t) for i,(t,a) in enumerate(L))
def oxkey(L): return ' · '.join('%d %s'%(i+1,a) for i,(t,a) in enumerate(L))
def pas(pid):
    h=P[pid].replace('318세기','18세기'); h=re.sub(r'<div class="src">WKLY SHUEGUK[^<]*</div>','',h)
    return '<div class="rq pasbox">%s</div>'%h
def qhtml(code,no):
    return '<div class="rt"><div class="rtno">%d</div><div class="rq">%s</div></div>'%(no,ITEM[(code,no)]['html'])
def sethead(n,ar,title,sub,parts):
    steps=''.join('<div class="st"><b>%s</b><span>%s</span></div>'%(a,b) for a,b in parts)
    return '<div class="sh"><div class="shn">SET %d</div><div><div class="sht">%s · %s</div><div class="shs">%s</div></div><div class="shm">40분</div></div><div class="steps">%s</div>'%(n,ar,title,sub,steps)
def optxt(code,no,pick):
    h=ITEM[(code,no)]['html']; cn='①②③④⑤'[int(pick)-1] if str(pick).isdigit() and 1<=int(pick)<=5 else str(pick)
    m=re.search(r'<span class="cn">%s</span>(.*?)</div>'%cn,h)
    t=html.unescape(re.sub('<[^>]+>','',m.group(1))).strip() if m else ''
    return cn,(t[:42]+'…' if len(t)>42 else t)
def has_cir(n): return '①②③④⑤'[n-1]

def build(name,school,idx,N):
    mine={c:first.get((c,name,school)) for c in CODES}
    took=[c for c in CODES if mine[c]]
    R=ref(name); C=call(name)
    # per item
    W=[];tot=0;ok=0;gtot=0;gsum=0
    by=collections.defaultdict(lambda:[0,0,0.0])  # area: ok, n, go3 rate sum
    for c in took:
        for q,d in (mine[c]['detail'] or {}).items():
            if d.get('ok') is None: continue
            a=area(KEY[c]); r=rate(c,q); tot+=1; by[a][1]+=1
            if r is not None: gsum+=r; gtot+=1; by[a][2]+=r
            if d['ok']: ok+=1; by[a][0]+=1
            else: W.append((c,int(q)))
    my=ok/tot if tot else 0; avg=gsum/gtot if gtot else 0
    wa=collections.Counter(area(KEY[c]) for c,q in W)
    cleared=sum(1 for c,q in W if ((mine[c]['review'] or {}).get(str(q)) or {}).get('cleared_at'))
    wtasks=[c for c in took if any(cc==c for cc,q in W)]
    done_t=[c for c in wtasks if mine[c].get('review_at')]
    left_t=[c for c in wtasks if not mine[c].get('review_at')]
    # reasons
    tries=[]
    for c in took:
        for q,r in (mine[c]['review'] or {}).items():
            for t in r.get('tries',[]):
                if (t.get('why_wrong') or '').strip(): tries.append((c,int(q),t['why_wrong'].strip()))
    rc=collections.Counter(reason(t) for c,q,t in tries)
    # classes
    toks=[]
    for cl in CL:
        for t in cl['roster'].split():
            if re.sub(r'\(.*?\)','',t)==name: toks.append(cl)
    clines=['%s %s %s · %s 선생님'%(cl['day'],cl['start_time'],cl['name'].replace('고3 ',''),TFULL.get(cl['teacher'],cl['teacher'])) for cl in toks[:2]]
    # ---------- choose sets ----------
    def pstat(k):
        c=CODE[k]; d=mine[c]
        if not d: return None
        n=sum(1 for q,x in d['detail'].items() if x.get('ok') is not None); w=sum(1 for q,x in d['detail'].items() if x.get('ok') is False)
        return w,n
    def go3rate(k):
        v=ST.get(CODE[k],{'q':{}})['q'];W_=sum(x[0] for x in v.values());N_=sum(x[1] for x in v.values()); return 1-W_/N_ if N_ else 1
    def pick(ar,excl):
        ks=[k for k in B if area(k)==ar and k not in excl]
        sc=[(pstat(k),k) for k in ks]
        cand=[(s[0],-go3rate(k),k) for s,k in sc if s and s[0]>0]
        if cand: cand.sort(reverse=True); return cand[0][2],'wrong'
        un=[(go3rate(k),k) for s,k in sc if not s]
        if un: un.sort(); return un[0][1],'new'
        tk=[(go3rate(k),k) for s,k in sc]; tk.sort(); return tk[0][1],'perfect'
    sets=[]; used=set()
    k1,m1=pick('독서',used); used.add(k1); sets.append(('독서',k1,m1,None))
    k2,m2=pick('문학',used); used.add(k2)
    ex=None
    if m2=='wrong':
        k2b,m2b=pick('문학',used)
        if m2b=='wrong':
            qs=[q for c,q in W if c==CODE[k2b]][:2]; ex=(k2b,qs)
    sets.append(('문학',k2,m2,ex))
    gdet=(mine[CODE['GRAM']] or {}).get('detail') if mine.get(CODE['GRAM']) else None
    gwrong=sorted(int(q) for q,d in (gdet or {}).items() if d.get('ok') is False)
    low=len(took)<12
    gsel=gwrong; gfill=[]
    if low and gdet:
        gr_=lambda q:(rate(CODE['GRAM'],q) if rate(CODE['GRAM'],q) is not None else 1)
        gsel=sorted(gwrong,key=gr_)[:15]
        if len(gsel)<15:
            gfill=[q for q in sorted(map(int,gdet),key=gr_) if q not in gwrong][:15-len(gsel)]
        gsel=sorted(gsel+gfill)
    if len(gwrong)>=4: sets.append(('문법','GRAM','wrong',None))
    else:
        # next worst passage of any area
        best=None
        for ar in ('독서','문학'):
            k,m=pick(ar,used|({ex[0]} if ex else set()))
            s=pstat(k); sc=(s[0] if s and m=='wrong' else -1)
            if best is None or sc>best[0]: best=(sc,ar,k,m)
        sets.append((best[1],best[2],best[3],None)); used.add(best[2])
    # ---------- page 1 ----------
    sub=len(took)
    best_t=[c for c in took if c in mine and all(x.get('ok') is not False for x in mine[c]['detail'].values()) and KEY[c] in B]
    gaps=[(by[a][2]/by[a][1]-by[a][0]/by[a][1],a) for a in by if by[a][1]]
    gaps.sort(reverse=True)
    worst=sets[0] if sets[0][2]=='wrong' else None
    def setname(s): ar,k,m,ex=s; return ('품사와 문장 성분' if k=='GRAM' else B[k]['short']+' · '+B[k]['topic'])
    o=[]
    o.append('<section class="pg"><div class="top"><div class="brand"><i class="sac">Shueguk</i><div class="ttl">오답 각인 <em>RE:PORT</em></div><div class="tag1">틀린 문제는 다시 풀 때가 아니라, 다시 읽을 때 내 것이 됩니다.</div></div>')
    o.append('<div class="who"><img src="file:///home/user/shueguk-gramma/assets/sk-study.png"><div><b>%s</b> 학생<small>고3 · %s%s</small></div></div></div>'%(E(name),school_full(school),''.join('<br>'+E(x) for x in clines)))
    o.append('<div class="rule"></div><div class="meta"><span>12월호 · 정규 1주차 (2026. 12. 16 – 12. 22) · wkly shueguk 고3 1호 17과제 기준</span><span>No. 2027-%02d</span></div>'%idx)
    lead='1주차 주간 과제 <b>17개를 하나도 빠짐없이</b> 냈어.' if sub==17 else '1주차 주간 과제 17개 중 <b>%d개</b>를 냈어.'%sub
    if W: lead+=' 틀린 %d문항 가운데 <b>%d문항은 오답하기로 다시 풀어 맞혔고</b>.'%(len(W),cleared) if cleared else ' 틀린 문항은 %d개야.'%len(W)
    lead+=' 이번 리포트에는 1주차에 다시 잡을 세 곳, <b>%s</b>을 모았어. 40분씩 세 번이면 충분히 다시 잡을 수 있어.'%' · '.join(setname(s) for s in sets)
    o.append('<div class="msg"><img src="file:///home/user/shueguk-report/assets/sk-desk.png"><div class="bub">%s, %s</div></div>'%(C,lead))
    if low:
        miss=[c for c in CODES if not mine[c]]
        ml=' · '.join('%s %s'%(day(c),'어휘' if KEY[c]=='VOC' else ('문법' if KEY[c]=='GRAM' else html.unescape(B[KEY[c]]['short']))) for c in miss)
        o.append('<div class="lowb"><div class="lv"><span>수행률</span><b>%d%%</b><small>17개 중 %d개 제출</small></div><div class="lt"><b>아직 내지 않은 과제 %d개</b>%s<div class="ln">이번 리포트의 세트는 %s 틀린 문항과 <b>고3 전체가 많이 틀린 지문·문장</b>으로 다른 친구들과 같은 양(40분 × 3세트)을 채웠어요. 내지 않은 과제도 이번 주에 꼭 마무리해요.</div></div></div>'%(round(len(took)/17*100),len(took),len(miss),E(ml),refga(name)))
    o.append('<div class="sec"><span class="n">1</span><b>%s의 학습 분석</b><small>ANALYSIS</small><span class="r">( ) 안은 같은 문항의 고3 전체 정답률 · 과제마다 처음 낸 답 기준</span></div>'%R)
    o.append('<div class="tiles"><div class="tile%s"><div class="l">수행률</div><div class="v">%d<small>%%</small></div><div class="s">배정 17개 중 %d개 제출</div></div>'%(' warn' if sub<12 else '',round(sub/17*100),sub))
    o.append('<div class="tile%s"><div class="l">1차 정답률</div><div class="v">%d<small>%%</small></div><div class="s">%d문항 중 %d문항 · (%d%%)</div></div>'%(' warn' if my<avg-0.05 else '',round(my*100),tot,ok,round(avg*100)))
    o.append('<div class="tile"><div class="l">오답</div><div class="v">%d<small>문항</small></div><div class="s">%s</div></div>'%(len(W),' · '.join('%s %d'%(a,wa[a]) for a in ('문법','독서','문학','어휘') if wa[a]) or '없음'))
    o.append('<div class="tile"><div class="l">오답 클리어</div><div class="v">%d<small>/%d</small></div><div class="s">오답하기 끝낸 과제 %d / %d</div></div></div>'%(cleared,len(W),len(done_t),len(wtasks)))
    bars=''
    for a in ('어휘','문학','문법','독서'):
        if not by[a][1]: continue
        m=by[a][0]/by[a][1]; g=by[a][2]/by[a][1]; low=m<g-0.05
        bars+='<div class="bar"><span>%s</span><div class="bt"><i%s style="width:%d%%"></i><u style="left:%d%%"></u></div><b%s>%d%%</b></div>'%(a,' class="low"' if low else '',round(m*100),round(g*100),' class="low"' if low else '',round(m*100))
    if gaps and gaps[0][0]>0.05: note='%s는 고3 평균과 %d%%p 차이입니다.'%(gaps[0][1],round(gaps[0][0]*100))
    elif gaps: note='모든 영역이 고3 평균과 비슷하거나 더 높아요.'
    else: note=''
    if worst:
        w,n=pstat(worst[1]); note+=' 특히 %s %s %d문항 중 %d문항을 놓쳤어요.'%(day(CODE[worst[1]]),B[worst[1]]['short'],n,w)
    o.append('<div class="two"><div class="box"><h4>영역별 1차 정답률 <span>| 고3 평균</span></h4>%s<div class="note">%s</div></div>'%(bars,note))
    nt=sum(rc.values())
    if nt:
        stack=''.join('<div style="width:%d%%;background:%s">%s</div>'%(max(3,round(rc[i]/nt*100)),RC[i],('%s %d'%(RS[i],rc[i])) if rc[i]/nt>=0.18 else ('%d'%rc[i] if rc[i]/nt>=0.08 else '')) for i in range(4) if rc[i])
        lg=''.join('<span><i style="background:%s"></i>%s · %d</span>'%(RC[i],RN[i],rc[i]) for i in range(4) if rc[i])
        qs=sorted([t for c,q,t in tries if 18<=len(t)<=70],key=lambda t:-len(t))[:2] or [t[:70] for c,q,t in tries[:2]]
        o.append('<div class="box"><h4>오답하기에 적은 이유 %d개 <span>%s 직접 쓴 말</span></h4><div class="stack">%s</div><div class="lg">%s</div>%s</div></div>'%(nt,refga(name),stack,lg,''.join('<div class="quote">“%s”</div>'%E(t) for t in qs)))
    else:
        o.append('<div class="box"><h4>오답하기에 적은 이유</h4><p style="font-size:11px;line-height:1.7">아직 오답하기에 적은 이유가 없어요. 틀린 문항마다 <b>왜 그 선지를 골랐는지</b> 한 줄씩 적으면 다음 리포트에서 %s 읽는 습관을 더 정확히 짚어 드릴게요.</p></div></div>'%(eun(R)))
    good=[]
    if sub==17: good.append('배정된 과제를 <b>모두 제출</b>했어요.')
    elif sub>=12: good.append('과제 17개 중 <b>%d개</b>를 제출했어요.'%sub)
    if by['어휘'][1]: good.append('어휘는 %d문항 중 %d문항을 맞혔어요.'%(by['어휘'][1],by['어휘'][0]))
    if best_t:
        bb=sorted(best_t,key=lambda c:go3rate(KEY[c]))[:2]
        good.append('%s %s 한 문항도 틀리지 않았어요.'%(' · '.join('%s %d문항'%(B[KEY[c]]['short'],NQ[c]) for c in bb),'모두' if len(bb)>1 else '은'))
    if W and cleared>=len(W)/2: good.append('오답하기로 틀린 문제의 절반 넘게 스스로 고쳐 맞힌 점도 큰 힘입니다.')
    elif my>=avg: good.append('1차 정답률이 같은 문항 고3 평균보다 높아요.')
    if not good: good.append('과제를 시작한 것이 첫걸음이에요.')
    top=rc.most_common(1)[0][0] if nt else None
    rx={0:'오답 이유 %d개 중 %d개가 <b>‘지문 내용을 다르게 읽음’</b>이에요. 선지를 고르기 전에 <b>그 선지가 가리키는 문장을 지문에서 찾아 밑줄 하나</b>를 긋는 습관부터 들여요.',
        1:'오답 이유 %d개 중 %d개가 <b>‘두 선지 사이에서 헷갈림’</b>이에요. 남은 두 선지는 <b>지문의 어느 문장과 어긋나는지</b>를 하나씩 적어 보고 고르세요.',
        2:'오답 이유 %d개 중 %d개가 <b>‘개념·내용 이해 부족’</b>이에요. 모르는 개념은 해설을 읽고 <b>내 말로 한 줄 정리</b>한 뒤 다시 풀어요.',
        3:'오답 이유 %d개 중 %d개가 <b>‘누르기 실수’</b>예요. 답을 누른 뒤 <b>번호를 한 번 더 확인</b>하는 습관을 들여요.'}
    p=(rx[top]%(nt,rc[top])) if top is not None else '틀린 문항마다 오답하기에 이유를 한 줄씩 적어 보세요. 이유를 적는 순간 내가 어디서 막혔는지 보여요.'
    if sub<17: p+=' 아직 내지 않은 과제 %d개도 이번 주에 마무리해요.'%(17-sub)
    if left_t: p+=' 오답하기가 남은 과제 %d개(%s)도 이번 주에 끝내요.'%(len(left_t),' · '.join('문법' if KEY[c]=='GRAM' else ('어휘' if KEY[c]=='VOC' else B[KEY[c]]['short']) for c in left_t[:3]))
    o.append('<div class="two"><div class="box good"><h4>잘하고 있어요</h4><p>%s</p></div><div class="box rx"><h4>이번 달 처방</h4><p>%s</p></div></div>'%(' '.join(good),p))
    o.append('<div class="box" style="margin-top:8px"><h4>오늘 할 공부 · 40분 × 3세트</h4><div class="flow">%s<div><b>세트마다</b>다시 읽기 10분 · OX 10분 · 리테스트 20분</div></div></div>'%''.join('<div><b>SET %d · %s</b>%s</div>'%(i+1,s[0],setname(s)) for i,s in enumerate(sets)))
    o.append(foot(1)+'</section>')
    # ---------- page 2 ----------
    cards=collections.OrderedDict()
    for c,q in W:
        k=KEY[c]
        if k in B:
            cp=B[k]['concepts'].get(str(q))
            if not cp: continue
            key=(k,cp['title'])
            cards.setdefault(key,{'area':area(k),'t':cp['title'],'dx':cp['dx'],'rx':cp['rx'],'n':0,'k':k})['n']+=1
    ge=gerrors(gdet or {})
    for cat,title,_ in GCAT:
        if ge.get(cat):
            exs=ge[cat]; ex=' · '.join('‘%s’'%w for no,w,cc,mm in exs[:3])
            cards[('G',cat)]={'area':'문법','t':title,'dx':'%s%s 다르게 골랐어요.'%(ex,'을' if jong(exs[min(2,len(exs)-1)][1][-1]) else '를'),'rx':GDX[cat][1],'n':len(set(no for no,*_ in exs)),'k':'GRAM','unit':'문장'}
    SK={x[1] for x in sets}|({sets[1][3][0]} if sets[1][3] else set()); pc=sorted([v for v in cards.values() if v['k']!='GRAM'],key=lambda v:(v['k'] not in SK,-v['n'])); gc=sorted([v for v in cards.values() if v['k']=='GRAM'],key=lambda v:-v['n'])
    cl_=gc[:2]+pc[:6-min(2,len(gc))]
    if len(cl_)<6: cl_+=[v for v in gc[2:]+pc if v not in cl_][:6-len(cl_)]
    cl_.sort(key=lambda v:(v['area']!='독서',v['area']!='문학',-v['n']))
    ch=''
    for v in cl_:
        unit=v.get('unit','문항')
        if v['k']!='GRAM':
            w,n=pstat(v['k']); em='%s %d문항 오답'%(B[v['k']]['short'],v['n'])
        else: em='%d%s 오답'%(v['n'],unit)
        ch+='<div class="cd"><div class="tp"><span>%s</span><em>%s</em></div><h5>%s</h5><p><b>진단</b>%s</p><p><b class="g">처방</b>%s</p></div>'%(v['area'],em,E(v['t']),v['dx'],v['rx'])
    o.append('<section class="pg"><div class="top"><div><span class="sac" style="font-size:20px;color:#4C6E66">Shueguk</span> <b style="font-family:\'Do Hyeon\';font-weight:400;font-size:18px">오답 각인 <span style="color:#8db8ad">RE:PORT</span> · 놓친 개념</b></div><div class="sample">%s · 고3 · 12월호</div></div><div class="rule"></div>'%E(name))
    if ch:
        o.append('<div class="sec"><span class="n">2</span><b>%s 놓친 개념</b><small>MISSED CONCEPTS</small><span class="r">틀린 문항이 많은 개념부터 골랐어요</span></div><div class="cards">%s</div>'%(refga(name),ch))
    else:
        o.append('<div class="sec"><span class="n">2</span><b>%s 놓친 개념</b><small>MISSED CONCEPTS</small></div><p style="font-size:11px">1주차에 낸 과제에서 틀린 문항이 거의 없어요. 아래 고3 전체가 많이 틀린 문항으로 실력을 더 다져요.</p>'%refga(name))
    L=[]
    for c,v in ST.items():
        for q,(w,n,top3) in v['q'].items():
            if n>=10: L.append((w/n,c,int(q)))
    L.sort(reverse=True); L=[x for x in L if KEY[x[1]]=='GRAM'][:3]+[x for x in L if KEY[x[1]]!='GRAM'][:5]; L.sort(reverse=True)
    rows='';hit=0;take=0
    for r_,c,q in L:
        k=KEY[c]; d=mine.get(c)
        res=''
        if d and str(q) in d['detail']:
            take+=1
            if d['detail'][str(q)].get('ok') is False: res='<td class="x">✕</td>'; hit+=1
            else: res='<td class="o">○</td>'
        else: res='<td>−</td>'
        lab=gsent(q) if k=='GRAM' else (B[k]['qlabel'].get(str(q),'') if k in B else '')
        nm='문법 %d'%q if k=='GRAM' else '%s %s %d'%(day(c),area(k),q)
        rows+='<tr><td>%s</td><td class="l">%s</td><td class="pct">%d%%</td>%s</tr>'%(nm,lab,round((1-r_)*100),res)
    rr='%s 아래 %d문항 중 %d문항을 틀렸어요'%(refneun(name),take,hit) if take else '아직 풀지 않은 문항들이에요'
    o.append('<div class="sec"><span class="n">3</span><b>고3 전체가 많이 틀린 문항</b><small>HARD FOR EVERYONE</small><span class="r">%s</span></div><table class="t"><tr><th>과제</th><th>문항</th><th>고3 정답률</th><th>%s</th></tr>%s</table>'%(rr,E(given(name)),rows))
    rows=''
    for c in CODES:
        k=KEY[c]; d=mine[c]; nm='어휘 1주차' if k=='VOC' else ('문법' if k=='GRAM' else html.unescape(B[k]['title']) if k in B else c.split(' · ')[-1][3:])
        v=ST.get(c,{'q':{}})['q']; Wg=sum(x[0] for x in v.values()); Ng=sum(x[1] for x in v.values()); g3=round(100-100*Wg/Ng) if Ng else 0
        if not d: rows+='<tr><td>%s</td><td class="l">%s</td><td>−</td><td class="pct">−</td><td>%d%%</td><td><span class="x">미제출</span></td></tr>'%(day(c),E(nm[:24]),g3); continue
        n=sum(1 for x in d['detail'].values() if x.get('ok') is not None); w=sum(1 for x in d['detail'].values() if x.get('ok') is False)
        pc=round(100*(n-w)/n) if n else 0
        st_='만점' if w==0 else ('끝냄' if d.get('review_at') else '<span class="x">남음</span>')
        rows+='<tr><td>%s</td><td class="l">%s</td><td>%d/%d</td><td class="pct %s">%d%%</td><td>%d%%</td><td>%s</td></tr>'%(day(c),E(nm[:24]),n-w,n,'x' if pc<g3-10 else '',pc,g3,st_)
    o.append('<div class="sec"><span class="n">4</span><b>과제별 1차 정답률</b><small>BY TASK</small><span class="r">붉은 숫자 = 고3 평균보다 10%%p 넘게 낮음</span></div><table class="t"><tr><th>DAY</th><th>과제</th><th>맞힘</th><th>%s</th><th>고3</th><th>오답하기</th></tr>%s</table>'%(E(given(name)),rows))
    o.append(foot(2)+'</section>')
    # ---------- sets ----------
    keys=[]
    for si,(ar,k,m,ex) in enumerate(sets,1):
        pg=si+2
        if k=='GRAM':
            n=len(gwrong); g3=ST[CODE['GRAM']]['q']; gr=round(100-100*sum(x[0] for x in g3.values())/sum(x[1] for x in g3.values()))
            gsub_='30칸 중 %d칸 오답 · 고3 전체 정답률 %d%%'%(n,gr)
            if gfill: gsub_+=' · 고3이 많이 틀린 %d문장을 더해 15문장'%len(gfill)
            elif len(gsel)<n: gsub_+=' · 고3이 많이 틀린 순으로 15문장'
            o.append('<section class="pg">'+sethead(si,'문법','품사와 문장 성분',gsub_,[('① 개념 다시 읽기 10분','헷갈린 구분 다시 보기'),('② OX 퀴즈 10분','15문항'),('③ 리테스트 20분','%d문장 다시 분석'%len(gsel))]))
            o.append('<div class="pt">SET %d · ① 개념 다시 읽기 <small>붉은 글씨는 %s 1주차에 고른 답 · 10분</small></div><div class="concept">'%(si,refga(name)))
            for cat,title,rule in GCAT:
                if not ge.get(cat): continue
                exs=ge[cat][:3]
                o.append('<div class="cc"><h5>%s</h5>%s<div class="ex">%s</div></div>'%(title,rule,'<br>'.join('%s → <b>%s</b> <span class="mine">· %s: %s</span>'%(w,cc,E(given(name)),mm) for no,w,cc,mm in exs)))
            o.append('</div><div class="task"><b>직접 써 보기</b> — 위에서 가장 헷갈린 구분 하나를 골라, 내가 만든 예문 하나로 다시 설명해 보세요.<br><span class="line"></span><br><span class="line"></span></div>'+foot('SET %d · 개념 다시 읽기'%si)+'</section>')
            o.append('<section class="pg"><div class="pt">SET %d · ② OX 퀴즈 <small>10분</small></div><div class="oxl">%s</div><div class="oxsc">맞힌 개수 ____ / 15</div>%s</section>'%(si,oxrows(OX3),foot('SET %d · OX 퀴즈'%si)))
            o.append('<section class="pg"><div class="pt">SET %d · ③ 리테스트 <small>단어 아래에 품사, 어절 아래에 문장 성분을 쓰세요 · 20분</small></div><div class="legend">품사 — 명사 · 대명사 · 수사 · 동사 · 형용사 · 관형사 · 부사 · 감탄사 · 조사 · 접사 &nbsp;|&nbsp; 성분 — 주어 · 목적어 · 보어 · 서술어 · 관형어 · 부사어 · 독립어</div>%s%s</section>'%(si,''.join(gridrow(q,gdet[str(q)],False) for q in gsel),foot('SET %d · 리테스트'%si)))
            keys.append(('<div class="kb"><b>SET %d OX</b> %s</div><div class="kb"><b>SET %d 리테스트</b> 붉은 테두리 = 1주차에 %s 틀린 어절</div>'%(si,oxkey(OX3),si,refga(name)))+''.join(gridrow(q,gdet[str(q)],True) for q in gsel))
            continue
        b=B[k]; c=CODE[k]; d=mine.get(c); s=pstat(k)
        g3=round(go3rate(k)*100); nq=NQ[c]
        if m=='wrong': sub_='%s %d문항 중 %d문항 오답 · 고3 전체 정답률 %d%%'%(b['short'],s[1],s[0],g3)
        elif m=='new': sub_='%s 아직 내지 않은 과제 · 고3 전체 정답률 %d%%'%(b['short'],g3)
        else: sub_='%s 만점 · 고3 전체 정답률 %d%% · 한 번 더 다지기'%(b['short'],g3)
        if ex: sub_+=' · %s %s번도 함께'%(B[ex[0]]['short'],'·'.join(map(str,ex[1])))
        mywrong=[int(q) for q,x in (d['detail'] if d else {}).items() if x.get('ok') is False]
        rt_n=nq+(len(ex[1]) if ex else 0)
        o.append('<section class="pg">'+sethead(si,ar,b['short'],sub_,[('① 다시 읽기 10분','근거 문장을 표시하며 읽어요'),('② OX 퀴즈 10분','15문항 · 지문을 보며'),('③ 리테스트 20분','%d문항 다시 풀기'%rt_n)]))
        o.append('<div class="pt">SET %d · ① 다시 읽을 문단 <small>노란 칸은 근거 문장 · 10분</small></div>'%si)
        for blk in b['reread']: o.append('<div class="rr"><span class="lab">%s</span>%s</div>'%(blk['label'],blk['html']))
        # side
        picks=''
        for q in sorted(mywrong):
            rv=((d['review'] or {}).get(str(q)) or {}); t0=(rv.get('tries') or [{}])[0]
            mp=d['detail'][str(q)].get('mine')
            cn,ot=optxt(c,q,mp) if mp else ('','')
            why=(t0.get('why_wrong') or '').strip()
            picks+='<div class="pk"><b>%d번</b> %s %s%s</div>'%(q,cn,E(ot),('<i>“%s”</i>'%E(why[:60]+('…' if len(why)>60 else ''))) if why else '')
        notes=''.join('<div class="nt"><b>%s번</b> %s</div>'%(q,b['notes'][str(q)]) for q in sorted(map(int,b['notes'])) if (not mywrong or q in mywrong))
        side='<div class="side"%s>'%('' if picks else ' style="grid-template-columns:1.6fr 1fr"')
        if picks: side+='<div class="sd p"><b>%s 고른 선지</b>%s</div>'%(refga(name),picks)
        side+='<div class="sd m"><b>이렇게 읽어요</b>%s</div><div class="sd l"><b>슈콩이 한마디</b>%s</div></div>'%(notes,b['tip'])
        o.append(side)
        if b.get('task'): o.append('<div class="task">%s</div>'%b['task'])
        o.append(foot('SET %d · 다시 읽을 문단'%si)+'</section>')
        pid=[i['pid'] for i in it if i['code']==c][0]
        o.append('<section class="pg"><div class="pt">SET %d · ② OX 퀴즈 <small>지문을 보며 풀어요 · 10분</small></div>%s<div class="oxl">%s</div><div class="oxsc">맞힌 개수 ____ / 15 &nbsp; · &nbsp; 답마다 지문의 근거 문장에 번호를 적고 밑줄 긋기</div>%s</section>'%(si,pas(pid),oxrows(b['ox']),foot('SET %d · OX 퀴즈'%si)))
        rt='<section class="pg"><div class="pt">SET %d · ③ 리테스트 <small>WKLY 고3 1호 %s %s · 20분</small></div>'%(si,day(c),ar)+pas(pid)+'<div class="rts">'+''.join(qhtml(c,n) for n in range(1,nq+1))+'</div>'
        kk='<div class="kb"><b>SET %d OX</b> %s</div><div class="kb"><b>SET %d 리테스트</b> %s'%(si,oxkey(b['ox']),si,' · '.join('%d %s'%(n,ITEM[(c,n)]['ans']) for n in range(1,nq+1)))
        if ex:
            c2=CODE[ex[0]]; pid2=[i['pid'] for i in it if i['code']==c2][0]
            rt+='<div class="rts2">'+pas(pid2)+''.join(qhtml(c2,n) for n in ex[1])+'</div>'
            kk+=' &nbsp;/&nbsp; %s %s'%(B[ex[0]]['short'],' · '.join('%d %s'%(n,ITEM[(c2,n)]['ans']) for n in ex[1]))
        o.append(rt+foot('SET %d · 리테스트'%si)+'</section>'); keys.append(kk+'</div>')
    o.append('<section class="pg key"><div class="pt">정답 · 교사용</div>'+''.join(keys)+foot('정답')+'</section>')
    doc='<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>오답 각인 RE:PORT · %s · 12월호</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&family=Gowun+Dodum&family=Do+Hyeon&display=swap"><style>@font-face{font-family:Sacramento;src:url(file:///home/user/shueguk-hub/assets/fonts/Sacramento-Regular.woff2)}%s</style></head><body>%s</body></html>'%(E(name),CSS,''.join(o))
    return doc,[(s[0],s[1],s[2]) for s in sets]

def roster():
    c=collections.defaultdict(set)
    for x in SUBS:
        if x['name']!='박보검': c[(x['name'],x['school'])].add(x['code'])
    L=[k for k,v in c.items() if len(v)>=8]
    L.sort(key=lambda k:(k[1],k[0])); return L
if __name__=='__main__':
    L=roster(); only=sys.argv[1:]
    for n in only:
        if n not in [a for a,b in L]:
            sc=[x['school'] for x in SUBS if x['name']==n][0]; L.append((n,sc))
    OUT=os.environ.get('OUT','rep2');os.makedirs(OUT,exist_ok=True); man=[]
    for i,(n,s) in enumerate(L,1):
        if only and n not in only: continue
        doc,sets=build(n,s,i,len(L))
        fn=OUT+'/%02d_%s_%s.html'%(i,s,n); open(fn,'w').write(doc); man.append((fn,n,s,sets)); print(i,n,s,sets)
    json.dump(man,open(OUT+'/man.json','w'),ensure_ascii=False)
