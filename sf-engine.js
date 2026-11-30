// The EVO X render engine: raw WebGL2, drawing the way Sketchfab's engine (OSG.js lineage) does.
// It owns no scene and no camera. Callers hand it a draw list and matrices every frame:
// src/sketchfab-viewer.js (the uploaded Sketchfab model, ?sketchfab) and src/sf-stage.js (the
// EVO X story and configurator, which build their scene with three.js objects).
//
// Frame: depth pre-pass, then one shading pass over the opaque list (each pixel shaded once,
// however many slats overlap), transparent list back to front, backdrop. Then one resolve pass
// (SSAO applied, circle of confusion in alpha), depth of field when it is on, TAA, bloom, lens.
//
// TAA: every frame is jittered. While anything moves the history is reprojected through the
// depth buffer and clamped to the current frame's neighbourhood, so moving frames are
// antialiased and the SSAO, soft-shadow and depth-of-field noise (rotated each frame) averages
// out. When the camera and scene hold still it switches to an exact running mean, and after
// SAMPLES frames it stops drawing until something changes.
//
// Lighting: lit PBR. GGX specular from a prefiltered panorama, diffuse from 9 SH coefficients,
// a clearcoat lobe, the scene's spot lights, the environment's key light (PCF shadow map), and
// LED strips as line lights sampled along their length. Output is linear -> sRGB; HDR is clamped
// at Sketchfab's RGBM range before the display clamp that TAA resolves in.

const SAMPLES=32,RGBM_RANGE=7,PRE_SIZE=512,PRE_LEVELS=7,BLOOM_LEVELS=5,TAA_SEED=6;
// Generic transparent surfaces (rain, fabric fallback): reflectance head-on and its cap at grazing (GLSL literals).
const GLASS_REFLECT='.75',GLASS_F0='.08';
const PI=Math.PI;
const SH_BASIS=[.282095,.488603,.488603,.488603,1.092548,1.092548,.315392,1.092548,.546274];

// ---------- math ----------
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const norm=a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l];};
export const mix=(a,b,t)=>a+(b-a)*t;
export function perspective(fovy,aspect,near,far){
 const f=1/Math.tan(fovy/2),nf=1/(near-far);
 return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]);
}
function ortho(r,near,far){
 const nf=1/(near-far);
 return new Float32Array([1/r,0,0,0, 0,1/r,0,0, 0,0,2*nf,0, 0,0,(far+near)*nf,1]);
}
export function lookAt(eye,target,up){
 const z=norm(sub(eye,target)),x=norm(cross(up,z)),y=cross(z,x);
 return new Float32Array([x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0, -dot(x,eye),-dot(y,eye),-dot(z,eye),1]);
}
export function multiply(a,b){
 const o=new Float32Array(16);
 for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+r]*b[c*4+k];o[c*4+r]=s;}
 return o;
}
export function invert(m){
 const [a00,a01,a02,a03,a10,a11,a12,a13,a20,a21,a22,a23,a30,a31,a32,a33]=m;
 const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12;
 const b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
 const d=1/(b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06);
 return new Float32Array([
  (a11*b11-a12*b10+a13*b09)*d,(a02*b10-a01*b11-a03*b09)*d,(a31*b05-a32*b04+a33*b03)*d,(a22*b04-a21*b05-a23*b03)*d,
  (a12*b08-a10*b11-a13*b07)*d,(a00*b11-a02*b08+a03*b07)*d,(a32*b02-a30*b05-a33*b01)*d,(a20*b05-a22*b02+a23*b01)*d,
  (a10*b10-a11*b08+a13*b06)*d,(a01*b08-a00*b10-a03*b06)*d,(a30*b04-a31*b02+a33*b00)*d,(a21*b02-a20*b04-a23*b00)*d,
  (a11*b07-a10*b09-a12*b06)*d,(a00*b09-a01*b07+a02*b06)*d,(a31*b01-a30*b03-a32*b00)*d,(a20*b03-a21*b01+a22*b00)*d]);
}
const halton=(i,b)=>{let f=1,r=0;while(i>0){f/=b;r+=f*(i%b);i=Math.floor(i/b);}return r;};
const IDENTITY=new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
const IDENTITY3=new Float32Array([1,0,0, 0,1,0, 0,0,1]);

// ---------- environment ----------
/** Radiance .hdr (flat or RLE) -> {width,height,data: RGBA Float32Array}, row 0 at the top. */
export function parseHdr(buffer){
 const bytes=new Uint8Array(buffer);let pos=0;
 const line=()=>{let s='';while(pos<bytes.length&&bytes[pos]!==10)s+=String.fromCharCode(bytes[pos++]);pos++;return s;};
 if(!line().startsWith('#?'))throw new Error('Not a Radiance file');
 while(line()!=='');
 const m=/-Y (\d+) \+X (\d+)/.exec(line());if(!m)throw new Error('Unsupported HDR orientation');
 const height=+m[1],width=+m[2],rgbe=new Uint8Array(width*height*4);
 for(let y=0;y<height;y++){
  const row=rgbe.subarray(y*width*4,(y+1)*width*4);
  if(width<8||width>32767||bytes[pos]!==2||bytes[pos+1]!==2||bytes[pos+2]&128){row.set(bytes.subarray(pos,pos+width*4));pos+=width*4;continue;}
  pos+=4;
  for(let c=0;c<4;c++)for(let x=0;x<width;){
   let count=bytes[pos++];
   if(count>128){count-=128;const v=bytes[pos++];while(count--)row[(x++)*4+c]=v;}
   else while(count--)row[(x++)*4+c]=bytes[pos++];
  }
 }
 const data=new Float32Array(width*height*4);
 for(let i=0;i<width*height;i++){const e=rgbe[i*4+3];const f=e?2**(e-136):0;data[i*4]=rgbe[i*4]*f;data[i*4+1]=rgbe[i*4+1]*f;data[i*4+2]=rgbe[i*4+2]*f;data[i*4+3]=1;}
 return {width,height,data};
}

/** Saturation, luminance contrast around the mean, gray-world white balance and a fixed mean
 *  radiance. The substitute workshop is warmer and brighter than Industrial Room. */
export function normalizePanorama({width,height,data},meanRadiance,contrast=1,saturation=1){
 if(saturation!==1)for(let i=0;i<data.length;i+=4){const l=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];for(let c=0;c<3;c++)data[i+c]=l+(data[i+c]-l)*saturation;}
 if(contrast!==1){
  let mean=0,total=0;
  for(let y=0;y<height;y++){const w=Math.sin((y+.5)/height*PI);for(let x=0;x<width;x++){const i=(y*width+x)*4;mean+=(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])*w;}total+=w*width;}
  mean/=total;
  for(let i=0;i<data.length;i+=4){const l=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];if(l<=0)continue;const k=mean*Math.pow(l/mean,contrast)/l;data[i]*=k;data[i+1]*=k;data[i+2]*=k;}
 }
 const sum=[0,0,0];let total=0;
 for(let y=0;y<height;y++){const w=Math.sin((y+.5)/height*PI);for(let x=0;x<width;x++){const i=(y*width+x)*4;sum[0]+=data[i]*w;sum[1]+=data[i+1]*w;sum[2]+=data[i+2]*w;}total+=w*width;}
 const mean=sum.map(v=>v/total),grey=(mean[0]+mean[1]+mean[2])/3,gain=mean.map(m=>meanRadiance/grey*(grey/m));
 for(let i=0;i<data.length;i+=4){data[i]*=gain[0];data[i+1]*=gain[1];data[i+2]*=gain[2];}
 return {width,height,data};
}

/** Panorama texel -> direction in panorama space (Z up). Must match panoUv() in the shaders. */
function panoDir(u,v,yaw=0){
 const phi=(u-.5)*2*PI-yaw,theta=v*PI;
 return [Math.sin(theta)*Math.cos(phi),Math.sin(theta)*Math.sin(phi),Math.cos(theta)];
}

/** Irradiance / π as 9 SH coefficients, pre-multiplied by the cosine lobe and the basis constants,
 *  so the shader only evaluates the polynomial. A uniform room of radiance L gives L. */
export function irradianceSh({width,height,data},yaw=0,step=4){
 const sh=new Float32Array(27);let total=0;
 for(let y=0;y<height;y+=step){
  const v=(y+.5)/height,weight=Math.sin(v*PI);
  for(let x=0;x<width;x+=step){
   const [dx,dy,dz]=panoDir((x+.5)/width,v,yaw),i=(y*width+x)*4;
   const basis=[1,dy,dz,dx,dx*dy,dy*dz,3*dz*dz-1,dx*dz,dx*dx-dy*dy].map((b,k)=>b*SH_BASIS[k]);
   for(let k=0;k<9;k++){const b=basis[k]*weight;sh[k*3]+=data[i]*b;sh[k*3+1]+=data[i+1]*b;sh[k*3+2]+=data[i+2]*b;}
   total+=weight;
  }
 }
 const scale=4*PI/total,lobe=[1,2/3,2/3,2/3,.25,.25,.25,.25,.25];
 for(let k=0;k<9;k++)for(let c=0;c<3;c++)sh[k*3+c]*=scale*lobe[k]*SH_BASIS[k];
 return sh;
}

