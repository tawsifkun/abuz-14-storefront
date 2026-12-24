import fs from 'node:fs/promises';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {root} from './database.mjs';

// Fixed labels and aggregate counts only: never collect URLs, bodies or customer fields.
export function createMaintenance(db,{notify=()=>{},env=process.env,log=console.log,backups=true,backupDir=env.ABUZ14_BACKUPS||'backups'}={}){
 const counters=[];const states=new Map();let snapshot={checkedAt:null,checks:{},counts:{}},running;
 function record(kind){if(!['backend','checkout','payment'].includes(kind))return;const now=Date.now();counters.push({kind,time:now});while(counters.length>1000||counters[0]?.time<now-3600000)counters.shift()}
 async function check(){if(running)return running;running=(async()=>{
  const checks={},counts={},date=Date.now(),cutoff=new Date(date-3600000).toISOString();
  try{const start=performance.now();checks.database=db.prepare('PRAGMA quick_check').get().quick_check==='ok'?'ok':'failed';checks.databaseLatency=performance.now()-start>250?'slow':'ok';
   counts.failedCheckouts=db.prepare("SELECT count(*) AS n FROM checkouts WHERE status='failed' AND updated_at>=?").get(cutoff).n;
   counts.paymentFailures=db.prepare("SELECT count(*) AS n FROM payment_attempts WHERE state IN('failed','unknown') AND updated_at>=?").get(cutoff).n;
   counts.delayedPayments=db.prepare("SELECT count(*) AS n FROM payment_attempts WHERE state IN('creating','pending') AND updated_at<?").get(new Date(date-1800000).toISOString()).n;
   counts.paymentReview=db.prepare("SELECT count(*) AS n FROM payment_attempts WHERE state IN('review-required','unknown')").get().n;
   counts.notificationFailures=db.prepare("SELECT count(*) AS n FROM notification_outbox WHERE status IN('failed','uncertain')").get().n;
   checks.checkout=counts.failedCheckouts>=5||counters.filter(x=>x.kind==='checkout'&&x.time>=date-3600000).length>=5?'failed':'ok';
   checks.payment=counts.paymentFailures>=3||counts.paymentReview>0||counts.delayedPayments>0||counters.filter(x=>x.kind==='payment'&&x.time>=date-3600000).length>=3?'attention':'ok';
   checks.backend=counters.filter(x=>x.kind==='backend'&&x.time>=date-3600000).length>=3?'failed':'ok';checks.notifications=counts.notificationFailures?'attention':'ok';
  }catch{checks.database='failed'}
  const folder=path.resolve(root,backupDir);
  if(backups)try{const names=(await fs.readdir(folder)).filter(x=>/^shop-.*\.sqlite$/.test(x));let newest=0;for(const name of names)newest=Math.max(newest,(await fs.stat(path.join(folder,name))).mtimeMs);checks.backup=date-newest>Number(env.ABUZ14_BACKUP_MAX_AGE_HOURS||8)*3600000?'stale':'ok';const disk=await fs.statfs(folder);checks.storage=disk.bavail/Math.max(1,disk.blocks)<.15?'low':'ok'}catch{checks.backup='missing'}
  for(const [key,state] of Object.entries(checks)){if(states.get(key)===state)continue;states.set(key,state);log(JSON.stringify({event:'maintenance',check:key,state}));if(state!=='ok')try{notify('monitor-'+key,'maintenance')}catch{log('{"event":"maintenance","check":"alert_queue","state":"failed"}')}}
  snapshot={checkedAt:new Date().toISOString(),checks,counts};return snapshot;
 })().finally(()=>{running=null});return running}
 let timer;
 return {record,check,snapshot:()=>snapshot,start(){if(!timer){timer=setInterval(()=>check(),60000);timer.unref()}return check()},async close(){clearInterval(timer);await running}};
}
