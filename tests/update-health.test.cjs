const test=require('node:test'),assert=require('node:assert/strict');
const {buildHealth}=require('../scripts/update-health.cjs');
const now=new Date('2026-11-29T12:00:00Z'),good={QUOTES_OUTCOME:'success',DIVIDENDS_OUTCOME:'success',PAPER_OUTCOME:'success',DIPS_OUTCOME:'success'};
test('failed source retains last successful data timestamp and cannot report healthy',()=>{
 const h=buildHealth({...good,QUOTES_OUTCOME:'failure'},{lastDataSuccessAt:'2026-11-23T00:00:00Z'},now);
 assert.equal(h.status,'source_error');assert.equal(h.lastDataSuccessAt,'2026-11-23T00:00:00Z');assert.equal(h.checkedAt,now.toISOString());assert.match(h.reason,/MOEX/);
});
test('fresh data and blocked trading have distinct health states',()=>{
 const h=buildHealth({...good,PAPER_OUTCOME:'failure'},{},now,{health:{reason:'Пропущены сессии'}});
 assert.equal(h.status,'trading_blocked');assert.equal(h.reason,'Пропущены сессии');assert.equal(h.lastDataSuccessAt,now.toISOString());assert.equal(buildHealth(good,{},now).status,'ok');
});

test('actual portfolio block overrides a successful process outcome',()=>{
 assert.equal(buildHealth(good,{},now,{status:'paused',health:{status:'blocked',reason:'Gap'}}).status,'trading_blocked');
 assert.equal(buildHealth(good,{},now,{}, {'50000':{health:{status:'blocked'}}}).status,'trading_blocked');
});
