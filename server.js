// Conecta · Inicio de sesión y recuperación de cuenta
// Servidor hecho solo con módulos incluidos en Node.js 22.13 o superior (sin npm install).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { one, all, run } = require('./lib/db');
const sec = require('./lib/security');
const mail = require('./lib/mail');
const { layout, pages } = require('./lib/views');

const PORT = Number(process.env.PORT) || 3000;
const DEMO = process.env.DEMO_MODE === '1';
const MIN = 60 * 1000;
const CODE_MINUTES = 10;
const LOCK_MINUTES = 15;
const MAX_FAILED = 3;
const now = () => Date.now();

// ---------- utilidades ----------
const fmt = (ms) => new Date(ms).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'short' });

function deviceName(ua = '') {
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  const o = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'otro sistema';
  return `${b} en ${o}`;
}

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function clientIp(req) {
  if (process.env.TRUST_PROXY === '1' || process.env.RENDER) {
    const f = req.headers['x-forwarded-for'];
    if (f) return String(f).split(',')[0].trim();
  }
  return req.socket.remoteAddress || '';
}

const isHttps = (req) => req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';

function setCookie(res, req, name, value, maxAgeSec) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSec}`];
  if (isHttps(req)) parts.push('Secure');
  const prev = res.getHeader('Set-Cookie') || [];
  res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : [prev]), parts.join('; ')]);
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const cleanEmail = (e) => String(e || '').trim().toLowerCase().slice(0, 254);

// ---------- sesiones (guardadas en la base de datos) ----------
const SESSION_TTL = 12 * 60 * MIN;

function loadSession(req, res) {
  const c = parseCookies(req);
  let s = c.csid ? one('SELECT * FROM sessions WHERE sid = ?', c.csid) : null;
  if (s && s.expires_at < now()) { run('DELETE FROM sessions WHERE sid = ?', s.sid); s = null; }
  if (!s) s = newSession(req, res, null, {});
  else s.data = JSON.parse(s.data || '{}');
  let did = c.cdid;
  if (!did || did.length < 20) { did = sec.randomId(18); setCookie(res, req, 'cdid', did, 400 * 24 * 3600); }
  s.deviceId = did;
  return s;
}

function newSession(req, res, userId, data) {
  const sid = sec.randomId(32);
  const t = now();
  data.csrf = data.csrf || sec.randomId(24);
  run('INSERT INTO sessions (sid, user_id, data, device_id, ua, ip, created_at, last_seen, expires_at) VALUES (?,?,?,?,?,?,?,?,?)',
    sid, userId, JSON.stringify(data), parseCookies(req).cdid || null, String(req.headers['user-agent'] || '').slice(0, 300), clientIp(req), t, t, t + SESSION_TTL);
  setCookie(res, req, 'csid', sid, SESSION_TTL / 1000);
  return { sid, user_id: userId, data };
}

function saveSession(req, s) {
  run('UPDATE sessions SET data = ?, last_seen = ?, expires_at = ?, device_id = ?, ua = ?, ip = ? WHERE sid = ?',
    JSON.stringify(s.data), now(), now() + SESSION_TTL, s.deviceId, String(req.headers['user-agent'] || '').slice(0, 300), clientIp(req), s.sid);
}

// Inicia sesión: crea una sesión nueva (evita fijación de sesión) y conserva las preferencias
function login(req, res, s, userId) {
  run('DELETE FROM sessions WHERE sid = ?', s.sid);
  const ns = newSession(req, res, userId, { prefs: s.data.prefs || {} });
  ns.deviceId = s.deviceId;
  return ns;
}

// ---------- respuestas ----------
function send(res, status, body, type = 'text/html; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(body);
}
const redirect = (res, to) => { res.writeHead(303, { Location: to }); res.end(); };

function render(ctx, page, status = 200, extra = {}) {
  const { res, s, user } = ctx;
  const prefs = (user ? JSON.parse(user.prefs || '{}') : s.data.prefs) || {};
  const html = layout({ title: page.title, aside: page.aside, main: page.main(s.data.csrf), user, prefs, csrfToken: s.data.csrf, single: page.single, ...extra });
  send(res, status, html);
}

function flash(s, f) { s.data.flash = f; }
function takeFlash(s) { const f = s.data.flash; delete s.data.flash; return f; }

// ---------- lógica de negocio ----------
function userPrefs(ctx) { return (ctx.user ? JSON.parse(ctx.user.prefs || '{}') : ctx.s.data.prefs) || {}; }

function attemptsFor(email) {
  return one('SELECT * FROM attempts WHERE email = ?', email) || { email, failed: 0, locked_until: 0 };
}

function newBackupCodes(userId) {
  const codes = Array.from({ length: 8 }, sec.backupCode);
  run('UPDATE users SET backup_codes = ? WHERE id = ?', JSON.stringify(codes.map(sec.hashCode)), userId);
  return codes;
}

async function issueCode(ctx, user, rec) {
  run('UPDATE codes SET used = 1 WHERE user_id = ? AND used = 0', user.id);
  const code = sec.sixDigits();
  const minutes = userPrefs(ctx).tiempo || JSON.parse(user.prefs || '{}').tiempo ? CODE_MINUTES * 2 : CODE_MINUTES;
  const r = run('INSERT INTO codes (user_id, code_hash, expires_at, sent_at) VALUES (?,?,?,?)', user.id, sec.hashCode(code), now() + minutes * MIN, now());
  rec.codeId = Number(r.lastInsertRowid);
  const result = await mail.codeMail(user.email, user.nombre, code, minutes);
  rec.demo = DEMO && result.simulated ? code : null;
}

function closeOtherSessions(userId, keepSid) {
  run('DELETE FROM sessions WHERE user_id = ? AND sid <> ?', userId, keepSid || '');
}

function validNewPassword(body, email) {
  const pw = String(body.password || '');
  const errors = sec.passwordProblems(pw, { email });
  if (pw !== String(body.password2 || '')) errors.push('Las contraseñas no coinciden.');
  return { pw, errors };
}

const appUrl = (req) => process.env.APP_URL || `${isHttps(req) ? 'https' : 'http'}://${req.headers.host}`;

