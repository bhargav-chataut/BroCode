import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {weekStart, offset, bestMatches,buildDays,tier} from '../match.mjs';
const week=weekStart(new Date());
const next=offset(week,7);
const origin='https://bhargav-chataut.github.io';
const url='http://127.0.0.1:8787/vote';
const keys=Array.from({length:14},()=>randomBytes(18).toString('hex'));
const fri=offset(next,4);
const sat=offset(next,5);
const slot={days:{[fri]:[900,1440],[sat]:[930,1440]},cars:[]};
const api=async (n,fields={},source=origin)=>{
 const res=await fetch(url,{method:'POST',headers:{Origin:source,'Content-Type':'application/json'},body:JSON.stringify({action:'read',week:next,key:keys[n],...fields})});
 if(source!==origin)return res.status;
 assert.equal(res.headers.get('access-control-allow-origin'),origin);
 const raw=await res.text();
 assert.ok(!keys.some(key=>raw.includes(key)));
 return {code:res.status,...JSON.parse(raw)};
};
test('GitHub Pages preflight',async()=>{
 const response=await fetch(url,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'Content-Type'}});
 assert.equal(response.status,204);
 assert.equal(response.headers.get('access-control-allow-origin'),origin);
 assert.equal(await api(0,{},'https://example.org'),403);
});
test('independent browsers, matching, car dates, editing and deletion',async()=>{
 assert.equal((await api(0)).players.length,0,'Start the test Worker with a fresh local store');
 for(let i=0;i<12;i++){
  const schedule={...slot,cars:i<2?[fri,sat]:i===2?[sat]:[]};
  const saved=await api(i,{action:'save',name:'Player '+i,schedule});
  assert.equal(saved.code,200,JSON.stringify(saved));
  assert.equal(saved.players.length,i+1);
  assert.equal(saved.players.filter(p=>p.mine).length,1);
 }
 const guest=await api(12);
 assert.equal(guest.players.length,12);
 assert.ok(guest.players.every(p=>!p.mine));
 assert.equal((await api(0,{week})).players.length,0);
 const rank=people=>bestMatches(buildDays(new Date(),{},next),people);
 const [first,second]=rank(guest.players);
 assert.deepEqual([first.day.key,first.drivers.length,tier(first)],[sat,3,2]);
 assert.deepEqual([second.day.key,second.drivers.length,tier(second)],[fri,2,2]);
 assert.equal((await api(12,{action:'save',name:'pLAYer 0',schedule:slot})).code,409);
 assert.equal((await api(12,{action:'remove'})).players.length,12);
 const edited=await api(0,{action:'save',name:'Driver',schedule:slot});
 assert.equal(edited.players.length,12);
 assert.deepEqual(rank(edited.players).map(tier),[2,0]);
 const standing=await api(11,{action:'remove'});
 assert.equal(standing.players.length,11);
 assert.deepEqual(rank(standing.players).map(tier),[1,0]);
 for(let i=0;i<11;i++) await api(i,{action:'remove'});
 assert.equal((await api(13)).players.length,0);
});
test('rejects impossible hours, mismatched car days and invalid weeks',async()=>{
 for(const schedule of [{days:{[fri]:[900,915]},cars:[]},{days:{[fri]:[900,960]},cars:[sat]},{days:{[week]:[900,960]},cars:[]}]){
  assert.equal((await api(13,{action:'save',name:'X',schedule})).code,400);
 }
 assert.equal((await api(1,{week:offset(next,70)})).code,409);
});

