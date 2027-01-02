import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Alert, BackHandler, Image, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StatusBar, Switch, Text, TextInput, View, findNodeHandle} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {api, mediaSource, restoreSession, saveSession} from './api';
import {s} from './styles';
import {androidVersion, checkAndroidUpdate} from './updates';

const tabs = [['Discover','compass'],['Likes','heart'],['Chats','chatbubbles'],['Polls','stats-chart'],['Me','person']];
const p = {bg:'#ffffff',ink:'#101010',muted:'#666666',line:'#bcbcbc',card:'#ffffff'};
const blank = () => ({name:'',college:'',age:'',course:'',year:'',intent:'',bio:'',photos:[],exam:false});
const ico = (name,size=22,color=p.ink) => <Ionicons name={name} size={size} color={color}/>;
const RevealField = createContext(null);
function FormScroll({children, ...props}) {
  const scroll = useRef(null);
  const revealFocusedField = () => {
    const field = TextInput.State.currentlyFocusedInput();
    const node = field && findNodeHandle(field);
    if (node) scroll.current?.scrollResponderScrollNativeHandleToKeyboard(node, 24, true);
  };
  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidShow', revealFocusedField);
    return () => subscription.remove();
  }, []);
  return <ScrollView ref={scroll} style={{flex:1}} keyboardShouldPersistTaps="handled"
    keyboardDismissMode={Platform.OS==='ios'?'interactive':'on-drag'}
    onLayout={() => {if (Keyboard.isVisible()) revealFocusedField();}} {...props}>
    <RevealField.Provider value={revealFocusedField}>{children}</RevealField.Provider>
  </ScrollView>;
}
function Button({label,onPress,primary=false,icon}) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={[s.action,{borderColor:p.ink,backgroundColor:primary?p.ink:p.bg}]}>
    {icon && ico(icon,19,primary?p.bg:p.ink)}<Text style={[s.actionText,{color:primary?p.bg:p.ink}]}>{label}</Text>
  </Pressable>;
}
function Field({onFocus,...props}) {
  const reveal = useContext(RevealField);
  return <TextInput placeholderTextColor={p.muted} style={[s.input,{color:p.ink,borderColor:p.line}]} {...props}
    onFocus={event=>{onFocus?.(event);if(Keyboard.isVisible())requestAnimationFrame(()=>reveal?.());}}/>;
}
function Title({children}) {return <Text style={[s.heading,{color:p.ink}]}>{children}</Text>;}
function Copy({children}) {return <Text style={[s.copy,{color:p.muted}]}>{children}</Text>;}
function Avatar({uri}) {return uri ? <Image source={mediaSource(uri)} style={s.thumb}/> : null;}
function photoId(uri) {return uri.split('/').at(-1);}

