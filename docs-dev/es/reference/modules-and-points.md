<!-- i18n-src: 15ac3321 -->
# Módulos y puntos

Los módulos publicados son entradas del catálogo a las que contribuyen una o más personas. Esta página trata de cómo editarlos, de quienes contribuyen, de los puntos, de la búsqueda y de los datos públicos.

## Sus módulos

`GET /api/me/modules` enumera los módulos a los que usted contribuye; para el fundador, todos los módulos.

```json
{"items": [{"slug": "values-and-community", "title": "…", "who": "…", "lede": "…", "about": "…", "note": null, "meta": "…",
            "state": "development", "track": "…", "area": "social", "updated": "2026-09-10", "by": "…",
            "facts": [["Age", "10 to 12"]], "gets": ["Worksheet A"], "contributors": [{"id": 12, "name": "…"}], "points": 3, "url": "/modules/values-and-community"}],
 "team": false}
```

`GET /api/me/modules/<slug>` devuelve uno como `{"item": …}`; 403 si usted no contribuye a él.

## Editar un módulo

`PATCH /api/me/modules/<slug>` con cualquiera de los campos. El archivo del catálogo se escribe de nuevo de inmediato, y `updated` recibe la fecha. Mientras el equipo tiene su cuenta retirada de la [vista pública](/get-started/set-up-your-profile#reportar-una-p-gina-o-un-archivo), la llamada responde 403; las demás personas que contribuyen y el fundador pueden seguir cambiando el módulo.

| Campo | Regla |
|---|---|
| `title` | de 3 a 160 caracteres |
| `who` | hasta 160 |
| `lede` | hasta 300 |
| `about` | hasta 4000 |
| `note` | hasta 2000; un texto vacío lo borra |
| `state` | `idea`, `development` o `finished` |
| `meta` | hasta 160; un texto vacío lo borra |
| `facts` | hasta 12 pares `[label, value]`, el nombre de hasta 60 y el valor de hasta 200; los pares con un lado vacío se descartan |
| `gets` | hasta 8 líneas, cada una de hasta 200 caracteres |

Si un texto supera su límite, la llamada responde 400 y no cambia nada.

```bash
curl -X PATCH https://entrosana.app/api/me/modules/values-and-community -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
  -d '{"state": "finished", "facts": [["Age", "10 to 12"], ["Duration", "2 lessons"]]}'
```

## Quienes contribuyen

| Llamada | Qué hace |
|---|---|
| `POST /api/me/modules/<slug>/contributors` | `{"email": "…"}`; la dirección tiene que ser la de una cuenta con el nivel «Contribuye» y un nombre; responde con el módulo y la lista nueva |
| `DELETE /api/me/modules/<slug>/contributors/<id>` | quita a una persona; en un módulo queda siempre al menos una |

## Puntos

`POST /api/modules/<slug>/point` cambia su punto en el módulo: la primera llamada lo da, la segunda lo retira. Necesita un token; 120 cambios por hora y cuenta. Responde `{"ok": true, "points": n, "mine": true}`.

`GET /api/points`, público, devuelve `{"counts": {"<slug>": n}, "mine": ["<slug>"]}`; `mine` está vacío sin un token.

## Datos del catálogo, sin token

`GET /api/modules/meta` devuelve, por slug, quienes contribuyen y el número de puntos:

```json
{"items": {"values-and-community": {"contributors": [{"id": 12, "name": "…", "page": true, "kind": "person"}], "points": 3}}}
```

`page` dice si la persona que contribuye tiene una página pública: activada y no retirada de la vista pública por el equipo. Solo entonces las tarjetas enlazan el nombre, y solo entonces la entrada lleva `id`, el número de la cuenta, y `kind`, lo que presenta esa página (`person` u `organisation`); si no, es `{"name": "…", "page": false}`. Junto al nombre de una organización, la plataforma escribe la palabra «organización». Los textos de las tarjetas en sí están en el archivo del catálogo que cargan las páginas; esta llamada lleva solo lo que cambia sin una publicación.

## Búsqueda, sin token

`GET /api/search?q=<text>` con al menos dos caracteres:

```json
{"ok": true, "people": [{"id", "name", "kind", "line", "href"}], "journal": [{"id", "text", "name", "kind", "created", "href"}], "modules": [{"title", "name", "kind", "href"}]}
```

Solo se busca en lo que es público: las cuentas cuya página pública está activada y no retirada de la vista pública, sus entradas públicas del diario y los módulos publicados. Las mayúsculas y los acentos no cuentan: `muller` encuentra «Müller». `kind` es lo que presenta la página pública de la cuenta, `person` u `organisation`; un módulo lo lleva solo mientras está activada la página de quien lo escribió. En una persona, `line` es la función y la organización o escuela; en una organización, la localidad. Con `&lang=<code>`, la localidad llega en ese idioma si la organización la ha indicado en él; `line_lang` nombra el idioma en el que llegó, si se conoce. La línea sobre una persona o una organización se busca en todos los idiomas. 1200 búsquedas por hora y origen. La plataforma entrosana no registra lo que se busca.
