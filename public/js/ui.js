/* Karobar UI controller: lobby, HUD, modals, animation queue, bots, online glue. */
(function () {
  var K = window.K, E = K.Engine, B = K.BOARD, Scene = K.Scene, Snd = K.Sound;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // this tab's player id (kept across reloads of the same tab so you can rejoin a game)
  // this player's id = their Desi Adda account (set once the sign-in check is done)
  var myCid = null;
  // the online game this device is part of, so it can rejoin after a crash, a Back press or closing the app
  function activeGame() {
    try { var a = JSON.parse(localStorage.getItem('kb-active') || 'null'); if (a && Date.now() - a.at < 6 * 3600 * 1000) return a; } catch (e) { }
    var sa = G.user && G.user.active;
    return sa && sa.game === 'tycoon' && !G.skipServerActive ? { code: sa.code, at: sa.at } : null;
  }
  function setActive(code) {
    if (!code) G.skipServerActive = true; try { if (code) localStorage.setItem('kb-active', JSON.stringify({ code: code, at: Date.now() })); else localStorage.removeItem('kb-active'); } catch (e) { } }
  var prefs = { fast: false, low: false };
  try { prefs.fast = localStorage.getItem('kb-fast') === '1'; prefs.low = localStorage.getItem('kb-low') === '1'; } catch (e) { }

  window.DA_GAME = 'tycoon';
  if (K.Adda && K.Adda.keepUpright) K.Adda.keepUpright();
  var G = {
    mode: null, st: null, sock: null, room: null, roomCode: null, queue: [], animating: false, lastEv: 0, view: null,
    waiting: false, botTimer: null, shownTrade: 0, shownWin: false, tab: 'online', away: []
  };
  var BOT_NAMES = ['Ali', 'Sana', 'Bilal', 'Hira', 'Zain', 'Ayesha'];

  // ================= LOBBY =================
  function tokOptions(sel) { return K.TOKENS.map(function (t, i) { return '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + t.name + '</option>'; }).join(''); }
  var savedName = (function () { try { return localStorage.getItem('kb-name') || ''; } catch (e) { return ''; } })();
  function saveName(n) { try { localStorage.setItem('kb-name', n); } catch (e) { } }
  var localSeats = [{ nm: savedName || 'Player 1', tk: 0, bot: false }, { nm: 'Ali', tk: 1, bot: true }];
  function renderLocalSeats() {
    $('seats').innerHTML = localSeats.map(function (s, i) {
      return '<div class="seat"><span class="dot" style="background:' + K.COLORS[i] + '"></span>' +
        '<input data-i="' + i + '" data-f="nm" value="' + esc(s.nm) + '" maxlength="14" aria-label="Name">' +
        '<select data-i="' + i + '" data-f="tk" aria-label="Token">' + tokOptions(s.tk) + '</select>' +
        '<select data-i="' + i + '" data-f="bot" aria-label="Type"><option value="0"' + (s.bot ? '' : ' selected') + '>Human</option><option value="1"' + (s.bot ? ' selected' : '') + '>Bot</option></select>' +
        '<button class="x" data-del="' + i + '" aria-label="Remove"' + (localSeats.length <= 2 ? ' disabled' : '') + '>\u00d7</button></div>';
    }).join('');
    $('addSeat').disabled = localSeats.length >= 6;
  }
  $('seats').addEventListener('input', function (e) {
    var i = +e.target.dataset.i, f = e.target.dataset.f; if (isNaN(i)) return;
    if (f === 'nm') localSeats[i].nm = e.target.value;
    if (f === 'tk') localSeats[i].tk = +e.target.value;
    if (f === 'bot') localSeats[i].bot = e.target.value === '1';
  });
  $('seats').addEventListener('click', function (e) { var d = e.target.dataset.del; if (d !== undefined) { localSeats.splice(+d, 1); renderLocalSeats(); } });
  $('addSeat').onclick = function () {
    if (localSeats.length >= 6) return;
    var used = localSeats.map(function (s) { return s.tk; });
    var tk = [0, 1, 2, 3, 4, 5].filter(function (t) { return used.indexOf(t) < 0; })[0];
    localSeats.push({ nm: BOT_NAMES[localSeats.length % 6], tk: tk, bot: true }); renderLocalSeats();
  };

  // settings
  $('sMode').innerHTML = Object.keys(K.MODES).map(function (k) { return '<option value="' + k + '">' + K.MODES[k].name + '</option>'; }).join('');
  function modeUI() {
    var m = K.MODES[$('sMode').value];
    $('sTarget').classList.toggle('hide', !m.target);
    if (m.target && $('sTarget').dataset.mode !== $('sMode').value) { $('sTarget').value = m.target; $('sTarget').dataset.mode = $('sMode').value; }
    $('sModeDesc').textContent = m.desc + (m.target ? ' Target in ' + m.unit + '.' : '');
  }
  $('sMode').onchange = modeUI;
  $('houseRules').innerHTML = Object.keys(K.HOUSE_RULES).map(function (k) { var r = K.HOUSE_RULES[k]; return '<label class="chk"><input type="checkbox" id="hr-' + k + '"><span>' + r.name + '<small>' + r.desc + '</small></span></label>'; }).join('');
  $('settingsBox').addEventListener('change', function () { if (G.mode === 'online' && G.room && G.room.host === myCid) G.sock.emit('settings', readSettings()); });
  $('sTarget').addEventListener('input', function () { if (G.mode === 'online' && G.room && G.room.host === myCid) G.sock.emit('settings', readSettings()); });
  function readSettings() {
    var rules = {}; Object.keys(K.HOUSE_RULES).forEach(function (k) { if ($('hr-' + k).checked) rules[k] = 1; });
    var mode = $('sMode').value;
    return { mode: mode, target: K.MODES[mode].target ? Math.max(1, +$('sTarget').value || K.MODES[mode].target) : 0, speed: $('sSpeed').checked, turnLimit: +$('sLimit').value, rules: rules };
  }
  function settingsText(s) {
    var bits = [K.MODES[s.mode].name + (s.target ? ' (' + (s.mode === 'tycoon' ? K.fmt(s.target) : s.target + ' ' + K.MODES[s.mode].unit) + ')' : '')];
    if (s.speed) bits.push('Speed die');
    if (s.turnLimit) bits.push(s.turnLimit + ' rounds');
    Object.keys(s.rules || {}).forEach(function (k) { bits.push(K.HOUSE_RULES[k].name); });
    return bits.join(' \u00b7 ');
  }
  $('pLow').checked = prefs.low;
  $('pLow').onchange = function () { prefs.low = this.checked; try { localStorage.setItem('kb-low', prefs.low ? '1' : '0'); } catch (e) { } lobErr(prefs.low ? 'Low graphics will apply after you reload the page.' : ''); };

  // tabs
  function showTab(t) {
    G.tab = t;
    document.querySelectorAll('.tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === t); });
    ['local', 'online'].forEach(function (k) { $('tab-' + k).classList.toggle('hide', k !== t); });
    lobbyButtons(); lobErr('');
  }
  document.querySelector('.tabs').addEventListener('click', function (e) {
    var t = e.target.dataset.tab; if (!t) return;
    if (G.room && t === 'local') return lobErr('Leave the room first.');
    showTab(t);
  });
  function lobbyButtons() {
    var online = G.tab === 'online', inRoom = !!G.room, host = inRoom && G.room.host === myCid;
    $('settingsBox').classList.toggle('hide', online && !host);
    $('startBtn').classList.toggle('hide', online && !host);
    $('startBtn').textContent = online ? 'Start game' : 'Start game';
  }
  $('oTok').innerHTML = tokOptions(0); $('oTok2').innerHTML = tokOptions(0);
  $('oName').value = savedName;
  function lobErr(t) { $('lobErr').textContent = t || ''; }

  $('startBtn').onclick = function () {
    Snd.unlock();
    if (G.tab === 'local') {
      var players = localSeats.map(function (s, i) { return { name: (s.nm || '').trim() || 'Player ' + (i + 1), token: s.tk, color: i, bot: s.bot, cid: '' }; });
      G.mode = 'local';
      startGame(E.newGame(readSettings(), players, (Math.random() * 1e9) | 0));
    } else if (G.room) {
      G.sock.emit('start', { settings: readSettings() }, function (r) { if (!r.ok) lobErr(r.err); });
    }
  };

  // ----- online (game server) -----
  function connect() {
    if (!/^https?:$/.test(location.protocol)) {
      $('srvNote').textContent = 'Online play needs the Desi Tycoon server. Open the game from its web address to play with friends.';
      $('createBtn').disabled = $('joinBtn').disabled = true;
      return;
    }
    var sock = typeof window.io === 'function' ? window.io({ transports: ['websocket', 'polling'] }) : new window.KarobarSocket();
    G.sock = sock;
    sock.on('connect', function () {
      sock.emit('hello', { pid: myCid }, function () {
        $('srvNote').textContent = 'Connected to the game server.';
        var act = activeGame();
        var back = G.roomCode || G.watch || (function () { try { return sessionStorage.getItem('kb-room'); } catch (e) { return null; } })() || (act && act.code);
        if (back) joinRoom(back, true);
      });
    });
    // only mention a drop if it lasts more than a few seconds
    sock.on('disconnect', function () {
      $('srvNote').textContent = 'Reconnecting to the game server\u2026';
      clearTimeout(G.dropT);
      G.dropT = setTimeout(function () { G.dropShown = true; if (G.st && G.mode === 'online') toast('Connection lost. Reconnecting\u2026'); }, 4000);
    });
    sock.on('reconnect', function () {
      clearTimeout(G.dropT); $('srvNote').textContent = 'Connected to the game server.';
      if (G.dropShown && G.st && G.mode === 'online') toast('Reconnected');
      G.dropShown = false;
    });
    sock.on('connect_error', function () { $('srvNote').textContent = 'Can\u2019t reach the game server. Retrying\u2026'; });
    sock.on('lobby', function (room) { G.room = room; G.roomCode = room.code; renderRoom(); });
    sock.on('state', function (d) {
      if (!d || !d.st) return;
      G.away = d.away || [];
      G.awayDl = (d.awayLeft || []).map(function (ms) { return ms ? Date.now() + ms : 0; });
      setActive(d.st.phase === 'over' ? null : G.roomCode);
      if (G.mode !== 'online' || !G.st || G.gid !== d.gid) {
        G.mode = 'online'; G.gid = d.gid;
        startGame(d.st, d.st.eid > 3);
        return;
      }
      G.waiting = false;
      ingest(d.st);
    });
    sock.on('chat', function (m) { chatLine(m); });
    sock.on('notice', function (n) { if (n && n.text) toast(String(n.text)); });
    sock.on('voice', function (list) {
      G.voice = (Array.isArray(list) ? list : []).map(function (x) { return typeof x === 'string' ? { pid: x, mic: true, spk: true } : x; });
      renderVoice(); if (G.st) renderPlayers(); if (G.room) renderRoom();
    });
    K.Voice.attach(sock, myCid);
    sock.on('chatlog', function (list) { (list || []).forEach(chatLine); });
    sock.on('closed', function (d) { setActive(null); if (G.st) leave(); else { G.room = null; G.roomCode = null; renderRoom(); } lobErr((d && d.text) || 'This room was closed.'); });
    sock.on('kicked', function () { if (G.st && G.st.phase !== 'over') { setActive(null); leave(); } G.room = null; G.roomCode = null; setActive(null); try { sessionStorage.removeItem('kb-room'); } catch (e) { } renderRoom(); lobErr('The host removed you from the room.'); });
  }
  function myName() { var n = $('oName').value.trim(); if (n) saveName(n); return n; }
  $('createBtn').onclick = function () {
    Snd.unlock();
    var nm = myName(); if (!nm) { $('oName').focus(); return lobErr('Type your name first.'); }
    lobErr('');
    G.sock.emit('create', { game: 'tycoon', name: nm, token: +$('oTok').value, settings: readSettings() }, function (r) { if (!r.ok) return lobErr(r.err); roomJoined(r.code); });
  };
  $('joinBtn').onclick = function () {
    Snd.unlock();
    var nm = myName(); if (!nm) { $('oName').focus(); return lobErr('Type your name first.'); }
    var c = $('oCode').value.trim().toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(c)) return lobErr('The room code has 5 letters or digits.');
    joinRoom(c, false);
  };
  function joinRoom(c, quiet, claim) {
    var msg = { game: 'tycoon', code: c, name: myName() || 'Player', token: +$('oTok').value };
    if (G.watch === c) msg.spectate = true;
    if (typeof claim === 'number') msg.claim = claim;
    G.sock.emit('join', msg, function (r) {
      if (!r.ok && r.err === 'pick' && Array.isArray(r.seats)) { pickSeat(c, r.seats); return; }
      if (!r.ok && r.wrongGame && r.page) { location.href = r.page + '#' + c; return; }
      if (!r.ok) {
        if (!quiet) lobErr(r.err);
        else if (activeGame() && activeGame().code === c) lobErr('Your last game (room ' + c + ') has ended or you were out of time to rejoin.');
        try { sessionStorage.removeItem('kb-room'); } catch (e) { }
        if (activeGame() && activeGame().code === c) setActive(null);
        G.roomCode = null; renderRejoin(); return;
      }
      roomJoined(r.code);
      G.sock.emit('reclaim');
    });
  }
  // coming back on a different device: choose which (disconnected) player you are
  function pickSeat(code, seats) {
    var body = '<p>This game has already started. If you were playing and lost your connection, pick your name to take your seat back.</p>' +
      seats.map(function (x) { return '<button class="alt" data-claim="' + (x.i | 0) + '" style="width:100%;margin-top:8px;justify-content:flex-start;display:flex;gap:10px;align-items:center"><span style="width:14px;height:14px;border-radius:50%;background:' + K.COLORS[x.i | 0] + '"></span>' + esc(x.name) + ' \u00b7 ' + esc((K.TOKENS[x.token] || {}).name || '') + '</button>'; }).join('');
    modal('Rejoin the game', body, [{ label: 'Cancel', cls: 'alt', fn: closeModal }]);
    $('modals').querySelector('.mbody').addEventListener('click', function (e) {
      var b = e.target.closest('[data-claim]'); if (!b) return;
      closeModal(); joinRoom(code, false, +b.dataset.claim);
    });
  }
  // lobby reminder when this device left a game that may still be running
  function renderRejoin() {
    var a = activeGame(), el = $('rejoinBox');
    if (!el) return;
    var show = a && !G.room && !G.st;
    el.classList.toggle('hide', !show);
    if (show) $('rejoinCode').textContent = a.code;
  }
  function roomJoined(code) {
    G.roomCode = code; lobErr(''); renderRejoin();
    try { sessionStorage.setItem('kb-room', code); } catch (e) { }
    try { history.replaceState(null, '', '#' + code); } catch (e) { }
  }
  function inviteLink() { return location.origin + location.pathname + '#' + (G.room ? G.room.code : ''); }
  function renderRoom() {
    var r = G.room;
    $('onIdle').classList.toggle('hide', !!r); $('onRoom').classList.toggle('hide', !r);
    if (!r) { lobbyButtons(); return; }
    var host = r.host === myCid;
    $('oCodeShow').textContent = r.code;
    $('linkText').textContent = 'Invite link: ' + inviteLink();
    $('oSeats').innerHTML = r.seats.map(function (s, i) {
      return '<div class="seat" style="grid-template-columns:28px minmax(0,1fr) auto 36px"><span class="dot" style="background:' + K.COLORS[i] + '"></span><b>' + esc(s.name) + '</b><span class="note">' + esc(K.TOKENS[s.token].name) +
        (s.bot ? ' \u00b7 bot' : s.pid === r.host ? ' \u00b7 host' : '') + (s.pid === myCid ? ' \u00b7 you' : '') + (!s.online ? ' \u00b7 offline' : '') + (voiceOf(s.pid) ? ' \u00b7 <b style="color:#2ec27e">' + (voiceOf(s.pid).mic ? 'mic on' : 'listening') + '</b>' : '') + '</span>' +
        (host && s.pid !== myCid ? '<button class="x" data-kick="' + esc(s.pid) + '" aria-label="Remove">\u00d7</button>' : '<span></span>') + '</div>';
    }).join('');
    $('oAddBot').classList.toggle('hide', !host); $('oAddBot').disabled = r.seats.length >= 6;
    var me = r.seats.filter(function (s) { return s.pid === myCid; })[0];
    if (me) $('oTok2').value = me.token;
    $('oSet').textContent = host ? 'You are the host: choose the rules below, then start.' : 'Game: ' + settingsText(r.settings) + '. Waiting for the host to start\u2026';
    if (host && !G.settingsLoaded) { G.settingsLoaded = true; applySettingsToForm(r.settings); }
    if (r.started && G.st && G.st.phase === 'over' && !host) $('oSet').textContent = 'Waiting for the host to start a new game\u2026';
    // party room: the host can move everyone to another game
    var pb = $('partyBox'); pb.classList.toggle('hide', !r.party);
    if (r.party) {
      var boss = host || (G.user && G.user.admin), games = [['ludo', 'Ludo'], ['carrom', 'Carrom'], ['onu', 'ONU'], ['snakes', 'Saanp Seedhi'], ['tycoon', 'Desi Tycoon']];
      pb.innerHTML = '<b>Party room: pick the game</b><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">' + games.map(function (g) { return '<button type="button" class="' + (g[0] === r.game ? '' : 'ghost') + '" data-pg="' + g[0] + '"' + (!boss || r.playing ? ' disabled' : '') + ' style="min-height:38px;font-size:14px">' + esc(g[1]) + '</button>'; }).join('') + '</div>' +
        (r.playing ? '<p class="note">A game is on. ' + (boss ? '<button type="button" class="ghost" id="endForAll" style="min-height:34px;font-size:13px">End it for everyone</button>' : 'You can pick a new one when it ends.') + '</p>' : boss ? '' : '<p class="note">The host picks the game. Everyone moves together.</p>');
      pb.querySelectorAll('[data-pg]').forEach(function (b) { b.onclick = function () { if (b.dataset.pg !== r.game) G.sock.emit('switch', { game: b.dataset.pg }, function (x) { if (x && !x.ok) lobErr(x.err); }); }; });
      var ef = $('endForAll'); if (ef) ef.onclick = function () { if (confirm('End this game for everyone?')) G.sock.emit('endgame', {}, function () { }); };
    }
    lobbyButtons();
  }
  function applySettingsToForm(s) {
    $('sMode').value = s.mode; modeUI(); if (s.target) $('sTarget').value = s.target;
    $('sSpeed').checked = !!s.speed; $('sLimit').value = String(s.turnLimit || 0);
    Object.keys(K.HOUSE_RULES).forEach(function (k) { $('hr-' + k).checked = !!(s.rules && s.rules[k]); });
  }
  $('oSeats').addEventListener('click', function (e) { var k = e.target.dataset.kick; if (k) G.sock.emit('kick', k); });
  $('oAddBot').onclick = function () { G.sock.emit('addBot'); };
  $('oTok2').onchange = function () { G.sock.emit('token', +this.value); };
  $('copyLink').onclick = function () { copy(inviteLink(), 'Invite link copied. Send it to your friends.'); };
  $('leaveRoom').onclick = function () { leaveRoom(); };
  function leaveRoom(keepForRejoin) {
    if (K.Voice.on) K.Voice.leave();
    if (!keepForRejoin) setActive(null);
    if (G.sock) G.sock.emit('leave');
    G.room = null; G.roomCode = null; G.settingsLoaded = false;
    try { sessionStorage.removeItem('kb-room'); history.replaceState(null, '', location.pathname); } catch (e) { }
    renderRoom(); renderRejoin();
  }
  function copy(text, ok) {
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast(ok); }, function () { toast(text); });
    else toast(text);
  }
  function chatLine(m) {
    if (!m || !m.text) return;
    var d = document.createElement('div'); d.className = 'chat';
    d.style.setProperty('--cc', K.COLORS[m.color] || '#fff');
    var b = document.createElement('b'); b.textContent = m.name + ': ';
    d.appendChild(b); d.appendChild(document.createTextNode(m.text));
    $('logList').prepend(d);
    if (G.st && Date.now() - (m.at || 0) < 5000) {
      Snd.card();
      if (window.innerWidth <= 900 && !$('log').classList.contains('open')) { $('chatDot').classList.remove('hide'); toast(m.name + ': ' + m.text); }
    }
  }
  // ----- voice chat -----
  function voiceOf(pid) { return (G.voice || []).filter(function (v) { return v && v.pid === pid; })[0] || null; }
  var SV = function (inner) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + inner + '</svg>'; };
  var VI = {
    mic: SV('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
    micOff: SV('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/><path class="x" d="M4 4l16 16"/>'),
    spk: SV('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/>'),
    spkOff: SV('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="x" d="M16 9.5l5 5M21 9.5l-5 5"/>')
  };
  G.talking = {};
  K.Voice.onSpeaking = function (pid, on) {
    G.talking[pid] = on;
    if (!G.st) return;
    G.st.pl.forEach(function (p, i) { if (p.cid === pid) { var el = $('pc' + i); if (el) el.classList.toggle('talk', on); } });
  };
  K.Voice.onChange = renderVoice;
  function renderVoice() {
    var V = K.Voice, online = G.mode === 'online';
    [['micBtn', 'oMic', V.mic, 'Microphone', 'Mic'], ['spkBtn', 'oSpk', V.spk, 'Speaker', 'Speaker']].forEach(function (b) {
      var top = $(b[0]), lob = $(b[1]), on = b[2];
      var label = b[3] + (on ? ' on' : ' off') + ' \u2014 tap to turn ' + (on ? 'off' : 'on');
      top.classList.toggle('hide', !online);
      [top, lob].forEach(function (el) { el.classList.toggle('live', on); el.setAttribute('aria-pressed', on ? 'true' : 'false'); el.setAttribute('aria-label', label); el.title = label; });
      top.querySelector('.lb').textContent = b[4];
      lob.querySelector('.lb').textContent = b[4] + (on ? ' on' : ' off');
    });
  }
  window.addEventListener('resize', function () { renderVoice(); });
  function micToggle() {
    var V = K.Voice, want = !V.mic;
    V.setMic(want).then(function () {
      if (want) toast(V.spk ? 'Mic on. Everyone in voice can hear you.' : 'Mic on. Turn on the speaker too to hear others.');
      else toast('Mic off. Nobody can hear you.');
    }, function (err) {
      toast(err && err.name === 'NotAllowedError' ? 'Microphone blocked. Allow the mic for this site in your browser settings, then try again.' : 'Couldn\u2019t start the microphone: ' + (err && err.message || err));
    });
  }
  function spkToggle() {
    var V = K.Voice, want = !V.spk;
    V.setSpeaker(want);
    toast(want ? 'Speaker on. You can hear players with their mic on.' : 'Speaker off. You won\u2019t hear anyone.');
  }
  $('micBtn').onclick = micToggle; $('oMic').onclick = micToggle;
  $('spkBtn').onclick = spkToggle; $('oSpk').onclick = spkToggle;

  $('chatForm').addEventListener('submit', function (e) {
    e.preventDefault(); var t = $('chatIn').value.trim(); if (!t || !G.sock) return;
    G.sock.emit('chat', t); $('chatIn').value = '';
  });

  // ================= GAME =================
  function startGame(st, fromNet) {
    G.st = st; G.queue = []; G.animating = false; G.shownWin = false; G.shownTrade = 0;
    G.view = clone(st.own);
    G.lastEv = fromNet ? st.eid : 0;
    $('lobby').classList.add('hide'); $('hud').classList.remove('hide');
    Scene.setSpin(false);
    Scene.resetView();
    armBack();
    lockPortrait();
    Scene.clearBoard();
    Scene.setPlayers(st.pl);
    Scene.layoutTokens(st);
    Scene.syncBoard({ own: G.view, pl: st.pl });
    Scene.setDay(st.round);
    Scene.overview();
    $('logList').innerHTML = '';
    $('codePill').textContent = G.mode === 'online' && G.roomCode ? 'Room ' + G.roomCode : '';
    $('chatForm').classList.toggle('hide', G.mode !== 'online');
    var dot = $('chatDot'); $('chatBtn').textContent = G.mode === 'online' ? 'Chat' : 'Log'; $('chatBtn').appendChild(dot);
    renderVoice();
    G.cashShown = st.pl.map(function (p) { return p.cash; });
    Scene.setActive(st.turn, K.COLORS[st.pl[st.turn].c]);
    ingest(st);
  }
  function mine(seat) {
    var p = G.st && G.st.pl[seat]; if (!p || p.bot || p.out) return false;
    return G.mode === 'local' ? true : p.cid === myCid;
  }
  function standIn(seat) { var p = G.st && G.st.pl[seat]; return G.mode === 'online' && p && p.bot && p.cid === myCid;
  }
  function dispatch(seat, a) {
    Snd.unlock();
    if (G.mode === 'online') {
      G.waiting = true; renderBar();
      clearTimeout(G.waitT); G.waitT = setTimeout(function () { G.waiting = false; renderBar(); }, 6000);
      G.sock.emit('act', { seat: seat, a: a }, function (r) { if (!r.ok) { G.waiting = false; toast(r.err); renderBar(); } });
      return;
    }
    var r = E.apply(G.st, seat, a);
    if (!r.ok) { toast(r.err); return; }
    afterApply();
  }
  function afterApply() { ingest(G.st); }

  // ----- event pipeline -----
  function ingest(st) {
    G.st = st;
    var fresh = st.ev.filter(function (e) { return e.i > G.lastEv; });
    if (fresh.length) {
      // gap (missed states): resync board without animating the missing part
      if (G.lastEv && fresh[0].i > G.lastEv + 1) { G.view = clone(st.own); }
      G.lastEv = fresh[fresh.length - 1].i;
      G.queue.push.apply(G.queue, fresh);
    }
    pump();
    renderAll();
  }
  async function pump() {
    if (G.animating) return;
    G.animating = true; renderBar();
    while (G.queue.length) {
      var e = G.queue.shift();
      try { await play(e); } catch (err) { console.error(err); }
    }
    G.animating = false;
    G.view = clone(G.st.own);
    Scene.syncBoard({ own: G.view, pl: G.st.pl });
    Scene.layoutTokens(G.st);
    if ((G.st.phase === 'buy' || G.st.phase === 'auction') && G.st.pend) Scene.focusSquare(G.st.pend.sq); else Scene.overview();
    if (G.st.phase !== 'over') Scene.setActive(G.st.turn, K.COLORS[G.st.pl[G.st.turn].c]); else Scene.setActive(-1);
    renderAll();
    if (G.mode === 'online' && G.sock) G.sock.emit('idle', G.st.eid);
    scheduleBot();
  }
  function fast() { return prefs.fast; }
  async function play(e) {
    var st = G.st;
    if (e.t) logLine(e);
    switch (e.k) {
      case 'roll':
        Scene.highlight(-1);
        $('diceShow').classList.add('hide');
        await Scene.rollDice(e.d, fast());
        showDice(e.d);
        break;
      case 'move':
        $('diceShow').classList.add('hide');
        if (e.j) Scene.setJumpTarget(e.p, e.to, e.to === K.JAIL);
        await Scene.moveToken(e.p, e.f, e.s, e.j, fast() || Math.abs(e.s) > 12);
        var nx = G.queue[0];
        if (!(nx && nx.k === 'move' && nx.p === e.p) && !(nx && nx.k === 'jail')) await landing(e.p, e.to, false);
        break;
      case 'jail':
        if (!Snd.fx('ty_jail')) Snd.jail(); await landing(e.p, K.JAIL, true); break;
      case 'buy':
        G.view[e.sq] = { o: e.p, h: 0, m: 0 }; Scene.syncBoard({ own: G.view, pl: st.pl }); if (Snd.fx('ty_buy')) G.quietCash = Date.now(); else Snd.cash();
        deedFly(e.sq, e.p);
        await sleep(fast() ? 500 : 1200); break;
      case 'build':
        if (G.view[e.sq]) G.view[e.sq].h = e.h; Scene.syncBoard({ own: G.view, pl: st.pl }); if (!Snd.fx('ty_build')) Snd.build();
        await sleep(fast() ? 80 : 220); break;
      case 'mort':
        if (G.view[e.sq]) G.view[e.sq].m = e.m; Scene.syncBoard({ own: G.view, pl: st.pl }); break;
      case 'trade': case 'bankrupt':
        G.view = clone(st.own); Scene.syncBoard({ own: G.view, pl: st.pl });
        if (e.k === 'bankrupt') { if (!Snd.fx('ty_bankrupt')) Snd.jail(); toast(e.t); await sleep(900); }
        break;
      case 'cash':
        floatCash(e.p, e.a);
        var quiet = Date.now() - (G.quietCash || 0) < 1500;
        if (e.a > 0) { if (!quiet && !(/START/.test(e.t || '') && Snd.fx('ty_go'))) Snd.cash(); Scene.coinBurst(e.p); } else if (!quiet) Snd.pay();
        break;
      case 'rent':
        if (Snd.fx('ty_rent')) G.quietCash = Date.now();
        toast(st.pl[e.p].n + ' pays ' + K.fmt(e.a) + ' rent to ' + st.pl[e.o].n); await sleep(fast() ? 300 : 700); break;
      case 'card':
        if (!Snd.fx('ty_card')) Snd.card(); await showCard(e); break;
      case 'turn':
        Snd.turn();
        if (st.pl[e.p]) { Scene.setActive(e.p, K.COLORS[st.pl[e.p].c]); banner((mine(e.p) && G.mode === 'online' ? 'Your turn' : st.pl[e.p].n + '\u2019s turn'), K.COLORS[st.pl[e.p].c]); await sleep(fast() ? 400 : 900); }
        break;
      case 'round':
        Scene.setDay(e.r); break;
      case 'auction':
        Scene.highlight(e.sq); break;
      case 'win':
        Snd.win(); Scene.confetti(); break;
    }
  }
  function showDice(d) {
    var el = $('diceShow');
    var t = d[0] + ' + ' + d[1];
    if (d.length > 2) t += '  \u00b7  ' + (d[2] === 'R' ? 'Rickshaw' : d[2] === 'B' ? 'Bus' : d[2]);
    if (d[0] === d[1]) t += '  \u00b7  Doubles!';
    el.textContent = t; el.classList.remove('hide');
  }

  // ----- bots (host and local only) -----
  // zoom on the square a token stopped on and show everyone what it is
  function landing(p, sq, jailed) {
    var st = G.st, s = B[sq], pl = st.pl[p]; if (!pl) return Promise.resolve();
    Scene.focusSquare(sq); Scene.highlight(sq);
    var head = s.g ? K.GROUPS[s.g].color : s.t === 'qismat' ? '#f08a24' : s.t === 'khazana' ? '#2a7fd4' : '#0b4d34';
    var dark = s.g === 'yellow' || s.g === 'sky';
    var o = G.view && G.view[sq], line = '', sub = '';
    if (jailed) { line = 'Sent to jail'; sub = 'Roll doubles, pay ' + K.fmt(K.BAIL) + ' or use a card to get out.'; }
    else if (s.price) {
      if (!o) { line = 'For sale \u00b7 ' + K.fmt(s.price); sub = s.t === 'prop' ? 'Base rent ' + K.fmt(s.rent[0]) : s.t === 'station' ? 'Railway station' : 'Utility'; }
      else if (o.o === p) { line = 'Already owned by ' + pl.n; sub = o.h ? (o.h === 5 ? 'Hotel' : o.h + ' house' + (o.h > 1 ? 's' : '')) : ''; }
      else if (o.m) { line = 'Owned by ' + st.pl[o.o].n; sub = 'Mortgaged \u2014 no rent'; }
      else { var sum = st.dice ? st.dice[0] + st.dice[1] : 7; line = 'Owned by ' + st.pl[o.o].n; sub = 'Rent ' + K.fmt(E.rentFor({ own: G.view, pl: st.pl }, sq, sum)); }
    }
    else if (s.t === 'tax') { line = 'Pay ' + K.fmt(s.amt); }
    else if (s.t === 'qismat' || s.t === 'khazana') { line = 'Draw a ' + (s.t === 'qismat' ? 'Qismat' : 'Khazana') + ' card'; }
    else if (s.t === 'start') { line = 'Collect your salary'; }
    else if (s.t === 'jail') { line = pl.jail ? 'In jail' : 'Just visiting'; }
    else if (s.t === 'dhaba') { line = st.set.rules.jackpot && st.pot ? 'Jackpot ' + K.fmt(st.pot) : 'Free rest stop'; }
    else if (s.t === 'gotojail') { line = 'Go to jail!'; }
    var c = $('landCard');
    c.innerHTML = '<div class="lc" style="--pc:' + K.COLORS[pl.c] + '"><div class="h" style="background:' + head + ';color:' + (dark ? '#111' : '#fff') + '">' + esc(s.name) + (s.city ? '<small>' + esc(s.city) + '</small>' : '') + '</div>' +
      '<div class="b"><div class="who">' + esc(pl.n) + ' landed here</div><div class="ln">' + esc(line) + '</div>' + (sub ? '<div class="sb">' + esc(sub) + '</div>' : '') + '</div></div>';
    c.classList.remove('hide');
    return sleep(fast() ? 1000 : 2000).then(function () { c.classList.add('hide'); });
  }
  function banner(text, color) {
    var b = $('banner'); b.innerHTML = ''; var s = document.createElement('span'); s.textContent = text; s.style.setProperty('--bc', color || '#0b4d34');
    b.appendChild(s); b.classList.remove('hide'); clearTimeout(G.banT); G.banT = setTimeout(function () { b.classList.add('hide'); }, 1600);
  }
  function deedFly(sq, p) {
    var s = B[sq], col = s.g ? K.GROUPS[s.g].color : '#0b4d34', dark = s.g === 'yellow' || s.g === 'sky';
    var d = $('deedFly');
    d.innerHTML = '<div class="d"><div class="h" style="background:' + col + ';color:' + (dark ? '#111' : '#fff') + '">' + esc(s.name) + '</div><div class="b"><div class="sold">SOLD</div><div>to ' + esc(G.st.pl[p].n) + '</div><div class="note" style="color:#555">' + K.fmt(s.price) + '</div></div></div>';
    d.classList.remove('hide'); clearTimeout(G.deedT); G.deedT = setTimeout(function () { d.classList.add('hide'); }, 1950);
  }
  function scheduleBot() {
    if (G.mode !== 'local' || !G.st || G.st.phase === 'over' || G.animating) return;
    clearTimeout(G.botTimer);
    var a = E.actor(G.st);
    if (a < 0 || !G.st.pl[a].bot) return;
    G.botTimer = setTimeout(function () {
      if (G.animating || !G.st) return;
      var who = E.actor(G.st); if (who < 0 || !G.st.pl[who].bot) return;
      var act = K.AI.act(G.st), r = act ? E.apply(G.st, who, act) : { ok: false };
      if (!r.ok) {
        var tries = [{ t: 'end' }, { t: 'roll' }, { t: 'decline' }, { t: 'pass' }, { t: 'reject' }, { t: 'payDebt' }, { t: 'bankrupt' }, { t: 'bus', i: 2 }, { t: 'triple', sq: 0 }];
        for (var i = 0; i < tries.length && !r.ok; i++) r = E.apply(G.st, who, tries[i]);
      }
      afterApply();
    }, fast() ? 250 : 650);
  }

  // ================= RENDER =================
  function renderAll() { if (!G.st) return; renderTop(); renderPlayers(); renderBar(); renderModals(); }
  function renderTop() {
    var st = G.st;
    $('roundPill').textContent = 'Round ' + st.round + (st.set.turnLimit ? ' of ' + st.set.turnLimit : '');
    $('potPill').textContent = st.set.rules.jackpot ? 'Jackpot ' + K.fmt(st.pot) : '';
    $('sndBtn').textContent = Snd.on ? 'Sound on' : 'Sound off';
    $('speedBtn') && ($('speedBtn').textContent = prefs.fast ? 'Fast' : 'Normal speed');
  }
  function renderPlayers() {
    var st = G.st; if (!st) return;
    var act = E.actor(st);
    $('players').innerHTML = st.pl.map(function (p, i) {
      var props = E.propsOf(st, i);
      var chips = props.map(function (s) { var col = B[s].g ? K.GROUPS[B[s].g].color : B[s].t === 'station' ? '#333' : '#9aa'; return '<i style="background:' + col + '"' + (st.own[s].m ? ' class="m"' : '') + '></i>'; }).join('');
      var badges = '';
      if (p.out) badges += '<span class="badge">Bankrupt</span>';
      if (p.jail) badges += '<span class="badge j">In jail</span>';
      if (p.bot) badges += '<span class="badge">Bot</span>';
      if (p.free.length) badges += '<span class="badge">Jail card \u00d7' + p.free.length + '</span>';
      var offline = G.mode === 'online' && G.away && G.away[i] && !p.out;
      if (offline) badges += '<span class="badge off">Offline' + (G.awayDl && G.awayDl[i] ? ' <span class="cd" data-dl="' + G.awayDl[i] + '">' + clock(G.awayDl[i]) + '</span>' : '') + '</span>';
      if (G.mode === 'online' && p.cid === myCid) badges += '<span class="badge">You</span>';
      var auto = '';
      var vs = G.mode === 'online' && voiceOf(p.cid);
      if (vs) badges += '<span class="badge v' + (vs.mic ? '' : ' mute') + '" title="' + (vs.mic ? 'Mic on' : 'Mic off') + (vs.spk ? ', speaker on' : ', speaker off') + '"><span class="vi">' + (vs.mic ? VI.mic : VI.micOff) + (vs.spk ? VI.spk : VI.spkOff) + '</span></span>';
      return '<div class="pc' + (i === st.turn && st.phase !== 'over' ? ' turn' : '') + (p.out ? ' out' : '') + (G.talking && G.talking[p.cid] ? ' talk' : '') + '" id="pc' + i + '" style="--c:' + K.COLORS[p.c] + '">' +
        '<div class="nm">' + esc(p.n) + (i === act && st.phase !== 'over' ? ' \u25C0' : '') + '</div><div class="cash" data-i="' + i + '">' + K.fmt(G.cashShown && G.cashShown[i] !== undefined ? G.cashShown[i] : p.cash) + '</div>' +
        '<div class="meta">' + K.TOKENS[p.tk].name + ' \u00b7 ' + props.length + ' props ' + badges + auto + '</div>' +
        (chips ? '<div class="chips">' + chips + '</div>' : '') + '</div>';
    }).join('');
    countCash();
  }
  function countCash() {
    var st = G.st; if (!st) return;
    G.cashShown = G.cashShown || [];
    st.pl.forEach(function (p, i) {
      var from = G.cashShown[i] === undefined ? p.cash : G.cashShown[i], to = p.cash;
      if (from === to) { G.cashShown[i] = to; return; }
      var t0 = performance.now();
      (function step() {
        var k = Math.min(1, (performance.now() - t0) / 700), v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
        G.cashShown[i] = v;
        var el = document.querySelector('.cash[data-i="' + i + '"]'); if (el) el.textContent = K.fmt(v);
        if (k < 1 && G.st && G.st.pl[i] && G.st.pl[i].cash === to) requestAnimationFrame(step); else G.cashShown[i] = G.st && G.st.pl[i] ? (k < 1 ? v : to) : to;
      })();
    });
  }

  function floatCash(p, a) {
    var el = $('pc' + p); if (!el || !a) return;
    var f = document.createElement('div'); f.className = 'float';
    f.style.color = a > 0 ? '#7CFFB2' : '#ff8a8a'; f.textContent = (a > 0 ? '+' : '\u2212') + K.fmt(Math.abs(a)).replace('Rs ', 'Rs ');
    el.appendChild(f); setTimeout(function () { f.remove(); }, 1500);
  }
  function logLine(e) {
    var d = document.createElement('div'); d.textContent = e.t;
    var l = $('logList'); l.prepend(d);
    while (l.children.length > 120) l.lastChild.remove();
  }

  function clock(dl) { var t = Math.max(0, Math.ceil((dl - Date.now()) / 1000)); return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); }
  setInterval(function () { document.querySelectorAll('.cd[data-dl]').forEach(function (el) { el.textContent = clock(+el.dataset.dl); }); }, 1000);
  // an accidental Back press asks first instead of throwing you out of the game
  function inGame() { return !!(G.st && G.st.phase !== 'over' && !$('hud').classList.contains('hide')); }
  function armBack() { try { if (!history.state || !history.state.kbGame) history.pushState({ kbGame: 1 }, '', location.href); } catch (e) { } }
  window.addEventListener('popstate', function () {
    if (!inGame()) return;
    armBack();
    confirmBox('Leave this game?', G.mode === 'online' ? 'You will be out of the game and your property goes back to the bank.' : 'This game will end.', leave);
  });
  window.addEventListener('beforeunload', function (e) { if (inGame()) { e.preventDefault(); e.returnValue = ''; } });
  function btn(label, fn, cls, dis) { return { label: label, fn: fn, cls: cls, dis: dis }; }
  function renderBar() {
    var st = G.st; if (!st) return;
    var msg = '', acts = [];
    var act = E.actor(st), p = st.pl[st.turn], me = mine(act);
    var who = act >= 0 ? st.pl[act].n : '';
    var hl = -1;
    if (G.animating) msg = '\u2026';
    else if (G.waiting) msg = 'Sending\u2026';
    else if (st.phase === 'over') { msg = '<em>' + esc(st.winWhy) + '</em>'; acts.push(btn('Results', showWin)); }
    else if (standIn(act)) {
      msg = 'You were away, so a bot is playing for you.';
      acts.push(btn('Take back control', function () { G.sock.emit('reclaim'); }));
    }
    else if (G.mode === 'online' && act >= 0 && G.away && G.away[act] && G.awayDl && G.awayDl[act]) {
      msg = 'Waiting for <em>' + esc(who) + '</em> to reconnect\u2026 <span class="cd" data-dl="' + G.awayDl[act] + '">' + clock(G.awayDl[act]) + '</span> left';
    }
    else if (!me) {
      msg = st.phase === 'auction' ? auctionText(st) + ' \u2014 waiting for <em>' + esc(who) + '</em>' : st.phase === 'trade' ? esc(st.pl[st.pend.from].n) + ' offered a trade to <em>' + esc(who) + '</em>\u2026' : 'Waiting for <em>' + esc(who) + '</em>' + (st.pl[act] && st.pl[act].bot ? ' (bot thinking\u2026)' : '\u2026');
      if (st.phase === 'trade' && mine(st.pend.from)) acts.push(btn('Withdraw offer', function () { dispatch(st.pend.from, { t: 'cancel' }); }, 'alt'));
    } else {
      var you = G.mode === 'local' && st.pl.filter(function (q) { return !q.bot; }).length > 1 ? esc(st.pl[act].n) + ', ' : '';
      switch (st.phase) {
        case 'roll':
          if (p.jail) {
            msg = you + 'you are in jail (try ' + (p.jt + 1) + ' of 3). Roll doubles, pay bail or use a card.';
            acts.push(btn('Roll for doubles', function () { dispatch(act, { t: 'roll' }); }));
            acts.push(btn('Pay ' + K.fmt(K.BAIL), function () { dispatch(act, { t: 'bail' }); }, 'alt', p.cash < K.BAIL));
            if (p.free.length) acts.push(btn('Use jail card', function () { dispatch(act, { t: 'useFree' }); }, 'alt'));
          } else {
            msg = you + (st.dbl ? 'doubles! Roll again.' : 'your turn. Roll the dice!');
            acts.push(btn('Roll dice', function () { dispatch(act, { t: 'roll' }); }, 'big'));
          }
          acts.push(btn('Manage', function () { openManage(act); }, 'alt'));
          acts.push(btn('Trade', function () { openTrade(act); }, 'alt'));
          break;
        case 'buy':
          var sq = st.pend.sq; hl = sq;
          msg = 'Buy <em>' + esc(B[sq].name) + '</em> for ' + K.fmt(B[sq].price) + '? You have ' + K.fmt(p.cash) + '.';
          acts.push(btn('Buy ' + K.fmt(B[sq].price), function () { dispatch(act, { t: 'buy' }); }, '', p.cash < B[sq].price));
          if (!st.set.rules.noAuction) acts.push(btn('Auction it', function () { dispatch(act, { t: 'decline' }); }, 'alt'));
          acts.push(btn(st.dbl ? 'Skip (roll again)' : 'End turn', function () { dispatch(act, { t: 'skip' }); }, 'alt'));
          acts.push(btn('Card', function () { openDeed(sq); }, 'alt'));
          if (p.cash < B[sq].price) acts.push(btn('Raise cash', function () { openManage(act); }, 'alt'));
          break;
        case 'auction':
          var a = st.pend; hl = a.sq;
          msg = auctionText(st) + ' \u2014 <em>' + esc(who) + '</em>, your bid.';
          [10, 50, 100].forEach(function (inc) { var v = a.hi + inc; acts.push(btn('Bid ' + K.fmt(v), function () { dispatch(act, { t: 'bid', a: v }); }, '', v > st.pl[act].cash)); });
          acts.push(btn('Custom bid', function () { customBid(act); }, 'alt'));
          acts.push(btn('Drop out', function () { dispatch(act, { t: 'pass' }); }, 'red'));
          break;
        case 'bus':
          var o = st.pend.opts;
          msg = you + 'the Bus! Move by one die or both.';
          o.forEach(function (n, i) { acts.push(btn('Move ' + n + ' \u2192 ' + B[(p.pos + n) % 40].name, function () { dispatch(act, { t: 'bus', i: i }); })); });
          break;
        case 'triple':
          msg = you + 'triples! <em>Click any square on the board</em> to go there.';
          break;
        case 'debt':
          var d = st.pend;
          msg = you + 'you owe <em>' + K.fmt(d.total) + '</em> and have ' + K.fmt(p.cash) + '. Sell buildings or mortgage property to raise cash.';
          acts.push(btn('Manage property', function () { openManage(act); }));
          acts.push(btn('Pay ' + K.fmt(d.total), function () { dispatch(act, { t: 'payDebt' }); }, 'alt', p.cash < d.total));
          acts.push(btn('Declare bankruptcy', function () { confirmBox('Declare bankruptcy?', 'You will leave the game and your property goes to ' + (typeof d.to === 'number' && d.to >= 0 ? st.pl[d.to].n : 'the bank') + '.', function () { dispatch(act, { t: 'bankrupt' }); }); }, 'red'));
          break;
        case 'done':
          msg = you + 'build, trade, or end your turn.';
          acts.push(btn('End turn', function () { dispatch(act, { t: 'end' }); }, 'big'));
          acts.push(btn('Manage', function () { openManage(act); }, 'alt'));
          acts.push(btn('Trade', function () { openTrade(act); }, 'alt'));
          break;
        case 'trade':
          msg = esc(st.pl[st.pend.from].n) + ' offered <em>' + esc(who) + '</em> a trade.';
          acts.push(btn('Review offer', function () { G.shownTrade = 0; renderModals(); }));
          break;
      }
    }
    Scene.highlight(G.animating ? -1 : hl);
    if (msg && msg[0] !== '<') msg = msg[0].toUpperCase() + msg.slice(1);
    $('msg').innerHTML = msg;
    var box = $('acts'); box.innerHTML = '';
    if (!G.animating && !G.waiting) acts.forEach(function (b) {
      var el = document.createElement('button'); el.textContent = b.label; if (b.cls) el.className = b.cls; el.disabled = !!b.dis;
      el.onclick = b.fn; box.appendChild(el);
    });
  }
  function auctionText(st) {
    var a = st.pend;
    return 'Auction: <em>' + esc(B[a.sq].name) + '</em> \u00b7 ' + (a.lead >= 0 ? 'top bid ' + K.fmt(a.hi) + ' by ' + esc(st.pl[a.lead].n) : 'no bids yet');
  }
  function customBid(seat) {
    var a = G.st.pend, min = a.hi + 1;
    modal('Your bid', '<p>Highest bid: ' + K.fmt(a.hi) + '. You have ' + K.fmt(G.st.pl[seat].cash) + '.</p><input type="number" id="cb" min="' + min + '" value="' + (a.hi + 25) + '" style="width:100%;border:1px solid #ccc">',
      [{ label: 'Bid', fn: function () { var v = +$('cb').value; closeModal(); dispatch(seat, { t: 'bid', a: v }); } }]);
  }

  // ================= MODALS =================
  var modalRefresh = null;
  function modal(title, body, buttons, opts) {
    opts = opts || {};
    var m = $('modals');
    m.innerHTML = '<div class="modal" id="mbg"><div class="mbox' + (opts.wide ? ' wide' : '') + '" role="dialog" aria-label="' + esc(title) + '"><div class="mhead"' + (opts.color ? ' style="background:' + opts.color + ';color:' + (opts.dark ? '#111' : '#fff') + '"' : '') + '><h2>' + title + '</h2>' + (opts.noClose ? '' : '<button class="x" id="mx">Close</button>') + '</div><div class="mbody">' + body + '</div><div class="mfoot" id="mfoot"></div></div></div>';
    (buttons || []).forEach(function (b) { var el = document.createElement('button'); el.textContent = b.label; if (b.cls) el.className = b.cls; el.disabled = !!b.dis; el.onclick = b.fn; $('mfoot').appendChild(el); });
    if (!opts.noClose) { $('mx').onclick = closeModal; $('mbg').addEventListener('click', function (e) { if (e.target.id === 'mbg') closeModal(); }); }
    modalRefresh = opts.refresh || null;
  }
  function closeModal() { $('modals').innerHTML = ''; modalRefresh = null; }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && modalRefresh !== 'lock') closeModal(); });
  function confirmBox(title, text, ok) { modal(title, '<p>' + esc(text) + '</p>', [{ label: 'Cancel', cls: 'alt', fn: closeModal }, { label: 'Yes', cls: 'red', fn: function () { closeModal(); ok(); } }]); }

  function renderModals() {
    var st = G.st; if (!st) return;
    if (st.phase === 'over' && !G.shownWin && !G.animating) { G.shownWin = true; showWin(); return; }
    if (st.phase === 'trade' && mine(st.pend.to) && !G.animating && G.shownTrade !== st.eid) { G.shownTrade = st.eid; showTradeOffer(); return; }
    if (typeof modalRefresh === 'function') modalRefresh();
  }

  // ----- deed -----
  function openDeed(sq) {
    var st = G.st, s = B[sq];
    var o = st && st.own[sq];
    var body = '', color = '#0b4d34', dark = false;
    if (s.t === 'prop') {
      color = K.GROUPS[s.g].color; dark = s.g === 'yellow' || s.g === 'sky';
      var lvl = o ? (o.h || (E.ownsGroup(st, o.o, s.g) ? -1 : 0)) : null;
      var rows = [['Rent', s.rent[0]], ['Rent with full colour set', s.rent[0] * 2], ['With 1 house', s.rent[1]], ['With 2 houses', s.rent[2]], ['With 3 houses', s.rent[3]], ['With 4 houses', s.rent[4]], ['With a hotel', s.rent[5]]];
      var curRow = lvl === null ? -1 : lvl === -1 ? 1 : lvl === 0 ? 0 : lvl + 1;
      body += '<div class="deedtop">' + esc(s.city) + ' \u00b7 ' + K.GROUPS[s.g].name + ' set</div>';
      body += '<table class="rent">' + rows.map(function (r, i) { return '<tr' + (i === curRow ? ' class="cur"' : '') + '><td>' + r[0] + '</td><td>' + K.fmt(r[1]) + '</td></tr>'; }).join('') + '</table>';
      body += '<p>Houses cost ' + K.fmt(K.GROUPS[s.g].house) + ' each (hotel = 4 houses + 1). Mortgage value ' + K.fmt(s.price / 2) + '.</p>';
    } else if (s.t === 'station') {
      body += '<table class="rent">' + [1, 2, 3, 4].map(function (n) { return '<tr><td>Rent if ' + n + ' station' + (n > 1 ? 's are' : ' is') + ' owned</td><td>' + K.fmt(K.STATION_RENT[n]) + '</td></tr>'; }).join('') + '</table><p>Mortgage value ' + K.fmt(s.price / 2) + '.</p>';
    } else if (s.t === 'util') {
      body += '<p>If one utility is owned, rent is <b>4 \u00d7</b> the dice roll. If both are owned, rent is <b>10 \u00d7</b> the dice roll.</p><p>Mortgage value ' + K.fmt(s.price / 2) + '.</p>';
    } else {
      var info = { start: 'Collect Rs 200 every time you pass START.' + (st && st.set.rules.doubleGo ? ' Land exactly on it for Rs 400.' : ''), jail: 'Just visiting, unless you were sent here. To leave jail: roll doubles, pay Rs 50, or use a Get Out of Jail Free card. After three failed tries you must pay.', dhaba: st && st.set.rules.jackpot ? 'Land here to collect the jackpot: ' + K.fmt(st.pot) + '.' : 'A free rest stop. Nothing happens here.', gotojail: 'Go straight to jail. Do not pass START, do not collect Rs 200.', tax: 'Pay ' + K.fmt(s.amt) + ' to the bank.', qismat: 'Draw a Qismat card: travel, fines, fortune and surprises.', khazana: 'Draw a Khazana card: mostly money in or out.' };
      body = '<p>' + info[s.t] + '</p>';
    }
    if (o) body += '<p><b>Owner:</b> ' + esc(st.pl[o.o].n) + (o.m ? ' (mortgaged)' : '') + (o.h ? ' \u00b7 ' + (o.h === 5 ? 'hotel' : o.h + ' house' + (o.h > 1 ? 's' : '')) : '') + '</p>';
    else if (s.price) body += '<p><b>For sale:</b> ' + K.fmt(s.price) + '</p>';
    var btns = [];
    if (o && st && st.turn === o.o && mine(o.o)) btns.push({ label: 'Manage', fn: function () { openManage(o.o); } });
    modal(esc(s.name), body, btns, { color: color, dark: dark });
  }

  // ----- manage -----
  function openManage(seat) {
    function draw() {
      var st = G.st; if (!st) return;
      var props = E.propsOf(st, seat), p = st.pl[seat];
      var canAct = st.turn === seat && ['roll', 'done', 'buy', 'debt'].indexOf(st.phase) >= 0 && !G.animating;
      var body = '<p>Cash: <b>' + K.fmt(p.cash) + '</b>' + (st.phase === 'debt' ? ' \u00b7 You owe <b>' + K.fmt(st.pend.total) + '</b>' : '') + '</p>';
      if (!props.length) body += '<p>You don\u2019t own any property yet.</p>';
      var order = props.slice().sort(function (a, b) { return a - b; });
      body += order.map(function (s) {
        var o = st.own[s], sd = B[s];
        var col = sd.g ? K.GROUPS[sd.g].color : sd.t === 'station' ? '#333' : '#9aa';
        var lvl = o.m ? 'Mortgaged' : sd.t === 'prop' ? (o.h === 5 ? 'Hotel' : o.h ? o.h + ' house' + (o.h > 1 ? 's' : '') : E.ownsGroup(st, seat, sd.g) ? 'Full set, no houses' : 'No set yet') : sd.t === 'station' ? E.countType(st, seat, 'station') + ' of 4 stations' : E.countType(st, seat, 'util') + ' of 2 utilities';
        var b = '';
        if (canAct) {
          if (sd.t === 'prop' && st.phase !== 'debt') b += '<button data-a="build" data-s="' + s + '"' + (E.canBuild(st, seat, s) ? '' : ' disabled') + '>+ ' + (o.h === 4 ? 'Hotel' : 'House') + ' ' + K.fmt(K.GROUPS[sd.g].house) + '</button>';
          if (sd.t === 'prop' && o.h) b += '<button class="alt" data-a="sell" data-s="' + s + '"' + (E.canSell(st, seat, s) ? '' : ' disabled') + '>Sell +' + K.fmt(K.GROUPS[sd.g].house / 2) + '</button>';
          if (!o.m) b += '<button class="alt" data-a="mortgage" data-s="' + s + '"' + (E.canMortgage(st, seat, s) ? '' : ' disabled') + '>Mortgage +' + K.fmt(sd.price / 2) + '</button>';
          else if (st.phase !== 'debt') b += '<button class="alt" data-a="unmortgage" data-s="' + s + '"' + (E.canUnmortgage(st, seat, s) ? '' : ' disabled') + '>Unmortgage ' + K.fmt(E.unmortgageCost(s)) + '</button>';
        }
        return '<div class="mrow"><span class="sw" style="background:' + col + '"></span><div><b>' + esc(sd.name) + '</b><small>' + lvl + '</small></div><div class="bt">' + b + '</div></div>';
      }).join('');
      if (!canAct) body += '<p class="note" style="color:#666">You can build, sell and mortgage on your own turn.</p>';
      body += '<p class="note" style="color:#666">Build evenly across a colour set' + (st.set.rules.evenOff ? ' (house rule off)' : '') + '. Bank stock: ' + st.houses + ' houses, ' + st.hotels + ' hotels.</p>';
      modal('Your property', body, [], { wide: true, refresh: draw });
      $('modals').querySelector('.mbody').addEventListener('click', function (e) {
        var a = e.target.dataset.a; if (!a) return;
        dispatch(seat, { t: a, sq: +e.target.dataset.s });
        if (G.mode !== 'guest') draw();
      });
    }
    draw();
  }

  // ----- trade -----
  function openTrade(seat) {
    var st = G.st;
    var others = st.pl.map(function (p, i) { return i; }).filter(function (i) { return i !== seat && !st.pl[i].out; });
    if (!others.length) return toast('No one to trade with.');
    var to = others[0];
    function side(p, key) {
      var props = E.propsOf(st, p);
      var html = props.map(function (s) {
        var blocked = B[s].g && E.groupHasBuildings(st, B[s].g);
        return '<label><input type="checkbox" data-k="' + key + '" value="' + s + '"' + (blocked ? ' disabled' : '') + '><span class="sw" style="display:inline-block;width:10px;height:14px;border-radius:2px;background:' + (B[s].g ? K.GROUPS[B[s].g].color : '#555') + '"></span>' + esc(B[s].name) + (st.own[s].m ? ' (mortgaged)' : '') + (blocked ? ' (has buildings)' : '') + '</label>';
      }).join('') || '<p class="note" style="color:#666">No property</p>';
      html += '<div class="lbl" style="color:#555">Cash (max ' + K.fmt(st.pl[p].cash) + ')</div><input type="number" min="0" max="' + st.pl[p].cash + '" value="0" id="c-' + key + '">';
      if (st.pl[p].free.length) html += '<label><input type="checkbox" id="j-' + key + '"> Get Out of Jail Free card</label>';
      return html;
    }
    function draw() {
      var body = '<div class="row" style="margin-bottom:10px">Trade with <select id="tTo">' + others.map(function (i) { return '<option value="' + i + '"' + (i === to ? ' selected' : '') + '>' + esc(st.pl[i].n) + '</option>'; }).join('') + '</select></div>' +
        '<div class="tcols"><div class="tcol"><h3>You give</h3>' + side(seat, 'give') + '</div><div class="tcol"><h3>You get from ' + esc(st.pl[to].n) + '</h3>' + side(to, 'get') + '</div></div>';
      modal('Propose a trade', body, [{ label: 'Cancel', cls: 'alt', fn: closeModal }, { label: 'Send offer', fn: send }], { wide: true });
      $('tTo').onchange = function () { to = +this.value; draw(); };
    }
    function pick(key) {
      var ps = Array.prototype.map.call(document.querySelectorAll('input[data-k="' + key + '"]:checked'), function (i) { return +i.value; });
      var j = $('j-' + key) && $('j-' + key).checked ? 1 : 0;
      return { c: Math.max(0, Math.floor(+$('c-' + key).value || 0)), ps: ps, j: j };
    }
    function send() { var a = { t: 'propose', to: to, give: pick('give'), get: pick('get') }; closeModal(); dispatch(seat, a); }
    draw();
  }
  function describeSide(st, side) {
    var bits = side.ps.map(function (s) { return '<span style="display:inline-block;width:10px;height:12px;border-radius:2px;background:' + (B[s].g ? K.GROUPS[B[s].g].color : '#555') + '"></span> ' + esc(B[s].name); });
    if (side.c) bits.push(K.fmt(side.c));
    if (side.j) bits.push('Get Out of Jail Free card');
    return bits.length ? bits.join('<br>') : 'Nothing';
  }
  function showTradeOffer() {
    var st = G.st, t = st.pend;
    var body = '<div class="tcols"><div class="tcol"><h3>' + esc(st.pl[t.from].n) + ' gives you</h3><p>' + describeSide(st, t.give) + '</p></div><div class="tcol"><h3>You give</h3><p>' + describeSide(st, t.get) + '</p></div></div>';
    modal('Trade offer for ' + esc(st.pl[t.to].n), body, [
      { label: 'Reject', cls: 'red', fn: function () { closeModal(); dispatch(t.to, { t: 'reject' }); } },
      { label: 'Accept', fn: function () { closeModal(); dispatch(t.to, { t: 'accept' }); } }
    ], { wide: true });
  }

  // ----- cards -----
  function showCard(e) {
    var c = K.CARDS[e.d][e.c], q = e.d === 'qismat';
    var who = G.st.pl[e.p] ? G.st.pl[e.p].n : '';
    return new Promise(function (res) {
      var m = $('modals');
      var prev = m.innerHTML;
      var wrap = document.createElement('div'); wrap.className = 'modal'; wrap.style.background = 'rgba(3,20,14,.35)';
      wrap.innerHTML = '<div class="cardbig" style="background:' + (q ? '#f08a24' : '#2a7fd4') + '"><div class="deedtop">' + esc(who) + ' draws</div><h2>' + (q ? 'QISMAT ?' : 'KHAZANA \u25C6') + '</h2><p>' + esc(c.text) + '</p><button class="alt" style="background:#fff;color:#111">OK</button></div>';
      document.body.appendChild(wrap);
      var done = false;
      function close() { if (done) return; done = true; wrap.remove(); res(); }
      wrap.querySelector('button').onclick = close;
      setTimeout(close, fast() ? 1600 : 3200);
    });
  }

  // ----- win -----
  function showWin() {
    var st = G.st;
    var rank = st.pl.map(function (p, i) { return { i: i, w: E.netWorth(st, i), out: p.out }; }).sort(function (a, b) { return (a.i === st.win ? -1 : b.i === st.win ? 1 : 0) || b.w - a.w; });
    var body = '<p style="font-size:18px;font-weight:700">' + esc(st.winWhy) + '</p>' + rank.map(function (r, k) {
      return '<div class="rank"><b>' + (k + 1) + '</b><span><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:' + K.COLORS[st.pl[r.i].c] + '"></span> ' + esc(st.pl[r.i].n) + (r.out ? ' (bankrupt)' : '') + '</span><b>' + K.fmt(r.w) + '</b></div>';
    }).join('');
    var btns = [{ label: 'Back to lobby', cls: 'alt', fn: function () { closeModal(); leave(); } }];
    if (G.mode === 'local') btns.push({ label: 'Play again', fn: function () { closeModal(); rematch(); } });
    else if (G.room && G.room.host === myCid) btns.push({ label: 'Play again', fn: function () { closeModal(); G.sock.emit('rematch', {}, function (r) { if (!r.ok) toast(r.err); }); } });
    else btns.push({ label: 'Close', fn: closeModal });
    modal('<span style="color:#f3cc2f">\u2605</span> ' + esc(st.pl[st.win] ? st.pl[st.win].n : '') + ' wins!', body, btns);
  }
  function rematch() {
    var st = G.st;
    var pl = st.pl.map(function (p, i) { return { name: p.n, token: p.tk, color: p.c, bot: p.bot, cid: p.cid }; });
    var set = st.set;
    G.st = null; G.lastEv = 0;
    startGame(E.newGame(set, pl, (Math.random() * 1e9) | 0));
  }

  function leave() {
    clearTimeout(G.botTimer);
    if (K.Voice.on) K.Voice.leave();
    if (G.mode === 'online') leaveRoom(false);
    G.mode = null; G.st = null; G.queue = []; G.animating = false;
    renderRejoin();
    Scene.clearBoard(); Scene.setActive(-1); Scene.setSpin(true);
    $('hud').classList.add('hide'); $('lobby').classList.remove('hide'); closeModal();
    showTab(G.tab);
  }

  // ----- rules -----
  function showRules() {
    var st = G.st;
    var body = '<p><b>Goal:</b> ' + (st ? esc(K.MODES[st.set.mode].desc) : 'Be the last player standing.') + (st ? '<br><span class="note" style="color:#555">This game: ' + esc(settingsText(st.set)) + '</span>' : '') + '</p>' +
      '<p><b>Your turn:</b> roll two dice and move. Doubles let you roll again, but three doubles in a row sends you to jail. Passing START pays Rs 200.</p>' +
      '<p><b>Property:</b> land on an unowned street, station or utility to buy it. If you pass, it goes to auction for everyone. Owners collect rent; owning a full colour set doubles the base rent.</p>' +
      '<p><b>Building:</b> with a full colour set, build houses evenly (up to 4) and then a hotel. Rent climbs steeply.</p>' +
      '<p><b>Short on cash?</b> Sell buildings back at half price or mortgage property for half its price. Lifting a mortgage costs 10% extra. If you still can\u2019t pay, you\u2019re bankrupt.</p>' +
      '<p><b>Speed die:</b> numbers add to your move. Rickshaw: move, then ride on to the next unowned property. Bus: pick one die or both. Triples: go anywhere.</p>' +
      '<p><b>Trading:</b> on your turn, use Trade to swap property, cash and jail cards.</p>' +
      '<p><b>End turn:</b> after you move you can always end your turn without buying. The property stays with the bank.</p>' +
      '<p><b>Lost connection?</b> In online games, if your internet drops or you close the app by mistake, you have 2 minutes to come back: open the game again and you return to your seat. If it is your turn, the others wait for you. After 2 minutes you are out and your property goes back to the bank. Pressing Leave takes you out of the game straight away.</p>' +
      '<p><b>Voice chat:</b> in online games use the Mic button to talk and the Speaker button to hear others. Each one turns on and off by itself. A player\u2019s card glows green while they talk.</p>' +
      '<p><b>Controls:</b> drag to rotate the board, scroll to zoom, click any square for its card.</p>';
    modal('How to play', body, []);
  }

  // ----- misc UI -----
  function toast(t) {
    var d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 2700);
  }
  $('rulesBtn').onclick = showRules;
  $('camBtn').onclick = function () { Scene.resetView(); };
  // phones play upright; the installed app on Android stays in portrait (iPhone: use the phone's rotation lock)
  function isPhone() { return Math.min(screen.width, screen.height) < 600 && matchMedia('(pointer:coarse)').matches; }
  function lockPortrait() {
    if (!isPhone()) return;
    try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('portrait').catch(function () { }); } catch (e) { }
  }
  $('sndBtn').onclick = function () { Snd.toggle(); renderTop(); };
  $('quitBtn').onclick = function () { confirmBox('Leave this game?', G.mode === 'online' ? 'You will be out of the game and your property goes back to the bank. (If you only lose connection or close the app by mistake, you have 2 minutes to come back.)' : 'You will go back to the lobby.', leave); };
  $('hubBtn').onclick = function () { if (G.st && G.st.phase !== 'over' && G.mode === 'online') confirmBox('Leave this game?', 'You will be out of the game and your property goes back to the bank.', function () { leave(); location.href = '/'; }); else location.href = '/'; };
  // ----- admin tools -----
  $('adminBtn').onclick = function () {
    if (G.mode !== 'online' || !G.sock || !G.roomCode) return toast('Admin tools work in online rooms.');
    var st = G.st, seats = (G.room && G.room.seats) || [];
    var opts = seats.map(function (s, i) { return '<option value="' + i + '">' + esc(s.name) + (s.bot ? ' (bot)' : '') + '</option>'; }).join('');
    var dsel = function (id) { var o = ''; for (var v = 1; v <= 6; v++) o += '<option>' + v + '</option>'; return '<select id="' + id + '">' + o + '</select>'; };
    var body = '<p style="margin-top:0">Room ' + esc(G.roomCode) + '. Everything here takes effect at once.</p>' +
      '<div class="lbl">Player</div><select id="adSeat" style="width:100%">' + opts + '</select>' +
      '<div class="lbl">Their next roll</div><div class="row">' + dsel('adD1') + dsel('adD2') + '<button class="alt" data-ad="dice">Set roll</button></div>' +
      '<div class="lbl">Lucky roll (every roll until you switch it off)</div><div class="row">' + dsel('adL1') + dsel('adL2') + '<button class="alt" data-ad="lucky">Switch on</button><button class="alt" data-ad="luckyoff">Switch off</button></div>' +
      '<div class="lbl">Money</div><div class="row"><input id="adAmt" type="number" value="500" style="width:120px"><button class="alt" data-ad="cash">Give</button><button class="alt" data-ad="take">Take</button></div>' +
      '<div class="lbl">Turn</div><div class="row"><button class="alt" data-ad="auto">Play this move for them</button><button class="alt" data-ad="bot">Bot on/off for player</button></div>' +
      '<div class="lbl">Room</div><div class="row"><button class="alt" data-ad="host">Make host</button><button class="alt" data-ad="kick">Remove player</button><button class="alt" data-ad="end">End game</button><button class="red" data-ad="close">Close room</button></div>' +
      '<div class="lbl">Message to everyone</div><div class="row"><input id="adSay" maxlength="160" style="flex:1" placeholder="Type a message"><button class="alt" data-ad="say">Send</button></div>';
    modal('Admin tools', body, [{ label: 'Done', fn: closeModal }]);
    $('modals').querySelector('.mbody').addEventListener('click', function (e) {
      var b = e.target.closest('[data-ad]'); if (!b) return;
      var op = b.dataset.ad, seat = +$('adSeat').value, m = { op: op, seat: seat };
      if (op === 'dice') m.v = [+$('adD1').value, +$('adD2').value];
      if (op === 'lucky') m.v = [+$('adL1').value, +$('adL2').value];
      if (op === 'luckyoff') { m.op = 'lucky'; m.v = 'off'; }
      if (op === 'cash' || op === 'take') { m.op = 'cash'; m.amt = (+$('adAmt').value || 0) * (op === 'take' ? -1 : 1); }
      if (op === 'say') m.text = $('adSay').value;
      if (op === 'close' && !confirm('Close this room for everyone?')) return;
      G.sock.emit('admin', m, function (r) { toast(r && r.ok ? 'Done.' : (r && r.err) || 'That didn\u2019t work.'); });
    });
  };
  $('rejoinBtn').onclick = function () { var a = activeGame(); if (a && G.sock) { lobErr(''); showTab('online'); joinRoom(a.code, false); } };
  $('rejoinForget').onclick = function () { setActive(null); renderRejoin(); };
  // ----- small-screen menu and chat sheet -----
  function closeMenu() { $('topActions').classList.remove('open'); $('menuBtn').setAttribute('aria-expanded', 'false'); }
  $('menuBtn').onclick = function (e) {
    e.stopPropagation();
    var open = !$('topActions').classList.contains('open');
    $('topActions').classList.toggle('open', open); this.setAttribute('aria-expanded', open ? 'true' : 'false');
  };
  $('topActions').addEventListener('click', function (e) { if (e.target.tagName === 'BUTTON') closeMenu(); });
  document.addEventListener('pointerdown', function (e) { if (!$('top').contains(e.target)) closeMenu(); });
  function setChat(open) {
    $('log').classList.toggle('open', open); $('chatBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { $('chatDot').classList.add('hide'); }
  }
  $('chatBtn').onclick = function () { setChat(!$('log').classList.contains('open')); };
  $('log').querySelector('h3').addEventListener('click', function (e) { if (window.innerWidth <= 900 && e.target.id !== 'logMin') setChat(false); });
  // keep floating messages above the action bar
  var barRO = new ResizeObserver(function () { document.documentElement.style.setProperty('--barH', $('bar').offsetHeight + 'px'); });
  barRO.observe($('bar'));
  function logBtnLabel() { $('logMin').textContent = window.innerWidth <= 900 ? 'Close' : ($('log').classList.contains('min') ? 'Show' : 'Hide'); }
  window.addEventListener('resize', logBtnLabel); logBtnLabel();
  $('logMin').onclick = function () {
    if (window.innerWidth <= 900) { setChat(false); return; } $('log').classList.toggle('min'); this.textContent = $('log').classList.contains('min') ? 'Show' : 'Hide'; };
  (function () {
    var b = document.createElement('button'); b.className = 'tb'; b.id = 'speedBtn';
    b.onclick = function () { prefs.fast = !prefs.fast; try { localStorage.setItem('kb-fast', prefs.fast ? '1' : '0'); } catch (e) { } renderTop(); };
    $('topActions').insertBefore(b, $('sndBtn'));
  })();

  // ================= INSTALL AS AN APP =================
  var installEvt = null;
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) || navigator.standalone === true;
  var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function showInstall(on) { ['installBtn', 'installBtn2'].forEach(function (id) { $(id).classList.toggle('hide', !on); }); }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; if (!standalone) showInstall(true); });
  window.addEventListener('appinstalled', function () { installEvt = null; showInstall(false); toast('Desi Tycoon is installed. Open it from your home screen or apps.'); });
  if (!standalone && isIOS) showInstall(true);
  function doInstall() {
    if (installEvt) {
      installEvt.prompt();
      installEvt.userChoice.then(function (c) { if (c.outcome === 'accepted') showInstall(false); installEvt = null; });
      return;
    }
    var steps = isIOS
      ? '<ol style="padding-left:20px;line-height:1.7"><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (the square with an arrow).</li><li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol><p>Desi Tycoon then opens full screen from its own icon, like any app.</p>'
      : '<ol style="padding-left:20px;line-height:1.7"><li>Open this page in <b>Chrome</b> or <b>Edge</b>.</li><li>Open the browser menu (\u22ee).</li><li>Choose <b>Install app</b> or <b>Add to Home screen</b>.</li></ol><p>Desi Tycoon then opens full screen from its own icon, like any app.</p>';
    modal('Install Desi Tycoon', steps, [{ label: 'OK', fn: closeModal }]);
  }
  $('installBtn').onclick = doInstall; $('installBtn2').onclick = doInstall;
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function (e) { console.warn('service worker', e); }); });
  }

  // ================= BOOT =================
  function boot() {
    renderLocalSeats(); modeUI();
    if (standalone) lockPortrait();
    var hashCode = (location.hash || '').replace('#', '').toUpperCase();
    if (/^[A-Z0-9]{5}$/.test(hashCode)) { $('oCode').value = hashCode; try { if (!sessionStorage.getItem('kb-room')) lobErr('You were invited to room ' + hashCode + '. Type your name and press Join.'); } catch (e) { } }
    showTab(/^https?:$/.test(location.protocol) ? 'online' : 'local');
    renderRejoin();
    K.Adda.gate().then(function (u) {
      if (!u) { lobErr('You are offline. Connect to the internet to play online.'); return; }
      G.user = u; myCid = u.id; $('oName').value = u.name;
      $('oAcct').innerHTML = K.Adda.avatar(u.name, u.pic, '#0e5f41', 36) + '<span>' + esc(u.name) + '</span>';
      if (u.admin) {
        $('adminBtn').classList.remove('hide');
        $('settingsBox').insertAdjacentHTML('beforeend', '<div class="row" style="margin-top:10px"><button type="button" class="alt" id="saveDefTy">Save as default for everyone</button><span style="font-size:13px;color:#a9cbbb">Admin: new rooms start with these rules.</span></div>');
        $('saveDefTy').onclick = function () {
          fetch('/api/admin/site', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ defaults: { tycoon: readSettings() } }) })
            .then(function (r) { return r.json(); }).then(function (r) { lobErr(''); toast(r.ok ? 'Saved. New Desi Tycoon rooms start with these rules.' : (r.err || 'Could not save.')); });
        };
      }
      fetch('/api/config').then(function (r) { return r.json(); }).then(function (c) {
        var site = (c && c.site) || {};
        if (Snd.setCustom) Snd.setCustom(site.sounds || {}, site.soundPack !== false);
        if (site.defaults && site.defaults.tycoon) { applySettingsToForm(site.defaults.tycoon); }
        if (!u.admin && site.pause && site.pause.on) { $('createBtn').disabled = true; lobErr(site.pause.text || 'Desi Adda is paused for a little while. Please come back later.'); }
        else if (!u.admin && site.games && site.games.tycoon === false) { $('createBtn').disabled = true; lobErr('Desi Tycoon is switched off right now.'); }
      }).catch(function () { });
      connect();
      var w = new URLSearchParams(location.search).get('watch');
      if (w && u.admin) G.watch = w.toUpperCase();
    });
    var stage = $('stage');
    var go = function () {
      try {
        Scene.init(stage, { low: prefs.low });
        Scene.setSpin(true);
        Scene.onPick = function (sq) {
          if (G.st && G.st.phase === 'triple' && mine(G.st.turn) && !G.animating) { dispatch(G.st.turn, { t: 'triple', sq: sq }); return; }
          if (G.st) openDeed(sq);
        };
        Scene.onStep = function () { Snd.step(); };
        Scene.onDiceSound = function () { Snd.dice(); };
      } catch (e) {
        console.error(e);
        lobErr('3D graphics could not start on this computer (' + e.message + '). Try another browser such as Chrome.');
      }
    };
    if (!window.THREE) { lobErr('The 3D engine could not load. Check your internet connection and reload.'); return; }
    var fontReady = document.fonts && document.fonts.load ? Promise.race([document.fonts.load('800 40px "Baloo 2"'), sleep(2500)]) : Promise.resolve();
    fontReady.then(go, go);
  }
  K.UI = { state: function () { return G; }, dispatch: dispatch, toast: toast };
  // keep a local game through page updates
  var hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) {
    try { hot.snapshot(function () { return G.mode === 'local' && G.st ? { st: G.st } : {}; }); } catch (e) { }
  }
  function start(data) {
    boot();
    if (data && data.st && data.st.pl) { setTimeout(function () { G.mode = 'local'; startGame(data.st, true); }, 300); }
  }
  if (hot && hot.ready) hot.ready(start); else start(hot && hot.data || {});
})();