// ---------- rutas ----------
const routes = { GET: {}, POST: {} };
const get = (p, h) => { routes.GET[p] = h; };
const post = (p, h) => { routes.POST[p] = h; };
const needUser = (h) => (ctx) => (ctx.user ? h(ctx) : redirect(ctx.res, '/login'));
const needGuest = (h) => (ctx) => (ctx.user ? redirect(ctx.res, '/inicio') : h(ctx));

get('/', (ctx) => redirect(ctx.res, ctx.user ? '/inicio' : '/login'));

get('/login', needGuest((ctx) => render(ctx, pages.login({ info: takeFlash(ctx.s) }))));

post('/login', needGuest(async (ctx) => {
  const { req, res, s, body } = ctx;
  if (!sec.rateLimit('login:' + clientIp(req), 30, 10 * MIN)) return render(ctx, pages.login({ error: { title: 'Demasiados intentos', text: 'Espera unos minutos e inténtalo de nuevo.' } }), 429);
  const email = cleanEmail(body.email);
  const password = String(body.password || '');
  const a = attemptsFor(email);
  if (a.locked_until > now()) return render(ctx, pages.bloqueo({ seconds: Math.ceil((a.locked_until - now()) / 1000) }));

  const user = email ? one('SELECT * FROM users WHERE email = ?', email) : null;
  const ok = user ? sec.verifyPassword(password, user.pass_hash) : (sec.verifyPassword(password, 'scrypt$00$00'), false);
  if (!ok) {
    const failed = a.failed + 1;
    if (failed >= MAX_FAILED) {
      run('INSERT INTO attempts (email, failed, locked_until) VALUES (?,0,?) ON CONFLICT(email) DO UPDATE SET failed = 0, locked_until = excluded.locked_until', email, now() + LOCK_MINUTES * MIN);
      return render(ctx, pages.bloqueo({ seconds: LOCK_MINUTES * 60 }));
    }
    run('INSERT INTO attempts (email, failed, locked_until) VALUES (?,?,0) ON CONFLICT(email) DO UPDATE SET failed = excluded.failed', email, failed);
    const left = MAX_FAILED - failed;
    return render(ctx, pages.login({ email, error: { title: 'El correo o la contraseña no coinciden', text: `Revisa si está activado Bloq Mayús. Te ${left === 1 ? 'queda 1 intento' : `quedan ${left} intentos`} antes de un bloqueo de ${LOCK_MINUTES} minutos. Si no la recuerdas, <a href="/recuperar">recupérala aquí</a>.` } }), 401);
  }

  run('DELETE FROM attempts WHERE email = ?', email);
  const ns = login(req, res, s, user.id);
  ctx.s = ns;
  const ua = String(req.headers['user-agent'] || '');
  const known = one('SELECT id FROM devices WHERE user_id = ? AND device_id = ?', user.id, s.deviceId);
  const hasDevices = one('SELECT COUNT(*) AS n FROM devices WHERE user_id = ?', user.id).n > 0;
  const t = now();
  if (!known && hasDevices) {
    run('INSERT INTO events (user_id, kind, status, device_id, ua, ip, created_at) VALUES (?,?,?,?,?,?,?)', user.id, 'alerta', 'pendiente', s.deviceId, ua, clientIp(req), t);
    mail.alertMail(user.email, user.nombre, deviceName(ua), fmt(t), appUrl(req));
  } else {
    run('INSERT INTO events (user_id, kind, status, device_id, ua, ip, created_at) VALUES (?,?,?,?,?,?,?)', user.id, 'login', 'ok', s.deviceId, ua, clientIp(req), t);
  }
  run('INSERT INTO devices (user_id, device_id, ua, first_seen, last_seen) VALUES (?,?,?,?,?) ON CONFLICT(user_id, device_id) DO UPDATE SET last_seen = excluded.last_seen, ua = excluded.ua', user.id, s.deviceId, ua, t, t);
  saveSession(req, ns);
  return redirect(res, '/inicio');
}));

