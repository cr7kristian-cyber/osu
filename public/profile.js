// Comportamiento del perfil: musica, presencia de Discord (escuchando ahora y actividades),
// particulas y reportes. initProfile(raiz) se usa en la pagina publica y en la vista previa.
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ---------- particulas ---------- */
  function particles(root) {
    if (root._fxStop) { root._fxStop(); root._fxStop = null; }
    var cv = root.querySelector('.pf-canvas');
    if (!cv || reduce || !root.classList.contains('fx-particles')) return;
    var ctx = cv.getContext('2d'), W = 0, H = 0, dots = [], raf = 0, alive = true;
    var color = (getComputedStyle(root).getPropertyValue('--accent') || '#ffffff').trim();
    function size() {
      W = cv.width = root.clientWidth; H = cv.height = root.clientHeight;
      var n = Math.max(18, Math.min(46, Math.round(W * H / 22000)));
      dots = [];
      for (var i = 0; i < n; i++) dots.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.8 + .6,
        v: Math.random() * .35 + .12, a: Math.random() * .5 + .15, d: Math.random() * 6.28 });
    }
    function frame() {
      if (!alive || !root.isConnected) return;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = color;
      for (var i = 0; i < dots.length; i++) {
        var p = dots[i];
        p.y -= p.v; p.d += .01; p.x += Math.sin(p.d) * .25;
        if (p.y < -4) { p.y = H + 4; p.x = Math.random() * W; }
        ctx.globalAlpha = p.a; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }
    size(); frame();
    var onResize = function () { size(); };
    window.addEventListener('resize', onResize);
    root._fxStop = function () { alive = false; cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
  }

  /* ---------- presencia (Lanyard) ---------- */
  var cache = {};
  function getLanyard(id) {
    var c = cache[id] || (cache[id] = {});
    if (c.data && Date.now() - c.t < 10000) return Promise.resolve(c.data);
    if (c.p) return c.p;
    // primero el bot de osu; si no tiene datos de esa persona, Lanyard como respaldo
    c.p = fetch('/api/presence/' + encodeURIComponent(id)).then(function (r) { return r.json(); })
      .catch(function () { return { success: false }; })
      .then(function (j) {
        if (j && j.success) return j;
        return fetch('https://api.lanyard.rest/v1/users/' + encodeURIComponent(id)).then(function (r) { return r.json(); });
      })
      .then(function (j) { c.data = j; c.t = Date.now(); c.p = null; return j; },
            function (e) { c.p = null; throw e; });
    return c.p;
  }
  function fmt(ms) {
    ms = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(ms / 3600), m = Math.floor(ms % 3600 / 60), s = ms % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function assetUrl(a, which) {
    var v = a.assets && a.assets[which];
    if (!v) return '';
    if (v.indexOf('mp:external/') === 0) return 'https://media.discordapp.net/external/' + v.slice(12);
    if (v.indexOf('mp:') === 0) return 'https://media.discordapp.net/' + v.slice(3);
    if (v.indexOf('spotify:') === 0) return 'https://i.scdn.co/image/' + v.slice(8);
    if (a.application_id) return 'https://cdn.discordapp.com/app-assets/' + a.application_id + '/' + v + '.png';
    return '';
  }
  function art(url, letter, small) {
    var w = el('div', 'pf-art');
    w.appendChild(el('span', 'pf-ph', letter));
    var add = function (src, cls) {
      var i = el('img', cls); i.alt = ''; i.referrerPolicy = 'no-referrer'; i.src = src;
      i.addEventListener('error', function () { i.style.display = 'none'; });
      w.appendChild(i);
    };
    if (url) add(url, '');
    if (small) add(small, 'pf-art2');
    return w;
  }

  var NAMES = { online: 'En línea', idle: 'Ausente', dnd: 'No molestar', offline: 'Desconectado' };
  var KIND = { 0: 'Jugando', 1: 'Transmitiendo', 2: 'Escuchando', 3: 'Viendo', 5: 'Compitiendo' };

  function presence(root) {
    if (root._pStop) { root._pStop(); root._pStop = null; }
    var box = root.querySelector('.pf-presence');
    if (!box) return;
    var chip = box.querySelector('.pf-discord'), dot = chip.querySelector('.dot'), txt = chip.querySelector('.txt');
    var cust = box.querySelector('.pf-cust'), acts = box.querySelector('.pf-acts');
    var id = box.dataset.id, wantNow = box.dataset.now === '1', wantAct = box.dataset.act === '1';
    var preview = root.classList.contains('pv');
    var alive = true, first = true, timer = 0, tick = 0, sig = '', live = [];

    function stop() { alive = false; clearTimeout(timer); clearInterval(tick); }
    root._pStop = stop;

    function failFirst() {
      if (preview) txt.textContent = 'Discord: aún sin estado (mira la ayuda)';
      else { stop(); box.remove(); }
    }

    function buildSpotify(s) {
      var c = s.track_id ? el('a', 'pf-act pf-sp') : el('div', 'pf-act pf-sp');
      if (s.track_id) { c.href = 'https://open.spotify.com/track/' + encodeURIComponent(s.track_id); c.target = '_blank'; c.rel = 'noopener noreferrer'; }
      c.appendChild(art(s.album_art_url, '♪'));
      var x = el('div', 'pf-actx');
      var k = el('div', 'pf-kindrow');
      k.appendChild(el('span', 'pf-kind', 'Escuchando en Spotify'));
      var eq = el('span', 'pf-eq'); eq.appendChild(el('i')); eq.appendChild(el('i')); eq.appendChild(el('i'));
      k.appendChild(eq);
      x.appendChild(k);
      x.appendChild(el('strong', 'pf-t', s.song || 'Canción'));
      x.appendChild(el('span', 'pf-s', String(s.artist || '').replace(/;\s*/g, ', ')));
      var bar = el('div', 'pf-bar'), fill = el('i'); bar.appendChild(fill); x.appendChild(bar);
      var tm = el('div', 'pf-times'), cur = el('span', '', '0:00'), tot = el('span', '', '0:00');
      tm.appendChild(cur); tm.appendChild(tot); x.appendChild(tm);
      c.appendChild(x); acts.appendChild(c);
      live.push({ sp: true, ts: s.timestamps || {}, fill: fill, cur: cur, tot: tot });
    }
    function buildActivity(a) {
      var c = el('div', 'pf-act');
      c.appendChild(art(assetUrl(a, 'large_image'), (a.name || '?').charAt(0).toUpperCase(), assetUrl(a, 'small_image')));
      var x = el('div', 'pf-actx');
      var k = el('div', 'pf-kindrow');
      k.appendChild(el('span', 'pf-kind', KIND[a.type] || 'Actividad'));
      var time = el('span', 'pf-time');
      k.appendChild(time);
      x.appendChild(k);
      x.appendChild(el('strong', 'pf-t', a.name || ''));
      if (a.details) x.appendChild(el('span', 'pf-s', a.details));
      if (a.state) x.appendChild(el('span', 'pf-s', a.state));
      c.appendChild(x); acts.appendChild(c);
      live.push({ time: time, ts: a.timestamps || {} });
    }

    function render(d) {
      var s = d.discord_status || 'offline', u = d.discord_user || {};
      dot.className = 'dot ' + s;
      txt.textContent = (u.global_name || u.username || 'Discord') + ' · ' + NAMES[s];

      var cs = (d.activities || []).filter(function (a) { return a.type === 4; })[0];
      var ctext = cs && cs.state ? ((cs.emoji && cs.emoji.name && !cs.emoji.id ? cs.emoji.name + ' ' : '') + cs.state) : '';
      cust.textContent = ctext;

      var items = [];
      if (wantNow && d.listening_to_spotify && d.spotify) items.push({ sp: d.spotify });
      if (wantAct) (d.activities || []).forEach(function (a) {
        if (a.type === 4 || (a.type === 2 && a.name === 'Spotify')) return;
        if (items.length < 3) items.push({ a: a });
      });
      var ns = items.map(function (i) {
        return i.sp ? 'sp:' + i.sp.track_id : 'a:' + i.a.name + '|' + (i.a.details || '') + '|' + (i.a.state || '') + '|' + ((i.a.timestamps || {}).start || '');
      }).join('#');
      if (ns !== sig) {
        sig = ns; acts.innerHTML = ''; live = [];
        items.forEach(function (i) { if (i.sp) buildSpotify(i.sp); else buildActivity(i.a); });
      } else {   // misma cancion: solo refrescar los tiempos
        items.forEach(function (i, n) { if (live[n]) live[n].ts = (i.sp ? i.sp.timestamps : i.a.timestamps) || {}; });
      }
      update();
    }

    function update() {
      var now = Date.now();
      live.forEach(function (l) {
        var st = l.ts.start, en = l.ts.end;
        if (l.sp) {
          var tot = (en || 0) - (st || 0), cur = Math.min(Math.max(now - st, 0), tot);
          l.fill.style.width = (tot > 0 ? cur / tot * 100 : 0) + '%';
          l.cur.textContent = fmt(cur); l.tot.textContent = fmt(tot);
        } else if (l.time) {
          l.time.textContent = st && !en ? fmt(now - st) : '';
        }
      });
    }

    function poll() {
      if (!alive) return;
      if (!root.isConnected) return stop();
      if (document.hidden && !first) { timer = setTimeout(poll, 12000); return; }
      getLanyard(id).then(function (j) {
        if (!alive) return;
        if (!j || !j.success) { if (first) failFirst(); }
        else render(j.data);
        first = false;
        if (alive) timer = setTimeout(poll, 12000);
      }).catch(function () {
        if (first) failFirst();
        first = false;
        if (alive) timer = setTimeout(poll, 20000);
      });
    }
    tick = setInterval(function () { if (!root.isConnected) return stop(); update(); }, 1000);
    poll();
  }

  /* ---------- perfil ---------- */
  function initProfile(root) {
    Array.prototype.forEach.call(root.querySelectorAll('img.pf-ico'), function (img) {
      var hide = function () { img.style.visibility = 'hidden'; };
      img.addEventListener('error', hide);
      if (img.complete && img.naturalWidth === 0) hide();
    });

    var btn = root.querySelector('.pf-play'), aud = root.querySelector('.pf-audio');
    if (btn && aud) {
      var PLAY = btn.innerHTML, PAUSE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
      btn.addEventListener('click', function () {
        if (aud.paused) { aud.play().catch(function () {}); btn.innerHTML = PAUSE; btn.setAttribute('aria-label', 'Pausar'); }
        else { aud.pause(); btn.innerHTML = PLAY; btn.setAttribute('aria-label', 'Reproducir'); }
      });
    }

    var rf = root.querySelector('.pf-rform');
    if (rf) {
      rf.addEventListener('submit', function (e) {
        e.preventDefault();
        var m = rf.querySelector('.pf-rmsg');
        m.textContent = 'Enviando...';
        fetch('/api/report', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: rf.dataset.user, reason: rf.querySelector('textarea').value })
        }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
          .then(function (x) {
            m.textContent = x.ok ? 'Gracias, lo revisaremos.' : (x.j.error || 'Error');
            if (x.ok) rf.reset();
          }).catch(function () { m.textContent = 'Sin conexión'; });
      });
    }
    particles(root);
    presence(root);
  }

  window.initProfile = initProfile;
  window.stopProfile = function (root) {
    if (!root) return;
    if (root._fxStop) { root._fxStop(); root._fxStop = null; }
    if (root._pStop) { root._pStop(); root._pStop = null; }
  };
  var r = document.querySelector('.pf');
  if (r && !r.classList.contains('pv') && document.body.classList.contains('pfbody')) initProfile(r);
})();
