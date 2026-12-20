/* Ludo in 3D: hand-painted board, glossy pawns, physics die, hops, captures, home bursts. */
import { THREE, createStage, makePawn, createDice, canvasTex, ease } from './stage3d.js';

const L = window.K.Ludo;
// the 52 track squares as [row, col] on the 15x15 grid, clockwise from Red's start
const TRACK = (() => {
  const t = [];
  for (let c = 1; c <= 5; c++) t.push([6, c]);
  for (let r = 5; r >= 0; r--) t.push([r, 6]);
  t.push([0, 7]);
  for (let r = 0; r <= 5; r++) t.push([r, 8]);
  for (let c = 9; c <= 14; c++) t.push([6, c]);
  t.push([7, 14]);
  for (let c = 14; c >= 9; c--) t.push([8, c]);
  for (let r = 9; r <= 14; r++) t.push([r, 8]);
  t.push([14, 7]);
  for (let r = 14; r >= 9; r--) t.push([r, 6]);
  for (let c = 5; c >= 0; c--) t.push([8, c]);
  t.push([7, 0]); t.push([6, 0]);
  return t;
})();
const LANE = [k => [7, 1 + k], k => [1 + k, 7], k => [7, 13 - k], k => [13 - k, 7]];
const YARD = [[-4.5, -4.5], [4.5, -4.5], [4.5, 4.5], [-4.5, 4.5]];
const PAD = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const HOMEP = [[-1, 0], [0, -1], [1, 0], [0, 1]];
const TOP = 0.2; // board surface height

