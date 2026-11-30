"""Resumable read-only TIOH crawl. Writes progress after each leaf. Ctrl-C is safe.
Use --details for descriptions and published overall dimensions on already-indexed leaves.
"""
import subprocess,sys
import argparse, concurrent.futures as futures, datetime, json, os, re, sqlite3, threading, time
from fractions import Fraction
from pathlib import Path
from urllib.parse import urljoin,parse_qs,urlparse
import requests
from bs4 import BeautifulSoup
from tioh_directory import HERE, OUT

DB=HERE/"crawl.sqlite"
LOCK=threading.Lock()
next_request=0
def reader(url,mode):
    global next_request
    if mode=="direct":
        r=requests.get(url,timeout=20)
    else:
        # Anonymous Reader publishes a per-minute allowance. Honor server retry hints across workers.
        with LOCK:
            delay=max(0,next_request-time.monotonic())
            next_request=max(next_request,time.monotonic())+3.15
        if delay:time.sleep(delay)
        r=requests.get("https://r.jina.ai/"+url,headers={"X-Engine":"curl","X-Return-Format":"html","X-Timeout":"25"},timeout=35)
    if r.status_code==429:
        with LOCK:
            next_request=max(next_request,time.monotonic()+int(r.headers.get("Retry-After","65")))
    r.raise_for_status()
    if '<html' not in r.text[:2500].lower():raise ValueError("No HTML document")
    p=BeautifulSoup(r.content,"lxml")
    if not p.select_one("span.category-title, span.item-title, a[href*=HeraldryId], a[title^='Tree Node for']"):raise ValueError("No category or heraldic item title")
    return p

def kind_of(title):
    s=title.casefold()
    if "shoulder sleeve insignia" in s:return "SSI"
    if "regimental distinctive insignia" in s or "regimental insignia" in s:return "RDI"
    if "distinctive unit insigni" in s:return "DUI"
    return None

def index_leaf(unit,mode):
    url=unit["sourceUrl"]
    p=reader(url,mode)
    records={};other=set()
    links=p.select('a[href*="HeraldryId"],a[href*="heraldryid"]')
    for a in links:
        href=urljoin(url,a["href"]).replace(" ","%20")
        q={k.lower():v[0] for k,v in parse_qs(urlparse(href).query).items()}
        if "heraldryid" not in q or int(q.get("categoryid",0))!=unit["categoryId"]:continue
        im=a.find("img");label=(im.get("alt","") if im else a.get_text(" ",strip=True)).strip()
        if not label:continue
        kind=kind_of(label)
        if not kind:other.add(label);continue
        key="tioh-"+q["heraldryid"]
        rec=records.setdefault(key,dict(id=key,kind=kind,name=unit["name"],categoryId=unit["categoryId"],source="The Institute of Heraldry",sourceUrl=href,status="official-catalog",itemTitle=label,imageUrl=None))
        if im and im.get("src"):rec["imageUrl"]=urljoin(url,im["src"])
    nodes=p.select("span.item-title")
    if not links and not nodes:raise ValueError("Neither a recognized item grid nor item sections were published")
    if nodes:
        for ordinal,node in enumerate(nodes):
            label=node.get_text(" ",strip=True);kind=kind_of(label)
            if not kind:other.add(label);continue
            pref=node["id"].removesuffix("lblHeraldry")
            links_for_item=p.select(f'a[id^="{pref}"][href]')
            images=[im for im in p.select("img[src]") if im.find_parent("a") in links_for_item and "Handler.ashx" in im.get("src","")]
            if not images:
                # The thumbnail lives in a table following this heading; the table has one row per item.
                table=node.find_next("table");images=table.select("img[src*=Handler]") if table else []
            image_urls=[urljoin(url,im["src"]) for im in images]
            image_ids=[int(v) for u in image_urls for v in parse_qs(urlparse(u).query).get("id",[]) if v.isdigit()]
            key="tioh-art-"+str(image_ids[0]) if image_ids else f"tioh-leaf-{unit['categoryId']}-section-{ordinal}"
            rec=dict(id=key,kind=kind,name=unit["name"],categoryId=unit["categoryId"],source="The Institute of Heraldry",sourceUrl=url.replace("PageFlow.aspx","HeraldryMulti.aspx")+"#"+node["id"],status="official-catalog",itemTitle=label,imageUrl=image_urls[0] if image_urls else None,officialImageIds=image_ids)
            description=next((sp for sp in p.select("span[id*='lbTitle']") if sp["id"].startswith(pref) and re.search(r"Description|Blazon",sp.get_text(strip=True),re.I)),None)
            if description:
                body=p.find(id=description["id"].replace("lbTitle","lbContent"))
                if body:rec.update(parse_mm(body.get_text(" ",strip=True)))
            if len(image_urls)>1:rec["imageAlternates"]=image_urls[1:]
            breadcrumb=[r for r in records.values() if r["itemTitle"]==label and r["id"].removeprefix("tioh-").isdigit()]
            if len(breadcrumb)==1:
                rec.update(id=breadcrumb[0]["id"],sourceUrl=breadcrumb[0]["sourceUrl"]);key=rec["id"]
            zoom=next((a for a in links_for_item if "viewimage.aspx" in a.get("href","").lower()),None)
            if zoom:rec["artPageUrl"]=urljoin(url,zoom["href"])
            records[key]=rec
    return {"records":list(records.values()),"otherItemTypes":sorted(other)}

