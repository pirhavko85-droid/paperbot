// Revalue unchanged virtual holdings after a data outage. Never simulate missed executions.
const equalPositions=(a,b)=>[...new Set([...Object.keys(a||{}),...Object.keys(b||{})])].every(t=>(a?.[t]||0)===(b?.[t]||0));
function inspectGap(state,series,dividends,config,date,now){
 const from=state.lastSession;
 if(!from||Date.parse(date)-Date.parse(from)>31*86400000)return {error:'Перерыв больше 31 дня: требуется ручная проверка.'};
 const days=series[config.tickers[0]].filter(c=>c.date>from).map(c=>c.date);
 if(!days.length)return {error:'Нет новых завершённых сессий для восстановления.'};
 const maps=Object.fromEntries(config.tickers.map(t=>[t,new Map(series[t].map(c=>[c.date,c.close]))]));
 for(const t of config.tickers){
  const candles=series[t];
  if(!maps[t].has(from)||days.some(d=>!maps[t].has(d)))return {error:'Неполная история за перерыв: '+t};
  if(candles.some((c,i)=>i&&c.date>from&&Math.abs(c.close/candles[i-1].close-1)>config.maxDailyPriceJump))return {error:'Возможное корпоративное действие за перерыв: '+t};
 }
 const checks=[];
 for(const p of state.portfolios){
  if(!equalPositions(p.holdings?.[from],p.positions)||!p.holdings?.[from])return {error:'Не подтверждены позиции на начало перерыва.'};
  if(p.ledger.some(e=>['BUY','SELL'].includes(e.type)&&e.date>from))return {error:'Есть сделки после последней обработанной сессии.'};
  // Existing operator/risk flags are never cleared by technical recovery.
  if(p.paused||p.riskOff)return {error:'Портфель остановлен по риску; автоматическое восстановление запрещено.',risk:true};
  let peak=p.peak,anchor=p.riskAnchor||p.peak,worst=0;
  for(const d of days){
   let value=p.cash+Object.entries(p.positions).reduce((sum,[t,q])=>sum+q*maps[t].get(d),0);
   for(const e of Object.values(p.entitlements||{}))if(!e.paid)value+=e.gross*(e.estimatedPaymentDate<=d?1-config.taxRate:1);
   for(const e of dividends.events){
    if(p.entitlements?.[e.id]||!e.lastBuyDate||e.lastBuyDate>=d)continue;
    const qty=e.lastBuyDate>=from?(p.positions[e.ticker]||0):(p.holdings[e.lastBuyDate]?.[e.ticker]||0);
    if(!qty)continue;
    if(!Number.isFinite(e.amount)||e.amount<=0||!/^\d{4}-\d{2}-\d{2}$/.test(e.recordDate||''))return {error:'Непроверенные дивиденды за перерыв: '+e.ticker};
    const paid=Date.parse(e.recordDate)+config.dividendPaymentLagDays*86400000<=Date.parse(d);
    value+=Math.round(qty*e.amount*100)/100*(paid?1-config.taxRate:1);
   }
   worst=Math.min(worst,value/anchor-1);
   peak=Math.max(peak,value);anchor=Math.max(anchor,value);
  }
  if(worst<=-config.maxDrawdown)return {error:'Во время перерыва достигнут риск-лимит; требуется проверка.',risk:true};
  checks.push({peak,anchor,worst});
 }
 return {from,to:date,days,checks,checkedAt:now.toISOString()};
}
function applyGap(state,audit){
 state.portfolios.forEach((p,i)=>{
  const cancelled=p.pending.length;p.pending=[];
  // Positions were constant: these are reconstructed holdings, not fabricated trades/equity returns.
  for(const d of audit.days)p.holdings[d]=structuredClone(p.positions);
  p.peak=audit.checks[i].peak;if(p.riskAnchor)p.riskAnchor=audit.checks[i].anchor;
  p.ledger.push({id:p.ledger.length+1,type:'DATA_RECOVERY',date:audit.to,recordedAt:audit.checkedAt,from:audit.from,cancelledOrders:cancelled,reason:'Восстановление после сбоя данных: старые заявки отменены; пропущенные сделки не исполнялись. Проверены цены, дивиденды и риск.'});
 });
 state.status='active';delete state.pauseCause;
 state.lastRecovery={from:audit.from,to:audit.to,checkedAt:audit.checkedAt,sessions:audit.days.length};
}
module.exports={inspectGap,applyGap};
