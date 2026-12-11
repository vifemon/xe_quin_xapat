# PRD: Taulellari

Este documento resume las especificaciones de producto de **Taulellari**. Define el proposito cultural del proyecto, el stack tecnologico fullstack, las restricciones de infraestructura local para Raspberry Pi y el modelo de datos base para usuarios y publicaciones.

## Version Del Producto

- **Version estable:** `1.0.0`.
- **Hito:** Producto Minimo Viable completado.
- **Alcance:** autenticacion, archivo fotografico con publicaciones de multiples imagenes, geolocalizacion, galeria y mapa, gestion de perfil, internacionalizacion y preferencias persistentes.
- **Linea de entrega:** `develop` contiene el MVP y las mejoras posteriores. `package.json` mantiene `1.0.0`; las imagenes Docker se identifican mediante el commit construido.
- **Mejoras inicialmente previstas para 1.1:** GSAP, Lenis y estados de carga tematicos ya estan integrados en `develop`. Queda pendiente formalizar una nueva version semantica y su tag.

## Vision General

**Taulellari** es una plataforma web de uso personal para fotografiar, archivar, catalogar y geolocalizar azulejos, chapados y azulejeria tradicional de la zona de Valencia.

El objetivo principal es salvaguardar visualmente este patrimonio cultural mediante un archivo fotografico privado, geolocalizado y facil de alimentar desde el movil.

## Objetivo Del Proyecto

- Fotografiar azulejos, chapados y azulejeria tradicional durante paseos por Valencia.
- Archivar las fotos de forma local y privada.
- Catalogar cada publicacion con sus coordenadas GPS.
- Conservar un registro visual de elementos patrimoniales que pueden desaparecer o deteriorarse.

## Entorno Y Despliegue

- **Proximo hito operativo:** redesplegar el contenido actual de `develop` con miniaturas WebP, loader de subida y Hero responsive corregido. El primer despliegue ya fue confirmado por el usuario; no consta aun la instalacion de esta ultima entrega.
- **Servidor de produccion:** Raspberry Pi como servidor domestico gestionado con Portainer.
- **Acceso y seguridad:** uso privado y local a traves de VPN con Wireguard.
- **Almacenamiento de fotos:** sistema de archivos local en un disco duro SSD conectado a la Raspberry Pi, mapeado mediante un volumen fisico de Docker.
- **Directorio configurable de fotos:** la app usara `PHOTO_STORAGE_DIR` absoluto para escribir las imagenes en el volumen local; si no se configura, en desarrollo usara `uploads/`.
- **Despliegue LAN/VPN:** `docker-compose.yml` usa solo PostgreSQL 16 y la app en `http://192.168.1.10:3001`, con bind mounts `/srv/taulellari/postgres_data` y `/srv/taulellari/photos`. El stack fija `SESSION_COOKIE_SECURE=false` para sesiones HTTP; fuera del stack se conserva `Secure` por defecto en produccion. Procedimiento en `DEPLOYMENT.md`.
- **Restriccion de infraestructura:** no se usan servicios en la nube para imagenes como S3, Cloudinary u otros equivalentes.
- **Base de datos:** PostgreSQL independiente corriendo en su propio contenedor Docker junto a la app.
- **Desarrollo local en Windows:** durante `npm run dev`, si `NODE_ENV` es `development`, la app usa SQLite local en `dev.db` mediante Drizzle para probar login, publicaciones y galeria sin levantar PostgreSQL.

## Stack Tecnologico

