/* ONU in 3D: a felt table, the deck and the pile in the middle, the other players' cards fanned around the table,
   your own hand along the bottom of the screen. Cards fly, flip and snap onto the pile. */
import { THREE, createStage, ease } from './stage3d.js';

const O = window.K.Onu, CARD = O.CARD;
const HEX = { r: '#e3263d', y: '#f6b800', g: '#1ea85a', b: '#1f6fe0', k: '#17161c' };
const CW = 1.5, CHH = 2.25;          // card size on the table
const RX = 6.2, RZ = 4.3;            // where the seats sit around the table
const DECK = new THREE.Vector3(-1.25, 0, -0.1), PILE = new THREE.Vector3(1.25, 0, -0.1);

// ---------- card faces, drawn once on canvases ----------
const faceCache = {}, urlCache = {};
let backCv = null;
function rounded(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function font(px) { return '800 ' + px + 'px "Baloo 2", "Arial Black", system-ui, sans-serif'; }
function symbol(g, v, cx, cy, size, col) {
  g.save(); g.translate(cx, cy);
  if (v === 'S') { g.lineWidth = size * .16; g.strokeStyle = col; g.beginPath(); g.arc(0, 0, size * .42, 0, 7); g.stroke(); g.beginPath(); g.moveTo(-size * .3, size * .3); g.lineTo(size * .3, -size * .3); g.stroke(); }
  else if (v === 'R') {
    g.fillStyle = col; g.strokeStyle = col; g.lineWidth = size * .13; g.lineCap = 'round';
    [1, -1].forEach(s => { g.save(); g.scale(s, s); g.beginPath(); g.moveTo(-size * .32, size * .1); g.lineTo(-size * .32, -size * .12); g.quadraticCurveTo(-size * .32, -size * .3, -size * .1, -size * .3); g.lineTo(size * .2, -size * .3); g.stroke(); g.beginPath(); g.moveTo(size * .38, -size * .3); g.lineTo(size * .16, -size * .46); g.lineTo(size * .16, -size * .14); g.closePath(); g.fill(); g.restore(); });
  } else if (v === 'W' || v === 'W4') {
    const cols = [HEX.r, HEX.b, HEX.y, HEX.g];
    g.rotate(-.5);
    for (let i = 0; i < 4; i++) { g.fillStyle = cols[i]; g.beginPath(); g.moveTo(0, 0); g.ellipse(0, 0, size * .34, size * .5, 0, i * Math.PI / 2, (i + 1) * Math.PI / 2); g.closePath(); g.fill(); }
    g.rotate(.5);
    if (v === 'W4') { g.font = font(size * .42); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = size * .08; g.strokeStyle = '#111'; g.strokeText('+4', 0, size * .04); g.fillStyle = '#fff'; g.fillText('+4', 0, size * .04); }
  } else {
    const t = v === 'D' ? '+2' : v;
    g.font = font(size * (t.length > 1 ? .72 : .95)); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = size * .07; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(t, size * .03, size * .1); g.fillStyle = col; g.fillText(t, 0, size * .06);
    if (v === '6' || v === '9') { g.fillRect(-size * .2, size * .48, size * .4, size * .06); }
  }
  g.restore();
}
function faceCanvas(id) {
  const c = CARD[id], key = c.c + c.v; if (faceCache[key]) return faceCache[key];
  const Wd = 256, Ht = 384, cv = document.createElement('canvas'); cv.width = Wd; cv.height = Ht; const g = cv.getContext('2d');
  rounded(g, 2, 2, Wd - 4, Ht - 4, 26); g.fillStyle = '#fffaf0'; g.fill();
  const col = HEX[c.c];
  rounded(g, 16, 16, Wd - 32, Ht - 32, 18); g.fillStyle = col; g.fill();
  // a soft shine and a little truck-art border of dots
  const sh = g.createLinearGradient(0, 0, Wd, Ht); sh.addColorStop(0, 'rgba(255,255,255,.22)'); sh.addColorStop(.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.18)'); g.fillStyle = sh; g.fill();
  g.fillStyle = 'rgba(255,255,255,.45)'; for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(30 + i * (Wd - 60) / 13, 26, 2.6, 0, 7); g.fill(); g.beginPath(); g.arc(30 + i * (Wd - 60) / 13, Ht - 26, 2.6, 0, 7); g.fill(); }
  // the big tilted oval in the middle
  g.save(); g.translate(Wd / 2, Ht / 2); g.rotate(.42); g.beginPath(); g.ellipse(0, 0, Wd * .36, Ht * .4, 0, 0, 7); g.fillStyle = c.c === 'k' ? '#26242c' : '#fffaf0'; g.fill(); g.restore();
  symbol(g, c.v, Wd / 2, Ht / 2, Wd * .62, c.c === 'k' ? '#fff' : col);
  // small corners
  symbol(g, c.v, 44, 58, 56, '#fffaf0');
  g.save(); g.translate(Wd - 44, Ht - 58); g.rotate(Math.PI); symbol(g, c.v, 0, 0, 56, '#fffaf0'); g.restore();
  faceCache[key] = cv; return cv;
}
function backCanvas() {
  if (backCv) return backCv;
  const Wd = 256, Ht = 384, cv = document.createElement('canvas'); cv.width = Wd; cv.height = Ht; const g = cv.getContext('2d');
  rounded(g, 2, 2, Wd - 4, Ht - 4, 26); g.fillStyle = '#fffaf0'; g.fill();
  rounded(g, 14, 14, Wd - 28, Ht - 28, 18);
  const gr = g.createLinearGradient(0, 0, Wd, Ht); gr.addColorStop(0, '#11695f'); gr.addColorStop(1, '#0a3d3a'); g.fillStyle = gr; g.fill();
  // petals, like the courtyards on the Ludo board
  g.save(); g.translate(Wd / 2, Ht / 2);
  for (let i = 0; i < 16; i++) { g.rotate(Math.PI / 8); g.fillStyle = i % 2 ? '#ffb020' : '#ff2e7e'; g.beginPath(); g.ellipse(0, -86, 9, 22, 0, 0, 7); g.fill(); }
  g.beginPath(); g.arc(0, 0, 62, 0, 7); g.fillStyle = '#fff4dc'; g.fill();
  g.font = font(54); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#0a3d3a'; g.fillText('ONU', 0, 6);
  g.restore();
  g.strokeStyle = 'rgba(255,244,220,.5)'; g.lineWidth = 3; rounded(g, 26, 26, Wd - 52, Ht - 52, 12); g.stroke();
  backCv = cv; return cv;
}
export function cardUrl(id) { const c = CARD[id], key = c.c + c.v; return urlCache[key] || (urlCache[key] = faceCanvas(id).toDataURL()); }

