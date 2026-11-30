"""Bake closed relief castings from the registered branch and U.S. device references."""
import json, runpy, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import label

common=runpy.run_path(str(Path(__file__).with_name('build-cap-grades.py')))
root=common['ROOT']
out=root/'public'/'collar-castings'
out.mkdir(exist_ok=True)
palette=common['METALS']
palette.update({'red enamel':([.46,.024,.02],.1,.31),'blue enamel':([.024,.053,.14],.10,.31),
                'white enamel':([.84,.82,.74],.12,.34),'green enamel':([.03,.19,.083],.1,.34)})
records=json.loads((root/'public/devices/sources.json').read_text(encoding='utf-8'))
for row in records:
    if row['group'] not in ('officer','enlisted','appointment','cap'): continue
    key=row['key']
    if len(sys.argv)>1 and key not in sys.argv[1:]: continue
    image=Image.open(root/'public/devices'/row['file']).convert('RGBA')
    image=image.crop(image.getchannel('A').getbbox())
    pixels=np.array(image)
    # Remove enclosed studio-white background in openwork. Preserve marked enamel.
    if 'enlisted' not in key and key not in ('signal-officer','adjutant-general-officer','sma-device'):
        nearwhite=(pixels[:,:,:3].min(2)>246)&(np.ptp(pixels[:,:,:3],axis=2)<8)
        components,n=label(nearwhite)
        for i in range(1,n+1):
            area=(components==i)
            if area.sum()>max(20,image.width*image.height*.0008) and pixels[:,:,3][area].mean()>240:
                pixels[area,3]=0
    image=Image.fromarray(pixels)
    image=image.crop(image.getchannel('A').getbbox())
    h={'service-cap-enlisted':38.1,'service-cap-officer':60.325,'service-cap-sma':49.2125}.get(key,25.4); w=h if key=='service-cap-enlisted' else h*image.width/image.height
    if row['group']=='cap':
        image.thumbnail((420,420),Image.Resampling.LANCZOS)
        image=image.filter(ImageFilter.GaussianBlur(.55))
        # Approximate oxidation in recessed linework. Specular highlights come from the scene.
        tone=np.asarray(image.convert('L'),dtype=float)
        lo,hi=np.percentile(tone[np.asarray(image.getchannel('A'))>150],[8,87])
        levels=.57+.43*np.clip((tone-lo)/max(hi-lo,1),0,1)
        Image.fromarray(np.uint8(255*levels)).save(out/(key+'-patina.webp'),quality=92)
    for level in (0.,.016,.035,.061,.085):
        pts,normals,indices=common['image_relief'](image,w,h,manifold_tolerance=.11 if row['group']=='cap' else .045,level=level)
        faces=indices.reshape(-1,3)
        # Check the actual glTF float precision before partitioning by material.
        _,ids=np.unique(np.float32(pts*.001),axis=0,return_inverse=True)
        tri=ids.ravel()[faces]
        edges=np.sort(np.vstack([tri[:,[0,1]],tri[:,[1,2]],tri[:,[2,0]]]),axis=1)
        if (np.unique(edges,axis=0,return_counts=True)[1]==2).all(): break
    else: raise ValueError("Nonmanifold casting: "+key)
    centers=pts[faces].mean(1)
    rgb=np.array(image)[:,:,:3].astype(float)/255
    x=np.clip(((centers[:,0]/w+.5)*(image.width-1)).astype(int),0,image.width-1)
    y=np.clip(((.5-centers[:,1]/h)*(image.height-1)).astype(int),0,image.height-1)
    r,g,b=rgb[y,x].T
    silver=key.endswith('chaplain-officer') or key == 'medical-service-officer'
    mats=np.full(len(faces),'oxidized silver' if silver else 'oxidized gold',dtype=object)
    front=centers[:,2]>1.15
    if key in ('signal-officer','adjutant-general-officer','sma-device'):
        mats[front&(r>g*2.4)&(r>b*2.4)&(r>.24)]='red enamel'
        mats[front&(np.minimum(r,np.minimum(g,b))>.55)&((np.maximum(r,g)-b)<.13)]='white enamel'
    if key in ('chemical-officer','adjutant-general-officer','sma-device'):
        mats[front&(b>r*1.5)&(b>g*1.22)&(b>.14)]='blue enamel'
    if key=='sma-device':
        mats[front&(g>r*1.5)&(g>b*1.3)&(g>.14)]='green enamel'
    if key in ('medical-specialist-officer','medical-service-officer','dental-officer','nurse-officer','veterinarian-officer'):
        mats[front&(np.maximum(np.maximum(r,g),b)<.19)]='black enamel'
    if key in ('general-staff-officer','aviation-officer'):
        mats[front&(np.minimum(np.minimum(r,g),b)>.48)&(abs(r-b)<.09)]='oxidized silver'
    parts=[]
    for mat in dict.fromkeys(mats):
        ids,inv=np.unique(faces[mats==mat],return_inverse=True)
        parts.append((mat,(pts[ids],normals[ids],inv.ravel())))
    common['write_grade'](key,parts,out)
print(len(list(out.glob('*.glb'))),'castings')
