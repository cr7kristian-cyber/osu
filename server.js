// osu - servidor sin dependencias (solo Node 18+).
// Cuentas, perfiles publicos en /usuario, editor en /dashboard.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');

// Lee .env (KEY=VALOR por linea) sin pisar variables ya definidas por el panel.
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/).forEach(line => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (!m || line.trim().startsWith('#')) return;
    const v = m[2].replace(/^(['"])(.*)\1$/, '$2');
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  });
} catch (e) { /* sin .env: todo sigue funcionando */ }

const PORT = process.env.PORT || 18113;
const SITE_NAME = process.env.SITE_NAME || 'osu';
const PUB = path.join(__dirname, 'public');
const DATA = path.join(__dirname, 'data');
const DBF = path.join(DATA, 'db.json');

fs.mkdirSync(DATA, { recursive: true });
const UPDIR = path.join(DATA, 'uploads');
fs.mkdirSync(UPDIR, { recursive: true });
let db = { users: {}, sessions: {} };
try { db = JSON.parse(fs.readFileSync(DBF, 'utf8')); } catch (e) {}
db.users = db.users || {};
db.sessions = db.sessions || {};

function save() {
  const tmp = DBF + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, DBF);
}
let saveTimer = null;
function saveSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; save(); }, 30000);
}
const seenViews = new Map(); // ip|usuario -> ultima visita
setInterval(() => {
  const now = Date.now();
  for (const [k, t] of seenViews) if (now - t > 1800000) seenViews.delete(k);
}, 600000).unref();

// iconos por dominio (Simple Icons)
const ICONS = {
  'instagram.com': 'instagram', 'tiktok.com': 'tiktok', 'youtube.com': 'youtube', 'youtu.be': 'youtube',
  'discord.gg': 'discord', 'discord.com': 'discord', 'github.com': 'github', 'x.com': 'x', 'twitter.com': 'x',
  'twitch.tv': 'twitch', 'open.spotify.com': 'spotify', 'spotify.com': 'spotify', 'steamcommunity.com': 'steam',
  'store.steampowered.com': 'steam', 't.me': 'telegram', 'telegram.org': 'telegram', 'facebook.com': 'facebook',
  'reddit.com': 'reddit', 'soundcloud.com': 'soundcloud', 'snapchat.com': 'snapchat', 'roblox.com': 'roblox',
  'kick.com': 'kick', 'pinterest.com': 'pinterest', 'wa.me': 'whatsapp', 'whatsapp.com': 'whatsapp'
};
function iconFor(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '').replace(/^m\./, '');
    return ICONS[h] || '';
  } catch (e) { return ''; }
}

const RESERVED = new Set(['api', 'login', 'register', 'dashboard', 'dash', 'admin', 'static',
  'public', 'style', 'app', 'profile', 'index', 'about', 'terms', 'privacy', 'help', 'support',
  'settings', 'null', 'undefined', 'favicon']);

