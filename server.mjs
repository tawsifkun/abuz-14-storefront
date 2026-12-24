import http from 'node:http';
import {createMaintenance} from './lib/maintenance.mjs';
import {audited,product,archiveProduct,manageCategory,upload,image,orderList,overview,exportOrders} from './lib/admin.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {openDatabase,root,AppError,now,sha,makeBackup,transaction} from './lib/database.mjs';
import {login,currentAdmin,requireAdmin,cookie,orderTokenHash} from './lib/auth.mjs';
import {catalog,quote,createOrder,customerOrder,readOrder,updateProduct,changeOrder,saveCoupon} from './lib/shop.mjs';
import {createAbuse} from './lib/abuse.mjs';
import {createPayments} from './lib/payments.mjs';
import {seoPage,renderSeoHtml,sitemap,robots} from './lib/seo.mjs';
import {createNotifications,saveContactMessage} from './lib/notifications.mjs';

export function createShopServer(options={}){
 const {db,dbPath}=openDatabase(options.dbPath);
 const payments=createPayments(db,options.payments);
 const abuse=createAbuse(db,options.abuse);let lastBackupError=false;
 const notifications=createNotifications(db,options.notifications);
 const maintenance=createMaintenance(db,{notify:notifications.queueSystemError,backups:options.backups!==false});
 function limited(req,category,max,windowMs){
  return abuse.hit(req,category,max,windowMs);
 }
 function send(res,status,data,headers={}){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data));
 }
 async function body(req,max=50000){
  if(!req.headers['content-type']?.startsWith('application/json'))throw new AppError('Send JSON data',415);
  let chunks=[],size=0;
  for await(const chunk of req){size+=chunk.length;if(size>max){abuse.event(req,'request-too-large');throw new AppError('Request too large',413);}chunks.push(chunk)}
  try{const value=JSON.parse(Buffer.concat(chunks).toString()||'{}');if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value}catch{throw new AppError('Invalid request data')}
 }
 async function callbackBody(req){
  if(!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))throw new AppError('Send form data',415);
  const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>16384)throw new AppError('Notification too large',413);chunks.push(chunk)}
  const params=new URLSearchParams(Buffer.concat(chunks).toString());
  // Explicit allowlist: never persist card_no, card issuer data, credentials or a raw payload.
  const fields={};for(const key of ['tran_id','val_id','status']){if(params.getAll(key).length>1)throw new AppError('Duplicate notification field');fields[key]=params.get(key)||''}return fields;
 }
 const server=http.createServer(async(req,res)=>{
  const requestId=randomUUID();
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');res.setHeader('X-Request-Id',requestId);
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' "+(abuse.enabled?'https://challenges.cloudflare.com ':'')+"; connect-src 'self' "+(abuse.enabled?'https://challenges.cloudflare.com ':'')+"; frame-src "+(abuse.enabled?'https://challenges.cloudflare.com':"'none'")+"; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try{
   const port=server.address()?.port,localOrigins=['http://127.0.0.1:'+port,'http://localhost:'+port];
   const allowed=process.env.ABUZ14_ORIGIN?[process.env.ABUZ14_ORIGIN]:localOrigins;
   if(process.env.NODE_ENV==='production'&&!allowed.every(x=>x.startsWith('https://')))throw new AppError('HTTPS configuration required',503);
   const hosts=allowed.map(x=>new URL(x).host);
   // Netlify connects to Railway by its backend hostname. Browser origins stay restricted to the storefront.
   if(process.env.ABUZ14_ORIGIN && process.env.RAILWAY_PUBLIC_DOMAIN)hosts.push(process.env.RAILWAY_PUBLIC_DOMAIN);
   if(!hosts.includes(req.headers.host))throw new AppError('Host denied',403);
   const url=new URL(req.url,allowed[0]),route=url.pathname;
   const callback=route.match(/^\/api\/payments\/sslcommerz\/(ipn|success|fail|cancel)$/);
   // Gateway POST callbacks cannot carry a customer cookie or our CSRF header.
   // Only these exact endpoints are exempt; their messages are verified server-to-server.
   if(callback&&req.method==='POST'){
    limited(req,'payment-callback',90,60000);const fields=await callbackBody(req);
    let result;
    try{result=await payments.notification(fields,callback[1])}catch(error){
     if(callback[1]==='ipn')throw error;
     const known=db.prepare('SELECT order_id FROM payment_attempts WHERE id=?').get(fields.tran_id);
     if(!known)throw error;result={orderId:known.order_id};
    }
    if(callback[1]==='ipn')return send(res,200,{ok:true});
    res.writeHead(303,{'Location':'/#payment/'+encodeURIComponent(result.orderId),'Cache-Control':'no-store'});return res.end();
   }
   if(req.headers.origin&&!allowed.includes(req.headers.origin))throw new AppError('Origin denied',403);
   if(!['GET','HEAD'].includes(req.method)&&!req.headers.origin&&req.headers['x-requested-with']!=='abuz14')throw new AppError('Request verification required',403);
   if(route.startsWith('/api/')){
    limited(req,'api',300,60000);
    if(route==='/api/health'&&req.method==='GET'){const database=db.prepare('PRAGMA quick_check').get().quick_check==='ok';return send(res,lastBackupError||!database?503:200,{ok:!lastBackupError&&database,database})}
    if(route==='/api/catalog'&&req.method==='GET')return send(res,200,catalog(db));
    if(route==='/api/contact'&&req.method==='POST'){
     limited(req,'contact',8,3600000);const input=await body(req,5000);await abuse.form(req,input,'contact');
     return send(res,201,saveContactMessage(db,input));
    }
    if(route==='/api/admin/contact'&&req.method==='GET'){
     requireAdmin(db,req);return send(res,200,{messages:db.prepare('SELECT id,name,email,phone,message,created_at AS createdAt FROM contact_messages ORDER BY created_at DESC LIMIT 100').all()});
    }
    if(route==='/api/admin/notifications'&&req.method==='GET'){
     requireAdmin(db,req);return send(res,200,{configured:notifications.configured,events:db.prepare('SELECT id,kind,recipient,order_id AS orderId,product_id AS productId,status,attempts,last_error AS lastError,created_at AS createdAt,sent_at AS sentAt FROM notification_outbox ORDER BY id DESC LIMIT 100').all()});
    }
    if(route==='/api/payments/config'&&req.method==='GET')return send(res,200,payments.publicConfig());
    if(route==='/api/quote'&&req.method==='POST'){limited(req,'quote',60,60000);const input=await body(req);if(input.code)limited(req,'coupon',8,60000);return send(res,200,quote(db,input.items,input.code))}
    if(route==='/api/auth/login'&&req.method==='POST'){
     limited(req,'login',10,15*60000);const input=await body(req);await abuse.form(req,input,'login');const token=login(db,input.username,input.password);
     const actor=db.prepare('SELECT id FROM admin_users WHERE username=?').get(input.username.toLowerCase());audited(db,actor,'auth.login','session',()=>true);return send(res,200,{ok:true},{'Set-Cookie':cookie(token)});
    }
    if(route==='/api/auth/session'&&req.method==='GET'){const admin=currentAdmin(db,req);return send(res,200,{admin:admin?{username:admin.username}:null,setupRequired:!db.prepare('SELECT 1 FROM admin_users LIMIT 1').get()})}
    if(route==='/api/auth/logout'&&req.method==='POST'){
     const raw=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('abuz_admin='))?.slice(11);
     const actor=currentAdmin(db,req);if(actor)audited(db,actor,'auth.logout','session',()=>{db.prepare('DELETE FROM admin_sessions WHERE token_hash=?').run(sha(raw))});
     return send(res,200,{ok:true},{'Set-Cookie':cookie('')+'; Max-Age=0'});
    }
    if(route==='/api/checkouts'&&req.method==='POST'){
     limited(req,'checkout',60,3600000);const input=await body(req);quote(db,input.items,input.code);
     const hash=orderTokenHash(req.headers['x-checkout-token']),id=randomUUID(),date=now();
     db.prepare('INSERT INTO checkouts(id,access_hash,status,created_at,updated_at) VALUES(?,?,?,?,?)').run(id,hash,'started',date,date);return send(res,201,{id,status:'started'});
    }
    if(route==='/api/checkouts'&&req.method==='GET'){
     requireAdmin(db,req);
     db.prepare("UPDATE checkouts SET status='abandoned',updated_at=? WHERE status='started' AND created_at<?").run(now(),new Date(Date.now()-3600000).toISOString());
     return send(res,200,{checkouts:db.prepare('SELECT id,status,created_at AS createdAt,order_id AS orderId FROM checkouts ORDER BY created_at DESC LIMIT 200').all()});
    }
    const checkoutMatch=route.match(/^\/api\/checkouts\/([\w-]+)$/);
    if(checkoutMatch&&req.method==='PATCH'){
     const input=await body(req),hash=orderTokenHash(req.headers['x-checkout-token']);
     const found=db.prepare('SELECT id FROM checkouts WHERE id=? AND access_hash=?').get(checkoutMatch[1],hash);
     if(!found)throw new AppError('Checkout not found',404);
     if(!['failed','abandoned'].includes(input.status))throw new AppError('Invalid checkout status');
     db.prepare("UPDATE checkouts SET status=?,updated_at=? WHERE id=? AND status!='completed'").run(input.status,now(),found.id);
     return send(res,200,{ok:true});
    }
    if(route==='/api/orders'&&req.method==='POST'){
     limited(req,'order',30,3600000);const input=await body(req);
     if(input.code)limited(req,'coupon',8,60000);
     if(!db.prepare('SELECT 1 FROM orders WHERE request_hash=?').get(sha(String(req.headers['idempotency-key']||''))))await abuse.form(req,input,'order');
     if(input.paymentMethod==='sslcommerz')payments.enabled();
     const result=createOrder(db,input,req.headers['idempotency-key'],req.headers['x-order-token'],abuse);
     return send(res,result.replayed?200:201,result.order);
    }
    if(route==='/api/orders'&&req.method==='GET'){
     requireAdmin(db,req);return send(res,200,{orders:db.prepare('SELECT id FROM orders ORDER BY created_at DESC LIMIT 200').all().map(x=>readOrder(db,x.id))});
    }
    const orderMatch=route.match(/^\/api\/orders\/([\w-]+)$/);
    if(orderMatch&&req.method==='GET'){
     const result=currentAdmin(db,req)?readOrder(db,orderMatch[1]):customerOrder(db,orderMatch[1],req.headers['x-order-token']);
     if(!result)throw new AppError('Order not found',404);return send(res,200,result);
    }
    const payOrder=route.match(/^\/api\/orders\/([\w-]+)\/(payment-session|payment-check)$/);
    if(payOrder&&req.method==='POST'){
     limited(req,'payment-customer',30,60000);await body(req);
     const id=payOrder[1],token=req.headers['x-order-token'];customerOrder(db,id,token);
     limited(req,'payment-order:'+id,8,60000);
     if(payOrder[2]==='payment-session')return send(res,200,await payments.session(id,token,req.headers['idempotency-key']));
     const a=db.prepare('SELECT id FROM payment_attempts WHERE order_id=? AND captured=0 ORDER BY created_at DESC LIMIT 1').get(id);
     if(a)await payments.reconcile(a.id);return send(res,200,customerOrder(db,id,token));
    }
    if(route.startsWith('/api/admin/')){
     const admin=requireAdmin(db,req);
     if(route==='/api/admin/maintenance'&&req.method==='GET')return send(res,200,maintenance.snapshot());
     if(route==='/api/admin/payments/config'&&req.method==='GET')return send(res,200,{...payments.publicConfig(),configured:payments.config.configured,refundsEnabled:payments.config.refunds});
     const orderPayments=route.match(/^\/api\/admin\/orders\/([\w-]+)\/payments$/);
     if(orderPayments&&req.method==='GET')return send(res,200,{attempts:payments.list(orderPayments[1]),refundsEnabled:payments.config.refunds});
     const paymentAction=route.match(/^\/api\/admin\/payments\/([A-Za-z0-9]+)\/(verify|refund|review)$/);
     if(paymentAction&&req.method==='POST'){
      limited(req,'payment-admin',20,60000);const input=await body(req),id=paymentAction[1],action=paymentAction[2];
      if(action==='verify'){await payments.reconcile(id);audited(db,admin,'payment.verify',id,()=>true);return send(res,200,{ok:true})}
      if(action==='review')return send(res,200,payments.approveRisk(id,input,admin));
      return send(res,200,await payments.refund(id,input,req.headers['idempotency-key'],admin));
     }
     const refundCheck=route.match(/^\/api\/admin\/refunds\/([A-Za-z0-9]+)\/check$/);
     if(refundCheck&&req.method==='POST'){limited(req,'refund-check',20,60000);await body(req);return send(res,200,await payments.checkRefund(refundCheck[1]))}
     if(route==='/api/admin/catalog'&&req.method==='GET')return send(res,200,catalog(db));
     if(route==='/api/admin/overview'&&req.method==='GET')return send(res,200,overview(db));
     if(route==='/api/admin/orders'&&req.method==='GET')return send(res,200,orderList(db,url.searchParams));
     if(route==='/api/admin/export'&&req.method==='GET'){
      const csv=audited(db,admin,'orders.export','orders',()=>exportOrders(db,url.searchParams));res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Cache-Control':'no-store','Content-Disposition':'attachment; filename="abuz14-orders.csv"'});return res.end(csv);
     }
     if(route==='/api/admin/abuse'&&req.method==='GET')return send(res,200,{events:db.prepare('SELECT event,created_at AS date FROM abuse_events ORDER BY id DESC LIMIT 100').all()});
     if(route==='/api/admin/audit'&&req.method==='GET')return send(res,200,{events:db.prepare('SELECT a.action,a.target,a.created_at AS date,u.username FROM admin_audit a LEFT JOIN admin_users u ON u.id=a.admin_id ORDER BY a.id DESC LIMIT 100').all()});
     if(route==='/api/admin/product'&&['POST','PATCH','DELETE'].includes(req.method)){
      const input=await body(req);return send(res,200,audited(db,admin,'product.'+req.method.toLowerCase(),input.id||'new',()=>req.method==='DELETE'?archiveProduct(db,input.id):product(db,input,admin,req.method==='POST')));
     }
     if(route==='/api/admin/categories'&&['POST','PATCH','DELETE'].includes(req.method)){const input=await body(req);return send(res,200,audited(db,admin,'category.'+req.method.toLowerCase(),input.id||'new',()=>manageCategory(db,input,req.method)))}
     if(route==='/api/admin/images'&&['POST','PATCH','DELETE'].includes(req.method)){const input=await body(req,8*1024*1024);return send(res,200,audited(db,admin,'image.'+req.method.toLowerCase(),input.productId||input.id,()=>req.method==='POST'?upload(db,input):image(db,input,req.method)))}
     if(route==='/api/admin/coupons'&&req.method==='DELETE'){const input=await body(req);return send(res,200,audited(db,admin,'coupon.disable',input.code,()=>{db.prepare('UPDATE coupons SET active=0 WHERE code=?').run(input.code);return {ok:true}}))}

     
     if(route==='/api/admin/settings'&&req.method==='PATCH'){
      const input=await body(req),minor=Math.round(input.deliveryFee*100);
      if(!Number.isSafeInteger(minor)||minor<0||minor>1000000)throw new AppError('Invalid delivery fee');
      audited(db,admin,'delivery-fee.update','delivery',()=>{db.prepare("UPDATE settings SET value=? WHERE key='delivery_fee_minor'").run(String(minor));db.prepare("UPDATE settings SET value='1' WHERE key='delivery_fee_confirmed'").run()});return send(res,200,{deliveryFee:minor/100});
     }
     if(route==='/api/admin/coupons'&&req.method==='GET')return send(res,200,{coupons:db.prepare('SELECT * FROM coupons ORDER BY code').all()});
     if(route==='/api/admin/coupons'&&req.method==='POST'){const input=await body(req);return send(res,200,audited(db,admin,'coupon.save',input.code,()=>saveCoupon(db,input)))}
     const match=route.match(/^\/api\/admin\/orders\/([\w-]+)$/);
     if(match&&req.method==='PATCH'){const input=await body(req);return send(res,200,audited(db,admin,'order.status',match[1],()=>changeOrder(db,match[1],input,admin)))}
    }
    throw new AppError('Endpoint not found',404);
   }
   if(req.method!=='GET'&&req.method!=='HEAD')throw new AppError('Method not allowed',405);
   if(/^\/media\/[a-f0-9-]{36}$/.test(route)){
    const upload=db.prepare('SELECT mime,data FROM image_uploads WHERE id=?').get(route.slice(7));
    if(!upload)throw new AppError('Image not found',404);res.writeHead(200,{'Content-Type':upload.mime,'Cache-Control':'public,max-age=86400'});return res.end(req.method==='HEAD'?undefined:Buffer.from(upload.data));
   }
   const origin=new URL(allowed[0]).origin;
   if(route==='/robots.txt'){res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'public,max-age=3600'});return res.end(req.method==='HEAD'?undefined:robots(origin))}
   if(route==='/sitemap.xml'){res.writeHead(200,{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public,max-age=3600'});return res.end(req.method==='HEAD'?undefined:sitemap(db,origin))}
   const seo=seoPage(db,origin,route);
   if(seo){if(route!==seo.canonical){res.writeHead(301,{Location:seo.canonical,'Cache-Control':'public,max-age=3600'});return res.end()}
    const template=await fs.readFile(path.join(root,'dist/index.html'),'utf8'),html=renderSeoHtml(template,seo);
    const compressed=/\bgzip\b/.test(req.headers['accept-encoding']||''),payload=compressed?gzipSync(html):html;
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','X-Robots-Tag':seo.robots,'Vary':'Accept-Encoding',...(compressed?{'Content-Encoding':'gzip'}:{})});return res.end(req.method==='HEAD'?undefined:payload)}
   let file,mime;
   const policyPages={'/privacy-policy':'privacy-policy.html','/terms-conditions':'terms-conditions.html','/refund-policy':'refund-policy.html','/cancellation-policy':'cancellation-policy.html','/delivery-policy':'delivery-policy.html','/contact-us':'contact-us.html','/about-us':'about-us.html'};
   if(policyPages[route]){file=path.join(root,'dist',policyPages[route]);mime='text/html; charset=utf-8'}
   else if(['/app.js','/admin-ui.js','/payments-ui.js','/protection-ui.js','/ux-ui.js','/seo-ui.js','/page-transition.js','/legal-ui.js','/shop-core.js','/storefront-ui.js'].includes(route)){file=path.join(root,'dist',route.slice(1));mime='text/javascript; charset=utf-8'}
   else if(route==='/storefront.css'){file=path.join(root,'dist/storefront.css');mime='text/css; charset=utf-8'}
   else if(/^\/assets\/(product-\d{2}(?:-(?:360|720|1200)\.webp|\.png)|logo(?:-small)?\.png|hero-boutique(?:-02)?\.(?:png|jpg))$/.test(route)){file=path.join(root,route.slice(1));mime=route.endsWith('.webp')?'image/webp':route.endsWith('.jpg')?'image/jpeg':'image/png'}
   else throw new AppError('Page not found',404);
   const stats=await fs.stat(file),etag=(mime.startsWith('text/')?'W/':'')+`"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`,cache=route.startsWith('/assets/')?'public,max-age=86400':'no-cache';
   if(req.headers['if-none-match']===etag){res.writeHead(304,{'ETag':etag,'Cache-Control':cache,'Vary':'Accept-Encoding'});return res.end()}
   const data=await fs.readFile(file),compressed=mime.startsWith('text/')&&/\bgzip\b/.test(req.headers['accept-encoding']||'')&&data.length>1024,payload=compressed?gzipSync(data):data;
   res.writeHead(200,{'Content-Type':mime,'Cache-Control':cache,'ETag':etag,'Vary':'Accept-Encoding',...(compressed?{'Content-Encoding':'gzip'}:{})});res.end(req.method==='HEAD'?undefined:payload);
  }catch(error){
   if(req.url==='/api/auth/login'&&error.status===401)abuse.event(req,'login-rejected');
   if(req.url==='/api/orders'&&[409,429].includes(error.status))abuse.event(req,'order-rejected');
   const conflict=[2067,1555].includes(error.errcode);const status=error instanceof AppError?error.status:error.code==='ENOENT'?404:conflict?409:500;
   if(status===500){maintenance.record('backend');if(/^\/api\/(orders|checkouts)(?:\/|$)/.test(req.url||''))maintenance.record('checkout');if((req.url||'').startsWith('/api/payments/'))maintenance.record('payment');console.error('Request failed',requestId,error.code||error.name);try{notifications.queueSystemError(req.url,requestId)}catch{console.error('Could not queue system error alert',requestId)}}
   if(status===404&&!req.url.startsWith('/api/')&&['GET','HEAD'].includes(req.method)&&req.headers.accept?.includes('text/html')){const page=await fs.readFile(path.join(root,'dist/404.html'));res.writeHead(404,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end(req.method==='HEAD'?undefined:page)}
   if(error.retryAfter)res.setHeader('Retry-After',error.retryAfter);
   send(res,status,{...(error.challenge?{challenge:error.challenge}:{}),error:status===500?'We could not save this request. Your bag is safe; please retry.':conflict?'That name or record already exists. Choose a different value.':error.message,requestId});
  }
 });
 server.requestTimeout=15000;server.headersTimeout=10000;
 let timer,paymentTimer,notificationTimer,backupRunning;
 const backupHours=Number(process.env.ABUZ14_BACKUP_HOURS||6);
 if(!Number.isFinite(backupHours)||backupHours<1)throw Error('Invalid backup interval');
 return {server,db,dbPath,payments,async start(port=Number(process.env.PORT||process.env.ABUZ14_PORT||4175),host=process.env.ABUZ14_HOST||'127.0.0.1'){
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,resolve)});
  if(options.backups!==false){
   const perform=()=>{if(backupRunning)return backupRunning;backupRunning=(async()=>{try{await makeBackup(db);lastBackupError=false}catch{lastBackupError=true;try{notifications.queueSystemError('database-backup',randomUUID())}catch{}console.error('Database backup failed; check private storage and backup directory')}})().finally(()=>{backupRunning=null});return backupRunning};
   await perform();timer=setInterval(perform,backupHours*3600000);timer.unref();
  }
  if(options.maintenance!==false)await maintenance.start();
  if(options.reconcile!==false&&payments.config.configured){
   paymentTimer=setInterval(()=>payments.sweep().catch(()=>{notifications.queueSystemError('payment-reconciliation',randomUUID());console.error('Payment reconciliation needs attention')}),30000);paymentTimer.unref();
   payments.sweep().catch(()=>{notifications.queueSystemError('payment-reconciliation',randomUUID());console.error('Payment reconciliation needs attention')});
  }
  if(options.notifications!==false){notificationTimer=setInterval(()=>notifications.drain().catch(()=>console.error('Notification delivery needs attention')),15000);notificationTimer.unref();notifications.drain().catch(()=>console.error('Notification delivery needs attention'))}
  return server.address();
 },async close(){clearInterval(timer);clearInterval(paymentTimer);clearInterval(notificationTimer);await new Promise(resolve=>server.close(resolve));await maintenance.close();await backupRunning;await payments.drain();db.close()}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const app=createShopServer();const address=await app.start();
 console.log('Abu’z 14: http://127.0.0.1:'+address.port+'/#home');
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await app.close();process.exit(0)});
}
