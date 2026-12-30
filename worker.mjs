import { DurableObject } from 'cloudflare:workers';
import {weekStart,offset} from './match.mjs';

function validBallot(data){
 const {name,schedule,week}=data;
 if(typeof name!=='string'||!name.trim()||name.length>28||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name))return false;
 if(!schedule||typeof schedule.days!=='object'||!schedule.days||Array.isArray(schedule.days)|| !Array.isArray(schedule.cars))return false;
 const entries=Object.entries(schedule.days);
 if(!entries.length||entries.length>7||schedule.cars.length>7)return false;
 const dates=Array.from({length:7},(_,i)=>offset(week,i));
 const validTime=v=>Number.isInteger(v)&&v>=720&&v<=1260&&v%15===0;
 return entries.every(([date,r])=>dates.includes(date)&&Array.isArray(r)&&r.length===2&&validTime(r[0])&&(validTime(r[1])||r[1]===1440)&&r[1]-r[0]>=30)
     &&schedule.cars.every(d=>typeof d==='string'&&Object.hasOwn(schedule.days,d));
}
async function keyHash(key){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
// One SQLite Durable Object per week. Device keys never enter public responses.
export class FootballPoll extends DurableObject{
 constructor(ctx,env){
  super(ctx,env);
  this.sql=ctx.storage.sql;
  this.sql.exec('CREATE TABLE IF NOT EXISTS votes (editor TEXT PRIMARY KEY, nickname TEXT UNIQUE NOT NULL, name TEXT NOT NULL, ballot TEXT NOT NULL)');
 }
 async handle(action,week,editor,name,ballot){
  if(action==='save'&&await this.ctx.storage.getAlarm()===null){
   await this.ctx.storage.setAlarm(Date.parse(offset(week,9)+'T12:00:00Z'));
  }
  if(action==='remove')this.sql.exec('DELETE FROM votes WHERE editor=?',editor);
  if(action==='save'){
   const nickname=name.normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
   const taken=this.sql.exec('SELECT 1 FROM votes WHERE nickname=? AND editor<>?',nickname,editor).toArray().length;
   if(taken)return {error:'That name is taken. Add an initial or use your original browser.'};
   if(this.sql.exec('SELECT count(*) AS n FROM votes WHERE editor<>?',editor).one().n>=60)return {error:'This poll is full.'};
   this.sql.exec('INSERT INTO votes (editor,nickname,name,ballot) VALUES (?,?,?,?) ON CONFLICT(editor) DO UPDATE SET nickname=excluded.nickname,name=excluded.name,ballot=excluded.ballot',editor,nickname,name,JSON.stringify(ballot));
  }
  return {players:this.sql.exec('SELECT name,ballot,editor=? AS mine FROM votes ORDER BY rowid',editor).toArray().map(v=>({name:v.name,schedule:JSON.parse(v.ballot),mine:!!v.mine}))};
 }
 async alarm(){await this.ctx.storage.deleteAll()}
}
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(env.ASSETS && url.pathname!=='/vote')return env.ASSETS.fetch(request);
  if(url.pathname!=='/vote')return new Response('Not found',{status:404});
  const origin=request.headers.get('Origin');
  if(origin!==env.POLL_ORIGIN && origin!==url.origin)return new Response('Forbidden',{status:403});
  const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600','Cache-Control':'no-store','Vary':'Origin'};
  const send=(data,status=200)=>Response.json(data,{status,headers});
  if(request.method==='OPTIONS')return new Response(null,{headers,status:204});
  if(request.method!=='POST'||!request.headers.get('Content-Type')?.startsWith('application/json'))return send({error:'Expected JSON.'},400);
  if(Number(request.headers.get('Content-Length')||0)>4096)return send({error:'Too large.'},413);
  const text=await request.text();
  if(text.length>4096)return send({error:'Too large.'},413);
  let data;
  try{data=JSON.parse(text)}catch{return send({error:'Invalid request.'},400)}
  const {action,week,key}=data||{};
  if(!['read','save','remove'].includes(action)||typeof key!=='string'||!/^([0-9a-f]{36})$/.test(key))return send({error:'Invalid vote.'},400);
  const monday=weekStart(new Date());
  if(week!==monday&&week!==offset(monday,7))return send({error:'The week changed. Refresh the poll.'},409);
  if(action==='save'&&!validBallot(data))return send({error:'Check your name and times.'},400);
  const obj=env.POLLS.getByName(week);
  const ballot=action==='save'?{days:data.schedule.days,cars:[...new Set(data.schedule.cars)]}:null;
  const result=await obj.handle(action,week,await keyHash(week+'-'+key),action==='save'?data.name.trim():'',ballot);
  return send(result,result.error?409:200);
 }
};
