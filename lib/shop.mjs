import {normalizePhone} from './abuse.mjs';
import {randomUUID} from 'node:crypto';
import {transaction,AppError,sha,now} from './database.mjs';
import {orderTokenHash} from './auth.mjs';
const money=n=>n/100;
const integer=(n,min,max,label)=>{if(!Number.isSafeInteger(n)||n<min||n>max)throw new AppError('Invalid '+label);return n};
function text(value,min,max,label){if(typeof value!=='string'||value.trim().length<min||value.trim().length>max)throw new AppError('Enter valid '+label);return value.trim()}
export function catalog(db){
 const imageRows=db.prepare('SELECT i.id,i.product_id,i.url,i.alt FROM product_images i JOIN products p ON p.id=i.product_id WHERE p.archived=0 ORDER BY i.product_id,i.position').all();
 const imagesByProduct=new Map();for(const image of imageRows){if(!imagesByProduct.has(image.product_id))imagesByProduct.set(image.product_id,[]);imagesByProduct.get(image.product_id).push(image)}
 const products=db.prepare('SELECT p.*,c.name AS cat,i.quantity AS stock FROM products p JOIN categories c ON c.id=p.category_id JOIN inventory i ON i.product_id=p.id WHERE p.archived=0 ORDER BY p.id').all().map(p=>{
  const images=imagesByProduct.get(p.id)||[];
  const fastUrl=url=>/^\/assets\/product-\d{2}\.png$/.test(url||'')?url.replace('.png','-720.webp'):url;
  return {id:p.id,name:p.name,description:p.description,cat:p.cat,price:money(p.price_minor),available:!!p.active,stock:p.stock,sold:p.sold,img:fastUrl(images[0]?.url),images:images.map(image=>({id:image.id,url:fastUrl(image.url),alt:image.alt}))};
 });
 return {products,categories:db.prepare('SELECT * FROM categories ORDER BY name').all(),deliveryFee:money(Number(db.prepare("SELECT value FROM settings WHERE key='delivery_fee_minor'").get().value))};
}
export function quote(db,items,code=''){
 if(!Array.isArray(items)||!items.length||items.length>40)throw new AppError('Add a product');
 const quantities=new Map();
 for(const item of items){
  if(!item||!Number.isSafeInteger(item.id))throw new AppError('Invalid product');
  integer(item.qty,1,20,'quantity');quantities.set(item.id,(quantities.get(item.id)||0)+item.qty);
 }
 const lines=[];
 for(const [id,qty] of [...quantities].sort((a,b)=>a[0]-b[0])){
  integer(qty,1,20,'quantity');
  const p=db.prepare('SELECT p.*,i.quantity FROM products p JOIN inventory i ON i.product_id=p.id WHERE p.id=?').get(id);
  if(!p||p.archived||!p.active||(p.quantity!==null&&p.quantity<qty))throw new AppError('A selected product is unavailable',409);
  const image=db.prepare('SELECT url FROM product_images WHERE product_id=? ORDER BY position LIMIT 1').get(id);
  lines.push({id,name:p.name,qty,price:money(p.price_minor),total:money(p.price_minor*qty),unitMinor:p.price_minor,image:image?.url||null});
 }
 const subtotal=lines.reduce((sum,l)=>sum+l.unitMinor*l.qty,0);
 const couponCode=String(code||'').trim().toUpperCase();
 let discount=0;
 if(couponCode){
  const c=db.prepare('SELECT c.*, (SELECT count(*) FROM coupon_redemptions r WHERE r.coupon_code=c.code) AS used FROM coupons c WHERE c.code=?').get(couponCode);
  if(!c||!c.active||(c.expires_at&&c.expires_at<now())||(c.max_uses!==null&&c.used>=c.max_uses)||subtotal<c.minimum_minor)throw new AppError('This discount code is not available');
  discount=Math.min(subtotal,c.kind==='percent'?Math.floor(subtotal*c.value/100):c.value);
 }
 const delivery=Number(db.prepare("SELECT value FROM settings WHERE key='delivery_fee_minor'").get().value);
 const feeConfirmed=db.prepare("SELECT value FROM settings WHERE key='delivery_fee_confirmed'").get()?.value==='1'||delivery>0;
 return {lines,subtotal:money(subtotal),discount:money(discount),deliveryFee:money(delivery),total:money(subtotal-discount+delivery),currency:'BDT',deliveryFeeNeedsConfirmation:!feeConfirmed,code:couponCode||null};
}
function customerDetails(input){
 const email=text(input?.email||'',0,100,'email address');
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new AppError('Enter a valid email address');
 return {name:text(input?.name,1,100,'name'),phone:text(input?.phone,10,18,'phone number'),address:text(input?.address,5,300,'delivery address'),instructions:text(input?.instructions||'',0,500,'delivery instructions'),email};
}
export function readOrder(db,id){
 const o=db.prepare('SELECT o.*,p.status AS payment_status,p.method,p.reference,p.refunded_minor,p.hold_reason FROM orders o JOIN payments p ON p.order_id=o.id WHERE o.id=?').get(id);
 if(!o)return null;
 return {id:o.id,createdAt:o.created_at,status:o.status,deliveryStatus:o.delivery_status==='pending'&&o.status==='preparing'?'processing':o.delivery_status,paymentStatus:o.payment_status,paymentMethod:o.method,paymentReference:o.reference,
 paymentHold:o.hold_reason,paymentMode:db.prepare('SELECT mode FROM payment_attempts WHERE order_id=? ORDER BY created_at DESC LIMIT 1').get(id)?.mode||null,refunded:money(o.refunded_minor),customer:{name:o.customer_name,phone:o.phone,address:o.address,instructions:o.instructions,email:o.contact_email,city:o.delivery_city,postcode:o.delivery_postcode},
 subtotal:money(o.subtotal_minor),discount:money(o.discount_minor),deliveryFee:money(o.delivery_minor),total:money(o.total_minor),currency:o.currency,deliveryFeeNeedsConfirmation:!!o.delivery_unconfirmed,
 lines:db.prepare('SELECT product_id AS id,product_name AS name,quantity AS qty,unit_price_minor,total_minor,image_url FROM order_items WHERE order_id=? ORDER BY id').all(id).map(l=>({id:l.id,name:l.name,qty:l.qty,price:money(l.unit_price_minor),total:money(l.total_minor),image:l.image_url})),
 history:db.prepare('SELECT field,old_value AS oldValue,new_value AS newValue,note,created_at AS createdAt FROM order_status_history WHERE order_id=? ORDER BY id').all(id)};
}
export function customerOrder(db,id,token){
 const row=db.prepare('SELECT access_hash FROM orders WHERE id=?').get(id);
 if(!row||row.access_hash!==orderTokenHash(token))throw new AppError('Order not found',404);
 return readOrder(db,id);
}
export function createOrder(db,input,key,token,abuse){
 if(typeof key!=='string'||!/^[-\w]{16,100}$/.test(key))throw new AppError('Missing order request ID');
 const accessHash=orderTokenHash(token);
 const customer=customerDetails(input.customer);
 customer.phone=normalizePhone(customer.phone);
 if(!['confirm-with-shop','sslcommerz'].includes(input.paymentMethod))throw new AppError('Choose a supported payment method');
 if(input.paymentMethod==='sslcommerz'){
  customer.email=text(customer.email,3,100,'email address');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email))throw new AppError('Enter a valid email address');
  customer.city=text(input.customer.city,1,50,'delivery city');
  customer.postcode=text(input.customer.postcode,4,4,'Bangladesh postcode');
  if(!/^\d{4}$/.test(customer.postcode))throw new AppError('Enter a four-digit Bangladesh postcode');
 }
 // Canonical request data supports safe retries without storing the raw idempotency key.
 const canonical={customer,items:Array.isArray(input.items)?input.items.map(x=>({id:x.id,qty:x.qty})).sort((a,b)=>a.id-b.id):[],code:String(input.code||'').trim().toUpperCase(),method:input.paymentMethod};
 const payloadHash=sha(JSON.stringify(canonical)),requestHash=sha(key);
 return transaction(db,()=>{
  const existing=db.prepare('SELECT * FROM orders WHERE request_hash=?').get(requestHash);
  if(existing){
   if(existing.access_hash!==accessHash)throw new AppError('Order not found',404);
   if(existing.payload_hash!==payloadHash)throw new AppError('This request ID was already used for a different order',409);
   return {order:readOrder(db,existing.id),replayed:true};
  }
  if(abuse){
   const fingerprint=abuse.hash(JSON.stringify([customer.phone,customer.address.toLowerCase().trim(),canonical.items,canonical.method]));
   const previous=db.prepare('SELECT created_at FROM order_guard WHERE fingerprint=?').get(fingerprint);
   if(previous&&previous.created_at>Date.now()-abuse.duplicateWindowMs)throw new AppError('This order was just submitted. Please check My orders before ordering again.',409);
   const recent=db.prepare('SELECT count(*) AS n FROM orders WHERE phone=? AND created_at>?').get(customer.phone,new Date(Date.now()-3600000).toISOString()).n;
   if(recent>=abuse.phoneMax)throw new AppError('Several orders were recently placed for this phone number. Please contact the shop before placing another.',429);
   db.prepare('INSERT INTO order_guard VALUES(?,?) ON CONFLICT(fingerprint) DO UPDATE SET created_at=excluded.created_at').run(fingerprint,Date.now());
  }
  const q=quote(db,input.items,input.code),id=randomUUID(),customerId=randomUUID(),date=now();
  if(input.paymentMethod==='sslcommerz'&&q.deliveryFeeNeedsConfirmation)throw new AppError('The shop must set the delivery fee before accepting online payments',409);
  if(input.paymentMethod==='sslcommerz'&&(q.total<10||q.total>500000))throw new AppError('Online payment supports totals from ৳10 to ৳500,000',409);
  db.prepare('INSERT INTO customers VALUES(?,?,?,?)').run(customerId,customer.name,customer.phone,date);
  db.prepare('INSERT INTO orders(id,customer_id,access_hash,request_hash,payload_hash,customer_name,phone,address,instructions,subtotal_minor,discount_minor,delivery_minor,total_minor,delivery_unconfirmed,coupon_code,created_at,updated_at,contact_email,delivery_city,delivery_postcode) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
   .run(id,customerId,accessHash,requestHash,payloadHash,customer.name,customer.phone,customer.address,customer.instructions,Math.round(q.subtotal*100),Math.round(q.discount*100),Math.round(q.deliveryFee*100),Math.round(q.total*100),q.deliveryFeeNeedsConfirmation?1:0,q.code,date,date,customer.email||'',customer.city||'',customer.postcode||'');
  for(const line of q.lines){
   const held=db.prepare('SELECT quantity FROM inventory WHERE product_id=?').get(line.id).quantity!==null?line.qty:0;
   db.prepare('INSERT INTO order_items(order_id,product_id,product_name,image_url,quantity,reserved_quantity,unit_price_minor,total_minor) VALUES(?,?,?,?,?,?,?,?)').run(id,line.id,line.name,line.image,line.qty,held,line.unitMinor,line.unitMinor*line.qty);
   // This conditional decrement remains safe even when multiple server processes share the database.
   const inv=db.prepare('SELECT quantity FROM inventory WHERE product_id=?').get(line.id);
   if(inv.quantity!==null&&db.prepare('UPDATE inventory SET quantity=quantity-?,updated_at=? WHERE product_id=? AND quantity>=?').run(line.qty,date,line.id,line.qty).changes!==1)throw new AppError('Stock changed. Please review your bag',409);
   db.prepare('UPDATE products SET sold=sold+? WHERE id=?').run(line.qty,line.id);
   db.prepare('INSERT INTO inventory_movements(product_id,order_id,delta,reason,created_at) VALUES(?,?,?,?,?)').run(line.id,id,inv.quantity===null?null:-line.qty,'order',date);
  }
  db.prepare('INSERT INTO payments(id,order_id,method,status,amount_minor,updated_at) VALUES(?,?,?,?,?,?)').run(randomUUID(),id,input.paymentMethod,'unpaid',Math.round(q.total*100),date);
  db.prepare('INSERT INTO order_status_history(order_id,field,new_value,created_at) VALUES(?,?,?,?)').run(id,'status','pending-confirmation',date);
  if(q.code)db.prepare('INSERT INTO coupon_redemptions VALUES(?,?,?)').run(q.code,id,date);
  if(input.checkoutId&&input.checkoutToken)db.prepare("UPDATE checkouts SET status='completed',order_id=?,updated_at=? WHERE id=? AND access_hash=?").run(id,date,input.checkoutId,sha(input.checkoutToken));
  return {order:readOrder(db,id),replayed:false};
 });
}
export function updateProduct(db,input,admin){
 return transaction(db,()=>{
  const p=db.prepare('SELECT * FROM products WHERE id=?').get(input.id);if(!p)throw new AppError('Product not found',404);
  if(input.price!==undefined){if(typeof input.price!=='number'||!Number.isFinite(input.price))throw new AppError('Invalid price');const value=Math.round(input.price*100);integer(value,0,100000000,'price');db.prepare('UPDATE products SET price_minor=?,updated_at=? WHERE id=?').run(value,now(),p.id)}
  if(input.available!==undefined){if(typeof input.available!=='boolean')throw new AppError('Invalid availability');db.prepare('UPDATE products SET active=?,updated_at=? WHERE id=?').run(input.available?1:0,now(),p.id)}
  if(input.stock!==undefined){if(input.stock!==null)integer(input.stock,0,1000000,'stock');const before=db.prepare('SELECT quantity FROM inventory WHERE product_id=?').get(p.id).quantity;
   db.prepare('UPDATE inventory SET quantity=?,updated_at=? WHERE product_id=?').run(input.stock,now(),p.id);
   db.prepare('INSERT INTO inventory_movements(product_id,admin_id,delta,reason,created_at) VALUES(?,?,?,?,?)').run(p.id,admin.id,input.stock===null||before===null?null:input.stock-before,'admin adjustment',now());
  }
  return catalog(db).products.find(x=>x.id===p.id);
 });
}
const transitions={status:{'pending-confirmation':['confirmed','preparing','cancelled'],confirmed:['preparing','cancelled'],preparing:['completed','cancelled'],completed:[],cancelled:[]},delivery_status:{pending:['out-for-delivery','cancelled'],'out-for-delivery':['delivered'],delivered:[],cancelled:[]},payment_status:{unpaid:['pending','paid','failed'],pending:['paid','failed'],paid:['refunded'],failed:['pending','unpaid'],refunded:[]}};
export function changeOrder(db,id,input,admin){
 if(input.deliveryStatus==='cancelled'){input={...input,status:'cancelled'};delete input.deliveryStatus}
 if(input.deliveryStatus==='processing'){input={...input,status:'preparing'};delete input.deliveryStatus}
 return transaction(db,()=>{
  const order=db.prepare('SELECT * FROM orders WHERE id=?').get(id);if(!order)throw new AppError('Order not found',404);
  const payment=db.prepare('SELECT * FROM payments WHERE order_id=?').get(id),date=now(),note=text(input.note||'',0,500,'status note');
  if(payment.method==='sslcommerz'&&input.paymentStatus!==undefined)throw new AppError('Online payment status is verified by SSLCOMMERZ. Use the payment verification or refund controls.',409);
  if(payment.method==='sslcommerz'&&payment.status!=='paid'&&(['preparing','completed'].includes(input.status)||['out-for-delivery','delivered'].includes(input.deliveryStatus)))throw new AppError('Wait for a verified payment and resolve any payment review before preparing or dispatching this order',409);
  const changes=[['status',input.status],['delivery_status',input.deliveryStatus],['payment_status',input.paymentStatus]].filter(([,v])=>v!==undefined);
  if(!changes.length)throw new AppError('Choose a status change');
  for(const [field,value] of changes){
   const current=field==='payment_status'?payment.status:order[field];if(current===value)continue;
   if(!transitions[field][current]?.includes(value))throw new AppError('This status change is not allowed',409);
   if(field==='status'&&value==='completed'&&(input.deliveryStatus||order.delivery_status)!=='delivered')throw new AppError('Confirm delivery before completing the order',409);
   if(field==='status'&&value==='cancelled'&&order.delivery_status!=='pending')throw new AppError('A dispatched order cannot be cancelled',409);
   if(field==='delivery_status'&&value!=='cancelled'&&['pending-confirmation','cancelled'].includes(input.status||order.status))throw new AppError('Confirm the order before dispatch',409);
   if(field==='payment_status'){
    const reference=['paid','refunded'].includes(value)?text(input.reference,3,200,'payment reference'):payment.reference;
    db.prepare('UPDATE payments SET status=?,reference=?,updated_at=? WHERE order_id=?').run(value,reference,date,id);
   }else db.prepare('UPDATE orders SET '+field+'=?,updated_at=? WHERE id=?').run(value,date,id);
   db.prepare('INSERT INTO order_status_history(order_id,admin_id,field,old_value,new_value,note,created_at) VALUES(?,?,?,?,?,?,?)').run(id,admin.id,field,current,value,note,date);
   if(field==='status'&&value==='cancelled'){
    for(const item of db.prepare('SELECT * FROM order_items WHERE order_id=?').all(id)){
     const inv=db.prepare('SELECT quantity FROM inventory WHERE product_id=?').get(item.product_id);
     if(inv.quantity!==null&&item.reserved_quantity)db.prepare('UPDATE inventory SET quantity=quantity+?,updated_at=? WHERE product_id=?').run(item.reserved_quantity,date,item.product_id);
     db.prepare('UPDATE products SET sold=max(0,sold-?) WHERE id=?').run(item.quantity,item.product_id);
     db.prepare('INSERT INTO inventory_movements(product_id,order_id,admin_id,delta,reason,created_at) VALUES(?,?,?,?,?,?)').run(item.product_id,id,admin.id,inv.quantity===null?null:item.reserved_quantity,'cancelled order',date);
    }
    db.prepare("UPDATE orders SET delivery_status='cancelled' WHERE id=?").run(id);
    db.prepare('INSERT INTO order_status_history(order_id,admin_id,field,old_value,new_value,note,created_at) VALUES(?,?,?,?,?,?,?)').run(id,admin.id,'delivery_status',order.delivery_status,'cancelled',note,date);
   }
  }
  return readOrder(db,id);
 });
}
export function saveCoupon(db,input){
 const code=text(input.code,3,40,'coupon code').toUpperCase();if(!/^[-A-Z0-9]+$/.test(code))throw new AppError('Invalid coupon code');
 if(!['percent','fixed'].includes(input.kind))throw new AppError('Invalid discount kind');
 const value=integer(input.value,1,input.kind==='percent'?100:100000000,'discount value');
 const minimum=integer(input.minimumMinor||0,0,100000000,'minimum spend');
 const uses=input.maxUses??null;if(uses!==null)integer(uses,1,1000000,'maximum uses');
 const expiry=input.expiresAt?new Date(input.expiresAt).toISOString():null;
 if(input.active!==undefined&&typeof input.active!=='boolean')throw new AppError('Invalid coupon availability');
 db.prepare('INSERT INTO coupons VALUES(?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET kind=excluded.kind,value=excluded.value,minimum_minor=excluded.minimum_minor,max_uses=excluded.max_uses,expires_at=excluded.expires_at,active=excluded.active').run(code,input.kind,value,minimum,uses,expiry,input.active===false?0:1);
 return {code};
}
