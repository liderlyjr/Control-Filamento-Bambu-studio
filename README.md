# Bambu Filament Control — Español

**Inventario de filamentos y seguimiento del consumo para impresoras 3D Bambu Lab + AMS.**

> **No está afiliada a Bambu Lab.** Es una herramienta comunitaria independiente y de código abierto. Esta adaptación traduce la interfaz al español y mantiene la atribución y la licencia MIT del proyecto original.

## Funciones

- **Inventario de bobinas:** gramos restantes, porcentaje, marca, material, color y temperaturas recomendadas.
- **Bobinas abiertas o precintadas:** marca las bobinas abiertas y vuelve a precintarlas cuando corresponda.
- **AMS en directo:** lee por red local el tipo de filamento, color y porcentaje restante de las ranuras compatibles.
- **Detección de impresora:** busca la impresora en la red local y ayuda a completar la IP y el número de serie.
- **Catálogo de filamentos:** colores y temperaturas recomendadas de distintas marcas; puedes añadir bobinas al inventario.
- **Perfiles de Bambu Studio:** lee perfiles locales para consultar datos de temperatura.
- **Historial de Bambu Cloud:** importa impresiones anteriores, con gramos, filamento e imagen de portada, y permite revisar los datos antes de descontarlos.
- **Impresiones multicolor:** permite descontar el consumo de cada filamento de su bobina correspondiente.
- **MakerWorld:** busca modelos y compara los colores necesarios con los filamentos de tu inventario.
- **Interfaz en español:** español, inglés y turco seleccionables desde Ajustes.

## Instalación en Windows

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

## Qué hace y qué no hace

- Gestiona el inventario de filamento y su consumo.
- Lee datos compatibles del AMS y el historial de impresión de Bambu Cloud.
- No es un laminador y no inicia ni detiene impresiones.
- No está afiliada a Bambu Lab.

Los datos de inventario se guardan localmente en `%APPDATA%/bambulab-filament-control/filament-data.json`.

## Proyecto original y atribución

Esta versión está basada en **Bambu Filament Control**, creado por **Batuhan Yiğit**:

- Proyecto original: https://github.com/BatuhanYigit/bambulab-filament-control
- Licencia: MIT (consulta el archivo `LICENSE`).

Se conserva el aviso de copyright y la licencia del autor original. Esta adaptación no implica que el autor original respalde ni mantenga esta versión traducida.

## Tecnologías

Electron · Vite · React · TypeScript · Tailwind CSS · MQTT
