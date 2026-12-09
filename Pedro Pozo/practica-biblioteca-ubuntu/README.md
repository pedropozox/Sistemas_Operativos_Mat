# Publicación de una biblioteca web en Ubuntu Server

**Integrantes:** Pedro Pozo y Jessica Ortiz

**Asignatura:** Sistemas Operativos

**Fecha:** 7 de diciembre de 2026

**Proyecto:** Entre líneas — Biblioteca digital

**Nombre del servicio:** `biblioteca`

## 1. Introducción y objetivo

En esta práctica desarrollamos una biblioteca web y la pusimos a funcionar en una máquina virtual con Ubuntu Server. Nuestro objetivo fue aplicar lo aprendido sobre usuarios, permisos, servicios, redes, firewall y copias de seguridad. También realizamos una prueba de conexión desde otro computador para comprobar que el servidor fuera accesible en la red local.

El sistema permite consultar libros, buscar por título o autor y filtrar por categoría o disponibilidad. El administrador puede crear, consultar, editar y eliminar registros desde la página. Elegimos esta temática porque nos permitió trabajar con datos relacionados y comprobar fácilmente si los cambios quedaban guardados.

El código del proyecto está en [biblioteca.zip](biblioteca.zip). La guía de la actividad se encuentra en [Tarea1.md](../../Tarea1.md).

## 2. Herramientas utilizadas

| Herramienta | Uso en la práctica |
|---|---|
| VirtualBox | Ejecutar la máquina virtual `Ubuntu Server Semana 7`. |
| Ubuntu Server 24.04.5 LTS | Sistema operativo del servidor. |
| Python 3.12 y Flask 3.1.3 | Programar el sistema y atender las solicitudes web. |
| SQLite | Guardar los libros y sus categorías en el servidor. |
| Gunicorn 23.0.0 | Ejecutar Flask con dos procesos de trabajo. |
| nginx | Recibir las conexiones del navegador en el puerto 80. |
| systemd | Iniciar el servicio automáticamente y recuperarlo si falla. |
| UFW | Permitir los puertos necesarios para SSH y la página web. |
| cron | Programar las copias de seguridad. |
| PowerShell | Comprobar la conexión desde Windows. |

La comunicación quedó organizada de esta forma:

```text
Navegador del cliente
        |
        | Puerto 80
        v
      nginx
        |
        | 127.0.0.1:8000
        v
  Gunicorn + Flask
        |
        v
/var/lib/biblioteca/data.db
```

## 3. Preparación de la máquina virtual

Partimos de una VM Ubuntu Server que ya estaba instalada. Antes de modificarla, tomamos la instantánea `Antes-biblioteca-2026-12-07` para disponer de un punto de recuperación.

La tarjeta de red de VirtualBox estaba configurada como **adaptador puente**, usando la tarjeta Wi-Fi del computador anfitrión. Con esta configuración, la VM recibe una dirección de la red y otro equipo puede conectarse a ella, siempre que la red permita la comunicación entre clientes.

Durante las primeras pruebas la VM tenía la dirección `10.10.10.6`. Más adelante cambiamos de red y tuvimos que renovar su conexión. La dirección obtenida para la prueba con el otro computador fue **`192.168.20.225/23`**. Como se asigna por DHCP, no debemos asumir que será siempre la misma.

Para consultar la dirección usamos:

```bash
hostname -I
ip -4 -brief address
```

![Dirección de la VM después de renovar la conexión de red](imagenes/ip-servidor.png)

*Comprobación de la IP `192.168.20.225` en Ubuntu.*

## 4. Instalación de los programas

Aunque Ubuntu ya estaba instalado, todavía faltaban algunas herramientas para desplegar el proyecto. Los paquetes necesarios fueron:

```bash
sudo apt update
sudo apt install -y python3 python3-venv nginx sqlite3 ufw curl unzip cron
```

`apt update` actualiza la información de los repositorios y `apt install` instala los paquetes. La opción `-y` acepta la instalación de las dependencias indicadas.

Tuvimos una dificultad durante este paso: el acceso por HTTP a los repositorios falló y las descargas desde la VM eran lentas. Cambiamos las direcciones de los repositorios oficiales a HTTPS, conservando una copia de la configuración anterior. Para terminar la descarga de los paquetes pendientes, los descargamos desde Windows, comprobamos su SHA-256 con la información de los índices de APT y los transferimos a la VM. APT completó la instalación utilizando esos archivos.

Después comprobamos los programas instalados:

```bash
python3 --version
nginx -v
sqlite3 --version
dpkg-query -W python3-venv nginx sqlite3 ufw curl unzip cron
```

