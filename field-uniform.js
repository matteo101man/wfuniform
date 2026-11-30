import { fittedNeck } from "./collar.js";
import { reflectiveBelt, beltWebbing } from "./pt-belt.js";
import { ocpDevices, ptPrints } from "./ocp-devices.js";
import { fitMesh } from "./garment.js";
import { source } from "./uniform.js";
import { mat4 } from "gl-matrix";

// Nominal mannequin fitting envelopes in millimeters. These are display fits.
export const fieldPieces = {
  "pt-shirt": ["Short-sleeve shirt", [575,610,265], [0,1220,0]],
  "pt-long": ["Long-sleeve shirt", [556,698,260], [0,1177,0]],
  "pt-jacket": ["Jacket", [575,706,286], [0,1183,0]],
  "pt-shorts": ["Shorts", [358,339,224], [0,844,0]],
  "pt-pants": ["Pants", [358,942,227], [0,546,0]],
  "pt-cap": ["Fleece cap", [170,133,199], [0,1724,5]],
  "pt-sock": ["Athletic socks", [102,187,255], [-79,103,38], true],
  "pt-shoe": ["Running shoes", [113,116,279], [-79,58,40], true],
  "pt-glove": ["Gloves", [88,177,57], [-229,828,0], true],
  "ocp-coat": ["Blouse", [565,690,269], [0,1189,0]],
  "ocp-pants": ["Trousers", [365,864,239], [0,587,0]],
  "ocp-fleece": ["Fleece jacket", [578,708,285], [0,1194,0]],
  "ocp-boot": ["Combat boots", [117,237,282], [-79,118.5,42], true],
  "ocp-cap": ["Patrol cap", [176,105,236], [0,1721,22]],
};
export const presets = {
  summer: ["pt-shirt","pt-shorts","pt-sock","pt-shoe"],
  winter: ["pt-shirt","pt-long","pt-jacket","pt-shorts","pt-pants","pt-cap","pt-sock","pt-shoe"],
  ocp: ["ocp-coat","ocp-pants","ocp-boot","ocp-cap"],
};
export function fieldLayers(family, saved) {
  const prefix = family === "ocp" ? "ocp-" : "pt-";
  return Array.isArray(saved)
    ? [...new Set(saved.filter(id => Object.hasOwn(fieldPieces,id) && id.startsWith(prefix)))]
    : [...presets[family === "ocp" ? "ocp" : "summer"]];
}
export function visibleLayers(layers) {
  const visible = new Set(layers);
  if (visible.has("pt-jacket")) visible.delete("pt-long");
  if (visible.has("pt-jacket") || visible.has("pt-long")) visible.delete("pt-shirt");
  if (visible.has("pt-pants")) visible.delete("pt-shorts");
  if (visible.has("ocp-fleece")) visible.delete("ocp-coat");
  return [...visible];
}
export async function fieldMesh(id, female, layers = []) {
  const [,size,center] = fieldPieces[id];
  const scale = female ? [.92,.968,.95] : [1,1,1];
  const c = center.map((v,i) => v*scale[i]);
  if (female && id.endsWith("cap")) c[2] -= 27;
  const footwear = ["pt-shoe","pt-sock","ocp-boot"].includes(id);
  if (footwear) c[0] = female ? -78 : -115;
  if (id === "pt-sock") c[2] -= female ? 24 : 40;
  const yaw = id === "pt-shoe" ? 179 : -90;
  if (id.endsWith("cap")) { c[1] -= female?7:10; c[2] -= female?2:9; }
  const mesh = fitMesh(await source(id), [yaw, size.map((v,i)=>v*scale[i]), c]);
  if (id==="pt-sock" && layers.includes("pt-shoe")) {
    const p = mesh.position;
    for(let i=0;i<p.length;i+=3) {
      const ankle = Math.min(1,Math.max(0,(170-p[i+1]/scale[1])/60));
      p[i+2] = (p[i+2]+48*scale[2])*(1-.58*ankle)-48*scale[2]+12*ankle;
    }
    const indices=[];
    for(let i=0;i<mesh.index.length;i+=3) {
      const tri=mesh.index.subarray(i,i+3);
      if (tri.some(k=>mesh.position[k*3+1]>94*scale[1])) indices.push(...tri);
    }
    mesh.index=new Uint32Array(indices);
  }
  if(id==="pt-shirt")trimSleeves(mesh,scale);
  return {...mesh,file:id};
}
// Cut through the scan at a continuous sloping hem on each sleeve. Intersect
// crossing triangles so that neither their size nor their diagonal sets the edge.
function trimSleeves(mesh,scale) {
  const pos=Array.from(mesh.position),norm=Array.from(mesh.normal),uv=Array.from(mesh.uv),indices=[];
  const cuts=new Map();
  function intersect(a,b,da,db){
    const key=Math.min(a,b)+","+Math.max(a,b);
    if(cuts.has(key))return cuts.get(key);
    const k=pos.length/3,t=da/(da-db);
    for(const [buffer,stride] of [[pos,3],[norm,3],[uv,2]])
      for(let j=0;j<stride;j++)buffer.push(buffer[a*stride+j]*(1-t)+buffer[b*stride+j]*t);
    cuts.set(key,k);return k;
  }
  for(let i=0;i<mesh.index.length;i+=3){
    const tri=mesh.index.subarray(i,i+3),polygon=[];
    const distance=Array.from(tri,k=>{
      const x=Math.abs(pos[3*k])/scale[0],y=pos[3*k+1]/scale[1];
      return Math.max(y-1256-(x-174)*.52,174-x,1160-y);
    });
    for(let e=0;e<3;e++){
      const a=tri[e],b=tri[(e+1)%3],da=distance[e],db=distance[(e+1)%3];
      if(da>=0)polygon.push(a);
      if((da<0)!==(db<0))polygon.push(intersect(a,b,da,db));
    }
    for(let j=2;j<polygon.length;j++)indices.push(polygon[0],polygon[j-1],polygon[j]);
  }
  mesh.position=Float32Array.from(pos);mesh.normal=Float32Array.from(norm);
  mesh.uv=Float32Array.from(uv);mesh.index=Uint32Array.from(indices);
}
export function tuckAtWaist(top,bottom,female) {
  const p=bottom.position,sy=female?.968:1,sx=female?.92:1;
  const bins=48,turn=Math.PI*2,rim=[],heights=[];
  let highest=-Infinity;
  for(let i=1;i<p.length;i+=3)highest=Math.max(highest,p[i]);
  // Relax the gathered waistband towards the mannequin waist before fitting the shirt.
  for(let i=0;i<p.length;i+=3) {
    const t=Math.min(1,Math.max(0,(p[i+1]-highest+125*sy)/(105*sy)));
    p[i]*=1+.13*t*t*(3-2*t);
  }
  for(let k=0;k<bins;k++){
    const angle=turn*k/bins, points=[];
    for(let i=0;i<p.length;i+=3){
      if(p[i+1]<highest-60*sy)continue;
      const a=Math.atan2(p[i+2],p[i])-angle;
      if(Math.cos(a)>Math.cos(1.45*turn/bins))points.push([p[i+1],Math.hypot(p[i],p[i+2])]);
    }
    const y=points.reduce((max,v)=>Math.max(max,v[0]),highest-45*sy);
    const radii=points.filter(v=>v[0]>y-20*sy).map(v=>v[1]).sort((a,b)=>a-b);
    rim.push(radii[Math.floor(.9*radii.length)]??115*sx);heights.push(y);
  }
  function sample(values,a){
    const t=((a/turn+1)%1)*bins,k=Math.floor(t)%bins,f=t-Math.floor(t);
    return values[k]*(1-f)+values[(k+1)%bins]*f;
  }
  const v=top.position,keep=[];
  for(let i=0;i<v.length;i+=3){
    if(top.file==="pt-long" && Math.abs(v[i])>169*sx)continue;
    const a=Math.atan2(v[i+2],v[i]),r=Math.hypot(v[i],v[i+2]),y=sample(heights,a);
    const t=Math.min(1,Math.max(0,(y+90*sy-v[i+1])/(90*sy)));
    const bound=sample(rim,a)-9*sx;
    // The tucked section follows the waist. Its original folded-hem normals
    // would shade neighbouring triangles as alternating inward/outward faces.
    const smooth=t*t*(3-2*t);
    if(smooth>0){
      const ellipse=[Math.cos(a),.12,1.65*Math.sin(a)];
      const norm=Math.hypot(...ellipse);
      for(let j=0;j<3;j++)top.normal[i+j]=top.normal[i+j]*(1-smooth)+ellipse[j]/norm*smooth;
    }
    if(r>bound){const factor=1-(1-bound/r)*t*t*(3-2*t);v[i]*=factor;v[i+2]*=factor;}
  }
  for(let i=0;i<top.index.length;i+=3){
    const tri=top.index.subarray(i,i+3);
    if(tri.some(k=>(top.file==="pt-long"&&Math.abs(v[k*3])>169*sx) ||
      v[k*3+1]>sample(heights,Math.atan2(v[k*3+2],v[k*3]))-16*sy))keep.push(...tri);
  }
  top.index=Uint32Array.from(keep);
  return {y:highest-8*sy,radius:a=>sample(rim,a)};
}

