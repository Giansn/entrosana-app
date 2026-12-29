<!-- i18n-src: 31c11750 -->
# Servicios y señales de vida

Usted tiene cosas que deben seguir funcionando: un servidor de la escuela, una carpeta compartida, una copia de seguridad nocturna, un servidor MCP que usa su asistente. La página «Servicios en marcha» lleva la lista de todas ellas y muestra un punto para cada una: verde si respondió, ámbar si algo va mal, un anillo vacío si la plataforma entrosana todavía no ha recibido nada de ella o no la comprueba por ahora. La comprobación la hace la plataforma. No envía ningún mensaje cuando algo deja de funcionar; por eso, mire la página de vez en cuando.

## Dos formas de comprobar

**La plataforma comprueba su servicio.** Usted indica a la plataforma una dirección de su servicio, y ella la prueba con una frecuencia fija. Por ahora, esta forma está reservada al equipo de la plataforma, es decir, al fundador y a quienes revisan; la otra, la señal de vida, funciona con cualquier cuenta. Hay cuatro tipos:

| Tipo | Qué indica usted | Qué hace la plataforma |
|---|---|---|
| dirección | una dirección web, `https://…` | la abre y espera un código de estado inferior a 400 |
| MCP | el punto de conexión (Streamable HTTP) de un servidor MCP | envía `initialize` y `tools/list` y cuenta las herramientas; un servidor protegido con una clave aparece como «requiere iniciar sesión» |
| puerto | `host:port` | comprueba que el puerto responda |
| certificado | un nombre de host | lee el certificado TLS; el punto se pone ámbar dos semanas antes de que caduque |

**Su servicio se comunica con la plataforma.** Para lo que la plataforma no puede alcanzar por sí misma: una máquina dentro de su red, una tarea de cron, un script de copia de seguridad. La plataforma le da una dirección web secreta. Su tarea programada la llama cada vez que se ejecuta. Mientras lleguen las llamadas, el punto sigue verde. Cuando faltan durante más tiempo que el intervalo, se pone ámbar, y la lista dice «con retraso»; después del doble del intervalo dice «en silencio». Eso es una señal de vida.

## Frecuencia

Cada 5 o 15 minutos, cada hora, cada 4 horas, una vez al día. En una comprobación, es la frecuencia con la que la plataforma prueba la dirección. En una señal de vida, es la frecuencia con la que tiene que llegar una llamada.

## Desde dónde se comprueba qué

La plataforma comprueba desde su servidor en Suiza. Las direcciones dentro de redes privadas, como 10.x, 192.168.x, `.local` y los nombres de una tailnet, se rechazan para todos salvo para el fundador de la plataforma, cuya máquina está en una red así. Esto se verifica antes de cada comprobación, no solo cuando usted añade el servicio, y otra vez en cada redirección con la que responde una dirección: un nombre que más tarde lleva a una red privada recibe un punto ámbar, con el motivo.

## Quién ve qué

Usted ve su lista, y el equipo de la plataforma también: el fundador y quienes revisan pueden leer los servicios de todas las cuentas con la dirección completa a la que se conecta una comprobación; por eso, no ponga contraseñas ni claves en una dirección. Nadie más los ve. La lista no es pública, y a usted le muestra nombre, categoría y resultado. El fundador ve además, en la misma lista, los servicios de la propia máquina de la plataforma, que se leen de ella cada diez minutos.

## Límites

Hasta 30 servicios por cuenta. Una dirección para señales de vida acepta 600 llamadas por hora. «comprobar ahora» funciona hasta 60 veces por hora, en una cuenta a la que están abiertas las comprobaciones.
