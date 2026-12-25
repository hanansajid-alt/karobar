/* Desi Adda shared helpers: who is signed in, sign-in gate, small UI bits. */
(function () {
  var K = window.K = window.K || {};
  var A = K.Adda = {};
  var mePromise = null;
  A.me = function () {
    if (!mePromise) mePromise = fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return j && j.ok ? j.user : null; })
      .catch(function () { return 'offline'; });
    return mePromise;
  };
  // send people who aren't signed in to the hub, and bring them back here afterwards
  A.gate = function () {
    return A.me().then(function (u) {
      if (u && u !== 'offline') { A.user = u; return u; }
      if (u === 'offline') { A.user = null; return null; }
      location.replace('/?next=' + encodeURIComponent(location.pathname + location.search + location.hash));
      return new Promise(function () { });
    });
  };
  A.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // round photo, or the first letter on a coloured disc
  A.avatar = function (name, pic, color, size) {
    size = size || 34;
    var st = 'width:' + size + 'px;height:' + size + 'px;border-radius:50%;flex:none;display:inline-grid;place-items:center;overflow:hidden;font:800 ' + Math.round(size * 0.46) + 'px \'Baloo 2\',system-ui;color:#fff;background:' + (color || '#6b5bd6') + ';box-shadow:0 0 0 2px rgba(255,255,255,.85)';
    if (pic && /^https:\/\//.test(pic)) return '<span style="' + st + '"><img src="' + A.esc(pic) + '" alt="" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover"></span>';
    return '<span style="' + st + '">' + A.esc(String(name || '?').trim().charAt(0).toUpperCase() || '?') + '</span>';
  };
  // Phones play the games upright. The installed Android app locks to portrait; elsewhere, turning the phone
  // sideways shows a "turn it back" card instead of a squashed board.
  A.isPhone = function () { return Math.min(screen.width, screen.height) < 600 && matchMedia('(pointer:coarse)').matches; };
  A.keepUpright = function () {
    if (!A.isPhone() || A._upright) return; A._upright = true;
    try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('portrait').catch(function () { }); } catch (e) { }
    var d = document.createElement('div'); d.id = 'daTurn'; d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;inset:0;z-index:99;display:none;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;background:#141a3a;color:#fff4dc;text-align:center;font:700 18px "Nunito Sans",system-ui';
    d.innerHTML = '<svg width="84" height="84" viewBox="0 0 24 24" fill="none" stroke="#f3cc2f" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/><path d="M20 8a8 8 0 0 1 0 8" opacity=".6"/><path d="M4 16a8 8 0 0 1 0-8" opacity=".6"/></svg><div style="font:800 26px \'Baloo 2\',system-ui">Turn your phone upright</div><div style="opacity:.8;max-width:30ch">The game is made for holding your phone straight. Your game keeps going in the meantime.</div>';
    var check = function () { var side = innerWidth > innerHeight; d.style.display = side ? 'flex' : 'none'; };
    var soon = function () { check(); [150, 400, 900].forEach(function (ms) { setTimeout(check, ms); }); };
    var add = function () { document.body.appendChild(d); soon(); };
    if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
    addEventListener('resize', soon); addEventListener('orientationchange', soon);
  };
  A.logout = function () { return fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' }).then(function () { location.href = '/'; }); };
})();
