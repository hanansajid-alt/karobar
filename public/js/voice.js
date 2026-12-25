/* Desi Tycoon voice chat: peer-to-peer audio (WebRTC) between the players in a room.
   Two independent switches: Mic (others hear you) and Speaker (you hear others).
   You are connected to the voice call while either one is on. The game server only relays connection messages. */
(function () {
  var K = window.K;
  var ICE = { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
  var V = {
    mic: false, spk: false, me: null, sock: null, track: null, stream: null, peers: {}, roster: [], ctx: null,
    onChange: function () { }, onSpeaking: function () { }
  };
  function inCall() { return V.mic || V.spk; }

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
      var now = Math.sqrt(sum / buf.length) > 0.04;
      if (now) quiet = 0; else quiet++;
      var t = now || (talking && quiet < 4);
      if (t !== talking) { talking = t; V.onSpeaking(pid, t); }
    }, 120);
    return function () { clearInterval(timer); try { src.disconnect(); } catch (e) { } V.onSpeaking(pid, false); };
  }

  function send(to, data) { if (V.sock) V.sock.emit('rtc', { to: to, data: data }); }
  function announce() { if (V.sock) V.sock.emit('voice', { on: inCall(), mic: V.mic, spk: V.spk }); }

  // offerer: the player with the smaller id; it adds the audio channel, the other side answers on it
  function peer(pid, offerer) {
    if (V.peers[pid]) return V.peers[pid];
    var pc = new RTCPeerConnection(ICE);
    var p = { conn: pc, tx: null, audio: null, stopLevel: null, pending: [] };
    V.peers[pid] = p;
    if (offerer) { p.tx = pc.addTransceiver('audio', { direction: 'sendrecv' }); p.tx.sender.replaceTrack(V.track || null).catch(function () { }); }
    pc.onicecandidate = function (e) { if (e.candidate) send(pid, { c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
    pc.ontrack = function (e) {
      var s = e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track]);
      if (!p.audio) { p.audio = new Audio(); p.audio.autoplay = true; p.audio.setAttribute('playsinline', ''); p.audio.style.display = 'none'; document.body.appendChild(p.audio); }
      p.audio.srcObject = s; p.audio.muted = !V.spk;
      p.audio.play().catch(function () { });
      if (p.stopLevel) p.stopLevel();
      p.stopLevel = watchLevel(pid, s);
    };
    pc.onconnectionstatechange = function () {
      if (pc.connectionState === 'failed') { drop(pid); setTimeout(sync, 1500); }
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
  function sync() {
    if (!inCall()) { Object.keys(V.peers).forEach(drop); V.onChange(); return; }
    V.roster.forEach(function (pid) {
      if (pid === V.me || V.peers[pid] || !(V.me < pid)) return;
      var p = peer(pid, true);
      p.conn.createOffer().then(function (o) { return p.conn.setLocalDescription(o); })
        .then(function () { send(pid, { sdp: p.conn.localDescription }); }).catch(function (e) { console.warn('offer', e); });
    });
    Object.keys(V.peers).forEach(function (pid) { if (V.roster.indexOf(pid) < 0) drop(pid); });
    V.onChange();
  }
  // put the current mic (or nothing) on every connection
  function applyTrack() {
    Object.keys(V.peers).forEach(function (pid) { var p = V.peers[pid]; if (p.tx) p.tx.sender.replaceTrack(V.track || null).catch(function () { }); });
  }

  V.attach = function (sock, me) {
    V.sock = sock; V.me = me;
    sock.on('voice', function (list) {
      try { var keep = JSON.parse(sessionStorage.getItem('da-voice') || 'null'); if (keep) { sessionStorage.removeItem('da-voice'); if (keep.spk) V.setSpeaker(true); if (keep.mic) V.setMic(true).catch(function () { }); } } catch (e) { }
      V.roster = (Array.isArray(list) ? list : []).map(function (x) { return typeof x === 'string' ? x : x && x.pid; }).filter(Boolean);
      sync();
    });
    sock.on('rtc', function (m) {
      if (!inCall() || !m || !m.from || !m.data) return;
      var from = m.from, d = m.data;
      if (V.roster.indexOf(from) < 0) V.roster.push(from);
      var p = V.peers[from] || peer(from, V.me < from), pc = p.conn;
      if (d.sdp) {
        pc.setRemoteDescription(d.sdp).then(function () {
          p.pending.forEach(function (c) { pc.addIceCandidate(c).catch(function () { }); }); p.pending = [];
          if (d.sdp.type !== 'offer') return;
          if (!p.tx) { p.tx = pc.getTransceivers()[0] || null; if (p.tx) { p.tx.direction = 'sendrecv'; p.tx.sender.replaceTrack(V.track || null).catch(function () { }); } }
          return pc.createAnswer().then(function (a) { return pc.setLocalDescription(a); }).then(function () { send(from, { sdp: pc.localDescription }); });
        }).catch(function (e) { console.warn('sdp', e); });
      } else if (d.c) {
        if (pc.remoteDescription) pc.addIceCandidate(d.c).catch(function () { });
        else p.pending.push(d.c);
      }
    });
  };

  V.setMic = function (on) {
    audioCtx();
    if (on === V.mic) return Promise.resolve();
    if (!on) {
      V.mic = false;
      if (V.track) V.track.stop();
      V.track = null; V.stream = null;
      if (V.stopMine) { V.stopMine(); V.stopMine = null; }
      applyTrack(); announce(); sync();
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
      if (window.K.Sound) window.K.Sound.unlock();
      return Promise.resolve();
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('This browser can\u2019t use the microphone here.'));
    // iPhones need this audio mode to record; the game sounds are woken up again just after
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { }
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }).then(function (s) {
      V.stream = s; V.track = s.getAudioTracks()[0]; V.mic = true;
      setTimeout(function () { if (window.K.Sound) window.K.Sound.unlock(); }, 300);
      V.stopMine = watchLevel(V.me, s);
      applyTrack(); announce(); sync();
    });
  };
  V.setSpeaker = function (on) {
    audioCtx();
    V.spk = !!on;
    Object.keys(V.peers).forEach(function (pid) { var p = V.peers[pid]; if (p.audio) { p.audio.muted = !V.spk; if (V.spk) p.audio.play().catch(function () { }); } });
    announce(); sync();
  };
  V.leave = function () { if (V.mic) V.setMic(false); if (V.spk) V.setSpeaker(false); };
  Object.defineProperty(V, 'on', { get: inCall });
  K.Voice = V;
})();
