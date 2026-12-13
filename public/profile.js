// Reproductor de musica y estado de Discord (via Lanyard) en la pagina publica.
(function () {
  var btn = document.getElementById('play'), aud = document.getElementById('aud');
  if (btn && aud) {
    btn.addEventListener('click', function () {
      if (aud.paused) { aud.play().catch(function () {}); btn.innerHTML = '&#10074;&#10074;'; }
      else { aud.pause(); btn.innerHTML = '&#9658;'; }
    });
  }
  var d = document.getElementById('discord');
  if (d) {
    var names = { online: 'En linea', idle: 'Ausente', dnd: 'No molestar', offline: 'Desconectado' };
    fetch('https://api.lanyard.rest/v1/users/' + encodeURIComponent(d.dataset.id))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.success) { document.getElementById('dtext').textContent = 'Discord (une el servidor Lanyard)'; return; }
        var s = j.data.discord_status || 'offline';
        document.getElementById('ddot').className = 'dot ' + s;
        var t = j.data.discord_user.global_name || j.data.discord_user.username;
        var act = (j.data.activities || []).filter(function (a) { return a.type !== 4; })[0];
        document.getElementById('dtext').textContent = t + ' · ' + names[s] + (act ? ' · ' + act.name : '');
      }).catch(function () {});
  }
  var rf = document.getElementById('rf');
  if (rf) {
    rf.addEventListener('submit', function (e) {
      e.preventDefault();
      var m = document.getElementById('rmsg');
      m.textContent = 'Enviando...';
      fetch('/api/report', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: rf.dataset.user, reason: document.getElementById('rr').value })
      }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (x) {
          m.textContent = x.ok ? 'Gracias, lo revisaremos.' : (x.j.error || 'Error');
          if (x.ok) rf.reset();
        }).catch(function () { m.textContent = 'Sin conexion'; });
    });
  }
})();
