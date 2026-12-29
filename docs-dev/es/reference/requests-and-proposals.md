<!-- i18n-src: 3af2243b -->
# Solicitudes y propuestas

Los dos formularios públicos de la plataforma entrosana, que se pueden enviar sin una cuenta, y las llamadas sobre el estado que van con ellos.

## Una solicitud o un reporte

`POST /api/requests`

| Campo | Regla |
|---|---|
| `name` | de 2 a 120 caracteres |
| `email` | una dirección de correo |
| `kind` | `module`, `track`, `tool`, `service`, `report`, `contribute`, `other`; un valor desconocido pasa a ser `other` |
| `text` | de 10 a 4000 caracteres |
| `org` | hasta 200, opcional |
| `module` | el slug de un módulo, para `report` y `contribute` |
| `website` | déjelo vacío; un campo con contenido se trata como spam: la respuesta es 202, sin efecto |

```bash
curl -X POST https://entrosana.app/api/requests -H "Content-Type: application/json" \
  -d '{"name": "…", "email": "…", "kind": "report", "module": "values-and-community", "text": "The worksheet link on page 2 is dead."}'
```

Responde 202 con `{"ok": true, "id": n}`. Las solicitudes de un módulo, un tema, una herramienta o un servicio van a info@entrosana.com; los reportes y los ofrecimientos para colaborar van a sygnif@entrosana.com, con un enlace al módulo. Un modelo de lenguaje grande (LLM) puede leer ambos buzones. Quien envía la solicitud recibe una breve confirmación sin el texto. Las solicitudes se conservan 180 días.

## El formulario de contacto del sitio web

`POST /api/contact`

El formulario de entrosana.com se envía con esta llamada. El mensaje sale como correo a info@entrosana.com, un buzón que puede leer un modelo de lenguaje grande (LLM), con la dirección de quien escribe como dirección de respuesta. No se guarda nada.

| Campo | Regla |
|---|---|
| `name` | de 2 a 120 caracteres |
| `email` | una dirección de correo |
| `interest` | de qué trata el mensaje, hasta 120 caracteres |
| `org` | hasta 200, opcional |
| `msg` | hasta 4000, opcional |
| `website` | déjelo vacío; un campo con contenido se trata como spam: la respuesta es 200, sin efecto |

Responde 200 con `{"ok": true}` en cuanto el correo se ha entregado para su envío. Rechazos: 400 sin un nombre, una dirección o un tema; 429 si se alcanza un [límite por hora](/reference/errors-and-limits) (en el de la dirección, el del origen y el de la conexión cuentan también los demás formularios; el formulario en su conjunto tiene además uno propio); 502 si el correo no se pudo enviar.

## Una propuesta

`POST /api/contributions`

| Campo | Regla |
|---|---|
| `name` | de 2 a 120 caracteres en una línea; se rechaza si es claramente un enlace o una dirección de correo, o si contiene «entrosana» ([la regla para el nombre de una cuenta](/reference/accounts-and-profiles)); el trabajo se publica con él, salvo que su cuenta ya tenga otro nombre |
| `email` | una dirección de correo |
| `title` | de 3 a 160 |
| `area` | `social`, `nature-based`, `technical`, `other` |
| `summary` | de 1 a 4000 |
| `age_ok` | `true` si la petición se envía sin la sesión iniciada con la dirección de la propuesta: usted confirma que tiene 13 años o más. Sin él, la respuesta es 400 con `"age_required": true` |
| `trail`, `records`, `chain` | se ignoran desde el 1 de noviembre de 2026: una propuesta no lleva ningún Record Trail; este se queda en su navegador (un `trail` de más de 12000 caracteres se sigue rechazando) |
| `files` | hasta 10 entradas `{"label", "url"}`, el nombre de hasta 120 y la dirección de hasta 500 |
| `attribution` | `keep` o `remove` (también si falta): si el módulo permanece en el catálogo con el nombre de usted o se borra con su cuenta |
| `website` | déjelo vacío |

Con la sesión iniciada con la misma dirección, la propuesta queda de inmediato como `confirmed` y el equipo recibe un aviso. Sin una sesión queda como `received`; a la dirección llega un enlace de confirmación, válido una hora, y la propuesta cuenta en cuanto se abre el enlace; si no se abre, la propuesta se borra a los siete días. El enlace confirma solo esta propuesta. Si los correos de la plataforma para esa hora están agotados, la respuesta es 429 y no se guarda nada. Si el servidor de correo rechaza el correo de confirmación, la respuesta dice `"mail": false`: para esta propuesta no hay ningún enlace; envíela entonces de nuevo más tarde (la página conserva el formulario como está y ofrece «Enviar de nuevo») o escriba a info@entrosana.com, un buzón que puede leer un modelo de lenguaje grande (LLM); la que no tiene enlace se borra a los siete días. Enviar una propuesta sin una sesión todavía no crea ninguna cuenta. Abrir su enlace de confirmación sí la crea, si la dirección no tenía una: el nombre que usted indicó va con el enlace y pasa a ser el nombre de la cuenta. Una cuenta que ya existe nunca cambia de nombre de esta manera. Cinco por hora para cada dirección y cada origen, y 15 para cada conexión, contadas junto con los demás formularios ([límites](/reference/errors-and-limits)).

```json
{"ok": true, "id": 12, "status": "received", "mail": true, "trail_ok": null}
```

## Ver el estado y retirar

| Llamada | Quién | Qué hace |
|---|---|---|
| `GET /api/contributions/<id>` | quien la envió o el equipo | la propuesta con su estado, sus fechas y el último motivo; `own` dice si es de usted |
| `DELETE /api/contributions/<id>` | quien la envió o el fundador | borra una propuesta que no está aceptada ni publicada; si lo está, 409 |
| `PATCH /api/contributions/<id>` con `{"status": "withdrawn", "reason": "…"}` | quien la envió | la retira mientras está abierta |
| `PATCH /api/contributions/<id>` con `{"attribution": "keep"}` | quien la envió, con un token reciente | fija la atribución |

La página de estado, en `/contribute/status?id=<id>`, muestra lo mismo a quien envió la propuesta y tiene la sesión iniciada. El enlace de confirmación del correo confirma la propuesta y la nombra, pero no inicia la sesión en ningún dispositivo.
