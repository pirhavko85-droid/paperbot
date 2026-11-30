const test=require('node:test'),assert=require('node:assert/strict');
const {advance}=require('../paper-engine.cjs');const {parse,addDays}=require('../dividends-core.js');const {simulate}=require('../simulation.js');
const config={...require('../paper-config.json'),tickers:['AAA','BBB'],starts:[50000],maxPositions:1,autoRecoverDataGaps:false};
const day=n=>addDays('2026-08-01',n-1),now=n=>new Date(addDays(day(n),1)+'T01:00:00Z');
function snapshot(n){return {series:Object.fromEntries(config.tickers.map(t=>[t,Array.from({length:n},(_,i)=>({date:day(i+1),close:100+i}))])),responses:{board:{securities:{columns:['SECID','SECTYPE','LOTSIZE'],data:config.tickers.map(t=>[t,'1',10])}}}}}
const dividends=n=>({generatedAt:now(n).toISOString(),coverage:{AAA:{status:'available'},BBB:{status:'available'}},events:[]});
const init=()=>advance(null,snapshot(61),dividends(61),config,now(61));
test('initialization creates signals, never historical executions',()=>{const s=init();assert.equal(s.lastSession,day(61));assert.equal(s.portfolios[0].cash,50000);assert.equal(s.portfolios[0].pending.length,2);assert.ok(s.portfolios[0].ledger.every(e=>e.type==='SIGNAL'))});
test('next session execution respects lot, commission, slippage, cash and max positions',()=>{const s=advance(init(),snapshot(62),dividends(62),config,now(62)),p=s.portfolios[0],buys=p.ledger.filter(e=>e.type==='BUY');assert.equal(buys.length,1);assert.equal(buys[0].date,day(62));assert.equal(buys[0].signalDate,day(61));assert.equal(buys[0].qty%10,0);assert.ok(buys[0].price>161);assert.ok(buys[0].fee>0);assert.ok(p.cash>=0);assert.equal(p.cash,Math.round((50000-buys[0].price*buys[0].qty-buys[0].fee)*100)/100)});
test('duplicate runs cannot duplicate trades, entitlements or equity points',()=>{const a=advance(init(),snapshot(62),dividends(62),config,now(62));const b=advance(a,snapshot(62),dividends(62),config,now(62));assert.deepEqual(a.portfolios,b.portfolios)});
test('multiple missed sessions pause without backfilled trades',()=>{const s=advance(init(),snapshot(64),dividends(64),config,now(64));assert.equal(s.status,'paused');assert.equal(s.portfolios[0].positions.AAA,undefined);assert.equal(s.lastSession,day(61))});
test('missing dividends or inconsistent session dates block trading',()=>{const a=advance(init(),snapshot(62),{generatedAt:now(62).toISOString(),coverage:{},events:[]},config,now(62));assert.equal(a.health.status,'blocked');const snap=snapshot(62);snap.series.BBB.pop();const b=advance(init(),snap,dividends(62),config,now(62));assert.equal(b.health.status,'blocked');assert.equal(b.lastSession,day(61))});
test('incomplete current-day candle never executes trades',()=>{const s=advance(init(),snapshot(62),dividends(61),config,now(61));assert.equal(s.lastSession,day(61));assert.equal(s.portfolios[0].cash,50000)});
test('price discontinuity blocks rather than generating a false trade',()=>{const snap=snapshot(62);snap.series.AAA.at(-1).close=80;const s=advance(init(),snap,dividends(62),config,now(62));assert.equal(s.health.status,'blocked');assert.equal(s.lastSession,day(61))});
test('risk pause cancels pending purchases before execution',()=>{const prev=init();prev.portfolios[0].peak=100000;const s=advance(prev,snapshot(62),dividends(62),config,now(62));assert.equal(s.portfolios[0].paused,true);assert.equal(s.portfolios[0].cash,50000);assert.ok(!s.portfolios[0].ledger.some(e=>e.type==='BUY'))});
test('operator pause and resume are explicit and do not replay missed trades',()=>{const paused=advance(init(),snapshot(62),dividends(62),config,now(62),'pause');assert.equal(paused.status,'paused');const resumed=advance(paused,snapshot(65),dividends(65),config,now(65),'resume');assert.equal(resumed.lastSession,day(65));assert.equal(resumed.portfolios[0].cash,50000);assert.ok(!resumed.portfolios[0].ledger.some(e=>e.type==='BUY'))});
test('dividend rights survive a sale and are not spendable until modeled payment',()=>{
 const event={id:'AAA|test',ticker:'AAA',lastBuyDate:day(62),recordDate:day(63),amount:10,source:'fixture'};
 const d=dividends(62);d.events=[event];let s=advance(init(),snapshot(62),d,config,now(62));const qty=s.portfolios[0].positions.AAA;s.portfolios[0].pending=[{side:'sell',ticker:'AAA',signalDate:day(62),reason:'test'}];
 s=advance(s,snapshot(63),{...dividends(63),events:[event]},config,now(63));let p=s.portfolios[0];assert.equal(p.positions.AAA,0);assert.equal(p.entitlements[event.id].gross,qty*10);assert.equal(p.entitlements[event.id].paid,false);assert.equal(p.equity.at(-1).receivable,qty*10);
 // Freeze signals for the payment test; preserve eligible holdings independently of current ownership.
 for(let n=64;n<=93;n++){s.portfolios[0].paused=true;s=advance(s,snapshot(n),{...dividends(n),events:[event]},config,now(n))}
 p=s.portfolios[0];assert.equal(p.entitlements[event.id].paid,true);assert.equal(p.ledger.filter(e=>e.type==='DIVIDEND_MODEL_CREDIT').length,1);assert.equal(p.equity.at(-1).receivable,0);
});
test('historical dividends are not credited to newly initialized portfolios',()=>{const d=dividends(61);d.events=[{id:'old',ticker:'AAA',lastBuyDate:day(20),recordDate:day(21),amount:100}];const s=advance(null,snapshot(61),d,config,now(61));assert.equal(Object.keys(s.portfolios[0].entitlements).length,0)});
test('real mode is structurally rejected',()=>assert.throws(()=>advance(null,snapshot(61),dividends(61),{...config,mode:'live'},now(61)),/виртуальная/));
test('corrupt cash and unrecognized positions cannot reach execution',()=>{const s=init();s.portfolios[0].cash=-1;assert.equal(advance(s,snapshot(62),dividends(62),config,now(62)).health.status,'blocked');s.portfolios[0].cash=50000;s.portfolios[0].positions.UNKNOWN=10;assert.equal(advance(s,snapshot(62),dividends(62),config,now(62)).health.status,'blocked')});
const table=rows=>'<table><tr><td>Выплаченные дивиденды</td></tr>'+rows+'</table>';
const row=(cls='',last='17.07.2025',value='34,84')=>'<tr class="'+cls+'"><td>SBER</td><td>'+last+'</td><td>18.07.2025</td><td>2024 год</td><td>'+value+' ₽</td><td>300</td><td>10%</td></tr>';
test('dividend parser excludes canceled payments, even from the paid table',()=>{const a=parse(table(row()+row('dividend_canceled','17.07.2025','52,53')),'SBER','fixture','2026-01-01');assert.equal(a.length,1);assert.equal(a[0].amount,34.84)});
test('unknown or inconsistent eligibility date stays unknown instead of guessing',()=>{const a=parse(table(row('','19.07.2025')),'SBER','fixture','2026-01-01');assert.equal(a[0].lastBuyDate,null);assert.equal(a[0].amount,34.84)});
test('malformed provider response cannot be silently treated as no dividends',()=>assert.throws(()=>parse('<html>Login</html>','SBER','fixture','2026-01-01'),/не найдена/));
test('total-return model offsets a dividend gap without inventing profit on entitlement day',()=>{const c=[{date:'2025-07-17',close:100},{date:'2025-07-18',close:90},{date:'2025-08-20',close:90}],events=[{id:'one',lastBuyDate:'2025-07-17',recordDate:'2025-07-18',amount:10}];const r=simulate(c,events);assert.deepEqual(r.hold,[1,1,1]);assert.equal(r.baseline,0)});

