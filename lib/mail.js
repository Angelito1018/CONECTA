// Envío de correos con la API de Brevo (plan gratuito: 300 correos al día).
// Si no hay BREVO_API_KEY, el correo se muestra en la consola del servidor (modo local).
const APP = 'Conecta';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function sendMail(to, subject, text, html) {
  const key = process.env.BREVO_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!key || !from) {
    console.log(`\n[CORREO SIMULADO] Para: ${to}\nAsunto: ${subject}\n${text}\n`);
    return { ok: true, simulated: true };
  }
  try {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: APP, email: from },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html || `<pre style="font-family:Arial,sans-serif;white-space:pre-wrap">${text}</pre>`,
      }),
    });
    if (!r.ok) console.error('[CORREO] Brevo respondió', r.status, await r.text());
    return { ok: r.ok, simulated: false };
  } catch (e) {
    console.error('[CORREO] No se pudo enviar:', e.message);
    return { ok: false, simulated: false };
  }
}

const wrap = (title, body) => `<!doctype html><html><body style="margin:0;background:#F3F4F7;font-family:Arial,Helvetica,sans-serif;color:#1B1E27">
<div style="max-width:520px;margin:24px auto;background:#fff;border-radius:14px;border:1px solid #DCDFE7;overflow:hidden">
<div style="background:#2E2A7A;color:#fff;padding:18px 24px;font-weight:bold;font-size:18px">${APP}</div>
<div style="padding:24px"><h2 style="margin:0 0 12px;font-size:20px">${title}</h2>${body}
<p style="color:#5D6373;font-size:13px;margin-top:24px">Si no solicitaste esto, puedes ignorar este mensaje. Nunca te pediremos este código por teléfono.</p></div></div></body></html>`;

function codeMail(to, nombre, code, minutes) { const m = codeTpl(nombre, code, minutes); return sendMail(to, m.subject, m.text, m.html); }
function codeTpl(nombre, code, minutes) {
  const text = `Hola ${nombre}:\n\nTu código para recuperar tu cuenta de ${APP} es: ${code}\n\nVence en ${minutes} minutos. Si no solicitaste este código, ignora este mensaje.`;
  const html = wrap('Tu código de verificación', `<p>Hola ${esc(nombre)}:</p><p>Usa este código para recuperar tu cuenta. Vence en ${minutes} minutos.</p>
<p style="font-size:34px;font-weight:bold;letter-spacing:8px;font-family:Consolas,monospace;margin:18px 0">${code}</p>`);
  return { subject: `${code} es tu código de ${APP}`, text, html };
}

function alertMail(to, nombre, device, when, url) { const m = alertTpl(nombre, device, when, url); return sendMail(to, m.subject, m.text, m.html); }
function alertTpl(nombre, device, when, url) {
  const text = `Hola ${nombre}:\n\nDetectamos un inicio de sesión desde un equipo nuevo:\n${device}\n${when}\n\nSi fuiste tú, no tienes que hacer nada. Si no fuiste tú, entra a ${url}/seguridad y elige "No fui yo".`;
  const html = wrap('¿Fuiste tú?', `<p>Hola ${esc(nombre)}:</p><p>Detectamos un inicio de sesión desde un equipo nuevo:</p>
<p style="background:#FBF1DC;border-radius:10px;padding:12px 14px"><b>${esc(device)}</b><br>${esc(when)}</p>
<p>Si fuiste tú, no tienes que hacer nada. Si no fuiste tú, protege tu cuenta:</p>
<p><a href="${url}/seguridad" style="background:#B3261E;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">No fui yo</a></p>`);
  return { subject: `Nuevo inicio de sesión en ${APP}`, text, html };
}

function changedMail(to, nombre, when, url) {
  const text = `Hola ${nombre}:\n\nTu contraseña de ${APP} se cambió el ${when}.\nSi no fuiste tú, recupera tu cuenta en ${url}/recuperar`;
  const html = wrap('Tu contraseña se cambió', `<p>Hola ${esc(nombre)}:</p><p>Tu contraseña de ${APP} se cambió el <b>${when}</b>.</p>
<p>Si no fuiste tú, <a href="${url}/recuperar">recupera tu cuenta aquí</a>.</p>`);
  return sendMail(to, `Tu contraseña de ${APP} se cambió`, text, html);
}

module.exports = { sendMail, codeMail, alertMail, changedMail, codeTpl, alertTpl };
