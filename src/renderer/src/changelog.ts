/** Novedades que se enseñan dentro de la app (lo más nuevo primero). */
export interface Release {
  version: string
  date: string
  title: string
  items: string[]
}

export const RELEASES: Release[] = [
  {
    version: '0.3.1',
    date: '2026-12-18',
    title: 'El AMS respeta tu inventario',
    items: [
      'El AMS ya no pone una bobina usada a 1000 g: si la impresora no sabe cuánto queda (100 %), manda lo que dice tu inventario.',
      'Las bobinas Bambu se reconocen aunque las metas giradas (el AMS lee el chip de la otra cara), en vez de salir como bobina nueva.',
      'Si tienes una bobina abierta y otra precintada del mismo color, el AMS se queda con la abierta.'
    ]
  },
  {
    version: '0.3.0',
    date: '2026-12-15',
    title: 'Más cómodo y a tu gusto',
    items: [
      'Buscador global (Ctrl+K): bobinas, páginas y acciones en un sitio.',
      'Etiquetas imprimibles por bobina con QR y el logo de Nuum.',
      'Asistente de configuración en 3 pasos para un PC nuevo.',
      'Inventario: el orden, la vista y los filtros se recuerdan, y puedes filtrar por color.',
      'Colores del catálogo: las bobinas reconocidas llevan una marca verde y se pintan con el color exacto del fabricante.',
      'Colores de la app a elegir (vino, azul, verde, naranja, grafito).',
      'La web del móvil estrena el diseño nuevo.',
      'Esta lista de novedades.'
    ]
  },
  {
    version: '0.2.0',
    date: '2026-12-15',
    title: 'Aspecto nuevo',
    items: [
      'Logo de Nuum en el icono y bienvenida corta.',
      'Panel con cuatro cifras grandes e impresión en directo con progreso, hora de fin y gramos gastados.',
      'Gráficos con anillo y barras animadas, bobinas con etiqueta y avisos flotantes.'
    ]
  },
  {
    version: '0.1.0',
    date: '2026-12-15',
    title: 'Estadísticas, modo oscuro y exportar',
    items: [
      'Página de estadísticas con gasto por mes y previsión por color.',
      'Modo claro/oscuro y atajos de teclado.',
      'Exportar a Excel y PDF; precios para la calculadora de pedidos.'
    ]
  },
  {
    version: '0.0.9',
    date: '2026-12-15',
    title: 'Antes de imprimir',
    items: ['Comprobación de gramos del 3MF, descuento automático al terminar, coste por pieza, lista de compra, copias de seguridad y web móvil editable.']
  }
]
