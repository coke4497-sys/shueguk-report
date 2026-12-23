from q import ga
import json
cl=ga("tt_classes?book=eq.정규&class_id=not.like.w*&select=class_id,day,start_time,name,teacher,location,roster")
cl=[c for c in cl if c['name'] and '고3' in c['name']]
json.dump(cl,open('cl3.json','w'),ensure_ascii=False)
for c in cl: print(c['day'],c['start_time'],c['name'],c['teacher'],c['location'],len(c['roster'].split()))
