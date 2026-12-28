/* Desi Adda — ONU, the colour-matching card game. Runs the same in the browser and on the server.
   Cards are numbers 0..107; CARD[id] = {c: 'r'|'y'|'g'|'b'|'k' (wild), v: '0'..'9'|'S'|'R'|'D'|'W'|'W4'}.
   The server sends each player a copy with only their own hand in it (see view). */
(function () {
  var K = window.K = window.K || {};
  var COLS = ['r', 'y', 'g', 'b'], CNAME = { r: 'red', y: 'yellow', g: 'green', b: 'blue' };
  var CARD = [];
  COLS.forEach(function (c) {
    CARD.push({ c: c, v: '0' });
    for (var n = 1; n <= 9; n++) { CARD.push({ c: c, v: String(n) }); CARD.push({ c: c, v: String(n) }); }
    ['S', 'R', 'D'].forEach(function (v) { CARD.push({ c: c, v: v }); CARD.push({ c: c, v: v }); });
  });
  for (var w = 0; w < 4; w++) CARD.push({ c: 'k', v: 'W' });
  for (var w4 = 0; w4 < 4; w4++) CARD.push({ c: 'k', v: 'W4' });
  var VNAME = { S: 'Skip', R: 'Reverse', D: '+2', W: 'Wild', W4: 'Wild +4' };
  function cardName(id) { var c = CARD[id]; if (!c) return 'a card'; return c.c === 'k' ? VNAME[c.v] : CNAME[c.c] + ' ' + (VNAME[c.v] || c.v); }
  function points(id) { var v = CARD[id].v; return /^\d$/.test(v) ? +v : v === 'W' || v === 'W4' ? 50 : 20; }

  var DEFAULTS = { start: 7, draw: 'one', stack: false, seven0: false, strict: false, target: 0, places: 'auto', timer: 0 };
  // how many places to play for (one-hand games): 'auto' = 2 players: the winner; 3: 1st and 2nd; 4 or more: 1st, 2nd and 3rd
  function placesNeeded(st) { var n = st.pl.length; return st.set.places === 'one' ? 1 : st.set.places === 'all' ? Math.max(1, n - 1) : Math.max(1, Math.min(n - 1, 3)); }
  var PLACE_NAME = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
  function settings(s) {
    s = s || {}; var o = {};
    o.start = [5, 7, 10].indexOf(+s.start) >= 0 ? +s.start : 7;
    o.draw = s.draw === 'until' ? 'until' : 'one';
    o.stack = !!s.stack; o.seven0 = !!s.seven0; o.strict = !!s.strict;
    o.target = [0, 200, 500].indexOf(+s.target) >= 0 ? +s.target : 0;
    o.timer = [0, 15, 20, 30].indexOf(+s.timer) >= 0 ? +s.timer : 0;
    o.places = ['auto', 'one', 'all'].indexOf(s.places) >= 0 ? s.places : 'auto';
    return o;
  }
  function rnd(st) { var x = st.rs >>> 0 || 2463534242; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; st.rs = x; return x / 4294967296; }
  function ev(st, e) { e.id = ++st.eid; st.ev.push(e); if (st.ev.length > 70) st.ev.shift(); return e; }
  function shuffle(st, a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd(st) * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  function newGame(set, players, seed) {
    set = settings(set);
    var st = { game: 'onu', set: set, rs: (seed >>> 0) || 7654321, eid: 0, ev: [], phase: 'play', turn: 0, dir: 1, winner: -1, winners: [], round: 1, hand: 1, rank: [] };
    var used = {}, cols = players.map(function (p) { var c = +p.token; if (c >= 0 && c < 6 && !used[c]) { used[c] = 1; return c; } return -1; });
    cols = cols.map(function (c) { if (c >= 0) return c; for (var x = 0; x < 6; x++) if (!used[x]) { used[x] = 1; return x; } return 0; });
    st.pl = players.map(function (p, i) { return { n: p.name, cid: p.cid, bot: !!p.bot, color: cols[i], out: false, pts: 0 }; });
    st.dealer = Math.floor(rnd(st) * st.pl.length);
    deal(st);
    return st;
  }
  function deal(st) {
    var n = st.pl.length;
    st.deck = shuffle(st, CARD.map(function (c, i) { return i; }));
    st.hands = st.pl.map(function () { return []; });
    st.pile = []; st.dir = 1; st.stack = 0; st.stackV = null; st.uncalled = -1; st.called = st.pl.map(function () { return false; }); st.drawn = -1;
    for (var k = 0; k < st.set.start; k++) for (var i = 0; i < n; i++) if (!st.pl[i].out) st.hands[i].push(st.deck.pop());
    // the first card is a number card
    var top;
    for (var g = 0; g < 200; g++) { top = st.deck.pop(); if (/^\d$/.test(CARD[top].v)) break; st.deck.unshift(top); }
    st.pile.push(top); st.color = CARD[top].c;
    st.turn = nextFrom(st, st.dealer, 1);
    st.phase = 'play';
    ev(st, { k: 'deal', hand: st.hand, n: st.set.start, top: top, p: st.turn, text: (st.hand > 1 ? 'Hand ' + st.hand + '. ' : '') + st.pl[st.turn].n + ' goes first.' });
    ev(st, { k: 'turn', p: st.turn });
  }
  // still playing this hand: not left, and not already out of cards in a game played for places
  function live(st, i) { return !st.pl[i].out && !st.pl[i].done; }
  function liveCount(st) { return st.pl.filter(function (p) { return !p.out && !p.done; }).length; }
  function nextFrom(st, i, steps) {
    var n = st.pl.length;
    for (var s = 0; s < steps; s++) { for (var k = 0; k < n; k++) { i = (i + st.dir + n) % n; if (live(st, i)) break; } }
    return i;
  }
  function actor(st) { return st.phase === 'play' || st.phase === 'drawn' ? st.turn : -1; }
  // ---------- catching, defending, voting ----------
  // A catch can be argued: the caught player says "I did say ONU!", then the other people vote.
  var DEFEND_MS = 10000, VOTE_MS = 15000;
  function humansBut(st, who) { return st.pl.map(function (p, i) { return i; }).filter(function (i) { return i !== who && !st.pl[i].bot && !st.pl[i].out; }); }
  function penalty(st, u, why) {
    var ap = st.appeal; st.appeal = null; if (ap) st.phase = ap.back;
    ev(st, { k: 'caught', p: u, text: why });
    draw(st, u, 2, 'catch');
  }
  function resolveVote(st) {
    var ap = st.appeal, yes = 0, no = 0;
    Object.keys(ap.votes).forEach(function (k) { if (ap.votes[k]) yes++; else no++; });
    if (yes > no) { st.appeal = null; st.phase = ap.back; ev(st, { k: 'appealok', p: ap.who, yes: yes, no: no, text: 'The others agree ' + st.pl[ap.who].n + ' said ONU (' + yes + ' to ' + no + '). The catch is cancelled.' }); }
    else penalty(st, ap.who, (yes + no ? 'The vote says no (' + yes + ' to ' + no + '). ' : 'Nobody backed them up. ') + st.pl[ap.who].n + ' draws 2.');
  }
  // how long until the server (or this device) should move things on by itself
  function wait(st) { return st.appeal ? (st.appeal.stage === 'defend' ? DEFEND_MS : VOTE_MS) : 0; }
  function timeout(st) {
    var ap = st.appeal; if (!ap) return false;
    if (ap.stage === 'defend') penalty(st, ap.who, st.pl[ap.who].n + ' didn\u2019t answer and draws 2.');
    else resolveVote(st);
    return true;
  }
  function top(st) { return st.pile[st.pile.length - 1]; }
  // can this card go on the pile now?
  function playable(st, p, id) {
    var c = CARD[id], t = CARD[top(st)]; if (!c) return false;
    if (st.phase === 'drawn' && id !== st.drawn) return false;
    if (st.stack > 0) return st.set.stack && (c.v === 'W4' || (c.v === 'D' && st.stackV === 'D'));
    if (c.c === 'k') {
      if (c.v === 'W4' && st.set.strict) return !st.hands[p].some(function (x) { return CARD[x].c === st.color; });
      return true;
    }
    return c.c === st.color || c.v === t.v;
  }
  function take(st, p) {
    if (!st.deck.length) {
      var keep = st.pile.pop(); st.deck = shuffle(st, st.pile); st.pile = [keep];
      if (st.deck.length) ev(st, { k: 'reshuffle', text: 'The pile was shuffled into a new deck.' });
    }
    if (!st.deck.length) return -1;
    var id = st.deck.pop(); st.hands[p].push(id); return id;
  }
  function draw(st, p, n, why) {
    var got = [];
    for (var i = 0; i < n; i++) { var id = take(st, p); if (id < 0) break; got.push(id); }
    st.called[p] = false;
    if (st.uncalled === p) st.uncalled = -1;
    ev(st, { k: 'draw', p: p, ids: got, n: got.length, why: why || '', text: why && why !== 'self' ? st.pl[p].n + ' draws ' + got.length + (why === 'catch' ? ' for not saying ONU!' : '.') : '' });
    return got;
  }
  function endTurn(st, skip) {
    st.drawn = -1; st.phase = 'play';
    st.turn = nextFrom(st, st.turn, skip ? 2 : 1);
    ev(st, { k: 'turn', p: st.turn });
  }

  function apply(st, p, a) {
    if (!a || !st.pl[p]) return { ok: false, err: 'Unknown move.' };
    if (st.phase === 'over') return { ok: false, err: 'The game is over.' };
    var pl = st.pl[p];
    // these two can come from anyone, any time
    if (a.t === 'catch') {
      var u = st.uncalled;
      if (u < 0 || u === p || st.appeal) return { ok: false, err: 'Nobody to catch right now.' };
      st.uncalled = -1;
      ev(st, { k: 'catch', p: p, who: u, text: pl.n + ' says ' + st.pl[u].n + ' didn\u2019t say ONU!' });
      // a person can defend themselves if there is someone to vote; a computer player just draws
      if (!st.pl[u].bot && humansBut(st, u).length) { st.appeal = { n: st.eid, who: u, by: p, stage: 'defend', votes: {}, back: st.phase }; st.phase = 'appeal'; }
      else penalty(st, u, st.pl[u].n + ' draws 2.');
      return { ok: true };
    }
    if (st.appeal) {
      var ap = st.appeal;
      if (a.t === 'defend' || a.t === 'accept') {
        if (p !== ap.who || ap.stage !== 'defend') return { ok: false, err: 'Not now.' };
        if (a.t === 'accept') { penalty(st, p, pl.n + ' admits it and draws 2.'); return { ok: true }; }
        ap.stage = 'vote'; ap.n = st.eid + 1; ap.voters = humansBut(st, p);
        ev(st, { k: 'appeal', p: p, text: pl.n + ' says: I did say ONU! Did you hear it?' });
        return { ok: true };
      }
      if (a.t === 'vote') {
        if (ap.stage !== 'vote' || ap.voters.indexOf(p) < 0) return { ok: false, err: 'You can\u2019t vote on this one.' };
        ap.votes[p] = !!a.yes;
        ev(st, { k: 'vote', p: p, text: pl.n + ' voted.' });
        if (Object.keys(ap.votes).length >= ap.voters.length) resolveVote(st);
        return { ok: true };
      }
      return { ok: false, err: 'Wait for the ONU vote to finish.' };
    }
    if (a.t === 'onu') {
      if (st.uncalled === p) { st.uncalled = -1; st.called[p] = true; ev(st, { k: 'onu', p: p, text: pl.n + ': ONU!' }); return { ok: true }; }
      if (p !== actor(st) || st.hands[p].length !== 2) return { ok: false, err: 'Say ONU when you are down to your last card.' };
      if (st.called[p]) return { ok: true };
      st.called[p] = true; ev(st, { k: 'onu', p: p, text: pl.n + ': ONU!' }); return { ok: true };
    }
    if (p !== actor(st)) return { ok: false, err: 'It is not your turn.' };
    // the chance to catch the last player ends when the next player moves
    if (st.uncalled >= 0 && st.uncalled !== p) st.uncalled = -1;
    if (a.t === 'draw') {
      if (st.phase === 'drawn') return { ok: false, err: 'Play the card you drew, or keep it.' };
      if (st.stack > 0) {
        var n = st.stack; st.stack = 0; st.stackV = null;
        draw(st, p, n, 'stack'); endTurn(st, false); return { ok: true };
      }
      var got = [], last = -1;
      for (var g = 0; g < 108; g++) {
        var one = take(st, p); if (one < 0) break;
        got.push(one); last = one;
        if (st.set.draw === 'one' || playable(st, p, last)) break;
      }
      st.called[p] = false;
      ev(st, { k: 'draw', p: p, ids: got, n: got.length, why: 'self' });
      if (last >= 0 && playable(st, p, last)) { st.phase = 'drawn'; st.drawn = last; ev(st, { k: 'msg', p: p, text: pl.n + ' drew ' + got.length + (got.length > 1 ? ' cards.' : ' card.') }); return { ok: true }; }
      ev(st, { k: 'msg', p: p, text: pl.n + ' drew ' + (got.length || 'no') + (got.length === 1 ? ' card' : ' cards') + ' and passes.' });
      endTurn(st, false); return { ok: true };
    }
    if (a.t === 'pass') {
      if (st.phase !== 'drawn') return { ok: false, err: 'Draw a card first.' };
      ev(st, { k: 'msg', p: p, text: pl.n + ' keeps the card.' });
      endTurn(st, false); return { ok: true };
    }
    if (a.t !== 'play') return { ok: false, err: 'Unknown move.' };
    var id = a.id | 0, hi = st.hands[p].indexOf(id);
    if (hi < 0) return { ok: false, err: 'That card is not in your hand.' };
    if (!playable(st, p, id)) return { ok: false, err: st.stack > 0 ? 'Play a +' + (st.stackV === 'W4' ? '4' : '2') + ' or draw ' + st.stack + '.' : CARD[id].v === 'W4' && st.set.strict ? 'You can only play Wild +4 when you have no ' + CNAME[st.color] + ' card.' : 'That card doesn\u2019t match. Match the colour or the number.' };
    var c = CARD[id];
    if (c.c === 'k' && COLS.indexOf(a.color) < 0) return { ok: false, err: 'Pick a colour.' };
    var target = -1;
    if (st.set.seven0 && c.v === '7') {
      target = a.to | 0;
      if (target === p || !st.pl[target] || st.pl[target].out || st.pl[target].done) return { ok: false, err: 'Pick a player to swap hands with.' };
    }
    var shout = false;
    if (a.onu && st.hands[p].length === 2 && !st.called[p]) { st.called[p] = true; shout = true; }
    st.hands[p].splice(hi, 1); st.pile.push(id);
    st.color = c.c === 'k' ? a.color : c.c;
    st.drawn = -1;
    var left = st.hands[p].length;
    ev(st, { k: 'play', p: p, card: id, color: st.color, left: left, text: pl.n + ' plays ' + cardName(id) + (c.c === 'k' ? ' and picks ' + CNAME[st.color] : '') + '.' });
    if (left === 1) { if (!st.called[p]) st.uncalled = p; else if (shout) ev(st, { k: 'onu', p: p, text: pl.n + ': ONU!' }); }
    st.called[p] = false;
    if (left === 0) {
      if (st.set.target) return handOver(st, p);
      // played for places: this player takes the next place and the others play on
      pl.done = true; st.rank.push(p);
      var still = st.pl.map(function (x, i) { return i; }).filter(function (i) { return live(st, i); });
      var enough = st.rank.length >= placesNeeded(st) || still.length <= 1;
      ev(st, { k: 'out', p: p, place: st.rank.length, text: pl.n + ' has no cards left! ' + PLACE_NAME[st.rank.length - 1] + ' place.' + (enough ? '' : ' The others play on for ' + PLACE_NAME[st.rank.length] + '.') });
      if (enough) { if (still.length === 1) st.rank.push(still[0]); return over(st, st.rank[0]); }
    }
    var skip = false;
    if (c.v === 'S') { skip = true; ev(st, { k: 'skip', p: nextFrom(st, p, 1), text: st.pl[nextFrom(st, p, 1)].n + ' is skipped.' }); }
    if (c.v === 'R') {
      st.dir = -st.dir; ev(st, { k: 'reverse', dir: st.dir, text: 'Reverse!' });
      if (liveCount(st) === 2) skip = true;
    }
    if (c.v === 'D' || c.v === 'W4') {
      var add = c.v === 'D' ? 2 : 4, victim = nextFrom(st, p, 1);
      if (st.set.stack) {
        st.stack += add; st.stackV = c.v;
        ev(st, { k: 'stack', p: victim, n: st.stack, text: st.pl[victim].n + ' must draw ' + st.stack + ' or add to it.' });
      } else { draw(st, victim, add, 'plus'); skip = true; }
    }
    if (target >= 0 && left > 0) {
      var tmp = st.hands[p]; st.hands[p] = st.hands[target]; st.hands[target] = tmp;
      ev(st, { k: 'swap', p: p, with: target, text: pl.n + ' swaps hands with ' + st.pl[target].n + '!' });
      st.uncalled = -1;
    }
    if (st.set.seven0 && c.v === '0') {
      var order = [], i0 = p; for (var k = 0; k < st.pl.length; k++) { if (live(st, i0)) order.push(i0); i0 = (i0 + st.dir + st.pl.length) % st.pl.length; }
      var hs = order.map(function (i) { return st.hands[i]; });
      order.forEach(function (i, j) { st.hands[order[(j + 1) % order.length]] = hs[j]; });
      ev(st, { k: 'rotate', dir: st.dir, text: 'Everyone passes their hand on!' });
      st.uncalled = -1;
    }
    endTurn(st, skip);
    return { ok: true };
  }
  function handOver(st, w) {
    var pts = 0; st.pl.forEach(function (x, i) { if (i !== w) st.hands[i].forEach(function (id) { pts += points(id); }); });
    st.pl[w].pts += pts;
    ev(st, { k: 'out', p: w, pts: pts, hands: st.hands.map(function (h) { return h.slice(); }), text: st.pl[w].n + ' has no cards left!' + (st.set.target ? ' +' + pts + ' points.' : '') });
    if (!st.set.target || st.pl[w].pts >= st.set.target) return over(st, w);
    st.hand++; st.round++;
    st.dealer = nextFrom(st, st.dealer, 1);
    deal(st);
    return { ok: true };
  }
  function over(st, w) {
    st.phase = 'over'; st.winner = w; st.winners = w >= 0 ? [w] : [];
    ev(st, { k: 'win', p: w, ps: st.winners, text: (st.rank && st.rank.length > 1 ? 'Final places: ' + st.rank.map(function (i, n) { return PLACE_NAME[n] + ' ' + st.pl[i].n; }).join(', ') + '.' : null) || (w >= 0 ? st.pl[w].n : 'Nobody') + ' wins!' });
    return { ok: true };
  }

  // ---------- computer player ----------
  function bot(st) {
    var p = actor(st); if (p < 0) return null;
    // catch a player who forgot to say ONU (most of the time)
    // computer players can't hear the mic, so they only catch other computer players
    if (st.uncalled >= 0 && st.uncalled !== p && st.pl[st.uncalled].bot && st.botTried !== st.eid) { st.botTried = st.eid; if (rnd(st) < 0.75) return { t: 'catch' }; }
    var hand = st.hands[p], options = hand.filter(function (id) { return playable(st, p, id); });
    if (!options.length) return st.phase === 'drawn' ? { t: 'pass' } : { t: 'draw' };
    var nxt = nextFrom(st, p, 1), danger = st.hands[nxt].length <= 2;
    var count = { r: 0, y: 0, g: 0, b: 0 }; hand.forEach(function (id) { if (CARD[id].c !== 'k') count[CARD[id].c]++; });
    var bestCol = COLS.slice().sort(function (a, b) { return count[b] - count[a]; })[0];
    function score(id) {
      var c = CARD[id], s = 0;
      if (c.c === 'k') s = hand.length <= 2 ? 30 : -20 + (danger ? 25 : 0);
      else s = (count[c.c] * 3) + (/^\d$/.test(c.v) ? +c.v / 3 : 4) + (danger && 'SDR'.indexOf(c.v) >= 0 ? 20 : 0);
      if (c.v === 'W4') s -= 5;
      return s + rnd(st) * 2;
    }
    options.sort(function (a, b) { return score(b) - score(a); });
    var id = options[0], act = { t: 'play', id: id };
    if (CARD[id].c === 'k') act.color = bestCol;
    if (st.set.seven0 && CARD[id].v === '7') {
      var best = -1, bn = 999; st.pl.forEach(function (x, i) { if (i !== p && !x.out && !x.done && st.hands[i].length < bn) { bn = st.hands[i].length; best = i; } }); act.to = best;
    }
    if (hand.length === 2 && rnd(st) < 0.85) act.onu = true;
    return act;
  }

  // ---------- what each player may see ----------
  function view(st, seat) {
    var all = seat === 'all';
    var o = {}; Object.keys(st).forEach(function (k) { o[k] = st[k]; });
    o.rs = 0; o.deck = st.deck.length;
    o.n = st.hands.map(function (h) { return h.length; });
    o.hands = st.hands.map(function (h, i) { return all || i === seat ? h.slice() : null; });
    o.pile = st.pile.slice(-6);
    o.ev = st.ev.map(function (e) {
      if (e.k !== 'draw' || all || e.p === seat) return e;
      var c = {}; Object.keys(e).forEach(function (k) { if (k !== 'ids') c[k] = e[k]; }); return c;
    });
    if (seat !== 'all' && st.phase === 'drawn' && st.turn !== seat) o.drawn = -1;
    return o;
  }

  // ---------- leaving, admin ----------
  function forfeit(st, p, why) {
    var pl = st.pl[p]; if (!pl || pl.out || st.phase === 'over') return false;
    pl.out = true;
    // their cards go to the bottom of the deck
    st.deck = st.hands[p].concat(st.deck); st.hands[p] = [];
    if (st.uncalled === p) st.uncalled = -1;
    if (st.appeal) { var ap0 = st.appeal; st.appeal = null; st.phase = ap0.back; }
    ev(st, { k: 'leave', p: p, text: why || (pl.n + ' left the game.') });
    var left = st.pl.map(function (x, i) { return i; }).filter(function (i) { return live(st, i); });
    if (left.length <= 1) { if (left.length === 1 && st.rank.length) st.rank.push(left[0]); over(st, st.rank.length ? st.rank[0] : left.length ? left[0] : -1); return true; }
    if (st.turn === p) { st.stack = 0; st.stackV = null; st.drawn = -1; st.phase = 'play'; st.turn = nextFrom(st, p, 1); ev(st, { k: 'turn', p: st.turn }); }
    return true;
  }
  function skip(st) { if (st.phase === 'over') return false; if (st.appeal) { st.phase = st.appeal.back; st.appeal = null; } ev(st, { k: 'msg', text: st.pl[st.turn].n + '\u2019s turn was skipped.' }); st.stack = 0; st.stackV = null; endTurn(st, false); return true; }
  // admin: k = 0 give this player a card of kind `to` (e.g. 'rS', 'W4'), 1 = they draw `to` cards, 2 = take a card of kind `to` away
  function adminMove(st, p, k, to) {
    var pl = st.pl[p]; if (!pl || pl.out || st.phase === 'over') return false;
    if (k === 1) { var n = Math.max(1, Math.min(10, to | 0)); draw(st, p, n, 'admin'); ev(st, { k: 'msg', text: 'The admin made ' + pl.n + ' draw ' + n + '.' }); return true; }
    var want = String(to || '');
    var match = function (id) { var c = CARD[id]; return c.c === 'k' ? c.v === want : c.c + c.v === want; };
    if (k === 2) {
      var hi = -1; st.hands[p].some(function (id, j) { if (match(id)) { hi = j; return true; } return false; }); if (hi < 0) return false;
      var gone = st.hands[p].splice(hi, 1)[0]; st.deck.unshift(gone);
      ev(st, { k: 'msg', text: 'The admin took a card from ' + pl.n + '.' }); return true;
    }
    var di = -1; st.deck.some(function (id, j) { if (match(id)) { di = j; return true; } return false; });
    var id;
    if (di >= 0) id = st.deck.splice(di, 1)[0];
    else {
      // not in the deck: take it from someone else, or from under the pile
      var from = -1, fi = -1;
      st.hands.forEach(function (h, i) { if (from < 0 && i !== p) h.forEach(function (x, j) { if (fi < 0 && match(x)) { from = i; fi = j; } }); });
      if (from >= 0) { id = st.hands[from].splice(fi, 1)[0]; st.hands[from].push(st.deck.pop()); }
      else { var pi = -1; st.pile.slice(0, -1).forEach(function (x, j) { if (pi < 0 && match(x)) pi = j; }); if (pi < 0) return false; id = st.pile.splice(pi, 1)[0]; }
    }
    st.hands[p].push(id);
    ev(st, { k: 'draw', p: p, ids: [id], n: 1, why: 'admin', text: 'The admin gave ' + pl.n + ' a card.' });
    return true;
  }
  function adminCash(st, p, amt) { var pl = st.pl[p]; amt = amt | 0; if (!pl || !amt) return false; pl.pts = Math.max(0, pl.pts + amt); ev(st, { k: 'msg', text: 'The admin gave ' + pl.n + ' ' + amt + ' points.' }); return true; }
  function adminTurn(st, p) { if (!st.pl[p] || st.pl[p].out || st.phase === 'over') return false; st.turn = p; st.phase = 'play'; st.drawn = -1; ev(st, { k: 'turn', p: p }); return true; }
  function end(st, why) { if (st.phase === 'over') return false; st.appeal = null; ev(st, { k: 'msg', text: why || 'The game was ended.' }); over(st, -1); return true; }

  K.Onu = {
    CARD: CARD, COLS: COLS, CNAME: CNAME, DEFAULTS: DEFAULTS, cardName: cardName, points: points,
    settings: settings, newGame: newGame, apply: apply, actor: actor, playable: playable, bot: bot, view: view, wait: wait, timeout: timeout, DEFEND_MS: DEFEND_MS, VOTE_MS: VOTE_MS,
    forfeit: forfeit, skip: skip, adminMove: adminMove, adminCash: adminCash, adminTurn: adminTurn, end: end, maxPlayers: 6
  };
})();