NUM=r"(?:\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?)"
def parse_mm(text):
    clean=text.replace("–"," ").replace("½"," 1/2").replace("¼"," 1/4").replace("¾"," 3/4")
    clean=re.sub(r"(\d)-(\d+/\d+)",r"\1 \2",clean)
    dims={}
    for m in re.finditer(rf"(?<![\d/])({NUM})\s*(?:inch(?:es)?|\x22)\s*(?:\([^()]*?cm[^()]*?\))?\s*(?:(?:in|overall)\s+)?(height|width|diameter|high|wide)\b",clean,re.I):
        value=sum(Fraction(x) for x in m[1].split())*Fraction(254,10)
        if not 5<=float(value)<=300:continue
        key=m[2].lower()
        if key=="diameter":dims.setdefault("diameterMm",float(value))
        else:dims.setdefault("heightMm" if key in ("height","high") else "widthMm",float(value))
        dims.setdefault("dimensionSourceText",[]).append(m[0])
    return dims
def detail_leaf(unit,records,mode):
    url=unit["sourceUrl"].replace("PageFlow.aspx","HeraldryMulti.aspx")
    p=reader(url,mode)
    for rec in records:
        matches=[t for t in p.select("span.item-title") if t.get_text(" ",strip=True).casefold()==rec["itemTitle"].casefold()]
        if len(matches)!=1:continue
        node=matches[0];pre=node["id"].removesuffix("lblHeraldry")
        desc=next((span for span in p.select("span[id*='lbTitle']") if span["id"].startswith(pre) and re.search(r"Description|Blazon",span.get_text(strip=True),re.I)),None)
        if desc:
            body=p.find(id=desc["id"].replace("lbTitle","lbContent"))
            if body:
                text=body.get_text(" ",strip=True)
                rec.update(parse_mm(text));rec["dimensionSourceUrl"]=url
        full=p.find("a",id=re.compile("^"+re.escape(pre)+".*Zoom|^"+re.escape(pre)+".*Large"))
        if full and "viewimage.aspx" in full.get("href","").lower():rec["artPageUrl"]=urljoin(url,full["href"])
    return {"records":records}
def main():
    ap=argparse.ArgumentParser();ap.add_argument("--transport",choices=["direct","reader"],default="reader");ap.add_argument("--details",action="store_true");ap.add_argument("--limit",type=int);ap.add_argument("--workers",type=int,default=4);ap.add_argument("--retry-errors",action="store_true")
    args=ap.parse_args(); con=sqlite3.connect(DB)
    con.execute("CREATE TABLE IF NOT EXISTS leaves (categoryId INTEGER PRIMARY KEY, result TEXT, detail TEXT, error TEXT, detail_error TEXT)")
    units=json.loads((OUT/"units.json").read_text(encoding="utf-8"))["units"]
    first={3668,3611,3663,4219}; units.sort(key=lambda u:(u["categoryId"] not in first,u["name"].casefold()))
    todo=[]
    for unit in units:
        id=unit["categoryId"];row=con.execute("SELECT result,detail,error,detail_error FROM leaves WHERE categoryId=?",(id,)).fetchone() or (None,)*4
        if args.details and row[0] and not row[1] and (not row[3] or args.retry_errors):
            records=json.loads(row[0])["records"]
            if any("officialImageIds" not in r for r in records):todo.append((unit,records))
        elif not args.details:
            missing_single=bool(row[0] and any(not r.get("imageUrl") and "ps=0" in r["sourceUrl"] and not r.get("officialImageIds") for r in json.loads(row[0])["records"]))
            if (not row[0] or missing_single) and (not row[2] or args.retry_errors):todo.append((unit,None))
    if args.limit:todo=todo[:args.limit]
    def execute(item):
        unit,records=item
        try:
            data=detail_leaf(unit,records,args.transport) if args.details else index_leaf(unit,args.transport)
            return unit["categoryId"],json.dumps(data,ensure_ascii=False),None
        except (OSError,ValueError,requests.RequestException) as err:return unit["categoryId"],None,str(err)[:400]
    result_key="detail" if args.details else "result";error_key="detail_error" if args.details else "error"
    with futures.ThreadPoolExecutor(args.workers) as pool:
        pending=iter(todo);active={pool.submit(execute,item) for _,item in zip(range(args.workers),pending)}
        n=0
        while active:
            done,active=futures.wait(active,return_when=futures.FIRST_COMPLETED)
            for f in done:
                id,res,err=f.result()
                con.execute("INSERT OR IGNORE INTO leaves(categoryId) VALUES (?)",(id,))
                con.execute(f"UPDATE leaves SET {result_key}=COALESCE(?,{result_key}),{error_key}=? WHERE categoryId=?",(res,err,id));con.commit()
                n+=1
                if n%25==0:
                    subprocess.run([sys.executable,str(HERE/"publish.py")],check=True,stdout=subprocess.DEVNULL)
                    print(n,"/",len(todo),"last",id,"ok" if res else err,flush=True)
                item=next(pending,None)
                if item:active.add(pool.submit(execute,item))
    from publish import publish
    publish()
    if not args.limit and args.retry_errors:
        subprocess.run([sys.executable,str(HERE/"reference_art.py")],check=True)
    print("Finished",n,"attempts",flush=True)
if __name__=="__main__":main()