/** The environment's light: the brightest smoothed direction of the panorama. Sketchfab extracts
 *  one per environment for its shadows, scaled by `lightIntensity`. */
export function dominantLight({width,height,data},yaw=0){
 const w=64,h=32,fx=width/w,fy=height/h,lum=new Float32Array(w*h),col=new Float32Array(w*h*3);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let r=0,g=0,b=0,n=0;
  for(let sy=Math.floor(y*fy);sy<Math.floor((y+1)*fy);sy++)for(let sx=Math.floor(x*fx);sx<Math.floor((x+1)*fx);sx++){const i=(sy*width+sx)*4;r+=data[i];g+=data[i+1];b+=data[i+2];n++;}
  const o=y*w+x;col[o*3]=r/n;col[o*3+1]=g/n;col[o*3+2]=b/n;lum[o]=(.2126*r+.7152*g+.0722*b)/n*Math.sin((y+.5)/h*PI);
 }
 let best=0;for(let i=1;i<lum.length;i++)if(lum[i]>lum[best])best=i;
 const c=[col[best*3],col[best*3+1],col[best*3+2]],m=Math.max(...c)||1;
 return {direction:panoDir((best%w+.5)/w,(Math.floor(best/w)+.5)/h,yaw),color:c.map(v=>v/m)};
}

