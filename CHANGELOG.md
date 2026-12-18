# Changelog

## [0.3.1] - 2026-12-18

### Corregido
- El AMS ya no pone una bobina usada a 1000 g: si la impresora no sabe cuánto queda (100 %), manda lo que dice tu inventario.
- Las bobinas Bambu se reconocen aunque las metas giradas (el AMS lee el chip de la otra cara), en vez de salir como bobina nueva.
- Si tienes una bobina abierta y otra precintada del mismo color, el AMS se queda con la abierta.

## [0.3.0] - 2026-12-15

### Añadido
- **Buscador global** (Ctrl+K): bobinas, impresiones, páginas y acciones.
- **Etiquetas imprimibles** por bobina (PDF) con QR, logo de Nuum, marca, material, color y peso.
- **Asistente de configuración** en 3 pasos (carpeta, sesión de Bambu, listo) para un PC nuevo; se puede repetir en Ajustes → Ayuda.
- **Novedades** dentro de la app: se abren una vez tras actualizar y en Ajustes → Ayuda.
- **Colores de la app** a elegir: vino, azul, verde, naranja y grafito (con modo claro y oscuro).
- Inventario: la vista (rejilla/lista), el orden y los filtros se recuerdan, y hay filtro por color.
- Las bobinas reconocidas en el catálogo se pintan con el color exacto del fabricante y llevan una marca verde.
- La web del móvil estrena el diseño nuevo.

## [0.2.0] - 2026-12-15

### Cambiado (aspecto)
- **Logo de Nuum** en el icono de la app (el icono antiguo era otro) y **pantalla de bienvenida** corta con el logo.
- **Panel**: cuatro cifras grandes arriba (gramos que quedan, valor del inventario, poco stock y gasto del mes) y el AMS en directo debajo.
- **Impresión en directo** nueva: anillo de progreso, tiempo que falta y a qué hora termina, gramos gastados (con el 3MF comprobado), temperaturas y la bobina en uso con lo que le quedará.
- **Estadísticas**: anillo por material, barras que crecen con animación y colores de marca.
- **Bobinas**: carrete con brillo y agujeros, que se vacía según los gramos, y una etiqueta con marca y color.
- **Avisos flotantes** en lugar de ventanas: las preguntas de borrar y las exportaciones salen como aviso abajo a la derecha.
- Estados vacíos cuidados, esqueletos mientras carga, transiciones entre páginas, sombras y foco coherentes.
- Respeta «reducir movimiento» del sistema.

## [0.1.0] - 2026-12-15

### Añadido
- **Estadísticas** (página nueva): gramos y euros por mes de los últimos 12 meses, material más usado, cuánto dura cada bobina y previsión por color.
- **Previsión por color**: según lo que gastas, cuánto aguanta cada filamento («te quedan unos 3 meses a tu ritmo»), también en la lista de compra del Panel.
- **Modo claro y oscuro** (Ajustes → Apariencia: automático, claro u oscuro). El claro es el beige de siempre.
- **Atajos de teclado**: Alt+1…7 para cambiar de página, Ctrl+O comprobar un 3MF, Ctrl+N nueva bobina, Ctrl+Shift+D claro/oscuro y «?» para ver la lista.
- **Exportar a Excel y PDF** (Ajustes → Exportar): inventario, impresiones con su coste, gasto por mes y previsión.
- **Precios para la calculadora**: junto al inventario se guarda `nuum-materiales.json` con el precio por kilo de cada material (media de tus bobinas con precio) para que la calculadora de pedidos lo use.

## [0.0.9] - 2026-12-15

### Cambiado
- Panel: «Antes de imprimir» y «Lista de compra» van debajo del AMS en directo.

## [0.0.8] - 2026-12-15

