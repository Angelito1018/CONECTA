# Conecta

Inicio de sesión y recuperación de cuenta claros, seguros y accesibles.
Proyecto final del curso Diseño de Productos y Servicios (UTP).

## Qué hace

- Crear cuenta con requisitos de contraseña en vivo y 8 códigos de respaldo.
- Iniciar sesión con mensajes de error claros y bloqueo de 15 minutos tras 3 intentos.
- Recuperar la contraseña en 3 pasos guiados: código por correo o código de respaldo.
- Código en un solo campo, tiempo visible, "Necesito más tiempo" y reenvío.
- Alerta en pantalla y por correo al entrar desde un equipo nuevo, con "No fui yo".
- Panel "Mi seguridad": sesiones abiertas, actividad, códigos de respaldo y cambio de contraseña.
- Accesibilidad: más tiempo para los códigos, anuncios para lector de pantalla, texto grande y alto contraste.

No necesita instalar librerías: usa solo lo que trae Node.js 22.13 o superior
(servidor web, cifrado scrypt y base de datos SQLite).

## Usarlo en tu laptop (Windows)

1. Instala Node.js 22 LTS o superior desde https://nodejs.org
2. Descomprime la carpeta `conecta`.
3. Haz doble clic en `iniciar-conecta.bat`. Se abre el navegador en http://localhost:3000

En este modo el código de verificación aparece en la pantalla (modo demostración),
así no necesitas configurar el correo.

## Publicarlo en internet (gratis)

Ver la guía `Guia_subir_Conecta_y_video.docx` entregada con el proyecto. Resumen:

1. Sube esta carpeta a un repositorio de GitHub.
2. Crea una cuenta gratis en Brevo, verifica tu correo como remitente y crea una API key.
3. En Render: New > Web Service > elige el repositorio. Build: `npm install`, Start: `npm start`,
   plan Free. Agrega las variables `BREVO_API_KEY` y `MAIL_FROM` (tu correo verificado en Brevo).
4. Abre la dirección `https://conecta-xxxx.onrender.com` que te da Render.

## Variables de entorno

| Variable | Para qué sirve |
| --- | --- |
| `BREVO_API_KEY` | Clave de Brevo para enviar los correos. Sin ella, los correos se muestran en la consola. |
| `MAIL_FROM` | Correo remitente verificado en Brevo. |
| `SESSION_SECRET` | Clave secreta del servidor (opcional: si no la pones, se genera sola). |
| `APP_URL` | Dirección pública, para los enlaces de los correos (opcional). |
| `DEMO_MODE` | `1` muestra el código en pantalla. No lo uses en internet. |
| `TRUST_PROXY` | `1` para leer la IP real detrás de un proxy (en Render se activa solo). |

## Pruebas

`npm test` recorre los flujos principales (26 comprobaciones).
