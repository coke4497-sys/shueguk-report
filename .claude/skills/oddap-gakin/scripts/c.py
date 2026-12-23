from q import ga
import json,collections
subs=json.load(open('subs3.json'))
# first submission per student per task
first={}
for s in sorted(subs,key=lambda s:s['id']):
    k=(s['code'],s['name'],s['school'])
    if k not in first and s['name']!='박보검': first[k]=s
codes=sorted(set(s['code'] for s in subs))
stat={}
for c in codes:
    rows=[s for k,s in first.items() if k[0]==c]
    qs=collections.defaultdict(lambda:[0,0,collections.Counter()])
    for s in rows:
        for q,d in (s['detail'] or {}).items():
            if d.get('ok') is None: continue
            qs[q][1]+=1
            if not d['ok']: qs[q][0]+=1; qs[q][2][str(d.get('mine'))]+=1
    stat[c]={'n':len(rows),'q':{q:[v[0],v[1],v[2].most_common(3)] for q,v in qs.items()}}
json.dump({'stat':stat},open('st.json','w'),ensure_ascii=False)
print(len(stat),'과제')