const newKey=()=>randomBytes(18).toString('hex');
const squadUrl=new URL('/squads',url);
const captain=newKey();
async function squad(id,fields={},n=0){
 const res=await fetch(squadUrl,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
  body:JSON.stringify({week:next,action:'read',id,key:keys[n],...fields})});
 assert.equal(res.headers.get('access-control-allow-origin'),origin);
 const raw=await res.text();
 for(const value of [captain,...keys,fields.captain])if(value)assert.ok(!raw.includes(value));
 return {code:res.status,...JSON.parse(raw)};
}
const create=async (owner=captain)=>squad(undefined,{action:'create',title:'Friday FC',captain:owner});
const game={date:fri,from:900,to:960};
test('permanent invitations isolate squads, weeks and the original board',async()=>{
 const a=await create(),b=await create(newKey());
 assert.equal(a.code,201);assert.equal(b.code,201);assert.notEqual(a.id,b.id);
 assert.equal((await squad(a.id,{captain})).isCaptain,true);
 assert.equal((await squad(a.id,{captain,week})).isCaptain,true);
 assert.equal((await squad(b.id,{captain})).isCaptain,false);
 assert.equal((await squad(a.id)).isCaptain,false);
 assert.equal((await squad(a.id,{action:'save',name:'A',schedule:slot})).players.length,1);
 assert.equal((await squad(b.id)).players.length,0);
 assert.equal((await squad(a.id,{week})).players.length,0);
 assert.equal((await api(1)).players.length,0);
 assert.equal((await squad(b.id,{action:'save',name:'A',schedule:slot})).code,200);
 assert.equal((await squad(a.id,{},1)).players[0].mine,false);
 assert.equal((await squad(a.id,{action:'save',name:'a',schedule:slot},1)).code,409);
 assert.equal((await squad(a.id,{action:'remove'})).players.length,0);
 assert.equal((await squad(b.id)).players.length,1);
});
test('invalid invites and missing credentials never fall back to a shared poll',async()=>{
 assert.equal((await squad(undefined)).code,400);
 assert.equal((await squad('b'.repeat(32))).code,404);
 assert.equal((await squad(undefined,{action:'create',title:' ',captain})).code,400);
 assert.equal((await squad(undefined,{action:'create',title:'No captain'})).code,400);
 assert.equal((await squad('wrong',{action:'save',name:'A',schedule:slot})).code,400);
 assert.equal((await api(1,{id:'b'.repeat(32)})).code,400);
 assert.equal((await api(1,{action:'confirm',slot:game})).code,400);
 const res=await fetch(squadUrl,{method:'OPTIONS',headers:{Origin:origin}});
 assert.equal(res.status,204);
});
test('captain can pin two valid games, reopen and share the same decision across devices',async()=>{
 const {id}=await create();
 const other=await create();
 const third=offset(next,2);
 const confirm={action:'confirm',slot:game,captain};
 const cancel={...confirm,action:'cancel'};
 const ballot=(i,cars)=>squad(id,{action:'save',name:'P'+i,schedule:{days:{...slot.days,[third]:[900,990]},cars:cars?[fri,sat,third]:[]}},i);
 for(let i=0;i<7;i++)assert.equal((await ballot(i,i<2)).code,200);
 assert.equal((await squad(id,confirm)).code,409);
 await ballot(1,false);await ballot(7,false);
 assert.equal((await squad(id,confirm)).code,409);
 await ballot(1,true);
 assert.equal((await squad(id,{...confirm,captain:undefined})).code,403);
 assert.equal((await squad(id,{...confirm,captain:newKey()})).code,403);
 for(const bad of [{to:915},{from:885},{to:1300},{date:week},{date:offset(next,8)}]){
  assert.equal((await squad(id,{...confirm,slot:{...game,...bad}})).code,409);
 }
 assert.deepEqual((await squad(id,confirm)).games,[game]);
 assert.equal((await squad(id,confirm)).code,409);
 assert.equal((await squad(id,{...cancel,captain:undefined})).code,403);
 assert.deepEqual((await squad(id,{},11)).games,[game]);
 assert.deepEqual((await squad(id,{week})).games,[]);
 assert.deepEqual((await squad(other.id)).games,[]);
 const second={date:sat,from:930,to:990};
 assert.deepEqual((await squad(id,{...confirm,slot:second})).games,[game,second]);
 assert.equal((await squad(id,{...confirm,slot:{...game,date:third}})).code,409);
 const changed=await squad(id,{action:'remove'},6);
 assert.deepEqual(changed.games,[game,second]);
 assert.equal(changed.players.length,7);
 assert.deepEqual((await squad(id,cancel)).games,[second]);
});
