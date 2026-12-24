// Check the release file set; never print matched secret values.
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const files=['package.json','server.mjs','catalog.json','Dockerfile','deploy','.github','lib','migrations','scripts','dist','assets','tests','docs','README.md','.env.example','.gitignore','.dockerignore','.node-version'];
const patterns=[/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,/gh[pousr]_[A-Za-z0-9]{30,}/,/github_pat_[A-Za-z0-9_]{40,}/,/AKIA[A-Z0-9]{16}/,/(?:SSLCOMMERZ_STORE_PASSWORD|ABUZ14_RESEND_KEY|TURNSTILE_SECRET_KEY)[ \t]*=[ \t]*[^\s#][^\n]{7,}/];
async function scan(file){const stat=await fs.stat(file);if(stat.isDirectory()){for(const name of await fs.readdir(file))await scan(path.join(file,name));return}if(/\.(png|webp|jpe?g|gif)$/i.test(file))return;const text=await fs.readFile(file,'utf8');if(patterns.some(pattern=>pattern.test(text)))throw Error('Possible secret in '+path.relative(root,file)+'; inspect privately before release')}
for(const file of files)await scan(path.join(root,file));
console.log('Release source scan passed. Private data/env files are excluded by ignore rules and Docker allowlist; review staged Git files before pushing.');
