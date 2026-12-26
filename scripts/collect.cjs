const fs=require('node:fs');
const {requestJson}=require('./moex-http.cjs');
const {tickers,version}=require('../config.js');
const origin='https://iss.moex.com/iss/';
async function request(url,alternate=url){
 let error;
 for(let i=0;i<4;i++){
  const target=i%2?alternate:url;
  try{return await requestJson(target,[30000,45000,60000,90000][i])}
  catch(e){
   error=e;
   console.warn(target.split('?')[0],i+1,e.cause?.name||e.message);
   if(i<3)await new Promise(resolve=>setTimeout(resolve,2000*2**i));
  }
 }
 throw error;
}
const rows=b=>{if(!b?.columns||!Array.isArray(b.data))throw Error('Некорректная таблица MOEX');return b.data.map(r=>Object.fromEntries(b.columns.map((c,i)=>[c,r[i]])))};
async function main(){
const result={schema:1,version,generatedAt:new Date().toISOString(),responses:{},series:{},errors:[]};
const quotes=origin+'engines/stock/markets/shares/boards/TQBR/securities.json?iss.meta=off&iss.only=securities,marketdata&securities.columns=SECID,LOTSIZE&marketdata.columns=SECID,LAST,MARKETPRICE,LCURRENTPRICE,UPDATETIME,TRADINGSTATUS';
// One board response supplies both quotes and lot specifications.
const u=origin+'engines/stock/markets/shares/boards/TQBR/securities.json?iss.meta=off&start=0';
const universe=await request(u,u+'&iss.only=securities,marketdata');
if(rows(universe.securities).length<10)throw Error('Список акций пуст');
if(!rows(universe.marketdata).some(x=>x.SECID==='SBERP'&&[x.LAST,x.MARKETPRICE,x.LCURRENTPRICE].some(v=>Number.isFinite(v)&&v>0)))throw Error('Нет котировок SBERP');
function project(table,columns){
 const indices=columns.map(c=>table.columns.indexOf(c));
 if(indices.includes(-1))throw Error('Не хватает полей MOEX');
 return {columns,data:table.data.map(row=>indices.map(i=>row[i]))};
}
result.responses[quotes]={securities:project(universe.securities,['SECID','LOTSIZE']),marketdata:project(universe.marketdata,['SECID','LAST','MARKETPRICE','LCURRENTPRICE','UPDATETIME','TRADINGSTATUS'])};
result.responses[u]=universe;
const previous=fs.existsSync('data/latest.json')?JSON.parse(fs.readFileSync('data/latest.json','utf8')).series:{};
const till=new Date().toISOString().slice(0,10);
for(const ticker of tickers){try{const root=ticker==='IMOEX'?origin+'engines/stock/markets/index/boards/SNDX/securities/IMOEX/candles.json':origin+'engines/stock/markets/shares/boards/TQBR/securities/'+ticker+'/candles.json';const old=previous[ticker]||[];
const from=old.at(-30)?.date||'2008-01-01';
let candles=[];for(let start=0;start<20000;start+=500){const j=await request(root+'?iss.meta=off&from='+from+'&till='+till+'&interval=24&start='+start);const page=rows(j.candles);candles.push(...page.filter(x=>Number.isFinite(x.close)&&x.close>0&&x.begin).map(x=>({date:x.begin.slice(0,10),close:x.close})));if(page.length<500)break;if(start===19500)throw Error('Неполная история')}
if(old.length>=30){
 const anchor=old.at(-30);
 if(candles[0]?.date!==anchor.date||candles[0].close!==anchor.close||candles.at(-1).date<old.at(-1).date)throw Error('История MOEX не стыкуется с архивом');
 candles=old.slice(0,-30).concat(candles);
}
if(candles.length<65)throw Error('Недостаточно истории: '+candles.length);result.series[ticker]=[...new Map(candles.map(x=>[x.date,x])).values()].sort((a,b)=>a.date.localeCompare(b.date));console.log(ticker+': '+candles.length)}catch(e){result.errors.push({ticker,error:e.message});console.error(ticker+': '+e.message)}}
if(tickers.some(t=>!result.series[t]))throw Error('Неполная история MOEX, предыдущий снимок сохранён');
fs.mkdirSync('data',{recursive:true});fs.writeFileSync('data/latest.json.tmp',JSON.stringify(result));fs.renameSync('data/latest.json.tmp','data/latest.json');console.log('Snapshot saved; errors: '+result.errors.length);
}
main().catch(e=>{console.error(e);process.exitCode=1});
