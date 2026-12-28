/* Desi Adda — Saanp Seedhi (snakes and ladders) rules. Runs the same in the browser and on the server.
   Squares 1..100; position 0 = not on the board yet. */
(function () {
  var K = window.K = window.K || {};
  var CLASSIC = {
    ladders: [[1, 38], [4, 14], [9, 31], [21, 42], [28, 84], [36, 44], [51, 67], [71, 91], [80, 100]],
    snakes: [[16, 6], [47, 26], [49, 11], [56, 53], [62, 19], [64, 60], [87, 24], [93, 73], [95, 75], [98, 78]]
  };
  var LAYOUTS = { classic: 'Classic board', random: 'New board every game', pit: 'Snake pit (lots of snakes)', ladders: 'Ladder land (lots of ladders)', custom: 'The admin\u2019s own board' };
  // a board the admin drew: {snakes:[[head,tail]], ladders:[[bottom,top]]}; returns a cleaned copy or null
  function checkBoard(b) {
    if (!b || !Array.isArray(b.snakes) || !Array.isArray(b.ladders)) return null;
    var used = {}, out = { snakes: [], ladders: [] };
    function pair(p, up) { var a = p && p[0] | 0, c = p && p[1] | 0; if (a < 2 || a > 99 || c < 1 || c > 100 || a === c || used[a] || (up ? c < a : c > a)) return null; used[a] = 1; return [a, c]; }
    b.ladders.slice(0, 20).forEach(function (p) { var x = pair(p, true); if (x) out.ladders.push(x); });
    b.snakes.slice(0, 20).forEach(function (p) { var x = pair(p, false); if (x) out.snakes.push(x); });
    return out.snakes.length + out.ladders.length ? out : null;
  }
  var DEFAULTS = { layout: 'classic', finish: 'exact', six: true, triple: true, startOn: 'any', dice: 1, bump: false, places: 'auto', timer: 0 };
  // how many places to play for: 'auto' = 2 players: the winner; 3: 1st and 2nd; 4 or more: 1st, 2nd and 3rd
  function placesFrom(s) { return ['auto', 'one', 'all'].indexOf(s.places) >= 0 ? s.places : s.ranks === true ? 'all' : 'auto'; }
  function placesNeeded(st) { var n = st.pl.length; return st.set.places === 'one' ? 1 : st.set.places === 'all' ? Math.max(1, n - 1) : Math.max(1, Math.min(n - 1, 3)); }
  var PLACE_NAME = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

  function settings(s) {
    s = s || {}; var o = {};
    o.layout = LAYOUTS[s.layout] ? s.layout : 'classic';
    o.finish = ['exact', 'bounce', 'any'].indexOf(s.finish) >= 0 ? s.finish : 'exact';
    o.startOn = ['any', '6', '1'].indexOf(String(s.startOn)) >= 0 ? String(s.startOn) : 'any';
    o.dice = +s.dice === 2 ? 2 : 1;
    ['six', 'triple'].forEach(function (k) { o[k] = s[k] === undefined ? DEFAULTS[k] : !!s[k]; });
    o.bump = !!s.bump; o.places = placesFrom(s);
    o.timer = [0, 10, 15, 30].indexOf(+s.timer) >= 0 ? +s.timer : 0;
    if (o.layout === 'custom') { var b = checkBoard(s.board); if (b) o.board = b; }
    return o;
  }
  function rnd(st) { var x = st.rs >>> 0 || 2463534242; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; st.rs = x; return x / 4294967296; }
  function ev(st, e) { e.id = ++st.eid; st.ev.push(e); if (st.ev.length > 60) st.ev.shift(); return e; }
  function row(sq) { return Math.floor((sq - 1) / 10); }

  // square n -> [col, row] on the grid (row 0 at the bottom)
  function xy(n) { var r = Math.floor((n - 1) / 10), k = (n - 1) % 10; return [r % 2 ? 9 - k : k, r]; }
  function cross(a, b, c, d) { // do segments ab and cd cross (or come very close)?
    function o(p, q, r) { return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); }
    var A = xy(a), B = xy(b), Cc = xy(c), D = xy(d);
    if (o(A, B, Cc) * o(A, B, D) < 0 && o(Cc, D, A) * o(Cc, D, B) < 0) return true;
    function dist(p, s, e) { var vx = e[0] - s[0], vy = e[1] - s[1], L = vx * vx + vy * vy, t = L ? Math.max(0, Math.min(1, ((p[0] - s[0]) * vx + (p[1] - s[1]) * vy) / L)) : 0; return Math.hypot(p[0] - s[0] - t * vx, p[1] - s[1] - t * vy); }
    return Math.min(dist(A, Cc, D), dist(B, Cc, D), dist(Cc, A, B), dist(D, A, B)) < 0.9;
  }
  function makeLayout(st, kind) {
    if (kind === 'classic') return JSON.parse(JSON.stringify(CLASSIC));
    if (kind === 'custom') return st.set.board ? JSON.parse(JSON.stringify(st.set.board)) : JSON.parse(JSON.stringify(CLASSIC));
    var ns = kind === 'pit' ? 12 : kind === 'ladders' ? 5 : 8, nl = kind === 'ladders' ? 11 : kind === 'pit' ? 5 : 8;
    var best = null;
    for (var attempt = 0; attempt < 60; attempt++) {
      var used = { 1: 1, 100: 1 }, segs = [], L = [], S = [];
      var ok = function (a, b) { if (used[a] || used[b] || row(a) === row(b)) return false; for (var i = 0; i < segs.length; i++) if (cross(a, b, segs[i][0], segs[i][1])) return false; return true; };
      for (var i = 0; i < nl * 40 && L.length < nl; i++) {
        var a = 2 + Math.floor(rnd(st) * 80), b = a + 11 + Math.floor(rnd(st) * 30);
        if (b <= 99 && ok(a, b)) { used[a] = used[b] = 1; segs.push([a, b]); L.push([a, b]); }
      }
      for (var j = 0; j < ns * 40 && S.length < ns; j++) {
        var h = 15 + Math.floor(rnd(st) * 84), t = h - 11 - Math.floor(rnd(st) * 32);
        if (t >= 2 && h <= 99 && ok(h, t)) { used[h] = used[t] = 1; segs.push([h, t]); S.push([h, t]); }
      }
      if (!best || L.length + S.length > best.ladders.length + best.snakes.length) best = { ladders: L, snakes: S };
      if (L.length === nl && S.length === ns) break;
    }
    return best && best.ladders.length >= 3 && best.snakes.length >= 3 ? best : JSON.parse(JSON.stringify(CLASSIC));
  }
  function newGame(set, players, seed) {
    set = settings(set);
    var st = { game: 'snakes', set: set, rs: (seed >>> 0) || 7654321, eid: 0, ev: [], phase: 'roll', turn: 0, dice: [], sixes: 0, winner: -1, round: 1, rank: [] };
    var lay = makeLayout(st, set.layout); st.ladders = lay.ladders; st.snakes = lay.snakes;
    var used = {}, cols = players.map(function (p) { var c = +p.token; if (c >= 0 && c < 6 && !used[c]) { used[c] = 1; return c; } return -1; });
    cols = cols.map(function (c) { if (c >= 0) return c; for (var x = 0; x < 6; x++) if (!used[x]) { used[x] = 1; return x; } return 0; });
    st.pl = players.map(function (p, i) { return { n: p.name, cid: p.cid, bot: !!p.bot, color: cols[i], pos: 0, out: false, started: set.startOn === 'any' }; });
    st.turn = Math.floor(rnd(st) * st.pl.length);
    ev(st, { k: 'start', p: st.turn, text: st.pl[st.turn].n + ' goes first.' });
    return st;
  }
  function actor(st) { return st.phase === 'roll' ? st.turn : -1; }
  function nextTurn(st, again) {
    if (!again) {
      st.sixes = 0;
      var n = st.pl.length, i = st.turn;
      for (var k = 0; k < n; k++) { i = (i + 1) % n; if (!st.pl[i].out && !st.pl[i].done) break; }
      if (i <= st.turn) st.round++;
      st.turn = i;
    }
    st.phase = 'roll';
    ev(st, { k: 'turn', p: st.turn, again: !!again });
  }
  function jumpAt(st, sq) {
    for (var i = 0; i < st.ladders.length; i++) if (st.ladders[i][0] === sq) return { k: 'ladder', i: i, to: st.ladders[i][1] };
    for (var j = 0; j < st.snakes.length; j++) if (st.snakes[j][0] === sq) return { k: 'snake', i: j, to: st.snakes[j][1] };
    return null;
  }
  function over(st, w) { st.phase = 'over'; st.winner = w; ev(st, { k: 'win', p: w, ps: w >= 0 ? [w] : [], text: (st.rank && st.rank.length > 1 ? 'Final places: ' + st.rank.map(function (i, n) { return PLACE_NAME[n] + ' ' + st.pl[i].n; }).join(', ') + '.' : null) || (w >= 0 ? st.pl[w].n : 'Nobody') + ' wins!' }); return true; }
  function checkEnd(st) {
    if (st.phase === 'over') return true;
    var live = st.pl.map(function (p, i) { return i; }).filter(function (i) { return !st.pl[i].out && !st.pl[i].done; });
    if (st.rank.length && st.rank.length >= placesNeeded(st)) { if (live.length === 1) st.rank.push(live[0]); return over(st, st.rank[0]); }
    if (live.length <= 1) {
      if (live.length === 1 && st.rank.length) st.rank.push(live[0]); // the last one left takes the last place
      return over(st, st.rank.length ? st.rank[0] : (live.length ? live[0] : -1));
    }
    return false;
  }
  var PLACE = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
  // someone reached 100
  function finish(st, p) {
    var pl = st.pl[p]; if (pl.done) return;
    pl.done = true; st.rank.push(p);
    ev(st, { k: 'finish', p: p, place: st.rank.length, text: pl.n + ' reached 100! ' + PLACE[st.rank.length - 1] + ' place.' + (st.rank.length < placesNeeded(st) ? ' The others play on for ' + PLACE[st.rank.length] + '.' : '') });
  }

  function apply(st, p, a) {
    if (!a || a.t !== 'roll' || p !== actor(st)) return { ok: false, err: 'It is not your turn.' };
    var pl = st.pl[p], n = st.set.dice;
    var dice = [];
    for (var i = 0; i < n; i++) dice.push(Array.isArray(a.dice) && a.dice[i] >= 1 && a.dice[i] <= 6 ? a.dice[i] | 0 : 1 + Math.floor(rnd(st) * 6));
    var v = dice.reduce(function (x, y) { return x + y; }, 0);
    var six = dice.indexOf(6) >= 0;
    st.dice = dice;
    if (six) st.sixes++; else st.sixes = 0;
    ev(st, { k: 'roll', p: p, v: dice });
    if (st.set.triple && st.sixes >= 3) { ev(st, { k: 'msg', text: 'Three 6s in a row! ' + pl.n + '\u2019s turn is over.' }); nextTurn(st, false); return { ok: true }; }
    if (!pl.started) {
      var need = st.set.startOn === '6' ? 6 : 1;
      if (dice.indexOf(need) < 0) { ev(st, { k: 'nomove', p: p, text: pl.n + ' needs a ' + need + ' to start.' }); nextTurn(st, false); return { ok: true }; }
      pl.started = true; ev(st, { k: 'msg', text: pl.n + ' is on the board!' });
    }
    var from = pl.pos, to = from + v, path = [];
    if (to > 100) {
      if (st.set.finish === 'exact') { ev(st, { k: 'nomove', p: p, text: pl.n + ' needs exactly ' + (100 - from) + ' to finish.' }); nextTurn(st, st.set.six && six); return { ok: true }; }
      if (st.set.finish === 'any') to = 100;
    }
    for (var s = from + 1; s <= from + v; s++) path.push(s <= 100 ? s : 200 - s);
    if (st.set.finish === 'any' && from + v > 100) path = path.filter(function (x, i) { return from + 1 + i <= 100; });
    to = path[path.length - 1];
    pl.pos = to;
    ev(st, { k: 'move', p: p, from: from, path: path });
    // snakes and ladders (a ladder can land on another...)
    var guard = 0, j;
    while ((j = jumpAt(st, pl.pos)) && guard++ < 5) {
      var f = pl.pos; pl.pos = j.to;
      ev(st, { k: j.k, p: p, i: j.i, from: f, to: j.to, text: j.k === 'ladder' ? pl.n + ' climbs a ladder to ' + j.to + '!' : pl.n + ' got bitten! Down to ' + j.to + '.' });
    }
    if (pl.pos === 100) { finish(st, p); if (checkEnd(st)) return { ok: true }; nextTurn(st, false); return { ok: true }; }
    // bump other players back to the start
    if (st.set.bump && pl.pos > 0) st.pl.forEach(function (o, q) {
      if (q !== p && !o.out && !o.done && o.pos === pl.pos) { o.pos = 0; if (st.set.startOn !== 'any') o.started = false; ev(st, { k: 'bump', p: q, by: p, from: pl.pos, text: pl.n + ' knocked ' + o.n + ' back to the start!' }); }
    });
    nextTurn(st, st.set.six && six);
    return { ok: true };
  }
  function bot(st) { return actor(st) >= 0 ? { t: 'roll' } : null; }
  function forfeit(st, p, why) {
    var pl = st.pl[p]; if (!pl || pl.out || st.phase === 'over') return false;
    pl.out = true; ev(st, { k: 'leave', p: p, text: why || (pl.n + ' left the game.') });
    if (checkEnd(st)) return true;
    if (st.turn === p) nextTurn(st, false);
    return true;
  }
  function skip(st) { if (st.phase === 'over') return false; ev(st, { k: 'msg', text: st.pl[st.turn].n + '\u2019s turn was skipped.' }); nextTurn(st, false); return true; }
  function adminMove(st, p, k, to) {
    var pl = st.pl[p]; to = to | 0; if (!pl || pl.out || st.phase === 'over' || to < 0 || to > 100) return false;
    var from = pl.pos; pl.pos = to; pl.started = pl.started || to > 0;
    ev(st, { k: 'set', p: p, from: from, to: to });
    if (to === 100) { finish(st, p); if (!checkEnd(st) && st.turn === p) nextTurn(st, false); }
    return true;
  }
  function end(st, why) { if (st.phase === 'over') return false; ev(st, { k: 'msg', text: why || 'The game was ended.' }); return over(st, -1); }

  K.Snakes = { checkBoard: checkBoard, CLASSIC: CLASSIC, DEFAULTS: DEFAULTS, LAYOUTS: LAYOUTS, settings: settings, newGame: newGame, apply: apply, actor: actor, bot: bot, forfeit: forfeit, skip: skip, adminMove: adminMove, end: end, maxPlayers: 6 };
})();
