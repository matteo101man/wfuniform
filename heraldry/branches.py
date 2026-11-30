"""Read the whole official branch catalog and associate only explicitly labelled regimental sections."""
import json,re,sys
from pathlib import Path
from urllib.parse import urljoin,urlparse,parse_qs
from bs4 import BeautifulSoup
from tioh_items import parse_mm
from tioh_directory import HERE,html,saved_page
from publish import save
ROOT="https://tioh.army.mil/Catalog/"
MULTI=ROOT+"HeraldryMulti.aspx?CategoryId=9362&grp=2&menu=Uniformed%20Services"
GRID=ROOT+"PageFlow.aspx?CategoryId=9362&grp=2&menu=Uniformed%20Services"
def parse(multi,grid):
    listing=BeautifulSoup(grid,"lxml")
    detail={a.get_text(" ",strip=True):a["href"].replace(" ","%20") for a in listing.select('a[href*="HeraldryId"]') if a.get_text(strip=True)}
    soup=BeautifulSoup(multi,"lxml"); records=[];no_design=[]
    for title in soup.select("span.item-title"):
        name=title.get_text(" ",strip=True);prefix=title["id"].removesuffix("lblHeraldry")
        entries={t.get_text(" ",strip=True).lower():t for t in soup.select(f'span[id^="{prefix}ucHeraldryInfo_dlContent_lbTitle"]')}
        images=[i for i in soup.select(f'span[id^="{prefix}ucHeraldryImage_dlImage_lbTitle"]') if i.get_text(" ",strip=True).lower() in ("regimental insignia","regimental distinctive insignia")]
        desc=entries.get("regimental insignia") or entries.get("regimental distinctive insignia")
        if not images:
            no_design.append({"branch":name,"sectionPresent":bool(desc),"hasLabelledRegimentalImage":False,"sourceUrl":detail[name]});continue
        cell=images[0].find_parent("td");img=cell.select_one("img[src*=Handler]")
        hid=parse_qs(urlparse(detail[name]).query)["HeraldryId"][0]
        rec={"id":"tioh-"+hid,"kind":"RDI","categoryId":9362,"name":name,"itemTitle":"Regimental Insignia","status":"official-catalog","source":"The Institute of Heraldry","sourceUrl":detail[name]+"#"+images[0]["id"].replace(prefix,"ContentPlaceHolder1_"),"imageUrl":urljoin(MULTI,img["src"])}
        # Use the published detail URL. Its controls may have different IDs than the aggregate page.
        rec["sourceUrl"]=detail[name];rec["itemSectionUrl"]=MULTI+"#"+images[0]["id"]
        zoom=cell.select_one('a[href*="ViewImage"]');rec["artPageUrl"]=urljoin(MULTI,zoom["href"]) if zoom else rec["imageUrl"]
        if desc:
            body=soup.find(id=desc["id"].replace("lbTitle","lbContent"));rec.update(parse_mm(body.get_text(" ",strip=True)))
        records.append(rec)
    return records,{"branchesExamined":len(detail),"designsWithExplicitImageLabel":len(records),"withoutLabelledRegimentalImage":no_design,"sourceUrl":MULTI}
if __name__=="__main__":
    m,g=(saved_page(Path(a)) for a in sys.argv[1:]) if len(sys.argv)==3 else (html(MULTI),html(GRID))
    records,audit=parse(m,g)
    save(HERE/"branch-items.json",records);save(HERE/"branch-coverage.json",audit,True)
    print(audit["branchesExamined"],len(records))

