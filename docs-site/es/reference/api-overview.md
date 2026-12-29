<!-- i18n-src: 53de2d33 -->
# La API en breve

La API de la plataforma entrosana está en `https://entrosana.app/api/`. Todo lo que las páginas piden al servidor, guardan en él o cambian en él pasa por ella; por eso, también puede hacerlo desde un script. Los proyectos y el Record Trail no forman parte de ella: existen solo en su navegador.

## Convenciones

- **JSON de ida y de vuelta.** Envíe `Content-Type: application/json`; las respuestas son JSON con un código de estado. Las excepciones son los archivos y las imágenes: al subir un archivo, el cuerpo de la petición son sus bytes, y al leer un archivo o una imagen se reciben bytes.
- **Los errores** llevan el código de estado y un cuerpo `{"error": "…"}` con el motivo en palabras sencillas. Véase [Errores y límites](/reference/errors-and-limits).
- **Las lecturas públicas no necesitan un token.** Las llamadas de una cuenta envían `Authorization: Bearer <token>`; véase [Autenticación](/reference/authentication).
- **Las fechas y horas** están en ISO 8601, en UTC, por ejemplo, `2026-09-11T14:02:10.421Z`.
- **Los identificadores** de cuentas, propuestas, servicios, archivos y entradas del diario son números enteros; los módulos se nombran con su slug, por ejemplo, `values-and-community`.
- **Todavía no hay versiones.** La API cambia con la plataforma; la página [Cambios](/changelog) dice qué cambió y cuándo.

## Una primera llamada

```bash
curl https://entrosana.app/api/healthz
```

```json
{"ok": true, "db": "ok", "migrations": 20}
```

## Los recursos

| Página | Contenido |
|---|---|
| [Autenticación](/reference/authentication) | enlaces de acceso, tokens, dispositivos, tokens recientes |
| [Cuentas y perfiles](/reference/accounts-and-profiles) | `/api/me`, perfiles públicos, diario, postulaciones, invitaciones, descarga de los datos, borrado |
| [Módulos y puntos](/reference/modules-and-points) | sus módulos, cómo editarlos, quienes contribuyen, puntos, búsqueda, datos del catálogo |
| [Servicios y hooks](/reference/services-and-hooks) | comprobaciones, señales de vida, nueva dirección |
| [Archivos](/reference/files) | subir, listar, compartir, borrar |
| [Solicitudes y propuestas](/reference/requests-and-proposals) | los formularios públicos |
| [API del equipo](/reference/team-endpoints) | decisiones pendientes, postulaciones, miembros |
| [Errores y límites](/reference/errors-and-limits) | códigos de estado y límites de uso |

## Público, sin token

| Llamada | Devuelve |
|---|---|
| `GET /api/healthz` | `{"ok": true, "db": "ok", "migrations": n}`; 503 con `"db": "fail"` si la base de datos no responde |
| `GET /api/modules/meta` | quienes contribuyen y los puntos de cada módulo, por slug |
| `GET /api/points` | el número de puntos de cada módulo y, con la sesión iniciada, los puntos que dio usted |
| `GET /api/search?q=…` | personas, entradas públicas del diario y módulos publicados |
| `GET /api/profiles/<id>`, `GET /api/profiles/slug/<name>` | un perfil público |
| `GET /api/avatars/<id>` | una imagen de perfil, mientras la página pública de la cuenta está activada y no está retirada de la vista pública |
| `GET /api/files/<account>/<file>/<name>` | un archivo público, mientras la cuenta a la que pertenece no está retirada de la vista pública |
| `GET`, `POST /api/hooks/<key>` | una señal de vida |
| `POST /api/requests` | una solicitud o un reporte |
| `POST /api/contributions` | una propuesta |
| `POST /api/verify/request` | un enlace de acceso |

> **Note:** Detrás de la API hay una sola máquina en Suiza, a la que se llega a través de Cloudflare. Úsela con moderación: los límites de la página [Errores y límites](/reference/errors-and-limits) están pensados para una clase detrás de una sola dirección, no para pruebas de carga.
