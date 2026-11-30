from pathlib import Path
import requests,re,json,io
from PIL import Image,ImageOps,ImageDraw
sources={'issue-fcoat':'dlats-women-s-coat-agsu-/2802006','issue-fshirt':'female-enlisted-bagged-shirt-agsu-/2229093','issue-mshirt':'flying-cross-agsu-male-enlisted-short-sleeve-dress-shirt/2260344','issue-slacks':'dla-slacks-female-agsu-/2841540','issue-cap':'https://www.usamm.com/products/army-service-green-garrison-cap'}
out=Path(__file__).parent
sheet=Image.new('RGB',(1000,230),'white')
for i,(name,slug) in enumerate(sources.items()):
 if slug.startswith('https'):
  u=slug
  asset=requests.get(u+'.js',timeout=30).json()['featured_image']
  if asset.startswith('//'):asset='https:'+asset
 else:
  u='https://www.shopmyexchange.com/'+slug
  h=requests.get(u,timeout=30).text.replace('\\"','"').replace('\\u0026','&')
  asset=re.search(r'"imageSet":\[\{"type":"xlarge".*?"url":"([^"]+)',h).group(1)
 r=requests.get(asset,timeout=30);r.raise_for_status()
 im=Image.open(io.BytesIO(r.content)).convert('RGB');im.save(out/(name+'.png'))
 sheet.paste(ImageOps.contain(im,(200,200)),(200*i,0));ImageDraw.Draw(sheet).text((i*200,205),name,fill='black')
 (out/(name+'-source.txt')).write_text(u+'\n'+asset)
sheet.save(out/'issue-references.jpg')
