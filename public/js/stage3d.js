/* Desi Adda 3D stage shared by Ludo and Saanp Seedhi: renderer, lights, table, camera fitting,
   tweening, confetti, glossy pawns, and physics dice whose top face always shows the server's number. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export { THREE };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const ease = { out: k => 1 - Math.pow(1 - k, 3), inOut: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, back: k => { const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); } };

export function createStage(container, opts) {
  opts = opts || {};
  const low = (() => { try { return localStorage.getItem('kb-low') === '1'; } catch (e) { return false; } })() || (navigator.deviceMemory && navigator.deviceMemory <= 2);
  const renderer = new THREE.WebGLRenderer({ antialias: !low, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1 : (opts.maxDpr || 2)));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = !low;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  // night sky gradient behind everything
  const bg = document.createElement('canvas'); bg.width = bg.height = 512;
  const bgc = bg.getContext('2d'), gr = bgc.createRadialGradient(256, 200, 20, 256, 256, 380);
  gr.addColorStop(0, opts.skyTop || '#2b3680'); gr.addColorStop(.55, opts.skyMid || '#171d48'); gr.addColorStop(1, '#070918');
  bgc.fillStyle = gr; bgc.fillRect(0, 0, 512, 512);
  const bgt = new THREE.CanvasTexture(bg); bgt.colorSpace = THREE.SRGBColorSpace; scene.background = bgt;
  try { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture; pm.dispose(); } catch (e) { }

  scene.add(new THREE.HemisphereLight('#c8d2ff', '#2a1a10', 0.3));
  const key = new THREE.DirectionalLight('#fff0d8', 1.15);
  key.position.set(-8, 22, 10); key.castShadow = !low;
  key.shadow.mapSize.set(opts.shadowSize || 2048, opts.shadowSize || 2048); const sc = key.shadow.camera; sc.left = sc.bottom = -13; sc.right = sc.top = 13; sc.near = 4; sc.far = 60; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
  scene.add(key);
  const rim = new THREE.DirectionalLight(opts.rim || '#7fd8ff', 0.55); rim.position.set(12, 8, -14); scene.add(rim);
  // a warm lamp over the table: bright board, softly darker edges
  const lamp = new THREE.SpotLight('#ffe3b8', opts.lamp || 90, 60, 0.62, 0.8, 1.6); lamp.position.set(0, 26, 3); lamp.target.position.set(0, 0, 0); scene.add(lamp); scene.add(lamp.target);

  // table: dark polished wood, with a felt mat under the board
  const table = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 1, 96), new THREE.MeshPhysicalMaterial({ map: woodTexture(renderer, '#4a2414', '#2a1209', 3), roughness: .5, clearcoat: .35, clearcoatRoughness: .4 }));
  table.position.y = -1.0; table.receiveShadow = !low; scene.add(table);
  const mat = new THREE.Mesh(new RoundedBoxGeometry((typeof opts.size === 'function' ? 16 : (opts.size || 16)) + 1.6, 0.08, (typeof opts.size === 'function' ? 16 : (opts.size || 16)) + 1.6, 3, 0.6), new THREE.MeshStandardMaterial({ map: feltTexture(renderer, opts.felt || '#1d2a5c'), roughness: 1 }));
  mat.position.y = -0.47; mat.receiveShadow = !low; if (!opts.noMat) scene.add(mat);
  const cam = new THREE.PerspectiveCamera(36, 1, 0.5, 200);
  const view = { az: 0, el: 1.0, dist: 30, tx: 0, ty: 0, tz: 0, size: typeof opts.size === 'function' ? 16 : (opts.size || 16), goal: null, user: 1, fz: 1 };
  function fitDist() {
    const a = cam.aspect, v = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const half = view.size / 2 * 1.08;
    // leave room for the top bar and the action bar
    const needV = half / v * 1.18, needH = half / (v * a) * 1.04;
    return Math.max(needV, needH) * (a < 0.75 ? 1.06 : 1);
  }
  function placeCam() {
    const d = view.dist * view.user * view.fz;
    cam.position.set(view.tx + Math.sin(view.az) * Math.cos(view.el) * d, view.ty + Math.sin(view.el) * d, view.tz + Math.cos(view.az) * Math.cos(view.el) * d);
    cam.lookAt(view.tx, view.ty, view.tz + (cam.aspect < 0.8 ? 0.6 : 0.3));
  }
  function resize() {
    const w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
    cam.aspect = w / h; cam.updateProjectionMatrix();
    if (typeof opts.size === 'function') view.size = opts.size(cam.aspect);
    view.el = opts.el ? opts.el(cam.aspect) : cam.aspect < 0.8 ? 1.12 : 0.98;
    view.dist = fitDist(); placeCam(); dirty();
  }
  // phones report the new size a little after they turn, so measure again a few times
  let rzT = [];
  function resizeSoon() { rzT.forEach(clearTimeout); resize(); rzT = [120, 350, 800, 1500].map(ms => setTimeout(resize, ms)); }
  addEventListener('resize', resizeSoon); addEventListener('orientationchange', resizeSoon);
  if (window.visualViewport) visualViewport.addEventListener('resize', resizeSoon);
  try { new ResizeObserver(() => resize()).observe(container); } catch (e) { }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resizeSoon(); });

  // ---------- frame loop: draws only when something changes ----------
  let isDirty = true, anims = [], ticks = [], idle = [], lastIdle = 0;
  function dirty() { isDirty = true; }
  const clock = { now: () => performance.now() };
  function frame() {
    requestAnimationFrame(frame);
    const now = clock.now();
    if (anims.length) {
      isDirty = true;
      // run each animation; ones started from inside another (a coin dropping in during a shot) are kept, not lost
      const cur = anims; anims = [];
      const keep = cur.filter(a => { let k = Math.min(1, (now - a.t0) / a.dur); try { a.fn(k); } catch (e) { k = 1; console.error(e); } if (k >= 1) { a.done(); return false; } return true; });
      anims = keep.concat(anims);
    }
    if (ticks.length) { isDirty = true; ticks.forEach(f => f(now)); }
    // gentle idle animations (tongues, sparkles) only need ~15 frames a second
    if (idle.length && now - lastIdle > 33) { lastIdle = now; isDirty = true; idle.forEach(f => f(now)); }
    if (view.goal) {
      const g = view.goal; let moved = false;
      const sp = g.k || 0.12;
      ['az', 'tx', 'tz', 'el', 'fz'].forEach(k => { if (g[k] === undefined) return; const d = g[k] - view[k]; if (Math.abs(d) > 1e-3) { view[k] += d * sp; moved = true; } else view[k] = g[k]; });
      if (!moved) view.goal = null; placeCam(); isDirty = true;
    }
    if (!isDirty) return;
    isDirty = false;
    renderer.render(scene, cam);
  }
  function anim(dur, fn) { return new Promise(done => { if (document.hidden || dur <= 0) { fn(1); dirty(); done(); return; } anims.push({ t0: clock.now(), dur, fn, done }); }); }
  function addTick(f) { ticks.push(f); return () => { ticks = ticks.filter(x => x !== f); dirty(); }; }
  function addIdle(f) { idle.push(f); return () => { idle = idle.filter(x => x !== f); }; }

  // ---------- pinch / wheel zoom ----------
  const el = renderer.domElement; let pinch = null;
  el.addEventListener('wheel', e => { e.preventDefault(); view.user = Math.max(0.55, Math.min(1.4, view.user * (e.deltaY > 0 ? 1.08 : 0.92))); placeCam(); dirty(); }, { passive: false });
  el.addEventListener('touchstart', e => { if (e.touches.length === 2) pinch = { d: Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY), u: view.user }; }, { passive: true });
  el.addEventListener('touchmove', e => { if (pinch && e.touches.length === 2) { const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); view.user = Math.max(0.55, Math.min(1.4, pinch.u * pinch.d / d)); placeCam(); dirty(); } }, { passive: true });
  el.addEventListener('touchend', () => { pinch = null; });

  // ---------- tapping things ----------
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let downAt = null;
  el.addEventListener('pointerdown', e => { downAt = { x: e.clientX, y: e.clientY, t: Date.now() }; });
  el.addEventListener('pointerup', e => {
    if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 12 || Date.now() - downAt.t > 600 || !stage.onTap) return;
    const r = el.getBoundingClientRect();
    ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ptr, cam);
    stage.onTap(ray);
  });

  // ---------- confetti ----------
  const CONF = 220;
  const confMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.26), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), CONF);
  confMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); confMesh.visible = false; confMesh.frustumCulled = false; scene.add(confMesh);
  const palette = ['#ff2e7e', '#ffb020', '#12c2b0', '#f3cc2f', '#ffffff', '#6b8cff'].map(c => new THREE.Color(c));
  for (let i = 0; i < CONF; i++) confMesh.setColorAt(i, palette[i % palette.length]);
  let confStop = null;
  function confetti(at, spread) {
    at = at || V3(0, 0, 0); spread = spread || 1;
    const P = []; for (let i = 0; i < CONF; i++) P.push({ p: V3(at.x + (Math.random() - .5) * 2 * spread, at.y + 1 + Math.random() * 2, at.z + (Math.random() - .5) * 2 * spread), v: V3((Math.random() - .5) * 7 * spread, 7 + Math.random() * 7, (Math.random() - .5) * 7 * spread), r: V3(Math.random() * 6, Math.random() * 6, Math.random() * 6), w: V3(Math.random() * 9, Math.random() * 9, Math.random() * 9) });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = V3(1, 1, 1);
    let last = clock.now(); const t0 = last;
    confMesh.visible = true; if (confStop) confStop();
    confStop = addTick(now => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      P.forEach((p, i) => { p.v.y -= 9 * dt; p.v.multiplyScalar(0.985); p.p.addScaledVector(p.v, dt); if (p.p.y < 0.4) { p.p.y = 0.4; p.v.set(0, 0, 0); } p.r.addScaledVector(p.w, dt); e.set(p.r.x, p.r.y, p.r.z); q.setFromEuler(e); m.compose(p.p, q, one); confMesh.setMatrixAt(i, m); });
      confMesh.instanceMatrix.needsUpdate = true;
      if (now - t0 > 4200) { confMesh.visible = false; confStop(); confStop = null; }
    });
  }

  // ---------- a little glowing burst ----------
  function sparkle(at, color) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.32, 40), new THREE.MeshBasicMaterial({ color: color || '#fff4dc', transparent: true, depthWrite: false, toneMapped: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.copy(at); ring.position.y += 0.05; scene.add(ring);
    return anim(650, k => { const s = 1 + k * 5; ring.scale.set(s, s, s); ring.material.opacity = 1 - k; }).then(() => { scene.remove(ring); ring.geometry.dispose(); ring.material.dispose(); });
  }

  const stage = { THREE, renderer, scene, cam, view, low, resize, dirty, anim, addTick, addIdle, confetti, sparkle, placeCam, onTap: null };
  stage.setView = (g) => { view.goal = Object.assign({}, view.goal || {}, g); dirty(); };
  // the camera moves in on the dice and the moving piece, then pulls back (can be switched off in the menu)
  stage.follow = (() => { try { return localStorage.getItem('da-follow') !== '0'; } catch (e) { return true; } })();
  stage.setFollow = v => { stage.follow = !!v; try { localStorage.setItem('da-follow', v ? '1' : '0'); } catch (e) { } if (!v) stage.overview(); };
  let backT = 0;
  stage.focus = (x, z, fz, k) => { clearTimeout(backT); if (!stage.follow) return; view.goal = { tx: x, tz: z, fz: fz || 0.6, k: k || 0.1 }; dirty(); };
  stage.overview = () => { clearTimeout(backT); view.goal = { tx: 0, tz: 0, fz: 1, k: 0.07 }; dirty(); };
  stage.overviewSoon = (ms) => { clearTimeout(backT); backT = setTimeout(stage.overview, ms || 900); };
  stage.resetZoom = () => { view.user = 1; placeCam(); dirty(); };
  // Reset view: measure the screen again and jump straight back to the whole board
  stage.resetView = az => { resize(); clearTimeout(backT); view.goal = null; view.tx = view.tz = 0; view.fz = 1; view.user = 1; if (az !== undefined) view.az = az; placeCam(); dirty(); };
  resize(); requestAnimationFrame(frame);
  return stage;
}

// ---------- glossy pawn ----------
let pawnGeo = null;
export function makePawn(color, opts) {
  if (!pawnGeo) {
    const pts = [[0, 0], [.36, 0], [.38, .05], [.36, .1], [.27, .14], [.2, .22], [.15, .42], [.13, .52], [.2, .56], [.2, .6], [.12, .62], [.0, .63]].map(p => new THREE.Vector2(p[0], p[1]));
    pawnGeo = new THREE.LatheGeometry(pts, 40);
  }
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({ color, roughness: .18, metalness: .05, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: .55, emissive: color, emissiveIntensity: .08 });
  const body = new THREE.Mesh(pawnGeo, mat); body.castShadow = true; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.2, 28, 20), mat); head.position.y = .74; head.castShadow = true; g.add(head);
  const band = new THREE.Mesh(new THREE.TorusGeometry(.205, .03, 10, 36), new THREE.MeshStandardMaterial({ color: '#f3cc2f', metalness: .9, roughness: .25 }));
  band.rotation.x = Math.PI / 2; band.position.y = .56; g.add(band);
  // glow ring for "you can move this"
  const glow = new THREE.Mesh(new THREE.RingGeometry(.38, .52, 40), new THREE.MeshBasicMaterial({ color: '#fff4dc', transparent: true, opacity: .9, depthWrite: false, toneMapped: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.02; glow.visible = false; g.add(glow);
  g.userData = { body, head, glow, mat };
  const s = (opts && opts.scale) || 1; g.scale.set(s, s, s);
  return g;
}

// ---------- dice ----------
const PIPS = { 1: [[.5, .5]], 2: [[.27, .27], [.73, .73]], 3: [[.25, .25], [.5, .5], [.75, .75]], 4: [[.27, .27], [.73, .27], [.27, .73], [.73, .73]], 5: [[.25, .25], [.75, .25], [.5, .5], [.25, .75], [.75, .75]], 6: [[.27, .22], [.73, .22], [.27, .5], [.73, .5], [.27, .78], [.73, .78]] };
function faceTex(v) {
  const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d');
  const rg = g.createRadialGradient(n / 2, n / 2, 10, n / 2, n / 2, n * .75); rg.addColorStop(0, '#fffaf0'); rg.addColorStop(1, '#efe2c6');
  g.fillStyle = rg; g.fillRect(0, 0, n, n);
  PIPS[v].forEach(p => {
    const red = v === 1 || v === 4;
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.arc(p[0] * n + 2, p[1] * n + 3, n * (v === 1 ? .13 : .085), 0, 7); g.fill();
    g.fillStyle = red ? '#c8102e' : '#1b1b2b'; g.beginPath(); g.arc(p[0] * n, p[1] * n, n * (v === 1 ? .13 : .085), 0, 7); g.fill();
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function createDice(stage, count, size) {
  const S = size || 0.9;
  const tex = {}; [1, 2, 3, 4, 5, 6].forEach(v => { tex[v] = faceTex(v); });
  const dice = [];
  for (let i = 0; i < count; i++) {
    const mats = []; for (let f = 0; f < 6; f++) mats.push(new THREE.MeshPhysicalMaterial({ map: tex[1], roughness: .3, clearcoat: .8, clearcoatRoughness: .2 }));
    const m = new THREE.Mesh(new RoundedBoxGeometry(S, S, S, 5, S * 0.14), mats);
    m.castShadow = true; m.visible = false; stage.scene.add(m); dice.push(m);
  }
  const AX = [V3(1, 0, 0), V3(-1, 0, 0), V3(0, 1, 0), V3(0, -1, 0), V3(0, 0, 1), V3(0, 0, -1)];
  // simulate a throw (from 'from' towards 'to') inside a walled area, then settle flat
  function simulate(n, floor, bounds, from, to) {
    const hs = S / 2, ground = floor + hs, g = 30, e = 0.38, mu = 0.45, m = 1, invI = 6 / (m * S * S);
    const corners = []; [-1, 1].forEach(a => [-1, 1].forEach(b => [-1, 1].forEach(c => corners.push(V3(a * hs, b * hs, c * hs)))));
    const dir = V3(to.x - from.x, 0, to.z - from.z).normalize(), side = V3(-dir.z, 0, dir.x);
    const bodies = [];
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * S * 1.3, sp = 9 + Math.random() * 3;
      bodies.push({ p: V3(from.x + side.x * off, floor + 2.4 + Math.random(), from.z + side.z * off), v: V3(dir.x * sp + (Math.random() - .5) * 2, 1.5 + Math.random() * 2, dir.z * sp + (Math.random() - .5) * 2), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)), w: V3((Math.random() - .5) * 30, (Math.random() - .5) * 30, (Math.random() - .5) * 30), still: 0 });
    }
    const frames = [], dt = 1 / 240, tmp = V3(), rv = V3(), vp = V3(), J = V3(), cr = V3(), tq = new THREE.Quaternion();
    const normals = [V3(0, 1, 0), V3(-1, 0, 0), V3(1, 0, 0), V3(0, 0, -1), V3(0, 0, 1)];
    for (let step = 0; step < 240 * 4; step++) {
      let allStill = true;
      bodies.forEach(b => {
        if (b.still > 40) return;
        allStill = false;
        b.v.y -= g * dt; b.p.addScaledVector(b.v, dt);
        tq.set(b.w.x * dt * .5, b.w.y * dt * .5, b.w.z * dt * .5, 0).multiply(b.q);
        b.q.x += tq.x; b.q.y += tq.y; b.q.z += tq.z; b.q.w += tq.w; b.q.normalize();
        for (let it = 0; it < 2; it++) corners.forEach(c => {
          rv.copy(c).applyQuaternion(b.q); tmp.copy(b.p).add(rv);
          const tests = [ground - hs - tmp.y, tmp.x - bounds.maxX, bounds.minX - tmp.x, tmp.z - bounds.maxZ, bounds.minZ - tmp.z];
          for (let k = 0; k < 5; k++) {
            const depth = tests[k]; if (depth <= 0) continue;
            const nn = normals[k];
            vp.copy(b.w).cross(rv).add(b.v);
            const vn = vp.dot(nn);
            if (vn < 0) {
              cr.copy(rv).cross(nn);
              const jn = -(1 + e) * vn / (1 / m + invI * cr.lengthSq());
              J.copy(nn).multiplyScalar(jn); b.v.addScaledVector(J, 1 / m); b.w.addScaledVector(cr.copy(rv).cross(J), invI);
              vp.copy(b.w).cross(rv).add(b.v);
              const vt = vp.addScaledVector(nn, -vp.dot(nn)), vtl = vt.length();
              if (vtl > 1e-4) {
                vt.multiplyScalar(1 / vtl); cr.copy(rv).cross(vt);
                let jt = -vtl / (1 / m + invI * cr.lengthSq()); jt = Math.max(-mu * jn, Math.min(mu * jn, jt));
                J.copy(vt).multiplyScalar(jt); b.v.addScaledVector(J, 1 / m); b.w.addScaledVector(cr.copy(rv).cross(J), invI);
              }
            }
            b.p.addScaledVector(nn, depth * .5);
          }
        });
        b.v.multiplyScalar(.999); b.w.multiplyScalar(.996);
        if (b.p.y < ground + .15 && b.v.length() < .25 && b.w.length() < .6) b.still++; else b.still = 0;
      });
      for (let a = 0; a < n; a++) for (let c = a + 1; c < n; c++) {
        const A = bodies[a], B = bodies[c]; tmp.copy(B.p).sub(A.p); const d = tmp.length(), min = hs * 2.3;
        if (d < min && d > 1e-5) { tmp.multiplyScalar(1 / d); A.p.addScaledVector(tmp, -(min - d) / 2); B.p.addScaledVector(tmp, (min - d) / 2); const rel = B.v.clone().sub(A.v).dot(tmp); if (rel < 0) { A.v.addScaledVector(tmp, rel * .9); B.v.addScaledVector(tmp, -rel * .9); } }
      }
      if (step % 4 === 0) frames.push(bodies.map(b => ({ p: b.p.clone(), q: b.q.clone() })));
      if (allStill) break;
    }
    const settle = bodies.map(b => {
      let best = 0, by = -2; AX.forEach((ax, k) => { const y = ax.clone().applyQuaternion(b.q).y; if (y > by) { by = y; best = k; } });
      const cur = AX[best].clone().applyQuaternion(b.q), fix = new THREE.Quaternion().setFromUnitVectors(cur, V3(0, 1, 0));
      return { top: best, q0: b.q.clone(), q1: fix.multiply(b.q.clone()), p: V3(b.p.x, ground, b.p.z) };
    });
    for (let f = 1; f <= 8; f++) frames.push(settle.map(s => ({ p: s.p, q: s.q0.clone().slerp(s.q1, f / 8) })));
    return { frames, tops: settle.map(s => s.top) };
  }
  function paint(mesh, top, v) {
    const opp = top ^ 1, faces = new Array(6);
    faces[top] = v; faces[opp] = 7 - v;
    const rest = [1, 2, 3].filter(x => x !== v && x !== 7 - v), others = [0, 2, 4].filter(a => a !== (top & ~1));
    others.forEach((a, k) => { faces[a] = rest[k]; faces[a + 1] = 7 - rest[k]; });
    faces.forEach((fv, k) => { mesh.material[k].map = tex[fv]; mesh.material[k].needsUpdate = true; });
  }
  return {
    meshes: dice,
    roll(values, o) {
      const n = values.length;
      const sim = simulate(n, o.floor, o.bounds, o.from, o.to);
      dice.forEach((d, i) => { d.visible = i < n; d.scale.set(1, 1, 1); });
      for (let i = 0; i < n; i++) paint(dice[i], sim.tops[i], values[i]);
      const fr = sim.frames;
      return stage.anim(fr.length * (1000 / 60) * (o.fast ? .6 : 1), k => {
        const f = fr[Math.min(fr.length - 1, Math.floor(k * (fr.length - 1)))];
        for (let i = 0; i < n; i++) { dice[i].position.copy(f[i].p); dice[i].quaternion.copy(f[i].q); }
      });
    },
    hide() { if (!dice.some(d => d.visible)) return Promise.resolve(); return stage.anim(220, k => dice.forEach(d => { const s = Math.max(0.001, 1 - k); d.scale.set(s, s, s); })).then(() => dice.forEach(d => { d.visible = false; d.scale.set(1, 1, 1); })); }
  };
}

// ---------- materials ----------
// wood grain drawn on a canvas
export function woodTexture(renderer, base, dark, rep) {
  const W = 1024, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 180; i++) {
    const y = Math.random() * H, a = .04 + Math.random() * .12;
    g.strokeStyle = Math.random() < .7 ? dark : '#c98b5a'; g.globalAlpha = a; g.lineWidth = 1 + Math.random() * 4;
    g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= W; x += 64) g.lineTo(x, y + Math.sin(x / 140 + i) * 6 + (Math.random() - .5) * 3); g.stroke();
  }
  for (let i = 0; i < 6; i++) { const x = Math.random() * W, y = Math.random() * H; g.globalAlpha = .18; g.strokeStyle = dark; g.lineWidth = 2; for (let r = 6; r < 40; r += 5) { g.beginPath(); g.ellipse(x, y, r * 2.4, r * .7, 0, 0, 7); g.stroke(); } }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep || 1, rep || 1); t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
}
export function feltTexture(renderer, color) {
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, N, N);
  const img = g.getImageData(0, 0, N, N), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - .5) * 26; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); return t;
}
// a polished wooden frame with a gold inlay around a board of size w x d
export function makeFrame(stage, w, d, width, height, y) {
  const g = new THREE.Group(), wood = new THREE.MeshPhysicalMaterial({ map: woodTexture(stage.renderer, '#5a2c16', '#2a1209', 1), roughness: .38, clearcoat: .8, clearcoatRoughness: .2 });
  const gold = new THREE.MeshStandardMaterial({ color: '#e3b33a', metalness: .95, roughness: .22 });
  const W = w + width * 2;
  [[0, -(d / 2 + width / 2), W, width], [0, d / 2 + width / 2, W, width], [-(w / 2 + width / 2), 0, width, d], [w / 2 + width / 2, 0, width, d]].forEach(([x, z, a, b]) => {
    const f = new THREE.Mesh(new RoundedBoxGeometry(a, height, b, 3, Math.min(.18, width * .25)), wood); f.position.set(x, y, z); f.castShadow = f.receiveShadow = true; g.add(f);
  });
  // gold inlay just inside the frame
  const iw = w + width * .7, id = d + width * .7, t = .07;
  [[0, -id / 2, iw, t], [0, id / 2, iw, t], [-iw / 2, 0, t, id], [iw / 2, 0, t, id]].forEach(([x, z, a, b]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(a, .03, b), gold); m.position.set(x, y + height / 2 + .005, z); g.add(m); });
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { const s = new THREE.Mesh(new THREE.SphereGeometry(width * .32, 24, 16), gold); s.position.set(a * (w / 2 + width / 2), y + height / 2, b * (d / 2 + width / 2)); s.castShadow = true; g.add(s); });
  stage.scene.add(g); return g;
}
// many identical raised tiles in one draw call
export function makeTiles(stage, list, size, h, round, matOpts) {
  const geo = new RoundedBoxGeometry(size, h, size, 3, round);
  const mat = new THREE.MeshPhysicalMaterial(Object.assign({ roughness: .42, clearcoat: .55, clearcoatRoughness: .25 }, matOpts || {}));
  const mesh = new THREE.InstancedMesh(geo, mat, list.length), m4 = new THREE.Matrix4(), c = new THREE.Color();
  list.forEach((t, i) => { m4.makeTranslation(t.x, t.y, t.z); mesh.setMatrixAt(i, m4); mesh.setColorAt(i, c.set(t.color)); });
  mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false; mesh.receiveShadow = true; stage.scene.add(mesh); return mesh;
}
export function starGeometry(R, depth) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? R * .45 : R; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i) sh.lineTo(x, y); else sh.moveTo(x, y); }
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: depth * .4, bevelSize: R * .06, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2); return g;
}

// canvas text helper for board painting
export function canvasTex(cv, stage) { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = stage.renderer.capabilities.getMaxAnisotropy(); return t; }
