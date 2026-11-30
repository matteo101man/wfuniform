"""Add reviewed corrections and current/dated source distinctions after the imports."""
from pathlib import Path
import json,re,requests,sqlite3
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
ROOT=Path(__file__).resolve().parents[1]
p=ROOT/'public/award-index.json'
rows=json.loads(p.read_bytes())
byid={r['uid']:r for r in rows}

archive=sqlite3.connect((ROOT.parent/'extracted/Payload/Uniformity.app/assets/assets/uniforms.db').as_uri()+'?mode=ro',uri=True)
archive.row_factory=sqlite3.Row
for record in archive.execute('select id, name, meta, service, series, component, precedence from award'):
    target=byid.get(record['id'])
    if target is not None:
        target['archiveRecord']={k:record[k] for k in record.keys() if record[k] is not None}
archive.close()
url='https://www.govinfo.gov/content/pkg/CFR-2008-title32-vol3/xml/CFR-2008-title32-vol3-part578.xml'
response=requests.get(url,timeout=25);response.raise_for_status()
sections={s.findtext('SECTNO').split('.')[-1]:s for s in ET.fromstring(response.content).findall('.//SECTION')}
for section in sections.values():
    for fraction in section.iter('FR'):
        fraction.text=' '+(fraction.text or '')
for r in rows:
    if r.get('archivalText'):
        sec=r['reference'].split('578.')[1].split(' ')[0]
        r['archivalText']=[' '.join(''.join(para.itertext()).split()) for para in sections[sec].findall('P')]
        r['source']=f'https://www.govinfo.gov/content/pkg/CFR-2008-title32-vol3/pdf/CFR-2008-title32-vol3-sec578-{sec}.pdf'
        # Link the exact section. Pull a dated historical sentence only if it records an event.
        for para in r['archivalText']:
            text=re.sub(r'^\([a-z0-9]+\)\s*(Criteria\.\s*)?','',para)
            m=re.search(r'(?:^|(?<=\. ))([^.;]{3,170}?\b(?:was|were) (?:established|authorized|created|approved|instituted|first awarded)[^.;]{0,140}?\b(?:18|19|20)\d{2})\b',text,re.I)
            if m:
                r['history']=m.group(1).strip()+'.'
                break

# Abbreviations here are distinct from computed search initials.
aliases={122:'MOH',39:'DSC',40:'DSM',136:'NC',104:'DSSM',120:'LOM',105:'DFC',161:'SM',103:'DMSM',126:'MSM',31:'AM',21:'AAM',114:'JSCM',38:'ARCOM',113:'JSAM',37:'AAM',41:'AGCM',45:'ARCAM',128:'NDSM',34:'AFEM',162:'SWASM',22:'ACM',112:'ICM',110:'IRCM',107:'GWOTEM',108:'GWOTSM',115:'KDSM',36:'AFSM',109:'HSM',148:'MOVSM',47:'ASDR',35:'AFRM',42:'NCOPDR',48:'ASR',44:'OSR',46:'ARCOTR',169:'VSM',57:'ESB',68:'EOD',59:'CIB',58:'CAB',60:'CMB',947:'MCIB',948:'MCAB',949:'MCMB'}
for uid,alias in aliases.items():byid[uid]['abbreviation']=alias
byid[57].update(eligibility='Eligible Soldiers outside the Infantry, Special Forces and Medical career management fields must pass the prescribed Expert Soldier Badge tests.',history='The Army approved the badge on June 13, 2019.',source='https://www.army.mil/e2/downloads/rv7/uniform/esb_approval_memo.pdf')

