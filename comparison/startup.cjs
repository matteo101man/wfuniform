const {webkit,devices}=require('playwright'),fs=require('fs');
(async()=>{const b=await webkit.launch(),samples={original:[],port:[]};try{
  for(const kind of ['original','port','port','original','original','port']){
   const context=await b.newContext({...devices['iPhone 13']});const p=await context.newPage();
   await p.addInitScript(()=>{window.readyTime=0;new MutationObserver(()=>{if(!window.readyTime&&document.querySelector('#loading')?.hidden&&document.querySelector('#headTurn')?.disabled===false)window.readyTime=performance.now()}).observe(document,{subtree:true,childList:true,attributes:true})});
   await p.goto('http://127.0.0.1:4178/'+(kind==='original'?'comparison/index.html':''));await p.waitForFunction(()=>readyTime>0);samples[kind].push(await p.evaluate(()=>readyTime));await context.close()
  }
  const result={browser:b.version(),environment:'Windows WebKit, iPhone 13 viewport, local Vite server, new browser context per run, shared OS cache',variant:'male Class A',boundary:'navigation to asset-ready UI flag',samples};fs.writeFileSync('comparison/startup.json',JSON.stringify(result,null,2));console.log(result);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})
