import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createShopServer} from '../server.mjs';
import {createAdmin} from '../lib/auth.mjs';
import {makeBackup} from '../lib/database.mjs';
const token=()=>randomBytes(32).toString('base64url');
const payload=(id=1,qty=1)=>({items:[{id,qty}],customer:{name:'Isolated test customer',phone:'01700000000',address:'Isolated test delivery address',instructions:''},paymentMethod:'confirm-with-shop'});
async function fixture(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'abuz14-database-'));
 const app=createShopServer({dbPath:path.join(dir,'shop.sqlite'),backups:false,abuse:{duplicateWindowMs:0,phoneMax:100}});
 const address=await app.start(0),base='http://127.0.0.1:'+address.port;
 t.after(async()=>{await app.close();await fs.rm(dir,{recursive:true,force:true})});
 async function request(route,method='GET',data,headers={}){
  const r=await fetch(base+route,{method,headers:{'Content-Type':'application/json','X-Requested-With':'abuz14',...headers},body:data===undefined?undefined:JSON.stringify(data)});
  const json=await r.json();return {status:r.status,json,cookie:r.headers.get('set-cookie')?.split(';')[0]};
 }
 async function admin(){
  const password=token();createAdmin(app.db,'test-owner',password);
  const login=await request('/api/auth/login','POST',{username:'test-owner',password});
  assert.equal(login.status,200);return {Cookie:login.cookie};
 }
 async function order(input=payload(),key=randomUUID(),access=token()){
  return {...await request('/api/orders','POST',input,{'Idempotency-Key':key,'X-Order-Token':access}),key,access};
 }
 return {...app,dir,request,admin,order};
}
test('real catalogue only; public APIs never return private records',async t=>{
 const f=await fixture(t),catalog=await f.request('/api/catalog');assert.equal(catalog.status,200);assert.equal(catalog.json.products.length,16);
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM orders').get().n,0);assert.equal(f.db.prepare('SELECT count(*) AS n FROM admin_users').get().n,0);
 for(const [route,method,data] of [
  ['/api/orders','GET'],['/api/checkouts','GET'],
  ['/api/admin/product','PATCH',{id:1,price:1}],['/api/admin/settings','PATCH',{deliveryFee:1}],
  ['/api/admin/coupons','GET'],['/api/admin/coupons','POST',{code:'DENY'}],
  ['/api/admin/orders/anything','PATCH',{status:'confirmed'}]
 ])assert.equal((await f.request(route,method,data)).status,401,route);
 for(const route of ['/data/shop.sqlite','/shop-data.json','/.env','/migrations/001_shop.sql','/lib/database.mjs'])assert.equal((await f.request(route)).status,404,route);
 assert.equal((await f.request('/api/catalog')).json.products[0].price,2500);
});
test('guest receipts require the matching private token and never enable list access',async t=>{
 const f=await fixture(t),a=await f.order(),b=await f.order();assert.equal(a.status,201);assert.equal(b.status,201);
 assert.equal((await f.request('/api/orders/'+a.json.id)).status,404);
 assert.equal((await f.request('/api/orders/'+a.json.id,'GET',undefined,{'X-Order-Token':b.access})).status,404);
 assert.equal((await f.request('/api/orders/'+a.json.id,'GET',undefined,{'X-Order-Token':a.access})).json.customer.name,'Isolated test customer');
 assert.equal((await f.request('/api/orders','GET',undefined,{'X-Order-Token':a.access})).status,401);
 assert.equal('access_hash' in a.json,false);assert.equal('request_hash' in a.json,false);
});
test('admin authentication, session revocation and cross-origin requests are enforced',async t=>{
 const f=await fixture(t),auth=await f.admin();
 assert.equal((await f.request('/api/orders','GET',undefined,auth)).status,200);
 assert.equal((await f.request('/api/admin/product','PATCH',{id:1,price:10},{...auth,Origin:'https://untrusted.invalid'})).status,403);
 assert.equal((await f.request('/api/auth/login','POST',{username:"' OR 1=1 --",password:'incorrect'})).status,401);
 assert.equal((await f.request('/api/admin/product','PATCH',{id:1,available:'true'},auth)).status,400);
 assert.equal((await f.request('/api/admin/product','PATCH',{id:1,price:10},auth)).status,200);
 f.db.exec('UPDATE admin_users SET enabled=0');
 assert.equal((await f.request('/api/orders','GET',undefined,auth)).status,401);
 f.db.exec('UPDATE admin_users SET enabled=1');
 f.db.exec('UPDATE admin_sessions SET expires_at=0');
 assert.equal((await f.request('/api/orders','GET',undefined,auth)).status,401);
 f.db.prepare('UPDATE admin_sessions SET expires_at=?').run(Date.now()+60000);
 assert.equal((await f.request('/api/orders','GET',undefined,auth)).status,200);
 assert.equal((await f.request('/api/admin/product','PATCH',{id:1,price:99},{...auth,'X-Requested-With':''})).status,403);
 assert.equal((await f.request('/api/auth/logout','POST',{},auth)).status,200);
 assert.equal((await f.request('/api/admin/product','PATCH',{id:1,price:20},auth)).status,401);
 assert.equal((await f.request('/api/admin/product','PATCH',{id:1,price:20})).status,401);
});
test('server controls prices, quantities, availability and payment method',async t=>{
 const f=await fixture(t),input={...payload(1,2),total:1,subtotal:1};
 const created=await f.order(input);assert.equal(created.json.total,5000);assert.equal(created.json.paymentStatus,'unpaid');
 assert.equal((await f.order(payload(1,-1))).status,400);
 assert.equal((await f.order(payload(1,1.5))).status,400);
 assert.equal((await f.order({...payload(),paymentMethod:'fake-paid'})).status,400);
 const auth=await f.admin();await f.request('/api/admin/product','PATCH',{id:1,available:false},auth);
 assert.equal((await f.order()).status,409);
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM orders').get().n,1);
});
test('idempotency persists across connections without disclosing an existing order',async t=>{
 const f=await fixture(t),first=await f.order();const retry=await f.order(payload(),first.key,first.access);
 assert.equal(retry.status,200);assert.equal(first.json.id,retry.json.id);
 assert.equal((await f.order(payload(),first.key,token())).status,404);
 assert.equal((await f.order(payload(1,2),first.key,first.access)).status,409);
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM orders').get().n,1);
 // Verify persisted uniqueness and receipt after reopening the on-disk database.
 const other=new DatabaseSync(f.dbPath);assert.equal(other.prepare('SELECT count(*) AS n FROM orders').get().n,1);
 assert.throws(()=>other.prepare('INSERT INTO orders SELECT * FROM orders LIMIT 1').run());other.close();
});
test('concurrent orders cannot oversell, and failed multi-item orders roll back',async t=>{
 const f=await fixture(t),auth=await f.admin();
 await f.request('/api/admin/product','PATCH',{id:1,stock:1},auth);
 const attempts=await Promise.all([f.order(),f.order()]);assert.deepEqual(attempts.map(x=>x.status).sort(),[201,409]);
 assert.equal(f.db.prepare('SELECT quantity FROM inventory WHERE product_id=1').get().quantity,0);
 const n=f.db.prepare('SELECT count(*) AS n FROM customers').get().n;
 const input={...payload(),items:[{id:2,qty:1},{id:1,qty:1}]};assert.equal((await f.order(input)).status,409);
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM customers').get().n,n);
 assert.equal((await f.order({...payload(),items:[{id:1,qty:20},{id:1,qty:1}]})).status,400);
});
test('coupon limits and delivery fees are calculated atomically',async t=>{
 const f=await fixture(t),auth=await f.admin();
 assert.equal((await f.request('/api/admin/coupons','POST',{code:'PERMISSION-TEST',kind:'percent',value:10,maxUses:1},auth)).status,200);
 await f.request('/api/admin/settings','PATCH',{deliveryFee:80},auth);
 const input={...payload(),code:'PERMISSION-TEST'},attempts=await Promise.all([f.order(input),f.order(input)]);
 assert.deepEqual(attempts.map(x=>x.status).sort(),[201,400]);
 const order=attempts.find(x=>x.status===201).json;assert.equal(order.discount,250);assert.equal(order.deliveryFee,80);assert.equal(order.total,2330);
});
test('status history, payment status and old order snapshots remain independent',async t=>{
 const f=await fixture(t),auth=await f.admin(),created=await f.order(),route='/api/admin/orders/'+created.json.id;
 await f.request('/api/admin/product','PATCH',{id:1,price:99},auth);
 assert.equal((await f.request('/api/orders/'+created.json.id,'GET',undefined,{'X-Order-Token':created.access})).json.total,2500);
 assert.equal((await f.request(route,'PATCH',{deliveryStatus:'out-for-delivery'},auth)).status,409);
 assert.equal((await f.request(route,'PATCH',{paymentStatus:'paid'},auth)).status,400);
 assert.equal((await f.request(route,'PATCH',{paymentStatus:'paid',reference:'ISOLATED-TEST-ONLY'},auth)).status,200);
 assert.equal((await f.request(route,'PATCH',{status:'confirmed'},auth)).status,200);
 assert.equal((await f.request(route,'PATCH',{status:'preparing'},auth)).status,200);
 assert.equal((await f.request(route,'PATCH',{deliveryStatus:'out-for-delivery'},auth)).status,200);
 assert.equal((await f.request(route,'PATCH',{deliveryStatus:'delivered'},auth)).status,200);
 const result=await f.request(route,'PATCH',{status:'completed'},auth);assert.equal(result.json.paymentStatus,'paid');assert.equal(result.json.deliveryStatus,'delivered');assert.equal(result.json.history.length,7);
 assert.throws(()=>f.db.prepare('UPDATE order_items SET product_name=?').run('changed'));
 assert.throws(()=>f.db.prepare('UPDATE orders SET total_minor=0').run());
 assert.throws(()=>f.db.exec('DELETE FROM order_status_history'));
});
test('cancellation restocks once and retains the complete order history',async t=>{
 const f=await fixture(t),auth=await f.admin();await f.request('/api/admin/product','PATCH',{id:1,stock:3},auth);
 const created=await f.order(payload(1,2)),route='/api/admin/orders/'+created.json.id;
 assert.equal(f.db.prepare('SELECT quantity FROM inventory WHERE product_id=1').get().quantity,1);
 assert.equal((await f.request(route,'PATCH',{status:'cancelled'},auth)).status,200);
 assert.equal((await f.request(route,'PATCH',{status:'cancelled'},auth)).status,200);
 assert.equal(f.db.prepare('SELECT quantity FROM inventory WHERE product_id=1').get().quantity,3);
 assert.equal((await f.request(route,'PATCH',{status:'confirmed'},auth)).status,409);
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM order_items').get().n,1);
});
test('checkout tokens, failure handling, file permissions and backup recovery',async t=>{
 const f=await fixture(t),access=token();
 const started=await f.request('/api/checkouts','POST',payload(),{'X-Checkout-Token':access});
 assert.equal(started.status,201);
 assert.equal((await f.request('/api/checkouts/'+started.json.id,'PATCH',{status:'failed'},{'X-Checkout-Token':token()})).status,404);
 assert.equal((await f.request('/api/checkouts/'+started.json.id,'PATCH',{status:'failed'},{'X-Checkout-Token':access})).status,200);
 assert.equal((await fs.stat(f.dbPath)).mode&0o777,0o600);
 assert.equal(f.db.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
 assert.equal(f.db.prepare('PRAGMA foreign_key_check').all().length,0);
 await f.order();
 const file=await makeBackup(f.db,path.join(f.dir,'backups')),restored=new DatabaseSync(file,{readOnly:true});
 assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 assert.equal(restored.prepare('SELECT count(*) AS n FROM orders').get().n,1);restored.close();
 assert.equal((await fs.stat(file)).mode&0o777,0o600);
});
