import {randomUUID} from 'node:crypto';
import {AppError,now,transaction} from './database.mjs';

const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const taka=minor=>'৳'+(minor/100).toLocaleString('en-BD',{maximumFractionDigits:2});
const email=value=>typeof value==='string'&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const labels={order_confirmation:'Order request received',payment_confirmation:'Payment confirmed',payment_failure:'Payment could not be confirmed',order_processing:'Your order is being prepared',out_for_delivery:'Your order is out for delivery',delivery_confirmation:'Your order was delivered',new_order:'New order received',payment_success:'Customer payment confirmed',payment_failed:'Customer payment failed',low_stock:'Low stock alert',system_error:'Website error needs attention',contact_message:'New contact message'};

function orderDetails(db,id){
 const order=db.prepare('SELECT id,customer_name,phone,address,instructions,contact_email,total_minor,delivery_minor,delivery_unconfirmed FROM orders WHERE id=?').get(id);
 if(!order)throw new Error('Notification order missing');
 const lines=db.prepare('SELECT product_name,quantity,total_minor FROM order_items WHERE order_id=? ORDER BY id').all(id);
 return {order,lines};
}
export function emailTemplate(db,notice){
 const kind=notice.kind,heading=labels[kind];if(!heading)throw new Error('Unknown notification type');
 let subject=`Abu’z 14 · ${heading}`,paragraph='',details=[];
 if(notice.order_id){
  const {order,lines}=orderDetails(db,notice.order_id);
  const name=order.customer_name;
  paragraph={order_confirmation:`Thank you, ${name}. We received your order request and will confirm the details with you.`,payment_confirmation:`Your payment has been verified for order ${order.id}.`,payment_failure:`We could not confirm payment for order ${order.id}. Please check your order or contact us before trying again.`,order_processing:`Your order ${order.id} is being prepared.`,out_for_delivery:`Your order ${order.id} is on its way.`,delivery_confirmation:`Your order ${order.id} has been marked delivered. Thank you for choosing Abu’z 14.`,new_order:`A new order from ${name} needs review.`,payment_success:`A payment was verified for ${name}'s order.`,payment_failed:`Payment failed or was cancelled for ${name}'s order.`}[kind]||heading;
  details=[`Order ID: ${order.id}`,...lines.map(line=>`${line.product_name} × ${line.quantity} — ${taka(line.total_minor)}`),`Total: ${taka(order.total_minor)}`,`Delivery: ${order.address}${order.delivery_unconfirmed?' (fee to be confirmed)':''}`];
  if(notice.recipient==='admin')details.push(`Customer phone: ${order.phone}`);
 }else if(kind==='low_stock'){
  const product=db.prepare('SELECT name FROM products WHERE id=?').get(notice.product_id);
  paragraph=`${product?.name||'A product'} has ${notice.detail} remaining. Please review stock in Admin.`;
 }else if(kind==='contact_message'){
  const message=db.prepare('SELECT name,email,phone,message FROM contact_messages WHERE id=?').get(notice.contact_id);
  if(!message)throw new Error('Contact message missing');
  paragraph=`${message.name} sent a support message.`;
  details=[`Reply to: ${message.email||message.phone}`,message.message];
 }else if(kind==='system_error')paragraph=`A server error occurred. Reference: ${notice.detail}. Please check the private server logs and Admin activity.`;
 const text=[heading,paragraph,...details].join('\n\n');
 const html=`<!doctype html><html><body style="margin:0;background:#fffaf5;font:16px/1.6 Arial,sans-serif;color:#261d27"><main style="max-width:620px;margin:auto;padding:32px"><p style="color:#651b40;letter-spacing:.1em">ABU’Z 14</p><h1 style="font:32px Georgia,serif;color:#651b40">${escape(heading)}</h1><p>${escape(paragraph)}</p>${details.length?'<div style="background:#fff;border:1px solid #eadfe2;padding:22px;border-radius:10px">'+details.map(line=>`<p style="margin:0 0 10px">${escape(line)}</p>`).join('')+'</div>':''}<p style="font-size:13px;color:#705d68">Abu’z 14 · Flowers & gifts</p></main></body></html>`;
 return {subject,text,html};
}

