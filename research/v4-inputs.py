from pathlib import Path
import re,json,html,statistics,datetime
D=Path('tmp')
def clean(s):return ' '.join(html.unescape(re.sub('<[^>]+>',' ',s)).split())
def num(s):
 try:return float(s.replace(' ','').replace(',','.').replace('−','-').replace('₽',''))
 except ValueError:return None
def cells(s):return re.findall(r'<td\b[^>]*>(.*?)</td>',s,re.S|re.I)
def read(k,t):
 p=D/(k+'-'+t+'.html');return p.read_text(encoding='utf8') if p.exists() else ''
def financial(t,k):
 s=read(k,t); h=re.search(r'<tr class="header_row">(.*?)</tr>',s,re.S)
 if not h:return []
 cols=[clean(c) for c in cells(h[1])]
 rows={f:cells(r) for f,r in re.findall(r'<tr field="([^"]+)">(.*?)</tr>',s,re.S)}
 out=[]
 for i,period in enumerate(cols):
  if not re.fullmatch(r'20\d\d(?:Q[1-4])?',period) or period>'2026Q3' or period=='2026':continue
  def cell(key):return (rows.get(key,[])+['']*len(cols))[i]
  profit=num(clean(cell('net_income')))
  if profit is None:continue
  dt=clean(cell('date'))
  if dt and re.fullmatch(r'\d\d\.\d\d\.\d{4}',dt) and datetime.datetime.strptime(dt,'%d.%m.%Y').date()>datetime.date(2026,11,7):continue
  href=re.search(r'href="(https?://[^"]+)',cell('report_url'))
  out.append(dict(period=period,profit=profit,date=dt,link=html.unescape(href[1]) if href else '',currency=clean(cell('currency')),revenue=num(clean(cell('revenue'))),fcf=num(clean(cell('fcf')))))
 return out
def forecasts(t):
 out={}
 for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>',read('broker',t),re.S):
  c=[clean(x) for x in cells(row)]
  if len(c)<4 or not re.fullmatch(r'\d{2}\.\d{2}\.\d{2}',c[0]):continue
  dt=datetime.datetime.strptime(c[0],'%d.%m.%y').date()
  if not datetime.date(2026,5,7)<=dt<=datetime.date(2026,11,7):continue
  name=c[1].split(' (')[0];target=num(c[3])
  if name not in out or out[name][0]<dt:out[name]=(dt,c[2],target)
 return out

data={}
for t in json.loads(Path('paper-config.json').read_text(encoding='utf8'))['tickers']:
 reports=[]
 for r in financial(t,'fin'):
  if not re.fullmatch(r'\d\d\.\d\d\.\d{4}',r['date']):continue
  r['date']=datetime.datetime.strptime(r['date'],'%d.%m.%Y').date().isoformat()
  if t=='SBERP' and r['period']=='2026Q3':r['profit']=510.8
  reports.append(r)
 targets=[dict(name=k,date=v[0].isoformat(),target=v[2]) for k,v in forecasts(t).items() if v[2] and v[2]>0 and k in ['Финам','БКС МИ','Т-Инвестиции','Газпромбанк','Синара','ВТБ','Альфа','СберИнвестиции','ПСБ','Совкомбанк','SberCIB']]
 data[t]=dict(reports=reports[-8:],targets=targets)
Path('data/v4-inputs.json').write_text(json.dumps(dict(asOf='2026-11-07',issuers=data),ensure_ascii=False),encoding='utf8')
