// Prueba automática de los flujos principales de Conecta (node test/flujos.test.js)
const { spawn } = require('node:child_process');
const assert = require('node:assert');
const fs = require('node:fs');
const PORT = 3199, BASE = `http://localhost:${PORT}`;
const DB = '/tmp/conecta-test.db';
for (const f of [DB, DB + '-wal', DB + '-shm']) try { fs.unlinkSync(f); } catch {}

function client() {
  const jar = {};
  return async function req(method, path, form) {
    const headers = { cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), 'user-agent': this?.ua || 'Mozilla/5.0 (Windows NT 10.0) Chrome/130' };
    let body;
    if (form) { headers['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    const r = await fetch(BASE + path, { method, headers, body, redirect: 'manual' });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    const text = await r.text();
    return { status: r.status, loc: r.headers.get('location'), text };
  };
}
const csrfOf = (html) => (html.match(/name="_csrf" value="([^"]+)"/) || [])[1];

async function flow(c) {
  const go = async (m, p, f) => { let r = await c(m, p, f); while (r.status === 303) r = await c('GET', r.loc); return r; };
  const post = async (p, form) => { const page = await c('GET', '/accesibilidad'); return go('POST', p, { _csrf: csrfOf(page.text), ...form }); };
  return { go, post };
}

(async () => {
  const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { env: { ...process.env, PORT, DB_FILE: DB, DEMO_MODE: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  srv.stdout.on('data', (d) => { out += d; });
  await new Promise((r) => setTimeout(r, 800));
  const ok = (cond, msg) => { assert.ok(cond, msg); console.log('  ✓ ' + msg); };
  try {
    const a = client(); const A = await flow(a);
    // CSRF
    let r = await a('POST', '/login', { email: 'x@x.com', password: 'y' });
    ok(r.status === 403, 'Rechaza formularios sin token CSRF');
    // Registro
    r = await A.post('/registro', { nombre: 'María', email: 'maria@test.com', password: 'corta', password2: 'corta' });
    ok(r.text.includes('al menos 10 caracteres'), 'Registro valida la contraseña');
    r = await A.post('/registro', { nombre: 'María', email: 'maria@test.com', password: 'Mi gato Simon 2026', password2: 'Mi gato Simon 2026' });
    const codes = [...r.text.matchAll(/<span>([A-Z2-9]{4}-[A-Z2-9]{4})<\/span>/g)].map((m) => m[1]);
    ok(codes.length === 8, 'Registro entrega 8 códigos de respaldo');
    // Intentos fallidos y bloqueo
    r = await A.post('/login', { email: 'maria@test.com', password: 'mala1' });
    ok(r.text.includes('quedan 2 intentos'), 'Error claro con intentos restantes');
    r = await A.post('/login', { email: 'maria@test.com', password: 'mala2' });
    ok(r.text.includes('queda 1 intento'), 'Avisa el último intento');
    r = await A.post('/login', { email: 'maria@test.com', password: 'mala3' });
    ok(r.text.includes('Bloqueamos tu cuenta'), 'Bloquea tras 3 intentos');
    r = await A.post('/login', { email: 'maria@test.com', password: 'Mi gato Simon 2026' });
    ok(r.text.includes('Bloqueamos tu cuenta'), 'Sigue bloqueada aunque la contraseña sea correcta');
    // Recuperación por correo
    r = await A.post('/recuperar', { email: 'maria@test.com', method: 'correo' });
    ok(r.text.includes('Paso 2 de 3') && r.text.includes('Modo demostración'), 'Recuperación envía el código (modo demostración)');
    const code = r.text.match(/var\(--mono\)">(\d{6})</)[1];
    ok(out.includes(code), 'El correo con el código se generó');
    r = await A.post('/recuperar/codigo', { code: '000000' === code ? '111111' : '000000' });
    if (!r.text.includes('El código no es correcto')) console.log(r.status, r.text.slice(r.text.indexOf('<h1>'), r.text.indexOf('<h1>')+900));
    ok(r.text.includes('El código no es correcto'), 'Código incorrecto con mensaje claro');
    r = await A.post('/recuperar/tiempo', {});
    ok(r.text.includes('Tienes 2 minutos más'), 'Necesito más tiempo amplía el código');
    r = await A.go('GET', '/recuperar/volver');
    ok(r.text.includes('value="maria@test.com"'), 'Volver al paso anterior conserva el correo');
    r = await A.post('/recuperar', { email: 'maria@test.com', method: 'correo' });
    const code2 = r.text.match(/var\(--mono\)">(\d{6})</)[1];
    r = await A.post('/recuperar/codigo', { code: code2 });
    ok(r.text.includes('Paso 3 de 3'), 'Código correcto lleva a nueva contraseña');
    r = await A.post('/recuperar/nueva', { password: 'Mi gato Simon 2026', password2: 'Mi gato Simon 2026' });
    ok(r.text.includes('distinta a tu contraseña anterior'), 'No permite repetir la contraseña anterior');
    r = await A.post('/recuperar/nueva', { password: 'Lunes de lluvia 77', password2: 'Lunes de lluvia 77' });
    ok(r.text.includes('¡Contraseña actualizada!'), 'Confirma la recuperación');
    r = await A.post('/login', { email: 'maria@test.com', password: 'Lunes de lluvia 77' });
    ok(r.text.includes('Hola, María'), 'Inicia sesión con la nueva contraseña y se desbloquea');
    // Alerta por equipo nuevo
    const b = client.call({ ua: 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile' }); const B = await flow(b);
    r = await B.post('/login', { email: 'maria@test.com', password: 'Lunes de lluvia 77' });
    ok(r.text.includes('Hola, María'), 'Segundo equipo inicia sesión');
    r = await A.go('GET', '/inicio');
    ok(r.text.includes('desde un equipo nuevo'), 'El primer equipo ve la alerta de inicio extraño');
    r = await A.go('GET', '/seguridad');
    const alertId = r.text.match(/name="id" value="(\d+)"/)[1];
    r = await A.go('POST', '/seguridad/alerta', { _csrf: csrfOf(r.text), id: alertId, r: 'no' });
    ok(r.text.includes('Cerramos las demás sesiones'), '"No fui yo" cierra las otras sesiones y pide cambiar la clave');
    r = await B.go('GET', '/inicio');
    ok(r.text.includes('Inicia sesión'), 'El otro equipo quedó fuera');
    // Accesibilidad
    r = await A.post('/accesibilidad', { tiempo: '1', grande: '1' });
    ok(r.text.includes('Preferencias guardadas') && r.text.includes('class="grande"'), 'Guarda preferencias de accesibilidad');
    // Cerrar sesión y recuperar con código de respaldo
    r = await A.go('GET', '/inicio');
    r = await A.go('POST', '/salir', { _csrf: csrfOf(r.text) });
    ok(r.text.includes('Cerraste sesión'), 'Cierra sesión');
    r = await A.post('/recuperar', { email: 'maria@test.com', method: 'respaldo' });
    r = await A.post('/recuperar/codigo', { code: codes[0].toLowerCase() });
    ok(r.text.includes('Paso 3 de 3'), 'Recupera con un código de respaldo');
    r = await A.post('/recuperar/nueva', { password: 'Otra frase segura 9', password2: 'Otra frase segura 9' });
    r = await A.post('/recuperar', { email: 'maria@test.com', method: 'respaldo' });
    r = await A.post('/recuperar/codigo', { code: codes[0] });
    ok(r.text.includes('no es correcto'), 'Cada código de respaldo sirve una sola vez');
    // Correo inexistente: misma respuesta
    r = await A.go('GET', '/recuperar/volver');
    r = await A.post('/recuperar', { email: 'nadie@test.com', method: 'correo' });
    ok(r.text.includes('Paso 2 de 3') && !r.text.includes('Modo demostración'), 'No revela si un correo existe');
    r = await a('GET', '/no-existe');
    ok(r.status === 404, 'Página 404 amigable');
    console.log('\nTodas las pruebas pasaron.');
  } catch (e) {
    console.error('FALLÓ:', e.message); process.exitCode = 1;
  } finally { srv.kill(); }
})();
