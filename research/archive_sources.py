"""Supplement current TIOH discovery with dated snapshots of published Army item pages."""
from concurrent.futures import ThreadPoolExecutor
import gzip,json,re,sqlite3,time,tempfile
from pathlib import Path
from urllib.parse import urlparse,parse_qs,urljoin
import requests
from bs4 import BeautifulSoup
ROOT=Path(__file__).resolve().parents[1]
units={u['categoryId'] for u in json.loads((ROOT/'public/heraldry/units.json').read_text(encoding='utf8'))['units']}
kinds={'regimental distinctive insignia':'RDI','regimental insignia':'RDI','distinctive unit insignia':'DUI','shoulder sleeve insignia':'SSI'}
db=sqlite3.connect(Path(tempfile.gettempdir())/'wf-archives.sqlite')
db.execute('CREATE TABLE IF NOT EXISTS hits (id INTEGER PRIMARY KEY, rec TEXT)')
rows={}
def discover(index):
 cache=Path(tempfile.gettempdir())/('wf-cdx-'+index+'.jsonl')
 if not cache.exists():
  response=requests.get('https://index.commoncrawl.org/CC-MAIN-'+index+'-index',params={'url':'tioh.army.mil/catalog/heraldry.aspx*','output':'json','filter':'status:200','collapse':'urlkey'},timeout=30)
  if response.status_code==404:return
  response.raise_for_status();cache.write_bytes(response.content)
 for line in cache.read_text().splitlines():
  entry=json.loads(line);q={k.lower():v[0] for k,v in parse_qs(urlparse(entry['url']).query).items()}
  if int(q.get('categoryid',0)) not in units or not q.get('heraldryid'):continue
  hid=int(q['heraldryid'])
  if hid not in rows or rows[hid]['timestamp']<entry['timestamp']:rows[hid]=entry
def extract(pair):
 hid,row=pair;o=int(row['offset']);url='https://data.commoncrawl.org/'+row['filename']
 try:
  response=requests.get(url,headers={'Range':f"bytes={o}-{o+int(row['length'])-1}"},timeout=25)
  if response.status_code!=206:return hid,None
  body=gzip.decompress(response.content).split(b'\r\n\r\n',2)[-1];p=BeautifulSoup(body,'lxml');title=p.select_one('.item-title');unit=p.select_one('.category-title')
  if not title or not unit:return hid,None
  label=title.get_text(' ',strip=True);kind=next((v for k,v in kinds.items() if k in label.lower()),None)
  if not kind:return hid,{}
  im=p.select_one('img[src*="ThumbnailHandler"]');return hid,dict(id='archive-tioh-'+str(hid),heraldryId=hid,name=unit.get_text(' ',strip=True),kind=kind,itemTitle=label,sourceUrl=row['url'],imageUrl=urljoin(row['url'],im['src']) if im else None,status='archived-reference',source='The Institute of Heraldry via Common Crawl',snapshotDate=row['timestamp'][:8],warc=url,offset=o,length=int(row['length']))
 except (requests.RequestException,ValueError,OSError):return hid,None
for index in ['2024-51','2025-38','2023-50','2020-50','2022-40','2021-39']:
 try:discover(index);print(index,len(rows),'distinct source IDs',flush=True)
 except requests.RequestException as exc:
  print(index,type(exc).__name__,flush=True)
  if getattr(exc.response,'status_code',0)==429:break
 time.sleep(1)
todo=[(i,r) for i,r in rows.items() if not db.execute('select 1 from hits where id=?',(i,)).fetchone()]
with ThreadPoolExecutor(5) as pool:
 for i,rec in pool.map(extract,todo):
  if rec is not None:db.execute('insert or replace into hits values (?,?)',(i,json.dumps(rec)));db.commit()
records=[json.loads(r) for r, in db.execute("select rec from hits where rec!='{}'")]
(ROOT/'research/archived-items.json').write_text(json.dumps(records,indent=2),encoding='utf8')
print('Archived typed items',len(records),flush=True)
