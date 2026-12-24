import {randomBytes,randomUUID,scryptSync,timingSafeEqual} from 'node:crypto';
import {sha,now,AppError} from './database.mjs';
export function hashPassword(password){
 if(typeof password!=='string'||password.length<12||password.length>256)throw new AppError('Use a password between 12 and 256 characters');
 const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex');
}
function checkPassword(password,stored){
 const [salt,expected]=stored.split(':');const actual=scryptSync(String(password),salt,64);return timingSafeEqual(actual,Buffer.from(expected,'hex'));
}
export function reauthenticate(db,admin,password){
 const user=db.prepare('SELECT password_hash FROM admin_users WHERE id=? AND enabled=1').get(admin.id);
 if(!user||typeof password!=='string'||password.length>256||!checkPassword(password,user.password_hash))throw new AppError('Enter your current admin password to authorize this action',401);
}
export function createAdmin(db,username,password){
 if(typeof username!=='string'||!/^[-a-zA-Z0-9_.@]{3,100}$/.test(username))throw new AppError('Use a valid admin username');
 const id=randomUUID();db.prepare('INSERT INTO admin_users(id,username,password_hash,created_at) VALUES(?,?,?,?)').run(id,username.toLowerCase(),hashPassword(password),now());return id;
}
const dummy=hashPassword(randomBytes(32).toString('hex'));
export function login(db,username,password){
 if(typeof username!=='string'||typeof password!=='string'||password.length>256)throw new AppError('Invalid username or password',401);
 const user=db.prepare('SELECT * FROM admin_users WHERE username=? AND enabled=1').get(username.toLowerCase());
 const valid=checkPassword(password,user?.password_hash||dummy);
 if(!user||!valid)throw new AppError('Invalid username or password',401);
 const token=randomBytes(32).toString('base64url');db.prepare('DELETE FROM admin_sessions WHERE expires_at<?').run(Date.now());
 db.prepare('INSERT INTO admin_sessions VALUES(?,?,?)').run(sha(token),user.id,Date.now()+8*3600000);return token;
}
export function currentAdmin(db,req){
 const cookie=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('abuz_admin='));
 if(!cookie)return null;
 return db.prepare('SELECT u.id,u.username FROM admin_sessions s JOIN admin_users u ON u.id=s.admin_id WHERE s.token_hash=? AND s.expires_at>? AND u.enabled=1').get(sha(cookie.slice(11)),Date.now())||null;
}
export function requireAdmin(db,req){const admin=currentAdmin(db,req);if(!admin)throw new AppError('Admin sign-in required',401);return admin}
export function cookie(token){return 'abuz_admin='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800'+(process.env.NODE_ENV==='production'?'; Secure':'')}
export function orderTokenHash(token){
 if(typeof token!=='string'||token.length<24||token.length>200)throw new AppError('Order access token required',404);
 return sha(token);
}
