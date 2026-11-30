"""Generate editable glTF 2.0 metal rank pins for the AGSU garrison cap.
Requires numpy, Pillow, scipy, scikit-image, fast-simplification and resvg-py.
All construction coordinates below are mm. glTF output uses meters.
"""
from pathlib import Path
import io, json, struct
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt
from skimage.measure import marching_cubes
from resvg_py import svg_to_bytes
import fast_simplification

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'public'/'cap-grades'
OUT.mkdir(exist_ok=True)
METALS={'oxidized silver':([.53,.53,.50],.90,.38),'oxidized gold':([.52,.32,.093],.88,.42),
        'black enamel':([.019,.017,.014],.08,.25)}

def normalise(v):
    return v/np.maximum(1.e-12,np.linalg.norm(v,axis=-1,keepdims=True))

def flat_mesh(triangles):
    v=np.array(triangles,dtype=float).reshape(-1,3,3)
    n=normalise(np.cross(v[:,1]-v[:,0],v[:,2]-v[:,0]))
    return v.reshape(-1,3),np.repeat(n,3,axis=0),np.arange(v.size//3,dtype='uint16')

def plate(cx,cy,w,h,bottom,top,bevel):
    def ring(inset,z):
        return [(cx+sx*(w/2-inset),cy+sy*(h/2-inset),z) for sx,sy in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    a,b,c=ring(0,bottom),ring(0,top-bevel),ring(bevel,top)
    faces=[[c[0],c[1],c[2]],[c[0],c[2],c[3]],[a[2],a[1],a[0]],[a[3],a[2],a[0]]]
    for low,high in [(a,b),(b,c)]:
        for i in range(4):
            j=(i+1)%4
            faces += [[low[i],low[j],high[j]],[low[i],high[j],high[i]]]
    return flat_mesh(faces)

def star(x):
    # Five raised ridges alternate with five low valleys around a peaked center.
    theta=np.pi/2 + np.arange(10)*np.pi/5
    r=np.where(np.arange(10)%2==0,9.525,3.64)
    loop=list(zip(x+r*np.cos(theta),r*np.sin(theta)))
    back=[(*p,0) for p in loop]
    top=[(*p,.85) for p in loop]
    faces=[]
    for i in range(10):
        j=(i+1)%10
        faces += [[(x,0,2.5),top[i],top[j]],[(x,0,0),back[j],back[i]],
                  [back[i],back[j],top[j]],[back[i],top[j],top[i]]]
    return flat_mesh(faces)

def relief(reference,width,height):
    png=svg_to_bytes(svg_path=str(ROOT/'public'/'devices'/reference),width=640)
    im=Image.open(io.BytesIO(png)).convert('RGBA')
    return image_relief(im,width,height)

def image_relief(im,width,height,manifold_tolerance=None,level=0.):
    im=im.crop(im.getchannel('A').getbbox())
    im=im.resize((int(width*6),int(height*6)),Image.Resampling.LANCZOS)
    rgba=np.pad(np.array(im),((3,3),(3,3),(0,0)))
    mask=rgba[:,:,3]>120
    edge=distance_transform_edt(mask)-distance_transform_edt(~mask)
    lum=rgba[:,:,:3].mean(2)/255.
    # Turn the linework into stamped feather/vein relief and round the outside lip.
    face=1.05+.62*np.clip(edge/5,0,1)+.24*np.clip(edge/19,0,1)
    face+=.60*gaussian_filter(lum,.55)+.45*(lum-gaussian_filter(lum,2))
    z=np.arange(-.44,3.4,.14)[:,None,None]
    field=np.minimum(np.minimum(z,face[None,:,:]-z),edge[None,:,:]/6)
    raw,faces,_,_=marching_cubes(field.astype('float32'),level,allow_degenerate=False)
    verts=np.column_stack((raw[:,2]/6,-raw[:,1]/6,raw[:,0]*.14-.44))
    if manifold_tolerance is None:
        verts,faces=fast_simplification.simplify(verts,faces.astype('int32'),target_count=8500)
    else:
        from manifold3d import Manifold, Mesh, Error
        a,b,c=verts[faces].transpose(1,0,2)
        if np.einsum('ij,ij->i',a,np.cross(b,c)).sum()<0:faces=faces[:,::-1]
        solid=Manifold(Mesh(np.ascontiguousarray(verts,dtype='float32'),np.ascontiguousarray(faces,dtype='uint32')))
        assert solid.status()==Error.NoError and solid.volume()>0, solid.status()
        shell=solid.simplify(manifold_tolerance).to_mesh()
        verts,faces=np.array(shell.vert_properties[:,:3],dtype=float),np.array(shell.tri_verts)

    # Enforce documented total face dimensions after decimation.
    for col,extent in [(0,width),(1,height)]:
        lo=verts[:,col].min();hi=verts[:,col].max()
        verts[:,col]=(verts[:,col]-(lo+hi)/2)*extent/(hi-lo)
    a,b,c=verts[faces].transpose(1,0,2)
    if np.einsum('ij,ij->i',a,np.cross(b,c)).sum()<0:faces=faces[:,::-1]
    a,b,c=verts[faces].transpose(1,0,2)
    fn=np.cross(b-a,c-a)
    normals=np.zeros_like(verts)
    for i in range(3):np.add.at(normals,faces[:,i],fn)
    return verts,normalise(normals),faces.astype('uint16').ravel()

def write_grade(key,parts,out=OUT):
    data=bytearray();views=[];access=[];primitives=[];materials=[]
    def attrib(array,typ,component,shape):
        data.extend(b'\0'*(-len(data)%4));offset=len(data);data.extend(array.tobytes())
        views.append({'buffer':0,'byteOffset':offset,'byteLength':array.nbytes})
        a={'bufferView':len(views)-1,'componentType':component,'count':len(array),'type':shape}
        if shape=='VEC3' and typ=='position':
            a.update(min=array.min(0).tolist(),max=array.max(0).tolist())
        access.append(a);return len(access)-1
    for name in dict.fromkeys(x[0] for x in parts):
        pos=[];norm=[];indices=[];size=0
        for mat,(p,n,i) in parts:
            if mat!=name:continue
            pos.append(p);norm.append(n);indices.extend(i.astype(int)+size);size+=len(p)
        color,metal,rough=METALS[name]
        materials.append({'name':name,'pbrMetallicRoughness':{'baseColorFactor':color+[1],
                          'metallicFactor':metal,'roughnessFactor':rough}})
        primitives.append({'attributes':{'POSITION':attrib(np.array(np.vstack(pos)*.001,dtype='<f4'),'position',5126,'VEC3'),
                                         'NORMAL':attrib(np.asarray(np.vstack(norm),dtype='<f4'),'normal',5126,'VEC3')},
                           'indices':attrib(np.asarray(indices,dtype='<u2'),'index',5123,'SCALAR'),'material':len(materials)-1})
    data.extend(b'\0'*(-len(data)%4))
    doc={'asset':{'version':'2.0','generator':'WFUniform rank geometry'},'scene':0,'scenes':[{'nodes':[0]}],
         'nodes':[{'mesh':0,'name':key}],'meshes':[{'primitives':primitives}],'materials':materials,
         'buffers':[{'byteLength':len(data)}],'bufferViews':views,'accessors':access}
    metadata=json.dumps(doc,separators=(',',':')).encode();metadata+=b' '*(-len(metadata)%4)
    (out/(key+'.glb')).write_bytes(struct.pack('<4sII',b'glTF',2,28+len(metadata)+len(data))+
        struct.pack('<I4s',len(metadata),b'JSON')+metadata+struct.pack('<I4s',len(data),b'BIN\0')+data)

silver,gold,enamel=METALS
if __name__ == "__main__":
    leaf=relief('metal-o5.svg',25.4,28.575)
    eagle=relief('metal-o6.svg',38.1,19.05)
    for key in [f'w{n}' for n in range(1,6)]+[f'o{n}' for n in range(1,11)]:
        n=int(key[1:]);parts=[]
        if key.startswith('w'):
            parts.append((silver,plate(0,0,9.525,28.575,0,1.85,.40)))
            if n==5:parts.append((enamel,plate(0,0,2.3,26.2,1.78,1.90,.045)))
            else:
                for cy in (np.linspace(-10,10,n) if n>1 else [0]):
                    parts.append((enamel,plate(0,cy,5.0,5.0,1.78,1.90,.045)))
        elif n<=3:
            for x in ([-7.9375,7.9375] if n==3 else [0]):
                parts.append((gold if n==1 else silver,plate(x,0,9.525,25.4,0,1.9,.55)))
            if n==3:
                for y in [-5.9,5.9]:parts.append((silver,plate(0,y,6.75,1.65,.05,.72,.14)))
        elif n<=6:parts.append((gold if n==4 else silver,leaf if n<6 else eagle))
        else:
            for x in range(n-6):parts.append((silver,star((x-(n-7)/2)*18.12)))
        write_grade(key,parts)