### Añadido
- **Antes de imprimir**: en el Panel arrastra el 3MF (o G-code) y te dice, bobina por bobina, si los gramos llegan, cuánto quedará y qué pieza cuesta. Si el proyecto está laminado usa los gramos exactos de Bambu Studio; si no, una estimación del modelo. Propone otra bobina del mismo filamento si la del AMS no llega.
- **Aviso al empezar a imprimir**: al arrancar una impresión se comprueban las bobinas (con el 3MF comprobado o con Bambu Cloud) y, si alguna no llega, sale un aviso para poder pausar y cambiarla.
- **Descuento automático al terminar**: cuando la impresora termina (o se cancela) se descuentan solos los gramos de cada bobina, por la ranura del AMS que indica Bambu Cloud. Una impresión cancelada solo descuenta lo impreso. Sin Bambu Cloud se usa el 3MF comprobado.
- **Poco filamento y lista de compra**: umbral de aviso por defecto 150 g (configurable), notificación al cruzarlo y lista de compra en el Panel que distingue lo que hay que comprar de lo que ya tiene repuesto.
- **Coste real por pieza**: cada bobina puede llevar su precio; cada impresión del historial muestra su coste, y se suma el total y el del mes. Las bobinas sin precio usan un precio por defecto (€/kg) y se marcan como aproximado.
- **Copias de seguridad**: una copia diaria del inventario en `copias-seguridad` junto al archivo de Drive (30 días), restaurables desde Ajustes con deshacer.
- **Conflictos entre PCs**: si los dos PCs cambian la misma bobina a la vez, se avisa, se queda la versión más reciente y la otra se guarda en una copia «Conflicto». Si los dos PCs descuentan la misma impresión de Bambu Cloud, queda una sola.
- **Web móvil editable** (artifact «Nuum Lab · Filamento»): desde el móvil puedes ajustar los gramos de una bobina o añadir una bobina nueva. Se guardan como archivos `nuum-movil-*.json` junto al inventario en Drive y la app de escritorio los aplica sola cada pocos segundos (si en el PC se tocó esa bobina después, manda el PC).
- `npm run check:print`: pruebas de lectura de 3MF/G-code, avisos, descuento, coste, lista de compra y conflictos.

### Cambiado
- El umbral de poco stock pasa de 100 g a 150 g (si no lo habías cambiado).
- Al importar impresiones de Bambu Cloud se usa la ranura del AMS para elegir la bobina.

## [0.0.7] - 2026-12-14

### Añadido
- Inventario por usuario de Bambu: dentro de la carpeta compartida cada cuenta de Bambu tiene su propia subcarpeta (`<usuario>/nuum-filamento.json`). Al iniciar sesión con otra cuenta, la app usa la carpeta de esa cuenta y no mezcla inventarios. La sesión de Bambu y la impresora quedan guardadas en cada PC.
- Ajustes muestra qué usuario de Bambu está usando la carpeta compartida.
- Marcas al agregar bobinas y en el catálogo: primero las 5 más conocidas (Bambu Lab, Polymaker, eSun, Sunlu, Elegoo), luego las usadas recientemente (se rellenan solas) y después el resto de la A a la Z.

## [0.0.6] - 2026-12-14

### Añadido
- Inventario compartido entre PCs: en Ajustes eliges una carpeta sincronizada (p. ej. Google Drive) y los dos PCs ven y guardan el mismo inventario. Los cambios hechos a la vez se combinan sin perder datos, y cada PC guarda su propia copia.
- AMS automático: cada ranura se asocia sola a su bobina (por RFID, o por tipo y color), los gramos se actualizan con el RFID y las bobinas retiradas vuelven a la estantería. Si hay un filamento cargado que no está en el inventario, la ranura ofrece agregarlo.
- `npm run check:sync`: pruebas de la sincronización y del AMS.

### Cambiado
- Carretes: el hueco gastado se ve mucho más desde los primeros gramos.

## [0.0.5] - 2026-12-14

### Añadido
- Nueva imagen Nuum Lab: tema beige cálido con vino y coral.
- Inventario rediseñado: carrete gris claro con el filamento restante en su color, bolsa de vacío en las bobinas precintadas, gramos, total y porcentaje, temperaturas de boquilla y cama, ventilador y secado, y botones para usar, abrir, cargar en el AMS, precintar, ver el historial, editar y eliminar.
- Ranuras libres del AMS: se puede arrastrar una bobina hasta ellas.
- Catálogo: desplegable de marcas, buscador con sugerencias y filtro por material.
- Al importar impresiones de Bambu Cloud, si un filamento no está en el inventario la app pregunta si quieres añadirlo.
- `npm run audit:catalog`: auditoría del catálogo con datos reales de las dos fuentes.

