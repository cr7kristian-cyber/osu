(function () {
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, text, cls) {
    var e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Error'); return j; }); });
  }
  function act(url, body, ask) {
    if (ask && !confirm(ask)) return;
    post(url, body).then(load).catch(function (e) { $('err').textContent = e.message; });
  }
  function row(table, cells, head) {
    var tr = document.createElement('tr');
    cells.forEach(function (c) {
      var td = document.createElement(head ? 'th' : 'td');
      if (c instanceof Node) td.appendChild(c); else td.textContent = c;
      tr.appendChild(td);
    });
    table.appendChild(tr);
  }
  function link(u) {
    var a = el('a', '/' + u); a.href = '/' + u; a.target = '_blank'; a.rel = 'noopener';
    return a;
  }
  function btn(text, fn) { var b = el('button', text); b.type = 'button'; b.onclick = fn; return b; }

  function load() {
    $('err').textContent = '';
    fetch('/api/admin/users').then(function (r) {
      if (r.status === 403 || r.status === 401) { location.href = '/dashboard'; throw new Error('x'); }
      return r.json();
    }).then(function (d) {
      var rt = $('reports'); rt.innerHTML = '';
      var open = d.reports.filter(function (r) { return !r.resolved; });
      $('noRep').textContent = open.length ? '' : 'No hay reportes pendientes.';
      if (open.length) row(rt, ['Perfil', 'Motivo', 'Fecha', ''], true);
      open.forEach(function (r) {
        row(rt, [link(r.user), r.reason, new Date(r.time).toLocaleString('es'), (function () {
          var w = document.createElement('span');
          w.appendChild(btn('Suspender', function () { act('/api/admin/ban', { username: r.user, banned: true }, 'Suspender /' + r.user + '?'); }));
          w.appendChild(btn('Descartar', function () { act('/api/admin/resolve', { id: r.id }); }));
          return w;
        })()]);
      });

      var ut = $('users'); ut.innerHTML = '';
      $('count').textContent = d.users.length;
      row(ut, ['Usuario', 'Visitas', 'Estado', ''], true);
      d.users.sort(function (a, b) { return b.createdAt - a.createdAt; }).forEach(function (u) {
        var st = document.createElement('span');
        if (u.admin) st.appendChild(el('span', 'admin', 'tag'));
        if (u.banned) st.appendChild(el('span', 'suspendido', 'tag red'));
        var acts = document.createElement('span');
        if (!u.admin) {
          acts.appendChild(btn(u.banned ? 'Reactivar' : 'Suspender', function () {
            act('/api/admin/ban', { username: u.username, banned: !u.banned }, u.banned ? null : 'Suspender /' + u.username + '?');
          }));
          acts.appendChild(btn('Borrar', function () {
            act('/api/admin/delete-user', { username: u.username }, 'Borrar /' + u.username + ' para siempre?');
          }));
        }
        row(ut, [link(u.username), String(u.views), st, acts]);
      });
    }).catch(function (e) { if (e.message !== 'x') $('err').textContent = 'No se pudo cargar'; });
  }
  var tb = btn('Enviar aviso de prueba a Discord', function () {
    $('tmsg').textContent = 'Enviando...';
    post('/api/admin/test-webhook', {}).then(function () {
      $('tmsg').textContent = 'Enviado. Mira tu canal y la consola del servidor.';
    }).catch(function (e) { $('tmsg').textContent = e.message; });
  });
  tb.className = 'btn ghost small';
  var tm = el('span', ''); tm.id = 'tmsg'; tm.style.cssText = 'margin-left:10px;color:var(--muted);font-size:.88rem';
  var wrap = el('div'); wrap.style.marginBottom = '14px'; wrap.appendChild(tb); wrap.appendChild(tm);
  $('err').insertAdjacentElement('beforebegin', wrap);
  load();
})();
