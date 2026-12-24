import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createShopServer} from '../server.mjs';
import {robots} from '../lib/seo.mjs';

test('deployment serves every policy page and exposes no private files',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'abuz-deploy-'));
 const app=createShopServer({dbPath:path.join(dir,'shop.sqlite'),backups:false,reconcile:false,notifications:false});
 const {port}=await app.start(0);const origin='http://127.0.0.1:'+port;
 t.after(async()=>{await app.close();await fs.rm(dir,{recursive:true,force:true})});
 for(const [url,title] of Object.entries({'privacy-policy':'Privacy Policy','terms-conditions':'Terms and Conditions','refund-policy':'Refund Policy','cancellation-policy':'Cancellation Policy','delivery-policy':'Delivery Policy','contact-us':'Contact Us','about-us':'About Abu’z 14'})){
  const response=await fetch(origin+'/'+url);assert.equal(response.status,200,url);assert.match(response.headers.get('content-type'),/text\/html/);const html=await response.text();assert.ok(html.includes('<h1>'+title+'</h1>'),url);assert.ok(html.includes('[OWNER TO'),url);
  assert.equal((await fetch(origin+'/'+url,{method:'HEAD'})).status,200,url+' HEAD');
 }
 assert.equal((await fetch(origin+'/api/admin/maintenance')).status,401);
 for(const file of ['/storefront.css','/shop-core.js','/storefront-ui.js','/assets/hero-boutique.jpg'])assert.equal((await fetch(origin+file)).status,200,file);
 const missing=await fetch(origin+'/not-a-real-page',{headers:{Accept:'text/html'}});assert.equal(missing.status,404);assert.match(await missing.text(),/That page isn’t here/);
 const home=await (await fetch(origin)).text();assert.ok(home.includes('href="/privacy-policy"'));assert.ok(home.includes('href="/terms-conditions"'));assert.equal((await (await fetch(origin+'/api/health')).json()).ok,true);
 for(const url of ['/.env','/.git/config','/data/shop.sqlite','/backups','/server.mjs'])assert.equal((await fetch(origin+url)).status,404,url);
});

test('staging is excluded from indexing even when running production Node over HTTPS',()=>{
 const oldNode=process.env.NODE_ENV,oldStage=process.env.ABUZ14_ENV;
 try{process.env.NODE_ENV='production';process.env.ABUZ14_ENV='staging';assert.match(robots('https://stage.example.com'),/Disallow: \//)}finally{if(oldNode===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=oldNode;if(oldStage===undefined)delete process.env.ABUZ14_ENV;else process.env.ABUZ14_ENV=oldStage}
});
