import {AsyncLocalStorage} from 'node:async_hooks';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

export async function openDatabase(env, root) {
  const remote=env.TURSO_DATABASE_URL;
  if (env.VERCEL && !remote) throw new Error('TURSO_DATABASE_URL is required on Vercel.');
  const dir=env.DATA_DIR || path.join(root,'data');
  if (!remote && dir!==':memory:') mkdirSync(dir,{recursive:true});
  const url=remote || (dir===':memory:' ? 'file::memory:' : pathToFileURL(path.resolve(dir,'campus.sqlite')).href);
  const {createClient}=remote ? await import('@libsql/client/web') : await import('@libsql/client');
  const client=createClient({url, ...(remote ? {authToken:env.TURSO_AUTH_TOKEN} : {})});
  const context=new AsyncLocalStorage();
  const execute=(sql,args=[]) => (context.getStore() || client).execute({sql,args});
  return {
    async schema(sql) {await client.executeMultiple(sql);},
    async get(sql,...args) {return (await execute(sql,args)).rows[0];},
    async all(sql,...args) {return (await execute(sql,args)).rows;},
    async run(sql,...args) {const r=await execute(sql,args);return {changes:r.rowsAffected};},
    async transaction(fn) {
      const tx=await client.transaction('write');
      try {const result=await context.run(tx,fn);await tx.commit();return result;}
      catch(e) {await tx.rollback().catch(()=>{});throw e;}
      finally {tx.close();}
    },
    close() {client.close();}
  };
}
