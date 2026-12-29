<!-- i18n-src: 9ab6c045 -->
# Errores y límites

Cada error es un código de estado y un cuerpo `{"error": "…"}` con el motivo en palabras sencillas. Un script lee `error`, que siempre está en inglés. La mayoría de los errores lleva además `say`, con el que las páginas muestran el motivo en el idioma de quien lee: una clave, una frase en inglés y los valores que van en ella, por ejemplo, `{"key": "msg.work.noTitle", "text": "work {n} needs a title", "vars": {"n": 2}}`. Algunos llevan un campo más, que se describe junto a la llamada.

## Códigos de estado

| Código | Cuándo |
|---|---|
| 400 | falta un campo o su contenido no es válido; el motivo lo nombra |
| 401 | no hay token, o está caducado |
| 403 | el token es válido, pero la cuenta no puede hacer esto |
| 404 | no hay nada con este identificador, o nada que usted pueda ver |
| 409 | el estado no lo permite: una comprobación que falla antes de publicar, una segunda postulación abierta, el servicio número 31, un `text_lang_was` que ya no es correcto, el fundador que borra su propia cuenta, `DELETE /api/me` sin la `account` de este token, un token que ya no es reciente (`"fresh_required": true`) |
| 410 | un enlace de un correo que ya se usó, caducó o no es válido |
| 411, 413, 415 | un archivo que se sube sin indicar su tamaño, que es demasiado grande o de un tipo que no se acepta; en las demás llamadas, el cuerpo es demasiado grande (413) o no se envió como JSON (415) |
| 429 | se alcanzó un límite de uso; inténtelo más tarde |
| 502 | no se pudo enviar un correo |
| 503 | ya se están descargando 40 archivos; `GET /api/healthz` dice si la base de datos responde |

## Límites de uso

Se cuentan por hora y solo en la memoria, sin guardarlos; al reiniciar la plataforma empiezan de cero. Un origen es una dirección IPv4, o los primeros 64 bits de una dirección IPv6: el resto pertenece a la misma conexión. Una conexión es una dirección IPv4, o los primeros 48 bits de una dirección IPv6. Por encima de un límite, la respuesta es 429, y la llamada rechazada no guarda ni cambia nada; cuando en una hora se agotan los correos, la primera petición de acceso o propuesta que se rechaza por eso deja una línea en el registro de actividad que así lo dice.

| Qué | Límite |
|---|---|
| propuestas, solicitudes y el formulario de contacto | 5 por hora y origen, y 15 por hora y conexión, contados juntos |
| enlaces de acceso enviados a una misma dirección | 3 en 20 minutos, que es el tiempo durante el que vale un enlace; un enlace que se abrió o que no se pudo enviar no cuenta. Las direcciones con un `+tag` se cuentan juntas, aparte de la dirección sin él. Por encima del límite, la respuesta lleva `"reason": "address"` |
| enlaces de acceso desde una misma conexión | 5 por hora; a partir del sexto salen de un cupo de 30 por hora que comparten todas las conexiones, para que toda una clase pueda iniciar sesión al mismo tiempo |
| propuestas, solicitudes, formulario de contacto e invitaciones | 5 por hora y dirección de correo, contados juntos |
| enlaces de acceso en total | 60 por hora, contados aparte, para que los demás formularios no puedan gastarlos; por encima, una petición de acceso responde 429 |
| solicitudes guardadas en total | 200 por hora |
| formulario de contacto en total | 20 por hora; por encima, la respuesta es 429 |
| cambios de una cuenta | 120 por hora, 1200 para el equipo: cada llamada que escribe una línea en el registro de actividad de la plataforma, como guardar el perfil, el portafolio, una imagen, una entrada del diario, un archivo, un servicio o un módulo, o descargar los datos; por encima, la respuesta es «too many changes this hour; try again later». Cerrar la sesión, en este dispositivo o en otros, y borrar la cuenta no se cuentan y siempre funcionan. Retirar algo (hacer privados una entrada o un archivo, borrarlos, quitar la imagen, un enlace o un trabajo, desactivar una sección o toda la página pública, retirar o borrar una propuesta, quitar el nombre de usted de un módulo, quitar a una persona que contribuye o un servicio) se cuenta, pero nunca se rechaza |
| descargas de archivos al mismo tiempo | 40 en toda la plataforma; por encima, la respuesta es 503 con `Retry-After` |
| todos los demás correos en total | 60 llamadas por hora que envían correo; una solicitud envía dos mensajes. Lo que pasa de ahí no se envía más tarde: una propuesta sin la sesión iniciada con su dirección, una invitación y el formulario de contacto responden 429 y no guardan nada (envíe la propuesta de nuevo más tarde o con la sesión iniciada, o escriba a info@entrosana.com, un buzón que puede leer un modelo de lenguaje grande (LLM)); una solicitud se guarda, pero no salen ni la confirmación para quien la envió ni el aviso al equipo (el equipo la encuentra de todos modos en su lista); los avisos al equipo sobre una postulación nueva o una propuesta confirmada se omiten de la misma manera (ambas están en la página de revisión del equipo); el aviso a una cuenta sin uso espera a la siguiente ejecución, seis horas después, y sus tres meses cuentan solo desde un aviso que se envió. Los correos sobre una decisión y el aviso sobre un dispositivo nuevo no se cuentan y siempre se envían |
| invitaciones | 10 intentos por hora y cuenta, también los dirigidos a una dirección que ya tiene una cuenta |
| búsquedas | 1200 por hora y origen |
| entradas del diario | 60 por hora y cuenta |
| puntos | 120 cambios por hora y cuenta |
| «comprobar ahora» en un servicio | en las cuentas que pueden usar las comprobaciones, por ahora las del equipo (403 en las demás): 60 por hora y cuenta; en total se hacen como máximo seis comprobaciones al mismo tiempo, y una séptima responde 429 |
| servicios nuevos | 30 intentos por hora y cuenta, también los rechazados |
| señales de vida | 600 por hora y dirección |
| archivos subidos | 60 por hora y cuenta |

## Tamaños

| Qué | Límite |
|---|---|
| cuerpo de la petición | JSON de hasta 256 KB; un archivo de hasta 50 MB |
| servicios por cuenta | 30 |
| archivos por cuenta | 200, 400 MB en total |
| entrada del diario | 2000 caracteres |
| texto de una propuesta | 4000 caracteres; 10 enlaces a archivos |
| motivo de una decisión | de 3 a 2000 caracteres |
| texto de un módulo | 4000 caracteres; 12 datos; 8 líneas en «Qué recibe» |
