import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {createShopServer} from '../server.mjs';
import {createAdmin} from '../lib/auth.mjs';
import {gatewayConfig,minorAmount,checkoutURL} from '../lib/sslcommerz.mjs';
const secret=()=>randomBytes(32).toString('hex');
const payload=()=>({items:[{id:1,qty:1}],total:0.01,currency:'USD',customer:{name:'Isolated payment test',phone:'01700000000',address:'Isolated test address',email:'fixture@example.test',city:'Dhaka',postcode:'1209'},paymentMethod:'sslcommerz'});
// Test-only transport built from the official v4 response shapes. It never contacts a gateway.
function provider(){
 const tx=new Map(),validations=new Map(),refunds=new Map(),calls=[];
 let sessionFailure=null,validationFailure=false,refundFailure=false,unsafeURL=false;
 const reply=body=>new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});
 const valid=(id,overrides={})=>{
  const a=tx.get(id),value={status:'VALID',tran_id:id,val_id:'VAL'+id,amount:a.params.total_amount,currency:'BDT',currency_type:'BDT',currency_amount:a.params.total_amount,bank_tran_id:'BANK'+id,risk_level:'0',...overrides};
  validations.set(value.val_id,value);a.value=value;return value;
 };
 return {tx,validations,refunds,calls,valid,
  failSession:value=>{sessionFailure=value},failValidation:value=>{validationFailure=value},failRefund:value=>{refundFailure=value},unsafe:value=>{unsafeURL=value},
  fetch:async(raw,options)=>{
   const url=new URL(raw);assert.equal(url.origin,'https://sandbox.sslcommerz.com');
   assert.equal(options.redirect,'error');assert.ok(options.signal);
   const p=options.method==='POST'?Object.fromEntries(new URLSearchParams(options.body)):Object.fromEntries(url.searchParams);
   calls.push({path:url.pathname,params:p});
   if(url.pathname==='/gwprocess/v4/api.php'){
    tx.set(p.tran_id,{params:p,value:{tran_id:p.tran_id,status:'PENDING',amount:p.total_amount,currency:'BDT'}});
    if(sessionFailure==='timeout')throw Error('Sensitive upstream URL must never be logged');
    if(sessionFailure==='rejected')return reply({status:'FAILED',failedreason:'Not logged'});
    return reply({status:'SUCCESS',sessionkey:'SESSION'+p.tran_id,GatewayPageURL:unsafeURL?'https://attacker.invalid/checkout':'https://sandbox.sslcommerz.com/gwprocess/v4/gw.php?SESSIONKEY='+p.tran_id});
   }
   if(url.pathname==='/validator/api/validationserverAPI.php'){
    if(validationFailure)throw Error('Simulated temporary gateway outage');
    return reply(validations.get(p.val_id)||{status:'INVALID_TRANSACTION'});
   }
   assert.equal(url.pathname,'/validator/api/merchantTransIDvalidationAPI.php');
   if(p.refund_amount){
    assert.ok(p.refund_trans_id.length<=30);assert.ok(p.bank_tran_id);
    if(refundFailure)throw Error('Unknown refund response');
    const original=[...tx.values()].find(t=>t.value.bank_tran_id===p.bank_tran_id);
    const row={APIConnect:'DONE',bank_tran_id:p.bank_tran_id,tran_id:original.value.tran_id,refund_ref_id:'GREF'+p.refund_trans_id,status:'processing'};
    refunds.set(row.refund_ref_id,row);
    return reply({...row,trans_id:row.tran_id,status:'success'});
   }
   if(p.refund_ref_id)return reply(refunds.get(p.refund_ref_id)||{APIConnect:'FAILED'});
   return reply({APIConnect:'DONE',no_of_trans_found:tx.has(p.tran_id)?1:0,element:tx.has(p.tran_id)?[tx.get(p.tran_id).value]:[]});
  }
 };
}
async function fixture(t,overrides={}){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'abuz-payments-')),gateway=provider();
 const env={SSLCOMMERZ_MODE:'sandbox',SSLCOMMERZ_ENABLED:'true',SSLCOMMERZ_STORE_ID:'isolated-test-merchant',SSLCOMMERZ_STORE_PASSWORD:secret(),SSLCOMMERZ_PUBLIC_ORIGIN:'https://shop.example.test',SSLCOMMERZ_REFUNDS_ENABLED:'true',...overrides};
 const app=createShopServer({dbPath:path.join(dir,'db.sqlite'),backups:false,abuse:{duplicateWindowMs:0,phoneMax:100},reconcile:false,payments:{env,fetch:gateway.fetch}});
 const address=await app.start(0),base='http://127.0.0.1:'+address.port;
 t.after(async()=>{await app.close();await fs.rm(dir,{recursive:true,force:true})});
 app.db.prepare("UPDATE settings SET value='10000' WHERE key='delivery_fee_minor'").run();
 app.db.prepare('UPDATE inventory SET quantity=10 WHERE product_id=1').run();
 let admin;
 const call=async(route,method='GET',data,headers={})=>{
  const r=await fetch(base+route,{method,redirect:'manual',headers:{'Content-Type':'application/json','X-Requested-With':'abuz14',...headers},body:data===undefined?undefined:JSON.stringify(data)});
  return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
 };
 async function owner(){
  if(!admin){const password=secret();createAdmin(app.db,'fixture-owner',password);const r=await call('/api/auth/login','POST',{username:'fixture-owner',password});admin={headers:{Cookie:r.cookie},password}}
  return admin;
 }
 async function order(input=payload()){
  const token=secret(),r=await call('/api/orders','POST',input,{'X-Order-Token':token,'Idempotency-Key':randomUUID()});
  return {...r,token};
 }
 const start=(o,key=randomUUID())=>call('/api/orders/'+o.body.id+'/payment-session','POST',{total:1,currency:'USD'},{'X-Order-Token':o.token,'Idempotency-Key':key});
 const ipn=async(fields,kind='ipn')=>{
  const r=await fetch(base+'/api/payments/sslcommerz/'+kind,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/x-www-form-urlencoded',Origin:'https://sandbox.sslcommerz.com'},body:new URLSearchParams(fields)});
  const raw=await r.text();return {status:r.status,location:r.headers.get('location'),body:raw?JSON.parse(raw):null};
 };
 return {...app,gateway,env,call,order,start,ipn,owner,base,dir};
}
test('gateway is disabled by default and live mode requires explicit merchant approval',async t=>{
 assert.equal(gatewayConfig({}).enabled,false);
 assert.equal(gatewayConfig({SSLCOMMERZ_MODE:'invented'}).configured,false);
 const f=await fixture(t,{SSLCOMMERZ_MODE:'live',SSLCOMMERZ_LIVE_APPROVED:'false'});
 assert.equal((await f.order()).status,503);assert.equal(f.gateway.calls.length,0);
 assert.deepEqual((await f.call('/api/payments/config')).body,{enabled:false,mode:'live'});
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM orders').get().n,0);
 assert.throws(()=>checkoutURL('https://sandbox.sslcommerz.com.attacker.test',gatewayConfig(f.env)));
 for(const v of ['1e3','-1','10.001','NaN',' 10'])assert.throws(()=>minorAmount(v));
 assert.equal(minorAmount('2600.10'),260010);
});
test('hosted checkout uses real database totals, shipping snapshot and unique server transaction ID',async t=>{
 const f=await fixture(t),o=await f.order();assert.equal(o.status,201);assert.equal(o.body.total,2600);
 const s=await f.start(o);assert.equal(s.status,200);assert.equal(s.body.mode,'sandbox');assert.match(s.body.transactionId,/^ABU[a-f0-9]{24}$/);
 const params=f.gateway.calls[0].params;assert.equal(params.total_amount,'2600.00');assert.equal(params.currency,'BDT');assert.equal(params.product_profile,'physical-goods');assert.equal(params.cus_email,'fixture@example.test');assert.ok(params.ipn_url.endsWith('/api/payments/sslcommerz/ipn'));assert.equal('multi_card_name' in params,false);
 assert.equal((await f.call('/api/orders/'+o.body.id+'/payment-session','POST',{}, {'X-Order-Token':secret(),'Idempotency-Key':randomUUID()})).status,404);
 assert.equal((await f.call('/api/admin/orders/'+o.body.id+'/payments')).status,401);
 const a=await f.owner();assert.equal((await f.call('/api/admin/orders/'+o.body.id,'PATCH',{paymentStatus:'paid',reference:'forged'},a.headers)).status,409);
 assert.equal((await f.call('/api/admin/orders/'+o.body.id,'PATCH',{deliveryStatus:'processing'},a.headers)).status,409);
});
test('unconfirmed delivery fee and missing customer payment fields block checkout',async t=>{
 const f=await fixture(t);f.db.prepare("UPDATE settings SET value='0' WHERE key IN('delivery_fee_minor','delivery_fee_confirmed')").run();
 assert.equal((await f.order()).status,409);
 const a=await f.owner();assert.equal((await f.call('/api/admin/settings','PATCH',{deliveryFee:0},a.headers)).status,200);
 assert.equal((await f.order()).status,201);
 const bad=payload();delete bad.customer.email;assert.equal((await f.order(bad)).status,400);
 assert.equal(f.gateway.calls.length,0);
});
test('session retries and concurrent clicks cannot create duplicate gateway transactions',async t=>{
 const f=await fixture(t),o=await f.order(),key=randomUUID();
 const [a,b,c]=await Promise.all([f.start(o,key),f.start(o,key),f.start(o)]);
 assert.equal(a.status,200);assert.equal(a.body.transactionId,b.body.transactionId);assert.equal(a.body.transactionId,c.body.transactionId);
 assert.equal(f.gateway.calls.filter(c=>c.path==='/gwprocess/v4/api.php').length,1);
 assert.equal(f.db.prepare('SELECT quantity FROM inventory WHERE product_id=1').get().quantity,9);
});
test('success and repeated VALIDATED IPNs record payment once without changing delivery or stock',async t=>{
 const f=await fixture(t),o=await f.order(),s=await f.start(o),id=s.body.transactionId,v=f.gateway.valid(id);
 assert.equal((await f.ipn({tran_id:id,val_id:v.val_id,status:'VALID',card_no:'MUST_NOT_PERSIST',store_passwd:'MUST_NOT_PERSIST'})).status,200);
 v.status='VALIDATED';
 for(let i=0;i<3;i++)assert.equal((await f.ipn({tran_id:id,val_id:v.val_id,status:'VALIDATED'})).status,200);
 const p=f.db.prepare('SELECT * FROM payments WHERE order_id=?').get(o.body.id);assert.equal(p.status,'paid');
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM order_status_history WHERE order_id=? AND new_value=?').get(o.body.id,'paid').n,1);
 assert.equal(f.db.prepare('SELECT delivery_status FROM orders WHERE id=?').get(o.body.id).delivery_status,'pending');
 assert.equal(f.db.prepare('SELECT quantity FROM inventory WHERE product_id=1').get().quantity,9);
 assert.ok(!JSON.stringify(f.db.prepare('SELECT * FROM payment_notifications').all()).includes('MUST_NOT_PERSIST'));
 assert.ok(!JSON.stringify(f.db.prepare('SELECT * FROM payment_log').all()).includes('MUST_NOT_PERSIST'));
});
test('redirects cannot assert success and failed/cancelled callbacks require gateway confirmation',async t=>{
 const f=await fixture(t),o=await f.order(),s=await f.start(o),id=s.body.transactionId;
 const result=await f.ipn({tran_id:id,status:'VALID'},'success');
 assert.equal(result.status,303);assert.equal(result.location,'/#payment/'+o.body.id);
 assert.equal(f.db.prepare('SELECT status FROM payments WHERE order_id=?').get(o.body.id).status,'pending');
 f.gateway.tx.get(id).value.status='FAILED';assert.equal((await f.ipn({tran_id:id,status:'FAILED'},'fail')).status,303);
 assert.equal(f.db.prepare('SELECT status FROM payments WHERE order_id=?').get(o.body.id).status,'failed');
 const retry=await f.start(o);assert.notEqual(retry.body.transactionId,id);
 f.gateway.tx.get(retry.body.transactionId).value.status='CANCELLED';await f.ipn({tran_id:retry.body.transactionId,status:'CANCELLED'},'cancel');
 assert.equal(f.db.prepare('SELECT status FROM payments WHERE order_id=?').get(o.body.id).status,'cancelled');
});
test('invalid transaction, validation ID, amount, currency and bank reuse are rejected',async t=>{
 const f=await fixture(t);
 assert.equal((await f.ipn({tran_id:'NONEXISTENT',val_id:'bogus',status:'VALID'})).status,404);assert.equal(f.gateway.calls.length,0);
 for(const mismatch of [{tran_id:'WRONG'},{amount:'0.01'},{currency:'USD'},{currency_type:'USD'},{currency_amount:'1'},{store_id:'other-merchant'},{status:'INVALID_TRANSACTION'}]){
  const o=await f.order(),s=await f.start(o),id=s.body.transactionId,v=f.gateway.valid(id,mismatch);
  assert.equal((await f.ipn({tran_id:id,val_id:v.val_id,status:'VALID'})).status,422);
  assert.notEqual(f.db.prepare('SELECT status FROM payments WHERE order_id=?').get(o.body.id).status,'paid');
 }
 const o=await f.order(),s=await f.start(o),id=s.body.transactionId,v=f.gateway.valid(id);
 await f.ipn({tran_id:id,val_id:v.val_id,status:'VALID'});
 const o2=await f.order(),s2=await f.start(o2),id2=s2.body.transactionId,v2=f.gateway.valid(id2,{bank_tran_id:v.bank_tran_id});
 assert.equal((await f.ipn({tran_id:id2,val_id:v2.val_id,status:'VALID'})).status,422);
});
test('uncertain session creation is never repeated; later IPN can still settle the original attempt',async t=>{
 const f=await fixture(t),o=await f.order();f.gateway.failSession('timeout');
 assert.equal((await f.start(o)).status,503);
 const a=f.db.prepare('SELECT * FROM payment_attempts').get();assert.equal(a.state,'unknown');
 assert.equal((await f.start(o)).body.transactionId,a.id);
 assert.equal(f.gateway.calls.filter(c=>c.path==='/gwprocess/v4/api.php').length,1);
 const v=f.gateway.valid(a.id);await f.ipn({tran_id:a.id,val_id:v.val_id,status:'VALID'});
 assert.equal(f.db.prepare('SELECT status FROM payments WHERE order_id=?').get(o.body.id).status,'paid');
});
test('durable notification retry survives a gateway outage and a later worker instance',async t=>{
 const f=await fixture(t),o=await f.order(),s=await f.start(o),id=s.body.transactionId,v=f.gateway.valid(id);
 f.gateway.failValidation(true);assert.equal((await f.ipn({tran_id:id,val_id:v.val_id,status:'VALID'})).status,503);
 assert.equal(f.db.prepare('SELECT state FROM payment_notifications').get().state,'queued');
 f.gateway.failValidation(false);f.db.prepare('UPDATE payment_notifications SET next_try_at=0').run();
 const {createPayments}=await import('../lib/payments.mjs');
 await createPayments(f.db,{env:f.env,fetch:f.gateway.fetch}).sweep();
 assert.equal(f.db.prepare('SELECT state FROM payment_notifications').get().state,'processed');
 assert.equal(f.db.prepare('SELECT status FROM payments').get().status,'paid');
});
test('reconciliation finds a missed IPN and delayed success cannot revive a cancelled order',async t=>{
 const f=await fixture(t),o=await f.order(),s=await f.start(o),id=s.body.transactionId;
 const a=await f.owner();await f.call('/api/admin/orders/'+o.body.id,'PATCH',{status:'cancelled'},a.headers);
 assert.equal(f.db.prepare('SELECT quantity FROM inventory WHERE product_id=1').get().quantity,10);
 f.gateway.valid(id);f.db.prepare('UPDATE payment_attempts SET next_check_at=0').run();await f.payments.sweep();
 assert.equal(f.db.prepare('SELECT status FROM payments').get().status,'review-required');
 assert.equal(f.db.prepare('SELECT status FROM orders').get().status,'cancelled');
 assert.equal(f.db.prepare('SELECT quantity FROM inventory WHERE product_id=1').get().quantity,10);
});
test('late success from two attempts is held for review, never double fulfilled',async t=>{
 const f=await fixture(t),o=await f.order(),s=await f.start(o),first=s.body.transactionId;
 f.gateway.tx.get(first).value.status='FAILED';await f.ipn({tran_id:first,status:'FAILED'});
 const second=(await f.start(o)).body.transactionId;
 for(const id of [second,first]){const v=f.gateway.valid(id);await f.ipn({tran_id:id,val_id:v.val_id,status:'VALID'})}
 assert.equal(f.db.prepare('SELECT status FROM payments').get().status,'review-required');
 assert.equal(f.db.prepare('SELECT quantity FROM inventory WHERE product_id=1').get().quantity,9);
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM orders').get().n,1);
});
test('risk flags hold fulfilment until password-confirmed owner review',async t=>{
 const f=await fixture(t),o=await f.order(),s=await f.start(o),id=s.body.transactionId,v=f.gateway.valid(id,{risk_level:'1'});
 await f.ipn({tran_id:id,val_id:v.val_id,status:'VALID'});const a=await f.owner();
 assert.equal((await f.call('/api/admin/orders/'+o.body.id,'PATCH',{deliveryStatus:'processing'},a.headers)).status,409);
 const input={password:'wrong',note:'Customer independently verified',confirm:true};
 assert.equal((await f.call('/api/admin/payments/'+id+'/review','POST',input,a.headers)).status,401);
 input.password=a.password;assert.equal((await f.call('/api/admin/payments/'+id+'/review','POST',input,a.headers)).body.paymentStatus,'paid');
 v.status='VALIDATED';await f.ipn({tran_id:id,val_id:v.val_id,status:'VALIDATED'});
 assert.equal(f.db.prepare('SELECT status FROM payments').get().status,'paid');
 assert.equal((await f.call('/api/admin/orders/'+o.body.id,'PATCH',{deliveryStatus:'processing'},a.headers)).status,200);
});
test('refunds require owner authentication, enforce remaining amount and confirm completion remotely',async t=>{
 const f=await fixture(t),o=await f.order(),s=await f.start(o),id=s.body.transactionId,v=f.gateway.valid(id);
 await f.ipn({tran_id:id,val_id:v.val_id,status:'VALID'});const a=await f.owner();
 const route='/api/admin/payments/'+id+'/refund',key=randomUUID(),data={amount:'100.00',reason:'Customer requested partial refund',confirm:true,password:a.password};
 assert.equal((await f.call(route,'POST',data,{'Idempotency-Key':key})).status,401);
 assert.equal((await f.call(route,'POST',{...data,password:'wrong'},{...a.headers,'Idempotency-Key':key})).status,401);
 assert.equal((await f.call(route,'POST',{...data,amount:'2600.01'},{...a.headers,'Idempotency-Key':key})).status,409);
 const r=await f.call(route,'POST',data,{...a.headers,'Idempotency-Key':key});assert.equal(r.status,200);assert.equal(r.body.state,'processing');
 const repeated=await f.call(route,'POST',data,{...a.headers,'Idempotency-Key':key});assert.equal(repeated.body.id,r.body.id);
 assert.equal(f.gateway.calls.filter(x=>x.params.refund_amount).length,1);
 assert.equal(f.db.prepare('SELECT status FROM payments').get().status,'paid');assert.equal(f.db.prepare('SELECT refunded_minor FROM payments').get().refunded_minor,0);
 const remote=[...f.gateway.refunds.values()][0];remote.status='refunded';
 for(let i=0;i<2;i++)assert.equal((await f.call('/api/admin/refunds/'+r.body.id+'/check','POST',{},a.headers)).status,200);
 assert.equal(f.db.prepare('SELECT refunded_minor FROM payments').get().refunded_minor,10000);
 assert.equal((await f.call('/api/admin/overview','GET',undefined,a.headers)).body.revenue,2500);
 const second=await f.call(route,'POST',{...data,amount:'2500.00'},{...a.headers,'Idempotency-Key':randomUUID()});assert.equal(second.status,200);
 for(const remote of f.gateway.refunds.values())remote.status='refunded';
 await f.call('/api/admin/refunds/'+second.body.id+'/check','POST',{},a.headers);
 assert.equal(f.db.prepare('SELECT status FROM payments').get().status,'refunded');
 await f.ipn({tran_id:id,val_id:v.val_id,status:'VALIDATED'});assert.equal(f.db.prepare('SELECT status FROM payments').get().status,'refunded');
 assert.equal(f.db.prepare('SELECT delivery_status FROM orders').get().delivery_status,'pending');
 assert.throws(()=>f.db.exec('DELETE FROM payment_log'));
});
test('ambiguous refund response is reserved and cannot be resent with another request ID',async t=>{
 const f=await fixture(t),o=await f.order(),s=await f.start(o),id=s.body.transactionId,v=f.gateway.valid(id);
 await f.ipn({tran_id:id,val_id:v.val_id,status:'VALID'});const a=await f.owner();f.gateway.failRefund(true);
 const data={amount:'100.00',reason:'Test uncertain refund result',confirm:true,password:a.password},route='/api/admin/payments/'+id+'/refund',key=randomUUID();
 assert.equal((await f.call(route,'POST',data,{...a.headers,'Idempotency-Key':key})).status,503);
 assert.equal((await f.call(route,'POST',data,{...a.headers,'Idempotency-Key':key})).body.state,'unknown');
 assert.equal((await f.call(route,'POST',data,{...a.headers,'Idempotency-Key':randomUUID()})).status,409);
 assert.equal(f.gateway.calls.filter(x=>x.params.refund_amount).length,1);
 assert.equal(f.db.prepare('SELECT refunded_minor FROM payments').get().refunded_minor,0);
});
test('gateway secrets and banking fields never appear in public/static responses or payment logs',async t=>{
 const f=await fixture(t),o=await f.order(),s=await f.start(o),id=s.body.transactionId,v=f.gateway.valid(id,{card_no:'DO_NOT_SAVE',card_issuer:'DO_NOT_SAVE'});
 await f.ipn({tran_id:id,val_id:v.val_id,status:'VALID'});
 for(const route of ['/api/payments/config','/api/catalog','/.env','/lib/sslcommerz.mjs']){
  const result=JSON.stringify((await f.call(route)).body);assert.ok(!result.includes(f.env.SSLCOMMERZ_STORE_PASSWORD));assert.ok(!result.includes(f.env.SSLCOMMERZ_STORE_ID));
 }
 const rows=JSON.stringify(f.db.prepare('SELECT * FROM payment_log').all());assert.ok(!rows.includes('DO_NOT_SAVE'));assert.ok(!rows.includes(f.env.SSLCOMMERZ_STORE_PASSWORD));
 assert.equal((await f.call('/api/admin/payments/'+id+'/verify','POST',{})).status,401);
 assert.equal((await f.call('/api/admin/refunds/fake/check','POST',{})).status,401);
});
test('untrusted checkout URLs are held as uncertain and callback CSRF exemptions are narrowly scoped',async t=>{
 const f=await fixture(t),o=await f.order();f.gateway.unsafe(true);
 assert.equal((await f.start(o)).status,503);
 assert.equal(f.db.prepare('SELECT state FROM payment_attempts').get().state,'unknown');
 assert.equal((await f.call('/api/admin/settings','PATCH',{deliveryFee:1},{Origin:'https://sandbox.sslcommerz.com'})).status,403);
 assert.equal((await f.call('/api/payments/sslcommerz/ipn','POST',{tran_id:'anything'})).status,415);
 const r=await fetch(f.base+'/api/payments/sslcommerz/ipn',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'tran_id=first&tran_id=second'});
 assert.equal(r.status,400);
 const live={...f.env,SSLCOMMERZ_MODE:'live',SSLCOMMERZ_LIVE_APPROVED:'true'};
 assert.equal(gatewayConfig(live).configured,false);
 assert.equal(gatewayConfig({...live,NODE_ENV:'production',ABUZ14_ORIGIN:live.SSLCOMMERZ_PUBLIC_ORIGIN}).enabled,true);
});
test('refund status must match the original bank and transaction before completion',async t=>{
 const f=await fixture(t),o=await f.order(),s=await f.start(o),id=s.body.transactionId,v=f.gateway.valid(id);
 await f.ipn({tran_id:id,val_id:v.val_id,status:'VALID'});const a=await f.owner();
 const r=await f.call('/api/admin/payments/'+id+'/refund','POST',{amount:'100',reason:'Customer return request',confirm:true,password:a.password},{...a.headers,'Idempotency-Key':randomUUID()});
 const remote=[...f.gateway.refunds.values()][0];remote.status='refunded';remote.bank_tran_id='DIFFERENT-BANK-TRANSACTION';
 assert.equal((await f.call('/api/admin/refunds/'+r.body.id+'/check','POST',{},a.headers)).status,503);
 assert.equal(f.db.prepare('SELECT refunded_minor FROM payments').get().refunded_minor,0);
 assert.equal(f.db.prepare('SELECT state FROM payment_refunds').get().state,'processing');
});
test('payment migration preserves existing offline orders, payments and historical totals',async t=>{
 const {DatabaseSync}=await import('node:sqlite'),{openDatabase,sha,root}=await import('../lib/database.mjs');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'abuz-upgrade-')),filename=path.join(dir,'old.sqlite');
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const old=new DatabaseSync(filename);old.exec('PRAGMA foreign_keys=ON;CREATE TABLE schema_migrations(version TEXT PRIMARY KEY,checksum TEXT NOT NULL,applied_at TEXT NOT NULL) STRICT');
 for(const name of ['001_shop.sql','002_admin.sql']){const sql=await fs.readFile(path.join(root,'migrations',name),'utf8');old.exec(sql);old.prepare('INSERT INTO schema_migrations VALUES(?,?,?)').run(name,sha(sql),new Date().toISOString())}
 old.prepare('INSERT INTO customers VALUES(?,?,?,?)').run('original-customer','Historic test record','01700000000',new Date().toISOString());
 old.prepare("INSERT INTO orders(id,customer_id,access_hash,request_hash,payload_hash,customer_name,phone,address,subtotal_minor,discount_minor,delivery_minor,total_minor,delivery_unconfirmed,created_at,updated_at) VALUES('original-order','original-customer','access','request','payload','Historic test record','01700000000','Historic delivery',250000,0,10000,260000,0,?,?)").run(new Date().toISOString(),new Date().toISOString());
 old.prepare("INSERT INTO payments VALUES('original-payment','original-order','confirm-with-shop','paid',260000,'historic-reference',?)").run(new Date().toISOString());old.close();
 const {db}=openDatabase(filename);
 try{
  const p=db.prepare('SELECT * FROM payments').get();assert.equal(p.status,'paid');assert.equal(p.reference,'historic-reference');assert.equal(p.amount_minor,260000);
  assert.equal(db.prepare('SELECT total_minor FROM orders').get().total_minor,260000);assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
  assert.throws(()=>db.exec("UPDATE payments SET amount_minor=1"));assert.throws(()=>db.exec("UPDATE orders SET currency='USD'"));
  assert.equal(db.prepare('SELECT count(*) AS n FROM payment_attempts').get().n,0);
 }finally{db.close()}
});
