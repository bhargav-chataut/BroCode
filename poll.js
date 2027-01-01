let device=readDevice(editKey);
if(!codePattern.test(device))device=secret();
const persisted=!onHome&&(original||validSquad(squadId))&&remember(editKey,device);
let now=new Date(),start=weekStart(now),monday=start,solar={},days=[],players=[],matches=[],ranges={},drive=false,exceptions=new Set();
let pending=false,dirty=false,loaded=false,counter=0,failed=false;
const myVote=()=>players.find(p=>p.mine);
const openDays=()=>days.filter(openDay);
const selected=()=>openDays().filter(d=>ranges[d.key]);
const driveDates=()=>Object.keys(ranges).filter(d=>drive&&!exceptions.has(d));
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
 const available=days.filter(d=>!games.some(g=>g.date===d.key));
 // Keep every proposed finish inside both the forecast and the server's daylight estimate.
 const safeDays=available.map(d=>({...d,set:Math.min(d.set,estimatedSunset(d.key))}));
 matches=bestMatches(safeDays,players).slice(0,GOAL-games.length);
}
function render(){
 calc();
 const today=clock(now).key;
 const next=monday!==start;
 $('sun').textContent='Sunset '+time(solar[today]||estimatedSunset(today));
 $('source').textContent=solar[today]?'Sunset by Open-Meteo':'Estimated sunset';
 if(onHome)return;
 $('title').textContent=next?'Next week':'This week';
 $('switch').innerHTML=next?svg('m15 6-6 6 6 6')+' This week':'Next week '+forward;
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
 $('submit').innerHTML=pending?'Saving…':!loaded&&failed?'Retry connection':myVote()&&!dirty?check+' Voted · See votes':myVote()?'Update vote':'Vote';
 drawPlan();
 const canConfirm = isCaptain && matches.some(m=>tier(m)>0);
 $('summary').innerHTML=(matches.length?'<div class="label">Best times'+(canConfirm?' · Tap to confirm':'')+'</div>':'')+matches.map((m,i)=>{
  const level=tier(m);
  const label=level===2?'Premium':level===1?'Backup':m.names.length<QUORUM?(QUORUM-m.names.length)+' short':(CARS-m.drivers.length)+' car'+(m.drivers.length===1?'':'s')+' short';
  return '<button class="result" data-result="'+i+'"><span>'+m.day.weekday+' '+m.day.date+' · '+time(m.from,false)+' – '+time(m.to)+'<small>'+m.names.length+' player'+(m.names.length===1?'':'s')+' · '+m.drivers.length+' car'+(m.drivers.length===1?'':'s')+'</small></span><span class="tag '+(level===2?'best':level===1?'backup':'')+'">'+label+'</span>'+forward+'</button>';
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
function confirmedMatch(g) {
 const day=days.find(d=>d.key===g.date);
 return {...g,day,...attendance(g,players)};
}
function drawPlan() {
 $('squadHelp').hidden = original || !loaded || !!players.length;
 $('confirmed').innerHTML=games.map((g,i)=>{
  const m=confirmedMatch(g);
  const warning=tier(m)===0;
  return '<button class="result" data-game="'+i+'"><span>'+m.day.weekday+', '+m.day.month+' '+m.day.date+
   ' · '+time(g.from,false)+' – '+time(g.to)+'<small class="'+(warning?'warn':'')+'">'+
   m.names.length+' players · '+m.drivers.length+' cars'+(warning?' · Check turnout':'')+
   '</small></span><span class="tag">Confirmed</span>'+forward+'</button>';
 }).join('')+(games.length?'<button id="planShare">'+svg('m21 3-7 18-4-8-8-4Z M10 13 21 3')+' Share plan</button>':'');
}
$('confirmed').onclick=e=>{
 if(e.target.closest('#planShare'))return shareSquad(true);
 const button=e.target.closest('[data-game]');
 if(button&&!pending)showResults(confirmedMatch(games[+button.dataset.game]),true);
};
function showResults(m,confirmed=false){
 if(!m || pending)return;
 const other=players.filter(p=>p.schedule.days[m.day.key]&&!m.names.includes(p.name));
 const slot={date:m.day.key,from:m.from,to:m.to};
 const eligible=tier(m)>0;
 let hint=eligible?(tier(m)===2?'Premium game':'Backup game'):'At least 8 players and 2 cars needed at the same time.';
 if(confirmed)hint=eligible?'Confirmed by the captain.':'Turnout changed. Check with your squad before heading out.';
 else if(!original && eligible&&!isCaptain)hint+=' · Waiting for the captain to confirm.';
 const control=!isCaptain?'':confirmed?'<button class="aux" id="cancelGame">Cancel game</button>':
  eligible?'<button class="primary" id="confirmGame">Confirm game</button>':'';
 sheet(names[m.day.index]+', '+m.day.month+' '+m.day.date,
  '<p>'+time(m.from)+' – '+time(m.to)+' · Sunset '+time(m.day.set)+'</p>'+
  '<b>Free together</b><p>'+(m.names.map(esc).join(', ')||'No one available')+'</p>'+
  '<b>Driving</b><p>'+(m.drivers.map(esc).join(', ')||'No drivers yet')+'</p>'+
  (other.length?'<b>Different times</b><p>'+other.map(p=>esc(p.name)).join(', ')+'</p>':'')+
  '<small>'+hint+'</small>'+control);
 if($('confirmGame'))$('confirmGame').onclick=()=>decide('confirm',slot);
 if($('cancelGame'))$('cancelGame').onclick=()=>{
  sheet('Cancel this game?','<p>'+names[m.day.index]+', '+m.day.month+' '+m.day.date+' at '+time(m.from)+' will no longer be confirmed. Everyone’s votes stay.</p><button id="yesCancel" class="primary danger">Cancel game</button>');
  $('yesCancel').onclick=()=>decide('cancel',slot);
 };
}
$('summary').onclick=e=>{const el=e.target.closest('[data-result]');if(el)showResults(matches[+el.dataset.result])};
async function decide(action,slot){
 if(pending||!isCaptain)return;
 pending=true;
 ++counter;
 closeSheet();
 render();
 try{
  acceptPoll(await api(action,{slot}));
  notice(action==='confirm'?'Game confirmed for your squad.':'Game cancelled. Votes kept.');
  drawPlan();
  if(action==='confirm')$('confirmed').scrollIntoView({block:'nearest'});
 }catch(err){
  notice(failure(err),true);
 }finally{
  pending=false;
  render();
 }
}
function roster(){
 const rows=players.map(p=>'<div class="details"><div><b>'+esc(p.name)+(p.mine?' (you)':'')+'</b><small>'+days.filter(d=>p.schedule.days[d.key]).map(d=>d.weekday+(p.schedule.cars.includes(d.key)?' 🚙':'')).join(' · ')+'</small></div></div>').join('');
 sheet('Who’s in?',(rows||'<p>No votes yet. Pick your days to get it started.</p>')+'<p>We pick the two best days with at least 30 minutes together. Aim for 12+ players and 2–3 cars. Eight to eleven with two cars works as a backup.</p>'+(myVote()?'<button class="aux" id="withdraw">Remove my vote</button>':''));
 if($('withdraw'))$('withdraw').onclick=()=>{
  sheet('Remove your vote?','<p>Your days and car will come off this week’s poll.</p><button class="primary danger" id="remove">Remove vote</button>');
  $('remove').onclick=()=>{closeSheet();save(true)};
 };
}
$('votes').onclick=roster;
async function api(action,options={}){
 const body={week:monday,key:device,action};
 if(!original){
  body.id=squadId;
  if(captainCode)body.captain=captainCode;
 }
 if(action==='save'){body.name=$('name').value.trim();body.schedule={days:ranges,cars:driveDates()}}
 return requestPoll({...body,...options});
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
  if(failed)notice();
  acceptPoll(data);
  if(!dirty)restore();
  render();
 }catch(e){
  if(seq!==counter)return;
  failed=true;
  notice(failure(e),true);
  if(firstVisit){
   $('waitTitle').textContent='Couldn’t open this squad';
   $('waitMessage').textContent=failure(e);
   $('retry').hidden=false;
   $('retry').onclick=refresh;
  }
  render();
 }
}
function switchWeek(week){
 monday=week;players=[];games=[];loaded=false;failed=false;dirty=false;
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
  acceptPoll(await api(remove?'remove':'save'));
  if(!remove)remember('name',$('name').value.trim());
  restore();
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
if(onHome){
 home();
}else{
 $('nav').hidden=false;
 if(!original&&!validSquad(squadId)){
  $('waitTitle').textContent='Incomplete invite';
  $('waitMessage').textContent='Ask your squad for the full link.';
 }else{
  if(params.get('week')===offset(start,7))monday=params.get('week');
  refresh();
  setInterval(tick,30000);
  document.addEventListener('visibilitychange',tick);
  window.addEventListener('pageshow',e=>{if(e.persisted)tick()});
 }
}
render();
loadSun();
