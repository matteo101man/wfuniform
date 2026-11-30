"""Public supplier photographs form a discovery index, with no inference about wearer entitlement."""
import json,re,time
from collections import Counter
from pathlib import Path
import requests
from bs4 import BeautifulSoup

HERE=Path(__file__).resolve().parent
OUT=HERE.parent/"public/heraldry"
COLLECTIONS={"army-unit-crests":"DUI","patches-and-service-stripes":"SSI"}
def collect():
    records={}
    coverage={}
    for slug,kind in COLLECTIONS.items():
        page=1;seen=set();skipped=Counter();raw=0
        while True:
            u=f"https://www.usamm.com/collections/{slug}/products.json"
            r=requests.get(u,params={"limit":250,"page":page},timeout=45);r.raise_for_status()
            products=r.json()["products"]
            if not products:break
            fresh=[p for p in products if p["id"] not in seen]
            if not fresh:raise ValueError("Pagination did not advance "+slug)
            seen.update(p["id"] for p in fresh);raw+=len(fresh)
            for p in fresh:
                title=p["title"];k=kind
                if kind=="SSI":
                    if not re.search(r"Class A|full.colou?r|shoulder sleeve insignia",title,re.I):
                        skipped["unqualified colorway or non-SSI"]+=1;continue
                    if re.search(r"\b(ACU|OCP|UCP|multi.?cam|subdued|JROTC|ROTC|USAF|USMC|Navy|Air Force|flag|tabs?|stripes?|chevrons?|rank)\b",title,re.I):
                        skipped["different uniform item"]+=1;continue
                elif re.search(r"Regimental (?:Corps )?Crest|Regimental Distinctive Insignia",title,re.I):
                    k="RDI"
                elif not re.search(r"unit crest|distinctive unit insignia",title,re.I):
                    skipped["unqualified type"]+=1;continue
                img=next(iter(p.get("images",[])),{})
                name=re.sub(r"\s*[-–]?\s*(?:sold in pairs|pair)\s*$","",title,flags=re.I).strip(" -")
                rec={"id":"usamm-"+str(p["id"]),"kind":k,"name":name,"source":"USAMM product catalog","sourceUrl":"https://www.usamm.com/products/"+p["handle"],"imageUrl":img.get("src"),"status":"reference-only","license":"Supplier reference photograph; redistribution permission unverified"}
                if "width" in img:rec.update(widthPx=img["width"],heightPx=img["height"])
                records[rec["id"]]=rec
            page+=1
            if len(products)<250:break
            time.sleep(.3)
        coverage[slug]={"source":"https://www.usamm.com/collections/"+slug,"productCount":raw,"pages":page,"omitted":dict(skipped)}
    (HERE/"supplier.json").write_text(json.dumps(list(records.values()),ensure_ascii=False),encoding="utf-8")
    (HERE/"supplier-coverage.json").write_text(json.dumps(coverage,indent=2),encoding="utf-8")
    print(coverage,Counter(r["kind"] for r in records.values()),flush=True)

if __name__=="__main__":collect()

