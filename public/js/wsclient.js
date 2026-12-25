/* Minimal WebSocket client with the same emit/on shape the UI uses (for the Cloudflare server).
   One connection per room; reconnects by itself and rejoins the room. */
(function () {
  // Backup connection for networks that block live connections (some Wi-Fi, VPNs and data savers):
  // the same messages over plain web requests. It looks like a WebSocket to the code below.
  function PollSock(room) {
    var p = this; p.readyState = 0; p.room = room; p.cid = null; p.out = []; p.busy = false;
    fetch('/api/poll/open?room=' + encodeURIComponent(room), { method: 'POST', credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw r.status; return r.json(); })
      .then(function (j) { if (p.readyState !== 0) return; p.cid = j.cid; p.readyState = 1; if (p.onopen) p.onopen(); p._recv(); p._flush(); })
      .catch(function () { p._die(); });
  }
  PollSock.prototype._q = function (what) { return '/api/poll/' + what + '?room=' + encodeURIComponent(this.room) + '&cid=' + encodeURIComponent(this.cid); };
  PollSock.prototype.send = function (m) { if (this.readyState !== 1) return; this.out.push(m); this._flush(); };
  PollSock.prototype._flush = function () {
    var p = this; if (p.busy || !p.out.length || p.readyState !== 1) return;
    p.busy = true; var batch = p.out.splice(0, 30);
    fetch(p._q('send'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(batch), credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw r.status; })
      .catch(function () { p._die(); })
      .then(function () { p.busy = false; p._flush(); });
  };
  PollSock.prototype._recv = function () {
    var p = this; if (p.readyState !== 1) return;
    fetch(p._q('recv'), { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw r.status; return r.json(); })
      .then(function (list) { (list || []).forEach(function (m) { if (p.readyState === 1 && p.onmessage) p.onmessage({ data: m }); }); p._recv(); })
      .catch(function () { p._die(); });
  };
  PollSock.prototype._die = function () { if (this.readyState === 3) return; this.readyState = 3; var p = this; setTimeout(function () { if (p.onclose) p.onclose(); }, 0); };
  PollSock.prototype.close = function () {
    if (this.readyState === 1 && this.cid) { try { fetch(this._q('close'), { method: 'POST', credentials: 'same-origin', keepalive: true }); } catch (x) { } }
    this._die();
  };

  function KS() {
    this.h = {}; this.pid = null; this.room = null; this.joinMsg = null; this.ws = null; this.n = 0; this.cbs = {}; this.tries = 0; this.openFails = 0;
    try { this.poll = sessionStorage.getItem('da-poll') === '1'; } catch (x) { this.poll = false; }
    var s = this; setTimeout(function () { s._fire('connect'); }, 0);
    // keep the connection alive and notice dead ones quickly
    setInterval(function () {
      var w = s.ws; if (!w || w.readyState !== 1) return;
      if (Date.now() - (s.lastMsg || Date.now()) > 70000) { try { w.close(); } catch (x) { } return; }
      try { w.send('ping'); } catch (x) { }
    }, 25000);
    // coming back to the tab or the network: reconnect right away
    function revive() { if (s.room && !s.closing && (!s.ws || s.ws.readyState > 1)) { s.ws = null; s._connect(null); } }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) revive(); });
    window.addEventListener('online', revive);
  }
  KS.prototype.on = function (e, f) { (this.h[e] = this.h[e] || []).push(f); };
  // party rooms: the host picked another game, so go to that game's page with the same room code (keeping mic and speaker as they were)
  function follow(d) {
    var here = window.DA_GAME; if (!here || !d || !d.game || d.game === here || !d.code) return false;
    try { var V = window.K && window.K.Voice; sessionStorage.setItem('da-voice', JSON.stringify({ mic: !!(V && V.mic), spk: !!(V && V.spk) })); sessionStorage.setItem('kb-room', d.code); } catch (x) { }
    location.replace('/' + d.game + '#' + d.code); return true;
  }
  KS.prototype._fire = function (e, d) {
    if (e === 'lobby' && follow(d)) return; (this.h[e] || []).forEach(function (f) { try { f(d); } catch (x) { console.error(x); } }); };
  KS.prototype.emit = function (e, d, cb) {
    var s = this;
    if (e === 'hello') { s.pid = d.pid; if (cb) cb({ ok: true }); return; }
    if (e === 'create') {
      fetch('/api/new', { method: 'POST' }).then(function (r) { return r.json(); })
        .then(function (j) { s._open(j.code, { e: 'create', d: d }, s._guard(cb)); })
        .catch(function () { if (cb) cb({ ok: false, err: 'Can\u2019t reach the game server. Check your internet and try again.' }); });
      return;
    }
    if (e === 'join') { s._open(String(d.code || '').toUpperCase(), { e: 'join', d: d }, s._guard(cb)); return; }
    if (e === 'leave') { s._send({ e: 'leave' }); s.room = null; s.joinMsg = null; if (s.ws) { s.closing = true; try { s.ws.close(); } catch (x) { } } return; }
    s._send({ e: e, d: d }, cb);
  };
  // drop the connection if creating or joining failed
  KS.prototype._guard = function (cb) {
    var s = this, done = false;
    // if the server doesn't answer in time, say so instead of waiting forever
    var t = setTimeout(function () { finish({ ok: false, err: 'Can\u2019t connect to the game server right now. Check your internet and try again.' }); }, 25000);
    function finish(r) {
      if (done) return; done = true; clearTimeout(t);
      if (!r.ok) { s.room = null; s.joinMsg = null; if (s.ws) { s.closing = true; try { s.ws.close(); } catch (x) { } } }
      if (cb) cb(r);
    }
    return finish;
  };
  KS.prototype._open = function (code, msg, cb) {
    var s = this;
    if (s.ws && s.room === code && s.ws.readyState === 1) { s._send(msg, cb); return; }
    if (s.ws) { s.closing = true; try { s.ws.close(); } catch (x) { } s.ws = null; }
    s.room = code;
    s.joinMsg = { e: 'join', d: Object.assign({}, msg.d, { code: code }) };
    s._connect(msg, cb);
  };
  KS.prototype._connect = function (first, cb) {
    var s = this; s.closing = false;
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:', ws, opened = false;
    if (s.poll) ws = new PollSock(s.room);
    else {
      ws = new WebSocket(proto + '//' + location.host + '/ws?room=' + encodeURIComponent(s.room) + '&pid=' + encodeURIComponent(s.pid));
      // a live connection that doesn't open in time is probably blocked by the network
      setTimeout(function () { if (!opened && s.ws === ws) { try { ws.close(); } catch (x) { } } }, 5000);
    }
    s.ws = ws;
    ws.onopen = function () {
      opened = true; s.openFails = 0;
      s.lastMsg = Date.now();
      var again = s.tries > 0 || s.dropped; s.tries = 0; s.dropped = false;
      if (first) s._send(first, cb); else if (s.joinMsg) s._send(s.joinMsg);
      if (again) s._fire('reconnect');
    };
    ws.onmessage = function (ev) {
      s.lastMsg = Date.now();
      if (ev.data === 'pong') return;
      var m; try { m = JSON.parse(ev.data); } catch (x) { return; }
      if (m.e === 'ack') { var f = s.cbs[m.id]; delete s.cbs[m.id]; if (f) f(m.d || { ok: true }); return; }
      s._fire(m.e, m.d);
    };
    ws.onclose = function () {
      if (s.ws !== ws) return;
      s.ws = null;
      if (s.closing || !s.room) return;
      // live connection blocked twice in a row: use the backup connection from now on
      if (!opened && !s.poll && ++s.openFails >= 2) { s.poll = true; try { sessionStorage.setItem('da-poll', '1'); } catch (x) { } s.tries = 0; s._connect(first, cb); return; }
      if (!opened && first && cb) { /* keep the first message for the retry */ }
      s.dropped = true;
      s._fire('disconnect');
      var wait = s.tries === 0 ? 250 : Math.min(8000, 500 * Math.pow(2, s.tries));
      s.tries++;
      var again = !opened ? first : null, againCb = !opened ? cb : null;
      setTimeout(function () { if (!s.ws && s.room) s._connect(again, againCb); }, wait);
    };
    ws.onerror = function () { };
  };
  KS.prototype._send = function (m, cb) {
    if (cb) { m.id = ++this.n; this.cbs[m.id] = cb; }
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
    else if (cb) { delete this.cbs[m.id]; cb({ ok: false, err: 'Not connected to the game server yet. Try again in a moment.' }); }
  };
  window.KarobarSocket = KS;
})();
