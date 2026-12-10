# Cuatro: un juego en mi servidor Ubuntu

**Autor:** Pedro Pozo

**Asignatura:** Sistemas Operativos

**Fecha:** 10 de diciembre de 2026

**Estado de esta entrega:** enviada en el [pull request #5: juego](https://github.com/pedropozox/Sistemas_Operativos_Mat/pull/5), abierto como borrador para revisión. Incluye seis capturas de la prueba desde una PC y un celular en la misma Wi-Fi.

## 1. Qué hice

Esta vez quise que el servidor sirviera para algo que pudiera probar con otro jugador. Elegí **Conecta 4**: uno crea una sala, comparte el código y el otro entra desde su computadora. Cada persona pone una ficha por turno y gana quien consiga cuatro seguidas en horizontal, vertical o diagonal.

El profesor pidió un HTML explicativo del despliegue, con juegos e información. Por eso la página reúne tres partes: el tablero, una explicación de cómo llega una jugada hasta Ubuntu y un quiz de seis preguntas. Me apoyé en IA para generar el HTML, el código y la documentación, y comprobé su funcionamiento con pruebas de la aplicación y del servidor.

La página está en **[http://192.168.20.225/juego/](http://192.168.20.225/juego/)**. Esa es la dirección comprobada el 10 de diciembre después de cambiar de Wi-Fi. La VM usa DHCP; si cambiamos de red, hay que revisar la IP otra vez.

- [HTML de la página](index.html).
- [Pasos para conectarse desde otra computadora o un celular](CONEXION-COMPANERA.md).
- [Código del servidor](app.py).
- [Archivos del despliegue](deploy).

## 2. Cómo se ve y qué puede hacer

![Página del juego abierta en Edge con la IP del servidor visible](evidencias/08-juego-con-ip.png)

La pantalla permite crear una sala o entrar con un código de seis caracteres. El jugador 1 usa fichas coral y el jugador 2, amarillas. También llevan los números 1 y 2 para que el turno no dependa solamente del color.

El tablero inicial es una **vista de muestra**, identificada como tal. Al crear una sala aparece el tablero vacío de la partida real. Una sala admite dos jugadores; las columnas se habilitan solamente cuando corresponde jugar. El servidor vuelve a validar la jugada, aunque alguien intente saltarse los controles de la página.

La página completa se puede consultar en [esta captura](evidencias/02-pagina-completa.jpg). Revisé la distribución a 1366 píxeles de ancho y en la [vista estrecha del navegador](evidencias/01-juego-ubuntu.jpg), sin desbordamiento horizontal.

Algunas capturas y registros conservan el crédito anterior a esta corrección. Los mantengo como evidencia original; el único autor del trabajo es **Pedro Pozo**.

![Explicación visual del despliegue incluida en el mismo HTML](evidencias/09-guia-html.png)

### El quiz

Las seis preguntas tratan sobre `localhost`, nginx, systemd, SQLite, permisos y pruebas de conexión. Cada respuesta muestra una explicación. Para probarlo elegí a propósito una respuesta incorrecta y cinco correctas: el resultado fue **5 de 6**.

![Resultado de la prueba del quiz](evidencias/03-quiz-resultado.jpg)

El quiz es individual y su puntaje se reinicia al recargar. Las partidas de Conecta 4 sí quedan guardadas en el servidor.

## 3. Qué pasa cuando ponemos una ficha

```text
PC de Pedro ───┐
               ├─ HTTP, puerto 80 ─ nginx /juego/ ─ Gunicorn 127.0.0.1:8001
Otro navegador┘                                          │
                                                         Flask
                                                           │
                                               /var/lib/conecta4/conecta4.db
```

El navegador envía la columna elegida. Flask comprueba la credencial del jugador, el turno, la versión del tablero y si queda espacio. Después guarda el movimiento en SQLite. El otro navegador consulta la sala aproximadamente cada **1,4 segundos** y muestra el cambio. Es una actualización por consultas periódicas, no por WebSockets.

Usé tres tablas relacionadas:

| Tabla | Para qué sirve |
|---|---|
| `rooms` | Guarda el código, el tablero, el turno y el resultado de cada sala. |
| `players` | Relaciona los dos jugadores con su sala y su asiento. |
| `moves` | Registra las fichas colocadas, con fila, columna y orden. |

Los cambios se hacen dentro de una transacción `BEGIN IMMEDIATE`. Además, cada jugada incluye la versión del tablero. Esto permite rechazar un doble clic o dos solicitudes simultáneas que intenten usar el mismo turno.

Cada jugador recibe una credencial aleatoria. El navegador la conserva para recuperar su asiento al recargar, mientras que en SQLite se guarda su hash. La consulta pública de una sala devuelve el tablero y los nombres, nunca las credenciales. El código de la sala se comparte para entrar o consultar esa partida.

## 4. Herramientas y archivos

| Herramienta | Uso |
|---|---|
| HTML, CSS y JavaScript | Interfaz, tablero, guía del despliegue y quiz. |
| Python y Flask | API de salas, jugadores y movimientos. |
| SQLite | Persistencia de las partidas. |
| Gunicorn | Ejecutar la aplicación con dos procesos. |
| nginx | Publicar el juego en `/juego/`, usando el puerto 80. |
| systemd | Administrar el proceso e iniciar el servicio con Ubuntu. |
| UFW | Permitir los puertos 22 y 80. |
| cron | Programar respaldos de la base de datos. |

```text
juego-conecta4/
├── index.html                 # Página explicativa y los dos juegos
├── app.py                     # Reglas y API de Conecta 4
├── requirements.txt
├── static/
│   ├── style.css
│   ├── game.js
│   └── icon.svg
├── deploy/                    # Servicio, nginx, instalación y respaldo
├── tests/test_game.py
├── evidencias/
├── CONEXION-COMPANERA.md
└── README.md
```

El HTML no necesita recursos de terceros ni conexión a una CDN. Si se abre directamente como archivo, se puede leer la explicación y usar el quiz. Para compartir una partida hay que abrir la dirección del servidor, porque Conecta 4 necesita la API.

## 5. Cómo lo desplegué

### Primero revisé la VM y su red

Usé **Ubuntu Server Semana 7**, que ya tenía nginx y la biblioteca de la práctica anterior. Su adaptador está en modo puente sobre la tarjeta Wi-Fi del equipo anfitrión.

La VM estaba guardada. La inicié y renové el enlace virtual para que recibiera una dirección de la red. En el despliegue inicial obtuve `10.10.9.95/20`. El computador anfitrión tenía `10.10.7.201`; ambas direcciones estaban dentro de esa subred `/20`. Esa es la dirección que aparece en las primeras capturas.

```bash
hostname -I
ip -4 -brief address
```

Después cambié de Wi-Fi y renové de nuevo el enlace virtual. Ubuntu recibió `192.168.20.225/23` y el computador anfitrión tenía `192.168.21.64/23`. Comprobé que `conecta4` y `nginx` seguían activos y que `/juego/api/health` respondía desde Windows con `{"ok":true,"service":"conecta4"}`. Actualicé el enlace de esta guía e hice la prueba del juego con otro jugador, desde una PC y un celular conectados a esa misma Wi-Fi. Las capturas de esta prueba están en la sección 9.

### Dependencias, usuario y directorios

Los paquetes del sistema ya estaban instalados. Para reproducir esa preparación en Ubuntu se utilizan:

```bash
sudo apt update
sudo apt install -y python3 python3-venv nginx sqlite3 ufw curl unzip cron
```

Creé el usuario técnico `conecta4`, con la shell `nologin`, y estas carpetas:

| Ruta | Contenido y permisos |
|---|---|
| `/opt/conecta4` | Código y entorno virtual; propietario `root`, grupo `conecta4`. |
| `/var/lib/conecta4` | Base de datos; propietario `conecta4`, modo `700`. |
| `/var/backups/conecta4` | Respaldos; propietario `conecta4`, modo `700`. |
| `/var/lib/conecta4/conecta4.db` | Archivo SQLite, modo `600`. |

`nologin` evita usar la cuenta del servicio para iniciar una sesión normal. Con `700`, solamente el propietario puede leer, escribir y entrar en el directorio. La ubicación de los datos se configura con `DATA_DIR`.

### Transferencia e instalación

Transferí por SSH/SFTP un ZIP con el código del juego. Dejé fuera las bases de datos, los entornos virtuales y las credenciales privadas. Lo descomprimí en `/home/usuario/conecta4` y ejecuté:

```bash
cd /home/usuario/conecta4
sudo bash deploy/instalar.sh
```

El [script de instalación](deploy/instalar.sh) crea el usuario y los directorios, copia el código, prepara un entorno virtual independiente e instala las dependencias de [requirements.txt](requirements.txt). El [registro de la instalación](evidencias/despliegue.txt) contiene la salida real.

En mi VM el sitio nginx existente se llama `biblioteca`. Para repetir la instalación en una VM con otro sitio hay que indicar el archivo activo, que debe tener un solo bloque `server`:

```bash
sudo env NGINX_SITE=/etc/nginx/sites-available/NOMBRE-DEL-SITIO bash deploy/instalar.sh
```

### El servicio

Configuré [conecta4.service](deploy/conecta4.service) con estas opciones principales:

```ini
User=conecta4
Group=conecta4
WorkingDirectory=/opt/conecta4
Environment=DATA_DIR=/var/lib/conecta4
ExecStart=/opt/conecta4/venv/bin/gunicorn --workers 2 --bind 127.0.0.1:8001 --access-logfile - --error-logfile - app:app
Restart=always
RestartSec=3
ProtectSystem=strict
ReadWritePaths=/var/lib/conecta4
```

Lo habilité para que arranque con Ubuntu. Gunicorn escucha en `127.0.0.1:8001`; las otras computadoras entran por nginx, no directamente por ese puerto.

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now conecta4
systemctl status conecta4 --no-pager
```

![Servicio conecta4 activo y respuesta de salud](evidencias/04-servicio.png)

### nginx y firewall

Añadí [este fragmento](deploy/nginx-location.conf) al sitio existente:

```nginx
location = /juego {
    return 302 /juego/;
}
location ^~ /juego/ {
    proxy_pass http://127.0.0.1:8001/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 2k;
}
```

La barra final de `proxy_pass` permite quitar `/juego/` antes de enviar la petición a Flask. Así, `/juego/api/health` llega a la ruta `/api/health` de la aplicación. El HTML utiliza rutas relativas para sus estilos, su JavaScript y la API.

Conservé una copia del archivo nginx anterior y validé la sintaxis antes de recargar. La biblioteca siguió respondiendo en `/` y el juego quedó en `/juego/`.

```bash
sudo nginx -t
sudo systemctl reload nginx
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw status verbose
```

![Permisos y firewall del servidor](evidencias/05-permisos-firewall.png)

## 6. Copias de seguridad

El script [conecta4-backup](deploy/conecta4-backup) usa `.backup` de SQLite y comprueba `PRAGMA integrity_check` en el archivo generado. Lo ejecuté manualmente y creó una copia correctamente:

```bash
sudo -u conecta4 /usr/local/bin/conecta4-backup
sudo ls -lh /var/backups/conecta4
```

![Respaldo creado y tarea programada](evidencias/06-respaldos.png)

La tarea de cron quedó a las **02:35**, hora del servidor `America/Guayaquil`. El script elimina archivos cuyo tiempo de modificación cumple `-mtime +7`. Verifiqué la ejecución manual y la programación; todavía no usé una ejecución nocturna como evidencia.

## 7. Qué comprobé

| Prueba | Resultado observado |
|---|---|
| 15 pruebas automatizadas en Windows | Todas pasaron. |
| Las mismas 15 pruebas en Ubuntu | Todas pasaron. |
| Crear sala desde el navegador | Se generó el código `QEVPB9`. |
| Unir un cliente HTTP de prueba | La sala pasó de espera a partida activa. |
| Alternar fichas | Se guardó una ficha de cada jugador y el navegador recibió los cambios. |
| Quiz completo | Una respuesta incorrecta y cinco correctas dieron 5 de 6. |
| Salud del juego por nginx | HTTP 200 y `{"ok":true,"service":"conecta4"}`. |
| Biblioteca anterior | Su ruta de salud siguió respondiendo correctamente. |
| Reinicio del servicio `conecta4` | Cambió el PID y la misma sala conservó sus dos fichas. |
| Acceso desde un celular en la misma Wi-Fi | Se ve la IP `192.168.20.225` y el estado «Servidor conectado». |
| Página explicativa y quiz en el celular | Se muestran la guía de despliegue y la primera pregunta del quiz. |
| Partida desde una PC y un celular | Las capturas muestran a Pedro y Jose, el mismo tablero y la victoria de Jose tras ocho jugadas. En la PC se ve la sala `C9UH9S`. |

Las pruebas cubren turnos, caída de fichas, columnas llenas, victorias horizontales y verticales, ambas diagonales, empate, intentos sin autorización, credenciales de otra sala, solicitudes simultáneas y persistencia al crear una nueva instancia de la aplicación.

Los resultados están en [pruebas-windows.txt](evidencias/pruebas-windows.txt) y [pruebas-ubuntu.txt](evidencias/pruebas-ubuntu.txt). Para repetirlas desde la carpeta del proyecto:

```bash
python -m unittest discover -s tests -v
```

### Persistencia después de reiniciar el servicio

Guardé el estado de la sala, ejecuté `sudo systemctl restart conecta4` y volví a consultarla. El tablero, los jugadores y la versión fueron idénticos. El PID del proceso sí cambió.

![Partida conservada después de reiniciar el servicio](evidencias/07-persistencia.png)

Esta prueba reinició **el servicio del juego**, no la VM completa. El detalle está en [persistencia.txt](evidencias/persistencia.txt). La partida usada para esta comprobación se hizo con mi navegador y un cliente HTTP de prueba desde el equipo anfitrión. La prueba desde otro dispositivo se documenta por separado en la sección 9.

## 8. Lo que tuve que corregir

Al probar en Windows encontré que algunas conexiones de SQLite quedaban abiertas. Esto impedía cerrar y retirar la base temporal de las pruebas. Corregí la apertura de la conexión para que siempre se cierre al terminar, incluso si ocurre una excepción. Después, las 15 pruebas pasaron tanto en Windows como en Ubuntu.

También cuidé la ruta del juego. Ya había una aplicación en el puerto 80, así que añadí `/juego/` al sitio existente y usé otro puerto interno para Gunicorn. Así pude comprobar las dos aplicaciones en la misma VM.

## 9. Prueba real desde una PC y un celular

Para esta prueba se usaron una computadora y un celular conectados a la **misma red Wi-Fi**. Desde el navegador del teléfono se abrió `http://192.168.20.225/juego/` y fue posible entrar a la página sin instalar la aplicación. Añadí las siguientes seis capturas para documentar el resultado.

El autor de este trabajo soy **Pedro Pozo**. En la partida de prueba se usaron los nombres **Pedro** y **Jose**, que son los que aparecen en las fotos. Jose participó como segundo jugador para comprobar la conexión.

### Acceso al servidor desde el celular

![Página abierta en el celular con la IP 192.168.20.225 y el indicador Servidor conectado](evidencias/10-celular-conectado.png)

En la primera captura se ve la dirección del servidor en la barra del navegador y el aviso **«Servidor conectado»**. Esto me permitió comprobar el acceso desde un dispositivo distinto al que aloja la VM.

### Vista inicial del tablero

![Tablero de muestra de Conecta 4 en el celular, identificado como vista previa](evidencias/11-celular-vista-previa.png)

Esta imagen corresponde al tablero de muestra que aparece antes de entrar a una sala. La propia página indica **«VISTA PREVIA»**; las fichas de esta captura todavía no pertenecen a la partida real.

### Explicación del despliegue en el teléfono

![Guía HTML del despliegue vista desde el celular](evidencias/12-celular-despliegue.png)

En el teléfono también se pudo leer la explicación del recorrido de una jugada: navegador, nginx, Gunicorn con Flask y SQLite. En el celular los bloques se organizan uno debajo de otro.

### Quiz de Ubuntu

![Primera pregunta del quiz de Ubuntu abierta en el celular](evidencias/13-celular-quiz.png)

La sección del quiz se muestra con su primera pregunta sobre `localhost` y las tres opciones. Esta foto acredita que la sección cargó en el teléfono; el resultado de 5 de 6 corresponde a la prueba anterior, descrita en la sección 2.

### Resultado de la partida en el celular

![Partida Pedro contra Jose terminada en el celular con victoria de Jose tras ocho jugadas](evidencias/14-celular-partida-terminada.png)

Jugamos con los nombres **Pedro** y **Jose**. La partida terminó en **ocho jugadas**: Jose colocó cuatro fichas amarillas seguidas en las primeras cuatro columnas de la fila inferior. El juego resaltó esas fichas con estrellas y mostró **«¡Jose conectó cuatro y ganó!»**.

### La misma partida vista desde la PC

![Partida terminada en la PC con la dirección del servidor, sala C9UH9S y el mismo tablero que en el celular](evidencias/15-pc-partida-terminada.png)

En la computadora se ve la dirección `192.168.20.225/juego/`, el código de sala **`C9UH9S`** y el asiento **«JUGADOR 1»**. Al comparar las dos últimas capturas, coinciden los nombres, las posiciones de las fichas y el resultado. Así dejé evidencia de que ambos dispositivos mostraron el mismo estado final de la partida.

La prueba fue desde **otro dispositivo en la misma red local**. No probé acceso desde otra Wi-Fi ni con datos móviles. Los pasos para repetirla están en [CONEXION-COMPANERA.md](CONEXION-COMPANERA.md).

## 10. Qué aprendí

Lo más interesante fue ver que el HTML por sí solo no alcanza para compartir una partida. Los dos navegadores necesitan ponerse de acuerdo a través del servidor: quién juega, dónde cae la ficha y cuándo termina el juego.

También entendí mejor la diferencia entre abrir un puerto y comprobar la aplicación. Que el puerto 80 responda es un primer paso; la prueba completa consiste en entrar a la misma sala y ver las jugadas desde los dos equipos. El quiz me sirve para repasar estas ideas sin salir de la página.

Con la prueba del celular vi el mismo resultado en pantallas de tamaños distintos. También aclaré algo al escribir el informe: conectarse desde otro dispositivo no significa conectarse desde otra red. En esta prueba, la PC y el teléfono compartían la Wi-Fi.

## 11. Entrega en GitHub

Esta carpeta contiene el HTML, CSS, JavaScript, Python, scripts de despliegue, pruebas, capturas y documentación Markdown. Las imágenes usan rutas relativas para verse dentro del repositorio.

Las seis capturas de la PC y el celular ya están incorporadas. La entrega está en el [pull request #5: juego](https://github.com/pedropozox/Sistemas_Operativos_Mat/pull/5), desde la rama `codex/juego-conecta4-ubuntu` hacia `main`. Se abrió como borrador para revisión; todavía no se ha integrado. Incluye el informe en `README.md` y la página en `index.html`. La base de datos, las credenciales de los jugadores y los archivos privados de acceso a la VM no se incluyen.