export function createOnuScene(colors) {
  const S = { onPick: null };
  let stage, st0 = null, mine = [], ctx = { busy: true, local: false }, texCache = {}, backTex = null;
  let pileMeshes = [], deckMeshes = [], fans = {}, ring = null, glow = null, shown = -1, reveal = -1, picker = null;
  const ui = {};

  function tex(id) { const c = CARD[id], k = c.c + c.v; if (!texCache[k]) { const t = new THREE.CanvasTexture(faceCanvas(id)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; texCache[k] = t; } return texCache[k]; }
  function btex() { if (!backTex) { backTex = new THREE.CanvasTexture(backCanvas()); backTex.colorSpace = THREE.SRGBColorSpace; backTex.anisotropy = 4; backTex.center.set(.5, .5); backTex.rotation = Math.PI; } return backTex; }
  const plane = new THREE.PlaneGeometry(CW, CHH);
  // a card: face on top, back underneath
  function makeCard(id) {
    const g = new THREE.Group();
    const face = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ map: id >= 0 ? tex(id) : btex(), roughness: .45, alphaTest: .5 }));
    face.rotation.x = -Math.PI / 2; face.position.y = .004; face.castShadow = true; face.receiveShadow = true; g.add(face);
    const back = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ map: btex(), roughness: .45, alphaTest: .5 }));
    back.rotation.x = Math.PI / 2; g.add(back);
    g.userData = { face, back, id };
    stage.scene.add(g); return g;
  }
  function setFace(m, id) { m.userData.id = id; m.userData.face.material.map = id >= 0 ? tex(id) : btex(); m.userData.face.material.needsUpdate = true; }
  function drop(m) { stage.scene.remove(m); }

  // ---------- where people sit ----------
  function meSeat(st) { if (!mine.length) return 0; const a = O.actor(st); return mine.length > 1 && mine.includes(a) ? a : mine[0]; }
  function seatPos(st, i) {
    const n = st.pl.length, me = mine.length ? (mine.length > 1 ? 0 : mine[0]) : 0, r = (i - me + n) % n, th = Math.PI / 2 + r * 2 * Math.PI / n;
    return { x: Math.cos(th) * RX, z: Math.sin(th) * RZ, th };
  }
  function count(st, i) { return st.n ? st.n[i] : st.hands[i].length; }
  function handOf(st, i) { return st.hands && st.hands[i] ? st.hands[i] : null; }

  // ---------- the table: an oval card table with a padded rail and printed felt ----------
  const TX = 8.1, TZ = 5.7;
  function feltTexture() {
    const N = 2048, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d'), c = N / 2;
    const gr = g.createRadialGradient(c, c, N * .05, c, c, N * .5); gr.addColorStop(0, '#13796d'); gr.addColorStop(.7, '#0b5a51'); gr.addColorStop(1, '#063a35');
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
    const img = g.getImageData(0, 0, N, N), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - .5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
    // the playing area: a darker oval with a double gold line
    g.beginPath(); g.arc(c, c, N * .3, 0, 7); g.fillStyle = 'rgba(0,0,0,.16)'; g.fill();
    g.strokeStyle = 'rgba(232,190,92,.85)'; g.lineWidth = 5; g.beginPath(); g.arc(c, c, N * .305, 0, 7); g.stroke();
    g.lineWidth = 2; g.beginPath(); g.arc(c, c, N * .318, 0, 7); g.stroke();
    // truck-art petals and dots around it
    g.save(); g.translate(c, c);
    for (let i = 0; i < 72; i++) { g.rotate(Math.PI * 2 / 72); g.fillStyle = i % 2 ? 'rgba(255,176,32,.5)' : 'rgba(255,46,126,.42)'; g.beginPath(); g.ellipse(0, -N * .345, 7, 20, 0, 0, 7); g.fill(); }
    for (let i = 0; i < 144; i++) { g.rotate(Math.PI * 2 / 144); g.fillStyle = 'rgba(255,244,220,.35)'; g.beginPath(); g.arc(0, -N * .372, 3.2, 0, 7); g.fill(); }
    g.restore();
    // the name printed round the top and bottom of the table
    g.fillStyle = 'rgba(255,236,190,.32)'; g.font = '800 64px "Baloo 2", "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    [[-Math.PI / 2, 'DESI ADDA'], [Math.PI / 2, 'ONU']].forEach(([mid, word]) => {
      const R = N * .42, step = .065, start = mid - (word.length - 1) * step / 2 * (mid < 0 ? 1 : -1);
      [...word].forEach((ch, k) => { const a = start + k * step * (mid < 0 ? 1 : -1); g.save(); g.translate(c + Math.cos(a) * R, c + Math.sin(a) * R); g.rotate(a + (mid < 0 ? Math.PI / 2 : -Math.PI / 2)); g.fillText(ch, 0, 0); g.restore(); });
    });
    // spots where the deck and the pile go
    [[-1.25, -.1], [1.25, -.1]].forEach(([x, z]) => { const px = c + x / TX * N / 2, pz = c + z / TZ * N / 2; g.strokeStyle = 'rgba(255,244,220,.22)'; g.lineWidth = 4; g.setLineDash([14, 10]); g.beginPath(); g.ellipse(px, pz, CW * .62 / TX * N / 2 * 1.6, CHH * .62 / TZ * N / 2 * 1.6, 0, 0, 7); g.stroke(); g.setLineDash([]); });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  function ellipsePath(rx, rz, y) { const pts = []; for (let i = 0; i < 160; i++) { const a = i / 160 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * rx, y, Math.sin(a) * rz)); } return new THREE.CatmullRomCurve3(pts, true); }
  function build() {
    const felt = new THREE.Mesh(new THREE.CircleGeometry(1, 128), new THREE.MeshStandardMaterial({ map: feltTexture(), roughness: .95 }));
    felt.rotation.x = -Math.PI / 2; felt.scale.set(TX, TZ, 1); felt.position.y = -.42; felt.receiveShadow = true; stage.scene.add(felt);
    // a wooden apron under the felt
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, .6, 128), new THREE.MeshPhysicalMaterial({ color: '#3a1a0c', roughness: .35, clearcoat: .8, clearcoatRoughness: .2 }));
    base.scale.set(TX + 1.05, 1, TZ + 1.05); base.position.y = -.74; base.castShadow = base.receiveShadow = true; stage.scene.add(base);
    // the padded leather rail and its gold trim
    const rail = new THREE.Mesh(new THREE.TubeGeometry(ellipsePath(TX + .42, TZ + .42, -.3), 200, .46, 24, true), new THREE.MeshPhysicalMaterial({ color: '#3a0812', roughness: .55, clearcoat: .4, clearcoatRoughness: .35, sheen: .25, sheenColor: new THREE.Color('#c2566e') }));
    rail.castShadow = rail.receiveShadow = true; stage.scene.add(rail);
    const gold = new THREE.MeshStandardMaterial({ color: '#e2b34a', metalness: .9, roughness: .22 });
    const trim = new THREE.Mesh(new THREE.TubeGeometry(ellipsePath(TX - .05, TZ - .05, -.41), 200, .045, 8, true), gold); stage.scene.add(trim);
    // the colour to play glows softly under the pile
    const gc = document.createElement('canvas'); gc.width = gc.height = 256; const gg = gc.getContext('2d'), rg = gg.createRadialGradient(128, 128, 10, 128, 128, 128);
    rg.addColorStop(0, 'rgba(255,255,255,.95)'); rg.addColorStop(.45, 'rgba(255,255,255,.45)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); gg.fillStyle = rg; gg.fillRect(0, 0, 256, 256);
    const gt = new THREE.CanvasTexture(gc);
    glow = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.MeshBasicMaterial({ map: gt, color: '#ffffff', transparent: true, opacity: .55, depthWrite: false, toneMapped: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.set(PILE.x, -.405, PILE.z); stage.scene.add(glow);
    // two curved arrows show which way play goes; they flip over on a Reverse
    const amat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: .25, roughness: .35, metalness: .1 });
    const arrows = new THREE.Group();
    [0, Math.PI].forEach(off => {
      const pts = []; for (let i = 0; i <= 30; i++) { const a = off + .45 + i / 30 * (Math.PI - 1.1); pts.push(new THREE.Vector3(Math.cos(a) * 3.55, 0, Math.sin(a) * 2.75)); }
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, .085, 10, false), amat); tube.castShadow = true; arrows.add(tube);
      const end = pts[pts.length - 1], prev = pts[pts.length - 3], head = new THREE.Mesh(new THREE.ConeGeometry(.24, .55, 20), amat);
      head.position.copy(end); head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(prev).normalize()); head.castShadow = true; arrows.add(head);
      const tail = new THREE.Mesh(new THREE.SphereGeometry(.12, 16, 12), amat); tail.position.copy(pts[0]); arrows.add(tail);
    });
    arrows.position.y = -.33; stage.scene.add(arrows);
    let dir = 1;
    ring = {
      material: amat,
      setDir: d => {
        if (d === dir) return; const from = dir; dir = d;
        stage.anim(520, k => { const q = ease.inOut(k); arrows.scale.x = from + (d - from) * q; arrows.position.y = -.33 + Math.sin(k * Math.PI) * .6; });
      },
      snap: d => { dir = d; arrows.scale.x = d; stage.dirty(); }
    };
  }
  function paintRing(st) {
    const c = new THREE.Color(HEX[st.color] || '#ffffff');
    ring.material.color.copy(c); ring.material.emissive.copy(c); glow.material.color.copy(c);
    ring.snap(st.dir || 1); stage.dirty();
  }
  function spin(id) { return ((id * 2654435761) % 1000) / 1000 - .5; }
  function layPile(st) {
    pileMeshes.forEach(drop); pileMeshes = [];
    const pile = st.pile.slice(-4);
    pile.forEach((id, k) => { const m = makeCard(id); m.position.set(PILE.x + spin(id) * .3, -.4 + .02 * k, PILE.z + spin(id + 7) * .3); m.rotation.y = spin(id + 3) * .6; pileMeshes.push(m); });
  }
  function layDeck(st) {
    deckMeshes.forEach(drop); deckMeshes = [];
    const n = typeof st.deck === 'number' ? st.deck : st.deck.length, h = Math.min(14, Math.ceil(n / 7));
    for (let k = 0; k < h; k++) { const m = makeCard(-1); m.rotation.z = Math.PI; m.position.set(DECK.x, -.4 + k * .025, DECK.z); m.rotation.y = (k % 3 - 1) * .02; deckMeshes.push(m); }
  }
  function layFans(st) {
    Object.values(fans).forEach(list => list.forEach(drop)); fans = {};
    const me = meSeat(st);
    void me;
    st.pl.forEach((p, i) => {
      if (p.out) return;
      if (mine.length === 1 && i === mine[0]) return;
      if (mine.length > 1 && i === viewer(st)) return;
      const n = Math.min(12, count(st, i)), sp = seatPos(st, i), list = [];
      for (let k = 0; k < n; k++) {
        const m = makeCard(-1); m.rotation.z = Math.PI;
        const fan = (k - (n - 1) / 2) * .16;
        // face the middle of the table, fanned out
        m.rotation.order = 'YXZ'; m.rotation.y = -sp.th + Math.PI / 2 + fan; m.rotation.x = .0;
        m.position.set(sp.x - Math.cos(sp.th) * .2 + Math.cos(sp.th + Math.PI / 2) * (k - (n - 1) / 2) * .22, -.38 + k * .012, sp.z - Math.sin(sp.th) * .2 + Math.sin(sp.th + Math.PI / 2) * (k - (n - 1) / 2) * .22);
        m.scale.setScalar(.72); list.push(m);
      }
      fans[i] = list;
    });
  }
  function layout(st) { layPile(st); layDeck(st); layFans(st); paintRing(st); stage.dirty(); }

  // ---------- your hand (on the screen, not the table) ----------
  function makeUi() {
    const box = document.createElement('div'); box.id = 'onuUi'; box.className = 'hide';
    box.innerHTML = '<div id="onuHand" role="list" aria-label="Your cards"></div><div id="onuBtns"><button id="onuCatch" class="hide"></button></div><button id="onuShow" class="hide"></button>';
    document.body.appendChild(box);
    ui.box = box; ui.hand = box.querySelector('#onuHand'); ui.catch = box.querySelector('#onuCatch'); ui.show = box.querySelector('#onuShow');
    ui.catch.onclick = () => { const st = st0; if (!st) return; const me = catcher(st); if (me >= 0) S.onAct && S.onAct(me, { t: 'catch' }); };
    ui.show.onclick = () => { reveal = O.actor(st0); renderHand(); };
    ui.hand.addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (c && !c.dataset.swiped) tryPlay(+c.dataset.id); });
    // swipe a card up to play it
    let sw = null;
    ui.hand.addEventListener('pointerdown', e => { const c = e.target.closest('[data-id]'); if (c) sw = { id: +c.dataset.id, y: e.clientY, el: c }; });
    ui.hand.addEventListener('pointermove', e => { if (sw) { const d = Math.min(0, e.clientY - sw.y); sw.el.style.transform = 'translateY(' + d + 'px)'; } });
    addEventListener('pointerup', e => { if (!sw) return; const s = sw; sw = null; s.el.style.transform = ''; if (s.y - e.clientY > 60) { s.el.dataset.swiped = '1'; tryPlay(s.id); setTimeout(() => { delete s.el.dataset.swiped; }, 0); } });
    // colour picker for wild cards, player picker for 7s
    // a big close-up of the card that was just played
    ui.spot = document.createElement('div'); ui.spot.id = 'onuSpot'; ui.spot.setAttribute('aria-live', 'polite'); document.body.appendChild(ui.spot);
    // the catch argument: defend yourself, or vote on someone else
    ui.vote = document.createElement('div'); ui.vote.id = 'onuVote'; ui.vote.className = 'hide'; ui.vote.setAttribute('role', 'dialog'); document.body.appendChild(ui.vote);
    ui.vote.addEventListener('click', e => {
      const b = e.target.closest('[data-v]'); if (!b || !st0 || !st0.appeal) return;
      const seat = +b.dataset.seat, v = b.dataset.v;
      S.onAct && S.onAct(seat, v === 'defend' ? { t: 'defend' } : v === 'accept' ? { t: 'accept' } : { t: 'vote', yes: v === 'yes' });
    });
    setInterval(() => { const el = ui.vote && ui.vote.querySelector('.vt'); if (el && voteDl) el.textContent = Math.max(0, Math.ceil((voteDl - Date.now()) / 1000)) + 's'; }, 250);
    picker = document.createElement('div'); picker.id = 'onuPick'; picker.className = 'hide'; document.body.appendChild(picker);
  }
  function viewer(st) {
    if (!mine.length) return -1;
    if (mine.length === 1) return mine[0];
    const a = O.actor(st); return mine.includes(a) && reveal === a ? a : -1;
  }
  function myTurnSeat(st) { const a = O.actor(st); return a >= 0 && mine.includes(a) && !ctx.busy ? a : -1; }
  function catcher(st) { if (ctx.busy || st.uncalled < 0 || st.phase === 'over') return -1; const m = mine.find(i => i !== st.uncalled && !st.pl[i].out); return m === undefined ? -1 : m; }
  function sorted(h) { const order = { r: 0, y: 1, g: 2, b: 3, k: 4 }, vo = v => /^\d$/.test(v) ? +v : { S: 10, R: 11, D: 12, W: 13, W4: 14 }[v]; return h.slice().sort((a, b) => order[CARD[a].c] - order[CARD[b].c] || vo(CARD[a].v) - vo(CARD[b].v) || a - b); }
  let voteKey = '', voteDl = 0;
  function renderVote(st) {
    const ap = st.appeal, box = ui.vote; if (!box) return;
    if (!ap || ctx.busy || st.phase === 'over') { box.classList.add('hide'); return; }
    const key = ap.n + ':' + ap.stage; if (key !== voteKey) { voteKey = key; voteDl = Date.now() + (ap.stage === 'defend' ? O.DEFEND_MS : O.VOTE_MS); }
    const esc = window.K.Adda.esc, who = esc(st.pl[ap.who].n), by = esc(st.pl[ap.by] ? st.pl[ap.by].n : 'Someone');
    const timer = '<span class="vt"></span>';
    let h = '';
    if (ap.stage === 'defend') {
      if (mine.includes(ap.who)) h = `<h3>${by} caught you!</h3><p>Did you say ONU on the mic?</p><div class="vb"><button data-v="defend" data-seat="${ap.who}">I said ONU!</button><button class="ghost" data-v="accept" data-seat="${ap.who}">I forgot, I'll draw 2</button></div>`;
      else h = `<h3>${by} caught ${who}</h3><p>Waiting for ${who} to answer\u2026</p>`;
    } else {
      const me = mine.find(i => ap.voters.includes(i) && ap.votes[i] === undefined), done = Object.keys(ap.votes).length;
      if (me !== undefined) h = `<h3>Did ${who} say ONU?</h3><p>${who} says they did. Did you hear it?</p><div class="vb"><button class="yes" data-v="yes" data-seat="${me}">Yes, they said it</button><button class="no" data-v="no" data-seat="${me}">No, they didn't</button></div>`;
      else h = `<h3>Vote: did ${who} say ONU?</h3><p>${done} of ${ap.voters.length} voted. If most say yes, the catch is cancelled.</p>`;
    }
    box.innerHTML = '<div class="vc">' + h + '<div class="vf">Time left ' + timer + '</div></div>';
    box.classList.remove('hide');
    const el = box.querySelector('.vt'); if (el) el.textContent = Math.max(0, Math.ceil((voteDl - Date.now()) / 1000)) + 's';
  }
  function renderHand() {
    const st = st0; if (!st || !ui.box) return;
    const over = st.phase === 'over', v = viewer(st), a = myTurnSeat(st);
    ui.box.classList.toggle('hide', !mine.length || over);
    // passing the phone around: cover the cards until the right person taps
    const needShow = mine.length > 1 && mine.includes(O.actor(st)) && reveal !== O.actor(st);
    ui.show.classList.toggle('hide', !needShow); if (needShow) ui.show.textContent = 'Show ' + st.pl[O.actor(st)].n + '\u2019s cards';
    const h = v >= 0 ? handOf(st, v) : null;
    if (!h) { ui.hand.innerHTML = ''; }
    else {
      const list = sorted(h), canPlay = id => a === v && O.playable(st, a, id);
      ui.hand.style.setProperty('--n', list.length);
      ui.hand.innerHTML = list.map(id => `<button class="oc${a === v ? (canPlay(id) ? ' ok' : ' no') : ''}${st.phase === 'drawn' && st.drawn === id && a === v ? ' new' : ''}" data-id="${id}" role="listitem" aria-label="${O.cardName(id)}${canPlay(id) ? ', can play' : ''}"><img src="${cardUrl(id)}" alt="" draggable="false"></button>`).join('');
    }
    renderVote(st);
    const c = catcher(st); ui.catch.classList.toggle('hide', c < 0);
    if (c >= 0) ui.catch.innerHTML = 'Catch ' + window.K.Adda.esc(st.pl[st.uncalled].n) + '!<small>if they didn\u2019t say ONU</small>';
  }
  function tryPlay(id) {
    const st = st0, a = myTurnSeat(st); if (a < 0 || !st) return;
    if (!O.playable(st, a, id)) { shake(id); return; }
    const c = CARD[id];
    const go = extra => { closePicker(); S.onPick && S.onPick(a, Object.assign({ t: 'play', id }, extra)); };
    if (c.c === 'k') return pickColour(col => go({ color: col }));
    if (st.set.seven0 && c.v === '7' && st.pl.filter((p, i) => i !== a && !p.out).length) return pickPlayer(st, a, to => go({ to }));
    go({});
  }
  S.playCard = tryPlay;
  function shake(id) { const el = ui.hand.querySelector('[data-id="' + id + '"]'); if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
  function pickColour(fn) {
    picker.innerHTML = '<div class="pk"><h3>Pick a colour</h3><div class="cols">' + O.COLS.map(c => `<button data-c="${c}" style="background:${HEX[c]}" aria-label="${O.CNAME[c]}">${O.CNAME[c]}</button>`).join('') + '</div><button class="ghost" data-x>Cancel</button></div>';
    picker.classList.remove('hide');
    picker.onclick = e => { const b = e.target.closest('[data-c]'); if (b) fn(b.dataset.c); else if (e.target.closest('[data-x]') || e.target === picker) closePicker(); };
  }
  function pickPlayer(st, a, fn) {
    picker.innerHTML = '<div class="pk"><h3>Swap hands with</h3><div class="who">' + st.pl.map((p, i) => i === a || p.out || p.done ? '' : `<button data-p="${i}">${window.K.Adda.esc(p.n)} <small>${count(st, i)} cards</small></button>`).join('') + '</div><button class="ghost" data-x>Cancel</button></div>';
    picker.classList.remove('hide');
    picker.onclick = e => { const b = e.target.closest('[data-p]'); if (b) fn(+b.dataset.p); else if (e.target.closest('[data-x]') || e.target === picker) closePicker(); };
  }
  function closePicker() { picker.classList.add('hide'); picker.innerHTML = ''; }

  // ---------- animations ----------
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function fromPos(st, i) {
    if (mine.includes(i) && (mine.length === 1 || viewer(st) === i)) return new THREE.Vector3(0, 1.2, RZ + 2.2);
    const sp = seatPos(st, i); return new THREE.Vector3(sp.x, -.3, sp.z);
  }
  async function fly(m, from, to, ms, flip, rotY, lift) {
    const r0 = m.rotation.z, r1 = flip ? r0 + Math.PI : r0, y0 = m.rotation.y;
    await stage.anim(ms, k => {
      const q = ease.inOut(k); m.position.lerpVectors(from, to, q); m.position.y += Math.sin(k * Math.PI) * (lift || 1.2);
      m.rotation.z = r0 + (r1 - r0) * q; m.rotation.y = y0 + ((rotY || 0) - y0) * q;
    });
  }

  let spotT = 0;
  function spotlight(st, e) {
    if (!ui.spot) return;
    const c = CARD[e.card], who = mine.includes(e.p) && mine.length === 1 ? 'You played' : window.K.Adda.esc(st.pl[e.p] ? st.pl[e.p].n : '') + ' played';
    const pick = c.c === 'k' ? '<span class="pc" style="background:' + HEX[e.color] + '">' + O.CNAME[e.color] + '</span>' : '';
    ui.spot.innerHTML = '<div class="sc"><img src="' + cardUrl(e.card) + '" alt=""><b>' + who + '</b><span>' + O.cardName(e.card) + '</span>' + pick + '</div>';
    ui.spot.classList.remove('on'); void ui.spot.offsetWidth; ui.spot.classList.add('on');
    clearTimeout(spotT); spotT = setTimeout(() => ui.spot.classList.remove('on'), 1300);
  }
  S.init = container => {
    stage = createStage(container, { size: 15.5, skyTop: '#3a2448', skyMid: '#160f22', rim: '#ffd27a', felt: '#0f5a55', lamp: 46, noMat: true, el: a => a < 0.8 ? 1.2 : 1.02 });
    build(); makeUi();
    // redraw the cards once the nice font has loaded
    if (document.fonts && document.fonts.load) document.fonts.load('800 100px "Baloo 2"').then(() => { Object.keys(faceCache).forEach(k => delete faceCache[k]); Object.keys(urlCache).forEach(k => delete urlCache[k]); Object.values(texCache).forEach(t => t.dispose()); texCache = {}; backCv = null; backTex = null; if (st0) { layout(st0); renderHand(); } }).catch(() => { });
  };
  S.reset = (st, c) => { st0 = st; mine = c.mine || []; reveal = -1; shown = -1; closePicker(); stage.resetZoom(); stage.view.az = 0; stage.placeCam(); layout(st); renderHand(); };
  S.resetView = () => stage.resetView(0);
  S.sync = st => { st0 = st; layout(st); renderHand(); };
  S.setFollow = v => stage.setFollow(v);
  S.follow = () => stage.follow;
  S.turn = p => { if (mine.length > 1 && reveal !== p) { reveal = -1; renderHand(); } };
  S.hud = (st, c) => { st0 = st; ctx = c; mine = c.mine || mine; if (!c.busy) renderHand(); else { ui.catch && ui.catch.classList.add('hide'); ui.vote && ui.vote.classList.add('hide'); } };
  S.fast = () => { };
  S.play = async (e, st, fx) => {
    const sd = fx.sound;
    if (e.k === 'deal') {
      // gather everything, then deal round the table
      pileMeshes.forEach(drop); pileMeshes = []; Object.values(fans).forEach(l => l.forEach(drop)); fans = {};
      const n = st.pl.length, flights = [];
      sd.shuffle && sd.shuffle(); await wait(650);
      for (let r = 0; r < Math.min(e.n, 5); r++) for (let i = 0; i < n; i++) {
        if (st.pl[i].out) continue;
        const m = makeCard(-1); m.rotation.z = Math.PI; m.position.copy(DECK).setY(-.2);
        flights.push(wait((r * n + i) * 45).then(() => { sd.deal && sd.deal(); return fly(m, DECK.clone().setY(-.2), fromPos(st, i), 300, false, 0, .6); }).then(() => drop(m)));
      }
      await Promise.all(flights);
      const t = makeCard(e.top); t.rotation.z = Math.PI; await fly(t, DECK.clone().setY(-.2), PILE.clone().setY(-.38), 420, true, spin(e.top + 3) * .6, .8); drop(t);
      layout(st); renderHand(); return;
    }
    if (e.k === 'play') {
      const id = e.card, from = fromPos(st, e.p);
      const fromMe = mine.includes(e.p) && (mine.length === 1 || viewer(st) === e.p);
      const m = makeCard(id); if (!fromMe) m.rotation.z = Math.PI;
      if (fromMe) { const el = ui.hand.querySelector('[data-id="' + id + '"]'); if (el) el.remove(); }
      else { const f = fans[e.p]; if (f && f.length) drop(f.pop()); }
      // the camera leans in on the pile while the card lands
      stage.focus(PILE.x, PILE.z, .55, .14);
      await fly(m, from, PILE.clone().setY(-.38 + .02 * Math.min(4, pileMeshes.length)), fromMe ? 360 : 460, !fromMe, spin(id + 3) * .6, fromMe ? .5 : 1.3);
      sd.snap && sd.snap();
      spotlight(st, e);
      stage.overviewSoon(1100);
      pileMeshes.push(m); if (pileMeshes.length > 5) drop(pileMeshes.shift());
      if (CARD[id].c === 'k') { ring.material.color.set(HEX[e.color]); ring.material.emissive.set(HEX[e.color]); glow.material.color.set(HEX[e.color]); fx.banner(O.CNAME[e.color].replace(/^./, x => x.toUpperCase()) + '!', 900); stage.sparkle(PILE.clone().setY(-.3), HEX[e.color]); await wait(350); }
      else { ring.material.color.set(HEX[CARD[id].c]); ring.material.emissive.set(HEX[CARD[id].c]); glow.material.color.set(HEX[CARD[id].c]); }
      stage.dirty();
      return;
    }
    if (e.k === 'draw') {
      const n = Math.min(e.n || 0, 8), toMe = mine.includes(e.p) && (mine.length === 1 || viewer(st) === e.p), ids = e.ids || [];
      if (e.why === 'plus' || e.why === 'stack') fx.banner('+' + e.n + ' for ' + st.pl[e.p].n, 1000);
      const flights = [];
      for (let k = 0; k < n; k++) {
        const id = toMe && ids[k] !== undefined ? ids[k] : -1;
        const m = makeCard(id); m.rotation.z = Math.PI;
        flights.push(wait(k * 110).then(() => { sd.deal && sd.deal(); return fly(m, DECK.clone().setY(-.2), fromPos(st, e.p), 380, toMe, 0, .9); }).then(() => drop(m)));
      }
      await Promise.all(flights);
      return;
    }
    if (e.k === 'skip') { fx.banner(st.pl[e.p] ? st.pl[e.p].n + ' is skipped!' : 'Skip!', 1000); await wait(400); return; }
    if (e.k === 'reverse') { ring.setDir(e.dir); fx.banner('Reverse!', 900); await wait(400); return; }
    if (e.k === 'stack') { fx.banner('+' + e.n + '!', 900); await wait(300); return; }
    if (e.k === 'onu') { sd.shout && sd.shout(); fx.banner(st.pl[e.p].n + ': ONU!', 1300); await wait(500); return; }
    if (e.k === 'catch') { sd.capture && sd.capture(); fx.banner('Caught! ' + st.pl[e.who].n + ' didn\u2019t say ONU', 1400); await wait(500); return; }
    if (e.k === 'appeal') { fx.banner(st.pl[e.p].n + ': I said ONU!', 1300); await wait(400); return; }
    if (e.k === 'appealok') { sd.home && sd.home(); fx.banner('Catch cancelled!', 1400); await wait(500); return; }
    if (e.k === 'caught') { sd.taunt && sd.taunt(); fx.banner('Caught! ' + st.pl[e.p].n + ' draws 2', 1600); await wait(500); return; }
    if (e.k === 'swap' || e.k === 'rotate') { fx.banner(e.k === 'swap' ? 'Hands swapped!' : 'Hands passed on!', 1200); layFans(st); renderHand(); await wait(600); return; }
    if (e.k === 'reshuffle') { fx.banner('New deck', 800); layDeck(st); return; }
    if (e.k === 'out') { stage.confetti(new THREE.Vector3(0, 0, 0), 1); fx.banner(e.place ? st.pl[e.p].n + ': ' + ['1st', '2nd', '3rd', '4th', '5th', '6th'][e.place - 1] + ' place!' : st.pl[e.p].n + ' is out of cards!', 1800); layFans(st); await wait(1400); return; }
    if (e.k === 'win') { stage.confetti(new THREE.Vector3(0, 0, 0), 1.6); return; }
    if (e.k === 'leave' || e.k === 'start') { layout(st); renderHand(); return; }
  };
  return S;
}