### Corregido
- Si una fuente devuelve datos incompletos, se conserva la copia guardada.
- Ya no salen colores repetidos cuando una fuente pone el acabado delante del nombre («Matte Almond Yellow»).
- Gamas con acabado distinto (Glow, Sparkle, Silk, Matte…) ya no se mezclan.
- «eSUN 3D» y «eSun» son la misma marca.
- Un filamento que no está en el inventario ya no se descuenta de otra bobina parecida.

## [0.0.4] - 2026-12-14

### Añadido
- Catálogo multifuente: Open Filament Database + SpoolmanDB unificados en un único catálogo local.
- Estado por proveedor en la pantalla del catálogo (conectado, sin cambios o error), fecha de última sincronización, marcas, filamentos y colores de cada fuente, y error concreto de cada una.
- Referencia/SKU, diámetros, filamentos multicolor y origen de cada color.
- `npm run check:catalog`: pruebas del catálogo sin abrir la aplicación.

### Corregido
- «La fuente respondió, pero no se pudo reconocer su estructura»: la exportación de Open Filament Database es relacional (tablas brands/materials/filaments/variants/sizes) y la alternativa por marca usaba un endpoint sin colores.
- Las temperaturas de Open Filament Database se leen de los campos reales (min/max_print_temperature, min/max_bed_temperature).
- Si una fuente falla, la otra sigue actualizándose y se conserva la copia guardada; sin Internet el catálogo no se pierde.
- La comprobación de versión ya no descarga el manifiesto de 6 MB en cada inicio.

### Cambiado
- Licencia: el código pasa a ser propiedad de Nuum Lab (se retira la licencia MIT anterior con permiso de su autor). Se mantienen las atribuciones MIT de los datos de Open Filament Database y SpoolmanDB.

## [0.0.3] - 2026-12-14

### Changed
- Rebranded the application interface and desktop metadata as Nuum Lab · Control de Filamento.
- Removed the previous creator's name from visible application titles, update messages and About dialog.
- Updated Windows installer and portable executable names for Nuum Lab.
- Set the release workflow default to v0.0.3.

### Preserved
- Existing inventory, print history, settings, AMS and Bambu Cloud functionality.
- Required third-party MIT copyright and license notices.


All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/) and this project adheres to
[Semantic Versioning](https://semver.org/).

## [1.0.2] - 2026-06-14

### Added
- **Bambu Cloud connection mode** — connect through Bambu's cloud MQTT broker using your
  account, so the app works from any network without forcing the printer into LAN-only mode
  (no more losing phone/cloud control). Pick the printer from your bound devices; LAN mode
  is still available. Settings → Connection mode.

## [1.0.1] - 2026-06-14

### Fixed
- "Object has been destroyed" crash when closing the app (AMS state was sent to a
  destroyed window during shutdown).

### Changed
- Generalized wording: supports Bambu Lab printers with AMS, not just the X1 Carbon.

### Added
- `ROADMAP.md` with planned features (incl. LAN-only vs phone control, MakerWorld
  project finder by owned filament colors).

## [1.0.0] - 2026-06-14

### Added
- Filament inventory with remaining grams + percentage bars.
- Live AMS status over LAN/MQTT, with RFID remaining-amount sync.
- Network printer discovery (SSDP + port scan) to auto-detect the printer IP.
- Built-in filament catalog (Bambu Lab, eSun, Polymaker, SUNLU, Porima) with real
  color hex codes and recommended temperatures.
- Bambu Studio profile reader for temperature data.
- Bambu Cloud integration: import past prints (grams, filament, cover image) with a
  review step, multi-color per-filament deduction, and editable records.
- Sealed (vacuum-bag) vs opened spool visuals, click-to-open with confirmation and re-seal.
- Live print status on the dashboard (state, progress, layer, temperatures, active filament).
- AMS slot percentages synced to your inventory when RFID isn't reporting (RGB color/type matching).
- RFID on/off toggle for users without RFID-tagged spools.
- Inventory sorting (remaining low→high default, high→low, name, recently updated).
- First-launch onboarding tour with progress, Next/Back and Skip (replayable from Settings).
- Bilingual UI (Turkish / English).
- Windows installer + portable build via electron-builder and GitHub Actions.
