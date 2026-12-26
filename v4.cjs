const archive=require('./data/v4-inputs.json');
function assess(t,series,events,f,input=archive){
 const bar=series.at(-1),issuer=input.issuers[t];
 if(!bar||!issuer||!f||bar.date<=input.asOf)return null;
 const age=d=>(Date.parse(bar.date)-Date.parse(d))/86400000;
 const report=issuer.reports.filter(r=>age(r.date)>0&&age(r.date)<=180).at(-1);
 if(!report||report.profit<=0)return null;
 const prior=issuer.reports.find(r=>r.period===String(+report.period.slice(0,4)-1)+report.period.slice(4)&&r.currency===report.currency&&r.date<report.date);
 const targets=issuer.targets.filter(x=>age(x.date)>0&&age(x.date)<=180).map(x=>x.target).sort((a,b)=>a-b);
 const n=targets.length,median=n>=2?(targets[Math.floor(n/2)]+targets[Math.floor((n-1)/2)])/2:null;
 const yieldTTM=events.filter(e=>e.currency==='RUB'&&age(e.recordDate)>0&&age(e.recordDate)<=365).reduce((a,e)=>a+e.amount,0)/bar.close;
 const growth=prior&&prior.profit>0?report.profit/prior.profit-1:null;
 const upside=median?median/bar.close-1:null;
 const quality=(growth===null?0:Math.sign(growth))+(report.fcf>0?1:report.fcf<0?-1:0);
 const score=quality+Math.min(1,yieldTTM/.1)+(upside===null?0:Math.max(-1,Math.min(1,upside/.25)));
 return {score,growth,yieldTTM,upside,n,enter:score>=1&&f.last>f.sma60&&f.last>f.previous&&f.last<=1.05*f.sma20,hold:f.last>=f.sma60&&score>=0};
}
module.exports={assess};