// Register the patrol cap band to the forehead cross section of the selected head.
function seatPatrolCap(cap,head,female) {
  const y=female?1621:1674, p=head.position;
  let left=Infinity,right=-Infinity,back=Infinity,front=-Infinity;
  for(let i=0;i<p.length;i+=3)if(Math.abs(p[i+1]-y)<8){
    left=Math.min(left,p[i]);right=Math.max(right,p[i]);back=Math.min(back,p[i+2]);front=Math.max(front,p[i+2]);
  }
  if(!Number.isFinite(left))return;
  const v=cap.position,sy=female?.968:1;
  const band=(1715-(female?7:10)/sy)*sy;
  let lo=Infinity,hi=-Infinity,rear=Infinity,nose=-Infinity;
  for(let i=0;i<v.length;i+=3)if(Math.abs(v[i+1]-band)<8){
    lo=Math.min(lo,v[i]);hi=Math.max(hi,v[i]);rear=Math.min(rear,v[i+2]);nose=Math.max(nose,v[i+2]);
  }
  for(let i=0;i<v.length;i+=3){
    const brim=Math.max(0,(v[i+2]-nose*.70)/(nose*.30))*Math.max(0,Math.min(1,(band-8-v[i+1])/22));
    v[i]=left-4+(v[i]-lo)*(right-left+8)/(hi-lo);
    v[i+2]=back-4+(v[i+2]-rear)*(front-back+8)/(nose-rear)+12*brim;
    v[i+1]-=4*sy;
  }
}
export function fieldBody(mesh, layers, female, outer) {
  const has = id => layers.includes(id);
  const long = ["ocp-coat","ocp-fleece","pt-jacket","pt-long"].some(has);
  const top = long || has("pt-shirt");
  const pants = has("pt-pants") || has("ocp-pants");
  const bottom = pants || has("pt-shorts");
  const foot = has("ocp-boot") ? 165 : has("pt-sock") ? 135 : has("pt-shoe") ? 68 : 0;
  if (top) mesh=fittedNeck(mesh,female?"FA":"MA");
  const pos=mesh.position.slice(), index=[];
  if (layers.includes("pt-cap") || layers.includes("ocp-cap")) {
    for(let i=0;i<pos.length;i+=3) {
      const y=pos[i+1]/(female ? .968 : 1);
      const ease=Math.max(0,Math.min(1,(y-1647)/39));
      pos[i]*=1-(has("ocp-cap")?.07:.21)*ease;
      const headZ=female ? -32 : 0;
      pos[i+2]=headZ+(pos[i+2]-headZ)*(1-(has("ocp-cap")?.07:.2)*ease);
    }
  }
  // Translate the arm as one chain. Moving only a short section above the elbow
  // introduces a second bend where the original forearm resumes.
  if(outer?.file==="pt-shirt"){
    const sx=female?.92:1,sy=female?.968:1;
    for(let i=0;i<pos.length;i+=3){
      const x=Math.abs(pos[i])/sx,y=pos[i+1]/sy;
      if(x<148 || y<620 || y>1450)continue;
      const lateral=Math.min(1,(x-148)/30);
      const t=Math.min(1,(1450-y)/110);
      pos[i+2]+= (female?36:32)*lateral*t*t*(3-2*t);
    }
  }
  if (long && outer) {
    // Register the wrist to the actual opening of each sleeve on the selected model.
    for(const side of [-1,1]) {
      const y=(outer.file==="pt-long"?868:880)*(female?.968:1);
      function centerAt(vertices) {
        const x=[],z=[];
        for(let i=0;i<vertices.length;i+=3) {
          if(side*vertices[i]<(female?170:185) || Math.abs(vertices[i+1]-y)>18) continue;
          x.push(vertices[i]); z.push(vertices[i+2]);
        }
        return x.length ? [(Math.min(...x)+Math.max(...x))/2,(Math.min(...z)+Math.max(...z))/2] : null;
      }
      const wrist=centerAt(pos), cuff=centerAt(outer.position);
      if (!wrist || !cuff) continue;
      for(let i=0;i<pos.length;i+=3) {
        if(side*pos[i]<(female?157:175) || pos[i+1]<630 || pos[i+1]>y+200) continue;
        const weight=Math.min(1,(y+200-pos[i+1])/150);
        pos[i]+=(cuff[0]-wrist[0])*weight; pos[i+2]+=(cuff[1]-wrist[1])*weight;
      }
    }
  }
  // Use the short sleeve hem at each lateral position so skin ends inside the fabric.
  const sleeveHem = new Map();
  if (outer?.file==="pt-shirt") {
    for(let i=0;i<outer.position.length;i+=3) {
      const x=outer.position[i]/(female?.92:1),y=outer.position[i+1]/(female?.968:1);
      if(Math.abs(x)<166 || y<1190) continue;
      const col=Math.round(x/14);
      sleeveHem.set(col,Math.min(sleeveHem.get(col)??Infinity,y));
    }
  }
  for(let t=0;t<mesh.index.length;t+=3) {
    const tri=mesh.index.subarray(t,t+3);
    let x=0,y=0;
    for (const vertex of tri) { x+=pos[vertex*3]/3; y+=pos[vertex*3+1]/3; }
    const col=Math.round(x/(female?.92:1)/14);
    x=Math.abs(x)/(female?.92:1); y/=female?.968:1;
    const arm=x>166 && y>720;
    const cap = has("ocp-cap") || has("pt-cap");
    if (y<foot || (cap && y>(has("pt-cap") ? 1694 : 1685))) continue;
    if (bottom && !arm && y<990 && y>(pants ? 160 : 704)) continue;
    if(top && tri[0]>=mesh.collarStart) { index.push(...tri); continue; }
    if (top && y<1460 && y>(arm ? (long ? 853 : (sleeveHem.get(col)??1300)+48) : 957)) continue;
    if (has("pt-glove") && arm && y<895) continue;
    index.push(...tri);
  }
  return {...mesh,position:pos,index:new Uint32Array(index)};
}

