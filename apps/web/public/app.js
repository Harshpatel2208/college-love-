const app = document.querySelector('#app');
const toast = document.querySelector('#toast');
const state = {user:null, screen:'Discover', authEmail:'', authStep:0, profiles:[], likes:[], matches:[], poll:null, chat:null, messages:[], editing:false, photos:[], collegeFilter:''};
const tabs = [['Discover','⌁'],['Likes','♡'],['Chats','▤'],['Polls','▥'],['Me','♙']];
const esc = v => String(v ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
let timer, pollTimer, busy = false;
function note(text) {toast.textContent=text;toast.style.display='block';clearTimeout(timer);timer=setTimeout(()=>toast.style.display='none',2600);}
async function api(url, method='GET', data) {
  const r=await fetch('/api'+url,{method,credentials:'same-origin',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});
  const result=await r.json();
  if (!r.ok) throw new Error(result.error || 'Request failed.');
  return result;
}
function run(fn) {
  return async event => {
    if(event) event.preventDefault();
    if(busy) return;
    busy=true;
    try {await fn(event);} catch(e) {note(e.message);} finally {busy=false;}
  };
}
function shell(content, navigation=true) {
  app.innerHTML='<header><div class="brand"><span class="logo">♥</span>Campus Love</div><span class="badge">'+(state.user?'STUDENT':'WELCOME')+'</span></header><main>'+content+'</main>'+
    (navigation?'<nav>'+tabs.map(([t,i])=>'<button data-tab="'+t+'" class="'+(state.screen===t?'active':'')+'"><span>'+i+'</span>'+t+'</button>').join('')+'</nav>':'');
  document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=run(()=>navigate(b.dataset.tab)));
}
function button(label, action, cls='full', id='') {return '<button class="'+cls+'" data-action="'+action+'" data-id="'+esc(id)+'">'+esc(label)+'</button>';}
function bindActions() {
  document.querySelectorAll('[data-action]').forEach(b=>b.onclick=run(()=>action(b.dataset.action,b.dataset.id)));
}
function auth() {
  shell('<div class="hero"><div class="heart">💘</div><h1>Meet your campus.</h1><p>Connect with verified college students.</p></div>'+
    (state.authStep===0 ?
      '<h2>Sign in with college email</h2><p class="muted">We’ll send a verification code to your inbox.</p><form id="auth"><label>College email<input name="email" type="email" required autocomplete="email" placeholder="you@college.ac.in"></label><button class="primary full">Send code</button></form>' :
      '<h2>Check your inbox</h2><p class="muted">Enter the six-digit code sent to '+esc(state.authEmail)+'.</p><form id="auth"><label>Verification code<input name="code" required pattern="[0-9]{6}" inputmode="numeric" autocomplete="one-time-code"></label><button class="primary full">Verify email</button></form>'+button('Change email','change-email')),false);
  document.querySelector('#auth').onsubmit=run(async e=>{
    const f=new FormData(e.target);
    if(state.authStep===0) {state.authEmail=String(f.get('email'));await api('/auth/request','POST',{email:state.authEmail});state.authStep=1;auth();note('Code sent');}
    else {const r=await api('/auth/verify','POST',{email:state.authEmail,code:f.get('code')});state.user=r.user;state.editing=!r.user.complete;state.photos=photoIds(r.user);state.screen=state.editing?'Me':'Discover';await refresh();}
  });
  bindActions();
}
function photoIds(user) {return (user.photos||[]).map(p=>p.split('/').at(-1));}
async function navigate(screen) {state.screen=screen;state.chat=null;state.editing=false;clearInterval(pollTimer);await refresh();}
async function refresh() {
  if(!state.user) return auth();
  if(!state.user.complete || state.editing) {state.screen='Me';return profileForm();}
  if(state.screen==='Discover') {state.profiles=(await api('/discover'+(state.collegeFilter?'?college='+encodeURIComponent(state.collegeFilter):''))).profiles;discover();}
  if(state.screen==='Likes') {state.likes=(await api('/likes')).likes;likes();}
  if(state.screen==='Chats') {state.matches=(await api('/matches')).matches;chats();}
  if(state.screen==='Polls') {state.poll=await api('/poll');polls();}
  if(state.screen==='Me') me();
}
function discover() {
  const p=state.profiles[0];
  let html='<div class="row"><div><div class="eyebrow">CAMPUS DISCOVERY</div><h1>Discover</h1></div>'+button('Filter','filter','small')+'</div>';
  if(!p) html+='<div class="panel empty"><h2>No profiles yet</h2><p class="muted">New verified students will appear here when they complete their profiles.</p>'+button('Refresh','refresh','primary')+'</div>';
  else html+='<article class="card" id="swipe"><div class="gallery">'+p.photos.map(url=>'<img class="photo" alt="Profile photo" src="'+esc(url)+'">').join('')+'</div>'+
    '<div class="cardbody"><h1>'+esc(p.name)+', '+p.age+'</h1><p class="muted">✓ Verified student · '+esc(p.college)+'</p><div class="tags">'+[p.course,p.year,p.intent].filter(Boolean).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+'</div>'+
    (p.bio?'<p>'+esc(p.bio)+'</p>':'')+'</div></article>'+
    '<div class="actions">'+button('✕','pass','',p.id)+button('✎','comment','',p.id)+button('★','super','',p.id)+button('♥','like','primary',p.id)+'</div>'+
    '<div class="row">'+button('Super comment','super-comment','small',p.id)+'</div>'+
    '<div class="row">'+button('Report / block','report','small',p.id)+'<span class="muted">Swipe or use buttons</span></div>';
  shell(html);bindActions();
  const card=document.querySelector('#swipe');
  if(card) {
    let x=null,y=null;
    card.addEventListener('touchstart',e=>{x=e.touches[0].clientX;y=e.touches[0].clientY;},{passive:true});
    card.addEventListener('touchend',e=>{if(x===null)return;const dx=e.changedTouches[0].clientX-x,dy=e.changedTouches[0].clientY-y;x=null;if(Math.abs(dx)>90&&Math.abs(dx)>Math.abs(dy))run(()=>action(dx>0?'like':'pass',p.id))();},{passive:true});
  }
}
function likes() {
  shell('<h1>Likes you</h1><p class="muted">Students who have liked your profile.</p>'+
    (state.likes.length?state.likes.map(p=>'<div class="list"><img src="'+esc(p.photos[0])+'" alt=""><div class="grow"><h3>'+esc(p.name)+'</h3><p class="muted">'+esc(p.note || p.college)+'</p></div>'+button('Like back','like','small',p.id)+'</div>').join(''):'<div class="panel empty">No incoming likes yet.</div>'));
  bindActions();
}
function chats() {
  if(state.chat) return chatView();
  shell('<h1>Chats</h1><p class="muted">Mutual matches appear here.</p>'+
    (state.matches.length?state.matches.map(m=>'<div class="list"><img src="'+esc(m.profile.photos[0])+'" alt=""><div class="grow"><h3>'+esc(m.profile.name)+'</h3><p class="muted">'+esc(m.last?.body || 'Start a conversation')+'</p></div>'+button('Open','chat','small',m.id)+'</div>').join(''):'<div class="panel empty">No matches yet.</div>'));
  bindActions();
}
function chatView() {
  const m=state.matches.find(x=>x.id===state.chat);
  if(!m) return navigate('Chats');
  shell(button('← Chats','back-chat','small')+'<h1>'+esc(m.profile.name)+'</h1><div id="messages">'+messageHtml()+'</div>'+
    '<form id="send"><label>Message<input name="text" maxlength="2000" required placeholder="Say something"></label><button class="primary full">Send</button></form>'+
    button('Report / block','report','small',m.profile.id)+button('Unmatch','unmatch','small danger',m.id));
  bindActions();
  document.querySelector('#send').onsubmit=run(async e=>{
    const input=e.target.elements.text, text=input.value.trim();if(!text)return;
    await api('/matches/'+state.chat+'/messages','POST',{text});input.value='';await loadMessages();
  });
  clearInterval(pollTimer);pollTimer=setInterval(()=>loadMessages().catch(()=>{}),4000);
}
function messageHtml() {return state.messages.map(m=>'<div class="bubble '+(m.sender===state.user.id?'mine':'')+'">'+esc(m.body)+'</div>').join('');}
async function loadMessages() {
  const id=state.chat;if(!id)return;
  const result=await api('/matches/'+id+'/messages');
  if(state.chat!==id)return;
  const changed=JSON.stringify(result.messages)!==JSON.stringify(state.messages);state.messages=result.messages;
  if(changed && document.querySelector('#messages'))document.querySelector('#messages').innerHTML=messageHtml();
}
function polls() {
  const p=state.poll;
  shell('<h1>Campus polls</h1><div class="panel"><div class="eyebrow">CAMPUS POLL</div><h2>'+esc(p.question)+'</h2>'+
    p.options.map(x=>button((p.vote===x?'✓ ':'')+x+' · '+(p.counts.find(c=>c.choice===x)?.count||0),'vote','full '+(p.vote===x?'primary':''),x)).join('')+'</div>');
  bindActions();
}
function me() {
  const u=state.user;
  shell('<h1>'+esc(u.name)+'</h1><p class="muted">'+esc(u.college)+' · '+u.age+'</p><div class="thumbs">'+u.photos.map(p=>'<img src="'+esc(p)+'" alt="Your photo">').join('')+'</div>'+
    '<div class="panel"><p>'+esc(u.bio)+'</p><p class="muted">'+esc(u.course)+' · '+esc(u.year)+' · '+esc(u.intent)+'</p>'+button('Edit profile','edit','primary full')+'</div>'+
    button(u.exam?'Turn off exam mode':'Turn on exam mode','exam')+'<p class="muted">Exam mode hides your profile from discovery.</p>'+
    button('Blocked profiles','blocks')+button('Sign out','logout')+button('Delete account','delete','full danger'));
  bindActions();
}
function profileForm() {
  const u=state.user;
  shell('<div class="eyebrow">PROFILE SETUP</div><h1>'+(u.complete?'Edit profile':'Create your profile')+'</h1>'+
    '<p class="muted">Add your details and at least two photos. Students must be 18 or older.</p>'+
    '<form id="profile">'+[['name','Name','text'],['college','College','text'],['age','Age','number'],['course','Department','text'],['year','Year','text'],['intent','Looking for','text']].map(([k,l,t])=>'<label>'+l+'<input name="'+k+'" type="'+t+'" value="'+esc(u[k])+'" '+(['name','college','age'].includes(k)?'required':'')+(k==='age'?' min="18" max="120"':' maxlength="100"')+'></label>').join('')+
    '<label>Bio<textarea name="bio" maxlength="280">'+esc(u.bio)+'</textarea></label><label>Add photos (JPEG, PNG, WebP, up to 3 MB each)<input id="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><div class="thumbs" id="thumbs"></div><button class="primary full">Save profile</button></form>'+
    (u.complete?button('Cancel','cancel-edit'):''),!!u.complete);
  renderThumbs();bindActions();
  document.querySelector('#photos').onchange=run(async e=>{
    const files=[...e.target.files];
    if(state.photos.length+files.length>6) throw new Error('Choose at most six photos.');
    for(const f of files) {
      if(f.size>3*1024*1024) throw new Error('Each photo must be under 3 MB.');
      const base64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(f);});
      const r=await api('/media','POST',{base64});state.photos.push(r.id);
    }
    e.target.value='';renderThumbs();
  });
  document.querySelector('#profile').onsubmit=run(async e=>{
    const data=Object.fromEntries(new FormData(e.target));delete data[''];data.photos=state.photos;data.exam=u.exam;
    const r=await api('/me','PUT',data);state.user=r.user;state.editing=false;state.screen='Discover';await refresh();note('Profile saved');
  });
}
function renderThumbs() {
  const el=document.querySelector('#thumbs');if(!el)return;
  el.innerHTML=state.photos.map((id,i)=>'<div><img src="/api/photos/'+esc(id)+'" alt="Selected photo">'+button('Remove','remove-photo','small',i)+'</div>').join('');
  bindActions();
}
function dialog(title, content, submit) {
  const d=document.createElement('dialog');d.innerHTML='<h2>'+esc(title)+'</h2><form>'+content+'<div class="row"><button type="button" class="cancel">Cancel</button><button class="primary">Continue</button></div></form>';
  document.body.append(d);d.querySelector('.cancel').onclick=()=>d.close();
  d.onclose=()=>d.remove();
  d.querySelector('form').onsubmit=run(async e=>{await submit(new FormData(e.target));d.close();});d.showModal();
}
async function action(a,id) {
  if(a==='change-email') {state.authStep=0;return auth();}
  if(a==='refresh') return refresh();
  if(a==='filter') return dialog('Filter by college','<label>Exact college name (leave empty for all)<input name="college" value="'+esc(state.collegeFilter)+'"></label>',async f=>{state.collegeFilter=String(f.get('college')).trim();await refresh();});
  if(a==='pass') {await api('/pass','POST',{id});return refresh();}
  if(a==='like') {const r=await api('/likes','POST',{id});note(r.matched?'It’s a match! 💞':'Like sent');return refresh();}
  if(a==='super') {const r=await api('/likes','POST',{id,kind:'super'});note(r.matched?'It’s a match! 💞':'Super like sent');return refresh();}
  if(a==='comment' || a==='super-comment') return dialog(a==='super-comment'?'Super comment':'Comment with a like','<label>Note<input name="note" maxlength="140" required></label>',async f=>{const r=await api('/likes','POST',{id,note:f.get('note'),kind:a==='super-comment'?'superComment':'like'});note(r.matched?'It’s a match! 💞':'Like sent');await refresh();});
  if(a==='report') return dialog('Report or block','<label>Reason<select name="reason"><option value="">Block only</option><option>Fake profile</option><option>Harassment</option><option>Inappropriate photo</option><option>Under 18</option><option>Other</option></select></label>',async f=>{const reason=f.get('reason');await api(reason?'/report':'/block','POST',{id,reason});note('Profile blocked');await refresh();});
  if(a==='chat') {state.chat=id;state.messages=[];await loadMessages();return chats();}
  if(a==='back-chat') {state.chat=null;clearInterval(pollTimer);return refresh();}
  if(a==='unmatch') return dialog('Unmatch?','<p>This removes the conversation for both people.</p>',async()=>{await api('/matches/'+id,'DELETE');state.chat=null;clearInterval(pollTimer);await refresh();});
  if(a==='vote') {await api('/poll','POST',{choice:id});return refresh();}
  if(a==='edit') {state.editing=true;state.photos=photoIds(state.user);return profileForm();}
  if(a==='cancel-edit') {state.editing=false;return me();}
  if(a==='remove-photo') {state.photos.splice(Number(id),1);return renderThumbs();}
  if(a==='exam') {const u=state.user;const r=await api('/me','PUT',{...u,photos:photoIds(u),exam:!u.exam});state.user=r.user;return me();}
  if(a==='blocks') {const r=await api('/blocks');return dialog('Blocked profiles',r.blocked.length?r.blocked.map(x=>'<label><input type="checkbox" name="unblock" value="'+esc(x.id)+'"> Unblock '+esc(x.name)+'</label>').join(''):'<p>No blocked profiles.</p>',async f=>{for(const id of f.getAll('unblock'))await api('/unblock','POST',{id});});}
  if(a==='logout') {await api('/auth/logout','POST',{});return reset();}
  if(a==='delete') return dialog('Delete account?','<p>Your profile, photos and conversations will be permanently deleted.</p>',async()=>{await api('/me','DELETE');reset();});
}
function reset() {clearInterval(pollTimer);state.user=null;state.authStep=0;state.chat=null;state.editing=false;state.photos=[];state.screen='Discover';auth();}
try {state.user=(await api('/me')).user;state.editing=!state.user.complete;state.photos=photoIds(state.user);state.screen=state.editing?'Me':'Discover';await refresh();}
catch {auth();}
