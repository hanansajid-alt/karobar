/* Karobar voice chat: peer-to-peer audio (WebRTC) between the players in a room.
   The game server only passes the connection messages along; the audio goes directly between players. */
(function () {
  var K = window.K;
  var ICE = { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
  var V = {
    on: false, muted: false, me: null, sock: null, stream: null, peers: {}, roster: [], ctx: null,
    onChange: function () { }, onSpeaking: function () { }
  };

  function audioCtx() {
    if (!V.ctx) { try { V.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }
    if (V.ctx && V.ctx.state === 'suspended') V.ctx.resume().catch(function () { });
    return V.ctx;
  }
  // light up a player's card while they talk
  function watchLevel(pid, stream) {
    var c = audioCtx(); if (!c) return null;
    var src = c.createMediaStreamSource(stream), an = c.createAnalyser();
    an.fftSize = 512; src.connect(an);
    var buf = new Uint8Array(an.fftSize), talking = false, quiet = 0;
    var timer = setInterval(function () {
      an.getByteTimeDomainData(buf);
      var sum = 0; for (var i = 0; i < buf.length; i++) { var x = (buf[i] - 128) / 128; sum += x * x; }
      var level = Math.sqrt(sum / buf.length);
      var now = level > 0.04 && !(pid === V.me && V.muted);
      if (now) quiet = 0; else quiet++;
      var t = now || (talking && quiet < 4);
      if (t !== talking) { talking = t; V.onSpeaking(pid, t); }
    }, 120);
    return function () { clearInterval(timer); try { src.disconnect(); } catch (e) { } V.onSpeaking(pid, false); };
  }

  function peer(pid) {
    if (V.peers[pid]) return V.peers[pid];
    var pc = new RTCPeerConnection(ICE);
    var p = { pc: pid, conn: pc, audio: null, stopLevel: null, pending: [] };
    V.peers[pid] = p;
    V.stream.getTracks().forEach(function (t) { pc.addTrack(t, V.stream); });
    pc.onicecandidate = function (e) { if (e.candidate) send(pid, { c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
    pc.ontrack = function (e) {
      var s = e.streams[0]; if (!s) return;
      if (!p.audio) { p.audio = new Audio(); p.audio.autoplay = true; p.audio.setAttribute('playsinline', ''); document.body.appendChild(p.audio); p.audio.style.display = 'none'; }
      p.audio.srcObject = s; p.audio.play().catch(function () { });
      if (p.stopLevel) p.stopLevel();
      p.stopLevel = watchLevel(pid, s);
    };
    pc.onconnectionstatechange = function () {
      if (pc.connectionState === 'failed') { drop(pid); if (V.on && V.roster.indexOf(pid) >= 0) setTimeout(function () { sync(); }, 1500); }
      V.onChange();
    };
    return p;
  }
  function drop(pid) {
    var p = V.peers[pid]; if (!p) return;
    try { p.conn.close(); } catch (e) { }
    if (p.audio) { p.audio.srcObject = null; p.audio.remove(); }
    if (p.stopLevel) p.stopLevel();
    delete V.peers[pid];
  }
  function send(to, data) { if (V.sock) V.sock.emit('rtc', { to: to, data: data }); }

  // connect to everyone in voice; the player with the smaller id starts each call
  function sync() {
    if (!V.on) return;
    V.roster.forEach(function (pid) {
      if (pid === V.me || V.peers[pid]) return;
      var p = peer(pid);
      if (V.me < pid) {
        p.conn.createOffer().then(function (o) { return p.conn.setLocalDescription(o); })
          .then(function () { send(pid, { sdp: p.conn.localDescription }); }).catch(function (e) { console.warn('offer', e); });
      }
    });
    Object.keys(V.peers).forEach(function (pid) { if (V.roster.indexOf(pid) < 0) drop(pid); });
    V.onChange();
  }

  V.attach = function (sock, me) {
    V.sock = sock; V.me = me;
    sock.on('voice', function (list) { V.roster = Array.isArray(list) ? list : []; sync(); V.onChange(); });
    sock.on('rtc', function (m) {
      if (!V.on || !m || !m.from || !m.data) return;
      var from = m.from, d = m.data;
      if (V.roster.indexOf(from) < 0) V.roster.push(from);
      var p = peer(from), pc = p.conn;
      if (d.sdp) {
        pc.setRemoteDescription(d.sdp).then(function () {
          p.pending.forEach(function (c) { pc.addIceCandidate(c).catch(function () { }); }); p.pending = [];
          if (d.sdp.type === 'offer') return pc.createAnswer().then(function (a) { return pc.setLocalDescription(a); }).then(function () { send(from, { sdp: pc.localDescription }); });
        }).catch(function (e) { console.warn('sdp', e); });
      } else if (d.c) {
        if (pc.remoteDescription) pc.addIceCandidate(d.c).catch(function () { });
        else p.pending.push(d.c);
      }
    });
  };
  V.join = function () {
    if (V.on) return Promise.resolve();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('This browser can\u2019t use the microphone here.'));
    audioCtx();
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }).then(function (s) {
      V.stream = s; V.on = true; V.muted = false;
      V.stopMine = watchLevel(V.me, s);
      V.sock.emit('voice', { on: true });
      V.onChange();
    });
  };
  V.leave = function () {
    if (!V.on) return;
    V.on = false;
    Object.keys(V.peers).forEach(drop);
    if (V.stream) V.stream.getTracks().forEach(function (t) { t.stop(); });
    V.stream = null;
    if (V.stopMine) V.stopMine();
    if (V.sock) V.sock.emit('voice', { on: false });
    V.onChange();
  };
  V.toggleMute = function () {
    if (!V.stream) return;
    V.muted = !V.muted;
    V.stream.getAudioTracks().forEach(function (t) { t.enabled = !V.muted; });
    V.onChange();
  };
  V.connectedTo = function (pid) { var p = V.peers[pid]; return !!(p && p.conn.connectionState === 'connected'); };
  K.Voice = V;
})();
