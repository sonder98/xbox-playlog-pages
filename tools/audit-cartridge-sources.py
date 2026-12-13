import sys,json,csv,io,re,unicodedata,urllib.request,urllib.parse,collections,concurrent.futures,datetime
from bs4 import BeautifulSoup
library=json.load(sys.stdin)
cat=json.load(open('public/cartridge-catalog.json'))
regions={'JPN','CHT','USA','EUR','KOR','ASI','AUS'}
oldre=re.compile(r'^(?:LA-H-[A-Z0-9]{5}-[A-Z]{3}|L[BNP]-[A-Z0-9]{5}-[A-Z]{3}-[0-9])$')
newre=re.compile(r'^(?:LA-H-[A-Z0-9]{5}-[A-Z0-9]{3}[0-9]?|L[BNP]-[A-Z0-9]{5}-[A-Z0-9]{3}-[0-9])$')
def valid(x,rx=newre):return bool(rx.fullmatch(x)) and 'XXXXX' not in x and 'XXX' not in x
def norm(s):
 s=unicodedata.normalize('NFKC',s or '').lower().replace('’',"'").replace('‘',"'")
 s=re.sub(r'[™®©]','',s);s=re.sub('[‐‑‒–—−]','-',s)
 return re.sub(r'\s+',' ',s).strip()
def base(s):return re.sub(r'\s*[-:]?\s*nintendo switch 2 edition$','',norm(s)).strip()
def alias(s):
 s=norm(s)
 s=re.sub(r'^(.*?), the(?=\s*[-:]|$)',r'the \1',s)
 return re.sub(r'[^a-z0-9\u3000-\u9fff\uac00-\ud7af]','',s)
names=collections.defaultdict(set); loose=collections.defaultdict(set)
games={g['id']:g for g in cat['games']}
for g in games.values():
 for n in g['names']:
  names[norm(n)].add(g['id']);loose[alias(n)].add(g['id'])
def match(ns,ids=(),gen=None,allow_loose=False):
 exact=set().union(*(names[norm(n)] for n in ns if n))
 byid={cat['ids'][i.lower()] for i in ids if i.lower() in cat['ids']}
 if len(exact)>1 or len(byid)>1 or exact and byid and exact!=byid:return None
 if exact or byid:return next(iter(exact|byid))
 if gen=='2':
  stripped=set().union(*(names[base(n)] for n in ns if n))
  if len(stripped)==1:return next(iter(stripped))
 if allow_loose:
  found=set().union(*(loose[alias(n)] for n in ns if n))
  if len(found)==1:return next(iter(found))
 return None
def fetch(url):
 req=urllib.request.Request(url,headers={'User-Agent':'GameTime cartridge catalogue read-only research/1.0'})
 with urllib.request.urlopen(req,timeout=45) as r:
  return r.read(35_000_001).decode('utf-8-sig',errors='replace')
def google(id,sheet):
 return 'https://docs.google.com/spreadsheets/d/'+id+'/gviz/tq?'+urllib.parse.urlencode({'sheet':sheet,'tqx':'out:csv','tq':'select *'})
sources={'NSC1':google('1FNyvbbU64Pb9lheg28gC_5fMalIYJ0aD763T7M1QqF0','Physical Release Master'),'NSC2':google('1LEIJUOanvkKq9kv1fSOnD40GdE1Jt5LzSYsg8yAPmb8','Switch 2 Release Details'),'NI1':'https://wiki.no-intro.org/index.php?title=Nintendo_-_Nintendo_Switch_undumped','NI2':'https://wiki.no-intro.org/index.php?title=Nintendo_-_Nintendo_Switch_2_undumped','SB':'https://switchbrew.org/wiki/Title_list/Games','SB2':'https://switch2brew.org/wiki/Title_list/Games','JP':'https://www.nintendo.co.jp/data/software/xml/switch.xml','EU':'https://search.nintendo-europe.com/en/select?q=*&fq=type%3AGAME%20AND%20system_type%3Anintendoswitch*&rows=3&wt=json'}
def get(item):
 k,u=item
 try:return k,fetch(u),None
 except Exception as e:return k,None,str(e)[:180]
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool: raw=dict((k,(d,e)) for k,d,e in pool.map(get,sources.items()))
baseline={(g['id'],gen,reg,code) for g in games.values() for gen,e in g['editions'].items() for reg,cs in e['regions'].items() for code in cs if valid(code,oldre)}
extended={(g['id'],gen,reg,code) for g in games.values() for gen,e in g['editions'].items() for reg,cs in e['regions'].items() for code in cs if valid(code)}
existing_slots=collections.defaultdict(set)
for g,gen,reg,c in extended:existing_slots[g,gen,reg].add(c)
existing_partial={(g['id'],gen,reg) for g in games.values() for gen,e in g['editions'].items() for reg,cs in e['regions'].items() if not cs or not all(valid(c) for c in cs)}
libids={g['catalogId'] for g in library if g['catalogId']}
actual={'games':sum(bool(g['options']) for g in library),'editions':sum(len({gen for gen,reg in g['options']}) for g in library),'regionOptions':sum(len(g['options']) for g in library)}
records={}; reports={}; aliases={}; partial_codes=collections.Counter()
def add(out,ns,gen,reg,code,ids=(),allow_loose=False):
 if reg not in regions or not valid(code):return
 g=match(ns,ids,gen,allow_loose)
 out.add((g or 'NEW:'+norm(ns[0]),gen,reg,code))
