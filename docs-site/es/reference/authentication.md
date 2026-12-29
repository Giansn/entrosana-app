<!-- i18n-src: c3309d47 -->
# Autenticación

También en la API se inicia sesión con un enlace enviado por correo. Un enlace crea un token para un dispositivo; ese token es lo que usted envía después.

## Obtener un token

**1. Pida un enlace.**

```bash
curl -X POST https://entrosana.app/api/verify/request \
  -H "Content-Type: application/json" \
  -d '{"email": "you@example.org", "purpose": "login", "age_ok": true}'
```

```json
{"ok": true, "sent": true}
```

La respuesta es 202, tenga o no una cuenta la dirección. `purpose` tiene que ser `login`: un enlace de acceso, válido 20 minutos; con cualquier otro valor, la respuesta es 400. `age_ok: true` es obligatorio (sin él: 400 con `"age_required": true`); no se guarda. El correo saluda sin nombre («Hola:»), como todos los correos que la plataforma envía a una persona. `name`, opcional (una línea, según [la regla para el nombre de una cuenta](/reference/accounts-and-profiles)), pasa a ser el nombre de la cuenta cuando se abre el enlace y la dirección se confirma por primera vez; una cuenta que ya existe conserva el nombre que tiene. `ui_lang`, opcional (`en`, `de` o `es`), es el idioma del correo; si la dirección tiene una cuenta con un idioma propio, vale ese. A una misma dirección se envían como máximo tres enlaces en 20 minutos, contados aparte de los demás formularios (una propuesta, una solicitud o una invitación con esa dirección no los gasta); un enlace que se abrió o que no se pudo enviar no cuenta. Por encima de ese límite, la respuesta lleva `"reason": "address"`. Una conexión recibe cinco enlaces por hora y, después, enlaces de un cupo de 30 por hora que comparten todas las conexiones. Todos los enlaces de acceso juntos: 60 por hora. Por encima de un límite, la respuesta es 429 y no se guarda nada; 502 significa que el servidor de correo no aceptó el mensaje. Una dirección es un solo buzón: los espacios, los caracteres `, ; : < > " ( ) [ ] \`, la secuencia `=?` (una palabra codificada) y los caracteres de control o invisibles se rechazan con 400, y las direcciones con un `+tag` (`you+tag@example.org`) se cuentan juntas, aparte de `you@example.org`.

**2. Abra el enlace.** Termina en `/me?verify=<token>`. Si la dirección de abajo lleva al final `&ui_lang=es`, una cuenta que todavía no tiene idioma toma el español. La página hace esta llamada:

```bash
curl "https://entrosana.app/api/verify?token=<token>"
```

```json
{"ok": true, "token": "…", "expires": "2026-10-11T14:02:10.421Z", "confirmed": 0, "proposal": null,
 "actor": {"id": 12, "email": "you@example.org", "name": "…", "created": "…", "roles": ["contributor"], "standing": "contributor"}}
```

Un enlace funciona una sola vez. Una cuenta existe desde que se abre el primer enlace enviado a su dirección; antes de eso no hay cuenta, ni página pública, ni resultados de búsqueda con esa dirección. Un enlace que se envió para una propuesta confirma esa propuesta y ninguna otra: `confirmed` es entonces 1, y 0 en el caso de un enlace de acceso.

Lo que hace un enlace depende de para qué se envió. Un enlace de acceso y un enlace de invitación devuelven un token. El enlace de confirmación de una propuesta devuelve `"token": null`, `"actor": null` y `"proposal": {"id", "title"}`; para leer la propuesta después, inicie sesión. Un enlace de invitación responde 410 en cuanto la dirección a la que se envió tiene una cuenta. Antes de crear una cuenta necesita la misma confirmación que el formulario de acceso: `GET /api/verify?token=…&age_ok=1`. Sin `age_ok=1`, la respuesta es 409 con `"age_required": true`, y el enlace sigue siendo válido; la página de la cuenta lo pregunta entonces y repite la llamada. Un 410 lleva `reason`: `used`, `expired`, `void` (una invitación cuya dirección tiene una cuenta) o `unknown`.

**3. Envíe el token.** En cada llamada de una cuenta:

```
Authorization: Bearer <token>
```

El token vale 30 días en cada dispositivo; usarlo no prolonga el plazo, que queda fijado al iniciar sesión. La plataforma entrosana guarda solo un hash de él.

## Dispositivos

| Llamada | Qué hace |
|---|---|
| `GET /api/me/devices` | sus sesiones: `{"items": [{"id", "created", "expires", "last_used", "current"}]}` |
| `DELETE /api/me/devices/<id>` | cierra una sesión |
| `DELETE /api/me/devices?all=1` | cierra todas las sesiones, también esta |
| `DELETE /api/me/token` | cierra la sesión en este dispositivo |

Cuando un dispositivo inicia sesión en una cuenta existente, a la dirección de correo de la cuenta llega un mensaje con la fecha, la hora y la dirección IP abreviada.

## Tokens recientes

Dos acciones necesitan un token de hace menos de 15 minutos: `DELETE /api/me` y cambiar la atribución de una propuesta. Con un token más antiguo, la respuesta lleva:

```json
{"error": "fresh sign-in required: open a new link from your mail on this device, then erase", "fresh_required": true}
```

con el código de estado 409. Pida un enlace nuevo, ábralo y repita la llamada con el token nuevo. `DELETE /api/me` tiene que nombrar además la cuenta en el cuerpo de la petición; cómo hacerlo se explica en [Cuentas y perfiles](/reference/accounts-and-profiles).

## Acceso del equipo

La consola del fundador usa un token de servicio que se envía como `X-Entrosana-Token`. Está en la máquina de la plataforma, y ninguna cuenta puede obtenerlo; las llamadas del equipo aceptan ese token o el de una cuenta con el rol para revisar o el de fundador.
