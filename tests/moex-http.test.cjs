const test=require('node:test'),assert=require('node:assert/strict');
const {requestJson}=require('../scripts/moex-http.cjs');
test('MOEX extra trust cannot reach other hosts, plaintext or redirects',()=>{
 for(const url of ['http://iss.moex.com/iss/','https://example.org/','https://iss.moex.com.evil.test/','https://user:pass@iss.moex.com/','https://iss.moex.com:444/'])assert.throws(()=>requestJson(url),/Only HTTPS MOEX/);
});
