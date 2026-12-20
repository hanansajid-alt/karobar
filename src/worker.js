/* Desi Adda on Cloudflare.
   - Accounts (one Durable Object): Google sign-in, sessions, stats, the admin's lists.
   - Room (one Durable Object per room code): runs a game of Desi Tycoon, Ludo or Saanp Seedhi, its bots, voice signalling and chat.
   The pages are static files in ./public. */
import './shim.js';
import '../public/js/data.js';
import '../public/js/engine.js';
import '../public/js/ai.js';
import '../public/js/ludo-engine.js';
import '../public/js/snakes-engine.js';
import { DurableObject } from 'cloudflare:workers';

const K = globalThis.K, E = K.Engine, AI = K.AI, LU = K.Ludo, SN = K.Snakes;
const BOT_NAMES = ['Ali', 'Sana', 'Bilal', 'Hira', 'Zain', 'Ayesha'];
const GRACE_MS = 120000; // a player who drops out has 2 minutes to come back
const IDLE_ROOM_MS = 1000 * 60 * 60 * 24 * 3; // forget rooms nobody has touched for 3 days
const SESSION_DAYS = 90;

// settings the admin can change from the Admin panel (stored in the Accounts object)
const SITE_DEFAULTS = { tagline: '', games: { ludo: true, snakes: true, tycoon: true }, pause: { on: false, text: '' }, guests: null, grace: 120, botNames: BOT_NAMES, defaults: {}, snakesBoard: null };
function cleanSite(x, old) {
  const o = Object.assign({}, SITE_DEFAULTS, old || {}), d = x || {};
  if (d.tagline !== undefined) o.tagline = clean(d.tagline, 120);
  if (d.games) { o.games = Object.assign({}, o.games); ['ludo', 'snakes', 'tycoon'].forEach(g => { if (d.games[g] !== undefined) o.games[g] = !!d.games[g]; }); }
  if (d.pause) o.pause = { on: !!d.pause.on, text: clean(d.pause.text, 200) };
  if (d.guests !== undefined) o.guests = d.guests === null ? null : !!d.guests;
  if (d.grace !== undefined) o.grace = Math.max(30, Math.min(600, d.grace | 0));
  if (d.botNames !== undefined) { const n = (Array.isArray(d.botNames) ? d.botNames : String(d.botNames).split(',')).map(x => clean(x, 14)).filter(Boolean).slice(0, 12); o.botNames = n.length >= 2 ? n : BOT_NAMES; }
  if (d.defaults) { o.defaults = Object.assign({}, o.defaults); Object.keys(d.defaults).forEach(g => { if (GAMES[g]) o.defaults[g] = d.defaults[g] === null ? undefined : GAMES[g].settings(d.defaults[g]); }); }
  if (d.snakesBoard !== undefined) o.snakesBoard = d.snakesBoard === null ? null : SN.checkBoard(d.snakesBoard);
  return o;
}
function makeCode() { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; const r = crypto.getRandomValues(new Uint8Array(5)); for (const x of r) s += a[x % a.length]; return s; }
function clean(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n); }
function hex(buf) { return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join(''); }
async function sha256(s) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); }

// ---------- the three games, behind one shape ----------
function tycoonSettings(s) {
  s = s || {};
  const mode = K.MODES[s.mode] ? s.mode : 'classic';
  const rules = {};
  Object.keys(K.HOUSE_RULES).forEach(k => { if (s.rules && s.rules[k]) rules[k] = 1; });
  const target = K.MODES[mode].target ? Math.max(1, Math.min(100000, Math.floor(+s.target || K.MODES[mode].target))) : 0;
  return { mode, target, speed: !!s.speed, turnLimit: [0, 15, 25, 40].includes(+s.turnLimit) ? +s.turnLimit : 0, rules };
}
const GAMES = {
  tycoon: {
    title: 'Desi Tycoon', page: '/tycoon', max: 6, tokens: 6, settings: tycoonSettings,
    newGame: (s, p, seed) => E.newGame(s, p, seed), apply: (st, i, a) => E.apply(st, i, a), actor: st => E.actor(st), forfeit: (st, i, w) => E.forfeit(st, i, w),
    bot(st) {
      const who = E.actor(st); if (who < 0) return { ok: false };
      let res = { ok: false }; const act = AI.act(st); if (act) res = E.apply(st, who, act);
      const fb = [{ t: 'end' }, { t: 'roll' }, { t: 'decline' }, { t: 'pass' }, { t: 'reject' }, { t: 'payDebt' }, { t: 'bankrupt' }, { t: 'bus', i: 2 }, { t: 'triple', sq: 0 }, { t: 'cancel' }];
      for (let i = 0; i < fb.length && !res.ok; i++) res = E.apply(st, who, fb[i]);
      return res;
    },
    force(a, v) { if (Array.isArray(v) && v.length >= 2) a.cheat = [Math.max(1, Math.min(6, v[0] | 0)), Math.max(1, Math.min(6, v[1] | 0))]; },
    end: (st, why) => E.adminEnd(st, why), skip: null, move: null, cash: (st, i, amt) => E.adminCash(st, i, amt),
    winners: st => (st.win >= 0 ? [st.win] : []), timer: () => 0,
    bye: n => n + ' left the game. Their property goes back to the bank.',
    late: n => n + ' didn\u2019t come back within 2 minutes and leaves the game. Their property goes back to the bank.'
  }
};
function simpleGame(G, title, page, tokens) {
  return {
    title, page, max: G.maxPlayers, tokens, settings: s => G.settings(s),
    newGame: (s, p, seed) => G.newGame(s, p, seed), apply: (st, i, a) => G.apply(st, i, a), actor: st => G.actor(st), forfeit: (st, i, w) => G.forfeit(st, i, w),
    bot(st) { const who = G.actor(st), a = G.bot(st); return who >= 0 && a ? G.apply(st, who, a) : { ok: false }; },
    force(a, v) { a.dice = v; }, end: (st, why) => G.end(st, why), skip: st => G.skip(st), move: (st, i, k, to) => G.adminMove(st, i, k, to), cash: null,
    winners: st => st.winners && st.winners.length ? st.winners : (st.winner >= 0 ? [st.winner] : []), timer: s => (s && s.timer) || 0,
    bye: n => n + ' left the game.', late: n => n + ' didn\u2019t come back within 2 minutes and leaves the game.'
  };
}
GAMES.ludo = simpleGame(LU, 'Ludo', '/ludo', 4);
GAMES.snakes = simpleGame(SN, 'Saanp Seedhi', '/snakes', 6);

