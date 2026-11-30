"""Conservative unit-name lookup. A unique spelling match is still a discovery lead."""
import re
from collections import defaultdict
from urllib.parse import urlparse,parse_qs

ABBR={"bn":"battalion","bde":"brigade","regt":"regiment","div":"division","cmd":"command","gp":"group","det":"detachment","sqdn":"squadron","eng":"engineer","engr":"engineer","inf":"infantry","arty":"artillery","cav":"cavalry"}
def unit_key(title):
    name=re.sub(r"(?<=\d)(?:st|nd|rd|th|d)\b","",title,flags=re.I).casefold()
    name=re.sub(r"\bu\.?\s*s\.?\b","united states",name)
    return " ".join(ABBR.get(t,t) for t in re.findall(r"[a-z]+|\d+",name))
def source_label(rec):
    name=rec["name"]
    if rec["source"]=="USAMM product catalog":
        # A parenthesized qualifier after "Unit Crest" can distinguish a U.S. Army element or a left/right design.
        name=re.sub(r"\bUnit Crest(?:\s*\((?![^)]*\b(?:element|battalion|right|left|command)\b)[^)]*\))?$","",name,flags=re.I)
        name=re.sub(r"\b(?:Class A|full[- ]colou?r)(?: shoulder sleeve insignia| patch)?$","",name,flags=re.I)
    elif rec["source"]=="Wikimedia Commons":
        name=re.sub(r"\b(?:distinctive unit insignia|shoulder sleeve insignia|DUI|SSI)\b","",name,flags=re.I)
    return name.strip(" -")
def reported_tioh(source):
    url=urlparse(source or "")
    if url.hostname not in {"tioh.army.mil","www.tioh.hqda.pentagon.mil","tioh.hqda.pentagon.mil"} or not url.path.lower().endswith(("/heraldry.aspx","/heraldrymulti.aspx","/heraldrylist.aspx")):
        return None,None
    q={k.lower():v[0] for k,v in parse_qs(url.query).items()};unit=q.get("categoryid","");item=q.get("heraldryid","")
    return (int(unit) if unit.isdigit() else None,"tioh-"+item if item.isdigit() else None)

def match(rows,units):
    candidates=defaultdict(list)
    for unit in units:candidates[unit_key(unit["name"])].append(unit["categoryId"])
    directory_ids={u["categoryId"] for u in units}
    cross=defaultdict(lambda:{"catalogItemIds":[],"nameMatchReferenceIds":[],"citedSourceReferenceIds":[]})
    for rec in rows:
        if rec.get("categoryId") in directory_ids:
            cross[rec["categoryId"]]["catalogItemIds"].append(rec["id"])
            continue
        if rec.get("status")!="reference-only":continue
        category_id,official_id=reported_tioh(rec.get("reportedArmySource"))
        if category_id in directory_ids:
            cross[category_id]["citedSourceReferenceIds"].append(rec["id"])
            rec["reportedCategoryId"]=category_id
            if official_id:rec["reportedHeraldryId"]=official_id
        hits=candidates.get(unit_key(source_label(rec)),[])
        if len(hits)==1:cross[hits[0]]["nameMatchReferenceIds"].append(rec["id"])
    return dict(cross)

