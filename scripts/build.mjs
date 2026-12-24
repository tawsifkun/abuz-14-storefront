// The app is vanilla JS: validate deployable sources without rewriting the design.
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {Script} from 'node:vm';
const root=path.resolve(import.meta.dirname,'..');
async function walk(dir){const result=[];for(const entry of await fs.readdir(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())result.push(...await walk(file));else result.push(file)}return result}
for(const dir of ['dist','lib','scripts','tests'])for(const file of await walk(path.join(root,dir))){if(/\.(mjs|js)$/.test(file)){const result=spawnSync(process.execPath,['--check',file],{stdio:'inherit'});if(result.status!==0)process.exit(1)}if(file.endsWith('.html')){const html=await fs.readFile(file,'utf8');for(const match of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)){if(match[1].trim()&&!match[0].includes('application/ld+json'))new Script(match[1],{filename:file})}}}
const result=spawnSync(process.execPath,['--check',path.join(root,'server.mjs')],{stdio:'inherit'});if(result.status!==0)process.exit(1);
for(const file of ['catalog.json','dist/index.html','assets/hero-boutique.png','assets/logo-small.png'])await fs.access(path.join(root,file));
console.log('Build passed: server, browser scripts, inline scripts and required assets.');
