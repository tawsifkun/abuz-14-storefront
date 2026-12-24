import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {openDatabase} from '../lib/database.mjs';
import {createAdmin} from '../lib/auth.mjs';
if(!process.stdin.isTTY)throw Error('Run this command in an interactive Terminal; password input is hidden.');
const terminal=createInterface({input:process.stdin,output:process.stdout});
const username=await terminal.question('Admin username: ');terminal.close();
process.stdout.write('Admin password (at least 12 characters; hidden): ');
const muted=new Writable({write(chunk,encoding,done){done()}});
const hidden=createInterface({input:process.stdin,output:muted,terminal:true});
const password=await hidden.question('');hidden.close();process.stdout.write('\n');
const {db}=openDatabase();
try{createAdmin(db,username,password);console.log('Admin account created. Sign in through Admin on the website.')}finally{db.close()}
