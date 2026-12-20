/* Saanp Seedhi in 3D: truck-art board, tapered patterned snakes with heads and tongues, bamboo ladders,
   physics dice, hops, ladder climbs and snake slides. */
import { THREE, createStage, makePawn, createDice, canvasTex, ease } from './stage3d.js';

const C = 1.4, TOP = 0.2, HALF = C * 5;
const SNAKE_COLS = [['#3f6b2a', '#d9c46a'], ['#6b4a2b', '#e0b46b'], ['#22281f', '#e8d35a'], ['#a8401f', '#f0c99a'], ['#7a5a12', '#2b1a08'], ['#2f5a6b', '#a9d0dc'], ['#4c7a3a', '#1f3315'], ['#8a2a2a', '#f2e2b0']];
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
  // one clock for every snake's body wave (moved on the graphics chip, so it costs almost nothing)
  const snakeTime = { value: 0 };
  const SPEED = 2.3;
  function skinTex(a, b) {
    const W = 1024, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, a); gr.addColorStop(.5, a); gr.addColorStop(1, a); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // saddle pattern along the back
    for (let i = 0; i < 16; i++) {
      const x = i * 64 + 32;
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.moveTo(x - 30, 64); g.lineTo(x, 18); g.lineTo(x + 30, 64); g.lineTo(x, 110); g.closePath(); g.fill();
      g.fillStyle = b; g.beginPath(); g.moveTo(x - 24, 64); g.lineTo(x, 26); g.lineTo(x + 24, 64); g.lineTo(x, 102); g.closePath(); g.fill();
      g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(x, 64, 6, 0, 7); g.fill();
    }
    // scales
    g.lineWidth = 1.2;
    for (let y = 0; y <= H; y += 7) for (let x = (y / 7) % 2 ? 5 : 0; x <= W; x += 10) { g.strokeStyle = 'rgba(0,0,0,.32)'; g.beginPath(); g.arc(x, y, 5.5, 0, Math.PI); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.arc(x, y - 1.5, 4, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
    const t = canvasTex(cv, stage); t.wrapS = THREE.RepeatWrapping; return t;
  }
  function liveMaterials(map, sn) {
    const mat = new THREE.MeshPhysicalMaterial({ map, roughness: .45, clearcoat: .45, clearcoatRoughness: .3, envMapIntensity: .6 });
    const inject = sh => {
      sh.uniforms.uTime = snakeTime; sh.uniforms.uAmp = { value: sn.amp }; sh.uniforms.uWaves = { value: sn.waves }; sh.uniforms.uPhase = { value: sn.phase };
      sh.vertexShader = 'attribute float along;\nattribute vec3 sideDir;\nuniform float uTime;\nuniform float uAmp;\nuniform float uWaves;\nuniform float uPhase;\n' +
        sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float env = 0.3 + 0.7 * smoothstep(0.0, 0.3, along);
        float ph = along * uWaves * 6.2831 - uTime * ${SPEED.toFixed(2)} + uPhase;
        transformed += sideDir * sin(ph) * uAmp * env;
        transformed.y += (0.5 + 0.5 * cos(ph)) * 0.07 * env;`);
    };
    mat.onBeforeCompile = inject;
    mat.customProgramCacheKey = () => 'snake-live';
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = inject; depth.customProgramCacheKey = () => 'snake-live-depth';
    return { mat, depth };
  }
  // where a point of the snake is right now (same wave as the shader)
  function livePoint(sn, k, out) {
    sn.curve.getPointAt(k, out);
    const tg = sn.curve.getTangentAt(Math.min(.999, Math.max(.001, k)));
    const sx = -tg.z, sz = tg.x, l = Math.hypot(sx, sz) || 1;
    const env = .3 + .7 * THREE.MathUtils.smoothstep(k, 0, .3);
    const ph = k * sn.waves * 6.2831 - snakeTime.value * SPEED + sn.phase;
    out.x += sx / l * Math.sin(ph) * sn.amp * env; out.z += sz / l * Math.sin(ph) * sn.amp * env;
    out.y += (.5 + .5 * Math.cos(ph)) * .07 * env;
    return out;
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
    const segs = Math.max(48, Math.round(len * 16)), radial = 16;
    const geo = new T.TubeGeometry(curve, segs, 1, radial, false);
    const pos = geo.attributes.position, P = new T.Vector3(), v = new T.Vector3();
    const along = new Float32Array(pos.count), side = new Float32Array(pos.count * 3);
    for (let i = 0; i <= segs; i++) {
      const k = i / segs; curve.getPointAt(k, P);
      const tg = curve.getTangentAt(Math.min(.999, Math.max(.001, k))); const sx = -tg.z, sz = tg.x, l = Math.hypot(sx, sz) || 1;
      // thick behind the head, thin at the tail
      const r = (.25 - .2 * Math.pow(k, 1.25)) * (k < .05 ? .78 + k * 4 : 1);
      for (let j = 0; j <= radial; j++) {
        const id = i * (radial + 1) + j;
        v.fromBufferAttribute(pos, id).sub(P).multiplyScalar(r); v.y *= .85; v.add(P); v.y = Math.max(TOP + .03, v.y); pos.setXYZ(id, v.x, v.y, v.z);
        along[id] = k; side[id * 3] = sx / l; side[id * 3 + 1] = 0; side[id * 3 + 2] = sz / l;
      }
    }
    geo.setAttribute('along', new T.BufferAttribute(along, 1));
    geo.setAttribute('sideDir', new T.BufferAttribute(side, 3));
    geo.computeVertexNormals();
    const sn = { h, t, curve, amp: Math.min(.2, .1 + len * .01), waves: Math.max(1.2, len / 2.6), phase: idx * 1.7 };
    const pair = SNAKE_COLS[idx % SNAKE_COLS.length], tex = skinTex(pair[0], pair[1]); tex.repeat.set(Math.max(2, Math.round(len * 1.1)), 1);
    const lm = liveMaterials(tex, sn);
    const body = new T.Mesh(geo, lm.mat); body.customDepthMaterial = lm.depth; body.castShadow = true; body.frustumCulled = false;
    const grp = new T.Group(); grp.add(body);
    // head: flat, wide at the jaw, with slit-pupil eyes, nostrils and a forked tongue
    const head = new T.Group(), skinM = new T.MeshPhysicalMaterial({ color: pair[0], roughness: .45, clearcoat: .45, envMapIntensity: .6 });
    const skull = new T.Mesh(new T.SphereGeometry(.34, 28, 20), skinM); skull.scale.set(1.05, .55, 1.35); skull.castShadow = true; head.add(skull);
    const snout = new T.Mesh(new T.SphereGeometry(.22, 20, 14), skinM); snout.scale.set(1, .6, 1.1); snout.position.set(0, -.02, .3); head.add(snout);
    const crown = new T.Mesh(new T.SphereGeometry(.18, 16, 12), new T.MeshPhysicalMaterial({ color: pair[1], roughness: .45, clearcoat: .4 })); crown.scale.set(.9, .3, 1.4); crown.position.set(0, .13, -.02); head.add(crown);
    const iris = new T.MeshStandardMaterial({ color: '#f2c230', roughness: .15, metalness: .1, emissive: '#3a2a00' }), slit = new T.MeshBasicMaterial({ color: '#000000' });
    [-1, 1].forEach(sd => {
      const e = new T.Mesh(new T.SphereGeometry(.085, 16, 12), iris); e.position.set(sd * .22, .1, .14); head.add(e);
      const p = new T.Mesh(new T.BoxGeometry(.018, .11, .02), slit); p.position.set(sd * .27, .1, .19); p.rotation.y = sd * .6; head.add(p);
      const no = new T.Mesh(new T.SphereGeometry(.022, 8, 6), slit); no.position.set(sd * .07, .05, .52); head.add(no);
    });
    const tongue = new T.Group(), tm = new T.MeshStandardMaterial({ color: '#e5383b', roughness: .4 });
    const t0 = new T.Mesh(new T.BoxGeometry(.035, .015, .32), tm); t0.position.z = .16; tongue.add(t0);
    [-1, 1].forEach(sd => { const f = new T.Mesh(new T.BoxGeometry(.025, .015, .13), tm); f.position.set(sd * .03, 0, .35); f.rotation.y = sd * .5; tongue.add(f); });
    tongue.position.set(0, -.04, .5); head.add(tongue);
    const start = curve.getPointAt(0), dir = curve.getTangentAt(0.02).multiplyScalar(-1);
    head.position.copy(start); head.position.y = TOP + .34; head.lookAt(start.x + dir.x, head.position.y, start.z + dir.z);
    sn.headBase = head.position.clone(); sn.headQ = head.quaternion.clone();
    grp.add(head);
    stage.scene.add(grp);
    return Object.assign(sn, { grp, head, tongue, lift: 0 });
  }
  const _hp = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
  function animateSnakes(now) {
    snakeTime.value = now / 1000;
    const t = snakeTime.value;
    snakes.forEach(sn => {
      livePoint(sn, 0, _hp);
      sn.head.position.set(_hp.x, sn.headBase.y + (_hp.y - sn.curve.points[0].y) + Math.sin(t * 1.9 + sn.phase) * .03 + sn.lift, _hp.z);
      _q.setFromAxisAngle(_up, Math.sin(t * 1.1 + sn.phase) * .28 + Math.sin(t * 3.1 + sn.phase) * .05);
      sn.head.quaternion.copy(sn.headQ).premultiply(_q);
      const flick = Math.sin(t * 1.4 + sn.phase) > .55 ? (Math.sin(t * 22) + 1) / 2 : 0;
      sn.tongue.scale.set(1, 1, .15 + flick * .95);
    });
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
    stage.addIdle(animateSnakes);
  };
  S.reset = (st, ctx) => {
    st0 = st; void ctx;
    buildLayout(st);
    pawns.forEach(m => stage.scene.remove(m));
    pawns = st.pl.map(p => { const m = makePawn(cols[p.color], { scale: .9 }); stage.scene.add(m); return m; });
    place(st); dice.hide();
    stage.view.az = 0; stage.resetZoom(); stage.placeCam(); stage.dirty();
  };
  S.resetView = () => { stage.overview(); stage.setView({ az: 0 }); stage.resetZoom(); };
  S.sync = st => { st0 = st; buildLayout(st); place(st); stage.overviewSoon(900); };
  S.setFollow = v => stage.setFollow(v);
  S.follow = () => stage.follow;
  S.turn = () => { };
  S.fast = e => { if (e.k === 'roll') dice.hide(); };
  S.play = async (e, st, fx) => {
    const m = pawns[e.p], pl = st.pl[e.p];
    if (e.k === 'roll') {
      fx.sound.dice();
      const from = m ? new THREE.Vector3(Math.max(-6, Math.min(6, m.position.x)), 0, HALF + 1) : new THREE.Vector3(0, 0, HALF);
      stage.focus(from.x * .6, 1.5, .72);
      await dice.roll(e.v, { floor: TOP, bounds: { minX: -HALF + .3, maxX: HALF - .3, minZ: -HALF + .3, maxZ: HALF - .3 }, from, to: new THREE.Vector3(from.x * .3, 0, -1) });
      const d0 = dice.meshes[0].position, d1 = e.v.length > 1 ? dice.meshes[1].position : d0;
      stage.focus((d0.x + d1.x) / 2, (d0.z + d1.z) / 2, .5, .16);
      await new Promise(r => setTimeout(r, 420));
      if (e.v.indexOf(6) >= 0) fx.banner(e.v.length > 1 ? 'A six!' : 'Six!', 700);
      return;
    }
    if (e.k === 'move') {
      await dice.hide();
      if (!m) return;
      m.scale.setScalar(.9);
      stage.focus(m.position.x, m.position.z, .6, .12);
      for (let j = 0; j < e.path.length; j++) { const s = sq(e.path[j]); stage.focus(s.x, s.z, .6, .14); fx.sound.hop(j); await hopTo(m, s.x, s.z, TOP); }
      return;
    }
    if (e.k === 'ladder') {
      const l = ladders[e.i]; if (!m || !l) return;
      fx.sound.climb(); fx.banner('Seedhi!', 900);
      const A = sq(e.from), B = sq(e.to), len = Math.hypot(B.x - A.x, B.z - A.z);
      await stage.anim(Math.max(700, len * 160), k => { const q = ease.inOut(k); m.position.set(A.x + (B.x - A.x) * q, l.y0 + .1 + (l.y1 - l.y0) * q + Math.abs(Math.sin(q * len * 2.2)) * .12, A.z + (B.z - A.z) * q); stage.focus(m.position.x, m.position.z, .62, .16); });
      await hopTo(m, B.x, B.z, TOP, .3);
      stage.sparkle(m.position, '#f3cc2f');
      return;
    }
    if (e.k === 'snake') {
      const s = snakes[e.i]; if (!m || !s) return;
      fx.sound.hiss(); fx.banner('Saanp!', 900);
      stage.focus(s.headBase.x, s.headBase.z, .55, .14);
      // the snake rears up and strikes
      await stage.anim(520, k => { s.lift = Math.sin(k * Math.PI) * .55; const p = 1 + Math.sin(k * Math.PI) * .3; s.head.scale.set(p, p, p); m.scale.setScalar(.9 * (1 - Math.sin(k * Math.PI) * .25)); });
      s.lift = 0;
      const len = s.curve.getLength(), P = new THREE.Vector3();
      // swallowed: ride down the moving body to the tail
      await stage.anim(Math.max(1000, len * 180), k => { livePoint(s, ease.inOut(k), P); m.position.set(P.x, P.y + .22, P.z); m.rotation.y = k * Math.PI * 6; stage.focus(P.x, P.z, .62, .16); });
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
    if (e.k === 'win') { stage.overview(); const w = sq(100); stage.confetti(new THREE.Vector3(w.x, TOP, w.z), 1.4); return; }
    if (e.k === 'nomove') { fx.banner(e.text.length < 30 ? e.text : 'No move', 1000); await new Promise(r => setTimeout(r, 700)); return; }
    if (e.k === 'set' || e.k === 'leave') { place(st); return; }
    void pl;
  };
  return S;
}
