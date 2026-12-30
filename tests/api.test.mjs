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