function Content() {
  const [user,setUser] = useState(null);
  const [ready,setReady] = useState(false);
  const [tab,setTab] = useState('Discover');
  const [email,setEmail] = useState('');
  const [code,setCode] = useState('');
  const [codeSent,setCodeSent] = useState(false);
  const [passwordMode,setPasswordMode] = useState(false);
  const [username,setUsername] = useState('');
  const [password,setPassword] = useState('');
  const [refreshing,setRefreshing] = useState(false);
  const [refreshMessage,setRefreshMessage] = useState('');
  const [checkingUpdate,setCheckingUpdate] = useState(false);
  const [data,setData] = useState([]);
  const [poll,setPoll] = useState(null);
  const [chat,setChat] = useState(null);
  const [messages,setMessages] = useState([]);
  const [draft,setDraft] = useState('');
  const [modal,setModal] = useState('');
  const isFormScreen = ['credentials','profile','comment','super-comment','filter'].includes(modal);
  const [target,setTarget] = useState(null);
  const [form,setForm] = useState(blank);
  const [filter,setFilter] = useState('');
  const [collegeFilter,setCollegeFilter] = useState('');
  const [blocks,setBlocks] = useState([]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const showError = e => setError(e?.message || 'Request failed.');
  const execute = async fn => {
    if(busy)return;
    setBusy(true);setError('');
    try {await fn();} catch(e) {showError(e);} finally {setBusy(false);}
  };
  const close = () => {
    if (isFormScreen) Keyboard.dismiss();
    if (modal==='credentials') {
      setUsername('');
      setPassword('');
    }
    setModal('');setDraft('');setError('');
  };
  useEffect(() => {
    if (!isFormScreen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {close();return true;});
    return () => subscription.remove();
  }, [modal,isFormScreen]);
  const open = (name,person=null) => {setTarget(person);setDraft('');setError('');setModal(name);};
  const signOut = async () => {
    await api('/auth/logout','POST',{}).catch(()=>{});
    await saveSession(null);setUser(null);setTab('Discover');setChat(null);setData([]);setCodeSent(false);setCode('');setEmail('');close();
  };
  useEffect(()=>{
    (async()=>{
      try {await restoreSession();const r=await api('/me');setUser(r.user);if(!r.user.username){setModal('credentials');}else if(!r.user.complete){setForm({...blank(),...r.user,photos:[]});setModal('profile');}}
      catch (e) {if(e.status===401)await saveSession(null).catch(()=>{});else showError(e);}
      finally {setReady(true);}
    })();
  },[]);
  const reload = async (screen=tab, match=chat) => {
    if(!user || !user.complete)return;
    if(screen==='Discover')setData((await api('/discover'+(collegeFilter?'?college='+encodeURIComponent(collegeFilter):''))).profiles);
    if(screen==='Likes')setData((await api('/likes')).likes);
    if(screen==='Chats') {
      const list=(await api('/matches')).matches;setData(list);
      if(match)setMessages((await api('/matches/'+match+'/messages')).messages);
    }
    if(screen==='Polls')setPoll(await api('/poll'));
  };
  useEffect(()=>{
    if(user?.complete)reload(tab,chat).catch(showError);
  },[user?.id,user?.complete,tab,chat,collegeFilter]);
  useEffect(()=>{
    if(!chat)return;
    const timer=setInterval(()=>api('/matches/'+chat+'/messages').then(r=>setMessages(r.messages)).catch(()=>{}),4000);
    return ()=>clearInterval(timer);
  },[chat]);
  const go = t => {setTab(t);setChat(null);setData([]);close();};
  const signIn = () => execute(async()=>{
    if(!passwordMode && !codeSent) {await api('/auth/request','POST',{email});setCodeSent(true);return;}
    const r=passwordMode ? await api('/auth/password','POST',{username,password}) : await api('/auth/verify','POST',{email,code});
    await saveSession(r.token);
    setPassword('');setUsername('');setCode('');setCodeSent(false);setPasswordMode(false);
    setUser(r.user);setTab(r.user.complete?'Discover':'Me');
    if(!r.user.username) setModal('credentials');
    else if(!r.user.complete){setForm({...blank(),...r.user,photos:[]});setModal('profile');}
  });
  const saveCredentials = () => execute(async()=>{
    const result=await api('/auth/credentials','POST',{username,password});
    setUser({...user,username:result.username});setUsername('');setPassword('');Keyboard.dismiss();
    if(user.complete) close();
    else {setForm({...blank(),...user,photos:[]});setModal('profile');}
  });
  const refreshDiscover = () => execute(async()=>{
    setRefreshing(true);setRefreshMessage('');
    try {
      await Promise.all([reload('Discover'),new Promise(resolve=>setTimeout(resolve,450))]);
      setRefreshMessage('Profiles refreshed');
    } finally {setRefreshing(false);}
  });
  const edit = () => {setForm({...blank(),...user,photos:user.photos.map(uri=>({id:photoId(uri),uri}))});open('profile');};
  const field = (key,value) => setForm(old=>({...old,[key]:value}));
  const choosePhotos = () => execute(async()=>{
    const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
    if(!permission.granted)throw new Error('Photo library permission is required.');
    const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsMultipleSelection:true,selectionLimit:Math.max(1,6-form.photos.length),quality:.65,base64:true});
    if(!result.canceled)field('photos',[...form.photos,...result.assets.filter(a=>a.base64).map(a=>({uri:a.uri,base64:a.base64}))].slice(0,6));
  });
  const saveProfile = () => execute(async()=>{
    if(!form.name.trim() || !form.college.trim() || Number(form.age)<18 || form.photos.length<2)throw new Error('Add a name, college, age 18+ and at least two photos.');
    const ids=[];
    for(const photo of form.photos) {
      if(photo.id)ids.push(photo.id);
      else {const r=await api('/media','POST',{base64:photo.base64});ids.push(r.id);}
    }
    const r=await api('/me','PUT',{...form,age:Number(form.age),photos:ids});
    setUser({...r.user,username:user.username});setTab('Discover');close();
  });
  const like = (person,note='',kind='like') => execute(async()=>{
    const r=await api('/likes','POST',{id:person.id,note,kind});close();
    setError(r.matched?'It’s a match! Open Chats to message.':'Like sent.');
    await reload();
  });
  const pass = person => execute(async()=>{await api('/pass','POST',{id:person.id});await reload();});
  const report = (reason='') => execute(async()=>{
    await api(reason?'/report':'/block','POST',{id:target.id,reason});close();setChat(null);await reload();
  });
  const send = () => execute(async()=>{
    if(!draft.trim() || !chat)return;
    await api('/matches/'+chat+'/messages','POST',{text:draft});setDraft('');await reload('Chats',chat);
  });
  const unmatch = () => Alert.alert('Unmatch?','This removes the conversation for both students.',[
    {text:'Cancel',style:'cancel'},{text:'Unmatch',style:'destructive',onPress:()=>execute(async()=>{await api('/matches/'+chat,'DELETE');setChat(null);await reload('Chats',null);})}
  ]);
  const renderDiscover = () => {
    const person=data[0];
    return <>
      <View style={s.sectionTop}><View><Text style={[s.eyebrow,{color:p.muted}]}>CAMPUS DISCOVERY</Text><Title>Discover</Title></View><Pressable style={[s.roundSmall,{borderColor:p.ink}]} onPress={()=>{setFilter(collegeFilter);open('filter');}}>{ico('options-outline')}</Pressable></View>
      {person ? <><View style={[s.card,{borderColor:p.ink}]}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{height:270}}>
          {person.photos.map(uri=><Image key={uri} source={mediaSource(uri)} style={{width:320,height:270,resizeMode:'cover'}}/>)}
        </ScrollView>
        <View style={s.cardBody}><Text style={[s.name,{color:p.ink}]}>{person.name}, {person.age}</Text><Copy>✓ Verified student · {person.college}</Copy>
          <View style={s.tags}>{[person.course,person.year,person.intent].filter(Boolean).map(t=><Text key={t} style={[s.chip,{borderColor:p.ink,backgroundColor:'#ffd1e1',fontWeight:'700'}]}>{t}</Text>)}</View>
          {!!person.bio && <Copy>{person.bio}</Copy>}
        </View>
      </View><View style={s.controls}>
        {[['close','Pass',()=>pass(person)],['chatbubble-outline','Comment',()=>open('comment',person)],['star','Super like',()=>like(person,'','super')],['heart','Like',()=>like(person)]].map(([i,l,fn],idx)=><Pressable key={l} accessibilityLabel={l} onPress={fn} style={[s.control,{borderColor:p.ink,backgroundColor:idx===3?p.ink:p.bg}]}>{ico(i,24,idx===3?p.bg:p.ink)}</Pressable>)}
      </View><Button label="Super comment" onPress={()=>open('super-comment',person)}/><Button label="Report or block" onPress={()=>open('report',person)}/></> :
      <View style={[s.empty,{borderColor:p.ink}]}><Title>No profiles yet</Title><Copy>Students appear here after completing their profiles.</Copy></View>}
      <Button label={refreshing?'Refreshing…':'Refresh'} onPress={refreshDiscover}/>
      {refreshing ? <ActivityIndicator accessibilityLabel="Refreshing profiles" color={p.ink}/> : <Text accessibilityLiveRegion="polite" style={{color:p.muted}}>{refreshMessage}</Text>}
    </>;
  };
  const renderLikes = () => <><Title>Likes you</Title><Copy>Incoming likes from students.</Copy>
    {data.length ? data.map(x=><View key={x.id} style={[s.listCard,{borderColor:p.ink}]}><Avatar uri={x.photos[0]}/><View style={{flex:1}}><Text style={s.itemTitle}>{x.name}</Text><Copy>{x.note || x.college}</Copy></View><Button label="Like back" onPress={()=>like(x)}/></View>) : <Copy>No incoming likes yet.</Copy>}</>;
  const renderChats = () => chat ? <><Button label="Back to chats" onPress={()=>{setChat(null);setDraft('');}}/><Title>{data.find(x=>x.id===chat)?.profile.name || 'Chat'}</Title>
    {messages.map(m=><View key={m.id} style={[s.bubble,{alignSelf:m.sender===user.id?'flex-end':'flex-start',backgroundColor:m.sender===user.id?p.ink:p.bg,borderColor:p.ink}]}><Text style={{color:m.sender===user.id?p.bg:p.ink}}>{m.body}</Text></View>)}
    <Field value={draft} onChangeText={setDraft} placeholder="Say something" maxLength={2000}/><Button label="Send" primary onPress={send}/>
    <Button label="Unmatch" onPress={unmatch}/>{data.find(x=>x.id===chat) && <Button label="Report or block" onPress={()=>open('report',data.find(x=>x.id===chat).profile)}/>}
  </> : <><Title>Chats</Title><Copy>Mutual matches appear here.</Copy>{data.length ? data.map(m=><Pressable key={m.id} onPress={()=>{setChat(m.id);setMessages([]);}} style={[s.listCard,{borderColor:p.ink}]}><Avatar uri={m.profile.photos[0]}/><View style={{flex:1}}><Text style={s.itemTitle}>{m.profile.name}</Text><Copy>{m.last?.body || 'Start a conversation'}</Copy></View>{ico('chevron-forward')}</Pressable>) : <Copy>No matches yet.</Copy>}</>;
  const renderPolls = () => <><Title>Campus polls</Title>{poll && <View style={[s.panel,{borderColor:p.ink}]}><Title>{poll.question}</Title>{poll.options.map(o=><Button key={o} label={o+' · '+(poll.counts.find(c=>c.choice===o)?.count || 0)} primary={poll.vote===o} onPress={()=>execute(async()=>{await api('/poll','POST',{choice:o});await reload();})}/>)}</View>}</>;
  const checkUpdates = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const update = await checkAndroidUpdate();
      if (!update) {
        Alert.alert('You’re up to date','Campus Love '+androidVersion+' is the latest available Android version.');
        return;
      }
      Alert.alert('Update available','Download the APK, then open it to install the update.',[
        {text:'Later',style:'cancel'},
        {text:'Download update',onPress:()=>Linking.openURL(update.url).catch(()=>Alert.alert('Could not open the download'))},
      ]);
    } catch (error) {
      Alert.alert('Update check failed',error.message);
    } finally {
      setCheckingUpdate(false);
    }
  };
  const renderMe = () => <><Title>{user.name}</Title><Copy>{user.college} · {user.age}</Copy><View style={s.tags}>{user.photos.map(uri=><Avatar key={uri} uri={uri}/>)}</View><Copy>{user.bio}</Copy>
    {Platform.OS==='android' && <><Button label={checkingUpdate?'Checking for updates…':'Check for updates'} onPress={checkUpdates}/><Copy>Android version {androidVersion}</Copy></>}
    {user.username ? <Copy>@{user.username}</Copy> : <Button label="Set username and password" onPress={()=>open('credentials')}/>}
    <Button label="Edit profile" primary onPress={edit}/>
    <View style={s.setting}><Text style={s.itemTitle}>Exam mode</Text><Switch value={!!user.exam} onValueChange={v=>execute(async()=>{const r=await api('/me','PUT',{...user,photos:user.photos.map(photoId),exam:v});setUser(r.user);})}/></View>
    <Button label="Blocked profiles" onPress={()=>execute(async()=>{setBlocks((await api('/blocks')).blocked);open('blocks');})}/>
    <Button label="Sign out" onPress={()=>execute(signOut)}/>
    <Button label="Delete account" onPress={()=>Alert.alert('Delete account?','This permanently deletes your profile and conversations.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>execute(async()=>{await api('/me','DELETE');await saveSession(null);setUser(null);setTab('Discover');setCodeSent(false);})}])}/>
  </>;
  const renderModal = () => {
    if(modal==='profile') return <>
      <Title>{user?.complete?'Edit profile':'Create profile'}</Title>
      <Copy>Students must be 18 or older. Add two to six photos.</Copy>
      {[['name','Name'],['college','College'],['age','Age'],['course','Department'],['year','Year'],['intent','Looking for'],['bio','Bio']].map(([key,label])=><Field key={key} value={String(form[key] ?? '')} onChangeText={v=>field(key,v)} placeholder={label} keyboardType={key==='age'?'number-pad':'default'} maxLength={key==='bio'?280:100}/>)}
      <View style={s.tags}>{form.photos.map((photo,i)=><Pressable key={i} onPress={()=>field('photos',form.photos.filter((_,j)=>i!==j))}>
        {photo.id?<Avatar uri={photo.uri}/>:<Image source={{uri:photo.uri}} style={s.thumb}/>}<Copy>Remove</Copy>
      </Pressable>)}</View>
      {form.photos.length<6 && <Button label="Choose photos" icon="images-outline" onPress={choosePhotos}/>}
      <Button label="Save profile" primary onPress={saveProfile}/>
    </>;
    if(modal==='comment' || modal==='super-comment')return <><Title>{modal==='super-comment'?'Super comment':'Comment'} on {target?.name}</Title><Field value={draft} onChangeText={setDraft} placeholder="Say something specific" maxLength={140}/><Button label="Send with like" primary onPress={()=>{if(draft.trim())like(target,draft.trim(),modal==='super-comment'?'superComment':'like');}}/></>;
    if(modal==='filter')return <><Title>Discovery filter</Title><Field value={filter} onChangeText={setFilter} placeholder="Exact college name or leave empty"/><Button label="Apply" primary onPress={()=>{setCollegeFilter(filter.trim());close();}}/></>;
    if(modal==='report')return <><Title>Report or block {target?.name}</Title>
      {['Fake profile','Harassment','Inappropriate photo','Under 18'].map(r=><Button key={r} label={r} onPress={()=>report(r)}/>)}
      <Button label="Block only" onPress={()=>report()}/>
    </>;
    if(modal==='blocks')return <><Title>Blocked profiles</Title>{blocks.length?blocks.map(b=><Button key={b.id} label={'Unblock '+b.name} onPress={()=>execute(async()=>{await api('/unblock','POST',{id:b.id});setBlocks(old=>old.filter(x=>x.id!==b.id));})}/>):<Copy>No blocked profiles.</Copy>}</>;
    return null;
  };
  if(!ready)return <SafeAreaView style={[s.root,{backgroundColor:p.bg}]}><Copy>Loading…</Copy></SafeAreaView>;
  if(isFormScreen)return (
    <SafeAreaView style={[s.root,{backgroundColor:p.bg}]}>
      <StatusBar barStyle="dark-content" backgroundColor={p.bg}/>
      <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
        <FormScroll contentContainerStyle={s.content}>
          {modal==='credentials'?<><Title>Set username and password</Title>
          <Copy>Use these the next time you sign in. Choose a password with at least 12 characters.</Copy>
          <Text style={s.itemTitle}>Username</Text>
          <Field accessibilityLabel="Username" value={username} onChangeText={setUsername} placeholder="Username" autoCapitalize="none" autoCorrect={false} maxLength={24}/>
          <Text style={s.itemTitle}>Password</Text>
          <Field accessibilityLabel="Password" value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry autoCapitalize="none" maxLength={128}/>
          <Button label="Save credentials" primary onPress={saveCredentials}/>
          </>:renderModal()}
          {!!error && <Text style={{color:'#a31c39',fontWeight:'700'}}>{error}</Text>}
          <Button label="Close" onPress={close}/>
        </FormScroll>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
  return <SafeAreaView style={[s.root,{backgroundColor:p.bg}]} edges={['top','bottom']}>
    <StatusBar barStyle="dark-content" backgroundColor={p.bg}/>
    <View style={[s.header,{borderColor:p.ink}]}><View style={s.brand}><View style={s.brandIcon}><Text style={{fontSize:19}}>♥</Text></View><Text style={[s.brandText,{color:p.ink}]}>Campus Love</Text></View></View>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
      <FormScroll key={tab+(chat||'')} contentContainerStyle={s.content}>
        {!user ? <>
          <Text style={{fontSize:64}}>💘</Text><Title>Meet your campus.</Title><Copy>Sign in with your college email to connect with verified students.</Copy>
          {passwordMode ? <><Field value={username} onChangeText={setUsername} placeholder="Username" autoCapitalize="none" autoCorrect={false}/><Field value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry autoCapitalize="none"/></> : !codeSent ? <Field value={email} onChangeText={setEmail} placeholder="you@college.ac.in" keyboardType="email-address" autoCapitalize="none"/> :
            <><Copy>Enter the six-digit code sent to {email}.</Copy><Field value={code} onChangeText={setCode} placeholder="Verification code" keyboardType="number-pad" maxLength={6}/></>}
          <Button label={passwordMode?'Sign in':codeSent?'Verify email':'Send code'} primary onPress={signIn}/>
          {!codeSent && <Button label={passwordMode?'Use email OTP':'Use username and password'} onPress={()=>{setPasswordMode(!passwordMode);setPassword('');setError('');}}/>}
          {codeSent && <Button label="Change email" onPress={()=>{setCodeSent(false);setCode('');setError('');}}/>}
        </> : !user.complete ? <><Title>Finish your profile</Title><Button label="Continue setup" primary onPress={()=>{if(!user.username){open('credentials');return;}setForm({...blank(),...user,photos:[]});open('profile');}}/></> :
          tab==='Discover'?renderDiscover():tab==='Likes'?renderLikes():tab==='Chats'?renderChats():tab==='Polls'?renderPolls():renderMe()}
        {!!error && !modal && <Text style={{color:'#a31c39',fontWeight:'700'}}>{error}</Text>}
      </FormScroll>
    </KeyboardAvoidingView>
    {user?.complete && <View style={[s.nav,{borderColor:p.ink,backgroundColor:p.bg}]}>{tabs.map(([label,icon])=><Pressable key={label} onPress={()=>go(label)} style={s.navItem}>
      <View style={[s.navIcon,{backgroundColor:tab===label?p.ink:'transparent'}]}>{ico(tab===label?icon:icon+'-outline',21,tab===label?p.bg:p.ink)}</View>
      <Text style={{fontSize:11,fontWeight:tab===label?'800':'500',color:p.ink}}>{label}</Text>
    </Pressable>)}</View>}
    <Modal visible={!!modal} transparent animationType="slide" onRequestClose={close}>
      <View style={s.modalRoot}>
        <Pressable style={s.scrim} onPress={close}/>
        <SafeAreaView edges={['bottom']} style={[s.sheet,{backgroundColor:p.bg,borderColor:p.ink}]}>
          <ScrollView style={{flexGrow:0}} contentContainerStyle={{paddingBottom:24}}><View style={s.sheetTop}><View style={[s.handle,{backgroundColor:p.line}]}/></View>
            {renderModal()}{!!error && <Text style={{color:'#a31c39',fontWeight:'700'}}>{error}</Text>}<Button label="Close" onPress={close}/>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  </SafeAreaView>;
}
export default function App() {return <SafeAreaProvider><Content/></SafeAreaProvider>;}
