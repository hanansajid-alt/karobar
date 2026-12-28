/* Desi Adda — Ludo rules. Runs the same in the browser and on the server.
   Board: 52 track squares (absolute index 0..51, clockwise). Colour c starts on square c*13.
   A token is: -1 in the yard, 0..51 = squares travelled along the track from its own start,
   100..104 = its home column, 105 = home (finished). */
(function () {
  var K = window.K = window.K || {};
  var COLORS = ['Red', 'Green', 'Yellow', 'Blue'];
  var HOME = 105;

  var DEFAULTS = { tokens: 4, toWin: 4, startOn: '6', startOut: false, master: false, safe: true, blocks: false, bonus: true, triple: true, teams: false, places: 'auto', timer: 0 };
  // how many places to play for: 'auto' = 2 players: the winner; 3: 1st and 2nd; 4 or more: 1st, 2nd and 3rd
  function placesFrom(s) { return ['auto', 'one', 'all'].indexOf(s.places) >= 0 ? s.places : s.ranks === true ? 'all' : 'auto'; }
  function placesNeeded(st) { var n = st.pl.length; return st.set.places === 'one' ? 1 : st.set.places === 'all' ? Math.max(1, n - 1) : Math.max(1, Math.min(n - 1, 3)); }
  var PLACE_NAME = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

  var PRESETS = {
    classic: { label: 'Classic', s: {} },
    quick: { label: 'Quick', s: { tokens: 4, toWin: 2, startOut: true } },
    master: { label: 'Master', s: { master: true, blocks: true } },
    rush: { label: 'Rush (2 tokens)', s: { tokens: 2, toWin: 2, startOn: 'any' } }
  };
  function settings(s) {
    s = s || {}; var o = {};
    o.tokens = [2, 3, 4].indexOf(+s.tokens) >= 0 ? +s.tokens : 4;
    o.toWin = Math.max(1, Math.min(o.tokens, (+s.toWin | 0) || o.tokens));
    o.startOn = ['6', '16', 'any'].indexOf(String(s.startOn)) >= 0 ? String(s.startOn) : '6';
    ['startOut', 'master', 'blocks', 'teams'].forEach(function (k) { o[k] = !!s[k]; });
    o.places = placesFrom(s);
    ['safe', 'bonus', 'triple'].forEach(function (k) { o[k] = s[k] === undefined ? DEFAULTS[k] : !!s[k]; });
    o.timer = [0, 10, 15, 30].indexOf(+s.timer) >= 0 ? +s.timer : 0;
    return o;
  }

  function rnd(st) { var x = st.rs >>> 0 || 2463534242; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; st.rs = x; return x / 4294967296; }
  function ev(st, e) { e.id = ++st.eid; st.ev.push(e); if (st.ev.length > 60) st.ev.shift(); return e; }
  function abs(color, rel) { return (color * 13 + rel) % 52; }
  function isSafe(st, a) { return st.set.safe && (a % 13 === 0 || a % 13 === 8); }
  function teamOf(st, p) { return st.set.teams ? st.pl[p].color % 2 : p; }
  function mates(st, p, q) { return p === q || (st.set.teams && teamOf(st, p) === teamOf(st, q)); }
  function done(st, p) { var pl = st.pl[p]; return pl.toks.filter(function (t) { return t === HOME; }).length >= st.set.toWin; }

  // where a token of colour c is drawn: {track: abs} or {col: c, k: 0..4} or {home: c} or {yard: c}
  function cellOf(color, t) {
    if (t < 0) return { yard: color };
    if (t === HOME) return { home: color };
    if (t >= 100) return { col: color, k: t - 100 };
    return { track: abs(color, t) };
  }

  function newGame(set, players, seed) {
    set = settings(set);
    var n = players.length;
    var st = { game: 'ludo', set: set, rs: (seed >>> 0) || 1234567, eid: 0, ev: [], phase: 'roll', turn: 0, die: 0, sixes: 0, moves: [], rank: [], winner: -1, round: 1 };
    // colours: players pick (token field); fill the rest so 2 players sit opposite each other
    var used = {}, cols = players.map(function (p) { var c = +p.token; if (c >= 0 && c < 4 && !used[c]) { used[c] = 1; return c; } return -1; });
    var order = n === 2 ? [0, 2, 1, 3] : [0, 1, 2, 3];
    cols = cols.map(function (c) { if (c >= 0) return c; var f = order.filter(function (x) { return !used[x]; })[0]; used[f] = 1; return f; });
    if (set.teams && n !== 4) set.teams = false;
    st.pl = players.map(function (p, i) {
      var toks = []; for (var k = 0; k < set.tokens; k++) toks.push(set.startOut ? 0 : -1);
      return { n: p.name, cid: p.cid, bot: !!p.bot, color: cols[i], toks: toks, out: false, done: false, captured: false };
    });
    // play goes clockwise by colour
    st.order = st.pl.map(function (p, i) { return i; }).sort(function (a, b) { return st.pl[a].color - st.pl[b].color; });
    st.turn = st.order[Math.floor(rnd(st) * n)];
    ev(st, { k: 'start', p: st.turn, text: st.pl[st.turn].n + ' goes first.' });
    return st;
  }

  function actor(st) { return st.phase === 'roll' || st.phase === 'move' ? st.turn : -1; }

  // whose tokens does p move? (in teams, a finished player helps their partner)
  function mover(st, p) {
    if (st.set.teams && st.pl[p].done) { for (var q = 0; q < st.pl.length; q++) if (q !== p && mates(st, p, q) && !st.pl[q].out && !st.pl[q].done) return q; }
    return p;
  }
  function canStart(st, v) { return st.set.startOn === 'any' || v === 6 || (st.set.startOn === '16' && v === 1); }
  function homeAllowed(st, p) { return !st.set.master || st.pl[p].captured; }

  // list of cells (token values) a token passes through; null if the move is not allowed
  function path(st, p, k, v) {
    var pl = st.pl[p], t = pl.toks[k], out = [];
    if (t === HOME) return null;
    if (t < 0) { if (!canStart(st, v)) return null; out.push(0); }
    else {
      for (var i = 0; i < v; i++) {
        if (t >= 100) { t++; if (t > HOME) return null; }
        else if (t === 50 && homeAllowed(st, p)) t = 100;
        else t = (t + 1) % 52;
        out.push(t);
      }
    }
    // blocks: two tokens of one other colour on a square can't be passed or landed on
    if (st.set.blocks) {
      for (var j = 0; j < out.length; j++) {
        var c = out[j]; if (c >= 100) continue;
        var a = abs(pl.color, c);
        for (var q = 0; q < st.pl.length; q++) {
          if (mates(st, p, q) || st.pl[q].out) continue;
          var cnt = st.pl[q].toks.filter(function (x) { return x >= 0 && x < 100 && abs(st.pl[q].color, x) === a; }).length;
          if (cnt >= 2) return null;
        }
      }
    }
    return out;
  }
  function legal(st, p, v) {
    var m = mover(st, p), res = [];
    st.pl[m].toks.forEach(function (t, k) { var pa = path(st, m, k, v); if (pa) res.push({ k: k, owner: m, path: pa }); });
    return res;
  }

  function nextTurn(st, again) {
    st.die = 0; st.moves = [];
    if (!again) {
      st.sixes = 0;
      var old = st.order.indexOf(st.turn), i = old;
      for (var n = 0; n < st.order.length; n++) {
        i = (i + 1) % st.order.length;
        var q = st.order[i];
        if (!st.pl[q].out && (!st.pl[q].done || (st.set.teams && mover(st, q) !== q))) { if (i <= old) st.round++; st.turn = q; break; }
      }
    }
    st.phase = 'roll';
    ev(st, { k: 'turn', p: st.turn, again: !!again });
  }

  function alive(st) { return st.pl.map(function (p, i) { return i; }).filter(function (i) { return !st.pl[i].out && !st.pl[i].done; }); }
  // is the game over?
  function checkEnd(st) {
    if (st.phase === 'over') return true;
    var live = st.pl.map(function (p, i) { return i; }).filter(function (i) { return !st.pl[i].out; });
    if (st.set.teams) {
      var teams = {}; live.forEach(function (i) { var t = teamOf(st, i); teams[t] = teams[t] || []; teams[t].push(i); });
      var keys = Object.keys(teams);
      var winT = keys.filter(function (t) { return teams[t].every(function (i) { return st.pl[i].done; }); })[0];
      if (winT !== undefined || keys.length <= 1) {
        var w = winT !== undefined ? winT : keys[0];
        st.winners = w !== undefined ? teams[w] : [];
        return over(st, st.winners.length ? st.winners[0] : -1);
      }
      return false;
    }
    var playing = live.filter(function (i) { return !st.pl[i].done; });
    // enough places decided: the game ends (the rest don't need to finish)
    if (st.rank.length && st.rank.length >= placesNeeded(st)) { if (playing.length === 1) st.rank.push(playing[0]); return over(st, st.rank[0]); }
    if (playing.length <= 1) {
      if (playing.length === 1) st.rank.push(playing[0]);
      return over(st, st.rank.length ? st.rank[0] : (live[0] === undefined ? -1 : live[0]));
    }
    return false;
  }
  function over(st, w) {
    st.phase = 'over'; st.winner = w; st.moves = [];
    var names = st.winners && st.winners.length > 1 ? st.winners.map(function (i) { return st.pl[i].n; }).join(' & ') : (w >= 0 ? st.pl[w].n : 'Nobody');
    ev(st, { k: 'win', p: w, ps: st.winners || (w >= 0 ? [w] : []), text: (!st.set.teams && (st.rank && st.rank.length > 1 ? 'Final places: ' + st.rank.map(function (i, n) { return PLACE_NAME[n] + ' ' + st.pl[i].n; }).join(', ') + '.' : null)) || names + (st.winners && st.winners.length > 1 ? ' win!' : ' wins!') });
    return true;
  }

  function doMove(st, p, mv) {
    var m = mv.owner, pl = st.pl[m], from = pl.toks[mv.k], to = mv.path[mv.path.length - 1];
    pl.toks[mv.k] = to;
    var e = ev(st, { k: 'move', p: m, by: p, t: mv.k, from: from, path: mv.path.slice() });
    var bonus = false;
    // capture
    if (to < 100) {
      var a = abs(pl.color, to);
      if (!isSafe(st, a)) {
        var caps = [];
        st.pl.forEach(function (o, q) {
          if (mates(st, m, q) || o.out) return;
          o.toks.forEach(function (x, kk) { if (x >= 0 && x < 100 && abs(o.color, x) === a) { caps.push({ p: q, t: kk, from: x }); o.toks[kk] = -1; } });
        });
        if (caps.length) { e.caps = caps; pl.captured = true; st.pl[p].captured = true; bonus = true; ev(st, { k: 'cap', p: m, caps: caps, text: pl.n + ' captured ' + caps.map(function (c) { return st.pl[c.p].n; }).filter(function (x, i, l) { return l.indexOf(x) === i; }).join(', ') + '!' }); }
      }
    }
    if (to === HOME) {
      bonus = true;
      if (!pl.done && done(st, m)) {
        pl.done = true; st.rank.push(m);
        ev(st, { k: 'finish', p: m, place: st.rank.length, text: pl.n + ' brought ' + (st.set.toWin === st.set.tokens ? 'all their tokens' : st.set.toWin + ' token' + (st.set.toWin > 1 ? 's' : '')) + ' home! ' + PLACE_NAME[st.rank.length - 1] + ' place.' + (st.rank.length < placesNeeded(st) && !st.set.teams ? ' The others play on for ' + PLACE_NAME[st.rank.length] + '.' : '') });
      }
    }
    if (checkEnd(st)) return;
    var again = st.set.bonus && (st.die === 6 || bonus);
    // a finished player doesn't roll again unless they help a partner
    if (st.pl[p].done && mover(st, p) === p) again = false;
    nextTurn(st, again);
  }

  function apply(st, p, a) {
    if (!a || p !== actor(st)) return { ok: false, err: 'It is not your turn.' };
    if (a.t === 'roll' && st.phase === 'roll') {
      var v = a.dice >= 1 && a.dice <= 6 ? a.dice | 0 : 1 + Math.floor(rnd(st) * 6);
      st.die = v;
      if (v === 6) st.sixes++; else st.sixes = 0;
      ev(st, { k: 'roll', p: p, v: v });
      if (st.set.triple && st.sixes >= 3) { ev(st, { k: 'msg', text: 'Three 6s in a row! ' + st.pl[p].n + '\u2019s turn is over.' }); nextTurn(st, false); return { ok: true }; }
      var moves = legal(st, p, v);
      if (!moves.length) { ev(st, { k: 'nomove', p: p, text: 'No moves for ' + st.pl[p].n + '.' }); nextTurn(st, st.set.bonus && v === 6); return { ok: true }; }
      st.moves = moves.map(function (x) { return x.k; }); st.phase = 'move';
      return { ok: true };
    }
    if (a.t === 'move' && st.phase === 'move') {
      var list = legal(st, p, st.die), mv = list.filter(function (x) { return x.k === (a.k | 0); })[0];
      if (!mv) return { ok: false, err: 'That token can\u2019t move.' };
      doMove(st, p, mv); return { ok: true };
    }
    return { ok: false, err: 'Not now.' };
  }

  // computer player: pick the best move
  function bot(st) {
    var p = actor(st); if (p < 0) return null;
    if (st.phase === 'roll') return { t: 'roll' };
    var list = legal(st, p, st.die), best = null, bs = -1e9;
    list.forEach(function (mv) {
      var m = mv.owner, pl = st.pl[m], from = pl.toks[mv.k], to = mv.path[mv.path.length - 1], s = 0;
      if (to === HOME) s += 60;
      if (from < 0) s += 40;
      if (to >= 100 && from < 100) s += 30;
      if (to < 100) {
        var a = abs(pl.color, to);
        st.pl.forEach(function (o, q) { if (!mates(st, m, q) && !o.out) o.toks.forEach(function (x) { if (x >= 0 && x < 100 && abs(o.color, x) === a && !isSafe(st, a)) s += 80 + x; }); });
        if (isSafe(st, a)) s += 18;
        // danger: opponents up to 6 behind the landing square
        if (!isSafe(st, a)) st.pl.forEach(function (o, q) { if (mates(st, m, q) || o.out) return; o.toks.forEach(function (x) { if (x < 0 || x >= 100) return; var d = (a - abs(o.color, x) + 52) % 52; if (d >= 1 && d <= 6) s -= 22; }); });
        // leaving danger
        if (from >= 0 && from < 100) { var fa = abs(pl.color, from); if (!isSafe(st, fa)) st.pl.forEach(function (o, q) { if (mates(st, m, q) || o.out) return; o.toks.forEach(function (x) { if (x < 0 || x >= 100) return; var d = (fa - abs(o.color, x) + 52) % 52; if (d >= 1 && d <= 6) s += 14; }); }); }
      }
      s += (to >= 100 ? 52 + to - 100 : to) * 0.3;
      s += rnd(st) * 2;
      if (s > bs) { bs = s; best = mv; }
    });
    return best ? { t: 'move', k: best.k } : null;
  }

  // a player leaves: their tokens go off the board
  function forfeit(st, p, why) {
    var pl = st.pl[p];
    if (!pl || pl.out || st.phase === 'over') return false;
    pl.out = true;
    ev(st, { k: 'leave', p: p, text: why || (pl.n + ' left the game.') });
    if (checkEnd(st)) return true;
    if (st.turn === p) nextTurn(st, false);
    return true;
  }
  function skip(st) { if (st.phase === 'over') return false; ev(st, { k: 'msg', text: st.pl[st.turn].n + '\u2019s turn was skipped.' }); nextTurn(st, false); return true; }
  function adminMove(st, p, k, t) {
    var pl = st.pl[p]; if (!pl || pl.out || st.phase === 'over' || !(k >= 0 && k < pl.toks.length)) return false;
    t = t | 0; if (!(t === -1 || (t >= 0 && t <= 51) || (t >= 100 && t <= HOME))) return false;
    pl.toks[k] = t;
    ev(st, { k: 'set', p: p, t: k, to: t });
    if (!pl.done && done(st, p)) { pl.done = true; st.rank.push(p); }
    if (st.phase === 'move') { var l = legal(st, st.turn, st.die); if (!l.length) nextTurn(st, false); else st.moves = l.map(function (x) { return x.k; }); }
    checkEnd(st); return true;
  }
  function end(st, why) { if (st.phase === 'over') return false; ev(st, { k: 'msg', text: why || 'The game was ended.' }); st.phase = 'over'; st.winner = -1; ev(st, { k: 'win', p: -1, ps: [], text: 'Game ended.' }); return true; }

  K.Ludo = { COLORS: COLORS, HOME: HOME, DEFAULTS: DEFAULTS, PRESETS: PRESETS, settings: settings, newGame: newGame, apply: apply, actor: actor, bot: bot, forfeit: forfeit, skip: skip, adminMove: adminMove, end: end, legal: legal, cellOf: cellOf, abs: abs, isSafe: isSafe, mover: mover, maxPlayers: 4 };
})();