// ---------- Google sign-in ----------
let JWKS = null, JWKS_AT = 0;
function b64u(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
async function googleKeys(force) {
  if (!force && JWKS && Date.now() - JWKS_AT < 3600e3) return JWKS;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  JWKS = (await r.json()).keys || []; JWKS_AT = Date.now(); return JWKS;
}
async function verifyGoogle(token, clientId) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('bad token');
  const dec = x => JSON.parse(new TextDecoder().decode(b64u(x)));
  const head = dec(parts[0]), body = dec(parts[1]);
  if (head.alg !== 'RS256') throw new Error('bad alg');
  let jwk = (await googleKeys()).find(k => k.kid === head.kid);
  if (!jwk) jwk = (await googleKeys(true)).find(k => k.kid === head.kid);
  if (!jwk) throw new Error('unknown key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) throw new Error('bad signature');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(body.iss)) throw new Error('bad issuer');
  if (body.aud !== clientId) throw new Error('bad audience');
  if (!(body.exp * 1000 > Date.now())) throw new Error('expired');
  if (!body.sub) throw new Error('no user');
  return body;
}

function cookie(req, name) { const m = (req.headers.get('Cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)')); return m ? decodeURIComponent(m[1]) : ''; }
function sessionCookie(url, token, maxAge) {
  return 'da_s=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + (url.protocol === 'https:' ? '; Secure' : '');
}
const json = (d, status, headers) => new Response(JSON.stringify(d), { status: status || 200, headers: Object.assign({ 'content-type': 'application/json', 'cache-control': 'no-store' }, headers || {}) });

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname;
    const acc = env.ACCOUNTS.getByName('main');
    const clientId = (env.GOOGLE_CLIENT_ID || '').trim();
    const site = await acc.getSite();
    const guestsAllowed = site.guests === null || site.guests === undefined ? (!clientId || env.ALLOW_GUESTS === '1') : site.guests;
    if (path === '/healthz') return json({ ok: true });
    const isApi = path.startsWith('/api/') || path.startsWith('/auth/');
    // posts must come from our own pages
    if (isApi && req.method === 'POST') { const o = req.headers.get('Origin'); if (o && o !== url.origin) return json({ ok: false, err: 'Bad origin' }, 403); }
    const me = async () => { const t = cookie(req, 'da_s'); return t ? acc.check(t) : null; };

    if (path === '/api/config') return json({ googleClientId: clientId, guests: guestsAllowed, announce: await acc.getAnnounce(), site });
    if (path === '/auth/google' && req.method === 'POST') {
      if (!clientId) return json({ ok: false, err: 'Google sign-in is not set up yet.' }, 400);
      let body = {}; try { body = await req.json(); } catch (e) { }
      let g; try { g = await verifyGoogle(body.credential, clientId); } catch (e) { return json({ ok: false, err: 'Google sign-in failed. Please try again.' }, 401); }
      const r = await acc.google({ sub: String(g.sub), email: g.email_verified ? String(g.email || '').toLowerCase() : '', name: clean(g.given_name || g.name, 20), pic: String(g.picture || '').slice(0, 300) });
      if (r.banned) return json({ ok: false, err: 'This account is blocked.' }, 403);
      return json({ ok: true, user: r.user }, 200, { 'Set-Cookie': sessionCookie(url, r.token, SESSION_DAYS * 86400) });
    }
    if (path === '/auth/guest' && req.method === 'POST') {
      if (!guestsAllowed) return json({ ok: false, err: 'Please sign in with Google.' }, 403);
      let body = {}; try { body = await req.json(); } catch (e) { }
      const name = clean(body.name, 14); if (!name) return json({ ok: false, err: 'Type your name.' }, 400);
      const r = await acc.guest(name);
      return json({ ok: true, user: r.user }, 200, { 'Set-Cookie': sessionCookie(url, r.token, SESSION_DAYS * 86400) });
    }
    if (path === '/auth/logout' && req.method === 'POST') { const t = cookie(req, 'da_s'); if (t) await acc.logout(t); return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(url, '', 0) }); }

    if (path === '/api/me') { const u = await me(); return u && !u.banned ? json({ ok: true, user: u }) : json({ ok: false }, 401); }
    if (path === '/api/name' && req.method === 'POST') {
      const u = await me(); if (!u) return json({ ok: false }, 401);
      let body = {}; try { body = await req.json(); } catch (e) { }
      const name = clean(body.name, 14); if (!name) return json({ ok: false, err: 'Type a name.' }, 400);
      return json({ ok: true, user: await acc.setName(u.id, name) });
    }
    if (path === '/api/new' && req.method === 'POST') {
      const u = await me(); if (!u || u.banned) return json({ ok: false, err: 'Please sign in first.' }, 401);
      if (site.pause.on && !u.admin) return json({ ok: false, err: site.pause.text || 'Desi Adda is paused for a little while. Please try again later.' }, 503);
      return json({ code: makeCode() });
    }
    if (path.startsWith('/api/room/')) {
      const code = clean(path.slice(10), 5).toUpperCase();
      if (!/^[A-Z0-9]{5}$/.test(code)) return json({ exists: false });
      const info = await env.ROOMS.getByName(code).info();
      return json(Object.assign(info, { page: info.exists ? GAMES[info.game].page : null }));
    }
    if (path.startsWith('/api/admin/')) {
      const u = await me(); if (!u || !u.admin) return json({ ok: false, err: 'Admins only.' }, 403);
      let body = {}; if (req.method === 'POST') { try { body = await req.json(); } catch (e) { } }
      const what = path.slice(11);
      if (what === 'stats') return json(await acc.adminStats());
      if (what === 'users') return json(await acc.adminUsers(clean(url.searchParams.get('q'), 60)));
      if (what === 'user' && req.method === 'POST') { if (body.uid === u.id && (body.banned || body.admin === false || body.remove)) return json({ ok: false, err: 'You can\u2019t do that to yourself.' }); return json(await acc.adminSetUser(clean(body.uid, 40), body)); }
      if (what === 'rooms') return json(await acc.adminRooms());
      if (what === 'announce' && req.method === 'POST') { await acc.setAnnounce(clean(body.text, 200)); return json({ ok: true }); }
      if (what === 'site' && req.method === 'POST') return json({ ok: true, site: await acc.setSite(body) });
      if (what === 'broadcast' && req.method === 'POST') {
        const text = clean(body.text, 160); if (!text) return json({ ok: false, err: 'Type a message.' });
        const rooms = (await acc.adminRooms()).rooms.filter(r => r.status !== 'finished');
        let n = 0; for (const r of rooms) { try { const res = await env.ROOMS.getByName(r.code).adminOp({ op: 'say', text }, u.name); if (res.ok) n++; } catch (e) { } }
        return json({ ok: true, sent: n });
      }
      if (what === 'room' && req.method === 'POST') {
        const code = clean(body.code, 5).toUpperCase(); if (!/^[A-Z0-9]{5}$/.test(code)) return json({ ok: false, err: 'Bad code' });
        return json(await env.ROOMS.getByName(code).adminOp(body, u.name));
      }
      return json({ ok: false, err: 'Unknown' }, 404);
    }
    if (path === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      const code = clean(url.searchParams.get('room'), 5).toUpperCase();
      if (!/^[A-Z0-9]{5}$/.test(code)) return new Response('Bad room code', { status: 400 });
      const u = await me();
      if (!u || u.banned) return new Response('Please sign in', { status: 401 });
      const h = new Headers(req.headers);
      ['x-da-uid', 'x-da-name', 'x-da-pic', 'x-da-admin'].forEach(k => h.delete(k));
      h.set('x-da-uid', u.id); h.set('x-da-name', encodeURIComponent(u.name)); h.set('x-da-pic', encodeURIComponent(u.pic || '')); h.set('x-da-admin', u.admin ? '1' : '0');
      return env.ROOMS.getByName(code).fetch(new Request(req, { headers: h }));
    }
    if (isApi) return json({ ok: false, err: 'Not found' }, 404);
    return env.ASSETS.fetch(req);
  }
};