db.reports = db.reports || [];
const ADMIN_ENV = (process.env.ADMIN_USERS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
// Admin: ADMIN_USERS (si existe) o la primera cuenta creada (queda fijada en db.adminUser)
if (!ADMIN_ENV.length && !db.adminUser) {
  let oldest = null;
  for (const k in db.users) if (!oldest || db.users[k].createdAt < oldest.createdAt) oldest = db.users[k];
  if (oldest) { db.adminUser = oldest.username; save(); }
}
function isAdmin(u) {
  if (!u) return false;
  return ADMIN_ENV.length ? ADMIN_ENV.includes(u.username) : u.username === db.adminUser;
}

// ---------- avisos a Discord (webhook opcional) ----------
const WEBHOOK = (process.env.DISCORD_WEBHOOK_URL || '').trim();
const WEBHOOK_OK = /^https:\/\/(?:ptb\.|canary\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(WEBHOOK);
if (WEBHOOK && !WEBHOOK_OK) console.warn('DISCORD_WEBHOOK_URL no tiene el formato esperado; avisos desactivados');
console.log('Avisos a Discord: ' + (WEBHOOK_OK ? 'ACTIVADOS' : 'desactivados (falta DISCORD_WEBHOOK_URL en .env)'));

function reportPayload(user, reason) {
  const site = (process.env.SITE_URL || '').trim().replace(/\/$/, '');
  const clean = String(reason).replace(/[\u0000-\u001f]/g, ' ').slice(0, 300);
  return {
    username: SITE_NAME,
    content: `**Nuevo reporte** sobre \`${user}\`\n> ${clean.replace(/\n/g, ' ')}` + (site ? `\nRevisar: ${site}/admin` : ''),
    allowed_mentions: { parse: [] }   // evita @everyone / @roles inyectados en el motivo
  };
}
function notifyDiscord(payload) {
  if (!WEBHOOK_OK) return;
  try {
    const body = JSON.stringify(payload);
    const u = new URL(WEBHOOK);
    const rq = https.request({ hostname: u.hostname, path: u.pathname, method: 'POST', timeout: 5000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } },
      r => { console.log('Aviso a Discord: respuesta HTTP ' + r.statusCode + (r.statusCode === 204 ? ' (enviado)' : ' (revisa el webhook)')); r.resume(); });
    rq.on('timeout', () => rq.destroy(new Error('tiempo agotado')));
    rq.on('error', e => console.log('Aviso a Discord: fallo (' + (e.code || e.message) + ')'));
    rq.end(body);
  } catch (e) { console.log('Aviso a Discord: error interno (' + e.message + ')'); }
}

// ---------- utilidades ----------
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function cleanUrl(v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (v.length > 500) return '';
  try {
    const u = new URL(v);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.href;
  } catch (e) { return ''; }
}
const cssUrl = u => u.replace(/[\s'"()\\<>]/g, ch => '%' + ch.charCodeAt(0).toString(16).padStart(2, '0'));

function sanitizeProfile(p) {
  p = p || {};
  const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  const pick = (v, list, def) => (list.includes(v) ? v : def);
  const localImg = v => (/^\/u\/[a-f0-9]{24}\.(jpg|png|gif|webp)$/.test(String(v || '').trim()) ? String(v).trim() : cleanUrl(v));
  const num = (v, lo, hi, def) => { v = parseInt(v, 10); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; };
  const links = (Array.isArray(p.links) ? p.links : []).slice(0, 12).map(l => ({
    label: str(l && l.label, 30), url: cleanUrl(l && l.url)
  })).filter(l => l.label && l.url);
  const accent = /^#[0-9a-f]{6}$/i.test(p.accent || '') && String(p.accent).toLowerCase() !== '#000000' ? String(p.accent).toLowerCase() : '#8b7cff';
  return {
    name: str(p.name, 40),
    bio: str(p.bio, 200),
    avatar: localImg(p.avatar),
    background: localImg(p.background),
    music: cleanUrl(p.music),
    musicTitle: str(p.musicTitle, 60),
    accent,
    layout: pick(p.layout, ['classic', 'portfolio', 'minimal'], 'classic'),
    cardStyle: pick(p.cardStyle, ['glass', 'solid', 'outline'], 'glass'),
    font: pick(p.font, ['clean', 'geo', 'serif', 'grotesk', 'mono'], 'clean'),
    linkStyle: pick(p.linkStyle, ['soft', 'solid', 'outline'], 'soft'),
    avatarShape: pick(p.avatarShape, ['circle', 'rounded', 'square'], 'circle'),
    effect: pick(p.effect, ['none', 'glow', 'particles'], 'glow'),
    bgTheme: pick(p.bgTheme, ['midnight', 'rose', 'aurora', 'ember', 'mono', 'sakura'], 'midnight'),
    dim: num(p.dim, 0, 80, 40),
    blur: num(p.blur, 0, 30, 16),
    discordId: /^\d{15,25}$/.test(String(p.discordId || '')) ? String(p.discordId) : '',
    showNow: p.showNow !== false && p.showNow !== 'false',
    showActivity: p.showActivity !== false && p.showActivity !== 'false',
    links
  };
}

function hashPw(pw, salt) {
  return crypto.scryptSync(pw, salt, 64).toString('hex');
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function verifyPw(u, pw) {
  const h = Buffer.from(hashPw(String(pw || '').slice(0, 100), u.salt), 'hex');
  return crypto.timingSafeEqual(h, Buffer.from(u.hash, 'hex'));
}
function dropSessions(username, keepHash) {
  for (const k in db.sessions) if (db.sessions[k].user === username && k !== keepHash) delete db.sessions[k];
}
function removeUser(username) {
  const gone = db.users[username];
  if (gone && gone.uploads) gone.uploads.forEach(f => { try { fs.unlinkSync(path.join(UPDIR, f.name)); } catch (e) {} });
  dropSessions(username, '');
  delete db.users[username];
  db.reports.forEach(r => { if (r.user === username) r.resolved = true; });
}

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(c => {
    const i = c.indexOf('=');
    if (i > 0) out[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim());
  });
  return out;
}

function currentUser(req) {
  const sid = parseCookies(req).sid;
  if (!sid) return null;
  const s = db.sessions[sha(sid)];
  if (!s || s.exp < Date.now()) return null;
  return db.users[s.user] || null;
}

function isHttps(req) {
  return req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted ||
    (req.headers['cf-visitor'] || '').includes('"https"');
}

function setSession(req, res, username) {
  const token = crypto.randomBytes(32).toString('hex');
  const days = 30;
  db.sessions[sha(token)] = { user: username, exp: Date.now() + days * 864e5 };
  save();
  res.setHeader('Set-Cookie',
    `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${days * 86400}${isHttps(req) ? '; Secure' : ''}`);
}

// IP real del visitante: detras de Cloudflare se usa CF-Connecting-IP,
// pero SOLO si la conexion viene de un rango oficial de Cloudflare (no se puede falsificar).
const CF_RANGES = ['173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22']
  .map(c => { const [ip, b] = c.split('/'); const bits = +b;
    return { net: ipToInt(ip), mask: bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0 }; });
function ipToInt(ip) { return ip.split('.').reduce((a, o) => ((a << 8) + (+o)) >>> 0, 0); }
function clientIp(req) {
  let ip = req.socket.remoteAddress || 'x';
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) {
    const n = ipToInt(ip);
    if (CF_RANGES.some(r => ((n & r.mask) >>> 0) === (r.net & r.mask) >>> 0)) {
      const real = String(req.headers['cf-connecting-ip'] || '').trim();
      if (/^[0-9a-fA-F:.]{3,45}$/.test(real)) return real;
    }
  }
  return ip;
}

// limite de intentos por IP
const hits = new Map();
function limited(req, max = 15, windowMs = 10 * 60 * 1000, key = 'auth') {
  const ip = clientIp(req);
  const now = Date.now();
  const hk = key + '|' + ip;
  const arr = (hits.get(hk) || []).filter(t => now - t < windowMs);
  arr.push(now);
  hits.set(hk, arr);
  return arr.length > max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) if (!v.some(t => now - t < 600000)) hits.delete(k);
  let ch = false;
  for (const k in db.sessions) if (db.sessions[k].exp < now) { delete db.sessions[k]; ch = true; }
  if (ch) save();
}, 600000).unref();

