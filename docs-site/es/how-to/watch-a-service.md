<!-- i18n-src: 2990c98b -->
# Observar un servicio

Haga que la plataforma entrosana llame a su servicio con una frecuencia fija y muestre en la lista si respondió.

> **Note:** Por ahora, las comprobaciones que se conectan desde el servidor de la plataforma están reservadas al equipo de la plataforma. Una señal de vida funciona con cualquier cuenta; véase [Configurar una señal de vida](/how-to/report-with-a-heartbeat). Si su cuenta no es del equipo, el formulario ofrece solo la señal de vida, y una comprobación que añadió antes queda en pausa: la lista dice de ella «por ahora no se comprueba».

## Pasos

1. Inicie sesión y abra [entrosana.app/services](https://entrosana.app/services).
2. Presione **+ Añadir servicio** y póngale un nombre. El nombre es el único campo que siempre es obligatorio.
3. En **Quién llama a quién**, deje **La plataforma comprueba mi servicio**.
4. Elija **Cómo se comprueba**: dirección, MCP, puerto o certificado.
5. Escriba la **Dirección de su servicio**: `https://…` para dirección y MCP, `host:port` para puerto, un nombre de host para certificado.
6. Opcional: una descripción, una categoría y un lugar (solo ordenan la lista) y **Con qué frecuencia**.
7. Presione **Añadir**. La plataforma hace de inmediato la primera comprobación y muestra el resultado en la lista.

## Cómo leer la lista

- **Verde:** respondió; la columna del estado dice qué respuesta llegó; en un servidor MCP, el número de herramientas.
- **Ámbar:** algo va mal, por ejemplo, no hay respuesta, el código de estado es 400 o superior, o un certificado caduca en menos de dos semanas.
- **Un anillo vacío:** la plataforma todavía no ha recibido nada de él o no lo comprueba por ahora.

La plataforma no envía ningún mensaje cuando algo deja de funcionar. Abra la página de vez en cuando.

**comprobar ahora** hace la comprobación de inmediato, hasta 60 veces por hora. **quitar** borra la entrada.

> **Note:** Las direcciones en redes privadas se rechazan, salvo que usted sea el fundador de la plataforma; esto vale también para el resto del equipo. Para máquinas dentro de su red, use una señal de vida; véase [Configurar una señal de vida](/how-to/report-with-a-heartbeat).

> **Note:** El equipo de la plataforma puede ver la dirección que usted escribe. No ponga en ella contraseñas ni claves.

> **Note:** Una comprobación de certificado o de `https://` aparece como no accesible si el servidor ofrece solo el antiguo intercambio de claves Diffie-Hellman sobre cuerpos finitos (DHE); la plataforma no usa ese intercambio de claves en las comprobaciones.
