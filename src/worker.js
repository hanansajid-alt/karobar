/* Karobar on Cloudflare: one Durable Object per room holds that game's state and runs the rules and bots.
   The page and its files are served as static assets from ./public. */
import './shim.js';
import '../public/js/data.js';
import '../public/js/engine.js';
import '../public/js/ai.js';
import { DurableObject } from 'cloudflare:workers';

const K = globalThis.K, E = K.Engine, AI = K.AI;
const BOT_NAMES = ['Ali', 'Sana', 'Bilal', 'Hira', 'Zain', 'Ayesha'];
const GRACE_MS = 120000; // a player who drops out has 2 minutes to come back
const IDLE_ROOM_MS = 1000 * 60 * 60 * 24 * 3; // forget rooms nobody has touched for 3 days

function makeCode() { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; const r = crypto.getRandomValues(new Uint8Array(5)); for (const x of r) s += a[x % a.length]; return s; }
function clean(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n); }
function validSettings(s) {
  s = s || {};
  const mode = K.MODES[s.mode] ? s.mode : 'classic';
  const rules = {};
  Object.keys(K.HOUSE_RULES).forEach(k => { if (s.rules && s.rules[k]) rules[k] = 1; });
  const target = K.MODES[mode].target ? Math.max(1, Math.min(100000, Math.floor(+s.target || K.MODES[mode].target))) : 0;
  return { mode, target, speed: !!s.speed, turnLimit: [0, 15, 25, 40].includes(+s.turnLimit) ? +s.turnLimit : 0, rules };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/api/new' && req.method === 'POST') return Response.json({ code: makeCode() });
    if (url.pathname === '/healthz') return Response.json({ ok: true });
    if (url.pathname === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      const code = clean(url.searchParams.get('room'), 5).toUpperCase();
      if (!/^[A-Z0-9]{5}$/.test(code)) return new Response('Bad room code', { status: 400 });
      return env.ROOMS.getByName(code).fetch(req);
    }
    return env.ASSETS.fetch(req);
  }
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = null;
    this.alarmAt = 0;
    this.grace = +(env && env.GRACE_MS) || GRACE_MS;
    // answer keep-alive pings without waking the room up
    try { ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); } catch (e) { }
    ctx.blockConcurrencyWhile(async () => { try { this.room = (await ctx.storage.get('room')) || null; } catch (e) { console.error('load failed', e && e.message); this.room = null; } });
  }

  // ---------- helpers ----------
  // Saving can fail (for example when the free plan's daily write limit is used up). The game must keep going anyway.
  async save() {
    if (!this.room) return;
    this.room.lastActivity = Date.now();
    try { await this.ctx.storage.put('room', this.room); this.saveErr = 0; }
    catch (e) { if (!this.saveErr) console.error('save failed:', e && e.message); this.saveErr = Date.now(); }
  }
  async setAlarmAt(when) {
    if (this.alarmAt && Math.abs(this.alarmAt - when) < 1000) return; // already set: don't spend a write
    this.alarmAt = when;
    try { await this.ctx.storage.setAlarm(when); } catch (e) { console.error('alarm failed:', e && e.message); this.alarmAt = 0; }
  }
  humansOnline() { return this.room.seats.some(s => !s.bot && this.sockets(s.pid).length > 0); }
  // open connections (a connection that is closing right now no longer counts)
  sockets(pid) { const l = pid ? this.ctx.getWebSockets(pid) : this.ctx.getWebSockets(); return this.closing ? l.filter(w => w !== this.closing) : l; }
  online(seat) { return seat.bot || this.sockets(seat.pid).length > 0; }
  send(ws, e, d) { try { ws.send(JSON.stringify({ e, d })); } catch (x) { } }
  broadcast(e, d) { const msg = JSON.stringify({ e, d }); for (const ws of this.sockets()) { const a = ws.deserializeAttachment() || {}; if (a.joined) try { ws.send(msg); } catch (x) { } } }
  lobbyView() {
    const r = this.room;
    return { code: r.code, host: r.host, started: !!r.st, settings: r.settings, seats: r.seats.map(s => ({ pid: s.pid, name: s.name, token: s.token, bot: s.bot, online: this.online(s) })) };
  }
  sendLobby() { this.broadcast('lobby', this.lobbyView()); }
  voiceList() {
    const m = {};
    for (const ws of this.sockets()) {
      const a = ws.deserializeAttachment() || {};
      if (!a.joined || !a.voice) continue;
      const v = m[a.pid] || (m[a.pid] = { pid: a.pid, mic: false, spk: false });
      v.mic = v.mic || !!a.mic; v.spk = v.spk || !!a.spk;
    }
    return Object.values(m);
  }
  broadcastVoice() { this.broadcast('voice', this.voiceList()); }
  away() { return this.room.seats.map(s => !s.bot && this.sockets(s.pid).length === 0); }
  // milliseconds left for each disconnected player to rejoin (0 = connected, a bot, or already out)
  awayLeft() {
    const r = this.room, now = Date.now();
    return r.seats.map((s, i) => (!s.bot && s.offSince && this.sockets(s.pid).length === 0 && r.st && r.st.pl[i] && !r.st.pl[i].out) ? Math.max(0, s.offSince + this.grace - now) : 0);
  }
  async sendState() {
    const r = this.room; if (!r.st) return;
    r.stateAt = Date.now();
    this.broadcast('state', { st: r.st, away: this.away(), awayLeft: this.awayLeft(), gid: r.gid });
    await this.save();
    await this.schedule();
  }
  freeToken(want) {
    const used = this.room.seats.map(s => s.token);
    if (want >= 0 && want < 6 && !used.includes(want)) return want;
    return [0, 1, 2, 3, 4, 5].find(t => !used.includes(t));
  }

  // ---------- automatic play via alarms ----------
  // When should the server next act by itself? A bot's move, or removing a player whose 2 minutes ran out.
  // Nothing happens while nobody is connected, so empty rooms cost nothing.
  autoDue() {
    const r = this.room, st = r && r.st;
    if (!st || st.phase === 'over' || !this.humansOnline()) return null;
    let due = null;
    r.seats.forEach((s, i) => {
      if (s.bot || !s.offSince || st.pl[i].out || this.sockets(s.pid).length) return;
      const t = s.offSince + this.grace;
      if (due === null || t < due) due = t;
    });
    const a = E.actor(st);
    if (a >= 0 && st.pl[a].bot) {
      const humans = r.seats.filter(s => !s.bot && this.sockets(s.pid).length > 0);
      const allIdle = humans.every(s => (s.idle || 0) >= st.eid);
      const t = allIdle ? Math.max(Date.now() + 50, (r.stateAt || 0) + 650) : (r.stateAt || Date.now()) + 15000;
      if (due === null || t < due) due = t;
    }
    return due;
  }
  // do whatever is due now
  async tick() {
    const r = this.room, st = r && r.st;
    if (!st || st.phase === 'over' || !this.humansOnline()) return;
    const now = Date.now();
    let changed = false;
    r.seats.forEach((s, i) => {
      if (s.bot || !s.offSince || st.pl[i].out || this.sockets(s.pid).length) return;
      if (now >= s.offSince + this.grace) {
        changed = E.forfeit(st, i, s.name + ' didn\u2019t come back within 2 minutes and leaves the game. Their property goes back to the bank.') || changed;
      }
    });
    if (changed) { await this.sendState(); return; }
    const due = this.autoDue();
    if (due && due <= now + 100) { const a = E.actor(st); if (a >= 0 && st.pl[a].bot) return this.autoAct(); }
  }
  async schedule() {
    if (!this.room) return;
    const due = this.autoDue();
    await this.setAlarmAt(due || Date.now() + IDLE_ROOM_MS);
  }
  async alarm() {
    this.alarmAt = 0;
    const r = this.room; if (!r) return;
    if (Date.now() - (r.lastActivity || 0) > IDLE_ROOM_MS && this.sockets().length === 0) { try { await this.ctx.storage.deleteAll(); } catch (e) { } this.room = null; return; }
    await this.tick();
    return this.schedule();
  }
  async autoAct() {
    const st = this.room.st;
    const who = E.actor(st); if (who < 0) return;
    let res = { ok: false };
    const act = AI.act(st);
    if (act) res = E.apply(st, who, act);
    const fallbacks = [{ t: 'end' }, { t: 'roll' }, { t: 'decline' }, { t: 'pass' }, { t: 'reject' }, { t: 'payDebt' }, { t: 'bankrupt' }, { t: 'bus', i: 2 }, { t: 'triple', sq: 0 }, { t: 'cancel' }];
    for (let i = 0; i < fallbacks.length && !res.ok; i++) res = E.apply(st, who, fallbacks[i]);
    await this.sendState();
  }

  // ---------- connections ----------
  async fetch(req) {
    const url = new URL(req.url);
    const pid = clean(url.searchParams.get('pid'), 24);
    if (!pid) return new Response('Missing player id', { status: 400 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [pid]);
    pair[1].serializeAttachment({ pid, code: clean(url.searchParams.get('room'), 5).toUpperCase(), joined: false, n: 0, t: Date.now() });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws, raw) {
    if (raw === 'ping') { try { ws.send('pong'); } catch (x) { } return; }
    let m; try { m = JSON.parse(raw); } catch (x) { return; }
    try { await this.handle(ws, m); }
    catch (e) {
      console.error('message failed:', m && m.e, e && e.stack || e);
      if (m && m.id) try { ws.send(JSON.stringify({ e: 'ack', id: m.id, d: { ok: false, err: 'The server had a problem. Please try again.' } })); } catch (x) { }
    }
  }
  async handle(ws, m) {
    const att = ws.deserializeAttachment() || {};
    // flood guard
    const now = Date.now(); if (now - att.t > 1000) { att.t = now; att.n = 0; } att.n++;
    ws.serializeAttachment(att);
    if (att.n > 80) return;
    const pid = att.pid;
    const ok = (v) => m.id && ws.send(JSON.stringify({ e: 'ack', id: m.id, d: Object.assign({ ok: true }, v) }));
    const fail = (err) => m.id && ws.send(JSON.stringify({ e: 'ack', id: m.id, d: { ok: false, err } }));
    const d = m.d;
    let r = this.room;
    const seatOf = () => r && r.seats.find(s => s.pid === pid);
    const isHost = () => r && r.host === pid;

    switch (m.e) {
      case 'create': {
        if (r && r.seats.length) return fail('That room code is taken. Try again.');
        r = this.room = { code: att.code, host: pid, seats: [], settings: validSettings(d && d.settings), st: null, gid: 0, chat: [], lastActivity: now };
        r.seats.push({ pid, name: clean(d && d.name, 14) || 'Host', token: 0, bot: false, lastSeen: now, idle: 0 });
        r.seats[0].token = Math.max(0, Math.min(5, (d && d.token) | 0));
        att.joined = true; ws.serializeAttachment(att);
        await this.save(); await this.schedule();
        ok({ code: r.code }); this.sendLobby();
        return;
      }
      case 'join': {
        if (!r || !r.seats.length) return fail('No game found with code ' + att.code + '. Check the code.');
        let seat = seatOf();
        if (!seat && r.st) {
          // someone coming back from another device: let them take over their own disconnected seat
          const open = r.seats.map((s, i) => ({ s, i })).filter(x => !x.s.bot && !x.s.left && !r.st.pl[x.i].out && this.sockets(x.s.pid).length === 0);
          const claim = d && typeof d.claim === 'number' ? open.find(x => x.i === d.claim) : null;
          if (claim) { claim.s.pid = pid; r.st.pl[claim.i].cid = pid; seat = claim.s; }
          else if (open.length) return ws.send(JSON.stringify({ e: 'ack', id: m.id, d: { ok: false, err: 'pick', seats: open.map(x => ({ i: x.i, name: x.s.name, token: x.s.token })) } }));
          else return fail('That game has already started.');
        }
        if (!seat) {
          if (r.st) return fail('That game has already started.');
          if (r.seats.length >= 6) return fail('That room is full (6 players).');
          seat = { pid, name: clean(d && d.name, 14) || 'Player', token: this.freeToken((d && d.token) | 0), bot: false, lastSeen: now, idle: 0 };
          r.seats.push(seat);
        }
        seat.lastSeen = now;
        const wasEmpty = !this.humansOnline();
        att.joined = true; ws.serializeAttachment(att);
        const returning = r.st && seat.offSince;
        seat.offSince = 0;
        // if nobody was connected, give everyone else who is missing a fresh 2 minutes too
        if (r.st && wasEmpty) r.seats.forEach(s => { if (s.offSince) s.offSince = now; });
        await this.save();
        ok({ code: r.code });
        if (returning) this.broadcast('notice', { text: seat.name + ' is back!' });
        this.sendLobby();
        this.send(ws, 'voice', this.voiceList());
        if (r.st) { this.send(ws, 'chatlog', r.chat.slice(-30)); await this.sendState(); }
        return;
      }
    }
    if (!r || !att.joined) return fail('Join a room first.');
    const seat = seatOf();
    switch (m.e) {
      case 'settings': if (isHost() && !r.st) { r.settings = validSettings(d); await this.save(); this.sendLobby(); } return;
      case 'token': {
        if (r.st || !seat) return; const t = d | 0;
        if (t >= 0 && t < 6 && !r.seats.some(s => s !== seat && s.token === t)) { seat.token = t; await this.save(); this.sendLobby(); }
        return;
      }
      case 'addBot': {
        if (!isHost() || r.st || r.seats.length >= 6) return;
        const used = r.seats.map(s => s.name);
        r.seats.push({ pid: 'bot-' + makeCode().toLowerCase(), name: BOT_NAMES.find(n => !used.includes(n)) || 'Bot', token: this.freeToken(-1), bot: true, lastSeen: now, idle: 0 });
        await this.save(); this.sendLobby(); return;
      }
      case 'kick': {
        if (!isHost() || r.st) return;
        const victim = r.seats.find(s => s.pid === d && s.pid !== pid); if (!victim) return;
        r.seats = r.seats.filter(s => s !== victim);
        for (const w of this.sockets(victim.pid)) { this.send(w, 'kicked'); try { w.close(1000, 'kicked'); } catch (x) { } }
        await this.save(); this.sendLobby(); return;
      }
      case 'start': case 'rematch': {
        if (!isHost()) return fail('Only the host can start.');
        if (m.e === 'start' && r.st && r.st.phase !== 'over') return fail('Already playing.');
        if (m.e === 'rematch') { if (!r.st || r.st.phase !== 'over') return fail('Not now.'); r.seats = r.seats.filter(s => this.online(s)); }
        if (r.seats.length < 2) return fail('You need at least 2 players. Add a bot or wait for a friend.');
        if (d && d.settings) r.settings = validSettings(d.settings);
        const players = r.seats.map((s, i) => ({ name: s.name, token: s.token, color: i, bot: s.bot, cid: s.pid }));
        r.st = E.newGame(r.settings, players, crypto.getRandomValues(new Uint32Array(1))[0] | 0);
        r.gid = (r.gid || 0) + 1;
        r.seats.forEach(s => { s.idle = 0; });
        ok(); this.sendLobby(); await this.sendState(); return;
      }
      case 'act': {
        if (!r.st) return fail('No game.');
        const i = (d && d.seat) | 0, p = r.st.pl[i];
        if (!p || p.cid !== pid || p.bot) return fail('That is not your seat.');
        const a = d.a && typeof d.a === 'object' ? d.a : {};
        delete a.cheat;
        const res = E.apply(r.st, i, a);
        if (!res.ok) return fail(res.err);
        ok(); await this.sendState(); return;
      }
      case 'idle': {
        if (!seat) return;
        seat.idle = Math.max(seat.idle || 0, +d || 0); seat.lastSeen = now;
        const due = this.autoDue();
        if (due && due <= Date.now() + 100) await this.tick(); else if (due) await this.setAlarmAt(due);
        return;
      }
      case 'chat': {
        if (!seat) return; const text = clean(d, 160); if (!text) return;
        const msg = { name: seat.name, color: r.seats.indexOf(seat), text, at: now };
        r.chat.push(msg); if (r.chat.length > 60) r.chat.shift();
        await this.save(); this.broadcast('chat', msg); return;
      }
      case 'voice': {
        att.voice = !!(d && d.on); att.mic = !!(d && d.mic); att.spk = !!(d && d.spk); ws.serializeAttachment(att);
        this.broadcastVoice(); return;
      }
      case 'rtc': {
        const to = clean(d && d.to, 24); if (!to || to === pid || !d.data) return;
        const data = JSON.stringify({ e: 'rtc', d: { from: pid, data: d.data } });
        if (data.length > 16000) return;
        for (const w of this.sockets(to)) try { w.send(data); } catch (x) { }
        return;
      }
      case 'reclaim': {
        if (!r.st || !seat) return; const i = r.seats.indexOf(seat);
        if (!seat.bot && r.st.pl[i] && r.st.pl[i].bot) { r.st.pl[i].bot = false; await this.sendState(); }
        return;
      }
      case 'leave': {
        // leaving on purpose: out of the game straight away (only accidental drops get the 2 minutes)
        att.joined = false; ws.serializeAttachment(att);
        const st = r && r.st, i = r ? r.seats.findIndex(s => s.pid === pid) : -1;
        if (st && i >= 0 && st.phase !== 'over' && st.pl[i] && !st.pl[i].out) {
          E.forfeit(st, i, r.seats[i].name + ' left the game. Their property goes back to the bank.');
          r.seats[i].offSince = 0; r.seats[i].left = true;
        }
        try { ws.close(1000, 'left'); } catch (x) { }
        this.closing = ws;
        try { await this.leftInner(pid, ws); } finally { this.closing = null; }
        return;
      }
    }
  }

  async webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch (x) { } try { const a = ws.deserializeAttachment() || {}; if (a.joined) await this.left(a.pid, ws); } catch (e) { console.error('close failed', e && e.message); } }
  async webSocketError(ws) { try { const a = ws.deserializeAttachment() || {}; if (a.joined) await this.left(a.pid, ws); } catch (e) { console.error('error handler failed', e && e.message); } }
  async left(pid, closing) {
    this.closing = closing || null;
    try { await this.leftInner(pid, closing); } finally { this.closing = null; }
  }
  async leftInner(pid, closing) {
    const r = this.room; if (!r) return;
    const seat = r.seats.find(s => s.pid === pid); if (seat) seat.lastSeen = Date.now();
    const still = this.sockets(pid).filter(w => w !== closing).length;
    if (!r.st && seat && !still && seat.pid !== r.host) r.seats = r.seats.filter(s => s !== seat);
    const i = seat ? r.seats.indexOf(seat) : -1;
    if (r.st && seat && !still && !seat.offSince && r.st.phase !== 'over' && r.st.pl[i] && !r.st.pl[i].out) {
      seat.offSince = Date.now();
      this.broadcast('notice', { text: seat.name + ' lost connection. They have 2 minutes to come back.' });
    }
    await this.save();
    this.sendLobby();
    if (closing) { const a = closing.deserializeAttachment() || {}; if (a.voice) { a.voice = false; try { closing.serializeAttachment(a); } catch (x) { } } }
    this.broadcastVoice();
    if (r.st) await this.sendState();
  }
}
