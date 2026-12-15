// Familia de color de un hex, para filtrar el inventario («rojos», «azules»…).
export const COLOR_FAMILIES = ['black', 'white', 'gray', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'brown', 'beige'] as const
export type ColorFamily = (typeof COLOR_FAMILIES)[number]

export function colorFamily(hex?: string): ColorFamily {
  const m = /^#?([0-9a-f]{6})/i.exec(hex ?? '')
  if (!m) return 'gray'
  const n = parseInt(m[1], 16)
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  const l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (d) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h = (h * 60 + 360) % 360
  }
  if (l < 0.13) return 'black'
  if (l > 0.93 && s < 0.4) return 'white'
  if (s < 0.14) return l < 0.3 ? 'black' : l > 0.85 ? 'white' : 'gray'
  if (h < 15 || h >= 345) return l > 0.7 ? 'pink' : 'red'
  if (h < 40) return l < 0.42 || s < 0.45 ? 'brown' : l > 0.72 ? 'beige' : 'orange'
  if (h < 65) return l > 0.8 && s < 0.75 ? 'beige' : 'yellow'
  if (h < 170) return 'green'
  if (h < 260) return 'blue'
  if (h < 300) return 'purple'
  return 'pink'
}
