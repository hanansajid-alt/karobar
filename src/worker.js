/* Karobar on Cloudflare: one Durable Object per room holds that game's state and runs the rules and bots.
   The page and its files are served as static assets from ./public. */
import './shim.js';
import '../public/js/data.js';
import '../public/js/engine.js';
import '../public/js/ai.js';
import { DurableObject } from 'cloudflare:workers';

const K = globalThis.K, E = K.Engine, AI = K.AI;
const BOT_NAMES = ['Ali', 'Sana', 'Bilal', 'Hira', 'Zain', 'Ayesha'];
const AWAY_MS = 45000;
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
    ctx.blockConcurrencyWhile(async () => { this.room = (await ctx.storage.get('room')) || null; });
  }

  // ---------- helpers ----------
  async save() { this.room.lastActivity = Date.now(); await this.ctx.storage.put('room', this.room); }
  sockets(pid) { return pid ? this.ctx.getWebSockets(pid) : this.ctx.getWebSockets(); }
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
  async sendState() {
    const r = this.room; if (!r.st) return;
    r.stateAt = Date.now();
    this.broadcast('state', { st: r.st, away: this.away(), gid: r.gid });
    await this.save();
    await this.schedule();
  }
  freeToken(want) {
    const used = this.room.seats.map(s => s.token);
    if (want >= 0 && want < 6 && !used.includes(want)) return want;
    return [0, 1, 2, 3, 4, 5].find(t => !used.includes(t));
  }

  // ---------- automatic play via alarms ----------
  isAway(seat) { return !seat.bot && this.sockets(seat.pid).length === 0 && Date.now() - (seat.lastSeen || 0) > AWAY_MS; }
  async schedule(delay) {
    const r = this.room; if (!r) return;
    let when = Date.now() + IDLE_ROOM_MS;
    if (r.st && r.st.phase !== 'over') {
      const a = E.actor(r.st);
      if (a >= 0) {
        const seat = r.seats[a];
        if (r.st.pl[a].bot || this.isAway(seat)) when = Date.now() + (delay || 650);
        else if (this.sockets(seat.pid).length === 0) when = Math.min(when, (seat.lastSeen || Date.now()) + AWAY_MS + 1000);
      }
    }
    await this.ctx.storage.setAlarm(when);
  }
  async alarm() {
    const r = this.room; if (!r) return;
    if (Date.now() - (r.lastActivity || 0) > IDLE_ROOM_MS && this.sockets().length === 0) { await this.ctx.storage.deleteAll(); this.room = null; return; }
    const st = r.st;
    if (!st || st.phase === 'over') return this.schedule();
    const who = E.actor(st); if (who < 0) return;
    const seat = r.seats[who];
    if (!(st.pl[who].bot || this.isAway(seat))) return this.schedule();
    // wait until everyone watching has finished the animations (or 15 s)
    const waited = Date.now() - (r.stateAt || 0);
    const humans = r.seats.filter(s => !s.bot && this.sockets(s.pid).length > 0);
    const allIdle = humans.every(s => (s.idle || 0) >= st.eid);
    if (!allIdle && waited < 15000) return this.ctx.storage.setAlarm(Date.now() + 300);
    let res = { ok: false };
    const act = AI.act(st, true);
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
    let m; try { m = JSON.parse(raw); } catch (x) { return; }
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
        if (!seat) {
          if (r.st) return fail('That game has already started.');
          if (r.seats.length >= 6) return fail('That room is full (6 players).');
          seat = { pid, name: clean(d && d.name, 14) || 'Player', token: this.freeToken((d && d.token) | 0), bot: false, lastSeen: now, idle: 0 };
          r.seats.push(seat);
        }
        seat.lastSeen = now;
        att.joined = true; ws.serializeAttachment(att);
        await this.save();
        ok({ code: r.code });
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
      case 'idle': if (seat) { seat.idle = Math.max(seat.idle || 0, +d || 0); seat.lastSeen = now; } return;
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
      case 'leave': { att.joined = false; ws.serializeAttachment(att); try { ws.close(1000, 'left'); } catch (x) { } await this.left(pid); return; }
    }
  }

  async webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch (x) { } const a = ws.deserializeAttachment() || {}; if (a.joined) await this.left(a.pid, ws); }
  async webSocketError(ws) { const a = ws.deserializeAttachment() || {}; if (a.joined) await this.left(a.pid, ws); }
  async left(pid, closing) {
    const r = this.room; if (!r) return;
    const seat = r.seats.find(s => s.pid === pid); if (seat) seat.lastSeen = Date.now();
    const still = this.sockets(pid).filter(w => w !== closing).length;
    if (!r.st && seat && !still && seat.pid !== r.host) r.seats = r.seats.filter(s => s !== seat);
    await this.save();
    this.sendLobby();
    if (closing) { const a = closing.deserializeAttachment() || {}; if (a.voice) { a.voice = false; try { closing.serializeAttachment(a); } catch (x) { } } }
    this.broadcastVoice();
    if (r.st) await this.sendState();
  }
}
