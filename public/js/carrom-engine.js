/* Desi Adda — Carrom rules and physics. Runs the same in the browser and on the server.
   Board units are centimetres: the playing surface is 74 x 74 with the centre at 0,0.
   The shot simulation uses only + - * / and Math.sqrt, so every browser replays a shot exactly as the server played it. */
(function () {
  var K = window.K = window.K || {};
  var H = 37, RC = 1.59, RS = 2.06, MC = 5.5, MS = 15, PK = 34.8, PR = 2.3, BL = 27.2, BX = 22, VMAX = 420;
  var DEC_C = 95, DEC_S = 85, E_DISC = 0.9, E_WALL = 0.72, DT = 1 / 60, MAXT = 14;
  var POCKETS = [[-PK, -PK], [PK, -PK], [PK, PK], [-PK, PK]];
  // the four sides: forward direction f, sideways r (both whole numbers, so no rounding differences)
  var SIDES = [{ f: [0, 1], r: [1, 0], c: [0, -BL] }, { f: [-1, 0], r: [0, 1], c: [BL, 0] }, { f: [0, -1], r: [-1, 0], c: [0, BL] }, { f: [1, 0], r: [0, -1], c: [-BL, 0] }];
  var VAL = { w: 20, b: 10, q: 50 };

  var DEFAULTS = { mode: 'classic', target: 0, queenFirst: true, teams: true, guide: 'long', timer: 0 };
  function settings(s) {
    s = s || {}; var o = {};
    o.mode = s.mode === 'free' ? 'free' : 'classic';
    o.target = [0, 15, 25].indexOf(+s.target) >= 0 ? +s.target : 0;
    o.queenFirst = s.queenFirst === undefined ? true : !!s.queenFirst;
    o.teams = s.teams === undefined ? true : !!s.teams;
    o.guide = ['long', 'short', 'none'].indexOf(s.guide) >= 0 ? s.guide : 'long';
    o.timer = [0, 20, 30, 45].indexOf(+s.timer) >= 0 ? +s.timer : 0;
    return o;
  }
  function rnd(st) { var x = st.rs >>> 0 || 2463534242; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; st.rs = x; return x / 4294967296; }
  function ev(st, e) { e.id = ++st.eid; st.ev.push(e); if (st.ev.length > 40) st.ev.shift(); return e; }
  function r3(v) { return Math.round(v * 1000) / 1000; }

  // ---------- physics ----------
  // bodies: [{id, x, y, vx, vy, r, m}] (changed in place). Returns what happened, and frames when asked.
  function simulate(bodies, record) {
    var n = bodies.length, frames = [], hits = [], pots = [], t = 0, i, j, b, c;
    for (i = 0; i < n; i++) { b = bodies[i]; b.on = true; b.dec = b.r > 1.8 ? DEC_S : DEC_C; }
    if (record) frames.push(snap(bodies));
    for (var f = 0; f < MAXT * 60; f++) {
      var vmax = 0, moving = false;
      for (i = 0; i < n; i++) { b = bodies[i]; if (!b.on) continue; var s2 = b.vx * b.vx + b.vy * b.vy; if (s2 > vmax) vmax = s2; if (s2 > 0) moving = true; }
      if (!moving) break;
      vmax = Math.sqrt(vmax);
      var sub = Math.ceil(vmax * DT / 0.8); if (sub < 1) sub = 1; if (sub > 24) sub = 24;
      var h = DT / sub;
      for (var k = 0; k < sub; k++) {
        t += h;
        for (i = 0; i < n; i++) {
          b = bodies[i]; if (!b.on) continue;
          var sp2 = b.vx * b.vx + b.vy * b.vy; if (sp2 === 0) continue;
          var sp = Math.sqrt(sp2), ns = sp - b.dec * h;
          if (ns <= 0.4) { b.vx = 0; b.vy = 0; continue; }
          b.vx = b.vx * ns / sp; b.vy = b.vy * ns / sp;
          b.x += b.vx * h; b.y += b.vy * h;
          // walls
          var lim = H - b.r;
          if (b.x > lim) { b.x = lim - (b.x - lim) * E_WALL; if (b.vx > 0) { hits.push([r3(t), 1, r3(b.vx)]); b.vx = -b.vx * E_WALL; } }
          if (b.x < -lim) { b.x = -lim + (-lim - b.x) * E_WALL; if (b.vx < 0) { hits.push([r3(t), 1, r3(-b.vx)]); b.vx = -b.vx * E_WALL; } }
          if (b.y > lim) { b.y = lim - (b.y - lim) * E_WALL; if (b.vy > 0) { hits.push([r3(t), 1, r3(b.vy)]); b.vy = -b.vy * E_WALL; } }
          if (b.y < -lim) { b.y = -lim + (-lim - b.y) * E_WALL; if (b.vy < 0) { hits.push([r3(t), 1, r3(-b.vy)]); b.vy = -b.vy * E_WALL; } }
          // pockets
          for (var p = 0; p < 4; p++) {
            var dx = b.x - POCKETS[p][0], dy = b.y - POCKETS[p][1];
            if (dx * dx + dy * dy < PR * PR) { b.on = false; b.vx = b.vy = 0; b.pk = p; pots.push({ id: b.id, t: r3(t), pk: p }); break; }
          }
        }
        // discs against discs
        for (i = 0; i < n; i++) {
          b = bodies[i]; if (!b.on) continue;
          for (j = i + 1; j < n; j++) {
            c = bodies[j]; if (!c.on) continue;
            if (b.vx === 0 && b.vy === 0 && c.vx === 0 && c.vy === 0) continue;
            var ex = c.x - b.x, ey = c.y - b.y, rr = b.r + c.r, d2 = ex * ex + ey * ey;
            if (d2 >= rr * rr || d2 === 0) continue;
            var d = Math.sqrt(d2), nx = ex / d, ny = ey / d;
            var rel = (b.vx - c.vx) * nx + (b.vy - c.vy) * ny;
            var tm = b.m + c.m, over = rr - d;
            b.x -= nx * over * c.m / tm; b.y -= ny * over * c.m / tm; c.x += nx * over * b.m / tm; c.y += ny * over * b.m / tm;
            if (rel > 0) {
              var jj = (1 + E_DISC) * rel / tm;
              b.vx -= jj * c.m * nx; b.vy -= jj * c.m * ny; c.vx += jj * b.m * nx; c.vy += jj * b.m * ny;
              hits.push([r3(t), 0, r3(rel)]);
            }
          }
        }
      }
      if (record) frames.push(snap(bodies));
    }
    for (i = 0; i < n; i++) { b = bodies[i]; b.vx = b.vy = 0; }
    return { frames: frames, hits: hits, pots: pots, t: t };
  }
  function snap(bodies) { var a = []; for (var i = 0; i < bodies.length; i++) { var b = bodies[i]; a.push(b.on ? b.x : NaN, b.y); } return a; }

  // striker position and starting velocity for a shot; a = angle from straight ahead (radians), p = power 0..1
  function shotStart(side, x, a, p) {
    var S = SIDES[side], ca = Math.cos(a), sa = Math.sin(a), sp = VMAX * Math.pow(p, 1.25);
    return { x: S.c[0] + S.r[0] * x, y: S.c[1] + S.r[1] * x, vx: r3((S.f[0] * ca + S.r[0] * sa) * sp), vy: r3((S.f[1] * ca + S.r[1] * sa) * sp) };
  }
  function bodiesFor(coins, s) {
    var list = [];
    coins.forEach(function (c) { if (c.on) list.push({ id: c.id, x: c.x, y: c.y, vx: 0, vy: 0, r: RC, m: MC }); });
    list.push({ id: -1, x: s.x, y: s.y, vx: s.vx, vy: s.vy, r: RS, m: MS });
    return list;
  }
  // replay a shot event (the browser uses this to animate)
  function replay(e, record) {
    var list = e.pre.map(function (c) { return { id: c[0], x: c[1], y: c[2], vx: 0, vy: 0, r: RC, m: MC }; });
    list.push({ id: -1, x: e.s[0], y: e.s[1], vx: e.v[0], vy: e.v[1], r: RS, m: MS });
    var res = simulate(list, record); res.bodies = list; return res;
  }

  // ---------- the rack ----------
  function rack(st) {
    var coins = [], id = 0, d = 2 * RC + 0.04, k, a;
    coins.push({ id: id++, c: 'q', x: 0, y: 0, on: true });
    for (k = 0; k < 6; k++) { a = k * Math.PI / 3; coins.push({ id: id++, c: k % 2 ? 'b' : 'w', x: r3(Math.cos(a) * d), y: r3(Math.sin(a) * d), on: true }); }
    for (k = 0; k < 6; k++) { a = k * Math.PI / 3; coins.push({ id: id++, c: k % 2 ? 'b' : 'w', x: r3(Math.cos(a) * d * 2), y: r3(Math.sin(a) * d * 2), on: true }); }
    for (k = 0; k < 6; k++) { a = Math.PI / 6 + k * Math.PI / 3; coins.push({ id: id++, c: k % 2 ? 'w' : 'b', x: r3(Math.cos(a) * d * 1.7320508), y: r3(Math.sin(a) * d * 1.7320508), on: true }); }
    // turn the rack a little at random so no two boards break the same way
    var turn = (rnd(st) - 0.5) * 0.5, ct = Math.cos(turn), stn = Math.sin(turn);
    coins.forEach(function (c) { var x = c.x, y = c.y; c.x = r3(x * ct - y * stn); c.y = r3(x * stn + y * ct); });
    st.coins = coins;
    st.queen = { state: 'board', team: -1 };
    st.due = st.teams.map(function () { return 0; });
  }
  // a free spot for a coin coming back to the centre
  function freeSpot(st) {
    var tries = [[0, 0]];
    for (var ring = 1; ring < 6; ring++) for (var k = 0; k < 6 * ring; k++) { var a = k / (6 * ring) * Math.PI * 2; tries.push([Math.cos(a) * ring * 3.3, Math.sin(a) * ring * 3.3]); }
    for (var i = 0; i < tries.length; i++) {
      var x = tries[i][0], y = tries[i][1], ok = true;
      for (var j = 0; j < st.coins.length && ok; j++) { var c = st.coins[j]; if (c.on && (c.x - x) * (c.x - x) + (c.y - y) * (c.y - y) < (2 * RC + 0.1) * (2 * RC + 0.1)) ok = false; }
      if (ok) return [r3(x), r3(y)];
    }
    return [0, 0];
  }

  // ---------- a new game ----------
  function sidesFor(n) { return n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3]; }
  function newGame(set, players, seed) {
    set = settings(set);
    var n = players.length, st = { game: 'carrom', set: set, rs: (seed >>> 0) || 7654321, eid: 0, ev: [], phase: 'aim', turn: 0, winner: -1, winners: [], round: 1, board: 1, shots: 0 };
    // Classic needs 2 players, or 4 in two teams
    st.mode = set.mode === 'classic' && (n === 2 || n === 4) ? 'classic' : 'free';
    var teamsOn = st.mode === 'classic' ? n === 4 : (n === 4 && set.teams);
    var used = {}, cols = players.map(function (p) { var c = +p.token; if (c >= 0 && c < 4 && !used[c]) { used[c] = 1; return c; } return -1; });
    cols = cols.map(function (c) { if (c >= 0) return c; for (var x = 0; x < 4; x++) if (!used[x]) { used[x] = 1; return x; } return 0; });
    var sides = sidesFor(n);
    st.pl = players.map(function (p, i) { return { n: p.name, cid: p.cid, bot: !!p.bot, color: cols[i], side: sides[i], team: teamsOn ? i % 2 : i, out: false, pots: 0 }; });
    var nt = teamsOn ? 2 : n;
    st.teams = []; for (var t = 0; t < nt; t++) st.teams.push({ pts: 0, c: null, got: 0 });
    st.turn = Math.floor(rnd(st) * n);
    st.starter = st.turn;
    rack(st);
    colours(st);
    st.striker = 0;
    var msg = st.pl[st.turn].n + ' breaks.';
    if (set.mode === 'classic' && st.mode === 'free') msg = 'Classic needs 2 or 4 players, so this game uses Free Style. ' + msg;
    ev(st, { k: 'start', p: st.turn, text: msg });
    if (st.mode === 'classic') ev(st, { k: 'msg', text: teamName(st, st.pl[st.turn].team) + (teamsOn ? ' play' : ' plays') + ' white.' });
    return st;
  }
  function colours(st) {
    if (st.mode !== 'classic') return;
    var t = st.pl[st.turn].team; st.teams.forEach(function (x, i) { x.c = i === t ? 'w' : 'b'; x.got = 0; });
  }
  function teamName(st, t) {
    var names = st.pl.filter(function (p) { return p.team === t; }).map(function (p) { return p.n; });
    return names.join(' & ');
  }
  function actor(st) { return st.phase === 'aim' ? st.turn : -1; }
  function live(st, i) { return !st.pl[i].out; }
  function nextTurn(st, again) {
    if (!again) {
      var n = st.pl.length, i = st.turn;
      for (var k = 0; k < n; k++) { i = (i + 1) % n; if (live(st, i)) break; }
      if (i <= st.turn) st.round++;
      st.turn = i;
    }
    st.phase = 'aim';
    ev(st, { k: 'turn', p: st.turn, again: !!again });
  }
  function onBoard(st, c) { return st.coins.filter(function (x) { return x.on && (!c || x.c === c); }).length; }
  function returnCoin(st, coin, list) { var s = freeSpot(st); coin.on = true; coin.x = s[0]; coin.y = s[1]; coin.by = undefined; list.push([coin.id, s[0], s[1]]); }
  // can this player's striker sit there?
  function placeOk(st, side, x) {
    if (x < -BX || x > BX) return false;
    var S = SIDES[side], sx = S.c[0] + S.r[0] * x, sy = S.c[1] + S.r[1] * x;
    for (var i = 0; i < st.coins.length; i++) { var c = st.coins[i]; if (c.on && (c.x - sx) * (c.x - sx) + (c.y - sy) * (c.y - sy) < (RC + RS) * (RC + RS)) return false; }
    return true;
  }

  function apply(st, p, a) {
    if (!a || p !== actor(st)) return { ok: false, err: 'It is not your turn.' };
    if (a.t !== 'shot') return { ok: false, err: 'Unknown move.' };
    var pl = st.pl[p], x = +a.x, ang = +a.a, pow = +a.p;
    if (!(x >= -BX && x <= BX)) return { ok: false, err: 'Put the striker on your line.' };
    if (!(ang >= -1.45 && ang <= 1.45)) return { ok: false, err: 'Aim forward, away from your line.' };
    if (!(pow > 0.01 && pow <= 1)) return { ok: false, err: 'Pull back to set the power.' };
    if (!placeOk(st, pl.side, x)) return { ok: false, err: 'The striker is touching a coin. Move it a little.' };
    x = r3(x); st.striker = x;
    var s = shotStart(pl.side, x, ang, pow);
    var pre = st.coins.filter(function (c) { return c.on; }).map(function (c) { return [c.id, c.x, c.y]; });
    var bodies = bodiesFor(st.coins, s);
    var res = simulate(bodies, false);
    st.shots++;
    ev(st, { k: 'shot', p: p, s: [s.x, s.y], v: [s.vx, s.vy], pre: pre });
    // move the coins to where they stopped
    var byId = {}; st.coins.forEach(function (c) { byId[c.id] = c; });
    var potted = [], strikerIn = false;
    bodies.forEach(function (b) {
      if (b.id < 0) { if (!b.on) strikerIn = true; return; }
      var c = byId[b.id]; c.x = r3(b.x); c.y = r3(b.y);
      if (!b.on) { c.on = false; potted.push(c); }
    });
    // keep coins a hair apart after rounding
    resolve(st, p, potted, strikerIn);
    return { ok: true };
  }

  function resolve(st, p, potted, foul) {
    var pl = st.pl[p], t = pl.team, T = st.teams[t], ret = [], again = false, texts = [];
    var q = potted.filter(function (c) { return c.c === 'q'; })[0];
    if (st.mode === 'free') {
      var gain = 0, coins = potted.filter(function (c) { return c.c !== 'q'; });
      if (foul) {
        potted.forEach(function (c) { returnCoin(st, c, ret); });
        if (st.queen.state === 'pending' && st.queen.team === t) { var qq = coinOf(st, 'q'); if (!qq.on) returnCoin(st, qq, ret); st.queen = { state: 'board', team: -1 }; }
        T.pts = Math.max(0, T.pts - 10);
        texts.push('Foul! The striker went in. ' + pl.n + ' loses 10 points' + (ret.length ? ' and the coins come back' : '') + '.');
      } else {
        if (st.queen.state === 'pending' && st.queen.team === t) {
          if (coins.length) { T.pts += VAL.q; st.queen = { state: 'covered', team: t }; texts.push('Queen covered! +' + VAL.q + ' for ' + pl.n + '.'); }
          else { var qc = coinOf(st, 'q'); if (!qc.on && !q) returnCoin(st, qc, ret); st.queen = { state: 'board', team: -1 }; texts.push('The queen was not covered. Back to the centre.'); }
        }
        coins.forEach(function (c) { c.by = t; gain += VAL[c.c]; });
        if (q) {
          if (coins.length || !onBoard(st)) { T.pts += VAL.q; q.by = t; st.queen = { state: 'covered', team: t }; texts.push(pl.n + ' pocketed and covered the queen! +' + VAL.q + '.'); }
          else { q.by = t; st.queen = { state: 'pending', team: t }; texts.push(pl.n + ' pocketed the queen! Pocket one more coin to cover it.'); }
        }
        T.pts += gain;
        if (gain) texts.unshift(pl.n + ' scores ' + gain + '!');
        again = potted.length > 0;
      }
      pl.pots += foul ? 0 : potted.length;
      finishShot(st, p, ret, texts, again, foul);
      return;
    }
    // ---------- Classic ----------
    var mine = T.c, opp = mine === 'w' ? 'b' : 'w', ot = st.teams.findIndex(function (x) { return x.c === opp; });
    var own = potted.filter(function (c) { return c.c === mine; }), theirs = potted.filter(function (c) { return c.c === opp; });
    theirs.forEach(function (c) { c.by = ot; });
    if (foul) {
      own.forEach(function (c) { returnCoin(st, c, ret); });
      if (q) returnCoin(st, q, ret);
      if (st.queen.state === 'pending' && st.queen.team === t) { var qp = coinOf(st, 'q'); if (!qp.on) returnCoin(st, qp, ret); }
      if (st.queen.state !== 'covered') st.queen = { state: 'board', team: -1 };
      // penalty: one of your pocketed coins comes back (or you owe one)
      var mineIn = st.coins.filter(function (c) { return !c.on && c.c === mine; });
      if (mineIn.length) returnCoin(st, mineIn[0], ret); else st.due[t]++;
      texts.push('Foul! The striker went in. A ' + (mine === 'w' ? 'white' : 'black') + ' coin goes back to the centre.');
      if (theirs.length) texts.push(theirs.length + ' ' + (opp === 'w' ? 'white' : 'black') + (theirs.length > 1 ? ' coins' : ' coin') + ' for ' + teamName(st, ot) + '.');
    } else {
      own.forEach(function (c) { c.by = t; });
      // pay coins owed from an earlier foul
      while (st.due[t] > 0 && own.length) { var pay = own.pop(); returnCoin(st, pay, ret); st.due[t]--; texts.push('A coin goes back to pay for the earlier foul.'); }
      var before = st.coins.filter(function (c) { return !c.on && c.c === mine; }).length - own.length;
      if (st.queen.state === 'pending' && st.queen.team === t) {
        if (own.length) { st.queen = { state: 'covered', team: t }; texts.push('Queen covered by ' + pl.n + '!'); }
        else { var qb = coinOf(st, 'q'); if (!qb.on && !q) returnCoin(st, qb, ret); st.queen = { state: 'board', team: -1 }; texts.push('The queen was not covered. She goes back to the centre.'); }
      }
      if (q) {
        if (st.set.queenFirst && before + own.length === 0) { returnCoin(st, q, ret); texts.push('You need one of your own coins in first. The queen goes back.'); }
        else if (own.length) { q.by = t; st.queen = { state: 'covered', team: t }; texts.push(pl.n + ' pocketed and covered the queen!'); }
        else { q.by = t; st.queen = { state: 'pending', team: t }; texts.push(pl.n + ' pocketed the queen! Pocket one of your coins next to cover it.'); }
      }
      if (own.length) texts.unshift(pl.n + ' pocketed ' + own.length + (own.length > 1 ? ' coins!' : ' coin!'));
      if (theirs.length) texts.push(theirs.length + ' ' + (opp === 'w' ? 'white' : 'black') + (theirs.length > 1 ? ' coins' : ' coin') + ' for ' + teamName(st, ot) + '.');
      again = own.length > 0 || (st.queen.state === 'pending' && st.queen.team === t);
      // your last coin can't go in while the queen is still out there
      var leftMine = onBoard(st, mine), leftOpp = onBoard(st, opp);
      if (leftMine === 0 && st.queen.state !== 'covered') {
        var last = own.length ? own[own.length - 1] : st.coins.filter(function (c) { return !c.on && c.c === mine; })[0];
        if (last) returnCoin(st, last, ret);
        if (st.queen.state === 'pending') { var qx = coinOf(st, 'q'); if (!qx.on) returnCoin(st, qx, ret); st.queen = { state: 'board', team: -1 }; }
        texts.push('Your last coin can\u2019t go in before the queen is covered. It comes back.'); again = false;
      } else if (leftOpp === 0 && st.queen.state !== 'covered') {
        texts.forEach(function (x) { ev(st, { k: 'msg', text: x }); });
        if (ret.length) ev(st, { k: 'ret', ids: ret });
        ev(st, { k: 'msg', text: 'Pocketing the other side\u2019s last coin loses the board!' });
        return boardOver(st, ot);
      }
    }
    pl.pots += foul ? 0 : own.length;
    finishShot(st, p, ret, texts, again, foul);
  }
  function coinOf(st, c) { return st.coins.filter(function (x) { return x.c === c; })[0]; }
  function finishShot(st, p, ret, texts, again, foul) {
    texts.forEach(function (x) { ev(st, { k: foul ? 'foul' : 'msg', p: p, text: x }); });
    if (ret.length) ev(st, { k: 'ret', ids: ret });
    var pl = st.pl[p], t = pl.team;
    if (st.mode === 'free') {
      if (!onBoard(st)) return freeOver(st);
    } else {
      var mine = st.teams[t].c;
      st.teams.forEach(function (T, i) { T.got = st.coins.filter(function (c) { return !c.on && c.c === T.c; }).length; });
      if (st.queen.state === 'covered') {
        // a side with every coin in wins the board
        for (var i = 0; i < st.teams.length; i++) if (onBoard(st, st.teams[i].c) === 0) return boardOver(st, i);
      }
      void mine;
    }
    if (!foul && again) ev(st, { k: 'again', p: p, text: pl.n + ' plays again.' });
    nextTurn(st, again && !foul);
  }
  function boardOver(st, w) {
    var lose = w === 0 ? 1 : 0, wc = st.teams[w].c, lc = st.teams[lose].c;
    var pts = onBoard(st, lc) + (st.queen.state === 'covered' && st.queen.team === w && st.teams[w].pts < 22 ? 3 : 0);
    st.teams[w].pts += pts;
    ev(st, { k: 'board', w: w, pts: pts, text: teamName(st, w) + ' win board ' + st.board + ' and score ' + pts + (pts === 1 ? ' point.' : ' points.') });
    void wc;
    if (!st.set.target || st.teams[w].pts >= st.set.target) return over(st, w);
    // next board: the next player breaks, their side plays white
    st.board++;
    var n = st.pl.length, i = st.starter;
    for (var k = 0; k < n; k++) { i = (i + 1) % n; if (live(st, i)) break; }
    st.starter = st.turn = i;
    rack(st); colours(st);
    ev(st, { k: 'rack', p: i, text: 'Board ' + st.board + '. ' + st.pl[i].n + ' breaks with white.' });
    st.phase = 'aim';
    ev(st, { k: 'turn', p: st.turn, again: false });
  }
  function freeOver(st) {
    var best = -1, bi = -1, tie = false;
    st.teams.forEach(function (T, i) { if (st.pl.every(function (p) { return p.team !== i || p.out; })) return; if (T.pts > best) { best = T.pts; bi = i; tie = false; } else if (T.pts === best) tie = true; });
    if (tie) { var ws = st.teams.map(function (T, i) { return i; }).filter(function (i) { return st.teams[i].pts === best; }); return over(st, ws); }
    return over(st, bi);
  }
  function over(st, wTeam) {
    st.phase = 'over';
    var teams = Array.isArray(wTeam) ? wTeam : wTeam >= 0 ? [wTeam] : [];
    st.winners = st.pl.map(function (p, i) { return i; }).filter(function (i) { return teams.indexOf(st.pl[i].team) >= 0 && !st.pl[i].out; });
    if (!st.winners.length) st.winners = st.pl.map(function (p, i) { return i; }).filter(function (i) { return teams.indexOf(st.pl[i].team) >= 0; });
    st.winner = st.winners.length ? st.winners[0] : -1;
    var names = st.winners.map(function (i) { return st.pl[i].n; }).join(' & ');
    ev(st, { k: 'win', p: st.winner, ps: st.winners, text: st.winners.length ? names + (st.winners.length > 1 ? ' win!' : ' wins!') : 'Game over.' });
    return true;
  }

  // ---------- computer player ----------
  function bot(st) {
    var p = actor(st); if (p < 0) return null;
    var pl = st.pl[p], S = SIDES[pl.side], T = st.teams[pl.team];
    var targets = st.coins.filter(function (c) {
      if (!c.on) return false;
      if (st.mode === 'free') return true;
      if (c.c === 'q') return !st.set.queenFirst || T.got > 0 || st.coins.some(function (x) { return !x.on && x.c === T.c; });
      return c.c === T.c;
    });
    var cands = [];
    targets.forEach(function (c) {
      POCKETS.forEach(function (pk) {
        var ux = pk[0] - c.x, uy = pk[1] - c.y, ul = Math.sqrt(ux * ux + uy * uy); ux /= ul; uy /= ul;
        var gx = c.x - ux * (RC + RS), gy = c.y - uy * (RC + RS);
        if (!clear(st, c.x, c.y, pk[0], pk[1], c.id, RC * 2)) return;
        for (var xi = -BX; xi <= BX; xi += 2.75) {
          if (!placeOk(st, pl.side, xi)) continue;
          var sx = S.c[0] + S.r[0] * xi, sy = S.c[1] + S.r[1] * xi;
          var dx = gx - sx, dy = gy - sy, dl = Math.sqrt(dx * dx + dy * dy); if (dl < 3) continue;
          dx /= dl; dy /= dl;
          var fwd = dx * S.f[0] + dy * S.f[1], side = dx * S.r[0] + dy * S.r[1];
          if (fwd < 0.15) continue;
          var cut = dx * ux + dy * uy; if (cut < 0.35) continue;
          if (!clear(st, sx, sy, gx, gy, c.id, RC + RS)) continue;
          var need = (ul * 1.15 + 6) / Math.max(0.35, cut) + dl * 0.5;
          var score = cut * 2 - (dl + ul) / 120 + (c.c === 'q' ? 0.5 : 0) + (st.mode === 'free' ? VAL[c.c] / 100 : 0);
          cands.push({ x: xi, a: Math.atan2(side, fwd), p: Math.min(1, Math.pow(Math.sqrt(2 * DEC_C * need) / VMAX * 1.25, 0.8)), score: score });
        }
      });
    });
    cands.sort(function (a, b) { return b.score - a.score; });
    // try the best few on the real physics and keep the best outcome
    var best = null, bestVal = -1e9;
    cands.slice(0, 7).forEach(function (cd) {
      [1, 1.2].forEach(function (mul) {
        var a = cd.a + (rnd(st) - 0.5) * 0.012, pw = Math.min(1, cd.p * mul);
        var val = tryShot(st, p, cd.x, a, pw) + cd.score * 0.3;
        if (val > bestVal) { bestVal = val; best = { t: 'shot', x: r3(cd.x), a: r3(a), p: r3(pw) }; }
      });
    });
    // the computer is good, not perfect: a small wobble on every shot
    if (best) { best.a = r3(Math.max(-1.45, Math.min(1.45, best.a + (rnd(st) - 0.5) * 0.05))); best.p = r3(Math.max(0.05, Math.min(1, best.p * (0.88 + rnd(st) * 0.24)))); return best; }
    // nothing lined up: a firm shot at the middle from a free spot
    for (var xx = 0; xx <= BX; xx += 2) {
      [xx, -xx].forEach(function (x2) { if (!best && placeOk(st, pl.side, x2)) best = { t: 'shot', x: x2, a: r3((rnd(st) - 0.5) * 0.4), p: 0.7 }; });
      if (best) break;
    }
    return best || { t: 'shot', x: 0, a: 0, p: 0.6 };
  }
  function clear(st, x0, y0, x1, y1, skip, rad) {
    var vx = x1 - x0, vy = y1 - y0, L = vx * vx + vy * vy;
    for (var i = 0; i < st.coins.length; i++) {
      var c = st.coins[i]; if (!c.on || c.id === skip) continue;
      var t = L ? ((c.x - x0) * vx + (c.y - y0) * vy) / L : 0; if (t < 0 || t > 1) continue;
      var px = x0 + vx * t - c.x, py = y0 + vy * t - c.y;
      if (px * px + py * py < rad * rad) return false;
    }
    return true;
  }
  function tryShot(st, p, x, a, pw) {
    var pl = st.pl[p], T = st.teams[pl.team];
    var s = shotStart(pl.side, x, a, pw), bodies = bodiesFor(st.coins, s), res = simulate(bodies, false);
    var val = 0, byId = {}; st.coins.forEach(function (c) { byId[c.id] = c; });
    res.pots.forEach(function (pt) {
      if (pt.id < 0) { val -= 6; return; }
      var c = byId[pt.id];
      if (st.mode === 'free') val += VAL[c.c] / 10;
      else if (c.c === T.c) val += 3; else if (c.c === 'q') val += 2.5; else val -= 2;
    });
    return val;
  }

  // ---------- leaving, admin ----------
  function forfeit(st, p, why) {
    var pl = st.pl[p]; if (!pl || pl.out || st.phase === 'over') return false;
    pl.out = true; ev(st, { k: 'leave', p: p, text: why || (pl.n + ' left the game.') });
    var teamsLeft = [];
    st.pl.forEach(function (x) { if (!x.out && teamsLeft.indexOf(x.team) < 0) teamsLeft.push(x.team); });
    if (teamsLeft.length <= 1) return over(st, teamsLeft.length ? teamsLeft[0] : -1);
    if (st.turn === p) nextTurn(st, false);
    return true;
  }
  function skip(st) { if (st.phase === 'over') return false; ev(st, { k: 'msg', text: st.pl[st.turn].n + '\u2019s turn was skipped.' }); nextTurn(st, false); return true; }
  // admin: k = 0 pocket a coin of colour `to` for this player's side, 1 = put one back on the board
  function adminMove(st, p, k, to) {
    var pl = st.pl[p]; if (!pl || st.phase === 'over') return false;
    var c = ['w', 'b', 'q'].indexOf(to) >= 0 ? to : (st.mode === 'classic' ? st.teams[pl.team].c : 'w');
    var ret = [];
    if (k === 1) {
      var inC = st.coins.filter(function (x) { return !x.on && x.c === c; })[0]; if (!inC) return false;
      returnCoin(st, inC, ret); if (c === 'q') st.queen = { state: 'board', team: -1 };
      ev(st, { k: 'ret', ids: ret, text: 'The admin put a coin back on the board.' });
    } else {
      var onC = st.coins.filter(function (x) { return x.on && x.c === c; })[0]; if (!onC) return false;
      onC.on = false; onC.by = pl.team;
      if (c === 'q') st.queen = { state: 'covered', team: pl.team };
      if (st.mode === 'free') st.teams[pl.team].pts += VAL[c];
      ev(st, { k: 'set', ids: [onC.id], text: 'The admin pocketed a coin for ' + pl.n + '.' });
      if (st.mode === 'free' && !onBoard(st)) freeOver(st);
      else if (st.mode === 'classic' && st.queen.state === 'covered') { for (var i = 0; i < st.teams.length; i++) if (onBoard(st, st.teams[i].c) === 0) { boardOver(st, i); break; } }
    }
    return true;
  }
  function adminCash(st, p, amt) { var pl = st.pl[p]; amt = amt | 0; if (!pl || !amt) return false; var T = st.teams[pl.team]; T.pts = Math.max(0, T.pts + amt); ev(st, { k: 'msg', text: 'The admin gave ' + pl.n + ' ' + amt + ' points.' }); return true; }
  function adminTurn(st, p) { if (!st.pl[p] || st.pl[p].out || st.phase === 'over') return false; st.turn = p; st.phase = 'aim'; ev(st, { k: 'turn', p: p }); return true; }
  function end(st, why) { if (st.phase === 'over') return false; ev(st, { k: 'msg', text: why || 'The game was ended.' }); return over(st, -1); }

  K.Carrom = {
    H: H, RC: RC, RS: RS, PK: PK, PR: PR, BL: BL, BX: BX, POCKETS: POCKETS, SIDES: SIDES, VAL: VAL, DEFAULTS: DEFAULTS,
    settings: settings, newGame: newGame, apply: apply, actor: actor, bot: bot, forfeit: forfeit, skip: skip, adminMove: adminMove, adminCash: adminCash, adminTurn: adminTurn, end: end,
    simulate: simulate, replay: replay, shotStart: shotStart, placeOk: placeOk, teamName: teamName, onBoard: onBoard, maxPlayers: 4
  };
})();
