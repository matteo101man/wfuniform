"""Retouch the photographed device on the generated cap diffuse atlas. Keep the Studio GLB intact."""
from pathlib import Path
import io,json,struct
import cv2
import numpy as np
from PIL import Image
root=Path(__file__).resolve().parents[1]
raw=(root/'models/review/issue-cap.glb').read_bytes()
length=struct.unpack_from('<I',raw,12)[0]
doc=json.loads(raw[20:20+length])
view=doc['bufferViews'][doc['images'][0]['bufferView']]
offset=28+length+view.get('byteOffset',0)
rgb=np.array(Image.open(io.BytesIO(raw[offset:offset+view['byteLength']])).convert('RGB'))
h,w=rgb.shape[:2]
mask=np.zeros((h,w),np.uint8)
# The device is split between two UV islands on this exact exported atlas.
for x,y,rx,ry in [(256,350,19,22),(253,391,13,9)]:
 cv2.ellipse(mask,(int(x*w/440),int(y*h/440)),(int(rx*w/440),int(ry*h/440)),0,0,360,255,-1)
rgb=cv2.inpaint(rgb,mask,5,cv2.INPAINT_TELEA)
luma=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY).astype(np.float32)
# Reduce source-photo warm cast. This is a screen approximation of heritage green.
wool=np.stack([luma*1.10+4,luma*1.02+3,luma*.79+2],axis=-1)
Image.fromarray(np.uint8(np.clip(wool,0,255))).save(root/'models/review/cap-cloth.jpg',quality=90)
