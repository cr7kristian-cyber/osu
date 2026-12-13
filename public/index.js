(function () {
  var mode = 'register';
  var $ = function (id) { return document.getElementById(id); };
  $('host').textContent = location.host + '/';
  function setMode(m) {
    mode = m;
    $('tReg').classList.toggle('on', m === 'register');
    $('tLog').classList.toggle('on', m === 'login');
    $('go').textContent = m === 'register' ? 'Crear mi perfil' : 'Entrar';
    $('p').autocomplete = m === 'register' ? 'new-password' : 'current-password';
    $('err').textContent = '';
  }
  $('tReg').onclick = function () { setMode('register'); };
  $('tLog').onclick = function () { setMode('login'); };

  fetch('/api/me').then(function (r) { return r.json(); }).then(function (j) {
    if (j.username) location.href = '/dashboard';
  });

  $('f').addEventListener('submit', function (e) {
    e.preventDefault();
    $('err').textContent = '';
    fetch('/api/' + mode, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: $('u').value, password: $('p').value })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (x.ok) location.href = '/dashboard';
        else $('err').textContent = x.j.error || 'Error';
      }).catch(function () { $('err').textContent = 'Sin conexion con el servidor'; });
  });
})();
