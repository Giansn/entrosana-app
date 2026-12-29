<!-- i18n-src: 39b275b0 -->
# Cuentas y perfiles

Todo sobre la cuenta con la sesión iniciada, su página pública, su diario, sus postulaciones y sus invitaciones. Todas las llamadas necesitan un token, salvo las que dicen «sin token».

## Quién soy

`GET /api/me`

```json
{"id": 12, "kind": "email", "email": "you@example.org", "name": "Anna Meier", "created": "2026-11-03T08:15:00.000Z",
 "roles": ["contributor"], "standing": "contributor", "slug": "anna-meier", "public_page": false, "ui_lang": "de", "hold": null,
 "profile": {"org": "", "role": "teacher", "about": "", "bio": "", "place": "", "contact": "", "website": "", "langs": ["de"]},
 "text_lang": "en", "texts": {"de": {"about": "", "place": "", "bio": ""}}, "avatar": null}
```

`standing` resulta de los roles: owner, reviewer, contributor, o collector si no hay ninguno.

`hold` es `null`, o `{"since", "reason"}` mientras el equipo tiene retirado de la [vista pública](/get-started/set-up-your-profile#reportar-una-p-gina-o-un-archivo) lo que la cuenta muestra. Ninguna llamada pone ni levanta esta medida.

`about`, `place` y `bio` en `profile` son la primera versión de estos tres textos. `text_lang` es su idioma, o `null` mientras nadie lo haya indicado; `texts` contiene las demás versiones por código de idioma, la más antigua primero.

## Cambiar el perfil

`PATCH /api/me` con cualquiera de los campos; los que faltan quedan como están, y un texto vacío vacía un campo, salvo el nombre.

| Campo | Regla |
|---|---|
| `name` | de 2 a 120 caracteres en una línea. Se rechaza si es claramente un enlace o una dirección: con `https://` u otro esquema, con `www.`, con una ruta detrás de una palabra con puntos (`evil-example.com/login`, también `St.Gallen/Rotmonten`: ponga un espacio después del punto) o con una dirección de correo; la respuesta dice qué parte es. Los títulos y las iniciales no son un problema (`Prof.Dr. Anna Meier`, `h.meier`). También se rechazan un nombre con la palabra «entrosana», que solo llevan las cuentas del equipo, y una palabra que mezcla letras latinas con letras de otro alfabeto que se ven igual, como el cirílico. Los caracteres invisibles se quitan, salvo los de unión que necesitan el persa, el árabe, las escrituras de la India y los emojis. Para enviar una invitación, el nombre tiene que cumplir además la regla más estricta para los textos que llegan al buzón de otra persona: ninguna palabra con puntos que se pueda leer como una dirección web (`h.meier`, `evil-example.com`) |
| `org` | hasta 200 |
| `role` | uno de estos: `teacher`, `school-head`, `student`, `parent`, `social-worker`, `developer`, `researcher`, `other` |
| `about` | hasta 280 |
| `bio` | hasta 4000 |
| `place` | hasta 120 |
| `text_lang` | el idioma en que están `about`, `place` y `bio`: un código de idioma de la lista de la plataforma entrosana; `null` o un texto vacío significa que no se conoce. 400 si otra versión ya tiene este idioma |
| `texts` | `about`, `place` y `bio` en otros idiomas, por código de idioma: `{"de": {"bio": "…"}, "es": null}`. Lo que falta queda como está, `null` quita una versión, y el código de `text_lang` se refiere a la primera versión. Hasta cinco versiones en total; sin `text_lang` no puede haber una segunda |
| `text_lang_was` | opcional: el idioma que tenía la primera versión cuando usted la leyó por última vez, o `null`. Si entretanto otra versión pasó a ser la primera, la respuesta es 409 y no se escribe nada; sin este campo, `about`, `place`, `bio` y `text_lang` van a la versión que sea la primera |
| `contact` | una dirección de correo para la página pública y nada después de ella, es decir, sin `?subject=…` ni `?cc=…`; una dirección de entrosana es solo para el equipo, y una palabra que mezcla dos alfabetos se rechaza como en un nombre |
| `website` | una dirección `https://`, según la regla para la `url` de un enlace en [Portafolio: botón, enlaces, trabajos, secciones, tipo de página](#portafolio-bot-n-enlaces-trabajos-secciones-tipo-de-p-gina) |
| `langs` | una lista de códigos de idioma, tomados de la lista de la plataforma entrosana |
| `ui_lang` | el idioma en que usted lee la plataforma: `en`, `de` o `es`; también los correos le llegan en él. Un texto vacío borra la elección, y con el siguiente inicio de sesión la cuenta toma el idioma de la página |
| `public_page` | `true` o `false`: si existe su página pública. En una cuenta nueva está desactivada hasta que usted envíe `true`; cualquier otro valor responde 400 |

```bash
curl -X PATCH https://entrosana.app/api/me -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
  -d '{"role": "teacher", "place": "Belp", "langs": ["de", "fr"]}'
```

Una versión sin ningún texto no se conserva. Si se vacía la primera, la más antigua de las demás ocupa su lugar, y `text_lang` cambia con ella. Todo lo que contiene una llamada se comprueba antes de que se escriba nada.

La respuesta repite `name`, `profile`, `text_lang` y `texts`. Cada cambio deja una línea en el registro de actividad de la plataforma con los nombres de los campos cambiados, sin su contenido ni su idioma; de la página pública dice si se activó o se desactivó.

## Imagen

`POST /api/me/avatar` con `{"data": "…"}`: la imagen en base64 o como URL `data:`, en JPEG, PNG o WebP y de 180 KB como máximo (la página de la cuenta ajusta la imagen a 256 × 256 antes de enviarla). La respuesta lleva `avatar`, la clave de la imagen, igual que `GET /api/me`. `DELETE /api/me/avatar` la quita.

`GET /api/avatars/<id>` envía la imagen a cualquiera mientras la página pública de la cuenta está activada. Mientras está desactivada, o mientras el equipo tiene la cuenta retirada de la vista pública, la imagen solo llega con su clave, `GET /api/avatars/<id>?v=<key>`, y esa clave la recibe únicamente la propia cuenta; todo lo demás responde 404, también al equipo. Una imagen nueva tiene una clave nueva. Mientras la cuenta está retirada de la vista pública, también la imagen que ya tenía lleva otra clave.

## Portafolio: botón, enlaces, trabajos, secciones, tipo de página

`GET /api/me/portfolio` devuelve lo que la cuenta tiene guardado para su página pública además de los campos del perfil:

```json
{"ok": true, "kind": "person",
 "sections": [{"key": "about", "on": true}, {"key": "documents", "on": true}, {"key": "links", "on": true},
              {"key": "works", "on": true}, {"key": "contributions", "on": true}, {"key": "journal", "on": true}],
 "portfolio_url": "https://example.org/portfolio",
 "links": [{"label": "School website", "url": "https://example.org/"}],
 "works": [{"name": "…", "publisher": "", "releaseDate": "2025-03", "url": "", "summary": ""}],
 "limits": {"links": 12, "works": 30, "label": 60, "url": 300, "name": 160, "publisher": 120, "summary": 600}}
```

`PUT /api/me/portfolio` acepta cualquiera de las cinco partes. Una parte que falta queda como está, y una lista sustituye por completo a la guardada, en el orden en que se envía. Todo se comprueba antes de que se escriba nada: si se rechaza una parte, no cambia ninguna.

| Parte | Regla |
|---|---|
| `kind` | `person` u `organisation`: lo que presenta la página pública. Lo declara la cuenta; nadie lo comprueba, y la página de una organización lo dice debajo del nombre. Omite `org` y `role` |
| `portfolio_url` | la dirección de un portafolio en otro sitio web, según la regla para la `url` de un enlace; un texto vacío la quita. Mientras está indicada, la página pública muestra un botón que lleva allí |
| `links` | como máximo 12 objetos `{"label", "url"}`. `label`: de 1 a 60 caracteres en una línea; se rechaza si contiene un enlace, una dirección web o una dirección de correo, según la regla para `name` de más arriba. `url`: una dirección `https://` con un punto en el nombre de host, sin nombre de usuario ni contraseña, sin espacios, de 300 caracteres como máximo tal como usted los lee y 1200 tal como los codifica un navegador; se guarda como la lee un navegador. Un enlace de acceso o de invitación de la plataforma se rechaza: con él, quien visita la página iniciaría sesión en la cuenta para la que se creó |
| `works` | como máximo 30 objetos con los nombres de campo de `publications` de JSON Resume: `name` (de 1 a 160 caracteres, obligatorio), `publisher` (hasta 120), `releaseDate` (`2025`, `2025-03` o `2025-03-17`), `url` (como en un enlace), `summary` (hasta 600; los saltos de línea se conservan). Para `name`, `publisher` y `summary` vale la misma regla que para el nombre de un enlace |
| `sections` | las secciones de la página en el orden deseado, cada una como `{"key", "on"}` o solo con la clave. Claves: `about`, `documents`, `links`, `works`, `contributions`, `journal`; una clave que falta se añade al final, activada |

```bash
curl -X PUT https://entrosana.app/api/me/portfolio -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
  -d '{"links": [{"label": "School website", "url": "https://example.org/"}], "sections": ["works", {"key": "journal", "on": false}]}'
```

La respuesta es el estado guardado, tal como lo devuelve `GET`, sin los límites. Un rechazo responde 400 y nombra la entrada, por ejemplo, `link 2: the address must begin with https://`. Cada cambio deja una línea en el registro de actividad de la plataforma con los nombres de las partes, el número de entradas y el tipo de página elegido, nunca con el contenido de las entradas, y se suma a los [cambios de una cuenta](/reference/errors-and-limits); uno rechazado no cuenta.

## Perfiles públicos, sin token

`GET /api/profiles/<id>` y `GET /api/profiles/slug/<name>` devuelven:

```json
{"ok": true, "profile": {"id": 12, "name": "…", "slug": "…", "kind": "person", "sections": ["about", "documents", "links", "works", "contributions", "journal"],
  "standing": "contributor", "since": "2026-09-10", "avatar": null, "contact": "", "files": [],
  "profile": {"org": "", "role": "", "about": "", "bio": "", "place": "", "website": "", "langs": []}, "text_lang": null, "texts": {},
  "portfolio_url": "", "links": [{"label": "…", "url": "https://…"}], "works": [{"name": "…", "publisher": "", "releaseDate": "", "url": "", "summary": ""}],
  "modules": [{"title": "…", "slug": "…", "published": "…"}], "journal": [{"id": 1, "text": "…", "created": "…", "updated": null}]}}
```

Un perfil es público solo mientras la cuenta tiene su página activada (`public_page`), tiene un nombre y el equipo no la ha retirado de la vista pública; si no, ambas llamadas responden 404, y la búsqueda omite a la persona y las entradas de su diario. La dirección de correo con la que se inicia sesión no aparece nunca.

`sections` enumera las secciones que muestra la cuenta, en su orden. Una sección desactivada no se envía: `bio` llega vacío sin `about`, `files` sin `documents`, `website` y `links` sin `links`, `works` sin `works`, `modules` sin `contributions`, `journal` sin `journal`. `portfolio_url` no pertenece a ninguna sección. Con `kind` `organisation`, `org` y `role` llegan vacíos.

`text_lang` y `texts` son los mismos que en `GET /api/me`, salvo que sin la sección `about` todo `bio` llega vacío y una versión en la que no queda nada no se envía. La página pública muestra cada uno de los tres textos en el idioma de la página y, si falta, el de la primera versión.

`slug` es el nombre en letras simples, y `/contributors/<slug>` es la segunda dirección de la página. Entre las cuentas con el mismo nombre y la página activada, la más antigua conserva la forma simple, y a las posteriores se les añade `_<number>`; las cuentas con la página desactivada o retirada de la vista pública no cuentan. Por eso, la dirección con el nombre puede cambiar cuando una cuenta más antigua con el mismo nombre activa o desactiva su página, o cuando el equipo la retira de la vista pública o levanta esa medida. La dirección con el número, `/p/<id>`, no cambia nunca: úsela cuando un enlace tenga que durar.

## Diario

| Llamada | Qué hace |
|---|---|
| `GET /api/me/journal` | sus entradas, la más reciente primero: `{"items": [{"id", "text", "public", "created", "updated"}]}` |
| `POST /api/me/journal` | `{"text": "…", "public": true}`; texto de 1 a 2000 caracteres; si falta `public`, vale false: una entrada es privada salvo que usted envíe `true`; un valor que no sea `true` ni `false` responde 400; 60 entradas por hora; responde 201 con `item` |
| `PATCH /api/me/journal/<id>` | `text`, `public` o ambos; `public` es `true` o `false`, y cualquier otro valor responde 400 |
| `DELETE /api/me/journal/<id>` | borra la entrada |

## Postularse para el nivel «Contribuye»

`POST /api/me/apply` con `{"text": "…"}`, de 20 a 2000 caracteres. Responde 202 con `{"application": {"id", "created"}}`. Solo puede haber una postulación abierta; la decisión llega por correo y se ve en `GET /api/me`.

## Invitaciones

| Llamada | Qué hace |
|---|---|
| `GET /api/me/invites` | las 100 más recientes que usted envió; `accepted` es la fecha y la hora en que de la invitación surgió una cuenta, o null |
| `POST /api/me/invites` | `{"email": "…", "message": "…"}`; mensaje de hasta 500 caracteres, sin enlaces ni direcciones web (si no, 400); 403 mientras el equipo tiene su cuenta retirada de la [vista pública](/get-started/set-up-your-profile#reportar-una-p-gina-o-un-archivo); su nombre tiene que estar indicado; rechaza su propia dirección y las direcciones que ya tienen una cuenta; diez intentos por hora y cuenta, también los dirigidos a una dirección que ya tiene una cuenta; el enlace vale siete días y deja de funcionar en cuanto la dirección tiene una cuenta |

## Descargar y borrar

- `GET /api/me/export` devuelve un archivo JSON con lo que está guardado con su cuenta: cuenta, perfil en todos los idiomas, diario, la dirección del portafolio, los enlaces, los trabajos y publicaciones y la elección de secciones de su página pública, postulaciones, propuestas con los enlaces a sus archivos (las anteriores al 1 de noviembre de 2026, también con el Record Trail que llevaban), solicitudes hechas con su dirección de correo, las invitaciones que envió, servicios, la lista de sus archivos, puntos, los módulos a los que contribuye, las fechas y horas de sus dispositivos con la sesión iniciada, la medida del equipo con su motivo, si su cuenta está retirada de la vista pública, y las líneas de la cadena del registro de actividad sobre su cuenta y sus propuestas.
- `DELETE /api/me` borra la cuenta. Necesita un token reciente y un cuerpo que nombre la cuenta que se quiere borrar: `{"account": "you@example.org"}`. Sin `account`, o con la dirección de otra cuenta, la respuesta es 409 y no se borra nada. Opcionales en el mismo cuerpo: `"keep": [ids]` y `"remove": [ids]` deciden, para cada propuesta publicada, si el módulo permanece en el catálogo con el nombre de usted o se borra con la cuenta; sin ellos vale la atribución fijada en cada propuesta. Responde `{"ok": true, "kept": n, "unpublished": n, "deleted": n}`.

> **Owner:** La cuenta del fundador no puede borrarse a sí misma; la respuesta es 409 hasta que los derechos se pasen a otra cuenta en el servidor.
