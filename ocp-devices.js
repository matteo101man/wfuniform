import {sewnFace} from "./sewn-face.js";
import {skills} from "./qualifications.js";
import {tabs,pocketLayout} from "./ocp-accessories.js";
import {artwork} from "./insignia.js";
import { sewPatch, wovenFace } from "./patch-fabric.js";
import { vec3 } from "gl-matrix";
import { depthAt } from "./garment.js";
import { sleevePatch } from "./sleeve-patch.js";

const pictures=new Map(),tabImages=new Map();
function tabArt(id){
  if(!tabImages.has(id))tabImages.set(id,artwork("./devices/ocp/"+id+".webp").catch(err=>{tabImages.delete(id);throw err;}));
  return tabImages.get(id);
}
// Outline of the left collar leaf traced on the fitted OCP blouse, in mm.
const collarHem=[[0,1396],[14,1403],[34,1409],[48,1412],[66,1405],[83,1403],[89,1406]];
const collarEdge=[[1396,89],[1410,89],[1424,84],[1442,77],[1464,70],[1490,63],[1510,60]];
function interpolateEdge(points,t){
  for(let i=1;i<points.length;i++){
    const [a,u]=points[i-1],[b,v]=points[i];
    if(t<=b)return u+(v-u)*Math.max(0,(t-a)/(b-a));
  }
  return points.at(-1)[1];
}
function chestPanel(blouse,sx,sy){
  const columns=new Map();
  return (x,y,visible)=>{
    const u=x/sx,v=y/sy,hem=interpolateEdge(collarHem,u);
    const edge=interpolateEdge(collarEdge,v);
    const inside=Math.min((edge-u)*sx,(v-hem)*sy);
    if(inside < -2)return visible;
    // Continue the shirt beneath the flap from exposed fabric below its hem.
    // The scan fuses the two layers in places, so a second ray hit is unreliable.
    let column=columns.get(x);
    if(!column){
      const anchor=(hem-6)*sy;
      const near=depthAt(blouse,x,anchor),far=depthAt(blouse,x,anchor-12);
      if(near===null || far===null)return visible;
      column={anchor,near,slope:Math.max(-1,Math.min(.4,(near-far)/12))};
      columns.set(x,column);
    }
    const shirt=column.near+column.slope*(y-column.anchor);
    const inset=Math.max(0,Math.min(1,(inside+2)/3));
    return visible+(Math.min(shirt,visible-7)-visible)*inset;
  };
}
async function badgeMeshes(blouse,ids,sx,sy,tapeY) {
  const entries=await Promise.all(ids.filter(id=>Object.hasOwn(skills,id)).map(async id=>{
    const image=await picture("./devices/ocp/"+id+".webp"),ctx=canvas(image.width,image.height);
    ctx.drawImage(image,0,0);
    const width=skills[id][1];
    return {id,ctx,width,height:width*image.height/image.width};
  }));
  const rows=[],chest=chestPanel(blouse,sx,sy);
  while(entries.length){
    const count=entries.length>=3?2:entries.length===2 && rows.length?2:1;
    rows.push(entries.splice(-count));
  }
  let bottom=tapeY+12.7*sy+3.175;
  const result=[];
  for(const row of rows){
    const total=row.reduce((sum,r)=>sum+r.width,0)+(row.length-1)*12.7;
    let left=93*sx-total/2;
    for(const r of row){
      const mesh=mount(blouse,"ocp-badge-"+r.id,r.ctx.canvas,[1,2,3],left+r.width/2,bottom+r.height/2,r.width,r.height,chest);
      if(mesh)result.push(mesh);
      left+=r.width+12.7;
    }
    bottom+=Math.max(...row.map(r=>r.height))+6.35;
  }
  return result;
}
function picture(url) {
  if(!pictures.has(url)) {
    const img=new Image(); img.src=url;
    pictures.set(url,img.decode().then(()=>img).catch(error=>{pictures.delete(url);throw error;}));
  }
  return pictures.get(url);
}
function canvas(w,h) {
  const c=document.createElement("canvas"); c.width=w; c.height=h;
  return c.getContext("2d");
}
function cloth(ctx,sample) {
  const {width:w,height:h}=ctx.canvas;
  ctx.drawImage(sample,0,0,w,h);
  ctx.fillStyle="#a2956d66"; ctx.fillRect(0,0,w,h);
  ctx.strokeStyle="#645e44"; ctx.lineWidth=3; ctx.strokeRect(2,2,w-4,h-4);
}
function tape(label,sample) {
  const ctx=canvas(512,104); cloth(ctx,sample);
  ctx.fillStyle="#191a16";ctx.font="bold 78px Arial"; ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.fillText(label,256,55,482);
  wovenFace(ctx,"#59583e","#928d68");
  return ctx.canvas;
}
function star(ctx,x,y,r) {
  ctx.beginPath();
  for(let i=0;i<10;i++){
    const a=-Math.PI/2+i*Math.PI/5,d=i%2?r*.395:r;
    ctx.lineTo(x+Math.cos(a)*d,y+Math.sin(a)*d);
  }
  ctx.closePath();ctx.fill();
}
function flag() {
  const ctx=canvas(420,252);ctx.fillStyle="#6d6547";ctx.fillRect(0,0,420,252);
  ctx.save();ctx.translate(14,14);ctx.scale(392/380,224/200);
  for(let i=0;i<13;i++){ctx.fillStyle=i%2?"#d2d1bc":"#852a35";ctx.fillRect(0,i*200/13,380,200/13+1);}
  ctx.fillStyle="#29374f";ctx.fillRect(228,0,152,108);
  ctx.fillStyle="#dad9cd";
  for(let i=0;i<9;i++)for(let j=0;j<(i%2?5:6);j++)star(ctx,241+j*25+(i%2)*12.5,10+i*11,5.8);
  ctx.restore();wovenFace(ctx,"#645e3d","#978d60");
  return ctx.canvas;
}
async function rank(grade,sample) {
  const ctx=canvas(192,192);cloth(ctx,sample);
  const ink=["o1","o4"].includes(grade)?"#655033":"#191a16";ctx.fillStyle=ink;
  if(["o1","o2","o3"].includes(grade)) {
    for(const x of grade==="o3"?[49,111]:[80]) ctx.fillRect(x,36,32,120);
    if(grade==="o3") for(const y of [57,127])ctx.fillRect(72,y,46,8);
  } else if(/^w[1-5]$/.test(grade)) {
    ctx.fillStyle="#77795a";ctx.fillRect(73,30,46,132);ctx.fillStyle=ink;
    if(grade==="w5") ctx.fillRect(89,30,14,132);
    else {

      const n=Number(grade[1]);for(let i=1;i<=n;i++)ctx.fillRect(82,30+i*132/(n+1)-12,27,24);
    }
  } else if(/^o(7|8|9|10)$/.test(grade)) {
    const count=Number(grade.slice(1))-6,r=Math.min(53,79/count);
    for(let i=0;i<count;i++)star(ctx,96+(i-(count-1)/2)*2*r,96,r);
  } else {
    const enlisted=!grade.startsWith("o");
    const img=await picture("./devices/"+(enlisted?"sleeve-"+grade+".png":"metal-"+grade+".svg"));
    const glyph=canvas(160,160),scale=Math.min(148/img.width,154/img.height);
    const w=img.width*scale,h=img.height*scale;
    glyph.drawImage(img,(160-w)/2,(160-h)/2,w,h);
    const pixels=glyph.getImageData(0,0,160,160),d=pixels.data;
    for(let i=0;i<d.length;i+=4) {
      if(enlisted && d[i]<122) d[i+3]=0;
      d[i]=grade==="o4"?99:26;d[i+1]=grade==="o4"?76:27;d[i+2]=grade==="o4"?46:23;
    }
    glyph.putImageData(pixels,0,0);ctx.drawImage(glyph.canvas,16,16);
  }
  wovenFace(ctx,"#55553e","#878368");
  return ctx.canvas;
}
// Sample a regular fabric grid in the local front, rear or sleeve view.
function mount(mesh, file, bitmap, axes, x,y,w,h, support) {
  const sewn=file.startsWith("ocp-id-") || file.startsWith("ocp-badge-");
  const textile=sewn?sewnFace(mesh,bitmap,x,y,w,h):null;
  if(textile)bitmap=textile.bitmap;
  const oriented={...mesh,position:new Float32Array(mesh.position.length)};
  for(let i=0;i<mesh.position.length;i+=3)
    for(let j=0;j<3;j++)oriented.position[i+j]=Math.sign(axes[j])*mesh.position[i+Math.abs(axes[j])-1];
  const position=[],normal=[],uv=[],index=[];
  const cols=Math.max(48,Math.round(w)),rows=Math.max(24,Math.round(h));
  const center=depthAt(oriented,x,y);
  if(center===null) return null;
  const ctx=bitmap.getContext("2d"),pixels=ctx.getImageData(0,0,bitmap.width,bitmap.height).data;
  const nx=sewn?Math.ceil(w/2):16,ny=sewn?Math.ceil(h/2):8,grid=[];
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
    const px=x+(i/nx-.5)*w,py=y+(.5-j/ny)*h;
    const visible=depthAt(oriented,px,py)??center;
    grid.push(support?support(px,py,visible):visible);
  }
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++) {
    const u=i/cols,v=j/rows,px=x+(u-.5)*w,py=y+(.5-v)*h;
    const a=Math.min(nx-1,Math.floor(u*nx)),b=Math.min(ny-1,Math.floor(v*ny)),k=b*(nx+1)+a;
    const du=u*nx-a,dv=v*ny-b;
    const z=(1-dv)*((1-du)*grid[k]+du*grid[k+1])+dv*((1-du)*grid[k+nx+1]+du*grid[k+nx+2]);
    const pixel=4*(Math.round(v*(bitmap.height-1))*bitmap.width+Math.round(u*(bitmap.width-1)));
    const edge=Math.min(u*w,(1-u)*w,v*h,(1-v)*h);
    const raised=edge<1.6 ? .8 : pixels[pixel]<80 && pixels[pixel+1]<80 ? .53 : .08;
    const lift=sewn?.48+.18*Math.min(1,edge)+.28*textile.relief[pixel/4]/255:2.9+raised;
    const xyz=[px,py,z+lift],world=[];
    for(let k=0;k<3;k++)world[Math.abs(axes[k])-1]=Math.sign(axes[k])*xyz[k];
    position.push(...world);normal.push(0,0,0);uv.push(u,v);
    const q=j*(cols+1)+i;
    if(i<cols&&j<rows)index.push(q,q+cols+1,q+1,q+1,q+cols+1,q+cols+2);
  }
  for(let i=0;i<index.length;i+=3) {
    const verts=index.slice(i,i+3).map(k=>position.slice(k*3,k*3+3));
    const n=vec3.cross([],vec3.sub([],verts[1],verts[0]),vec3.sub([],verts[2],verts[0]));
    for(const k of index.slice(i,i+3))for(let a=0;a<3;a++)normal[k*3+a]+=n[a];
  }
  for(let i=0;i<normal.length;i+=3)normal.splice(i,3,...vec3.normalize([],normal.slice(i,i+3)));
  const textureVersion=sewn?[x,y,w,h].join("/"):0;
  return sewPatch({file,textureVersion,bitmap,position:Float32Array.from(position),normal:Float32Array.from(normal),uv:Float32Array.from(uv),index:Uint32Array.from(index)},sewn?.6:2.8);
}
function undershirt(female) {
  const position=[],normal=[],uv=[],index=[];
  const sx=female?.92:1, sy=female?.968:1, cz=female?-38:-17;
  const ctx=canvas(32,32);
  ctx.fillStyle="#9e8c68";ctx.fillRect(0,0,32,32);
  ctx.fillStyle="#9c8a67"; for(let i=0;i<32;i+=2)ctx.fillRect(i,0,1,32);
  const rings=[[37,39,1491,14],[46,48,1487,18],[49,57,1479,23],[51,76,1460,32],[51,86,1444,40]];
  for(const [j,[rx,rz,height,drop]] of rings.entries())for(let i=0;i<=64;i++){
    const t=i/64*2*Math.PI, front=Math.cos(t), side=Math.sin(t);
    position.push(rx*side*sx,(height-drop*Math.max(0,front))*sy,cz+rz*front*sx*(front<0?.49:1));
    normal.push(...vec3.normalize([],[.55*side,1,.55*front]));uv.push(i/64,j/4);
    const k=j*65+i;
    if(i<64&&j<4)index.push(k,k+1,k+65,k+1,k+66,k+65);
  }
  return {file:"ocp-undershirt-knit",bitmap:ctx.canvas,position:Float32Array.from(position),normal:Float32Array.from(normal),uv:Float32Array.from(uv),index:Uint32Array.from(index)};
}
// Reassign the garment triangles themselves to a planar print UV island. Each triangle
// is drawn once, including folds and the reverse view of the summer shirt.
export function ptPrints(clothes,female) {
  const result=[],sx=female?.92:1,sy=female?.968:1;
  for(const m of clothes) {
    const settings={
      "pt-shirt":[0,1330,326,224], "pt-shorts":[114.5,728,70,38],
      "pt-jacket":[83.5,1345,56,73], "pt-pants":[140.5,787,44,63],
    }[m.file];
    if(!settings)continue;
    const [x,y,w,h]=settings,back=m.file==="pt-shirt",logo=["pt-jacket","pt-pants"].includes(m.file);
    const ctx=canvas(768,logo?920:384);
    ctx.fillStyle="#191919";ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
    ctx.save();ctx.translate(ctx.canvas.width/4,ctx.canvas.height/4);
    ctx.scale(1,logo?1:192/133);
    ctx.fillStyle=ctx.strokeStyle="#e8bc4f";ctx.lineWidth=8;
    ctx.textBaseline="middle";ctx.textAlign="center";
    if(logo){
      ctx.strokeRect(8,8,368,332);star(ctx,192,174,143);
      ctx.fillStyle="#191919";star(ctx,192,174,107);
      ctx.fillStyle="#e5e4d3";star(ctx,192,174,68);
      ctx.strokeStyle="#efbd46";ctx.strokeRect(8,355,368,96);
      ctx.fillStyle="#f0cc75";ctx.font="bold 71px Arial";ctx.fillText("U.S. ARMY",192,405,341);
    }else if(!back){ctx.font="bold 111px Arial";ctx.fillText("ARMY",192,69,357);}
    ctx.restore();
    let surface=null;
    if(logo) {
      // The source mesh has embossed fragments of its old logo. Rebuild that
      // small surface from nearby cloth before assigning the new print.
      const cx=x*sx,cy=y*sy,dx=w*.62*sx,dy=h*.60*sy;
      const z=(px,py)=>depthAt(m,px,py);
      const samples=[z(cx-dx,cy-dy),z(cx+dx,cy-dy),z(cx-dx,cy+dy),z(cx+dx,cy+dy)];
      if(samples.every(Number.isFinite)){
        surface=(px,py)=>{
          const a=((px-cx)/dx+1)/2,b=((py-cy)/dy+1)/2,[l,r,L,R]=samples;
          return (1-b)*((1-a)*l+a*r)+b*((1-a)*L+a*R);
        };
        for(let k=0;k<m.position.length;k+=3){
          const px=m.position[k],py=m.position[k+1],pz=m.position[k+2];
          const u=(px-cx)/dx,v=(py-cy)/dy;
          if(pz<15 || Math.abs(u)>1.3 || Math.abs(v)>1.3)continue;
          const a=(u+1)/2,b=(v+1)/2,[l,r,L,R]=samples;
          const zz=(1-b)*((1-a)*l+a*r)+b*((1-a)*L+a*R);
          const nn=vec3.normalize([],[-((1-b)*(r-l)+b*(R-L))/(2*dx),-((1-a)*(L-l)+a*(R-r))/(2*dy),1]);
          const weight=Math.min(1,Math.max(0,(1.08-Math.max(Math.abs(u),Math.abs(v)))/.15));
          m.position[k+2]+=Math.min(0,zz-pz)*weight;
          for(let j=0;j<3;j++)m.normal[k+j]+=(nn[j]-m.normal[k+j])*weight;
        }
      }
    }
    if(surface) {
      // Bridge the holes left by the scanned emblem using one uninterrupted cloth face.
      const position=[],normal=[],uv=[],index=[];
      for(let j=0;j<=5;j++)for(let i=0;i<=5;i++){
        const u=i/5,v=j/5,px=(x+(u-.5)*w*1.06)*sx,py=(y+(.5-v)*h*1.06)*sy;
        position.push(px,py,surface(px,py)+1.3);
        normal.push(...vec3.normalize([],[(surface(px-1,py)-surface(px+1,py))/2,(surface(px,py-1)-surface(px,py+1))/2,1]));
        uv.push(.5+(u-.5)*.53,.5+(v-.5)*.53);
        const k=j*6+i;if(i<5&&j<5)index.push(k,k+6,k+1,k+1,k+6,k+7);
      }
      result.push({file:"print-"+m.file,bitmap:ctx.canvas,position:Float32Array.from(position),normal:Float32Array.from(normal),uv:Float32Array.from(uv),index:Uint32Array.from(index)});
      continue;
    }
    const printed=[],cloth=[],uv=new Float32Array(m.uv.length),p=m.position;
    for(let i=0;i<p.length/3;i++){
      uv[i*2]=.5+(p[i*3]/sx-x)/(2*w);
      uv[i*2+1]=.5-(p[i*3+1]/sy-y)/(2*h);
    }
    for(let i=0;i<m.index.length;i+=3){
      const tri=m.index.subarray(i,i+3);
      const us=Array.from(tri,k=>uv[2*k]),vs=Array.from(tri,k=>uv[2*k+1]);
      const z=tri.reduce((acc,k)=>acc+p[k*3+2],0)/3;
      const inBox=Math.min(...us)<.79 && Math.max(...us)>.21 && Math.min(...vs)<.79 && Math.max(...vs)>.21;
      const selected=back ? !(z>15 && inBox) : z>15 && inBox;
      (selected?printed:cloth).push(...tri);
    }
    if(back){
      // Retain the original cloth and folds. Isolate the back onto its own
      // neutral atlas so filtering at a UV seam cannot reintroduce gold.
      const rear=canvas(m.bitmap.width,m.bitmap.height);
      rear.drawImage(m.bitmap,0,0);
      const pixels=rear.getImageData(0,0,rear.canvas.width,rear.canvas.height),d=pixels.data;
      for(let i=0;i<d.length;i+=4){
        const shade=17+Math.min(34,d[i+2])*.04;
        d[i]=d[i+1]=d[i+2]=shade;
      }
      rear.putImageData(pixels,0,0);
      result.push({...m,file:"print-"+m.file,bitmap:rear.canvas,index:Uint32Array.from(printed)});
      m.index=Uint32Array.from(cloth);
      continue;
    }
    m.index=Uint32Array.from(cloth);
    result.push({...m,file:"print-"+m.file,bitmap:ctx.canvas,uv,index:Uint32Array.from(printed)});
  }
  return result;
}
export async function ocpDevices(clothes,female,profile) {
  const blouse=clothes.find(m=>m.file==="ocp-coat"),fleece=clothes.find(m=>m.file==="ocp-fleece");
  const cap=clothes.find(m=>m.file==="ocp-cap"),top=blouse||fleece;
  if(!top&&!cap) return [];
  const sample=await picture("./devices/ocp-twill.jpg");
  const sx=female?.92:1,sy=female?.968:1,result=[],front=[1,2,3];
  const attach=(m,key,art,axes,x,y,w,h)=>{const piece=mount(m,key,art,axes,x*sx,y*sy,w,h);if(piece)result.push(piece);};
  const name=profile.surname||"", yt=blouse?1366:1338;
  const grade=profile.grade && profile.grade!=="pv1"?await rank(profile.grade,sample):null;
  if(top) {
    attach(top,"ocp-us-tape",tape("U.S. ARMY",sample),front,93,yt,blouse?101*sx:126,blouse?25.4*sy:25.4);
    if(name)attach(top,"ocp-name-"+name,tape(name,sample),front,-93,yt,blouse?101*sx:126,blouse?25.4*sy:25.4);
    if(grade)attach(top,"ocp-grade-"+profile.grade,grade,front,blouse?0:-93,blouse?1291:yt+(12.7+25.4)/sy,blouse?48:50.8,blouse?48:50.8);
  }
  if(cap) {
    const capY=1715-(female?7:10)/sy;
    if(grade)attach(cap,"ocp-grade-"+profile.grade,grade,front,0,capY,35,35);
    if(name)attach(cap,"ocp-name-"+name,tape(name,sample),[-1,2,-3],0,capY,105,24);
  }
  if(blouse) {
    result.push(undershirt(female));
    result.push(sleevePatch(blouse,female,"ocp-reverse-flag",flag(),76.2,50.8));
    for(const {id,side} of pocketLayout(profile.pocket||[])){
      const image=await picture("./devices/ocp/"+id+".webp"),ctx=canvas(image.width,image.height);
      ctx.drawImage(image,0,0);
      // Display-sized embroidered patches, centered on the pocket body of the fitted mesh.
      const height=64,width=height*image.width/image.height;
      attach(blouse,"ocp-id-"+id,ctx.canvas,front,side==="left"?109:-109,1263,width,height);
    }
    result.push(...await badgeMeshes(blouse,profile.badges||[],sx,sy,yt*sy));
    let unitTop=1296*sy;
    for(const [slot,unit] of [["unit",profile.ssi],["deployment",profile.deployment]]) {
      if(!unit)continue;
      const ctx=canvas(unit.art.image.width,unit.art.image.height);
      ctx.drawImage(unit.art.image,0,0);
      const pixels=ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height),d=pixels.data;
      for(let i=0;i<d.length;i+=4) {
        const light=(.23*d[i]+.65*d[i+1]+.12*d[i+2])/255;
        const shade=d[i]>d[i+1]*1.35?0:light;
        d[i]=34+126*shade; d[i+1]=36+113*shade; d[i+2]=27+79*shade;
      }
      ctx.putImageData(pixels,0,0);
      const {record,art}=unit,aspect=(art.x1-art.x0)/(art.y1-art.y0);
      const measured = slot==="unit" ? profile.measuredPatchHeight : profile.deploymentHeight;
      const height=record.heightMm || (record.widthMm ? record.widthMm/aspect : measured || 68);
      if(height){
        result.push(sleevePatch(blouse,female,(slot==="unit"?"ocp-ssi-":"ocp-deployment-")+record.id,ctx.canvas,record.widthMm||height*aspect,height,art,slot));
        if(slot==="unit")unitTop+=height/2;
      }
    }
    let base=unitTop+6.35;
    for(const id of [...(profile.tabs||[])].reverse()){
      if(!Object.hasOwn(tabs,id))continue;
      const art=await tabArt(id),width=tabs[id][1],height=width*(art.y1-art.y0)/(art.x1-art.x0);
      result.push(sleevePatch(blouse,female,"ocp-tab-"+id,art.image,width,height,art,"tab",base+height/2));
      base+=height+3.175;
    }
  }
  return result;
}
