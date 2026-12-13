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
    $('uh').hidden = m === 'login';
    $('ph').hidden = m === 'login';
    $('err').textContent = '';
  }
  $('tReg').onclick = function () { setMode('register'); };
  $('tLog').onclick = function () { setMode('login'); };
  $('goLogin').onclick = function () {
    setMode('login');
    $('auth').scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(function () { $('u').focus({ preventScroll: true }); }, 350);
  };

  fetch('/api/me').then(function (r) { return r.json(); }).then(function (j) {
    if (j.username) location.href = '/dashboard';
  }).catch(function () {});

  $('f').addEventListener('submit', function (e) {
    e.preventDefault();
    $('err').textContent = '';
    $('go').disabled = true;
    fetch('/api/' + mode, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: $('u').value, password: $('p').value })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (x.ok) location.href = '/dashboard';
        else { $('err').textContent = x.j.error || 'No se pudo completar'; $('go').disabled = false; }
      }).catch(function () { $('err').textContent = 'Sin conexión con el servidor. Inténtalo de nuevo.'; $('go').disabled = false; });
  });

  // ejemplo: botones para cambiar el estilo del perfil de muestra
  var demo = $('demo'), box = $('looks'), BG = {
    midnight: 'linear-gradient(135deg,#4b3bb0,#140e2b)', rose: 'linear-gradient(135deg,#ff2d8a,#1d0a24)',
    aurora: 'linear-gradient(135deg,#10d9a6,#08142a)', ember: 'linear-gradient(135deg,#ff7a1a,#1e0c08)',
    mono: 'linear-gradient(135deg,#8a8a92,#0c0c0e)', sakura: 'linear-gradient(135deg,#ff8fb8,#1f0f2a)'
  };
  function apply(p, btn) {
    demo.className = demo.className.split(' ').filter(function (c) { return !/^(bg|f|card|fx|ls)-/.test(c); })
      .concat(['bg-' + p.bgTheme, 'f-' + p.font, 'card-' + p.cardStyle, 'fx-' + p.effect, 'ls-' + p.linkStyle]).join(' ');
    demo.style.setProperty('--accent', p.accent);
    demo.style.setProperty('--dim', p.dim / 100);
    demo.style.setProperty('--blur', p.blur + 'px');
    Array.prototype.forEach.call(box.children, function (b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
    window.initProfile(demo);
  }
  (window.PRESETS || []).forEach(function (p, i) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'look';
    var dot = document.createElement('i'); dot.style.background = BG[p.bgTheme];
    b.appendChild(dot); b.appendChild(document.createTextNode(p.name));
    b.onclick = function () { apply(p, b); };
    box.appendChild(b);
    if (i === 0) b.setAttribute('aria-pressed', 'true');
  });
  window.initProfile(demo);
})();