- **Directorio de aplicacion:** `src_app/`.
- **Framework:** Next.js con App Router y TypeScript.
- **Arquitectura:** fullstack dentro de Next.js.
- **Estilos:** CSS Modules (`.module.css`).
- **Enfoque CSS:** mobile-first.
- **Diseño:** interfaz visual potente, con protagonismo absoluto de las imagenes.
- **ORM:** Drizzle ORM para interactuar con PostgreSQL.
- **Iconos:** `lucide-react` como libreria de iconos React tree-shakeable.
- **Base de datos de desarrollo:** Drizzle tambien define un schema SQLite paralelo para `dev.db`; esta base es temporal y no sustituye PostgreSQL en produccion.
- **Testing:** Vitest para pruebas de componentes y logica backend.
- **Internacionalizacion:** `i18next` y `react-i18next` con recursos JSON cargados de forma estatica.
- **Movimiento:** GSAP y `@gsap/react` para animaciones cineticas que necesitan responder al scroll; Lenis suaviza el desplazamiento global y comparte el ticker de GSAP; los efectos continuos sencillos permanecen en CSS.

## Idioma E Internacionalizacion

- **Idiomas disponibles:** valenciano de Valencia (`val`) y castellano (`es`). El valenciano sigue siendo el idioma predeterminado.
- **Catalogos:** todo el copy visible y accesible vive en `src_app/src/translations/val.json` y `src_app/src/translations/es.json`. Las claves cubren navegacion, formularios, placeholders, estados, confirmaciones, validaciones, errores, metadata, mapa y etiquetas `aria`/`title`.
- **Variante valenciana:** el catalogo `val` prioriza las formas propias del valenciano de Valencia frente a variantes orientales. Las futuras incorporaciones deben actualizar ambos JSON y mantener paridad de claves.
- **Renderizado:** el layout obtiene el idioma desde `taulellari_preferences`, crea una instancia i18next aislada y renderiza el mismo idioma en servidor y cliente. La preferencia se conserva durante un ano y el proveedor cliente resincroniza los catalogos cuando cambian durante Fast Refresh.
- **Idioma del documento:** `val` se publica como `lang="ca-ES-valencia"` y `es` como `lang="es-ES"`. Las fechas y la metadata usan el locale activo.
- **Selector:** la Navbar muestra el codigo activo `val` o `es` en un control circular de `42px`, equivalente al boton de tema y con tipografia compacta. Al pulsarlo cambia el catalogo, actualiza las preferencias, sincroniza `html.lang` y refresca el contenido de servidor.
- **Geocodificacion:** Mapbox recibe `language=ca` para `val` y `language=es` para castellano. El proveedor no ofrece un codigo separado para la variante valenciana; las etiquetas del mapa base CARTO siguen dependiendo del proveedor externo.
- **Errores traducibles:** las APIs y validaciones devuelven codigos estables, no frases. `AppShell` transforma esos codigos en claves i18n para que un mensaje visible cambie de idioma junto con la interfaz.
- **Excepcion valenciana:** el acceso anonimo conserva deliberadamente `Log in` en `val`; el catalogo castellano muestra `Entrar`.
- **Contratos tecnicos:** los identificadores internos, campos de API y nombres de base de datos existentes, como `publicaciones`, `titulo` o `direccionTexto`, no se traducen. Tampoco se modifica contenido de usuarios ni direcciones externas.
- **Cobertura:** Vitest comprueba el cambio en caliente, cookie, `html.lang`, plurales, fallback y paridad entre catalogos.

## Estado Actual

El MVP esta completado y el primer despliegue en Raspberry/Portainer fue confirmado por el usuario. Las mejoras de `feature/v1.1-gsap` ya estan integradas en `develop`. La entrega actual anade originales con miniaturas WebP persistentes, loader durante subida/procesamiento y una correccion del Hero para textos largos en castellano. El codigo esta validado localmente; el redespliegue se realiza construyendo una imagen ARM64 etiquetada por commit y actualizando `TAULELLARI_IMAGE` en Portainer, segun `DEPLOYMENT.md`.

## Gestion De Usuarios: Fase 1.5

