"""Import award metadata only. Never open the archive artwork directory."""
from pathlib import Path
from urllib.parse import unquote, quote

import json, re, sqlite3, tempfile, subprocess, hashlib
import xml.etree.ElementTree as ET
import time
import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(tempfile.gettempdir()) / 'wf-awards-sources'
CACHE.mkdir(exist_ok=True)
OUT = ROOT / 'public/award-art'
OUT.mkdir(exist_ok=True)
AGENT = 'WFUniform/0.1 (personal uniform catalog; https://github.com/Matteo; research client) python-requests'
CFR = 'https://www.govinfo.gov/content/pkg/CFR-2008-title32-vol3/xml/CFR-2008-title32-vol3-part578.xml'
PAM = 'https://home.army.mil/jackson/application/files/6816/1186/3535/PAM_670-1.pdf'
STATE = 'List_of_decorations_awarded_by_the_United_States_National_Guard'

def fetch(url, params=None):
    key = hashlib.sha256((url+str(params)).encode()).hexdigest()
    path = CACHE / key
    if not path.exists():
        for attempt in range(4):
            response = requests.get(url, params=params, headers={'User-Agent':AGENT}, timeout=25)
            if response.status_code != 429: break
            time.sleep(max(12 * (attempt + 1), int(response.headers.get('Retry-After','5'))))
        response.raise_for_status()
        path.write_bytes(response.content)
    return path.read_bytes()

def norm(s):
    return re.sub('[^a-z0-9]', '', s.lower())

def page(title):
    return BeautifulSoup(fetch('https://en.wikipedia.org/wiki/' + title), 'html.parser')

def filename(img):
    url = unquote(img['src'].split('?')[0])
    return url.split('/')[-2 if '/thumb/' in url else -1].replace('_',' ')

def metadata(names):
    result={}
    for offset in range(0,len(names),35):
        batch=names[offset:offset+35]
        reply=json.loads(fetch('https://commons.wikimedia.org/w/api.php',dict(action='query',format='json',prop='imageinfo',iiprop='url|extmetadata',iiextmetadatafilter='LicenseShortName|AttributionRequired',redirects=1,titles='|'.join('File:'+n for n in batch))))
        mapping={p['title'][5:]:p for p in reply['query']['pages'].values()}
        redir={r['from'][5:]:r['to'][5:] for r in reply['query'].get('redirects',[])}
        for name in batch:
            entry=mapping.get(redir.get(name,name),{})
            info=entry.get('imageinfo',[{}])[0]
            license=info.get('extmetadata',{}).get('LicenseShortName',{}).get('value','')
            if license in ['Public domain','CC0']:result[name]=(info['url'],info['descriptionurl'],license)
    return result

def prepare(item, files, rights):
    uid=item['uid']; n=files.get(uid)
    if n not in rights:return
    url,source,license=rights[n]
    raw=CACHE/('original-'+str(uid)+Path(n).suffix)
    if not raw.exists():
        time.sleep(1.4)
        raw.write_bytes(fetch(url))
    dest=OUT/f'{uid}.png'
    subprocess.run(['magick','-background','none',str(raw)+'[0]','-trim','+repage','-thumbnail','384x160','-strip','PNG32:'+str(dest)],check=True,capture_output=True)
    item.update(image='./award-art/'+dest.name,artSource=source,artLicense=license)

