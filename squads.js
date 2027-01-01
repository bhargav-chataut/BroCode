const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const svg=d=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>';
const check=svg('m5 12 4 4L19 6');
const forward=svg('m9 6 6 6-6 6');
const userIcon=svg('M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 20a7 6 0 0 1 14 0m-1-15a4 4 0 0 1 0 7m3 3c2 1 3 3 3 5');
const names=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

// The permanent invitation identifies a squad. It never contains an edit or captain key.
const params = new URLSearchParams(location.search);
const squadId = params.get('s');
const original = squadId === null && params.get('original') === '1';
const onHome = squadId === null && !original;
const validSquad = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
const baseURL = location.origin + location.pathname.replace(/index\.html$/,'');
const pollLink = () => baseURL + (original ? '?original=1' : '?s='+squadId);
const editKey = original ? 'edit' : 'edit.'+squadId;
const captainKey = 'captain.'+squadId;
const codePattern = /^[0-9a-f]{36}$/;
let captainCode = readDevice(captainKey);
let isCaptain = false, games = [], squadTitle = '';
let apiBase = ['localhost','127.0.0.1'].includes(location.hostname) ||
    location.hostname.endsWith('.workers.dev') ? location.origin : '';

async function requestPoll(body) {
    if (!apiBase) {
        const response = await fetch('./server.json',{cache:'no-store',credentials:'omit'});
        const server = String((await response.json()).worker || '').trim().replace(/\/$/,'');
        if (!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(server))
            throw Error('The vote server is not connected yet.');
        apiBase = server;
    }
    const response = await fetch(apiBase+(original?'/vote':'/squads'), {
        method:'POST', headers:{'Content-Type':'application/json'}, credentials:'omit',
        body:JSON.stringify(body), signal:AbortSignal.timeout(10000)
    });
    if (!response.headers.get('content-type')?.includes('application/json'))
        throw Error('Couldn’t reach the vote server. Try again in a minute.');
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Couldn’t sync votes.');
    return result;
}

function recentSquads() {
    try {
        const recent = JSON.parse(readDevice('squads')||'[]');
        return recent.filter(s => validSquad(s.id) && typeof s.title === 'string');
    } catch { return []; }
}
function addRecent(id,title) {
    const recent = recentSquads();
    if (recent[0]?.id === id && recent[0]?.title === title) return;
    remember('squads',JSON.stringify([{id,title},...recent.filter(s => s.id !== id)].slice(0,12)));
}
function home() {
    $('waiting').hidden = true;
    $('home').hidden = false;
    $('original').hidden = !readDevice('edit');
    const recent = recentSquads();
    if (recent.length) {
        $('recent').innerHTML = '<h2>My squads</h2>' + recent.map(s =>
            '<a href="?s='+s.id+'"><span>'+esc(s.title)+'</span>'+
            (readDevice('captain.'+s.id)?'<em>Captain</em>':'')+forward+'</a>').join('');
        $('homeTitle').textContent = 'Start another squad';
        $('intro').hidden = true;
    }
    $('createForm').onsubmit = async e => {
        e.preventDefault();
        if ($('create').disabled) return;
        const title = $('squadName').value.trim();
        $('createError').classList.remove('show');
        try {
            if (!title) throw Error('Give your squad a name.');
            if (!remember('storage','on'))
                throw Error('Open this page in your regular browser with site storage on to keep captain access.');
            $('create').disabled = true;
            $('create').textContent = 'Creating…';
            const captain = secret();
            const result = await requestPoll({action:'create',title,captain});
            if (!validSquad(result.id)) throw Error('Couldn’t create your squad. Try again.');
            if (!remember('captain.'+result.id,captain))
                throw Error('Couldn’t save captain access. Free up browser storage and try again.');
            addRecent(result.id,result.title);
            location.assign('?s='+result.id+'&created=1');
        } catch (error) {
            $('createError').textContent = failure(error);
            $('createError').classList.add('show');
            $('create').disabled = false;
            $('create').textContent = 'Create squad';
        }
    };
}

let firstVisit = true;
function acceptPoll(data) {
    if (!Array.isArray(data.players) || (!original && !data.title)) throw Error('Check your invite link.');
    players = data.players;
    games = data.games || [];
    isCaptain = !!data.isCaptain;
    squadTitle = original ? 'Original shared poll' : data.title;
    $('squadTitle').textContent = squadTitle;
    $('captain').hidden = original;
    $('captain').textContent = isCaptain ? 'Captain' : 'Squad info';
    $('captain').className = isCaptain ? '' : 'guest';
    $('waiting').hidden = true;
    $('share').hidden = $('poll').hidden = false;
    loaded = true;
    failed = false;
    if (!firstVisit) return;
    firstVisit = false;
    document.title = squadTitle+' · BroCode';
    if (!original) addRecent(squadId,squadTitle);
    if (params.has('created')) {
        history.replaceState(null,'',pollLink());
        if (isCaptain) shareSquad(false,true);
    }
}