test('removed tickers cancel pending orders even on an already processed session without rewriting history',()=>{
 const prev=init(),original=structuredClone(prev),nextConfig={...config,tickers:['AAAP','BBB']},snap=snapshot(61);snap.series.AAAP=snap.series.AAA;delete snap.series.AAA;snap.responses.board.securities.data[0][0]='AAAP';const d=dividends(61);d.coverage.AAAP={status:'available'};
 const a=advance(prev,snap,d,nextConfig,now(61)),p=a.portfolios[0];assert.equal(a.health.status,'ok');assert.equal(p.pending.some(o=>o.ticker==='AAA'),false);assert.equal(p.pending.some(o=>o.ticker==='AAAP'),false);assert.equal(p.ledger.filter(e=>e.type==='ORDER_CANCELLED').length,1);assert.equal(p.ledger.filter(e=>e.type==='BUY'||e.type==='SELL').length,0);assert.deepEqual(p.equity,prev.portfolios[0].equity);assert.equal(p.cash,prev.portfolios[0].cash);assert.deepEqual(prev,original);assert.deepEqual(advance(a,snap,d,nextConfig,now(61)).portfolios,a.portfolios);
 const fresh=snapshot(62);fresh.series.AAAP=fresh.series.AAA;delete fresh.series.AAA;fresh.responses.board.securities.data[0][0]='AAAP';const b=advance(a,fresh,{...dividends(62),coverage:d.coverage},nextConfig,now(62));assert.equal(b.health.status,'ok');assert.ok(b.portfolios[0].pending.some(o=>o.ticker==='AAAP'));assert.ok(Number.isFinite(b.portfolios[0].cash));assert.ok(!b.portfolios[0].ledger.some(e=>e.ticker==='AAA'&&e.type==='BUY'));
});
test('a held removed ticker blocks instead of becoming a different share class',()=>{const prev=advance(init(),snapshot(62),dividends(62),config,now(62));const result=advance(prev,snapshot(62),dividends(62),{...config,tickers:['BBB']},now(62));assert.equal(result.health.status,'blocked');assert.deepEqual(result.portfolios,prev.portfolios)});
test('position limit and insufficient lot budget have distinct recorded reasons',()=>{const full=advance(init(),snapshot(62),dividends(62),config,now(62));assert.equal(full.portfolios[0].ledger.find(e=>e.type==='SKIP'&&e.ticker==='BBB').code,'POSITION_LIMIT');const tiny=advance(init(),snapshot(62),dividends(62),{...config,positionWeight:.00001},now(62));assert.ok(tiny.portfolios[0].ledger.filter(e=>e.type==='SKIP').every(e=>e.code==='LOT_BUDGET'));assert.equal(tiny.portfolios[0].cash,50000)});

