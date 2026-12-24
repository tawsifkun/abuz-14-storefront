import {randomUUID} from 'node:crypto';
import {AppError,now,transaction} from './database.mjs';
import {catalog,readOrder,updateProduct} from './shop.mjs';
export function audited(db,admin,action,target,fn){
 return transaction(db,()=>{const result=fn();db.prepare('INSERT INTO admin_audit(admin_id,action,target,created_at) VALUES(?,?,?,?)').run(admin.id,action,String(target),now());return result});
}
function name(v,max=160){if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw new AppError('Enter a valid name');return v.trim()}
function category(db,id){if(!Number.isInteger(id)||!db.prepare('SELECT 1 FROM categories WHERE id=?').get(id))throw new AppError('Choose a category');return id}
export function product(db,input,admin,create=false){
 return transaction(db,()=>{
 let id=input.id;
 if(create){const n=name(input.name),cat=category(db,input.categoryId);
  id=Number(db.prepare('INSERT INTO products(name,category_id,description,price_minor) VALUES(?,?,?,0)').run(n,cat,'').lastInsertRowid);
  db.prepare('INSERT INTO inventory(product_id,quantity) VALUES(?,NULL)').run(id);
 }
 const p=db.prepare('SELECT * FROM products WHERE id=? AND archived=0').get(id);if(!p)throw new AppError('Product not found',404);
 if(input.name!==undefined)db.prepare('UPDATE products SET name=?,updated_at=? WHERE id=?').run(name(input.name),now(),id);
 if(input.description!==undefined){if(typeof input.description!=='string'||input.description.length>5000)throw new AppError('Description must be under 5000 characters');db.prepare('UPDATE products SET description=?,updated_at=? WHERE id=?').run(input.description,now(),id)}
 if(input.categoryId!==undefined)db.prepare('UPDATE products SET category_id=? WHERE id=?').run(category(db,input.categoryId),id);
 return updateProduct(db,{...input,id},admin);
 });
}
export function archiveProduct(db,id){
 if(db.prepare('UPDATE products SET archived=1,active=0,updated_at=? WHERE id=? AND archived=0').run(now(),id).changes!==1)throw new AppError('Product not found',404);
 return {ok:true};
}
export function manageCategory(db,input,method){
 if(method==='POST'){return {id:Number(db.prepare('INSERT INTO categories(name) VALUES(?)').run(name(input.name,80)).lastInsertRowid)}}
 if(!db.prepare('SELECT 1 FROM categories WHERE id=?').get(input.id))throw new AppError('Category not found',404);
 if(method==='PATCH'){db.prepare('UPDATE categories SET name=? WHERE id=?').run(name(input.name,80),input.id);return {ok:true}}
 if(db.prepare('SELECT 1 FROM products WHERE category_id=?').get(input.id))throw new AppError('Move products to another category before deleting this category',409);
 db.prepare('DELETE FROM categories WHERE id=?').run(input.id);return {ok:true};
}
export function upload(db,input){
 if(!Number.isInteger(input.productId)||!db.prepare('SELECT 1 FROM products WHERE id=? AND archived=0').get(input.productId))throw new AppError('Product not found',404);
 if(typeof input.data!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(input.data))throw new AppError('Choose a PNG, JPEG or WebP image');
 const data=Buffer.from(input.data,'base64');
 if(data.length<32||data.length>5*1024*1024)throw new AppError('Images must be under 5 MB');
 let mime;
 if(data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&data.toString('ascii',12,16)==='IHDR')mime='image/png';
 else if(data[0]===255&&data[1]===216&&data[2]===255&&data[data.length-2]===255&&data[data.length-1]===217)mime='image/jpeg';
 else if(data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP')mime='image/webp';
 else throw new AppError('Only PNG, JPEG and WebP images are accepted');
 const id=randomUUID(),url='/media/'+id;
 db.prepare('INSERT INTO image_uploads VALUES(?,?,?,?)').run(id,mime,data,now());
 const pos=db.prepare('SELECT coalesce(max(position),-1)+1 AS n FROM product_images WHERE product_id=?').get(input.productId).n;
 const imageId=Number(db.prepare('INSERT INTO product_images(product_id,url,alt,position) VALUES(?,?,?,?)').run(input.productId,url,name(input.alt||'Product photo'),pos).lastInsertRowid);
 return {id:imageId,url};
}
export function image(db,input,method){
 const img=db.prepare('SELECT * FROM product_images WHERE id=?').get(input.id);if(!img)throw new AppError('Image not found',404);
 if(method==='DELETE'){db.prepare('DELETE FROM product_images WHERE id=?').run(img.id);return {ok:true}}
 const alt=name(input.alt||img.alt);
 if(input.cover===true){const min=db.prepare('SELECT min(position) AS n FROM product_images WHERE product_id=?').get(img.product_id).n;db.prepare('UPDATE product_images SET position=?,alt=? WHERE id=?').run(min-1,alt,img.id)}
 else db.prepare('UPDATE product_images SET alt=? WHERE id=?').run(alt,img.id);
 return {ok:true};
}
export function orderList(db,params){
 const where=[],args=[];const q=(params.get('q')||'').slice(0,100).toLowerCase();
 if(q){where.push('(lower(o.id) LIKE ? OR lower(o.customer_name) LIKE ? OR o.phone LIKE ?)');args.push('%'+q+'%','%'+q+'%','%'+q+'%')}
 for(const [key,col] of [['status','o.status'],['payment','p.status']])if(params.get(key)){where.push(col+'=?');args.push(params.get(key))}
 if(params.get('delivery')){where.push("(CASE WHEN o.delivery_status='pending' AND o.status='preparing' THEN 'processing' ELSE o.delivery_status END)=?");args.push(params.get('delivery'))}
 for(const [key,op] of [['from','>='],['to','<=']])if(params.get(key)){if(!/^\d{4}-\d{2}-\d{2}$/.test(params.get(key)))throw new AppError('Invalid date');where.push("date(o.created_at,'+6 hours')"+op+'?');args.push(params.get(key))}
 const clause=where.length?' WHERE '+where.join(' AND '):'',base=' FROM orders o JOIN payments p ON p.order_id=o.id'+clause;
 const total=db.prepare('SELECT count(*) AS n'+base).get(...args).n;
 const page=Math.max(1,Number(params.get('page'))||1),limit=50;
 const ids=db.prepare('SELECT o.id'+base+' ORDER BY o.created_at DESC,o.id LIMIT ? OFFSET ?').all(...args,limit,(page-1)*limit);
 return {orders:ids.map(x=>readOrder(db,x.id)),total,page,pages:Math.ceil(total/limit)};
}
export function overview(db){
 const summary=db.prepare("SELECT count(*) AS orders,coalesce(sum(CASE WHEN o.status!='cancelled' THEN o.total_minor ELSE 0 END),0)/100.0 AS sales,coalesce(sum(CASE WHEN p.status='paid' THEN max(0,p.amount_minor-p.refunded_minor) ELSE 0 END),0)/100.0 AS revenue FROM orders o JOIN payments p ON p.order_id=o.id").get();
 const lowStock=db.prepare('SELECT p.id,p.name,i.quantity FROM products p JOIN inventory i ON i.product_id=p.id WHERE p.archived=0 AND i.quantity<=3 ORDER BY i.quantity,p.name').all();
 const series=unit=>db.prepare("SELECT strftime('"+unit+"',o.created_at,'+6 hours') AS period,count(*) AS orders,coalesce(sum(CASE WHEN o.status!='cancelled' THEN o.total_minor ELSE 0 END),0)/100.0 AS sales,coalesce(sum(CASE WHEN p.status='paid' THEN max(0,p.amount_minor-p.refunded_minor) ELSE 0 END),0)/100.0 AS revenue FROM orders o JOIN payments p ON p.order_id=o.id GROUP BY period ORDER BY period DESC LIMIT "+(unit==='%Y-%m-%d'?31:12)).all();
 return {...summary,lowStock,daily:series('%Y-%m-%d'),monthly:series('%Y-%m'),timezone:'Asia/Dhaka'};
}
export function exportOrders(db,params){
 const copy=new URLSearchParams(params),rows=[];let page=1,result;
 do{copy.set('page',page++);result=orderList(db,copy);rows.push(...result.orders)}while(rows.length<result.total);
 const cell=v=>'"'+String(/^[\s]*[=+@\-]/.test(String(v??''))?"'"+v:v??'').replaceAll('"','""')+'"';
 const header=['Order','Date','Name','Phone','Address','Instructions','Products and quantities','Total BDT','Payment method','Payment status','Delivery status'];
 return '\ufeff'+[header,...rows.map(o=>[o.id,o.createdAt,o.customer.name,o.customer.phone,o.customer.address,o.customer.instructions,o.lines.map(x=>x.name+' x'+x.qty).join('; '),o.total,o.paymentMethod,o.paymentStatus,o.deliveryStatus])].map(row=>row.map(cell).join(',')).join('\r\n');
}
