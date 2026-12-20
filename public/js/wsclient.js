/* Minimal WebSocket client with the same emit/on shape the UI uses (for the Cloudflare server).
   One connection per room; reconnects by itself and rejoins the room. */
(function () {
  function KS() {
    this.h = {}; this.pid = null; this.room = null; this.joinMsg = null; this.ws = null; this.n = 0; this.cbs = {}; this.tries = 0;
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
  KS.prototype._fire = function (e, d) { (this.h[e] || []).forEach(function (f) { try { f(d); } catch (x) { console.error(x); } }); };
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
    var t = setTimeout(function () { finish({ ok: false, err: 'Can\u2019t connect to the game server right now. Check your internet and try again.' }); }, 12000);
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
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    var ws = new WebSocket(proto + '//' + location.host + '/ws?room=' + encodeURIComponent(s.room) + '&pid=' + encodeURIComponent(s.pid));
    s.ws = ws;
    ws.onopen = function () {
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
      s.dropped = true;
      s._fire('disconnect');
      var wait = s.tries === 0 ? 250 : Math.min(8000, 500 * Math.pow(2, s.tries));
      s.tries++;
      setTimeout(function () { if (!s.ws && s.room) s._connect(null); }, wait);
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
