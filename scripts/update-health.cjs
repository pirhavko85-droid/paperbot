const fs=require('node:fs');
function buildHealth(env,previous={},now=new Date(),paper={},dips={}){
 const stages=Object.fromEntries(['quotes','dividends','paper','dips'].map(k=>[k,env[k.toUpperCase()+'_OUTCOME']||'skipped']));
 const dataOk=stages.quotes==='success'&&stages.dividends==='success';
 const blocked=paper.health?.status==='blocked'||paper.status==='paused'||Object.values(dips).some(b=>b.health?.status==='blocked'||b.status==='paused');
 const status=!dataOk?'source_error':blocked||stages.paper!=='success'||stages.dips!=='success'?'trading_blocked':'ok';
 const labels={quotes:'Загрузка MOEX не завершена: возможна ошибка сети, сертификата или ответа API.',dividends:'Загрузка дивидендов не завершена.'};
 const reason=status==='source_error'?(stages.quotes!=='success'?labels.quotes:labels.dividends):status==='trading_blocked'?(paper.health?.reason||'Торговля требует проверки; смотрите журнал запуска.'):'Источники и виртуальные портфели проверены.';
 return {schema:1,checkedAt:now.toISOString(),lastDataSuccessAt:dataOk?now.toISOString():previous.lastDataSuccessAt||null,status,reason,stages,runUrl:env.GITHUB_RUN_ID?'https://github.com/pirhavko85-droid/paperbot/actions/runs/'+env.GITHUB_RUN_ID:null};
}
if(require.main===module){
 const read=f=>{try{return JSON.parse(fs.readFileSync(f))}catch{return {}}};
 const h=buildHealth(process.env,read('data/update-health.json'),new Date(),read('data/paper-state.json'),read('data/dip-books.json'));
 fs.writeFileSync('data/update-health.json.tmp',JSON.stringify(h));fs.renameSync('data/update-health.json.tmp','data/update-health.json');
 console.log(h.status+': '+h.reason);
}
module.exports={buildHealth};
