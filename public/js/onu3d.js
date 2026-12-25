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

  // ---------- the table ----------
  function build() {
    // a darker inner circle of felt under the cards
    const inner = new THREE.Mesh(new THREE.CircleGeometry(4.2, 64), new THREE.MeshStandardMaterial({ color: '#0d3e3b', roughness: 1 }));
    inner.rotation.x = -Math.PI / 2; inner.position.y = -.42; inner.receiveShadow = true; stage.scene.add(inner);
    // a glowing ring that shows the colour to play and turns the way play goes
    const rg = new THREE.RingGeometry(3.3, 3.55, 96, 1);
    ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .85, toneMapped: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = -.4; stage.scene.add(ring);
    const arrows = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const a = new THREE.Mesh(new THREE.ConeGeometry(.2, .5, 3), ring.material); a.rotation.z = -Math.PI / 2;
      const holder = new THREE.Group(); holder.rotation.y = i * Math.PI / 3; a.position.set(3.42, 0, 0); a.rotation.set(Math.PI / 2, 0, 0); holder.add(a); arrows.add(holder);
    }
    arrows.position.y = -.39; stage.scene.add(arrows); ring.userData.arrows = arrows;
    glow = new THREE.Mesh(new THREE.CircleGeometry(1.9, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .35, depthWrite: false, toneMapped: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.set(PILE.x, -.405, PILE.z); stage.scene.add(glow);
    let dir = 1; ring.userData.setDir = d => { dir = d; };
    stage.addIdle(now => { arrows.rotation.y = -dir * now / 2400; arrows.children.forEach(h => { h.children[0].rotation.z = dir > 0 ? 0 : Math.PI; }); });
  }
  function paintRing(st) {
    const c = new THREE.Color(HEX[st.color] || '#ffffff');
    ring.material.color.copy(c); glow.material.color.copy(c);
    ring.userData.setDir(st.dir || 1); stage.dirty();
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
    box.innerHTML = '<div id="onuHand" role="list" aria-label="Your cards"></div><div id="onuBtns"><button id="onuSay" class="hide">ONU!</button><button id="onuCatch" class="hide"></button></div><button id="onuShow" class="hide"></button>';
    document.body.appendChild(box);
    ui.box = box; ui.hand = box.querySelector('#onuHand'); ui.say = box.querySelector('#onuSay'); ui.catch = box.querySelector('#onuCatch'); ui.show = box.querySelector('#onuShow');
    ui.say.onclick = () => { const st = st0; if (!st) return; const me = sayer(st); if (me >= 0) S.onAct && S.onAct(me, { t: 'onu' }); };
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
    picker = document.createElement('div'); picker.id = 'onuPick'; picker.className = 'hide'; document.body.appendChild(picker);
  }
  function viewer(st) {
    if (!mine.length) return -1;
    if (mine.length === 1) return mine[0];
    const a = O.actor(st); return mine.includes(a) && reveal === a ? a : -1;
  }
  function myTurnSeat(st) { const a = O.actor(st); return a >= 0 && mine.includes(a) && !ctx.busy ? a : -1; }
  function sayer(st) {
    if (ctx.busy) return -1;
    const u = mine.find(i => st.uncalled === i); if (u !== undefined) return u;
    const a = myTurnSeat(st); if (a < 0) return -1;
    const h = handOf(st, a); return h && h.length === 2 && !(st.called && st.called[a]) && h.some(id => O.playable(st, a, id)) ? a : -1;
  }
  function catcher(st) { if (ctx.busy || st.uncalled < 0 || st.phase === 'over') return -1; const m = mine.find(i => i !== st.uncalled && !st.pl[i].out); return m === undefined ? -1 : m; }
  function sorted(h) { const order = { r: 0, y: 1, g: 2, b: 3, k: 4 }, vo = v => /^\d$/.test(v) ? +v : { S: 10, R: 11, D: 12, W: 13, W4: 14 }[v]; return h.slice().sort((a, b) => order[CARD[a].c] - order[CARD[b].c] || vo(CARD[a].v) - vo(CARD[b].v) || a - b); }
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
    const s = sayer(st); ui.say.classList.toggle('hide', s < 0);
    const c = catcher(st); ui.catch.classList.toggle('hide', c < 0);
    if (c >= 0) ui.catch.textContent = 'Catch ' + st.pl[st.uncalled].n + '!';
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
    picker.innerHTML = '<div class="pk"><h3>Swap hands with</h3><div class="who">' + st.pl.map((p, i) => i === a || p.out ? '' : `<button data-p="${i}">${window.K.Adda.esc(p.n)} <small>${count(st, i)} cards</small></button>`).join('') + '</div><button class="ghost" data-x>Cancel</button></div>';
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
    stage = createStage(container, { size: 15, skyTop: '#204a5e', skyMid: '#102536', rim: '#ffd27a', felt: '#0f5a55', lamp: 40, el: a => a < 0.8 ? 1.2 : 1.02 });
    build(); makeUi();
    // redraw the cards once the nice font has loaded
    if (document.fonts && document.fonts.load) document.fonts.load('800 100px "Baloo 2"').then(() => { Object.keys(faceCache).forEach(k => delete faceCache[k]); Object.keys(urlCache).forEach(k => delete urlCache[k]); Object.values(texCache).forEach(t => t.dispose()); texCache = {}; backCv = null; backTex = null; if (st0) { layout(st0); renderHand(); } }).catch(() => { });
  };
  S.reset = (st, c) => { st0 = st; mine = c.mine || []; reveal = -1; shown = -1; closePicker(); stage.resetZoom(); stage.view.az = 0; stage.placeCam(); layout(st); renderHand(); };
  S.resetView = () => { stage.overview(); stage.setView({ az: 0 }); stage.resetZoom(); };
  S.sync = st => { st0 = st; layout(st); renderHand(); };
  S.setFollow = v => stage.setFollow(v);
  S.follow = () => stage.follow;
  S.turn = p => { if (mine.length > 1 && reveal !== p) { reveal = -1; renderHand(); } };
  S.hud = (st, c) => { st0 = st; ctx = c; mine = c.mine || mine; if (!c.busy) renderHand(); else { ui.say && ui.say.classList.add('hide'); ui.catch && ui.catch.classList.add('hide'); } };
  S.fast = () => { };
  S.play = async (e, st, fx) => {
    const sd = fx.sound;
    if (e.k === 'deal') {
      // gather everything, then deal round the table
      pileMeshes.forEach(drop); pileMeshes = []; Object.values(fans).forEach(l => l.forEach(drop)); fans = {};
      const n = st.pl.length, flights = [];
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
      if (CARD[id].c === 'k') { ring.material.color.set(HEX[e.color]); glow.material.color.set(HEX[e.color]); fx.banner(O.CNAME[e.color].replace(/^./, x => x.toUpperCase()) + '!', 900); stage.sparkle(PILE.clone().setY(-.3), HEX[e.color]); await wait(350); }
      else { ring.material.color.set(HEX[CARD[id].c]); glow.material.color.set(HEX[CARD[id].c]); }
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
    if (e.k === 'reverse') { ring.userData.setDir(e.dir); fx.banner('Reverse!', 900); await wait(400); return; }
    if (e.k === 'stack') { fx.banner('+' + e.n + '!', 900); await wait(300); return; }
    if (e.k === 'onu') { sd.shout && sd.shout(); fx.banner(st.pl[e.p].n + ': ONU!', 1300); await wait(500); return; }
    if (e.k === 'catch') { sd.capture && sd.capture(); fx.banner('Caught! ' + st.pl[e.who].n + ' draws 2', 1300); await wait(500); return; }
    if (e.k === 'swap' || e.k === 'rotate') { fx.banner(e.k === 'swap' ? 'Hands swapped!' : 'Hands passed on!', 1200); layFans(st); renderHand(); await wait(600); return; }
    if (e.k === 'reshuffle') { fx.banner('New deck', 800); layDeck(st); return; }
    if (e.k === 'out') { stage.confetti(new THREE.Vector3(0, 0, 0), 1); fx.banner(st.pl[e.p].n + ' is out of cards!', 1800); await wait(1400); return; }
    if (e.k === 'win') { stage.confetti(new THREE.Vector3(0, 0, 0), 1.6); return; }
    if (e.k === 'leave' || e.k === 'start') { layout(st); renderHand(); return; }
  };
  return S;
}
