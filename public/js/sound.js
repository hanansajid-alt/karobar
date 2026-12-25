/* Tiny synthesized sound effects (no files). */
(function () {
  var K = window.K, ctx = null, on = true;
  try { on = localStorage.getItem('kb-sound') !== '0'; } catch (e) { }
  function ac() {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (ctx.state === 'suspended') ctx.resume().catch(function () { });
    return ctx;
  }
  function tone(f, d, type, vol, slide) {
    if (!on) return; var c = ac(); if (!c) return;
    var o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(vol || 0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + d);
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
    clack: function (k, v) { if (!on) return; var c = ac(); if (!c) return; v = Math.max(0.08, v || 0.5); tone(k ? 180 : 1900 + Math.random() * 500, k ? 0.06 : 0.035, k ? 'triangle' : 'square', 0.05 * v); if (!k) tone(3200, 0.02, 'sine', 0.03 * v); },
    flick: function () { noise(0.08, 0.25); },
    drop: function () { tone(520, 0.08, 'triangle', 0.08); setTimeout(function () { tone(260, 0.16, 'sine', 0.08, 140); }, 60); },
    foul: function () { tone(260, 0.35, 'sawtooth', 0.05, 90); },
    // cards
    deal: function () { noise(0.05, 0.18); },
    snap: function () { noise(0.06, 0.3); tone(900, 0.04, 'triangle', 0.04); },
    shout: function () { [659, 880, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.16, 'square', 0.05); }, i * 70); }); },
    home: function () { [784, 988, 1175].forEach(function (f, i) { setTimeout(function () { tone(f, 0.18, 'sine', 0.07); }, i * 90); }); }
  };
  // ---------- the admin's own clips (uploaded in the Admin panel) ----------
  // the built-in funny sound pack (files in /sounds), used unless the admin switched it off or uploaded their own
  var PACK = ['win', 'ty_rent', 'ty_buy', 'ty_build', 'ty_jail', 'ty_go', 'ty_card', 'ty_bankrupt', 'lu_six', 'lu_capture', 'lu_home', 'sn_six', 'sn_snake', 'sn_ladder', 'sn_finish', 'cr_pocket', 'cr_queen', 'cr_foul', 'onu_call', 'onu_catch', 'onu_plus', 'onu_skip', 'onu_wild'];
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
