/* Saanp Seedhi in 3D: truck-art board, tapered patterned snakes with heads and tongues, bamboo ladders,
   physics dice, hops, ladder climbs and snake slides. */
import { THREE, createStage, makePawn, createDice, canvasTex, ease } from './stage3d.js';

const C = 1.4, TOP = 0.2, HALF = C * 5;
const SNAKE_COLS = [['#2f9e44', '#f3cc2f'], ['#d6336c', '#ffd8e4'], ['#1c7ed6', '#fff4dc'], ['#7048e8', '#ffb020'], ['#e8590c', '#1e2456'], ['#0ca678', '#ff2e7e'], ['#5c940d', '#fff4dc'], ['#c2255c', '#f3cc2f']];
function sq(n) { // centre of square n (1..100), or the start spot for 0
  if (n <= 0) return { x: -HALF + 1.2, z: HALF + 1.75 };
  const r = Math.floor((n - 1) / 10), k = (n - 1) % 10, c = r % 2 ? 9 - k : k;
  return { x: (c - 4.5) * C, z: (4.5 - r) * C };
}

export function createSnakesScene(colors) {
  const S = { onPick: null };
  let stage, pawns = [], dice, st0 = null, deco = [], snakes = [], ladders = [], layoutKey = '';
  const cols = colors.map(c => c.hex);

  function paintBoard() {
    const N = 2048, cell = N / 10, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d');
    const pal = ['#ffd27a', '#fff4dc', '#9fe7dc', '#fff4dc', '#ffb3c8', '#fff4dc', '#c3cbff', '#fff4dc'];
    for (let n = 1; n <= 100; n++) {
      const r = Math.floor((n - 1) / 10), k = (n - 1) % 10, c = r % 2 ? 9 - k : k;
      const x = c * cell, y = (9 - r) * cell;
      g.fillStyle = n === 100 ? '#f3cc2f' : pal[(r + c) % 2 ? (r * 3 + c) % 8 | 1 : (r + c * 2) % 8 & 6];
      g.fillRect(x, y, cell, cell);
      // a little painted flower in the corner of the plain squares
      if ((r + c) % 2 === 0 && n !== 100) {
        g.save(); g.translate(x + cell * .8, y + cell * .8); g.fillStyle = 'rgba(30,36,86,.12)';
        for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.ellipse(0, -cell * .08, cell * .035, cell * .08, 0, 0, 7); g.fill(); }
        g.restore();
      }
      g.strokeStyle = 'rgba(30,36,86,.35)'; g.lineWidth = 3; g.strokeRect(x, y, cell, cell);
      g.fillStyle = '#1e2456'; g.font = '800 ' + Math.round(cell * (n === 100 ? .42 : .3)) + 'px "Baloo 2", system-ui'; g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillText(String(n), x + cell * .09, y + cell * .04);
    }
    g.font = '800 ' + Math.round(cell * .2) + 'px "Baloo 2", system-ui'; g.fillStyle = '#b3243c';
    const s1 = sq(1); void s1; g.fillText('START', cell * .09, 9 * cell + cell * .62);
    g.strokeStyle = '#1e2456'; g.lineWidth = 14; g.strokeRect(7, 7, N - 14, N - 14);
    return cv;
  }
  function buildBoard() {
    const T = THREE, sc = stage.scene;
    const top = new T.MeshStandardMaterial({ map: canvasTex(paintBoard(), stage), roughness: .7, envMapIntensity: .25 });
    const wood = new T.MeshStandardMaterial({ color: '#2a1610', roughness: .45, metalness: .1 });
    const board = new T.Mesh(new T.BoxGeometry(C * 10, .4, C * 10), [wood, wood, top, wood, wood, wood]);
    board.receiveShadow = true; sc.add(board);
    const gold = new T.MeshStandardMaterial({ color: '#e3b33a', metalness: .95, roughness: .22 });
    const W = C * 10, F = .8;
    [[0, -(W / 2 + F / 2), W + 2 * F, F], [0, W / 2 + F / 2, W + 2 * F, F], [-(W / 2 + F / 2), 0, F, W], [W / 2 + F / 2, 0, F, W]].forEach(([x, z, w, d]) => {
      const f = new T.Mesh(new T.BoxGeometry(w, .6, d), wood); f.position.set(x, 0, z); f.castShadow = f.receiveShadow = true; sc.add(f);
    });
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { const s = new T.Mesh(new T.SphereGeometry(.36, 24, 16), gold); s.position.set(a * (W / 2 + F / 2), .36, b * (W / 2 + F / 2)); s.castShadow = true; sc.add(s); });
    // start mat beside square 1
    const st = sq(0);
    const mat = new T.Mesh(new T.CylinderGeometry(.95, .95, .12, 40), new T.MeshStandardMaterial({ color: '#ff2e7e', roughness: .5 }));
    mat.position.set(st.x, -.44, st.z); mat.receiveShadow = true; sc.add(mat);
    const ring = new T.Mesh(new T.TorusGeometry(.9, .05, 8, 48), gold); ring.rotation.x = Math.PI / 2; ring.position.set(st.x, -.38, st.z); sc.add(ring);
  }

  // ---------- snakes ----------
  function stripeTex(a, b) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 64; const g = cv.getContext('2d');
    g.fillStyle = a; g.fillRect(0, 0, 512, 64);
    for (let i = 0; i < 16; i++) { const x = i * 32; g.fillStyle = b; g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 16, 8); g.lineTo(x + 32, 32); g.lineTo(x + 16, 56); g.fill(); g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(x + 16, 32, 4, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, 0, 512, 10);
    const t = canvasTex(cv, stage); t.wrapS = THREE.RepeatWrapping; return t;
  }
  function makeSnake(h, t, idx) {
    const T = THREE, A = sq(h), B = sq(t);
    const dx = B.x - A.x, dz = B.z - A.z, len = Math.hypot(dx, dz), nx = -dz / len, nz = dx / len;
    const pts = [], n = Math.max(4, Math.round(len / 1.6)), amp = Math.min(1.1, .35 + len * .06);
    for (let i = 0; i <= n; i++) {
      const k = i / n, w = (i === 0 || i === n) ? 0 : Math.sin(k * Math.PI * (n > 6 ? 3 : 2) + idx) * amp;
      pts.push(new T.Vector3(A.x + dx * k + nx * w, TOP + .2, A.z + dz * k + nz * w));
    }
    const curve = new T.CatmullRomCurve3(pts, false, 'catmullrom', .5);
    const segs = Math.max(40, Math.round(len * 14)), radial = 14;
    const geo = new T.TubeGeometry(curve, segs, 1, radial, false);
    const pos = geo.attributes.position, P = new T.Vector3(), v = new T.Vector3();
    for (let i = 0; i <= segs; i++) {
      const k = i / segs; curve.getPointAt(k, P);
      const r = (.25 - .19 * Math.pow(k, 1.3)) * (k < .06 ? .8 + k * 3 : 1);
      for (let j = 0; j <= radial; j++) { const id = i * (radial + 1) + j; v.fromBufferAttribute(pos, id).sub(P).multiplyScalar(r); v.add(P); v.y = Math.max(TOP + .03, v.y); pos.setXYZ(id, v.x, v.y, v.z); }
    }
    geo.computeVertexNormals();
    const pair = SNAKE_COLS[idx % SNAKE_COLS.length], tex = stripeTex(pair[0], pair[1]); tex.repeat.set(Math.max(2, Math.round(len * 1.3)), 1);
    const body = new T.Mesh(geo, new T.MeshPhysicalMaterial({ map: tex, roughness: .35, clearcoat: .7, clearcoatRoughness: .25 }));
    body.castShadow = true;
    // head
    const grp = new T.Group(); grp.add(body);
    const head = new T.Group();
    const skull = new T.Mesh(new T.SphereGeometry(.34, 24, 18), new T.MeshPhysicalMaterial({ color: pair[0], roughness: .35, clearcoat: .7 }));
    skull.scale.set(1, .62, 1.3); skull.castShadow = true; head.add(skull);
    const eyeW = new T.MeshStandardMaterial({ color: '#ffffff', roughness: .2 }), eyeB = new T.MeshStandardMaterial({ color: '#111', roughness: .1 });
    [-1, 1].forEach(sd => { const e = new T.Mesh(new T.SphereGeometry(.09, 14, 10), eyeW); e.position.set(sd * .17, .13, .2); head.add(e); const p = new T.Mesh(new T.SphereGeometry(.05, 10, 8), eyeB); p.position.set(sd * .19, .16, .27); head.add(p); });
    const tongue = new T.Group(), tm = new T.MeshStandardMaterial({ color: '#e5383b' });
    const t0 = new T.Mesh(new T.BoxGeometry(.04, .02, .3), tm); t0.position.z = .15; tongue.add(t0);
    [-1, 1].forEach(sd => { const f = new T.Mesh(new T.BoxGeometry(.03, .02, .12), tm); f.position.set(sd * .03, 0, .33); f.rotation.y = sd * .5; tongue.add(f); });
    tongue.position.set(0, -.02, .38); head.add(tongue);
    const start = curve.getPointAt(0), dir = curve.getTangentAt(0.02).multiplyScalar(-1);
    head.position.copy(start); head.position.y = TOP + .32; head.lookAt(start.x + dir.x, head.position.y, start.z + dir.z);
    grp.add(head);
    stage.scene.add(grp);
    return { grp, curve, head, tongue, h, t, phase: Math.random() * 6 };
  }
  // ---------- ladders ----------
  function makeLadder(a, b) {
    const T = THREE, A = sq(a), B = sq(b), grp = new T.Group();
    const dx = B.x - A.x, dz = B.z - A.z, len = Math.hypot(dx, dz), nx = -dz / len, nz = dx / len, w = .3;
    const bamboo = new T.MeshStandardMaterial({ color: '#c8913a', roughness: .5 }), node = new T.MeshStandardMaterial({ color: '#8a5a1e', roughness: .6 });
    const up = new T.Vector3(0, 1, 0);
    const rod = (x1, z1, x2, z2, r, mat, y1, y2) => {
      const p1 = new T.Vector3(x1, y1, z1), p2 = new T.Vector3(x2, y2, z2), d = p2.clone().sub(p1), L = d.length();
      const m = new T.Mesh(new T.CylinderGeometry(r, r, L, 12), mat); m.position.copy(p1).add(p2).multiplyScalar(.5); m.quaternion.setFromUnitVectors(up, d.normalize()); m.castShadow = true; grp.add(m); return m;
    };
    const y0 = TOP + .12, y1 = TOP + .45; // a gentle lean towards the top square
    [-1, 1].forEach(sd => {
      rod(A.x + nx * w * sd, A.z + nz * w * sd, B.x + nx * w * sd, B.z + nz * w * sd, .07, bamboo, y0, y1);
      for (let k = .2; k < len; k += 1.1) { const f = k / len; const m = new T.Mesh(new T.TorusGeometry(.075, .02, 6, 14), node); m.position.set(A.x + dx * f + nx * w * sd, y0 + (y1 - y0) * f, A.z + dz * f + nz * w * sd); m.lookAt(m.position.x + dx, m.position.y + (y1 - y0), m.position.z + dz); grp.add(m); }
    });
    const rungs = Math.max(2, Math.floor(len / .55));
    for (let i = 1; i < rungs; i++) { const f = i / rungs, cx = A.x + dx * f, cz = A.z + dz * f, y = y0 + (y1 - y0) * f; rod(cx - nx * w, cz - nz * w, cx + nx * w, cz + nz * w, .045, bamboo, y, y); }
    stage.scene.add(grp);
    return { grp, a, b, y0, y1 };
  }
  function buildLayout(st) {
    const key = JSON.stringify([st.snakes, st.ladders]); if (key === layoutKey) return; layoutKey = key;
    deco.forEach(o => stage.scene.remove(o)); deco = [];
    ladders = st.ladders.map(([a, b]) => makeLadder(a, b));
    snakes = st.snakes.map(([h, t], i) => makeSnake(h, t, i));
    deco = ladders.map(l => l.grp).concat(snakes.map(s => s.grp));
  }

  // ---------- pawns ----------
  const OFF = [[0, 0], [-.3, -.25], [.3, -.25], [-.3, .25], [.3, .25], [0, -.4]];
  function spots(st) {
    const g = {}; st.pl.forEach((p, i) => { if (!p.out) (g[p.pos] = g[p.pos] || []).push(i); });
    const out = {};
    Object.keys(g).forEach(k => { const list = g[k], base = sq(+k); list.forEach((i, j) => { const o = list.length > 1 ? OFF[(j + 1) % 6] : OFF[0]; out[i] = { x: base.x + o[0], z: base.z + o[1], sc: list.length > 1 ? .72 : .9, y: +k === 0 ? -.38 : TOP }; }); });
    return out;
  }
  function place(st) {
    const sp = spots(st);
    st.pl.forEach((p, i) => { const m = pawns[i]; if (!m) return; m.visible = !p.out; const s = sp[i]; if (s) { m.position.set(s.x, s.y, s.z); m.scale.setScalar(s.sc); } m.rotation.set(0, 0, 0); });
    stage.dirty();
  }
  async function hopTo(m, x, z, y, h) {
    const x0 = m.position.x, z0 = m.position.z, yA = m.position.y;
    await stage.anim(190, k => { m.position.x = x0 + (x - x0) * k; m.position.z = z0 + (z - z0) * k; m.position.y = yA + (y - yA) * k + Math.sin(k * Math.PI) * (h || .6); });
  }

  S.init = container => {
    stage = createStage(container, { size: C * 10 + 3.4, skyTop: '#1f5d4c', skyMid: '#14303a', rim: '#9fe7dc' });
    buildBoard();
    dice = createDice(stage, 2, .95);
    // idle life: tongues flicker, heads sway
    stage.addIdle(now => snakes.forEach(s => { const f = (Math.sin(now / 160 + s.phase) + 1) / 2; s.tongue.scale.z = .2 + (Math.sin(now / 900 + s.phase) > .6 ? f : 0) * .9; s.head.rotation.z = Math.sin(now / 1100 + s.phase) * .12; }));
  };
  S.reset = (st, ctx) => {
    st0 = st; void ctx;
    buildLayout(st);
    pawns.forEach(m => stage.scene.remove(m));
    pawns = st.pl.map(p => { const m = makePawn(cols[p.color], { scale: .9 }); stage.scene.add(m); return m; });
    place(st); dice.hide();
    stage.view.az = 0; stage.resetZoom(); stage.placeCam(); stage.dirty();
  };
  S.resetView = () => { stage.setView({ az: 0 }); stage.resetZoom(); };
  S.sync = st => { st0 = st; buildLayout(st); place(st); };
  S.turn = () => { };
  S.fast = e => { if (e.k === 'roll') dice.hide(); };
  S.play = async (e, st, fx) => {
    const m = pawns[e.p], pl = st.pl[e.p];
    if (e.k === 'roll') {
      fx.sound.dice();
      const from = m ? new THREE.Vector3(Math.max(-6, Math.min(6, m.position.x)), 0, HALF + 1) : new THREE.Vector3(0, 0, HALF);
      await dice.roll(e.v, { floor: TOP, bounds: { minX: -HALF + .3, maxX: HALF - .3, minZ: -HALF + .3, maxZ: HALF - .3 }, from, to: new THREE.Vector3(from.x * .3, 0, -1) });
      if (e.v.indexOf(6) >= 0) fx.banner(e.v.length > 1 ? 'A six!' : 'Six!', 700);
      return;
    }
    if (e.k === 'move') {
      await dice.hide();
      if (!m) return;
      m.scale.setScalar(.9);
      for (let j = 0; j < e.path.length; j++) { const s = sq(e.path[j]); fx.sound.hop(j); await hopTo(m, s.x, s.z, TOP); }
      return;
    }
    if (e.k === 'ladder') {
      const l = ladders[e.i]; if (!m || !l) return;
      fx.sound.climb(); fx.banner('Seedhi!', 900);
      const A = sq(e.from), B = sq(e.to), len = Math.hypot(B.x - A.x, B.z - A.z);
      await stage.anim(Math.max(700, len * 160), k => { const q = ease.inOut(k); m.position.set(A.x + (B.x - A.x) * q, l.y0 + .1 + (l.y1 - l.y0) * q + Math.abs(Math.sin(q * len * 2.2)) * .12, A.z + (B.z - A.z) * q); });
      await hopTo(m, B.x, B.z, TOP, .3);
      stage.sparkle(m.position, '#f3cc2f');
      return;
    }
    if (e.k === 'snake') {
      const s = snakes[e.i]; if (!m || !s) return;
      fx.sound.hiss(); fx.banner('Saanp!', 900);
      // gulp
      await stage.anim(350, k => { const p = 1 + Math.sin(k * Math.PI) * .35; s.head.scale.set(p, p, p); m.scale.setScalar(.9 * (1 - Math.sin(k * Math.PI) * .3)); });
      const len = s.curve.getLength(), P = new THREE.Vector3();
      await stage.anim(Math.max(900, len * 170), k => { s.curve.getPointAt(ease.inOut(k), P); m.position.set(P.x, P.y + .1, P.z); m.rotation.y = k * Math.PI * 6; });
      const B = sq(e.to); await hopTo(m, B.x, B.z, TOP, .25); m.rotation.set(0, 0, 0);
      return;
    }
    if (e.k === 'bump') {
      if (!m) return; fx.sound.capture(); const s0 = sq(0);
      const p0 = m.position.clone();
      await stage.anim(800, k => { const q = ease.inOut(k); m.position.set(p0.x + (s0.x - p0.x) * q, p0.y + Math.sin(k * Math.PI) * 4, p0.z + (s0.z - p0.z) * q); m.rotation.x = k * Math.PI * 4; });
      m.rotation.set(0, 0, 0);
      return;
    }
    if (e.k === 'win') { const w = sq(100); stage.confetti(new THREE.Vector3(w.x, TOP, w.z), 1.4); return; }
    if (e.k === 'nomove') { fx.banner(e.text.length < 30 ? e.text : 'No move', 1000); await new Promise(r => setTimeout(r, 700)); return; }
    if (e.k === 'set' || e.k === 'leave') { place(st); return; }
    void pl;
  };
  return S;
}
