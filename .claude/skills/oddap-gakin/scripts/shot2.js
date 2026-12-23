const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const f=process.argv[2];const p=await b.newPage();
await p.goto('file://'+f+'.html',{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);
await p.pdf({path:f+'.pdf',format:'A4',printBackground:true,preferCSSPageSize:true});
if(process.argv[3]){await p.setViewportSize({width:794,height:1123});const els=await p.$$('.pg');for(let i=0;i<els.length;i++)await els[i].screenshot({path:f+'_p'+(i+1)+'.png'});}
await b.close();})();
