const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const b=await chromium.launch();const dir=process.argv[2];
for(const f of fs.readdirSync(dir).filter(x=>x.endsWith('.html'))){const p=await b.newPage();
await p.goto('file://'+dir+'/'+f,{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);
await p.pdf({path:dir+'/'+f.replace('.html','.pdf'),format:'A4',printBackground:true,preferCSSPageSize:true});await p.close();}
await b.close();})();