def extend_artwork():
    catalog = ROOT/'public/award-index.json'
    records = json.loads(catalog.read_bytes())
    missing = {norm(r['name']):r for r in records if not r.get('image')}
    files = {}
    for img in page(STATE).select('.mw-parser-output li img[src]'):
        entry = img.find_parent('li')
        if entry.find('ul'): continue
        title = re.split(r'\s+[-–—]\s+|\s+\(',entry.get_text(' ',strip=True))[0].strip(' .')
        name = filename(img)
        item = missing.get(norm(title))
        if item and norm(title) in norm(name): files[item['uid']] = name
    files.update({
        25:'Air and Space Achievement Medal ribbon.svg',26:'Combat Readiness Medal ribbon.svg',
        27:'Air and Space Commendation Medal ribbon.svg',30:'U.S. Air Force Good Conduct Medal ribbon.svg',
        32:'Air Reserve Forces Meritorious Service Medal ribbon.svg',89:'U.S. Coast Guard Achievement Medal ribbon.svg',
        91:'U.S. Coast Guard Commendation Medal ribbon.svg',95:'U.S. Coast Guard Good Conduct Medal ribbon.svg',
        101:'U.S. Coast Guard Special Operations Service Ribbon.svg',139:'U.S. Navy Good Conduct Medal ribbon.svg',
        140:'Navy and Marine Corps Achievement Medal ribbon.svg',142:'Navy and Marine Corps Commendation Medal ribbon.svg',
        147:'Navy and Marine Corps Sea Service Deployment Ribbon.svg',7:'Valorous Unit Award ribbon.svg',
        5:'Meritorious Unit Commendation ribbon.svg',6:'Army Superior Unit Award ribbon.svg',
        81:'Ranger Tab - Dress Metal.png',85:'Basic Space Badge.jpg',174:'DrillInstructBadge.gif',
    })
    rights = metadata(sorted(set(files.values())))
    for r in records:
        if r.get('image') or r['uid'] not in files: continue
        try: prepare(r, files, rights)
        except (requests.RequestException, subprocess.CalledProcessError) as error: print(r['name'],error,flush=True)
    catalog.write_text(json.dumps(records,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    (ROOT/'rack-index.json').write_text(json.dumps([{k:r[k] for k in ('uid','name','order','legacy') if k in r} for r in records if 'order' in r and 'image' in r],indent=2),encoding='utf8')
    print('Catalog images:',sum(bool(r.get('image')) for r in records),flush=True)

if '--artwork' in __import__('sys').argv:
    extend_artwork()
    raise SystemExit

db = sqlite3.connect((ROOT.parent/'extracted/Payload/Uniformity.app/assets/assets/uniforms.db').as_uri()+'?mode=ro',uri=True)
db.row_factory = sqlite3.Row
rows = [dict(r) for r in db.execute('select id,name,series,type,meta from award where series in (1,2,3,4,5,6,9) order by id')]
sections = {int(s.findtext('SECTNO').split('.')[-1]):s for s in ET.fromstring(fetch(CFR)).findall('.//SECTION')}
# Explicit archive-to-regulation crosswalk. The UN Korean Service Medal has its own entry.
cross = dict(zip([122,39,40,160,120,105,161,88,154,126,31,38,37,153,128,33,34,169,162,117,22,112,107,108,115,36,109,148,41,45,46,44,48,42,35],range(9,44)))
cross.update({43:46,15:57,7:58,5:59,6:60,59:69,60:70,58:71,67:72,66:73,78:75,77:78,76:79,50:80,70:81,87:83,68:85,79:88,49:89,56:91,65:94,55:95,72:97,73:97,74:97,81:98,86:99,83:100,80:103,174:112,175:113,179:114,942:121,111:122,150:123,152:124,151:125,163:126,945:127,127:128,157:129,119:130,118:131,156:132})
for num in [44,45,47,48,49,50,51,52,53,54,76,77,86,87,92,93,105,106,107,108,109,110]:
    uid=2000+num
    cross[uid]=num
    rows.append(dict(id=uid,name=sections[num].findtext('SUBJECT').strip('.'),series=1 if num<55 else 3 if num<100 else 9,type=0,meta=None))

# DA Pam 670-1 (26 Jan 2021), para 22-5a,d. Only individual personal rack placements.
order = [122,39,136,28,92,102,40,137,29,93,160,104,120,105,161,135,24,96,88,154,103,126,31,21,114,38,142,27,91,113,37,140,25,89,153,41,139,30,95,45,134,159,32,99,2052,2051,2050,2049,2048,2047,43,2045,128,2044,33,34,169,162,117,22,112,110,107,108,115,36,109,148,47,35,42,48,44,46,101,26,147]
legacy=[38,37,41,128,48,44,88,154,126]
aliases={104:'DSSM',102:'DDSM',103:'DMSM',105:'DFC',161:'SM',114:'JSCM',113:'JSAM',34:'AFEM',107:'GWOTEM',108:'GWOTSM',110:'IRCM',115:'KDSM',36:'AFSM',44:'OSR',46:'ARCOTR',112:'ICM',22:'ACM',109:'HSM',117:'KCM',169:'VSM',153:'POWM',160:'SS',942:'UNSM',127:'MFO',947:'MCIB',948:'MCAB',949:'MCMB',76:'MFF',42:'NCOPDR NOPDR'}
badgeArt={49:'AirAssault.gif',50:'US Army Aviator Badge.png',56:'Aviation Badge Basic.png',57:'Expert Soldier Badge.svg',58:'Combat Action Badge.svg',59:'Combat Infantry Badge.svg',60:'Combat Medical Badge, 1st award.svg',66:'ExpertMedBadge.svg',67:'Expert Infantry Badge.svg',70:'ArmyFltSurg.gif',77:'PRigger.gif',78:'US Military Basic Military Parachutist Badge.png',79:'Pathfinder.gif',87:'SFDiver.PNG',947:'US Army Master Combat Infantryman Badge.png',948:'US Army Master Combat Action Badge.png',949:'US Army Master Combat Medical Badge.png',81:'Ranger Tab - Dress Metal.png',83:'US Army Sapper Tab-miniature metal.jpg',86:'SpecialForcesTabMetal.jpg',80:'US Army Presidents 100 Metal Tab.png',176:'US Army Master Gunner Identification Badge.png'}
artLookup={}
for title in ['Awards_and_decorations_of_the_United_States_Armed_Forces','Army_Service_Ribbon']:
    for img in page(title).select('.mw-parser-output img[src]'):
        n=filename(img)
        artLookup[norm(re.sub(r'\.(svg|png|gif|jpg)$','',n,flags=re.I))]=n
stateInfo={}
statePage=page(STATE)
for img in statePage.select('.mw-parser-output li img[src]'):
    li=img.find_parent('li')
    if li.find('ul'): continue
    text=li.get_text(' ',strip=True)
    parts=re.split(r'\s+[-–—]\s+|\s+\((?=[Nn]o longer)',text,maxsplit=1)
    stateInfo[norm(parts[0].strip(' .'))]=(parts[1].strip(' "') if len(parts)>1 else '',li)

explicit={40:'U.S. Army Distinguished Service Medal ribbon.svg',45:'U.S. Army Reserve Components Achievement Medal ribbon.svg',42:'Non-Commissioned Officer Professional Development Ribbon.svg',46:'Army Reserve Overseas Training Ribbon.svg',44:'Army Overseas Service Ribbon.svg',47:'U.S. Army Sea Duty Ribbon.svg',153:'Prisoner of War Medal.svg',161:"Soldier's Medal ribbon.svg",114:'Joint Service Commendation Medal ribbon.svg',113:'Joint Service Achievement Medal ribbon.svg',21:'Aerial Achievement Medal ribbon.svg',135:'Navy and Marine Corps Medal ribbon.svg',2045:'Medal for Humane Action ribbon.svg',110:'Inherent Resolve Campaign Medal ribbon.svg'}
kinds={1:'Ribbon',2:'Unit award',3:'Skill badge',4:'Marksmanship badge',5:'Tab',6:'Foreign badge',9:'Identification badge'}
records=[]
files={}
for row in rows:
    uid,name,series=row['id'],row['name'],row['series']
    item={'uid':uid,'name':name,'kind':kinds[series],'alias':aliases.get(uid,row['meta'] or ''),'archive':uid<2000}
    if row['type'] is None: item['scope']='State or territorial award'
    if uid in order:item['order']=order.index(uid)
    if uid in legacy:item['legacy']=legacy.index(uid)
    if uid in cross:
        sec=cross[uid]; block=sections[sec]; title=block.findtext('SUBJECT').rstrip('.')
        if series==1 and uid!=40: item['name']=title
        item['alias']+=' '+name
        for fraction in block.iter('FR'):
            fraction.text = ' ' + (fraction.text or '')
        paras=[' '.join(''.join(p.itertext()).split()) for p in block.findall('P')]
        item['reference']=f'32 CFR § 578.{sec} (2008 edition)'
        item['source']=f'https://www.govinfo.gov/content/pkg/CFR-2008-title32-vol3/pdf/CFR-2008-title32-vol3-sec578-{sec}.pdf'
        item['archivalText']=paras
    state=stateInfo.get(norm(name))
    if state and state[0]:
        item['stateNote']=re.sub(r'\[\s*\d+\s*\]','',state[0]).strip()
        item['stateSource']='https://en.wikipedia.org/wiki/'+STATE
    n=badgeArt.get(uid) or explicit.get(uid)
    if not n and series==1 and uid in order:
        for title in [item['name'],name]:
            for suffix in [' ribbon',' medal ribbon','']:
                n=artLookup.get(norm(title+suffix))
                if n:break
            if n:break
    if n:files[uid]=n
    records.append(item)

rights=metadata(sorted(set(files.values())))
for record in records:
    try: prepare(record, files, rights)
    except (requests.RequestException, subprocess.CalledProcessError) as error: print(record["uid"],error,flush=True)
(ROOT/'rack-index.json').write_text(json.dumps([{k:r[k] for k in ('uid','name','order','legacy') if k in r} for r in records if 'order' in r and 'image' in r],indent=2),encoding='utf8')
(ROOT/'public/award-index.json').write_text(json.dumps(records,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(len(records),'records;',sum('image'in r for r in records),'public images;',len(cross),'historical sections;',sum('stateNote'in r for r in records),'state notes')

