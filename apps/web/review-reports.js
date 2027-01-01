import {openDatabase} from './database.js';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const db=await openDatabase(process.env,root);
try {
  console.log(JSON.stringify(await db.all('SELECT id,from_id,to_id,reason,created FROM reports ORDER BY created DESC'),null,2));
} finally {await db.close();}
