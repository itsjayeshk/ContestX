import {names,sources,agenda,refresh,countdown,duration} from './schedule.js'
import {queueEdit,prepareEdit,mergeSnapshot,settleEdit,BookmarkRetry} from './bookmark-sync.js'
const $=s=>document.querySelector(s), view=$('#view'), query=$('#query'), searchBox=$('#search-box'), clearSearch=$('#clear-search')
const paths={
 Account:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a8 6 0 0 1 16 0v2',
 Share:'M18 8a3 3 0 1 1 0-6 3 3 0 0 1 0 6 M6 15a3 3 0 1 1 0-6 3 3 0 0 1 0 6 M18 22a3 3 0 1 1 0-6 3 3 0 0 1 0 6 M9 11l6-4 M9 13l6 4',
 Schedule:'M3 4h18v17H3z M3 10h18 M8 2v5 M16 2v5 M8 15h3',
 Calendar:'M3 4h18v17H3z M3 9h18 M8 2v4 M16 2v4 M7 13h1 M12 13h1 M17 13h.1 M7 17h1 M12 17h1',
 Saved:'M5 3h14v18l-7-5-7 5z',Alerts:'M4 18h16l-2-4V9a6 6 0 0 0-12 0v5z M10 21q2 2 4 0',
 search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M16 16l6 6',
 reload:'M21 4v6h-6 M21 10a9 9 0 1 0-1 7',arrow:'M6 18L18 6M6 6h12v12',
 prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7'
}
paths.Schedule='M4 5h2 M10 5h10 M4 12h2 M10 12h10 M4 19h2 M10 19h10'
const icon=(k,on=false,size=21)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="${on?'currentColor':'none'}"><path d="${paths[k]}"/></svg>`
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const read=k=>JSON.parse(localStorage.getItem(k)||'{}'), write=(k,v)=>localStorage.setItem(k,JSON.stringify(v))
let cache=read('cache'),saved=read('saved'),alerts=read('alerts'),offset=Number(localStorage.offset)||30
let rows=agenda(cache),tab='Schedule',filter='All',day=new Date(),loading=false,last=0,timer
const colors={LEETCODE:'#ffbb59',CODEFORCES:'#85b4ff',CODECHEF:'#fb97ce',ATCODER:'#72D6C2',DMOJ:'#E9CD6A',HACKERRANK:'#69D48C',KATTIS:'#A995FF'}
const date=(t,opts)=>new Date(t).toLocaleDateString('en-US',opts||{weekday:'short',day:'numeric',month:'short'})
const time=t=>new Date(t).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})
const same=(a,b)=>new Date(a).toDateString()===new Date(b).toDateString()
function toast(t){$('#toast').hidden=false;$('#toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('#toast').hidden=true,3400)}
// Guest saves remain in localStorage. Account data is bound to the verified native session.
const emptyState=()=>({accountId:'',records:[],queue:[]})
function readBookmarks(){
 try {const data=JSON.parse(Device.bookmarkState());return data.accountId?data:emptyState()}catch{return emptyState()}
}
let bookmarkState=readBookmarks(),viewer=bookmarkState.accountId,cloud=new Map(),pendingIds=new Set()
let serial=0,active=null,pending=false,unavailable=false,verified=false,retryTimer,requestTimer
const retries=new BookmarkRetry()
function rebuildCloud(){
 viewer=bookmarkState.accountId
 const edits=new Map(bookmarkState.queue.map(e=>[e.id,e.desired]))
 pendingIds=new Set(edits.keys())
 cloud=new Map(bookmarkState.records.map(r=>[r.url.replace(/\/$/,''),{...r,bookmarked:edits.get(r.id)??r.bookmarked}]))
}
rebuildCloud()
const marked=c=>viewer?!!cloud.get(c.key)&&cloud.get(c.key).bookmarked:!!saved[c.key]
function persistBookmarks(){
 if(!viewer)return true
 const keys=new Set(rows.map(c=>c.key)), queued=new Set(bookmarkState.queue.map(e=>e.id))
 const records=bookmarkState.records.filter(r=>r.url.startsWith('https://')&&(keys.has(r.url.replace(/\/$/,''))||queued.has(r.id)))
 const payload={...bookmarkState,records}
 if(Device.saveBookmarkState(viewer,JSON.stringify(payload)))return true
 bookmarkState=readBookmarks();rebuildCloud();verified=false
 return false
}
function retryBookmarks(kind){
 clearTimeout(retryTimer)
 const delay=retries.failure(kind)
 retryTimer=setTimeout(loadMember,delay)
}
function startRequest(kind,edit){
 const n=++serial
 active={serial:n,kind,edit,account:viewer}
 pending=kind==='fetch'
 clearTimeout(requestTimer)
 requestTimer=setTimeout(()=>window.bookmarkResult(n,null),45000)
 if(kind==='fetch')Device.bookmarkFetch(n)
 else Device.bookmarkApply(n,edit.id,edit.sentDesired,viewer,edit.version,edit.operationId)
}
function loadMember(){
 clearTimeout(retryTimer);clearTimeout(requestTimer)
 ++serial;active=null;verified=false
 bookmarkState=readBookmarks();rebuildCloud()
 startRequest('fetch')
}
function pumpBookmarks(){
 if(active||!verified||!viewer||!bookmarkState.queue.length)return
 const id=bookmarkState.queue[0].id
 const bytes=crypto.getRandomValues(new Uint8Array(16))
 const operationId=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
 bookmarkState=prepareEdit(bookmarkState,id,operationId)
 if(!persistBookmarks())return
 startRequest('edit',bookmarkState.queue.find(e=>e.id===id))
}
window.bookmarkResult=(number,response)=>{
 if(!active||number!==active.serial)return
 const request=active
 clearTimeout(requestTimer);active=null;pending=false
 const status=response?.status||0,data=response?.data
 if(status===401){
  retries.reset()
  bookmarkState=readBookmarks();rebuildCloud();verified=false;unavailable=false
  if(request.account)toast('Session expired. Sign in to sync bookmarks.')
  render();return
 }
 if(status===403){verified=false;retryBookmarks(request.kind);render();return}
 if(status===200&&request.kind==='fetch'&&data?.accountId&&Array.isArray(data.bookmarks)){
  const records=data.bookmarks.filter(r=>typeof r.id==='string'&&typeof r.url==='string'&&r.url.startsWith('https://')&&Number.isInteger(r.version)&&r.version>=0)
  const oldCount=bookmarkState.queue.length
  bookmarkState=mergeSnapshot(bookmarkState,data.accountId,records)
  if(oldCount>bookmarkState.queue.length)toast('Some pending bookmarks changed on the server and were refreshed.')
  if(viewer!==bookmarkState.accountId)retries.reset()
  verified=true;unavailable=false;retries.success('fetch');rebuildCloud()
  persistBookmarks();render();pumpBookmarks();return
 }
 if(request.kind==='edit'&&request.account===viewer&&
   (status===404||((status===200||status===409)&&typeof data?.bookmarked==='boolean'&&Number.isInteger(data.version)))){
  retries.success('edit')
  bookmarkState=settleEdit(bookmarkState,request.edit,status,data,request.account)
  if(status===409)toast('Web bookmark change kept.')
  if(status===404)toast('This contest is no longer available.')
  rebuildCloud();persistBookmarks();render();pumpBookmarks();return
 }
 verified=false;unavailable=true;retryBookmarks(request.kind);render()
}
function toggleMember(c){
 const current=readBookmarks()
 if(current.accountId!==viewer){loadMember();render();return toast('Account changed. Refreshing bookmarks.')}
 const record=cloud.get(c.key)
 if(!record)return toast('This round is not on the server yet. Refresh later.')
 const desired=!record.bookmarked
 const next=queueEdit(bookmarkState,record.id,desired,active?.kind==='edit'?active.edit.id:'')
 bookmarkState=next
 if(!persistBookmarks())return toast('Unable to save this account change.')
 rebuildCloud();render()
 toast(desired?'Bookmark pending sync':'Removal pending sync')
 pumpBookmarks()
}
window.addEventListener('online',()=>{loadMember();render()})
window.addEventListener('offline',()=>{verified=false;unavailable=true;render()})
function accountPage(){
 const items=[
  ['dashboard','Dashboard','Your next round and activity','Schedule'],
  ['contests','Explore contests','Filters, history and individual reminders','search'],
  ['reminders','Reminders and inbox','Scheduled alerts and saved contests','Alerts'],
  ['calendar','Calendar','Browse rounds by date','Calendar'],
  ['analytics','Analytics','Participation and streaks','Share'],
  ['settings','Settings','Profile, time zone, calendar feed and email','Account']
 ]
 const links=items.map(([path,title,hint,symbol])=>`<button class="account-link" data-page="${path}"><span class="tile">${icon(symbol)}</span><span><b>${title}</b><small>${hint}</small></span><i></i>${icon('next',false,16)}</button>`).join('')
 const guest=`<h3>One account, every device</h3><p>Sign in with your ContestX email to sync bookmarks and manage reminders.</p><div class="row"><button class="primary" data-page="login">Sign in</button><button class="square" data-page="register">Create account</button></div>`
 const member=`<h3>Member</h3><p>Signed in · ${[...cloud.values()].filter(c=>c.bookmarked).length} saved · ${bookmarkState.queue.length} pending</p><button class="primary" data-page="dashboard">Open dashboard ${icon('next',false,16)}</button>`
 return `<h1>Account</h1><section class="hero member">${art}<div class="kicker">${unavailable?'OFFLINE':pending?'CONNECTING…':viewer?'CONTESTX MEMBER':'GUEST MODE'}</div>${viewer?member:guest}</section>
 <div class="panel tools">${links}</div>
 <p>Account tools require internet. To sign out, open Dashboard and tap your profile icon. Phone alerts and guest bookmarks stay on this device.</p>
 <div class="row"><a class="on" href="https://contestx.onrender.com/android-privacy">Privacy policy</a><i></i><button data-page="delete-account">Delete account</button></div>`
}

function plan(){
 const list=rows.filter(c=>alerts[c.key]&&c.start-offset*60000>Date.now()).map(c=>({time:c.start-offset*60000,start:c.start,name:c.name}))
 if(!Device.plan(JSON.stringify(list)))toast('Unable to schedule reminders')
}
async function sync(){
 if(loading)return
 loadMember();loading=true;last=Date.now();$('#reload').className='busy';render()
 try{cache=await refresh(cache);write('cache',cache);rows=agenda(cache);persistBookmarks();plan()}
 finally{loading=false;$('#reload').className='';render()}
}
const art=`<svg class="art" width="245" height="245" viewBox="-125 -125 250 250" fill="none"><g transform="rotate(-34)" stroke="#b8aaff">${[42,55,68,81,94,107,120].map(r=>'<ellipse rx="'+r+'" ry="'+(r*.54)+'" opacity=".45"/>').join('')}<circle cx="94" r="5" fill="#80f4ff"/><circle cx="-55" r="3" fill="#e5ddff"/></g></svg>`
function card(c,hero=false){
 const i=rows.indexOf(c),live=c.start<=Date.now()&&c.end>Date.now(),future=c.start>Date.now()
 const btn=(key,type,on)=>`<button class="${hero?'square':''} ${on?'on':''}" data-${key}="${i}" aria-label="${key==='save'?'Bookmark':'Reminder'} ${esc(c.name)}" aria-pressed="${!!on}">${icon(type,on,19)}</button>`
 const buttons=(future?btn('alert','Alerts',alerts[c.key]):'')+btn('save','Saved',marked(c))
 const actions=`<div class="actions"><button data-share="${i}">${icon('Share',false,16)} Share</button><button data-add="${i}">${icon('Calendar',false,16)} Add to calendar</button></div>`
 const brand=`<span class="brand" style="--c:${colors[c.platform]}">${names[c.platform]}</span>`
 const conflict=c.end>Date.now()&&marked(c)&&rows.find(o=>o.key!==c.key&&marked(o)&&o.end>Date.now()&&o.start<c.end&&c.start<o.end)
 const clash=conflict?`<p class="warn">Overlaps with ${esc(conflict.name)}</p>`:''
 const syncStatus=viewer&&pendingIds.has(cloud.get(c.key)?.id)?'<small>Bookmark pending sync</small>':''
 const title=`<h3>${esc(c.name)}</h3>${syncStatus}<div class="sub">${date(c.start)} · ${time(c.start)} · ${duration(c)}</div>${clash}`
 const link=`<a class="${hero?'primary':''}" href="${esc(c.url)}">Open contest ${icon('arrow',false,16)}</a>`
 if(hero)return `<section class="hero">${art}<div class="kicker">${live?'LIVE NOW':'UP NEXT'}</div><div class="counter" data-clock="${live?c.end:c.start}">${countdown((live?c.end:c.start)-Date.now())}</div><small>${live?'remaining':'until start'} · ${names[c.platform]}</small>${title}<div class="row">${link}${buttons}</div>${actions}</section>`
 return `<section class="card"><div class="row">${brand}<i></i>${buttons}</div>${title}<div class="slot line"><small>${live?'Live now':future?'Upcoming':'Ended'} · ${same(c.start,c.end)?'Ends':date(c.end)} ${time(c.end)}</small><i></i>${link}</div>${actions}</section>`
}
function calendar(){
 const y=day.getFullYear(),m=day.getMonth()
 let grid=['S','M','T','W','T','F','S'].map(s=>'<small>'+s+'</small>').join('')
 grid+='<div></div>'.repeat(new Date(y,m,1).getDay())
 for(let n=1;n<=new Date(y,m+1,0).getDate();n++){
  const d=new Date(y,m,n)
  grid+=`<button data-date="${n}" class="${same(day,d)?'selected':''} ${same(Date.now(),d)?'today':''}">${n}<span class="dot" style="opacity:${rows.some(c=>same(c.start,d))?1:0}"></span></button>`
 }
 return `<div class="panel"><div class="row calendar-header"><strong>${date(day,{month:'long',year:'numeric'})}</strong><button type="button" data-today="true" class="on">Today</button><button data-month="-1" aria-label="Previous month">${icon('prev')}</button><button data-month="1" aria-label="Next month">${icon('next')}</button></div><div class="grid">${grid}</div></div><h2>${date(day)}</h2>`
}
function settings(){
 return `<button class="on" data-page="reminders">Manage account reminders ${icon('next')}</button><div class="panel"><b>Phone notifications</b><p>${Device.allowed()?'Enabled on this device':'Allow notifications to receive reminders.'}</p>${Device.allowed()?'':'<button class="primary" id="allow">Allow notifications</button>'}<h3>Remind me before each contest</h3><div class="chips">${[5,15,30,60,1440].map((v,i)=>`<button data-offset="${v}" class="${offset===v?'active':''}">${['5m','15m','30m','1h','24h'][i]}</button>`).join('')}</div><small>Tap a contest bell to set a reminder. Android may delay alerts. Open ContestX to refresh schedule changes.</small><div><a href="https://contestx.onrender.com/android-privacy" class="on">Privacy policy</a></div></div><h2>Scheduled reminders</h2>`
}
function render(){
 const now=Date.now()
 $('nav').innerHTML=['Schedule','Calendar','Saved','Alerts','Account'].map(t=>`<button data-tab="${t}" class="${tab===t?'active':''}">${icon(t)}${t}</button>`).join('')
 if(tab==='Account'){view.innerHTML=accountPage();return}
 let html='',list=rows
 const failed=sources.filter(p=>cache[p]?.failed)
 const status=loading?'Refreshing schedule…':failed.length?'Offline or unavailable · '+failed.map(p=>names[p]).join(', ')+' · Retry':'Updated '+time(Math.max(...Object.values(cache).map(x=>x.time)))+' · '+Intl.DateTimeFormat().resolvedOptions().timeZone
 if(tab==='Schedule'){
  list=rows.filter(c=>c.end>now&&(filter==='All'||filter===c.platform)&&(c.name+' '+names[c.platform]).toLowerCase().includes(query.value.trim().toLowerCase()))
  if(list.length)html+=card(list[0],true)
  html+='<h2>Upcoming contests</h2><div class="chips">'+['All',...sources].map(p=>`<button data-filter="${p}" class="${p===filter?'active':''}">${names[p]||'All'}</button>`).join('')+'</div>'
 }else{
  html='<h1>'+tab+'</h1>'
  if(tab==='Calendar'){html+=calendar();list=rows.filter(c=>same(c.start,day))}
  if(tab==='Saved'){html+=viewer?'<p>Account bookmarks · '+bookmarkState.queue.length+' pending sync · Guest saves stay separate.</p><button class="on" data-page="reminders">View account reminders '+icon('next')+'</button>':'<p>Bookmarks saved on this phone</p>';list=rows.filter(marked).sort((a,b)=>(a.end<=now)-(b.end<=now))}
  if(tab==='Alerts'){html+=settings();list=rows.filter(c=>alerts[c.key]&&c.start-offset*60000>now)}
 }
 html+=`<button class="status ${failed.length?'warn':''}" id="status">${esc(status)}</button>`
 if(tab==='Schedule'&&failed.includes('DMOJ')&&(filter==='DMOJ'||filter==='All'))html+='<div><a class="on" href="https://dmoj.ca/contests/">Check DMOJ directly '+icon('arrow',false,16)+'</a></div>'
 const visible=tab==='Schedule'?list.slice(1):list
 const empty={Schedule:list.length?'No other contests match this filter.':'No upcoming contests found.',Calendar:'No contests start on this date.',Saved:'Tap a bookmark to save a contest.',Alerts:'No upcoming reminders.'}
 html+=visible.length?visible.map(c=>card(c)).join(''):`<div class="empty panel">${loading?'Checking schedules…':empty[tab]}</div>`
 view.innerHTML=html
}
$('#search').innerHTML=icon('search');$('#reload').innerHTML=icon('reload')
function change(t){tab=t;query.value='';searchBox.hidden=true;clearSearch.hidden=true;filter='All';window.scrollTo(0,0);render()}
query.oninput=()=>{clearSearch.hidden=!query.value;render()}
// Prevent a pointer click from blurring the field before clearing it.
clearSearch.onmousedown=e=>e.preventDefault()
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return
 const d=b.dataset
 if(b.id==='reload'||b.id==='status')return sync()
 if(b.id==='search'){if(!searchBox.hidden)return change('Schedule');change('Schedule');searchBox.hidden=false;query.focus();return}
 if(b.id==='clear-search'){query.value='';query.focus();query.oninput();return}
 if(b.id==='allow')return Device.ask()
 if(d.page)return Device.account(d.page)
 if(d.share!=null||d.add!=null)return Device.send(JSON.stringify(rows[d.share??d.add]),d.add!=null)
 if(d.tab)return change(d.tab)
 if(d.filter)filter=d.filter
 if(d.today){day=new Date();render();$('[data-today]').focus();return}
 if(d.month)day=new Date(day.getFullYear(),day.getMonth()+Number(d.month),1)
 if(d.date)day.setDate(Number(d.date))
 if(d.save){
  if(!viewer&&(pending||Device.hasSession()))return toast('Connect to verify your account before saving.')
  if(viewer)return toggleMember(rows[d.save])
  const k=rows[d.save].key
  if(saved[k])delete saved[k];else saved[k]=true
  write('saved',saved);toast(saved[k]?'Saved on this phone':'Bookmark removed')
 }
 if(d.alert){
  const c=rows[d.alert]
  if(alerts[c.key]){delete alerts[c.key];toast('Reminder removed')}
  else{
   if(c.start-offset*60000<=Date.now())return toast('Too close to start. Choose a shorter lead time in Alerts.')
   alerts[c.key]=true
   if(!Device.allowed())Device.ask()
   else toast('Reminder set for '+time(c.start-offset*60000))
  }
  write('alerts',alerts);plan()
 }
 if(d.offset){offset=Number(d.offset);localStorage.offset=offset;plan();toast('Updated all reminders. Past alert times are skipped.')}
 render()
})
window.goBack=()=>{if(tab!=='Schedule'||!searchBox.hidden||filter!=='All'){change('Schedule');return true}return false}
window.resumeApp=()=>{if(Date.now()-last>1200000)return sync();loadMember();render()}
let tick=Date.now()
setInterval(()=>{
 const now=Date.now(),clock=$('[data-clock]')
 if(clock)clock.textContent=countdown(Number(clock.dataset.clock)-now)
 if(rows.some(c=>[c.start,c.end,c.start-offset*60000].some(t=>tick<t&&t<=now)))render()
 tick=now
 if(!document.hidden&&now-last>1200000)sync()
},1000)
sync()