![Versiones y paquetes instalados en Ubuntu Server](imagenes/paquetes-instalados.png)

*Esta captura muestra la comprobación posterior a la instalación. El registro del proceso está en [despliegue.txt](registros/despliegue.txt).*

## 5. Desarrollo del sistema

Organizamos el proyecto con la estructura solicitada:

```text
biblioteca/
├── app.py
├── requirements.txt
├── templates/
├── static/
├── tests/
└── deploy/
```

El archivo principal es `app.py` y exporta la aplicación Flask con el nombre `app`. En `templates/` guardamos las páginas HTML; en `static/`, los estilos; y en `deploy/`, los archivos para instalar y ejecutar el servicio.

### Base de datos

Utilizamos dos tablas principales relacionadas:

| Tabla | Información que almacena |
|---|---|
| `categories` | Identificador y nombre de cada categoría. |
| `books` | Título, autor, categoría, año, cantidad de ejemplares, ubicación y descripción. |

El campo `books.category_id` referencia a `categories.id`. Activamos las claves foráneas de SQLite para impedir que un libro quede relacionado con una categoría inexistente. También existe una tabla auxiliar, `settings`, para la configuración interna del sistema.

Los datos no se guardan en el navegador. La base de datos del servidor es:

```text
/var/lib/biblioteca/data.db
```

### Administración y variables de entorno

El usuario administrador del sistema es **Pedro Pozo**. La contraseña se lee de `ADMIN_PASSWORD` y no está escrita dentro de `app.py`. La ubicación de la base de datos se obtiene de `DATA_DIR`.

El archivo `/etc/biblioteca.env` contiene los valores de `DATA_DIR`, `ADMIN_USER` y `ADMIN_PASSWORD`. En el informe y en el ZIP omitimos las credenciales reales.

Además del inicio de sesión, los formularios verifican un token CSRF. Así, una solicitud de escritura debe venir de una sesión con un formulario válido. Las consultas SQL usan parámetros y los datos ingresados se validan antes de guardarlos.

### Interfaz y pruebas locales

Antes del despliegue comprobamos la aplicación en Windows. El catálogo muestra los libros, sus categorías y la cantidad disponible. Después de iniciar sesión aparecen las opciones para añadir, editar y eliminar.

![Catálogo de Entre líneas durante las pruebas locales, con Pedro Pozo como administrador](imagenes/catalogo-local.jpg)

*Vista de escritorio de las pruebas locales previas al despliegue. Esta imagen muestra la interfaz; no sustituye la comprobación de conexión al servidor por su IP.*

También revisamos el formulario en una pantalla de 390 píxeles de ancho. Los campos quedaron organizados en una sola columna, sin desplazamiento horizontal.

<img src="imagenes/formulario-movil.jpg" alt="Formulario de registro de libros en una pantalla móvil" width="390">

## 6. Usuario del servicio, carpetas y permisos

Creamos una cuenta técnica llamada `biblioteca` para ejecutar la aplicación y separamos el código, los datos y los respaldos:

| Ruta | Contenido |
|---|---|
| `/opt/biblioteca` | Código y entorno virtual de Python. |
| `/var/lib/biblioteca` | Base de datos y datos de la aplicación. |
| `/var/backups/biblioteca` | Copias de seguridad. |
| `/etc/biblioteca.env` | Variables de entorno del servicio. |

Los comandos principales para configurar la cuenta y los directorios fueron:

```bash
sudo useradd --system --home-dir /opt/biblioteca \
  --shell /usr/sbin/nologin biblioteca
sudo mkdir -p /opt/biblioteca /var/lib/biblioteca /var/backups/biblioteca
sudo chown -R biblioteca:biblioteca /var/lib/biblioteca /var/backups/biblioteca
sudo chmod 700 /var/lib/biblioteca /var/backups/biblioteca
```

**¿Por qué utilizamos `nologin`?** Porque esta cuenta se necesita para ejecutar el servicio, no para entrar a una terminal como un usuario normal. De esta forma se limita el uso de la cuenta técnica.

**¿Qué significa `chmod 700`?** El propietario tiene permisos de lectura, escritura y acceso al directorio. El grupo y los demás usuarios no tienen permisos. En nuestro caso, el propietario de la carpeta de datos es `biblioteca`.

La base de datos quedó con permisos `600` y el archivo de variables con `640`, propiedad de `root:biblioteca`.

![Propietarios, permisos de los datos y cuenta biblioteca con nologin](imagenes/03-permisos.png)

## 7. Transferencia del proyecto y entorno virtual

Comprimimos el proyecto y lo transferimos a la VM mediante SSH/SFTP. Descomprimimos los archivos y copiamos el código a `/opt/biblioteca`.

