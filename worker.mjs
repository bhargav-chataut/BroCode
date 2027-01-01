import { DurableObject } from 'cloudflare:workers';
import { weekStart, offset, buildDays, attendance, tier, MIN_TIME, GOAL } from './match.mjs';

const validKey = v => typeof v === 'string' && /^[a-f0-9]{36}$/.test(v);
const validName = (v,max) => typeof v === 'string' && !!v.trim() && v.length <= max &&
    !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v);

function validBallot({name, schedule, week}) {
    if (!validName(name,28) || !schedule || !schedule.days ||
        typeof schedule.days !== 'object' || Array.isArray(schedule.days) ||
        !Array.isArray(schedule.cars)) return false;
    const entries = Object.entries(schedule.days);
    if (!entries.length || entries.length > 7 || schedule.cars.length > 7) return false;
    const dates = Array.from({length:7},(_,i) => offset(week,i));
    const validTime = n => Number.isInteger(n) && n >= 720 && n <= 1260 && n % 15 === 0;
    return entries.every(([date,r]) => dates.includes(date) && Array.isArray(r) && r.length === 2 &&
        validTime(r[0]) && (validTime(r[1]) || r[1] === 1440) && r[1]-r[0] >= MIN_TIME)
        && schedule.cars.every(d => typeof d === 'string' && Object.hasOwn(schedule.days,d));
}

async function keyHash(key) {
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    return Array.from(new Uint8Array(bytes),n => n.toString(16).padStart(2,'0')).join('');
}

const problem = (error, status=409) => ({error,status});

// Permanent squad profiles and expiring weekly polls use separate object names.
// Only weekly objects ever set a cleanup alarm.
export class FootballPoll extends DurableObject {
    constructor(ctx,env) {
        super(ctx,env);
        this.sql = ctx.storage.sql;
    }
    profile(title, captainHash) {
        const sql = this.sql;
        sql.exec('CREATE TABLE IF NOT EXISTS squad (id INTEGER PRIMARY KEY, title TEXT NOT NULL, captain TEXT NOT NULL)');
        if (title) sql.exec('INSERT INTO squad VALUES (1, ?, ?)', title, captainHash);
        const row = sql.exec('SELECT title, captain = ? AS owns FROM squad WHERE id=1', captainHash).toArray()[0];
        if (!row) return problem('Squad not found. Check the invite link.',404);
        return {title:row.title, isCaptain:!!row.owns};
    }
    players(editor) {
        return this.sql.exec('SELECT name,ballot,editor=? AS mine FROM votes ORDER BY rowid',editor)
            .toArray().map(v => ({name:v.name,schedule:JSON.parse(v.ballot),mine:!!v.mine}));
    }
    async handle({action,week,editor,name,ballot,slot}) {
        if (action === 'save' && await this.ctx.storage.getAlarm() === null) {
            await this.ctx.storage.setAlarm(Date.parse(offset(week,9)+'T12:00:00Z'));
        }
        const sql = this.sql;
        sql.exec('CREATE TABLE IF NOT EXISTS votes (editor TEXT PRIMARY KEY, nickname TEXT UNIQUE NOT NULL, name TEXT NOT NULL, ballot TEXT NOT NULL)');
        sql.exec('CREATE TABLE IF NOT EXISTS games (date TEXT PRIMARY KEY, kickoff INTEGER, finish INTEGER)');
        if (action === 'remove') sql.exec('DELETE FROM votes WHERE editor=?',editor);
        if (action === 'save') {
            const nickname = name.normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
            if (sql.exec('SELECT 1 FROM votes WHERE nickname=? AND editor<>?',nickname,editor).toArray().length)
                return problem('That name is taken. Add an initial or use your original browser.');
            if (sql.exec('SELECT count(*) AS n FROM votes WHERE editor<>?',editor).one().n >= 60)
                return problem('This poll is full.');
            sql.exec('INSERT INTO votes (editor,nickname,name,ballot) VALUES (?,?,?,?) ON CONFLICT(editor) DO UPDATE SET nickname=excluded.nickname,name=excluded.name,ballot=excluded.ballot',
                editor,nickname,name,JSON.stringify(ballot));
        }
        const players = this.players(editor);
        if (action === 'confirm') {
            const day = buildDays(new Date(),{},week).find(d => d.key === slot.date);
            if (!day || !Number.isInteger(slot.from) || slot.from % 15 || slot.from < day.earliest ||
                !Number.isInteger(slot.to) || slot.to > day.set-5 || slot.to-slot.from < MIN_TIME)
                return problem('That time is no longer available. Check the latest suggestions.');
            if (tier(attendance(slot,players)) === 0)
                return problem('Need at least 8 players and 2 cars for that time.');
            if (sql.exec('SELECT count(*) AS n FROM games').one().n >= GOAL ||
                sql.exec('SELECT 1 FROM games WHERE date=?',slot.date).toArray().length)
                return problem('The plan changed. Check the confirmed games.');
            sql.exec('INSERT INTO games VALUES (?,?,?)',slot.date,slot.from,slot.to);
        }
        if (action === 'cancel') {
            if (!Number.isInteger(slot.from) || !Number.isInteger(slot.to))
                return problem('Invalid game.',400);
            sql.exec('DELETE FROM games WHERE date=? AND kickoff=? AND finish=?',slot.date,slot.from,slot.to);
        }
        const games = sql.exec('SELECT * FROM games ORDER BY date').toArray()
            .map(g => ({date:g.date,from:g.kickoff,to:g.finish}));
        return {players,games};
    }
    async alarm() { await this.ctx.storage.deleteAll(); }
}

