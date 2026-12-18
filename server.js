/* Karobar game server: serves the game and runs every online match.
   The server holds the only copy of each game's state and applies the rules, so no player's computer is in charge. */
'use strict';
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

// Load the shared rules (written for the browser) into Node.
global.window = global;
require('./public/js/data.js');
require('./public/js/engine.js');
require('./public/js/ai.js');
const K = global.K, E = K.Engine, AI = K.AI;

const PORT = process.env.PORT || 3000;
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });
app.get('/healthz', (req, res) => res.json({ ok: true, rooms: rooms.size, uptime: Math.round(process.uptime()) }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '5m', extensions: ['html'] }));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: false }, pingInterval: 20000, pingTimeout: 25000, maxHttpBufferSize: 64 * 1024 });

const rooms = new Map();
const BOT_NAMES = ['Ali', 'Sana', 'Bilal', 'Hira', 'Zain', 'Ayesha'];
const AWAY_MS = 45000;     // a player offline this long gets a bot stand-in on their turn
const ROOM_TTL = 1000 * 60 * 60 * 3; // rooms with nobody online are removed after 3 hours

function code() { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s; do { s = ''; for (let i = 0; i < 5; i++) s += a[Math.floor(Math.random() * a.length)]; } while (rooms.has(s)); return s; }
function clean(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n); }
function validSettings(s) {
  s = s || {};
  const mode = K.MODES[s.mode] ? s.mode : 'classic';
  const rules = {};
  Object.keys(K.HOUSE_RULES).forEach(k => { if (s.rules && s.rules[k]) rules[k] = 1; });
  let target = K.MODES[mode].target ? Math.max(1, Math.min(100000, Math.floor(+s.target || K.MODES[mode].target))) : 0;
  return { mode, target, speed: !!s.speed, turnLimit: [0, 15, 25, 40].includes(+s.turnLimit) ? +s.turnLimit : 0, rules };
}
function freeToken(room, want) {
  const used = room.seats.map(s => s.token);
  if (want >= 0 && want < 6 && !used.includes(want)) return want;
  return [0, 1, 2, 3, 4, 5].find(t => !used.includes(t));
}

function lobbyView(room) {
  return {
    code: room.code, host: room.host, started: !!room.st, settings: room.settings,
    seats: room.seats.map(s => ({ pid: s.pid, name: s.name, token: s.token, bot: s.bot, online: s.bot || s.sockets.size > 0 }))
  };
}
function sendLobby(room) { io.to(room.code).emit('lobby', lobbyView(room)); }
function sendVoice(room) {
  const m = {};
  room.seats.forEach(seat => seat.sockets.forEach(id => {
    const s = io.sockets.sockets.get(id); if (!s || !s.data.voice) return;
    const v = m[seat.pid] || (m[seat.pid] = { pid: seat.pid, mic: false, spk: false });
    v.mic = v.mic || !!s.data.mic; v.spk = v.spk || !!s.data.spk;
  }));
  io.to(room.code).emit('voice', Object.values(m));
}
function sendState(room) {
  if (!room.st) return;
  room.stateAt = Date.now();
  const away = room.seats.map(s => !s.bot && s.sockets.size === 0);
  io.to(room.code).emit('state', { st: room.st, away, gid: room.gid });
  schedule(room);
}

// ----- automatic play (bots, and stand-ins for players who dropped out) -----
function seatOf(room, seatIdx) { return room.seats[seatIdx]; }
function isAway(seat) { return !seat.bot && seat.sockets.size === 0 && Date.now() - seat.lastSeen > AWAY_MS; }
function schedule(room) {
  clearTimeout(room.timer);
  const st = room.st; if (!st || st.phase === 'over') return;
  const a = E.actor(st); if (a < 0) return;
  const seat = seatOf(room, a);
  const auto = st.pl[a].bot || isAway(seat);
  if (!auto) {
    // check again later in case this player stays offline
    if (seat.sockets.size === 0) room.timer = setTimeout(() => schedule(room), AWAY_MS + 1000);
    return;
  }
  const minWait = 650;
  const poll = () => {
    if (room.st !== st) return;
    const waited = Date.now() - room.stateAt;
    const humans = room.seats.filter(s => !s.bot && s.sockets.size > 0);
    const allIdle = humans.every(s => (s.idle || 0) >= st.eid);
    if ((allIdle && waited >= minWait) || waited > 15000) return autoAct(room);
    room.timer = setTimeout(poll, 200);
  };
  room.timer = setTimeout(poll, minWait);
}
function autoAct(room) {
  const st = room.st; if (!st || st.phase === 'over') return;
  const who = E.actor(st); if (who < 0) return;
  let r = { ok: false };
  const act = AI.act(st, true);
  if (act) r = E.apply(st, who, act);
  const fallbacks = [{ t: 'end' }, { t: 'roll' }, { t: 'decline' }, { t: 'pass' }, { t: 'reject' }, { t: 'payDebt' }, { t: 'bankrupt' }, { t: 'bus', i: 2 }, { t: 'triple', sq: 0 }, { t: 'cancel' }];
  for (let i = 0; i < fallbacks.length && !r.ok; i++) r = E.apply(st, who, fallbacks[i]);
  room.lastActivity = Date.now();
  sendState(room);
}