Para repetir la transferencia desde PowerShell se puede usar:

```powershell
scp biblioteca.zip usuario@192.168.20.225:~/
```

Dentro del servidor creamos el entorno virtual e instalamos las dependencias:

```bash
cd /opt/biblioteca
sudo python3 -m venv venv
sudo ./venv/bin/pip install -r requirements.txt
sudo chown -R root:biblioteca /opt/biblioteca
sudo chmod -R u=rwX,g=rX,o= /opt/biblioteca
```

El entorno virtual permite que las librerías del proyecto estén separadas de las librerías generales del sistema. En `requirements.txt` incluimos Flask, Gunicorn, Werkzeug y Click.

## 8. Configuración del servicio con systemd

Creamos `/etc/systemd/system/biblioteca.service`. Estas son las opciones principales del archivo utilizado:

```ini
[Unit]
Description=Entre lineas - Biblioteca de Pedro Pozo
After=network.target

[Service]
User=biblioteca
Group=biblioteca
WorkingDirectory=/opt/biblioteca
EnvironmentFile=/etc/biblioteca.env
Environment=PYTHONDONTWRITEBYTECODE=1
ExecStart=/opt/biblioteca/venv/bin/gunicorn --workers 2 --bind 127.0.0.1:8000 --access-logfile - --error-logfile - app:app
Restart=always
RestartSec=3
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ReadWritePaths=/var/lib/biblioteca

[Install]
WantedBy=multi-user.target
```

`User` y `Group` indican quién ejecuta el proceso. `EnvironmentFile` carga las variables y `ExecStart` inicia Gunicorn. La aplicación escucha en `127.0.0.1:8000`, por lo que las conexiones externas entran a través de nginx.

