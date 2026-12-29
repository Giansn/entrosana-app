<!-- i18n-src: 7d418e80 -->
# Configurar una señal de vida

Para tareas programadas y máquinas que la plataforma entrosana no puede alcanzar: son ellas las que llaman a la plataforma, y el punto sigue verde mientras lleguen las llamadas.

## Pasos

1. Inicie sesión y abra [entrosana.app/services](https://entrosana.app/services).
2. Presione **+ Añadir servicio** y póngale un nombre.
3. En **Quién llama a quién**, elija **Mi servicio se comunica con la plataforma**. No hay que escribir nada; el campo de la dirección desaparece.
4. En **Con qué frecuencia**, indique cada cuánto tiene que llegar una llamada. Para una tarea que se ejecuta cada hora, elija cada 4 horas, para que una ejecución con retraso no ponga el punto en ámbar.
5. Presione **Añadir y obtener la dirección**. El diálogo muestra la dirección secreta una sola vez, con una línea de comandos lista para usar.
6. Copie la dirección en la tarea o en la máquina que quiere observar, y haga que esta llame a la dirección después de que el trabajo haya salido bien.

## La dirección

```
https://entrosana.app/api/hooks/<long random key>
```

Llámela con GET o POST; ambos cuentan. Un texto opcional en `status` se guarda y se muestra en la lista.

```bash
curl -fsS "https://entrosana.app/api/hooks/<key>?status=ok"
```

En una tarea de cron, cuando el trabajo ha terminado:

```
17 3 * * * /usr/local/bin/backup.sh && curl -fsS "https://entrosana.app/api/hooks/<key>?status=ok"
```

## Recomendaciones

- Guarde la dirección en un archivo con modo 600, fuera de cualquier repositorio, y léala desde allí.
- Haga la llamada solo cuando todo haya salido bien. Así, una ejecución fallida se nota porque falta la señal de vida.
- **nueva dirección**, en la fila, crea una nueva y anula la anterior; hágalo si es posible que alguien más conozca la dirección.

> **Warning:** La dirección se muestra una sola vez. Quien la tiene puede mantener el punto en verde; por eso, trátela como una contraseña.
