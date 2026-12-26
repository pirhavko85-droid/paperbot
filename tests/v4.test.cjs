const test=require('node:test'),assert=require('node:assert/strict'),{assess}=require('../v4.cjs');
test('archive cutoff, stale reports, single analyst and future dividends',()=>{
 const input={asOf:'2026-11-07',issuers:{A:{reports:[{date:'2026-10-10',period:'2026Q3',profit:2}],targets:[{date:'2026-10-15',target:200}]}}};
 const run=date=>assess('A',[{date,close:100}],[{recordDate:'2026-12-01',currency:'RUB',amount:20}],{last:100,previous:99,sma60:97,sma20:98},input);
 assert.equal(run('2026-11-07'),null);assert.equal(run('2026-11-08').upside,null);assert.equal(run('2026-11-08').yieldTTM,0);assert.equal(run('2026-12-02').yieldTTM,.2);assert.equal(run('2027-05-01'),null);
});
