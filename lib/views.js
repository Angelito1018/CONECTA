// Plantillas HTML de Conecta. Todo texto que viene del usuario pasa por esc().
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const csrf = (t) => `<input type="hidden" name="_csrf" value="${esc(t)}">`;

function note(kind, title, text) {
  if (!title && !text) return '';
  const ic = { info: 'i', ok: '✓', warn: '!', err: '!' }[kind] || 'i';
  const role = kind === 'err' || kind === 'warn' ? 'alert' : 'status';
  return `<div class="note ${kind}" role="${role}"><span class="ic" aria-hidden="true">${ic}</span><div><b>${esc(title)}</b>${text || ''}</div></div>`;
}

function guide(steps, current) {
  return `<ol class="guide" aria-label="Pasos para recuperar tu contraseña" style="list-style:none;margin:6px 0 0;padding:0">
${steps.map(([t, d], i) => {
    const n = i + 1, cls = n < current ? 'done' : n === current ? 'on' : '';
    const st = n < current ? ' (completado)' : n === current ? ' (paso actual)' : '';
    return `<li class="gstep ${cls}"${n === current ? ' aria-current="step"' : ''}><i aria-hidden="true">${n < current ? '✓' : n}</i><div><b>${esc(t)}<span class="sr-only">${st}</span></b><span>${esc(d)}</span></div></li>`;
  }).join('')}</ol>`;
}

const RECOVERY = [
  ['Elige cómo recibir tu código', 'Por correo o con un código de respaldo.'],
  ['Escribe el código', 'Así confirmamos que eres tú.'],
  ['Crea tu nueva contraseña', 'Te mostramos los requisitos.'],
];