get('/registro', needGuest((ctx) => render(ctx, pages.registro({}))));

post('/registro', needGuest((ctx) => {
  const { req, res, s, body } = ctx;
  if (!sec.rateLimit('reg:' + clientIp(req), 10, 10 * MIN)) return render(ctx, pages.registro({ errors: ['Demasiados intentos. Espera unos minutos.'] }), 429);
  const nombre = String(body.nombre || '').trim().slice(0, 60);
  const email = cleanEmail(body.email);
  const errors = [];
  if (!nombre) errors.push('Escribe tu nombre.');
  if (!EMAIL_RE.test(email)) errors.push('Escribe un correo válido, por ejemplo: maria@gmail.com');
  else if (one('SELECT id FROM users WHERE email = ?', email)) errors.push('Ya existe una cuenta con ese correo. Si no recuerdas tu contraseña, usa "¿Olvidaste tu contraseña?".');
  const v = validNewPassword(body, email);
  errors.push(...v.errors);
  if (errors.length) return render(ctx, pages.registro({ nombre, email, errors }), 400);
  const r = run('INSERT INTO users (nombre, email, pass_hash, prefs, created_at) VALUES (?,?,?,?,?)', nombre, email, sec.hashPassword(v.pw), JSON.stringify(s.data.prefs || {}), now());
  const id = Number(r.lastInsertRowid);
  run('INSERT INTO events (user_id, kind, status, device_id, ua, ip, created_at) VALUES (?,?,?,?,?,?,?)', id, 'registro', 'ok', s.deviceId, String(req.headers['user-agent'] || ''), clientIp(req), now());
  s.data.newCodes = newBackupCodes(id);
  s.data.newCodesFirst = true;
  return redirect(res, '/codigos');
}));

get('/codigos', (ctx) => {
  const c = ctx.s.data.newCodes;
  if (!c) return redirect(ctx.res, '/');
  return render(ctx, pages.codigos({ codes: c, nuevo: !!ctx.s.data.newCodesFirst }));
});

get('/codigos/descargar', (ctx) => {
  const c = ctx.s.data.newCodes;
  if (!c) return redirect(ctx.res, '/');
  ctx.res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="conecta-codigos-de-respaldo.txt"' });
  ctx.res.end(`Códigos de respaldo de Conecta\nCada código sirve una sola vez para recuperar tu cuenta.\n\n${c.join('\n')}\n`);
});

// ----- Recuperación de contraseña (RF03 a RF11, RF16) -----
get('/recuperar', needGuest((ctx) => {
  const rec = ctx.s.data.rec || {};
  render(ctx, pages.recuperar({ email: rec.email || '', method: rec.method || 'correo', error: takeFlash(ctx.s) }));
}));

