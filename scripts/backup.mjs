import {openDatabase,makeBackup} from '../lib/database.mjs';
const {db}=openDatabase();
await makeBackup(db);console.log('Backup saved and integrity checked in the private backup directory.');db.close();