export function fieldScene(stage, material) {
  let revision=0, allocated=[], beltMap;
  function release() {
    for(const geo of allocated) stage.engine.releaseGeometry(geo);
    allocated=[];
  }
  function clear() { revision++; release(); }
  async function show(layers,female,profile={}) {
    const ticket=++revision, ids=visibleLayers(layers);
    const bodyFile=female?"female-rig":"rigged";
    const [base,...clothes]=await Promise.all([source(bodyFile), ...ids.map(id=>fieldMesh(id,female,layers))]);
    if(ticket!==revision) return false;
    const outer=clothes.find(m=>["pt-shirt","pt-long","pt-jacket","ocp-coat","ocp-fleece"].includes(m.file));
    const mannequin=fitMesh(base,[-90,female?[475,1712,221]:[520,1768,239],[0,female?856:884,0]]);
    const cap=clothes.find(m=>m.file==="ocp-cap");
    if(cap)seatPatrolCap(cap,mannequin,female);
    const bottoms=clothes.find(m=>["pt-shorts","pt-pants"].includes(m.file));
    const waist=bottoms&&["pt-shirt","pt-long"].includes(outer?.file)?tuckAtWaist(outer,bottoms,female):null;
    const belt=outer?.file.startsWith("pt-")&&profile.belt!==false?reflectiveBelt(outer,female,outer.file==="pt-jacket",waist):null;
    const attachments=[...ptPrints(clothes,female), ...await ocpDevices(clothes,female,profile)];
    if(ticket!==revision) return false;
    const body=fieldBody(mannequin,layers,female,outer);
    // Align the neck and headwear as a unit to the field garment collar.
    // Leave the lower joining ring inside the garment and blend to the head.
    if(outer){
      const zShift=outer.file==="pt-shirt"?14:outer.file==="pt-jacket"?12:8;
      const yShift=outer.file.startsWith("pt-")?-12:-6;
      for(let k=body.collarStart*3;k<body.position.length;k+=3){
        const blend=Math.min(1,Math.max(0,(body.position[k+1]-(female?1388:1424))/70));
        body.position[k+1]+=yShift*blend;body.position[k+2]+=zShift*blend;
      }
      for(const mesh of [...clothes,...attachments]){
        if(!mesh.file.endsWith("-cap") && !(mesh.position[1]>(female?1580:1640)))continue;
        if(!mesh.file.endsWith("-cap") && !mesh.file.startsWith("ocp-grade") && !mesh.file.startsWith("ocp-name"))continue;
        for(let k=0;k<mesh.position.length;k+=3){mesh.position[k+1]+=yShift;mesh.position[k+2]+=zShift;}
      }
    }
    const meshes=[{...body,file:bodyFile},...clothes];
    const draws=[],newGeometry=[];
    for(const mesh of meshes) {
      const geo=stage.geometry(mesh);
      newGeometry.push(geo);
      const draw={geo,mat:material(mesh),doubleSided:true};
      draws.push(draw);
      if(fieldPieces[mesh.file]?.[3]) draws.push({...draw,flip:true,model:mat4.fromScaling([],[-1,1,1])});
    }
    if (belt) {
      const geo=stage.geometry(belt);
      const buckle=stage.geometry(belt.buckle);
      newGeometry.push(buckle);
      draws.push({geo:buckle,mat:{color:[.034,.038,.031],rough:.56},doubleSided:true});
      newGeometry.push(geo);
      beltMap ??= stage.texture("pt-reflective-webbing",beltWebbing());
      draws.push({geo,mat:{color:[1,1,1],map:beltMap,rough:.46,emissive:[.035,.035,.012]},doubleSided:true});
    }
    for(const mesh of attachments) {
      const geo=stage.geometry(mesh);
      newGeometry.push(geo);
      draws.push({geo,mat:material(mesh),doubleSided:true});
    }
    release(); allocated=newGeometry;
    stage.draws=draws; stage.request(true);
    return true;
  }
  return {show,clear};
}
