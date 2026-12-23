from q import ga
import json
it=json.load(open('items.json'))
pids=sorted(set(i['pid'] for i in it if i.get('pid')))
P=ga("hwork_src_passages?pid=in.(%s)&select=pid,html"%','.join('"%s"'%p for p in pids))
print(len(pids),len(P))
json.dump(P,open('pas_all.json','w'),ensure_ascii=False)
for p in P: print(p['pid'],len(p['html']))