def parse_sheet(k,d):
 gen=k[-1]; rows=list(csv.reader(io.StringIO(d)));out=set();stats=collections.Counter()
 for row in rows:
  if len(row)<(6 if gen=='2' else 5):continue
  master,title,reg,date=row[:4];code=row[5 if gen=='2' else 4].strip().upper()
  if reg not in regions:continue
  stats['marketRows']+=1
  if gen=='2' and row[4] not in ('Game Card','Game-Key Card'):continue
  # dates in query CSV are localized; reject undated and future releases
  m=re.fullmatch(r'(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})',date.strip())
  if not m:
   m2=re.fullmatch(r'(\d{1,2})/(\d{1,2})/(\d{4})',date.strip())
   if m2: year,month,day=int(m2[3]),int(m2[1]),int(m2[2])
   else:stats['unparsedDates']+=1;continue
  else:year,month,day=map(int,m.groups())
  try:dt=datetime.date(year,month,day)
  except ValueError:stats['unparsedDates']+=1;continue
  if dt>datetime.date(2026,12,13):stats['future']+=1;continue
  stats['releasedRows']+=1
  if dt>datetime.date(2026,12,1):stats['releasedAfterNsvaultSnapshot']+=1
  if not valid(code):stats['missingOrInvalid']+=1;continue
  if dt>datetime.date(2026,12,1):stats['validAfterNsvaultSnapshot']+=1
  stats['validRows']+=1
  add(out,[master,title],gen,reg,code)
 return out,dict(stats)
def tables(d):
 for table in BeautifulSoup(d,'html.parser').find_all('table'):
  for tr in table.find_all('tr'):
   yield [c.get_text(' ',strip=True) for c in tr.find_all(['td','th'],recursive=False)]
def ni(k,d):
 out=set();stats=collections.Counter();gen=k[-1]
 for row in tables(d):
  if len(row)<3:continue
  market,serial,name=row[:3]
  codes=re.findall(r'\b(?:LA-H-[A-Z0-9]{5}-[A-Z0-9]{3}[0-9]?|L[BNP]-[A-Z0-9]{5}-[A-Z0-9]{3}-[0-9])\b',serial)
  if not codes:
   if re.fullmatch('[A-Z0-9]{5}',serial):stats['productOnly']+=1
   continue
  stats['fullCodeRows']+=1
  markets={ {'US':'USA','EU':'EUR','JP':'JPN','AS':'ASI','KR':'KOR','AU':'AUS'}.get(x.strip(),x.strip()) for x in market.split(',')}
  for c in codes:
   suffix=c.split('-')[-2 if gen=='2' else -1]
   reg=next(iter(markets)) if len(markets)==1 and markets<=regions else suffix if suffix in markets or market.lower()=='world' else None
   if reg:add(out,[name],gen,reg,c,allow_loose=True)
   else:stats['marketAmbiguous']+=1
 return out,dict(stats)
def sb(k,d):
 out=set();stats=collections.Counter();maps={}
 gen='2' if k=='SB2' else '1'
 for row in tables(d):
  if len(row)<7 or not re.fullmatch('[0-9a-fA-F]{16}',row[0]):continue
  id,name,market=row[:3];desc=row[6];stats['titleRows']+=1
  g=match([name],[id],gen)
  if g:maps[id.lower()]=g
  front=desc.split('Back:')[0]
  if re.search(r'(?:LA-H-|L[BNP]-)[A-Z0-9]{5}',front):stats['productCodeRows']+=1
  codes=re.findall(r'\b(?:LA-H-[A-Z0-9]{5}-[A-Z0-9]{3}[0-9]?|L[BNP]-[A-Z0-9]{5}-[A-Z0-9]{3}-[0-9])\b',front)
  for c in codes:
   reg=c.split('-')[-2 if gen=='2' else -1]
   # Only use an explicit single matching market, not placeholder or inferred suffix.
   if market.strip()==reg and g:add(out,[name],gen,reg,c,[id])
   else:stats['fullCodeMarketUncertain']+=1
 aliases[k]=maps
 stats['matchedTitleIds']=len(maps);stats['newTitleIdCandidates']=sum(i not in cat['ids'] for i in maps)
 return out,dict(stats)
