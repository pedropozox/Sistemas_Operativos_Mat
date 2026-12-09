# TAS7 - Dockerizar una aplicación de tarjetas con Dockerfile

## Objetivo

Desarrollar una aplicación web con Angular que consuma PokéAPI y mostrar diez Pokémon mediante tarjetas con su nombre, imagen y descripción. Empaquetar la aplicación con Docker y levantarla usando Docker Compose.

## Desarrollo

Se tomó como base el diseño de la Pokédex PETA, con sus dos paneles rojos, la pantalla de selección y la cruceta. Se adaptó la interfaz para mostrar los primeros diez Pokémon de la API, sin paginación.

El servicio consulta `/pokemon?limit=10&offset=0` para obtener los registros, `/pokemon/{nombre}` para consultar la imagen y los tipos, y `/pokemon-species/{nombre}` para obtener la descripción en español. Si no existe una descripción en español, se utiliza la disponible en inglés.

## Variables de entorno

En la carpeta del proyecto se encuentra el archivo `.env.example`. Para crear la configuración local:

```bash
cp .env.example .env
```

En Windows, desde PowerShell:

```powershell
Copy-Item .env.example .env
```

El contenido del archivo es:

```env
POKE_API_URL=https://pokeapi.co/api/v2
```

El script `scripts/configure.mjs` genera la configuración de Angular antes de compilar. Compose pasa esta variable al Dockerfile como argumento de construcción. El archivo `.env` se excluye de Git y del contexto de Docker.

## Dockerfile

El Dockerfile se divide en dos etapas:

- **Node.js:** instala las dependencias y compila la aplicación Angular.
- **Nginx:** recibe únicamente los archivos generados y los sirve por el puerto 80.

Esto evita incluir Node.js, las dependencias de desarrollo o el código fuente dentro de la imagen final. El archivo `.dockerignore` excluye las carpetas innecesarias y los archivos de configuración local.

## Docker Compose

Desde la carpeta `TAS7-Pokedex`, con Docker funcionando:

```bash
docker compose up --build -d
docker compose ps
```

Abrir el navegador en:

[http://localhost:8081](http://localhost:8081)

El puerto 8081 del equipo se conecta al puerto 80 del contenedor. Se necesita acceso a Internet para consultar PokéAPI y descargar las imágenes.

## Comprobación de funcionamiento

En el navegador se debe comprobar que aparecen diez tarjetas y que todas contienen nombre, imagen y descripción. También se puede abrir la consola del navegador y ejecutar:

```js
document.querySelectorAll('.pokemon-card').length
```

El resultado esperado es `10`. La cruceta permite cambiar el Pokémon seleccionado y la interfaz cuenta con un botón para reintentar en caso de un fallo de conexión.

Para detener y eliminar el contenedor:

```bash
docker compose down
```

La comprobación con Docker y el navegador debe realizarse en un equipo que tenga Docker instalado; los comandos anteriores describen el procedimiento y no representan una captura ni un resultado de ejecución.

## Conclusión

Docker permite reunir la compilación y el despliegue de la aplicación en un mismo proceso. Al utilizar Nginx en la etapa final solo se distribuyen los archivos necesarios para mostrar la página web. Con Docker Compose se puede configurar el puerto y la URL de la API sin modificar el código de la aplicación.
