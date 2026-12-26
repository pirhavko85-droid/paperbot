// Extra trust is confined to the public MOEX ISS host, never installed system-wide.
const https=require('node:https'),tls=require('node:tls'),fs=require('node:fs'),path=require('node:path');
const {X509Certificate}=require('node:crypto');
const pem=fs.readFileSync(path.join(__dirname,'../certs/russian-trusted-root.pem'),'utf8');
const fingerprint='D2:6D:2D:02:31:B7:C3:9F:92:CC:73:85:12:BA:54:10:35:19:E4:40:5D:68:B5:BD:70:3E:97:88:CA:8E:CF:31';
if(new X509Certificate(pem).fingerprint256!==fingerprint)throw Error('Unexpected MOEX trust anchor');
const agent=new https.Agent({ca:[...tls.rootCertificates,pem],keepAlive:true});
function requestJson(input,timeout=30000){
 const url=new URL(input);
 if(url.origin!=='https://iss.moex.com'||url.username||url.password)throw Error('Only HTTPS MOEX ISS is allowed');
 return new Promise((resolve,reject)=>{
  const req=https.get(url,{agent,signal:AbortSignal.timeout(timeout)},res=>{
   if(res.statusCode!==200){res.resume();reject(Error('MOEX HTTP '+res.statusCode));return}
   let text='';res.setEncoding('utf8');
   res.on('data',chunk=>{text+=chunk;if(text.length>20_000_000)req.destroy(Error('MOEX response too large'))});
   res.on('error',reject);res.on('end',()=>{try{resolve(JSON.parse(text))}catch(e){reject(Error('Invalid MOEX JSON: '+e.message))}});
  });req.on('error',reject);
 });
}
module.exports={requestJson};
