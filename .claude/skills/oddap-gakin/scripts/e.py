from q import ga
import json,re
def strip(h): return re.sub(r'\s+',' ',re.sub(r'<[^>]+>',' ',h or '')).strip()
items=ga("hwork_src_items?code=ilike.*wkly shueguk 고3 1호*&select=code,no,html,ans,expl,wrong,pid,type&order=code,no")
json.dump(items,open('items.json','w'),ensure_ascii=False)
pids=sorted(set(i['pid'] for i in items if i['pid']))
print(len(items),pids)
for it in items:
    if any(w in it['code'] for w in ['DAY04 · 03','DAY03 · 01','DAY03 · 02 청산']):
        print('###',it['code'][18:45],it['no'],it['ans'],it['pid']); print(strip(it['html'])[:600]); print('EX',strip(it['expl'])[:350])
