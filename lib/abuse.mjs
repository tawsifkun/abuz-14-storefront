import {randomBytes,createHmac} from 'node:crypto';
import {isIP} from 'node:net';
import {AppError,transaction,now} from './database.mjs';
export function normalizePhone(value){
 if(typeof value!=='string'||!/^[+0-9 ()-]+$/.test(value))throw new AppError('Enter a valid Bangladesh mobile number');
 let phone=value.replace(/[ ()-]/g,'');if(phone.startsWith('+880'))phone='0'+phone.slice(4);else if(phone.startsWith('880'))phone='0'+phone.slice(3);
 if(!/^01[3-9][0-9]{8}$/.test(phone))throw new AppError('Enter a Bangladesh mobile number such as 01712345678');return phone;
}
export function createAbuse(db,options={}){
 const env=options.env||process.env,transport=options.fetch||fetch;
 db.prepare("INSERT OR IGNORE INTO settings VALUES('abuse_hash_key',?)").run(randomBytes(32).toString('hex'));
 const salt=db.prepare("SELECT value FROM settings WHERE key='abuse_hash_key'").get().value;
 const hash=value=>createHmac('sha256',salt).update(value).digest('hex');
 // Only explicitly named immediate proxies may supply client IP headers. Never trust X-Forwarded-For.
 const proxies=(env.ABUZ14_TRUSTED_PROXIES||'').split(',').map(x=>x.trim()).filter(x=>isIP(x));
 const sitekey=env.TURNSTILE_SITE_KEY||'',secret=env.TURNSTILE_SECRET_KEY||'',hostname=env.TURNSTILE_HOSTNAME||'';
 const enabled=env.TURNSTILE_ENABLED==='true'&&!!sitekey&&!!secret&&!!hostname;
 let pruneAt=0;
 function actor(req){let ip=req.socket.remoteAddress||'unknown';const header=req.headers['cf-connecting-ip'];if(proxies.includes(ip)&&typeof header==='string'&&isIP(header))ip=header;return hash(ip)}
 function event(req,code){db.prepare('INSERT INTO abuse_events(actor_hash,event,created_at) VALUES(?,?,?)').run(actor(req),code,now())}
 function hit(req,name,max,windowMs){
  const stamp=Date.now(),key=hash(actor(req)+':'+name);
  const row=transaction(db,()=>{
   if(stamp>pruneAt){db.prepare('DELETE FROM abuse_counters WHERE expires_at<?').run(stamp);db.prepare("DELETE FROM abuse_events WHERE created_at<?").run(new Date(stamp-7*86400000).toISOString());db.prepare('DELETE FROM order_guard WHERE created_at<?').run(stamp-86400000);pruneAt=stamp+60000}
   return db.prepare('INSERT INTO abuse_counters VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN expires_at<=? THEN 1 ELSE hits+1 END,expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING hits,expires_at').get(key,stamp+windowMs,stamp,stamp);
  });
  if(row.hits>max){if(row.hits===max+1)event(req,'rate:'+name);const error=new AppError('Too many attempts. Please wait a little and try again.',429);error.retryAfter=Math.max(1,Math.ceil((row.expires_at-stamp)/1000));throw error}return row.hits;
 }
 async function form(req,input,action){
  if(input.website){event(req,'honeypot:'+action);throw new AppError('We could not submit this form. Please try again.',400)}
  const count=hit(req,'form:'+action,action==='login'?10:20,10*60000);
  if(!enabled||count<=3)return;
  const token=input.turnstileToken;
  if(typeof token!=='string'||!token||token.length>2048){const error=new AppError('Please complete the quick security check.',403);error.challenge={sitekey,action};throw error}
  let result;
  try{const response=await transport('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({secret,response:token})});if(!response.ok)throw Error();result=await response.json()}catch{event(req,'challenge-unavailable');throw new AppError('The security check is temporarily unavailable. Please try again shortly.',503)}
  if(result.success!==true||result.hostname!==hostname||result.action!==action){event(req,'challenge-rejected');const error=new AppError('Please try the security check again.',403);error.challenge={sitekey,action};throw error}
 }
 return {hit,event,form,enabled,hash,duplicateWindowMs:options.duplicateWindowMs??120000,phoneMax:options.phoneMax??5};
}
