import {openDatabase} from '../lib/database.mjs';
const {db}=openDatabase();
console.log('Database migrations applied. Products: '+db.prepare('SELECT count(*) AS n FROM products').get().n);
db.close();
