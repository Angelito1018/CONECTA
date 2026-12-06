// Interacciones del navegador: mostrar contraseña, Bloq Mayús, temporizadores y requisitos en vivo.
(function () {
  // Región que el lector de pantalla anuncia
  const live = document.createElement('div');
  live.className = 'sr-only';
  live.setAttribute('aria-live', 'polite');
  document.body.appendChild(live);
  const say = (t) => { live.textContent = ''; setTimeout(() => { live.textContent = t; }, 50); };

  // Mostrar u ocultar contraseña
  document.querySelectorAll('[data-toggle-pass]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = document.getElementById(b.dataset.togglePass);
      const show = i.type === 'password';
      i.type = show ? 'text' : 'password';
      b.textContent = show ? 'Ocultar' : 'Mostrar';
      b.setAttribute('aria-pressed', String(show));
    });
  });

  // Aviso de Bloq Mayús
  const caps = document.getElementById('caps');
  const pw = document.getElementById('password');
  if (caps && pw) {
    pw.addEventListener('keyup', (e) => {
      if (!e.getModifierState) return;
      caps.textContent = e.getModifierState('CapsLock') ? 'Bloq Mayús está activado.' : '';
    });
  }

  // Selección visual de métodos de verificación
  document.querySelectorAll('.opts input[type=radio]').forEach((r) => {
    r.addEventListener('change', () => {
      document.querySelectorAll('.opts .opt').forEach((o) => o.classList.remove('sel'));
      r.closest('.opt').classList.add('sel');
    });
  });

  // Temporizadores (código y bloqueo)
  const fmt = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  const timers = document.querySelectorAll('[data-countdown]');
  if (timers.length) {
    const start = Date.now();
    const tick = () => {
      timers.forEach((el) => {
        const total = Number(el.dataset.countdown);
        const left = Math.max(0, total - Math.floor((Date.now() - start) / 1000));
        el.textContent = el.dataset.format === 'min' ? `${Math.ceil(left / 60)} ${Math.ceil(left / 60) === 1 ? 'minuto' : 'minutos'}` : fmt(left);
        if (el.dataset.announce && left > 0 && left % 60 === 0 && left !== total) say(`Quedan ${left / 60} ${left === 60 ? 'minuto' : 'minutos'} para que venza el código.`);
        if (el.dataset.announce && left === 0 && !el.dataset.done) { el.dataset.done = '1'; say('El código venció. Puedes pedir uno nuevo.'); }
      });
      const ring = document.querySelector('[data-ring]');
      if (ring) {
        const left = Math.max(0, Number(ring.dataset.ring) - Math.floor((Date.now() - start) / 1000));
        ring.style.setProperty('--p', (left / Number(ring.dataset.total) * 100) + '%');
      }
    };
    tick();
    setInterval(tick, 1000);
  }

  // Botón de reenvío disponible tras 30 segundos
  document.querySelectorAll('[data-enable-in]').forEach((b) => {
    const s = Number(b.dataset.enableIn);
    if (s > 0) setTimeout(() => { b.disabled = false; }, s * 1000);
  });

  // Requisitos de la contraseña en vivo (RF09)
  const np = document.getElementById('np');
  const np2 = document.getElementById('np2');
  if (np) {
    const check = () => {
      const v = np.value;
      const r = { len: v.length >= 10, num: /\d/.test(v), up: /[A-ZÁÉÍÓÚÑ]/.test(v), common: v.length > 0 && !/^(123456|password|contraseña|qwerty)/i.test(v) };
      let n = 0;
      document.querySelectorAll('#checks li').forEach((li) => {
        const ok = r[li.dataset.r];
        li.classList.toggle('on', ok);
        li.setAttribute('aria-label', li.textContent + (ok ? ': cumplido' : ': pendiente'));
        if (ok) n++;
      });
      const m = document.getElementById('meter');
      if (m) m.style.width = (n / 4 * 100) + '%';
      const h = document.getElementById('matchHint');
      if (h && np2) h.textContent = np2.value ? (np2.value === v ? 'Las contraseñas coinciden.' : 'Aún no coinciden.') : '';
    };
    np.addEventListener('input', check);
    if (np2) np2.addEventListener('input', check);
    check();
  }

  // Solo números en el código de correo
  const code = document.getElementById('code');
  if (code && code.getAttribute('inputmode') === 'numeric') {
    code.addEventListener('input', () => { code.value = code.value.replace(/\D/g, '').slice(0, 6); });
  }
})();
