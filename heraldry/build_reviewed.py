"""Build transparent artwork from local, identified reference photographs and a division PDF extract."""
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
import json
ROOT=Path(__file__).resolve().parent
OUT=ROOT.parent/"public/heraldry"

def isolate(file,name,half=None):
    im=Image.open(ROOT/file).convert("RGB")
    if half is not None:
        w,h=im.size;im=im.crop((half*w//2,0,(half+1)*w//2,h))
    a=np.asarray(im);white=np.min(a,axis=2)>232
    bg=Image.fromarray(np.uint8(white)*255)
    # Remove only edge-connected white. White enamel inside the metal rim stays opaque.
    bg=__import__("PIL.ImageOps",fromlist=["expand"]).expand(bg,border=1,fill=255)
    ImageDraw.floodfill(bg,(0,0),127)
    alpha=np.where(np.asarray(bg)[1:-1,1:-1]==127,0,255).astype("uint8")
    im.putalpha(Image.fromarray(alpha))
    im=im.crop(im.getbbox());im.thumbnail((768,768),Image.Resampling.LANCZOS)
    im.save(OUT/"art"/(name+".png"),optimize=True)
    return im.size
def build():
    supplier=json.loads((ROOT/"supplier.json").read_text(encoding="utf-8-sig"))
    first='https://api.army.mil/e2/c/downloads/2023/10/25/4d641a1e/1st-cavalry-division-yellow-book.pdf'
    specs=[
        ("1cd-input.jpeg","1cd-ssi","1st Cavalry Division","SSI",first,None,133.35,"Yellow Book, pp. 23, 25. The leftmost figure on p. 25 is the division’s approved digital depiction."),
        ("41ibct-source.jpg","41ibct-dui","41st Infantry Brigade Combat Team","DUI","https://tioh.army.mil/catalog/heraldry.aspx?categoryid=3668&grp=2&heraldryid=6500&menu=uniformed+services&ps=24","41st-infantry-brigade-combat-team-unit-crest",28.575,"TIOH heraldry ID 6500. Matched pair, each 1 1/8 inches high. File suffixes identify orientation in the reference photograph."),
        ("amedd-source.jpg","amedd-rdi","Army Medical Department Regiment","RDI","https://achh.army.mil/regiment/heraldic-distinct/","army-medical-regimental-corps-crest-new-version",38.1,"AMEDD Center of History & Heritage, 2014 regimental insignia. TIOH memorandum for the Army Medical Department Regiment, para. 2, gives 1 1/2 inches overall."),
    ]
    reviewed=[]
    for file,id,name,kind,source,slug,height,note in specs:
        w,h=isolate(file,id,0 if id=="41ibct-dui" else None)
        rec=dict(id=id,kind=kind,name=name,status="design-identified",sourceUrl=source,imageUrl=source,localImage="./heraldry/art/"+id+".png",widthPx=w,heightPx=h,source="U.S. Army",notes=note)
        if height:rec["heightMm"]=height
        if id=="amedd-rdi":rec["officialId"]="tioh-15374";rec["dimensionSourceUrl"]="https://foia.army.mil/Home/DocContent/7500"
        if slug:
            ref=next(r for r in supplier if r["sourceUrl"].endswith("/"+slug))
            rec.update(imageUrl=ref["imageUrl"],artSourceUrl=ref["sourceUrl"],artSource="USAMM product photograph, background isolated",license=ref["license"],artReferenceId=ref["id"])
        else:rec.update(artSource="1st Cavalry Division Yellow Book, page 25, image object 85",license="U.S. Army publication",artSourceUrl=source)
        if id=="1cd-ssi":
            rec["officialId"]="tioh-5445"
            rec["localImage"]="./heraldry/art/1cd-ssi.svg"
            rec["sourceRaster"]="./heraldry/art/1cd-ssi.png"
        if id=="41ibct-dui":
            isolate(file,id+"-opposite",1)
            rec["oppositeImage"]="./heraldry/art/"+id+"-opposite.png"
        reviewed.append(rec)
    # Source-title crosswalk reviewed against the explicitly labelled Regimental Insignia sections.
    branches=json.loads((ROOT/"branch-items.json").read_text(encoding="utf8"))
    by_name={r["name"]:r for r in branches}
    aliases={"Adjutant General":"Adjutant General's Corps","Ordnance":"Ordnance Corps","Engineer":"Corps of Engineers","Military Police":"Military Police Corps","Signal":"Signal Corps","Quartermaster":"Quartermaster Corps","Military Intelligence":"Military Intelligence","Transportation":"Transportation Corps","Chemical":"Chemical Corps","Civil Affairs":"Civil Affairs","Judge Advocate":"Judge Advocate General","Chaplain":"Chaplain Corps","Psychological Operations":"Psychological Operations","Finance":"Finance Corps","Acquisition":"Acquisition Corps"}
    for photo in supplier:
        label=photo["name"].removeprefix("Army ").split(" Regimental Corps Crest")[0]
        if photo["kind"]!="RDI" or label not in aliases:continue
        official=by_name[aliases[label]].copy()
        file="branch-reference/"+photo["id"]+".jpg"
        if not (ROOT/file).exists():raise FileNotFoundError(file)
        w,h=isolate(file,official["id"])
        official.update(officialId=official["id"],status="design-identified",officialImageUrl=official["imageUrl"],imageUrl=photo["imageUrl"],localImage="./heraldry/art/"+official["id"]+".png",artReferenceId=photo["id"],artSourceUrl=photo["sourceUrl"],artSource="USAMM product photograph, background isolated",widthPx=w,heightPx=h,license=photo["license"])
        reviewed.append(official)
    (ROOT/"reviewed.json").write_text(json.dumps(reviewed,indent=2),encoding="utf-8")
    return reviewed

if __name__=="__main__":build()