export function createNotifications(db,options={}){
 const env=options.env||process.env,fetcher=options.fetch||fetch;
 const config={key:env.ABUZ14_RESEND_KEY||'',from:env.ABUZ14_EMAIL_FROM||'',admin:env.ABUZ14_ADMIN_EMAIL||''};
 const configured=!!(config.key&&email(config.from.match(/<([^>]+)>/)?.[1]||config.from)&&email(config.admin));
 let running=false;
 // A crash after an email request leaves its outcome unknown. Do not retry it automatically.
 db.prepare("UPDATE notification_outbox SET status='uncertain',last_error='Interrupted while sending; verify with email provider' WHERE status='sending'").run();
 function queueSystemError(route,requestId){
  const raw=String(route||'');const safeRoute=/^monitor-(database|databaseLatency|checkout|payment|backend|notifications|backup|storage)$/.test(raw)?raw:raw==='database-backup'?'database-backup':raw==='payment-reconciliation'?'payment-reconciliation':raw.startsWith('/api/payments/')?'payment-api':raw.startsWith('/api/orders')||raw.startsWith('/api/checkouts')?'checkout-api':'backend';
  requestId=/^[a-f0-9-]{36}$/.test(String(requestId))?requestId:'maintenance';
  const bucket=Math.floor(Date.now()/900000);
  db.prepare("INSERT OR IGNORE INTO notification_outbox(event_key,kind,recipient,detail) VALUES(?,'system_error','admin',?)").run(`system:${safeRoute}:${bucket}`,`${safeRoute} · ${requestId}`);
 }
 async function deliver(notice){
  const recipient=notice.recipient==='admin'?config.admin:db.prepare('SELECT contact_email FROM orders WHERE id=?').get(notice.order_id)?.contact_email;
  if(!email(recipient))return {status:'skipped',error:'No valid recipient email'};
  const message=emailTemplate(db,notice);
  let response;
  try{response=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${config.key}`,'Content-Type':'application/json','Idempotency-Key':`abuz14-${notice.id}-${notice.event_key}`},body:JSON.stringify({from:config.from,to:[recipient],subject:message.subject,html:message.html,text:message.text}),signal:AbortSignal.timeout(10000)})}
  catch{return {status:'uncertain',error:'Email request outcome unknown; check provider before retrying'}};
  if(response.status===429)return {status:'pending',error:'Provider rate limit'};
  if(response.status>=500)return {status:'uncertain',error:'Provider error; delivery outcome unknown'};
  if(!response.ok)return {status:'failed',error:`Provider rejected request (${response.status})`};
  let value;try{value=await response.json()}catch{return {status:'uncertain',error:'Provider response could not be read'}}
  if(!value?.id)return {status:'uncertain',error:'Provider did not return a message ID'};
  return {status:'sent',id:String(value.id)};
 }
 async function drain(max=10){
  if(!configured||running)return 0;running=true;let count=0;
  try{
   while(count<max){
    const notice=transaction(db,()=>{const row=db.prepare("SELECT * FROM notification_outbox WHERE status='pending' AND next_attempt_at<=? ORDER BY id LIMIT 1").get(now());if(!row)return null;db.prepare("UPDATE notification_outbox SET status='sending',attempts=attempts+1 WHERE id=?").run(row.id);return row});
    if(!notice)break;
    const result=await deliver(notice);
    transaction(db,()=>db.prepare('UPDATE notification_outbox SET status=?,provider_id=?,last_error=?,next_attempt_at=?,sent_at=? WHERE id=?').run(result.status,result.id||null,result.error||'',result.status==='pending'?new Date(Date.now()+60000).toISOString():now(),result.status==='sent'?now():null,notice.id));
    count++;
   }
  }finally{running=false}
  return count;
 }
 return {configured,drain,queueSystemError};
}

export function saveContactMessage(db,input){
 const name=String(input.name||'').trim(),message=String(input.message||'').trim(),mail=String(input.email||'').trim(),phone=String(input.phone||'').trim();
 if(name.length<2||name.length>100||message.length<10||message.length>2000)throw new AppError('Enter your name and a message of 10–2000 characters');
 if(mail&&!email(mail))throw new AppError('Enter a valid email address');
 if(phone&&!/^(?:\+?880|0)1[3-9]\d{8}$/.test(phone.replace(/[\s-]/g,'')))throw new AppError('Enter a valid Bangladesh mobile number');
 if(!mail&&!phone)throw new AppError('Enter an email address or mobile number');
 const id=randomUUID();db.prepare('INSERT INTO contact_messages VALUES(?,?,?,?,?,?)').run(id,name,mail,phone,message,now());return {id};
}
