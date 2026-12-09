# TAS7 - Dockerizar una app de tarjetas

**Pedro Pozo**

## Desarrollo de la práctica

Para esta práctica se aprovechó el diseño de la Pokédex PETA. La aplicación está hecha en Angular y muestra los primeros 10 Pokémon de PokéAPI. Cada tarjeta tiene su nombre, imagen y una descripción. También se puede seleccionar un Pokémon con los botones de la Pokédex.

Para obtener la descripción se consulta el recurso `pokemon-species`, ya que la consulta normal de cada Pokémon no incluye ese dato.

## Configuración de la API

La dirección de la API se guarda en una variable de entorno para no tener que cambiar el código cada vez que se necesite modificarla.

En PowerShell, desde la carpeta del proyecto:

```powershell
Copy-Item .env.example .env
```

El archivo contiene lo siguiente:

```env
POKE_API_URL=https://pokeapi.co/api/v2
```

## Dockerfile y Docker Compose

El Dockerfile tiene dos etapas. En la primera se usa Node.js para instalar las dependencias y compilar Angular. En la segunda se usa Nginx para servir la página. De esta forma no hace falta guardar todas las dependencias de Angular en el contenedor final.

El archivo `.dockerignore` evita copiar carpetas como `node_modules` y `dist`, además del archivo `.env`.

En Docker Compose se configura la variable de la API y el puerto 8081 para acceder a la página desde el navegador.

## Ejecución y comprobación

Para levantar el proyecto:

```bash
docker compose up --build -d
docker compose ps
```

La página se abre en http://localhost:8081.

Para comprobar la cantidad de tarjetas, se puede abrir la consola del navegador y escribir:

```js
document.querySelectorAll('.pokemon-card').length
```

Debe devolver 10. También se debe revisar que cada tarjeta tenga su imagen, nombre y descripción. La prueba de ejecución local queda pendiente de verificar.

Al terminar la práctica, se detiene el contenedor con:

```bash
docker compose down
```

## Conclusión

Lo interesante de esta práctica es que Docker permite levantar el proyecto sin instalar Angular y todas sus dependencias directamente en el equipo. Con Compose basta un comando para construir y ejecutar el contenedor, y otro para detenerlo.
