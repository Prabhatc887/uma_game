'use strict';

const $ = selector => document.querySelector(selector);
const main = $('#main');
const dialog = $('#dialog');
const icons = {
  sound:'<path d="M11 4 5.5 9H2v6h3.5l5.5 5zM15 8q4 4 0 8M18 5q7 7 0 14"/>',
  mute:'<path d="M11 4 5.5 9H2v6h3.5l5.5 5zM16 10l5 5m0-5-5 5"/>',
  help:'<circle cx="12" cy="12" r="9.5"/><path d="M9.4 9a2.7 2.7 0 1 1 4.2 2.3c-1 .7-1.6.9-1.6 2.1m0 3.2v.1"/>',
  exit:'<path d="M10 4H4v16h6M9 12h13l-4-4m4 4-4 4"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',
  arrow:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  people:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1.5a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4V20M16 5a3.5 3.5 0 0 1 0 6.5m2 3a4.7 4.7 0 0 1 4 4V20"/>',
  bolt:'<path d="M14 2 4 14h7l-1 8 10-13h-7z"/>',
  dice:'<g transform="rotate(20 12 12)"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.4 8.4h.1M15.5 8.4h.1M8.4 15.5h.1M15.5 15.5h.1M12 12h.1" stroke-width="2.8"/></g>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  check:'<path d="m4 13 5 5L20 6"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h1"/>',
  crown:'<path d="m3 6 5 4 4-6 4 6 5-4-2 11H5zM6 20h12"/>',
  start:'<path d="M6 4v16l13-8z" fill="currentColor"/>',
  timer:'<circle cx="12" cy="13" r="8.2"/><path d="M12 9v5M9 2h6m2.8 4.8 2-2"/>',
  trophy:'<path d="M7 3h10v7a5 5 0 0 1-10 0zM7 5H3v1a6 6 0 0 0 5 6m9-7h4v1a6 6 0 0 1-5 6m-4 3v6m-4 0h8"/>',
  again:'<path d="M4 11a8 8 0 1 1 2 7m-2-7V5m0 6h6"/>',
  save:'<path d="M12 3v12l-5-5m5 5 5-5M4 16v5h16v-5"/>',
  lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
};
const icon = name => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">${icons[name]}</svg>`;
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const avatar = n => `<img class="avatar" alt="" src="${robot(n,true)}">`;
const points = n => n.toLocaleString('en-US');
const get = key => { try { return sessionStorage.getItem(key); } catch { return null; } };
const set = (key,value) => { try { sessionStorage.setItem(key,value); } catch { /* Private mode */ } };
const rotationKey='byte-battle-seen-v1';
function readRotation() {
  try { return JSON.parse(localStorage.getItem(rotationKey)); }
  catch { return null; }
}
let session, stream, poll, game, me, phaseKey, serverOffset, lastTick;
let connectTimer, busy=false, leaving=false;
let linkTimer;
const hostKey='byte-battle-local-host';
const localHost=location.hostname==='127.0.0.1';
function savedHost() {
  try { return localHost && JSON.parse(localStorage.getItem(hostKey)); }
  catch { return null; }
}
let bot = Number(get('bot') ?? Math.floor(Math.random()*8));
let soundOn = get('muted')!=='true';
let audio;