// ======================= accounts =======================
export class Accounts extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT, name TEXT, pic TEXT, admin INTEGER DEFAULT 0, banned INTEGER DEFAULT 0, guest INTEGER DEFAULT 0, created INTEGER, last INTEGER, played INTEGER DEFAULT 0, won INTEGER DEFAULT 0, stats TEXT DEFAULT '{}');
      CREATE TABLE IF NOT EXISTS sessions(h TEXT PRIMARY KEY, uid TEXT, exp INTEGER);
      CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, game TEXT, info TEXT, updated INTEGER);
      CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);`);
    this.adminHashes = String(env.ADMIN_EMAIL_HASHES || '').split(',').map(s => s.trim()).filter(Boolean);
  }
  one(q, ...a) { const r = this.sql.exec(q, ...a).toArray(); return r[0] || null; }
  async view(u) {
    if (!u) return null;
    let admin = !!u.admin;
    if (!admin && u.email && this.adminHashes.length) admin = this.adminHashes.includes(await sha256(u.email));
    if (!admin && u.guest && this.env.DEV_ADMIN_NAME && u.name === this.env.DEV_ADMIN_NAME) admin = true;
    let stats = {}; try { stats = JSON.parse(u.stats || '{}'); } catch (e) { }
    return { id: u.id, name: u.name, pic: u.pic || '', email: u.email || '', admin, banned: !!u.banned, guest: !!u.guest, played: u.played || 0, won: u.won || 0, stats };
  }
  async newSession(uid) {
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    this.sql.exec('INSERT INTO sessions(h, uid, exp) VALUES(?,?,?)', await sha256(token), uid, Date.now() + SESSION_DAYS * 86400e3);
    // tidy old sessions now and then
    if (Math.random() < 0.05) this.sql.exec('DELETE FROM sessions WHERE exp < ?', Date.now());
    return token;
  }
  async google(g) {
    const id = 'g' + g.sub.slice(0, 30), now = Date.now();
    const old = this.one('SELECT * FROM users WHERE id=?', id);
    if (old) this.sql.exec('UPDATE users SET email=?, pic=?, last=? WHERE id=?', g.email, g.pic, now, id);
    else this.sql.exec('INSERT INTO users(id,email,name,pic,created,last) VALUES(?,?,?,?,?,?)', id, g.email, g.name || 'Player', g.pic, now, now);
    const u = this.one('SELECT * FROM users WHERE id=?', id);
    if (u.banned) return { banned: true };
    return { token: await this.newSession(id), user: await this.view(u) };
  }
  async guest(name) {
    const id = 'u' + hex(crypto.getRandomValues(new Uint8Array(9))), now = Date.now();
    this.sql.exec('INSERT INTO users(id,email,name,pic,guest,created,last) VALUES(?,?,?,?,?,?,?)', id, '', name, '', 1, now, now);
    return { token: await this.newSession(id), user: await this.view(this.one('SELECT * FROM users WHERE id=?', id)) };
  }
  async check(token) {
    if (!token || token.length > 100) return null;
    const s = this.one('SELECT * FROM sessions WHERE h=?', await sha256(token));
    if (!s || s.exp < Date.now()) return null;
    return this.view(this.one('SELECT * FROM users WHERE id=?', s.uid));
  }
  async logout(token) { this.sql.exec('DELETE FROM sessions WHERE h=?', await sha256(token)); return true; }
  async setName(uid, name) { this.sql.exec('UPDATE users SET name=? WHERE id=?', name, uid); return this.view(this.one('SELECT * FROM users WHERE id=?', uid)); }
  async result(r) {
    for (const uid of r.players || []) {
      const u = this.one('SELECT stats FROM users WHERE id=?', uid); if (!u) continue;
      let st = {}; try { st = JSON.parse(u.stats || '{}'); } catch (e) { }
      const g = st[r.game] || (st[r.game] = { p: 0, w: 0 });
      const won = (r.winners || []).includes(uid);
      g.p++; if (won) g.w++;
      this.sql.exec('UPDATE users SET played=played+1, won=won+?, stats=? WHERE id=?', won ? 1 : 0, JSON.stringify(st), uid);
    }
    return true;
  }
  async roomSet(info) { this.sql.exec('INSERT OR REPLACE INTO rooms(code, game, info, updated) VALUES(?,?,?,?)', info.code, info.game, JSON.stringify(info), Date.now()); return true; }
  async roomGone(code) { this.sql.exec('DELETE FROM rooms WHERE code=?', code); return true; }
  async getSite() { const r = this.one("SELECT v FROM kv WHERE k='site'"); let v = {}; try { v = r ? JSON.parse(r.v) : {}; } catch (e) { } return cleanSite({}, v); }
  async setSite(patch) { const site = cleanSite(patch, await this.getSite()); this.sql.exec("INSERT OR REPLACE INTO kv(k,v) VALUES('site',?)", JSON.stringify(site)); return site; }
  async getAnnounce() { const r = this.one("SELECT v FROM kv WHERE k='announce'"); return r ? r.v : ''; }
  async setAnnounce(t) { this.sql.exec("INSERT OR REPLACE INTO kv(k,v) VALUES('announce',?)", t || ''); return true; }
  // ----- admin -----
  async adminStats() {
    const c = q => (this.one(q) || {}).n || 0, day = Date.now() - 86400e3;
    return {
      users: c('SELECT COUNT(*) n FROM users WHERE guest=0'), guests: c('SELECT COUNT(*) n FROM users WHERE guest=1'),
      active: c('SELECT COUNT(*) n FROM users WHERE last > ' + day), banned: c('SELECT COUNT(*) n FROM users WHERE banned=1'),
      games: Math.round(c('SELECT SUM(played) n FROM users') || 0), rooms: c('SELECT COUNT(*) n FROM rooms WHERE updated > ' + day)
    };
  }
  async adminUsers(q) {
    const rows = q ? this.sql.exec("SELECT * FROM users WHERE name LIKE ? OR email LIKE ? ORDER BY last DESC LIMIT 100", '%' + q + '%', '%' + q + '%').toArray()
      : this.sql.exec('SELECT * FROM users ORDER BY last DESC LIMIT 100').toArray();
    const out = []; for (const u of rows) { const v = await this.view(u); v.last = u.last; v.created = u.created; out.push(v); }
    return { ok: true, users: out };
  }
  async adminSetUser(uid, b) {
    const u = this.one('SELECT * FROM users WHERE id=?', uid); if (!u) return { ok: false, err: 'No such user.' };
    if (b.banned !== undefined) { this.sql.exec('UPDATE users SET banned=? WHERE id=?', b.banned ? 1 : 0, uid); if (b.banned) this.sql.exec('DELETE FROM sessions WHERE uid=?', uid); }
    if (b.admin !== undefined) this.sql.exec('UPDATE users SET admin=? WHERE id=?', b.admin ? 1 : 0, uid);
    if (b.name) this.sql.exec('UPDATE users SET name=? WHERE id=?', clean(b.name, 14), uid);
    if (b.resetStats) this.sql.exec("UPDATE users SET played=0, won=0, stats='{}' WHERE id=?", uid);
    if (b.remove) { this.sql.exec('DELETE FROM sessions WHERE uid=?', uid); this.sql.exec('DELETE FROM users WHERE id=?', uid); return { ok: true, removed: true }; }
    return { ok: true, user: await this.view(this.one('SELECT * FROM users WHERE id=?', uid)) };
  }
  async adminRooms() {
    this.sql.exec('DELETE FROM rooms WHERE updated < ?', Date.now() - 86400e3 * 2);
    return { ok: true, rooms: this.sql.exec('SELECT info FROM rooms ORDER BY updated DESC LIMIT 100').toArray().map(r => JSON.parse(r.info)) };
  }
}

// ======================= game rooms =======================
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
  get g() { return GAMES[(this.room && this.room.game) || 'tycoon']; }
  // the admin's site settings, refreshed at most once a minute
  async site() {
    if (!this._site || Date.now() - this._siteAt > 60000) { try { this._site = await this.acc().getSite(); this._siteAt = Date.now(); this.grace = (+(this.env && this.env.GRACE_MS)) || this._site.grace * 1000; } catch (e) { this._site = this._site || cleanSite({}); } }
    return this._site;
  }
  acc() { return this.env.ACCOUNTS.getByName('main'); }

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
    return { code: r.code, game: r.game || 'tycoon', host: r.host, started: !!r.st, settings: r.settings, seats: r.seats.map(s => ({ pid: s.pid, name: s.name, token: s.token, bot: s.bot, pic: s.pic || '', online: this.online(s) })) };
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
    const t = this.g.timer(r.st.set), a = this.g.actor(r.st);
    this.broadcast('state', { st: r.st, away: this.away(), awayLeft: this.awayLeft(), gid: r.gid, pics: r.seats.map(s => s.pic || ''), deadline: t && a >= 0 ? t * 1000 + 2500 : 0 });
    if (r.st.phase === 'over' && r.recGid !== r.gid) {
      r.recGid = r.gid;
      const w = this.g.winners(r.st);
      const humans = r.seats.filter(s => !s.bot).map(s => s.pid);
      try { await this.acc().result({ game: r.game, players: humans, winners: w.map(i => r.seats[i] && r.seats[i].pid).filter(Boolean) }); } catch (e) { }
      this.register('finished');
    }
    await this.save();
    await this.schedule();
  }
  async register(status) {
    const r = this.room; if (!r) return;
    try { await this.acc().roomSet({ code: r.code, game: r.game, status: status || (r.st ? (r.st.phase === 'over' ? 'finished' : 'playing') : 'lobby'), host: (r.seats.find(s => s.pid === r.host) || {}).name || '', players: r.seats.map(s => s.name + (s.bot ? ' (bot)' : '')), at: Date.now() }); } catch (e) { }
  }
  freeToken(want) {
    const used = this.room.seats.map(s => s.token), n = this.g.tokens;
    if (want >= 0 && want < n && !used.includes(want)) return want;
    // Ludo: the second player sits opposite the first
    const order = this.room.game === 'ludo' ? [(used[0] || 0), (used[0] + 2) % 4, (used[0] + 1) % 4, (used[0] + 3) % 4] : [...Array(n).keys()];
    for (const t of order) if (!used.includes(t)) return t;
    return 0;
  }

  // ---------- automatic play via alarms ----------
  // When must the server move for the player whose turn it is? (a bot, or a turn timer running out)
  actorDue() {
    const r = this.room, st = r.st, a = this.g.actor(st); if (a < 0) return null;
    if (st.pl[a].bot) {
      const humans = r.seats.filter(s => !s.bot && this.sockets(s.pid).length > 0);
      const allIdle = humans.every(s => (s.idle || 0) >= st.eid);
      return allIdle ? Math.max(Date.now() + 50, (r.stateAt || 0) + 650) : (r.stateAt || Date.now()) + 15000;
    }
    const t = this.g.timer(st.set);
    return t ? (r.stateAt || Date.now()) + t * 1000 + 2500 : null;
  }
  // When should the server next act by itself? A move, or removing a player whose 2 minutes ran out.
  // Nothing happens while nobody is connected, so empty rooms cost nothing.
  autoDue() {
    const r = this.room, st = r && r.st;
    if (!st || st.phase === 'over' || !this.humansOnline()) return null;
    let due = null;
    r.seats.forEach((s, i) => {
      if (s.bot || !s.offSince || !st.pl[i] || st.pl[i].out || this.sockets(s.pid).length) return;
      const t = s.offSince + this.grace;
      if (due === null || t < due) due = t;
    });
    const t = this.actorDue();
    if (t !== null && (due === null || t < due)) due = t;
    return due;
  }
  // do whatever is due now
  async tick() {
    const r = this.room, st = r && r.st;
    if (!st || st.phase === 'over' || !this.humansOnline()) return;
    const now = Date.now();
    let changed = false;
    r.seats.forEach((s, i) => {
      if (s.bot || !s.offSince || !st.pl[i] || st.pl[i].out || this.sockets(s.pid).length) return;
      if (now >= s.offSince + this.grace) changed = this.g.forfeit(st, i, this.g.late(s.name)) || changed;
    });
    if (changed) { await this.sendState(); return; }
    const due = this.actorDue();
    if (due && due <= now + 100) return this.autoAct();
  }
  async schedule() {
    if (!this.room) return;
    const due = this.autoDue();
    await this.setAlarmAt(due || Date.now() + IDLE_ROOM_MS);
  }
  async alarm() {
    this.alarmAt = 0;
    const r = this.room; if (!r) return;
    if (Date.now() - (r.lastActivity || 0) > IDLE_ROOM_MS && this.sockets().length === 0) {
      try { await this.acc().roomGone(r.code); } catch (e) { }
      try { await this.ctx.storage.deleteAll(); } catch (e) { } this.room = null; return;
    }
    await this.tick();
    return this.schedule();
  }
  async autoAct() {
    const r = this.room, st = r.st, who = this.g.actor(st); if (who < 0) return;
    // an admin may have chosen this player's next roll
    const lucky = r.lucky && r.lucky[who] !== undefined;
    if (((r.forced && r.forced[who] !== undefined) || lucky) && st.phase === 'roll') {
      const v = r.forced && r.forced[who] !== undefined ? r.forced[who] : r.lucky[who]; if (r.forced) delete r.forced[who];
      const a = { t: 'roll' }; this.g.force(a, v);
      const res = this.g.apply(st, who, a);
      if (!res.ok) this.g.bot(st);
    } else this.g.bot(st);
    await this.sendState();
  }

  // ---------- connections ----------
  async fetch(req) {
    const url = new URL(req.url);
    const pid = clean(req.headers.get('x-da-uid'), 40);
    if (!pid) return new Response('Please sign in', { status: 401 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [pid]);
    pair[1].serializeAttachment({
      pid, name: clean(decodeURIComponent(req.headers.get('x-da-name') || ''), 14) || 'Player', pic: decodeURIComponent(req.headers.get('x-da-pic') || '').slice(0, 300),
      admin: req.headers.get('x-da-admin') === '1', code: clean(url.searchParams.get('room'), 5).toUpperCase(), joined: false, n: 0, t: Date.now()
    });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  // for the hub's "join with code" and the admin's room list
  async info() {
    const r = this.room;
    if (!r || !r.seats || !r.seats.length) return { exists: false };
    return { exists: true, game: r.game || 'tycoon', started: !!(r.st && r.st.phase !== 'over'), players: r.seats.length };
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
    const reply = (d) => m.id && ws.send(JSON.stringify({ e: 'ack', id: m.id, d }));
    const ok = (v) => reply(Object.assign({ ok: true }, v));
    const fail = (err, more) => reply(Object.assign({ ok: false, err }, more || {}));
    const d = m.d;
    let r = this.room;
    const seatOf = () => r && r.seats.find(s => s.pid === pid);
    const isHost = () => r && r.host === pid;

    switch (m.e) {
      case 'create': {
        if (r && r.seats.length) return fail('That room code is taken. Try again.');
        const game = GAMES[d && d.game] ? d.game : 'tycoon';
        const site = await this.site();
        if (!att.admin && site.pause.on) return fail(site.pause.text || 'Desi Adda is paused for a little while. Please try again later.');
        if (!att.admin && site.games[game] === false) return fail(GAMES[game].title + ' is switched off right now.');
        r = this.room = { code: att.code, game, host: pid, seats: [], settings: GAMES[game].settings(d && d.settings), st: null, gid: 0, chat: [], lastActivity: now, forced: {} };
        const want = d && typeof d.token === 'number' && d.token >= 0 ? d.token | 0 : 0;
        r.seats.push({ pid, name: att.name, pic: att.pic, token: Math.min(want, GAMES[game].tokens - 1), bot: false, lastSeen: now, idle: 0 });
        att.joined = true; ws.serializeAttachment(att);
        await this.save(); await this.schedule();
        ok({ code: r.code }); this.sendLobby(); this.register();
        return;
      }
      case 'join': {
        if (!r || !r.seats.length) return fail('No game found with code ' + att.code + '. Check the code.');
        await this.site();
        const game = r.game || 'tycoon';
        if (d && d.game && d.game !== game) return fail('That code is for ' + GAMES[game].title + '.', { wrongGame: game, page: GAMES[game].page });
        let seat = seatOf();
        // the admin can watch any game without taking a seat
        if (!seat && att.admin && d && d.spectate) {
          att.joined = true; att.spec = true; ws.serializeAttachment(att);
          ok({ code: r.code, spectate: true });
          this.send(ws, 'lobby', this.lobbyView()); this.send(ws, 'voice', this.voiceList());
          if (r.st) { this.send(ws, 'chatlog', r.chat.slice(-30)); this.send(ws, 'state', { st: r.st, away: this.away(), awayLeft: this.awayLeft(), gid: r.gid, pics: r.seats.map(s => s.pic || '') }); }
          return;
        }
        if (!seat && r.st && r.st.phase !== 'over') return fail('That game has already started.');
        if (!seat) {
          if (r.seats.length >= this.g.max) return fail('That room is full (' + this.g.max + ' players).');
          seat = { pid, name: att.name, pic: att.pic, token: this.freeToken((d && d.token) | 0), bot: false, lastSeen: now, idle: 0 };
          r.seats.push(seat);
          this.register();
        }
        if (seat.left && r.st && r.st.phase !== 'over') return fail('You left this game.');
        seat.lastSeen = now; seat.pic = att.pic || seat.pic;
        const wasEmpty = !this.humansOnline();
        att.joined = true; ws.serializeAttachment(att);
        const returning = r.st && seat.offSince;
        seat.offSince = 0;
        // if nobody was connected, give everyone else who is missing a fresh 2 minutes too
        if (r.st && wasEmpty) r.seats.forEach(s => { if (s.offSince) s.offSince = now; });
        await this.save();
        ok({ code: r.code, game });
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
      case 'settings': if (isHost() && !r.st) { r.settings = this.g.settings(d); await this.save(); this.sendLobby(); } return;
      case 'token': {
        if (r.st || !seat) return; const t = d | 0;
        if (t >= 0 && t < this.g.tokens && !r.seats.some(s => s !== seat && s.token === t)) { seat.token = t; await this.save(); this.sendLobby(); }
        return;
      }
      case 'addBot': {
        if (!(isHost() || att.admin) || (r.st && r.st.phase !== 'over') || r.seats.length >= this.g.max) return;
        const used = r.seats.map(s => s.name), names = (await this.site()).botNames || BOT_NAMES;
        r.seats.push({ pid: 'bot-' + makeCode().toLowerCase(), name: names.find(n => !used.includes(n)) || 'Bot ' + (r.seats.length + 1), token: this.freeToken(-1), bot: true, lastSeen: now, idle: 0 });
        await this.save(); this.sendLobby(); return;
      }
      case 'kick': {
        if (!(isHost() || att.admin) || (r.st && r.st.phase !== 'over')) return;
        const victim = r.seats.find(s => s.pid === d && s.pid !== pid); if (!victim) return;
        r.seats = r.seats.filter(s => s !== victim);
        for (const w of this.sockets(victim.pid)) { this.send(w, 'kicked'); try { w.close(1000, 'kicked'); } catch (x) { } }
        await this.save(); this.sendLobby(); return;
      }
      case 'start': case 'rematch': {
        if (!(isHost() || att.admin)) return fail('Only the host can start.');
        if (m.e === 'start' && r.st && r.st.phase !== 'over') return fail('Already playing.');
        if (m.e === 'rematch') { if (!r.st || r.st.phase !== 'over') return fail('Not now.'); r.seats = r.seats.filter(s => this.online(s) && !s.left); }
        if (r.seats.length < 2) return fail('You need at least 2 players. Add a bot or wait for a friend.');
        if (d && d.settings) r.settings = this.g.settings(d.settings);
        const players = r.seats.map((s, i) => ({ name: s.name, token: s.token, color: i, bot: s.bot, cid: s.pid }));
        const set = Object.assign({}, r.settings);
        if (r.game === 'snakes' && set.layout === 'custom') { const site = await this.site(); if (site.snakesBoard) set.board = site.snakesBoard; else set.layout = 'classic'; }
        r.st = this.g.newGame(set, players, crypto.getRandomValues(new Uint32Array(1))[0] | 0);
        r.gid = (r.gid || 0) + 1; r.forced = {};
        r.seats.forEach(s => { s.idle = 0; s.offSince = 0; s.left = false; });
        ok(); this.sendLobby(); await this.sendState(); this.register('playing'); return;
      }
      case 'act': {
        if (!r.st) return fail('No game.');
        const i = (d && d.seat) | 0, p = r.st.pl[i];
        if (!p || p.cid !== pid || p.bot) return fail('That is not your seat.');
        const a = d.a && typeof d.a === 'object' ? d.a : {};
        delete a.cheat; delete a.dice;
        if (r.forced && r.forced[i] !== undefined && a.t === 'roll') { this.g.force(a, r.forced[i]); delete r.forced[i]; }
        else if (r.lucky && r.lucky[i] !== undefined && a.t === 'roll') this.g.force(a, r.lucky[i]);
        const res = this.g.apply(r.st, i, a);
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
        if (!seat && !att.admin) return; const text = clean(d, 160); if (!text) return;
        const msg = { name: seat ? seat.name : att.name + ' (admin)', color: seat ? r.seats.indexOf(seat) : -1, text, at: now };
        r.chat.push(msg); if (r.chat.length > 60) r.chat.shift();
        await this.save(); this.broadcast('chat', msg); return;
      }
      case 'voice': {
        att.voice = !!(d && d.on); att.mic = !!(d && d.mic); att.spk = !!(d && d.spk); ws.serializeAttachment(att);
        this.broadcastVoice(); return;
      }
      case 'rtc': {
        const to = clean(d && d.to, 40); if (!to || to === pid || !d.data) return;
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
      case 'admin': {
        if (!att.admin) return fail('Admins only.');
        const res = await this.adminOp(d || {}, att.name);
        return reply(res);
      }
      case 'leave': {
        // leaving on purpose: out of the game straight away (only accidental drops get the 2 minutes)
        att.joined = false; ws.serializeAttachment(att);
        const st = r && r.st, i = r ? r.seats.findIndex(s => s.pid === pid) : -1;
        if (st && i >= 0 && st.phase !== 'over' && st.pl[i] && !st.pl[i].out) {
          this.g.forfeit(st, i, this.g.bye(r.seats[i].name));
          r.seats[i].offSince = 0; r.seats[i].left = true;
        }
        try { ws.close(1000, 'left'); } catch (x) { }
        this.closing = ws;
        try { await this.leftInner(pid, ws); } finally { this.closing = null; }
        return;
      }
    }
  }

  // ---------- admin powers ----------
  async adminOp(o, by) {
    const r = this.room; if (!r) return { ok: false, err: 'That room no longer exists.' };
    const st = r.st, g = this.g, i = o.seat | 0;
    const live = st && st.phase !== 'over';
    switch (o.op) {
      case 'say': { const t = clean(o.text, 160); if (!t) return { ok: false }; this.broadcast('notice', { text: 'Admin: ' + t, admin: true }); return { ok: true }; }
      case 'close': {
        this.broadcast('closed', { text: 'The admin closed this room.' });
        for (const w of this.sockets()) try { w.close(1000, 'closed'); } catch (x) { }
        try { await this.acc().roomGone(r.code); } catch (e) { }
        try { await this.ctx.storage.deleteAll(); } catch (e) { }
        this.room = null; return { ok: true };
      }
      case 'end': if (!live) return { ok: false, err: 'No game running.' }; g.end(st, 'The admin ended the game.'); break;
      case 'kick': {
        const s = r.seats[i]; if (!s) return { ok: false, err: 'No such player.' };
        if (live && st.pl[i] && !st.pl[i].out) { g.forfeit(st, i, s.name + ' was removed by the admin.'); s.left = true; s.offSince = 0; }
        else if (!r.st) r.seats.splice(i, 1);
        for (const w of this.sockets(s.pid)) { this.send(w, 'kicked'); try { w.close(1000, 'kicked'); } catch (x) { } }
        this.sendLobby(); break;
      }
      case 'dice': {
        if (!live || !st.pl[i]) return { ok: false, err: 'No such player.' };
        let v = o.v;
        if (r.game === 'tycoon') v = Array.isArray(v) ? v.slice(0, 2).map(x => Math.max(1, Math.min(6, x | 0))) : null;
        else if (r.game === 'snakes') v = (Array.isArray(v) ? v : [v]).slice(0, 2).map(x => Math.max(1, Math.min(6, x | 0)));
        else v = Math.max(1, Math.min(6, v | 0));
        if (!v) return { ok: false, err: 'Bad dice.' };
        r.forced = r.forced || {}; r.forced[i] = v;
        await this.save(); return { ok: true };
      }
      case 'lucky': {
        if (!live || !st.pl[i]) return { ok: false, err: 'No such player.' };
        r.lucky = r.lucky || {};
        if (o.v === null || o.v === undefined || o.v === 'off') { delete r.lucky[i]; await this.save(); return { ok: true, off: true }; }
        let v = o.v;
        if (r.game === 'tycoon') v = Array.isArray(v) ? v.slice(0, 2).map(x => Math.max(1, Math.min(6, x | 0))) : null;
        else if (r.game === 'snakes') v = (Array.isArray(v) ? v : [v]).slice(0, 2).map(x => Math.max(1, Math.min(6, x | 0)));
        else v = Math.max(1, Math.min(6, (Array.isArray(v) ? v[0] : v) | 0));
        if (!v) return { ok: false, err: 'Bad dice.' };
        r.lucky[i] = v; await this.save(); return { ok: true };
      }
      case 'turn': {
        if (!live || !st.pl[i] || st.pl[i].out) return { ok: false, err: 'No such player.' };
        if (r.game === 'tycoon') return { ok: false, err: 'In Desi Tycoon use "Play this move for them" or "Skip turn" instead.' };
        st.turn = i; st.phase = 'roll'; st.moves = []; st.sixes = 0; st.ev.push({ id: ++st.eid, k: 'turn', p: i }); break;
      }
      case 'auto': if (!live) return { ok: false, err: 'No game running.' }; if (g.actor(st) < 0) return { ok: false, err: 'Nothing to play.' }; g.bot(st); break;
      case 'skip': if (!live) return { ok: false, err: 'No game running.' }; if (g.skip) g.skip(st); else g.bot(st); break;
      case 'cash': if (!live || !g.cash) return { ok: false, err: 'Not in this game.' }; if (!g.cash(st, i, o.amt)) return { ok: false, err: 'Could not change the money.' }; break;
      case 'move': if (!live || !g.move) return { ok: false, err: 'Not in this game.' }; if (!g.move(st, i, o.k | 0, o.to)) return { ok: false, err: 'Could not move that.' }; break;
      case 'host': { const s = r.seats[i]; if (!s || s.bot) return { ok: false, err: 'Pick a person.' }; r.host = s.pid; this.sendLobby(); await this.save(); return { ok: true }; }
      case 'bot': { if (!live || !st.pl[i]) return { ok: false }; st.pl[i].bot = !st.pl[i].bot; break; }
      default: return { ok: false, err: 'Unknown admin action.' };
    }
    if (r.st) await this.sendState(); else await this.save();
    return { ok: true };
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
    if (r.st && seat && !still && !seat.offSince && !seat.left && r.st.phase !== 'over' && r.st.pl[i] && !r.st.pl[i].out) {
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
