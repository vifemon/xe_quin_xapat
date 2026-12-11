# Taulellari: despliegue local/VPN con Portainer

## Arquitectura

Acceso directo a **http://192.168.1.10:3001** desde la LAN o WireGuard.
`docker-compose.yml`, en la raiz, contiene exactamente dos servicios:

| Servicio | Imagen | Puerto publicado | Persistencia en el NVMe |
| --- | --- | --- | --- |
| `db` | `postgres:16-bookworm` | Ninguno | `/srv/taulellari/postgres_data` |
| `app` | Imagen local indicada en `TAULELLARI_IMAGE` | `3001:3000` | `/srv/taulellari/photos` |

El stack no utiliza proxy, certificados ni DuckDNS. La VPN existente sigue
funcionando con su configuracion actual. No se necesita un registro DNS para
Taulellari ni abrir puertos nuevos en el router.

La Raspberry usa Debian 13, ARM64 (`aarch64`), 16 GB de RAM y Compose v2.40.3.
El NVMe `/dev/nvme0n1p2` esta montado en `/`, por lo que `/srv/taulellari` reside
en el NVMe. Se comprobo libre 3001/TCP; volver a comprobarlo antes de desplegar.

Las redes Docker pertenecen al stack: `database` es interna, compartida por
`db` y `app`; `web` permite a la app recibir conexiones y consultar Mapbox/CARTO.
No se usan redes externas ni se modifican contenedores existentes.

## 1. Crear las dos carpetas de datos

Para esta primera instalacion, con PostgreSQL vacio y fotos nuevas:

```bash
sudo ls -ld /srv
sudo install -d -m 0755 /srv/taulellari
sudo install -d -o 1000 -g 1000 -m 0750 /srv/taulellari/photos
sudo install -d -o 999 -g root -m 0700 /srv/taulellari/postgres_data
sudo ls -ld /srv/taulellari/photos /srv/taulellari/postgres_data
findmnt -T /srv/taulellari/photos
```

La app corre como `node` (UID/GID 1000:1000). En `postgres:16-bookworm`, PostgreSQL
usa UID 999. Tanto la raiz del bind `postgres_data` como su subdirectorio `pgdata`
deben ser accesibles para ese usuario. El entrypoint ajusta el propietario de
`PGDATA`, pero no necesariamente el de la carpeta padre: dejar esa carpeta como
root con modo 700 impide el arranque. Con modo 700 solo importa el propietario;
el grupo puede seguir siendo root. No forzar UID 1000 para PostgreSQL.
Los comandos anteriores son para la primera instalacion.

Si se preparo la carpeta padre con root/700 y fallo el primer despliegue,
con el contenedor detenido basta corregir esa carpeta, sin borrar datos:

```bash
sudo chown 999 /srv/taulellari/postgres_data
sudo chmod 0700 /srv/taulellari/postgres_data
sudo ls -ldn /srv/taulellari/postgres_data /srv/taulellari/postgres_data/pgdata
```

El bind de fotos va a `/data/taulellari/photos`; la BD guarda las rutas absolutas
internas, asi que conservar ese destino entre actualizaciones. PostgreSQL usa
`/var/lib/postgresql/data/pgdata`, dentro del bind de `postgres_data`.
Los mounts tienen `create_host_path: false` y deben existir antes de arrancar.

Las carpetas propuestas anteriormente (`postgres`, `traefik`, `certificates`,
`backups`) no se usan en este Compose. No se eliminan automaticamente. No importar
`dev.db`, `uploads/` ni datos de otro PostgreSQL: este primer despliegue comienza
con los dos directorios de datos nuevos/vacios.

## 2. Descargar el codigo y construir en la Raspberry

Comprobar Git y que la ruta elegida para el repositorio no exista ya:

```bash
git --version
ls -ld "$HOME/taulellari"
```

Si la segunda orden indica que no existe, descargar:

```bash
git clone --branch develop https://github.com/vifemon/taulellari.git "$HOME/taulellari"
cd "$HOME/taulellari"
docker build --platform linux/arm64 -t taulellari:local ./src_app
```

Si ya hay un checkout, revisar su rama y cambios locales antes de actualizarlo.
No sobrescribirlo. La imagen debe construirse en el mismo Docker host gestionado
por Portainer. La etiqueta `taulellari:local` sirve para esta primera instalacion;
registrar el commit construido con `git rev-parse HEAD`.