function showSound() {
  $('#sound').innerHTML=icon(soundOn?'sound':'mute');
  $('#sound').ariaLabel=$('#sound').title=soundOn?'Mute sound':'Turn on sound';
}
function chime(notes=[523,659], duration=.085) {
  if(!soundOn || !window.AudioContext) return;
  audio ||= new AudioContext();
  if(audio.state==='suspended') audio.resume().catch(()=>{});
  notes.forEach((hz,i)=>{
    const oscillator=audio.createOscillator(), volume=audio.createGain(), start=audio.currentTime+i*duration;
    oscillator.type='square';
    oscillator.frequency.value=hz;
    volume.gain.setValueAtTime(.028,start);
    volume.gain.exponentialRampToValueAtTime(.0001,start+duration*1.25);
    oscillator.connect(volume).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start+duration*1.3);
  });
}
showSound();
$('#sound').onclick=()=>{
  soundOn=!soundOn;
  set('muted',!soundOn);
  showSound();
  chime();
};
let noticeTimeout;
function notify(text,error=false) {
  const el=$('#notice');
  clearTimeout(noticeTimeout);
  el.classList.toggle('error',error);
  el.hidden=false;
  el.textContent=text;
  noticeTimeout=setTimeout(()=>el.hidden=true,error?4400:2200);
}
function modal(title,body) {
  dialog.innerHTML=`<div class="row"><h2 id="dialog-title">${title}</h2><button class="square" id="close" aria-label="Close">${icon('close')}</button></div>${body}`;
  dialog.showModal();
  $('#close').onclick=()=>dialog.close();
}
$('#help').insertAdjacentHTML('afterbegin',icon('help'));
$('#help').onclick=()=>modal('How to play',`
  <ol class="rules">
    <li><b>Get everyone in.</b> Create a room. For internet games, run Host Online on the laptop and wait for “Link checked”. Use Copy invite link to share the current room. Keep the hosting window open.</li>
    <li><b>Race the clock.</b> Everyone gets the same question. Type one word, acronym or number and press Enter or Submit. Capitalization doesn’t matter. You get one try.</li>
    <li><b>Score up to 1,000.</b> A correct answer earns 500 points plus up to 500 for speed. Half the time left earns 750 total. Wrong and missed answers earn zero.</li>
    <li><b>Check your results.</b> The highest score wins. Ties share a rank. Review all answers and their sources in the UMA speaker’s guide at the end.</li>
  </ol>`);
$('#leave').insertAdjacentHTML('afterbegin',icon('exit'));
$('#leave').onclick=()=>{
  modal(me.host?'Close this room?':'Leave this room?',`
    <p>${me.host?'This will end the game for everyone and clear all scores.':'You’ll lose your place and score. You can join again when the lobby is open.'}</p>
    <div class="row confirm"><button class="quiet" id="cancel">Cancel</button>
      <button class="action" id="confirm">${me.host?'Close room':'Leave room'}</button></div>`);
  $('#cancel').onclick=()=>dialog.close();
  $('#confirm').onclick=async()=>{
    dialog.close();
    leaving=true;
    try { await post('leave'); } catch { /* Still allow leaving a disconnected game. */ }
    if(session) home();
  };
};

async function post(action,fields={},signal) {
  const controller=new AbortController();
  const abort=()=>controller.abort();
  const timeout=setTimeout(abort,action==='poll'?23000:9000);
  signal?.addEventListener('abort',abort,{once:true});
  let data,status;
  try {
    const response=await fetch('/api/'+action,{
      method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
      body:JSON.stringify({code:session?.code,token:session?.token,...fields})
    });
    status=response.status;
    data=await response.json();
  } catch {
    throw Error('Can’t reach the game server. Check your connection.');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort',abort);
  }
  if(data.error) throw Object.assign(Error(data.error),{status});
  return data;
}
function home(invite='') {
  clearTimeout(connectTimer);
  clearTimeout(linkTimer);
  if(session && savedHost()?.id===session.id) {
    try { localStorage.removeItem(hostKey); } catch { /* Private mode */ }
  }
  leaving=false;
  stream?.close();
  poll?.abort();
  stream=poll=session=game=me=phaseKey=null;
  set('session','');
  dialog.close();
  $('#offline').hidden=$('#leave').hidden=true;
  document.body.className='home';
  document.title='Byte Battle · UMA Arcade';
  const code=invite.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);
  if(!code) history.replaceState(null,'','/');
  main.innerHTML=`<div class="landing">
    <h1 class="logo"><img alt="Byte Battle" src="/title.svg"></h1>
    <p class="subtitle">Unified Memory Architecture Quiz</p>
    <form class="sheet entry" autocomplete="off">
      ${code?`<p class="invite">Joining room <b>${code}</b></p>`:''}
      <label for="name">Your name</label>
      <div class="input-wrap">${avatar(bot)}
        <input id="name" name="name" placeholder="Enter your name" required maxlength="20" value="${escapeHTML(get('name')||'')}">
        <button type="button" class="shuffle" aria-label="Change avatar" title="Change avatar">${icon('dice')}</button>
      </div>
      ${code?`<button class="action primary full" value="join">Join room ${icon('arrow')}</button>
        <button class="link back" type="button">Use a different room</button>`:`
        <button class="action primary full" value="create">${icon('plus')} Create room</button>
        <div class="or">or</div>
        <div class="join-row">
          <input name="code" id="code" aria-label="Room code" placeholder="Enter room code" spellcheck="false" maxlength="6" autocapitalize="characters">
          <button class="action" value="join">Join ${icon('arrow')}</button>
        </div>`}
    </form>
    <div class="entry-foot">
      <span>${icon('people')} Up to 50 players</span><i>·</i><span>${icon('bolt')} Speed bonus</span>
    </div></div>`;
  $('.shuffle').onclick=()=>{
    bot=(bot+1)%8;
    set('bot',bot);
    $('.input-wrap img').src=robot(bot,true);
    chime([400+bot*65],.07);
  };
  if(code) $('.back').onclick=()=>{set('name',$('#name').value);home();};
  else {
    $('#code').oninput=e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'');
    $('#code').onkeydown=e=>{
      if(e.key==='Enter') { e.preventDefault(); $('.entry').requestSubmit($('[value=join]')); }
    };
    $('#name').onkeydown=e=>{
      if(e.key==='Enter' && $('#code').value) {e.preventDefault();$('.entry').requestSubmit($('[value=join]'));}
    };
  }
  $('.entry').onsubmit=async e=>{
    e.preventDefault();
    const form=e.target, name=$('#name').value.trim(), action=e.submitter?.value||'join';
    const roomCode=code || $('#code')?.value;
    if(!name) { $('#name').focus(); return notify('Enter your name first.',true); }
    if(action==='join' && roomCode.length!==6) {
      $('#code')?.focus(); return notify('Enter a six-character room code.',true);
    }
    chime();
    const buttons=form.querySelectorAll('button');
    buttons.forEach(btn=>btn.disabled=true);
    try {
      const credentials=await post(action,{name,avatar:bot,code:roomCode,
        history:action==='create'?readRotation():undefined});
      set('name',name);
      connect(credentials);
    } catch(error) {
      notify(error.message,true);
      buttons.forEach(btn=>btn.disabled=false);
    }
  };
}

