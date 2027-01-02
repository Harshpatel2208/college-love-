import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server.js';
import {testDatabase} from './database.js';

test('verified profiles, mutual matching, private chat, safety and deletion', async t => {
  const codes=new Map();
  const app=await createApp({database:await testDatabase(),env:{COLLEGE_DOMAINS:'ac.in',PUBLIC_ORIGIN:'http://localhost:3000'},
    sendMail:async (email,code)=>codes.set(email,code)});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  t.after(()=>app.close());
  const base='http://127.0.0.1:'+app.server.address().port;
  async function call(route,method='GET',data,token) {
    const r=await fetch(base+'/api'+route,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(data?{body:JSON.stringify(data)}:{})});
    return {status:r.status,...await r.json()};
  }
  assert.equal((await call('/discover')).status,401);
  assert.equal((await call('/auth/request','POST',{email:'someone@example.com'})).status,400);
  async function account(email,name) {
    assert.equal((await call('/auth/request','POST',{email})).status,200);
    assert.equal((await call('/auth/verify','POST',{email,code:'000000'})).status,400);
    const session=await call('/auth/verify','POST',{email,code:codes.get(email)});
    assert.equal(session.status,200);
    const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aXcAAAAASUVORK5CYII=';
    const photos=[];
    for(let i=0;i<2;i++) {
      const upload=await call('/media','POST',{base64:png},session.token);
      assert.equal(upload.status,201);photos.push(upload.id);
    }
    const profile=await call('/me','PUT',{name,college:'Test College',age:21,photos,course:'CS'},session.token);
    assert.equal(profile.status,200);
    return {token:session.token,id:profile.user.id};
  }
  const a=await account('a@college.ac.in','A'), b=await account('b@college.ac.in','B');
  const credentials={username:'Campus_A',password:'test-only password 123'};
  assert.equal((await call('/auth/credentials','POST',credentials)).status,401);
  assert.equal((await call('/auth/credentials','POST',credentials,a.token)).status,201);
  assert.equal((await call('/auth/credentials','POST',credentials,b.token)).status,409);
  assert.equal((await call('/auth/password','POST',{...credentials,password:'wrong password'})).status,401);
  const login=await call('/auth/password','POST',credentials);
  assert.equal(login.status,200);
  assert.equal((await call('/me','GET',null,login.token)).user.username,'campus_a');
  assert.equal((await call('/discover','GET',null,a.token)).profiles[0].id,b.id);
  assert.equal((await call('/likes','POST',{id:b.id,note:'Hello'},a.token)).matched,false);
  assert.equal((await call('/likes','GET',null,b.token)).likes[0].note,'Hello');
  const match=await call('/likes','POST',{id:a.id},b.token);
  assert.equal(match.matched,true);
  assert.equal((await call('/matches','GET',null,a.token)).matches.length,1);
  assert.equal((await call('/matches/'+match.matchId+'/messages','POST',{text:'Hi'},a.token)).status,201);
  assert.deepEqual((await call('/matches/'+match.matchId+'/messages','GET',null,b.token)).messages.map(m=>m.body),['Hello','Hi']);
  assert.equal((await call('/poll','POST',{choice:'Momos'},a.token)).status,200);
  assert.equal((await call('/poll','GET',null,b.token)).counts[0].count,1);
  assert.equal((await call('/report','POST',{id:b.id,reason:'Test report'},a.token)).status,200);
  assert.equal((await call('/matches/'+match.matchId+'/messages','GET',null,b.token)).status,404);
  assert.equal((await call('/discover','GET',null,b.token)).profiles.length,0);
  assert.equal((await call('/me','DELETE',null,a.token)).status,200);
  assert.equal((await call('/me','GET',null,a.token)).status,401);
});
