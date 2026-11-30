"""Index the complete published Military Insignia reading-room category by row and document ID."""
import argparse,datetime,json,re
from pathlib import Path
from urllib.parse import urljoin
from bs4 import BeautifulSoup
from tioh_directory import HERE,OUT,html,saved_page

URL="https://foia.army.mil/Home/publicRecords/87"
def extract(data):
    docs={}
    for anchor in BeautifulSoup(data,"lxml").select('a[href*="/DocContent/"]'):
        cols=[c.get_text(" ",strip=True) for c in anchor.find_parent("tr").select("td")]
        if len(cols)!=6:raise ValueError("Unexpected table columns")
        match=re.search(r"/DocContent/(\d+)",anchor["href"]);id=int(match[1]);title,subject,keywords,date,author,file=cols
        # Use the official title and subject. A generic "badge"/"patch" keyword is insufficient.
        fields=title+" "+subject
        patterns={"RDI":r"regimental distinctive insignia|\bRDI\b","DUI":r"distinctive unit insignia|\bDUIs?\b","SSI":r"shoulder sleeve insignia|\bSSI\b"}
        kinds=[kind for kind,p in patterns.items() if re.search(p,fields,re.I)]
        rec={"documentId":id,"title":title,"subject":subject,"publicationDate":date,"issuingOffice":author,"filename":file,"sourceUrl":"https://foia.army.mil/Home/DocContent/"+str(id),"typesNamed":kinds}
        if re.search(r"resci(?:ssion|nd)|cancel(?:lation|led)|withdrawn",fields,re.I):rec["status"]="rescission-document"
        elif re.search(r"JROTC|high school|cadet corps",fields,re.I):rec["status"]="cadet-program"
        else:rec["status"]="source-document"
        docs[id]=rec
    if not docs:raise ValueError("No public documents parsed")
    return list(docs.values())
if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument("--from-html",type=Path);args=ap.parse_args()
    docs=extract(saved_page(args.from_html) if args.from_html else html(URL))
    data={"sourceUrl":URL,"asOf":str(datetime.date.today()),"documents":docs}
    (OUT/"army-documents.json").write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    print(len(docs),"documents;",sum(bool(d["typesNamed"]) for d in docs),"explicitly type-labelled")