ny={
630:('mov','A New York State Organized Militia member must demonstrate exceptional personal bravery or self-sacrifice. DMNA requires evidence of the act.',''),
631:('csm','Recognizes exceptional service in a position of great responsibility. The state includes qualifying civilian support to its organized militia.',''),
632:('mms','Recognizes heroism or exceptional achievement or service with the organized militia under the state criteria.','The state dates the qualifying service period from April 1979.'),
633:('mcm','Requires achievement or service that distinguishes the individual from peers, at a level below the state meritorious service medal.',''),
634:('lfs','Requires a qualifying period of satisfactory active service in the state forces. Attendance, disciplinary deductions and the award schedule in effect at the time matter.',''),
635:('dsm','Requires federal active duty by a state militia member in support of Desert Shield or Desert Storm. The state requests orders or equivalent documentation.','The award period began in August 1990.'),
636:('dol','Recognizes homeland defense duty ordered by the governor. The adjutant general may also recognize qualifying civilian support.','The campaign period began on September 11, 2001.'),
637:('csc','The state considers New York citizenship, honorable federal active service and a qualifying personal decoration. See the state list of accepted distinctions.',''),
638:('mfm','Requires a qualifying federal award during eligible service and the citizenship or organized militia connection specified by DMNA.',''),
642:('rec','A state organized militia member must refer a new member. Full-time recruiting personnel with an assigned recruiting mission are excluded.',''),
643:('aid','Recognizes duty under a governor’s state active duty order to aid civil authority in a qualifying operation.','DMNA traces the award to state General Orders No. 20 of August 10, 1922.'),
644:('cdr','Requires 30 cumulative days of satisfactory ordered counterdrug mission support. Institute attendance as a student or instructor does not count.','Established in March 1994 with credit retroactive to January 1989.'),
645:('exs','Requires at least three consecutive field days as a New York Army or Air National Guard member in a qualifying Joint Chiefs of Staff exercise.','DMNA specifies service after January 1, 1979.'),
646:('hum','Recognizes sustained meritorious service on a governor’s state active duty order for a qualifying humanitarian operation.','Established April 19, 1979.'),
647:('top','Requires the component First Sergeant Course and at least 24 continuous months of successful service as first sergeant.','Established July 1, 2004, with conditional retroactive credit to January 1994.'),
648:('top','Requires the component First Sergeant Course and at least 24 continuous months of successful service as first sergeant.','Established July 1, 2004, with conditional retroactive credit to January 1994.'),
649:('oly','Requires organized militia duty supporting the Winter Olympics between December 1, 1979 and June 3, 1980.','Recognizes New York military support for the 1980 Winter Olympics.'),
650:('fit','The historical standard required a score of at least 290 on a record APFT as a New York Army National Guard or New York Guard member.','DMNA dates that APFT standard to October 1, 1992.')}
for uid,(slug,criteria,history) in ny.items():
    byid[uid].update(source='https://dmna.ny.gov/awards/'+slug+'.html',eligibility=criteria)
    if history:byid[uid]['history']=history

# Texas Government Code is a public legislative text. Keep eligibility clauses and legislative history separately.
url='https://tcss.legis.texas.gov/resources/GV/htm/GV.437.htm'
resp=requests.get(url,timeout=25);resp.raise_for_status()
law=' '.join(BeautifulSoup(resp.content,'html.parser').stripped_strings)
def statute(n):
    return law.split('Sec. 437.'+str(n)+'.',1)[1].split('Sec. 437.'+str(n+1)+'.',1)[0]
for uid,sec in [(808,351),(809,352)]:
    record=byid[uid];section=statute(sec);record['eligibility']=section.split('(a)',1)[-1].split('(b)',1)[0].strip()
    record['source']=url+'#437.'+str(sec)
    record['history']='Texas codifies this decoration in Government Code § 437.'+str(sec)+'. The section includes its legislative history.'
section=statute(355)
subs={int(m[1]):m[2].strip(' ;') for m in re.finditer(r'\((\d+)\)\s+(.*?)(?=\(\d+\)|$)',section.split('(b)  A person')[0],re.S)}
for uid,sub in {810:1,811:2,812:3,813:4,819:5,820:6,817:7,823:8,814:10,832:11,818:12,815:15}.items():
    record=byid[uid];record['eligibility']=subs[sub][0].upper()+subs[sub][1:]+'.'
    if uid==815:record['eligibility']+=' Subsection (c) also requires the absence of a federal equivalent and payment of the state fee.'
    record['source']=url+'#437.355'
    record['history']='The Texas Legislature added § 437.355 in 2013 and has since amended it. This award appears in subsection (a)('+str(sub)+').'

state_sources = {
 'IN':('HQ-INNG 600-8-22, December 5, 2025','https://www.in.gov/dA/20d198345c/HQ-INNG-600-8-22.pdf?language_id=1'),
 'KS':('KSNG 600-8-22, April 17, 2024','https://www.kansastag.gov/DocumentCenter/View/3072/Kansas-National-Guard-Awards-Regulation-600-8-22-PDF')}
