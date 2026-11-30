"""Replace the service-cap device on its two source UV islands with sampled crown cloth."""
import io
import json
import struct
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

root = Path(__file__).resolve().parents[1]
raw = (root / 'public/studio/service.glb').read_bytes()
length = struct.unpack_from('<I', raw, 12)[0]
doc = json.loads(raw[20:20 + length])
view = doc['bufferViews'][doc['images'][0]['bufferView']]
start = 28 + length + view.get('byteOffset', 0)
source = Image.open(io.BytesIO(raw[start:start + view['byteLength']])).convert('RGB')
scale = source.width / 512
mask = Image.new('L', source.size)
draw = ImageDraw.Draw(mask)
for polygon in [
    [(475,61),(490,62),(506,73),(510,89),(505,101),(483,105),(475,100)],
    [(478,165),(495,155),(516,155),(516,219),(493,219),(478,206)],
    [(102,393),(120,395),(128,406),(131,432),(111,438),(106,423)]
]:
    draw.polygon([(round(x*scale),round(y*scale)) for x,y in polygon], fill=255)
patch = source.crop(tuple(round(v*scale) for v in (283,152,323,212)))
patch = np.asarray(patch)
yy, xx = np.indices((source.height, source.width))
fabric = Image.fromarray(patch[yy % patch.shape[0], xx % patch.shape[1]])
Image.composite(fabric,source,mask.filter(ImageFilter.GaussianBlur(1.5*scale))).save(
    root/'public/studio/service-cloth.jpg',quality=92)