El contexto del build es **`src_app/`**. El Dockerfile usa Node 22 Bookworm slim,
`npm ci` y salida standalone de Next.js. Se instalan herramientas de compilacion
solo en las etapas de build para los modulos nativos. El build necesita acceso
a npm y Google Fonts; no necesita credenciales ni conecta a la BD de produccion.

`.dockerignore` excluye `.env*`, SQLite, imagenes de pruebas, `node_modules` y
builds locales. Las dependencias nativas se construyen para ARM64, no se copian
las de Windows. La imagen final incluye las migraciones y sus dependencias.

## 3. Variables en Portainer

Crear un stack **Docker standalone**, no Swarm, llamado `taulellari`. Pegar el
contenido de `docker-compose.yml` en el editor y rellenar las variables de
`deploy/portainer.env.example`:

| Variable | Valor |
| --- | --- |
| `TAULELLARI_IMAGE` | `taulellari:local`, la imagen construida en la Raspberry. |
| `POSTGRES_PASSWORD` | Generar con `openssl rand -hex 32`. |
| `AUTH_SECRET` | Ejecutar de nuevo `openssl rand -hex 32` para un valor distinto. |
| `MAPBOX_ACCESS_TOKEN` | Token para autocompletar direcciones. |
| `CARTO_API_KEY` | Clave para los mapas vectoriales, entregada al navegador. |

Guardar los valores directamente en Portainer y en un gestor de contrasenas;
no pegarlos en el chat ni versionar un archivo con credenciales reales.
El Compose construye `DATABASE_URL` con el servicio `db`, usuario/base `taulellari`
y la misma `POSTGRES_PASSWORD`. Usar hexadecimal evita caracteres reservados en
la URL. No es necesario introducir `DATABASE_URL` por separado.

La configuracion de la app incluye:

```text
NODE_ENV=production                 (definido en la imagen)
PHOTO_STORAGE_DIR=/data/taulellari/photos
SESSION_COOKIE_SECURE=false
```

`SESSION_COOKIE_SECURE=false` permite la cookie de sesion sobre HTTP, incluso
en un build de produccion. Se conservan `HttpOnly`, `SameSite=Lax`, firma HMAC,
duracion y validacion de la sesion. Login y registro usan la misma funcion de
opciones. Las cookies de preferencias ya siguen el protocolo del navegador.

Fuera de este Compose, si se omite `SESSION_COOKIE_SECURE`, el valor predeterminado
es `true` en produccion y `false` en desarrollo. Tambien admite `true` explicito;
cualquier otro valor se rechaza. No cambiar `NODE_ENV` a development para habilitar
HTTP: eso seleccionaria SQLite en vez de PostgreSQL.

No activar en Portainer opciones que fuercen descargar la imagen local de la app;
el Compose utiliza `pull_policy: never` para ella. PostgreSQL si se descarga del
registro. `SQLITE_DATABASE_URL`, `DUCKDNS_TOKEN` y `ACME_EMAIL` no son necesarios.

## 4. Arranque y migraciones

1. PostgreSQL 16 inicializa la base vacia en el NVMe.
2. Su healthcheck debe estar correcto antes de iniciar la app.
3. `scripts/entrypoint.sh` valida las variables y acceso a la carpeta de fotos.
4. `scripts/migrate-postgres.mjs` aplica las migraciones pendientes de `drizzle/`.
5. Solo si terminan correctamente arranca Next.js en el puerto interno 3000.

Las cinco migraciones existentes concuerdan con el snapshot actual segun
`npm run db:generate`. No se generan nuevas migraciones durante el arranque.
Drizzle registra las aplicadas en `drizzle.__drizzle_migrations`: reiniciar no
borra datos ni recrea tablas. El runner usa `pg` y `drizzle-orm`, sin necesitar
`drizzle-kit` en la imagen final.

El script reintenta conexiones transitorias hasta 12 veces, con timeout de 5 s
y pausas de 2 s. Un advisory lock serializa migraciones concurrentes (espera
maxima del bloqueo: 60 s). Credenciales invalidas o errores SQL abortan el arranque.
Las conexiones se cierran incluso al fallar y no se imprimen secretos ni SQL.
`exec` entrega las senales de parada al servidor Next.js.

## 5. Validacion en Portainer y navegador

1. Desplegar y comprobar que `db` y `app` aparecen saludables.
2. Revisar los logs de la app: deben indicar que las migraciones terminaron.
3. Entrar en **http://192.168.1.10:3001**, registrar el primer usuario y recargar:
   la sesion debe mantenerse. Comprobar tambien salir y volver a entrar.
