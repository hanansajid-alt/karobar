/* Karobar bots: return one action for the bot that must act, or null. */
(function () {
  var K = window.K, E = K.Engine, B = K.BOARD;

  function reserve(st) { return st.round < 6 ? 120 : 200; }

  // How much a property is worth to player p (completing or blocking sets raises it)
  function valueTo(st, p, sq) {
    var s = B[sq], v = s.price;
    if (s.g) {
      var grp = K.GROUP_SQ[s.g];
      var mine = grp.filter(function (q) { return E.owner(st, q) === p; }).length;
      var theirs = {};
      grp.forEach(function (q) { var o = E.owner(st, q); if (o >= 0 && o !== p) theirs[o] = (theirs[o] || 0) + 1; });
      if (mine === grp.length - 1) v *= 1.9;
      else if (mine > 0) v *= 1.3;
      for (var o in theirs) if (theirs[o] === grp.length - 1) v *= 1.5;
    } else if (s.t === 'station') v *= 1 + 0.25 * E.countType(st, p, 'station');
    return v;
  }

  function manage(st, p) {
    var pl = st.pl[p], res = reserve(st);
    // lift mortgages when rich
    var props = E.propsOf(st, p);
    for (var i = 0; i < props.length; i++) {
      var s = props[i];
      if (st.own[s].m && E.canUnmortgage(st, p, s) && pl.cash - E.unmortgageCost(s) > res * 2.5) return { t: 'unmortgage', sq: s };
    }
    // build on monopolies, cheapest step first, keep a reserve
    var best = -1;
    props.forEach(function (s) {
      if (E.canBuild(st, p, s) && pl.cash - K.GROUPS[B[s].g].house >= res) {
        if (best < 0 || st.own[s].h < st.own[best].h) best = s;
      }
    });
    if (best >= 0) return { t: 'build', sq: best };
    return null;
  }

  function raise(st, p) {
    var props = E.propsOf(st, p);
    var sell = -1;
    props.forEach(function (s) { if (E.canSell(st, p, s) && (sell < 0 || st.own[s].h > st.own[sell].h)) sell = s; });
    // mortgage non-set properties before breaking down houses
    var mort = null;
    props.forEach(function (s) {
      if (!E.canMortgage(st, p, s)) return;
      var sc = (B[s].g && E.ownsGroup(st, p, B[s].g) ? 1000 : 0) + B[s].price;
      if (!mort || sc < mort.sc) mort = { sq: s, sc: sc };
    });
    if (mort && mort.sc < 1000) return { t: 'mortgage', sq: mort.sq };
    if (sell >= 0) return { t: 'sell', sq: sell };
    if (mort) return { t: 'mortgage', sq: mort.sq };
    return null;
  }

  function missingFor(st, p) {
    // groups where p owns all but one piece, held by another player
    var out = [];
    for (var g in K.GROUP_SQ) {
      var grp = K.GROUP_SQ[g];
      var mine = grp.filter(function (q) { return E.owner(st, q) === p; }).length;
      if (mine !== grp.length - 1 || E.groupHasBuildings(st, g)) continue;
      var miss = grp.filter(function (q) { return E.owner(st, q) !== p; })[0];
      var o = E.owner(st, miss);
      if (o >= 0 && !st.pl[o].out) out.push({ g: g, sq: miss, o: o });
    }
    return out;
  }
  function maybeTrade(st, p) {
    var pl = st.pl[p];
    if (st.round < 3 || (pl.tradeAsk || 0) > st.round - 3) return null;
    var wants = missingFor(st, p);
    for (var i = 0; i < wants.length; i++) {
      var w = wants[i];
      if (st.own[w.sq].m) continue;
      pl.tradeAsk = st.round;
      // swap: something they need that I hold
      var theirs = missingFor(st, w.o).filter(function (x) { return x.o === p && !st.own[x.sq].m; })[0];
      if (theirs) {
        var diff = Math.round((K.BOARD[theirs.sq].price - K.BOARD[w.sq].price) / 10) * 10;
        if (diff > st.pl[w.o].cash || -diff > pl.cash) diff = 0;
        return { t: 'propose', to: w.o, give: { c: Math.max(0, -diff), ps: [theirs.sq] }, get: { c: Math.max(0, diff), ps: [w.sq] } };
      }
      var offer = Math.round(K.BOARD[w.sq].price * (1.8 + Math.random() * 0.6) / 10) * 10;
      if (pl.cash - offer < 150) continue;
      return { t: 'propose', to: w.o, give: { c: offer, ps: [] }, get: { c: 0, ps: [w.sq] } };
    }
    return null;
  }

  function judgeTrade(st, p, t) {
    // p receives t.give, gives t.get
    var gain = t.give.c, loss = t.get.c;
    t.give.ps.forEach(function (s) { gain += valueTo(st, p, s); });
    t.get.ps.forEach(function (s) {
      var v = B[s].price;
      // giving away a set piece to someone who completes a set is costly
      if (B[s].g) {
        var grp = K.GROUP_SQ[B[s].g];
        var theirs = grp.filter(function (q) { return E.owner(st, q) === t.from; }).length;
        if (theirs === grp.length - 1) v *= 1.6;
        if (E.ownsGroup(st, p, B[s].g)) v *= 3;
      }
      loss += v;
    });
    gain += (t.give.j || 0) * 50; loss += (t.get.j || 0) * 50;
    if (t.get.c > st.pl[p].cash) return false;
    return gain >= loss * 1.05;
  }

  function act(st, force) {
    var p = E.actor(st);
    if (p < 0 || (!st.pl[p].bot && !force)) return null;
    var pl = st.pl[p], ph = st.phase, pend = st.pend, away = !pl.bot;
    if (ph === 'auction') {
      var v = valueTo(st, p, pend.sq) * 0.95;
      var next = pend.hi + (pend.hi < 100 ? 10 : 20);
      if (next <= v && next <= pl.cash - 60) return { t: 'bid', a: next };
      return { t: 'pass' };
    }
    if (ph === 'trade') return { t: !away && judgeTrade(st, p, pend) ? 'accept' : 'reject' };
    if (ph === 'debt') {
      if (pl.cash >= pend.total) return { t: 'payDebt' };
      return raise(st, p) || { t: 'bankrupt' };
    }
    if (ph === 'buy') {
      var price = B[pend.sq].price, val = valueTo(st, p, pend.sq);
      if (pl.cash >= price && (pl.cash - price >= reserve(st) || val > price * 1.5)) return { t: 'buy' };
      if (pl.cash < price && val > price * 1.5 && E.liquidValue(st, p) - price > 300) {
        var r = raise(st, p); if (r && r.t === 'mortgage') return r;
      }
      return { t: 'decline' };
    }
    if (ph === 'bus') {
      var bestI = 2, bestS = -1;
      pend.opts.forEach(function (n, i) {
        var sq = (pl.pos + n) % 40, s = B[sq], sc = 0;
        if (K.OWNABLE.indexOf(sq) >= 0) { var o = E.owner(st, sq); sc = o < 0 ? (pl.cash > s.price ? 3 : 1) : o === p ? 2 : -E.rentFor(st, sq, 7) / 50; }
        if (s.t === 'gotojail') sc = -5;
        if (sc > bestS) { bestS = sc; bestI = i; }
      });
      return { t: 'bus', i: bestI };
    }
    if (ph === 'triple') {
      var pick = 0, pv = -1;
      K.OWNABLE.forEach(function (sq) { if (E.owner(st, sq) < 0 && B[sq].price <= pl.cash) { var vv = valueTo(st, p, sq); if (vv > pv) { pv = vv; pick = sq; } } });
      return { t: 'triple', sq: pick };
    }
    if (ph === 'roll' || ph === 'done') {
      var m = away ? null : manage(st, p); if (m) return m;
      var tr = away ? null : maybeTrade(st, p); if (tr) return tr;
      if (ph === 'done') return { t: 'end' };
      if (pl.jail) {
        if (pl.free.length) return { t: 'useFree' };
        var unowned = K.OWNABLE.filter(function (s) { return E.owner(st, s) < 0; }).length;
        if (unowned > 8 && pl.cash > 400) return { t: 'bail' };
      }
      return { t: 'roll' };
    }
    return null;
  }

  K.AI = { act: act, valueTo: valueTo };
})();
