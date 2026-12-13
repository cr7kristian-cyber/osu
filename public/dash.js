(function () {
  var $ = function (id) { return document.getElementById(id); };
  var fields = ['name', 'bio', 'avatar', 'background', 'layout', 'accent', 'music', 'musicTitle', 'discordId'];
  var username = '';

  function addRow(l) {
    if ($('links').children.length >= 12) return;
    var row = document.createElement('div');
    row.className = 'row';
    var a = document.createElement('input'); a.placeholder = 'Nombre'; a.maxLength = 30; a.value = (l && l.label) || '';
    var b = document.createElement('input'); b.placeholder = 'https://...'; b.type = 'url'; b.value = (l && l.url) || '';
    var x = document.createElement('button'); x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', 'Quitar');
    x.onclick = function () { row.remove(); };
    row.appendChild(a); row.appendChild(b); row.appendChild(x);
    $('links').appendChild(row);
  }
  $('add').onclick = function () { addRow(); };

  function fill(p) {
    fields.forEach(function (f) { if ($(f)) $(f).value = p[f] || (f === 'accent' ? '#ff2d8a' : ''); });
    $('links').innerHTML = '';
    (p.links || []).forEach(addRow);
  }

  function collect() {
    var p = {};
    fields.forEach(function (f) { p[f] = $(f).value; });
    p.links = Array.prototype.map.call($('links').children, function (r) {
      return { label: r.children[0].value, url: r.children[1].value };
    });
    return p;
  }

  fetch('/api/me').then(function (r) { return r.json(); }).then(function (j) {
    if (!j.username) { location.href = '/'; return; }
    username = j.username;
    if (j.isAdmin) $('adminLink').hidden = false;
    if (j.banned) $('banned').hidden = false;
    $('view').href = '/' + username;
    fill(j.profile);
  });

  $('save').onclick = function () {
    $('msg').className = ''; $('msg').textContent = 'Guardando...';
    fetch('/api/profile', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(collect())
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (x.ok) { fill(x.j.profile); $('msg').className = 'ok'; $('msg').textContent = 'Guardado'; }
        else { $('msg').className = 'err'; $('msg').textContent = x.j.error || 'Error'; }
      }).catch(function () { $('msg').className = 'err'; $('msg').textContent = 'Sin conexion'; });
  };

  $('out').onclick = function () {
    fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then(function () { location.href = '/'; });
  };

  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Error'); return j; }); });
  }
  $('pwf').addEventListener('submit', function (e) {
    e.preventDefault();
    $('pmsg').className = 'err'; $('pmsg').textContent = '';
    post('/api/password', { current: $('pcur').value, next: $('pnew').value }).then(function () {
      $('pmsg').className = 'err ok'; $('pmsg').textContent = 'Contraseña cambiada';
      $('pwf').reset();
    }).catch(function (er) { $('pmsg').textContent = er.message; });
  });
  $('delf').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!confirm('Seguro? Se borrara tu cuenta para siempre.')) return;
    post('/api/delete-account', { password: $('dpw').value }).then(function () { location.href = '/'; })
      .catch(function (er) { $('dmsg').textContent = er.message; });
  });
})();