function disconnect(reason) {
  const intentional=leaving;
  home();
  if(!intentional && reason!=='You left the room.') notify(reason,true);
}

async function longPoll(signal) {
  let since;
  while(!signal.aborted) {
    try {
      const {version,state}=await post('poll',{since},signal);
      if(signal.aborted) break;
      $('#offline').hidden=true;
      since=version;
      if(state) receive(state);
    } catch(error) {
      if(signal.aborted) break;
      if([401,404].includes(error.status)) return disconnect(error.message);
      $('#offline').hidden=false;
      await new Promise(resolve=>setTimeout(resolve,1500));
    }
  }
}
function connect(credentials) {
  session=credentials;
  history.replaceState(null,'','/?room='+session.code);
  set('session',JSON.stringify(session));
  main.innerHTML='<div class="center"><p class="pixel">Connecting…</p><button class="link back">Back to home</button></div>';
  $('.back').onclick=()=>home();
  $('#notice').hidden=true;
  function fallback() {
    clearTimeout(connectTimer);
    stream?.close();
    poll=new AbortController();
    longPoll(poll.signal);
  }
  if(location.hostname.endsWith('.trycloudflare.com') || !window.EventSource) {
    fallback();
  } else {
    connectTimer=setTimeout(fallback,5000);
    stream=new EventSource('/api/events?'+new URLSearchParams({code:session.code,token:session.token}));
    stream.onmessage=evt=>{
      clearTimeout(connectTimer);
      $('#offline').hidden=true;
      const state=JSON.parse(evt.data);
      if(state.error) disconnect(state.error);
      else receive(state);
    };
    stream.onerror=()=>{
      $('#offline').hidden=false;
      if(stream.readyState===EventSource.CLOSED) fallback();
    };
  }
}

const roomParam=new URLSearchParams(location.search).get('room') || '';
const saved=get('session');
async function startPage() {
  const host=savedHost();
  if(host && (!roomParam || roomParam===host.code)) {
    try {
      const status=await hostingStatus();
      if(status.instance===host.instance) return connect(host);
      localStorage.removeItem(hostKey);
    } catch { /* Show the normal entry screen if the previous game is gone. */ }
  }
  if(saved && JSON.parse(saved).code===roomParam) connect(JSON.parse(saved));
  else home(roomParam);
}
startPage();