- **Acceso:** autenticacion real con email y contrasena.
- **Registro:** el usuario debe tener email, nombre, apellidos y contrasena.
- **Contrasenas:** almacenamiento siempre encriptado mediante hash seguro; nunca se guardan contrasenas en texto plano.
- **Sesion:** `taulellari_session` es una cookie HTTP-only firmada en servidor mediante `AUTH_SECRET`; nunca se mezcla con preferencias accesibles desde JavaScript. El usuario inicial se resuelve en servidor antes de renderizar la pagina.
- **CRUD de usuarios:** crear, leer, actualizar y borrar usuarios desde flujos protegidos.
- **Perfil:** cada usuario autenticado tendra una vista de perfil con sus publicaciones y opciones para editar o borrar sus fotos.
- **Rol inicial:** el usuario autenticado puede subir, editar y borrar sus propias publicaciones.
- **Borrado de cuenta:** al eliminar un usuario, sus publicaciones se eliminan por cascade y la app limpia las fotos locales asociadas.

## Modelo De Datos Base

### Usuarios

- `id`
- `email` unico
- `nombre`
- `apellidos`
- `password_hash`
- `creado_en`

### Publicaciones

- `id`
- `titulo`
- `descripcion`, opcional, maximo 120 caracteres
- `latitud`
- `longitud`
- `usuario_id`, relacion con usuarios
- `creado_en`

### Fotos De Publicacion

- `id`
- `publicacion_id`, relacion con publicaciones
- `ruta_local`
- `orden`
- `creado_en`
- Una publicacion puede tener cualquier numero de fotos.

## Geolocalizacion

- **Estrategia de ubicacion:** se implemento un input de autocompletado utilizando la API de Mapbox.
- **Configuracion:** el token de Mapbox se cargara desde `MAPBOX_ACCESS_TOKEN` y no debe versionarse en el repositorio.
- **Precision:** el buscador debe permitir filtrar y autocompletar calles e incluir numeros de portal especificos para seleccionar domicilios exactos.
- **Comportamiento UI:** el buscador debe sugerir direcciones desde la primera letra de forma fluida en una lista flotante debajo del input.
- **Etiquetas Mapbox:** se usa `full_address` como etiqueta completa cuando existe, evitando repetir codigo postal, municipio, provincia y pais al concatenar `place_formatted`.
- **Acceso al buscador:** `/api/addresses` es publico para que el HERO pueda mostrar sugerencias a visitantes, manteniendo el token de Mapbox solo en servidor.
- **Datos a guardar:** al seleccionar la direccion, se extraeran y guardaran la latitud y longitud exactas en la tabla `publicaciones`.
- **Formulario de subida:** el selector de direccion evita reabrir sugerencias tras una seleccion valida y su desplegable usa la altura visible disponible antes de activar scroll interno.
- **Fotos multiples:** todos los archivos seleccionados se guardan y se mantienen agrupados bajo la misma publicacion y sus metadatos comunes.
- **Visualizacion cartografica:** OpenLayers y `ol-mapbox-style` muestran las publicaciones geolocalizadas sobre los mapas vectoriales de CARTO, con una adaptacion intensa de la paleta crema, azul y ocre en modo claro y oscuro, centrada inicialmente en la Comunitat Valenciana.
- **Configuracion cartografica:** `CARTO_API_KEY` se lee en servidor y se entrega al mapa cliente en tiempo de ejecucion; la clave queda visible en las peticiones cartograficas como exige la integracion web de CARTO, pero nunca se versiona en el repositorio.
- **Estilos y localizacion cartografica:** Voyager sirve de estructura clara y Dark Matter de estructura oscura; colores, carreteras, agua, edificios, limites y etiquetas se transforman en cliente, y los nombres priorizan catalan o castellano segun el idioma activo.
- **Cambio de tema cartografico:** cada combinacion de tema e idioma usa un identificador y una capa vectorial propios para aislar las caches de `ol-mapbox-style`; la capa alternativa se precarga y el selector sustituye la capa base sin reconstruir el mapa ni conservar colores del tema anterior.
- **Marcadores y clusters:** los marcadores individuales usan una miniatura circular de la foto principal y muestran el total de fotos cuando corresponde; `ol/source/Cluster` agrupa puntos cercanos o con coordenadas identicas, indicando el total de imagenes con el color terciario. La capa de publicaciones invalida sus estilos al terminar cada miniatura y al cambiar de tema, de modo que imagenes y bordes se actualizan sin mover ni ampliar el mapa.
- **Interaccion cartografica:** los marcadores siguen la busqueda y el alcance de publicaciones, abren el detalle existente al pulsarlos y los clusters de coordenadas distintas hacen zoom progresivo. El control `LocateFixed` restablece la vista inicial de la Comunitat Valenciana.

