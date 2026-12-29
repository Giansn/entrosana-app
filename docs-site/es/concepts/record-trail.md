<!-- i18n-src: ce21a8a7 -->
# Record Trail

La plataforma entrosana lleva dos cadenas de entradas. Una es la de usted, en su navegador; la otra es la de la plataforma, en el servidor. Ambas son cadenas de hash: cada entrada lleva el hash de la anterior. Si una entrada se modifica después, o si falta una en medio, la cadena ya no supera la comprobación.

## Su Record Trail, en el navegador

Cada paso en un tablero es una entrada: una tarjeta marcada como hecha, vuelta a abrir o movida a otra columna. También lo es cada página que abre, y un proyecto que abre a partir de una lista de verificación. Sin una cuenta, la lista dura solo mientras usted permanece en la página; con la sesión iniciada, permanece en este navegador. Abra **Record Trail** en el menú (el grupo está plegado hasta que lo abre): **Lista completa** y **Hoy** muestran las entradas; **Comprobar cadena** vuelve a calcular los hashes y le dice si las entradas coinciden; **Exportar** descarga la lista como archivo Markdown. Nada de ello llega a la plataforma, ni siquiera con una propuesta.

## La cadena de la plataforma, en el servidor

Cada paso importante de la plataforma deja una línea: un enlace de acceso solicitado, una dirección confirmada, una propuesta recibida, una decisión, una publicación, un rol otorgado, un servicio añadido, un archivo subido. Cada línea contiene la fecha y la hora, el tipo, el número de la cuenta de quien dio el paso, el recurso y un texto breve. Las líneas escritas desde el 1 de noviembre de 2026 no contienen nombres, direcciones ni textos de las personas que usan la plataforma: solo números de cuenta, un hash abreviado de una dirección de correo cuando se solicitó un enlace o se envió una invitación, y la dirección web de un módulo publicado, que se forma a partir de su título. Las líneas más antiguas también pueden contener el título de una propuesta, el motivo de una decisión o el nombre de un servicio observado, y las líneas de la configuración inicial de la plataforma, en septiembre de 2026, nombran nuestra propia dirección de correo y dos direcciones de prueba inventadas. Un correo que no se pudo enviar deja en su línea solo el tipo de fallo: la clase del error y el código del servidor de correo. Si, a pesar de todo, llega a una línea algo que parece una dirección de correo, se sustituye por `<address>` antes de que se escriba la línea.

`GET /api/audit/verify` vuelve a calcular toda la cadena y responde si supera la comprobación y qué longitud tiene. Solo el equipo (quienes revisan y el fundador) puede hacer esta llamada.

## Por qué se conserva de forma permanente

Con la cadena, el equipo puede comprobar si el historial de un módulo se modificó después: quién lo propuso, quién decidió, quién lo publicó y cuándo. Por eso, la plataforma la conserva de forma permanente; también lo dice la política de privacidad.

## Qué queda después del borrado

Cuando se borra una cuenta, sus líneas permanecen en la cadena, con el número de la cuenta y un hash abreviado de su dirección de correo; algunas contienen más, por ejemplo, el título de una propuesta anterior a noviembre de 2026. Si la persona eligió conservar su nombre en un módulo publicado, el nombre permanece en el módulo, no en la cadena.
