import tls from 'node:tls';
// Never emit URLs, response bodies, exception messages or customer data.
const report=(check,state)=>console.log(JSON.stringify({event:'external_monitor',check,state}));
let failed=false;
function result(key,ok){report(key,ok?'ok':'failed');if(!ok)failed=true}
try{
 const target=new URL(process.env.ABUZ14_MONITOR_URL||'');
 if(target.protocol!=='https:'||target.username||target.password||target.search||target.hash||target.pathname!=='/')throw Error('Configure a public HTTPS origin only');
 for(const [key,route] of [['uptime','/'],['backend_database','/api/health']]){
  try{const res=await fetch(new URL(route,target),{redirect:'error',signal:AbortSignal.timeout(15000)});let ok=res.ok;if(key==='backend_database'&&ok){const json=await res.json();ok=json.ok===true&&json.database===true}await res.body?.cancel().catch(()=>{});result(key,ok)}catch{result(key,false)}
 }
 const valid=await new Promise(resolve=>{const socket=tls.connect({host:target.hostname,port:Number(target.port)||443,servername:target.hostname,rejectUnauthorized:true},()=>{const date=Date.parse(socket.getPeerCertificate().valid_to);resolve(Number.isFinite(date)&&date-Date.now()>14*86400000);socket.end()});socket.setTimeout(10000,()=>{socket.destroy();resolve(false)});socket.on('error',()=>resolve(false))});result('https_certificate_14_days',valid);
 const renewal=process.env.ABUZ14_DOMAIN_RENEWAL_DATE;
 if(renewal){const date=Date.parse(renewal);result('domain_renewal_30_days',Number.isFinite(date)&&date-Date.now()>30*86400000)}else report('domain_renewal','owner_date_required');
}catch{report('configuration','missing_or_invalid');failed=true}
process.exitCode=failed?1:0;