const recoveryConfig={...config,autoRecoverDataGaps:true};
function freshSnapshot(n){return {...snapshot(n),generatedAt:now(n).toISOString()}}
function bought(){return advance(init(),snapshot(62),dividends(62),config,now(62))}
test('data gap recovers without executions, resets or duplicate recovery events',()=>{
 const prev=bought(),before=structuredClone(prev),p=prev.portfolios[0];p.riskAnchor=51000;
 const next=advance(prev,freshSnapshot(65),dividends(65),recoveryConfig,now(65)),b=next.portfolios[0];
 assert.equal(next.health.status,'ok');assert.equal(next.lastSession,day(65));assert.deepEqual(b.positions,p.positions);assert.equal(b.cash,p.cash);assert.equal(b.riskAnchor,51000);assert.ok(b.peak>=p.peak);
 assert.deepEqual(b.ledger.filter(e=>['BUY','SELL'].includes(e.type)),p.ledger.filter(e=>['BUY','SELL'].includes(e.type)));
 assert.equal(b.ledger.filter(e=>e.type==='DATA_RECOVERY').length,1);assert.ok(b.pending.every(e=>e.signalDate===day(65)));assert.equal(b.holdings[day(63)].AAA,p.positions.AAA);
 assert.deepEqual(advance(next,freshSnapshot(65),dividends(65),recoveryConfig,now(65)).portfolios,next.portfolios);
 assert.deepEqual(prev.portfolios[0].positions,before.portfolios[0].positions);
});
test('known technical pause recovers but manual and unclassified pauses do not',()=>{
 const technical=advance(bought(),snapshot(65),dividends(65),config,now(65));assert.equal(technical.pauseCause,'data_gap');
 assert.equal(advance(technical,freshSnapshot(65),dividends(65),recoveryConfig,now(65)).status,'active');
 const manual=advance(bought(),snapshot(65),dividends(65),recoveryConfig,now(65),'pause');
 assert.equal(advance(manual,freshSnapshot(65),dividends(65),recoveryConfig,now(65)).status,'paused');
 delete manual.pauseCause;assert.equal(advance(manual,freshSnapshot(65),dividends(65),recoveryConfig,now(65)).status,'paused');
});
test('recovery detects interim price jumps even if the latest daily change is small',()=>{
 const snap=freshSnapshot(65);snap.series.AAA[62].close=40;
 const prev=bought(),next=advance(prev,snap,dividends(65),recoveryConfig,now(65));
 assert.equal(next.health.status,'blocked');assert.match(next.health.reason,/корпоративное/);assert.deepEqual(next.portfolios,prev.portfolios);
});
test('recovery retains risk stops and refuses stale data or uncertain holdings',()=>{
 const prev=bought();prev.portfolios[0].riskOff=true;
 assert.equal(advance(prev,freshSnapshot(65),dividends(65),recoveryConfig,now(65)).pauseCause,'risk_during_gap');
 const stale={...freshSnapshot(65),generatedAt:now(61).toISOString()};assert.equal(advance(bought(),stale,dividends(65),recoveryConfig,now(65)).health.status,'blocked');
 const uncertain=bought();delete uncertain.portfolios[0].holdings[day(62)];assert.equal(advance(uncertain,freshSnapshot(65),dividends(65),recoveryConfig,now(65)).health.status,'blocked');
});
test('recovery preserves dividend rights from unchanged holdings during the outage',()=>{
 const prev=bought(),event={id:'gap-dividend',ticker:'AAA',lastBuyDate:day(63),recordDate:day(64),amount:10};
 const div={...dividends(65),events:[event]};const next=advance(prev,freshSnapshot(65),div,recoveryConfig,now(65));
 assert.equal(next.health.status,'ok');assert.equal(next.portfolios[0].entitlements[event.id].qty,prev.portfolios[0].positions.AAA);
 assert.equal(next.portfolios[0].cash,prev.portfolios[0].cash);assert.deepEqual(advance(next,freshSnapshot(65),div,recoveryConfig,now(65)).portfolios,next.portfolios);
});
test('risk breach inside the gap cannot be hidden by a subsequent recovery',()=>{
 const prev=bought();prev.portfolios[0].cash=1000;prev.portfolios[0].peak=1000+prev.portfolios[0].positions.AAA*161;
 const snap=freshSnapshot(65);snap.series.AAA[62].close=125;
 const next=advance(prev,snap,dividends(65),recoveryConfig,now(65));assert.equal(next.pauseCause,'risk_during_gap');assert.deepEqual(next.portfolios,prev.portfolios);
});