post('/recuperar', needGuest(async (ctx) => {
  const { req, res, s, body } = ctx;
  const email = cleanEmail(body.email);
  const method = ['correo', 'respaldo'].includes(body.method) ? body.method : 'correo';
  if (!EMAIL_RE.test(email)) return render(ctx, pages.recuperar({ email, method, error: { title: 'Revisa tu correo', text: 'Escribe el correo con el que creaste tu cuenta, por ejemplo: maria@gmail.com' } }), 400);
  if (!sec.rateLimit('rec:' + clientIp(req), 10, 10 * MIN)) return render(ctx, pages.recuperar({ email, method, error: { title: 'Demasiadas solicitudes', text: 'Espera unos minutos e inténtalo de nuevo.' } }), 429);
  const rec = { email, method, tries: 0 };
  const user = one('SELECT * FROM users WHERE email = ?', email);
  rec.userId = user ? user.id : null;
  if (method === 'correo') {
    if (user) await issueCode(ctx, user, rec);
    else rec.fakeExp = now() + CODE_MINUTES * MIN; // misma respuesta aunque la cuenta no exista
  }
  s.data.rec = rec;
  return redirect(res, '/recuperar/codigo');
}));

function codeState(rec) {
  if (rec.method !== 'correo') return { seconds: 0, canResend: false, canExtend: false };
  const c = rec.codeId ? one('SELECT * FROM codes WHERE id = ?', rec.codeId) : null;
  const exp = c ? c.expires_at : rec.fakeExp || now();
  const sent = c ? c.sent_at : (rec.fakeSent || exp - CODE_MINUTES * MIN);
  return { c, seconds: Math.max(0, Math.ceil((exp - now()) / 1000)), canResend: now() - sent >= 30 * 1000, canExtend: c ? c.extended < 2 : (rec.fakeExt || 0) < 2 };
}

get('/recuperar/codigo', needGuest((ctx) => {
  const rec = ctx.s.data.rec;
  if (!rec) return redirect(ctx.res, '/recuperar');
  const st = codeState(rec);
  const f = takeFlash(ctx.s);
  render(ctx, pages.codigo({ email: rec.email, method: rec.method, ...st, error: f && f.kind === 'err' ? f : null, info: f && f.kind !== 'err' ? f : null, demoCode: rec.demo }));
}));

post('/recuperar/codigo', needGuest((ctx) => {
  const { res, s, body } = ctx;
  const rec = s.data.rec;
  if (!rec) return redirect(res, '/recuperar');
  const input = String(body.code || '').trim();
  const fail = (title, text) => { flash(s, { kind: 'err', title, text }); return redirect(res, '/recuperar/codigo'); };
  rec.tries = (rec.tries || 0) + 1;
  if (rec.tries > 10) { delete s.data.rec; flash(s, { kind: 'err', title: 'Demasiados intentos', text: 'Por seguridad empieza de nuevo.' }); return redirect(res, '/recuperar'); }

  if (rec.method === 'correo') {
    const c = rec.codeId ? one('SELECT * FROM codes WHERE id = ?', rec.codeId) : null;
    if (!/^\d{6}$/.test(input)) return fail('Faltan números', 'El código tiene 6 números. Revisa el último correo que te enviamos.');
    if (!c || c.used) return fail('El código no es correcto', 'Revisa el último correo que te enviamos. No necesitas empezar de nuevo.');
    if (c.expires_at < now()) return fail('Ese código ya venció', 'Toca "Enviar código nuevamente" y te mandamos uno nuevo.');
    if (c.attempts >= 5) return fail('Demasiados intentos con este código', 'Pide un código nuevo.');
    if (!sec.safeEqual(sec.hashCode(input), c.code_hash)) {
      run('UPDATE codes SET attempts = attempts + 1 WHERE id = ?', c.id);
      const left = 4 - c.attempts;
      return fail('El código no es correcto', `Revisa el último correo que te enviamos. Te ${left === 1 ? 'queda 1 intento' : `quedan ${left} intentos`} con este código.`);
    }
    run('UPDATE codes SET used = 1 WHERE id = ?', c.id);
  } else {
    const user = rec.userId ? one('SELECT * FROM users WHERE id = ?', rec.userId) : null;
    const list = user ? JSON.parse(user.backup_codes || '[]') : [];
    const h = sec.hashCode(input);
    const idx = list.findIndex((x) => sec.safeEqual(x, h));
    if (idx < 0) return fail('El código de respaldo no es correcto', 'Revisa que lo hayas escrito igual, con o sin guion. Cada código sirve una sola vez.');
    list.splice(idx, 1);
    run('UPDATE users SET backup_codes = ? WHERE id = ?', JSON.stringify(list), user.id);
  }
  rec.verified = now();
  return redirect(res, '/recuperar/nueva');
}));

