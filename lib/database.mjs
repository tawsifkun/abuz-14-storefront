import {DatabaseSync, backup} from 'node:sqlite';
import {mkdirSync,chmodSync,readdirSync,readFileSync,existsSync} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';

export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const sha=value=>createHash('sha256').update(value).digest('hex');
export const now=()=>new Date().toISOString();
export class AppError extends Error {constructor(message,status=400){super(message);this.status=status}}
const depths=new WeakMap();
export function transaction(db,fn){
 const depth=depths.get(db)||0,name='nested_'+depth;
 db.exec(depth?'SAVEPOINT '+name:'BEGIN IMMEDIATE');depths.set(db,depth+1);
 try{const result=fn();db.exec(depth?'RELEASE '+name:'COMMIT');return result}
 catch(error){if(depth){db.exec('ROLLBACK TO '+name);db.exec('RELEASE '+name)}else db.exec('ROLLBACK');throw error}
 finally{depths.set(db,depth)}
}
export function openDatabase(filename=process.env.ABUZ14_DB||'data/shop.sqlite'){
 process.umask(0o077);
 const dbPath=filename===':memory:'?filename:path.resolve(root,filename);
 if(dbPath!==':memory:')mkdirSync(path.dirname(dbPath),{recursive:true,mode:0o700});
 const db=new DatabaseSync(dbPath);
 if(dbPath!==':memory:')chmodSync(dbPath,0o600);
 db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF;');
 db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(version TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL) STRICT');
 for(const name of readdirSync(path.join(root,'migrations')).filter(n=>n.endsWith('.sql')).sort()){
  const sql=readFileSync(path.join(root,'migrations',name),'utf8'),checksum=sha(sql);
  const existing=db.prepare('SELECT checksum FROM schema_migrations WHERE version=?').get(name);
  if(existing){if(existing.checksum!==checksum)throw Error('Applied migration changed: '+name);continue}
  transaction(db,()=>{db.exec(sql);db.prepare('INSERT INTO schema_migrations VALUES(?,?,?)').run(name,checksum,now())});
 }
 // The import contains only the owner's sixteen supplied products, never sample orders.
 if(!db.prepare("SELECT 1 FROM settings WHERE key='catalog_imported'").get()){
  const catalog=JSON.parse(readFileSync(path.join(root,'catalog.json'),'utf8'));
  transaction(db,()=>{
   for(const p of catalog){
    db.prepare('INSERT OR IGNORE INTO categories(name) VALUES(?)').run(p.cat);
    const category=db.prepare('SELECT id FROM categories WHERE name=?').get(p.cat);
    db.prepare('INSERT INTO products(id,category_id,name,description,price_minor,active) VALUES(?,?,?,?,?,?)').run(p.id,category.id,p.name,p.description,Math.round(p.price*100),p.available?1:0);
    db.prepare('INSERT INTO product_images(product_id,url,alt) VALUES(?,?,?)').run(p.id,p.image,p.name);
    db.prepare('INSERT INTO inventory(product_id,quantity) VALUES(?,?)').run(p.id,p.stock);
   }
   db.prepare("INSERT INTO settings VALUES('catalog_imported',?)").run(now());
  });
 }
 return {db,dbPath};
}
export async function makeBackup(db,directory=process.env.ABUZ14_BACKUPS||'backups'){
 const folder=path.resolve(root,directory);await fs.mkdir(folder,{recursive:true,mode:0o700});
 const filename=path.join(folder,'shop-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,6)+'.sqlite');
 const partial=filename+'.partial';
 try{await backup(db,partial);await fs.chmod(partial,0o600);
  const check=new DatabaseSync(partial,{readOnly:true});
  try{if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Backup integrity check failed')}finally{check.close()}
  await fs.rename(partial,filename);
 }catch(error){await fs.rm(partial,{force:true});throw error}
 const retention=Number(process.env.ABUZ14_BACKUP_RETENTION_DAYS||14);
 if(!Number.isFinite(retention)||retention<1||retention>365)throw Error('Invalid backup retention');
 const cutoff=Date.now()-retention*86400000;
 for(const entry of await fs.readdir(folder)){if(!/^shop-.*\.sqlite$/.test(entry))continue;const file=path.join(folder,entry);if((await fs.stat(file)).mtimeMs<cutoff&&file!==filename)await fs.unlink(file)}
 return filename;
}
