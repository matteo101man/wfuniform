import { vec3 } from "gl-matrix";

// Coordinates run across the epaulette, toward the collar and away from the shirt.
export function shoulderSlide(frame, axes, length, width, art, depth) {
  const basis = [frame.right, frame.up, frame.normal];
  const heights = new Map();
  function world(x,y,z) {
    const point = [...frame.center], result = [];
    for (const [i,d] of [x,y,0].entries()) vec3.scaleAndAdd(point,point,basis[i],d);
    const key = [x,y].join(",");
    if (!heights.has(key)) heights.set(key,depth(point[0],point[1]) ?? point[2]);
    point[2] = heights.get(key) + z;
    axes.forEach((a,i)=>result[Math.abs(a)-1]=Math.sign(a)*point[i]);
    return result;
  }
  function builder() {
    const position=[], normal=[], uv=[], index=[];
    function quad(points, coords) {
      const start = position.length/3;
      const verts = points.map(p=>world(...p));
      const n=vec3.cross([],vec3.sub([],verts[1],verts[0]),vec3.sub([],verts[2],verts[0]));
      vec3.normalize(n,n);
      // The garment projection axes reverse handedness.
      vec3.scale(n,n,-1);
      for(const v of verts){position.push(...v);normal.push(...n);}
      uv.push(...coords.flat());index.push(start,start+2,start+1,start,start+3,start+2);
    }
    return {quad,mesh:()=>({position:new Float32Array(position),normal:new Float32Array(normal),uv:new Float32Array(uv),index:new Uint32Array(index)})};
  }
  const half=length/2;
  const slide=builder(), strap=builder();
  const neutralUV=Array(4).fill([.50,.30]);
  // A flattened cloth tube with an inner wall, rounded folds and annular hems.
  function ring(y,inside) {
    const t=(y+half)/length;
    const w=width*(.50-.07*t)-(inside ? .75 : 0);
    const lo=inside?1.0:.35,hi=inside?3.95:4.85;
    return [[-w+1,y,hi],[w-1,y,hi],[w,y,hi-.85],[w,y,lo+.8],
      [w-1,y,lo],[-w+1,y,lo],[-w,y,lo+.8],[-w,y,hi-.85]];
  }
  const u0=(art.x0+2)/art.w,u1=(art.x1-2)/art.w,v0=(art.y0+1)/art.h,v1=(art.y1-1)/art.h;
  // Break the cloth into panels so both edges follow the shoulder crown.
  for(let row=0;row<8;row++){
    const t0=row/8,t1=(row+1)/8;
    const y0=-half+t0*length,y1=-half+t1*length;
    const outA=ring(y0,false),outB=ring(y1,false),inA=ring(y0,true),inB=ring(y1,true);
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      if(i===0){
        for(let col=0;col<6;col++){
          const a=col/6,b=(col+1)/6;
          const along=(r,t)=>[r[0][0]+(r[1][0]-r[0][0])*t,r[0][1],r[0][2]];
          const tex=(x,y)=>[u0+(u1-u0)*x,v1+(v0-v1)*y];
          slide.quad([along(outA,a),along(outA,b),along(outB,b),along(outB,a)],
            [tex(a,t0),tex(b,t0),tex(b,t1),tex(a,t1)]);
        }
      } else slide.quad([outA[i],outA[j],outB[j],outB[i]],neutralUV);
      slide.quad([inB[i],inB[j],inA[j],inA[i]],neutralUV);
      if(row===0)slide.quad([inA[i],inA[j],outA[j],outA[i]],neutralUV);
      if(row===7)slide.quad([outB[i],outB[j],inB[j],inB[i]],neutralUV);
    }
  }
  // The shirt loop threads through the opening and tapers to a button tab.
  const stations=[[-half-5,width*.455],[-half,width*.445],...Array.from({length:7},(_,i)=>[-half+(i+1)*length/8,width*(.445-.045*(i+1)/8)]),[half,width*.40],[half+9,width*.37],[half+18,3]];
  for(let i=1;i<stations.length;i++){
    const [y0,w0]=stations[i-1],[y1,w1]=stations[i];
    const a=[[-w0,y0,2.3],[w0,y0,2.3],[w0,y0,1.25],[-w0,y0,1.25]];
    const b=[[-w1,y1,2.3],[w1,y1,2.3],[w1,y1,1.25],[-w1,y1,1.25]];
    // Divide the strap face across the crown, including beneath the button.
    for(let col=0;col<6;col++){
      const x=col/3-1,next=(col+1)/3-1;
      strap.quad([[x*w0,y0,2.3],[next*w0,y0,2.3],[next*w1,y1,2.3],[x*w1,y1,2.3]],neutralUV);
    }
    for(let k=1;k<4;k++){const j=(k+1)%4;strap.quad([a[k],a[j],b[j],b[k]],neutralUV);}
    if(i===1)strap.quad([a[3],a[2],a[1],a[0]],neutralUV);
    if(i===stations.length-1)strap.quad(b,neutralUV);
  }
  const button=builder(), cy=half+9;
  // Shallow dished shirt button with a raised rim.
  const profile=[[0,3.4],[3.5,3.4],[4.2,4.2],[5.1,4.2],[5.5,3.5],[5.4,2.35]];
  const circle=(r,h,a)=>[r*Math.cos(a),cy+r*Math.sin(a),h];
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12,b=(i+1)*Math.PI/12;
    for(let j=1;j<profile.length;j++){
      const [r,h]=profile[j-1],[s,k]=profile[j];
      button.quad([circle(s,k,a),circle(s,k,b),circle(r,h,b),circle(r,h,a)],neutralUV);
    }
  }
  return {slide:slide.mesh(),strap:strap.mesh(),button:button.mesh()};
}