4. Subir una foto y verla; comprobar que existe en `/srv/taulellari/photos`.
5. Repetir desde el movil con datos moviles y WireGuard activo.
6. Recrear los contenedores conservando los mounts y verificar usuario y fotos.

El healthcheck de la app consulta `/api/publicaciones`, comprobando tambien la BD.
`unless-stopped` reinicia procesos que terminan; estar `unhealthy` por si solo no
produce un reinicio automatico. Los logs tienen rotacion configurada.

Antes de nuevas entregas, respaldar BD y fotos de forma coordinada. No usar
`db:push` como despliegue ni borrar los mounts. Cambiar `POSTGRES_PASSWORD` en
Portainer despues de inicializar la BD no cambia la contrasena almacenada en
PostgreSQL: el cambio debe hacerse coordinadamente. Cambiar `AUTH_SECRET` invalida
las sesiones existentes.

## 6. Actualizar la app desde Portainer

En la Raspberry (por terminal local o SSH), revisar el checkout antes de actualizar:

```bash
cd "$HOME/taulellari"
git status -sb
```

Debe mostrar `develop` sin archivos modificados. Si hay cambios locales, revisarlos
antes de continuar. Si el checkout limpio esta en otra rama, ejecutar
`git switch develop`. Actualizar el codigo:

```bash
git pull --ff-only origin develop
```

Tras confirmar que el pull ha terminado sin errores:

```bash
IMAGE_TAG="taulellari:$(git rev-parse --short HEAD)"
docker build --platform linux/arm64 -t "$IMAGE_TAG" ./src_app
```

Si el build termina correctamente, mostrar la etiqueta que usar en Portainer:

```bash
echo "$IMAGE_TAG"
docker image ls "$IMAGE_TAG"
```

En **Stacks > taulellari > Editor**, cambiar solo `TAULELLARI_IMAGE` en las variables
del stack por la etiqueta mostrada y pulsar **Update the stack**. Mantener
desactivada la opcion de volver a descargar imagenes (*Re-pull image*), porque
la imagen de la app se ha construido localmente. La etiqueta distinta hace que
Compose recree `app` con el nuevo codigo; un simple Restart del contenedor viejo
no cambia su imagen. Conservar las demas variables y los bind mounts, sin borrar
el stack ni sus datos. PostgreSQL no necesita cambiar para una correccion de UI.

Esperar a que `app` este saludable, recargar la web y comprobar el cambio. Para
el selector de fotos, probar en Chrome Android elegir varias imagenes, cancelar
sin perder la seleccion anterior y guardar una publicacion. Las pruebas jsdom
no pueden abrir ni verificar el selector nativo de Android.

### Entrega actual: miniaturas, loader de subida y Hero responsive

El contenido actual de `develop` incluye:

- Miniaturas WebP persistentes con sharp (`796d05c`).
- Loader de mosaico mientras se suben/procesan fotos y se refresca la galeria
  (`0c9e6c7`), con recuperacion del formulario ante errores.
- Correccion del Hero en movil: tipografia calculada respecto al ancho interior
  del panel, columna y botones contenidos, tanto en castellano como en valenciano.

El procedimiento anterior construye todo el codigo incluido en el commit que
indica `git rev-parse --short HEAD`; usar su etiqueta completa `taulellari:<commit>`
en `TAULELLARI_IMAGE`. Guardar tambien la etiqueta anterior como referencia.
Esta entrega no requiere nuevas variables, cambios de mounts ni migraciones de
schema. El Dockerfile ya instala sharp para ARM64 y comprueba su funcionamiento.

Tras actualizar el stack, abrir **http://192.168.1.10:3001** desde LAN o WireGuard:

1. Recargar la pagina para recibir el CSS y JavaScript nuevos.
2. Cambiar entre `es` y `val` en movil: titulo, etiqueta y botones del Hero deben
   quedar dentro del panel.
3. Subir varias fotos: el mosaico aparece al guardar y desaparece al terminar;
   si falla la peticion, vuelve el formulario conservando los datos y archivos.
4. Verificar galeria, perfil y detalle; las miniaturas usan `?variant=thumb` y el
   original se solicita al seleccionar la foto en el detalle. Las fotos antiguas
   generan su WebP en la primera visita.

## Estado de validacion

