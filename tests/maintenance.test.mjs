import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {openDatabase,makeBackup} from '../lib/database.mjs';
import {verifyBackup} from '../lib/recovery.mjs';
import {createMaintenance} from '../lib/maintenance.mjs';
import {createNotifications} from '../lib/notifications.mjs';

test('backup restores into isolation, retains live database and rotates expired snapshots',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'abuz-drill-'));const {db}=openDatabase(path.join(dir,'live.sqlite'));
 try{
  const folder=path.join(dir,'backups');await fs.mkdir(folder);const old=path.join(folder,'shop-old.sqlite');await fs.writeFile(old,'expired');await fs.utimes(old,new Date(0),new Date(0));
  const file=await makeBackup(db,folder);const before=db.prepare('SELECT count(*) AS n FROM products').get().n;
  assert.equal((await verifyBackup(file)).ok,true);assert.equal(db.prepare('SELECT count(*) AS n FROM products').get().n,before);assert.equal(before,16);assert.equal((await fs.stat(file)).mode&0o777,0o600);assert.equal((await fs.readdir(folder)).some(x=>x.endsWith('.partial')),false);await assert.rejects(fs.stat(old));
  const corrupt=path.join(dir,'bad.sqlite');await fs.writeFile(corrupt,'invalid');await assert.rejects(verifyBackup(corrupt));
 }finally{db.close();await fs.rm(dir,{recursive:true,force:true})}
});

test('maintenance warns on missing backups, recovers and alerts without customer information',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'abuz-monitor-'));const {db}=openDatabase(path.join(dir,'live.sqlite'));const logs=[],alerts=[];const folder=path.join(dir,'backups');
 const monitor=createMaintenance(db,{backupDir:folder,log:text=>logs.push(text),notify:(...args)=>alerts.push(args)});
 try{assert.equal((await monitor.check()).checks.backup,'missing');const alertCount=alerts.length;await monitor.check();assert.equal(alerts.length,alertCount);
  await makeBackup(db,folder);assert.equal((await monitor.check()).checks.backup,'ok');for(let i=0;i<5;i++)monitor.record('checkout');assert.equal((await monitor.check()).checks.checkout,'failed');assert.ok(logs.every(line=>!line.includes(dir)&&!line.includes('@')));
  const notifier=createNotifications(db,{env:{}});notifier.queueSystemError('/api/orders/private-customer-id?email=private@example.test','secret-token');const detail=db.prepare("SELECT detail FROM notification_outbox WHERE kind='system_error' ORDER BY id DESC LIMIT 1").get().detail;assert.equal(detail,'checkout-api · maintenance');
 }finally{await monitor.close();db.close();await fs.rm(dir,{recursive:true,force:true})}
});
