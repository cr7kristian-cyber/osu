# osu

Plataforma de perfiles tipo link-in-bio. Sin dependencias: solo Node 18+.

- `/` registro e inicio de sesion
- `/dashboard` editor del perfil (nombre, bio, foto, fondo, enlaces, musica, Discord, diseno, color)
- `/usuario` pagina publica de cada persona

## Ejecutar
    node server.js

Variables opcionales: `PORT` (por defecto 18113), `SITE_NAME`, `TRUST_PROXY=1` (si va detras de Cloudflare/proxy).

## Datos
Se guardan en `data/db.json`. Protege `data/` en "Rutas protegidas" de Git Deploy.
Haz copias de seguridad de esa carpeta.