Lint, pruebas y build se validan localmente. El usuario ha confirmado el primer
despliegue funcionando en la Raspberry tras corregir los permisos de PostgreSQL.
El entorno Windows no tiene Docker ni Android: cada nueva imagen se construye
en la Raspberry y los cambios de selector nativo se comprueban en el dispositivo.
La sintaxis YAML puede comprobarse localmente; la validacion de Compose sera con
`docker compose config --quiet`, suministrando sus variables sin imprimir secretos.
La ultima suite completa paso con 79 pruebas y lint correcto tras el loader.
El ajuste posterior del Hero paso el build y una comprobacion de layout aislada
en Chromium con el CSS y las fuentes del proyecto: 12 anchos entre 320 y 1440 px
en ambos idiomas, sin desbordamientos ni palabras partidas. El redespliegue de
esta entrega y la validacion en el dispositivo de produccion quedan pendientes.

## Miniaturas WebP con sharp

Las nuevas subidas conservan el original byte a byte y generan a su lado un
archivo `<nombre>_thumb.webp`, de 500 px de ancho (sin ampliar imagenes menores),
calidad 80 y orientacion EXIF corregida. Ambos archivos viven en el mismo bind
`PHOTO_STORAGE_DIR`; el borrado de foto, publicacion o cuenta limpia ambos.
La edicion actual solo cambia metadatos, no recibe nuevos archivos.

`GET /api/publicaciones/[id]/fotos/[index]?variant=thumb` sirve el WebP. Para fotos
anteriores lo genera y persiste en la primera peticion, sin migracion de BD ni
conversion masiva. La generacion se serializa por proceso para limitar memoria
y CPU; las peticiones simultaneas de una foto comparten el trabajo. Las siguientes
visitas reutilizan el archivo. Esa primera visita puede tardar mas mientras se
crean las miniaturas del archivo existente.

Galeria, perfil, tira de fotos del detalle y marcadores del mapa solicitan `thumb`.
El mapa sigue dibujando su propio recorte circular, ahora desde el WebP. Solo la
foto seleccionada del modal solicita el original sin parametro. Las respuestas
correctas usan `Cache-Control: public, max-age=31536000, immutable`: las imagenes
ya son publicas dentro de la LAN/VPN y sus URLs no se reutilizan al editar o borrar
fotos. Los metadatos mantienen su control de sesion. Una copia ya cacheada puede
permanecer en el navegador aunque se elimine la foto del servidor.

Si sharp no puede convertir un archivo, se conserva y sirve el original como
fallback con `no-store` para permitir reintentos. Los binarios estandar soportan
JPEG, PNG, WebP y AVIF; ciertos HEIC/HEIF necesitan libvips con codecs adicionales.

### Docker y ARM64

El Dockerfile del proyecto usa **Node 22 Bookworm slim (Debian/glibc), no Alpine**.
`sharp` es una dependencia de produccion y `npm ci --include=optional` instala los
binarios sharp/libvips de la arquitectura del build. El lockfile incluye ARM64
glibc y musl. La etapa final comprueba que sharp puede generar un WebP como usuario
`node`; un fallo de carga nativa o de empaquetado standalone detiene el build.
No hace falta instalar sharp ni libvips en el host Raspberry.

Si se adapta el Dockerfile a Alpine, usar una version con musl >= 1.2.5 (Alpine
3.20 o posterior) y la misma base/libc en todas las etapas. Instalar dependencias
dentro de la imagen ARM64 con `--include=optional` para seleccionar
`@img/sharp-linuxmusl-arm64` y su libvips; no copiar `node_modules` de Windows o
Debian. El Dockerfile actual utiliza `apt-get` y no se cambia a Alpine simplemente
sustituyendo el nombre de la imagen.

Para activar esta mejora, seguir el procedimiento de actualizacion de la seccion
6: reconstruir la imagen en la Raspberry y cambiar `TAULELLARI_IMAGE` en Portainer.
Mantener los mounts y variables existentes. No se requieren cambios manuales de
Dockerfile, volumenes ni schema para el despliegue actual.

Comprobar en el navegador que las peticiones de miniaturas contienen
`variant=thumb`, responden `image/webp` y se reutilizan desde cache; al abrir un
detalle debe pedirse un solo original, cambiando al navegar entre fotos. Probar
una foto antigua y una nueva, y comprobar sus archivos `_thumb.webp` en el NVMe.

Validacion local de esta entrega: lint, 75 pruebas y build de produccion correctos.
La construccion real Docker/ARM64 y la comprobacion en movil se realizan en la
Raspberry/dispositivo; Docker no esta disponible en el entorno Windows.