// Update presence and scores in place. Never replace another player's active input.
function receive(state) {
  const previous=game;
  game=state;
  me=state.players.find(p=>p.id===state.me);
  const key=state.phase+(state.question?.id || '');
  const changed=key!==phaseKey;
  if(changed && state.history) {
    try { localStorage.setItem(rotationKey,JSON.stringify(state.history)); }
    catch { /* The server still retains the rotation for this room. */ }
  }
  serverOffset=state.now-performance.now();
  if(changed) {
    clearTimeout(linkTimer);
    if(localHost && me.host && session.online) {
      try { localStorage.setItem(hostKey, JSON.stringify(session)); } catch { /* Private mode */ }
    }
    phaseKey=key;
    lastTick=null;
    document.body.className=state.phase;
    $('#leave').hidden=false;
    $('#leave span').textContent=me.host?'End room':'Leave';
    document.title='Byte Battle · '+game.code;
    if(game.phase==='countdown') dialog.close();
    if(game.phase==='lobby') lobby();
    if(game.phase==='countdown') countdown();
    if(game.phase==='question' || game.phase==='reveal') question();
    if(game.phase==='results') results();
    window.scrollTo(0,0);
  }
  if(game.phase==='lobby') updateLobby();
  if(game.question) {
    if(game.phase==='question' && game.submitted && (changed || !previous?.submitted)) locked();
    $('#score-list').innerHTML=scoreRows();
    $('#answered').textContent=players().filter(p=>p.answered).length+' of '+players().length+' answered';
  }
  tick();
}

function tick() {
  if(!game?.endsAt) return;
  const ms=Math.max(0,game.endsAt-(performance.now()+serverOffset));
  const secs=Math.ceil(ms/1000);
  const duration=game.phase==='question'?game.settings.seconds:4;
  const bar=$('#bar');
  if(bar) bar.style.transform='scaleX('+Math.min(1,ms/(duration*1000))+')';
  if(secs===lastTick) return;
  lastTick=secs;
  $('#time').textContent=secs+(game.phase==='countdown'?'':'s');
  if(game.phase==='question') $('.question-card').classList.toggle('urgent',secs<=5);
  if((game.phase==='countdown' || (game.phase==='question' && me.playing && !game.submitted)) && secs>0 && secs<=3) chime([440],.075);
}
setInterval(tick,60);

function players() { return game.players.filter(p=>p.playing); }
function playerName(p) {
  return `${avatar(p.avatar)}<bdi class="ellipsis">${escapeHTML(p.name)}</bdi>${p.id===me.id?'<small class="you">You</small>':''}`;
}

function qrImage() {
  const qr=qrcode(0,'M');
  qr.addData(session.joinUrl);
  qr.make();
  return `<img src="${qr.createDataURL(8,32)}" alt="Scan this QR code to join room ${game.code}">`;
}
async function copyLink() {
  const text=session.joinUrl;
  try {
    if(!navigator.clipboard) throw Error();
    await navigator.clipboard.writeText(text);
  } catch {
    const input=$('#url');
    input.select();
    if(!document.execCommand('copy')) return notify('Select and copy the highlighted link.');
  }
  notify('Room link copied!');
  chime([659,880]);
}

async function hostingStatus() {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),5000);
  try {
    const response=await fetch('/api/hosting',{cache:'no-store',signal:controller.signal});
    if(!response.ok) throw Error('Hosting unavailable');
    return await response.json();
  } finally { clearTimeout(timer); }
}

function showInvite(url, message, pending=false) {
  const input=$('#url');
  const available=Boolean(url);
  $('#copy').disabled=$('#qr').disabled=!available;
  if(input.value!==(url || '') || !$('#qr').hasChildNodes()) {
    if($('.big-qr')) dialog.close();
    input.value=url || '';
    $('#qr').innerHTML=available?qrImage():'<span>QR code<br>pending</span>';
  }
  input.placeholder=pending?'Checking internet access…':'Invite unavailable';
  $('#share-note').textContent=message;
  $('#share-note').classList.toggle('good',available && session.online);
  $('#share-note').classList.toggle('bad',!available && !pending);
}

async function monitorInvite(current) {
  const status=await hostingStatus().catch(()=>null);
  if(session!==current || game?.phase!=='lobby') return;
  if(!status || status.instance!==session.instance) {
    showInvite(null,'Game server disconnected. Reopen Host Online on the laptop.');
  } else if(!status.ready) {
    showInvite(null,'Waiting for internet access. This can take a minute. We’ll retry automatically.',true);
  } else {
    const url=status.publicUrl+'/?room='+game.code;
    if(session.joinUrl && url!==session.joinUrl) {
      notify('Your invite changed. Send the new link to your players.',true);
    }
    session.joinUrl=url;
    set('session',JSON.stringify(session));
    showInvite(url,me.host?'Online · Link checked. Keep the hosting Terminal open.':'Online · Link checked. Share this invite to join the room.');
  }
  linkTimer=setTimeout(()=>monitorInvite(current),status?.ready?7000:2200);
}

