"""Attach attributed secondary reference fields only on exact article matches."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote
import json, re, time, tempfile, hashlib
from bs4 import BeautifulSoup
import requests

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(tempfile.gettempdir())/'wf-awards-sources'
UA = {'User-Agent':'WFUniform/0.1 (personal uniform catalog; https://github.com/Matteo; research client) python-requests'}
def get(url,params=None):
    key=CACHE/hashlib.sha256((url+str(params)).encode()).hexdigest()
    if not key.exists():
        time.sleep(.7)
        res=requests.get(url,params=params,headers=UA,timeout=20)
        if res.status_code==429:
            time.sleep(max(30,int(res.headers.get('Retry-After','30'))))
            res=requests.get(url,params=params,headers=UA,timeout=20)
        res.raise_for_status()
        key.write_bytes(res.content)
    return key.read_bytes()

p=ROOT/'public/award-index.json'
rows=json.loads(p.read_text(encoding='utf8'))
def tidy(text):
    text=re.sub(r'\[\s*[\w ,–-]+\s*\]','',text)
    return re.sub(r'\s+',' ',text).strip(' .;')
candidates={}
for r in rows:
    name=r['name']
    if r['kind']=='Identification badge' and 'badge' not in name.lower():name+=' Identification Badge'
    if name in ['Republic of Vietnam (RVN) Civil Action 1C','Korean Service (UN)']:continue
    opts=[name]
    if not r.get('scope') and r['kind']=='Ribbon':
        opts += [name+' Medal', name+' Ribbon']
    for n in opts:candidates.setdefault(n,[]).append(r['uid'])
api='https://en.wikipedia.org/w/api.php'
titles=list(candidates)
matched={}
for start in range(0,len(titles),48):
    batch=titles[start:start+48]
    result=json.loads(get(api,dict(action='query',format='json',prop='info',redirects=1,titles='|'.join(batch))))['query']
    redirects={r['from']:r['to'] for r in result.get('redirects',[])+result.get('normalized',[])}
    pages={v['title']:v for v in result['pages'].values() if 'missing' not in v}
    for n in batch:
        title=n
        for _ in range(3):title=redirects.get(title,title)
        if title not in pages or any(part in title.lower() for part in ['list of','awards and decorations of','military awards of']):continue
        for uid in candidates[n]:matched.setdefault(uid,(title,pages[title]['lastrevid']))
def fill(row):
    if row['uid'] not in matched:return
    title,rev=matched[row['uid']]
    url='https://en.wikipedia.org/w/index.php?oldid='+str(rev)
    try:doc=BeautifulSoup(get(url),'html.parser')
    except requests.RequestException:return
    box=doc.select_one('table.infobox')
    if not box:return
    fields={tr.th.get_text(' ',strip=True).lower():tidy(tr.td.get_text(' ',strip=True)) for tr in box.select('tr') if tr.th and tr.td}
    details={}
    for col in ['awarded for','eligibility','established','first awarded','first award','first established']:
        if fields.get(col):
            value=re.split(r'\s*;\s*\d+ years? ago',fields[col])[0]
            details[col]=value
    if not details:return
    row['secondary']={'title':title,'url':url,'fields':details}
for r in rows:fill(r)
p.write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(len(matched),'matched page titles;',sum('secondary'in r for r in rows),'with attributed fields')

