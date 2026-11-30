import {depthAt} from "./garment.js";
import {sewPatch} from "./patch-fabric.js";

// Pocket seams calibrated on the fitted OCP blouse in mannequin coordinates (mm).
// DA Pam 670-1 (26 Jan 2021), 21-17 and 21-19 determine which seam to use.
export function sleevePatch(blouse, female, file, bitmap, width, height, art, slot=art?"unit":"flag", centerY) {
  const left=["unit","tab"].includes(slot), side=left?1:-1;
  const sy=female?.968:1, sz=female?.95:1;
  const center=(left?13:-14)*sz, top=1331*sy, bottom=1218*sy;
  // Work in the hook-and-loop panel's rotated tangent axes before tracing
  // arc lengths. The flag retains its dimensions as the sleeve curves.
  const angle=slot==="flag"?-4*Math.PI/180:0, cs=Math.cos(angle), sn=Math.sin(angle);
  const oriented={...blouse,position:blouse.position.slice()};
  for(let k=0;k<oriented.position.length;k+=3) {
    const u=-side*blouse.position[k+2]-center, v=blouse.position[k+1]-top;
    oriented.position[k]=center+cs*u+sn*v;
    oriented.position[k+1]=top-sn*u+cs*v;
    oriented.position[k+2]=side*blouse.position[k];
  }
  const pocketCenter=(1374*sy+bottom)/2;
  const flagBottom=top-50.8;
  const originY=centerY ?? (slot==="flag"?top:slot==="deployment"?Math.min((flagBottom+bottom)/2,flagBottom-height/2-1):pocketCenter);
  const cache=new Map(),step=4;
  function sample(i,j) {
    const key=i+','+j;
    if(!cache.has(key))cache.set(key,depthAt(oriented,center+i*step,originY+j*step));
    return cache.get(key);
  }
  function surface(x,y) {
    const a=(x-center)/step,b=(y-originY)/step,i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j;
    const corners=[sample(i,j),sample(i+1,j),sample(i,j+1),sample(i+1,j+1)];
    if(corners.some(z=>z===null))throw Error("Patch extends beyond the modeled sleeve");
    return (1-v)*((1-u)*corners[0]+u*corners[1])+v*((1-u)*corners[2]+u*corners[3]);
  }
  // Sample at equally spaced distances along the cloth, including its change in depth.
  function trace(start,end,count,depth) {
    const result=[start],dir=Math.sign(end),spacing=Math.abs(end)/count;
    let t=start,z=depth(t),travel=0;
    while(result.length<=count) {
      const next=t+dir,zz=depth(next),segment=Math.hypot(1,zz-z);
      while(result.length<=count && result.length*spacing<=travel+segment)
        result.push(t+dir*(result.length*spacing-travel)/segment);
      travel+=segment;t=next;z=zz;
    }
    return result;
  }
  const cols=art?art.x1-art.x0:64,rows=art?art.y1-art.y0:44;
  const ys=slot!=="flag" ? Array.from({length:rows+1},(_,j)=>{
    const delta=height*(.5-j/rows);
    return delta?trace(originY,delta,1,y=>surface(center,y))[1]:originY;
  }) : trace(top,-height,rows,y=>surface(center,y));
  const position=[],normal=[],uv=[],index=[],ids=new Map(),lines=new Map();
  function vertex(i,j) {
    const key=j*(cols+1)+i;
    if(ids.has(key))return ids.get(key);
    const y=ys[j];
    if(!lines.has(j)){
      const n=Math.ceil(cols/2),d=x=>surface(x,y);
      lines.set(j,[trace(center,-width/2,n,d),trace(center,width/2,n,d)]);
    }
    const t=(2*i/cols-1)*Math.ceil(cols/2),row=lines.get(j)[t<0?0:1],k=Math.floor(Math.abs(t)),f=Math.abs(t)-k;
    const x=row[k]*(1-f)+(row[k+1]??row[k])*f;
    const z=surface(x,y),dx=(surface(x+1,y)-surface(x-1,y))/2,dy=(surface(x,y+1)-surface(x,y-1))/2;
    const len=Math.hypot(dx,dy,1),n=[side/len,-(sn*dx+cs*dy)/len,side*(cs*dx-sn*dy)/len];
    const sleeveX=center+cs*(x-center)-sn*(y-top), sleeveY=top+sn*(x-center)+cs*(y-top);
    const lift=slot==="flag"?1.55:3;
    const id=position.length/3;
    position.push(side*z+lift*n[0],sleeveY+lift*n[1],-side*sleeveX+lift*n[2]);
    normal.push(...n);
    uv.push(art?(art.x0+i)/art.w:i/cols,art?(art.y0+j)/art.h:j/rows);
    ids.set(key,id);return id;
  }
  const spans=art?art.spans:Array.from({length:rows},(_,j)=>[0,cols,j]);
  for(const [start,end,row] of spans) {
    const j=row-(art?.y0??0);
    for(let x=start;x<end;x++){
      const i=x-(art?.x0??0),a=vertex(i,j),b=vertex(i,j+1),c=vertex(i+1,j),d=vertex(i+1,j+1);
      index.push(a,b,c,c,b,d);
    }
  }
  return sewPatch({file,bitmap,position:Float32Array.from(position),normal:Float32Array.from(normal),uv:Float32Array.from(uv),index:Uint32Array.from(index)},slot==="flag"?1.35:2.5);
}
