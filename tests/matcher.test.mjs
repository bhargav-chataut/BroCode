import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDays,bestMatches,clock,estimatedSunset,weekStart,SUN,QUORUM,GOAL,BACKUP,tier} from '../match.mjs';
const now = new Date('2026-12-30T08:00Z');
const days=buildDays(now,{'2026-12-30':1025,'2026-12-31':1025,'2027-01-01':1025});
function player(n,slots){return {name:'p'+n,id:String(n),schedule:{days:Object.fromEntries(slots.map(([i,a=900,b=SUN])=>[days[i].key,[a,b]]))}}}
const roster=(n,slots)=>Array.from({length:n},(_,i)=>player(i+1,slots));
test('central week crosses the new year, with no old dates in suggestions',()=>{
 assert.equal(days[0].key,'2026-12-28');assert.equal(days[6].key,'2027-01-03');
 const result=bestMatches(days,roster(10,[[0],[1],[2]]));
 assert.equal(result.length,1);assert.equal(result[0].day.key,'2026-12-30');assert.equal(result[0].to,1020);
});
test('two distinct most popular days and near misses',()=>{
 const group=roster(7,[[2],[3],[4]]);
 assert.equal(bestMatches(days,group).filter(m=>m.names.length>=BACKUP).length,0);
 group.push(player(8,[[3]]));
 assert.equal(bestMatches(days,group).filter(m=>m.names.length>=BACKUP).length,1);
 group.push(player(9,[[2],[3]]));
 assert.deepEqual(bestMatches(days,group).slice(0,GOAL).map(m=>[m.day.index,m.names.length]),[[4,9],[3,8]]);
});
test('eight votes split across two time windows cannot make a game',()=>{
 const result=bestMatches(days,[...roster(4,[[2,900,960]]),...roster(4,[[2,960,1020]])]);
 assert.equal(result[0].names.length,4);
 assert.equal(result.length,1);
});
test('overlap must be a shared 30 minutes, with five minutes to spare',()=>{
 const early=roster(7,[[2,900,990]]);
 const late=player(8,[[2,960,SUN]]);
 let result=bestMatches(days,[...early,late]);
 assert.deepEqual([result[0].from,result[0].to,result[0].names.length],[960,990,8]);
 result=bestMatches(days,[...early,player(9,[[2,975,SUN]])]);
 assert.equal(result[0].names.length,7);
 assert.equal(bestMatches(days,[player(1,[[2,1005,SUN]])]).length,0);
});
test('current time, Central Daylight Time and Sunday rollover',()=>{
 assert.equal(clock(new Date('2026-07-01T23:00Z')).minute,1080);
 assert.equal(clock(new Date('2026-12-30T23:00Z')).minute,1020);
 assert.equal(weekStart(new Date('2027-01-04T01:00Z')),'2027-01-04');
 assert.equal(bestMatches(buildDays(new Date('2026-12-30T22:51Z')),roster(8,[[2]])).length,0);
 assert.ok(Math.abs(estimatedSunset('2026-12-30')-1024)<5);
 assert.ok(Math.abs(estimatedSunset('2026-06-21')-1205)<10);
});
test('candidate solver matches exhaustive timing for varied schedules',()=>{
 let seed=1;
 function pick(n){seed=(seed*16807)%2147483647;return seed%n}
 for(let i=0;i<200;i++){
  const slots=Array.from({length:15},()=>[810+15*pick(14),Math.min(1020,900+15*pick(12))]);
  const result=bestMatches(days,slots.map(([a,b],k)=>player(k,[[2,a,b]])))[0];
  let max=0,minutes=0;
  for(let from=810;from<=990;from+=15)for(let to=from+30;to<=1020;to+=15){
   const count=slots.filter(([a,b])=>a<=from&&b>=to).length;
   if(count>max||count===max&&to-from>minutes){max=count;minutes=to-from;}
  }
  assert.equal(result?.names.length||0,max);
  if(max)assert.equal(result.to-result.from,minutes);
 }
});

function drivingGroup(count,cars,slots){
 const group=roster(count,slots);
 for(const p of group.slice(0,cars))p.schedule.cars=slots.map(([i])=>days[i].key);
 return group;
}
test('12 players + two cars is premium, eight + two is a backup',()=>{
 for(const [size,cars,level] of [[7,3,0],[8,2,1],[11,3,1],[12,0,0],[12,1,0],[12,2,2],[12,3,2],[15,4,2]]){
  assert.equal(tier(bestMatches(days,drivingGroup(size,cars,[[2]]))[0]),level);
 }
});
test('count cars only on offered days and within shared hours',()=>{
 const group=drivingGroup(13,3,[[2],[3]]);
 group[0].schedule.cars=[days[2].key];group[1].schedule.days[days[3].key]=[720,800];
 const result=bestMatches(days,group);
 assert.deepEqual(result.map(m=>m.drivers.length),[3,1]);
 assert.deepEqual(result.map(m=>tier(m)),[2,0]);
});
test('prefer three cars and prioritize a real overlap over a bigger stranded group',()=>{
 const group=drivingGroup(14,3,[[2],[3],[4]]);
 group[0].schedule.cars=[days[3].key];group[1].schedule.cars=[days[2].key,days[3].key];
 delete group[12].schedule.days[days[3].key];delete group[13].schedule.days[days[3].key];
 const ranked=bestMatches(days,group);
 assert.deepEqual(ranked.map(m=>m.day.index),[4,3,5]);
 const morning=drivingGroup(13,0,[[2,810,900]]);
 const afternoon=drivingGroup(12,2,[[2,930,1005]]);
 assert.equal(bestMatches(days,[...morning,...afternoon])[0].from,930);
});
