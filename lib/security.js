// Cifrado de contraseñas, códigos y utilidades de seguridad con el módulo crypto de Node.js
const crypto = require('node:crypto');

// Si no se define SESSION_SECRET, se genera una clave aleatoria al iniciar el servidor
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [alg, saltHex, keyHex] = String(stored).split('$');
  if (alg !== 'scrypt' || !saltHex || !keyHex) return false;
  const key = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(keyHex, 'hex');
  return expected.length === key.length && crypto.timingSafeEqual(expected, key);
}

// Hash con "pimienta" para códigos de un solo uso y códigos de respaldo
const hashCode = (code) => crypto.createHmac('sha256', SECRET).update(String(code).replace(/\s|-/g, '').toUpperCase()).digest('hex');
const safeEqual = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

const randomId = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');
const sixDigits = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

// Códigos de respaldo legibles: XXXX-XXXX sin letras confusas
function backupCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 8; i++) s += abc[crypto.randomInt(0, abc.length)];
  return s.slice(0, 4) + '-' + s.slice(4);
}

// Reglas de contraseña (RF09): las mismas se validan en el navegador y en el servidor
function passwordProblems(pw, { email = '', nombre = '' } = {}) {
  const p = [];
  if (pw.length < 10) p.push('Debe tener al menos 10 caracteres.');
  if (!/\d/.test(pw)) p.push('Debe incluir al menos un número.');
  if (!/[A-ZÁÉÍÓÚÑ]/.test(pw)) p.push('Debe incluir al menos una mayúscula.');
  const user = email.split('@')[0].toLowerCase();
  if (user.length >= 4 && pw.toLowerCase().includes(user)) p.push('No debe contener tu correo.');
  if (/^(123456|password|contraseña|qwerty)/i.test(pw)) p.push('Es una contraseña muy común.');
  return p;
}

// Limitador simple de solicitudes por IP (en memoria)
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const b = buckets.get(key) || { n: 0, reset: now + windowMs };
  if (now > b.reset) { b.n = 0; b.reset = now + windowMs; }
  b.n++;
  buckets.set(key, b);
  return b.n <= max;
}

module.exports = { hashPassword, verifyPassword, hashCode, safeEqual, randomId, sixDigits, backupCode, passwordProblems, rateLimit };
