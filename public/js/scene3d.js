/* Karobar 3D: board, city, tokens, houses, physics dice, camera, day/night. Uses THREE (global). */
(function () {
  var K = window.K, B = K.BOARD;
  var S = 22, C = 3, W = (S - 2 * C) / 9, H = S / 2, TOP = 0.25;

  // ---------- geometry of squares ----------
  function sqCenter(i) {
    var x, z;
    if (i === 0) { x = H - C / 2; z = H - C / 2; }
    else if (i < 10) { x = H - C - (i - 0.5) * W; z = H - C / 2; }
    else if (i === 10) { x = -(H - C / 2); z = H - C / 2; }
    else if (i < 20) { x = -(H - C / 2); z = H - C - (i - 10 - 0.5) * W; }
    else if (i === 20) { x = -(H - C / 2); z = -(H - C / 2); }
    else if (i < 30) { x = -H + C + (i - 20 - 0.5) * W; z = -(H - C / 2); }
    else if (i === 30) { x = H - C / 2; z = -(H - C / 2); }
    else { x = H - C / 2; z = -H + C + (i - 30 - 0.5) * W; }
    return { x: x, z: z };
  }
  // inward direction (toward board centre) for a square's side
  function inward(i) {
    if (i < 10) return { x: 0, z: -1 };
    if (i < 20) return { x: 1, z: 0 };
    if (i < 30) return { x: 0, z: 1 };
    return { x: -1, z: 0 };
  }
  function squareAt(x, z) {
    if (Math.abs(x) > H || Math.abs(z) > H) return -1;
    var e = H - C;
    if (z > e) { if (x > e) return 0; if (x < -e) return 10; return 1 + Math.floor((e - x) / W); }
    if (z < -e) { if (x < -e) return 20; if (x > e) return 30; return 21 + Math.floor((x + e) / W); }
    if (x < -e) return 11 + Math.floor((e - z) / W);
    if (x > e) return 31 + Math.floor((z + e) / W);
    return -1;
  }

  // ---------- board texture ----------
  function boardTexture(size) {
    var cv = document.createElement('canvas'); cv.width = cv.height = size;
    var g = cv.getContext('2d'), u = size / S;
    g.fillStyle = '#cfe8d0'; g.fillRect(0, 0, size, size);
    // centre
    var inner = (S - 2 * C) * u, o = C * u;
    var grd = g.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, inner * 0.7);
    grd.addColorStop(0, '#e9f6e3'); grd.addColorStop(1, '#bfe0c2');
    g.fillStyle = grd; g.fillRect(o, o, inner, inner);
    // subtle truck-art border pattern inside
    g.save(); g.translate(size / 2, size / 2);
    g.strokeStyle = 'rgba(11,77,52,.18)'; g.lineWidth = u * 0.06;
    for (var r = 0; r < 24; r++) { g.rotate(Math.PI / 12); g.beginPath(); g.ellipse(0, -inner * 0.3, inner * 0.05, inner * 0.13, 0, 0, Math.PI * 2); g.stroke(); }
    g.restore();
    // title
    g.save(); g.translate(size / 2, size / 2); g.rotate(-Math.PI / 4);
    g.fillStyle = '#0b4d34'; g.fillRect(-inner * 0.42, -inner * 0.11, inner * 0.84, inner * 0.22);
    g.strokeStyle = '#f3cc2f'; g.lineWidth = u * 0.12; g.strokeRect(-inner * 0.4, -inner * 0.095, inner * 0.8, inner * 0.19);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    var title = 'DESI TYCOON', fs = u * 1.9;
    g.font = '900 ' + fs + 'px "Baloo 2", "Arial Black", sans-serif';
    var tw = g.measureText(title).width, maxW = inner * 0.74;
    if (tw > maxW) { fs *= maxW / tw; g.font = '900 ' + fs + 'px "Baloo 2", "Arial Black", sans-serif'; }
    g.fillText(title, 0, -u * 0.15);
    g.fillStyle = '#f3cc2f'; g.font = '700 ' + (u * 0.5) + 'px "Baloo 2", Arial, sans-serif';
    g.fillText('PAKISTAN EDITION', 0, u * 1.15);
    g.restore();
    // card decks
    deck(g, size / 2 - inner * 0.22, size / 2 - inner * 0.27, -Math.PI / 4, '#f08a24', 'QISMAT', '?', u);
    deck(g, size / 2 + inner * 0.22, size / 2 + inner * 0.27, -Math.PI / 4 + Math.PI, '#2a7fd4', 'KHAZANA', '\u25C6', u);

    for (var i = 0; i < 40; i++) drawSquare(g, i, u);
    // grid lines
    g.strokeStyle = '#1d3b2a'; g.lineWidth = Math.max(2, u * 0.05);
    g.strokeRect(1, 1, size - 2, size - 2); g.strokeRect(o, o, inner, inner);
    return cv;
  }
  function deck(g, x, y, rot, col, label, mark, u) {
    g.save(); g.translate(x, y); g.rotate(rot);
    var w = u * 3.4, h = u * 2.2;
    g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(-w / 2 + u * 0.12, -h / 2 + u * 0.12, w, h);
    g.fillStyle = col; g.fillRect(-w / 2, -h / 2, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = u * 0.08; g.strokeRect(-w / 2 + u * 0.15, -h / 2 + u * 0.15, w - u * 0.3, h - u * 0.3);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 ' + u * 0.9 + 'px "Baloo 2", Arial, sans-serif'; g.fillText(mark, 0, -u * 0.25);
    g.font = '800 ' + u * 0.42 + 'px "Baloo 2", Arial, sans-serif'; g.fillText(label, 0, u * 0.6);
    g.restore();
  }
  function wrap(g, text, maxW) {
    var words = text.split(' '), lines = [], cur = '';
    words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur);
    return lines;
  }
  function drawSquare(g, i, u) {
    var s = B[i], c = sqCenter(i);
    var cx = (c.x + H) * u, cy = (c.z + H) * u;
    var corner = i % 10 === 0;
    var w = (corner ? C : W) * u, h = C * u;
    var rot = i < 10 ? 0 : i < 20 ? Math.PI / 2 : i < 30 ? Math.PI : -Math.PI / 2;
    g.save(); g.translate(cx, cy); g.rotate(rot);
    g.fillStyle = '#f6f1e3'; g.fillRect(-w / 2, -h / 2, w, h);
    g.strokeStyle = '#1d3b2a'; g.lineWidth = Math.max(2, u * 0.04); g.strokeRect(-w / 2, -h / 2, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1b1b1b';
    var F = '"Baloo 2", "Arial", sans-serif';
    if (corner) { drawCorner(g, s, w, u, F); g.restore(); return; }
    var y = -h / 2;
    if (s.t === 'prop') {
      g.fillStyle = K.GROUPS[s.g].color; g.fillRect(-w / 2, y, w, h * 0.22);
      g.strokeRect(-w / 2, y, w, h * 0.22);
      y += h * 0.22;
    }
    g.fillStyle = '#1b1b1b';
    g.font = '800 ' + u * 0.27 + 'px ' + F;
    var lines = wrap(g, s.name.toUpperCase(), w * 0.88);
    lines.forEach(function (l, k) { g.fillText(l, 0, y + u * 0.32 + k * u * 0.3); });
    var ly = y + u * 0.32 + lines.length * u * 0.3;
    if (s.city) { g.font = '600 ' + u * 0.2 + 'px ' + F; g.fillStyle = '#555'; g.fillText(s.city, 0, ly + u * 0.05); }
    g.fillStyle = '#1b1b1b';
    if (s.t === 'station') icon(g, 'train', 0, u * 0.25, u);
    if (s.t === 'util') icon(g, s.name.indexOf('Bijli') >= 0 ? 'bulb' : 'tap', 0, u * 0.25, u);
    if (s.t === 'qismat') { g.fillStyle = '#f08a24'; g.font = '900 ' + u * 1.3 + 'px ' + F; g.fillText('?', 0, u * 0.25); }
    if (s.t === 'khazana') icon(g, 'chest', 0, u * 0.25, u);
    if (s.t === 'tax') { g.font = '700 ' + u * 0.24 + 'px ' + F; g.fillText('PAY', 0, u * 0.25); g.font = '800 ' + u * 0.3 + 'px ' + F; g.fillText(K.fmt(s.amt), 0, u * 0.6); }
    if (s.price) { g.font = '700 ' + u * 0.24 + 'px ' + F; g.fillStyle = '#1b1b1b'; g.fillText(K.fmt(s.price), 0, h / 2 - u * 0.25); }
    g.restore();
  }
  function drawCorner(g, s, w, u, F) {
    g.save();
    g.rotate(Math.PI / 4 * (s.t === 'start' ? -1 : s.t === 'jail' ? 0 : s.t === 'dhaba' ? 1 : -1) * (s.t === 'jail' ? 0 : 1));
    if (s.t === 'start') {
      g.fillStyle = '#d7312d'; g.font = '900 ' + u * 0.75 + 'px ' + F; g.fillText('START', 0, -u * 0.1);
      g.font = '600 ' + u * 0.2 + 'px ' + F; g.fillStyle = '#333'; g.fillText('Collect Rs 200 salary', 0, -u * 0.75);
      g.fillStyle = '#d7312d'; g.beginPath(); g.moveTo(u * 0.9, u * 0.55); g.lineTo(-u * 0.5, u * 0.55); g.lineTo(-u * 0.5, u * 0.35); g.lineTo(-u * 1.0, u * 0.7); g.lineTo(-u * 0.5, u * 1.05); g.lineTo(-u * 0.5, u * 0.85); g.lineTo(u * 0.9, u * 0.85); g.fill();
    } else if (s.t === 'jail') {
      // jail cell in the inner-top-right part
      var cs = w * 0.62;
      g.fillStyle = '#f08a24'; g.fillRect(w / 2 - cs, -w / 2, cs, cs);
      g.strokeStyle = '#1b1b1b'; g.lineWidth = u * 0.06; g.strokeRect(w / 2 - cs, -w / 2, cs, cs);
      for (var b = 1; b < 5; b++) { var bx = w / 2 - cs + cs * b / 5; g.beginPath(); g.moveTo(bx, -w / 2 + cs * 0.15); g.lineTo(bx, -w / 2 + cs * 0.85); g.stroke(); }
      g.fillStyle = '#1b1b1b'; g.font = '900 ' + u * 0.38 + 'px ' + F; g.fillText('JAIL', w / 2 - cs / 2, -w / 2 + cs * 0.5);
      g.save(); g.translate(-w / 2 + u * 0.3, 0); g.rotate(Math.PI / 2); g.font = '800 ' + u * 0.26 + 'px ' + F; g.fillText('JUST', 0, 0); g.restore();
      g.font = '800 ' + u * 0.26 + 'px ' + F; g.fillText('VISITING', -u * 0.05, w / 2 - u * 0.3);
    } else if (s.t === 'dhaba') {
      g.fillStyle = '#8a5a3b'; g.font = '900 ' + u * 0.5 + 'px ' + F; g.fillText('CHAI', 0, -u * 0.75); g.fillText('DHABA', 0, u * 0.9);
      icon(g, 'cup', 0, u * 0.05, u * 1.4);
    } else {
      g.fillStyle = '#23408e'; g.font = '900 ' + u * 0.45 + 'px ' + F; g.fillText('GO TO', 0, -u * 0.8); g.fillText('JAIL', 0, u * 0.9);
      icon(g, 'cap', 0, u * 0.05, u * 1.3);
    }
    g.restore();
  }
  function icon(g, k, x, y, u) {
    g.save(); g.translate(x, y); g.lineWidth = u * 0.06; g.strokeStyle = '#1b1b1b'; g.fillStyle = '#1b1b1b';
    if (k === 'train') {
      g.fillRect(-u * 0.5, -u * 0.25, u * 0.75, u * 0.4); g.fillRect(u * 0.25, -u * 0.1, u * 0.25, u * 0.25); g.fillRect(-u * 0.4, -u * 0.45, u * 0.15, u * 0.2);
      g.fillStyle = '#f6f1e3'; g.fillRect(-u * 0.3, -u * 0.17, u * 0.18, u * 0.15); g.fillRect(-u * 0.05, -u * 0.17, u * 0.18, u * 0.15);
      g.fillStyle = '#1b1b1b'; [-0.35, -0.05, 0.3].forEach(function (cx) { g.beginPath(); g.arc(u * cx, u * 0.22, u * 0.1, 0, 7); g.fill(); });
    } else if (k === 'bulb') {
      g.fillStyle = '#f3cc2f'; g.beginPath(); g.arc(0, -u * 0.1, u * 0.3, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#777'; g.fillRect(-u * 0.13, u * 0.2, u * 0.26, u * 0.2);
    } else if (k === 'tap') {
      g.fillStyle = '#2a7fd4'; g.fillRect(-u * 0.45, -u * 0.25, u * 0.6, u * 0.18); g.fillRect(0, -u * 0.25, u * 0.18, u * 0.4); g.fillRect(-u * 0.25, -u * 0.42, u * 0.2, u * 0.18);
      g.beginPath(); g.ellipse(u * 0.09, u * 0.38, u * 0.07, u * 0.11, 0, 0, 7); g.fill();
    } else if (k === 'chest') {
      g.fillStyle = '#2a7fd4'; g.fillRect(-u * 0.45, -u * 0.15, u * 0.9, u * 0.5); g.beginPath(); g.ellipse(0, -u * 0.15, u * 0.45, u * 0.25, 0, Math.PI, 0); g.fill();
      g.fillStyle = '#f3cc2f'; g.fillRect(-u * 0.08, -u * 0.1, u * 0.16, u * 0.2);
    } else if (k === 'cup') {
      g.fillStyle = '#c9773b'; g.beginPath(); g.moveTo(-u * 0.3, -u * 0.25); g.lineTo(u * 0.3, -u * 0.25); g.lineTo(u * 0.22, u * 0.25); g.lineTo(-u * 0.22, u * 0.25); g.fill();
      g.strokeStyle = '#c9773b'; g.beginPath(); g.arc(u * 0.33, -u * 0.02, u * 0.12, -1.4, 1.4); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.moveTo(-u * 0.1, -u * 0.35); g.bezierCurveTo(-u * 0.2, -u * 0.5, 0, -u * 0.55, -u * 0.08, -u * 0.7); g.stroke();
    } else if (k === 'cap') {
      g.fillStyle = '#23408e'; g.beginPath(); g.ellipse(0, -u * 0.05, u * 0.42, u * 0.2, 0, Math.PI, 0); g.fill(); g.fillRect(-u * 0.42, -u * 0.05, u * 0.84, u * 0.12);
      g.fillStyle = '#1b1b1b'; g.beginPath(); g.ellipse(u * 0.15, u * 0.1, u * 0.35, u * 0.08, 0, 0, Math.PI); g.fill();
      g.fillStyle = '#f3cc2f'; g.beginPath(); g.arc(0, -u * 0.12, u * 0.07, 0, 7); g.fill();
    }
    g.restore();
  }

  // ---------- dice faces ----------
  var PIPS = { 1: [[.5, .5]], 2: [[.25, .25], [.75, .75]], 3: [[.25, .25], [.5, .5], [.75, .75]], 4: [[.25, .25], [.75, .25], [.25, .75], [.75, .75]], 5: [[.25, .25], [.75, .25], [.5, .5], [.25, .75], [.75, .75]], 6: [[.25, .22], [.75, .22], [.25, .5], [.75, .5], [.25, .78], [.75, .78]] };
  function faceTex(v, speed) {
    var n = 128, cv = document.createElement('canvas'); cv.width = cv.height = n;
    var g = cv.getContext('2d');
    g.fillStyle = speed ? '#d7312d' : '#fbfaf5'; g.fillRect(0, 0, n, n);
    g.fillStyle = speed ? '#fff' : '#1b1b1b';
    if (typeof v === 'number') PIPS[v].forEach(function (p) { g.beginPath(); g.arc(p[0] * n, p[1] * n, n * 0.09, 0, 7); g.fill(); });
    else if (v === 'R') { // rickshaw
      g.fillRect(n * .22, n * .4, n * .5, n * .25); g.beginPath(); g.moveTo(n * .22, n * .4); g.lineTo(n * .3, n * .25); g.lineTo(n * .66, n * .25); g.lineTo(n * .72, n * .4); g.fill();
      g.beginPath(); g.arc(n * .3, n * .7, n * .08, 0, 7); g.arc(n * .64, n * .7, n * .08, 0, 7); g.fill();
      g.fillRect(n * .72, n * .5, n * .12, n * .05);
    } else { // bus
      g.fillRect(n * .15, n * .3, n * .7, n * .35);
      g.fillStyle = '#d7312d'; for (var k = 0; k < 4; k++) g.fillRect(n * (.2 + k * .16), n * .35, n * .11, n * .1);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(n * .3, n * .68, n * .08, 0, 7); g.arc(n * .7, n * .68, n * .08, 0, 7); g.fill();
    }
    var t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }

  // ---------- scene ----------
  var R = {}; // renderer state
  var V3 = function (x, y, z) { return new THREE.Vector3(x, y, z); };

  function init(container, opts) {
    opts = opts || {};
    R.low = !!opts.low;
    R.cont = container;
    var renderer = new THREE.WebGLRenderer({ antialias: !R.low, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, R.low ? 1 : 1.5));
    renderer.shadowMap.enabled = !R.low;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);
    R.renderer = renderer;
    var scene = new THREE.Scene(); R.scene = scene;
    scene.background = new THREE.Color('#9ed3f0');
    scene.fog = new THREE.Fog('#9ed3f0', 60, 140);
    var cam = new THREE.PerspectiveCamera(40, 1, 0.5, 400); R.cam = cam;
    R.orbit = { az: 0, el: 0.95, dist: 36, tx: 0, tz: 1.5, goal: null };

    R.hemi = new THREE.HemisphereLight('#dff1ff', '#3d5a2f', 0.9); scene.add(R.hemi);
    var sun = new THREE.DirectionalLight('#fff3dc', 1.6); R.sun = sun;
    sun.position.set(18, 30, 12);
    sun.castShadow = !R.low;
    sun.shadow.mapSize.set(1024, 1024);
    var sc = sun.shadow.camera; sc.left = sc.bottom = -16; sc.right = sc.top = 16; sc.near = 5; sc.far = 80;
    sun.shadow.bias = -0.0008;
    scene.add(sun);

    // ground + city
    var ground = new THREE.Mesh(new THREE.CircleGeometry(160, 48), new THREE.MeshLambertMaterial({ color: '#7fae5f' }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -1.2; ground.receiveShadow = !R.low; scene.add(ground);
    // road ring
    var road = new THREE.Mesh(new THREE.RingGeometry(16.5, 20, 64), new THREE.MeshLambertMaterial({ color: '#5b5b5f' }));
    road.rotation.x = -Math.PI / 2; road.position.y = -1.18; scene.add(road);
    buildCity(scene);

    // board
    var tex = new THREE.CanvasTexture(boardTexture(2048));
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    var side = new THREE.MeshLambertMaterial({ color: '#0b4d34' });
    var top = new THREE.MeshLambertMaterial({ map: tex });
    var board = new THREE.Mesh(new THREE.BoxGeometry(S, 0.5, S), [side, side, top, side, side, side]);
    board.receiveShadow = !R.low; scene.add(board); R.board = board;
    // table
    var table = new THREE.Mesh(new THREE.BoxGeometry(S + 3, 1, S + 3), new THREE.MeshLambertMaterial({ color: '#6b3f24' }));
    table.position.y = -0.75; table.receiveShadow = !R.low; scene.add(table);

    var trimMat = new THREE.MeshStandardMaterial({ color: '#d4a93a', metalness: 0.7, roughness: 0.3 });
    [[0, H + 0.12, S + 0.5, 0.24], [0, -H - 0.12, S + 0.5, 0.24], [H + 0.12, 0, 0.24, S + 0.5], [-H - 0.12, 0, 0.24, S + 0.5]].forEach(function (t) {
      var tm = new THREE.Mesh(new THREE.BoxGeometry(t[2], 0.62, t[3]), trimMat); tm.position.set(t[0], -0.02, t[1]); scene.add(tm);
    });
    R.ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthWrite: false }));
    R.ring.rotation.x = -Math.PI / 2; R.ring.position.y = TOP + 0.015; R.ring.visible = false; scene.add(R.ring);
    R.tokens = []; R.ownMarks = {}; R.bld = {}; R.dice = [];
    R.hl = new THREE.Mesh(new THREE.BoxGeometry(1, 0.04, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35 }));
    R.hl.visible = false; scene.add(R.hl);
    R.markers = [];

    // dice
    R.faceTex = {};
    [1, 2, 3, 4, 5, 6].forEach(function (v) { R.faceTex['w' + v] = faceTex(v, false); });
    [1, 2, 3, 'R', 'B'].forEach(function (v) { R.faceTex['s' + v] = faceTex(v, true); });
    for (var d = 0; d < 3; d++) {
      var mats = []; for (var f = 0; f < 6; f++) mats.push(new THREE.MeshStandardMaterial({ map: R.faceTex[d === 2 ? 's1' : 'w1'], roughness: 0.35 }));
      var dm = new THREE.Mesh(roundedBox(0.72, 0.09), mats);
      dm.castShadow = !R.low; dm.visible = false; scene.add(dm); R.dice.push(dm);
    }

    // interaction
    R.ray = new THREE.Raycaster(); R.mouse = new THREE.Vector2();
    var el = renderer.domElement, drag = null, pts = {}, pinch = null;
    function pinchDist() { var a = Object.values(pts); return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); }
    el.addEventListener('pointerdown', function (e) {
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(pts).length === 2) { pinch = { d: pinchDist(), dist: R.orbit.dist }; drag = null; return; }
      drag = { x: e.clientX, y: e.clientY, az: R.orbit.az, el: R.orbit.el, moved: false }; el.setPointerCapture(e.pointerId);
    });
    function lift(e) { delete pts[e.pointerId]; if (Object.keys(pts).length < 2) pinch = null; }
    el.addEventListener('pointercancel', function (e) { lift(e); drag = null; });
    el.addEventListener('pointermove', function (e) {
      if (pts[e.pointerId]) pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (pinch && Object.keys(pts).length === 2) {
        var d = pinchDist(); if (d > 10) { R.orbit.dist = Math.max(14, Math.min(70, pinch.dist * pinch.d / d)); R.orbit.goal = null; dirty(); }
        return;
      }
      if (!drag) { hover(e); return; }
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      if (drag.moved) { R.orbit.az = drag.az - dx * 0.006; R.orbit.el = Math.max(0.35, Math.min(1.45, drag.el + dy * 0.004)); R.orbit.goal = null; dirty(); }
    });
    el.addEventListener('pointerup', function (e) {
      var wasPinch = !!pinch; lift(e);
      if (wasPinch) { drag = null; return; }
      if (drag && !drag.moved) { var sq = pick(e); if (sq >= 0 && R.onPick) R.onPick(sq); }
      drag = null;
    });
    el.addEventListener('wheel', function (e) { e.preventDefault(); R.orbit.dist = Math.max(14, Math.min(70, R.orbit.dist * (1 + e.deltaY * 0.001))); R.orbit.goal = null; dirty(); }, { passive: false });
    R.ro = new ResizeObserver(resize); R.ro.observe(container);
    // phones report the new size a little after they turn, so measure again a few times
    var rzT = [];
    function resizeSoon() { rzT.forEach(clearTimeout); resize(); rzT = [120, 350, 800, 1500].map(function (ms) { return setTimeout(resize, ms); }); }
    addEventListener('orientationchange', resizeSoon); addEventListener('resize', resizeSoon);
    if (window.visualViewport) visualViewport.addEventListener('resize', resizeSoon);
    resize();
    R.time = 0; R.dayT = 0; R.dayGoal = 0; R.anims = []; R.last = performance.now();
    loop();
  }
  function roundedBox(s, r) {
    var seg = 5, h = s / 2, g = new THREE.BoxGeometry(s, s, s, seg, seg, seg);
    var p = g.attributes.position, v = new THREE.Vector3(), inner = new THREE.Vector3();
    for (var i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      inner.set(Math.max(-h + r, Math.min(h - r, v.x)), Math.max(-h + r, Math.min(h - r, v.y)), Math.max(-h + r, Math.min(h - r, v.z)));
      v.sub(inner); if (v.lengthSq() > 0) v.setLength(r); v.add(inner);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  }

  function windowTex(lit) {
    var cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
    var g = cv.getContext('2d');
    g.fillStyle = lit ? '#000' : '#fff'; g.fillRect(0, 0, 64, 128);
    for (var y = 6; y < 124; y += 14) for (var x = 6; x < 60; x += 14) {
      var on = Math.random() < 0.55;
      g.fillStyle = lit ? (on ? '#ffd27a' : '#000') : (on ? '#9fb7c9' : '#6f8796');
      g.fillRect(x, y, 8, 9);
    }
    var t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  function buildCity(scene) {
    var n = R.low ? 70 : 160;
    var geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
    R.winMat = new THREE.MeshLambertMaterial({ color: '#ffffff', map: windowTex(false), emissive: '#ffffff', emissiveMap: windowTex(true), emissiveIntensity: 0 });
    var mesh = new THREE.InstancedMesh(geo, R.winMat, n);
    var m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    var palette = ['#e9d8b4', '#d9b38c', '#f2efe6', '#c8d7e0', '#e6c3a5', '#b9c9a8', '#f0d9a0', '#d0b8d8', '#e8a87c', '#9fc5c9'];
    var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    R.rnd = rnd;
    var roofs = [];
    for (var i = 0; i < n; i++) {
      var a = rnd() * Math.PI * 2, r = 22 + rnd() * 42;
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      var h = 1.5 + rnd() * (r < 30 ? 4 : 10), w = 1.8 + rnd() * 2.5, d = w * (0.7 + rnd() * 0.6);
      var ang = rnd() * 3;
      q.setFromAxisAngle(V3(0, 1, 0), ang);
      m.compose(V3(x, -1.2, z), q, V3(w, h, d));
      mesh.setMatrixAt(i, m); mesh.setColorAt(i, col.set(palette[i % palette.length]));
      if (i % 3 === 0) roofs.push([x, -1.2 + h, z, w, d, ang]);
    }
    scene.add(mesh);
    // water tanks on some roofs
    var tankGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.5, 8); tankGeo.translate(0, 0.25, 0);
    var tanks = new THREE.InstancedMesh(tankGeo, new THREE.MeshLambertMaterial({ color: '#2b2b2b' }), roofs.length);
    roofs.forEach(function (r, k) { m.compose(V3(r[0], r[1], r[2]), q.identity(), V3(1, 1, 1)); tanks.setMatrixAt(k, m); });
    scene.add(tanks);
    // trees
    var treeGeo = new THREE.ConeGeometry(0.9, 2.6, 7); treeGeo.translate(0, 1.3, 0);
    var trunkGeo = new THREE.CylinderGeometry(0.12, 0.15, 0.6, 6); trunkGeo.translate(0, 0.3, 0);
    var nt = R.low ? 40 : 80;
    var trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshLambertMaterial({ color: '#2f7a3a' }), nt);
    var trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: '#6b4a2b' }), nt);
    for (i = 0; i < nt; i++) {
      a = rnd() * Math.PI * 2; r = 15.2 + rnd() * 0.8 + (i % 3 === 0 ? 6 : 0);
      var s = 0.8 + rnd() * 0.6;
      m.compose(V3(Math.cos(a) * r, -0.6, Math.sin(a) * r), q.identity(), V3(1, s, 1)); trees.setMatrixAt(i, m);
      m.compose(V3(Math.cos(a) * r, -1.2, Math.sin(a) * r), q.identity(), V3(1, 1, 1)); trunks.setMatrixAt(i, m);
      trees.setColorAt(i, col.set(i % 2 ? '#2f7a3a' : '#3d8f45'));
    }
    scene.add(trees); scene.add(trunks);
    // lane markings on the ring road
    var dashGeo = new THREE.BoxGeometry(0.9, 0.02, 0.12);
    var dashes = new THREE.InstancedMesh(dashGeo, new THREE.MeshBasicMaterial({ color: '#f5f0dc' }), 70);
    for (i = 0; i < 70; i++) { a = i / 70 * Math.PI * 2; q.setFromAxisAngle(V3(0, 1, 0), -a + Math.PI / 2); m.compose(V3(Math.cos(a) * 18.25, -1.16, Math.sin(a) * 18.25), q, V3(1, 1, 1)); dashes.setMatrixAt(i, m); }
    scene.add(dashes);
    // street lamps
    var nl = 24;
    var poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.4, 6); poleGeo.translate(0, 1.2, 0);
    var poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshLambertMaterial({ color: '#3a3f44' }), nl);
    R.lampMat = new THREE.MeshBasicMaterial({ color: '#7d7a6e' });
    var bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6), R.lampMat, nl);
    var glowTex = (function () { var c = document.createElement('canvas'); c.width = c.height = 64; var g = c.getContext('2d'); var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,214,130,1)'); gr.addColorStop(1, 'rgba(255,214,130,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    R.glows = [];
    for (i = 0; i < nl; i++) {
      a = i / nl * Math.PI * 2 + 0.13; r = 20.3;
      m.compose(V3(Math.cos(a) * r, -1.2, Math.sin(a) * r), q.identity(), V3(1, 1, 1)); poles.setMatrixAt(i, m);
      m.compose(V3(Math.cos(a) * r, 1.25, Math.sin(a) * r), q.identity(), V3(1, 1, 1)); bulbs.setMatrixAt(i, m);
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.position.set(Math.cos(a) * r, 1.25, Math.sin(a) * r); sp.scale.set(2.4, 2.4, 1); scene.add(sp); R.glows.push(sp);
    }
    scene.add(poles); scene.add(bulbs);
    // cars on the ring road
    R.cars = [];
    var carCols = ['#d7312d', '#f3cc2f', '#2a9df4', '#ffffff', '#2ec27e', '#ff7f11', '#9b5de5', '#222'];
    var nc = R.low ? 4 : 9;
    for (i = 0; i < nc; i++) {
      var car = new THREE.Group();
      var body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 0.55), new THREE.MeshLambertMaterial({ color: carCols[i % carCols.length] })); body.position.y = 0.3; car.add(body);
      var cab = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 0.5), new THREE.MeshLambertMaterial({ color: '#cfe3ef' })); cab.position.set(-0.05, 0.6, 0); car.add(cab);
      var hl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.4), new THREE.MeshBasicMaterial({ color: '#fff6c0' })); hl.position.set(0.56, 0.3, 0); car.add(hl);
      var lane = i % 2 ? 17.6 : 18.9, dir = i % 2 ? 1 : -1;
      car.position.y = -1.2; scene.add(car);
      R.cars.push({ g: car, a: rnd() * Math.PI * 2, r: lane, sp: (0.05 + rnd() * 0.05) * dir });
    }
    // landmarks: a mosque with domes and minarets, and a tall monument tower
    var white = new THREE.MeshLambertMaterial({ color: '#f2efe6' }), sand = new THREE.MeshLambertMaterial({ color: '#c9643b' });
    var mosque = new THREE.Group();
    var base = new THREE.Mesh(new THREE.BoxGeometry(12, 3, 7), sand); base.position.y = 1.5; mosque.add(base);
    [-3.6, 0, 3.6].forEach(function (x, k) { var dm = new THREE.Mesh(new THREE.SphereGeometry(k === 1 ? 2.1 : 1.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), white); dm.position.set(x, 3, 0); mosque.add(dm); });
    [[-6, -3.5], [6, -3.5], [-6, 3.5], [6, 3.5]].forEach(function (p) {
      var t = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 9, 10), sand); t.position.set(p[0], 4.5, p[1]); mosque.add(t);
      var c = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.3, 10), white); c.position.set(p[0], 7.5, p[1]); mosque.add(c);
      var top = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 10), white); top.position.set(p[0], 9.6, p[1]); mosque.add(top);
    });
    mosque.position.set(-24, -1.2, -40); mosque.rotation.y = 0.5; scene.add(mosque);
    var tower = new THREE.Group();
    var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.6, 16, 16), white); shaft.position.y = 8; tower.add(shaft);
    var ring = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.4, 16), white); ring.position.y = 10; tower.add(ring);
    var cap = new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 10), white); cap.position.y = 16.4; tower.add(cap);
    var pad = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 1, 16), white); pad.position.y = 0.5; tower.add(pad);
    tower.position.set(34, -1.2, -24); scene.add(tower);
    // clouds
    R.clouds = [];
    var cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 });
    for (i = 0; i < (R.low ? 4 : 8); i++) {
      var cl = new THREE.Group();
      for (var k = 0; k < 4; k++) { var b = new THREE.Mesh(new THREE.SphereGeometry(1.6 + rnd() * 1.2, 10, 8), cloudMat); b.position.set(k * 1.8 - 2.7, rnd() * 0.6, rnd() * 1.2); b.scale.y = 0.6; cl.add(b); }
      cl.position.set(-70 + rnd() * 140, 26 + rnd() * 8, -70 + rnd() * 100); scene.add(cl);
      R.clouds.push(cl);
    }
    R.cloudMat = cloudMat;
    // rain for stormy nights
    var nr = R.low ? 500 : 1400, rp = new Float32Array(nr * 6);
    for (i = 0; i < nr; i++) { var rx = (rnd() - 0.5) * 60, ry = rnd() * 30, rz = (rnd() - 0.5) * 60; rp.set([rx, ry, rz, rx + 0.08, ry - 0.7, rz], i * 6); }
    var rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    R.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#9fb6d9', transparent: true, opacity: 0 }));
    R.rain.visible = false; scene.add(R.rain);
  }

  // ---------- tokens ----------
  function makeToken(kind, color) {
    var g = new THREE.Group();
    var main = new THREE.MeshStandardMaterial({ color: color, roughness: 0.4, metalness: 0.25 });
    var dark = new THREE.MeshStandardMaterial({ color: '#222', roughness: 0.6 });
    var light = new THREE.MeshStandardMaterial({ color: '#f5efe0', roughness: 0.5 });
    var gold = new THREE.MeshStandardMaterial({ color: '#e0b43c', roughness: 0.3, metalness: 0.6 });
    function add(geo, mat, x, y, z, rx, ry, rz) { var m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.rotation.set(rx || 0, ry || 0, rz || 0); m.castShadow = !R.low; g.add(m); return m; }
    add(new THREE.CylinderGeometry(0.42, 0.46, 0.08, 24), main, 0, 0.04, 0);
    var wheel = new THREE.CylinderGeometry(0.13, 0.13, 0.08, 14);
    if (kind === 'rickshaw') {
      add(new THREE.BoxGeometry(0.62, 0.3, 0.42), main, -0.02, 0.33, 0);
      add(new THREE.BoxGeometry(0.5, 0.06, 0.46), dark, -0.06, 0.66, 0);
      add(new THREE.BoxGeometry(0.06, 0.26, 0.4), dark, -0.3, 0.52, 0);
      add(new THREE.BoxGeometry(0.2, 0.18, 0.2), main, 0.33, 0.3, 0);
      add(wheel, dark, 0.38, 0.15, 0, Math.PI / 2); add(wheel, dark, -0.2, 0.15, 0.23, Math.PI / 2); add(wheel, dark, -0.2, 0.15, -0.23, Math.PI / 2);
    } else if (kind === 'truck') {
      add(new THREE.BoxGeometry(0.22, 0.3, 0.36), light, 0.27, 0.3, 0);
      add(new THREE.BoxGeometry(0.5, 0.42, 0.4), main, -0.1, 0.36, 0);
      add(new THREE.BoxGeometry(0.3, 0.16, 0.42), gold, -0.02, 0.66, 0);
      add(new THREE.ConeGeometry(0.08, 0.16, 3), gold, 0.27, 0.53, 0);
      [[0.27, 0.17], [0.27, -0.17], [-0.22, 0.17], [-0.22, -0.17]].forEach(function (p) { add(wheel, dark, p[0], 0.15, p[1], Math.PI / 2); });
    } else if (kind === 'bat') {
      add(new THREE.BoxGeometry(0.2, 0.62, 0.08), light, 0, 0.4, 0);
      add(new THREE.BoxGeometry(0.06, 0.62, 0.09), main, 0, 0.4, 0.002);
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.32, 10), main, 0, 0.87, 0);
      add(new THREE.SphereGeometry(0.1, 12, 10), new THREE.MeshStandardMaterial({ color: '#c62828', roughness: 0.5 }), 0.24, 0.18, 0.05);
    } else if (kind === 'chai') {
      add(new THREE.CylinderGeometry(0.34, 0.3, 0.05, 24), light, 0, 0.1, 0);
      add(new THREE.CylinderGeometry(0.24, 0.17, 0.36, 22), main, 0, 0.31, 0);
      add(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 22), new THREE.MeshStandardMaterial({ color: '#b5713a' }), 0, 0.48, 0);
      add(new THREE.TorusGeometry(0.1, 0.03, 8, 16), main, 0.25, 0.32, 0);
      add(new THREE.TorusGeometry(0.06, 0.015, 6, 12, Math.PI), light, 0, 0.65, 0, 0, 0, 0);
    } else if (kind === 'camel') {
      var body = add(new THREE.SphereGeometry(0.25, 16, 12), main, 0, 0.5, 0); body.scale.set(1.25, 0.75, 0.8);
      add(new THREE.SphereGeometry(0.15, 12, 10), main, -0.03, 0.7, 0);
      add(new THREE.CylinderGeometry(0.06, 0.08, 0.38, 10), main, 0.3, 0.68, 0, 0, 0, -0.55);
      add(new THREE.BoxGeometry(0.2, 0.1, 0.1), main, 0.45, 0.86, 0);
      [[0.18, 0.1], [0.18, -0.1], [-0.18, 0.1], [-0.18, -0.1]].forEach(function (p) { add(new THREE.CylinderGeometry(0.035, 0.03, 0.4, 8), main, p[0], 0.25, p[1]); });
      add(new THREE.BoxGeometry(0.3, 0.04, 0.42), gold, -0.03, 0.62, 0);
    } else { // kite
      var shape = new THREE.Shape(); shape.moveTo(0, 0.42); shape.lineTo(0.26, 0); shape.lineTo(0, -0.32); shape.lineTo(-0.26, 0); shape.lineTo(0, 0.42);
      var kg = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false });
      add(kg, main, 0, 0.62, -0.015);
      add(new THREE.CylinderGeometry(0.012, 0.012, 0.74, 6), light, 0, 0.62, 0.02);
      add(new THREE.CylinderGeometry(0.012, 0.012, 0.52, 6), light, 0, 0.66, 0.02, 0, 0, Math.PI / 2);
      add(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), dark, 0, 0.18, 0);
      add(new THREE.ConeGeometry(0.06, 0.1, 6), gold, 0, 0.25, 0.04, Math.PI, 0, 0);
    }
    g.scale.setScalar(1.15);
    return g;
  }

  // token placement on a square
  function tokenSpot(sq, slot, count, inJail) {
    var c = sqCenter(sq), inn = inward(sq);
    if (sq === 10) {
      if (inJail) return { x: c.x + 0.55 + (slot % 2) * 0.7, z: c.z - 0.55 - Math.floor(slot / 2) * 0.6 };
      // visiting: along outer edges
      var vs = [[-0.88, 0.88], [-0.88, 0.1], [-0.1, 0.88], [-0.88, -0.65], [0.65, 0.88], [-0.88, -1.2]];
      return { x: c.x + vs[slot][0], z: c.z + vs[slot][1] };
    }
    if (count === 1) return { x: c.x - inn.x * 0.35, z: c.z - inn.z * 0.35 };
    var col = slot % 2, row = Math.floor(slot / 2);
    var along = { x: -inn.z, z: inn.x };
    var a = (col - 0.5) * 0.85 * (sq % 10 === 0 ? 1.4 : 1), b = (row - (Math.ceil(count / 2) - 1) / 2) * 0.75 - 0.2;
    return { x: c.x + along.x * a - inn.x * b, z: c.z + along.z * a - inn.z * b };
  }

  function setPlayers(pl) {
    R.tokens.forEach(function (t) { R.scene.remove(t.mesh); });
    R.tokens = pl.map(function (p, i) {
      var m = makeToken(K.TOKENS[p.tk].id, K.COLORS[p.c]);
      R.scene.add(m);
      return { mesh: m, pos: p.pos, busy: false };
    });
    dirty();
  }

  function layoutTokens(st, skip) {
    var groups = {};
    st.pl.forEach(function (p, i) {
      if (p.out) { R.tokens[i].mesh.visible = false; return; }
      var key = p.pos === 10 ? (p.jail ? 'j' : 'v') : p.pos;
      (groups[key] = groups[key] || []).push(i);
    });
    Object.keys(groups).forEach(function (key) {
      var list = groups[key];
      list.forEach(function (i, slot) {
        var t = R.tokens[i]; if (!t || t.busy || i === skip) return;
        var p = st.pl[i];
        var sp = tokenSpot(p.pos, slot, list.length, !!p.jail);
        t.mesh.visible = true;
        t.target = { x: sp.x, z: sp.z, ry: dirFor(p.pos) };
        t.pos = p.pos;
      });
    });
    dirty();
  }
  function dirFor(sq) { return sq < 10 ? Math.PI : sq < 20 ? Math.PI / 2 : sq < 30 ? 0 : -Math.PI / 2; }

  // hop a token along squares. returns promise
  function moveToken(i, from, steps, jump, fast) {
    var t = R.tokens[i]; if (!t) return Promise.resolve();
    t.busy = true; t.target = null;
    var path = [];
    if (jump || steps === 0) path.push(null);
    else { var dir = steps > 0 ? 1 : -1; for (var k = 1; k <= Math.abs(steps); k++) path.push((from + dir * k + 40) % 40); }
    var dest = jump || steps === 0 ? null : path[path.length - 1];
    return new Promise(function (res) {
      var idx = 0;
      function hop() {
        if (idx >= path.length) { t.busy = false; res(); return; }
        var sq = path[idx++];
        var start = { x: t.mesh.position.x, z: t.mesh.position.z };
        var end, h = 0.9, dur = fast ? 90 : 170;
        if (sq === null) { end = t.jumpTo; h = 4; dur = 650; }
        else { var c = sqCenter(sq), inn = inward(sq); end = { x: c.x - inn.x * 0.35, z: c.z - inn.z * 0.35 }; }
        if (!end) { t.busy = false; res(); return; }
        var ry0 = t.mesh.rotation.y, ry1 = sq === null ? ry0 : dirFor(sq);
        if (ry1 - ry0 > Math.PI) ry1 -= Math.PI * 2; if (ry0 - ry1 > Math.PI) ry1 += Math.PI * 2;
        anim(dur, function (k) {
          var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          t.mesh.position.x = start.x + (end.x - start.x) * e;
          t.mesh.position.z = start.z + (end.z - start.z) * e;
          t.mesh.position.y = TOP + Math.sin(Math.PI * k) * h;
          t.mesh.rotation.y = ry0 + (ry1 - ry0) * Math.min(1, k * 2);
        }).then(function () { if (sq !== null && R.onStep) R.onStep(sq, i); hop(); });
        if (sq !== null) R.orbit.goal = { tx: end.x * 0.85, tz: end.z * 0.85 + 1.5, dist: 20 * (R.fit || 1), k: 0.08 };
      }
      hop();
    });
  }
  function setJumpTarget(i, sq, jail) {
    if (R.tokens[i]) R.tokens[i].jumpTo = tokenSpot(sq, 0, 1, !!jail);
  }

  // ---------- ownership & buildings ----------
  function syncBoard(st) {
    K.OWNABLE.forEach(function (sq) {
      var o = st.own[sq], key = sq;
      var mark = R.ownMarks[key];
      if (!o) { if (mark) { R.scene.remove(mark); delete R.ownMarks[key]; } }
      else {
        var col = K.COLORS[st.pl[o.o].c];
        if (!mark) {
          var c = sqCenter(sq), inn = inward(sq);
          var horiz = inn.z !== 0;
          mark = new THREE.Mesh(new THREE.BoxGeometry(horiz ? W * 0.9 : 0.35, 0.06, horiz ? 0.35 : W * 0.9), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 }));
          mark.position.set(c.x - inn.x * (C / 2 + 0.25), TOP - 0.02, c.z - inn.z * (C / 2 + 0.25));
          // outside the board edge: a coloured lip
          mark.position.set(c.x - inn.x * (C / 2 + 0.2), TOP - 0.2, c.z - inn.z * (C / 2 + 0.2));
          mark.scale.y = 6;
          R.scene.add(mark); R.ownMarks[key] = mark;
          pop(mark);
        }
        mark.material.color.set(col);
        mark.material.opacity = o.m ? 0.35 : 1; mark.material.transparent = !!o.m;
      }
      // buildings
      var want = o && B[sq].t === 'prop' ? o.h : 0;
      var have = R.bld[sq] || (R.bld[sq] = { n: 0, meshes: [] });
      if (have.n !== want) {
        have.meshes.forEach(function (m) { R.scene.remove(m); });
        have.meshes = [];
        var c2 = sqCenter(sq), inn2 = inward(sq), along = { x: -inn2.z, z: inn2.x };
        var bandOff = C / 2 - C * 0.11;
        if (want === 5) {
          var hotel = makeHotel(); hotel.position.set(c2.x + inn2.x * bandOff, TOP, c2.z + inn2.z * bandOff);
          hotel.rotation.y = dirFor(sq); R.scene.add(hotel); have.meshes.push(hotel); if (want > have.n) pop(hotel);
        } else for (var k = 0; k < want; k++) {
          var hs = makeHouse(); var off = (k - (want - 1) / 2) * 0.42;
          hs.position.set(c2.x + inn2.x * bandOff + along.x * off, TOP, c2.z + inn2.z * bandOff + along.z * off);
          hs.rotation.y = dirFor(sq); R.scene.add(hs); have.meshes.push(hs);
          if (k >= have.n) pop(hs);
        }
        have.n = want;
      }
    });
    // windows glow with houses: nothing else
    dirty();
  }
  var houseMat, roofMat, hotelMat;
  function makeHouse() {
    houseMat = houseMat || new THREE.MeshStandardMaterial({ color: '#2fa35a', roughness: 0.5 });
    roofMat = roofMat || new THREE.MeshStandardMaterial({ color: '#1d6e3b', roughness: 0.5 });
    var g = new THREE.Group();
    var b = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.3), houseMat); b.position.y = 0.13; b.castShadow = !R.low; g.add(b);
    var r = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.18, 4), roofMat); r.position.y = 0.35; r.rotation.y = Math.PI / 4; r.castShadow = !R.low; g.add(r);
    return g;
  }
  function makeHotel() {
    hotelMat = hotelMat || new THREE.MeshStandardMaterial({ color: '#d7312d', roughness: 0.45 });
    var g = new THREE.Group();
    var b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.42), hotelMat); b.position.y = 0.28; b.castShadow = !R.low; g.add(b);
    var t = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.36), hotelMat); t.position.y = 0.68; t.castShadow = !R.low; g.add(t);
    var d = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#e0b43c', metalness: 0.5, roughness: 0.3 }));
    d.position.y = 0.8; g.add(d);
    return g;
  }
  function pop(m) {
    m.scale.multiplyScalar(0.01);
    var s0 = m.scale.clone().multiplyScalar(100);
    anim(380, function (k) { var e = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2); m.scale.copy(s0).multiplyScalar(Math.max(0.01, e)); });
  }

  // ---------- dice physics ----------
  var AX = null;
  function simulate(n, seed) {
    AX = AX || [V3(1, 0, 0), V3(-1, 0, 0), V3(0, 1, 0), V3(0, -1, 0), V3(0, 0, 1), V3(0, 0, -1)];
    var s = seed || 1; function rnd() { s = (s * 16807) % 2147483647; return s / 2147483647; }
    var hs = 0.36, wall = H - C - 0.4, ground = TOP + hs, g = 30, e = 0.35, mu = 0.45;
    var m = 1, invI = 6 / (m * (2 * hs) * (2 * hs));
    var corners = []; [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) { [-1, 1].forEach(function (c) { corners.push(V3(a * hs, b * hs, c * hs)); }); }); });
    var bodies = [];
    var side = Math.floor(rnd() * 4), ang = side * Math.PI / 2 + (rnd() - 0.5) * 0.5;
    for (var i = 0; i < n; i++) {
      var off = (i - (n - 1) / 2) * 1.1;
      var bx = Math.cos(ang) * 4.8 - Math.sin(ang) * off, bz = Math.sin(ang) * 4.8 + Math.cos(ang) * off;
      var sp = 11 + rnd() * 4;
      bodies.push({
        p: V3(bx, 2.6 + rnd(), bz), v: V3(-Math.cos(ang) * sp + (rnd() - 0.5) * 2, 2 + rnd() * 2, -Math.sin(ang) * sp + (rnd() - 0.5) * 2),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6)),
        w: V3((rnd() - 0.5) * 30, (rnd() - 0.5) * 30, (rnd() - 0.5) * 30), still: 0
      });
    }
    var frames = [], dt = 1 / 240, tmp = new THREE.Vector3(), rv = new THREE.Vector3(), vp = new THREE.Vector3(), J = new THREE.Vector3(), cr = new THREE.Vector3(), tq = new THREE.Quaternion();
    var normals = [V3(0, 1, 0), V3(-1, 0, 0), V3(1, 0, 0), V3(0, 0, -1), V3(0, 0, 1)];
    for (var step = 0; step < 240 * 4; step++) {
      var allStill = true;
      bodies.forEach(function (b) {
        if (b.still > 40) return;
        allStill = false;
        b.v.y -= g * dt;
        b.p.addScaledVector(b.v, dt);
        tq.set(b.w.x * dt * 0.5, b.w.y * dt * 0.5, b.w.z * dt * 0.5, 0).multiply(b.q);
        b.q.x += tq.x; b.q.y += tq.y; b.q.z += tq.z; b.q.w += tq.w; b.q.normalize();
        for (var iter = 0; iter < 2; iter++) corners.forEach(function (c) {
          rv.copy(c).applyQuaternion(b.q); tmp.copy(b.p).add(rv);
          var tests = [ground - hs - tmp.y, tmp.x - wall, -wall - tmp.x, tmp.z - wall, -wall - tmp.z];
          for (var k = 0; k < 5; k++) {
            var depth = tests[k]; if (depth <= 0) continue;
            var n = normals[k];
            vp.copy(b.w).cross(rv).add(b.v);
            var vn = vp.dot(n);
            if (vn < 0) {
              cr.copy(rv).cross(n);
              var jn = -(1 + e) * vn / (1 / m + invI * cr.lengthSq());
              J.copy(n).multiplyScalar(jn);
              b.v.addScaledVector(J, 1 / m); b.w.addScaledVector(cr.copy(rv).cross(J), invI);
              // friction
              vp.copy(b.w).cross(rv).add(b.v);
              var vt = vp.addScaledVector(n, -vp.dot(n)); var vtl = vt.length();
              if (vtl > 1e-4) {
                vt.multiplyScalar(1 / vtl);
                cr.copy(rv).cross(vt);
                var jt = -vtl / (1 / m + invI * cr.lengthSq());
                jt = Math.max(-mu * jn, Math.min(mu * jn, jt));
                J.copy(vt).multiplyScalar(jt);
                b.v.addScaledVector(J, 1 / m); b.w.addScaledVector(cr.copy(rv).cross(J), invI);
              }
            }
            b.p.addScaledVector(n, depth * 0.5);
          }
        });
        b.v.multiplyScalar(0.999); b.w.multiplyScalar(0.996);
        if (b.p.y < ground + 0.15 && b.v.length() < 0.25 && b.w.length() < 0.6) b.still++; else b.still = 0;
      });
      // dice vs dice (spheres)
      for (var a = 0; a < n; a++) for (var c2 = a + 1; c2 < n; c2++) {
        var A = bodies[a], Bb = bodies[c2];
        tmp.copy(Bb.p).sub(A.p); var d = tmp.length(), min = hs * 2.3;
        if (d < min && d > 1e-5) {
          tmp.multiplyScalar(1 / d);
          A.p.addScaledVector(tmp, -(min - d) / 2); Bb.p.addScaledVector(tmp, (min - d) / 2);
          var rel = Bb.v.clone().sub(A.v).dot(tmp);
          if (rel < 0) { A.v.addScaledVector(tmp, rel * 0.9); Bb.v.addScaledVector(tmp, -rel * 0.9); }
        }
      }
      if (step % 4 === 0) frames.push(bodies.map(function (b) { return { p: b.p.clone(), q: b.q.clone() }; }));
      if (allStill) break;
    }
    // settle: rotate each die to sit flat on its most upward face
    var settle = [];
    bodies.forEach(function (b, i) {
      var best = 0, by = -2;
      AX.forEach(function (ax, k) { var y = ax.clone().applyQuaternion(b.q).y; if (y > by) { by = y; best = k; } });
      var cur = AX[best].clone().applyQuaternion(b.q);
      var fix = new THREE.Quaternion().setFromUnitVectors(cur, V3(0, 1, 0));
      var qEnd = fix.multiply(b.q.clone());
      settle.push({ top: best, q0: b.q.clone(), q1: qEnd, p: V3(b.p.x, ground, b.p.z) });
    });
    for (var f = 1; f <= 8; f++) frames.push(settle.map(function (s) { return { p: s.p, q: s.q0.clone().slerp(s.q1, f / 8) }; }));
    return { frames: frames, tops: settle.map(function (s) { return s.top; }) };
  }
  // assign textures so the top face shows value v
  function paintDie(mesh, top, v, speed) {
    var opp = top ^ 1; // pairs (0,1),(2,3),(4,5)
    var faces = new Array(6);
    if (!speed) {
      faces[top] = v; faces[opp] = 7 - v;
      var rest = [1, 2, 3].filter(function (x) { return x !== v && x !== 7 - v; });
      var others = [0, 2, 4].filter(function (a) { return a !== (top & ~1); });
      others.forEach(function (a, k) { faces[a] = rest[k]; faces[a + 1] = 7 - rest[k]; });
      faces.forEach(function (fv, k) { mesh.material[k].map = R.faceTex['w' + fv]; mesh.material[k].needsUpdate = true; });
    } else {
      var pool = [1, 2, 3, 'R', 'R', 'B']; pool.splice(pool.indexOf(v), 1);
      for (var k = 0; k < 6; k++) faces[k] = k === top ? v : pool.shift();
      faces.forEach(function (fv, k) { mesh.material[k].map = R.faceTex['s' + fv]; mesh.material[k].needsUpdate = true; });
    }
  }
  function rollDice(values, fast) {
    var n = values.length;
    var sim = simulate(n, (Math.random() * 1e6) | 0 + 1);
    R.dice.forEach(function (d, i) { d.visible = i < n; });
    for (var i = 0; i < n; i++) paintDie(R.dice[i], sim.tops[i], values[i], i === 2);
    R.orbit.goal = { tx: 0, tz: 1.2, dist: 15 * (R.fit || 1), k: 0.12 };
    var frames = sim.frames, dur = frames.length * (1000 / 60) * (fast ? 0.6 : 1);
    if (R.onDiceSound) R.onDiceSound();
    return anim(dur, function (k) {
      var f = frames[Math.min(frames.length - 1, Math.floor(k * (frames.length - 1)))];
      for (var i = 0; i < n; i++) { R.dice[i].position.copy(f[i].p); R.dice[i].quaternion.copy(f[i].q); }
    });
  }
  function hideDice() { R.dice.forEach(function (d) { d.visible = false; }); dirty(); }

  // ---------- animation core ----------
  function anim(dur, fn) {
    return new Promise(function (res) { R.anims.push({ t0: performance.now(), dur: dur, fn: fn, res: res }); dirty(); });
  }
  var needs = true;
  function dirty() { needs = true; }
  function follow(x, z, dist) {
    R.orbit.goal = { tx: x * 0.6, tz: z * 0.6 + 1.5, dist: dist || 28 };
    dirty();
  }
  function focusSquare(sq) {
    var c = sqCenter(sq);
    R.orbit.goal = { tx: c.x * 0.9, tz: c.z * 0.9 + 1.5, dist: 14 * (R.fit || 1), k: 0.09 }; dirty();
  }
  function overview() { R.orbit.goal = { tx: 0, tz: 1.5, dist: 36 * (R.fit || 1) }; dirty(); }
  function setDay(round) {
    // cycle: day -> golden -> night -> dawn every 8 rounds
    R.dayGoal = ((round - 1) % 8) / 8;
    dirty();
  }
  var DAY = [
    { bg: '#9ed3f0', sun: 1.6, hemi: 0.9, sc: '#fff3dc', glow: 0 },
    { bg: '#f2b179', sun: 1.1, hemi: 0.7, sc: '#ffc48a', glow: 0.2 },
    { bg: '#1c2547', sun: 0.35, hemi: 0.45, sc: '#9fb4ff', glow: 1 },
    { bg: '#c9b3d9', sun: 0.9, hemi: 0.7, sc: '#ffd9c2', glow: 0.3 }
  ];
  var cA, cB;
  function applyDay(t) {
    cA = cA || new THREE.Color(); cB = cB || new THREE.Color();
    var x = t * 4, i = Math.floor(x) % 4, j = (i + 1) % 4, f = x - Math.floor(x);
    f = f < 0.6 ? 0 : (f - 0.6) / 0.4;
    var a = DAY[i], b = DAY[j];
    R.scene.background.copy(cA.set(a.bg).lerp(cB.set(b.bg), f));
    R.scene.fog.color.copy(R.scene.background);
    R.sun.intensity = a.sun + (b.sun - a.sun) * f;
    R.sun.color.copy(cA.set(a.sc).lerp(cB.set(b.sc), f));
    R.hemi.intensity = a.hemi + (b.hemi - a.hemi) * f;
    var glow = a.glow + (b.glow - a.glow) * f;
    R.winMat.emissiveIntensity = glow;
    R.night = glow;
    if (R.glows) R.glows.forEach(function (sp) { sp.material.opacity = Math.max(0, glow - 0.15); });
    if (R.lampMat) R.lampMat.color.setRGB(0.49 + glow * 0.5, 0.48 + glow * 0.36, 0.43 + glow * 0.05);
    if (R.cloudMat) R.cloudMat.color.setRGB(1 - glow * 0.55, 1 - glow * 0.52, 1 - glow * 0.4);
    if (R.rain) { R.rain.visible = glow > 0.6 && !R.low; R.rain.material.opacity = Math.max(0, (glow - 0.6) * 1.2); }
  }

  function loop() {
    requestAnimationFrame(loop);
    var now = performance.now();
    var active = R.anims.length > 0;
    for (var i = R.anims.length - 1; i >= 0; i--) {
      var a = R.anims[i], k = Math.min(1, (now - a.t0) / a.dur);
      try { a.fn(k); } catch (e) { k = 1; console.error(e); }
      if (k >= 1) { R.anims.splice(i, 1); a.res(); }
    }
    // tokens easing to targets
    R.tokens.forEach(function (t) {
      if (t.busy || !t.target) return;
      var m = t.mesh, dx = t.target.x - m.position.x, dz = t.target.z - m.position.z, dy = TOP - m.position.y;
      if (Math.abs(dx) + Math.abs(dz) + Math.abs(dy) > 0.002) { m.position.x += dx * 0.2; m.position.z += dz * 0.2; m.position.y += dy * 0.2; active = true; }
      var dr = t.target.ry - m.rotation.y; if (Math.abs(dr) > 0.002) { m.rotation.y += dr * 0.2; active = true; }
    });
    // camera
    var o = R.orbit;
    if (o.goal) {
      var d = Math.abs(o.goal.tx - o.tx) + Math.abs(o.goal.tz - o.tz) + Math.abs(o.goal.dist - o.dist);
      var kk = o.goal.k || 0.05; if (d > 0.01) { o.tx += (o.goal.tx - o.tx) * kk; o.tz += (o.goal.tz - o.tz) * kk; o.dist += (o.goal.dist - o.dist) * kk; active = true; }
    }
    if (Math.abs(R.dayGoal - R.dayT) > 0.001) {
      var diff = R.dayGoal - R.dayT; if (diff < -0.5) diff += 1; if (diff > 0.5) diff -= 1;
      R.dayT = (R.dayT + Math.sign(diff) * Math.min(Math.abs(diff), 0.004) + 1) % 1; applyDay(R.dayT); active = true;
    }
    if (R.spin) { o.az += 0.0012; active = true; }
    // ambient life: cars, clouds, rain, lightning (drawn at ~30 fps when nothing else moves)
    var dtA = Math.min(0.1, (now - (R.lastAmb || now)) / 1000);
    if (active || now - (R.lastAmb || 0) > 33) {
      R.lastAmb = now;
      if (R.cars) R.cars.forEach(function (c) { c.a += c.sp * dtA * 3; c.g.position.x = Math.cos(c.a) * c.r; c.g.position.z = Math.sin(c.a) * c.r; c.g.rotation.y = -c.a + (c.sp > 0 ? -Math.PI / 2 : Math.PI / 2); });
      if (R.clouds) R.clouds.forEach(function (c) { c.position.x += dtA * 0.8; if (c.position.x > 80) c.position.x = -80; });
      if (R.rain && R.rain.visible) {
        R.rain.position.y -= dtA * 26; if (R.rain.position.y < -28) R.rain.position.y += 28;
        R.rain.position.x = o.tx; R.rain.position.z = o.tz;
        if (!R.flash && Math.random() < dtA / 7) { R.flash = now; }
      }
      if (R.flash) { var fk = (now - R.flash) / 180; R.hemi.intensity = (R.hemiBase || 0.45) + (fk < 1 ? 2.2 * (1 - fk) : 0); if (fk >= 1) R.flash = 0; } else R.hemiBase = R.hemi.intensity;
      if (R.ring && R.ring.visible) {
        var tk = R.tokens[R.activeIdx];
        if (tk) { R.ring.position.x = tk.mesh.position.x; R.ring.position.z = tk.mesh.position.z; var sc = 1 + Math.sin(now / 260) * 0.08; R.ring.scale.set(sc, sc, sc); R.ring.material.opacity = 0.55 + Math.sin(now / 260) * 0.25; }
      }
      active = true;
    }
    if (R.hl.visible) { R.hl.material.opacity = 0.25 + Math.sin(now / 200) * 0.12; active = true; }
    if (!active && !needs) return;
    needs = false;
    var cam = R.cam;
    cam.position.set(o.tx + Math.sin(o.az) * Math.cos(o.el) * o.dist, Math.sin(o.el) * o.dist, o.tz + Math.cos(o.az) * Math.cos(o.el) * o.dist);
    cam.lookAt(o.tx, 0, o.tz - 1.5);
    R.renderer.render(R.scene, cam);
  }
  function resize() {
    var w = R.cont.clientWidth, h = R.cont.clientHeight;
    if (!w || !h) return;
    R.renderer.setSize(w, h, false);
    R.renderer.domElement.style.width = '100%'; R.renderer.domElement.style.height = '100%';
    R.cam.aspect = w / h;
    // fit board on narrow screens
    var asp = w / h;
    R.cam.fov = asp < 1 ? 55 : 40;
    // farther back on tall/narrow screens so the whole board fits
    R.fit = asp < 0.6 ? 1.55 : asp < 0.8 ? 1.35 : asp < 1 ? 1.2 : asp < 1.3 ? 1.08 : 1;
    if (!R.orbit.goal && R.lastFit && R.lastFit !== R.fit) R.orbit.dist *= R.fit / R.lastFit;
    R.lastFit = R.fit;
    R.cam.updateProjectionMatrix();
    dirty();
  }
  function pick(e) {
    var r = R.renderer.domElement.getBoundingClientRect();
    R.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    R.ray.setFromCamera(R.mouse, R.cam);
    var hit = R.ray.intersectObject(R.board, false)[0];
    if (!hit) return -1;
    return squareAt(hit.point.x, hit.point.z);
  }
  function hover(e) {
    var sq = pick(e);
    R.renderer.domElement.style.cursor = sq >= 0 ? 'pointer' : 'grab';
  }
  function highlight(sq) {
    if (sq < 0 || sq === undefined || sq === null) { R.hl.visible = false; dirty(); return; }
    var c = sqCenter(sq), corner = sq % 10 === 0, horiz = sq < 10 || (sq > 20 && sq < 30);
    R.hl.scale.set(corner ? C : horiz ? W : C, 1, corner ? C : horiz ? C : W);
    R.hl.position.set(c.x, TOP + 0.03, c.z); R.hl.visible = true; dirty();
  }
  function setActive(i, color) {
    R.activeIdx = i;
    if (i < 0 || !R.tokens[i]) { R.ring.visible = false; dirty(); return; }
    R.ring.material.color.set(color || '#fff'); R.ring.visible = true; dirty();
  }
  var coinGeo, coinMat;
  function coinBurst(i) {
    var t = R.tokens[i]; if (!t || !t.mesh.visible) return;
    coinGeo = coinGeo || new THREE.CylinderGeometry(0.14, 0.14, 0.04, 14);
    coinMat = coinMat || new THREE.MeshStandardMaterial({ color: '#f3cc2f', metalness: 0.8, roughness: 0.25, emissive: '#5a4300' });
    var coins = [], p0 = t.mesh.position;
    for (var k = 0; k < 10; k++) {
      var c = new THREE.Mesh(coinGeo, coinMat); c.position.set(p0.x, TOP + 0.8, p0.z);
      c.userData = { vx: (Math.random() - 0.5) * 3, vy: 4 + Math.random() * 3, vz: (Math.random() - 0.5) * 3, rx: Math.random() * 12 };
      R.scene.add(c); coins.push(c);
    }
    var last = 0;
    anim(900, function (k) {
      var dt = (k - last) * 0.9; last = k;
      coins.forEach(function (c) { var u = c.userData; u.vy -= 14 * dt; c.position.x += u.vx * dt; c.position.y += u.vy * dt; c.position.z += u.vz * dt; c.rotation.x += u.rx * dt; c.scale.setScalar(Math.max(0.01, 1 - Math.max(0, k - 0.6) * 2.5)); });
    }).then(function () { coins.forEach(function (c) { R.scene.remove(c); }); });
  }
  function confetti() {
    var n = R.low ? 80 : 220, geo = new THREE.PlaneGeometry(0.22, 0.12), bits = [];
    var cols = ['#e63946', '#2a9df4', '#2ec27e', '#f5b700', '#9b5de5', '#ff7f11', '#ffffff'];
    for (var k = 0; k < n; k++) {
      var m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: cols[k % cols.length], side: THREE.DoubleSide }));
      m.position.set((Math.random() - 0.5) * 24, 10 + Math.random() * 10, (Math.random() - 0.5) * 24);
      m.userData = { v: 2 + Math.random() * 3, s: Math.random() * 6, ph: Math.random() * 6 };
      R.scene.add(m); bits.push(m);
    }
    var last = 0;
    anim(5000, function (k) {
      var dt = (k - last) * 5; last = k;
      bits.forEach(function (b) { var u = b.userData; b.position.y = Math.max(TOP + 0.02, b.position.y - u.v * dt); b.position.x += Math.sin(k * 20 + u.ph) * dt; b.rotation.x += u.s * dt; b.rotation.y += u.s * dt * 0.7; });
    }).then(function () { setTimeout(function () { bits.forEach(function (b) { R.scene.remove(b); }); dirty(); }, 4000); });
  }
  // straight-on view at the start of a game; looks down more steeply on tall phone screens
  function resetView() {
    resize();
    R.spin = false;
    var asp = R.cont.clientWidth / Math.max(1, R.cont.clientHeight);
    R.orbit.az = 0;
    R.orbit.el = asp < 0.8 ? 1.2 : asp < 1 ? 1.1 : 0.95;
    R.orbit.goal = { tx: 0, tz: 1.5, dist: 36 * (R.fit || 1), k: 0.12 };
    dirty();
  }
  function setSpin(on) { R.spin = !!on; if (on) { R.orbit.goal = { tx: 0, tz: 1.5, dist: 40 * (R.fit || 1) }; R.orbit.el = 0.75; } dirty(); }
  function clearBoard() {
    for (var k in R.ownMarks) R.scene.remove(R.ownMarks[k]); R.ownMarks = {};
    for (var b in R.bld) R.bld[b].meshes.forEach(function (m) { R.scene.remove(m); }); R.bld = {};
    setPlayers([]); hideDice(); highlight(-1);
  }

  K.Scene = {
    init: init, setPlayers: setPlayers, layoutTokens: layoutTokens, moveToken: moveToken, setJumpTarget: setJumpTarget,
    syncBoard: syncBoard, rollDice: rollDice, hideDice: hideDice, follow: follow, overview: overview, focusSquare: focusSquare, setDay: setDay,
    highlight: highlight, setSpin: setSpin, resetView: resetView, setActive: setActive, coinBurst: coinBurst, confetti: confetti, clearBoard: clearBoard, sqCenter: sqCenter, squareAt: squareAt, dirty: dirty,
    set onPick(f) { R.onPick = f; }, set onStep(f) { R.onStep = f; }, set onDiceSound(f) { R.onDiceSound = f; },
    get ready() { return !!R.renderer; }
  };
})();
