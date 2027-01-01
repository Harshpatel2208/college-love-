import pg from 'pg';
import {AsyncLocalStorage} from 'node:async_hooks';

// All application SQL uses ? only for values. PostgreSQL uses $1, $2, ...
function placeholders(sql) {
  let index=0;
  return sql.replace(/\?/g,()=>'$'+(++index));
}

export function createDatabase({query, withTransaction, close}) {
  const context=new AsyncLocalStorage();
  const execute=(sql,args=[]) => (context.getStore() || query)(placeholders(sql),args);
  const normalize=row=>row && Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v==='bigint'?Number(v):v]));
  const transaction=fn=>withTransaction(txQuery=>context.run(txQuery,fn));
  return {
    async schema(sql) {
      await transaction(async()=>{
        await execute('SELECT pg_advisory_xact_lock(83241017)');
        for (const statement of sql.split(';').map(s=>s.trim()).filter(Boolean)) await execute(statement);
      });
    },
    async get(sql,...args) {return normalize((await execute(sql,args)).rows[0]);},
    async all(sql,...args) {return (await execute(sql,args)).rows.map(normalize);},
    async run(sql,...args) {const r=await execute(sql,args);return {changes:r.rowCount};},
    transaction,
    close
  };
}

export async function openDatabase(env) {
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL must point to a PostgreSQL database.');
  const pool=new pg.Pool({connectionString:env.DATABASE_URL,max:5,connectionTimeoutMillis:10000,idleTimeoutMillis:30000,
    types:{getTypeParser:(oid,format)=>oid===20 ? Number : pg.types.getTypeParser(oid,format)}});
  pool.on('error',error=>console.error('Idle PostgreSQL connection error:',error.message));
  return createDatabase({
    query:(sql,args)=>pool.query(sql,args),
    async withTransaction(fn) {
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        const result=await fn((sql,args)=>client.query(sql,args));
        await client.query('COMMIT');return result;
      } catch(error) {await client.query('ROLLBACK').catch(()=>{});throw error;}
      finally {client.release();}
    },
    close:()=>pool.end()
  });
}
