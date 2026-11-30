"""Prepare reference previews for uniquely name- and type-matched supplier/TIOH records.
These retain reference status. Ambiguous groups and unsuitable backgrounds stay unresolved.
"""
import argparse, hashlib, io, json, time
from pathlib import Path
from urllib.parse import urlparse,parse_qsl,urlunparse,urlencode
import cv2,numpy as np,requests
from PIL import Image,ImageOps
from publish import HERE,OUT,read,save,publish

def resized_source(url):
    # Shopify accepts the width parameter for its own product images.
    p=urlparse(url)
    if p.hostname!="cdn.shopify.com":return url
    q=dict(parse_qsl(p.query));q["width"]="896"
    return urlunparse(p._replace(query=urlencode(q)))
def crop_source(data,kind):
    im=ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    rgb=np.asarray(im);h,w=rgb.shape[:2]
    if min(h,w)<150:raise ValueError("source resolution below 150 px")
    white=(rgb.min(axis=2)>=235).astype("uint8")
    boundary=np.concatenate((white[0],white[-1],white[:,0],white[:,-1]))
    if boundary.mean()<.85:raise ValueError("studio-white edge not isolated")
    pad=np.pad(white,1,constant_values=1)
    cv2.floodFill(pad,None,(0,0),2)
    fg=(pad[1:-1,1:-1]!=2).astype("uint8")
    count,ids,stats,centers=cv2.connectedComponentsWithStats(fg,8)
    major=sorted(range(1,count),key=lambda i:stats[i,cv2.CC_STAT_AREA],reverse=True)
    if not major:raise ValueError("empty silhouette")
    cut=stats[major[0],cv2.CC_STAT_AREA]*.035
    parts=[i for i in major if stats[i,cv2.CC_STAT_AREA]>=cut]
    if len(parts)==2 and kind=="DUI":
        a,b=parts
        if not (.77<=stats[a,3]/stats[b,3]<=1.3 and .68<=stats[a,2]/stats[b,2]<=1.48 and abs(centers[a,1]-centers[b,1])<stats[a,3]*.18 and abs(centers[a,0]-centers[b,0])>stats[a,2]*.75):
            raise ValueError("separate silhouettes do not form a clear pair")
        parts.sort(key=lambda i:centers[i,0])
    elif len(parts)!=1:raise ValueError("multiple major silhouettes")
    results=[]
    for comp in parts:
        x,y,cw,ch=map(int,stats[comp,:4])
        if min(cw,ch)<120 or cw/ch>4 or ch/cw>4:raise ValueError("source silhouette too small or elongated")
        coverage=float(stats[comp,4])/(cw*ch)
        if not .20<=coverage<=1:raise ValueError("uncertain contour")
        rgba=im.crop((x,y,x+cw,y+ch)).convert("RGBA")
        opacity=(ids[y:y+ch,x:x+cw]==comp).astype("uint8")*255
        rgba.putalpha(Image.fromarray(opacity))
        rgba.thumbnail((640,640),Image.Resampling.LANCZOS)
        results.append((rgba,[x,y,cw,ch]))
    return results
def run(limit=None):
    rows={r["id"]:r for r in read(OUT/"catalog.json",{})["records"]}
    cross=read(OUT/"unit-references.json",{})
    ledger=read(HERE/"prepared-reference-art.json",{});queue=[]
    for ref in cross.values():
        for item in ref["catalogItemIds"]:
            r=rows[item]
            if r.get("localImage") or r["status"]!="official-catalog" or not (r.get("widthMm") or r.get("heightMm") or r.get("diameterMm")):continue
            matches=[rows[i] for i in ref["nameMatchReferenceIds"] if rows[i]["source"]=="USAMM product catalog" and rows[i]["kind"]==r["kind"] and rows[i].get("imageUrl")]
            if len(matches)!=1:continue
            source=matches[0];old=ledger.get(item)
            if old and old.get("sourceImageUrl")==source["imageUrl"] and old.get("state")!="fetch-failed":continue
            queue.append((r,source))
    if limit is not None:queue=queue[:limit]
    dest=OUT/"reference-art";dest.mkdir(exist_ok=True)
    session=requests.Session();session.headers["User-Agent"]="WFUniformHeraldryIndex/1.0 (personal reference artwork)"
    for n,(item,src) in enumerate(queue,1):
        key=item["id"];entry={"id":key,"sourceRecordId":src["id"],"sourceUrl":src["sourceUrl"],"sourceImageUrl":src["imageUrl"],"officialSourceUrl":item["sourceUrl"],"state":"reference-photo"}
        try:
            url=resized_source(src["imageUrl"])
            resp=session.get(url,timeout=25);resp.raise_for_status()
            entry["processedInputUrl"]=url;entry["inputSha256"]=hashlib.sha256(resp.content).hexdigest()
            cutouts=crop_source(resp.content,item["kind"])
            entry["images"]=[]
            for i,(im,crop) in enumerate(cutouts):
                filename=key+("-opposite" if i else "")+".webp"
                im.save(dest/filename,"WEBP",quality=92,method=4)
                entry["images"].append({"localReferenceImage":"./heraldry/reference-art/"+filename,"widthPx":im.width,"heightPx":im.height,"sourceCrop":crop})
        except requests.RequestException as e:
            entry.update(state="fetch-failed",reason=str(e)[:220])
            if getattr(e.response,"status_code",None)==429:
                ledger[key]=entry;save(HERE/"prepared-reference-art.json",ledger,True);break
        except (OSError,ValueError) as e:entry.update(state="needs-art-review",reason=str(e)[:160])
        ledger[key]=entry
        if n%15==0:save(HERE/"prepared-reference-art.json",ledger,True);print(n,"/",len(queue),flush=True)
        time.sleep(.22)
    save(HERE/"prepared-reference-art.json",ledger,True);publish()
    return ledger
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--limit",type=int);run(p.parse_args().limit)

