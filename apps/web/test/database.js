import {PGlite} from '@electric-sql/pglite';
import {createDatabase, openDatabase} from '../database.js';

export async function testDatabase() {
  if (process.env.TEST_DATABASE_URL) return openDatabase({DATABASE_URL:process.env.TEST_DATABASE_URL});
  const db=new PGlite();
  return createDatabase({
    query:(sql,args)=>db.query(sql,args),
    withTransaction:fn=>db.transaction(tx=>fn((sql,args)=>tx.query(sql,args))),
    close:()=>db.close()
  });
}
