<!-- i18n-src: 7029e6b3 -->
# API del equipo

Llamadas para quienes revisan y para el fundador. Aceptan el token de una cuenta con el rol para revisar o el de fundador, o el token de servicio de la consola. Las demás cuentas reciben 403 o, en las listas de propuestas y de módulos, sus propias entradas; quien no ha iniciado sesión recibe 401.

## Decisiones pendientes

| Llamada | Rol | Qué hace |
|---|---|---|
| `GET /api/contributions` | equipo | las 200 propuestas más recientes con su estado; con `?mine=1`, solo las propias; el número de la cuenta que envió una propuesta y las comprobaciones que fallan llegan solo al pedir esa propuesta |
| `PATCH /api/contributions/<id>` con `{"status": "reviewing"}` | equipo | pone en revisión una propuesta confirmada; no necesita un motivo, no guarda ninguno y no envía ningún correo |
| `PATCH /api/contributions/<id>` con `{"status": "admitted"}` o `"rejected"` y `reason` | equipo | decide; un motivo de 3 a 2000 caracteres, que llega por correo a quien envió la propuesta |
| `PATCH /api/contributions/<id>` con `{"status": "published"}` y `reason` | fundador | publica en un solo paso una propuesta aceptada o en revisión; mientras falle una comprobación, se rechaza con 409 y la lista de las que fallan |
| `PATCH /api/contributions/<id>` con `{"status": "admitted"}` desde `published` | fundador | retira un módulo del catálogo; también necesita un `reason`. Si la cuenta de quien envió la propuesta está borrada, se borra también la propuesta, y `item` en la respuesta es `null` |

Desde el 10 de septiembre de 2026, publicar es un paso que solo da el fundador; si lo intenta alguien que revisa, la respuesta es 403.

## Postulaciones

| Llamada | Qué hace |
|---|---|
| `GET /api/applications`, `?all=1` para las decididas | las postulaciones abiertas, con la persona que se postula |
| `PATCH /api/applications/<id>` con `{"outcome": "approved"}` o `"declined"` y `reason` | decide; al aceptarla se añade el rol para contribuir |

## Miembros, invitaciones, solicitudes, servicios

| Llamada | Qué hace |
|---|---|
| `GET /api/actors` | todas las cuentas con roles, nivel, perfil, el número de contribuciones, postulaciones abiertas, dispositivos, invitaciones, servicios y archivos, `dormant_notice`, `public_page`, `page_kind` (`person` u `organisation`, también mientras la página está desactivada), `hold` (`null`, o desde cuándo y por qué el equipo tiene la cuenta retirada de la vista pública), `about_lang` (el idioma de `about`, o `null` si nadie lo ha indicado; con `?lang=<code>`, `about` llega en ese idioma si la cuenta lo tiene) y `confirmed`: la fecha y la hora de la primera confirmación, o null si la entrada solo guarda el lugar de una propuesta cuyo enlace no se ha abierto |
| `GET /api/invites` | las 500 invitaciones más recientes, con quien invitó y el resultado |
| `GET /api/requests`, `?all=1` | las solicitudes abiertas; `PATCH /api/requests/<id>` con `{"handled": true}` marca una como atendida |
| `GET /api/services` | los servicios de todas las cuentas, con cuenta y destino, y además lo que se leyó de la máquina |
| `GET /api/me/modules` | al fundador, todos los módulos publicados; a todos los demás, también a quienes revisan, aquellos a los que contribuyen |
| `GET /api/audit/verify` | la comprobación de la cadena del registro de actividad: si la supera y cuántas líneas tiene |

## Roles

El rol para contribuir llega con la decisión sobre una postulación (`PATCH /api/applications/<id>`). El fundador otorga y quita roles en el servidor:

```bash
node api/admin.mjs grant someone@example.org reviewer
node api/admin.mjs revoke someone@example.org reviewer
```

Los roles son `contributor`, `reviewer` y `owner`. Otorgar o quitar uno deja una línea en el registro de actividad de la plataforma; no se envía ningún correo.

## Retirar una cuenta de la vista pública

El equipo puede retirar de la vista pública lo que una cuenta muestra a los demás, y volver a mostrarlo. La API no tiene ninguna llamada para ello; lo hace el fundador en la máquina, con el número de la cuenta:

```bash
node api/admin.mjs hold 42
node api/admin.mjs lift 42
```

`hold` lee el motivo de la entrada estándar: escríbalo y termine con Ctrl-D en una línea vacía, o pase un archivo con `< reason.txt`. No acepta un motivo en la línea de comandos, porque quedaría en el historial del shell.

El número está en el asunto de un reporte y en la dirección de una página o de un archivo: `https://entrosana.app/p/<number>`, `https://entrosana.app/api/files/<number>/…`. En lugar del número puede usar estas direcciones y también la dirección de correo de la cuenta. Una dirección con un nombre, `https://entrosana.app/contributors/<name>`, no sirve: cuando usted actúa, puede llevar ya a otra cuenta con el mismo nombre. Con una dirección así, el comando no cambia nada y enumera las cuentas con ese nombre y sus números.

Mire la página antes de retirarla: mientras dura la medida, responde 404 también al equipo. Ejecute el comando con el usuario con el que funciona el servicio de la plataforma; el correo sale con la configuración de correo de ese usuario.

`hold` actúa primero y envía después el motivo por correo a la cuenta, palabra por palabra; por eso, no nombre en él a otras personas. El motivo tiene 600 caracteres como máximo. Si el correo no sale, la medida se mantiene y el comando lo dice; ejecútelo otra vez con el número y el motivo: sustituye el motivo y envía el correo de nuevo. También `lift` actúa primero y envía después una frase por correo a la cuenta; si ese correo no sale, el comando muestra el texto para que lo envíe usted. `list` muestra todas las medidas. Qué abarca una medida se describe en [Reportar una página o un archivo](/get-started/set-up-your-profile#reportar-una-p-gina-o-un-archivo).

Cada uno de estos pasos deja una línea en el registro de actividad de la plataforma, con el número de la cuenta y sin el motivo.

## Retirar un módulo

Para retirar del catálogo un módulo publicado, el fundador usa la página de revisión, la consola o, en la máquina, este comando con el número de la propuesta:

```bash
node api/admin.mjs unpublish 12
```

Las tres vías hacen lo mismo. El módulo sale del catálogo. Con él desaparecen la página y los puntos del módulo, todos los cambios posteriores del texto y la lista de quienes contribuyen; la propuesta vuelve al estado *aceptada*, tal como se envió, y el motivo llega por correo, palabra por palabra, a quien la envió. En la máquina, el comando lee el motivo de la entrada estándar, igual que `hold`. Si el archivo del catálogo no se puede cambiar, no ocurre nada y no sale ningún correo. Una entrada original del catálogo no se retira de esta manera.
