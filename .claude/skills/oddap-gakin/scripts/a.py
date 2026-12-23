from q import ga,g
import json,collections
subs=ga("hwork_submissions?code=ilike.*wkly shueguk 고3*&select=id,ts,teacher,code,name,school,grade,got,total,detail,review,review_at&order=id")
json.dump(subs,open('subs3.json','w'),ensure_ascii=False)
print(len(subs))
c=collections.Counter((s['name'],s['school'],s['grade']) for s in subs)
for k,v in c.most_common(25): print(v,k)
print(sorted(set(s['code'] for s in subs)))
