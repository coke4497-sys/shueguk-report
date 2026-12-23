import sys,json,urllib.request,urllib.parse
sys.path.insert(0,'/home/user/shueguk-report/tools'); import reading_load as R
T=R.token()
def g(path):
    u=R.SB+'/rest/v1/'+urllib.parse.quote(path,safe="/?=&*.,():-_!")
    req=urllib.request.Request(u,headers={'apikey':R.KEY,'Authorization':'Bearer '+T})
    return json.load(urllib.request.urlopen(req))
def ga(path):
    out=[];o=0
    while True:
        r=g(path+('&' if '?' in path else '?')+'limit=1000&offset=%d'%o); out+=r
        if len(r)<1000: return out
        o+=1000
if __name__=='__main__':
    print(json.dumps(g(sys.argv[1]),ensure_ascii=False)[:int(sys.argv[2]) if len(sys.argv)>2 else 4000])
