const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const svg=d=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>';
const check=svg('m5 12 4 4L19 6');
const forward=svg('m9 6 6 6-6 6');
const userIcon=svg('M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 20a7 6 0 0 1 14 0m-1-15a4 4 0 0 1 0 7m3 3c2 1 3 3 3 5');
const names=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const sameHost=['localhost','127.0.0.1'].includes(location.hostname)||location.hostname.endsWith('.workers.dev');
const demo=location.protocol==='file:';
let endpoint=sameHost?location.origin+'/vote':'';
async function getEndpoint(){
 if(endpoint)return endpoint;
 const response=await fetch('./server.json',{cache:'no-store',credentials:'omit'});
 const server=String((await response.json()).worker||'').trim().replace(/\/$/,'');
 if(!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(server))throw Error('The Cloudflare vote server is not connected yet.');
 endpoint=server+'/vote';
 return endpoint;
}
let device=readDevice('edit');
if(!/^[a-f0-9]{36}$/.test(device))device=secret();
const persisted=remember('edit',device);
let now=new Date(),start=weekStart(now),monday=start,solar={},days=[],players=[],matches=[],ranges={},drive=false,exceptions=new Set();
let pending=false,dirty=false,loaded=false,counter=0,failed=false;
const myVote=()=>players.find(p=>p.mine);
const openDays=()=>days.filter(openDay);
const selected=()=>openDays().filter(d=>ranges[d.key]);
const driveDates=()=>Object.keys(ranges).filter(d=>drive&&!exceptions.has(d));
const pollLink=()=>location.origin+location.pathname.replace(/index\.html$/,'');
function notice(text='',error=false){
 $('status').textContent=text;
 $('status').className='note'+(text?' show':'')+(error?' error':'');
}
function sheet(title,html){
 $('sheetTitle').textContent=title;
 $('content').innerHTML=html;
 if(!$('sheet').open)$('sheet').showModal();
}
function closeSheet(){$('sheet').close()}
$('close').onclick=closeSheet;
$('sheet').addEventListener('click',e=>{if(e.target===$('sheet')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeSheet()}});
function change(){dirty=true;notice();render()}
function calc(){
 days=buildDays(now,solar,monday);
 matches=bestMatches(days,players);
}
function render(){
 calc();
 const today=clock(now).key;
 const next=monday!==start;
 $('sun').textContent='Sunset '+time(solar[today]||estimatedSunset(today));
 $('source').textContent=solar[today]?'Sunset by Open-Meteo':'Estimated sunset';
 $('title').textContent=next?'Football next week?':'Football this week?';
 $('switch').innerHTML=next?svg('m15 6-6 6 6 6'):forward;
 $('switch').title=next?'This week':'Next week';
 $('switch').setAttribute('aria-label',$('switch').title);
 $('switch').disabled=pending;
 $('votes').textContent=loaded?(players.length+' vote'+(players.length===1?'':'s')):'View votes';
 const focus=document.activeElement?.dataset?.date;
 $('options').innerHTML=openDays().map(d=>{
  const count=players.filter(p=>p.schedule.days[d.key]).length;
  const percent=players.length?Math.round(100*count/players.length):0;
  const day=d.key===today?'Today':names[d.index];
  return '<button type="button" class="option" data-date="'+d.key+'" aria-label="'+day+', '+d.month+' '+d.date+', '+count+' votes" aria-pressed="'+!!ranges[d.key]+'" style="--fill:'+percent+'%"><span class="fill"></span><span class="check">'+check+'</span><span class="day">'+day+'</span><span class="date">'+d.month+' '+d.date+'</span><span class="counts">'+userIcon+count+'</span></button>';
 }).join('')||'<p>No daylight left this week. Try next week.</p>';
 if(focus)document.querySelector('[data-date="'+focus+'"]')?.focus({preventScroll:true});
 const chosen=selected();
 const base=ranges[chosen[0]?.key]||usual((openDays()[0]||days[0]).set);
 const diff=chosen.some(d=>ranges[d.key][0]!==base[0]||ranges[d.key][1]!==base[1]);
 $('hours').textContent=diff?'Custom times':time(base[0]).replace(':00','')+' – '+(base[1]===SUN?'sunset':time(base[1]));
 $('drive').setAttribute('aria-pressed',String(drive));
 $('drive').querySelector('span').textContent=drive?'Driving ✓':'I can drive';
 $('driveDays').innerHTML=drive&&chosen.length>1?'Driving on '+chosen.map(d=>'<button type="button" data-car="'+d.key+'" aria-pressed="'+!exceptions.has(d.key)+'">'+d.weekday+'</button>').join(''):'';
 $('submit').disabled=pending||(!loaded&&!failed);
 $('submit').innerHTML=pending?'Saving…':!loaded&&failed?'Retry connection':myVote()&&!dirty?check+' Voted · See results':myVote()?'Update vote':'Vote';
 $('summary').innerHTML=matches.slice(0,GOAL).map((m,i)=>{
  const level=tier(m);
  const label=level===2?'Premium':level===1?'Backup':m.names.length<QUORUM?(QUORUM-m.names.length)+' short':(CARS-m.drivers.length)+' car'+(m.drivers.length===1?'':'s')+' short';
  return '<button class="result" data-result="'+i+'"><span>'+m.day.weekday+' · '+time(m.from,false)+' – '+time(m.to)+'<small>'+m.names.length+' player'+(m.names.length===1?'':'s')+' · '+m.drivers.length+' car'+(m.drivers.length===1?'':'s')+'</small></span><span class="tag '+(level===2?'best':level===1?'backup':'')+'">'+label+'</span>'+forward+'</button>';
 }).join('');
}
$('options').onclick=e=>{
 const key=e.target.closest('[data-date]')?.dataset.date;
 if(pending||!key)return;
 if(ranges[key]){delete ranges[key];exceptions.delete(key)}
 else ranges[key]=usual(days.find(d=>d.key===key).set);
 change();
};
$('name').oninput=()=>{dirty=true;notice();$('submit').textContent=myVote()?'Update vote':'Vote'};
$('drive').onclick=()=>{if(pending)return;drive=!drive;exceptions.clear();change()};
$('driveDays').onclick=e=>{
 const key=e.target.closest('[data-car]')?.dataset.car;
 if(pending||!key)return;
 if(exceptions.has(key))exceptions.delete(key);else exceptions.add(key);
 if(!selected().some(d=>!exceptions.has(d.key)))drive=false;
 change();
};
function showTimes(){
 if(!selected().length){notice('Pick a day first, then set your hours.');return}
 const draft=structuredClone(ranges);
 function draw(){
  const inputs=selected().map(d=>{
   const [a,b]=draft[d.key];
   const points=Array.from({length:37},(_,i)=>720+15*i);
   const make=(list,k,value)=>'<select aria-label="'+d.weekday+(k?' until':' from')+'" data-index="'+k+'" data-key="'+d.key+'">'+list.map(t=>'<option value="'+t+'" '+(value===t?'selected':'')+'>'+time(t)+'</option>').join('')+'</select>';
   return '<div class="details"><div><b>'+d.weekday+'</b><small>'+time(d.set)+'</small></div><div class="timetext">'+make(points.filter(t=>t<=d.set-5-MIN_TIME||a===t),0,a)+' to '+make([...points.filter(t=>(t>=a+MIN_TIME&&t<=d.set-5)||b===t),SUN],1,b)+'</div></div>';
  }).join('');
  sheet('When are you free?','<p>Hattiesburg time. Games finish five minutes before sunset.</p>'+inputs+'<button class="primary" id="apply">Done</button>');
  $('content').querySelectorAll('select').forEach(el=>el.onchange=()=>{
   const r=draft[el.dataset.key];r[Number(el.dataset.index)]=Number(el.value);
   if(r[1]<r[0]+MIN_TIME)r[1]=SUN;
   draw();
  });
  $('apply').onclick=()=>{ranges=draft;closeSheet();change()};
 }
 draw();
}
$('timing').onclick=showTimes;
function showResults(i){
 const m=matches[i];
 if(!m)return;
 const left=Math.max(0,QUORUM-m.names.length),cars=Math.max(0,CARS-m.drivers.length);
 const needed=[left?left+' more player'+(left===1?'':'s'):'',cars?cars+' more car'+(cars===1?'':'s'):''].filter(Boolean).join(' and ');
 const other=players.filter(p=>p.schedule.days[m.day.key]&&!m.names.includes(p.name));
 sheet(names[m.day.index]+', '+m.day.month+' '+m.day.date,'<p>'+time(m.from)+' – '+time(m.to)+' · Sunset '+time(m.day.set)+'</p><b>Free together</b><p>'+m.names.map(esc).join(', ')+'</p><b>Driving</b><p>'+(m.drivers.map(esc).join(', ')||'No drivers yet')+'</p>'+(other.length?'<b>Different times</b><p>'+other.map(p=>esc(p.name)).join(', ')+'</p>':'')+'<small>'+(needed?'Need '+needed+' for a premium game.':'Premium game · 12+ players and at least two cars.')+'</small>');
}
$('summary').onclick=e=>{const el=e.target.closest('[data-result]');if(el)showResults(+el.dataset.result)};
function roster(){
 const rows=players.map(p=>'<div class="details"><div><b>'+esc(p.name)+(p.mine?' (you)':'')+'</b><small>'+days.filter(d=>p.schedule.days[d.key]).map(d=>d.weekday+(p.schedule.cars.includes(d.key)?' 🚙':'')).join(' · ')+'</small></div></div>').join('');
 sheet('Who’s in?',(rows||'<p>No votes yet. Pick your days to get it started.</p>')+'<p>We pick the two best days with at least 30 minutes together. Aim for 12+ players and 2–3 cars. Eight to eleven with two cars works as a backup.</p>'+(myVote()?'<button class="aux" id="withdraw">Remove my vote</button>':''));
 if($('withdraw'))$('withdraw').onclick=()=>{
  sheet('Remove your vote?','<p>Your days and car will come off this week’s poll.</p><button class="primary danger" id="remove">Remove vote</button>');
  $('remove').onclick=()=>{closeSheet();save(true)};
 };
}
$('votes').onclick=roster;
$('share').onclick=()=>{
 if(demo){notice('Local preview only. Sharing becomes available after publishing.');return}
 const url=pollLink();
 sheet('Share poll','<label class="nickname"><input aria-label="Poll link" id="url" readonly value="'+esc(url)+'"></label><button class="primary" id="copy">Copy link</button><a class="link" target="_blank" rel="noreferrer" href="https://www.instagram.com/direct/inbox/">Open Instagram DMs</a>'+(navigator.share?'<button class="aux" id="send">Share via another app</button>':'')+'<small>Anyone with the link can see nicknames and votes. Use the same link every week.</small>');
 $('url').onclick=()=>$('url').select();
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(url);$('copy').textContent='Copied ✓'}catch{$('url').select();$('copy').textContent=document.execCommand('copy')?'Copied ✓':'Select and copy the link'}};
 if($('send'))$('send').onclick=()=>navigator.share({title:'BroCode',text:'Football this week? ⚽',url}).catch(()=>{});
};
async function api(action){
 const body={week:monday,key:device,action};
 if(action==='save'){body.name=$('name').value.trim();body.schedule={days:ranges,cars:driveDates()}}
 if(demo){
  const key='preview-'+monday;
  if(action==='save')remember(key,JSON.stringify([{name:body.name,schedule:body.schedule,mine:true}]));
  if(action==='remove')remember(key,'[]');
  return JSON.parse(readDevice(key)||'[]');
 }
 const response=await fetch(await getEndpoint(),{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 const result=await response.json();
 if(!response.ok||!Array.isArray(result.players))throw new Error(result.error||'Couldn’t sync votes.');
 return result.players;
}
function restore(){
 const p=myVote();
 ranges=structuredClone(p?.schedule.days||{});
 drive=!!p?.schedule.cars.length;
 exceptions=new Set(Object.keys(ranges).filter(k=>!p.schedule.cars.includes(k)));
 $('name').value=p?.name||readDevice('name');
 dirty=false;
}
function failure(e){return e?.name==='Error'?e.message:'Couldn’t sync. Check your connection and try again.'}
async function refresh(){
 if(pending)return;
 const seq=++counter;
 try{
  const data=await api('read');
  if(seq!==counter)return;
  players=data;
  if(!dirty)restore();
  if(failed)notice();
  failed=false;loaded=true;render();
 }catch(e){if(seq===counter){failed=true;notice(failure(e),true);render()}}
}
function switchWeek(week){
 monday=week;players=[];loaded=false;failed=false;dirty=false;
 restore();notice();render();refresh();
}
$('switch').onclick=()=>{
 const target=monday===start?offset(start,7):start;
 if(dirty){
  sheet('Switch weeks?','<p>Your unsaved changes will be lost.</p><button id="discard" class="primary">Switch weeks</button>');
  $('discard').onclick=()=>{closeSheet();switchWeek(target)};
 }else switchWeek(target);
};
async function save(remove=false){
 if(pending)return;
 if(failed&&!loaded){refresh();return}
 if(!remove&&myVote()&&!dirty){roster();return}
 if(!remove&&!selected().length){notice('Tap a day you can play.',true);return}
 if(!remove&&!$('name').value.trim()){notice('Add your nickname first.',true);$('name').focus();return}
 if(!remove&&selected().some(d=>{const [a,b]=span(ranges[d.key],d);return b-a<MIN_TIME})){notice('Set at least 30 minutes before sunset for each day.',true);showTimes();return}
 ++counter;pending=true;notice();render();
 $('name').disabled=true;$('timing').disabled=true;$('votes').disabled=true;
 try{
  players=await api(remove?'remove':'save');
  if(!remove)remember('name',$('name').value.trim());
  loaded=true;failed=false;restore();
  notice(remove?'Vote removed.':!persisted?'Keep this tab open to edit your vote.':'');
 }catch(e){notice(failure(e),true)}
 finally{pending=false;$('name').disabled=false;$('timing').disabled=false;$('votes').disabled=false;render()}
}
$('ballot').onsubmit=e=>{e.preventDefault();save()};
async function loadSun(){
 try{solar=await sunsets(clock(now).key)}catch{}
 render();
}
function tick(){
 if(document.hidden||pending)return;
 const date=clock(now).key;
 now=new Date();
 const newStart=weekStart(now);
 if(newStart!==start){start=newStart;if(monday!==start){closeSheet();switchWeek(start)}}
 if(date!==clock(now).key)loadSun();
 refresh();
}
if(demo){$('source').parentElement.textContent='Local preview · Votes stay on this device';$('share').hidden=true;$('share').style.display='none'}
render();refresh();loadSun();setInterval(tick,30000);document.addEventListener('visibilitychange',tick);
