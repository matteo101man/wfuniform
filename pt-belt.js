import { vec3 } from "gl-matrix";

// Intersect a ray leaving the torso with the first garment surface it reaches.
function exitDistance(mesh, origin, direction) {
  const p=mesh.position, ix=mesh.index;
  const e1=[],e2=[],h=[],s=[],q=[];
  const hits=[];
  for(let i=0;i<ix.length;i+=3) {
    const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3;
    for(let j=0;j<3;j++) {
      e1[j]=p[b+j]-p[a+j]; e2[j]=p[c+j]-p[a+j]; s[j]=origin[j]-p[a+j];
    }
    vec3.cross(h,direction,e2);
    const det=vec3.dot(e1,h);
    if(Math.abs(det)<1e-8) continue;
    const u=vec3.dot(s,h)/det;
    if(u<0 || u>1) continue;
    vec3.cross(q,s,e1);
    const v=vec3.dot(direction,q)/det;
    if(v<0 || u+v>1) continue;
    const t=vec3.dot(e2,q)/det;
    if(t>0) hits.push(t);
  }
  if(!hits.length) return Infinity;
  const near=Math.min(...hits);
  return Math.max(...hits.filter(t=>t<near+37));
}
export function reflectiveBelt(top, female, diagonal, waist) {
  const widthScale=female?.92:1, heightScale=female?.968:1;
  const axis=diagonal ? vec3.normalize([], [.48*widthScale,-.88*heightScale,0]) : [1,0,0];
  const across=[-axis[1],axis[0],0];
  const center=[(diagonal?16:0)*widthScale,diagonal?1246*heightScale:(waist?.y??1038*heightScale),0];
  const position=[],normal=[],uv=[],index=[];
  const segments=108, rows=4;
  for(let i=0;i<=segments;i++) {
    const angle=i/segments*2*Math.PI, dir=[axis[0]*Math.cos(angle),axis[1]*Math.cos(angle),Math.sin(angle)];
    for(let j=0;j<=rows;j++) {
      const edge=2*j/rows-1;
      const origin=vec3.scaleAndAdd([],center,across,edge*23);
      const t=waist && !diagonal ? waist.radius(angle) : exitDistance(top,origin,dir);
      const radius=Number.isFinite(t)?t:1/Math.hypot(Math.cos(angle)/(diagonal?285:138),Math.sin(angle)/100);
      position.push(...vec3.scaleAndAdd([],origin,dir,radius+5.2+(diagonal?11*Math.max(0,Math.cos(angle))**3:0)));
      normal.push(...dir); uv.push(i/segments,j/rows);
      const k=i*(rows+1)+j;
      if(i<segments && j<rows) index.push(k,k+1,k+rows+1,k+rows+1,k+1,k+rows+2);
    }

  }
  // A second skin and the two selvedges close the webbing cross section.
  const faceCount=position.length/3, outerIndices=index.slice();
  for(let i=0;i<faceCount;i++) {
    for(let j=0;j<3;j++){position.push(position[i*3+j]-normal[i*3+j]*2.8);normal.push(-normal[i*3+j]);}
    uv.push(uv[i*2],uv[i*2+1]);
  }
  for(let i=0;i<outerIndices.length;i+=3)index.push(...outerIndices.slice(i,i+3).reverse().map(k=>k+faceCount));
  for(let i=0;i<segments;i++)for(const edge of [0,rows]) {
    const a=i*(rows+1)+edge,b=a+rows+1;
    index.push(a,b,b+faceCount,a,b+faceCount,a+faceCount);
  }
  const at=(column,row)=>position.slice((column*(rows+1)+row)*3,(column*(rows+1)+row)*3+3);
  const middle=at(21,2),right=vec3.normalize([],vec3.sub([],at(22,2),at(20,2)));
  const up=vec3.normalize([],vec3.sub([],at(21,4),at(21,0)));
  const outward=vec3.normalize([],vec3.cross([],right,up));
  const anchorNormal=(21*(rows+1)+2)*3;
  if(vec3.dot(outward,normal.slice(anchorNormal,anchorNormal+3))<0) vec3.negate(outward,outward);
  const plastic={position:[],normal:[],index:[]};
  // Rounded molded frame with two open slots and a raised locking tongue.
  function block(cx,cy,w,h,depth) {
    const corners=[],r=Math.min(3,w/2,h/2);
    for(let k=0;k<4;k++)for(let j=0;j<=4;j++){
      const a=(k+j/4)*Math.PI/2;
      corners.push([cx+([0,3].includes(k)?1:-1)*(w/2-r)+Math.cos(a)*r,
        cy+(k<2?1:-1)*(h/2-r)+Math.sin(a)*r]);
    }
    const start=plastic.position.length/3,n=corners.length;
    for(const z of [1,depth])for(const [x,y] of corners){
      const point=vec3.scaleAndAdd([],middle,right,x);
      vec3.scaleAndAdd(point,point,up,y);vec3.scaleAndAdd(point,point,outward,z);
      plastic.position.push(...point);plastic.normal.push(...outward);
    }
    for(let j=0;j<n;j++){
      const a=start+j,b=start+(j+1)%n;
      const perimeter=vec3.normalize([],vec3.cross([],
        vec3.sub([],plastic.position.slice(b*3,b*3+3),plastic.position.slice(a*3,a*3+3)),outward));
      const wall=plastic.position.length/3;
      for(const k of [a,b,b+n,a+n]) {
        plastic.position.push(...plastic.position.slice(k*3,k*3+3));
        plastic.normal.push(...perimeter);
      }
      plastic.index.push(wall,wall+1,wall+2,wall,wall+2,wall+3);
      if(j>0&&j<n-1)plastic.index.push(start+n,a+n,b+n,start,b,a);
    }
  }
  block(-18,0,7,51,7);block(18,0,7,51,7);block(0,-23,37,6,7);block(0,23,37,6,7);block(0,0,10,45,9);
  const buckle={position:Float32Array.from(plastic.position),normal:Float32Array.from(plastic.normal),index:Uint32Array.from(plastic.index)};
  return {position:Float32Array.from(position),normal:Float32Array.from(normal),uv:Float32Array.from(uv),index:Uint32Array.from(index),buckle};
}

export function beltWebbing() {
  const canvas=document.createElement("canvas");
  canvas.width=2048;canvas.height=128;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#dde93d"; ctx.fillRect(0,0,2048,128);
  ctx.fillStyle="#dce5a6"; ctx.fillRect(0,38,2048,52);
  ctx.fillStyle="#a9b43a";
  for(let x=0;x<2048;x+=8) for(const y of [8,117]) ctx.fillRect(x,y,4,2);
  return canvas;
}
