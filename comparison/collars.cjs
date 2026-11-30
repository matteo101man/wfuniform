const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
 const p=await b.newPage({viewport:{width:1000,height:780}});await p.goto('http://127.0.0.1:4178');await p.waitForFunction(()=>window.wfBench);
 for(const v of ['MA','MB','FA','FB']){
 await p.selectOption('#variant',v);await p.waitForFunction(()=>document.querySelector('#loading').hidden);await p.evaluate(v=>{const s=wfBench.stage;s.target=[0,v[0]==='F'?1477:1515,-15];s.eye=[490,s.target[1]+17,-20];s.request()},v);
 await p.waitForTimeout(350);await p.locator('canvas').screenshot({path:'comparison/neck-'+v+'.png'})}
}finally{await b.close()}})()