post('/recuperar/tiempo', needGuest((ctx) => {
  const { res, s } = ctx;
  const rec = s.data.rec;
  if (!rec) return redirect(res, '/recuperar');
  const st = codeState(rec);
  if (st.canExtend) {
    if (st.c) run('UPDATE codes SET expires_at = MAX(expires_at, ?) + ?, extended = extended + 1 WHERE id = ?', now(), 2 * MIN, st.c.id);
    else { rec.fakeExp = Math.max(rec.fakeExp || 0, now()) + 2 * MIN; rec.fakeExt = (rec.fakeExt || 0) + 1; }
    flash(s, { kind: 'ok', title: 'Tienes 2 minutos más', text: 'Escribe el código con calma.' });
  }
  return redirect(res, '/recuperar/codigo');
}));

post('/recuperar/reenviar', needGuest(async (ctx) => {
  const { res, s } = ctx;
  const rec = s.data.rec;
  if (!rec || rec.method !== 'correo') return redirect(res, '/recuperar');
  const st = codeState(rec);
  if (!st.canResend) { flash(s, { kind: 'warn', title: 'Espera unos segundos', text: 'Puedes pedir otro código 30 segundos después del anterior.' }); return redirect(res, '/recuperar/codigo'); }
  const user = rec.userId ? one('SELECT * FROM users WHERE id = ?', rec.userId) : null;
  if (user) await issueCode(ctx, user, rec);
  else { rec.fakeExp = now() + CODE_MINUTES * MIN; rec.fakeSent = now(); rec.fakeExt = 0; }
  rec.tries = 0;
  flash(s, { kind: 'ok', title: 'Te enviamos un código nuevo', text: 'El anterior ya no funciona.' });
  return redirect(res, '/recuperar/codigo');
}));

get('/recuperar/volver', needGuest((ctx) => {
  const rec = ctx.s.data.rec;
  if (rec) { delete rec.verified; delete rec.codeId; delete rec.demo; }
  return redirect(ctx.res, '/recuperar');
}));

function recVerified(s) {
  const rec = s.data.rec;
  return rec && rec.verified && rec.userId && now() - rec.verified < 15 * MIN ? rec : null;
}

get('/recuperar/nueva', needGuest((ctx) => {
  const rec = recVerified(ctx.s);
  if (!rec) return redirect(ctx.res, '/recuperar');
  render(ctx, pages.nueva({ email: rec.email }));
}));

post('/recuperar/nueva', needGuest((ctx) => {
  const { req, res, s, body } = ctx;
  const rec = recVerified(s);
  if (!rec) return redirect(res, '/recuperar');
  const user = one('SELECT * FROM users WHERE id = ?', rec.userId);
  const v = validNewPassword(body, user.email);
  if (sec.verifyPassword(v.pw, user.pass_hash)) v.errors.push('Debe ser distinta a tu contraseña anterior.');
  if (v.errors.length) return render(ctx, pages.nueva({ email: user.email, errors: v.errors }), 400);
  run('UPDATE users SET pass_hash = ? WHERE id = ?', sec.hashPassword(v.pw), user.id);
  run('DELETE FROM attempts WHERE email = ?', user.email);
  closeOtherSessions(user.id, null);
  run('INSERT INTO events (user_id, kind, status, device_id, ua, ip, created_at) VALUES (?,?,?,?,?,?,?)', user.id, 'recuperacion', 'ok', s.deviceId, String(req.headers['user-agent'] || ''), clientIp(req), now());
  mail.changedMail(user.email, user.nombre, fmt(now()), appUrl(req));
  delete s.data.rec;
  s.data.done = true;
  return redirect(res, '/recuperar/listo');
}));

get('/recuperar/listo', (ctx) => {
  if (!ctx.s.data.done) return redirect(ctx.res, '/login');
  delete ctx.s.data.done;
  render(ctx, pages.listo());
});

