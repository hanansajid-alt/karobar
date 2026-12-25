/* Carrom in 3D: a maple board with printed lines, a lacquered frame, deep pockets, grooved coins and an ivory striker.
   Your turn: slide the striker along your line, then pull back from it and let go. Everyone sees the aim live.
   Shots are replayed with the same physics the server used, so every screen shows the same shot. */
import { THREE, createStage, canvasTex, ease, woodTexture } from './stage3d.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const C = window.K.Carrom;
const KS = 0.2;                       // world units per centimetre
const TOP = 0;                        // board surface
const CH = 0.2, SHH = 0.22;          // coin and striker thickness
const W = (bx, by) => new THREE.Vector3(bx * KS, TOP, -by * KS);
const COIN_COL = { w: '#f7efdc', b: '#1e1b1b', q: '#d0122f' };

export function createCarromScene(colors) {
  const S = { onPick: null };
  let stage, st0 = null, mine = [], ctx = { busy: true }, coins = {}, striker, guide, power, ghost, trophies = [], over = null, sideOf = 0, input = null, live = null, slider = null;

  // ---------- textures ----------
  function boardTexture() {
    const N = 2048, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d');
    const px = N / (2 * C.H), X = bx => (bx + C.H) * px, Y = by => (C.H - by) * px;
    // pale maple with a soft lamp glow
    const gr = g.createRadialGradient(N / 2, N / 2, N * .1, N / 2, N / 2, N * .75); gr.addColorStop(0, '#eccb8c'); gr.addColorStop(.7, '#d9ad68'); gr.addColorStop(1, '#c89252');
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 260; i++) {
      const y = Math.random() * N; g.globalAlpha = .05 + Math.random() * .08; g.strokeStyle = Math.random() < .8 ? '#8a5a26' : '#f7e2b5'; g.lineWidth = 1 + Math.random() * 3;
      g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= N; x += 64) g.lineTo(x, y + Math.sin(x / 220 + i) * 5); g.stroke();
    }
    g.globalAlpha = 1;
    const ink = '#1d1410', red = '#b3122a';
    g.lineCap = 'round';
    // a thin double border just inside the frame, with little corner flourishes
    g.strokeStyle = ink; g.lineWidth = px * .2; g.globalAlpha = .7;
    [35.6, 35.0].forEach(b => { g.strokeRect(X(-b), Y(b), 2 * b * px, 2 * b * px); });
    g.globalAlpha = 1;
    // the maker's mark between each player's line and the frame
    g.fillStyle = 'rgba(70,35,15,.5)'; g.font = '800 ' + Math.round(px * 1.9) + 'px "Baloo 2", "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let k = 0; k < 4; k++) { g.save(); g.translate(N / 2, N / 2); g.rotate(-k * Math.PI / 2); g.fillText(k % 2 ? '\u2726  CARROM  \u2726' : 'DESI ADDA', 0, 32.2 * px); g.restore(); }
    // the four lines you shoot from: two lines with a red circle at each end
    C.SIDES.forEach((sd, k) => {
      g.save(); g.translate(N / 2, N / 2); g.rotate(-k * Math.PI / 2);
      const y0 = C.BL * px, half = 23.5 * px, gap = C.RC * px;
      g.strokeStyle = ink; g.lineWidth = px * .22;
      [y0 - gap, y0 + gap].forEach(y => { g.beginPath(); g.moveTo(-half, y); g.lineTo(half, y); g.stroke(); });
      [-half, half].forEach(x => { g.beginPath(); g.arc(x, y0, gap, 0, 7); g.fillStyle = red; g.fill(); g.lineWidth = px * .22; g.stroke(); g.beginPath(); g.arc(x, y0, gap * .45, 0, 7); g.fillStyle = '#ecd29a'; g.fill(); });
      g.restore();
    });
    // the arrows from each pocket towards the middle
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => {
      const a0 = 31, a1 = 12.5;
      g.strokeStyle = ink; g.lineWidth = px * .22;
      g.beginPath(); g.moveTo(X(sx * a0), Y(sy * a0)); g.lineTo(X(sx * a1), Y(sy * a1)); g.stroke();
      // the curved end
      const cx = X(sx * (a1 + 2.4)), cy = Y(sy * (a1 + 2.4)), ang = Math.atan2(Y(sy) - Y(0), X(sx) - X(0));
      g.beginPath(); g.arc(cx, cy, 3.2 * px, ang + Math.PI * .35, ang + Math.PI * 1.65); g.stroke();
      // arrow head near the pocket
      const hx = X(sx * a0), hy = Y(sy * a0), back = ang + Math.PI;
      g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + Math.cos(back + .4) * px * 2.2, hy + Math.sin(back + .4) * px * 2.2); g.moveTo(hx, hy); g.lineTo(hx + Math.cos(back - .4) * px * 2.2, hy + Math.sin(back - .4) * px * 2.2); g.stroke();
    });
    // centre: two rings and a star
    g.strokeStyle = ink; g.lineWidth = px * .25;
    g.beginPath(); g.arc(N / 2, N / 2, 8.5 * px, 0, 7); g.stroke();
    g.beginPath(); g.arc(N / 2, N / 2, 8.0 * px, 0, 7); g.lineWidth = px * .1; g.stroke();
    g.save(); g.translate(N / 2, N / 2);
    for (let i = 0; i < 16; i++) {
      g.rotate(Math.PI / 8); g.fillStyle = i % 2 ? red : ink; g.globalAlpha = i % 2 ? .85 : .75;
      g.beginPath(); g.moveTo(0, -7.4 * px); g.lineTo(1.05 * px, -2.2 * px); g.lineTo(-1.05 * px, -2.2 * px); g.closePath(); g.fill();
    }
    g.globalAlpha = 1; g.restore();
    // a ring of dots and a second, smaller star in gold
    g.save(); g.translate(N / 2, N / 2);
    for (let i = 0; i < 48; i++) { g.rotate(Math.PI / 24); g.fillStyle = i % 2 ? red : ink; g.beginPath(); g.arc(0, -9.4 * px, px * .22, 0, 7); g.fill(); }
    for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.fillStyle = '#c99a2e'; g.beginPath(); g.moveTo(0, -4.6 * px); g.lineTo(.7 * px, -1.6 * px); g.lineTo(-.7 * px, -1.6 * px); g.closePath(); g.fill(); }
    g.restore();
    g.beginPath(); g.arc(N / 2, N / 2, C.RC * 1.1 * px, 0, 7); g.fillStyle = red; g.fill(); g.strokeStyle = ink; g.lineWidth = px * .15; g.stroke();
    // pockets: deep holes with a gold edge
    C.POCKETS.forEach(([pxx, pyy]) => {
      const cx = X(pxx), cy = Y(pyy), r = C.PR * px;
      const hg = g.createRadialGradient(cx, cy, r * .1, cx, cy, r); hg.addColorStop(0, '#000'); hg.addColorStop(.75, '#0b0604'); hg.addColorStop(1, '#3a2414');
      g.fillStyle = hg; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
      g.strokeStyle = '#d4a63a'; g.lineWidth = px * .35; g.beginPath(); g.arc(cx, cy, r + px * .2, 0, 7); g.stroke();
    });
    return canvasTex(cv, stage);
  }
  function coinTexture(col, kind) {
    const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d');
    const base = new THREE.Color(col), light = '#' + base.clone().offsetHSL(0, 0, .1).getHexString(), dark = '#' + base.clone().offsetHSL(0, 0, -.12).getHexString();
    const gr = g.createRadialGradient(N * .4, N * .38, 4, N / 2, N / 2, N * .55); gr.addColorStop(0, light); gr.addColorStop(1, dark);
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
    // carved rings
    const rings = kind === 'striker' ? [.46, .38, .2] : [.44, .33, .2, .09];
    rings.forEach((r, i) => {
      g.beginPath(); g.arc(N / 2, N / 2, N * r, 0, 7); g.lineWidth = N * .018;
      g.strokeStyle = kind === 'striker' ? (i === 1 ? '#2c5fb8' : 'rgba(120,90,40,.55)') : col === COIN_COL.b ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.2)'; g.stroke();
      g.beginPath(); g.arc(N / 2 + 1.5, N / 2 + 1.5, N * r, 0, 7); g.lineWidth = N * .008; g.strokeStyle = 'rgba(255,255,255,.18)'; g.stroke();
    });
    if (kind === 'striker') {
      g.save(); g.translate(N / 2, N / 2); g.fillStyle = '#2c5fb8';
      for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.ellipse(0, -N * .29, N * .025, N * .055, 0, 0, 7); g.fill(); }
      g.restore();
    }
    return canvasTex(cv, stage);
  }

  // ---------- the board ----------
  function buildBoard() {
    const B = 2 * C.H * KS, FW = 1.25, FH = .36;
    const base = new THREE.Mesh(new THREE.BoxGeometry(B, .3, B), [0, 0, 0, 0, 0, 0].map((x, i) => i === 2 ? new THREE.MeshPhysicalMaterial({ map: boardTexture(), roughness: .5, clearcoat: .45, clearcoatRoughness: .35, envMapIntensity: .5 }) : new THREE.MeshStandardMaterial({ color: '#7a4a22' })));
    base.position.y = TOP - .15; base.receiveShadow = true; stage.scene.add(base);
    // the frame: dark lacquered wood, a little higher than the coins
    const wood = new THREE.MeshPhysicalMaterial({ map: woodTexture(stage.renderer, '#2e140a', '#0e0402', 1), roughness: .38, clearcoat: .6, clearcoatRoughness: .25, envMapIntensity: .5 });
    const L = B + FW * 2, gold = new THREE.MeshStandardMaterial({ color: '#d9a740', metalness: .9, roughness: .25 });
    [[0, -(B / 2 + FW / 2), L, FW], [0, B / 2 + FW / 2, L, FW], [-(B / 2 + FW / 2), 0, FW, B + FW * 2 - .02], [B / 2 + FW / 2, 0, FW, B + FW * 2 - .02]].forEach(([x, z, a, b], i) => {
      const f = new THREE.Mesh(new RoundedBoxGeometry(a, FH + .3, b, 3, .16), wood); f.position.set(x, TOP + FH / 2 - .15, z); f.castShadow = f.receiveShadow = true; stage.scene.add(f);
      // a gold line along the top of each side
      const inl = new THREE.Mesh(new THREE.BoxGeometry(i < 2 ? a - FW * 1.2 : .05, .012, i < 2 ? .05 : b - FW * 1.2), gold); inl.position.set(x, TOP + FH + .006, z); stage.scene.add(inl);
    });
    // brass rings round the pockets
    C.POCKETS.forEach(([x, y]) => { const p = W(x, y); const r = new THREE.Mesh(new THREE.TorusGeometry(C.PR * KS + .02, .045, 10, 40), gold); r.rotation.x = -Math.PI / 2; r.position.set(p.x, TOP + .01, p.z); stage.scene.add(r); });
    // brass corner caps and a thin inlay line on the frame
    const brass = gold;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(FW * .32, FW * .36, .06, 32), brass); m.position.set(a * (B / 2 + FW / 2), TOP + FH + .03, b * (B / 2 + FW / 2)); stage.scene.add(m); });
    // the pockets go down into the board
    C.POCKETS.forEach(([x, y]) => {
      const p = W(x, y);
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(C.PR * KS, C.PR * KS * .9, .5, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#050302', side: THREE.BackSide }));
      hole.position.set(p.x, TOP - .26, p.z); stage.scene.add(hole);
    });
    // legs under the board corners give it weight on the table
    const legMat = new THREE.MeshStandardMaterial({ color: '#2a1208', roughness: .6 });
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, .55, 1.2), legMat); m.position.set(a * (B / 2 - .3), -.55, b * (B / 2 - .3)); m.castShadow = true; stage.scene.add(m); });
  }
  const geoCoin = () => new THREE.CylinderGeometry(C.RC * KS, C.RC * KS, CH, 40);
  function makeCoin(c) {
    const col = COIN_COL[c.c], top = new THREE.MeshPhysicalMaterial({ map: coinTexture(col, 'coin'), roughness: .3, clearcoat: .9, clearcoatRoughness: .15 });
    const side = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(col).offsetHSL(0, 0, -.08), roughness: .4, clearcoat: .6 });
    const m = new THREE.Mesh(geoCoin(), [side, top, side]); m.castShadow = true; m.receiveShadow = true;
    m.userData = { id: c.id, c: c.c }; stage.scene.add(m); return m;
  }
  function makeStriker() {
    const top = new THREE.MeshPhysicalMaterial({ map: coinTexture('#fbf4e2', 'striker'), roughness: .22, clearcoat: 1, clearcoatRoughness: .08 });
    const side = new THREE.MeshPhysicalMaterial({ color: '#e9dcc0', roughness: .3, clearcoat: .8 });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(C.RS * KS, C.RS * KS, SHH, 48), [side, top, side]); m.castShadow = true; stage.scene.add(m);
    // soft glow ring when it is yours to move
    const ring = new THREE.Mesh(new THREE.RingGeometry(C.RS * KS * 1.15, C.RS * KS * 1.45, 48), new THREE.MeshBasicMaterial({ color: '#fff4dc', transparent: true, opacity: .8, depthWrite: false, toneMapped: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = -SHH / 2 + .01; m.add(ring); m.userData.ring = ring;
    return m;
  }
  // a dashed ribbon along points (thick enough to see on a phone; WebGL lines are always 1 pixel).
  // The buffer is made once and refilled, so moving your finger doesn't make new geometry every time.
  function ribbonMesh(mat) {
    const g = new THREE.BufferGeometry(), arr = new Float32Array(18 * 600);
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
  }
  function ribbonFill(mesh, pts, w, dash, gap) {
    const attr = mesh.geometry.attributes.position, pos = attr.array; let n = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, L = Math.sqrt(dx * dx + dz * dz); if (L < 1e-4) continue;
      const ux = dx / L, uz = dz / L, nx = -uz * w / 2, nz = ux * w / 2;
      for (let t = 0; t < L && n + 18 <= pos.length; t += dash + gap) {
        const t1 = Math.min(L, t + dash), x0 = a.x + ux * t, z0 = a.z + uz * t, x1 = a.x + ux * t1, z1 = a.z + uz * t1, y = a.y;
        const q = [x0 + nx, y, z0 + nz, x0 - nx, y, z0 - nz, x1 + nx, y, z1 + nz, x1 + nx, y, z1 + nz, x0 - nx, y, z0 - nz, x1 - nx, y, z1 - nz];
        for (let k = 0; k < 18; k++) pos[n++] = q[k];
      }
    }
    attr.needsUpdate = true; mesh.geometry.setDrawRange(0, n / 3);
  }
  function makeGuide() {
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .9, depthTest: false, toneMapped: false, side: THREE.DoubleSide });
    const g = ribbonMesh(mat); g.renderOrder = 5; g.visible = false; stage.scene.add(g);
    const af = ribbonMesh(new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: .85, depthTest: false, toneMapped: false, side: THREE.DoubleSide })); af.renderOrder = 5; af.visible = false; stage.scene.add(af); S._afterMesh = af;
    // the pull-back band: stretches behind the striker like a catapult, green to red
    const pm = new THREE.MeshBasicMaterial({ color: '#ffb020', transparent: true, opacity: .9, depthTest: false, toneMapped: false, side: THREE.DoubleSide });
    const pw = new THREE.Group(); pw.visible = false; pw.renderOrder = 6; stage.scene.add(pw);
    const band = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), pm); band.rotation.x = -Math.PI / 2; band.renderOrder = 6; pw.add(band);
    const knob = new THREE.Mesh(new THREE.CircleGeometry(.16, 28), pm); knob.rotation.x = -Math.PI / 2; knob.renderOrder = 7; pw.add(knob);
    pw.userData = { band, knob };
    const gh = new THREE.Mesh(new THREE.RingGeometry(C.RS * KS * .9, C.RS * KS, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .6, depthTest: false, toneMapped: false })); gh.rotation.x = -Math.PI / 2; gh.renderOrder = 5; gh.visible = false; stage.scene.add(gh);
    return { line: g, power: pw, ghost: gh };
  }

  // ---------- placing things from the game state ----------
  function strikerAt(side, x) { const sd = C.SIDES[side]; return [sd.c[0] + sd.r[0] * x, sd.c[1] + sd.r[1] * x]; }
  function place(st) {
    Object.values(coins).forEach(m => { m.visible = false; });
    trophies.forEach(t => stage.scene.remove(t)); trophies = [];
    const pocketed = {};
    st.coins.forEach(c => {
      const m = coins[c.id] || (coins[c.id] = makeCoin(c));
      m.scale.set(1, 1, 1); m.material.forEach && m.material.forEach(x => { x.transparent = false; x.opacity = 1; });
      if (c.on) { m.visible = true; const p = W(c.x, c.y); m.position.set(p.x, TOP + CH / 2, p.z); m.rotation.set(0, 0, 0); }
      else if (c.by !== undefined && c.by >= 0) (pocketed[c.by] = pocketed[c.by] || []).push(m);
    });
    // coins a side has won sit in a little stack on the frame by their seat
    Object.keys(pocketed).forEach(t => {
      const owner = st.pl.find(p => p.team === +t); if (!owner) return;
      const sd = C.SIDES[owner.side];
      pocketed[t].forEach((m, j) => {
        const along = -14 + (j % 10) * 3.5, out = C.H + 3.2 + Math.floor(j / 10) * 3.3;
        const bx = sd.c[0] / C.BL * out + sd.r[0] * along, by = sd.c[1] / C.BL * out + sd.r[1] * along, p = W(bx, by);
        m.visible = true; m.position.set(p.x, TOP + .36 + CH / 2, p.z);
      });
    });
    const a = C.actor(st);
    if (a >= 0) setStriker(st.pl[a].side, input && input.seat === a ? input.x : defaultX(st, a));
    stage.dirty();
  }
  function defaultX(st, a) { const side = st.pl[a].side; for (let d = 0; d <= C.BX; d += 1) for (const x of [d, -d]) if (C.placeOk(st, side, x)) return x; return 0; }
  function setStriker(side, x) {
    sideOf = side; const p = strikerAt(side, x), w = W(p[0], p[1]);
    striker.visible = true; striker.scale.set(1, 1, 1); striker.position.set(w.x, TOP + SHH / 2, w.z); stage.dirty();
  }
  function myTurn() { const st = st0; if (!st || ctx.busy) return -1; const a = C.actor(st); return a >= 0 && mine.includes(a) ? a : -1; }

  // ---------- aiming ----------
  // where would the striker go? Stops at the first coin, or bounces once off a wall
  function trace(st, sx, sy, dx, dy, long) {
    let best = 1e9, hit = null;
    st.coins.forEach(c => {
      if (!c.on) return;
      const fx = sx - c.x, fy = sy - c.y, R = C.RS + C.RC, b = fx * dx + fy * dy, cc = fx * fx + fy * fy - R * R, disc = b * b - cc;
      if (disc < 0) return; const t = -b - Math.sqrt(disc); if (t > 0.01 && t < best) { best = t; hit = c; }
    });
    const lim = C.H - C.RS; let tw = 1e9, nx = 0, ny = 0;
    if (dx > 0) { const t = (lim - sx) / dx; if (t < tw) { tw = t; nx = -1; ny = 0; } } if (dx < 0) { const t = (-lim - sx) / dx; if (t < tw) { tw = t; nx = 1; ny = 0; } }
    if (dy > 0) { const t = (lim - sy) / dy; if (t < tw) { tw = t; nx = 0; ny = -1; } } if (dy < 0) { const t = (-lim - sy) / dy; if (t < tw) { tw = t; nx = 0; ny = 1; } }
    const pts = [[sx, sy]];
    if (hit && best < tw) {
      const ex = sx + dx * best, ey = sy + dy * best; pts.push([ex, ey]);
      let after = null;
      if (long) { let ux = hit.x - ex, uy = hit.y - ey; const ul = Math.sqrt(ux * ux + uy * uy); ux /= ul; uy /= ul; after = [hit.x, hit.y, hit.x + ux * 14, hit.y + uy * 14]; }
      return { pts, ghost: [ex, ey], after };
    }
    const ex = sx + dx * tw, ey = sy + dy * tw; pts.push([ex, ey]);
    if (long) { const dot = dx * nx + dy * ny, rx = dx - 2 * dot * nx, ry = dy - 2 * dot * ny; pts.push([ex + rx * 18, ey + ry * 18]); }
    return { pts, ghost: null, after: null };
  }
  function showAim(side, x, a, p, faint) {
    const st = st0; if (!st) return;
    const sd = C.SIDES[side], ca = Math.cos(a), sa = Math.sin(a);
    const dx = sd.f[0] * ca + sd.r[0] * sa, dy = sd.f[1] * ca + sd.r[1] * sa, s = strikerAt(side, x);
    const mode = st.set.guide;
    const tr = trace(st, s[0], s[1], dx, dy, mode === 'long');
    let pts = tr.pts.map(q => W(q[0], q[1]).setY(TOP + SHH + .02));
    if (mode === 'short') { const end = W(s[0] + dx * 9, s[1] + dy * 9).setY(TOP + SHH + .02); pts = [pts[0], end]; }
    if (tr.after && mode === 'long') { pts.push(pts[pts.length - 1]); }
    ribbonFill(guide.line, pts, .085, .26, .14);
    guide.line.visible = mode !== 'none'; guide.line.material.opacity = faint ? .5 : .9;
    if (tr.ghost && mode === 'long') { const g = W(tr.ghost[0], tr.ghost[1]); guide.ghost.position.set(g.x, TOP + .03, g.z); guide.ghost.visible = true; } else guide.ghost.visible = false;
    // the arrow the hit coin will take
    const af = S._afterMesh;
    if (tr.after && mode === 'long') { ribbonFill(af, [W(tr.after[0], tr.after[1]).setY(TOP + CH + .03), W(tr.after[2], tr.after[3]).setY(TOP + CH + .03)], .075, .5, .001); af.material.opacity = faint ? .45 : .85; af.visible = true; }
    else af.visible = false;
    // the pull-back band behind the striker: longer and redder the harder the shot
    const w = W(s[0], s[1]), len = (C.RS * .6 + p * 9) * KS, ang = Math.atan2(-dy, -dx);
    const P = guide.power, bd = P.userData.band, kn = P.userData.knob;
    P.position.set(w.x, TOP + SHH + .03, w.z); P.rotation.y = ang; P.visible = p > 0.02;
    bd.scale.set(len, .05 + p * .1, 1); bd.position.set(len / 2, 0, 0); kn.position.set(len, 0, 0);
    bd.material.color.setHSL(.33 - p * .33, .9, .55); bd.material.opacity = faint ? .45 : .9;
    if (S.onPower) S.onPower(faint ? -1 : p);
    stage.dirty();
  }
  function hideAim() { if (S.onPower) S.onPower(-1); guide.line.visible = guide.power.visible = guide.ghost.visible = false; if (S._afterMesh) S._afterMesh.visible = false; stage.dirty(); }

  // board point under the finger
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TOP + SHH / 2)), hitP = new THREE.Vector3();
  function boardAt(e) {
    const el = stage.renderer.domElement, r = el.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ndc, stage.cam); if (!ray.ray.intersectPlane(plane, hitP)) return null;
    return [hitP.x / KS, -hitP.z / KS];
  }
  function local(side, bx, by) { const sd = C.SIDES[side]; const rx = bx - sd.c[0], ry = by - sd.c[1]; return [rx * sd.r[0] + ry * sd.r[1], rx * sd.f[0] + ry * sd.f[1]]; }
  const quick = () => { try { return localStorage.getItem('cr-quick') === '1'; } catch (e) { return false; } };
  function sendLive() { if (!input) return; const a = input.aim; S.onLive && S.onLive({ x: input.x, a: a ? a.a : 0, p: a ? a.p : 0, on: !!a }); }
  function redrawAim() { const me = myTurn(); if (me < 0 || !input) return; if (input.aim) showAim(st0.pl[me].side, input.x, input.aim.a, input.aim.p, false); else hideAim(); renderPanel(); }
  function shoot() {
    const me = myTurn(); if (me < 0 || !input || !input.aim || input.aim.p < 0.04) return;
    const a = input.aim; input.aim = null; hideAim(); renderPanel();
    S.onPick && S.onPick(me, { t: 'shot', x: input.x, a: Math.round(a.a * 10000) / 10000, p: Math.round(a.p * 1000) / 1000 });
  }
  function bindInput() {
    const el = stage.renderer.domElement; let touches = 0, pending = null, raf = 0;
    el.addEventListener('pointerdown', e => {
      touches++; if (touches > 1) { if (input) input.drag = null; redrawAim(); return; }
      const me = myTurn(); if (me < 0) return;
      const st = st0, side = st.pl[me].side, b = boardAt(e); if (!b) return;
      if (!input || input.seat !== me) input = { seat: me, x: defaultX(st, me), aim: null };
      const l = local(side, b[0], b[1]);
      const s = strikerAt(side, input.x), dS = Math.sqrt((b[0] - s[0]) ** 2 + (b[1] - s[1]) ** 2);
      if (dS < 4.2 || (Math.abs(l[1]) < 4.5 && Math.abs(l[0]) < C.BX + 4 && dS > 9)) input.drag = { mode: 'place', side, off: dS < 4.2 ? input.x - l[0] : 0 };
      else input.drag = { mode: 'aim', side };
      el.setPointerCapture && el.setPointerCapture(e.pointerId);
      handle(e);
    });
    // finger moves can come 120 times a second: only do the work once per screen frame
    const handle = e => {
      if (!input || !input.drag || myTurn() < 0) return;
      const b = boardAt(e); if (!b) return; const d = input.drag, side = d.side;
      if (d.mode === 'place') {
        const l = local(side, b[0], b[1]); const x = Math.max(-C.BX, Math.min(C.BX, l[0] + d.off));
        if (!C.placeOk(st0, side, x)) return; // can't sit on a coin
        input.x = Math.round(x * 100) / 100; setStriker(side, input.x); if (slider) slider.value = input.x;
        if (input.aim) showAim(side, input.x, input.aim.a, input.aim.p, false);
        sendLive(); return;
      }
      // pull back from the striker: the shot goes the other way
      const s = strikerAt(side, input.x), px = s[0] - b[0], py = s[1] - b[1], len = Math.sqrt(px * px + py * py);
      if (len < 1.2) return;
      const sd = C.SIDES[side], fw = (px * sd.f[0] + py * sd.f[1]) / len, sw = (px * sd.r[0] + py * sd.r[1]) / len;
      if (fw < 0.06) return; // pulling forward would shoot backwards
      input.aim = { a: Math.max(-1.45, Math.min(1.45, Math.atan2(sw, fw))), p: Math.min(1, Math.max(0.04, (len - 1.2) / 20)) };
      d.moved = true;
      showAim(side, input.x, input.aim.a, input.aim.p, false); renderPanel(); sendLive();
    };
    el.addEventListener('pointermove', e => { if (!input || !input.drag) return; pending = e; if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (pending) handle(pending); pending = null; }); });
    const up = () => {
      touches = Math.max(0, touches - 1);
      if (!input || !input.drag) return; const d = input.drag; input.drag = null;
      if (pending) { handle(pending); pending = null; }
      if (d.mode !== 'aim' || myTurn() < 0) return;
      if (quick() && d.moved) shoot(); else redrawAim();
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', () => { touches = 0; if (input) input.drag = null; redrawAim(); });
  }
  // the panel at the top: striker position, then fine aim, power and the Shoot button
  const IC = { l: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>', r: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    ccw: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9a8 8 0 1 1-1 6"/><path d="M5 3v6h6"/></svg>', cw: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 9a8 8 0 1 0 1 6"/><path d="M19 3v6h-6"/></svg>' };
  let panel = {};
  function makeSlider() {
    const box = document.createElement('div'); box.id = 'crSlide'; box.className = 'hide';
    box.innerHTML = `<div class="cr-row"><button class="nb" data-n="-1" aria-label="Move striker left">${IC.l}</button><label for="crX">Striker</label><input id="crX" type="range" min="-22" max="22" step="0.1" value="0"><button class="nb" data-n="1" aria-label="Move striker right">${IC.r}</button></div>
      <div class="cr-row" id="crAimRow"><button class="nb" data-rot="-1" aria-label="Turn aim left">${IC.ccw}</button><button class="nb" data-rot="1" aria-label="Turn aim right">${IC.cw}</button><label for="crP">Power</label><input id="crP" type="range" min="4" max="100" step="1" value="50"><button id="crShoot">Shoot</button></div>
      <div class="cr-row cr-foot"><span id="crPow" aria-live="polite"></span><label class="qk"><input type="checkbox" id="crQuick"> Shoot when I let go</label></div>`;
    document.body.appendChild(box);
    slider = box.querySelector('#crX');
    panel = { box, aimRow: box.querySelector('#crAimRow'), pow: box.querySelector('#crPow'), p: box.querySelector('#crP'), shoot: box.querySelector('#crShoot'), quick: box.querySelector('#crQuick') };
    panel.quick.checked = quick();
    panel.quick.onchange = () => { try { localStorage.setItem('cr-quick', panel.quick.checked ? '1' : '0'); } catch (e) { } };
    const moveTo = x => {
      const me = myTurn(); if (me < 0) return false; const side = st0.pl[me].side;
      if (!input || input.seat !== me) input = { seat: me, x: 0, aim: null };
      x = Math.max(-C.BX, Math.min(C.BX, Math.round(x * 10) / 10));
      if (!C.placeOk(st0, side, x)) return false;
      input.x = x; slider.value = x; setStriker(side, x); if (input.aim) showAim(side, x, input.aim.a, input.aim.p, false); sendLive(); return true;
    };
    slider.addEventListener('input', () => moveTo(+slider.value));
    // hold a button to keep going; it speeds up the longer you hold
    const repeat = (b, step) => {
      let t = 0, n = 0; const stop = () => { clearTimeout(t); t = 0; };
      const go = () => { step(n++); t = setTimeout(go, n < 4 ? 180 : n < 12 ? 80 : 40); };
      b.addEventListener('pointerdown', e => { e.preventDefault(); stop(); n = 0; go(); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(k => b.addEventListener(k, stop));
    };
    box.querySelectorAll('[data-n]').forEach(b => repeat(b, () => { const dir = +b.dataset.n; let x = input ? input.x : 0; for (let k = 0; k < 40; k++) { x += dir * .5; if (x < -C.BX || x > C.BX || moveTo(x)) break; } }));
    // fine aim: a quarter of a degree a tap
    box.querySelectorAll('[data-rot]').forEach(b => repeat(b, n => { if (!input || !input.aim) return; input.aim.a = Math.max(-1.45, Math.min(1.45, input.aim.a + (+b.dataset.rot) * (n < 12 ? .0045 : .012))); redrawAim(); sendLive(); }));
    panel.p.addEventListener('input', () => { if (!input || !input.aim) return; input.aim.p = +panel.p.value / 100; redrawAim(); sendLive(); });
    panel.shoot.onclick = shoot;
    S.onPower = () => { };
    return box;
  }
  function renderPanel() {
    if (!panel.box) return;
    const a = input && input.aim;
    panel.aimRow.classList.toggle('off', !a);
    panel.aimRow.querySelectorAll('button,input').forEach(x => { x.disabled = !a; });
    if (a) { panel.p.value = Math.round(a.p * 100); panel.pow.textContent = 'Power ' + Math.round(a.p * 100) + '%'; panel.pow.style.color = 'hsl(' + Math.round(120 - a.p * 120) + ',90%,60%)'; }
    else { panel.pow.textContent = 'Drag back from the striker to aim'; panel.pow.style.color = ''; }
  }

  // ---------- the scene interface used by the game shell ----------
  S.init = container => {
    stage = createStage(container, { size: 2 * C.H * KS + (innerWidth < innerHeight ? 2.2 : 3.2), skyTop: '#3b2a5e', skyMid: '#1a1636', rim: '#ffcf8a', felt: '#2b1a10', lamp: 34, maxDpr: 1.5, shadowSize: 1024, el: a => a < 0.8 ? 1.28 : 1.18 });
    buildBoard();
    striker = makeStriker(); striker.visible = false;
    const g = makeGuide(); guide = g; power = g.power; ghost = g.ghost; void power; void ghost;
    bindInput(); makeSlider();
  };
  function faceSide(side) { stage.view.az = [0, Math.PI / 2, Math.PI, -Math.PI / 2][side]; }
  S.reset = (st, c) => {
    st0 = st; mine = c.mine || []; input = null; over = null;
    Object.values(coins).forEach(m => stage.scene.remove(m)); coins = {};
    // turn the board so your line is at the bottom
    const me = mine.length === 1 ? st.pl[mine[0]].side : (mine.length ? st.pl[C.actor(st) >= 0 && mine.includes(C.actor(st)) ? C.actor(st) : mine[0]].side : 0);
    faceSide(me); stage.resetZoom(); stage.placeCam();
    place(st);
  };
  S.resetView = () => { stage.overview(); if (st0) { const me = mine.length === 1 ? st0.pl[mine[0]].side : sideOf; stage.setView({ az: [0, Math.PI / 2, Math.PI, -Math.PI / 2][me] }); } stage.resetZoom(); };
  S.sync = st => { st0 = st; if (live && C.actor(st) !== live.seat) live = null; hideAim(); place(st); stage.overviewSoon(600); };
  S.setFollow = v => stage.setFollow(v);
  S.follow = () => stage.follow;
  S.turn = p => {
    if (!st0 || !st0.pl[p]) return;
    input = null; hideAim();
    // passing one device around: turn the board to whoever plays
    if (mine.length > 1 && mine.includes(p)) stage.setView({ az: [0, Math.PI / 2, Math.PI, -Math.PI / 2][st0.pl[p].side] });
  };
  S.hud = (st, c) => {
    st0 = st; ctx = c; mine = c.mine || mine;
    const me = myTurn();
    striker.userData.ring.visible = me >= 0;
    if (slider) {
      panel.box.classList.toggle('hide', me < 0);
      if (me >= 0) { if (!input || input.seat !== me) input = { seat: me, x: defaultX(st, me), aim: null }; slider.value = input.x; setStriker(st.pl[me].side, input.x); redrawAim(); }
    }
    stage.dirty();
  };
  // another player is aiming
  S.live = d => {
    const st = st0; if (!st || ctx.busy || C.actor(st) !== d.seat) return;
    live = d; const side = st.pl[d.seat].side; setStriker(side, Math.max(-C.BX, Math.min(C.BX, d.x)));
    if (d.on && d.p > 0.02) showAim(side, d.x, d.a, d.p, true); else hideAim();
  };
  S.fast = e => { if (e.k === 'shot') hideAim(); };

  // play a shot exactly as the server played it
  async function playShot(e, fx) {
    hideAim(); live = null;
    const res = C.replay(e, true), fr = res.frames, bodies = res.bodies;
    const meshes = bodies.map(b => b.id < 0 ? striker : coins[b.id]);
    striker.visible = true; striker.userData.ring.visible = false;
    const n = bodies.length, sinking = new Set();
    const hits = res.hits.slice(), pots = res.pots.slice(), dur = Math.max(300, (fr.length - 1) * 1000 / 60);
    let lastT = 0;
    await stage.anim(dur, k => {
      const f = k * (fr.length - 1), i0 = Math.floor(f), i1 = Math.min(fr.length - 1, i0 + 1), u = f - i0, A = fr[i0], B = fr[i1], t = f / 60;
      for (let j = 0; j < n; j++) {
        const m = meshes[j]; if (!m || sinking.has(j)) continue;
        const ax = A[j * 2], ay = A[j * 2 + 1], bx = B[j * 2], by = B[j * 2 + 1];
        if (isNaN(ax)) continue;
        const x = isNaN(bx) ? ax : ax + (bx - ax) * u, y = isNaN(bx) ? ay : ay + (by - ay) * u, w = W(x, y);
        m.position.x = w.x; m.position.z = w.z;
        // a little spin while sliding
        if (!isNaN(bx)) m.rotation.y += Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2) * .02;
      }
      // sounds as things touch
      while (hits.length && hits[0][0] <= t) { const h = hits.shift(); if (t - lastT > .02 || h[2] > 60) { fx.sound.clack && fx.sound.clack(h[1], Math.min(1, h[2] / 250)); lastT = t; } }
      while (pots.length && pots[0].t <= t) {
        const pt = pots.shift(), j = bodies.findIndex(b => b.id === pt.id); if (j < 0) continue;
        sinking.add(j); sink(meshes[j], pt.pk);
        if (pt.id >= 0) fx.sound.drop && fx.sound.drop(); else fx.sound.foul && fx.sound.foul();
      }
    });
    pots.forEach(pt => { const j = bodies.findIndex(b => b.id === pt.id); if (j >= 0 && !sinking.has(j)) sink(meshes[j], pt.pk); });
    await new Promise(r => setTimeout(r, 250));
  }
  function sink(m, pk) {
    if (!m) return; const p = W(C.POCKETS[pk][0], C.POCKETS[pk][1]), x0 = m.position.x, z0 = m.position.z, y0 = m.position.y;
    stage.anim(380, k => { const q = ease.inOut(k); m.position.set(x0 + (p.x - x0) * q, y0 - q * .45, z0 + (p.z - z0) * q); m.scale.setScalar(1 - q * .25); }).then(() => { m.visible = false; m.scale.setScalar(1); });
  }
  S.play = async (e, st, fx) => {
    if (e.k === 'shot') {
      // the striker starts where the player put it
      const w = W(e.s[0], e.s[1]); striker.visible = true; striker.scale.set(1, 1, 1); striker.position.set(w.x, TOP + SHH / 2, w.z);
      // make sure the coins start where they were before the shot
      e.pre.forEach(([id, x, y]) => { const m = coins[id]; if (!m) return; const p = W(x, y); m.visible = true; m.scale.set(1, 1, 1); m.position.set(p.x, TOP + CH / 2, p.z); });
      fx.sound.flick && fx.sound.flick();
      await playShot(e, fx);
      return;
    }
    if (e.k === 'ret') {
      // coins come back to the middle
      await Promise.all(e.ids.map(([id, x, y]) => {
        const m = coins[id]; if (!m) return null; const p = W(x, y); m.visible = true; m.scale.set(1, 1, 1);
        return stage.anim(520, k => { m.position.set(p.x, TOP + CH / 2 + (1 - ease.out(k)) * 2.5, p.z); });
      }));
      return;
    }
    if (e.k === 'foul') { fx.banner('Foul!', 1100); await new Promise(r => setTimeout(r, 500)); return; }
    if (e.k === 'again') { return; }
    if (e.k === 'board' || e.k === 'rack') { fx.banner(e.k === 'board' ? 'Board won!' : 'New board', 1500); if (e.k === 'board') stage.confetti(new THREE.Vector3(0, TOP, 0), 1); await new Promise(r => setTimeout(r, 1200)); if (e.k === 'rack') place(st); return; }
    if (e.k === 'win') { stage.overview(); stage.confetti(new THREE.Vector3(0, TOP, 0), 1.6); return; }
    if (e.k === 'set' || e.k === 'leave' || e.k === 'start') { place(st); return; }
    if (e.k === 'msg' && /queen/i.test(e.text || '')) { fx.banner(/covered/i.test(e.text) && !/not covered/i.test(e.text) ? 'Queen covered!' : 'Queen!', 1000); await new Promise(r => setTimeout(r, 400)); }
  };
  return S;
}