for k,(d,e) in raw.items():
 if not d:reports[k]={'error':e};continue
 try:
  if k.startswith('NSC'):out,stats=parse_sheet(k,d)
  elif k.startswith('NI'):out,stats=ni(k,d)
  elif k.startswith('SB'):out,stats=sb(k,d)
  else:
   if k=='EU':
    obj=json.loads(d);docs=obj['response']['docs'];reports[k]={'found':obj['response']['numFound'],'fields':sorted(set().union(*(set(x) for x in docs))),'example':[{a:x[a] for a in x if re.search('code|product|physical|title|system_type',a,re.I)} for x in docs[:1]]}
   else:
    import xml.etree.ElementTree as ET
    root=ET.fromstring(d);reports[k]={'root':root.tag,'entries':len(root),'sampleFields':sorted(set(c.tag for v in list(root)[:10] for c in v))}
   continue
  records[k]=out
  new=out-extended
  reports[k]={**stats,'uniqueValidRecords':len(out),'knownGameRecords':sum(not x[0].startswith('NEW:') for x in out),'matchesExisting':len(out&extended),'newRecords':len(new),'newGameNames':len({x[0] for x in new if x[0].startswith('NEW:')}),'newKnownGameRecords':sum(x[0] in games for x in new),'newExistingSlotVariants':sum(bool(existing_slots[x[:3]]) for x in new),'newMissingSlots':sum(x[0] in games and not existing_slots[x[:3]] for x in new),'libraryRecords':sum(x[0] in libids for x in out),'libraryNewRecords':sum(x[0] in libids for x in new),'oldValidatorRejects':sum(not valid(x[3],oldre) for x in out)}
 except Exception as err:reports[k]={'error':str(err)[:180]}
 print('SOURCE',k,json.dumps(reports[k],ensure_ascii=False),flush=True)
allrows=set().union(*records.values()) if records else set()
for k in ['NSC1','NSC2','NI2']:
 candidates=records.get(k,set())-extended
 examples=[]
 for g,gen,reg,code in sorted(candidates):
  if g in games and (existing_slots[g,gen,reg] or (g,gen,reg) in existing_partial):
   examples.append({'title':games[g]['names'][0],'gen':gen,'region':reg,'sourceCode':code,'previous':sorted(existing_slots[g,gen,reg]),'incomplete':(g,gen,reg) in existing_partial})
 print('PUBLIC_EXAMPLES '+k+' '+json.dumps(examples[:5],ensure_ascii=False),flush=True)
new=allrows-extended
# Only exact NSCollectors matches without pre-existing competing codes or unresolved placeholder slots are eligible for a trial overlay.
nsc=set().union(*(records.get(k,set()) for k in ['NSC1','NSC2']))
eligible={x for x in nsc-extended if x[0] in games and not existing_slots[x[:3]] and x[:3] not in existing_partial}
slots=collections.defaultdict(set)
for x in eligible:slots[x[:3]].add(x[3])
eligible={x for x in eligible if len(slots[x[:3]])==1}
def coverage(rows):
 s={(g,gen,reg) for g,gen,reg,c in rows if g in libids and (g,gen,reg) not in existing_partial}
 return {'games':len({x[0] for x in s}),'editions':len({x[:2] for x in s}),'regionOptions':len(s)}
report={'libraryGames':len(library),'matchedLibraryGames':len(libids),'catalogGames':len(games),'baselineRecords':len(baseline),'extendedRecords':len(extended),'oldValidatorRejectsInBaseline':len(extended-baseline),'sourceReports':reports,'unionNewRecords':len(new),'unionNewKnownGameRecords':sum(x[0] in games for x in new),'unionUnmatchedNames':len({x[0] for x in new if x[0].startswith('NEW:')}),'unionLibraryNewRecords':sum(x[0] in libids for x in new),'safeNscOverlayRecords':len(eligible),'safeLibraryOverlayRecords':sum(x[0] in libids for x in eligible),'actualProductionCoverage':actual,'baselineCoverage':coverage(baseline),'extendedCoverage':coverage(extended),'overlayCoverage':coverage(extended|eligible),'libraryNewBySource':{k:sum(x[0] in libids for x in v-extended) for k,v in records.items()},'additionalNonNscLibraryCandidates':sum(x[0] in libids for x in new-nsc),'unionNewExistingSlotVariants':sum(bool(existing_slots[x[:3]]) for x in new),'unionNewIncompleteSlots':sum(x[:3] in existing_partial for x in new),'newKnownSlotCandidates':sum(x[0] in games and not existing_slots[x[:3]] and x[:3] not in existing_partial for x in new),'currentLibraryMissingSlotCandidates':sum(x[0] in libids and not existing_slots[x[:3]] for x in new)}
print('MULTISOURCE_AUDIT '+json.dumps(report,ensure_ascii=False),flush=True)
