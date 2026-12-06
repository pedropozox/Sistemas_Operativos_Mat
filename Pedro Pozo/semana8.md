# Grupo 4 · Servidor DHCP · Servidor proxy (Squid)

**Integrantes:** Pedro Pozo  
**Materia:** Sistemas Operativos · Semana 8  
**Fecha:** 5 de diciembre de 2026  
**Tema:** Asignación automática de direcciones IP y control del acceso web.

## 1. Introducción

Cuando conectamos una computadora a una red, esperamos que pueda comunicarse sin tener que ajustar cada dato a mano. Para conseguirlo necesita una IP, una máscara, una puerta de enlace y servidores DNS. En una oficina con varios equipos, configurar todo manualmente toma tiempo y aumenta la posibilidad de equivocarse.

DHCP ayuda a resolver esa tarea al entregar la configuración de forma automática. Squid se ocupa de otra parte: recibe las solicitudes web, aplica reglas de acceso, registra lo ocurrido y puede guardar algunas respuestas en caché. Ambos servicios se complementan, aunque recibir una IP no configura el proxy ni asegura una salida a Internet. [1](#ref-1), [10](#ref-10)

En este trabajo explicamos cómo funcionan y proponemos un ejemplo para una oficina. También analizamos capturas reales de un laboratorio de apoyo: en DHCP se revisó la sintaxis de la configuración y en Squid se probaron el acceso, la caché y el bloqueo. Las instrucciones para Ubuntu se incluyen como guía y se distinguen de esas pruebas.

## 2. Objetivos

- Entender cómo DHCPv4 entrega la configuración de red y qué ocurre en los cuatro pasos de DORA.
- Distinguir el rango de direcciones, el tiempo de concesión y las reservas por MAC.
- Conocer ISC DHCP, Kea y sus principales archivos de configuración.
- Explicar los tipos de proxy y cómo trabaja Squid.
- Relacionar las ACL y la caché con las respuestas y los registros de pruebas reales.
- Identificar problemas habituales y formas de proteger estos servicios.

## 3. ¿Qué es y cómo funciona?

### 3.1. DHCP y la configuración automática

DHCP significa *Dynamic Host Configuration Protocol*, o protocolo de configuración dinámica de hosts. Su función es entregar los datos de red a los equipos que tienen activada la configuración automática. El administrador prepara esos datos en el servidor y los clientes los solicitan al conectarse. Esto facilita añadir o cambiar equipos de lugar y reduce los errores de escritura, aunque sigue siendo necesario configurar bien el servidor. [1](#ref-1)

Aquí se explica **DHCPv4**, que utiliza UDP: el servidor trabaja con el puerto **67** y el cliente con el **68**. DHCPv6 tiene sus propios mensajes y no sigue el mismo esquema DORA. [2](#ref-2)

### 3.2. Proceso DORA

DORA permite recordar los cuatro mensajes de una asignación inicial:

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

La IP ocupa un campo del mensaje; la máscara, la puerta de enlace y los DNS se entregan mediante opciones DHCP. Esos datos deben apuntar a servicios que existan y sean accesibles: indicar una dirección de DNS o de gateway no hace que el servidor DHCP cumpla esas funciones. [3](#ref-3)

### 3.4. Rango, concesión y reserva

El **rango o pool** es el conjunto de IP que el servidor puede repartir. Para el ejemplo se usan las direcciones desde `192.168.50.100` hasta `192.168.50.150`. Son **51 direcciones**, porque se incluyen los dos extremos. Las IP de los equipos de infraestructura se mantienen fuera del rango.

El **lease o concesión** indica cuánto tiempo puede utilizarse una IP. En la propuesta, el tiempo predeterminado es de 3.600 segundos y el máximo de 7.200. El cliente intenta renovar antes de que termine ese plazo. Renovar no significa cambiar de dirección; puede seguir utilizando la misma. [4](#ref-4)

Una **reserva por MAC** permite que un dispositivo reciba una IP concreta aunque use DHCP. Por ejemplo, la impresora con MAC `02:00:00:00:00:10` recibiría `192.168.50.10`. En esta configuración de ISC DHCP, la reserva queda fuera del pool para no repartirla como dirección dinámica. La MAC indicada es de ejemplo y debe cambiarse por la del dispositivo. [5](#ref-5)

### 3.5. ¿Qué es un proxy?

Un proxy funciona como intermediario: recibe la solicitud del cliente y la lleva al servidor de destino. En una organización permite reunir las reglas de navegación en un solo lugar, registrar solicitudes y evitar ciertas descargas repetidas. **Squid** ofrece estas funciones de proxy y caché web. El ahorro depende del contenido y de sus condiciones de almacenamiento, ya que no todas las páginas pueden guardarse. [10](#ref-10)

| Tipo | Funcionamiento | Ejemplo de uso |
|---|---|---|
| **Directo** | Recibe las solicitudes de los clientes y las realiza en su nombre. Se puede indicar manualmente en el navegador. | Computadoras de una oficina que salen a la web mediante Squid. |
| **Inverso** | Recibe las visitas a un sitio y las envía a los servidores que alojan su contenido. | Una aplicación web publicada detrás de un servidor intermediario. |
| **Transparente o de interceptación** | La red dirige el tráfico al proxy sin introducir su dirección en cada cliente. | Tráfico HTTP desviado mediante reglas de red. |

Para un proxy transparente hacen falta ajustes en la red; instalar Squid no basta. En nuestro ejemplo se utiliza un **proxy directo explícito**, de modo que se pueda comprobar qué cliente lo está usando. [23](#ref-23), [24](#ref-24)

### 3.6. ACL y decisión de acceso

Las **ACL** permiten definir condiciones, como la IP del cliente, el dominio que solicita o el puerto de destino. Escribir una línea `acl` solo establece qué se va a comprobar. La decisión se toma con `http_access allow` o `http_access deny`. Squid revisa las reglas en orden y se queda con la primera que coincide; por eso, el bloqueo de un sitio debe ir antes de una autorización general que también lo permita. [12](#ref-12)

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

La caché guarda respuestas que pueden volver a utilizarse. Si Squid tiene una copia válida, puede entregarla sin descargar otra vez el recurso. Para decidirlo considera las cabeceras HTTP, la vigencia y su configuración. En el laboratorio se usó `Cache-Control: public, max-age=600`: permite almacenar la respuesta en una caché compartida y mantenerla fresca durante 600 segundos, siempre que se cumplan las demás condiciones. [16](#ref-16)

Los registros ayudan a entender lo ocurrido. `access.log` recoge las transacciones y `cache.log` sirve para revisar problemas del servicio. En los accesos pueden aparecer `TCP_MISS`, cuando no se utiliza una copia disponible; `TCP_MEM_HIT`, cuando la respuesta sale de la memoria; y `TCP_DENIED`, cuando se rechaza el acceso. A estos resultados se añade el código HTTP, por ejemplo `200` o `403`. [14](#ref-14)

HTTPS requiere una aclaración: el proxy explícito suele abrir un túnel **CONNECT**. Puede controlar el destino solicitado, pero no ve las rutas, contraseñas ni el contenido cifrado que circula dentro. Por ello, tampoco almacena esas páginas como si fueran HTTP visible. Inspeccionar TLS exige otros ajustes y una arquitectura diferente, que no se utilizan en esta práctica. [15](#ref-15)

## 4. Paquetes, comandos y configuración

### 4.1. Comandos y archivos solicitados

Esta guía está pensada para Ubuntu con `systemd`. Los comandos explican cómo se administran los servicios; **no son las salidas de las capturas** del laboratorio.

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

El primer paso es preparar una red aislada, reconocer la interfaz y dar una IP fija al servidor. Si la red ya tiene DHCP, hay que coordinar cualquier cambio antes de activar otro servidor.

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

Antes de incorporar este bloque hay que revisar las reglas existentes y los archivos incluidos. Pegarlo al final puede no surtir efecto si una regla anterior ya resuelve la solicitud. Además, repetir una ACL con el mismo nombre puede añadir valores a la definición que ya existe. [12](#ref-12)

`src` identifica la red del cliente y `dstdomain` compara el dominio solicitado. El punto que aparece al inicio incluye ese dominio y sus subdominios. Las ACL `all`, `CONNECT`, `manager`, `to_localhost` y `to_linklocal` ya están definidas en las versiones señaladas. [13](#ref-13)

Primero se rechazan los puertos y destinos no permitidos, incluidos los accesos de administración y los destinos locales protegidos. Después se autoriza a la LAN. La última regla, `deny all`, cierra el acceso a lo que no se haya permitido antes. El dominio utilizado es ficticio y se debe cambiar según la política de la organización. [18](#ref-18)

```bash
sudo squid -k parse
sudo systemctl restart squid
systemctl status squid
sudo tail -n 20 /var/log/squid/access.log
```

Con `-k parse` se revisan los ajustes antes de reiniciar. Si aparecen errores, deben corregirse primero. Esta revisión no sustituye una prueba de navegación. Para ver qué solicitudes está procesando Squid, `tail -n 20` muestra las veinte líneas más recientes del registro. [17](#ref-17), [19](#ref-19)

## 5. Ejemplo de uso

### 5.1. Propuesta para una oficina

Pensemos en una oficina que necesita conectar nuevas computadoras sin asignar cada IP a mano y, al mismo tiempo, controlar parte de su navegación. La distribución propuesta sería la siguiente:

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

Las capturas se obtuvieron en un **laboratorio de apoyo preparado para este informe**, sobre Debian 13. Muestran comandos ejecutados en una terminal real y no proceden de la computadora del estudiante. La fecha de las cabeceras está en GMT: las 02:50 del 6 de diciembre corresponden a las 21:50 del 5 de diciembre en Ecuador continental.

| Aspecto | Qué se comprobó |
|---|---|
| DHCP | ISC DHCP `4.4.3-P1` aceptó la sintaxis del archivo y devolvió el código `0`. No se asignaron direcciones a clientes ni se capturó DORA. |
| Squid | Squid `6.13` atendió solicitudes reales: permitió un recurso, reutilizó su copia y bloqueó otro destino. |
| Red utilizada | Proxy `127.0.0.1:3128`, origen HTTP `127.0.0.2:18080` y cliente `127.0.0.3`, todos en el mismo equipo mediante loopback. |
| Forma de ejecución | Se utilizaron procesos y rutas locales del laboratorio. No se incluye un estado de `systemd` como prueba. |

La red `192.168.50.0/24` es la propuesta para la oficina; el laboratorio usó loopback para mantener el tráfico dentro del equipo. El archivo [hosts del laboratorio](evidencias/hosts) asocia `portal.test` y `bloqueado.test` con `127.0.0.2`, y Squid lo lee mediante `hosts_file`. Sus permisos se limitan al origen y al puerto de prueba, por lo que **esa configuración no debe reemplazar la de una red de producción**.

#### Captura 1. Configuración DHCP examinada

![Configuración DHCP real con pool, opciones y reserva](capturas/01_dhcp_configuracion.png)

*Aquí se ve el archivo que se revisó, con el rango dinámico y la reserva ubicada fuera del pool. El contenido está en [dhcpd.conf](evidencias/dhcpd.conf).*

#### Captura 2. Validación real de DHCP

![Validación de sintaxis mediante el ejecutable ISC DHCP](capturas/02_dhcp_validacion.png)

*El comando `dhcpd -t -cf` terminó con código `0`: la sintaxis fue aceptada. Esta comprobación no demuestra que se haya entregado una IP. Se adjunta la [salida completa](evidencias/validacion_dhcp.txt).*

#### Captura 3. Configuración real de Squid del laboratorio

![Configuración de Squid utilizada en las pruebas locales](capturas/03_squid_configuracion.png)

*La imagen muestra las primeras 22 líneas del archivo, donde están las ACL usadas para el proxy local, el origen y el dominio bloqueado. El resto puede revisarse en la [configuración del laboratorio](evidencias/squid-laboratorio.conf).*

#### Captura 4. Acceso permitido

![Respuesta HTTP 200 al recurso permitido mediante Squid](capturas/04_squid_permitido.png)

*El primer GET a `portal.test` recibió `200`. En el registro aparece `TCP_MISS`, porque Squid fue al servidor de origen para obtener el recurso.*

#### Captura 5. Respuesta desde caché

![Segunda solicitud atendida por la memoria caché de Squid](capturas/05_squid_cache.png)

*Al repetir el GET, la respuesta fue `200` con `TCP_MEM_HIT`. El recurso tenía `Cache-Control: public, max-age=600`. El registro del origen muestra un solo GET durante la secuencia, lo que respalda que la segunda respuesta salió de la caché.*

#### Captura 6. Acceso bloqueado

![Respuesta HTTP 403 para el dominio bloqueado](capturas/06_squid_bloqueado.png)

*La petición a `bloqueado.test` recibió `403`. La entrada `TCP_DENIED` permite comprobar que Squid rechazó el acceso según la regla configurada.*

#### Captura 7. Comparación de registros

![Registros reales de Squid y del servidor de origen](capturas/07_squid_registros.png)

*Al comparar los tres GET se entiende cómo respondió el proxy en cada caso. Se incluyen [access.log](evidencias/access.log), el [registro del origen](evidencias/origen.log) y las [salidas de las pruebas](evidencias/pruebas_squid.txt).*

| Prueba | Resultado observado | Qué significa |
|---|---|---|
| Primer GET permitido | `TCP_MISS/200` | Squid obtuvo el recurso del servidor de origen. |
| Segundo GET al mismo recurso | `TCP_MEM_HIT/200` | La respuesta se entregó desde la memoria caché. |
| GET al dominio bloqueado | `TCP_DENIED/403` | La regla de acceso rechazó la petición. |

En el archivo completo también hay dos entradas `NONE_NONE/000`. Corresponden a conexiones TCP que se abrieron para revisar la disponibilidad del puerto y se cerraron sin enviar HTTP. No forman parte de los tres GET.

Las pruebas permiten comprobar esos comportamientos en el entorno descrito. No se evaluó el rendimiento bajo carga, la inspección de HTTPS ni la comunicación entre computadoras distintas.

## 6. Seguridad y buenas prácticas

### DHCP

Un DHCP falso puede entregar datos que lleven a los clientes a un gateway o DNS incorrecto, incluso controlado por otra persona. Esto puede alterar su conexión. En switches compatibles, **DHCP snooping** ayuda a impedirlo: permite las respuestas del servidor por los puertos autorizados y bloquea las que llegan desde puertos no confiables. Su configuración debe ajustarse a la red real. [9](#ref-9)

Para el diseño propuesto es necesario coordinar el servicio DHCP de cada segmento, llevar un registro de las reservas y mantener las IP fijas fuera del pool. Una reserva MAC organiza la asignación, pero no autentica a la persona que usa el equipo. Antes de una práctica también se deben revisar el aislamiento y la interfaz donde escuchará el servidor.

### Squid

Squid debe aceptar solo a los clientes previstos y limitar los puertos de destino. También conviene conservar las protecciones de administración, localhost y direcciones link-local, junto con la denegación final. Si el proxy queda abierto, otras personas podrían utilizarlo. [18](#ref-18)

Es recomendable guardar una copia antes de cambiar la configuración, actualizar el software y restringir la lectura de los logs, que pueden mostrar direcciones y destinos visitados. Además, ajustar el navegador no obliga a todas las aplicaciones a pasar por Squid. Si la organización necesita que la política sea obligatoria, tendrá que apoyarla con controles de red y de los equipos.

## 7. Problemas comunes y soluciones

Cuando algo falla, conviene empezar por el síntoma y revisar los datos relacionados. Esta tabla resume algunos puntos de partida:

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

Mi parte se enfocó en **revisar las pruebas de Squid** y entender qué mostraba cada solicitud. Me pareció útil comparar la respuesta con el registro, porque una página que abre no explica por sí sola de dónde se obtuvo su contenido.

La diferencia entre el primer `TCP_MISS/200` y el siguiente `TCP_MEM_HIT/200` me ayudó a comprender cuándo Squid busca un recurso en el origen y cuándo aprovecha una copia. El registro del origen, con un solo GET, reforzó esa explicación. También revisé el `TCP_DENIED/403` del sitio bloqueado para comprobar cómo se reflejaba una regla de acceso.

Lo que más me quedó de este análisis es que instalar un servicio no basta para decir que funciona bien. Hay que mirar **qué se configuró, qué recibió el cliente y qué quedó registrado**. También aprendí a reconocer el alcance de la evidencia: estas pruebas muestran HTTP local y no permiten sacar las mismas conclusiones sobre todo el tráfico HTTPS.

## 9. Conclusiones

DHCP evita configurar los datos de red equipo por equipo y facilita la administración cuando se incorporan más computadoras. Para que funcione correctamente hay que definir bien el rango, las concesiones y las reservas, además de coordinar los servidores. Los cuatro mensajes de DORA ayudan a entender cómo empieza la asignación.

En Squid, las reglas de acceso y su orden son tan importantes como la instalación. Una autorización muy amplia puede hacer que un bloqueo posterior no se aplique. La caché también resulta útil, pero depende de que el recurso permita guardar y reutilizar su respuesta.

El laboratorio permitió revisar una configuración DHCP válida y observar en Squid un acceso permitido, una respuesta desde caché y un bloqueo. La validación de DHCP se limitó a la sintaxis, mientras que las pruebas de Squid fueron solicitudes HTTP locales. Tener clara esa diferencia permite explicar los resultados sin atribuirles más de lo que realmente se comprobó.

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