local={
386:('IN','2-2','IDSC','Requires heroism involving serious personal danger, exceptional action against an enemy or courage that directly saves a life.','Authorized by Indiana Code 10-16-12-1.'),
387:('IN','2-3','IDSM','See the state distinguished service standard and recommendation requirements in paragraph 2-3.',''),
388:('IN','2-4','ICOM','See paragraph 2-4 for the state commendation and approval standard.',''),
389:('IN','3-5','IODSR','Requires qualifying activation in support of Desert Shield or Desert Storm and the additional conditions in paragraph 3-5.','Authorized May 17, 1991.'),
391:('IN','3-4','IHDSR','Requires qualifying service on a homeland defense mission as specified in paragraph 3-4.','Authorized August 28, 2002.'),
392:('IN','3-6','IESR','Requires honorable state active duty during a qualifying state emergency.','Established by executive order in January 1979.'),
393:('IN','3-7','IOSR','Requires qualifying operational duty of at least 30 days on or after September 11, 2001.','Authorized August 28, 2002.'),
394:('IN','3-9','INOCONUS','Recognizes qualifying militia training outside the continental United States.','Authorized June 17, 1982.'),
395:('IN','3-2','ILSM','The initial award requires ten qualifying service years, which may be nonconsecutive. Subsequent awards require five more.',''),
396:('IN','2-7','INREC','Requires qualifying recruiting contributions under the state program. Paragraph 2-7 defines credited referrals and exceptions.',''),
397:('IN','2-8','INRET','Requires direct responsibility for retaining five Indiana National Guard members, subject to the regulation’s exceptions.','The authorizing executive order dates to April 1996.'),
398:('IN','3-11','IFHR','Recognizes qualifying performance of military funeral honors in Indiana under the participation rules in paragraph 3-11.','The regulation cites the February 2011 state authorization.'),
412:('KS','2-2','KSMOE','Recognizes exceptional contributions by eligible Guard personnel, former members and state employees. The adjutant general may consider others.','The cited award period begins after October 1, 1995.'),
413:('KS','2-3','KSDSM','Requires heroism or exceptional meritorious service outside normal duties.','The regulation specifies service after July 1, 1979.'),
415:('KS','2-4','KSPM','Recognizes exceptional support by eligible civic leaders, public officials or departmental employees in responsible positions.','The regulation specifies service after May 15, 2009.'),
417:('KS','2-6','KSCR','Requires meritorious action or service that benefits the unit and distinguishes the nominee from peers.','The qualifying period begins after March 1, 1997.'),
418:('KS','2-9','KSAR','Recognizes achievement or service above peers at a level below the state commendation ribbon.','The qualifying period begins after March 1, 1997.'),
421:('KS','2-12','KSEDSR','Requires qualifying duty in support of a governor-declared emergency and award approval.',''),
422:('KS','2-12','KSEDSR','Requires qualifying duty in support of a governor-declared emergency and award approval.',''),
423:('KS','2-13','KSHDSR','Requires at least 30 days of qualifying direct homeland security or homeland defense support.','The state program dates qualifying activity from September 11, 2001.'),
424:('KS','2-14','KSCDSR','Requires qualifying counterdrug duty and approval under paragraph 2-14.',''),
427:('KS','2-11','KSNGSM','Recognizes specified Kansas National Guard service milestones starting at five years.','General Order 18 announced the qualifications in May 1969.')}
for uid,(state,para,abbr,criteria,hist) in local.items():
    title,source=state_sources[state];byid[uid].update(eligibility=criteria,abbreviation=abbr,source=source,history=hist or f'Documented in {title}, paragraph {para}.')
# A family-wide infobox is not a source for a specific service or grade.
for uid in [5,9,25,27,30,37,38,41,45,89,91,95,99,114,132,134,139,146,947,948,949,2076,2077,2087]:
    byid[uid].pop('secondary',None)
for uid in [947,948,949]:
    byid[uid].update(eligibility='Requires award of the qualifying combat badge and an expert badge in the combination authorized by Army policy.',
        history='Authorized in December 2024. The Institute of Heraldry designed the master badge.',
        source='https://api.army.mil/e2/c/downloads/2025/07/24/d7c0bbb0/250725-mastercombatbadgeceremonyprogram.pdf')
for uid,level in [(72,'expert'),(73,'marksman'),(74,'sharpshooter')]:
    byid[uid].update(image='./qualifications/badge_marksmanship-'+level+'-badge.webp',
        artLicense='Public domain',artSource='https://commons.wikimedia.org/wiki/File:United_States_Army_Marksmanship_Qualification_Badges.png')
p.write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')),encoding='utf8')