get('/ayuda', (ctx) => render(ctx, pages.ayuda(), 200, { current: 'ayuda' }));

get('/accesibilidad', (ctx) => render(ctx, pages.accesibilidad({ prefs: userPrefs(ctx), saved: !!takeFlash(ctx.s) }), 200, { current: 'acc' }));

post('/accesibilidad', (ctx) => {
  const { s, user, body, res } = ctx;
  const prefs = {};
  for (const k of ['tiempo', 'anunciar', 'grande', 'contraste']) if (body[k] === '1') prefs[k] = true;
  s.data.prefs = prefs;
  if (user) run('UPDATE users SET prefs = ? WHERE id = ?', JSON.stringify(prefs), user.id);
  flash(s, { saved: true });
  return redirect(res, '/accesibilidad');
});

// ----- Zona con sesión iniciada -----
const pendingAlerts = (uid) => all("SELECT * FROM events WHERE user_id = ? AND kind = 'alerta' AND status = 'pendiente' ORDER BY created_at DESC", uid).map((e) => ({ ...e, device: deviceName(e.ua) }));

get('/inicio', needUser((ctx) => render(ctx, pages.inicio({ user: ctx.user, pending: pendingAlerts(ctx.user.id) }), 200, { current: 'inicio' })));

get('/seguridad', needUser((ctx) => {
  const u = ctx.user;
  const events = all('SELECT * FROM events WHERE user_id = ? ORDER BY created_at DESC LIMIT 12', u.id).map((e) => ({ ...e, device: deviceName(e.ua) }));
  const sessions = all('SELECT sid, ua, last_seen FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_seen DESC', u.id, now()).map((x) => ({ ...x, device: deviceName(x.ua) }));
  render(ctx, pages.seguridad({ user: u, pending: pendingAlerts(u.id), events, sessions, currentSid: ctx.s.sid, codesLeft: JSON.parse(u.backup_codes || '[]').length, flash: takeFlash(ctx.s), fmt }), 200, { current: 'seguridad' });
}));

post('/seguridad/alerta', needUser((ctx) => {
  const { s, user, body, res } = ctx;
  const e = one("SELECT * FROM events WHERE id = ? AND user_id = ? AND kind = 'alerta' AND status = 'pendiente'", Number(body.id), user.id);
  if (!e) return redirect(res, '/seguridad');
  if (body.r === 'si') {
    run("UPDATE events SET status = 'confirmado' WHERE id = ?", e.id);
    flash(s, { kind: 'ok', title: 'Gracias por confirmar', text: 'Ese equipo queda registrado como tuyo.' });
    return redirect(res, '/seguridad');
  }
  run("UPDATE events SET status = 'no_fui_yo' WHERE id = ?", e.id);
  run('DELETE FROM sessions WHERE user_id = ? AND device_id = ? AND sid <> ?', user.id, e.device_id, s.sid);
  closeOtherSessions(user.id, s.sid);
  run('DELETE FROM devices WHERE user_id = ? AND device_id = ?', user.id, e.device_id);
  flash(s, { kind: 'warn', title: 'Cerramos las demás sesiones', text: 'Ahora cambia tu contraseña para que nadie más pueda entrar.' });
  return redirect(res, '/seguridad/clave');
}));

post('/seguridad/cerrar-otras', needUser((ctx) => {
  closeOtherSessions(ctx.user.id, ctx.s.sid);
  flash(ctx.s, { kind: 'ok', title: 'Listo', text: 'Cerramos tu cuenta en los demás equipos.' });
  return redirect(ctx.res, '/seguridad');
}));

post('/seguridad/codigos', needUser((ctx) => {
  ctx.s.data.newCodes = newBackupCodes(ctx.user.id);
  ctx.s.data.newCodesFirst = false;
  return redirect(ctx.res, '/codigos');
}));

get('/seguridad/clave', needUser((ctx) => {
  const f = takeFlash(ctx.s);
  const page = pages.clave({ user: ctx.user });
  if (f) { const m = page.main; page.main = (t) => m(t).replace('<h1>Cambiar contraseña</h1>', `<h1>Cambiar contraseña</h1><div class="note ${f.kind}" role="alert"><span class="ic" aria-hidden="true">!</span><div><b>${f.title}</b>${f.text}</div></div>`); }
  render(ctx, page, 200, { current: 'seguridad' });
}));

