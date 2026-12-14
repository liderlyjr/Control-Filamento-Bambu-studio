# Nuum Lab · Control de Filamento

**Gestiona tu inventario de filamentos, controla el consumo y conecta tu impresora Bambu Lab con AMS.**

Nuum Lab desarrolla y mantiene esta aplicación independiente para usuarios de impresión 3D. No está afiliada, respaldada ni patrocinada por Bambu Lab.

## Funciones

- **Inventario de bobinas:** gramos restantes, porcentaje, marca, material, color y temperaturas recomendadas.
- **Bobinas abiertas o precintadas:** controla el estado de cada bobina.
- **AMS en directo:** consulta por red local el tipo de filamento, color y porcentaje restante de las ranuras compatibles.
- **Detección de impresora:** busca la impresora en la red local y ayuda a completar la IP y el número de serie.
- **Catálogo de filamentos multifuente:** une Open Filament Database y SpoolmanDB en un único catálogo local (marcas, gamas, colores con HEX, temperaturas, diámetros y referencias). Si una fuente falla, la otra sigue actualizándose y se conserva la copia guardada; también puedes guardar colores personalizados.
- **Perfiles de Bambu Studio:** consulta datos de temperatura de perfiles locales.
- **Historial de Bambu Cloud:** importa impresiones anteriores y revisa el consumo antes de descontarlo del inventario.
- **Impresiones multicolor:** descuenta el consumo de cada filamento de su bobina correspondiente.
- **MakerWorld:** busca modelos y compara los colores necesarios con los filamentos de tu inventario.
- **Interfaz:** español e inglés.

## Instalación y desarrollo

Requiere [Node.js 20 o superior](https://nodejs.org/).

```bash
npm install
npm run dev
```

Para generar la aplicación de Windows:

```bash
npm run build
npm run package
```

Los instaladores se generan en la carpeta `dist/`.

## Conectar la impresora por LAN

1. En la pantalla de la impresora, abre **Ajustes → WLAN → LAN Only Mode** y consulta el código de acceso.
2. En esa misma pantalla encontrarás la IP y el número de serie.
3. En la aplicación, abre **Ajustes → Buscar** o introduce los datos manualmente.
4. Pulsa **Guardar y conectar**. El ordenador y la impresora deben estar en la misma red local.

## Bambu Cloud

Desde **Ajustes**, inicia sesión en Bambu Cloud para importar el historial de impresión. La aplicación conserva localmente el token de sesión; la contraseña no se guarda en el dispositivo.

## Datos y privacidad

Los datos de inventario se guardan localmente en `%APPDATA%/bambulab-filament-control/filament-data.json`. La aplicación no está afiliada a Bambu Lab y utiliza los servicios de Bambu Cloud y MakerWorld cuando el usuario decide conectarse a ellos.

## Licencia y datos de terceros

© 2026 Nuum Lab. Todos los derechos reservados (ver `LICENSE`).

El catálogo usa datos de **Open Filament Database** (SimplyPrint, licencia MIT) y de **SpoolmanDB** (© 2024 Donkie, licencia MIT). La aplicación muestra estas atribuciones en la pantalla del catálogo y deben mantenerse.

## Tecnologías

Electron · Vite · React · TypeScript · Tailwind CSS · MQTT