export function createLudoScene(colors) {
  const S = { onPick: null };
  let stage, pawns = [], dice, st0 = null, mine = [], cols = colors.map(c => c.hex), bob = null, lastRoller = 0;

  function cellXZ(r, c) { return [c - 7, r - 7]; }
  // where a token sits (before spreading tokens that share a square)
  function spot(color, t, k) {
    if (t < 0) { const y = YARD[color], p = PAD[k % 4]; return { key: 'y' + color + k, x: y[0] + p[0] * 1.05, z: y[1] + p[1] * 1.05 }; }
    if (t === L.HOME) { const h = HOMEP[color]; return { key: 'h' + color, x: h[0] * 0.95, z: h[1] * 0.95, home: true }; }
    if (t >= 100) { const rc = LANE[color](t - 100), p = cellXZ(rc[0], rc[1]); return { key: 'l' + color + (t - 100), x: p[0], z: p[1] }; }
    const rc = TRACK[(color * 13 + t) % 52], p = cellXZ(rc[0], rc[1]); return { key: 't' + ((color * 13 + t) % 52), x: p[0], z: p[1] };
  }
  const OFF = { 1: [[0, 0]], 2: [[-.2, 0], [.2, 0]], 3: [[-.2, -.18], [.2, -.18], [0, .2]], 4: [[-.2, -.2], [.2, -.2], [-.2, .2], [.2, .2]] };
  function layout(st) {
    const groups = {}, out = [];
    st.pl.forEach((p, i) => p.toks.forEach((t, k) => { const s = spot(p.color, t, k); s.i = i; s.k = k; s.out = p.out; (groups[s.key] = groups[s.key] || []).push(s); out.push(s); }));
    Object.values(groups).forEach(g => { const n = Math.min(4, g.length); g.forEach((s, j) => { const o = (OFF[n] || OFF[4])[j % 4]; s.x += o[0] * (g.length > 1 ? 1 : 0); s.z += o[1] * (g.length > 1 ? 1 : 0); s.sc = g.length > 1 || s.home ? 0.78 : 1; }); });
    return out;
  }

  // ---------- board painting ----------
  function paintBoard() {
    const N = 2048, cell = N / 15, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff6e3'; g.fillRect(0, 0, N, N);
    const X = c => c * cell, rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    // yards
    const yardRC = [[0, 0], [0, 9], [9, 9], [9, 0]];
    yardRC.forEach(([r, c], col) => {
      const base = cols[col];
      g.fillStyle = base; rr(X(c) + 6, X(r) + 6, cell * 6 - 12, cell * 6 - 12, 40); g.fill();
      // truck-art petals around the courtyard
      g.save(); g.translate(X(c) + cell * 3, X(r) + cell * 3);
      for (let i = 0; i < 16; i++) { g.rotate(Math.PI / 8); g.fillStyle = i % 2 ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.12)'; g.beginPath(); g.ellipse(0, -cell * 2.55, cell * .22, cell * .42, 0, 0, 7); g.fill(); }
      g.restore();
      g.fillStyle = '#fff6e3'; rr(X(c + 1), X(r + 1), cell * 4, cell * 4, 50); g.fill();
      g.strokeStyle = base; g.lineWidth = 10; rr(X(c + 1) + 14, X(r + 1) + 14, cell * 4 - 28, cell * 4 - 28, 40); g.stroke();
      for (let k = 0; k < 4; k++) {
        const px = X(c) + cell * 3 + PAD[k][0] * 1.05 * cell, py = X(r) + cell * 3 + PAD[k][1] * 1.05 * cell;
        g.fillStyle = base; g.beginPath(); g.arc(px, py, cell * .5, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.arc(px - cell * .12, py - cell * .14, cell * .2, 0, 7); g.fill();
      }
    });
    // track squares
    g.lineWidth = 4; g.strokeStyle = 'rgba(30,36,80,.55)';
    TRACK.forEach(([r, c], i) => {
      const startOf = [0, 13, 26, 39].indexOf(i);
      g.fillStyle = startOf >= 0 ? cols[startOf] : '#fffdf6'; g.fillRect(X(c), X(r), cell, cell); g.strokeRect(X(c), X(r), cell, cell);
      if (i % 13 === 8) star(X(c) + cell / 2, X(r) + cell / 2, cell * .34, '#f3cc2f', '#b07d00');
      if (startOf >= 0) { star(X(c) + cell / 2, X(r) + cell / 2, cell * .3, 'rgba(255,255,255,.9)', 'rgba(0,0,0,.25)'); }
    });
    for (let col = 0; col < 4; col++) for (let k = 0; k < 5; k++) { const [r, c] = LANE[col](k); g.fillStyle = cols[col]; g.fillRect(X(c), X(r), cell, cell); g.strokeRect(X(c), X(r), cell, cell); }
    // arrows into each lane
    [[7, 0, 0], [0, 7, 1], [7, 14, 2], [14, 7, 3]].forEach(([r, c, col]) => {
      g.save(); g.translate(X(c) + cell / 2, X(r) + cell / 2); g.rotate([0, Math.PI / 2, Math.PI, -Math.PI / 2][col]);
      g.fillStyle = cols[col]; g.beginPath(); g.moveTo(cell * .32, 0); g.lineTo(-cell * .12, -cell * .26); g.lineTo(-cell * .12, cell * .26); g.fill(); g.restore();
    });
    // centre
    const cx = N / 2, h = cell * 1.5;
    [[0, [-h, -h], [-h, h]], [1, [-h, -h], [h, -h]], [2, [h, -h], [h, h]], [3, [-h, h], [h, h]]].forEach(([col, a, b]) => { g.fillStyle = cols[col]; g.beginPath(); g.moveTo(cx, cx); g.lineTo(cx + a[0], cx + a[1]); g.lineTo(cx + b[0], cx + b[1]); g.fill(); });
    g.strokeStyle = 'rgba(30,36,80,.55)'; g.strokeRect(cx - h, cx - h, h * 2, h * 2);
    // frame lines
    g.strokeStyle = '#1e2456'; g.lineWidth = 12; g.strokeRect(6, 6, N - 12, N - 12);
    function star(x, y, R, fill, line) {
      g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? R * .45 : R; g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); } g.closePath();
      g.fillStyle = fill; g.fill(); g.lineWidth = 4; g.strokeStyle = line; g.stroke(); g.lineWidth = 4; g.strokeStyle = 'rgba(30,36,80,.55)';
    }
    return cv;
  }

  function buildBoard() {
    const T = THREE, sc = stage.scene;
    const top = new T.MeshStandardMaterial({ map: canvasTex(paintBoard(), stage), roughness: .7, metalness: 0, envMapIntensity: .25 });
    const wood = new T.MeshStandardMaterial({ color: '#3b1a10', roughness: .45, metalness: .1 });
    const board = new T.Mesh(new T.BoxGeometry(15, 0.4, 15), [wood, wood, top, wood, wood, wood]);
    board.receiveShadow = true; sc.add(board);
    const gold = new T.MeshStandardMaterial({ color: '#e3b33a', metalness: .95, roughness: .22 });
    [[0, -7.95, 16.6, .9], [0, 7.95, 16.6, .9], [-7.95, 0, .9, 15], [7.95, 0, .9, 15]].forEach(([x, z, w, d]) => {
      const f = new T.Mesh(new T.BoxGeometry(w, .62, d), wood); f.position.set(x, 0.01, z); f.castShadow = f.receiveShadow = true; sc.add(f);
      const t = new T.Mesh(new T.BoxGeometry(w + .02, .05, d > 1 ? d + .02 : .12), gold); t.position.set(x, .33, z + (d > 1 ? 0 : (z < 0 ? .38 : -.38))); if (d > 1) { t.scale.set(.13, 1, 1); t.position.x = x + (x < 0 ? .38 : -.38); } sc.add(t);
    });
    // gold studs at the corners
    [[-7.95, -7.95], [7.95, -7.95], [7.95, 7.95], [-7.95, 7.95]].forEach(([x, z]) => { const s = new T.Mesh(new T.SphereGeometry(.34, 24, 16), gold); s.position.set(x, .36, z); s.castShadow = true; sc.add(s); });
    // the raised home pyramid
    const h = 1.5, a = 1.5, pos = [], colArr = [];
    const faces = [[[-a, -a], [-a, a]], [[a, -a], [-a, -a]], [[a, a], [a, -a]], [[-a, a], [a, a]]];
    faces.forEach((f, i) => { const c = new T.Color(cols[i]); pos.push(0, TOP + .55, 0, f[0][0], TOP + .01, f[0][1], f[1][0], TOP + .01, f[1][1]); for (let j = 0; j < 3; j++) colArr.push(c.r, c.g, c.b); });
    const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); pg.setAttribute('color', new T.Float32BufferAttribute(colArr, 3)); pg.computeVertexNormals();
    const pyr = new T.Mesh(pg, new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .3, clearcoat: .6, transparent: true, opacity: .92 }));
    pyr.receiveShadow = true; sc.add(pyr); void h;
    const crown = new T.Mesh(new T.OctahedronGeometry(.22), gold); crown.position.set(0, TOP + .72, 0); sc.add(crown);
    stage.addIdle(now => { crown.rotation.y = now / 900; crown.position.y = TOP + .74 + Math.sin(now / 600) * .04; });
  }

  // ---------- pawns ----------
  function makePawns(st) {
    pawns.forEach(row => row.forEach(p => stage.scene.remove(p)));
    pawns = st.pl.map(p => p.toks.map((t, k) => { const m = makePawn(cols[p.color]); m.userData.i = 0; m.userData.k = k; stage.scene.add(m); return m; }));
    st.pl.forEach((p, i) => pawns[i].forEach(m => { m.userData.i = i; }));
  }
  function place(st) {
    layout(st).forEach(s => { const m = pawns[s.i] && pawns[s.i][s.k]; if (!m) return; m.position.set(s.x, TOP, s.z); m.scale.setScalar(s.sc); m.visible = !s.out; m.rotation.set(0, 0, 0); });
    stage.dirty();
  }
  function highlight(st) {
    pawns.forEach(r => r.forEach(m => { m.userData.glow.visible = false; m.userData.pick = false; }));
    if (bob) { bob(); bob = null; }
    if (!st || st.phase !== 'move') return;
    const a = L.actor(st); if (!mine.includes(a)) return;
    const owner = L.mover(st, a);
    const list = st.moves.map(k => pawns[owner][k]).filter(Boolean);
    list.forEach(m => { m.userData.glow.visible = true; m.userData.pick = true; });
    bob = stage.addTick(now => list.forEach((m, j) => { m.userData.body.position.y = m.userData.head.position.y - .74 + Math.abs(Math.sin(now / 260 + j)) * .14; m.userData.head.position.y = .74 + Math.abs(Math.sin(now / 260 + j)) * .14; m.userData.glow.material.opacity = .55 + Math.sin(now / 200) * .35; }));
  }
  function resetBob() { pawns.forEach(r => r.forEach(m => { m.userData.body.position.y = 0; m.userData.head.position.y = .74; })); }

  async function hop(m, from, to, h) {
    const x0 = m.position.x, z0 = m.position.z;
    await stage.anim(170, k => { m.position.x = x0 + (to.x - x0) * k; m.position.z = z0 + (to.z - z0) * k; m.position.y = TOP + Math.sin(k * Math.PI) * (h || .55); const sq = k > .85 ? 1 - (k - .85) * 1.2 : 1; m.scale.y = m.scale.x * sq; });
    m.scale.y = m.scale.x;
  }

  S.init = container => {
    stage = createStage(container, { size: 17, skyTop: '#33306e', rim: '#ffd27a' });
    buildBoard();
    dice = createDice(stage, 1, .9);
    stage.onTap = ray => {
      const hits = ray.intersectObjects(pawns.flat().filter(m => m.userData.pick && m.visible), true);
      if (!hits.length) return;
      let o = hits[0].object; while (o && o.userData.k === undefined) o = o.parent;
      if (o && S.onPick) S.onPick(o.userData.i, { t: 'move', k: o.userData.k });
    };
  };
  S.reset = (st, ctx) => {
    st0 = st; mine = ctx.mine || [];
    makePawns(st); place(st); highlight(null); dice.hide();
    // turn the board so your colour sits at the bottom left
    const me = mine.length === 1 ? st.pl[mine[0]].color : 3;
    stage.view.az = (3 - me) * Math.PI / 2; stage.resetZoom(); stage.placeCam(); stage.dirty();
  };
  S.resetView = () => { stage.overview(); if (st0) { const me = mine.length === 1 ? st0.pl[mine[0]].color : 3; stage.setView({ az: (3 - me) * Math.PI / 2 }); } stage.resetZoom(); };
  S.sync = st => { st0 = st; resetBob(); place(st); highlight(st); stage.overviewSoon(st.phase === 'move' ? 1600 : 900); };
  S.setFollow = v => stage.setFollow(v);
  S.follow = () => stage.follow;
  S.turn = () => { };
  S.fast = e => { if (e.k === 'roll') dice.hide(); };
  S.play = async (e, st, fx) => {
    highlight(null); resetBob();
    const pl = st.pl[e.p];
    if (e.k === 'roll') {
      lastRoller = e.p;
      const y = YARD[pl.color], from = new THREE.Vector3(y[0] * .9, 0, y[1] * .9), to = new THREE.Vector3(-y[0] * .3, 0, -y[1] * .3);
      fx.sound.dice();
      stage.focus((from.x + to.x) / 2, (from.z + to.z) / 2, .7);
      await dice.roll([e.v], { floor: TOP, bounds: { minX: -7.1, maxX: 7.1, minZ: -7.1, maxZ: 7.1 }, from, to });
      const dp = dice.meshes[0].position; stage.focus(dp.x, dp.z, .48, .16);
      await new Promise(r => setTimeout(r, 380));
      if (e.v === 6) fx.banner('Six!', 700);
      return;
    }
    if (e.k === 'move') {
      dice.hide();
      const m = pawns[e.p][e.t]; if (!m) return;
      m.scale.setScalar(1);
      const color = pl.color;
      stage.focus(m.position.x, m.position.z, .58, .12);
      for (let j = 0; j < e.path.length; j++) {
        const t = e.path[j], s = spot(color, t, e.t);
        stage.focus(s.x, s.z, .58, .14);
        fx.sound.hop(j);
        await hop(m, null, { x: s.x, z: s.z }, e.path.length === 1 && e.from < 0 ? 1.1 : .55);
      }
      if (e.path[e.path.length - 1] === L.HOME) { fx.sound.home(); stage.sparkle(m.position, cols[color]); }
      return;
    }
    if (e.k === 'cap') {
      fx.sound.capture(); fx.banner('Captured!', 900);
      stage.focus(0, 0, .9, .1);
      await Promise.all(e.caps.map(c => {
        const m = pawns[c.p] && pawns[c.p][c.t]; if (!m) return null;
        const p0 = m.position.clone(), s = spot(st.pl[c.p].color, -1, c.t);
        return stage.anim(800, k => { const q = ease.inOut(k); m.position.set(p0.x + (s.x - p0.x) * q, TOP + Math.sin(k * Math.PI) * 4, p0.z + (s.z - p0.z) * q); m.rotation.z = k * Math.PI * 4; m.scale.setScalar(1); }).then(() => { m.rotation.set(0, 0, 0); });
      }));
      return;
    }
    if (e.k === 'finish') { stage.focus(HOMEP[pl.color][0], HOMEP[pl.color][1], .5); }
    if (e.k === 'finish') { stage.confetti(new THREE.Vector3(HOMEP[pl.color][0], TOP, HOMEP[pl.color][1]), .6); fx.banner(pl.n + ' is home!', 1500); await new Promise(r => setTimeout(r, 900)); return; }
    if (e.k === 'win') { stage.overview(); stage.confetti(new THREE.Vector3(0, TOP, 0), 1.6); return; }
    if (e.k === 'nomove') { fx.banner('No moves', 800); await new Promise(r => setTimeout(r, 650)); return; }
    if (e.k === 'leave' || e.k === 'set') { place(st); return; }
  };
  void lastRoller;
  return S;
}
