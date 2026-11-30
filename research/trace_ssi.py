"""Rebuild the 1st Cavalry cutout as three flat heraldic colors. Requires vtracer, OpenCV and Pillow."""
from pathlib import Path
import tempfile
import cv2,numpy as np
from PIL import Image
import vtracer
art=Path(__file__).resolve().parents[1]/'public/heraldry/art'
image=np.array(Image.open(art/'1cd-ssi.png').convert('RGBA'))
palette=np.uint8([[252,203,52],[3,3,3],[21,51,12]])
lab=cv2.cvtColor(image[:,:,:3],cv2.COLOR_RGB2LAB).astype('float32')
colors=cv2.cvtColor(palette[None,:,:],cv2.COLOR_RGB2LAB)[0].astype('float32')
labels=np.argmin(np.sum((lab[:,:,None,:]-colors)**2,axis=3),axis=2).astype('uint8')
image[:,:,:3]=palette[cv2.medianBlur(labels,3)]
image[:,:,3]=np.where(image[:,:,3]>=128,255,0)
with tempfile.TemporaryDirectory() as temp:
 src=Path(temp)/'clean.png';Image.fromarray(image).save(src)
 vtracer.convert_image_to_svg_py(str(src),str(art/'1cd-ssi.svg'),colormode='color',hierarchical='stacked',mode='spline',filter_speckle=4,color_precision=7,layer_difference=8,corner_threshold=52,length_threshold=3,max_iterations=12,splice_threshold=38,path_precision=3)

