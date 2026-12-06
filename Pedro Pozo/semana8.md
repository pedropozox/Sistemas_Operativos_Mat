# Grupo 4 · Servidor DHCP · Servidor proxy (Squid)

**Integrantes:** Pedro Pozo  
**Materia:** Sistemas Operativos · Semana 8  
**Fecha:** 5 de diciembre de 2026  
**Tema:** Asignación automática de direcciones IP y control del acceso web.

## 1. Introducción

Al conectar una computadora a una red, normalmente esperamos que tenga conexión sin hacer muchos ajustes. Sin embargo, el equipo necesita una dirección IP, una máscara, una puerta de enlace y servidores DNS. Configurar esos datos en una sola computadora puede ser sencillo, pero hacerlo en todos los equipos de una oficina toma tiempo y es fácil equivocarse.

Para eso sirve DHCP: entrega la configuración de red de forma automática. Squid cumple otra función, ya que recibe las solicitudes web y decide cuáles permite según las reglas configuradas. También registra los accesos y puede guardar algunas respuestas en caché para usarlas después. Los dos servicios pueden trabajar en la misma red, pero hay que configurarlos por separado: recibir una IP mediante DHCP no activa el proxy ni garantiza tener Internet. [1](#ref-1), [10](#ref-10)

En este informe explicamos ambos servicios con un ejemplo de oficina y revisamos las capturas de un laboratorio de apoyo. En DHCP se comprobó la sintaxis del archivo de configuración; en Squid se hicieron solicitudes HTTP para observar un acceso permitido, una respuesta desde caché y un bloqueo. También incluimos una guía para Ubuntu, dejando claro que esos comandos de instalación no son las pruebas que aparecen en las capturas. Mi aporte personal se concentra en el análisis de los resultados de Squid.

## 2. Objetivos

- Entender cómo DHCPv4 entrega la configuración de red y qué ocurre en los cuatro pasos de DORA.
- Distinguir el rango de direcciones, el tiempo de concesión y las reservas por MAC.
- Conocer ISC DHCP, Kea y sus principales archivos de configuración.
- Explicar los tipos de proxy y cómo trabaja Squid.
- Relacionar las ACL y la caché con las respuestas y los registros de pruebas reales.
- Identificar problemas habituales y formas de proteger estos servicios.

## 3. ¿Qué es y cómo funciona?

### 3.1. DHCP y la configuración automática

DHCP significa *Dynamic Host Configuration Protocol*, o protocolo de configuración dinámica de hosts. Cuando un equipo tiene activada la configuración automática, puede pedirle al servidor los datos que necesita para conectarse. El administrador los define una vez en el servidor, en lugar de escribirlos en cada computadora. Esto facilita añadir equipos o cambiarlos de lugar, aunque un error en la configuración del servidor también puede afectar a los clientes. [1](#ref-1)

Aquí se explica **DHCPv4**, que utiliza UDP: el servidor trabaja con el puerto **67** y el cliente con el **68**. DHCPv6 tiene sus propios mensajes y no sigue el mismo esquema DORA. [2](#ref-2)

### 3.2. Proceso DORA

DORA es una forma de recordar los cuatro mensajes que se intercambian al obtener una configuración por primera vez:

| Paso | Mensaje | Qué sucede |
|---|---|---|
| 1 | **Discover** | El cliente busca un servidor por difusión, pues aún no tiene una configuración válida. |
| 2 | **Offer** | El servidor ofrece una IP y los demás datos. Puede llegar más de una oferta. |
| 3 | **Request** | El cliente indica la oferta que acepta y el servidor que eligió. |
| 4 | **Acknowledge** | El servidor confirma la concesión con DHCPACK y el cliente puede usar los datos recibidos. |

```mermaid
sequenceDiagram
    participant C as Cliente sin configuración
    participant S as Servidor DHCP
    C->>S: 1. Discover: buscar servidor
    S-->>C: 2. Offer: ofrecer dirección IP
    C->>S: 3. Request: solicitar la oferta elegida
    S-->>C: 4. ACK: confirmar IP y concesión
```

*Figura 1. Los cuatro pasos de DORA, según RFC 2131. Es un esquema explicativo, no una captura de tráfico.*

Offer y ACK pueden enviarse por difusión o unicast. Para renovar, normalmente bastan Request y ACK. Si la concesión caduca sin renovarse, el cliente debe dejar de usar la IP. [2](#ref-2)

### 3.3. Datos que recibe el cliente

| Dato | Ejemplo propuesto | Para qué sirve |
|---|---|---|
| Dirección IP | `192.168.50.100` | Identifica a la computadora dentro de la subred. |
| Máscara | `255.255.255.0` o `/24` | Permite reconocer qué direcciones están en la misma red. |
| Puerta de enlace | `192.168.50.1` | Señala el router al que se envía el tráfico hacia otras redes. |
| DNS | `1.1.1.1` y `8.8.8.8` | Ayuda a traducir los nombres de dominio a direcciones. |

La IP va en un campo del mensaje, mientras que la máscara, la puerta de enlace y los DNS se envían como opciones DHCP. Aquí hay una diferencia que conviene tener clara: DHCP informa al cliente qué gateway o DNS debe usar, pero no se convierte en esos servicios por incluir sus direcciones. Esas direcciones tienen que corresponder a servicios que funcionen y sean accesibles. [3](#ref-3)

### 3.4. Rango, concesión y reserva

El **rango o pool** reúne las IP que el servidor puede repartir. En el ejemplo va de `192.168.50.100` a `192.168.50.150`: son **51 direcciones**, contando la primera y la última. Las direcciones de los equipos de infraestructura quedan fuera de ese rango para evitar que se asignen a otros clientes.

El **lease o concesión** es el tiempo durante el cual el cliente puede usar una IP. Para la propuesta se eligieron 3.600 segundos como tiempo predeterminado y 7.200 como máximo. Antes de que se venza la concesión, el cliente intenta renovarla. Esto no significa que tenga que recibir otra dirección; puede conservar la que ya estaba usando. [4](#ref-4)

Una **reserva por MAC** permite que un dispositivo reciba una IP concreta aunque use DHCP. Por ejemplo, la impresora con MAC `02:00:00:00:00:10` recibiría `192.168.50.10`. En esta configuración de ISC DHCP, la reserva queda fuera del pool para no repartirla como dirección dinámica. La MAC indicada es de ejemplo y debe cambiarse por la del dispositivo. [5](#ref-5)

### 3.5. ¿Qué es un proxy?

Un proxy es un intermediario entre el cliente y el servidor al que quiere acceder. El cliente le envía la solicitud y el proxy la gestiona. **Squid** permite aplicar reglas de navegación, registrar los accesos y guardar ciertas respuestas en caché. Esto puede evitar que se descargue varias veces el mismo recurso, aunque no todas las páginas permiten guardar o reutilizar su contenido. [10](#ref-10)

| Tipo | Funcionamiento | Ejemplo de uso |
|---|---|---|
| **Directo** | Recibe las solicitudes de los clientes y las realiza en su nombre. Se puede indicar manualmente en el navegador. | Computadoras de una oficina que salen a la web mediante Squid. |
| **Inverso** | Recibe las visitas a un sitio y las envía a los servidores que alojan su contenido. | Una aplicación web publicada detrás de un servidor intermediario. |
| **Transparente o de interceptación** | La red dirige el tráfico al proxy sin introducir su dirección en cada cliente. | Tráfico HTTP desviado mediante reglas de red. |

Para un proxy transparente hacen falta ajustes en la red; instalar Squid no basta. En nuestro ejemplo se utiliza un **proxy directo explícito**, de modo que se pueda comprobar qué cliente lo está usando. [23](#ref-23), [24](#ref-24)

### 3.6. ACL y decisión de acceso

Las **ACL** describen condiciones que Squid puede reconocer, por ejemplo, la IP del cliente, el dominio solicitado o el puerto de destino. Una línea `acl` no permite ni bloquea nada por sí sola; esa decisión se indica con `http_access allow` o `http_access deny`. El orden importa porque Squid aplica la primera regla que coincide. Si se permite el acceso de forma general antes de bloquear un sitio, la solicitud puede quedar autorizada antes de llegar al bloqueo. [12](#ref-12)

```mermaid
flowchart TD
    A[Solicitud del cliente] --> B{"¿Cumple controles básicos?"}
    B -->|No| X[Denegar solicitud]
    B -->|Sí| C{"¿Destino bloqueado?"}
    C -->|Sí| X
    C -->|No| D{"¿Cliente autorizado?"}
    D -->|No| X
    D -->|Sí| E{"¿Respuesta reutilizable en caché?"}
    E -->|Sí| F[Entregar copia válida]
    E -->|No| G[Consultar servidor de origen]
    G --> H[Entregar respuesta y evaluar almacenamiento]
```

*Figura 2. Recorrido básico de una solicitud según la política del ejemplo. El dibujo resume las decisiones de acceso y caché, sin detallar todos los procesos internos de Squid.*

### 3.7. Caché, registros y HTTPS

La idea de la caché es aprovechar una respuesta que ya se obtuvo. Si Squid conserva una copia válida, puede entregarla sin pedir otra vez el recurso al servidor de origen. Para hacerlo revisa las cabeceras HTTP, la vigencia de la respuesta y su propia configuración. En el laboratorio, el recurso tenía `Cache-Control: public, max-age=600`, que permite guardarlo en una caché compartida y considerarlo fresco durante 600 segundos, siempre que se cumplan las demás condiciones. [16](#ref-16)

Para saber qué hizo Squid, no basta con mirar si una página abrió. En `access.log` quedan las transacciones, mientras que `cache.log` ayuda a revisar problemas del servicio. En los accesos podemos encontrar `TCP_MISS`, si no se utilizó una copia de caché; `TCP_MEM_HIT`, si la respuesta salió de la memoria; o `TCP_DENIED`, si se rechazó la solicitud. Junto a ese resultado aparece el código HTTP, como `200` o `403`. [14](#ref-14)

Con HTTPS la situación cambia. Un proxy explícito normalmente abre un túnel **CONNECT**: puede controlar el destino solicitado, pero el contenido que pasa por el túnel sigue cifrado. No ve las rutas, las contraseñas ni el contenido de las páginas, y tampoco lo guarda como si fuera HTTP visible. La inspección de TLS requiere otros ajustes y una arquitectura diferente; eso no se hizo en esta práctica. [15](#ref-15)

## 4. Paquetes, comandos y configuración

### 4.1. Comandos y archivos solicitados

Los siguientes comandos sirven como guía para Ubuntu con `systemd`. Explican cómo instalar y administrar los servicios, pero **no son las salidas de las capturas** del laboratorio.

| Elemento | Qué hace |
|---|---|
| `sudo apt install isc-dhcp-server` | Instala ISC DHCP y sus dependencias cuando el paquete está disponible. `sudo` permite ejecutarlo con privilegios administrativos. |
| `/etc/dhcp/dhcpd.conf` | Es el archivo donde se indican las subredes, los rangos, las concesiones y los datos que entregará DHCP. |
| `systemctl status isc-dhcp-server` | Permite ver si el servicio está activo y consultar mensajes recientes. Después hay que comprobar que los clientes reciben IP. |
| `sudo apt install squid` | Instala Squid junto con los componentes que necesita. |
| `/etc/squid/squid.conf` | Reúne los ajustes de Squid: puertos, reglas de acceso, caché y registros. |
| `/var/log/squid/access.log` | Es el archivo habitual de accesos de Squid en esta instalación; se abre para consultar sus registros. |
| `sudo systemctl restart squid` | Reinicia Squid para aplicar los cambios. Durante el reinicio pueden cortarse conexiones en curso. |

Estas rutas y paquetes se describen en las guías de Ubuntu. [6](#ref-6), [17](#ref-17)

### 4.2. Configuración de ISC DHCP

Antes de configurar DHCP hay que preparar una red aislada, identificar la interfaz que se va a usar y asignar una IP fija al servidor. Si ya existe un servidor DHCP en la red, primero se debe coordinar el cambio para no poner otro a repartir direcciones sin control.

```bash
sudo apt update
sudo apt install isc-dhcp-server
ip -br address
```

`apt update` actualiza la lista de paquetes disponibles. Con `ip -br address` se ven las interfaces y sus direcciones de forma resumida. En la propuesta, el servidor usa `192.168.50.2/24` en su interfaz de LAN.

El archivo `/etc/dhcp/dhcpd.conf` quedaría así:

```conf
default-lease-time 3600;
max-lease-time 7200;
authoritative;

subnet 192.168.50.0 netmask 255.255.255.0 {
    range 192.168.50.100 192.168.50.150;
    option subnet-mask 255.255.255.0;
    option routers 192.168.50.1;
    option domain-name-servers 1.1.1.1, 8.8.8.8;
}

host impresora {
    hardware ethernet 02:00:00:00:00:10;
    fixed-address 192.168.50.10;
}
```

En este archivo, `subnet` señala la red, `range` marca las IP disponibles y `option` indica los datos que recibirá el cliente. La reserva se forma con `host`, `hardware ethernet` y `fixed-address`. La línea `authoritative` declara que el servidor administra esa red; solo corresponde usarla cuando realmente tiene esa función. [5](#ref-5)

También hay que indicar la interfaz en `/etc/default/isc-dhcp-server`:

```conf
INTERFACESv4="enp0s8"
```

El nombre `enp0s8` es ilustrativo y debe reemplazarse por el que tenga el equipo. Luego se revisa la configuración y, si no hay errores, se reinicia:

```bash
sudo dhcpd -t -cf /etc/dhcp/dhcpd.conf
sudo systemctl restart isc-dhcp-server
systemctl status isc-dhcp-server
```

La opción `-t` revisa la sintaxis sin iniciar operaciones de red, mientras que `-cf` indica el archivo que se va a leer. El reinicio aplica los cambios y la consulta de estado permite revisar si el servicio arrancó. [4](#ref-4), [6](#ref-6)

### 4.3. ISC DHCP y Kea

**ISC dejó de mantener ISC DHCP en 2022.** Además, Ubuntu lo considera obsoleto y sin soporte desde Ubuntu 24.04 LTS. Se incluye porque forma parte de la actividad, pero para una instalación nueva conviene evaluar **Kea**. Que un paquete siga apareciendo en un repositorio no significa que su desarrollador continúe manteniéndolo. [7](#ref-7), [6](#ref-6)

| Elemento | ISC DHCP | Kea, empaquetado de Ubuntu |
|---|---|---|
| Paquete para IPv4 | `isc-dhcp-server` | `kea-dhcp4-server` |
| Archivo de configuración | `/etc/dhcp/dhcpd.conf` | `/etc/kea/kea-dhcp4.conf` |
| Forma de escribir los ajustes | Declaraciones propias de ISC DHCP | Estructura JSON |
| Nombre del servicio | `isc-dhcp-server` | `kea-dhcp4-server` |
| Comando para revisar el estado | `systemctl status isc-dhcp-server` | `systemctl status kea-dhcp4-server` |

Ubuntu también documenta `sudo apt install kea`, que instala varios componentes. Cambiar de ISC DHCP a Kea requiere adaptar la configuración: no basta con copiar el archivo anterior, pues deben revisarse las interfaces, las opciones y sus equivalencias. [8](#ref-8)

### 4.4. Configuración de Squid

```bash
sudo apt update
sudo apt install squid
sudo cp /etc/squid/squid.conf /etc/squid/squid.conf.bak
```

La última instrucción guarda una copia del archivo antes de editarlo. Squid suele trabajar en **TCP 3128**. En el siguiente ejemplo se hace que escuche únicamente en la IP interna del servidor. [11](#ref-11)

Estas reglas están planteadas para **Squid 6/7**:

```conf
http_port 192.168.50.2:3128

acl localnet src 192.168.50.0/24
acl Safe_ports port 80 443
acl SSL_ports port 443
acl sitios_bloqueados dstdomain .bloquear.example.org

http_access deny !Safe_ports
http_access deny CONNECT !SSL_ports
http_access deny manager
http_access deny to_localhost
http_access deny to_linklocal
http_access deny sitios_bloqueados
http_access allow localnet
http_access deny all
```

Antes de añadir este bloque, hay que leer las reglas que ya tiene el archivo y revisar los archivos incluidos. Pegarlo al final no garantiza que se aplique: una regla anterior puede haber permitido o rechazado la solicitud. También hay que cuidar los nombres, porque repetir una ACL puede añadir valores a la definición existente. [12](#ref-12)

`src` identifica la red del cliente y `dstdomain` compara el dominio solicitado. El punto que aparece al inicio incluye ese dominio y sus subdominios. Las ACL `all`, `CONNECT`, `manager`, `to_localhost` y `to_linklocal` ya están definidas en las versiones señaladas. [13](#ref-13)

Primero se rechazan los puertos y destinos no permitidos, incluidos los accesos de administración y los destinos locales protegidos. Después se autoriza a la LAN. La última regla, `deny all`, cierra el acceso a lo que no se haya permitido antes. El dominio utilizado es ficticio y se debe cambiar según la política de la organización. [18](#ref-18)

```bash
sudo squid -k parse
sudo systemctl restart squid
systemctl status squid
sudo tail -n 20 /var/log/squid/access.log
```

El comando con `-k parse` permite revisar la configuración antes de reiniciar Squid. Si muestra un error, hay que corregirlo primero. Aunque la configuración pase esa revisión, todavía falta probar una solicitud y comprobar el resultado. Para revisar los accesos recientes, `tail -n 20` muestra las últimas veinte líneas del registro. [17](#ref-17), [19](#ref-19)

## 5. Ejemplo de uso

### 5.1. Propuesta para una oficina

Para relacionar los dos servicios, podemos pensar en una oficina donde se conectan nuevas computadoras y se necesita controlar el acceso a ciertos sitios. DHCP se encargaría de entregar los datos de red y Squid aplicaría las reglas a las solicitudes que pasen por él. Esta sería la distribución propuesta:

| Recurso | Dirección o rango propuesto |
|---|---|
| Red | `192.168.50.0/24` |
| Router para comunicarse con otras redes | `192.168.50.1` |
| Servidor de DHCP y proxy | `192.168.50.2` |
| Rango para los clientes | `192.168.50.100–192.168.50.150` |
| IP reservada para la impresora | `192.168.50.10` |
| Dirección del proxy explícito | `192.168.50.2:3128` |

1. **Revisar la red.** Comprobar que el router funciona, que el servidor mantiene su IP fija y que no hay otro DHCP sin coordinar.
2. **Preparar DHCP.** Validar la configuración, activar el servicio y dejar los clientes con obtención automática de IP y DNS.
3. **Comprobar los datos recibidos.** En Windows, `ipconfig /all` permite revisar IP, máscara, gateway, DNS y datos DHCP para compararlos con el diseño.
4. **Preparar Squid.** Revisar las ACL, comprobar la sintaxis y corregir cualquier error antes del reinicio.
5. **Ajustar el navegador.** En la configuración manual del proxy se coloca `192.168.50.2` y el puerto `3128`. Si aparece la opción, se utiliza el mismo proxy HTTP para HTTPS. La ubicación del menú cambia según el navegador. [20](#ref-20)
6. **Probar la navegación.** Solicitar un recurso permitido, otro bloqueado y uno HTTP que pueda almacenarse. Después, comparar las respuestas con `access.log`.

Desde la terminal del cliente se puede hacer esta comprobación:

```bash
curl --noproxy '' -x http://192.168.50.2:3128 -I http://example.org/
```

`-x` indica el proxy y `--noproxy ''` evita que una excepción haga que la petición lo omita. La opción `-I` utiliza HEAD para pedir solo las cabeceras. Para comprobar la caché conviene repetir un **GET** sobre un recurso que permita almacenarse, como en las pruebas siguientes. [21](#ref-21)

### 5.2. Alcance de las capturas reales

Las capturas que analizamos vienen de un **laboratorio de apoyo preparado para este informe**, con Debian 13. Son salidas de comandos ejecutados en una terminal real; no se tomaron en mi computadora. En las cabeceras aparece la hora GMT, por eso las 02:50 del 6 de diciembre corresponden a las 21:50 del 5 de diciembre en Ecuador continental.

| Aspecto | Qué se comprobó |
|---|---|
| DHCP | ISC DHCP `4.4.3-P1` aceptó la sintaxis del archivo y devolvió el código `0`. No se asignaron direcciones a clientes ni se capturó DORA. |
| Squid | Squid `6.13` atendió solicitudes reales: permitió un recurso, reutilizó su copia y bloqueó otro destino. |
| Red utilizada | Proxy `127.0.0.1:3128`, origen HTTP `127.0.0.2:18080` y cliente `127.0.0.3`, todos en el mismo equipo mediante loopback. |
| Forma de ejecución | Se utilizaron procesos y rutas locales del laboratorio. No se incluye un estado de `systemd` como prueba. |

La red `192.168.50.0/24` es la propuesta para la oficina; el laboratorio usó loopback para mantener el tráfico dentro del equipo. El archivo [hosts del laboratorio](evidencias/hosts) asocia `portal.test` y `bloqueado.test` con `127.0.0.2`, y Squid lo lee mediante `hosts_file`. Sus permisos se limitan al origen y al puerto de prueba, por lo que **esa configuración no debe reemplazar la de una red de producción**.

#### Captura 1. Configuración DHCP examinada

![Configuración DHCP real con pool, opciones y reserva](capturas/01_dhcp_configuracion.png)

*En esta captura se puede revisar el rango que DHCP repartiría y la reserva de la impresora, que queda fuera del pool. El archivo completo está en [dhcpd.conf](evidencias/dhcpd.conf).*

#### Captura 2. Validación real de DHCP

![Validación de sintaxis mediante el ejecutable ISC DHCP](capturas/02_dhcp_validacion.png)

*El comando `dhcpd -t -cf` terminó con código `0`, así que aceptó la sintaxis del archivo. Esto permite decir que la configuración pasó esa revisión, pero no que un cliente haya recibido una IP. La [salida completa](evidencias/validacion_dhcp.txt) muestra el resultado.*

#### Captura 3. Configuración real de Squid del laboratorio

![Configuración de Squid utilizada en las pruebas locales](capturas/03_squid_configuracion.png)

*Aquí aparecen las primeras 22 líneas de la configuración de Squid. Se ven las ACL del cliente local, del servidor de origen y del dominio bloqueado. El resto del archivo está en la [configuración del laboratorio](evidencias/squid-laboratorio.conf).*

#### Captura 4. Acceso permitido

![Respuesta HTTP 200 al recurso permitido mediante Squid](capturas/04_squid_permitido.png)

*La primera solicitud GET a `portal.test` recibió un código `200`. Eso muestra que el acceso funcionó. Al mirar el registro aparece `TCP_MISS`, que en esta prueba indica que Squid tuvo que buscar el recurso en el servidor de origen.*

#### Captura 5. Respuesta desde caché

![Segunda solicitud atendida por la memoria caché de Squid](capturas/05_squid_cache.png)

*En la segunda solicitud se pidió el mismo recurso y volvió a llegar un `200`. La diferencia está en `TCP_MEM_HIT`: esta vez Squid respondió desde la memoria caché. El recurso permitía guardarse mediante `Cache-Control: public, max-age=600`. Además, en el registro del origen solo aparece un GET durante la secuencia, lo que respalda que no fue necesario descargarlo otra vez.*

#### Captura 6. Acceso bloqueado

![Respuesta HTTP 403 para el dominio bloqueado](capturas/06_squid_bloqueado.png)

*Al pedir el recurso de `bloqueado.test`, la respuesta cambió a `403`. La entrada `TCP_DENIED` confirma que Squid rechazó la solicitud por la regla de acceso configurada. Por eso, en este caso el bloqueo es el resultado esperado de la prueba.*

#### Captura 7. Comparación de registros

![Registros reales de Squid y del servidor de origen](capturas/07_squid_registros.png)

*Los registros permiten comparar las tres solicitudes en el mismo lugar: la primera llegó al origen, la segunda se atendió desde caché y la tercera fue rechazada. Para revisar el detalle están [access.log](evidencias/access.log), el [registro del origen](evidencias/origen.log) y las [salidas de las pruebas](evidencias/pruebas_squid.txt).*

| Prueba | Resultado observado | Qué significa |
|---|---|---|
| Primer GET permitido | `TCP_MISS/200` | Squid obtuvo el recurso del servidor de origen. |
| Segundo GET al mismo recurso | `TCP_MEM_HIT/200` | La respuesta se entregó desde la memoria caché. |
| GET al dominio bloqueado | `TCP_DENIED/403` | La regla de acceso rechazó la petición. |

En el archivo completo aparecen también dos entradas `NONE_NONE/000`. Son conexiones TCP que se abrieron para comprobar si el puerto estaba disponible y se cerraron sin enviar una solicitud HTTP. Hay que distinguirlas de los tres GET que se analizaron.

Estos resultados corresponden al laboratorio descrito. No se hicieron pruebas de rendimiento con muchos clientes, inspección de HTTPS ni comunicación entre computadoras distintas, por lo que las capturas no permiten sacar conclusiones sobre esos casos.

## 6. Seguridad y buenas prácticas

### DHCP

Un DHCP falso puede entregar datos que lleven a los clientes a un gateway o DNS incorrecto, incluso controlado por otra persona. Esto puede alterar su conexión. En switches compatibles, **DHCP snooping** ayuda a impedirlo: permite las respuestas del servidor por los puertos autorizados y bloquea las que llegan desde puertos no confiables. Su configuración debe ajustarse a la red real. [9](#ref-9)

Para el diseño propuesto es necesario coordinar el servicio DHCP de cada segmento, llevar un registro de las reservas y mantener las IP fijas fuera del pool. Una reserva MAC organiza la asignación, pero no autentica a la persona que usa el equipo. Antes de una práctica también se deben revisar el aislamiento y la interfaz donde escuchará el servidor.

### Squid

Squid debe aceptar solo a los clientes previstos y limitar los puertos de destino. También conviene conservar las protecciones de administración, localhost y direcciones link-local, junto con la denegación final. Si el proxy queda abierto, otras personas podrían utilizarlo. [18](#ref-18)

Es recomendable guardar una copia antes de cambiar la configuración, actualizar el software y restringir la lectura de los logs, que pueden mostrar direcciones y destinos visitados. Además, ajustar el navegador no obliga a todas las aplicaciones a pasar por Squid. Si la organización necesita que la política sea obligatoria, tendrá que apoyarla con controles de red y de los equipos.

## 7. Problemas comunes y soluciones

Si el servicio no funciona como se esperaba, lo primero es identificar qué está fallando. No es lo mismo que DHCP no arranque a que un cliente tenga IP pero no pueda navegar. Estos son algunos problemas que se pueden revisar:

| Problema | Qué revisar |
|---|---|
| DHCP no inicia | Ejecutar `dhcpd -t` y comprobar puntos y coma, interfaz y subred del servidor. |
| El cliente no recibe IP | Revisar la conexión, la VLAN, las IP libres del pool, el servicio y el paso del tráfico DHCP. |
| Tiene IP, pero no navega | Comprobar gateway, DNS y conexión del router. La concesión no asegura acceso a Internet. |
| Aparece una IP inesperada | Averiguar qué servidor respondió y revisar si hay otro DHCP o una concesión anterior. |
| La reserva no funciona | Confirmar la MAC que usa el equipo, posibles direcciones aleatorias y la subred. |
| Squid rechaza todas las solicitudes | Comprobar la IP del cliente y buscar una regla de denegación que se aplique antes de lo previsto. |
| Se puede abrir un sitio bloqueado | Verificar que la petición pasa por el proxy y que una autorización anterior no anula el bloqueo. |
| Squid no arranca | Usar `squid -k parse`, leer los registros y comprobar si otro proceso ocupa el puerto. |
| Se repite la petición y sigue siendo MISS | Revisar las cabeceras y si el recurso admite caché. Repetirlo no asegura un HIT. |
| Una regla no reconoce rutas HTTPS | Tener presente que el túnel CONNECT del ejemplo mantiene esas rutas cifradas. |

En un equipo con `systemd`, estos comandos ayudan a consultar los mensajes recientes:

```bash
sudo journalctl -u isc-dhcp-server --no-pager -n 30
sudo journalctl -u squid --no-pager -n 30
```

`journalctl` lee el diario del sistema. La opción `-u` elige el servicio, `-n 30` muestra treinta entradas y `--no-pager` las presenta directamente, sin abrir el visor interactivo. [22](#ref-22)

## 8. Mi aporte personal

Mi aporte fue **analizar las pruebas de Squid** a partir de las capturas y los registros del laboratorio. Me concentré en las tres solicitudes: la permitida, la que se respondió desde caché y la bloqueada. Para entenderlas, comparé lo que recibió el cliente con lo que aparecía en `access.log`.

Lo que más me ayudó fue comparar las dos solicitudes al sitio permitido. Las dos devolvieron `200`, así que, mirando solo ese código, parecían iguales. Sin embargo, la primera quedó como `TCP_MISS/200` y la segunda como `TCP_MEM_HIT/200`. Ahí se ve la diferencia: en la primera Squid obtuvo el recurso del origen y en la segunda usó la copia que tenía en memoria. El único GET que aparece en el registro del origen también respalda esa explicación.

En la prueba del sitio bloqueado, revisé el `TCP_DENIED/403` junto con la regla de acceso. En este caso, recibir un error era justamente lo que se esperaba, porque el objetivo era impedir esa solicitud. Comparar la configuración con la respuesta y el registro me permitió entender mejor cómo se comprueba una ACL.

De este análisis me queda que ver una página abierta no es suficiente para explicar cómo trabajó el proxy. Hay que revisar **qué se configuró, qué recibió el cliente y qué quedó registrado**. También es necesario decir hasta dónde llegan las pruebas: yo analicé resultados de HTTP en un laboratorio local, no una red de varias computadoras ni tráfico HTTPS inspeccionado.

## 9. Conclusiones

DHCP facilita la conexión de los equipos porque evita escribir los datos de red en cada computadora. Aun así, el servidor necesita una configuración bien pensada: un rango disponible, tiempos de concesión adecuados y reservas que no se mezclen con las direcciones dinámicas del ejemplo. El proceso DORA permite entender cómo un cliente solicita y recibe esa configuración.

En Squid, las pruebas muestran por qué es útil revisar las respuestas junto con los registros. Un `200` puede venir del servidor de origen o de una copia en caché, y un `403` puede indicar que la regla de bloqueo está funcionando como se esperaba. También hay que cuidar el orden de las reglas: una autorización general puede impedir que se llegue a evaluar un bloqueo escrito después. La caché, por su parte, depende de que la respuesta permita guardarse y reutilizarse.

Para cerrar, hay que separar lo que se explicó de lo que se comprobó. En DHCP se validó la sintaxis de una configuración; no se demostró la entrega de IP a un cliente. En Squid sí se observaron solicitudes HTTP reales, pero dentro de un laboratorio local. Con ese alcance, las evidencias permiten explicar el acceso permitido, el uso de caché y el bloqueo, sin afirmar que se probó una red completa.

## 10. Referencias

Fuentes oficiales consultadas el **5 de diciembre de 2026**. Las configuraciones y diagramas del informe son ejemplos didácticos; las capturas y registros corresponden al laboratorio de apoyo identificado en la sección 5.

1. <a id="ref-1"></a>Canonical. [About DHCP — Ubuntu Server documentation](https://ubuntu.com/server/docs/explanation/networking/about-dhcp/).
2. <a id="ref-2"></a>Droms, R. [RFC 2131: Dynamic Host Configuration Protocol](https://www.rfc-editor.org/rfc/rfc2131). IETF / RFC Editor.
3. <a id="ref-3"></a>Alexander, S., y Droms, R. [RFC 2132: DHCP Options and BOOTP Vendor Extensions](https://www.rfc-editor.org/rfc/rfc2132). IETF / RFC Editor.
4. <a id="ref-4"></a>Internet Systems Consortium. [ISC DHCP 4.4 Manual Pages: dhcpd](https://kb.isc.org/docs/isc-dhcp-44-manual-pages-dhcpd).
5. <a id="ref-5"></a>Internet Systems Consortium. [ISC DHCP 4.4 Manual Pages: dhcpd.conf](https://kb.isc.org/docs/isc-dhcp-44-manual-pages-dhcpdconf).
6. <a id="ref-6"></a>Canonical. [How to install and configure isc-dhcp-server](https://ubuntu.com/server/docs/how-to/networking/install-isc-dhcp-server/).
7. <a id="ref-7"></a>Internet Systems Consortium. [ISC DHCP End of Life Dates](https://kb.isc.org/docs/isc-dhcp-eol-dates).
8. <a id="ref-8"></a>Canonical. [How to install and configure isc-kea](https://ubuntu.com/server/docs/how-to/networking/install-isc-kea/).
9. <a id="ref-9"></a>Cisco. [Operate and Troubleshoot DHCP Snooping on Catalyst 9000 Switches](https://www.cisco.com/c/en/us/support/docs/ip/dynamic-host-configuration-protocol-dhcp-dhcpv6/217055-operate-and-troubleshoot-dhcp-snooping.html).
10. <a id="ref-10"></a>Canonical. [About Squid proxy servers](https://ubuntu.com/server/docs/explanation/web-services/about-squid-proxy-servers/).
11. <a id="ref-11"></a>Squid Project. [Configuration directive: http_port](https://www.squid-cache.org/Doc/config/http_port/).
12. <a id="ref-12"></a>Squid Project. [Access Controls in Squid](https://wiki.squid-cache.org/SquidFaq/SquidAcl).
13. <a id="ref-13"></a>Squid Project. [Configuration directive: acl](https://www.squid-cache.org/Doc/config/acl/).
14. <a id="ref-14"></a>Squid Project. [Squid Log Files](https://wiki.squid-cache.org/SquidFaq/SquidLogs).
15. <a id="ref-15"></a>Squid Project. [Feature: HTTPS](https://wiki.squid-cache.org/Features/HTTPS).
16. <a id="ref-16"></a>Fielding, R., Nottingham, M., y Reschke, J. [RFC 9111: HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111.html). IETF / RFC Editor.
17. <a id="ref-17"></a>Canonical. [Install a Squid server](https://ubuntu.com/server/docs/how-to/web-services/install-a-squid-server/).
18. <a id="ref-18"></a>Squid Project. [Configuration directive: http_access](https://www.squid-cache.org/Doc/config/http_access/).
19. <a id="ref-19"></a>Squid Project / Debian. [squid(8): opciones de ejecución](https://manpages.debian.org/trixie/squid/squid.8.en.html).
20. <a id="ref-20"></a>Mozilla. [Connection settings in Firefox](https://support.mozilla.org/en-US/kb/connection-settings-firefox).
21. <a id="ref-21"></a>curl Project. [curl command-line manual](https://curl.se/docs/manpage.html).
22. <a id="ref-22"></a>systemd Project. [journalctl manual](https://www.freedesktop.org/software/systemd/man/latest/journalctl.html).
23. <a id="ref-23"></a>Squid Project. [Configuring a Basic Reverse Proxy](https://wiki.squid-cache.org/ConfigExamples/Reverse/BasicAccelerator).
24. <a id="ref-24"></a>Squid Project. [Interception Caching](https://wiki.squid-cache.org/SquidFaq/InterceptionProxy).
