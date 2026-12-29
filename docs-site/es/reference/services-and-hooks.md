<!-- i18n-src: f91507db -->
# Servicios y hooks

Su lista de servicios, las comprobaciones que hace la plataforma entrosana y las direcciones para las señales de vida. Todas las llamadas necesitan un token, salvo la señal de vida en sí.

## Lista

`GET /api/me/services`

```json
{"items": [{"id": 7, "name": "Nightly sync", "what": "", "group": "Jobs", "place": "oneshot", "kind": "webhook", "interval": 240,
            "target_hint": null, "state": "ok", "status": "heartbeat 12 min ago · ok, 642311b, 0 new", "checked": "…", "ms": null, "beat": "…", "created": "…", "paused": false}],
 "team": false, "machine": null,
 "kinds": ["webhook"], "outbound": false, "groups": ["Public", "LAN and tailnet", "Data", "Jobs"],
 "places": ["via tunnel", "cloudflared", "LAN", "tailnet", "container only", "oneshot", "cloud", "on site"], "intervals": [5, 15, 60, 240, 1440], "max": 30}
```

`kinds` contiene lo que esta cuenta puede añadir, y `outbound` dice si puede usar las comprobaciones que se conectan desde el servidor de la plataforma (`url`, `mcp`, `tcp`, `tls`). Por ahora son para el equipo, es decir, el fundador y quienes revisan, que reciben los cinco tipos y `true`; todas las demás cuentas reciben `["webhook"]` y `false`. En una cuenta que no puede usarlas, la entrada de una comprobación así lleva `"paused": true`, el estado `wait` y el texto «not checked at present», y el temporizador la omite.

`state` es `ok`, `warn`, `off` o `wait`. `status` siempre está en inglés; si contiene algo más que números, va acompañado de `say`, igual que los [errores](/reference/errors-and-limits). `target_hint` muestra solo el esquema y el host de una dirección web, nunca la ruta; en un puerto o un certificado, el destino completo. El equipo lee la dirección completa de los servicios de todas las cuentas con `GET /api/services` (véase [API del equipo](/reference/team-endpoints)). Para el fundador, `machine` contiene lo que se leyó de la propia máquina de la plataforma: `{"host", "read", "services": [{"group", "name", "what", "where", "state", "status", "flag"}]}`.

## Añadir

`POST /api/me/services`

| Campo | Regla |
|---|---|
| `name` | de 2 a 80 caracteres, obligatorio |
| `check` | cómo se comprueba, véase abajo, obligatorio |
| `what` | hasta 160 |
| `group` | uno de `groups` |
| `place` | uno de `places` |
| `interval` | uno de `intervals`, en minutos; si falta, 60 |

El campo `check` dice el tipo y el destino en un solo texto:

| Forma | Tipo |
|---|---|
| `url:https://host/path` | dirección; http o https, sin nombre de usuario ni contraseña |
| `mcp:https://host/mcp` | servidor MCP, Streamable HTTP |
| `tcp:host:port` | puerto, de 1 a 65535 |
| `tls:host` o `tls:host:port` | certificado; si falta el puerto, 443 |
| `webhook:` | señal de vida, sin destino |

```bash
curl -X POST https://entrosana.app/api/me/services -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
  -d '{"name": "nightly export", "check": "webhook:", "group": "Jobs", "place": "oneshot", "interval": 240}'
```

```json
{"ok": true, "item": {…}, "hook_url": "https://entrosana.app/api/hooks/EcJEZwnZgpxwi4XNIjmkIzRV6yeVgml2ENb2Qa1AK2Q"}
```

`hook_url` aparece solo aquí y en la respuesta cuando se pide una dirección nueva, y solo en una señal de vida. Si una cuenta que no puede usar las comprobaciones añade una, la respuesta es 403 «checks that connect from our server are for the team at present; a heartbeat works for every account», antes de que se consulte ningún nombre de host. Si el tipo es una comprobación, la primera se hace antes de que llegue la respuesta, de modo que `item` ya lleva un resultado; si en ese momento hay seis comprobaciones en marcha, `item` dice «not checked yet» y el temporizador hace la primera en el plazo de un minuto. Después de 30 intentos en una hora, la respuesta al añadir es 429. Los destinos privados se rechazan con 400, salvo en la cuenta del fundador; se resuelve el nombre de host y se verifican sus direcciones, así que también se rechaza un nombre público que lleva a un rango privado. Las direcciones del propio servidor cuentan como privadas, también las públicas. Hasta 30 servicios por cuenta; por encima, 409.

## Cambiar, comprobar, pedir una dirección nueva, quitar

| Llamada | Qué hace |
|---|---|
| `PATCH /api/me/services/<id>` | `name`, `what`, `group`, `place`, `interval`; el tipo y el destino no cambian: quite el servicio y añádalo de nuevo; 403 para una comprobación en una cuenta que no puede usarlas |
| `POST /api/me/services/<id>/check` | hace la comprobación ahora y devuelve `item`; en las cuentas que pueden usar las comprobaciones, por ahora las del equipo (403 en las demás); 60 por hora y cuenta; 429 mientras ya hay seis comprobaciones en marcha; no para señales de vida |
| `POST /api/me/services/<id>/rotate` | solo para señales de vida: una dirección nueva en `hook_url`; la anterior deja de funcionar de inmediato |
| `DELETE /api/me/services/<id>` | quita el servicio |

## La señal de vida, sin token

`GET` o `POST /api/hooks/<key>`, sin token. Se guarda un texto `status` de hasta 120 caracteres: como `?status=…` o en un cuerpo JSON, `{"status": "…"}`.

```bash
curl -fsS "https://entrosana.app/api/hooks/<key>?status=ok"
```

```json
{"ok": true, "service": "nightly export", "received": "2026-09-11T03:17:04.101Z"}
```

Una clave desconocida responde 404; 600 llamadas por hora y dirección; por encima, 429. El estado depende del intervalo: `ok` dentro de él, `warn` hasta el doble y `off` después.

## Cómo se hacen las comprobaciones

Un temporizador en el servidor de la plataforma hace cada minuto las comprobaciones que corresponden, como máximo tres al mismo tiempo, para las cuentas que pueden usarlas. Una comprobación espera una respuesta durante ocho segundos como máximo, y de la respuesta de un servidor MCP se lee como máximo 1 MB. Cada comprobación vuelve a resolver el nombre de host. Si una de sus direcciones es privada, la rechaza (salvo en la cuenta del fundador), y el servicio muestra entonces `off` con el motivo; si no, se conecta exactamente a las direcciones que verificó. Una comprobación de una dirección web sigue hasta cinco redirecciones y verifica cada destino nuevo de la misma manera. De cada servicio se guardan los resultados: el último estado, el último texto, la hora y la duración.