function layout({ title, aside = '', main, user, prefs = {}, csrfToken, current = '', single = false }) {
  const cls = [prefs.grande ? 'grande' : '', prefs.contraste ? 'contraste' : ''].join(' ').trim();
  const nav = user
    ? `<a href="/inicio" class="${current === 'inicio' ? 'cur' : ''}">Inicio</a><a href="/seguridad" class="${current === 'seguridad' ? 'cur' : ''}">Mi seguridad</a><a href="/accesibilidad" class="${current === 'acc' ? 'cur' : ''}">Accesibilidad</a>
       <form method="post" action="/salir" class="inline-form">${csrf(csrfToken)}<button type="submit">Salir</button></form>`
    : `<a href="/accesibilidad" class="${current === 'acc' ? 'cur' : ''}">Accesibilidad</a><a href="/ayuda" class="${current === 'ayuda' ? 'cur' : ''}">¿Necesitas ayuda?</a>`;
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Conecta</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap">
<link rel="stylesheet" href="/app.css">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<script src="/app.js" defer></script>
</head>
<body class="${cls}">
<a class="skip" href="#contenido">Saltar al contenido</a>
<header class="top">
  <a class="logo" href="${user ? '/inicio' : '/login'}" style="text-decoration:none;color:inherit"><i aria-hidden="true">C</i>Conecta</a>
  <div class="sp"></div>
  <nav class="nav" aria-label="Menú">${nav}</nav>
</header>
<main class="stage${single || !aside ? ' single' : ''}" id="contenido">
  ${aside ? `<aside class="ctx">${aside}</aside>` : ''}
  <div class="main">${main}</div>
</main>
<p class="foot"><span>Conecta · Proyecto de Diseño de Productos y Servicios (UTP)</span><a href="/ayuda">Ayuda</a><a href="/accesibilidad">Accesibilidad</a></p>
</body>
</html>`;
}

// ---------- Páginas ----------
const pages = {};

pages.login = ({ email = '', error = null, info = null }) => ({
  title: 'Inicia sesión',
  aside: `<span class="eyebrow">Guía visual</span>
    <h2>Entra a Conecta en un solo paso</h2>
    <p>Si olvidaste tu contraseña, te guiamos en 3 pasos sencillos. Nunca te pediremos datos técnicos.</p>
    <div class="facts">
      <div class="fact"><i class="dot ok"></i><div><b>Tu cuenta está protegida</b><span>Solo tú puedes cambiar tu contraseña con un código que te enviamos.</span></div></div>
      <div class="fact"><i class="dot"></i><div><b>¿No recuerdas tu contraseña?</b><span>Usa "¿Olvidaste tu contraseña?" y sigue la guía.</span></div></div>
    </div>`,
  main: (t) => `<h1>Inicia sesión</h1>
    <p class="lead">Usa el correo con el que te registraste.</p>
    ${error ? note('err', error.title, error.text) : ''}${info ? note(info.kind || 'info', info.title, info.text) : ''}
    <form method="post" action="/login" novalidate>
      ${csrf(t)}
      <div class="field"><label for="email">Correo electrónico</label><div class="input"><input id="email" name="email" type="email" value="${esc(email)}" autocomplete="username" required></div></div>
      <div class="field"><label for="password">Contraseña</label><div class="input"><input id="password" name="password" type="password" autocomplete="current-password" required><button class="ghost" type="button" data-toggle-pass="password" aria-controls="password">Mostrar</button></div>
        <span class="hint" id="caps" aria-live="polite"></span></div>
      <div class="row"><button class="btn primary" type="submit">Iniciar sesión</button><a class="btn link" href="/recuperar">¿Olvidaste tu contraseña?</a></div>
    </form>
    <div class="row"><span class="muted">¿No tienes cuenta?</span><a class="btn link" href="/registro">Crear una cuenta</a><a class="btn link" href="/ayuda">¿Necesitas ayuda?</a></div>`,
});

pages.bloqueo = ({ seconds }) => ({
  title: 'Cuenta bloqueada',
  aside: `<span class="eyebrow">Tu cuenta está protegida</span>
    <h2>Bloqueamos tu cuenta por unos minutos</h2>
    <p>Hubo 3 intentos con una contraseña incorrecta. Lo hacemos para que nadie adivine tu contraseña.</p>
    <div class="facts"><div class="fact"><i class="dot ok"></i><div><b>Tus datos están seguros</b><span>No perdiste tus mensajes ni tus fotos.</span></div></div></div>`,
  main: () => `<h1>Podrás intentarlo de nuevo en <span data-countdown="${seconds}" data-format="min">${Math.ceil(seconds / 60)} minutos</span></h1>
    <div class="row" style="gap:22px"><div class="ring" data-ring="${seconds}" data-total="900" style="--p:${Math.round(seconds / 900 * 100)}%"><span data-countdown="${seconds}">--:--</span></div>
    <p class="lead" style="flex:1;min-width:220px">¿Qué puedes hacer ahora? Recupera tu contraseña y entra de inmediato, sin esperar.</p></div>
    <div class="row"><a class="btn primary" href="/recuperar">Recuperar mi contraseña</a><a class="btn secondary" href="/login">Volver al inicio</a></div>`,
});

pages.registro = ({ nombre = '', email = '', errors = [] }) => ({
  title: 'Crear cuenta',
  aside: `<span class="eyebrow">Bienvenido a Conecta</span>
    <h2>Crea tu cuenta en un minuto</h2>
    <p>Al terminar te daremos 8 códigos de respaldo. Guárdalos: te sirven si algún día no puedes recibir correos.</p>`,
  main: (t) => `<h1>Crea tu cuenta</h1>
    ${errors.length ? note('err', 'Revisa estos datos', `<ul style="margin:4px 0 0;padding-left:18px">${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`) : ''}
    <form method="post" action="/registro" novalidate>
      ${csrf(t)}
      <div class="field"><label for="nombre">Nombre</label><div class="input"><input id="nombre" name="nombre" value="${esc(nombre)}" autocomplete="given-name" required maxlength="60"></div></div>
      <div class="field"><label for="email">Correo electrónico</label><div class="input"><input id="email" name="email" type="email" value="${esc(email)}" autocomplete="email" required></div><span class="hint">Aquí te enviaremos los códigos para recuperar tu cuenta.</span></div>
      ${passwordFields(email)}
      <div class="row"><button class="btn primary" type="submit">Crear cuenta</button><a class="btn link" href="/login">Ya tengo cuenta</a></div>
    </form>`,
});

function passwordFields(email = '', label = 'Contraseña') {
  return `<div class="field"><label for="np">${label}</label><div class="input"><input id="np" name="password" type="password" autocomplete="new-password" required data-email="${esc(email)}"><button class="ghost" type="button" data-toggle-pass="np" aria-controls="np">Mostrar</button></div></div>
    <div class="meter" aria-hidden="true"><i id="meter"></i></div>
    <ul class="checks" id="checks" aria-label="Requisitos de la contraseña">
      <li data-r="len">Al menos 10 caracteres</li><li data-r="num">Incluye un número</li>
      <li data-r="up">Incluye una mayúscula</li><li data-r="common">No es una contraseña común</li>
    </ul>
    <div class="field"><label for="np2">Confirmar contraseña</label><div class="input"><input id="np2" name="password2" type="password" autocomplete="new-password" required></div><span class="hint" id="matchHint" aria-live="polite"></span></div>`;
}

pages.codigos = ({ codes, nuevo }) => ({
  title: 'Tus códigos de respaldo',
  single: true,
  main: (t) => `<h1>${nuevo ? '¡Tu cuenta está lista!' : 'Nuevos códigos de respaldo'}</h1>
    <p class="lead">Guarda estos 8 códigos en un lugar seguro. Cada uno sirve <b>una sola vez</b> para recuperar tu cuenta si no puedes recibir correos.</p>
    ${note('warn', 'Solo los verás ahora', 'Por seguridad no podemos volver a mostrarlos. Descárgalos o anótalos.')}
    <div class="codes" aria-label="Códigos de respaldo">${codes.map((c) => `<span>${esc(c)}</span>`).join('')}</div>
    <div class="row"><a class="btn secondary" href="/codigos/descargar">Descargar en un archivo .txt</a><a class="btn primary" href="${nuevo ? '/login' : '/seguridad'}">${nuevo ? 'Ya los guardé, iniciar sesión' : 'Volver a Mi seguridad'}</a></div>`,
});

pages.recuperar = ({ email = '', method = 'correo', error = null }) => ({
  title: 'Recuperar contraseña',
  aside: `<span class="eyebrow">Guía visual · recuperar contraseña</span><h2>Te faltan 3 pasos</h2>${guide(RECOVERY, 1)}`,
  main: (t) => `<div class="steps">Paso 1 de 3 <span class="bar"><i style="width:33%"></i></span></div>
    <h1>¿Olvidaste tu contraseña?</h1>
    <p class="lead">Te ayudaremos a recuperar el acceso a tu cuenta. Escribe tu correo y elige cómo verificar tu identidad.</p>
    ${error ? note('err', error.title, error.text) : ''}
    ${note('info', '¿Por qué te pedimos esto?', 'Para asegurarnos de que eres tú y nadie más pueda cambiar tu contraseña.')}
    <form method="post" action="/recuperar" novalidate>
      ${csrf(t)}
      <div class="field"><label for="email">Correo de tu cuenta</label><div class="input"><input id="email" name="email" type="email" value="${esc(email)}" autocomplete="email" required></div></div>
      <fieldset class="opts" style="border:0;padding:0;margin:0"><legend class="sr-only">Método de verificación</legend>
        ${opt('correo', '@', 'Recibir un código por correo', 'Te llega en menos de un minuto', method, 'Sugerido')}
        ${opt('respaldo', '#', 'Usar un código de respaldo', 'Los que guardaste al crear tu cuenta', method)}
        ${opt('sms', 'SMS', 'Recibir un código por celular', 'Disponible en una próxima versión', method, 'Pronto', true)}
        ${opt('llamada', 'TEL', 'Recibir una llamada con el código', 'Disponible en una próxima versión', method, 'Pronto', true)}
      </fieldset>
      <div class="row"><button class="btn primary" type="submit">Continuar</button><a class="btn link" href="/login">Volver</a></div>
    </form>`,
});

function opt(value, gl, title, sub, current, tag = '', disabled = false) {
  const id = 'm-' + value;
  return `<label class="opt${current === value ? ' sel' : ''}" for="${id}" style="${disabled ? 'opacity:.55;cursor:not-allowed' : ''}">
    <span class="gl" aria-hidden="true">${gl}</span>
    <span><input type="radio" name="method" id="${id}" value="${value}" ${current === value ? 'checked' : ''} ${disabled ? 'disabled' : ''} class="sr-only"><b>${title}</b><small>${sub}</small></span>
    <span>${tag ? `<span class="tag${disabled ? ' warn' : ''}">${tag}</span>` : ''}</span></label>`;
}

pages.codigo = ({ email, method, seconds, canResend, canExtend, error, info, demoCode }) => ({
  title: 'Verifica tu identidad',
  aside: `<span class="eyebrow">Guía visual · recuperar contraseña</span><h2>${method === 'correo' ? 'Revisa tu correo' : 'Busca tus códigos de respaldo'}</h2>${guide([[method === 'correo' ? 'Elegiste recibir el código por correo' : 'Elegiste un código de respaldo', email], RECOVERY[1], RECOVERY[2]], 2)}`,
  main: (t) => `<div class="steps">Paso 2 de 3 <span class="bar"><i style="width:66%"></i></span></div>
    <h1>Verifica tu identidad</h1>
    <p class="lead">${method === 'correo' ? 'Ingresa el código de 6 dígitos que enviamos a tu correo. Si no lo ves, revisa la carpeta de spam.' : 'Escribe uno de los 8 códigos de respaldo que guardaste al crear tu cuenta (por ejemplo: ABCD-2345).'}</p>
    ${error ? note('err', error.title, error.text) : ''}${info ? note(info.kind || 'ok', info.title, info.text) : ''}
    ${demoCode ? note('warn', 'Modo demostración', `El correo no está configurado en este servidor. Tu código es <b style="font-family:var(--mono)">${esc(demoCode)}</b>.`) : ''}
    <form method="post" action="/recuperar/codigo" novalidate>
      ${csrf(t)}
      <div class="field"><label for="code">${method === 'correo' ? 'Código de verificación' : 'Código de respaldo'}</label>
        <div class="input otp1" style="max-width:340px"><input id="code" name="code" ${method === 'correo' ? 'inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••"' : 'autocomplete="off" maxlength="9" placeholder="XXXX-XXXX" style="letter-spacing:.2em"'} required aria-describedby="timerNote"></div></div>
      ${method === 'correo' ? `<div id="timerNote" class="note info" role="status"><span class="ic" aria-hidden="true">i</span><div><b>El código vence en <span class="timer" data-countdown="${seconds}" data-announce="1">--:--</span></b>¿No llegó? Espera un minuto, revisa spam o pide otro.</div></div>` : '<span id="timerNote" class="sr-only">Escribe el código con o sin guion.</span>'}
      <div class="row"><button class="btn primary" type="submit">Continuar</button></div>
    </form>
    <div class="row">
      ${method === 'correo' ? `<form method="post" action="/recuperar/tiempo" class="inline-form">${csrf(t)}<button class="btn secondary" type="submit" ${canExtend ? '' : 'disabled'}>Necesito más tiempo (+2 min)</button></form>
      <form method="post" action="/recuperar/reenviar" class="inline-form">${csrf(t)}<button class="btn link" type="submit" ${canResend ? '' : 'disabled'} data-enable-in="${canResend ? 0 : 30}">Enviar código nuevamente</button></form>` : ''}
      <a class="btn link" href="/recuperar/volver">Elegir otro método</a>
      <a class="btn link" href="/recuperar/volver">Volver al paso anterior</a>
    </div>`,
});

pages.nueva = ({ email, errors = [] }) => ({
  title: 'Nueva contraseña',
  aside: `<span class="eyebrow">Guía visual · recuperar contraseña</span><h2>Último paso</h2>${guide([['Código recibido', 'Correo verificado.'], ['Identidad confirmada', 'Ya eres tú.'], ['Crea tu nueva contraseña', 'Usa una frase fácil de recordar.']], 3)}`,
  main: (t) => `<div class="steps">Paso 3 de 3 <span class="bar"><i style="width:100%"></i></span></div>
    <h1>Crea una nueva contraseña</h1>
    <p class="lead">Una frase de varias palabras es más fácil de recordar, por ejemplo: "Mi gato Simón 2026" (no uses esta).</p>
    ${errors.length ? note('err', 'Revisa tu contraseña', `<ul style="margin:4px 0 0;padding-left:18px">${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`) : ''}
    <form method="post" action="/recuperar/nueva" novalidate>
      ${csrf(t)}
      ${passwordFields(email, 'Nueva contraseña')}
      <div class="row"><button class="btn primary" type="submit">Cambiar contraseña</button><a class="btn link" href="/recuperar/volver">Volver al paso anterior</a></div>
    </form>`,
});

pages.listo = () => ({
  title: 'Contraseña actualizada',
  aside: `<span class="eyebrow">Guía visual</span><h2>¡Lo lograste!</h2>${guide([['Código enviado', ''], ['Identidad confirmada', ''], ['Contraseña actualizada', 'Recién ahora']], 4)}`,
  main: () => `<div class="big" aria-hidden="true">✓</div>
    <h1>¡Contraseña actualizada!</h1>
    <p class="lead">Tu contraseña se cambió correctamente. Por seguridad cerramos tu cuenta en todos los equipos. Ya puedes iniciar sesión nuevamente.</p>
    ${note('ok', 'Te enviamos un aviso a tu correo', 'Si no fuiste tú quien hizo el cambio, desde ese correo puedes proteger tu cuenta.')}
    <div class="row"><a class="btn primary" href="/login">Iniciar sesión</a></div>`,
});

pages.ayuda = () => ({
  title: 'Ayuda',
  aside: `<span class="eyebrow">Ayuda</span><h2>¿En qué te ayudamos?</h2><p>Respuestas cortas, sin términos técnicos.</p>`,
  main: () => `<h1>¿Necesitas ayuda?</h1>
    <div class="faq">
      <div><b>No recuerdo mi contraseña</b><span>Toca "¿Olvidaste tu contraseña?" en la pantalla de inicio y sigue los 3 pasos de la guía.</span></div>
      <div><b>No me llega el código</b><span>Espera un minuto y revisa la carpeta de spam o correo no deseado. También puedes pedir otro código o usar un código de respaldo.</span></div>
      <div><b>El código venció</b><span>Toca "Enviar código nuevamente". Si necesitas más tiempo para escribirlo, usa "Necesito más tiempo" o activa la opción en Accesibilidad.</span></div>
      <div><b>Mi cuenta está bloqueada</b><span>Se bloquea 15 minutos después de 3 intentos fallidos. Espera o recupera tu contraseña para entrar de inmediato.</span></div>
      <div><b>Recibí un aviso de inicio de sesión que no fui yo</b><span>Entra a Mi seguridad y elige "No fui yo": cerramos las otras sesiones y te pedimos cambiar tu contraseña.</span></div>
      <div><b>Uso lector de pantalla</b><span>Conecta funciona con NVDA, JAWS, TalkBack y VoiceOver. En Accesibilidad puedes pedir más tiempo para los códigos.</span></div>
    </div>
    <div class="row"><a class="btn primary" href="/recuperar">Recuperar mi contraseña</a><a class="btn link" href="/login">Volver al inicio</a></div>`,
});

pages.accesibilidad = ({ prefs, saved }) => ({
  title: 'Accesibilidad',
  aside: `<span class="eyebrow">Accesibilidad</span><h2>Usa Conecta a tu manera</h2><p>Tus preferencias se guardan en tu cuenta y se aplican desde la pantalla de inicio de sesión.</p>
    <div class="facts"><div class="fact"><i class="dot ok"></i><div><b>Compatible con lectores de pantalla</b><span>Cada paso, error y tiempo restante se anuncia.</span></div></div></div>`,
  main: (t) => `<h1>Preferencias de accesibilidad</h1>
    ${saved ? note('ok', 'Preferencias guardadas', 'Ya se aplican en todas las pantallas.') : ''}
    <form method="post" action="/accesibilidad">
      ${csrf(t)}
      <div class="list">
        ${pref('tiempo', 'Más tiempo para los códigos', 'El código dura 20 minutos en vez de 10.', prefs)}
        ${pref('anunciar', 'Anunciar el tiempo restante al lector de pantalla', 'Avisa cada minuto cuánto falta para que venza el código.', prefs)}
        ${pref('grande', 'Texto grande', 'Aumenta el tamaño del texto.', prefs)}
        ${pref('contraste', 'Alto contraste', 'Bordes y textos más marcados.', prefs)}
      </div>
      <div class="row"><button class="btn primary" type="submit">Guardar preferencias</button><a class="btn link" href="/">Volver</a></div>
    </form>`,
});

function pref(k, t, d, prefs) {
  return `<label class="item" for="p-${k}"><span><b>${t}</b><span>${d}</span></span><input type="checkbox" id="p-${k}" name="${k}" value="1" ${prefs[k] ? 'checked' : ''} style="width:22px;height:22px"></label>`;
}

pages.inicio = ({ user, pending }) => ({
  title: 'Inicio',
  single: true,
  main: (t) => `<h1>Hola, ${esc(user.nombre)}</h1>
    <p class="lead">Entraste a Conecta de forma segura.</p>
    ${pending.length ? `<div class="note warn" role="alert"><span class="ic" aria-hidden="true">!</span><div><b>Detectamos ${pending.length === 1 ? 'un inicio de sesión' : pending.length + ' inicios de sesión'} desde un equipo nuevo</b>Revisa si fuiste tú. <a href="/seguridad">Revisar ahora</a></div></div>` : ''}
    <div class="grid2">
      <div class="mini"><b>Mi seguridad</b><span>Revisa tus inicios de sesión, alertas y códigos de respaldo.</span><a class="btn link" href="/seguridad" style="justify-content:flex-start">Ir a Mi seguridad</a></div>
      <div class="mini"><b>Accesibilidad</b><span>Texto grande, alto contraste y más tiempo para los códigos.</span><a class="btn link" href="/accesibilidad" style="justify-content:flex-start">Ajustar</a></div>
    </div>
    <h2 style="font-size:18px;margin-top:6px">Tu muro</h2>
    <div class="post"><b>Conecta</b><span class="muted small">Bienvenida</span><span>¡Bienvenido${user.nombre ? ', ' + esc(user.nombre) : ''}! Esta versión de Conecta se centra en el inicio de sesión y la recuperación de cuenta del proyecto.</span></div>`,
});

pages.seguridad = ({ user, pending, events, sessions, currentSid, codesLeft, flash, fmt }) => ({
  title: 'Mi seguridad',
  single: true,
  main: (t) => `<h1>Mi seguridad</h1>
    ${flash ? note(flash.kind || 'ok', flash.title, flash.text) : ''}
    ${pending.map((e) => `<div class="note warn" role="alert"><span class="ic" aria-hidden="true">!</span><div><b>¿Fuiste tú?</b>Inicio de sesión desde <b>${esc(e.device)}</b> · ${esc(fmt(e.created_at))} · IP ${esc(e.ip || '')}
      <div class="row" style="margin-top:10px;gap:8px">
        <form method="post" action="/seguridad/alerta" class="inline-form">${csrf(t)}<input type="hidden" name="id" value="${e.id}"><input type="hidden" name="r" value="si"><button class="btn secondary" type="submit">Sí, fui yo</button></form>
        <form method="post" action="/seguridad/alerta" class="inline-form">${csrf(t)}<input type="hidden" name="id" value="${e.id}"><input type="hidden" name="r" value="no"><button class="btn primary" type="submit" style="background:var(--err);color:#fff">No fui yo, proteger mi cuenta</button></form>
      </div></div></div>`).join('')}
    <h2 style="font-size:18px">Sesiones abiertas</h2>
    <div class="list">${sessions.map((s) => `<div class="item"><span><b>${esc(s.device)}</b><span>Última actividad: ${esc(fmt(s.last_seen))}${s.sid === currentSid ? ' · este equipo' : ''}</span></span>${s.sid === currentSid ? '<span class="tag">Actual</span>' : ''}</div>`).join('')}</div>
    ${sessions.length > 1 ? `<form method="post" action="/seguridad/cerrar-otras">${csrf(t)}<div class="row"><button class="btn secondary" type="submit">Cerrar las demás sesiones</button></div></form>` : ''}
    <h2 style="font-size:18px">Actividad reciente</h2>
    <div class="list">${events.map((e) => `<div class="item"><span><b>${esc(eventLabel(e))}</b><span>${esc(e.device)} · ${esc(fmt(e.created_at))}</span></span>${e.status === 'pendiente' ? '<span class="tag warn">Por revisar</span>' : e.status === 'no_fui_yo' ? '<span class="tag err">No fui yo</span>' : ''}</div>`).join('') || '<div class="item"><span>Sin actividad todavía.</span></div>'}</div>
    <div class="grid2">
      <div class="mini"><b>Códigos de respaldo</b><span>Te quedan ${codesLeft} de 8.</span>
        <form method="post" action="/seguridad/codigos">${csrf(t)}<button class="btn link" type="submit" style="justify-content:flex-start;padding:0">Generar códigos nuevos</button></form></div>
      <div class="mini"><b>Contraseña</b><span>Cámbiala cuando quieras.</span><a class="btn link" href="/seguridad/clave" style="justify-content:flex-start;padding:0">Cambiar contraseña</a></div>
    </div>`,
});

function eventLabel(e) {
  return { login: 'Inicio de sesión', alerta: 'Inicio de sesión desde un equipo nuevo', clave: 'Contraseña cambiada', recuperacion: 'Contraseña recuperada', registro: 'Cuenta creada' }[e.kind] || e.kind;
}

pages.clave = ({ user, errors = [] }) => ({
  title: 'Cambiar contraseña',
  single: true,
  main: (t) => `<h1>Cambiar contraseña</h1>
    ${errors.length ? note('err', 'Revisa los datos', `<ul style="margin:4px 0 0;padding-left:18px">${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`) : ''}
    <form method="post" action="/seguridad/clave" novalidate>
      ${csrf(t)}
      <div class="field"><label for="actual">Contraseña actual</label><div class="input"><input id="actual" name="actual" type="password" autocomplete="current-password" required></div><span class="hint">Si llegaste aquí desde "No fui yo" y no la recuerdas, usa <a href="/recuperar">recuperar contraseña</a>.</span></div>
      ${passwordFields(user.email, 'Nueva contraseña')}
      <div class="row"><button class="btn primary" type="submit">Guardar nueva contraseña</button><a class="btn link" href="/seguridad">Cancelar</a></div>
    </form>`,
});

pages.error = ({ title = 'Algo salió mal', text = '' }) => ({
  title,
  single: true,
  main: () => `<h1>${esc(title)}</h1><p class="lead">${esc(text)}</p><div class="row"><a class="btn primary" href="/">Volver al inicio</a></div>`,
});

module.exports = { layout, pages, esc };