// ---------- shaders ----------
const HEAD='#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DShadow;\n#define PI 3.141592653589793\n';
const PANO=`vec2 panoUv(vec3 d,float yaw){return vec2((atan(d.y,d.x)+yaw)/(2.*PI)+.5,acos(clamp(d.z,-1.,1.))/PI);}
vec3 panoDir(vec2 uv){float phi=(uv.x-.5)*2.*PI,theta=uv.y*PI;return vec3(sin(theta)*cos(phi),sin(theta)*sin(phi),cos(theta));}
`;
const SH=`uniform vec3 sh[9];
// Page theme: the backdrop (and the shadow-catcher floor, which is the backdrop) blends toward this
// linear colour by backdropMix. The product's own lighting and reflections stay the room's.
uniform vec3 backdrop;uniform float backdropMix;
vec3 backdropOf(vec3 room){return mix(room,backdrop,backdropMix);}
vec3 irradiance(vec3 n){
 return max(sh[0]+sh[1]*n.y+sh[2]*n.z+sh[3]*n.x+sh[4]*(n.x*n.y)+sh[5]*(n.y*n.z)+sh[6]*(3.*n.z*n.z-1.)+sh[7]*(n.x*n.z)+sh[8]*(n.x*n.x-n.y*n.y),0.);
}
`;
const IGN='float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}\n';
const FULL_VS=HEAD+`out vec2 uv;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;

// Shared by the depth pre-pass, the shadow pass and shading, so all three land on the same depth.
// Batched draws merge many meshes into one buffer: each vertex's drawId picks its mesh's matrix
// from a float texture, four texels per matrix.
const XFORM=`in vec3 position;in vec4 inst0,inst1,inst2,inst3;in float drawId;uniform mat4 viewProj,model;uniform bool instanced,batched;uniform highp sampler2D matrices;
invariant gl_Position;
mat4 worldMatrix(){
 if(batched){int i=int(drawId+.5)*4;return model*mat4(texelFetch(matrices,ivec2(i,0),0),texelFetch(matrices,ivec2(i+1,0),0),texelFetch(matrices,ivec2(i+2,0),0),texelFetch(matrices,ivec2(i+3,0),0));}
 return instanced?model*mat4(inst0,inst1,inst2,inst3):model;
}
`;
const DEPTH_VS=HEAD+XFORM+`void main(){gl_Position=viewProj*(worldMatrix()*vec4(position,1.));}`;
const DEPTH_FS=HEAD+`out vec4 o;void main(){o=vec4(0.);}`;

const MESH_VS=HEAD+XFORM+`in vec3 normal;in vec2 uv;uniform mat3 uvTransform;out vec3 vPos;out vec3 vNormal;out vec2 vUv;
void main(){mat4 m=worldMatrix();vec4 w=m*vec4(position,1.);vPos=w.xyz;vNormal=transpose(inverse(mat3(m)))*normal;vUv=(uvTransform*vec3(uv,1.)).xy;gl_Position=viewProj*w;}`;

const MESH_FS=HEAD+PANO+SH+IGN+`in vec3 vPos;in vec3 vNormal;in vec2 vUv;out vec4 outColor;
uniform vec3 eye;uniform mat3 envBasis;uniform float frame;
uniform vec3 albedo,emissive;uniform float metal,rough,opacity,clearcoat,envIntensity,unlit,lineLit,transparent,glass,hasMap;uniform sampler2D map;
uniform sampler2D envMap;uniform float envLevels,envYaw,envExposure;
uniform vec3 spotPos[3],spotDir[3],spotColor[3];uniform vec4 spotParams[3];uniform int spotCount;uniform ivec2 shadowSpot;uniform sampler2DShadow spotDepthA,spotDepthB;uniform mat4 spotProjection[2];uniform float spotTexel;
uniform vec3 sunDir,sunColor;
uniform sampler2DShadow shadowMap;uniform mat4 shadowMat;uniform float shadowOn,shadowTexel,shadowBias,normalBias;
uniform vec3 ledA[4],ledB[4],ledN[4],ledColor,ledDown;uniform float ledPower;uniform int ledSamples;
uniform float floorMode,floorRadius,catcher,floorLit,bgExposure,poolRadius,poolCore;uniform vec3 floorCenter,floorNormal,poolColor;
uniform float screen,weaveCell,water;uniform vec3 waterFlow;
uniform float glassPass,glassIor,edgePath;uniform vec3 glassTint,slabAxis;
const vec2 DISK[8]=vec2[8](vec2(-.613,.617),vec2(.170,-.040),vec2(-.299,-.792),vec2(.645,.493),vec2(-.651,-.718),vec2(.421,-.637),vec2(-.017,.968),vec2(.938,-.020));
float dGgx(float NoH,float a){float a2=a*a,f=NoH*NoH*(a2-1.)+1.;return a2/(PI*f*f);}
float vSmith(float NoV,float NoL,float a){float a2=a*a;return .5/(NoL*sqrt(NoV*NoV*(1.-a2)+a2)+NoV*sqrt(NoL*NoL*(1.-a2)+a2));}
vec3 fSchlick(vec3 f0,float VoH){return f0+(1.-f0)*pow(1.-VoH,5.);}
vec3 envBrdf(vec3 f0,float r,float NoV){
 const vec4 c0=vec4(-1.,-.0275,-.572,.022),c1=vec4(1.,.0425,1.04,-.04);
 vec4 q=r*c0+c1;float a004=min(q.x*q.x,exp2(-9.28*NoV))*q.x+q.y;vec2 ab=vec2(-1.04,1.04)*a004+q.zw;
 return f0*ab.x+ab.y;
}
vec3 direct(vec3 n,vec3 v,vec3 l,vec3 radiance,vec3 diff,vec3 f0,float a){
 float NoL=dot(n,l);if(NoL<=0.)return vec3(0.);
 vec3 h=normalize(v+l);float NoV=max(dot(n,v),1e-4),NoH=max(dot(n,h),0.),VoH=max(dot(v,h),0.);
 return radiance*NoL*(diff+PI*dGgx(NoH,a)*vSmith(NoV,NoL,a)*fSchlick(f0,VoH));
}
vec3 envSpec(vec3 r,float rough){return textureLod(envMap,panoUv(envBasis*r,envYaw),rough*(envLevels-1.)).rgb;}
// Eight PCF taps on a disk turned per pixel and per frame: TAA turns the noise into a soft edge.
float sunVisibility(vec3 n){
 if(shadowOn<.5)return 1.;
 vec4 s=shadowMat*vec4(vPos+n*normalBias,1.);vec3 p=s.xyz/s.w*.5+.5;
 if(p.x<0.||p.y<0.||p.x>1.||p.y>1.||p.z>1.)return 1.;
 float a=ign(gl_FragCoord.xy+frame*5.588)*6.2831853;mat2 rot=mat2(cos(a),sin(a),-sin(a),cos(a));
 float v=0.;for(int i=0;i<8;i++)v+=texture(shadowMap,vec3(p.xy+rot*DISK[i]*shadowTexel,p.z-shadowBias));
 return v/8.;
}
// Unpolarized Fresnel reflectance of a smooth dielectric, from air at cos(theta) = c; ct returns the
// cosine inside the glass (Snell).
float dielectricFresnel(float c,float n,out float ct){
 float s2=(1.-c*c)/(n*n);ct=sqrt(max(1.-s2,0.));
 float rs=(c-n*ct)/(c+n*ct),rp=(n*c-ct)/(n*c+ct);
 return .5*(rs*rs+rp*rp);
}
// Value noise for running water, its lattice wrapped at 4 across the run so it joins around a tube.
float waterHash(vec2 p){p=mod(p,vec2(4096.,4.));return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float waterVN(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
 return mix(mix(waterHash(i),waterHash(i+vec2(1,0)),u.x),mix(waterHash(i+vec2(0,1)),waterHash(i+vec2(1,1)),u.x),u.y);}
float waterNoise(vec2 p){return waterVN(p)*.65+waterVN(vec2(p.x*2.3+17.,p.y*2.+17.))*.35;}
void main(){
 vec3 base=albedo, emission=emissive;float alpha=opacity;
 if(hasMap>.5){vec4 t=texture(map,vUv);base*=t.rgb;emission*=t.rgb;alpha*=t.a;}
 vec3 v=normalize(eye-vPos);
 if(unlit>.5){outColor=vec4(base*alpha,alpha);return;}
 if(lineLit>.5){outColor=vec4(min(base*irradiance(envBasis*floorNormal)*envExposure*lineLit,vec3(${RGBM_RANGE}.)),1.);return;}
 vec3 n=normalize(vNormal);
 if(floorMode>.5)n=floorNormal;
 if(dot(n,v)<0.)n=normalize(n-v*dot(n,v)*1.01);
  if(water>.5){
   // Drainage water (uv.x along the run, uv.y around it; waterFlow = fill, time, run length in m).
   // Nothing ahead of the wavefront: the channel fills as the water arrives. A slow swell moves
   // along it, and noise stretched downstream and advected at the flow's speed bends the normal, so
   // highlights slide and break up the way they do on a moving stream.
   vec3 dp1=dFdx(vPos),dp2=dFdy(vPos);vec2 du1=dFdx(vUv),du2=dFdy(vUv);
   if(clamp((waterFlow.x*1.14-vUv.x)/.14,0.,1.)<.01)discard;
   float wu=vUv.x*waterFlow.z,wt=waterFlow.y;
   base*=1.+.1*sin(wu*7.-wt*4.5);
   vec2 wq=vec2(wu*3.4-wt*1.9,vUv.y*4.);
   float n0=waterNoise(wq),gx=waterNoise(wq+vec2(.06,0.))-n0,gy=waterNoise(wq+vec2(0.,.06))-n0;
   vec3 p2=cross(dp2,n),p1=cross(n,dp1),T=p2*du1.x+p1*du2.x,B=p2*du1.y+p1*du2.y;
   float k=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20));
   n=normalize(n+(T*gx+B*gy)*k*5.5);
  }
  // Glass uses none of the lighting below, so it leaves before paying for it.
  if(transparent>.5&&glass>.5){
   // Window glass as a thin sheet with two parallel faces (the OpenPBR / PBRT thin-dielectric
   // model): exact Fresnel at each face, internal transmittance t per pass through the glass, and
   // the bounces between the faces summed in closed form. Drawn twice: a multiply pass filters
   // what lies behind by the sheet's transmittance, an additive pass adds its reflectance times the
   // reflected light. Flat panes barely refract, so (as archviz renderers do) nothing is bent.
   vec3 ng=n;
   float c=max(dot(ng,v),1e-4),ct,Fr=dielectricFresnel(c,glassIor,ct);
   // Light crosses the sheet's thickness on the faces, but runs along the glass at its edges,
   // which is why real pane edges look deep green.
   float edge=dot(slabAxis,slabAxis)>.5?smoothstep(.55,.85,1.-abs(dot(normalize(vNormal),slabAxis))):0.;
   vec3 t=pow(glassTint,vec3(mix(1./max(ct,.1),edgePath,edge)));
   vec3 tt=t*t,den=1.-Fr*Fr*tt;
   vec3 T=(1.-Fr)*(1.-Fr)*t/den,R=Fr+(1.-Fr)*(1.-Fr)*Fr*tt/den;
   if(glassPass<.5){outColor=vec4(T,1.);return;}
   // No mirror: the sheet reflects only the room's soft, even light (the backdrop's irradiance in
   // the reflected direction), a faint sheen that rises toward grazing angles with the Fresnel term.
   vec3 L=irradiance(envBasis*reflect(-v,ng))*PI*bgExposure;
   outColor=vec4(min(L*R,vec3(${RGBM_RANGE}.)),1.);return;
  }
 float NoV=max(dot(n,v),1e-4),a=max(rough*rough,.002);
 vec3 diff=base*(1.-metal),f0=mix(vec3(.04),base,metal);
 vec3 r=reflect(-v,n);
 vec3 spec=envBrdf(f0,rough,NoV);
 vec3 ambient=(diff*irradiance(envBasis*n)+envSpec(r,rough)*spec)*envExposure*envIntensity;
 vec3 lit=vec3(0.),back=vec3(0.);
 for(int i=0;i<3;i++){
  if(i>=spotCount)break;
  vec3 L=spotPos[i]-vPos;float d=length(L);vec3 l=L/d;
  float att=1./(1.+spotParams[i].y*d*d),cone=smoothstep(spotParams[i].z,spotParams[i].w,dot(-l,spotDir[i]));
  vec3 rad=spotColor[i]*spotParams[i].x*att*cone;
  if(i==shadowSpot.x || i==shadowSpot.y){
   bool first=i==shadowSpot.x;
   vec4 clip=spotProjection[first?0:1]*vec4(vPos+n*1.4,1.);
   vec3 sc=clip.xyz/clip.w*.5+.5;
   if(clip.w>0. && all(greaterThanEqual(sc,vec3(0.))) && all(lessThanEqual(sc,vec3(1.)))){
    float visible=0.;
    for(int j=0;j<8;j++){
     vec3 tap=vec3(sc.xy+DISK[j]*spotTexel,sc.z-.000018);
     visible+=first?texture(spotDepthA,tap):texture(spotDepthB,tap);
    }
    rad*=visible/8.;
   }
  }
  lit+=direct(n,v,l,rad,diff,f0,a);back+=rad*max(-dot(n,l),0.);
 }
 float vis=sunVisibility(n);
 vec3 sun=direct(n,v,sunDir,sunColor,diff,f0,a)*vis;
 back+=sunColor*max(-dot(n,sunDir),0.);
 // LED strips: each a line light emitting into the half space its face looks into, and only below
 // itself: the strip sits in the beam's underside, which hides it from the roof. A few points per
 // strip per frame, offset per pixel and per frame, so TAA resolves a smooth area light.
 if(ledSamples>0){
  float j=fract(ign(gl_FragCoord.xy)+frame*.618034);
  for(int i=0;i<4;i++){
   vec3 seg=ledB[i]-ledA[i];float w=ledPower*length(seg)/float(ledSamples);
   for(int k=0;k<8;k++){
    if(k>=ledSamples)break;
    vec3 L=ledA[i]+seg*((float(k)+j)/float(ledSamples))-vPos;float d2=max(dot(L,L),1e-4);vec3 l=L*inversesqrt(d2);
    float emit=max(dot(-l,ledN[i]),0.)*smoothstep(.02,.3,-dot(l,ledDown));
    if(emit>0.){vec3 rad=ledColor*(w*emit/d2);lit+=direct(n,v,l,rad,diff,f0,a);back+=rad*max(-dot(n,l),0.);}
   }
  }
 }
 vec3 color=ambient+lit+sun;
 if(clearcoat>0.){
  float fc=.04+.96*pow(1.-NoV,5.);
  color=color*(1.-clearcoat*fc)+envSpec(r,.08)*fc*clearcoat*envExposure*envIntensity;
 }
 color+=emission;
 if(floorMode>.5){
  // Shadow catcher: the floor is the backdrop, darkened where the key light is blocked, plus the
  // light that lands on it (spots, LEDs). It fades out before its edge, into the backdrop.
  vec3 off=vPos-floorCenter;off-=floorNormal*dot(off,floorNormal);
  float d=length(off);
  float fade=1.-smoothstep(.3,1.,d/floorRadius);
  vec3 bg=backdropOf(irradiance(envBasis*normalize(vPos-eye))*PI*bgExposure);
  // Light pool: a soft disc of light on the ground under the structure. The floor is otherwise
  // the backdrop's own value, so in daylight (floorLit = night = 0) nothing lands on it at all
  // and an anthracite frame stands on a field of its own colour. The pool is what separates them.
  // Squared so the core stays bright and the shoulder falls away slowly, like a real wash rather
  // than a hard-edged circle; multiplied by vis so the structure still casts into it.
  float pr=d/max(poolRadius,1e-3);
  float pool=1.-smoothstep(poolCore,1.,pr);
  pool*=pool;
  color=bg*(1.-catcher*(1.-vis)*fade)+(lit*floorLit+poolColor*pool*vis)*fade;
 }
 color=min(color,vec3(${RGBM_RANGE}.));
 if(transparent>.5){
  // Glass and screens: a tinted pane plus a reflection of the room, premultiplied for blending.
  // The reflection follows Fresnel but is capped (GLASS_REFLECT): at a shallow angle real glass
  // mirrors its surroundings, and here those are an even grey room, so an uncapped pane turned
  // into a grey wall and hid everything behind it.
  float F=mix(${GLASS_F0},1.,pow(1.-NoV,5.))*${GLASS_REFLECT};
  vec3 refl=envSpec(r,rough)*envExposure*min(envIntensity,1.)*F;
  // Clear glass has no diffuse response: it shows the reflection, plus the scene behind dimmed a
  // little by the tint (alpha). Lit diffusely, a few stacked panes added up to a grey haze.
  if(screen>.5){
   // Woven screen fabric. Two thread sets in the panel's plane with the material's openness:
   // close up the weave shows (threads, holes, an over-under shade); once a cell is under a pixel
   // it fades to its average cover, so there is no moire. Seen obliquely the threads overlap and
   // the screen closes up. Light from behind (the LEDs inside, the sun) glows through the cloth.
   vec3 t1=normalize(abs(n.y)<.9?cross(n,vec3(0.,1.,0.)):cross(n,vec3(1.,0.,0.))),t2=cross(n,t1);
   vec2 q=vec2(dot(vPos,t1),dot(vPos,t2))/weaveCell,f=fract(q),fw=fwidth(q);
   float detail=1.-smoothstep(.35,1.,max(fw.x,fw.y));
   float open=clamp(1.-alpha,.02,.9),w=1.-sqrt(open);
   float thread=1.-step(w,f.x)*step(w,f.y);
   float cover=mix(1.-open,thread,detail);
   float NoVg=abs(dot(normalize(vNormal),v));
   cover=mix(cover,1.,pow(1.-NoVg,2.)*.85);
   float shade=mix(1.,.82+.18*sin(f.x*6.2831853)*sin(f.y*6.2831853),detail);
   vec3 cloth=color*shade;
   cloth+=base*irradiance(envBasis*n)*envExposure*pow(1.-NoVg,4.)*.3;
   cloth+=base*(back*.35+irradiance(envBasis*-n)*envExposure*.2);
   outColor=vec4(min(cloth,vec3(${RGBM_RANGE}.))*cover,cover);return;
  }
  outColor=vec4(color*alpha+refl,clamp(alpha+F*(1.-alpha),0.,1.));
  return;
 }
 outColor=vec4(color,1.);
}`;

const BLACK=new Float32Array([0,0,0]);
const BG_VS=HEAD+`out vec2 uv;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=p;gl_Position=vec4(p*2.-1.,1.,1.);}`;
// Background "ambient": the room's irradiance seen directly, which is why it reads as an even grey.
const BG_FS=HEAD+SH+`in vec2 uv;out vec4 outColor;uniform mat4 invViewProj;uniform mat3 envBasis;uniform float exposure;
void main(){vec4 p=invViewProj*vec4(uv*2.-1.,1.,1.);vec4 o=invViewProj*vec4(uv*2.-1.,-1.,1.);vec3 d=normalize(p.xyz/p.w-o.xyz/o.w);
 outColor=vec4(backdropOf(irradiance(envBasis*d)*PI*exposure),1.);}`;

const PREFILTER_FS=HEAD+PANO+`in vec2 uv;out vec4 outColor;uniform sampler2D src;uniform float rough,srcLog2,copyLod,count;
vec2 hammersley(uint i,uint n){uint b=(i<<16u)|(i>>16u);b=((b&0x55555555u)<<1u)|((b&0xAAAAAAAAu)>>1u);b=((b&0x33333333u)<<2u)|((b&0xCCCCCCCCu)>>2u);b=((b&0x0F0F0F0Fu)<<4u)|((b&0xF0F0F0F0u)>>4u);b=((b&0x00FF00FFu)<<8u)|((b&0xFF00FF00u)>>8u);return vec2(float(i)/float(n),float(b)*2.3283064365386963e-10);}
void main(){
 vec3 N=panoDir(uv);
 if(rough<=0.){outColor=vec4(textureLod(src,uv,copyLod).rgb,1.);return;}
 vec3 up=abs(N.z)<.999?vec3(0.,0.,1.):vec3(1.,0.,0.),tx=normalize(cross(up,N)),ty=cross(N,tx);
 float a=rough*rough,a2=a*a;vec3 sum=vec3(0.);float w=0.;uint n=uint(count);
 for(uint i=0u;i<n;i++){
  vec2 x=hammersley(i,n);float phi=2.*PI*x.x,ct=sqrt((1.-x.y)/(1.+(a2-1.)*x.y)),st=sqrt(1.-ct*ct);
  vec3 H=tx*(st*cos(phi))+ty*(st*sin(phi))+N*ct,L=2.*dot(N,H)*H-N;float NoL=dot(N,L);
  if(NoL<=0.)continue;
  float f=ct*ct*(a2-1.)+1.,D=a2/(PI*f*f),pdf=D/4.,lod=max(.5*log2((1./(count*pdf+1e-4))/(4.*PI/(exp2(2.*srcLog2)*.5)))+1.,0.);
  sum+=textureLod(src,panoUv(L,0.),lod).rgb*NoL;w+=NoL;
 }
 outColor=vec4(sum/max(w,1e-4),1.);
}`;

// SSAO applied and the circle of confusion stored in alpha, in one pass, so depth of field reads
// one texture per tap instead of three. Normals come from the depth buffer.
const RESOLVE_FS=HEAD+IGN+`in vec2 uv;out vec4 outColor;uniform sampler2D colorTex,depthTex;uniform mat4 invProj;uniform vec2 texel;
uniform float radius,intensity,bias,projScale,frame,focus,cocMax,near,far;uniform int count;
vec3 viewPos(vec2 p){float z=texture(depthTex,p).r;vec4 q=invProj*vec4(p*2.-1.,z*2.-1.,1.);return q.xyz/q.w;}
void main(){
 vec3 c=texture(colorTex,uv).rgb;float z=texture(depthTex,uv).r;
 float d=2.*near*far/(far+near-(z*2.-1.)*(far-near));
 float coc=z>=1.?cocMax:cocMax*max(0.,1.-focus/d);
 float ao=1.;
 if(count>0&&z<1.){
  vec3 P=viewPos(uv),N=normalize(cross(dFdx(P),dFdy(P)));
  float px=radius*projScale/max(-P.z,1e-4);
  if(px>=1.){
   float spin=fract(ign(gl_FragCoord.xy)+frame*.618034)*6.2831853,sum=0.,r2=radius*radius;
   for(int i=0;i<count;i++){
    float t=(float(i)+.5)/float(count),ang=spin+float(i)*2.3999632;
    vec3 v=viewPos(uv+vec2(cos(ang),sin(ang))*t*px*texel)-P;float vv=dot(v,v);
    sum+=max(dot(v,N)*inversesqrt(vv+1e-6)-bias,0.)*max(1.-vv/r2,0.);
   }
   ao=clamp(1.-intensity*2.*sum/float(count),0.,1.);
  }
 }
 outColor=vec4(min(c*ao,vec3(${RGBM_RANGE}.)),coc);
}`;

// Gather depth of field. The tap count follows the circle's area, so in-focus pixels cost one
// fetch and only the far blur pays for the full kernel.
const DOF_FS=HEAD+IGN+`in vec2 uv;out vec4 outColor;uniform sampler2D src;uniform vec2 texel;uniform float frame;uniform int maxTaps;
void main(){
 vec4 c=texture(src,uv);float c0=c.a;
 vec3 sum=c.rgb;float w=1.;
 if(c0>.5){
  int taps=min(maxTaps,6+int(c0*c0*.8));
  float spin=fract(ign(gl_FragCoord.xy)+frame*.618034)*6.2831853;
  for(int i=0;i<32;i++){
   if(i>=taps)break;
   float t=(float(i)+.5)/float(taps),r=c0*sqrt(t),ang=spin+float(i)*2.3999632;
   vec4 s=texture(src,uv+vec2(cos(ang),sin(ang))*r*texel);
   float wi=clamp(s.a-r+1.,0.,1.);sum+=s.rgb*wi;w+=wi;
  }
 }
 outColor=vec4(sum/w,1.);
}`;

// Moving: reproject the history through depth and clamp it to this frame's 3x3 neighbourhood.
// Still: an exact running mean (alpha = 1/n). Inputs are clamped to display range first, as
// Sketchfab's TAA resolves them: a sub-pixel gap over an LED averages to its coverage.
const TAA_FS=HEAD+`in vec2 uv;out vec4 outColor;uniform sampler2D cur,hist,depthTex;uniform mat4 reproj;uniform vec2 texel;uniform float alpha,clampOn;
void main(){
 vec3 c=min(texture(cur,uv).rgb,vec3(1.));
 if(alpha>=1.){outColor=vec4(c,1.);return;}
 vec2 puv=uv;
 if(clampOn>.5){vec4 p=reproj*vec4(uv*2.-1.,texture(depthTex,uv).r*2.-1.,1.);puv=p.xy/p.w*.5+.5;}
 if(puv.x<0.||puv.y<0.||puv.x>1.||puv.y>1.){outColor=vec4(c,1.);return;}
 vec3 h=texture(hist,puv).rgb;
 if(clampOn>.5){
  vec3 mn=c,mx=c;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){if(x==0&&y==0)continue;vec3 s=min(texture(cur,uv+vec2(x,y)*texel).rgb,vec3(1.));mn=min(mn,s);mx=max(mx,s);}
  h=clamp(h,mn,mx);
 }
 outColor=vec4(mix(h,c,alpha),1.);
}`;

const DOWN_FS=HEAD+`in vec2 uv;out vec4 outColor;uniform sampler2D src;uniform vec2 texel;
void main(){vec3 c=texture(src,uv).rgb*.5;
 c+=(texture(src,uv+texel*vec2(-1.,-1.)).rgb+texture(src,uv+texel*vec2(1.,-1.)).rgb+texture(src,uv+texel*vec2(-1.,1.)).rgb+texture(src,uv+texel*vec2(1.,1.)).rgb)*.125;
 outColor=vec4(c,1.);}`;
const UP_FS=HEAD+`in vec2 uv;out vec4 outColor;uniform sampler2D src,low;uniform vec2 texel;uniform float radius;
void main(){vec3 b=vec3(0.);
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)b+=texture(low,uv+texel*vec2(x,y)).rgb*(x==0&&y==0?4.:x==0||y==0?2.:1.);
 outColor=vec4(mix(texture(src,uv).rgb,b/16.,radius),1.);}`;

const MASK_FS=HEAD+`in vec2 vUv;uniform sampler2D map;uniform bool textured;out vec4 outColor;
void main(){if(textured && texture(map,vUv).a<.25)discard;outColor=vec4(1.);}`;
const FINAL_FS=HEAD+`in vec2 uv;out vec4 outColor;uniform sampler2D accTex,bloomTex,selectionMask;uniform float outlineWidth;uniform vec2 res;
uniform float chroma,vignette,vignetteStart,bloom;
vec3 srgb(vec3 c){c=clamp(c,0.,1.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
void main(){
 vec2 c=uv-.5,o=c*chroma;
 vec3 col=vec3(texture(accTex,uv-o).r,texture(accTex,uv).g,texture(accTex,uv+o).b);
 col+=texture(bloomTex,uv).rgb*bloom;
 // Sketchfab darkens display values, not light: the corners land near (1 - amount) of the centre.
 float d=length(c*vec2(res.x/res.y,1.))/length(vec2(res.x/res.y,1.)*.5);
 vec3 o8=srgb(col)*(1.-vignette*smoothstep(vignetteStart,1.,d));
 float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 if(outlineWidth>0.){
  float center=texture(selectionMask,uv).r,edge=0.;
  for(int i=0;i<12;i++){
   float a=float(i)*.5235988;
   edge=max(edge,texture(selectionMask,uv+vec2(cos(a),sin(a))*outlineWidth/res).r);
  }
  o8=mix(o8,vec3(1.,.81,.015),edge*(1.-center));
 }
 outColor=vec4(o8+(n-.5)/255.,1.);
}`;

// ---------- GL helpers ----------
const ATTR={position:0,normal:1,uv:2,inst0:3,inst1:4,inst2:5,inst3:6,drawId:7};
function compile(gl,vs,fs){
 const p=gl.createProgram();
 for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
  const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s)+'\n'+src);
  gl.attachShader(p,s);
 }
 for(const [name,loc] of Object.entries(ATTR))gl.bindAttribLocation(p,loc,name);
 gl.linkProgram(p);
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
 const uniforms={},n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);
 for(let i=0;i<n;i++){const info=gl.getActiveUniform(p,i),name=info.name.replace(/\[0\]$/,'');uniforms[name]=gl.getUniformLocation(p,info.name);}
 return {program:p,u:uniforms};
}
function texture(gl,w,h,{format=gl.RGBA16F,filter=gl.LINEAR,levels=1}={}){
 const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
 gl.texStorage2D(gl.TEXTURE_2D,levels,format,w,h);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,levels>1?gl.LINEAR_MIPMAP_LINEAR:filter);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 return t;
}
function target(gl,w,h,opts){
 const tex=texture(gl,w,h,opts),fb=gl.createFramebuffer();
 gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
 return {tex,fb,w,h};
}
const GL_TYPE=(gl,a)=>a instanceof Float32Array?gl.FLOAT:a instanceof Uint16Array?gl.UNSIGNED_SHORT:a instanceof Int16Array?gl.SHORT:a instanceof Uint8Array?gl.UNSIGNED_BYTE:a instanceof Int8Array?gl.BYTE:a instanceof Uint32Array?gl.UNSIGNED_INT:gl.FLOAT;

/** Quality presets. `coarse` is a phone or tablet: fewer taps, a smaller shadow map. */
export const ENGINE_QUALITY={
 desktop:{aoMoving:8,aoStill:12,dofTaps:24,shadow:2048,ledMoving:3,ledStill:6},
 coarse:{aoMoving:6,aoStill:8,dofTaps:14,shadow:1024,ledMoving:2,ledStill:4},
};

// ---------- engine ----------
export class SfEngine{
 constructor(canvas,{dprCap=2,quality}={}){
  this.canvas=canvas;this.dprCap=dprCap;
  const gl=this.gl=canvas.getContext('webgl2',{antialias:false,alpha:false,depth:false,premultipliedAlpha:false,powerPreference:'high-performance'});
  if(!gl)throw new Error('WebGL2 is not available');
  if(!gl.getExtension('EXT_color_buffer_float'))throw new Error('Float render targets are not available');
  gl.getExtension('OES_texture_float_linear');
  this.quality=quality||ENGINE_QUALITY[matchMedia('(pointer:coarse)').matches?'coarse':'desktop'];
  this.vao=gl.createVertexArray();
  this.programs={
   mask:compile(gl,MESH_VS,MASK_FS),depth:compile(gl,DEPTH_VS,DEPTH_FS),mesh:compile(gl,MESH_VS,MESH_FS),bg:compile(gl,BG_VS,BG_FS),
   prefilter:compile(gl,FULL_VS,PREFILTER_FS),resolve:compile(gl,FULL_VS,RESOLVE_FS),dof:compile(gl,FULL_VS,DOF_FS),
   taa:compile(gl,FULL_VS,TAA_FS),down:compile(gl,FULL_VS,DOWN_FS),up:compile(gl,FULL_VS,UP_FS),final:compile(gl,FULL_VS,FINAL_FS),
  };
  this.samples=0;this.frameCount=0;this.taaValid=false;this.textures=new Map();
  this.dummyShadow=this.makeShadowTexture(1);
  // Unit 1 holds a material's map. Left alone it could still hold last frame's depth texture,
  // which is attached to the target being drawn: WebGL rejects that as a feedback loop.
  this.white=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.white);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
  // Meshes without normals or uvs read these constants.
  gl.vertexAttrib3f(ATTR.normal,0,0,1);gl.vertexAttrib2f(ATTR.uv,0,0);
 }
 // ----- environment -----
 /** hdr is already normalized. `yaw` turns the room; sh flattening removes its directional light. */
 setEnvironment(hdr,{yaw=0,flatten=0}={}){
  const gl=this.gl;this.envYaw=yaw;
  const src=gl.createTexture(),srcLevels=Math.floor(Math.log2(Math.max(hdr.width,hdr.height)))+1;
  gl.bindTexture(gl.TEXTURE_2D,src);
  gl.texStorage2D(gl.TEXTURE_2D,srcLevels,gl.RGBA16F,hdr.width,hdr.height);
  gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,hdr.width,hdr.height,gl.RGBA,gl.FLOAT,hdr.data);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);
  if(this.envMap)gl.deleteTexture(this.envMap);
  const pre=this.envMap=texture(gl,PRE_SIZE,PRE_SIZE/2,{levels:PRE_LEVELS});
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
  const {program,u}=this.programs.prefilter,fb=gl.createFramebuffer();
  gl.useProgram(program);gl.bindVertexArray(this.vao);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,src);gl.uniform1i(u.src,0);
  gl.uniform1f(u.srcLog2,Math.log2(hdr.width));gl.uniform1f(u.copyLod,Math.max(0,Math.log2(hdr.width/PRE_SIZE)));gl.uniform1f(u.count,96);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
  for(let level=0;level<PRE_LEVELS;level++){
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,pre,level);
   gl.viewport(0,0,PRE_SIZE>>level,Math.max(1,(PRE_SIZE/2)>>level));
   gl.uniform1f(u.rough,level/(PRE_LEVELS-1));
   gl.drawArrays(gl.TRIANGLES,0,3);
  }
  gl.deleteFramebuffer(fb);gl.deleteTexture(src);
  this.sh=irradianceSh(hdr,yaw);
  for(let k=3;k<27;k++)this.sh[k]*=1-flatten;
  this.envLight=dominantLight(hdr,yaw);
  this.invalidate();
 }
 // ----- resources -----
 /** Uploads changed attributes. `attrs`: {position,normal,uv:{array,size,normalized,version}, index:{array,version}, instances:{array,count,version}}. */
 syncGeometry(geo,attrs){
  const gl=this.gl;
  if(!geo.vao){geo.vao=gl.createVertexArray();geo.buffers={};geo.versions={};}
  gl.bindVertexArray(geo.vao);
  for(const name of ['position','normal','uv','drawId']){
   const a=attrs[name],loc=ATTR[name];
   if(!a){if(geo.buffers[name]){gl.disableVertexAttribArray(loc);gl.deleteBuffer(geo.buffers[name]);delete geo.buffers[name];}continue;}
   if(geo.versions[name]===a.version&&geo.buffers[name])continue;
   let b=geo.buffers[name];
   if(!b){b=geo.buffers[name]=gl.createBuffer();}
   gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,a.array,a.dynamic?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
   gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,a.size,GL_TYPE(gl,a.array),!!a.normalized,0,0);
   geo.versions[name]=a.version;
  }
  if(attrs.instances){
   const a=attrs.instances;
   if(geo.versions.instances!==a.version||!geo.buffers.instances){
    let b=geo.buffers.instances;if(!b)b=geo.buffers.instances=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,a.array,gl.DYNAMIC_DRAW);
    for(let c=0;c<4;c++){const loc=ATTR.inst0+c;gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,4,gl.FLOAT,false,64,c*16);gl.vertexAttribDivisor(loc,1);}
    geo.versions.instances=a.version;
   }
   geo.instances=a.count;
  }else geo.instances=0;
  if(attrs.index){
   if(geo.versions.index!==attrs.index.version||!geo.buffers.index){
    let b=geo.buffers.index;if(!b)b=geo.buffers.index=gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,attrs.index.array,gl.STATIC_DRAW);
    geo.versions.index=attrs.index.version;
   }
   geo.indexType=attrs.index.array instanceof Uint32Array?gl.UNSIGNED_INT:attrs.index.array instanceof Uint8Array?gl.UNSIGNED_BYTE:gl.UNSIGNED_SHORT;
   geo.count=attrs.drawCount??attrs.index.array.length;geo.indexed=true;
  }else{geo.indexed=false;geo.count=attrs.drawCount??attrs.position.array.length/attrs.position.size;}
  gl.bindVertexArray(null);
  return geo;
 }
 /** Per-mesh matrices for a batched draw: 16 floats each, re-uploaded every frame (they animate). */
 syncMatrices(batch,array){
  const gl=this.gl,n=array.length/16;
  if(!batch.tex||batch.capacity<n){
   if(batch.tex)gl.deleteTexture(batch.tex);
   batch.capacity=Math.max(n,8);batch.tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,batch.tex);
   gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,batch.capacity*4,1);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  }
  gl.bindTexture(gl.TEXTURE_2D,batch.tex);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,n*4,1,gl.RGBA,gl.FLOAT,array);
  return batch;
 }
 releaseGeometry(geo){
  const gl=this.gl;if(!geo?.vao)return;
  for(const b of Object.values(geo.buffers))gl.deleteBuffer(b);
  gl.deleteVertexArray(geo.vao);geo.vao=null;
 }
 /** Color textures (sRGB images or canvases), uploaded once per version. */
 syncTexture(key,source,version,{srgb=true,repeat=true}={}){
  const gl=this.gl;let t=this.textures.get(key);
  if(t&&t.version===version)return t.tex;
  if(!t){t={tex:gl.createTexture()};this.textures.set(key,t);}
  gl.bindTexture(gl.TEXTURE_2D,t.tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
  gl.texImage2D(gl.TEXTURE_2D,0,srgb?gl.SRGB8_ALPHA8:gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,source);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  const wrap=repeat?gl.REPEAT:gl.CLAMP_TO_EDGE;gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap);
  const aniso=gl.getExtension('EXT_texture_filter_anisotropic');if(aniso)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  t.version=version;
  return t.tex;
 }
 makeShadowTexture(size){
  const gl=this.gl,t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,size,size);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
  return t;
 }
 /** Drawing-buffer size from CSS size. Returns true when it changed. */
 resize(w,h,pixelRatio=devicePixelRatio||1){
  if(!w||!h)return false;
  const ratio=Math.min(pixelRatio,this.dprCap,Math.sqrt(4.2e6/(w*h)));
  const W=Math.max(1,Math.round(w*ratio)),H=Math.max(1,Math.round(h*ratio));
  if(W===this.W&&H===this.H)return false;
  this.W=W;this.H=H;this.canvas.width=W;this.canvas.height=H;this.ratio=ratio;
  const gl=this.gl;
  for(const t of this.targets||[]){gl.deleteFramebuffer(t.fb);gl.deleteTexture(t.tex);}
  if(this.depth)gl.deleteTexture(this.depth);
  // The accumulated frame lived in a target just deleted: present() must wait for a new render.
  this.acc=null;
  this.scene=target(gl,W,H);
  this.depth=texture(gl,W,H,{format:gl.DEPTH_COMPONENT24,filter:gl.NEAREST});
  gl.bindFramebuffer(gl.FRAMEBUFFER,this.scene.fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.depth,0);
  this.selection=null;
  this.resolved=target(gl,W,H);
  this.dof=null; // Allocated on demand for depth of field.
  this.hist=[target(gl,W,H),target(gl,W,H)];
  this.bloomDown=[];this.bloomUp=[];
  if(this.quality.bloom!==false)for(let i=1;i<=BLOOM_LEVELS;i++){const bw=Math.max(1,W>>i),bh=Math.max(1,H>>i);this.bloomDown.push(target(gl,bw,bh));this.bloomUp.push(target(gl,bw,bh));}
  this.targets=[this.scene,this.resolved,...this.hist,...this.bloomDown,...this.bloomUp];
  this.invalidate();
  return true;
 }
 /** Forget the history: the next frame starts fresh. */
 invalidate(){this.samples=0;this.taaValid=false;this.lastVP=null;}
 get converged(){return this.samples>=SAMPLES;}
 // ----- frame -----
 /**
  * frame: {view, proj (unjittered), eye, near, far, focus, still, stamp, draws, transparent,
  *  lights:{spots, sun:{direction,color,shadow:{center,radius}}, leds, ledPower, ledColor, ledDown (world down; default -y)},
  *  floor:{center,normal,u,v,radius,catcher,lit}|null, 
  *  glass:{tint,ior,edgePath}|null (thin-sheet glass optics), envBasis (mat3 world->panorama)|null,
  *  env:{exposure,background}, post:{ssao,dof,bloom,chroma,vignette,vignetteStart}}
  * Returns false when the converged still is already on screen and nothing was drawn.
  */
 render(f){
  if(!this.W||!this.envMap)return false;
  const gl=this.gl,P=this.programs,W=this.W,H=this.H,q=this.quality;
  const vp=multiply(f.proj,f.view);
  const camMoved=!this.lastVP||vp.some((x,i)=>Math.abs(x-this.lastVP[i])>1e-6*(1+Math.abs(x)));
  const changed=camMoved||!f.still||f.stamp!==this.lastStamp;
  if(!changed&&this.samples>=SAMPLES)return false;
  const moving=changed;
  if(moving)this.samples=0;
  this.frameCount++;
  const k=this.frameCount%16+1,jx=halton(k,2)-.5,jy=halton(k,3)-.5;
  const proj=f.proj.slice();proj[8]+=jx*2/W;proj[9]+=jy*2/H;
  const viewProj=multiply(proj,f.view),frame=this.frameCount;
  const envBasis=f.envBasis||IDENTITY3,L=f.lights||{};
  this.spotShadows??=[];
  this.shadowIndices=[-1,-1];
  let slot=0;
  for(const [index,spot] of (L.spots||[]).slice(0,3).entries()){
   if(!spot.castsShadow || slot>=2)continue;
   const size=1024;
   this.shadowIndices[slot]=index;
   let shadow=this.spotShadows[slot];
   if(!shadow){
    shadow={texture:this.makeShadowTexture(size),fb:gl.createFramebuffer()};
    this.spotShadows[slot]=shadow;
    gl.bindFramebuffer(gl.FRAMEBUFFER,shadow.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadow.texture,0);
   }
   const key=[f.stamp,...spot.position,...spot.direction,spot.params[2]].join("/");
   if(key!==shadow.key){
    const target=spot.position.map((x,i)=>x+spot.direction[i]);
    const cone=Math.min(Math.PI-.02,2*Math.acos(spot.params[2]));
    shadow.projection=multiply(perspective(cone,1,60,12000),lookAt(spot.position,target,[0,0,1]));
    this.drawShadowDepth(f.draws,shadow.fb,size,shadow.projection);
    shadow.key=key;
   }
   slot++;
  }
  // Shadow map: only when the scene or the light changed.
  const sun=L.sun,shadowOn=!!(sun?.shadow&&f.draws.length);
  if(shadowOn){
   const size=q.shadow;
   if(!this.shadowTex||this.shadowSize!==size){if(this.shadowTex)gl.deleteTexture(this.shadowTex);this.shadowTex=this.makeShadowTexture(size);this.shadowSize=size;this.shadowFb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.shadowTex,0);this.shadowKey=null;}
   const sk=f.stamp+'|'+sun.direction.join()+'|'+sun.shadow.center.join()+'|'+sun.shadow.radius;
   if(sk!==this.shadowKey){this.shadowKey=sk;this.renderShadow(f.draws,sun);}
  }
  gl.bindVertexArray(this.vao);
  gl.bindFramebuffer(gl.FRAMEBUFFER,this.scene.fb);gl.viewport(0,0,W,H);
  gl.colorMask(true,true,true,true);gl.clearColor(0,0,0,1);gl.clearDepth(1);gl.depthMask(true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
  // Depth pre-pass: the shading pass below then runs once per pixel, not once per overlapping slat.
  gl.colorMask(false,false,false,false);gl.depthFunc(gl.LESS);
  let {program,u}=P.depth;gl.useProgram(program);gl.uniformMatrix4fv(u.viewProj,false,viewProj);
  for(const d of f.draws)this.drawGeometry(d,u,true);
  gl.colorMask(true,true,true,true);gl.depthFunc(gl.LEQUAL);gl.depthMask(false);
  const selected=f.draws.filter(d=>d.selected);
  this.hasSelection=selected.length>0;
  if(this.hasSelection){
   if(!this.selection){
    this.selection=target(gl,W,H,{format:gl.R8});
    this.targets.push(this.selection);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.depth,0);
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,this.selection.fb);
   gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
   ({program,u}=P.mask);gl.useProgram(program);gl.uniformMatrix4fv(u.viewProj,false,viewProj);
   for(const d of selected){
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,d.mat.map||this.white);
    gl.uniform1i(u.map,1);gl.uniform1i(u.textured,!!d.mat.map);gl.uniformMatrix3fv(u.uvTransform,false,d.mat.uvTransform||IDENTITY3);
    this.drawGeometry(d,u,true);
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,this.scene.fb);
  }
  ({program,u}=P.mesh);gl.useProgram(program);
  this.meshUniforms(u,f,viewProj,f.eye,frame,moving?q.ledMoving:q.ledStill,shadowOn);
  gl.uniform1f(u.floorMode,0);gl.uniform1f(u.transparent,0);
  for(const d of f.draws)this.drawGeometry(d,u,false);
  if(f.floor)this.drawFloor(f.floor,u);
  gl.disable(gl.CULL_FACE);gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.bindVertexArray(this.vao);
  ({program,u}=P.bg);gl.useProgram(program);
  gl.uniformMatrix4fv(u.invViewProj,false,invert(viewProj));gl.uniformMatrix3fv(u.envBasis,false,envBasis);gl.uniform3fv(u.sh,this.sh);gl.uniform1f(u.exposure,f.env.background);this.backdropUniforms(u,f);
  gl.drawArrays(gl.TRIANGLES,0,3);
  // Transparent: back to front, premultiplied, over the opaque depth.
  if(f.transparent?.length){
   ({program,u}=P.mesh);gl.useProgram(program);
   gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.uniform1f(u.transparent,1);
   const G=f.glass||{};
   gl.uniform3fv(u.glassTint,G.tint||[.955,.975,.965]);gl.uniform1f(u.glassIor,G.ior||1.52);gl.uniform1f(u.edgePath,G.edgePath||25);
   for(const d of f.transparent){
    if(!d.mat.glass){this.drawGeometry(d,u,false);continue;}
    // Thin-sheet glass: filter what is behind (multiply), then add the reflection.
    gl.uniform3fv(u.slabAxis,d.slabAxis||[0,0,0]);
    gl.blendFunc(gl.ZERO,gl.SRC_COLOR);gl.uniform1f(u.glassPass,0);this.drawGeometry(d,u,false);
    gl.blendFunc(gl.ONE,gl.ONE);gl.uniform1f(u.glassPass,1);this.drawGeometry(d,u,false);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
   }
   gl.disable(gl.BLEND);gl.uniform1f(u.transparent,0);
   gl.disable(gl.CULL_FACE);gl.disable(gl.POLYGON_OFFSET_FILL);gl.bindVertexArray(this.vao);
  }
  gl.depthMask(true);gl.disable(gl.DEPTH_TEST);
  const tex=(unit,t,name,uu)=>{gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(uu[name],unit);};
  // Resolve: SSAO and the circle of confusion.
  const post=f.post,ssao=post.ssao,dofOn=!!(post.dof?.enable&&post.dof.cocMax>.5);
  gl.bindFramebuffer(gl.FRAMEBUFFER,this.resolved.fb);
  ({program,u}=P.resolve);gl.useProgram(program);
  tex(0,this.scene.tex,'colorTex',u);tex(1,this.depth,'depthTex',u);
  gl.uniformMatrix4fv(u.invProj,false,invert(proj));gl.uniform2f(u.texel,1/W,1/H);
  gl.uniform1i(u.count,ssao?.enable?(moving?q.aoMoving:q.aoStill):0);
  if(ssao?.enable){gl.uniform1f(u.radius,ssao.radius);gl.uniform1f(u.intensity,ssao.intensity);gl.uniform1f(u.bias,ssao.bias);gl.uniform1f(u.projScale,H*proj[5]/2);}
  gl.uniform1f(u.frame,frame%64);gl.uniform1f(u.focus,f.focus);gl.uniform1f(u.near,f.near);gl.uniform1f(u.far,f.far);gl.uniform1f(u.cocMax,dofOn?post.dof.cocMax:0);
  gl.drawArrays(gl.TRIANGLES,0,3);
  let current=this.resolved;
  if(dofOn){
   if(!this.dof){this.dof=target(gl,W,H);this.targets.push(this.dof);}
   gl.bindFramebuffer(gl.FRAMEBUFFER,this.dof.fb);
   ({program,u}=P.dof);gl.useProgram(program);
   tex(0,this.resolved.tex,'src',u);gl.uniform2f(u.texel,1/W,1/H);gl.uniform1f(u.frame,frame%64);gl.uniform1i(u.maxTaps,q.dofTaps);
   gl.drawArrays(gl.TRIANGLES,0,3);
   current=this.dof;
  }
  // TAA
  const n=this.samples,prev=this.hist[frame%2],next=this.hist[(frame+1)%2];
  gl.bindFramebuffer(gl.FRAMEBUFFER,next.fb);
  ({program,u}=P.taa);gl.useProgram(program);
  tex(0,current.tex,'cur',u);tex(1,prev.tex,'hist',u);tex(2,this.depth,'depthTex',u);gl.uniform2f(u.texel,1/W,1/H);
  const unjitVP=multiply(f.proj,f.view);
  let alpha,clampOn;
  if(!this.taaValid){alpha=1;clampOn=0;}
  else if(moving){alpha=.12;clampOn=1;gl.uniformMatrix4fv(u.reproj,false,multiply(this.lastVP,invert(unjitVP)));}
  else{alpha=1/(n+TAA_SEED+1);clampOn=0;}
  gl.uniform1f(u.alpha,alpha);gl.uniform1f(u.clampOn,clampOn);
  gl.drawArrays(gl.TRIANGLES,0,3);
  this.acc=next;this.taaValid=true;this.lastVP=unjitVP;this.lastStamp=f.stamp;
  this.samples=moving?0:n+1;
  this.present(post,f.night||0);
  return true;
 }
 /** Everything the shading program reads besides the draw itself, for one view of the frame. */
 meshUniforms(u,f,viewProj,eye,frame,ledSamples,shadowOn){
  const gl=this.gl,L=f.lights||{},sun=L.sun,envBasis=f.envBasis||IDENTITY3,spots=L.spots||[];
  gl.uniformMatrix4fv(u.viewProj,false,viewProj);gl.uniform3fv(u.eye,eye);gl.uniformMatrix3fv(u.envBasis,false,envBasis);gl.uniform1f(u.frame,frame%64);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.envMap);gl.uniform1i(u.envMap,0);
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,shadowOn?this.shadowTex:this.dummyShadow);gl.uniform1i(u.shadowMap,2);
  gl.uniform1i(u.map,1);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.white);
  gl.uniform1f(u.envLevels,PRE_LEVELS);gl.uniform1f(u.envYaw,this.envYaw);gl.uniform1f(u.envExposure,f.env.exposure);gl.uniform3fv(u.sh,this.sh);
  gl.uniform1i(u.spotCount,spots.length);
  gl.uniform2iv(u.shadowSpot,this.shadowIndices);
  const projections=[];
  for(let slot=0;slot<2;slot++){
   const shadow=this.spotShadows[slot];
   gl.activeTexture(gl.TEXTURE4+slot);gl.bindTexture(gl.TEXTURE_2D,shadow?.texture||this.dummyShadow);
   gl.uniform1i(slot===0?u.spotDepthA:u.spotDepthB,4+slot);
   projections.push(...(shadow?.projection||IDENTITY));
  }
  gl.uniformMatrix4fv(u.spotProjection,false,projections);
  gl.uniform1f(u.spotTexel,1.5/1024);

  if(spots.length){gl.uniform3fv(u.spotPos,spots.flatMap(s=>s.position));gl.uniform3fv(u.spotDir,spots.flatMap(s=>s.direction));gl.uniform3fv(u.spotColor,spots.flatMap(s=>s.color));gl.uniform4fv(u.spotParams,spots.flatMap(s=>s.params));}
  gl.uniform3fv(u.sunDir,sun?.direction||[0,0,1]);gl.uniform3fv(u.sunColor,sun?.color||[0,0,0]);
  gl.uniform1f(u.shadowOn,shadowOn?1:0);
  if(shadowOn){gl.uniformMatrix4fv(u.shadowMat,false,this.shadowMat);gl.uniform1f(u.shadowTexel,2.5/this.shadowSize);gl.uniform1f(u.shadowBias,.00045);gl.uniform1f(u.normalBias,sun.shadow.radius*.0009);}
  const leds=L.leds||[],ledOn=leds.length===4&&L.ledPower>1e-4;
  gl.uniform1i(u.ledSamples,ledOn?ledSamples:0);
  if(ledOn){gl.uniform3fv(u.ledA,leds.flatMap(l=>l.a));gl.uniform3fv(u.ledB,leds.flatMap(l=>l.b));gl.uniform3fv(u.ledN,leds.flatMap(l=>l.n));gl.uniform3fv(u.ledColor,L.ledColor);gl.uniform3fv(u.ledDown,L.ledDown||[0,-1,0]);gl.uniform1f(u.ledPower,L.ledPower);}
  gl.uniform1f(u.bgExposure,f.env.background);
  this.backdropUniforms(u,f);
 }
 backdropUniforms(u,f){
  const gl=this.gl;
  if(u.backdrop)gl.uniform3fv(u.backdrop,f.env.backdrop||[0,0,0]);
  if(u.backdropMix)gl.uniform1f(u.backdropMix,f.env.backdropMix||0);
 }
 drawGeometry(d,u,depthOnly){
  const gl=this.gl,geo=d.geo;
  if(!geo?.vao||!geo.count)return;
  if(geo.instances===0&&d.instanced)return;
  gl.bindVertexArray(geo.vao);
  gl.uniformMatrix4fv(u.model,false,d.model||IDENTITY);gl.uniform1i(u.instanced,geo.instances?1:0);
  gl.uniform1i(u.batched,d.matrices?1:0);
  // The vertex sampler is active even on unbatched meshes. Unit zero can contain a shadow target during the depth pass.
  gl.uniform1i(u.matrices,3);gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,d.matrices?.tex||this.white);
  if(d.matrices){gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,d.matrices.tex);gl.uniform1i(u.matrices,3);}
  const lines=d.mode==='lines';
  if(!depthOnly){
   const m=d.mat;
   gl.uniform3fv(u.albedo,m.color);gl.uniform1f(u.metal,m.metal??0);gl.uniform1f(u.rough,m.rough??.5);
   gl.uniform3fv(u.emissive,m.emissive||[0,0,0]);gl.uniform1f(u.opacity,m.opacity??1);gl.uniform1f(u.clearcoat,m.clearcoat||0);
   gl.uniform1f(u.envIntensity,m.envIntensity??1);gl.uniform1f(u.unlit,m.unlit?1:0);gl.uniform1f(u.lineLit,m.lineLit||0);gl.uniform1f(u.glass,m.glass?1:0);gl.uniform1f(u.screen,m.screen?1:0);gl.uniform1f(u.weaveCell,m.weaveCell||.004);
   gl.uniform1f(u.water,m.water?1:0);if(m.water){gl.uniform3fv(u.waterFlow,m.water);if(!m.map)gl.uniformMatrix3fv(u.uvTransform,false,IDENTITY3);}
   if(m.map){gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,m.map);gl.uniform1f(u.hasMap,1);gl.uniformMatrix3fv(u.uvTransform,false,m.uvTransform||IDENTITY3);}
   else{gl.uniform1f(u.hasMap,0);if(this._mapBound){gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.white);}}
   this._mapBound=!!m.map;
  }
  // A mirrored transform reverses the winding; a closed glass slab shows only its near face.
  gl.frontFace(d.flip?gl.CW:gl.CCW);
  if((d.doubleSided&&!d.frontOnly)||lines)gl.disable(gl.CULL_FACE);else{gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);}
  // Edge lines and gaskets sit exactly on faces: push the faces back a hair so the detail wins.
  const offset=d.polygonOffset||(lines?null:[1,1]);
  if(offset){gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(offset[0],offset[1]);}else gl.disable(gl.POLYGON_OFFSET_FILL);
  const mode=lines?gl.LINES:gl.TRIANGLES;
  if(geo.instances){if(geo.indexed)gl.drawElementsInstanced(mode,geo.count,geo.indexType,0,geo.instances);else gl.drawArraysInstanced(mode,0,geo.count,geo.instances);}
  else if(geo.indexed)gl.drawElements(mode,geo.count,geo.indexType,0);else gl.drawArrays(mode,0,d.lineCount??geo.count);
 }
 renderShadow(draws,sun){
  const gl=this.gl,{center,radius}=sun.shadow,dir=norm(sun.direction);
  const up=Math.abs(dir[2])<.9?[0,0,1]:[1,0,0];
  const eye=[center[0]+dir[0]*radius*2,center[1]+dir[1]*radius*2,center[2]+dir[2]*radius*2];
  this.shadowMat=multiply(ortho(radius,radius*.01,radius*4),lookAt(eye,center,up));
  this.drawShadowDepth(draws,this.shadowFb,this.shadowSize,this.shadowMat);
 }
 drawShadowDepth(draws,fb,size,projection){
  const gl=this.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,size,size);
  gl.colorMask(false,false,false,false);gl.depthMask(true);gl.clearDepth(1);gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);gl.disable(gl.BLEND);
  const {program,u}=this.programs.depth;gl.useProgram(program);gl.uniformMatrix4fv(u.viewProj,false,projection);
  for(const d of draws)if(d.castShadow!==false&&d.mode!=='lines')this.drawGeometry({...d,polygonOffset:[2,4]},u,true);
  gl.colorMask(true,true,true,true);gl.disable(gl.POLYGON_OFFSET_FILL);gl.disable(gl.CULL_FACE);
 }
 drawFloor(floor,u){
  const gl=this.gl,{center:c,u:a,v:b,radius:R}=floor;
  const key=[...c,...a,...b,R].join();
  if(key!==this.floorKey){
   this.floorKey=key;
   const p=(s,t)=>[c[0]+(a[0]*s+b[0]*t)*R,c[1]+(a[1]*s+b[1]*t)*R,c[2]+(a[2]*s+b[2]*t)*R];
   const pts=[p(-1,-1),p(1,-1),p(1,1),p(-1,-1),p(1,1),p(-1,1)].flat();
   this.floorGeo=this.syncGeometry(this.floorGeo||{},{position:{array:new Float32Array(pts),size:3,version:key}});
  }
  gl.uniform3fv(u.albedo,floor.albedo||[.1,.1,.1]);gl.uniform1f(u.metal,0);gl.uniform1f(u.rough,floor.rough??.82);gl.uniform3fv(u.emissive,[0,0,0]);
  gl.uniform1f(u.opacity,1);gl.uniform1f(u.clearcoat,0);gl.uniform1f(u.envIntensity,1);gl.uniform1f(u.unlit,0);gl.uniform1f(u.lineLit,0);gl.uniform1f(u.hasMap,0);
  gl.uniform1f(u.floorMode,1);gl.uniform1f(u.floorRadius,R);gl.uniform3fv(u.floorCenter,c);gl.uniform3fv(u.floorNormal,floor.normal);gl.uniform1f(u.catcher,floor.catcher??0);gl.uniform1f(u.floorLit,floor.lit??1);gl.uniform3fv(u.poolColor,floor.pool?.color||BLACK);gl.uniform1f(u.poolRadius,floor.pool?.radius||1);gl.uniform1f(u.poolCore,floor.pool?.core??.1);
  // Drawn after the pre-pass, so it writes its own depth here.
  gl.depthMask(true);
  this.drawGeometry({geo:this.floorGeo,model:IDENTITY,doubleSided:true,polygonOffset:[0,0]},u,true);
  gl.depthMask(false);gl.uniform1f(u.floorMode,0);
 }
 /** Bloom and the lens finish over the accumulated frame, to the screen. */
 present(post=this._post,night=this._night||0){
  this._post=post;this._night=night;
  const gl=this.gl,P=this.programs;
  if(!this.acc||!post)return;
  gl.bindVertexArray(this.vao);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
  const tex=(unit,t,name,uu)=>{gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(uu[name],unit);};
  let {program,u}=P.down;gl.useProgram(program);
  let low=this.acc;
  if(post.bloom.factor>0&&this.bloomDown.length){
  let src=this.acc;
  for(const t of this.bloomDown){
   gl.bindFramebuffer(gl.FRAMEBUFFER,t.fb);gl.viewport(0,0,t.w,t.h);
   tex(0,src.tex,'src',u);gl.uniform2f(u.texel,1/src.w,1/src.h);gl.drawArrays(gl.TRIANGLES,0,3);src=t;
  }
  ({program,u}=P.up);gl.useProgram(program);
  low=this.bloomDown[BLOOM_LEVELS-1];
  for(let i=BLOOM_LEVELS-2;i>=0;i--){
   const t=this.bloomUp[i];
   gl.bindFramebuffer(gl.FRAMEBUFFER,t.fb);gl.viewport(0,0,t.w,t.h);
   tex(0,this.bloomDown[i].tex,'src',u);tex(1,low.tex,'low',u);gl.uniform2f(u.texel,1/low.w,1/low.h);gl.uniform1f(u.radius,post.bloom.radius);
   gl.drawArrays(gl.TRIANGLES,0,3);low=t;
  }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.W,this.H);
  ({program,u}=P.final);gl.useProgram(program);
  tex(0,this.acc.tex,'accTex',u);tex(1,low.tex,'bloomTex',u);gl.uniform2f(u.res,this.W,this.H);
  gl.uniform1f(u.chroma,post.chroma||0);gl.uniform1f(u.vignette,post.vignette||0);gl.uniform1f(u.vignetteStart,post.vignetteStart??.65);
  tex(2,this.hasSelection?this.selection.tex:this.white,'selectionMask',u);
  gl.uniform1f(u.outlineWidth,this.hasSelection?2*this.ratio:0);
  gl.uniform1f(u.bloom,post.bloom.factor);
  gl.drawArrays(gl.TRIANGLES,0,3);
 }
 /** Current picture as ImageData. Redraws the finish first so the buffer is valid. */
 capture(){
  this.present();
  const gl=this.gl,px=new Uint8ClampedArray(this.W*this.H*4);
  gl.readPixels(0,0,this.W,this.H,gl.RGBA,gl.UNSIGNED_BYTE,px);
  const out=new ImageData(this.W,this.H),row=this.W*4;
  for(let y=0;y<this.H;y++)out.data.set(px.subarray((this.H-1-y)*row,(this.H-y)*row),y*row);
  return out;
 }
}
