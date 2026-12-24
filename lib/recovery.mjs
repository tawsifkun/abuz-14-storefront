import {DatabaseSync,backup} from 'node:sqlite';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
// Read-only source; restoration always goes into a new private temporary directory.
export async function verifyBackup(filename){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'abuz-restore-drill-'));await fs.chmod(dir,0o700);let source,restored;
 try{source=new DatabaseSync(filename,{readOnly:true});if(source.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Backup integrity failed');
  const target=path.join(dir,'restored.sqlite');await backup(source,target);await fs.chmod(target,0o600);restored=new DatabaseSync(target,{readOnly:true});
  if(restored.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||restored.prepare('PRAGMA foreign_key_check').all().length)throw Error('Restored integrity failed');
  const tables=source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
  for(const {name} of tables){const safe='"'+name.replaceAll('"','""')+'"';if(source.prepare('SELECT count(*) AS n FROM '+safe).get().n!==restored.prepare('SELECT count(*) AS n FROM '+safe).get().n)throw Error('Restored counts differ')}
  return {ok:true,tablesVerified:tables.length};
 }finally{restored?.close();source?.close();await fs.rm(dir,{recursive:true,force:true})}
}
