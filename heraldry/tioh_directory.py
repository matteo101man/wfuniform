"""Extract linked leaf categories from the Army organizational insignia directory.
Requests fetch the public response directly, and use the Jina HTML reader when the origin is unreachable.
Reads ancestor table nesting to retain categories. Uses only IDs published in the source.
"""
import gzip
import argparse,datetime,hashlib,json,tempfile
from pathlib import Path
from urllib.parse import parse_qs,urlparse
from bs4 import BeautifulSoup
import requests

HERE=Path(__file__).resolve().parent
OUT=HERE.parent/"public/heraldry"
ROOT="https://tioh.army.mil/Catalog/HeraldryList.aspx?CategoryId=22&grp=2&menu=Uniformed%20Services"
def saved_page(path):
    data=path.read_bytes()
    return gzip.decompress(data) if path.suffix==".gz" else data

def html(url):
    last=None
    for address,headers in [(url,{}),("https://r.jina.ai/"+url,{"X-Engine":"curl","X-Return-Format":"html"})]:
        try:
            r=requests.get(address,headers=headers,timeout=60);r.raise_for_status()
            if '<html' not in r.text[:2000].lower():raise RuntimeError("Reader did not return HTML")
            return r.content
        except (requests.RequestException,RuntimeError) as e:last=e
    raise RuntimeError("Could not retrieve "+url) from last

def parse_units(data):
    soup=BeautifulSoup(data,'lxml')
    groups={};units=[]
    for link in soup.select('a[title^="Tree Node for"][href*="PageFlow.aspx"]'):
        title=link.get_text(" ",strip=True);table=link.find_parent("table");row=link.find_parent("tr")
        catid=int(parse_qs(urlparse(link["href"]).query)["CategoryId"][0])
        level=len(row.select("td > div[style]"))
        groups={d:v for d,v in groups.items() if d<level}
        if not table.select_one('img[src*="noexpand"]'):
            groups[level]=title;continue
        units.append(dict(categoryId=catid,name=title,groups=list(groups.values()),sourceUrl=link["href"].replace(" ","%20")))
    if not units: raise ValueError("The source directory produced zero leaf categories")
    return units
    
if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("--from-html",type=Path);args=a.parse_args()
    data=saved_page(args.from_html) if args.from_html else html(ROOT)
    units=parse_units(data)
    result={"asOf":str(datetime.date.today()),"sourceUrl":ROOT,"sourceSha256":hashlib.sha256(data).hexdigest(),"scope":"Every leaf category in the fetched U.S. Army DUI, SSI and coat-of-arms directory. A directory entry does not specify which items the organization holds.","units":units}
    (OUT/"units.json").write_text(json.dumps(result,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    print(len(units),"rows",len({u["categoryId"] for u in units}),"distinct category IDs")