## Decisiones De Producto Y Diseno

- La app es principalmente fotografica y patrimonial.
- La interfaz debe dar prioridad a las imagenes por encima de los controles secundarios.
- Las transiciones deben ser limpias y discretas.
- La carga de imagenes debe estar optimizada para uso movil.
- **Miniaturas persistentes:** `sharp` conserva el original y genera un WebP de ancho maximo 500px, calidad 80 y orientacion EXIF corregida, con sufijo `_thumb.webp`. Galeria, perfil, tira del detalle y fuente de los marcadores del mapa solicitan `?variant=thumb`; solo la foto activa del detalle usa el original. Las fotos antiguas se convierten bajo demanda con escritura atomica y generacion serializada. Ambas variantes se borran juntas y usan cache de un ano; si falla la conversion se sirve el original sin cachear el fallback. No requiere migracion de BD. Detalles de Docker ARM64 y formatos en `DEPLOYMENT.md`.
- El uso principal sera en la calle mientras se pasea por Valencia.
- La subida de fotos desde el movil debe ser rapida y sencilla.
- La obtencion de coordenadas debe sentirse nativa, directa y sin friccion, priorizando la seleccion precisa de direccion con numero de portal mediante Mapbox.
- **Navegacion SPA con modales:** toda la experiencia principal ocurre en la raiz (`page.tsx`). Login, registro y formulario de subida mediante boton `+` se abren en modales que ocupan casi toda la pantalla en movil.
- **Cierre de modales:** los modales usan el icono `X` de Lucide con etiqueta accesible en lugar de texto visible.
- **Modal responsive de detalle:** el detalle de una foto limita su altura al viewport y usa scroll interno para mantener la informacion y acciones accesibles en tablet y movil.
- **Hero inicial:** la home comienza con una seccion HERO a pantalla completa (`100vh`), imagen fotografica de fondo, panel central con efecto glass y scroll hacia la galeria.
- **Fondo animado del Hero:** la imagen se repite en una cinta vertical de cuatro paneles que avanza de arriba abajo en un ciclo lineal de `100s`. Los paneles alternos se reflejan verticalmente para ocultar el corte entre repeticiones; la capa es decorativa, no captura eventos y detiene su animacion cuando el usuario activa `prefers-reduced-motion`.
- **Hero responsive:** hasta `1100px` las acciones se apilan verticalmente y el boton de subida centra su icono y texto; hasta `860px` el panel ocupa al menos el `50svh` y centra su contenido. El titulo usa `clamp(2rem, 22cqi, 6rem)` segun el ancho interior del panel; la columna `minmax(0, 1fr)` y los controles limitados al 100% evitan que las palabras largas en castellano ensanchen o recorten titulo, etiqueta y botones. La misma regla se aplica a ambos idiomas.
- **Hero cinetico 1.1:** el panel glass ocupa el 80% del ancho anterior, con un maximo de `896px`, y usa GSAP con `ScrollTrigger.getVelocity()` para aplicar un `skewY` vertical limitado entre `-10deg` y `10deg`. El efecto vuelve suavemente a reposo, limpia triggers y tweens al desmontarse y no se activa con `prefers-reduced-motion`.
- **Scroll suavizado 1.1:** `SmoothScrollProvider` monta una instancia global de Lenis sin selector de activacion, interpola la rueda con `lerp: 0.09`, suaviza los enlaces internos y actualiza ScrollTrigger desde el ticker de GSAP. Lenis respeta en directo `prefers-reduced-motion`; los modales usan scroll nativo para no interferir con su contenido interno.
- **Cambio de vista estable 1.1:** al alternar entre galeria y mapa se conserva el `scrollY` absoluto. La vista saliente reserva altura antes del cambio, Lenis se redimensiona y restaura la posicion antes de pintar, y la reserva se elimina cuando la nueva altura natural ya puede sostener el viewport. El contenido intercambiable desactiva el anclaje automatico del navegador para evitar correcciones enfrentadas.
- **Footer de creditos 1.1:** el final de la galeria o mapa muestra de forma sutil `Vicent Ferrer Montañana © 2026`. El credito entra desde abajo durante el ultimo tramo de scroll y revierte progresivamente su opacidad y desplazamiento al subir mediante GSAP; ScrollTrigger recalcula su posicion cuando cambia la altura de la vista y el footer permanece estatico con movimiento reducido.
- **Loader de archivo 1.1:** el espacio estable de galeria o mapa muestra un mosaico 3x3 animado con rotacion y pulsos GSAP durante la peticion inicial, hasta que la primera imagen esta disponible y durante el primer render de OpenLayers. No bloquea el Hero, usa la paleta activa, dispone de copy accesible en ambos idiomas, respeta movimiento reducido y cuenta con limites de espera para no quedar activo indefinidamente.
- **Navegacion interna:** los enlaces a secciones como `#hero` y `#galeria` usan scroll suave, respetando `prefers-reduced-motion`.
- **Ancla de galeria:** la seccion `#galeria` reserva en su parte superior un espacio de `64px`, equivalente a la altura de la Navbar fija, mas su separacion visual habitual. El espacio deja ver el fondo real de la pagina para evitar cambios de tono y que el encabezado quede oculto al usar `Accedeix`.
- **Galeria publica:** la galeria muestra publicamente solo fotos.
- **Tarjetas de galeria:** las tarjetas muestran solo la imagen; al pasar el cursor o enfocar una imagen con titulo, aparece un overlay oscuro con el titulo.
- **Layout de galeria:** las imagenes se muestran en columnas masonry responsive, conservando su proporcion natural; usa cuatro columnas en desktop y dos en tablet y mobile.
- **Alcance de galeria:** el toggle permite mostrar todas las publicaciones o filtrar solo las del usuario autenticado; por defecto muestra todas y vuelve a ese alcance cuando no existe una sesion valida.
- **Controles de galeria:** en escritorio, los selectores de alcance y vista usan solo iconos Lucide accesibles (`Users`, `UserRound`, `Images` y `MapPinned`) y se situan en el extremo derecho de la fila del buscador. Hasta `600px`, el buscador ocupa todo el ancho y deja `16px` antes de una segunda fila con dos bloques iguales: la opcion activa muestra icono y texto, mientras la inactiva conserva solo el icono.
- **Detalle de fotos multiples:** el modal conserva miniaturas y añade flechas no circulares para navegar por las fotos del mismo grupo, comenzando por la imagen seleccionada.
- **Borrado de fotos:** se elimina solo la foto actual con confirmacion; las fotos de un grupo explican que se conservaran las demas, mientras una publicacion con una unica foto usa una pregunta breve. Si era la ultima, tambien se elimina la publicacion y sus metadatos.
- **Datos privados:** descripcion, coordenadas y metadatos sensibles se muestran solo a usuarios logeados.
- **Perfil tipo Instagram:** el perfil de usuario muestra un grid pequeno de sus fotos y permite editar o borrar publicaciones propias.
- **Perfil refinado:** el modal muestra identidad centrada, campos etiquetados, archivo personal con todas las fotos y borrado individual desde cada miniatura mediante `Trash2` y confirmacion. En smartphone crece segun la cantidad de imagenes, permite recorrer todo su contenido y reparte por igual el ancho de las acciones de cerrar sesion y borrar usuario.
- **Identidad visual:** paleta inspirada en Manises y boton de modo claro/oscuro en la Navbar.
- **Selector de tema:** la Navbar usa `Sun` en modo claro y `Moon` en modo oscuro. En tablet, el texto visible indica el estado actual (`Mode clar` o `Mode fosc`), mientras la etiqueta accesible describe la accion disponible. El modo oscuro es el estado predeterminado.
- **Estado centralizado:** `AppStateProvider` mantiene el usuario autenticado, idioma, tema, vista de galeria o mapa y alcance de publicaciones. Las cuatro preferencias no sensibles se validan y persisten durante un ano en la cookie `taulellari_preferences`; la antigua `taulellari_locale` solo se lee como migracion y se elimina al inicializar el cliente.
- **Navegacion responsive:** hasta `1100px`, la Navbar sustituye las acciones de escritorio por un boton hamburguesa a la derecha. Tema, idioma y perfil o acceso se reparten por igual la primera fila en tres columnas; la subida ocupa toda la segunda fila. En smartphone se ocultan las etiquetas secundarias de tema y perfil para evitar desbordamientos.
- **Alineacion de iconos:** los controles de tema y subida usan contenedores centrados y el icono `Plus` de Lucide para mantener una alineacion visual consistente.
- **Formulario de subida refinado:** descripcion opcional limitada como el titulo, selector de imagenes personalizado con icono de subida y estados visuales compatibles con modo claro/oscuro.
- **Seleccion de fotos movil:** el input nativo acepta multiples imagenes sin `capture` y cubre el area del selector de forma transparente para recibir directamente el toque. Cancelar conserva la seleccion anterior; una nueva seleccion la sustituye. La interfaz de galeria/archivos concreta depende de Chrome y Android.
- **Loader de subida:** al guardar se muestra el mosaico de `TileLoader` con texto propio en ambos idiomas hasta completar la subida, procesamiento y refresco de galeria. El formulario queda oculto y el cierre deshabilitado durante la espera. Si falla la peticion, se retira el loader y se recuperan los campos y fotos seleccionados para reintentar.
- **Subida sin limite fijo:** el selector acepta cualquier numero de imagenes compatibles; el limite practico queda condicionado por tamano, almacenamiento y recursos del servidor.
- **Iconografia:** los iconos nuevos deben importarse desde `lucide-react`; el selector de imagenes usa el componente `Upload`.

