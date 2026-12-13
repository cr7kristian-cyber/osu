(function () {
  var $ = function (id) { return document.getElementById(id); };
  var P = {}, L = [], username = '', dirty = false, seq = 0, timer = null;

  var SEGS = {
    avatarShape: [['circle', 'Círculo'], ['rounded', 'Redondeada'], ['square', 'Cuadrada']],
    layout: [['classic', 'Clásico'], ['portfolio', 'Portafolio'], ['minimal', 'Minimalista']],
    font: [['clean', 'Limpia'], ['geo', 'Geométrica'], ['serif', 'Con serifa'], ['grotesk', 'Moderna'], ['mono', 'Monoespaciada']],
    cardStyle: [['glass', 'Cristal'], ['solid', 'Sólida'], ['outline', 'Solo contorno']],
    linkStyle: [['soft', 'Suaves'], ['solid', 'De color'], ['outline', 'Con contorno']],
    effect: [['none', 'Ninguno'], ['glow', 'Brillo'], ['particles', 'Partículas']]
  };
  var BG = {
    midnight: 'linear-gradient(135deg,#4b3bb0,#140e2b)', rose: 'linear-gradient(135deg,#ff2d8a,#1d0a24)',
    aurora: 'linear-gradient(135deg,#10d9a6,#08142a)', ember: 'linear-gradient(135deg,#ff7a1a,#1e0c08)',
    mono: 'linear-gradient(135deg,#8a8a92,#0c0c0e)', sakura: 'linear-gradient(135deg,#ff8fb8,#1f0f2a)'
  };
  var CHIPS = ['#8b7cff', '#ff2d8a', '#2de2b6', '#ffb347', '#ff8fb8', '#4da3ff', '#ff5a5f', '#f2f2f2'];
  var KEYS = ['name', 'bio', 'avatar', 'background', 'music', 'musicTitle', 'accent', 'layout', 'cardStyle', 'font',
    'linkStyle', 'avatarShape', 'effect', 'bgTheme', 'dim', 'blur', 'discordId', 'showNow', 'showActivity'];

  /* ---------- estado ---------- */
  function markDirty(v) {
    dirty = v;
    $('state').classList.toggle('dirty', v);
    $('stateTxt').textContent = v ? 'Cambios sin guardar' : 'Todo guardado';
  }
  function change() { markDirty(true); progress(); schedulePreview(); }

  function setP(k, v) { P[k] = v; syncControls(); change(); }

  function syncControls() {
    Object.keys(SEGS).forEach(function (k) {
      var box = document.querySelector('[data-seg="' + k + '"]');
      Array.prototype.forEach.call(box.children, function (b) { b.setAttribute('aria-pressed', b.dataset.v === P[k] ? 'true' : 'false'); });
    });
    $('dimV').textContent = P.dim + '%';
    $('blurV').textContent = P.blur + ' px';
    Array.prototype.forEach.call($('looks').children, function (b) {
      var pr = window.PRESETS[+b.dataset.i];
      b.setAttribute('aria-pressed', ['accent', 'font', 'cardStyle', 'bgTheme', 'effect', 'linkStyle', 'dim', 'blur']
        .every(function (k) { return P[k] === pr[k]; }) ? 'true' : 'false');
    });
  }

  /* ---------- controles ---------- */
  Object.keys(SEGS).forEach(function (k) {
    var box = document.querySelector('[data-seg="' + k + '"]');
    SEGS[k].forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = o[1]; b.dataset.v = o[0];
      b.onclick = function () { setP(k, o[0]); };
      box.appendChild(b);
    });
  });
  window.PRESETS.forEach(function (pr, i) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'lk'; b.dataset.i = i;
    var sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = BG[pr.bgTheme]; sw.style.setProperty('--c', pr.accent);
    var n = document.createElement('span'); n.className = 'n'; n.textContent = pr.name;
    b.appendChild(sw); b.appendChild(n);
    b.onclick = function () {
      ['accent', 'font', 'cardStyle', 'bgTheme', 'effect', 'linkStyle', 'dim', 'blur'].forEach(function (k) { P[k] = pr[k]; });
      fillInputs(); syncControls(); change();
    };
    $('looks').appendChild(b);
  });
  CHIPS.forEach(function (c) {
    var b = document.createElement('button');
    b.type = 'button'; b.style.background = c; b.setAttribute('aria-label', 'Color ' + c);
    b.onclick = function () { P.accent = c; $('accent').value = c; change(); };
    $('chips').appendChild(b);
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-k]'), function (el) {
    el.addEventListener('input', function () {
      var k = el.dataset.k;
      P[k] = el.type === 'range' ? parseInt(el.value, 10) : el.type === 'checkbox' ? el.checked : el.value;
      if (el.type === 'range') syncControls();
      if (k === 'avatar' || k === 'background') upUi();
      change();
    });
  });
  function fillInputs() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-k]'), function (el) {
      if (el.type === 'checkbox') el.checked = P[el.dataset.k] !== false;
      else el.value = P[el.dataset.k] == null ? '' : P[el.dataset.k];
    });
    upUi();
  }

  /* ---------- subir imagen desde el celular ---------- */
  var upKind = '', MAXPX = { avatar: 600, background: 1800 };
  function upUi() {
    ['avatar', 'background'].forEach(function (k) {
      var b = document.querySelector('[data-rm="' + k + '"]');
      if (b) b.hidden = !P[k];
    });
  }
  function status(k, msg, bad) {
    var s = document.querySelector('[data-st="' + k + '"]');
    s.textContent = msg; s.className = 'upst' + (bad ? ' bad' : '');
  }
  function shrink(file, max) {
    if (file.type === 'image/gif') return Promise.resolve(file);
    return createImageBitmap(file).then(function (bm) {
      var sc = Math.min(1, max / Math.max(bm.width, bm.height));
      var c = document.createElement('canvas');
      c.width = Math.round(bm.width * sc); c.height = Math.round(bm.height * sc);
      c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
      return new Promise(function (res) {
        c.toBlob(function (b) {
          if (b && b.type === 'image/webp') return res(b);
          c.toBlob(function (b2) { res(b2 || file); }, 'image/jpeg', 0.85);
        }, 'image/webp', 0.85);
      });
    }).catch(function () { return file; });
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-up]'), function (b) {
    b.onclick = function () { upKind = b.dataset.up; $('file').value = ''; $('file').click(); };
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-rm]'), function (b) {
    b.onclick = function () { setP(b.dataset.rm, ''); fillInputs(); status(b.dataset.rm, ''); };
  });
  $('file').addEventListener('change', function () {
    var f = $('file').files[0], k = upKind;
    if (!f || !k) return;
    status(k, 'Subiendo...');
    shrink(f, MAXPX[k]).then(function (blob) {
      return fetch('/api/upload?kind=' + k, { method: 'POST', headers: { 'Content-Type': blob.type || f.type }, body: blob })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'No se pudo subir'); return j; }); });
    }).then(function (j) {
      setP(k, j.url); fillInputs(); status(k, 'Listo. Recuerda guardar.');
    }).catch(function (e) { status(k, e.message || 'No se pudo subir', true); });
  });

  /* ---------- enlaces ---------- */
  function renderLinks() {
    var box = $('links'); box.innerHTML = '';
    L.forEach(function (l, i) {
      var row = document.createElement('div'); row.className = 'lrow';
      var a = document.createElement('input'); a.placeholder = 'Nombre'; a.maxLength = 30; a.value = l.label; a.setAttribute('aria-label', 'Nombre del enlace ' + (i + 1));
      var b = document.createElement('input'); b.type = 'url'; b.inputMode = 'url'; b.placeholder = 'https://...'; b.value = l.url; b.setAttribute('aria-label', 'Dirección del enlace ' + (i + 1));
      a.oninput = function () { l.label = a.value; change(); };
      b.oninput = function () { l.url = b.value; change(); };
      var mv = document.createElement('div'); mv.className = 'mv';
      var up = document.createElement('button'); up.type = 'button'; up.textContent = '↑'; up.disabled = i === 0; up.setAttribute('aria-label', 'Subir');
      var dn = document.createElement('button'); dn.type = 'button'; dn.textContent = '↓'; dn.disabled = i === L.length - 1; dn.setAttribute('aria-label', 'Bajar');
      var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'rm'; rm.textContent = '✕'; rm.setAttribute('aria-label', 'Quitar');
      up.onclick = function () { L.splice(i - 1, 0, L.splice(i, 1)[0]); renderLinks(); change(); };
      dn.onclick = function () { L.splice(i + 1, 0, L.splice(i, 1)[0]); renderLinks(); change(); };
      rm.onclick = function () { L.splice(i, 1); renderLinks(); change(); };
      mv.appendChild(up); mv.appendChild(dn); mv.appendChild(rm);
      row.appendChild(a); row.appendChild(b); row.appendChild(mv);
      box.appendChild(row);
    });
    $('add').hidden = L.length >= 12;
  }
  $('add').onclick = function () { if (L.length < 12) { L.push({ label: '', url: '' }); renderLinks(); change(); var r = $('links').lastChild; if (r) r.firstChild.focus(); } };

  /* ---------- progreso ---------- */
  function progress() {
    var items = [
      ['name', 'tu nombre', !!P.name && P.name !== username, 'sec-identity'],
      ['bio', 'una descripción', !!P.bio && P.bio !== 'Hola, este es mi perfil.', 'sec-identity'],
      ['avatar', 'tu foto', !!P.avatar, 'sec-identity'],
      ['bg', 'un fondo', !!P.background, 'sec-look'],
      ['links', 'tus enlaces', L.some(function (l) { return l.label && l.url; }), 'sec-links'],
      ['extra', 'música o Discord', !!P.music || !!P.discordId, 'sec-music']
    ];
    var done = items.filter(function (x) { return x[2]; }).length;
    var pct = Math.round(done / items.length * 100);
    $('pct').textContent = pct + '%';
    $('bar').style.width = pct + '%';
    var td = $('todo'); td.innerHTML = '';
    var missing = items.filter(function (x) { return !x[2]; });
    if (!missing.length) { var ok = document.createElement('span'); ok.className = 'done'; ok.textContent = 'Tu perfil está completo.'; td.appendChild(ok); return; }
    td.appendChild(document.createTextNode('Te falta:'));
    missing.forEach(function (x) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = x[1];
      b.onclick = function () {
        document.body.classList.remove('see-preview'); setView('edit');
        var s = $(x[3]); s.open = true; s.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      td.appendChild(b);
    });
  }

  /* ---------- vista previa ---------- */
  function collect() {
    var o = {};
    KEYS.forEach(function (k) { o[k] = P[k]; });
    o.links = L.map(function (l) { return { label: l.label, url: l.url }; });
    return o;
  }
  function schedulePreview() { clearTimeout(timer); timer = setTimeout(preview, 250); }
  function preview() {
    var my = ++seq;
    fetch('/api/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(collect()) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (my !== seq || !j.html) return;
        var box = $('pv'), old = box.firstElementChild;
        if (old && window.stopProfile) window.stopProfile(old);
        box.innerHTML = j.html;
        window.initProfile(box.firstElementChild);
      }).catch(function () {});
  }

  /* ---------- vista móvil ---------- */
  function setView(v) {
    document.body.classList.toggle('see-preview', v === 'prev');
    Array.prototype.forEach.call($('vs').children, function (b) { b.setAttribute('aria-pressed', b.dataset.v === v ? 'true' : 'false'); });
    if (v === 'prev') preview();
    window.scrollTo(0, 0);
  }
  Array.prototype.forEach.call($('vs').children, function (b) { b.onclick = function () { setView(b.dataset.v); }; });

  /* ---------- cargar y guardar ---------- */
  function load(profile) {
    P = {}; KEYS.forEach(function (k) { P[k] = profile[k]; });
    L = (profile.links || []).map(function (l) { return { label: l.label, url: l.url }; });
    fillInputs(); renderLinks(); syncControls(); progress(); preview(); markDirty(false);
  }

  fetch('/api/me').then(function (r) { return r.json(); }).then(function (j) {
    if (!j.username) { location.href = '/'; return; }
    username = j.username;
    $('mylinkText').textContent = location.host + '/' + username;
    $('view').href = '/' + username;
    if (j.isAdmin) $('adminLink').hidden = false;
    if (j.banned) $('banned').hidden = false;
    load(j.profile);
  }).catch(function () { location.href = '/'; });

  $('copy').onclick = function () {
    var txt = location.protocol + '//' + location.host + '/' + username;
    var done = function () { $('copy').textContent = 'Copiado'; setTimeout(function () { $('copy').textContent = 'Copiar'; }, 1800); };
    try { navigator.clipboard.writeText(txt).then(done, function () { prompt('Copia tu enlace:', txt); }); }
    catch (e) { prompt('Copia tu enlace:', txt); }
  };

  $('save').onclick = function () {
    $('save').disabled = true; $('stateTxt').textContent = 'Guardando...';
    fetch('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(collect()) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        $('save').disabled = false;
        if (x.ok) { load(x.j.profile); $('stateTxt').textContent = 'Guardado'; }
        else { $('stateTxt').textContent = x.j.error || 'No se pudo guardar'; }
      }).catch(function () { $('save').disabled = false; $('stateTxt').textContent = 'Sin conexión. Inténtalo de nuevo.'; });
  };
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- cuenta ---------- */
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Error'); return j; }); });
  }
  $('pwf').addEventListener('submit', function (e) {
    e.preventDefault(); $('pmsg').className = 'err'; $('pmsg').textContent = '';
    post('/api/password', { current: $('pcur').value, next: $('pnew').value }).then(function () {
      $('pmsg').className = 'err ok'; $('pmsg').textContent = 'Contraseña cambiada.'; $('pwf').reset();
    }).catch(function (er) { $('pmsg').textContent = er.message; });
  });
  $('delf').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!confirm('¿Seguro? Se borrará tu cuenta para siempre.')) return;
    markDirty(false);
    post('/api/delete-account', { password: $('dpw').value }).then(function () { location.href = '/'; })
      .catch(function (er) { $('dmsg').textContent = er.message; });
  });
  $('out').onclick = function () {
    markDirty(false);
    fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(function () { location.href = '/'; });
  };
})();
