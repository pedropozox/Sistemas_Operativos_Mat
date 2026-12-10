# Cómo conectarte al juego desde tu computadora o celular

**Práctica de Pedro Pozo — Conecta 4 y quiz de Ubuntu.**

Dirección comprobada el **10 de diciembre de 2026**:

**[http://192.168.20.225/juego/](http://192.168.20.225/juego/)**

## Lo que hace Pedro

1. Deja su computadora encendida y la VM **Ubuntu Server Semana 7** ejecutándose.
2. Abre la dirección del juego, escribe su nombre y pulsa **Crear una sala**.
3. Te pasa el código de seis caracteres que aparece en pantalla. Para esta prueba creen una sala nueva; no usen la sala de las capturas de prueba.

## Lo que haces tú, desde tu computadora o celular

1. Conéctate a la **misma red Wi-Fi** que Pedro.
2. Abre Chrome, Edge o Firefox y escribe **`http://192.168.20.225/juego/`** en la barra de direcciones.
3. Escribe tu nombre en «Tu nombre».
4. Coloca el código que te pasó Pedro en «CÓDIGO» y pulsa **Entrar**. No pulses «Crear una sala», porque eso abriría otra partida.
5. Pedro pone la primera ficha. Cuando la página indique tu turno, pulsa la flecha de una columna.
6. Comprueben que los dos ven las mismas fichas. El cambio suele aparecer en uno o dos segundos.
7. Recarga tu página una vez. La sala y el tablero deben recuperarse si usas el mismo navegador y no borraste sus datos.

No tienes que instalar el juego, Python, Ubuntu ni ningún programa adicional. El quiz se encuentra más abajo en la misma página y cada persona lo responde de forma individual.

## Evidencia incorporada al informe

El informe incluye cinco capturas del celular y una de la PC. La prueba se hizo en la **misma Wi-Fi**, con los nombres **Pedro** y **Jose**. Las dos pantallas muestran el mismo tablero final: Jose ganó con cuatro fichas amarillas horizontales, después de ocho jugadas. En la PC se ve la sala **`C9UH9S`**. Puedes revisar las imágenes y sus explicaciones en la [sección 9 del informe](README.md#9-prueba-real-desde-una-pc-y-un-celular).

Para documentar otra partida, toma una captura desde el dispositivo que se conecta. Procura que se vean:

- La barra del navegador con `192.168.20.225/juego/`.
- El código de la sala.
- Los nombres de ambos jugadores y el tablero con fichas.

Las capturas actuales demuestran acceso desde otro dispositivo en la misma red local. No se ha probado acceso desde otra Wi-Fi ni con datos móviles. El informe y el HTML están incluidos en el [pull request #5: juego](https://github.com/pedropozox/Sistemas_Operativos_Mat/pull/5), abierto como borrador para revisión.

## Si la página no abre

Si estás en una computadora Windows, abre **PowerShell en esa computadora** y ejecuta:

```powershell
Test-NetConnection 192.168.20.225 -Port 80
```

Si aparece **`TcpTestSucceeded : True`**, el puerto web responde. Abre de nuevo la dirección completa del juego. Desde una computadora o un celular también puedes abrir esta dirección en el navegador:

```text
http://192.168.20.225/juego/api/health
```

La respuesta esperada es:

```json
{"ok":true,"service":"conecta4"}
```

Si aparece **`False`**, revisen lo siguiente:

| Qué revisar | Quién lo revisa |
|---|---|
| Estar en la misma red Wi-Fi y que esta permita comunicación entre clientes. | Ambos. |
| Que la VM esté encendida y use adaptador puente sobre la Wi-Fi activa. | Pedro. |
| La IP actual con `hostname -I` dentro de Ubuntu. | Pedro. |
| `systemctl is-active conecta4 nginx` debe mostrar `active` dos veces. | Pedro, dentro de Ubuntu. |
| `sudo ufw status verbose` debe permitir `80/tcp`. | Pedro, dentro de Ubuntu. |

No uses `localhost` ni `127.0.0.1`: apuntan al dispositivo desde el que estás navegando. Usa la IP actual de Ubuntu. Si cambia, Pedro te pasa la nueva y ambos la usan seguida de `/juego/`. No hace falta desactivar el firewall.

## Para empezar otra partida

Al terminar, ambos salen de la sala. Pedro crea una nueva y te comparte el nuevo código. Las partidas anteriores permanecen en SQLite.

Si sales durante una partida o borras los datos del navegador, puedes perder la credencial de tu asiento. Para esta práctica, lo más sencillo en ese caso es empezar una sala nueva.
