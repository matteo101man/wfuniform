// Project the fitted blouse atlas into a badge footprint so the backing follows
// the local cloth colors, including when an ID badge changes pockets.
const atlasCache=new WeakMap();
function pixels(image) {
  const c=document.createElement("canvas");
  c.width=image.width;c.height=image.height;
  const ctx=c.getContext("2d");
  ctx.drawImage(image,0,0);
  return ctx.getImageData(0,0,c.width,c.height);
}
export function sewnFace(blouse,art,x,y,width,height) {
  let atlas=atlasCache.get(blouse.bitmap);
  if(!atlas){atlas=pixels(blouse.bitmap);atlasCache.set(blouse.bitmap,atlas);}
  const c=document.createElement("canvas");
  c.width=Math.ceil(width*4);c.height=Math.ceil(height*4);
  const ctx=c.getContext("2d");ctx.drawImage(art,0,0,c.width,c.height);
  const face=ctx.getImageData(0,0,c.width,c.height),ink=face.data.slice();
  const depth=new Float32Array(c.width*c.height).fill(-Infinity);
  const p=blouse.position,uv=blouse.uv;
  const left=x-width/2,top=y+height/2;
  for(let f=0;f<blouse.index.length;f+=3){
    const a=blouse.index[f],b=blouse.index[f+1],d=blouse.index[f+2];
    const ax=p[a*3],ay=p[a*3+1],bx=p[b*3],by=p[b*3+1],dx=p[d*3],dy=p[d*3+1];
    const ix=Math.max(0,Math.floor((Math.min(ax,bx,dx)-left)*c.width/width));
    const ex=Math.min(c.width,Math.ceil((Math.max(ax,bx,dx)-left)*c.width/width));
    const iy=Math.max(0,Math.floor((top-Math.max(ay,by,dy))*c.height/height));
    const ey=Math.min(c.height,Math.ceil((top-Math.min(ay,by,dy))*c.height/height));
    const det=(bx-ax)*(dy-ay)-(by-ay)*(dx-ax);
    if(ix>=ex||iy>=ey||Math.abs(det)<1e-6)continue;
    for(let j=iy;j<ey;j++)for(let i=ix;i<ex;i++){
      const px=left+(i+.5)*width/c.width-ax,py=top-(j+.5)*height/c.height-ay;
      const s=(px*(dy-ay)-py*(dx-ax))/det,t=((bx-ax)*py-(by-ay)*px)/det,r=1-s-t;
      if(Math.min(r,s,t)<0)continue;
      const k=j*c.width+i,z=r*p[3*a+2]+s*p[3*b+2]+t*p[3*d+2];
      if(z<=depth[k])continue;
      depth[k]=z;
      const u=r*uv[2*a]+s*uv[2*b]+t*uv[2*d],v=r*uv[2*a+1]+s*uv[2*b+1]+t*uv[2*d+1];
      const sample=4*(Math.min(atlas.height-1,Math.max(0,Math.floor(v*atlas.height)))*atlas.width+
        Math.min(atlas.width-1,Math.max(0,Math.floor(u*atlas.width))));
      for(let ch=0;ch<3;ch++)face.data[4*k+ch]=atlas.data[sample+ch];
    }
  }
  const relief=new Uint8Array(depth.length);
  for(let j=0;j<c.height;j++)for(let i=0;i<c.width;i++){
    const k=j*c.width+i,off=4*k;
    const luma=.25*ink[off]+.65*ink[off+1]+.1*ink[off+2];
    // Black embroidery has little chroma. Preserve its weave and drop the
    // photographed swatch's lighting and unrelated camouflage palette.
    const contrast=Math.min(1,Math.max(0,(112-luma)/60));
    const chroma=Math.max(ink[off],ink[off+1],ink[off+2])-Math.min(ink[off],ink[off+1],ink[off+2]);
    const coverage=contrast*Math.min(1,Math.max(0,(56-chroma)/28));
    relief[k]=Math.round(coverage*255);
    const edge=Math.min(i,j,c.width-1-i,c.height-1-j);
    const along=(Math.min(i,c.width-1-i)<Math.min(j,c.height-1-j)?j:i);
    const stitch=edge>=3&&edge<=4&&along%10<7;
    const grain=1+.012*Math.sin((i+j)*1.8);
    for(let ch=0;ch<3;ch++){
      const cloth=face.data[off+ch];
      const thread=22+Math.min(80,luma)*.31+(ch===2?-3:0);
      face.data[off+ch]=(cloth*(1-coverage)+thread*coverage)*grain*(stitch?.84:1);
    }
  }
  ctx.putImageData(face,0,0);
  return {bitmap:c,relief};
}