export default {
    async fetch(request,env) {
        const url = new URL(request.url);
        const scoped = url.pathname === '/squads';
        if (!scoped && url.pathname !== '/vote')
            return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found',{status:404});
        const origin = request.headers.get('Origin');
        if (!origin || (origin !== env.POLL_ORIGIN && origin !== url.origin))
            return new Response('Forbidden',{status:403});
        const headers = {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
            'Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600','Cache-Control':'no-store','Vary':'Origin'};
        const send = (data,status=200) => Response.json(data,{status,headers});
        if (request.method === 'OPTIONS') return new Response(null,{headers,status:204});
        if (request.method !== 'POST' || !request.headers.get('Content-Type')?.startsWith('application/json'))
            return send({error:'Expected JSON.'},400);
        if (Number(request.headers.get('Content-Length') || 0)>4096) return send({error:'Too large.'},413);
        const text = await request.text();
        if (text.length>4096) return send({error:'Too large.'},413);
        let data;
        try { data = JSON.parse(text); } catch { return send({error:'Invalid request.'},400); }
        const {action,week,key,slot,captain} = data || {};
        if (action === 'create' && scoped) {
            if (!validName(data.title,40) || !validKey(captain))
                return send({error:'Add a squad name up to 40 characters.'},400);
            const id = crypto.randomUUID().replaceAll('-','');
            const profile = env.POLLS.getByName('squad:'+id);
            const info = await profile.profile(data.title.trim(), await keyHash(id+':'+captain));
            return send({id,title:info.title},201);
        }
        const decision = action === 'confirm' || action === 'cancel';
        if (!validKey(key) || (!['read','save','remove'].includes(action) && !(scoped && decision)))
            return send({error:'Invalid vote.'},400);
        const monday = weekStart(new Date());
        if (week !== monday && week !== offset(monday,7))
            return send({error:'The week changed. Refresh the poll.'},409);
        if (action === 'save' && !validBallot(data))
            return send({error:'Check your name and times.'},400);
        let info = {};
        let room = week; // Keep existing /vote data isolated from every named squad.
        if (scoped) {
            const {id} = data;
            if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id))
                return send({error:'Check your squad link.'},400);
            const profile = env.POLLS.getByName('squad:'+id);
            info = await profile.profile(null, validKey(captain) ? await keyHash(id+':'+captain) : '');
            if (info.error) return send(info,info.status);
            if (decision && !info.isCaptain) return send({error:'Only the captain can change games.'},403);
            if (decision && typeof slot?.date !== 'string') return send({error:'Invalid game.'},400);
            room = 'poll:'+id+':'+week;
        } else if (data.id !== undefined) {
            return send({error:'Open your squad link.'},400);
        }
        const editor = await keyHash(room+'-'+key);
        const ballot = action === 'save' ? {days:data.schedule.days,cars:[...new Set(data.schedule.cars)]} : null;
        const result = await env.POLLS.getByName(room).handle({
            action,week,editor,slot,ballot,name:ballot ? data.name.trim() : ''
        });
        return result.error ? send(result,result.status) : send({...info,...result});
    }
};
