"""Publish one atomic, reproducible gallery index from source checkpoints."""
import datetime,json,sqlite3,re,os,time,tempfile
from crosswalk import match,reported_tioh
from quality import review_reason
from collections import Counter
from pathlib import Path
from urllib.parse import parse_qs,urlparse
from tioh_directory import HERE, OUT

def read(path,default):
    if not path.exists():return default
    return json.loads(path.read_text(encoding="utf-8-sig"))
def save(path,data,pretty=False):
    with tempfile.NamedTemporaryFile("w",encoding="utf8",dir=path.parent,prefix=path.name+".",suffix=".tmp",delete=False) as f:
        json.dump(data,f,ensure_ascii=False,indent=2 if pretty else None,separators=None if pretty else (",",":"))
        temp=Path(f.name)
    for attempt in range(5):
        try:
            temp.replace(path)
            return
        except PermissionError:
            if attempt==4:raise
            time.sleep(.25*(attempt+1))

def publish():
    reviewed=read(HERE/"reviewed.json",[])
    suppliers=read(HERE/"supplier.json",[])
    commons=read(HERE/"commons.json",[])
    archive=read(HERE/"archive.json",[])
    units=read(OUT/"units.json",{}).get("units",[])
    branch_items=read(HERE/"branch-items.json",[])
    checked=[];errors={};miss_details={};official={r["id"]:r for r in branch_items}
    leaf_status={str(u["categoryId"]):{"state":"pending"} for u in units}
    db=HERE/"crawl.sqlite"
    if db.exists():
        with sqlite3.connect(db) as c:
            for id,res,detail,error,detail_error in c.execute("SELECT categoryId,result,detail,error,detail_error FROM leaves"):
                if res:
                    checked.append(id)
                    source=json.loads(res)
                    records=json.loads(detail)["records"] if detail else source["records"]
                    leaf_status[str(id)]={"state":"indexed","sourceItemIds":[r["id"] for r in records],"otherItemTypes":source.get("otherItemTypes",[])}
                    if error:leaf_status[str(id)]["refreshError"]=error
                    for rec in records:official[rec["id"]]=rec
                elif error:
                    errors[str(id)]=error
                    leaf_status[str(id)]={"state":"source-error","reason":error}
                if detail_error:miss_details[str(id)]=detail_error
    # Archive records may expose the HeraldryId omitted from the live multi-item view.
    # Associate matching category/title only when it identifies a single official item.
    counts=Counter((r.get("categoryId"),r.get("itemTitle","").casefold()) for r in archive)
    by_section={(r.get("categoryId"),r.get("itemTitle","").casefold()):r for r in archive if r.get("categoryId")}
    seenarch=set()
    for prev,rec in list(official.items()):
        key=(rec["categoryId"],rec["itemTitle"].casefold())
        historical=by_section.get(key)
        if historical and counts[key]==1 and (prev.startswith("tioh-art-") or prev.startswith("tioh-leaf-")):
            if historical.get("id","").startswith("tioh-"):
                rec["itemSectionUrl"]=rec["sourceUrl"]
                rec.update(id=historical["id"],sourceUrl=historical["sourceUrl"]);official.pop(prev);official[rec["id"]]=rec;seenarch.add(rec["id"])
    for r in archive:
        if r["id"] not in seenarch:official.setdefault(r["id"],r)
    art_ledger=read(HERE/"prepared-reference-art.json",{})
    for id,asset in art_ledger.items():
        rec=official.get(id)
        if rec is None or asset.get("state")!="reference-photo":continue
        rec["referenceArtwork"]={"sourceRecordId":asset["sourceRecordId"],"sourceUrl":asset["sourceUrl"],"images":asset["images"],"association":"unique unit-name and type match; design revision unverified"}
    # Keep the offline cutout alongside its official record under a stable viewer ID.
    reviewed_art={r.get("artReferenceId") for r in reviewed}
    for r in reviewed:
        official_id=parse_qs(urlparse(r["sourceUrl"]).query).get("heraldryid")
        lookup=r.get("officialId") or ("tioh-"+official_id[0] if official_id else None)
        existing=official.pop(lookup,None)
        if existing:r["officialId"]=lookup;r["categoryId"]=existing.get("categoryId");r["officialImageUrl"]=existing.get("imageUrl")
    quarantine=[]
    for rec in commons+suppliers:
        reason=review_reason(rec)
        if reason:quarantine.append({"id":rec["id"],"name":rec["name"],"reason":reason,"sourceUrl":rec["sourceUrl"]})
    held={q["id"] for q in quarantine}
    save(HERE/"quarantine.json",quarantine)
    rows=reviewed+sorted(official.values(),key=lambda r:r["name"].casefold())+sorted([r for r in suppliers if r["id"] not in reviewed_art and r["id"] not in held]+[r for r in commons if r["id"] not in held],key=lambda r:(r["name"].casefold(),r["id"]))
    if len(rows)!=len({r["id"] for r in rows}):raise ValueError("Duplicate catalog IDs")
    cross=match(rows,units)
    save(OUT/"unit-references.json",cross)
    save(OUT/"leaf-status.json",leaf_status)
    links={}
    for item in rows:
        hid=item.get("reportedHeraldryId")
        if hid:links.setdefault(hid,[]).append(item["id"])
    save(OUT/"attributed-art.json",links)
    counts=Counter(r["kind"] for r in rows);date=str(datetime.date.today())
    save(OUT/"catalog.json",dict(asOf=date,records=rows))
    foia=read(OUT/"army-documents.json",{}).get("documents",[])
    cov={"asOf":date,"tiohDirectoryLeaves":len(units),"liveLeavesParsed":len(checked),"liveLeavesPending":len(units)-len(checked)-len(errors),"liveLeafErrors":errors,"detailErrors":miss_details,"officialItemRecords":len(official),"archiveSourceCount":len(archive),"branchItemsIdentified":len(branch_items),"supplierReferencesBeforeCrosslinks":len(suppliers),"commonsArtworkRefs":len(commons),"directoryLeavesWithExactNameOrItemLinks":len(cross),"reportedNumericTiohItemsWithAlternateArt":len(links),"referenceArtCitingNumericTiohId":sum(map(len,links.values())),"quarantinedReferences":len(held),"quarantineReasons":dict(Counter(q["reason"] for q in quarantine)),"galleryByType":counts,"totalGalleryReferences":len(rows),"localCutouts":len(reviewed),"preparedReferenceDesigns":sum(a.get("state")=="reference-photo" for a in art_ledger.values()),"sourceArtNeedingReview":sum(a.get("state")=="needs-art-review" for a in art_ledger.values()),"armyReadingRoomDocuments":len(foia),"typedReadingRoomDocuments":sum(bool(d["typesNamed"]) for d in foia)}
    save(HERE/"coverage.json",cov,True)
    return cov
if __name__=="__main__":
    s=publish()
    print({k:v for k,v in s.items() if not isinstance(v,dict)})