post('/seguridad/clave', needUser((ctx) => {
  const { req, res, s, user, body } = ctx;
  const errors = [];
  if (!sec.verifyPassword(String(body.actual || ''), user.pass_hash)) errors.push('La contraseña actual no es correcta.');
  const v = validNewPassword(body, user.email);
  errors.push(...v.errors);
  if (errors.length) return render(ctx, pages.clave({ user, errors }), 400, { current: 'seguridad' });
  run('UPDATE users SET pass_hash = ? WHERE id = ?', sec.hashPassword(v.pw), user.id);
  closeOtherSessions(user.id, s.sid);
  run('INSERT INTO events (user_id, kind, status, device_id, ua, ip, created_at) VALUES (?,?,?,?,?,?,?)', user.id, 'clave', 'ok', s.deviceId, String(req.headers['user-agent'] || ''), clientIp(req), now());
  mail.changedMail(user.email, user.nombre, fmt(now()), appUrl(req));
  flash(s, { kind: 'ok', title: 'Contraseña actualizada', text: 'Cerramos tu cuenta en los demás equipos.' });
  return redirect(res, '/seguridad');
}));

post('/salir', (ctx) => {
  run('DELETE FROM sessions WHERE sid = ?', ctx.s.sid);
  const ns = newSession(ctx.req, ctx.res, null, { prefs: ctx.s.data.prefs || {} });
  ns.deviceId = ctx.s.deviceId;
  ctx.s = ns;
  flash(ns, { kind: 'ok', title: 'Cerraste sesión', text: 'Vuelve pronto.' });
  saveSession(ctx.req, ns);
  return redirect(ctx.res, '/login');
});

// ---------- archivos estáticos ----------
const STATIC = { '/app.css': 'text/css; charset=utf-8', '/app.js': 'text/javascript; charset=utf-8', '/favicon.svg': 'image/svg+xml' };

// ---------- servidor ----------
function securityHeaders(res) {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (ch) => { data += ch; if (data.length > 20000) { reject(new Error('too big')); req.destroy(); } });
    req.on('end', () => resolve(Object.fromEntries(new URLSearchParams(data))));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  securityHeaders(res);
  const url = new URL(req.url, 'http://x');
  const p = url.pathname.replace(/\/+$/, '') || '/';
  try {
    if (req.method === 'GET' && STATIC[p]) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return send(res, 200, fs.readFileSync(path.join(__dirname, 'public', p)), STATIC[p]);
    }
    if (p === '/salud') return send(res, 200, 'ok', 'text/plain');
    const handler = (routes[req.method] || {})[p];
    const s = loadSession(req, res);
    const ctx = { req, res, s, body: {}, user: s.user_id ? one('SELECT * FROM users WHERE id = ?', s.user_id) : null };
    if (!handler) { render(ctx, pages.error({ title: 'No encontramos esta página', text: 'Revisa la dirección o vuelve al inicio.' }), 404); return saveSession(req, ctx.s); }
    if (req.method === 'POST') {
      ctx.body = await readBody(req);
      if (!ctx.body._csrf || !sec.safeEqual(String(ctx.body._csrf), String(s.data.csrf || ''))) {
        render(ctx, pages.error({ title: 'La página venció', text: 'Por seguridad, vuelve a cargar la página e inténtalo de nuevo.' }), 403);
        return saveSession(req, ctx.s);
      }
    }
    await handler(ctx);
    if (one('SELECT 1 FROM sessions WHERE sid = ?', ctx.s.sid)) saveSession(req, ctx.s);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, layout({ title: 'Error', main: '<h1>Algo salió mal</h1><p class="lead">Inténtalo de nuevo en un momento.</p><a class="btn primary" href="/">Volver</a>', csrfToken: '' }));
  }
});

// Limpieza periódica de sesiones y códigos vencidos
setInterval(() => {
  run('DELETE FROM sessions WHERE expires_at < ?', now());
  run('DELETE FROM codes WHERE expires_at < ?', now() - 24 * 60 * MIN);
}, 30 * MIN).unref();

server.listen(PORT, () => {
  console.log(`Conecta funcionando en http://localhost:${PORT}`);
  if (!process.env.BREVO_API_KEY) console.log('Aviso: sin BREVO_API_KEY los correos se muestran en esta consola.' + (DEMO ? ' (Modo demostración activo)' : ''));
});