function startGame(room) {
  const players = room.seats.map((s, i) => ({ name: s.name, token: s.token, color: i, bot: s.bot, cid: s.pid }));
  room.st = E.newGame(room.settings, players, (Math.random() * 1e9) | 0);
  room.gid = (room.gid || 0) + 1;
  room.seats.forEach(s => { s.idle = 0; });
  sendLobby(room);
  sendState(room);
}

// ----- connections -----
io.on('connection', (sock) => {
  let pid = null, room = null;
  const ok = (cb, v) => typeof cb === 'function' && cb(Object.assign({ ok: true }, v));
  const fail = (cb, err) => typeof cb === 'function' && cb({ ok: false, err });
  const limiter = { n: 0, t: Date.now() };
  sock.use((pkt, next) => { // simple flood guard
    const now = Date.now(); if (now - limiter.t > 1000) { limiter.t = now; limiter.n = 0; }
    if (++limiter.n > 80) return; next();
  });

  function attach(r, seat) {
    room = r; seat.sockets.add(sock.id); seat.lastSeen = Date.now();
    sock.join(r.code);
  }
  function detach() {
    if (!room || !pid) return;
    const seat = room.seats.find(s => s.pid === pid);
    if (seat) { seat.sockets.delete(sock.id); seat.lastSeen = Date.now(); }
    sock.data.voice = false;
    sock.leave(room.code);
    sendVoice(room);
    const r = room; room = null;
    if (!r.st) {
      // in the lobby, a player who leaves (not the host) frees their seat
      if (seat && seat.sockets.size === 0 && seat.pid !== r.host) {
        setTimeout(() => { if (!r.st && seat.sockets.size === 0) { r.seats = r.seats.filter(s => s !== seat); sendLobby(r); } }, 15000);
      }
      sendLobby(r);
    } else { sendLobby(r); sendState(r); }
  }

  sock.on('hello', (d, cb) => { pid = clean(d && d.pid, 24) || null; if (!pid) return fail(cb, 'Missing id'); ok(cb); });

  sock.on('create', (d, cb) => {
    if (!pid) return fail(cb, 'Say hello first');
    if (room) detach();
    const name = clean(d && d.name, 14) || 'Host';
    const r = { code: code(), host: pid, seats: [], settings: validSettings(d && d.settings), st: null, created: Date.now(), lastActivity: Date.now(), timer: null, chat: [] };
    r.seats.push({ pid, name, token: freeToken(r, d && d.token | 0), bot: false, sockets: new Set(), lastSeen: Date.now(), idle: 0 });
    rooms.set(r.code, r);
    attach(r, r.seats[0]);
    ok(cb, { code: r.code });
    sendLobby(r);
  });

  sock.on('join', (d, cb) => {
    if (!pid) return fail(cb, 'Say hello first');
    const c = clean(d && d.code, 5).toUpperCase();
    const r = rooms.get(c);
    if (!r) return fail(cb, 'No game found with code ' + c + '. Check the code.');
    let seat = r.seats.find(s => s.pid === pid);
    if (!seat) {
      if (r.st) return fail(cb, 'That game has already started.');
      if (r.seats.length >= 6) return fail(cb, 'That room is full (6 players).');
      seat = { pid, name: clean(d.name, 14) || 'Player', token: freeToken(r, d.token | 0), bot: false, sockets: new Set(), lastSeen: Date.now(), idle: 0 };
      r.seats.push(seat);
    }
    if (room && room !== r) detach();
    attach(r, seat);
    ok(cb, { code: r.code });
    sendLobby(r);
    if (r.st) { sendState(r); }
    sock.emit('chatlog', r.chat.slice(-30));
  });

  sock.on('settings', (d) => { if (room && room.host === pid && !room.st) { room.settings = validSettings(d); sendLobby(room); } });
  sock.on('token', (d) => {
    if (!room || room.st) return; const seat = room.seats.find(s => s.pid === pid); if (!seat) return;
    const t = d | 0; if (t >= 0 && t < 6 && !room.seats.some(s => s !== seat && s.token === t)) { seat.token = t; sendLobby(room); }
  });
  sock.on('addBot', () => {
    if (!room || room.host !== pid || room.st || room.seats.length >= 6) return;
    const used = room.seats.map(s => s.name);
    const name = BOT_NAMES.find(n => !used.includes(n)) || 'Bot';
    room.seats.push({ pid: 'bot-' + Math.random().toString(36).slice(2, 8), name, token: freeToken(room, -1), bot: true, sockets: new Set(), lastSeen: Date.now(), idle: 0 });
    sendLobby(room);
  });
  sock.on('kick', (d) => {
    if (!room || room.host !== pid || room.st) return;
    const victim = room.seats.find(s => s.pid === d && s.pid !== pid); if (!victim) return;
    room.seats = room.seats.filter(s => s !== victim);
    victim.sockets.forEach(id => { const s = io.sockets.sockets.get(id); if (s) { s.emit('kicked'); s.leave(room.code); } });
    sendLobby(room);
  });
  sock.on('start', (d, cb) => {
    if (!room || room.host !== pid) return fail(cb, 'Only the host can start.');
    if (room.st && room.st.phase !== 'over') return fail(cb, 'Already playing.');
    if (room.seats.length < 2) return fail(cb, 'You need at least 2 players. Add a bot or wait for a friend.');
    if (d && d.settings) room.settings = validSettings(d.settings);
    startGame(room); ok(cb);
  });
  sock.on('act', (d, cb) => {
    if (!room || !room.st) return fail(cb, 'No game.');
    const seatIdx = d && d.seat | 0;
    const p = room.st.pl[seatIdx];
    if (!p || p.cid !== pid || p.bot) return fail(cb, 'That is not your seat.');
    const a = d.a && typeof d.a === 'object' ? d.a : {};
    if (a.cheat) delete a.cheat;
    const r = E.apply(room.st, seatIdx, a);
    room.lastActivity = Date.now();
    if (!r.ok) return fail(cb, r.err);
    ok(cb); sendState(room);
  });
  sock.on('idle', (eid) => {
    if (!room) return; const seat = room.seats.find(s => s.pid === pid); if (seat) seat.idle = Math.max(seat.idle || 0, +eid || 0);
  });
  sock.on('chat', (t) => {
    if (!room) return; const seat = room.seats.find(s => s.pid === pid); if (!seat) return;
    const text = clean(t, 160); if (!text) return;
    const msg = { name: seat.name, color: room.seats.indexOf(seat), text, at: Date.now() };
    room.chat.push(msg); if (room.chat.length > 60) room.chat.shift();
    io.to(room.code).emit('chat', msg);
  });
  sock.on('voice', (d) => {
    if (!room) return; sock.data.voice = !!(d && d.on); sock.data.mic = !!(d && d.mic); sock.data.spk = !!(d && d.spk); sock.data.pid = pid;
    sendVoice(room);
  });
  sock.on('rtc', (d) => {
    if (!room || !d || !d.to || !d.data) return;
    const seat = room.seats.find(s => s.pid === d.to); if (!seat) return;
    seat.sockets.forEach(id => { const s = io.sockets.sockets.get(id); if (s) s.emit('rtc', { from: pid, data: d.data }); });
  });
  sock.on('reclaim', () => { // a player who comes back takes their seat from the stand-in bot
    if (!room || !room.st) return; const i = room.seats.findIndex(s => s.pid === pid);
    if (i >= 0 && !room.seats[i].bot && room.st.pl[i].bot) { room.st.pl[i].bot = false; sendState(room); }
  });
  sock.on('rematch', (d, cb) => {
    if (!room || room.host !== pid || !room.st || room.st.phase !== 'over') return fail(cb, 'Not now.');
    room.seats = room.seats.filter(s => s.bot || s.sockets.size > 0);
    if (room.seats.length < 2) return fail(cb, 'Not enough players left.');
    startGame(room); ok(cb);
  });
  sock.on('leave', () => detach());
  sock.on('disconnect', () => detach());
});

// tidy up rooms nobody is using
setInterval(() => {
  const now = Date.now();
  for (const [c, r] of rooms) {
    const online = r.seats.some(s => !s.bot && s.sockets.size > 0);
    if (!online && now - r.lastActivity > ROOM_TTL) { clearTimeout(r.timer); rooms.delete(c); }
  }
}, 60000).unref();

server.listen(PORT, () => console.log('Karobar server on port ' + PORT));
