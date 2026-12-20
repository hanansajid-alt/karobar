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
    home: function () { [784, 988, 1175].forEach(function (f, i) { setTimeout(function () { tone(f, 0.18, 'sine', 0.07); }, i * 90); }); }
  };
})();