function lobby() {
  busy=false;
  const options=items=>items.map(i=>`<option>${i}</option>`).join('');
  const lan=!session.online && /^(localhost$|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(new URL(session.joinUrl).hostname);
  main.innerHTML=`<section class="arena">
    <h1 class="page-title">Game lobby</h1>
    <div class="split">
      <div class="sheet lobby-card">
        <div class="room-info">
          <div>
            <h2 class="pixel">Room code</h2>
            <div class="room-code">${game.code}</div>
            <button id="copy" class="quiet" disabled>${icon('copy')} Copy invite link</button>
          </div>
          <button id="qr" aria-label="Enlarge QR code" disabled></button>
        </div>
        <textarea id="url" readonly rows="2" aria-label="Invite link" spellcheck="false"></textarea>
        <p class="dim small" id="share-note" role="status"></p>
        <div class="options">
          <div><label for="count">Questions</label><select id="count" ${me.host?'':'disabled'}>${options(game.counts || [5,10,15,20,40])}</select></div>
          <div><label for="seconds">Seconds per question</label><select id="seconds" ${me.host?'':'disabled'}>${options([10,20,30,45])}</select></div>
        </div>
        ${game.bankSize?`<p class="dim small rotation">${game.remaining} of ${game.bankSize} questions left before the next shuffle.</p>`:''}
        ${me.host?`
          <label class="switch"><input type="checkbox" id="hostPlays" role="switch"><span>Play as host</span></label>
          <p class="dim small" id="host-info"></p>
          <button class="action primary full" id="start">${icon('start')} Start game</button>`:
          '<div class="waiting">Waiting for the host to start<span>…</span></div>'}
      </div>
      <aside class="sheet roster-card">
        <h2>${icon('people')} Players <span id="total"></span></h2>
        <ul id="roster"></ul>
        <p class="dim small" id="empty"></p>
      </aside>
    </div>
  </section>`;
  $('#copy').onclick=copyLink;
  $('#url').onclick=e=>e.target.select();
  $('#qr').onclick=()=>modal('Join '+game.code,`<div class="big-qr">${qrImage()}<p>${escapeHTML(session.joinUrl)}</p></div>`);
  if(session.online) {
    showInvite(null,'Checking the public link…',true);
    monitorInvite(session);
  } else {
    showInvite(session.joinUrl,lan?'Local network only. Use Host Online for friends on other Wi-Fi networks.':'Share this link or QR code with your players.');
  }
  if(me.host) {
    for(const key of ['count','seconds','hostPlays']) {
      $('#'+key).onchange=async e=>{
        const value=key==='hostPlays'?e.target.checked:Number(e.target.value);
        busy=true;
        lobbyControls();
        try { await post('settings',{[key]:value}); }
        catch(error) { notify(error.message,true); if(game?.phase==='lobby') updateLobby(); }
        busy=false;
        if(game?.phase==='lobby') lobbyControls();
      };
    }
    $('#start').onclick=async ()=>{
      busy=true;
      lobbyControls();
      try { await post('start'); }
      catch(error) {
        busy=false;
        if(game?.phase==='lobby') lobbyControls();
        notify(error.message,true);
      }
    };
  }
}
function lobbyControls() {
  for(const el of main.querySelectorAll('select,#hostPlays')) el.disabled=busy;
  $('#start').disabled=busy || !players().some(p=>p.online);
}
function updateLobby() {
  const {count,seconds,hostPlays}=game.settings;
  $('#count').value=count;
  $('#seconds').value=seconds;
  if(me.host) {
    $('#hostPlays').checked=hostPlays;
    $('#host-info').textContent=hostPlays?'You’ll compete alongside the other players.':'You’ll present the questions without competing.';
    lobbyControls();
  }
  $('#total').textContent=players().length;
  $('#roster').innerHTML=game.players.map(p=>`<li>
    ${playerName(p)}
    <span class="spacer"></span>
    ${p.host?`<span class="role">${icon('crown')}${p.playing?'Host':'Presenter'}</span>`:''}
    <span class="dot ${p.online?'online':''}" title="${p.online?'Online':'Disconnected'}" aria-label="${p.online?'Online':'Disconnected'}"></span>
  </li>`).join('');
  $('#empty').textContent=game.players.length===1 ?
    (hostPlays?'Invite friends to compete or start solo to practice.':'Invite at least one player to start.'):'';
}
function countdown() {
  main.innerHTML=`<div class="counting center"><div class="pixel">Get ready!</div>
    <div id="time" aria-live="polite"></div>
    <p>${game.settings.count} questions &nbsp; · &nbsp; ${game.settings.seconds}s each</p></div>`;
}
function scoreRows(final=false) {
  return players().map(p=>`<li class="${p.id===me.id?'current':''}">
    <span class="rank ${p.rank===1?'gold':''}">${p.rank}</span>
    ${playerName(p)}
    <span class="spacer"></span>
    ${final?`<span class="small dim">${p.correct}/${game.settings.count} correct</span>`:p.answered && game.phase==='question'?`<span class="checked" title="Answered">${icon('check')}</span>`:''}
    <b class="score">${points(p.score)}</b>
  </li>`).join('');
}
function question() {
  const {number,prompt,topic}=game.question;
  const reveal=game.phase==='reveal';
  const result=game.review[0];
  main.innerHTML=`<div class="arena">
    <div class="split game-grid">
      <section class="sheet question-card">
        <div class="row">
          <span class="pixel">Question ${number} <span class="dim">/ ${game.settings.count}</span></span>
          <div class="timer">${icon('timer')} <span id="time"></span></div>
        </div>
        <div class="track"><div id="bar"></div></div>
        <div class="topic">${escapeHTML(topic)}</div>
        <h1 aria-live="polite">${escapeHTML(prompt)}</h1>
        <div id="response">
        ${reveal?`
          <p class="verdict ${me.playing?(result.correct?'good':'bad'):'dim'}">
            ${me.playing?(result.correct?`Correct! &nbsp; +${points(result.points)} points`:result.submitted?'Incorrect · 0 points':'Time’s up · 0 points'):'Correct answer'}
          </p>
          <strong class="answer">${escapeHTML(result.answer)}</strong>
          <p class="reason">${escapeHTML(result.explanation)}</p>`:
          me.playing?`<form id="answer-form" autocomplete="off">
            <label for="answer">One word, acronym or number</label>
            <input id="answer" placeholder="Type your answer" maxlength="80" required autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send">
            <button class="action primary full">Submit ${icon('arrow')}</button>
          </form>`:'<p class="waiting">Waiting for answers<span>…</span></p>'}
        </div>
        <div class="row summary">
          <span id="answered"></span>
          ${reveal?`<span>${number===game.settings.count?'Results':'Next question'} ${icon('arrow')}</span>`:me.playing?`<span>${points(me.score)} pts</span>`:'<span>Presenter</span>'}
        </div>
      </section>
      <aside class="sheet leaderboard">
        <h2>${icon('trophy')} Leaderboard</h2>
        <ol id="score-list"></ol>
      </aside>
    </div>
  </div>`;
  if(reveal) {
    chime(!me.playing?[523,659]:result.correct?[523,659,784,1046]:[330,247],.11);
  } else {
    chime([880,1046],.08);
    if($('#answer-form')) {
      $('#answer-form').onsubmit=submitAnswer;
      if(!game.submitted && matchMedia('(pointer:fine)').matches) $('#answer').focus({preventScroll:true});
    }
  }
}
async function submitAnswer(e) {
  e.preventDefault();
  const field=$('#answer'), button=$('#answer-form button');
  const answer=field.value.trim();
  if(!answer || button.disabled) return;
  field.readOnly=button.disabled=true;
  try {
    await post('answer',{questionId:game.question.id,answer});
  } catch(error) {
    if(field.isConnected) {
      notify(error.message,true);
      field.readOnly=button.disabled=false;
    }
  }
}
function locked() {
  $('#response').innerHTML=`<p class="locked">${icon('lock')} Answer locked</p>
    <p class="your-answer">${escapeHTML(game.submitted)}</p>
    <p class="dim">Waiting for the other players…</p>`;
}
function results() {
  chime([523,659,784,1046,784,1046],.14);
  const leaders=players().filter(p=>p.rank===1);
  const title=leaders.length>1?'Shared first place':players().length===1?'Game complete':me.id===leaders[0].id?'You win!':escapeHTML(leaders[0].name)+' wins!';
  main.innerHTML=`<div class="arena results-area">
    <div class="center results-header">
      <span class="pixel gold">Final results</span>
      <h1>${title}</h1>
      ${me.playing?`<p>Rank #${me.rank} &nbsp; · &nbsp; ${me.correct}/${game.settings.count} correct &nbsp; · &nbsp; ${points(me.score)} points</p>`:''}
      ${players().length>5?'<button class="quiet" id="review-jump">View all answers ↓</button>':''}
    </div>
    <section class="sheet">
      <div class="row">
        <h2>${icon('trophy')} Leaderboard</h2>
        ${me.host?`<button class="action" id="replay">${icon('again')} Play again</button>`:''}
      </div>
      <ol id="score-list">${scoreRows(true)}</ol>
    </section>
    <section class="sheet answers" tabindex="-1">
      <div class="row">
        <h2>All answers</h2>
        <button class="quiet" id="download">${icon('save')} Save review</button>
      </div>
      <ol>${game.review.map(q=>`<li>
        <span class="number">${q.number}</span>
        <div>
          <h3>${escapeHTML(q.prompt)}</h3>
          <div class="answer-detail">
            <b class="good">${icon('check')}${escapeHTML(q.answer)}</b>
            ${me.playing?`<span class="${q.correct?'dim':'bad'}">${q.submitted?'You answered “'+escapeHTML(q.submitted)+'” · '+(q.timeMs/1000).toFixed(2)+'s':'No answer'} &nbsp; · &nbsp; +${q.points}</span>`:''}
          </div>
          <p class="dim">${escapeHTML(q.explanation)} <span class="source">${escapeHTML(q.source)}</span></p>
        </div>
      </li>`).join('')}</ol>
    </section></div>`;
  if(leaders[0].score) celebrate();
  if($('#review-jump')) $('#review-jump').onclick=()=>{
    $('.answers').focus({preventScroll:true});
    $('.answers').scrollIntoView({block:'start'});
  };
  if(me.host) $('#replay').onclick=()=>{
    modal('Return to the lobby?',`<p>Everyone will go back to the lobby and scores will reset. Save your review first if you want a copy.</p>
      <div class="row confirm"><button class="quiet" id="cancel">Cancel</button><button class="action" id="confirm">Play again</button></div>`);
    $('#cancel').onclick=()=>dialog.close();
    $('#confirm').onclick=async()=>{
      dialog.close();
      try { await post('replay'); } catch(error) { notify(error.message,true); }
    };
  };
  $('#download').onclick=saveReview;
}
function celebrate() {
  if(matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) return;
  const colors=['#ffce45','#67ebc5','#ae83ff','#57caff','#ff78b8'];
  for(let i=0;i<80;i++) {
    const bit=document.createElement('i');
    bit.className='confetti';
    bit.style.backgroundColor=colors[i%colors.length];
    const direction=i%2 ? 1 : -1;
    bit.style.left=direction===1 ? '0' : '100%';
    $('.results-header').append(bit);
    const vx=direction*(.08+Math.random()*.33)*innerWidth;
    const vy=260+Math.random()*320;
    const frames=Array.from({length:41},(_,step)=>{
      const t=step/20;
      return {transform:`translate(${vx*t}px,${350*t*t-vy*t}px) rotate(${t*460}deg)`,opacity:Math.min(1,2-t)};
    });
    const burst=bit.animate(frames,{duration:1800+Math.random()*450,delay:Math.random()*320,fill:'backwards'});
    burst.onfinish=()=>bit.remove();
  }
}
function saveReview() {
  const text=['Byte Battle • Unified Memory Architecture Quiz','',
    ...players().map(p=>`#${p.rank}  ${p.name}   ${p.score} points   ${p.correct}/${game.settings.count} correct`),'',
    ...game.review.map(q=>[
      `${q.number}. ${q.prompt}`,`Correct answer — ${q.answer}`,
      ...(me.playing?[`Your answer — ${q.submitted??'No answer'}  ${q.timeMs===null?'':(q.timeMs/1000).toFixed(2)+'s'}  (+${q.points})`]:[]),
      q.explanation,`Source — ${q.source}`,''
    ].join('\n'))
  ].join('\n');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=UTF-8'}));
  link.download='Byte-Battle-'+game.code+'.txt';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),9000);
}