function readBody(req, limit = 50000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new Error('too big')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (e) { reject(new Error('bad json')); }
    });
    req.on('error', reject);
  });
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

// ---------- subida de imagenes ----------
const EXT_MIME = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
function sniff(buf) {   // el tipo se decide por el CONTENIDO, no por el nombre ni el Content-Type
  if (buf.length < 12) return null;
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'jpg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'png';
  const h = buf.slice(0, 6).toString('latin1');
  if (h === 'GIF87a' || h === 'GIF89a') return 'gif';
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}
function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too big')); req.destroy(); return; } chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
function usedUploads(u) {
  return new Set([u.profile.avatar, u.profile.background].map(x => String(x || '').replace(/^\/u\//, '')));
}
function cleanupUploads(u) {   // borra las imagenes que el perfil ya no usa (con 10 min de margen)
  if (!u.uploads) return;
  const used = usedUploads(u), now = Date.now();
  u.uploads = u.uploads.filter(f => {
    if (used.has(f.name) || now - f.time < 600000) return true;
    try { fs.unlinkSync(path.join(UPDIR, f.name)); } catch (e) {}
    return false;
  });
}
function ownLocal(u, prof) {   // solo puedes usar imagenes subidas por ti
  const mine = new Set((u.uploads || []).map(f => '/u/' + f.name));
  ['avatar', 'background'].forEach(k => { if (prof[k].startsWith('/u/') && !mine.has(prof[k])) prof[k] = ''; });
  return prof;
}
async function upload(req, res, url) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Metodo no permitido' });
  const u = currentUser(req);
  if (!u) return json(res, 401, { error: 'No has iniciado sesion' });
  if (limited(req, 40, 600000, 'up')) return json(res, 429, { error: 'Demasiadas subidas, espera unos minutos' });
  const kind = url.searchParams.get('kind');
  const max = kind === 'avatar' ? 4 * 1048576 : kind === 'background' ? 8 * 1048576 : 0;
  if (!max) return json(res, 400, { error: 'Tipo de imagen no valido' });
  const len = parseInt(req.headers['content-length'] || '0', 10);
  if (!len) return json(res, 411, { error: 'Falta el archivo' });
  if (len > max) { res.setHeader('Connection', 'close'); return json(res, 413, { error: 'La imagen pesa mas de ' + (max / 1048576) + ' MB' }); }
  let buf;
  try { buf = await readRaw(req, max); } catch (e) { return json(res, 413, { error: 'La imagen es demasiado grande' }); }
  const ext = sniff(buf);
  if (!ext) return json(res, 415, { error: 'Formato no valido. Usa JPG, PNG, GIF o WebP' });
  cleanupUploads(u);
  u.uploads = u.uploads || [];
  const total = u.uploads.reduce((a, f) => a + f.size, 0);
  if (u.uploads.length >= 10 || total + buf.length > 40 * 1048576)
    return json(res, 413, { error: 'Llegaste al limite de imagenes guardadas. Cambia tu foto o fondo, guarda, y vuelve a intentar.' });
  const name = crypto.randomBytes(12).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(UPDIR, name), buf);
  u.uploads.push({ name, size: buf.length, time: Date.now(), kind });
  save();
  return json(res, 200, { url: '/u/' + name });
}

// ---------- presencia desde el bot de Discord ----------
// El bot envia (POST) el estado de los usuarios vinculados; la pagina solo lo lee (GET).
const PRESENCE = new Map();            // discordId -> { t, data }
const PRESENCE_TTL = 90000;
function presenceKeyOk(req) {
  const key = process.env.PRESENCE_KEY || '';
  if (key.length < 16) return false;
  const got = Buffer.from(String(req.headers['x-presence-key'] || ''));
  const want = Buffer.from(key);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
function linkedIds() {
  const s = new Set();
  for (const k in db.users) { const u = db.users[k]; if (!u.banned && u.profile && u.profile.discordId) s.add(u.profile.discordId); }
  return s;
}
async function presenceApi(req, res, url) {
  const m = url.pathname.match(/^\/api\/presence\/(\d{15,25})$/);
  if (m && req.method === 'GET') {
    if (limited(req, 300, 60000, 'prget')) return json(res, 429, { success: false });
    const e = PRESENCE.get(m[1]);
    res.setHeader('Cache-Control', 'no-store');
    if (!e || Date.now() - e.t > PRESENCE_TTL || !linkedIds().has(m[1])) return json(res, 200, { success: false });
    return json(res, 200, { success: true, data: e.data });
  }
  if (url.pathname === '/api/presence-ids' && req.method === 'GET') {
    if (!presenceKeyOk(req)) return json(res, 401, { error: 'Clave invalida' });
    return json(res, 200, { ids: Array.from(linkedIds()) });
  }
  if (url.pathname === '/api/presence-push' && req.method === 'POST') {
    if (!presenceKeyOk(req)) return json(res, 401, { error: 'Clave invalida' });
    let body;
    try { body = await readBody(req, 600000); } catch (e) { return json(res, 400, { error: 'Peticion invalida' }); }
    const ids = linkedIds(), now = Date.now();
    let n = 0;
    for (const id in (body.users || {})) {
      if (!ids.has(id) || !/^\d{15,25}$/.test(id)) continue;
      const d = body.users[id];
      if (!d || typeof d !== 'object') continue;
      PRESENCE.set(id, { t: now, data: d }); n++;
    }
    return json(res, 200, { ok: true, saved: n });
  }
  return null;
}

// ---------- API ----------
async function api(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/me') {
    const u = currentUser(req);
    return json(res, 200, u ? { username: u.username, profile: u.profile, isAdmin: isAdmin(u), banned: !!u.banned } : { username: null });
  }
  if (req.method === 'GET' && url.pathname === '/api/admin/users') {
    if (!isAdmin(currentUser(req))) return json(res, 403, { error: 'Sin permiso' });
    return json(res, 200, {
      users: Object.values(db.users).map(x => ({ username: x.username, name: x.profile.name, createdAt: x.createdAt,
        views: x.views || 0, banned: !!x.banned, admin: isAdmin(x) })),
      reports: db.reports.slice().reverse()
    });
  }
  if (url.pathname === '/api/upload') return upload(req, res, url);
  if (url.pathname === '/api/presence-push' || url.pathname === '/api/presence-ids' || url.pathname.startsWith('/api/presence/')) {
    const r = await presenceApi(req, res, url); if (r !== null) return r;
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Metodo no permitido' });
  if (!/application\/json/.test(req.headers['content-type'] || ''))
    return json(res, 415, { error: 'Content-Type invalido' });

  let body;
  try { body = await readBody(req); } catch (e) { return json(res, 400, { error: 'Peticion invalida' }); }

  if (url.pathname === '/api/register') {
    if (limited(req)) return json(res, 429, { error: 'Demasiados intentos, espera unos minutos' });
    const username = String(body.username || '').toLowerCase();
    const pw = String(body.password || '');
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return json(res, 400, { error: 'Usuario: 3-20 letras minusculas, numeros o _' });
    if (RESERVED.has(username)) return json(res, 400, { error: 'Ese nombre esta reservado' });
    if (pw.length < 8 || pw.length > 100) return json(res, 400, { error: 'La contrasena debe tener 8 a 100 caracteres' });
    if (db.users[username]) return json(res, 409, { error: 'Ese usuario ya existe' });
    const salt = crypto.randomBytes(16).toString('hex');
    db.users[username] = {
      username, salt, hash: hashPw(pw, salt), createdAt: Date.now(),
      profile: sanitizeProfile({ name: username, bio: 'Hola, este es mi perfil.' })
    };
    if (!ADMIN_ENV.length && !db.adminUser) db.adminUser = username;
    save();
    setSession(req, res, username);
    return json(res, 200, { ok: true });
  }

  if (url.pathname === '/api/login') {
    if (limited(req)) return json(res, 429, { error: 'Demasiados intentos, espera unos minutos' });
    const u = db.users[String(body.username || '').toLowerCase()];
    const pw = String(body.password || '');
    // se calcula siempre el hash para no revelar si el usuario existe
    const salt = u ? u.salt : 'x'.repeat(32);
    const h = Buffer.from(hashPw(pw.slice(0, 100), salt), 'hex');
    const good = u && crypto.timingSafeEqual(h, Buffer.from(u.hash, 'hex'));
    if (!good) return json(res, 401, { error: 'Usuario o contrasena incorrectos' });
    setSession(req, res, u.username);
    return json(res, 200, { ok: true });
  }

  if (url.pathname === '/api/logout') {
    const sid = parseCookies(req).sid;
    if (sid) { delete db.sessions[sha(sid)]; save(); }
    res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; Max-Age=0');
    return json(res, 200, { ok: true });
  }

  if (url.pathname === '/api/profile') {
    const u = currentUser(req);
    if (!u) return json(res, 401, { error: 'No has iniciado sesion' });
    u.profile = ownLocal(u, sanitizeProfile(body));
    cleanupUploads(u);
    save();
    return json(res, 200, { ok: true, profile: u.profile });
  }

  if (url.pathname === '/api/preview') {
    const u = currentUser(req);
    if (!u) return json(res, 401, { error: 'No has iniciado sesion' });
    if (limited(req, 600, 600000, 'prev')) return json(res, 429, { error: 'Demasiadas vistas previas, espera un momento' });
    const prof = ownLocal(u, sanitizeProfile(body));
    return json(res, 200, { html: profileFragment({ username: u.username, profile: prof, views: u.views }, true) });
  }

  if (url.pathname === '/api/password') {
    const u = currentUser(req);
    if (!u) return json(res, 401, { error: 'No has iniciado sesion' });
    if (limited(req, 10, 600000, 'pw')) return json(res, 429, { error: 'Demasiados intentos, espera unos minutos' });
    const next = String(body.next || '');
    if (!verifyPw(u, body.current)) return json(res, 403, { error: 'La contrasena actual es incorrecta' });
    if (next.length < 8 || next.length > 100) return json(res, 400, { error: 'La nueva contrasena debe tener 8 a 100 caracteres' });
    u.salt = crypto.randomBytes(16).toString('hex');
    u.hash = hashPw(next, u.salt);
    const sid = parseCookies(req).sid;
    dropSessions(u.username, sid ? sha(sid) : '');
    save();
    return json(res, 200, { ok: true });
  }

  if (url.pathname === '/api/delete-account') {
    const u = currentUser(req);
    if (!u) return json(res, 401, { error: 'No has iniciado sesion' });
    if (limited(req, 10, 600000, 'pw')) return json(res, 429, { error: 'Demasiados intentos, espera unos minutos' });
    if (isAdmin(u)) return json(res, 403, { error: 'La cuenta de administrador no se puede borrar desde aqui' });
    if (!verifyPw(u, body.password)) return json(res, 403, { error: 'Contrasena incorrecta' });
    removeUser(u.username);
    save();
    res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; Max-Age=0');
    return json(res, 200, { ok: true });
  }

  if (url.pathname === '/api/report') {
    if (limited(req, 5, 600000, 'report')) return json(res, 429, { error: 'Demasiados reportes, intenta mas tarde' });
    const target = db.users[String(body.username || '').toLowerCase()];
    const reason = String(body.reason || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
    if (!target) return json(res, 404, { error: 'Perfil no encontrado' });
    if (reason.length < 3) return json(res, 400, { error: 'Escribe el motivo' });
    const by = sha(clientIp(req)).slice(0, 10);
    const dup = db.reports.some(r => !r.resolved && r.user === target.username && r.by === by);
    if (!dup) {
      db.reports.push({ id: crypto.randomBytes(6).toString('hex'), user: target.username, reason, by, time: Date.now(), resolved: false });
      if (db.reports.length > 500) db.reports.splice(0, db.reports.length - 500);
      save();
      notifyDiscord(reportPayload(target.username, reason));
    }
    return json(res, 200, { ok: true });
  }

  if (url.pathname.startsWith('/api/admin/')) {
    const me = currentUser(req);
    if (!isAdmin(me)) return json(res, 403, { error: 'Sin permiso' });
    if (url.pathname === '/api/admin/test-webhook') {
      if (!WEBHOOK_OK) return json(res, 400, { error: 'Webhook no configurado: revisa el archivo .env y reinicia el servidor' });
      notifyDiscord({ username: SITE_NAME, content: 'Prueba de aviso: si ves esto, los reportes llegaran a este canal.', allowed_mentions: { parse: [] } });
      return json(res, 200, { ok: true });
    }
    const target = db.users[String(body.username || '').toLowerCase()];
    if (url.pathname === '/api/admin/ban') {
      if (!target) return json(res, 404, { error: 'Usuario no encontrado' });
      if (isAdmin(target)) return json(res, 400, { error: 'No puedes suspender al administrador' });
      target.banned = !!body.banned;
      save();
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/admin/delete-user') {
      if (!target) return json(res, 404, { error: 'Usuario no encontrado' });
      if (isAdmin(target)) return json(res, 400, { error: 'No puedes borrar al administrador' });
      removeUser(target.username);
      save();
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/admin/resolve') {
      const r = db.reports.find(x => x.id === String(body.id || ''));
      if (!r) return json(res, 404, { error: 'Reporte no encontrado' });
      r.resolved = true;
      save();
      return json(res, 200, { ok: true });
    }
  }

  return json(res, 404, { error: 'No encontrado' });
}

// ---------- pagina publica ----------
const FONT_Q = {
  clean: 'Instrument+Sans:wght@400;600;700', geo: 'Sora:wght@400;600;700',
  serif: 'Fraunces:opsz,wght@9..144,400..700', grotesk: 'Space+Grotesk:wght@400;600;700',
  mono: 'JetBrains+Mono:wght@400;700'
};
const EYE_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

// Fragmento HTML del perfil. Lo usan la pagina publica y la vista previa del editor.
function profileFragment(u, preview) {
  const p = u.profile;
  const cls = ['pf', preview ? 'pv' : '', 'lay-' + p.layout, 'card-' + p.cardStyle, 'f-' + p.font,
    'ls-' + p.linkStyle, 'av-' + p.avatarShape, 'fx-' + p.effect, 'bg-' + p.bgTheme,
    p.background ? 'has-bg' : ''].filter(Boolean).join(' ');
  const style = `--accent:${esc(p.accent)};--dim:${p.dim / 100};--blur:${p.blur}px;` +
    (p.background ? `--pf-img:url('${cssUrl(p.background)}');` : '');
  const shown = p.name || u.username;

  const avatar = p.avatar
    ? `<img class="pf-avatar" src="${esc(p.avatar)}" alt="" referrerpolicy="no-referrer">`
    : `<div class="pf-avatar pf-initial" aria-hidden="true">${esc(shown.trim().charAt(0).toUpperCase() || '?')}</div>`;

  const discord = p.discordId
    ? `<div class="pf-presence" data-id="${esc(p.discordId)}" data-now="${p.showNow ? 1 : 0}" data-act="${p.showActivity ? 1 : 0}"><div class="pf-discord"><span class="dot"></span><span class="txt">Discord</span></div><div class="pf-cust"></div><div class="pf-acts"></div></div>` : '';

  const links = p.links.map((l, i) => {
    const ic = iconFor(l.url);
    const img = ic ? `<img class="pf-ico" src="https://cdn.simpleicons.org/${ic}/ffffff" alt="" width="22" height="22" referrerpolicy="no-referrer">` : '<span class="pf-ico"></span>';
    return `<a class="pf-link" style="--i:${i}" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer nofollow">${img}<span class="pf-lbl">${esc(l.label)}</span><span class="pf-arr" aria-hidden="true">&#8599;</span></a>`;
  }).join('');

  const sp = p.music.match(/^https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist|episode)\/([A-Za-z0-9]+)/);
  let music = '';
  if (sp) {
    music = `<iframe class="pf-spotify" src="https://open.spotify.com/embed/${sp[1]}/${sp[2]}?theme=0" height="${sp[1] === 'track' || sp[1] === 'episode' ? 152 : 232}" allow="autoplay; encrypted-media; clipboard-write" loading="lazy" title="Spotify"></iframe>`;
  } else if (p.music) {
    music = `<div class="pf-player"><button class="pf-play" type="button" aria-label="Reproducir"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></button><span class="pf-song">${esc(p.musicTitle || 'Musica')}</span><audio class="pf-audio" src="${esc(p.music)}" loop preload="none"></audio></div>`;
  }

  const report = preview ? '' : `
    <details class="pf-report"><summary>Reportar</summary>
      <form class="pf-rform" data-user="${esc(u.username)}">
        <textarea maxlength="300" rows="3" placeholder="Que problema tiene este perfil?" required></textarea>
        <button type="submit">Enviar reporte</button> <span class="pf-rmsg"></span>
      </form>
    </details>`;

  return `<div class="${cls}" style="${style}">
  <canvas class="pf-canvas" aria-hidden="true"></canvas>
  <main class="pf-card">
    <div class="pf-head">${avatar}<div class="pf-id"><h1 class="pf-name">${esc(shown)}</h1>${p.bio ? `<p class="pf-bio">${esc(p.bio)}</p>` : ''}</div></div>
    ${discord}
    ${links ? `<nav class="pf-links">${links}</nav>` : ''}
    ${music}
    <div class="pf-meta"><span class="pf-views">${EYE_SVG} ${Number(u.views || 0).toLocaleString('es')}</span>${report}</div>
  </main>
  ${preview ? '' : `<a class="pf-foot" href="/">${esc(SITE_NAME)}</a>`}
</div>`;
}

function renderProfile(u) {
  const p = u.profile;
  const shown = p.name || u.username;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(shown)} | ${esc(SITE_NAME)}</title>
<meta name="description" content="${esc(p.bio)}">
<meta property="og:title" content="${esc(shown)}">
<meta property="og:description" content="${esc(p.bio)}">
${p.avatar ? `<meta property="og:image" content="${esc(p.avatar.startsWith('/') ? (process.env.SITE_URL || '').replace(/\/$/, '') + p.avatar : p.avatar)}">` : ''}
<meta name="theme-color" content="#08070b">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${FONT_Q[p.font]}&display=swap">
<link rel="stylesheet" href="/profile.css?v=3">
</head><body class="pfbody">
${profileFragment(u, false)}
<script src="/profile.js?v=3"></script>
</body></html>`;
}

// ---------- estaticos ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };

function serveFile(res, file) {
  fs.readFile(file, (err, buf) => {
    if (err) return notFound(res);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}
function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><body class="home"><main class="box"><h1>404</h1><p>Esta pagina no existe.</p><a class="btn" href="/">Inicio</a></main>');
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src * data:; media-src *; connect-src 'self' https://api.lanyard.rest; " +
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; frame-src https://open.spotify.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const url = new URL(req.url, 'http://x');
    const p = decodeURIComponent(url.pathname);
    if (p.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Metodo no permitido' });

    if (p === '/') return serveFile(res, path.join(PUB, 'index.html'));
    if (p === '/dashboard') return serveFile(res, path.join(PUB, 'dash.html'));
    if (p === '/admin') return serveFile(res, path.join(PUB, 'admin.html'));

    const m = p.match(/^\/([a-zA-Z0-9_]{3,20})\/?$/);
    if (m) {
      const u = db.users[m[1].toLowerCase()];
      if (u && !u.banned) {
        const vk = clientIp(req) + '|' + u.username;
        if (!seenViews.has(vk)) { seenViews.set(vk, Date.now()); u.views = (u.views || 0) + 1; saveSoon(); }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(renderProfile(u));
      }
    }
    const um = p.match(/^\/u\/([a-f0-9]{24})\.(jpg|png|gif|webp)$/);
    if (um) {
      return fs.readFile(path.join(UPDIR, um[1] + '.' + um[2]), (err, buf) => {
        if (err) return notFound(res);
        res.writeHead(200, { 'Content-Type': EXT_MIME[um[2]], 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=31536000, immutable' });
        res.end(buf);
      });
    }
    // archivos estaticos dentro de /public (sin salir de la carpeta)
    const f = path.normalize(path.join(PUB, p));
    if (f.startsWith(PUB + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile()) return serveFile(res, f);
    return notFound(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: 'Error del servidor' });
  }
});

server.listen(PORT, () => console.log(`${SITE_NAME} escuchando en el puerto ${PORT}`));
