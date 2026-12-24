import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {openDatabase} from '../lib/database.mjs';
import {createOrder,changeOrder} from '../lib/shop.mjs';
import {createNotifications,emailTemplate,saveContactMessage} from '../lib/notifications.mjs';
import {createShopServer} from '../server.mjs';
import {createAdmin} from '../lib/auth.mjs';

function setup(){const {db}=openDatabase(':memory:');db.prepare("UPDATE settings SET value='0' WHERE key='delivery_fee_minor'").run();return db}
function order(db,email='customer@example.test'){
 const input={items:[{id:1,qty:1}],customer:{name:'Flower Buyer',phone:'01700000000',address:'Test delivery address, Dhaka',instructions:'',email},paymentMethod:'confirm-with-shop'};
 const key=randomUUID(),token='order-token-'+randomUUID();
 return {input,key,token,result:createOrder(db,input,key,token)};
}
test('committed order and status events queue one notice per recipient; email content uses order snapshots',()=>{
 const db=setup();try{
  const created=order(db),id=created.result.order.id;
  assert.deepEqual(db.prepare('SELECT kind,recipient FROM notification_outbox ORDER BY kind').all().map(x=>({...x})),[{kind:'new_order',recipient:'admin'},{kind:'order_confirmation',recipient:'customer'}]);
  createOrder(db,created.input,created.key,created.token);
  assert.equal(db.prepare('SELECT count(*) AS n FROM notification_outbox').get().n,2);
  const template=emailTemplate(db,db.prepare("SELECT * FROM notification_outbox WHERE kind='order_confirmation'").get());
  assert.match(template.text,/Birthday Balloon Bloom/);assert.match(template.text,/Test delivery address, Dhaka/);assert.match(template.text,/Order ID:/);
  changeOrder(db,id,{status:'preparing'},{id:null});
  changeOrder(db,id,{deliveryStatus:'out-for-delivery'},{id:null});
  changeOrder(db,id,{deliveryStatus:'delivered'},{id:null});
  assert.deepEqual(db.prepare("SELECT kind FROM notification_outbox WHERE recipient='customer' ORDER BY id").all().map(x=>x.kind),['order_confirmation','order_processing','out_for_delivery','delivery_confirmation']);
 }finally{db.close()}
});
test('provider delivery is separate, idempotent, and uncertain outcomes are not retried',async()=>{
 const db=setup();try{
  order(db);const calls=[];
  const notifier=createNotifications(db,{env:{ABUZ14_RESEND_KEY:'isolated-test-key',ABUZ14_EMAIL_FROM:'Abu’z 14 <shop@example.test>',ABUZ14_ADMIN_EMAIL:'owner@example.test'},fetch:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({id:'provider-'+calls.length}),{status:200})}});
  assert.equal(await notifier.drain(),2);assert.equal(await notifier.drain(),0);assert.equal(calls.length,2);
  assert.equal(calls[0].url,'https://api.resend.com/emails');assert.match(calls[0].options.headers['Idempotency-Key'],/^abuz14-/);
  assert.equal(db.prepare("SELECT count(*) AS n FROM notification_outbox WHERE status='sent'").get().n,2);
  saveContactMessage(db,{name:'Visitor',email:'visitor@example.test',message:'Please call me about a birthday bouquet.'});
  const uncertain=createNotifications(db,{env:{ABUZ14_RESEND_KEY:'isolated-test-key',ABUZ14_EMAIL_FROM:'shop@example.test',ABUZ14_ADMIN_EMAIL:'owner@example.test'},fetch:async()=>{throw Error('network outcome unknown')}});
  assert.equal(await uncertain.drain(),1);assert.equal(await uncertain.drain(),0);
  assert.equal(db.prepare("SELECT status FROM notification_outbox WHERE kind='contact_message'").get().status,'uncertain');
 }finally{db.close()}
});
test('low stock and manual payment changes queue the matching alerts once',()=>{
 const db=setup();try{
  db.prepare('UPDATE inventory SET quantity=4 WHERE product_id=1').run();
  const created=order(db),id=created.result.order.id;
  db.prepare('UPDATE inventory SET quantity=2,updated_at=? WHERE product_id=1').run(new Date().toISOString());
  changeOrder(db,id,{paymentStatus:'failed'},{id:null});
  changeOrder(db,id,{paymentStatus:'pending'},{id:null});
  changeOrder(db,id,{paymentStatus:'paid',reference:'Owner-confirmed direct payment'},{id:null});
  const kinds=db.prepare('SELECT kind FROM notification_outbox ORDER BY id').all().map(x=>x.kind);
  assert.equal(kinds.filter(x=>x==='low_stock').length,1);
  assert.equal(kinds.filter(x=>x==='payment_failure').length,1);
  assert.equal(kinds.filter(x=>x==='payment_failed').length,1);
  assert.equal(kinds.filter(x=>x==='payment_confirmation').length,1);
  assert.equal(kinds.filter(x=>x==='payment_success').length,1);
 }finally{db.close()}
});
test('contact messages and notification records are private; spam submissions are rejected',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'abuz14-notify-'));
 const app=createShopServer({dbPath:path.join(directory,'shop.sqlite'),backups:false,notifications:false});
 const address=await app.start(0),base=`http://127.0.0.1:${address.port}`;
 t.after(async()=>{await app.close();await fs.rm(directory,{recursive:true,force:true})});
 const request=async(route,method='GET',body,cookie)=>{const response=await fetch(base+route,{method,headers:{'Content-Type':'application/json','X-Requested-With':'abuz14',...(cookie?{Cookie:cookie}:{})},body:body&&JSON.stringify(body)});return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')}};
 assert.equal((await request('/api/admin/contact')).status,401);
 assert.equal((await request('/api/admin/notifications')).status,401);
 assert.equal((await request('/api/contact','POST',{name:'Bot',email:'bot@example.test',message:'This should not be saved',website:'trap'})).status,400);
 const saved=await request('/api/contact','POST',{name:'Real Visitor',email:'visitor@example.test',message:'Please help me arrange flowers.'});assert.equal(saved.status,201);
 assert.equal(app.db.prepare('SELECT count(*) AS n FROM contact_messages').get().n,1);
 const password=randomBytes(24).toString('hex');createAdmin(app.db,'owner-notify',password);
 const login=await request('/api/auth/login','POST',{username:'owner-notify',password});assert.equal(login.status,200);
 const cookie=login.cookie.split(';')[0];
 assert.equal((await request('/api/admin/contact','GET',undefined,cookie)).data.messages.length,1);
 assert.equal((await request('/api/admin/notifications','GET',undefined,cookie)).data.events[0].kind,'contact_message');
});
