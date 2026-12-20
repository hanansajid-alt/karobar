/* Karobar rules engine. Pure state machine: the host runs it, everyone renders its state.
   State is plain JSON so it can travel over the network. */
(function () {
  var K = window.K;
  var B = K.BOARD;

  function rng(st) { // mulberry32
    var t = (st.rs = (st.rs + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function die(st) { return 1 + Math.floor(rng(st) * 6); }
  function shuffle(st, a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng(st) * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  function range(n) { var a = []; for (var i = 0; i < n; i++) a.push(i); return a; }

  // Speed die faces: 1,2,3, R (rickshaw), R, B (bus)
  var SPEED = [1, 2, 3, 'R', 'R', 'B'];

  function newGame(settings, players, seed) {
    var hr = settings.rules || {};
    var start = hr.bigStart ? 2500 : 1500;
    var st = {
      v: 1, rs: seed | 0 || (Math.random() * 1e9) | 0,
      set: settings,
      pl: players.map(function (p, i) {
        return { n: p.name, tk: p.token, c: p.color, bot: !!p.bot, cid: p.cid || '', cash: start, pos: 0, jail: 0, jt: 0, free: [], out: 0, lap: 0 };
      }),
      own: {}, // sq -> {o: owner, h: houses(0-5), m: 0/1}
      turn: 0, round: 1, phase: 'roll', dice: null, dbl: 0,
      after: { again: 0, mr: 0 },
      pend: null, pot: 0, houses: K.HOUSES, hotels: K.HOTELS,
      decks: {}, ev: [], eid: 0, win: -1, winWhy: ''
    };
    st.decks.qismat = shuffle(st, range(K.CARDS.qismat.length));
    st.decks.khazana = shuffle(st, range(K.CARDS.khazana.length));
    // random first player
    st.turn = Math.floor(rng(st) * st.pl.length);
    ev(st, { k: 'turn', p: st.turn }, st.pl[st.turn].n + ' goes first.');
    return st;
  }

  function ev(st, e, text) {
    e.i = ++st.eid;
    if (text) e.t = text;
    st.ev.push(e);
    if (st.ev.length > 40) st.ev.splice(0, st.ev.length - 40);
  }
  function name(st, p) { return st.pl[p].n; }
  function sqName(sq) { return B[sq].name; }

  // ---------- ownership helpers ----------
  function owner(st, sq) { var o = st.own[sq]; return o ? o.o : -1; }
  function groupOf(sq) { return B[sq].g; }
  function ownsGroup(st, p, g) { return K.GROUP_SQ[g].every(function (s) { return owner(st, s) === p; }); }
  function countType(st, p, t) { return K.OWNABLE.filter(function (s) { return B[s].t === t && owner(st, s) === p; }).length; }
  function propsOf(st, p) { return K.OWNABLE.filter(function (s) { return owner(st, s) === p; }); }
  function groupHasBuildings(st, g) { return K.GROUP_SQ[g].some(function (s) { return st.own[s] && st.own[s].h > 0; }); }

  function rentFor(st, sq, diceSum, mult) {
    var o = st.own[sq]; if (!o || o.m) return 0;
    var s = B[sq];
    if (s.t === 'prop') {
      if (o.h > 0) return s.rent[o.h];
      return s.rent[0] * (ownsGroup(st, o.o, s.g) ? 2 : 1);
    }
    if (s.t === 'station') return K.STATION_RENT[countType(st, o.o, 'station')] * (mult || 1);
    if (s.t === 'util') {
      var f = mult === 10 ? 10 : (countType(st, o.o, 'util') === 2 ? 10 : 4);
      return f * (diceSum || 7);
    }
    return 0;
  }
  function housesBuilt(st, p) {
    var n = 0; propsOf(st, p).forEach(function (s) { n += st.own[s].h; }); return n;
  }
  function netWorth(st, p) {
    var pl = st.pl[p]; if (pl.out) return 0;
    var w = pl.cash;
    propsOf(st, p).forEach(function (s) {
      var o = st.own[s];
      w += o.m ? B[s].price / 2 : B[s].price;
      if (o.h) w += o.h * K.GROUPS[B[s].g].house;
    });
    return w;
  }
  // cash a player could raise by selling all buildings and mortgaging everything
  function liquidValue(st, p) {
    var v = st.pl[p].cash;
    propsOf(st, p).forEach(function (s) {
      var o = st.own[s];
      if (o.h) v += o.h * K.GROUPS[B[s].g].house / 2;
      if (!o.m) v += B[s].price / 2;
    });
    return v;
  }

  // ---------- money ----------
  function give(st, p, amt, why) {
    st.pl[p].cash += amt;
    ev(st, { k: 'cash', p: p, a: amt }, why);
  }
  /* Pay amt from p to `to` (player index, -1 bank, -2 pot/bank, 'each').
     Returns true if paid; false means the game paused in the debt phase. */
  function charge(st, p, amt, to, why, cont) {
    if (amt <= 0) return true;
    var pl = st.pl[p];
    var total = to === 'each' ? amt * others(st, p).length : amt;
    if (pl.cash >= total) { transfer(st, p, amt, to, why); return true; }
    st.pend = { k: 'debt', p: p, amt: amt, total: total, to: to, why: why, cont: cont || 'land' };
    st.phase = 'debt';
    ev(st, { k: 'debt', p: p, a: total }, name(st, p) + ' owes ' + K.fmt(total) + ' and must raise cash.');
    return false;
  }
  function others(st, p) { return st.pl.map(function (x, i) { return i; }).filter(function (i) { return i !== p && !st.pl[i].out; }); }
  function transfer(st, p, amt, to, why) {
    var pl = st.pl[p];
    if (to === 'each') {
      others(st, p).forEach(function (q) { pl.cash -= amt; st.pl[q].cash += amt; ev(st, { k: 'cash', p: q, a: amt }); });
      ev(st, { k: 'cash', p: p, a: -amt * others(st, p).length }, why);
      return;
    }
    pl.cash -= amt;
    if (to >= 0) { st.pl[to].cash += amt; ev(st, { k: 'cash', p: to, a: amt }); }
    else if (to === -2 && st.set.rules.jackpot) st.pot += amt;
    ev(st, { k: 'cash', p: p, a: -amt }, why);
  }
  // non-current players who owe money: liquidate automatically
  function autoRaise(st, p, need) {
    var pl = st.pl[p];
    var guard = 100;
    while (pl.cash < need && guard--) {
      // sell most valuable building first (keep even)
      var best = -1;
      propsOf(st, p).forEach(function (s) { if (st.own[s].h && canSell(st, p, s) && (best < 0 || st.own[s].h > st.own[best].h)) best = s; });
      if (best >= 0) { doSell(st, p, best); continue; }
      var m = -1;
      propsOf(st, p).forEach(function (s) { if (!st.own[s].m && canMortgage(st, p, s) && (m < 0 || B[s].price < B[m].price)) m = s; });
      if (m >= 0) { doMortgage(st, p, m); continue; }
      break;
    }
    return pl.cash >= need;
  }

  // ---------- movement ----------
  function moveTo(st, p, dest, opts) {
    opts = opts || {};
    var pl = st.pl[p];
    var from = pl.pos;
    var steps = opts.back ? -((from - dest + 40) % 40) : (dest - from + 40) % 40;
    if (!opts.back && steps === 0 && opts.full) steps = 40;
    pl.pos = dest;
    ev(st, { k: 'move', p: p, f: from, to: dest, s: steps, j: opts.jump ? 1 : 0 });
    if (!opts.back && !opts.jump && steps > 0 && from + steps >= 40) {
      pl.lap++;
      var pay = K.SALARY;
      if (dest === 0 && st.set.rules.doubleGo) pay *= 2;
      give(st, p, pay, name(st, p) + (dest === 0 ? ' lands on' : ' passes') + ' START and collects ' + K.fmt(pay) + '.');
    }
  }
  function sendToJail(st, p) {
    var pl = st.pl[p], from = pl.pos;
    pl.pos = K.JAIL; pl.jail = 1; pl.jt = 0;
    ev(st, { k: 'move', p: p, f: from, to: K.JAIL, s: 0, j: 1 });
    ev(st, { k: 'jail', p: p }, name(st, p) + ' goes to jail!');
    if (p === st.turn) { st.after.again = 0; st.after.mr = 0; st.dbl = 0; }
  }

  // ---------- landing ----------
  // returns false if the game paused (needs a decision), true if resolved
  function land(st, p, opts) {
    opts = opts || {};
    var pl = st.pl[p];
    var sq = pl.pos, s = B[sq];
    if (s.t === 'prop' || s.t === 'station' || s.t === 'util') {
      var o = owner(st, sq);
      if (o < 0) {
        st.phase = 'buy'; st.pend = { k: 'buy', sq: sq };
        return false;
      }
      if (o === p) return true;
      if (st.own[sq].m) { ev(st, { k: 'msg' }, sqName(sq) + ' is mortgaged, no rent.'); return true; }
      if (st.pl[o].jail && st.set.rules.jailRent) { ev(st, { k: 'msg' }, name(st, o) + ' is in jail and cannot collect rent.'); return true; }
      var sum = st.dice ? st.dice[0] + st.dice[1] : 7;
      if (opts.mult === 10 && s.t === 'util') sum = opts.roll || sum;
      var r = rentFor(st, sq, sum, opts.mult);
      ev(st, { k: 'rent', p: p, o: o, sq: sq, a: r });
      return charge(st, p, r, o, name(st, p) + ' pays ' + K.fmt(r) + ' rent to ' + name(st, o) + ' for ' + sqName(sq) + '.');
    }
    if (s.t === 'tax') return charge(st, p, s.amt, -2, name(st, p) + ' pays ' + s.name + ' of ' + K.fmt(s.amt) + '.');
    if (s.t === 'gotojail') { sendToJail(st, p); return true; }
    if (s.t === 'dhaba') {
      if (st.set.rules.jackpot && st.pot > 0) { var pot = st.pot; st.pot = 0; give(st, p, pot, name(st, p) + ' wins the Chai Dhaba jackpot: ' + K.fmt(pot) + '!'); }
      return true;
    }
    if (s.t === 'qismat' || s.t === 'khazana') return drawCard(st, p, s.t);
    return true;
  }

  function drawCard(st, p, deck) {
    var d = st.decks[deck];
    var id = d.shift();
    var c = K.CARDS[deck][id];
    ev(st, { k: 'card', p: p, d: deck, c: id }, name(st, p) + ' draws ' + (deck === 'qismat' ? 'Qismat' : 'Khazana') + ': \u201c' + c.text + '\u201d');
    if (c.e.free) { st.pl[p].free.push(deck + ':' + id); return true; }
    d.push(id);
    var e = c.e, pl = st.pl[p];
    if (e.cash > 0) { give(st, p, e.cash); return true; }
    if (e.cash < 0) return charge(st, p, -e.cash, -2, name(st, p) + ' pays ' + K.fmt(-e.cash) + '.');
    if (e.each > 0) {
      others(st, p).forEach(function (q) {
        if (st.pl[q].cash < e.each) autoRaise(st, q, e.each);
        if (st.pl[q].cash >= e.each) transfer(st, q, e.each, p, name(st, q) + ' pays ' + name(st, p) + ' ' + K.fmt(e.each) + '.');
        else bankrupt(st, q, p);
      });
      return true;
    }
    if (e.each < 0) return charge(st, p, -e.each, 'each', name(st, p) + ' pays every player ' + K.fmt(-e.each) + '.');
    if (e.jail) { sendToJail(st, p); return true; }
    if (e.repair) {
      var h = 0, ht = 0;
      propsOf(st, p).forEach(function (s) { var n = st.own[s].h; if (n === 5) ht++; else h += n; });
      var amt = h * e.repair[0] + ht * e.repair[1];
      if (!amt) { ev(st, { k: 'msg' }, name(st, p) + ' has no buildings. Nothing to pay.'); return true; }
      return charge(st, p, amt, -2, name(st, p) + ' pays ' + K.fmt(amt) + ' for repairs.');
    }
    if (e.go !== undefined) { moveTo(st, p, e.go, { full: e.go === 0 }); return land(st, p); }
    if (e.back) { moveTo(st, p, (pl.pos - e.back + 40) % 40, { back: 1 }); return land(st, p); }
    if (e.near) {
      var pos = pl.pos;
      for (var i = 1; i <= 40; i++) { var q = (pos + i) % 40; if (B[q].t === e.near) { pos = q; break; } }
      moveTo(st, p, pos);
      if (e.near === 'station') return land(st, p, { mult: 2 });
      var roll = die(st) + die(st);
      if (owner(st, pos) >= 0 && owner(st, pos) !== p) ev(st, { k: 'msg' }, name(st, p) + ' rolls ' + roll + ' for the utility bill.');
      return land(st, p, { mult: 10, roll: roll });
    }
    return true;
  }

  // ---------- turn flow ----------
  function afterLand(st) {
    var p = st.turn, pl = st.pl[p];
    if (pl.out) return nextTurn(st);
    if (st.after.mr && !pl.jail) {
      st.after.mr = 0;
      var dest = -1;
      for (var i = 1; i < 40; i++) { var q = (pl.pos + i) % 40; if (K.OWNABLE.indexOf(q) >= 0 && owner(st, q) < 0) { dest = q; break; } }
      if (dest < 0) for (i = 1; i < 40; i++) { q = (pl.pos + i) % 40; var o = owner(st, q); if (o >= 0 && o !== p && !st.own[q].m) { dest = q; break; } }
      if (dest >= 0) {
        ev(st, { k: 'msg' }, 'Rickshaw! ' + name(st, p) + ' rides on to ' + sqName(dest) + '.');
        moveTo(st, p, dest);
        if (!land(st, p)) return;
      }
    }
    checkWin(st);
    if (st.phase === 'over') return;
    st.pend = null;
    st.phase = st.after.again && !pl.jail ? 'roll' : 'done';
    if (st.phase === 'roll') ev(st, { k: 'msg' }, name(st, p) + ' rolled doubles and goes again.');
  }

  function nextTurn(st) {
    checkWin(st);
    if (st.phase === 'over') return;
    var n = st.pl.length, t = st.turn;
    for (var i = 1; i <= n; i++) {
      var q = (t + i) % n;
      if (!st.pl[q].out) {
        if (q <= t) { st.round++; ev(st, { k: 'round', r: st.round }); }
        st.turn = q; break;
      }
    }
    st.dbl = 0; st.dice = null; st.after = { again: 0, mr: 0 }; st.pend = null; st.phase = 'roll';
    if (st.set.turnLimit && st.round > st.set.turnLimit) { endByWorth(st, 'The round limit was reached.'); return; }
    ev(st, { k: 'turn', p: st.turn }, 'It\u2019s ' + name(st, st.turn) + '\u2019s turn.');
  }

  function endByWorth(st, why) {
    var best = -1, bw = -1;
    st.pl.forEach(function (pl, i) { if (!pl.out) { var w = netWorth(st, i); if (w > bw) { bw = w; best = i; } } });
    win(st, best, why + ' ' + name(st, best) + ' is richest with ' + K.fmt(bw) + '.');
  }
  function win(st, p, why) {
    st.phase = 'over'; st.win = p; st.winWhy = why; st.pend = null;
    ev(st, { k: 'win', p: p }, why);
  }
  function checkWin(st) {
    if (st.phase === 'over') return;
    var alive = st.pl.filter(function (p) { return !p.out; });
    if (alive.length === 1) { var w = st.pl.indexOf(alive[0]); win(st, w, name(st, w) + ' is the last tycoon standing!'); return; }
    var m = st.set.mode, tg = st.set.target;
    if (m === 'classic') return;
    for (var i = 0; i < st.pl.length; i++) {
      var pl = st.pl[i]; if (pl.out) continue;
      if (m === 'tycoon' && pl.cash >= tg) return win(st, i, name(st, i) + ' reached ' + K.fmt(tg) + ' in cash!');
      if (m === 'baron' && propsOf(st, i).length >= tg) return win(st, i, name(st, i) + ' owns ' + tg + ' properties!');
      if (m === 'architect' && housesBuilt(st, i) >= tg) return win(st, i, name(st, i) + ' built ' + tg + ' houses!');
    }
  }

  function bankrupt(st, p, to) {
    var pl = st.pl[p];
    if (pl.out) return;
    // sell all buildings back to bank
    propsOf(st, p).forEach(function (s) {
      var o = st.own[s];
      if (o.h) { var v = o.h * K.GROUPS[B[s].g].house / 2; pl.cash += v; if (o.h === 5) { st.hotels++; } else st.houses += o.h; o.h = 0; }
    });
    var cash = Math.max(0, pl.cash);
    if (to >= 0) {
      st.pl[to].cash += cash;
      propsOf(st, p).forEach(function (s) { st.own[s].o = to; });
      pl.free.forEach(function (f) { st.pl[to].free.push(f); });
      ev(st, { k: 'bankrupt', p: p, to: to }, name(st, p) + ' is bankrupt! Everything goes to ' + name(st, to) + '.');
    } else {
      propsOf(st, p).forEach(function (s) { delete st.own[s]; });
      pl.free.forEach(function (f) { var a = f.split(':'); st.decks[a[0]].push(+a[1]); });
      ev(st, { k: 'bankrupt', p: p, to: -1 }, name(st, p) + ' is bankrupt! Their properties return to the bank.');
    }
    pl.free = []; pl.cash = 0; pl.out = 1; pl.jail = 0;
  }

  // ---------- building / mortgage ----------
  function evenOK(st) { return !st.set.rules.evenOff; }
  function canBuild(st, p, sq) {
    var s = B[sq], o = st.own[sq];
    if (!o || o.o !== p || s.t !== 'prop' || o.h >= 5) return false;
    if (!ownsGroup(st, p, s.g)) return false;
    var grp = K.GROUP_SQ[s.g];
    if (grp.some(function (q) { return st.own[q].m; })) return false;
    if (evenOK(st) && grp.some(function (q) { return st.own[q].h < o.h; })) return false;
    if (st.pl[p].cash < K.GROUPS[s.g].house) return false;
    if (o.h === 4 ? st.hotels < 1 : st.houses < 1) return false;
    return true;
  }
  function canSell(st, p, sq) {
    var s = B[sq], o = st.own[sq];
    if (!o || o.o !== p || !o.h) return false;
    if (evenOK(st) && K.GROUP_SQ[s.g].some(function (q) { return st.own[q].h > o.h; })) return false;
    return true;
  }
  function canMortgage(st, p, sq) {
    var o = st.own[sq];
    if (!o || o.o !== p || o.m) return false;
    if (B[sq].g && groupHasBuildings(st, B[sq].g)) return false;
    return true;
  }
  function unmortgageCost(sq) { return Math.ceil(B[sq].price / 2 * 1.1); }
  function canUnmortgage(st, p, sq) {
    var o = st.own[sq];
    return !!(o && o.o === p && o.m && st.pl[p].cash >= unmortgageCost(sq));
  }
  function doBuild(st, p, sq) {
    var o = st.own[sq], cost = K.GROUPS[B[sq].g].house;
    st.pl[p].cash -= cost;
    if (o.h === 4) { st.hotels--; st.houses += 4; } else st.houses--;
    o.h++;
    ev(st, { k: 'build', p: p, sq: sq, h: o.h }, name(st, p) + ' builds ' + (o.h === 5 ? 'a hotel' : 'a house') + ' on ' + sqName(sq) + ' (' + K.fmt(cost) + ').');
  }
  function doSell(st, p, sq) {
    var o = st.own[sq], v = K.GROUPS[B[sq].g].house / 2;
    if (o.h === 5) { st.hotels++; st.houses = Math.max(0, st.houses - 4); } else st.houses++;
    o.h--;
    st.pl[p].cash += v;
    ev(st, { k: 'build', p: p, sq: sq, h: o.h }, name(st, p) + ' sells a building on ' + sqName(sq) + ' for ' + K.fmt(v) + '.');
  }
  function doMortgage(st, p, sq) {
    st.own[sq].m = 1; st.pl[p].cash += B[sq].price / 2;
    ev(st, { k: 'mort', p: p, sq: sq, m: 1 }, name(st, p) + ' mortgages ' + sqName(sq) + ' for ' + K.fmt(B[sq].price / 2) + '.');
  }
  function doUnmortgage(st, p, sq) {
    var c = unmortgageCost(sq);
    st.own[sq].m = 0; st.pl[p].cash -= c;
    ev(st, { k: 'mort', p: p, sq: sq, m: 0 }, name(st, p) + ' lifts the mortgage on ' + sqName(sq) + ' for ' + K.fmt(c) + '.');
  }

  // ---------- auction ----------
  function startAuction(st, sq) {
    var order = [];
    for (var i = 0; i < st.pl.length; i++) { var q = (st.turn + i) % st.pl.length; if (!st.pl[q].out) order.push(q); }
    st.phase = 'auction';
    st.pend = { k: 'auction', sq: sq, hi: 0, lead: -1, order: order, out: [], cur: order[0] };
    ev(st, { k: 'auction', sq: sq }, sqName(sq) + ' goes up for auction!');
  }
  function auctionStep(st) {
    var a = st.pend;
    var active = a.order.filter(function (q) { return a.out.indexOf(q) < 0 && q !== a.lead && !st.pl[q].out; });
    if (!active.length) {
      if (a.lead >= 0) {
        st.pl[a.lead].cash -= a.hi;
        st.own[a.sq] = { o: a.lead, h: 0, m: 0 };
        ev(st, { k: 'buy', p: a.lead, sq: a.sq, a: a.hi }, name(st, a.lead) + ' wins ' + sqName(a.sq) + ' at auction for ' + K.fmt(a.hi) + '.');
        ev(st, { k: 'cash', p: a.lead, a: -a.hi });
      } else ev(st, { k: 'msg' }, 'Nobody bid. ' + sqName(a.sq) + ' stays with the bank.');
      st.pend = null;
      afterLand(st);
      return;
    }
    // next bidder after current in cyclic order
    var idx = a.order.indexOf(a.cur);
    for (var i = 1; i <= a.order.length; i++) {
      var q = a.order[(idx + i) % a.order.length];
      if (active.indexOf(q) >= 0) { a.cur = q; return; }
    }
  }

  // ---------- trades ----------
  function validTradeSide(st, p, side) {
    if (side.c < 0 || side.c > st.pl[p].cash) return false;
    for (var i = 0; i < side.ps.length; i++) {
      var s = side.ps[i];
      if (owner(st, s) !== p) return false;
      if (B[s].g && groupHasBuildings(st, B[s].g)) return false;
    }
    if ((side.j || 0) > st.pl[p].free.length) return false;
    return true;
  }
  function execTrade(st, t) {
    function move(from, to, side) {
      st.pl[from].cash -= side.c; st.pl[to].cash += side.c;
      side.ps.forEach(function (s) { st.own[s].o = to; });
      for (var i = 0; i < (side.j || 0); i++) st.pl[to].free.push(st.pl[from].free.pop());
    }
    move(t.from, t.to, t.give); move(t.to, t.from, t.get);
    ev(st, { k: 'trade', a: t.from, b: t.to, ok: 1, ps: t.give.ps.concat(t.get.ps) }, name(st, t.to) + ' accepts the trade from ' + name(st, t.from) + '.');
  }

  // ---------- actions ----------
  // Who must act right now (for UI and bots)
  function actor(st) {
    if (st.phase === 'over') return -1;
    if (st.phase === 'auction') return st.pend.cur;
    if (st.phase === 'trade') return st.pend.to;
    return st.turn;
  }
  var MANAGE_PHASES = ['roll', 'done', 'buy', 'debt'];

  function apply(st, p, a) {
    if (st.phase === 'over') return err('The game is over.');
    if (p < 0 || p >= st.pl.length || st.pl[p].out) return err('Not a player.');
    var pl = st.pl[p], isTurn = p === st.turn, ph = st.phase;
    switch (a.t) {
      case 'roll': {
        if (!isTurn || ph !== 'roll') return err('You cannot roll now.');
        var d1 = die(st), d2 = die(st);
        if (a.cheat) { d1 = a.cheat[0]; d2 = a.cheat[1]; }
        var useSpeed = st.set.speed && pl.lap > 0 && !pl.jail;
        var sp = useSpeed ? SPEED[Math.floor(rng(st) * 6)] : null;
        if (a.cheat && a.cheat[2] !== undefined) sp = a.cheat[2];
        st.dice = sp !== null ? [d1, d2, sp] : [d1, d2];
        ev(st, { k: 'roll', p: p, d: st.dice }, name(st, p) + ' rolls ' + d1 + ' + ' + d2 + (sp !== null ? ' and the speed die shows ' + (sp === 'R' ? 'Rickshaw' : sp === 'B' ? 'Bus' : sp) : '') + '.');
        var dbl = d1 === d2;
        if (pl.jail) {
          if (dbl) {
            pl.jail = 0; pl.jt = 0;
            ev(st, { k: 'msg' }, name(st, p) + ' rolls doubles and walks out of jail.');
            st.after = { again: 0, mr: 0 };
            moveTo(st, p, (pl.pos + d1 + d2) % 40);
            if (land(st, p)) afterLand(st);
            return ok();
          }
          pl.jt++;
          if (pl.jt >= 3) {
            ev(st, { k: 'msg' }, 'Third try in jail. ' + name(st, p) + ' must pay bail.');
            st.after = { again: 0, mr: 0 };
            if (!charge(st, p, K.BAIL, -2, name(st, p) + ' pays ' + K.fmt(K.BAIL) + ' bail.', 'jailmove')) return ok();
            leaveJailAndMove(st, p);
            return ok();
          }
          ev(st, { k: 'msg' }, name(st, p) + ' stays in jail.');
          st.phase = 'done';
          return ok();
        }
        if (dbl) st.dbl++;
        if (st.dbl >= 3) { ev(st, { k: 'msg' }, 'Three doubles in a row. Speeding!'); sendToJail(st, p); st.phase = 'done'; return ok(); }
        st.after = { again: dbl ? 1 : 0, mr: 0 };
        if (sp !== null && typeof sp === 'number' && d1 === d2 && d2 === sp) {
          st.after.again = 0;
          st.phase = 'triple'; st.pend = { k: 'triple' };
          ev(st, { k: 'msg' }, 'Triples! ' + name(st, p) + ' may move to any space.');
          return ok();
        }
        if (sp === 'B') {
          st.phase = 'bus'; st.pend = { k: 'bus', opts: [d1, d2, d1 + d2] };
          return ok();
        }
        var steps = d1 + d2 + (typeof sp === 'number' ? sp : 0);
        if (sp === 'R') st.after.mr = 1;
        moveTo(st, p, (pl.pos + steps) % 40);
        if (land(st, p)) afterLand(st);
        return ok();
      }
      case 'bus': {
        if (!isTurn || ph !== 'bus') return err('Not now.');
        var n = st.pend.opts[a.i]; if (!n) return err('Bad choice.');
        st.pend = null;
        moveTo(st, p, (pl.pos + n) % 40);
        if (land(st, p)) afterLand(st);
        return ok();
      }
      case 'triple': {
        if (!isTurn || ph !== 'triple') return err('Not now.');
        var to = a.sq | 0; if (to < 0 || to > 39) return err('Bad square.');
        st.pend = null;
        moveTo(st, p, to);
        if (land(st, p)) afterLand(st);
        return ok();
      }
      case 'bail': {
        if (!isTurn || ph !== 'roll' || !pl.jail) return err('Not in jail.');
        if (pl.cash < K.BAIL) return err('Not enough cash.');
        transfer(st, p, K.BAIL, -2, name(st, p) + ' pays ' + K.fmt(K.BAIL) + ' bail.');
        pl.jail = 0; pl.jt = 0;
        return ok();
      }
      case 'useFree': {
        if (!isTurn || ph !== 'roll' || !pl.jail || !pl.free.length) return err('No card.');
        var f = pl.free.shift().split(':');
        st.decks[f[0]].push(+f[1]);
        pl.jail = 0; pl.jt = 0;
        ev(st, { k: 'msg' }, name(st, p) + ' uses a Get Out of Jail Free card.');
        return ok();
      }
      case 'buy': {
        if (!isTurn || ph !== 'buy') return err('Nothing to buy.');
        var sq = st.pend.sq, price = B[sq].price;
        if (pl.cash < price) return err('Not enough cash. Mortgage or sell to raise money, or auction it.');
        pl.cash -= price;
        st.own[sq] = { o: p, h: 0, m: 0 };
        ev(st, { k: 'buy', p: p, sq: sq, a: price }, name(st, p) + ' buys ' + sqName(sq) + ' for ' + K.fmt(price) + '.');
        ev(st, { k: 'cash', p: p, a: -price });
        st.pend = null;
        afterLand(st);
        return ok();
      }
      case 'decline': {
        if (!isTurn || ph !== 'buy') return err('Nothing to decline.');
        var dsq = st.pend.sq;
        if (st.set.rules.noAuction) { ev(st, { k: 'msg' }, name(st, p) + ' passes on ' + sqName(dsq) + '.'); st.pend = null; afterLand(st); return ok(); }
        startAuction(st, dsq);
        return ok();
      }
      case 'skip': {
        if (!isTurn || ph !== 'buy') return err('Nothing to skip.');
        ev(st, { k: 'msg' }, name(st, p) + ' doesn\u2019t buy ' + sqName(st.pend.sq) + '.');
        st.pend = null;
        afterLand(st);
        if (st.phase === 'done') nextTurn(st);
        return ok();
      }
      case 'bid': {
        if (ph !== 'auction' || st.pend.cur !== p) return err('Not your bid.');
        var amt = Math.floor(a.a);
        if (!(amt > st.pend.hi)) return err('Bid must beat ' + K.fmt(st.pend.hi) + '.');
        if (amt > pl.cash) return err('You only have ' + K.fmt(pl.cash) + '.');
        st.pend.hi = amt; st.pend.lead = p;
        ev(st, { k: 'bid', p: p, a: amt }, name(st, p) + ' bids ' + K.fmt(amt) + '.');
        auctionStep(st);
        return ok();
      }
      case 'pass': {
        if (ph !== 'auction' || st.pend.cur !== p) return err('Not your bid.');
        st.pend.out.push(p);
        ev(st, { k: 'bid', p: p, a: 0 }, name(st, p) + ' drops out.');
        auctionStep(st);
        return ok();
      }
      case 'build': case 'sell': case 'mortgage': case 'unmortgage': {
        if (!isTurn || MANAGE_PHASES.indexOf(ph) < 0) return err('You can manage property on your own turn.');
        var s2 = a.sq;
        if (a.t === 'build') { if (ph === 'debt' || !canBuild(st, p, s2)) return err('You cannot build there.'); doBuild(st, p, s2); }
        if (a.t === 'sell') { if (!canSell(st, p, s2)) return err('You cannot sell there.'); doSell(st, p, s2); }
        if (a.t === 'mortgage') { if (!canMortgage(st, p, s2)) return err('Sell the buildings in this colour set first.'); doMortgage(st, p, s2); }
        if (a.t === 'unmortgage') { if (ph === 'debt' || !canUnmortgage(st, p, s2)) return err('You cannot lift that mortgage.'); doUnmortgage(st, p, s2); }
        checkWin(st);
        return ok();
      }
      case 'payDebt': {
        if (ph !== 'debt' || st.pend.p !== p) return err('No debt.');
        var d = st.pend;
        if (pl.cash < d.total) return err('Still ' + K.fmt(d.total - pl.cash) + ' short.');
        transfer(st, p, d.amt, d.to, d.why);
        st.pend = null; st.phase = 'roll';
        if (d.cont === 'jailmove') leaveJailAndMove(st, p);
        else afterLand(st);
        return ok();
      }
      case 'bankrupt': {
        if (ph !== 'debt' || st.pend.p !== p) return err('You can only declare bankruptcy when you cannot pay.');
        var to2 = st.pend.to;
        bankrupt(st, p, typeof to2 === 'number' && to2 >= 0 ? to2 : -1);
        st.pend = null;
        nextTurn(st);
        return ok();
      }
      case 'end': {
        if (!isTurn || ph !== 'done') return err('Finish your move first.');
        nextTurn(st);
        return ok();
      }
      case 'propose': {
        if (!isTurn || ['roll', 'done'].indexOf(ph) < 0) return err('Propose trades on your turn, before rolling or after moving.');
        var t = { k: 'trade', from: p, to: a.to | 0, give: norm(a.give), get: norm(a.get), back: ph };
        if (t.to === p || !st.pl[t.to] || st.pl[t.to].out) return err('Pick another player.');
        if (!t.give.ps.length && !t.get.ps.length && !t.give.j && !t.get.j) return err('A trade must include a property or card.');
        if (!validTradeSide(st, p, t.give)) return err('You cannot offer that.');
        if (!validTradeSide(st, t.to, t.get)) return err('They cannot give that.');
        st.pend = t; st.phase = 'trade';
        ev(st, { k: 'offer', a: p, b: t.to }, name(st, p) + ' offers ' + name(st, t.to) + ' a trade.');
        return ok();
      }
      case 'accept': case 'reject': case 'cancel': {
        if (ph !== 'trade') return err('No trade.');
        var tr = st.pend;
        if (a.t === 'cancel' ? p !== tr.from : p !== tr.to) return err('Not yours to answer.');
        if (a.t === 'accept') {
          if (!validTradeSide(st, tr.from, tr.give) || !validTradeSide(st, tr.to, tr.get)) return err('This trade is no longer possible.');
          execTrade(st, tr);
        } else ev(st, { k: 'trade', a: tr.from, b: tr.to, ok: 0 }, a.t === 'reject' ? name(st, tr.to) + ' rejects the trade.' : name(st, p) + ' withdraws the offer.');
        st.phase = tr.back; st.pend = null;
        checkWin(st);
        return ok();
      }
    }
    return err('Unknown action.');
  }
  // A player leaves mid-game (for example, didn't reconnect in time): property goes back to the bank,
  // and anything waiting on them (their turn, a bid, a trade) moves on.
  function forfeit(st, p, why) {
    var pl = st.pl[p];
    if (!pl || pl.out || st.phase === 'over') return false;
    if (st.phase === 'trade' && (st.pend.from === p || st.pend.to === p)) {
      ev(st, { k: 'trade', a: st.pend.from, b: st.pend.to, ok: 0 }, 'The trade offer is cancelled.');
      st.phase = st.pend.back; st.pend = null;
    }
    var inAuction = st.phase === 'auction';
    if (inAuction) {
      var a = st.pend;
      if (a.out.indexOf(p) < 0) a.out.push(p);
      if (a.lead === p) { a.lead = -1; a.hi = 0; }
    }
    ev(st, { k: 'msg' }, why || (name(st, p) + ' left the game.'));
    bankrupt(st, p, -1);
    if (inAuction) { if (st.pend.cur === p || st.pend.order.every(function (q) { return st.pl[q].out || st.pend.out.indexOf(q) >= 0 || q === st.pend.lead; })) auctionStep(st); }
    else if (st.turn === p) { st.pend = null; nextTurn(st); return true; }
    checkWin(st);
    return true;
  }
  function leaveJailAndMove(st, p) {
    var pl = st.pl[p];
    pl.jail = 0; pl.jt = 0;
    moveTo(st, p, (pl.pos + st.dice[0] + st.dice[1]) % 40);
    if (land(st, p)) afterLand(st);
  }
  function norm(side) {
    side = side || {};
    return { c: Math.max(0, Math.floor(side.c || 0)), ps: (side.ps || []).map(Number), j: side.j | 0 };
  }
  function ok() { return { ok: true }; }
  function err(m) { return { ok: false, err: m }; }

  // admin tools
  function adminEnd(st, why) { if (st.phase === 'over') return false; endByWorth(st, why || 'The admin ended the game.'); return true; }
  function adminCash(st, p, amt) {
    var pl = st.pl[p]; amt = Math.round(+amt || 0); if (!pl || pl.out || st.phase === 'over' || !amt) return false;
    pl.cash = Math.max(0, pl.cash + Math.max(-1000000, Math.min(1000000, amt)));
    ev(st, { k: 'msg' }, name(st, p) + (amt > 0 ? ' received ' + K.fmt(amt) : ' lost ' + K.fmt(-amt)) + ' from the admin.');
    checkWin(st); return true;
  }
  K.Engine = {
    adminEnd: adminEnd, adminCash: adminCash, newGame: newGame, apply: apply, forfeit: forfeit, actor: actor, rentFor: rentFor, netWorth: netWorth, liquidValue: liquidValue,
    owner: owner, ownsGroup: ownsGroup, propsOf: propsOf, canBuild: canBuild, canSell: canSell,
    canMortgage: canMortgage, canUnmortgage: canUnmortgage, unmortgageCost: unmortgageCost,
    housesBuilt: housesBuilt, groupHasBuildings: groupHasBuildings, countType: countType, SPEED: SPEED
  };
})();
