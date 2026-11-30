import {vec3} from "gl-matrix";

// Give a mounted fabric face a backing and bind its exposed perimeter.
export function sewPatch(mesh, thickness, exposed) {
  const count=mesh.position.length/3;
  const p=Array.from(mesh.position), n=Array.from(mesh.normal), uv=Array.from(mesh.uv), ix=Array.from(mesh.index);
  const edges=new Map();
  function key(k) { return Math.round(uv[k*2]*1e6)+","+Math.round(uv[k*2+1]*1e6); }
  for(let t=0;t<mesh.index.length;t+=3){
    const tri=mesh.index.subarray(t,t+3);
    ix.push(tri[2]+count,tri[1]+count,tri[0]+count);
    for(let j=0;j<3;j++){
      const a=tri[j],b=tri[(j+1)%3],ka=key(a),kb=key(b),id=ka<kb?ka+";"+kb:kb+";"+ka;
      if(edges.has(id))edges.delete(id);else edges.set(id,[a,b]);
    }
  }
  for(let i=0;i<count;i++){
    const k=3*i;
    for(let j=0;j<3;j++){p.push(p[k+j]-n[k+j]*thickness);n.push(-n[k+j]);}
    uv.push(uv[2*i],uv[2*i+1]);
  }
  for(const [a,b] of edges.values()){
    if(exposed && !exposed(a,b))continue;
    const corners=[a,b,b+count,a+count],start=p.length/3;
    const edge=vec3.sub([],p.slice(b*3,b*3+3),p.slice(a*3,a*3+3));
    const side=vec3.normalize([],vec3.cross([],edge,n.slice(a*3,a*3+3)));
    for(const k of corners){p.push(...p.slice(3*k,3*k+3));n.push(...side);uv.push(uv[k*2],uv[k*2+1]);}
    ix.push(start,start+1,start+2,start,start+2,start+3);
  }
  return {...mesh,position:Float32Array.from(p),normal:Float32Array.from(n),uv:Float32Array.from(uv),index:Uint32Array.from(ix)};
}

export function wovenFace(ctx, border, light) {
  const {width:w,height:h}=ctx.canvas;
  const t=Math.max(3,Math.round(h*.045));
  ctx.save();
  ctx.strokeStyle=border;ctx.lineWidth=2*t;ctx.strokeRect(0,0,w,h);
  ctx.strokeStyle=light;ctx.lineWidth=1.5;
  ctx.beginPath();
  for(let x=0;x<w;x+=4){
    ctx.moveTo(x,0);ctx.lineTo(x+2,t);ctx.moveTo(x,h-t);ctx.lineTo(x+2,h);
  }
  for(let y=0;y<h;y+=4){
    ctx.moveTo(0,y);ctx.lineTo(t,y+2);ctx.moveTo(w-t,y);ctx.lineTo(w,y+2);
  }
  ctx.stroke();
  const pixels=ctx.getImageData(0,0,w,h),d=pixels.data;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=(y*w+x)*4, thread=((x+2*(y>>1))%5===0?1.07:.99)*(y%3===0?.94:1);
    for(let j=0;j<3;j++)d[k+j]*=thread;
  }
  ctx.putImageData(pixels,0,0);ctx.restore();
}
