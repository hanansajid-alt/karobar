/* Tiny synthesized sound effects (no files). */
(function () {
  var K = window.K, ctx = null, on = true;
  try { on = localStorage.getItem('kb-sound') !== '0'; } catch (e) { }
  // iPhones: let game sounds play even with the silent switch on (like a video does), unless the mic is in use
  function session() { try { if (navigator.audioSession && !(K.Voice && K.Voice.mic)) navigator.audioSession.type = 'playback'; } catch (e) { } }
  function ac() {
    if (!ctx) { session(); try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    // 'suspended', or 'interrupted' on iPhones after the mic starts or a call comes in: wake it up again
    if (ctx.state !== 'running') ctx.resume().catch(function () { });
    return ctx;
  }
  // any tap wakes the sound up again if the phone paused it
  ['pointerdown', 'touchend', 'keydown'].forEach(function (t) { document.addEventListener(t, function () { if (ctx && ctx.state !== 'running') ctx.resume().catch(function () { }); }, { passive: true, capture: true }); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume().catch(function () { }); });
  function tone(f, d, type, vol, slide) {
    if (!on) return; var c = ac(); if (!c) return;
    var o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(vol || 0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + d);
  }
  // a short filtered noise hit: wood, card, cloth
  function hit(d, freq, q, vol, type, delay) {
    if (!on) return; var c = ac(); if (!c) return;
    var n = Math.max(1, Math.floor(c.sampleRate * d)), buf = c.createBuffer(1, n, c.sampleRate), a = buf.getChannelData(0);
    for (var i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 4);
    var s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + (delay || 0);
    f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1; g.gain.value = vol;
    s.buffer = buf; s.connect(f); f.connect(g); g.connect(c.destination); s.start(t);
  }
  function noise(d, vol) {
    if (!on) return; var c = ac(); if (!c) return;
    var n = c.sampleRate * d, buf = c.createBuffer(1, n, c.sampleRate), a = buf.getChannelData(0);
    for (var i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3) * (Math.random() < 0.08 ? 1 : 0.25);
    var s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 2400; s.buffer = buf; g.gain.value = vol || 0.5;
    s.connect(f); f.connect(g); g.connect(c.destination); s.start();
  }
  K.Sound = {
    unlock: ac,
    get on() { return on; },
    toggle: function () { on = !on; try { localStorage.setItem('kb-sound', on ? '1' : '0'); } catch (e) { } return on; },
    dice: function () { noise(0.9, 0.6); },
    step: function () { tone(520, 0.06, 'triangle', 0.05); },
    cash: function () { tone(880, 0.12, 'sine', 0.1); setTimeout(function () { tone(1320, 0.18, 'sine', 0.08); }, 90); },
    pay: function () { tone(420, 0.2, 'sawtooth', 0.04, 220); },
    build: function () { tone(300, 0.08, 'square', 0.05); setTimeout(function () { tone(450, 0.1, 'square', 0.05); }, 80); },
    jail: function () { tone(330, 0.25, 'sawtooth', 0.06, 110); },
    card: function () { tone(660, 0.1, 'triangle', 0.08, 990); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.3, 'triangle', 0.1); }, i * 140); }); },
    turn: function () { tone(740, 0.08, 'sine', 0.06); },
    hop: function (i) { tone(440 + (i || 0) % 6 * 40, 0.07, 'triangle', 0.06); },
    capture: function () { tone(880, 0.35, 'sawtooth', 0.05, 110); noise(0.25, 0.25); },
    climb: function () { [392, 494, 587, 698, 784].forEach(function (f, i) { setTimeout(function () { tone(f, 0.1, 'triangle', 0.06); }, i * 70); }); },
    hiss: function () { noise(0.7, 0.35); tone(300, 0.6, 'sine', 0.04, 90); },
    // carrom: wood on wood (k = 0 coin, 1 frame), a coin dropping into a pocket, the striker going in
    // wood on wood: a bright click for coins touching, a duller knock on the frame
    clack: function (k, v) { v = Math.max(0.1, v || 0.5); if (k) { hit(0.07, 420, 2.5, 0.9 * v); tone(150, 0.06, 'sine', 0.05 * v); } else { hit(0.03, 2600 + Math.random() * 900, 4, 1.1 * v); hit(0.02, 5200, 3, 0.4 * v); } },
    flick: function () { hit(0.025, 3500, 2, 0.8); hit(0.05, 900, 1.5, 0.5, 'bandpass', 0.01); },
    drop: function () { hit(0.05, 1800, 3, 0.7); tone(190, 0.18, 'sine', 0.09, 110); hit(0.2, 700, 1, 0.25, 'lowpass', 0.07); },
    foul: function () { tone(260, 0.35, 'sawtooth', 0.05, 90); },
    // cards
    // cards: a soft swish when dealt, a crisp snap on the pile, a riffle when shuffled
    deal: function () { hit(0.07, 4200, 0.8, 0.45, 'highpass'); },
    snap: function () { hit(0.03, 3000, 1.2, 1.0); hit(0.08, 600, 1, 0.35, 'lowpass', 0.01); },
    shuffle: function () { for (var i = 0; i < 22; i++) hit(0.02, 3500 + Math.random() * 1500, 1.5, 0.35 + Math.random() * 0.2, 'bandpass', i * 0.028 + Math.random() * 0.01); },
    // caught without saying ONU: a teasing nyah-nyah (the funny sound pack has a fuller one)
    taunt: function () { [[784, 0], [659, 230], [880, 460], [784, 640], [659, 820]].forEach(function (n) { setTimeout(function () { tone(n[0], 0.2, 'sawtooth', 0.05); }, n[1]); }); },
    shout: function () { [659, 880, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.16, 'square', 0.05); }, i * 70); }); },
    home: function () { [784, 988, 1175].forEach(function (f, i) { setTimeout(function () { tone(f, 0.18, 'sine', 0.07); }, i * 90); }); }
  };
  // ---------- the admin's own clips (uploaded in the Admin panel) ----------
  // the built-in funny sound pack (files in /sounds), used unless the admin switched it off or uploaded their own
  var PACK = ['win', 'ty_rent', 'ty_buy', 'ty_build', 'ty_jail', 'ty_go', 'ty_card', 'ty_bankrupt', 'lu_six', 'lu_capture', 'lu_home', 'sn_six', 'sn_snake', 'sn_ladder', 'sn_finish', 'cr_pocket', 'cr_queen', 'cr_foul', 'onu_call', 'onu_catch', 'onu_caught', 'onu_plus', 'onu_skip', 'onu_wild'];
  var custom = {}, buffers = {}, loading = {}, playing = null;
  function url(key) { var v = custom[key]; return v === 'pack' ? '/sounds/' + key + '.mp3' : '/api/sound/' + key + '?v=' + v; }
  function load(key) {
    var v = custom[key], c = ac(); if (!v || !c || buffers[key + ':' + v] || loading[key + ':' + v]) return;
    loading[key + ':' + v] = 1;
    fetch(url(key)).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); })
      .then(function (b) { return new Promise(function (res, rej) { c.decodeAudioData(b, res, rej); }); })
      .then(function (buf) { buffers[key + ':' + v] = buf; }).catch(function () { });
  }
  // map of key -> version; clips download in the background
  K.Sound.setCustom = function (map, pack) {
    custom = {};
    if (pack !== false) PACK.forEach(function (k) { custom[k] = 'pack'; });
    Object.keys(map || {}).forEach(function (k) { custom[k] = map[k]; });
    Object.keys(custom).forEach(load);
  };
  // play the clip for this moment; false if there is none (then the normal sound plays)
  K.Sound.fx = function (key) {
    if (!key || !custom[key]) return false;
    if (!on) return true;
    var c = ac(), buf = buffers[key + ':' + custom[key]];
    if (!c || !buf) { load(key); return false; }
    try {
      if (playing) { try { playing.stop(); } catch (e) { } }
      var src = c.createBufferSource(), g = c.createGain();
      src.buffer = buf; g.gain.value = 0.9; src.connect(g); g.connect(c.destination);
      src.start(); src.stop(c.currentTime + Math.min(15, buf.duration)); playing = src;
      src.onended = function () { if (playing === src) playing = null; };
    } catch (e) { return false; }
    return true;
  };
  // the same moments in every game
  ['dice', 'win', 'turn'].forEach(function (k) { var orig = K.Sound[k]; K.Sound[k] = function () { if (!K.Sound.fx(k)) return orig.apply(K.Sound, arguments); }; });
  K.Sound.silent = {}; Object.keys(K.Sound).forEach(function (k) { if (typeof K.Sound[k] === 'function') K.Sound.silent[k] = function () { }; });
})();