## Proximos Refinamientos Posibles

- Definir uso consistente de iconos para acciones como subir, buscar, editar, borrar, usuario y tema.

## Estado De Verificacion

- `npm run db:dev:init` correcto.
- `npm run lint` correcto.
- Suites de Vitest: 48 tests backend y 31 frontend (79 en total), incluidos arranque con migraciones PostgreSQL, cookies HTTP/HTTPS, seleccion/cancelacion de fotos, generacion WebP real, cache/fallback, limpieza de originales y miniaturas y loader de subida ante exito y errores HTTP/red/respuesta invalida.
- `npm run build` correcto.
- Hero comprobado con CSS y fuentes reales en un layout aislado de Chromium, en castellano y valenciano, a 320, 360, 375, 390, 414, 600, 768, 860, 861, 1024, 1100 y 1440px. Build correcto tras el ajuste CSS.
- Rama de trabajo y entrega: `develop`; `feature/v1.1-gsap` es la rama historica de las mejoras de movimiento ya integradas.

## Restricciones Importantes

- La app es privada, no publica.
- El acceso previsto es mediante VPN, no exposicion publica directa.
- Las fotos viven en almacenamiento local, no en la nube.
- PostgreSQL corre como contenedor independiente.
- La Raspberry Pi y el SSD local condicionan las decisiones de rendimiento, almacenamiento y despliegue.
