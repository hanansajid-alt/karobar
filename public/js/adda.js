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
  A.logout = function () { return fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' }).then(function () { location.href = '/'; }); };
})();