function wireCopy(button,field,content,success) {
    const input = $(field);
    input.value = content;
    input.onclick = () => input.select();
    $(button).onclick = async () => {
        let copied = false;
        try { await navigator.clipboard.writeText(content); copied = true; }
        catch {
            input.focus();
            input.select();
            try { copied = document.execCommand('copy'); } catch {}
        }
        $(button).textContent = copied ? success : 'Select and copy above';
    };
}

function shareSquad(decision=false,created=false) {
    const url = pollLink();
    const link = decision ? url+'&week='+monday : url;
    const title = decision ? 'Share the plan' : created ? 'Squad created' : 'Invite your squad';
    const lines = games.map(g => {
        const d = days.find(day => day.key===g.date);
        return names[d.index]+', '+d.month+' '+d.date+' · '+time(g.from)+' – '+time(g.to);
    });
    const msg = decision ? ['⚽ '+squadTitle+' · Game on',...lines,'Hattiesburg time',link].join('\n') : link;
    sheet(title,'<p><b>'+esc(squadTitle)+'</b><br>'+
        (decision?'Copy the plan and paste it into your group chat.':'Pin this link in the group chat. Same squad, fresh poll every week.')+'</p>'+
        (decision?'<textarea id="url" rows="6" readonly aria-label="Game plan"></textarea>':
        '<label class="nickname"><input aria-label="Squad invite link" id="url" readonly></label>')+
        '<button class="primary" id="copy">'+(decision?'Copy plan':'Copy link')+'</button>'+
        '<a class="link" target="_blank" rel="noreferrer" href="https://www.instagram.com/direct/inbox/">Open Instagram DMs</a>'+
        (navigator.share?'<button class="aux" id="send">Share via another app</button>':'')+
        '<small>Anyone with this link can vote and see nicknames, availability and games.</small>'+
        (created?'<p class="notice">You’re captain on this browser. Save your private code from Captain to confirm games on another phone.</p><button class="aux" id="backup">Save captain code</button>':''));
    wireCopy('copy','url',msg,decision?'Plan copied ✓':'Link copied ✓');
    if ($('backup')) $('backup').onclick = captainSettings;
    if ($('send')) $('send').onclick = () => navigator.share({
        title:squadTitle, text:decision?msg.slice(0,-link.length).trim():squadTitle+' · Football this week?', url:link
    }).catch(()=>{});
}
$('share').onclick = $('invite').onclick = () => shareSquad();

function captainSettings() {
    if (isCaptain) {
        sheet('Captain access','<p>Tap a suggested game to confirm it. Your squad will see the kickoff at the top of the poll.</p>'+
            '<small>Keep this code private. It lets you confirm and cancel games from another browser. Open the invite there, then tap Squad info.</small>'+
            '<label class="nickname"><input id="code" type="password" readonly aria-label="Private captain code"></label>'+
            '<button class="primary" id="copyCode">Copy captain code</button>');
        wireCopy('copyCode','code',captainCode,'Code copied ✓');
        return;
    }
    sheet('Squad info','<p><b>'+esc(squadTitle)+'</b><br>Anyone with the invite can vote. The captain confirms up to two games each week.</p>'+
        '<button class="primary" id="infoInvite">Invite players</button><button id="restoreCaptain" class="aux">I’m the captain on another device</button>');
    $('infoInvite').onclick = () => shareSquad();
    $('restoreCaptain').onclick = () => {
        sheet('Use captain code','<p>Paste the private code from Captain on your original browser.</p>'+
            '<form id="claim"><label class="nickname"><input id="code" aria-label="Captain code" type="password" placeholder="Captain code" autocomplete="off" required></label>'+
            '<button id="claimBtn" class="primary">Restore access</button><div role="alert" id="claimError" class="note error"></div></form>');
        $('claim').onsubmit = async e => {
            e.preventDefault();
            const code = $('code').value.trim();
            const btn = $('claimBtn'), errorNode = $('claimError');
            btn.disabled = true;
            try {
                if (!codePattern.test(code)) throw Error('Check the captain code.');
                const data = await api('read',{captain:code});
                if (!data.isCaptain) throw Error('That code doesn’t match this squad.');
                if (!remember(captainKey,code)) throw Error('Enable browser storage to keep access.');
                captainCode = code;
                if (btn.isConnected) closeSheet();
                await refresh();
                notice('Captain access restored.');
            } catch (err) {
                errorNode.textContent = failure(err);
                errorNode.classList.add('show');
            } finally { btn.disabled = false; }
        };
    };
}
$('captain').onclick = captainSettings;
