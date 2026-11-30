"""Inventory public Army heraldry artwork. Run with Python, requests, bs4. Cache persists across retries."""
from __future__ import annotations
import argparse, hashlib, json, os, re, sqlite3, tempfile, time
from collections import Counter, defaultdict, deque
from pathlib import Path
from urllib.parse import quote
import requests
from bs4 import BeautifulSoup

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "public" / "heraldry"
ROOTS = {
    "DUI": "Category:Distinctive Unit Insignia (DUI) of the United States Army",
    "SSI": "Category:Shoulder Sleeve Insignia of the United States Army (SSI)",
}
API = "https://commons.wikimedia.org/w/api.php"
UA = "WFUniformHeraldryIndex/1.0 (personal Army heraldry research; Wikimedia Commons catalog)"
cache = sqlite3.connect(Path(tempfile.gettempdir()) / "wf-heraldry-commons-v3.sqlite")
cache.execute("CREATE TABLE IF NOT EXISTS response (key TEXT PRIMARY KEY, json TEXT NOT NULL)")
session = requests.Session()
session.headers["User-Agent"] = UA

def api(**params):
    params.update(action="query", format="json", formatversion="2", maxlag=5)
    key = json.dumps(params, sort_keys=True)
    row = cache.execute("SELECT json FROM response WHERE key=?", (key,)).fetchone()
    if row:
        return json.loads(row[0])
    for attempt in range(6):
        try:
            r = session.get(API, params=params, timeout=35)
            if r.status_code == 429:
                delay=int(r.headers.get("Retry-After","60")) + 2
                print("API rate limit. Waiting",delay,"seconds",flush=True)
                time.sleep(delay)
                continue
            r.raise_for_status()
            data = r.json()
            if "error" in data:
                raise ValueError(data["error"])
            cache.execute("INSERT OR REPLACE INTO response VALUES (?,?)", (key, json.dumps(data)))
            cache.commit()
            time.sleep(1.0)
            return data
        except (ValueError, requests.RequestException) as exc:
            print("Retry", attempt+1, str(exc)[:100], flush=True)
            if attempt == 5: raise
            time.sleep(min(30, 2 ** attempt))
    raise RuntimeError("API request still rate limited after six retries")
            
def walk():
    files = {}
    visited = set()
    excluded = {}
    queue = deque((kind, title) for kind,title in ROOTS.items())
    while queue:
        kind, title = queue.popleft()
        if (kind,title) in visited:
            continue
        visited.add((kind,title))
        continuation = {}
        while True:
            data = api(list="categorymembers", cmtitle=title, cmlimit=500, cmnamespace="6|14", **continuation)
            for member in data["query"]["categorymembers"]:
                name = member["title"]
                if member["ns"] == 14:
                    if re.search(r"subdued|ROTC|identification badges|\btabs\b|\bCOA\b|coat[s]? of arms", name, re.I):
                        excluded[name] = "separate item or uniform variant"
                    elif re.search(r"insignia|patch|\bDUI\b|\bSSI\b",name,re.I):
                        queue.append((kind,name))
                    else:
                        excluded[name] = "category outside bounded insignia hierarchy"
                elif re.search(r"\.(svg|png|gif|jpe?g|tiff?|webp)$",name,re.I):
                    entry = files.setdefault(member["pageid"], dict(title=name,categories=set(),kinds=set()))
                    entry["categories"].add(title)
                    entry["kinds"].add(kind)
            continuation=data.get("continue")
            if not continuation: break
        if len(visited)%30==0: print("Categories",len(visited),"files",len(files),flush=True)
    return files,visited,excluded
    
def cleaned(html):
    return " ".join(BeautifulSoup(html or "", "html.parser").get_text(" ",strip=True).split())

def name_for(title):
    name = re.sub(r"^File:|\.[^.]+$", "",title)
    name = re.sub(r"(?<=[a-z])(?=[A-Z])|(?<=\d)(?=[A-Z])", " ",name)
    return name.replace("_"," ").strip()

def index():
    files,visited,excluded=walk()
    print("Metadata for",len(files),"files in",len(visited),"categories",flush=True)
    records = []
    without = []
    ids = sorted(files)
    for offset in range(0,len(ids),50):
        batch=ids[offset:offset+50]
        data=api(pageids="|".join(map(str,batch)),prop="imageinfo",iiprop="url|size|mime|sha1|extmetadata",iiextmetadatafilter="LicenseShortName|LicenseUrl|Artist|Credit|ImageDescription",iilimit=1)
        for page in data["query"]["pages"]:
            pid=page["pageid"]; file=files[pid]
            if not page.get("imageinfo"):
                without.append(pid)
                continue
            src=page["imageinfo"][0]; meta=src.get("extmetadata",{})
            get=lambda key:meta.get(key,{}).get("value","")
            title=page["title"];name=name_for(title)
            description=get("ImageDescription")
            source_text=get("Credit")
            links=re.findall(r'https?://[^\s"<>]+',source_text+" "+description)
            official=next((u.replace("&amp;","&") for u in links if re.search(r"^https?://(?:[^/]+\.)?(?:army\.mil|tioh\.hqda\.pentagon\.mil)/",u,re.I)),None)
            kinds=file["kinds"]
            if re.search(r"\bRDI\b|\bRegimental Distinctive Insignia\b",title+" "+cleaned(description)[:250],re.I):
                kind="RDI"
            else:
                kind="SSI" if "SSI" in kinds and "DUI" not in kinds else "DUI"
            rec=dict(id=f"commons-{pid}",kind=kind,name=name,sourceUrl=src["descriptionurl"],imageUrl=src["url"],status="reference-only",source="Wikimedia Commons",widthPx=src["width"],heightPx=src["height"],mime=src["mime"],sha1=src["sha1"],license=cleaned(get("LicenseShortName")),licenseUrl=get("LicenseUrl"),artist=cleaned(get("Artist"))[:480],categories=sorted(file["categories"]))
            if official:rec["reportedArmySource"]=official
            if "regiment" in " ".join(file["categories"]).lower() and kind=="DUI":rec["regimentalCategory"]=True
            if len(kinds)>1:rec["categoryConflict"]=True
            records.append(rec)
        if offset%500==0: print("Metadata",len(records),flush=True)
    records.sort(key=lambda r:(r["kind"],r["name"].casefold(),r["id"]))
    from publish import save,publish
    save(HERE/"commons.json",records)
    audit={"asOf":time.strftime("%Y-%m-%d"),"roots":ROOTS,"sourceCategories":sorted({v[1] for v in visited}),"excludedSubcategories":excluded,"filesDiscovered":len(files),"filesWithoutMetadata":without,"artReferenceCounts":dict(Counter(r["kind"] for r in records)),"uniqueArtworkHashes":len({r["sha1"] for r in records})}
    save(HERE/"commons-coverage.json",audit,True)
    publish()
    print(audit["artReferenceCounts"],flush=True)

if __name__=="__main__": index()


