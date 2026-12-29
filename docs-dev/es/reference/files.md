<!-- i18n-src: 260e5288 -->
# Archivos

Cada cuenta puede guardar hasta 400 MB en el servidor de la plataforma entrosana: hasta 200 archivos de 50 MB como máximo cada uno. Todas las llamadas necesitan un token, salvo la lectura de un archivo público.

## Lista

`GET /api/me/files`

```json
{"ok": true, "items": [{"id": 3, "name": "worksheet-a.pdf", "label": "Worksheet A", "type": "application/pdf", "size": 184220, "public": true, "created": "…", "sha256": "…", "url": "/api/files/12/3/worksheet-a.pdf"}],
 "used": 184220, "quota": 419430400, "max_file": 52428800, "where": "on the platform's server in Switzerland"}
```

## Subir

`PUT /api/me/files` con los bytes del archivo como cuerpo. El nombre y el título van en las cabeceras, así que no hay que codificar nada más:

| Cabecera | Significado |
|---|---|
| `Content-Type` | el tipo del archivo |
| `Content-Length` | el tamaño en bytes, obligatorio |
| `X-File-Name` | el nombre del archivo, codificado como en una URL; la extensión decide el tipo. Los caracteres invisibles, y los que invierten la dirección de lectura, se quitan del nombre y del título antes de guardarlos; los caracteres de unión que usan el persa, el árabe, las escrituras de la India y los emojis se conservan |
| `X-File-Label` | un título de hasta 60 caracteres, codificado como en una URL, opcional |
| `X-Public` | `1` para un archivo público; si no, es privado |

```bash
curl -X PUT https://entrosana.app/api/me/files -H "Authorization: Bearer $T" \
  -H "Content-Type: application/pdf" -H "X-File-Name: worksheet-a.pdf" -H "X-File-Label: Worksheet%20A" -H "X-Public: 1" \
  --data-binary @worksheet-a.pdf
```

Responde 201 con `item`, `used` y `quota`. Rechazos: 400 sin un nombre, con uno que no se puede decodificar o con un archivo vacío; 411 si no se indica el tamaño; 413 si se superan los 50 MB o el espacio de la cuenta; 415 con una extensión que no se acepta (la respuesta nombra las que se aceptan); 409 si ya hay 200 archivos; 429 después de 60 archivos subidos o 120 cambios de la cuenta en una hora. Si llegan menos bytes de los anunciados, el archivo se descarta y la respuesta es 400.

## Cambiar y borrar

| Llamada | Qué hace |
|---|---|
| `PATCH /api/me/files/<id>` | `public`, que es `true` o `false` (cualquier otro valor responde 400); `label`, de hasta 60 caracteres; `name`, con la misma extensión |
| `DELETE /api/me/files/<id>` | borra el archivo; responde `used` y `quota` |

Subir un archivo, cambiar algo en él (`now public`, `now private`, `label changed`, `renamed`) y borrarlo dejan cada vez una línea en el registro de actividad de la plataforma, con el número del archivo y sin su nombre, su título ni su contenido.

## Leer, sin token en los archivos públicos

`GET /api/files/<account>/<file>/<name>` envía los bytes con el tipo guardado y un nombre para la descarga. `<name>` tiene que ser el nombre del archivo, codificado como en una URL, tal como lo da `url` en la lista; con cualquier otro nombre la respuesta es 404, así que nadie encuentra un archivo probando números. Un archivo privado responde 404 a todos menos a la persona titular, que puede leerlo con un token; también el equipo de la plataforma recibe 404. Mientras el equipo tiene una cuenta retirada de la vista pública, sus archivos públicos responden 404 de la misma manera. La red de distribución y los navegadores guardan los archivos públicos durante cinco minutos; los privados, nunca. Por eso, el enlace de un archivo que se acaba de hacer privado, renombrar o borrar puede seguir respondiendo durante unos cinco minutos. Lo mismo vale para el enlace de un archivo público cuya cuenta se acaba de retirar de la vista pública.

> **Note:** Los archivos entran cada noche en el depósito cifrado de copias de seguridad. Un archivo borrado desaparece de él al cabo de unas siete semanas como máximo; copias más antiguas fuera de este depósito pueden contenerlo todavía ([Plazos](/privacy/retention)).