Luego habilitamos el servicio:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now biblioteca
systemctl status biblioteca --no-pager
curl http://127.0.0.1:8000/api/health
```

La ruta de salud respondió `{"ok":true}` y el servicio quedó en **`active (running)`**.

![Servicio biblioteca activo y respuesta de la ruta de salud](imagenes/01-servicio.png)

### Recuperación del proceso

También probamos terminar el proceso principal de Gunicorn. Su PID cambió de `4708` a `5638` y el servicio volvió a estar activo. Las opciones que explican este comportamiento son `Restart=always` y `RestartSec=3`: systemd inicia un proceso nuevo después de la caída.

El resultado quedó guardado en [reto-reinicio-proceso.txt](registros/reto-reinicio-proceso.txt).

## 9. nginx como proxy inverso

En la VM había un servicio Apache de una práctica anterior que ocupaba el puerto 80. Conservamos sus archivos y desactivamos el servicio para que nginx pudiera utilizar ese puerto:

```bash
sudo systemctl disable --now apache2
```

Creamos el sitio `/etc/nginx/sites-available/biblioteca`. La parte que reenvía las solicitudes a Flask es:

```nginx
location / {
    proxy_pass http://127.0.0.1:8000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

El archivo completo está incluido en `deploy/nginx.conf` dentro del ZIP. También contiene la escucha en el puerto 80 y un límite de solicitudes para la ruta de inicio de sesión.

Activamos el sitio, retiramos el enlace al sitio predeterminado conservando una copia de su configuración y verificamos la sintaxis antes de recargar:

```bash
sudo ln -s /etc/nginx/sites-available/biblioteca /etc/nginx/sites-enabled/biblioteca
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx
```

Así pudimos utilizar la dirección del servidor sin escribir `:8000` en el navegador.

![Página de acceso de la biblioteca en Edge, con la IP inicial de la VM en la barra de direcciones](imagenes/navegador-ip-inicial.png)

*Página que quedó abierta de la prueba inicial en `http://10.10.10.6/login`. Corresponde a la red anterior; la prueba posterior entre computadores se realizó con `192.168.20.225`, como se muestra en la sección 12.*

## 10. Firewall

Permitimos SSH antes de activar el firewall para conservar el acceso remoto. Después permitimos el puerto de la página:

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw enable
sudo ufw status verbose
```

La comprobación mostró UFW activo con entradas permitidas para **22/tcp y 80/tcp**, en IPv4 e IPv6. No abrimos el puerto 8000, porque Gunicorn se comunica con nginx dentro de la misma VM.

![UFW activo con los puertos 22 y 80 permitidos](imagenes/02-firewall.png)

## 11. Copias de seguridad

Creamos el script `/usr/local/bin/biblioteca-backup`. Utiliza la función `.backup` de SQLite y comprueba la integridad de la copia generada:

```bash
#!/bin/bash
set -euo pipefail
umask 077
DB=/var/lib/biblioteca/data.db
DEST=/var/backups/biblioteca
test -f "$DB"
mkdir -p "$DEST"
cd "$DEST"
BACKUP="$DEST/data-$(date +%F_%H%M%S_%N).db"
sqlite3 "$DB" ".backup '$BACKUP'"
test "$(sqlite3 "$BACKUP" 'PRAGMA integrity_check;')" = ok
find "$DEST" -maxdepth 1 -type f -name 'data-*.db' -mtime +7 -delete
printf 'Respaldo verificado: %s\n' "$BACKUP"
```

Durante la primera ejecución encontramos un error de permisos porque el script heredaba un directorio de trabajo al que la cuenta `biblioteca` no podía entrar. Lo corregimos agregando `cd "$DEST"` antes de ejecutar la búsqueda de copias antiguas. Después repetimos el respaldo y se completó correctamente.

Lo ejecutamos manualmente y comprobamos los archivos:

```bash
sudo -u biblioteca /usr/local/bin/biblioteca-backup
sudo ls -lh /var/backups/biblioteca
```

Para automatizarlo, configuramos `/etc/cron.d/biblioteca-backup` con esta línea:

```cron
30 2 * * * biblioteca /usr/local/bin/biblioteca-backup 2>&1 | logger -t biblioteca-backup
```

Esto programa el respaldo cada día a las **02:30**, con la zona horaria del servidor configurada en `America/Guayaquil`. Comprobamos la creación manual de las copias y la configuración de cron; no fue necesario esperar hasta las 02:30 durante la clase.

![Copias de seguridad creadas y programación de cron](imagenes/04-respaldos.png)

## 12. Prueba desde otro computador

Para esta prueba conectamos los dos computadores a la misma red Wi-Fi. Al principio intentamos acceder a `10.10.10.6`, pero esa dirección correspondía a la red anterior. El comando se quedó esperando y terminó con `TcpTestSucceeded: False`.

Renovamos la conexión del adaptador puente de la VM y comprobamos su nueva IP: `192.168.20.225`. Desde el otro equipo ejecutamos:

```powershell
Test-NetConnection 192.168.20.225 -Port 80
```

![Prueba desde el equipo 192.168.20.211 hacia el puerto 80 del servidor, con resultado True](imagenes/conexion-companera.png)

La captura muestra:

| Dato | Resultado |
|---|---|
| IP del cliente | `192.168.20.211` |
| IP del servidor | `192.168.20.225` |
| Puerto de destino | `80` |
| Interfaz | Wi-Fi |
| `TcpTestSucceeded` | **`True`** |

Este resultado confirma la conexión TCP al puerto web desde el otro computador. Para consultar la biblioteca se utiliza `http://192.168.20.225` y para comprobar la ruta de salud, `http://192.168.20.225/api/health`.

También detectamos una ruta de una práctica anterior de VLAN en el computador anfitrión: `192.168.20.0/24` por `192.168.30.1`, a través de Ethernet 2. Esa ruta era más específica que la ruta Wi-Fi `/23` y afectaba las pruebas desde ese computador. No eliminamos la configuración de la otra práctica. Por eso diferenciamos ese problema del resultado correcto obtenido desde el equipo cliente.

## 13. Validación del sistema y registros

Antes de desplegar ejecutamos 12 pruebas automatizadas en Windows. Después repetimos las mismas 12 pruebas en Ubuntu y todas pasaron. Se comprobaron el CRUD, las restricciones para visitantes, las credenciales incorrectas, CSRF, validación de formularios, relación entre tablas, búsquedas y persistencia al crear una nueva instancia de la aplicación.

Los resultados están en:

- [Pruebas en Windows](registros/pruebas-windows.txt).
- [Pruebas en Ubuntu](registros/05-pruebas-linux.txt).

Desde el navegador también creamos el registro **Bitácora de Ubuntu**, con Pedro Pozo como autor, y editamos la cantidad de ejemplares de 2 a 3. La página mostró el mensaje de actualización correcta.

Para revisar el funcionamiento del servicio usamos:

```bash
journalctl -u biblioteca -n 20 --no-pager
sudo tail /var/log/nginx/access.log
```

Los registros de Gunicorn y nginx permiten identificar qué ruta se solicitó y qué código HTTP respondió el servidor.

## 14. Reinicio y persistencia

Antes de reiniciar guardamos una comparación de los registros de `books` y `categories`. Había **7 libros**, incluido **Bitácora de Ubuntu**, con **3 ejemplares**. También anotamos el identificador del arranque de Linux y calculamos una huella SHA-256 de esos registros para comparar el contenido después.

![Siete libros y servicios activos antes del reinicio de Ubuntu](imagenes/antes-reinicio.png)

Iniciamos la prueba con:

```bash
sudo reboot
```

Al repetir la comprobación para las capturas, VirtualBox se quedó detenido durante el arranque, antes de cargar Ubuntu. Retiramos de la unidad virtual la ISO de configuración inicial `seed.iso` y, como el reinicio desde VirtualBox tampoco avanzó, apagamos la VM desde el hipervisor y volvimos a encenderla. Ubuntu arrancó desde el disco existente. No restauramos la instantánea ni reinstalamos el sistema.

Después comprobamos los servicios y la respuesta HTTP:

```bash
systemctl is-active biblioteca nginx
curl http://127.0.0.1/api/health
cat /proc/sys/kernel/random/boot_id
```

![Nuevo arranque de Ubuntu con datos idénticos y los servicios activos](imagenes/despues-reinicio.png)

La comparación mostró estos resultados:

| Comprobación | Resultado |
|---|---|
| Identificador del arranque | Cambió, lo que confirma un nuevo arranque de Linux. |
| Cantidad de libros | **7 antes y 7 después**. |
| Contenido de libros y categorías | **Idéntico**, con la misma huella SHA-256. |
| Libro de prueba | **Bitácora de Ubuntu**, con **3 ejemplares**. |
| Servicio `biblioteca` | **active**, iniciado automáticamente. |
| Servicio `nginx` | **active**, iniciado automáticamente. |
| `/api/health` a través de nginx | **`{"ok":true}`**. |

Con esto comprobamos que los datos permanecen en SQLite y que los servicios se levantan al arrancar Ubuntu. La incidencia de VirtualBox requirió intervenir en el encendido de la VM; la aplicación recuperó su funcionamiento sin volver a instalarla ni cargar los libros de nuevo.

## 15. Retos de «romper y arreglar»

Realizamos los cuatro retos con una instantánea previa y restauramos la configuración después de cada uno.

| Prueba | Qué observamos | Cómo lo resolvimos |
|---|---|---|
| Detener `biblioteca` | nginx respondió **HTTP 502** porque no podía comunicarse con la aplicación. | Revisamos `systemctl status biblioteca`, iniciamos el servicio y volvimos a consultar `/api/health`. |
| Quitar permisos a los datos | Con modo `000`, la ruta de salud respondió **HTTP 500**. `journalctl` mostró `sqlite3.OperationalError: unable to open database file`. | Restauramos `chmod 700 /var/lib/biblioteca` y comprobamos la recuperación. |
| Escribir una directiva incorrecta en nginx | `nginx -t` mostró `unknown directive` y señaló la línea del archivo. | Restauramos la configuración y repetimos `nginx -t`. No recargamos la configuración incorrecta. |
| Retirar la regla de UFW para el puerto 80 | Una nueva conexión HTTP desde Windows quedó bloqueada, mientras SSH seguía disponible. | Volvimos a permitir `80/tcp` y comprobamos la respuesta de la ruta de salud. |

Guardamos las salidas originales para respaldar estas observaciones: [servicio detenido](registros/reto-servicio-detenido.txt), [permisos](registros/reto-permisos.txt), [nginx](registros/reto-nginx.txt), [bloqueo externo](registros/reto-firewall-externo.txt) y [regla restaurada](registros/reto-firewall-restaurar.txt).

## 16. Conclusiones

Con esta práctica aprendimos que publicar un sistema requiere más que ejecutar un archivo de Python. Fue necesario preparar los permisos, separar el código de los datos, configurar el servicio y controlar qué puertos podían recibir conexiones.

La prueba entre computadores nos ayudó a entender que debemos comprobar la IP actual del servidor cuando cambiamos de red. También vimos que una ruta configurada para otra práctica puede afectar la conexión, aunque la aplicación siga funcionando dentro de Ubuntu.

Las copias de seguridad y los registros resultaron útiles para verificar el estado del sistema y encontrar errores. Cuando algo falló, revisar el mensaje concreto nos permitió corregirlo sin reinstalar toda la máquina virtual.

## 17. Archivos de la entrega

- [Código completo del proyecto](biblioteca.zip), con instrucciones y archivos de despliegue.
- Carpeta [imagenes](imagenes), con las capturas utilizadas en este informe.
- Carpeta [registros](registros), con las salidas de instalación, pruebas y diagnóstico.

Las imágenes usan rutas relativas para que se vean al abrir este archivo en el repositorio. Los archivos de acceso privado y la base de datos del servidor no forman parte del ZIP.
