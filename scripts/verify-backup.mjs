import fs from 'node:fs/promises';
import path from 'node:path';
import {root} from '../lib/database.mjs';
import {verifyBackup} from '../lib/recovery.mjs';
try{let file=process.argv[2];if(!file){const dir=path.resolve(root,process.env.ABUZ14_BACKUPS||'backups');const names=(await fs.readdir(dir)).filter(x=>/^shop-.*\.sqlite$/.test(x)).sort();if(!names.length)throw Error('No verified backup available');file=path.join(dir,names.at(-1))}const result=await verifyBackup(path.resolve(file));console.log(JSON.stringify({event:'restore_drill',...result}));}catch{console.error('{"event":"restore_drill","ok":false}');process.exitCode=1}
