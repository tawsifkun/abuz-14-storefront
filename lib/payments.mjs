import {randomBytes} from 'node:crypto';
import {AppError,sha,now,transaction} from './database.mjs';
import {customerOrder,readOrder} from './shop.mjs';
import {reauthenticate} from './auth.mjs';
import {gatewayConfig,createGateway,GatewayError,minorAmount,decimal,checkoutURL} from './sslcommerz.mjs';

const uid=prefix=>prefix+randomBytes(12).toString('hex');
function requestKey(key){if(typeof key!=='string'||!/^[-\w]{16,100}$/.test(key))throw new AppError('A unique request ID is required');return sha(key)}
function identifier(value,max=80){return typeof value==='string'&&value.length>0&&value.length<=max&&!/[\s\x00-\x1f]/.test(value)}
export function createPayments(db,options={}){
 const config=gatewayConfig(options.env),gateway=createGateway(config,options.fetch);
 const attempt=id=>db.prepare('SELECT * FROM payment_attempts WHERE id=?').get(id);
 const refunds=id=>db.prepare('SELECT * FROM payment_refunds WHERE attempt_id=? ORDER BY created_at').all(id);
 function log(id,event,code,refundId=null,adminId=null){
  db.prepare('INSERT INTO payment_log(attempt_id,refund_id,event,code,admin_id,created_at) VALUES(?,?,?,?,?,?)').run(id,event==='refund'?refundId:null,event,code,adminId,now());
 }
 function audit(admin,action,target){db.prepare('INSERT INTO admin_audit(admin_id,action,target,created_at) VALUES(?,?,?,?)').run(admin.id,action,target,now())}
 function enabled(){if(!config.enabled)throw new AppError('Online payments are not available yet. Please confirm payment with the shop.',503)}
 function sameMerchant(a){if(!config.configured||a.mode!==config.mode||a.store_hash!==config.storeHash)throw new GatewayError('MERCHANT_CONFIGURATION_MISMATCH')}
 function history(orderId,status,reference=null,hold=null){
  const p=db.prepare('SELECT * FROM payments WHERE order_id=?').get(orderId);
  db.prepare('UPDATE payments SET status=?,reference=coalesce(?,reference),hold_reason=?,updated_at=? WHERE order_id=?').run(status,reference,hold,now(),orderId);
  if(p.status!==status)db.prepare("INSERT INTO order_status_history(order_id,field,old_value,new_value,note,created_at) VALUES(?,'payment_status',?,?,?,?)").run(orderId,p.status,status,'SSLCOMMERZ server verification',now());
 }
 function syncCaptured(orderId){
  const order=db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
  const captured=db.prepare("SELECT a.*,coalesce((SELECT sum(r.amount_minor) FROM payment_refunds r WHERE r.attempt_id=a.id AND r.state='refunded'),0) AS refunded FROM payment_attempts a WHERE a.order_id=? AND a.captured=1 ORDER BY a.created_at").all(orderId);
  if(!captured.length)return;
  const refunded=captured.reduce((n,a)=>n+a.refunded,0),remaining=captured.filter(a=>a.amount_minor>a.refunded);
  db.prepare('UPDATE payments SET refunded_minor=? WHERE order_id=?').run(refunded,orderId);
  if(!remaining.length){history(orderId,'refunded');return}
  const hold=order.status==='cancelled'?'Payment received for a cancelled order; refund review required':
   remaining.length>1?'More than one payment received; refund review required':
   remaining.some(a=>a.review_reason)?'Payment requires owner verification':null;
  history(orderId,hold?'review-required':'paid',remaining[0].id,hold);
 }
 function verifyIdentity(a,value){
  if(value.tran_id!==a.id)throw new GatewayError('TRANSACTION_MISMATCH',false);
  if(minorAmount(value.amount)!==a.amount_minor)throw new GatewayError('AMOUNT_MISMATCH',false);
  if(value.currency!==a.currency||(value.currency_type&&value.currency_type!==a.currency))throw new GatewayError('CURRENCY_MISMATCH',false);
  if(value.currency_amount!==undefined&&value.currency_amount!==''&&minorAmount(value.currency_amount)!==a.amount_minor)throw new GatewayError('CURRENCY_AMOUNT_MISMATCH',false);
  if(value.store_id&&value.store_id!==config.storeId)throw new GatewayError('STORE_MISMATCH',false);
 }
 async function validate(a,valId){
  if(!identifier(valId,80))throw new GatewayError('INVALID_VALIDATION_ID',false);
  const value=await gateway.validate(valId);
  if(value.APIConnect&&value.APIConnect!=='DONE')throw new GatewayError('VALIDATION_UNAVAILABLE');
  if(!['VALID','VALIDATED'].includes(value.status))throw new GatewayError('VALIDATION_REJECTED',false);
  verifyIdentity(a,value);
  if(value.val_id!==valId||!identifier(value.bank_tran_id))throw new GatewayError('VALIDATION_IDENTITY_MISMATCH',false);
  transaction(db,()=>{
   const current=attempt(a.id);
   if(current.captured){
    if(current.validation_id!==valId||current.bank_transaction_id!==value.bank_tran_id)throw new GatewayError('SETTLED_IDENTITY_MISMATCH',false);
    return; // Includes repeated VALIDATED callbacks after a refund or owner risk review.
   }
   const reused=db.prepare('SELECT id FROM payment_attempts WHERE validation_id=? OR bank_transaction_id=?').get(valId,value.bank_tran_id);
   if(reused&&reused.id!==a.id)throw new GatewayError('TRANSACTION_REUSED',false);
   const safe=String(value.risk_level)==='0';
   db.prepare('UPDATE payment_attempts SET captured=1,state=?,validation_id=?,bank_transaction_id=?,risk_level=?,review_reason=?,updated_at=?,next_check_at=? WHERE id=?')
    .run(safe?'paid':'review-required',valId,value.bank_tran_id,safe?0:1,safe?null:'risk',now(),Number.MAX_SAFE_INTEGER,a.id);
   syncCaptured(a.order_id);log(a.id,'validation',safe?'VERIFIED':'RISK_REVIEW');
  });
 }
 async function reconcile(id,valId=null){
  const a=attempt(id);if(!a)throw new AppError('Payment not found',404);sameMerchant(a);
  if(valId){await validate(a,valId);return}
  if(a.captured)return;
  const value=await gateway.query(a.id);
  if(value.APIConnect!=='DONE'||!Array.isArray(value.element))throw new GatewayError('QUERY_UNAVAILABLE');
  const rows=value.element.filter(x=>x.tran_id===a.id);
  if(value.element.length&&!rows.length)throw new GatewayError('QUERY_TRANSACTION_MISMATCH',false);
  const success=rows.filter(x=>['VALID','VALIDATED'].includes(x.status));
  if(success.length){for(const row of success)await validate(a,row.val_id);return}
  // Only an authenticated gateway query can mark failure/cancellation, never a redirect.
  const result=rows.find(x=>['FAILED','CANCELLED','CANCEL'].includes(x.status));
  if(!result)return;
  verifyIdentity(a,result);
  transaction(db,()=>{
   if(attempt(id).captured)return;
   const state=result.status==='FAILED'?'failed':'cancelled';
   db.prepare('UPDATE payment_attempts SET state=?,updated_at=? WHERE id=?').run(state,now(),id);
   const p=db.prepare('SELECT * FROM payments WHERE order_id=?').get(a.order_id);
   const other=db.prepare("SELECT 1 FROM payment_attempts WHERE order_id=? AND id!=? AND (captured=1 OR state IN('creating','pending','unknown'))").get(a.order_id,id);
   if(!other&&!['paid','refunded','review-required'].includes(p.status))history(a.order_id,state);
   if(a.state!==state)log(id,'verification',state.toUpperCase());
  });
 }
 function sessionView(a){return {transactionId:a.id,status:a.state,gatewayUrl:a.state==='pending'?a.gateway_url:null,mode:a.mode}}
 async function session(orderId,token,key){
  enabled();customerOrder(db,orderId,token);const hash=requestKey(key);
  const record=transaction(db,()=>{
   const order=db.prepare('SELECT o.*,p.method,p.status AS payment_status FROM orders o JOIN payments p ON p.order_id=o.id WHERE o.id=?').get(orderId);
   if(order.method!=='sslcommerz'||order.status==='cancelled'||['paid','refunded','review-required'].includes(order.payment_status))throw new AppError('This order cannot start a new payment',409);
   if(order.delivery_unconfirmed)throw new AppError('The shop must confirm the delivery fee before online payment',409);
   if(order.total_minor<1000||order.total_minor>50000000)throw new AppError('Online payment supports totals from ৳10 to ৳500,000',409);
   const old=db.prepare('SELECT * FROM payment_attempts WHERE order_id=? AND request_hash=?').get(orderId,hash);
   const open=db.prepare("SELECT * FROM payment_attempts WHERE order_id=? AND state IN('creating','pending','unknown')").get(orderId);
   if(old||open)return {a:old||open,created:false};
   const id=uid('ABU'),date=now();
   db.prepare("INSERT INTO payment_attempts(id,order_id,request_hash,mode,store_hash,amount_minor,currency,state,created_at,updated_at,next_check_at) VALUES(?,?,?,?,?,?,?,'creating',?,?,?)")
    .run(id,orderId,hash,config.mode,config.storeHash,order.total_minor,order.currency,date,date,Date.now()+60000);
   history(orderId,'pending');log(id,'session','CREATING');
   return {a:attempt(id),created:true,order};
  });
  if(!record.created){sameMerchant(record.a);return sessionView(record.a)}
  const {a,order}=record;
  const items=db.prepare('SELECT product_name,quantity FROM order_items WHERE order_id=?').all(orderId);
  const endpoint=kind=>config.origin+'/api/payments/sslcommerz/'+kind;
  try{
   const value=await gateway.session({
    total_amount:decimal(a.amount_minor),currency:a.currency,tran_id:a.id,
    success_url:endpoint('success'),fail_url:endpoint('fail'),cancel_url:endpoint('cancel'),ipn_url:endpoint('ipn'),
    cus_name:order.customer_name.slice(0,50),cus_email:order.contact_email,cus_phone:order.phone,
    cus_add1:order.address.slice(0,50),cus_add2:order.address.slice(50,100),cus_city:order.delivery_city,cus_postcode:order.delivery_postcode,cus_country:'Bangladesh',
    shipping_method:'YES',ship_name:order.customer_name.slice(0,50),ship_add1:order.address.slice(0,50),ship_add2:order.address.slice(50,100),
    ship_city:order.delivery_city,ship_postcode:order.delivery_postcode,ship_country:'Bangladesh',
    num_of_item:String(items.reduce((n,x)=>n+x.quantity,0)),product_name:items.map(x=>x.product_name).join(', ').slice(0,255),
    product_category:'Flowers and gifts',product_profile:'physical-goods',emi_option:'0',value_a:orderId
    // Omit multi_card_name: expose all channels activated by this merchant, including Visa/Mastercard/bKash.
   });
   if(value.status==='FAILED'){
    transaction(db,()=>{if(attempt(a.id).state!=='creating')return;db.prepare("UPDATE payment_attempts SET state='failed',updated_at=? WHERE id=?").run(now(),a.id);history(orderId,'failed');log(a.id,'session','REJECTED')});
    throw new GatewayError('SESSION_REJECTED',false);
   }
   if(value.status!=='SUCCESS'||!identifier(value.sessionkey,100))throw new GatewayError('SESSION_RESPONSE_INVALID');
   const url=checkoutURL(value.GatewayPageURL,config);
   transaction(db,()=>{
    // An IPN may have arrived while initiation was in flight. Never downgrade it.
    db.prepare("UPDATE payment_attempts SET session_key=?,gateway_url=?,state=CASE WHEN state='creating' THEN 'pending' ELSE state END,updated_at=? WHERE id=?").run(value.sessionkey,url,now(),a.id);
    log(a.id,'session','READY');
   });
   return sessionView(attempt(a.id));
  }catch(error){
   transaction(db,()=>{db.prepare("UPDATE payment_attempts SET state='unknown',updated_at=? WHERE id=? AND state='creating'").run(now(),a.id);log(a.id,'session',error instanceof GatewayError?error.code:'SESSION_UNCERTAIN')});
   throw error;
  }
 }
 async function processNotification(id){
  const event=db.prepare('SELECT * FROM payment_notifications WHERE id=?').get(id);if(!event||event.state!=='queued')return;
  // A durable lease stops concurrent callbacks/workers; a crashed lease can be reclaimed.
  if(!db.prepare("UPDATE payment_notifications SET next_try_at=? WHERE id=? AND state='queued' AND next_try_at<=?").run(Date.now()+60000,id,Date.now()).changes)return;
  try{
   await reconcile(event.attempt_id,event.validation_id);
   db.prepare("UPDATE payment_notifications SET state='processed',processed_at=?,last_code=NULL WHERE id=?").run(now(),id);
  }catch(error){
   const permanent=error instanceof GatewayError&&!error.retryable;
   db.prepare('UPDATE payment_notifications SET state=?,retries=retries+1,next_try_at=?,last_code=? WHERE id=?').run(permanent?'rejected':'queued',Date.now()+Math.min(3600000,30000*2**Math.min(event.retries,7)),error instanceof GatewayError?error.code:'VERIFICATION_RETRY',id);
   log(event.attempt_id,'notification',error instanceof GatewayError?error.code:'VERIFICATION_RETRY');throw error;
  }
 }
 async function notification(fields,source){
  if(!identifier(fields.tran_id,30))throw new AppError('Invalid transaction ID');
  const a=attempt(fields.tran_id);if(!a)throw new AppError('Payment not found',404);sameMerchant(a);
  const val=fields.val_id||null;if(val&&!identifier(val,80))throw new AppError('Invalid validation ID');
  const status=['VALID','VALIDATED','FAILED','CANCELLED','CANCEL','PENDING'].includes(fields.status)?fields.status:'UNKNOWN';
  const key=sha(JSON.stringify([a.id,val,status]));
  db.prepare('INSERT OR IGNORE INTO payment_notifications(event_key,attempt_id,validation_id,observed_status,source,next_try_at,created_at) VALUES(?,?,?,?,?,?,?)')
   .run(key,a.id,val,status,source,Date.now(),now());
  const row=db.prepare('SELECT * FROM payment_notifications WHERE event_key=?').get(key);
  if(row.state==='rejected')throw new GatewayError('NOTIFICATION_REJECTED',false);
  await processNotification(row.id);
  return {orderId:a.order_id};
 }
 function list(orderId){
  return db.prepare('SELECT id,mode,amount_minor,state,captured,review_reason,created_at FROM payment_attempts WHERE order_id=? ORDER BY created_at DESC').all(orderId)
   .map(a=>({...a,refunds:refunds(a.id).map(({id,amount_minor,state,reason,refund_reference})=>({id,amount_minor,state,reason,refund_reference}))}));
 }
 async function refund(id,input,key,admin){
  reauthenticate(db,admin,input.password);
  if(!config.refunds)throw new AppError('Gateway refunds are not enabled for this merchant',409);
  const a=attempt(id);if(!a)throw new AppError('Payment not found',404);sameMerchant(a);
  const amount=minorAmount(input.amount),reason=typeof input.reason==='string'?input.reason.trim():'',hash=requestKey(key);
  if(!amount||reason.length<5||reason.length>255||input.confirm!==true)throw new AppError('Confirm the refund amount and provide a reason');
  const record=transaction(db,()=>{
   const old=db.prepare('SELECT * FROM payment_refunds WHERE attempt_id=? AND request_hash=?').get(id,hash);
   if(old){if(old.amount_minor!==amount||old.reason!==reason)throw new AppError('This refund request ID was already used',409);return {row:old,created:false}}
   const current=attempt(id);if(!current.captured||!current.bank_transaction_id)throw new AppError('Only a verified payment can be refunded',409);
   const reserved=db.prepare("SELECT coalesce(sum(amount_minor),0) AS total FROM payment_refunds WHERE attempt_id=? AND state NOT IN('failed','cancelled')").get(id).total;
   if(reserved+amount>current.amount_minor)throw new AppError('Refund exceeds the remaining paid amount',409);
   if(db.prepare("SELECT 1 FROM payment_refunds WHERE attempt_id=? AND state IN('requesting','processing','unknown')").get(id))throw new AppError('A refund is already being checked. Do not submit another one.',409);
   const refundId=uid('REF'),date=now();
   db.prepare("INSERT INTO payment_refunds(id,attempt_id,request_hash,amount_minor,reason,admin_id,state,created_at,updated_at,next_check_at) VALUES(?,?,?,?,?,?,'requesting',?,?,?)").run(refundId,id,hash,amount,reason,admin.id,date,date,Date.now()+60000);
   log(id,'refund','REQUESTED',refundId,admin.id);audit(admin,'payment.refund-request',refundId);
   return {row:db.prepare('SELECT * FROM payment_refunds WHERE id=?').get(refundId),created:true};
  });
  if(!record.created)return {id:record.row.id,state:record.row.state};
  const r=record.row;
  try{
   const value=await gateway.refund({bank_tran_id:a.bank_transaction_id,refund_trans_id:r.id,refund_amount:decimal(amount),refund_remarks:reason,refe_id:r.id});
   if(value.APIConnect!=='DONE'||value.bank_tran_id!==a.bank_transaction_id||value.trans_id!==a.id)throw new GatewayError('REFUND_IDENTITY_UNCERTAIN');
   if(!['success','processing','failed'].includes(value.status)||(['success','processing'].includes(value.status)&&!identifier(value.refund_ref_id,80)))throw new GatewayError('REFUND_RESPONSE_UNCERTAIN');
   const state=value.status==='failed'?'failed':'processing';
   transaction(db,()=>{db.prepare('UPDATE payment_refunds SET state=?,refund_reference=?,updated_at=? WHERE id=?').run(state,value.refund_ref_id||null,now(),r.id);log(a.id,'refund',state.toUpperCase(),r.id,admin.id)});
   return {id:r.id,state};
  }catch(error){
   transaction(db,()=>{db.prepare("UPDATE payment_refunds SET state='unknown',updated_at=? WHERE id=? AND state='requesting'").run(now(),r.id);log(a.id,'refund','UNCERTAIN_DO_NOT_RESUBMIT',r.id,admin.id)});
   throw new AppError('The refund result is uncertain. It is saved for review; do not submit it again. Check the merchant portal or contact SSLCOMMERZ.',503);
  }
 }
 async function checkRefund(id){
  const r=db.prepare('SELECT * FROM payment_refunds WHERE id=?').get(id);
  if(!r)throw new AppError('Refund not found',404);
  if(['refunded','failed','cancelled'].includes(r.state))return {id,state:r.state};
  if(!r.refund_reference)throw new AppError('Refund confirmation is missing. Check the SSLCOMMERZ merchant portal; no new refund will be sent.',409);
  const a=attempt(r.attempt_id);sameMerchant(a);
  const value=await gateway.refundStatus(r.refund_reference);
  if(value.APIConnect!=='DONE'||value.refund_ref_id!==r.refund_reference||value.bank_tran_id!==a.bank_transaction_id||value.tran_id!==a.id)throw new GatewayError('REFUND_QUERY_MISMATCH');
  if(!['refunded','processing','cancelled'].includes(value.status))throw new GatewayError('REFUND_QUERY_UNCERTAIN');
  transaction(db,()=>{
   const current=db.prepare('SELECT state FROM payment_refunds WHERE id=?').get(id);
   if(['refunded','failed','cancelled'].includes(current.state))return;
   db.prepare('UPDATE payment_refunds SET state=?,updated_at=?,next_check_at=? WHERE id=?').run(value.status,now(),Date.now()+60000,id);
   if(current.state!==value.status)log(a.id,'refund',value.status.toUpperCase(),id,r.admin_id);
   syncCaptured(a.order_id);
  });
  return {id,state:value.status};
 }
 function approveRisk(id,input,admin){
  reauthenticate(db,admin,input.password);
  if(typeof input.note!=='string'||input.note.trim().length<12||input.note.length>300||input.confirm!==true)throw new AppError('Confirm customer verification and explain the review');
  return transaction(db,()=>{
   const a=attempt(id);if(!a||!a.captured||a.review_reason!=='risk')throw new AppError('This payment is not awaiting customer verification',409);
   const order=db.prepare('SELECT * FROM orders WHERE id=?').get(a.order_id);
   if(order.status==='cancelled')throw new AppError('Review a refund for this cancelled order',409);
   db.prepare("UPDATE payment_attempts SET state='paid',review_reason=NULL,updated_at=? WHERE id=?").run(now(),id);
   db.prepare('INSERT INTO admin_audit(admin_id,action,target,details,created_at) VALUES(?,?,?,?,?)').run(admin.id,'payment.risk-reviewed',id,input.note.trim(),now());
   log(id,'review','OWNER_VERIFIED',null,admin.id);syncCaptured(a.order_id);return readOrder(db,a.order_id);
  });
 }
 let running;
 async function work(){
  if(!config.configured)return;
  for(const event of db.prepare("SELECT id FROM payment_notifications WHERE state='queued' AND next_try_at<=? ORDER BY next_try_at LIMIT 10").all(Date.now())){
   try{await processNotification(event.id)}catch{}
  }
  for(const a of db.prepare('SELECT * FROM payment_attempts WHERE captured=0 AND next_check_at<=? ORDER BY next_check_at LIMIT 10').all(Date.now())){
   const delay=Math.min(3600000,60000*2**Math.min(a.check_count,6));
   if(!db.prepare('UPDATE payment_attempts SET next_check_at=?,check_count=check_count+1 WHERE id=? AND next_check_at<=?').run(Date.now()+delay,a.id,Date.now()).changes)continue;
   // Creating after a crash is ambiguous: query the original transaction, never re-initiate.
   try{await reconcile(a.id)}catch(error){log(a.id,'reconciliation',error instanceof GatewayError?error.code:'RETRY')}
  }
  for(const r of db.prepare("SELECT id FROM payment_refunds WHERE state IN('requesting','processing','unknown') AND refund_reference IS NOT NULL AND next_check_at<=? LIMIT 10").all(Date.now())){
   if(!db.prepare('UPDATE payment_refunds SET next_check_at=? WHERE id=? AND next_check_at<=?').run(Date.now()+60000,r.id,Date.now()).changes)continue;
   try{await checkRefund(r.id)}catch{log(null,'refund','QUERY_RETRY',r.id)}
  }
 }
 function sweep(){if(!running)running=work().finally(()=>{running=null});return running}
 return {config,enabled,session,notification,reconcile,refund,checkRefund,approveRisk,list,sweep,async drain(){await running},
  publicConfig:()=>({enabled:config.enabled,mode:config.mode==='live'?'live':'sandbox'})};
}
