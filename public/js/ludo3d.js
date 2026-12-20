/* Ludo in 3D: hand-painted board, glossy pawns, physics die, hops, captures, home bursts. */
import { RoundedBoxGeometry as RoundedBox } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { THREE, createStage, makePawn, createDice, canvasTex, ease, makeFrame, makeTiles, starGeometry } from './stage3d.js';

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
const TOP = 0.34; // top of the tiles
const PS = 1.15; // token size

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

  // ---------- the board: a lacquered base with raised tiles, courtyards and gold stars ----------
  function yardTexture(col) {
    const N = 1024, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d');
    const gr = g.createRadialGradient(N * .35, N * .3, N * .05, N / 2, N / 2, N * .75); gr.addColorStop(0, shade(col, 10)); gr.addColorStop(1, shade(col, -16));
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
    // truck-art: a ring of petals, a dotted border, little diamonds in the corners
    g.save(); g.translate(N / 2, N / 2);
    for (let i = 0; i < 32; i++) { g.rotate(Math.PI / 16); g.fillStyle = i % 2 ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.12)'; g.beginPath(); g.ellipse(0, -N * .44, N * .022, N * .05, 0, 0, 7); g.fill(); }
    g.restore();
    g.fillStyle = 'rgba(255,255,255,.55)';
    for (let i = 0; i < 40; i++) { const t = i / 40 * N; [[t, N * .03], [t, N * .97], [N * .03, t], [N * .97, t]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, N * .006, 0, 7); g.fill(); }); }
    [[.09, .09], [.91, .09], [.09, .91], [.91, .91]].forEach(([a, b]) => { g.save(); g.translate(a * N, b * N); g.rotate(Math.PI / 4); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(-N * .025, -N * .025, N * .05, N * .05); g.fillStyle = shade(col, -22); g.fillRect(-N * .012, -N * .012, N * .024, N * .024); g.restore(); });
    return canvasTex(cv, stage);
  }
  // the inner courtyard: warm white with a coloured scalloped border
  function insetTexture(col) {
    const N = 1024, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d');
    const gr = g.createRadialGradient(N / 2, N / 2, N * .1, N / 2, N / 2, N * .72); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#f3ead7');
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
    g.strokeStyle = col; g.lineWidth = N * .018; g.strokeRect(N * .05, N * .05, N * .9, N * .9);
    g.fillStyle = col; for (let i = 0; i < 18; i++) { const t = N * .05 + i / 17 * N * .9; [[t, N * .05], [t, N * .95], [N * .05, t], [N * .95, t]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, N * .016, 0, 7); g.fill(); }); }
    g.globalAlpha = .08; g.save(); g.translate(N / 2, N / 2); for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.ellipse(0, -N * .12, N * .05, N * .12, 0, 0, 7); g.fill(); } g.restore(); g.globalAlpha = 1;
    return canvasTex(cv, stage);
  }
  function shade(hex, amt) { const c = new THREE.Color(hex); const h = {}; c.getHSL(h); c.setHSL(h.h, h.s, Math.max(0, Math.min(1, h.l + amt / 100))); return '#' + c.getHexString(); }
  function buildBoard() {
    const T = THREE, sc = stage.scene;
    // base: the cream lacquer that shows in the grooves between tiles
    const base = new T.Mesh(new T.BoxGeometry(15, .3, 15), new T.MeshPhysicalMaterial({ color: '#cdbf9f', roughness: .6, clearcoat: .3 }));
    base.position.y = .05; base.receiveShadow = true; sc.add(base);
    makeFrame(stage, 15, 15, .95, .62, .06);
    // tiles
    const tiles = [], tile = (r, c, color) => { const p = cellXZ(r, c); tiles.push({ x: p[0], y: TOP - .07, z: p[1], color }); };
    TRACK.forEach(([r, c], i) => { const st = [0, 13, 26, 39].indexOf(i); tile(r, c, st >= 0 ? cols[st] : '#fffaf0'); });
    for (let col = 0; col < 4; col++) for (let k = 0; k < 5; k++) { const [r, c] = LANE[col](k); tile(r, c, cols[col]); }
    makeTiles(stage, tiles, .92, .14, .07, { envMapIntensity: .35 });
    // courtyards: a raised coloured plate, an ivory inset, and four sunken pads
    YARD.forEach(([x, z], col) => {
      const plate = new T.Mesh(new RoundedBox(5.84, .14, 5.84, 3, .3), new T.MeshPhysicalMaterial({ map: yardTexture(cols[col]), roughness: .35, clearcoat: .8, clearcoatRoughness: .15, envMapIntensity: .35 }));
      plate.position.set(x, TOP - .07, z); plate.receiveShadow = true; sc.add(plate);
      const inset = new T.Mesh(new RoundedBox(3.95, .05, 3.95, 3, .35), new T.MeshPhysicalMaterial({ map: insetTexture(cols[col]), roughness: .4, clearcoat: .6, envMapIntensity: .3 })); inset.position.set(x, TOP + .02, z); inset.receiveShadow = true; sc.add(inset);
      const padM = new T.MeshPhysicalMaterial({ color: cols[col], roughness: .3, clearcoat: 1, envMapIntensity: .4 }), rimM = new T.MeshStandardMaterial({ color: '#e3b33a', metalness: .9, roughness: .25 });
      PAD.forEach(([a, b]) => {
        const pad = new T.Mesh(new T.CylinderGeometry(.48, .48, .03, 40), padM); pad.position.set(x + a * 1.05, TOP + .05, z + b * 1.05); pad.receiveShadow = true; sc.add(pad);
        const rim = new T.Mesh(new T.TorusGeometry(.5, .025, 8, 48), rimM); rim.rotation.x = Math.PI / 2; rim.position.set(x + a * 1.05, TOP + .065, z + b * 1.05); sc.add(rim);
      });
    });
    // gold stars on the safe squares, white stars on the start squares, arrows into each lane
    const goldM = new T.MeshStandardMaterial({ color: '#f0c23a', metalness: .85, roughness: .25 }), whiteM = new T.MeshPhysicalMaterial({ color: '#ffffff', roughness: .3, clearcoat: 1 });
    const starG = starGeometry(.3, .035);
    TRACK.forEach(([r, c], i) => {
      if (i % 13 !== 8 && i % 13 !== 0) return;
      const p = cellXZ(r, c), m = new T.Mesh(starG, i % 13 === 8 ? goldM : whiteM); m.position.set(p[0], TOP + .005, p[1]); m.castShadow = true; sc.add(m);
    });
    const tri = new T.Shape(); tri.moveTo(.28, 0); tri.lineTo(-.14, -.26); tri.lineTo(-.14, .26); tri.closePath();
    const triG = new T.ExtrudeGeometry(tri, { depth: .03, bevelEnabled: false }); triG.rotateX(-Math.PI / 2);
    [[7, 0, 0], [0, 7, 1], [7, 14, 2], [14, 7, 3]].forEach(([r, c, col]) => {
      const p = cellXZ(r, c), m = new T.Mesh(triG, new T.MeshPhysicalMaterial({ color: cols[col], roughness: .35, clearcoat: .8 }));
      m.position.set(p[0], TOP + .005, p[1]); m.rotation.y = -[0, Math.PI / 2, Math.PI, -Math.PI / 2][col]; sc.add(m);
    });
    // the home pyramid in the middle
    const a = 1.5, pos = [], colArr = [];
    const faces = [[[-a, -a], [-a, a]], [[a, -a], [-a, -a]], [[a, a], [a, -a]], [[-a, a], [a, a]]];
    faces.forEach((f, i) => { const c = new T.Color(cols[i]); pos.push(0, TOP + .62, 0, f[0][0], TOP - .1, f[0][1], f[1][0], TOP - .1, f[1][1]); for (let j = 0; j < 3; j++) colArr.push(c.r, c.g, c.b); });
    const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); pg.setAttribute('color', new T.Float32BufferAttribute(colArr, 3)); pg.computeVertexNormals();
    const pyr = new T.Mesh(pg, new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .35, clearcoat: 1, clearcoatRoughness: .1, envMapIntensity: .25 }));
    pyr.receiveShadow = true; pyr.castShadow = true; sc.add(pyr);
    const crown = new T.Mesh(new T.OctahedronGeometry(.24), goldM); crown.position.set(0, TOP + .82, 0); crown.castShadow = true; sc.add(crown);
    stage.addIdle(now => { crown.rotation.y = now / 900; crown.position.y = TOP + .84 + Math.sin(now / 600) * .04; });
  }

  // ---------- pawns ----------
  function makePawns(st) {
    pawns.forEach(row => row.forEach(p => stage.scene.remove(p)));
    pawns = st.pl.map(p => p.toks.map((t, k) => { const m = makePawn(cols[p.color]); m.userData.i = 0; m.userData.k = k; stage.scene.add(m); return m; }));
    st.pl.forEach((p, i) => pawns[i].forEach(m => { m.userData.i = i; }));
  }
  function place(st) {
    layout(st).forEach(s => { const m = pawns[s.i] && pawns[s.i][s.k]; if (!m) return; m.position.set(s.x, TOP, s.z); m.scale.setScalar(s.sc * PS); m.visible = !s.out; m.rotation.set(0, 0, 0); });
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
    stage = createStage(container, { size: 17, skyTop: '#4b3a9a', skyMid: '#1f1d55', rim: '#ffd27a', felt: '#2a1f6e', lamp: 55 });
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
      m.scale.setScalar(PS);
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
        return stage.anim(800, k => { const q = ease.inOut(k); m.position.set(p0.x + (s.x - p0.x) * q, TOP + Math.sin(k * Math.PI) * 4, p0.z + (s.z - p0.z) * q); m.rotation.z = k * Math.PI * 4; m.scale.setScalar(PS); }).then(() => { m.rotation.set(0, 0, 0); });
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
