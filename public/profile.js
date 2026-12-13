// Comportamiento del perfil: musica, estado de Discord, particulas y reportes.
// initProfile(raiz) se usa en la pagina publica y en la vista previa del editor.
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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

    var d = root.querySelector('.pf-discord');
    if (d) {
      var names = { online: 'En línea', idle: 'Ausente', dnd: 'No molestar', offline: 'Desconectado' };
      var fail = function () {
        if (root.classList.contains('pv')) d.querySelector('.txt').textContent = 'Discord: aún sin estado (mira la ayuda)';
        else d.remove();
      };
      fetch('https://api.lanyard.rest/v1/users/' + encodeURIComponent(d.dataset.id))
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j.success) return fail();
          var s = j.data.discord_status || 'offline';
          d.querySelector('.dot').className = 'dot ' + s;
          var u = j.data.discord_user, t = u.global_name || u.username;
          var act = (j.data.activities || []).filter(function (a) { return a.type !== 4; })[0];
          d.querySelector('.txt').textContent = t + ' · ' + names[s] + (act ? ' · ' + act.name : '');
        }).catch(fail);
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
  }

  window.initProfile = initProfile;
  var r = document.querySelector('.pf');
  if (r && !r.classList.contains('pv') && document.body.classList.contains('pfbody')) initProfile(r);
})();
