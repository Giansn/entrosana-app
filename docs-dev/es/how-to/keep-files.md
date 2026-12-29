<!-- i18n-src: 8332e2e1 -->
# Guardar archivos en su cuenta

Cada cuenta tiene 400 MB en el servidor de la plataforma entrosana en Suiza: para los archivos de sus módulos, para hojas de trabajo, para todo lo que quiera enlazar desde una propuesta.

## Pasos

1. Abra [la página de su cuenta](https://entrosana.app/me), pestaña **Mi trabajo**, sección **Documentos**.
2. Presione **Subir un archivo**, elija el archivo, póngale un título y presione **Subir**. Hasta 50 MB por archivo, 200 archivos por cuenta.
3. Decida para cada archivo si es **público**. Un archivo público tiene un enlace que cualquiera puede abrir; uno privado solo lo puede abrir usted, con la sesión iniciada. La plataforma tampoco ofrece a nuestro equipo ninguna vía para abrir un archivo privado; quien administra el servidor podría técnicamente leerlo.
4. Con **Editar**, en la fila de un archivo, puede cambiar su título, hacerlo público o privado, o borrarlo. Un archivo borrado desaparece de inmediato de su cuenta y, al cabo de unas siete semanas como máximo, del depósito nocturno de copias de seguridad; copias más antiguas fuera de ese depósito pueden contenerlo todavía ([Plazos](/privacy/retention)).

## Tipos que se aceptan

`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.md`, `.txt`, `.csv`, `.docx`, `.xlsx`, `.pptx`, `.odt`, `.ods`, `.odp`, `.zip`.

Otros tipos no se aceptan; el mensaje nombra todas las extensiones admitidas. El nombre de un archivo solo se puede cambiar mediante la API, y la extensión se conserva.

## Enlaces

El enlace de un archivo público tiene la forma `https://entrosana.app/api/files/<account>/<file>/<name>`. Úselo en una propuesta o en la página de un módulo. Deja de funcionar cuando el archivo se borra, cambia de nombre o pasa a ser privado: el enlace contiene el nombre del archivo, y con cualquier otro nombre la respuesta es 404. Para los demás tampoco funciona mientras el equipo tiene su cuenta [retirada de la vista pública](/get-started/set-up-your-profile#reportar-una-p-gina-o-un-archivo). Un archivo privado responde 404 a todos menos a usted. Tenga en cuenta una demora: una copia que un navegador o la red de distribución obtuvo mientras el archivo era público puede seguir entregándose después durante unos cinco minutos.

> **Note:** Cada archivo que se sube, se cambia o se borra deja una línea en el registro de actividad de la plataforma, con el número del archivo y sin el contenido.
