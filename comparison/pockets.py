from PIL import Image,ImageDraw
import numpy as np,os
from pathlib import Path
# Orthographic mm map. Origin sheet x=-205 mm at left, y=1380 mm at top.
s=3;imout=Image.new('RGB',(630,3*310),'white')
for row,id in enumerate(['MA','MB','FA']):
 f=str(Path(os.environ['TEMP'],'wf-pocket-'+id));p=np.fromfile(f+'position','<f4').reshape(-1,3);uv=np.fromfile(f+'uv','<f4').reshape(-1,2);idx=np.fromfile(f+'index','<u4').reshape(-1,3)
 tex=np.array(Image.open(f+'.jpg'));buf=np.full((285,630),-np.inf);color=np.zeros((285,630,3),'uint8')
 xy=np.stack([(p[:,0]+205)*s,(1380-p[:,1])*s],axis=1)
 for face in idx:
  v=xy[face];xmin,ymin=np.maximum(0,np.floor(v.min(0)).astype(int));xmax,ymax=np.minimum([629,284],np.ceil(v.max(0)).astype(int))
  if xmin>xmax or ymin>ymax:continue
  yy,xx=np.mgrid[ymin:ymax+1,xmin:xmax+1];a,b,c=v;bx,by=b-a;cx,cy=c-a;det=bx*cy-by*cx
  if abs(det)<1e-6:continue
  u=((xx-a[0])*cy-(yy-a[1])*cx)/det;v=(bx*(yy-a[1])-by*(xx-a[0]))/det;z=p[face[0],2]*(1-u-v)+p[face[1],2]*u+p[face[2],2]*v
  zbuf=buf[ymin:ymax+1,xmin:xmax+1];ok=(u>=0)&(v>=0)&(u+v<=1)&(z>zbuf);zbuf[ok]=z[ok]
  st=np.clip((1-u[ok]-v[ok])[:,None]*uv[face[0]]+u[ok,None]*uv[face[1]]+v[ok,None]*uv[face[2]],0,1)
  color[ymin:ymax+1,xmin:xmax+1][ok]=tex[(st[:,1]*(tex.shape[0]-1)).astype(int),(st[:,0]*(tex.shape[1]-1)).astype(int),:3]
 im=Image.fromarray(color);d=ImageDraw.Draw(im)
 for x in range(-200,1,10):d.text(((x+205)*s,0),str(x),fill='white');d.line([((x+205)*s,13),((x+205)*s,18)],fill='white')
 for y in range(1290,1380,10):d.text((2,(1380-y)*s),str(y),fill='white')
 imout.paste(im,(0,row*310));ImageDraw.Draw(imout).text((0,row*310+286),id,fill='black')
imout.save('comparison/pockets.jpg')

