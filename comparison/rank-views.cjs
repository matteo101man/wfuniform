const {chromium}=require('playwright');
(async()=>{
const b=await chromium.launch({channel:'chrome'});try{
const p=await b.newPage({viewport:{width:1000,height:760}});await p.goto('http://127.0.0.1:4178');await p.waitForFunction(()=>window.wfBench);
await p.getByText('Branch and grade',{exact:true}).click();
for(const [grade,angle] of [['o3',0.22],['o3',1.28],['o4',.20],['o6',.12],['o9',.17],['w4',.24]]){
 await p.selectOption('#service-grade',grade);
 await p.waitForFunction(g=>{const d=wfBench.stage.draws.find(i=>i.part==='Garrison cap');return !d?.mat.map && d?.mat.metal && JSON.parse(localStorage.getItem('wfu-profile')).serviceDevices.grade===g},grade);
 await p.waitForTimeout(230);
 await p.evaluate(([g,a])=>{const stage=wfBench.stage, part=wfBench.parts()['Garrison cap'],f=(g==='o9'?part.curtainDatum.starFrames[1]:part.curtainDatum.frame);
 const toWorld=p=>[p[2],p[1],-p[0]],n=toWorld(f.normal),r=toWorld(f.right),u=toWorld(f.up),c=toWorld(f.center);
 c[1]-=10;c[2]-=9;stage.target=c;let dist=g==='o9'?148:98;
 stage.eye=c.map((v,k)=>v+dist*(n[k]*Math.cos(a)+r[k]*Math.sin(a)+u[k]*.22));stage.request();
 },[grade,angle]);await p.waitForTimeout(600);
 await p.locator('canvas').screenshot({path:'comparison/pin-'+grade+'-'+(angle>1?'edge':'face')+'.png'});
 if(await p.evaluate(()=>wfBench.gl.getError()))throw Error('GL error');
}
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
