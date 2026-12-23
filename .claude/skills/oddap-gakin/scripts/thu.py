from q import ga
import json,re,os,glob
import sys
D=sys.argv[1] if len(sys.argv)>1 else '2026-12-24'
cl=ga("tt_classes?book=eq.정규&select=class_id,day,start_time,name,teacher,roster")
cl=[c for c in cl if c['name'] and '고3' in c['name']]
byid={c['class_id']:c for c in cl}
def pl(t): return re.sub(r'\(.*?\)','',t).strip()
thu=[c for c in cl if (c['day']=='목' and not c['class_id'].startswith('w')) or c['class_id'].startswith('w261224')]
logs=ga("tt_log?apply_date=gte.2026-12-21&apply_date=lte.2026-12-27&select=kind,student,from_class_id,to_class_id,apply_date,reason")
off={l['from_class_id'] for l in logs if l['kind']=='주간반휴강' and l['apply_date']==D}
mv={l['from_class_id'] for l in logs if l['kind']=='주간반이동' and l['apply_date']==D}
att={}
for c in thu:
  if c['class_id'] in off or c['class_id'] in mv: print('휴강/이동',c['name']); continue
  for t in (c['roster'] or '').split(): att.setdefault(pl(t),[]).append(c['day']+c['start_time']+' '+c['name'])
for l in logs:
  s=pl(l['student'] or '')
  if not s: continue
  if l['kind'] in('1회','주간빼기') and l['from_class_id'] in {c['class_id'] for c in thu}:
    # out if apply date not D or it's 주간빼기 for D
    if l['kind']=='주간빼기' and l['apply_date']!=D: continue
    if l['kind']=='1회' and l['apply_date']==D: continue
    if s in att: print('빠짐',s,l['kind'],l['apply_date'],byid.get(l['to_class_id'] or '',{}).get('name')); att.pop(s,None)
  if l['kind'] in('1회','주간추가') and l['apply_date']==D and l['to_class_id'] in byid:
    print('들어옴',s,l['kind'],byid[l['to_class_id']]['name']); att.setdefault(s,[]).append('이동 '+byid[l['to_class_id']]['name'])
have={re.sub(r'^\d+_[^_]+_','',os.path.basename(f))[:-4] for f in glob.glob('rep2/*.pdf')+glob.glob('rep3/*.pdf')}
hv={re.sub(r'[A-Z]$','',h) for h in have}
print('목 등원',len(att))
for s,v in sorted(att.items()):
  ok = s in have or re.sub(r'[A-Z]$','',s) in hv
  if not ok: print('없음',s,v)
