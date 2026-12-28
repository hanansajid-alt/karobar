/* Desi Adda game shell shared by Ludo and Saanp Seedhi:
   sign-in gate, lobby (online rooms or play on this device), players strip, turn bar, chat and log,
   voice chat, leave / 2-minute rejoin, admin tools. Each game brings its own rules engine and 3D scene. */
const K = window.K, A = K.Adda, Snd = K.Sound, V = K.Voice;
const $ = id => document.getElementById(id);
const esc = A.esc;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ICON = {
  mic: '<svg class="ic on" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg><svg class="ic off" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/><path class="x" d="M4 4l16 16"/></svg>',
  spk: '<svg class="ic on" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg><svg class="ic off" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="x" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>'
};
const miniMic = on => '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/>' + (on ? '' : '<path class="x" d="M4 4l16 16"/>') + '</svg>';
const miniSpk = on => '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/>' + (on ? '<path d="M15.5 9a4 4 0 0 1 0 6"/>' : '<path class="x" d="M16 9.5l5 5M21 9.5l-5 5"/>') + '</svg>';

export function startParty(game) {
  const E = game.engine;
  const P = { user: null, sock: null, mode: null, room: null, roomCode: null, st: null, gid: 0, lastEv: 0, queue: [], busy: false, away: [], awayDl: [], pics: [], voice: [], deadlineAt: 0, waiting: false, talking: {}, localSeats: null, localSet: E.settings(game.defaults || {}), watch: null };
  window.DA = P; // handy for testing
  window.DA_GAME = game.id;
  A.keepUpright();
  const PARTY_GAMES = [['ludo', 'Ludo'], ['carrom', 'Carrom'], ['onu', 'ONU'], ['snakes', 'Saanp Seedhi'], ['tycoon', 'Desi Tycoon']];
  P._ingest = st => ingest(st);

  // ---------------- page ----------------
  document.body.insertAdjacentHTML('beforeend', `
<div id="stage"></div>
<div id="lobby"><div class="lwrap">
  <a class="hub" href="/">All games</a>
  <h1 class="ltitle">${esc(game.title)}</h1>
  <p class="lsub">${esc(game.tagline)}</p>
  <div class="card">
    <div class="acct" id="acct"></div>
    <div id="pre">
      <div class="tabs" role="tablist"><button class="on" data-tab="online">Play online</button><button data-tab="local">Play on this device</button></div>
      <div id="tab-online">
        <button class="big" id="createBtn" style="width:100%">Create a room</button>
        <button class="ghost" id="partyBtn" style="width:100%;margin-top:8px">Create a party room</button>
        <p class="hint" style="margin:6px 0 0;color:var(--soft);font-size:13px">A party room keeps your group together: one code, and the host can switch between all the games.</p>
        <div class="lbl">Join a friend's room</div>
        <form class="row" id="joinForm"><input id="codeIn" maxlength="5" placeholder="Room code" autocomplete="off" aria-label="Room code" style="flex:1;text-transform:uppercase;letter-spacing:3px;font-weight:800"><button class="big">Join</button></form>
        <div id="rejoinBox" class="hide" style="margin-top:14px;background:rgba(243,204,47,.14);border:1px solid rgba(243,204,47,.5);border-radius:12px;padding:10px 12px">
          <b>You were in a game (room <span id="rejoinCode"></span>).</b>
          <div class="row" style="margin-top:8px"><button id="rejoinBtn">Rejoin game</button><button class="ghost" id="rejoinForget">Dismiss</button></div>
        </div>
      </div>
      <div id="tab-local" class="hide">
        <p style="margin:0 0 8px;color:var(--soft)">Play against the computer, or pass the device around.</p>
        <div class="seats" id="localSeats"></div>
        <div class="row" style="margin-top:8px"><button class="ghost" id="addLocal">Add player</button></div>
        <div id="localSettings"></div>
        <button class="big" id="localStart" style="width:100%;margin-top:16px">Start game</button>
      </div>
    </div>
    <div id="inroom" class="hide">
      <div class="row" style="justify-content:space-between;align-items:flex-end">
        <div><div class="lbl" style="margin-top:0">Room code</div><span class="code" id="roomCode"></span></div>
        <div class="row"><button class="ghost" id="copyLink">Copy invite link</button><button class="ghost hide" id="shareLink">Share</button></div>
      </div>
      <div class="row" style="margin-top:12px">
        <button class="tb ib" id="oMic" aria-pressed="false">${ICON.mic}<span>Mic</span></button>
        <button class="tb ib" id="oSpk" aria-pressed="false">${ICON.spk}<span>Speaker</span></button>
        <span style="color:var(--soft);font-size:14px">Talk while you play.</span>
      </div>
      <div id="partyBox" class="hide"></div>
      <div class="lbl">Players</div><div class="seats" id="roomSeats"></div>
      <div class="row" style="margin-top:8px"><button class="ghost" id="addBot">Add computer player</button></div>
      <div id="roomSettings"></div>
      <div class="row" style="margin-top:16px"><button class="big" id="startBtn" style="flex:1">Start game</button><button class="ghost" id="backToGame" style="flex:1">Back to the game</button><button class="ghost" id="leaveRoom">Leave room</button></div>
      <p style="color:var(--soft);margin:10px 0 0" id="waitHost"></p>
    </div>
    <p class="err" id="lobErr"></p>
  </div>
</div></div>
<div id="hud" class="hide">
  <div id="top">
    <span class="ttl">${esc(game.title)}</span><span class="pill" id="roundPill"></span><span class="pill" id="codePill"></span>
    <button class="tb ib hide" id="micBtn" aria-pressed="false" title="Microphone">${ICON.mic}<span class="lbtxt">Mic</span></button>
    <button class="tb ib hide" id="spkBtn" aria-pressed="false" title="Speaker">${ICON.spk}<span class="lbtxt">Speaker</span></button>
    <button class="tb" id="chatBtn">Chat<i id="chatDot" class="hide"></i></button>
    <button class="tb" id="menuBtn" aria-expanded="false">Menu</button>
  </div>
  <div id="menu" class="hide">
    <button id="sndBtn"></button>
    <button id="viewBtn">Reset view</button>
    <button id="followBtn"></button>
    <button id="optBtn" class="hide"></button>
    <button id="rulesBtn">Rules</button>
    <button id="adminBtn" class="hide">Admin tools</button>
    <button id="roomBtn" class="hide">Room and players</button>
    <button id="hubBtn">All games</button>
    <button id="quitBtn">Leave game</button>
  </div>
  <div id="players"></div>
  <div id="side" class="hide"><h3>Game log and chat <button class="ghost" id="sideX">Close</button></h3><div id="logList"></div><form id="chatForm"><input id="chatIn" placeholder="Say something" maxlength="160" autocomplete="off" aria-label="Chat message"><button>Send</button></form></div>
  <div id="toasts"></div>
  <div id="banner"></div>
  <div id="bar"><div id="msg"></div><div id="acts"></div></div>
</div>
<div id="modals" class="hide"></div>`);

  // ---------------- small helpers ----------------
  function toast(t, adm) { const d = document.createElement('div'); d.className = 'toast' + (adm ? ' adm' : ''); d.textContent = t; $('toasts').appendChild(d); setTimeout(() => d.remove(), adm ? 6000 : 3200); }
  function lobErr(t) { $('lobErr').textContent = t || ''; $('lobErr').style.color = ''; }
  let bannerT = 0;
  function banner(t, ms) { const b = $('banner'); b.textContent = t; b.classList.add('on'); clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.remove('on'), ms || 1100); }
  function modal(title, body, buttons, opts) {
    const m = $('modals');
    m.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}${opts && opts.noX ? '' : '<button class="x" id="mx" aria-label="Close">\u2715</button>'}</h2><div class="mbody">${body}</div><div class="mbtns"></div></div>`;
    const bb = m.querySelector('.mbtns');
    (buttons || []).forEach(b => { const x = document.createElement('button'); x.textContent = b.label; if (b.cls) x.className = b.cls; x.onclick = b.fn; bb.appendChild(x); });
    m.classList.remove('hide');
    const x = $('mx'); if (x) x.onclick = closeModal;
    return m.querySelector('.modal');
  }
  function closeModal() { $('modals').classList.add('hide'); $('modals').innerHTML = ''; }
  function confirmBox(title, text, yes, label) { modal(title, '<p>' + esc(text) + '</p>', [{ label: 'Cancel', cls: 'ghost', fn: closeModal }, { label: label || 'Yes', cls: 'danger', fn: () => { closeModal(); yes(); } }]); }
  const colorOf = i => { const st = P.st; const c = st && st.pl[i] ? st.pl[i].color : i; return game.colors[c] ? game.colors[c].hex : '#888'; };
  function activeGame() {
    try { const a = JSON.parse(localStorage.getItem('da-active') || 'null'); if (a && a.game === game.id && Date.now() - a.at < 6 * 3600e3) return a; } catch (e) { }
    // the server remembers your game too, so a new phone can rejoin it
    const sa = P.user && P.user.active;
    return sa && sa.game === game.id && !P.skipServerActive ? { code: sa.code, game: sa.game, at: sa.at } : null;
  }
  function setActive(code) {
    if (!code) P.skipServerActive = true; try { if (code) localStorage.setItem('da-active', JSON.stringify({ code, game: game.id, at: Date.now() })); else { const a = activeGame(); if (a) localStorage.removeItem('da-active'); } } catch (e) { } }
  function clock(dl) { const t = Math.max(0, Math.ceil((dl - Date.now()) / 1000)); return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); }
  setInterval(() => {
    document.querySelectorAll('.cd[data-dl]').forEach(el => { el.textContent = clock(+el.dataset.dl); });
    document.querySelectorAll('.timer[data-dl]').forEach(el => { el.textContent = Math.max(0, Math.ceil((+el.dataset.dl - Date.now()) / 1000)) + 's'; });
  }, 500);

  // ---------------- settings form (from the game's list) ----------------
  function renderSettings(box, set, editable, onChange) {
    let h = '';
    if (game.presets) h += '<div class="lbl">Game style</div><div class="presets">' + Object.keys(game.presets).map(k => `<button type="button" class="ghost${presetOn(k, set) ? ' on' : ''}" data-preset="${k}">${esc(game.presets[k].label)}</button>`).join('') + '</div>';
    h += '<div class="lbl">Rules</div><div class="opts' + (editable ? '' : ' ro') + '">';
    game.fields.forEach(f => {
      if (f.type === 'sel') h += `<label class="sel">${esc(f.label)}<select data-k="${f.k}"${editable ? '' : ' disabled'}>` + f.opts.map(o => `<option value="${o[0]}"${String(set[f.k]) === String(o[0]) ? ' selected' : ''}>${esc(o[1])}</option>`).join('') + '</select></label>';
      else h += `<label class="chk"><input type="checkbox" data-k="${f.k}"${set[f.k] ? ' checked' : ''}${editable ? '' : ' disabled'}><span>${esc(f.label)}<small>${esc(f.hint || '')}</small></span></label>`;
    });
    h += '</div>';
    if (editable && P.user && P.user.admin) h += '<div class="row" style="margin-top:10px"><button type="button" class="ghost" data-savedef>Save as default for everyone</button><span style="color:var(--soft);font-size:13px">Admin: new rooms start with these rules.</span></div>';
    box.innerHTML = h;
    if (!editable) { box.querySelectorAll('[data-preset]').forEach(b => { b.disabled = true; }); return; }
    const read = () => {
      const s = Object.assign({}, set);
      box.querySelectorAll('[data-k]').forEach(el => { s[el.dataset.k] = el.type === 'checkbox' ? el.checked : (isNaN(+el.value) ? el.value : +el.value); });
      return E.settings(s);
    };
    box.onchange = () => onChange(read());
    box.onclick = e => {
      if (e.target.closest('[data-savedef]')) { saveDefault(read()); return; }
      const b = e.target.closest('[data-preset]'); if (!b) return; onChange(E.settings(Object.assign({}, E.settings({}), game.presets[b.dataset.preset].s, { timer: set.timer }))); };
  }
  function saveDefault(set) {
    const d = {}; d[game.id] = set;
    fetch('/api/admin/site', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ defaults: d }) })
      .then(r => r.json()).then(r => { if (r.ok) { P.site = r.site; toastAny('Saved. New ' + game.title + ' rooms start with these rules.'); } else toastAny(r.err || 'Could not save.'); })
      .catch(() => toastAny('Could not save. Check your internet.'));
  }
  function toastAny(t) { if (!$('hud').classList.contains('hide')) toast(t); else { const el = $('lobErr'); el.textContent = t; el.style.color = 'var(--gold)'; } }
  function presetOn(k, set) { const s = E.settings(Object.assign({}, game.presets[k].s, { timer: set.timer })); return JSON.stringify(s) === JSON.stringify(E.settings(set)); }

  // ---------------- lobby: tabs ----------------
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    $('tab-online').classList.toggle('hide', b.dataset.tab !== 'online');
    $('tab-local').classList.toggle('hide', b.dataset.tab !== 'local');
    lobErr('');
  });

  // ---------------- local game setup ----------------
  function renderLocal() {
    const seats = P.localSeats;
    $('localSeats').innerHTML = seats.map((s, i) => `<div class="seat"><span class="sw" style="background:${game.colors[s.color].hex}"></span>
      <input data-i="${i}" data-f="name" value="${esc(s.name)}" maxlength="14" aria-label="Name">
      <select data-i="${i}" data-f="bot" aria-label="Player type"><option value="0"${s.bot ? '' : ' selected'}>Person</option><option value="1"${s.bot ? ' selected' : ''}>Computer</option></select>
      <select data-i="${i}" data-f="color" aria-label="Colour">${game.colors.map((c, k) => `<option value="${k}"${k === s.color ? ' selected' : ''}${seats.some((o, j) => j !== i && o.color === k) ? ' disabled' : ''}>${esc(c.name)}</option>`).join('')}</select>
      ${seats.length > 2 ? `<button class="x" data-rm="${i}" aria-label="Remove">\u2715</button>` : ''}</div>`).join('');
    $('addLocal').disabled = seats.length >= game.max;
    renderSettings($('localSettings'), P.localSet, true, s => { P.localSet = s; renderLocal(); });
  }
  $('localSeats').addEventListener('change', e => {
    const el = e.target, i = +el.dataset.i, s = P.localSeats[i]; if (!s) return;
    if (el.dataset.f === 'name') s.name = el.value.trim() || s.name;
    if (el.dataset.f === 'bot') { s.bot = el.value === '1'; if (s.bot && /^Player/.test(s.name)) s.name = game.botNames[i % game.botNames.length]; }
    if (el.dataset.f === 'color') s.color = +el.value;
    renderLocal();
  });
  $('localSeats').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { P.localSeats.splice(+b.dataset.rm, 1); renderLocal(); } });
  $('addLocal').onclick = () => {
    const used = P.localSeats.map(s => s.color), c = game.order.find(k => !used.includes(k));
    P.localSeats.push({ name: game.botNames[P.localSeats.length % game.botNames.length], bot: true, color: c === undefined ? 0 : c });
    renderLocal();
  };
  $('localStart').onclick = () => {
    Snd.unlock();
    P.mode = 'local';
    const players = P.localSeats.map((s, i) => ({ name: s.name, bot: s.bot, cid: s.bot ? 'bot' + i : 'local' + i, token: s.color }));
    const set = game.prepare ? game.prepare(P.localSet, P.site || {}) : P.localSet;
    beginGame(E.newGame(set, players, (Math.random() * 1e9) | 0), true);
  };

  // ---------------- online ----------------
  function connect() {
    const sock = new window.KarobarSocket(); P.sock = sock;
    sock.on('connect', () => sock.emit('hello', { pid: P.user.id }, () => {
      const act = activeGame();
      const back = P.roomCode || P.watch || hashCode() || (act && act.code);
      if (back) join(back, true);
    }));
    sock.on('disconnect', () => { clearTimeout(P.dropT); P.dropT = setTimeout(() => { P.dropShown = true; if (P.mode === 'online' && P.st) toast('Connection lost. Reconnecting\u2026'); }, 4000); });
    sock.on('reconnect', () => { clearTimeout(P.dropT); if (P.dropShown && P.st) toast('Reconnected'); P.dropShown = false; });
    sock.on('lobby', room => { P.room = room; P.roomCode = room.code; renderRoom(); if (P.st) renderHud(); });
    sock.on('state', handleState);
    sock.on('chat', chatLine);
    sock.on('chatlog', list => (list || []).forEach(chatLine));
    sock.on('notice', n => { if (n && n.text) { toast(String(n.text), n.admin); if (n.admin) logLine(n.text, 'chat'); } });
    sock.on('live', d => { if (game.scene.live && P.st && d && !mySeats().includes(d.seat)) game.scene.live(d); });
    sock.on('voice', list => { P.voice = Array.isArray(list) ? list : []; renderVoice(); if (P.st) renderPlayers(); if (P.room) renderRoom(); });
    sock.on('kicked', () => { setActive(null); goLobby(); P.room = null; P.roomCode = null; renderRoom(); lobErr('You were removed from the room.'); });
    sock.on('closed', d => { setActive(null); goLobby(); P.room = null; P.roomCode = null; renderRoom(); lobErr((d && d.text) || 'This room was closed.'); });
    V.attach(sock, P.user.id);
  }
  function hashCode() { const c = (location.hash || '').replace('#', '').toUpperCase(); return /^[A-Z0-9]{5}$/.test(c) ? c : null; }
  function join(code, quiet) {
    const msg = { game: game.id, code, token: -1 };
    if (P.watch === code) msg.spectate = true;
    P.sock.emit('join', msg, r => {
      if (!r.ok) {
        if (r.wrongGame && r.page) { location.href = r.page + '#' + code; return; }
        const act = activeGame();
        if (act && act.code === code) { setActive(null); if (quiet) lobErr('Your last game (room ' + code + ') has ended.'); }
        if (!quiet || hashCode() === code) lobErr(r.err);
        P.roomCode = null; renderRejoin(); return;
      }
      P.roomCode = code; P.spectating = !!r.spectate;
      try { history.replaceState(history.state, '', location.pathname + location.search + '#' + code); } catch (e) { }
      lobErr(''); renderRejoin();
    });
  }
  $('createBtn').onclick = () => {
    Snd.unlock(); lobErr('');
    if (!P.sock) return lobErr('Not connected yet. Try again in a moment.');
    P.sock.emit('create', { game: game.id, token: -1, settings: P.localSet }, r => {
      if (!r.ok) return lobErr(r.err);
      P.roomCode = r.code;
      try { history.replaceState(history.state, '', location.pathname + '#' + r.code); } catch (e) { }
    });
  };
  function createParty() {
    Snd.unlock(); lobErr('');
    if (!P.sock) return lobErr('Not connected yet. Try again in a moment.');
    P.sock.emit('create', { game: game.id, token: -1, settings: P.localSet, party: true }, r => {
      if (!r.ok) return lobErr(r.err);
      P.roomCode = r.code;
      try { history.replaceState(history.state, '', location.pathname + '#' + r.code); } catch (e) { }
    });
  }
  $('partyBtn').onclick = createParty;
  $('joinForm').onsubmit = e => { e.preventDefault(); Snd.unlock(); const c = $('codeIn').value.trim().toUpperCase(); if (!/^[A-Z0-9]{5}$/.test(c)) return lobErr('A room code has 5 letters or numbers.'); join(c, false); };
  $('rejoinBtn').onclick = () => { const a = activeGame(); if (a) join(a.code, false); };
  $('rejoinForget').onclick = () => { setActive(null); renderRejoin(); };
  function renderRejoin() { const a = activeGame(), show = !!(a && !P.room && !P.st); $('rejoinBox').classList.toggle('hide', !show); if (show) $('rejoinCode').textContent = a.code; }
  const inviteLink = () => location.origin + location.pathname + '#' + (P.room ? P.room.code : '');
  $('copyLink').onclick = () => { const t = inviteLink(); if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => toastLobby('Invite link copied. Send it to your friends.'), () => toastLobby(t)); else toastLobby(t); };
  if (navigator.share) { $('shareLink').classList.remove('hide'); $('shareLink').onclick = () => navigator.share({ title: game.title + ' on Desi Adda', text: 'Join my ' + game.title + ' game! Room code ' + (P.room && P.room.code), url: inviteLink() }).catch(() => { }); }
  function toastLobby(t) { lobErr(''); $('waitHost').textContent = t; setTimeout(() => renderRoom(), 3000); }

  function renderRoom() {
    const r = P.room, inRoom = !!(r && P.roomCode);
    $('pre').classList.toggle('hide', inRoom);
    $('inroom').classList.toggle('hide', !inRoom);
    if (!inRoom) { renderRejoin(); return; }
    const host = r.host === P.user.id, adm = P.user.admin;
    $('roomCode').textContent = r.code;
    renderParty(r, host || adm);
    $('roomSeats').innerHTML = r.seats.map(s => {
      const mine = s.pid === P.user.id, v = P.voice.find(x => x.pid === s.pid);
      const used = r.seats.filter(o => o !== s).map(o => o.token);
      const colorSel = mine && !r.started ? `<select data-tok aria-label="Your colour">${game.colors.map((c, k) => k < game.engineColors ? `<option value="${k}"${k === s.token ? ' selected' : ''}${used.includes(k) ? ' disabled' : ''}>${esc(c.name)}</option>` : '').join('')}</select>` : '';
      return `<div class="seat"><span class="sw" style="background:${game.colors[s.token] ? game.colors[s.token].hex : '#888'}"></span>${A.avatar(s.name, s.pic, game.colors[s.token] ? game.colors[s.token].hex : '#888', 32)}
        <span class="nm">${esc(s.name)}${s.pid === r.host ? ' <span class="badge">host</span>' : ''}${mine ? ' <span class="badge you">you</span>' : ''}<small>${s.bot ? 'Computer' : s.online ? 'Here' + (v ? (v.mic ? ', mic on' : ', mic off') : '') : 'Not connected'}${r.party && r.playing && !(r.inGame || []).includes(s.pid) ? ', watching this game' : ''}</small></span>
        ${colorSel}${(host || adm) && !mine && (!r.started) ? `<button class="x" data-kick="${esc(s.pid)}" aria-label="Remove ${esc(s.name)}">\u2715</button>` : ''}</div>`;
    }).join('');
    const playing = !!(P.st && P.st.phase !== 'over' && P.mode === 'online');
    $('addBot').classList.toggle('hide', !(host || adm) || playing);
    $('addBot').disabled = r.seats.length >= game.max;
    $('startBtn').classList.toggle('hide', !(host || adm) || playing);
    $('startBtn').textContent = P.st && P.st.phase === 'over' ? 'Play again' : 'Start game';
    $('backToGame').classList.toggle('hide', !P.st || P.mode !== 'online');
    $('waitHost').textContent = playing ? '' : (host || adm) ? (r.seats.length < 2 ? 'Add a computer player or wait for a friend to join with the code.' : '') : 'Waiting for the host to start the game.';
    renderSettings($('roomSettings'), r.settings, (host || adm) && !playing, s => P.sock.emit('settings', s));
    renderVoice();
  }
  function renderParty(r, boss) {
    const box = $('partyBox'); box.classList.toggle('hide', !r.party); if (!r.party) return;
    let h = '<div class="lbl">Party room: pick the game</div><div class="presets" id="partyGames">';
    h += PARTY_GAMES.map(([id, name]) => `<button type="button" class="ghost${id === r.game ? ' on' : ''}" data-pg="${id}"${!boss || r.playing ? ' disabled' : ''}>${esc(name)}</button>`).join('') + '</div>';
    if (r.playing) h += boss ? '<div class="row" style="margin-top:8px"><button class="ghost" id="endForAll">End this game for everyone</button><span style="color:var(--soft);font-size:13px">Then you can pick another game.</span></div>' : '<p style="color:var(--soft);margin:6px 0 0">A game is on. You can pick a new one when it ends.</p>';
    else if (!boss) h += '<p style="color:var(--soft);margin:6px 0 0">The host picks the game. Everyone moves together.</p>';
    if (r.seats.length > game.max && !r.playing) h += '<p class="err" style="margin:6px 0 0">' + esc(game.title) + ' is for up to ' + game.max + ' players and there are ' + r.seats.length + ' here.</p>';
    box.innerHTML = h;
    box.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { if (b.dataset.pg === r.game) return; P.sock.emit('switch', { game: b.dataset.pg }, x => { if (x && !x.ok) lobErr(x.err); }); });
    const e = $('endForAll'); if (e) e.onclick = () => confirmBox('End this game?', 'The game stops for everyone and you go back to the room.', () => P.sock.emit('endgame', {}, x => { if (x && !x.ok) toastAny(x.err); }), 'End it');
  }
  $('roomSeats').addEventListener('change', e => { if (e.target.matches('[data-tok]')) P.sock.emit('token', +e.target.value); });
  $('roomSeats').addEventListener('click', e => { const b = e.target.closest('[data-kick]'); if (b) P.sock.emit('kick', b.dataset.kick); });
  $('addBot').onclick = () => P.sock.emit('addBot');
  $('startBtn').onclick = () => { Snd.unlock(); const over = P.st && P.st.phase === 'over'; P.sock.emit(over ? 'rematch' : 'start', {}, r => { if (r && !r.ok) lobErr(r.err); }); };
  $('backToGame').onclick = () => showHud();
  $('leaveRoom').onclick = () => leaveOnline(true);

  // ---------------- voice ----------------
  function renderVoice() {
    const online = P.mode === 'online' || (P.room && P.roomCode);
    ['micBtn', 'spkBtn'].forEach(id => $(id).classList.toggle('hide', !online));
    [['micBtn', V.mic], ['oMic', V.mic], ['spkBtn', V.spk], ['oSpk', V.spk]].forEach(([id, on]) => { $(id).setAttribute('aria-pressed', on ? 'true' : 'false'); $(id).title = (id.toLowerCase().includes('mic') ? 'Microphone ' : 'Speaker ') + (on ? 'on' : 'off'); });
  }
  const toggleMic = () => { Snd.unlock(); V.setMic(!V.mic).catch(e => toast('Microphone: ' + (e && e.name === 'NotAllowedError' ? 'permission was blocked. Allow the microphone in your browser settings.' : (e && e.message) || 'not available.'))); };
  const toggleSpk = () => { Snd.unlock(); V.setSpeaker(!V.spk); };
  $('micBtn').onclick = $('oMic').onclick = toggleMic;
  $('spkBtn').onclick = $('oSpk').onclick = toggleSpk;
  V.onChange = renderVoice;
  V.onSpeaking = (pid, on) => { P.talking[pid] = on; const st = P.st; if (!st) return; st.pl.forEach((p, i) => { if (p.cid === pid) { const el = document.querySelector('.pc[data-i="' + i + '"]'); if (el) el.classList.toggle('talk', on); } }); };

  // ---------------- game flow ----------------
  function handleState(d) {
    if (!d || !d.st) return;
    P.away = d.away || []; P.awayDl = (d.awayLeft || []).map(ms => ms ? Date.now() + ms : 0); P.pics = d.pics || [];
    P.deadlineAt = d.deadline ? Date.now() + d.deadline : 0;
    P.waiting = false;
    if (P.mode !== 'online' || !P.st || P.gid !== d.gid) { P.mode = 'online'; P.gid = d.gid; beginGame(d.st, d.st.eid <= 3); return; }
    ingest(d.st);
  }
  function beginGame(st, fresh) {
    closeModal();
    P.st = st; P.queue = []; P.busy = false; P.lastEv = fresh ? 0 : st.eid;
    P.shownWin = false;
    game.scene.reset(st, { mine: mySeats(st), colors: game.colors });
    $('logList').innerHTML = '';
    showHud();
    if (P.mode === 'online' && !P.spectating) setActive(P.roomCode);
    armBack();
    if (!fresh && st.phase === 'over') P.shownWin = true;
    ingest(st);
  }
  function showHud() { $('lobby').classList.add('hide'); $('hud').classList.remove('hide'); renderHud(); }
  function goLobby() {
    $('hud').classList.add('hide'); $('lobby').classList.remove('hide'); closeModal();
    if (P.mode === 'local') { P.st = null; P.mode = null; }
    renderRoom(); renderRejoin();
  }
  function mySeats(st) {
    st = st || P.st; if (!st) return [];
    if (P.mode === 'local') return st.pl.map((p, i) => i).filter(i => !st.pl[i].bot);
    return st.pl.map((p, i) => i).filter(i => st.pl[i].cid === P.user.id && !st.pl[i].bot && !(P.room && P.room.party && st.pl[i].out));
  }
  function ingest(st) {
    P.st = st;
    const evs = st.ev.filter(e => e.id > P.lastEv);
    P.lastEv = Math.max(P.lastEv, st.eid);
    evs.forEach(e => { P.queue.push(e); if (e.text) logLine(e.text); });
    if (!P.busy) runQueue();
    else renderHud();
  }
  async function runQueue() {
    P.busy = true; renderHud();
    while (P.queue.length) {
      const e = P.queue.shift();
      const fast = P.queue.length > 10 || document.hidden;
      try { await playEvent(e, fast); } catch (err) { console.error(err); }
    }
    P.busy = false;
    game.scene.sync(P.st);
    renderHud();
    if (P.mode === 'online' && P.sock) P.sock.emit('idle', P.st.eid);
    if (P.st.phase === 'over' && !P.shownWin) { P.shownWin = true; setTimeout(showWin, 900); }
    localBots();
  }
  async function playEvent(e, fast) {
    const st = P.st, nm = i => (st.pl[i] ? st.pl[i].n : '');
    if (e.k === 'turn') {
      if (mySeats().includes(e.p) && !fast) { Snd.turn(); if (P.mode === 'online' || mySeats().length > 1) banner(e.again ? 'Roll again!' : (P.mode === 'local' && mySeats().length > 1 ? nm(e.p) + '\u2019s turn' : 'Your turn!'), 900); }
      game.scene.turn && game.scene.turn(e.p);
      return;
    }
    // the banner stays short (the full places list is in the log and the results)
    if (e.k === 'win') { Snd.win(); const ws = e.ps && e.ps.length ? e.ps : e.p >= 0 ? [e.p] : []; banner(ws.length && st.pl[ws[0]] ? ws.map(i => st.pl[i].n).join(' & ') + (ws.length > 1 ? ' win!' : ' wins!') : e.text, 2400); }
    if (fast) { if (game.scene.fast) game.scene.fast(e); return; }
    // the admin's own clip for this moment replaces the normal sound
    const key = game.soundKey ? game.soundKey(e, st) : null;
    const sound = key && Snd.fx(key) ? Snd.silent : Snd;
    await game.scene.play(e, st, { sound, banner });
  }
  function localBots() {
    if (P.mode !== 'local' || !P.st || P.st.phase === 'over') return;
    // the rules are waiting on a clock (an ONU vote)
    const w = E.wait ? E.wait(P.st) : 0;
    if (w) { const key = JSON.stringify([P.st.appeal && P.st.appeal.n, P.st.appeal && P.st.appeal.stage]); if (P.waitKey !== key) { clearTimeout(P.waitT); P.waitKey = key; P.waitT = setTimeout(() => { if (P.mode === 'local' && E.timeout(P.st)) ingest(P.st); }, w); } return; }
    const a = E.actor(P.st); if (a < 0 || !P.st.pl[a].bot) return;
    clearTimeout(P.botT);
    P.botT = setTimeout(() => { if (P.mode !== 'local' || P.busy) return; const act = E.bot(P.st); if (act) { E.apply(P.st, a, act); ingest(P.st); } }, P.st.uncalled >= 0 && !P.st.pl[P.st.uncalled].bot ? 3500 : 450);
  }
  function dispatch(seat, a) {
    if (P.busy || P.waiting) return;
    Snd.unlock();
    if (P.mode === 'local') { const r = E.apply(P.st, seat, a); if (!r.ok) toast(r.err); ingest(P.st); return; }
    P.waiting = true; renderHud();
    P.sock.emit('act', { seat, a }, r => { if (!r.ok) { P.waiting = false; toast(r.err || 'That didn\u2019t work.'); renderHud(); } });
  }
  // a move by one of my seats that may come out of turn (ONU: catch, say ONU)
  game.scene.onAct = (seat, a) => { if (P.st && mySeats().includes(seat) && !P.busy) dispatch(seat, a); };
  // what I am doing right now, shown live to the others (Carrom: where I aim)
  let liveT = 0, livePending = null;
  game.scene.onLive = d => {
    if (P.mode !== 'online' || !P.sock) return;
    livePending = d; if (liveT) return;
    liveT = setTimeout(() => { liveT = 0; if (livePending) P.sock.emit('live', livePending); livePending = null; }, 110);
  };
  game.scene.onPick = (seat, a) => { const st = P.st; if (!st) return; const who = E.actor(st); if (who >= 0 && mySeats().includes(who) && !P.busy) dispatch(who, a); };

  // ---------------- hud ----------------
  function renderHud() { if (!P.st) return; renderPlayers(); renderBar(); if (game.scene.hud) game.scene.hud(P.st, { mine: mySeats(), busy: P.busy || P.waiting, local: P.mode === 'local' }); $('roundPill').textContent = 'Round ' + (P.st.round || 1); $('codePill').textContent = P.mode === 'online' && P.roomCode ? 'Room ' + P.roomCode : ''; $('adminBtn').classList.toggle('hide', !(P.user.admin && P.mode === 'online')); $('roomBtn').classList.toggle('hide', P.mode !== 'online'); $('quitBtn').textContent = P.spectating ? 'Stop watching' : 'Leave game'; renderVoice(); }
  function renderPlayers() {
    const st = P.st; if (!st) return;
    const act = E.actor(st), mine = mySeats();
    $('players').innerHTML = st.pl.map((p, i) => {
      const v = P.voice.find(x => x.pid === p.cid);
      const off = P.mode === 'online' && P.away[i] && !p.out && !p.bot;
      let badges = '';
      if (mine.includes(i) && P.mode === 'online') badges += '<span class="badge you">you</span>';
      if (p.bot) badges += '<span class="badge" style="background:#c9cdf0">bot</span>';
      if (off) badges += '<span class="badge off">Offline' + (P.awayDl[i] ? ' <span class="cd" data-dl="' + P.awayDl[i] + '">' + clock(P.awayDl[i]) + '</span>' : '') + '</span>';
      if (p.out) badges += '<span class="badge off">left</span>';
      const vi = v ? '<span class="vi">' + miniMic(v.mic) + miniSpk(v.spk) + '</span>' : '';
      return `<div class="pc${i === act ? ' turn' : ''}${p.out ? ' out' : ''}${P.talking[p.cid] ? ' talk' : ''}" data-i="${i}" style="--pcol:${colorOf(i)}"><span class="av">${A.avatar(p.n, P.pics[i], colorOf(i), 32)}</span><span class="nm">${esc(p.n)}${badges}${vi}<small>${esc(game.chip(st, i))}</small></span></div>`;
    }).join('');
  }
  function renderBar() {
    const st = P.st, act = E.actor(st), mine = mySeats();
    let msg = '', btns = [];
    if (st.phase === 'over') {
      const ws = (game.winners ? game.winners(st) : [st.winner]).filter(i => i >= 0);
      msg = ws.length ? '<em>' + esc(ws.map(i => st.pl[i].n).join(' & ')) + '</em> ' + (ws.length > 1 ? 'win!' : 'wins!') : 'Game over.';
      btns.push({ label: 'See results', fn: showWin });
    } else if (P.busy || P.waiting) msg = '\u2026';
    else if (act >= 0 && mine.includes(act)) {
      const r = game.actions(st, act, { dispatch: a => dispatch(act, a) });
      msg = (mine.length > 1 ? '<em>' + esc(st.pl[act].n) + '</em>: ' : '') + r.msg;
      btns = r.buttons;
    } else if (act >= 0) {
      const p = st.pl[act];
      if (P.mode === 'online' && P.room && P.room.party && !mine.length && !P.spectating) msg = 'You\u2019re watching this game. You\u2019ll play in the next one. ';
      if (P.mode === 'online' && P.away[act] && P.awayDl[act]) msg += 'Waiting for <em>' + esc(p.n) + '</em> to reconnect\u2026 <span class="cd" data-dl="' + P.awayDl[act] + '">' + clock(P.awayDl[act]) + '</span> left';
      else msg += 'Waiting for <em>' + esc(p.n) + '</em>' + (p.bot ? ' (computer)' : '') + '\u2026';
    }
    if (P.deadlineAt && act >= 0 && !st.pl[act].bot && st.phase !== 'over' && !P.busy) msg += ' <span class="timer" data-dl="' + P.deadlineAt + '">' + Math.max(0, Math.ceil((P.deadlineAt - Date.now()) / 1000)) + 's</span>';
    $('msg').innerHTML = msg;
    const box = $('acts'); box.innerHTML = '';
    btns.forEach(b => { const x = document.createElement('button'); x.textContent = b.label; if (b.cls) x.className = b.cls; x.onclick = b.fn; box.appendChild(x); });
  }
  function showWin() {
    const st = P.st; if (!st) return;
    const ws = (game.winners ? game.winners(st) : [st.winner]).filter(i => i >= 0);
    const body = (ws.length ? '<div class="winners">' + ws.map(i => '<div class="w">' + A.avatar(st.pl[i].n, P.pics[i], colorOf(i), 72) + esc(st.pl[i].n) + '</div>').join('') + '</div>' : '<p>The game ended without a winner.</p>') + (game.results ? game.results(st) : '');
    const host = P.room && (P.room.host === P.user.id || P.user.admin);
    const b = [];
    if (P.mode === 'local') b.push({ label: 'Play again', fn: () => { closeModal(); $('localStart').onclick(); } });
    if (P.mode === 'online' && host) b.push({ label: 'Play again', fn: () => { closeModal(); P.sock.emit('rematch', {}, r => { if (r && !r.ok) toast(r.err); }); } });
    b.push({ label: P.mode === 'online' ? 'Back to the room' : 'New game', cls: 'ghost', fn: () => { closeModal(); goLobby(); } });
    b.push({ label: 'All games', cls: 'ghost', fn: () => { location.href = '/'; } });
    modal(ws.length > 1 ? 'Winners' : ws.length ? 'Winner!' : 'Game over', body, b);
  }

  // ---------------- log and chat ----------------
  function logLine(t, cls) { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = t; const l = $('logList'); l.appendChild(p); while (l.children.length > 120) l.firstChild.remove(); l.scrollTop = l.scrollHeight; }
  function chatLine(m) {
    if (!m) return;
    const p = document.createElement('p'); p.className = 'chat'; p.innerHTML = '<b>' + esc(m.name) + ':</b> ' + esc(m.text);
    const l = $('logList'); l.appendChild(p); l.scrollTop = l.scrollHeight;
    if ($('side').classList.contains('hide')) { $('chatDot').classList.remove('hide'); if (m.name !== P.user.name) toast(m.name + ': ' + m.text); }
  }
  $('chatBtn').onclick = () => { $('side').classList.toggle('hide'); $('chatDot').classList.add('hide'); $('menu').classList.add('hide'); if (!$('side').classList.contains('hide') && P.mode === 'online') $('chatIn').focus(); };
  $('sideX').onclick = () => $('side').classList.add('hide');
  $('chatForm').onsubmit = e => { e.preventDefault(); const t = $('chatIn').value.trim(); if (!t) return; if (P.mode !== 'online') { toast('Chat works in online games.'); return; } P.sock.emit('chat', t); $('chatIn').value = ''; };

  // ---------------- menu ----------------
  $('menuBtn').onclick = () => { const m = $('menu'); m.classList.toggle('hide'); $('menuBtn').setAttribute('aria-expanded', String(!m.classList.contains('hide'))); };
  document.addEventListener('click', e => { if (!e.target.closest('#menu') && !e.target.closest('#menuBtn')) $('menu').classList.add('hide'); });
  const sndLabel = () => { $('sndBtn').textContent = Snd.on ? 'Sound: on' : 'Sound: off'; };
  sndLabel(); $('sndBtn').onclick = () => { Snd.toggle(); sndLabel(); };
  const followLabel = () => { $('followBtn').textContent = 'Camera follows the action: ' + (game.scene.follow && game.scene.follow() ? 'on' : 'off'); };
  $('followBtn').onclick = () => { game.scene.setFollow(!game.scene.follow()); followLabel(); };
  setTimeout(followLabel, 0);
  // a game's own switch (Carrom: shoot when I let go)
  if (game.scene.option) { const ob = $('optBtn'), lab = () => { ob.textContent = game.scene.option.label(); }; ob.classList.remove('hide'); lab(); ob.onclick = () => { game.scene.option.toggle(); lab(); }; }
  $('viewBtn').onclick = () => { game.scene.resetView && game.scene.resetView(); $('menu').classList.add('hide'); };
  $('rulesBtn').onclick = () => modal('How to play', game.rules(P.st ? P.st.set : P.localSet), [{ label: 'Got it', fn: closeModal }]);
  $('roomBtn').onclick = () => { $('menu').classList.add('hide'); $('hud').classList.add('hide'); $('lobby').classList.remove('hide'); renderRoom(); };
  $('hubBtn').onclick = () => { if (P.st && P.st.phase !== 'over' && !P.spectating && mySeats().length) confirmBox('Leave this game?', leaveText(), () => { leaveGame(); location.href = '/'; }); else location.href = '/'; };
  $('quitBtn').onclick = () => {
    $('menu').classList.add('hide');
    if (P.mode === 'online' && P.room && P.room.party) {
      const playing = P.st && P.st.phase !== 'over' && mySeats().length;
      modal('Leave?', '<p>' + (playing ? 'Go back to the party room and watch, or leave the room altogether.' : 'Go back to the party room, or leave it altogether.') + '</p>', [
        { label: 'Cancel', cls: 'ghost', fn: closeModal },
        { label: 'Back to the room', fn: () => { closeModal(); if (playing) P.sock.emit('quit', {}, () => { }); goLobby(); } },
        { label: 'Leave the room', cls: 'danger', fn: () => { closeModal(); leaveOnline(false); } }]);
      return;
    }
    if (P.spectating || !P.st || P.st.phase === 'over' || !mySeats().length) { leaveGame(); return; }
    confirmBox('Leave this game?', leaveText(), leaveGame);
  };
  const leaveText = () => P.mode === 'online' ? 'You will be out of the game. (If you only lose connection or close the app by mistake, you have 2 minutes to come back.)' : 'This game will end.';
  function leaveGame() {
    if (P.mode === 'online') { leaveOnline(false); return; }
    clearTimeout(P.botT); P.st = null; P.mode = null; goLobby();
  }
  function leaveOnline(fromLobby) {
    if (V.on) V.leave();
    setActive(null);
    if (P.sock) P.sock.emit('leave');
    P.room = null; P.roomCode = null; P.st = null; P.mode = null; P.spectating = false; P.watch = null;
    try { history.replaceState(null, '', location.pathname); } catch (e) { }
    goLobby();
  }
  // Back button by accident: ask first
  function inGame() { return !!(P.st && P.st.phase !== 'over' && !$('hud').classList.contains('hide') && mySeats().length); }
  function armBack() { try { if (!history.state || !history.state.da) history.pushState({ da: 1 }, '', location.href); } catch (e) { } }
  window.addEventListener('popstate', () => { if (!inGame()) return; armBack(); confirmBox('Leave this game?', leaveText(), leaveGame); });
  window.addEventListener('beforeunload', e => { if (inGame()) { e.preventDefault(); e.returnValue = ''; } });

  // ---------------- admin tools ----------------
  $('adminBtn').onclick = () => {
    $('menu').classList.add('hide');
    const st = P.st; if (!st || P.mode !== 'online') return;
    const opts = st.pl.map((p, i) => `<option value="${i}">${esc(p.n)}${p.bot ? ' (computer)' : ''}</option>`).join('');
    const nd = game.diceCount ? game.diceCount(st) : 1;
    let dsel = ''; for (let d = 0; d < nd; d++) { dsel += '<select data-die>'; for (let v = 1; v <= 6; v++) dsel += '<option>' + v + '</option>'; dsel += '</select>'; }
    const body = `<p style="margin-top:0;color:var(--soft)">Room ${esc(P.roomCode)}. Changes happen straight away.</p>
      <div class="lbl">Player</div><select id="adSeat" style="width:100%">${opts}</select>
      ${game.noDice ? '' : `<div class="lbl">Their next roll</div><div class="row">${dsel}<button class="ghost" data-ad="dice">Set roll</button></div>`}
      <div class="lbl">${esc(game.adminMoveLabel)}</div><div class="row" id="adMove"></div>
      ${game.noDice ? '' : `<div class="lbl">Lucky number (every roll until you switch it off)</div><div class="row">${dsel.replace(/data-die/g, 'data-lucky')}<button class="ghost" data-ad="lucky">Switch on</button><button class="ghost" data-ad="luckyoff">Switch off</button></div>`}
      ${game.points ? `<div class="lbl">Points</div><div class="row"><input id="adPts" type="number" value="10" style="width:110px" aria-label="Points to add (use minus to take away)"><button class="ghost" data-ad="cash">Add points</button><span style="color:var(--soft);font-size:13px">Use a minus number to take points away.</span></div>` : ''}
      <div class="lbl">Turn</div><div class="row"><button class="ghost" data-ad="turn">Make it their turn</button><button class="ghost" data-ad="auto">Play this move for them</button><button class="ghost" data-ad="skip">Skip turn</button><button class="ghost" data-ad="bot">Computer plays for them (on/off)</button></div>
      <div class="lbl">Room</div><div class="row"><button class="ghost" data-ad="host">Make host</button><button class="ghost" data-ad="kick">Remove player</button><button class="ghost" data-ad="end">End game</button><button class="danger" data-ad="close">Close room</button></div>
      <div class="lbl">Message to everyone</div><div class="row"><input id="adSay" maxlength="160" style="flex:1" placeholder="Type a message"><button class="ghost" data-ad="say">Send</button></div>`;
    const m = modal('Admin tools', body, [{ label: 'Done', fn: closeModal }]);
    const fillMove = () => { $('adMove').innerHTML = game.adminMoveHtml(P.st, +$('adSeat').value) + (game.adminMoveButtons || '<button class="ghost" data-ad="move">Move</button>'); };
    fillMove(); $('adSeat').onchange = fillMove;
    m.addEventListener('click', e => {
      const b = e.target.closest('[data-ad]'); if (!b) return;
      const op = b.dataset.ad, seat = +$('adSeat').value, o = { op, seat };
      if (op === 'dice') { const v = [...m.querySelectorAll('[data-die]')].map(s => +s.value); o.v = nd > 1 ? v : v[0]; }
      if (op === 'lucky') { const v = [...m.querySelectorAll('[data-lucky]')].map(s => +s.value); o.v = nd > 1 ? v : v[0]; }
      if (op === 'luckyoff') { o.op = 'lucky'; o.v = 'off'; }
      if (op === 'move' || op.indexOf('move:') === 0) { o.op = 'move'; Object.assign(o, game.adminMoveRead(m, op.slice(5))); }
      if (op === 'cash') o.amt = +$('adPts').value | 0;
      if (op === 'say') o.text = $('adSay').value;
      if (op === 'close' && !confirm('Close this room for everyone?')) return;
      P.sock.emit('admin', o, r => toast(r && r.ok ? 'Done.' : (r && r.err) || 'That didn\u2019t work.'));
    });
  };

  // ---------------- start ----------------
  Promise.all([A.gate(), fetch('/api/config').then(r => r.json()).catch(() => ({}))]).then(([u, cfg]) => {
    P.site = (cfg && cfg.site) || {};
    if (Snd.setCustom) Snd.setCustom(P.site.sounds || {}, P.site.soundPack !== false);
    if (P.site.defaults && P.site.defaults[game.id]) P.localSet = E.settings(P.site.defaults[game.id]);
    return u;
  }).then(u => {
    if (!u) { lobErr('You are offline. You can still play on this device.'); P.user = { id: 'me', name: 'You', admin: false }; document.querySelector('[data-tab=local]').click(); }
    else P.user = u;
    $('acct').innerHTML = A.avatar(P.user.name, P.user.pic, '#ff2e7e', 36) + '<span>' + esc(P.user.name) + '</span>';
    P.localSeats = [{ name: P.user.name, bot: false, color: game.order[0] }, { name: game.botNames[0], bot: true, color: game.order[1] }];
    renderLocal();
    const w = new URLSearchParams(location.search).get('watch');
    if (w && P.user.admin) P.watch = w.toUpperCase();
    if (u) connect();
    if (u && new URLSearchParams(location.search).get('party') === '1' && !hashCode()) {
      try { history.replaceState(null, '', location.pathname); } catch (e) { }
      const tryMake = (n) => { if (P.sock && P.sock.connected !== false && P.user) createParty(); else if (n < 20) setTimeout(() => tryMake(n + 1), 300); };
      setTimeout(() => tryMake(0), 600);
    }
    if (hashCode()) $('codeIn').value = hashCode();
    renderRejoin();
    const st = P.site || {};
    if (!P.user.admin && st.pause && st.pause.on) { $('createBtn').disabled = true; lobErr(st.pause.text || 'Desi Adda is paused for a little while. Please come back later.'); }
    else if (!P.user.admin && st.games && st.games[game.id] === false) { $('createBtn').disabled = true; $('localStart').disabled = true; lobErr(game.title + ' is switched off right now.'); }
  });
  game.scene.init($('stage'));
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => { }));
  return P;
}
