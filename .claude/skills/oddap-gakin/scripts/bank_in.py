# 지문마다 은행 입력(bank_in/<KEY>.json)을 만든다 — 지문 원문·문항·정답·해설·고3 전체 오답 통계
import json,re,os
os.makedirs('bank_in',exist_ok=True); os.makedirs('bank',exist_ok=True)
it=json.load(open('items.json')); P={p['pid']:p['html'] for p in json.load(open('pas_all.json'))}
st=json.load(open('st.json'))['stat']
for pid,h in P.items():
    key=pid.split('-')[-1]
    qs=[i for i in it if i.get('pid')==pid]; code=qs[0]['code']
    s=st.get(code,{'n':0,'q':{}})
    out={'key':key,'code':code,'title':code.split(' · ')[-1][3:],'area':'문학' if '문' in key else '독서',
      'passage_html':re.sub(r'<div class="src">WKLY SHUEGUK[^<]*</div>','',h),
      'questions':[{'no':q['no'],'html':q['html'],'ans':q['ans'],'expl':q['expl'],
         'go3_wrong':s['q'].get(str(q['no']),[0,0,[]])[0],'go3_n':s['q'].get(str(q['no']),[0,0,[]])[1],
         'common_wrong_picks':s['q'].get(str(q['no']),[0,0,[]])[2]} for q in sorted(qs,key=lambda x:x['no'])]}
    json.dump(out,open('bank_in/%s.json'%key,'w'),ensure_ascii=False,indent=1)
    print(key,out['title'],len(qs))
