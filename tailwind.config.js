/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Tema crema Nuum Lab: fondos crema y acento vino.
        // "ink" son las superficies (de más oscura a más clara se invierte respecto al tema oscuro).
        ink: {
          900: 'rgb(var(--c-ink-900) / <alpha-value>)',
          850: 'rgb(var(--c-ink-850) / <alpha-value>)',
          800: 'rgb(var(--c-ink-800) / <alpha-value>)',
          750: 'rgb(var(--c-ink-750) / <alpha-value>)',
          700: 'rgb(var(--c-ink-700) / <alpha-value>)',
          600: 'rgb(var(--c-ink-600) / <alpha-value>)',
          500: 'rgb(var(--c-ink-500) / <alpha-value>)'
        },
        // Acento principal (se mantiene el nombre "bambu" para no tocar cada componente).
        bambu: {
          DEFAULT: 'rgb(var(--c-bambu) / <alpha-value>)',
          light: 'rgb(var(--c-bambu-light) / <alpha-value>)',
          dark: 'rgb(var(--c-bambu-dark) / <alpha-value>)',
          glow: 'rgb(var(--c-bambu) / 0.2)'
        },
        // Textos en tonos tierra: 100 = más oscuro (texto principal).
        gray: {
          100: 'rgb(var(--c-gray-100) / <alpha-value>)',
          200: 'rgb(var(--c-gray-200) / <alpha-value>)',
          300: 'rgb(var(--c-gray-300) / <alpha-value>)',
          400: 'rgb(var(--c-gray-400) / <alpha-value>)',
          500: 'rgb(var(--c-gray-500) / <alpha-value>)',
          600: 'rgb(var(--c-gray-600) / <alpha-value>)',
          700: 'rgb(var(--c-gray-700) / <alpha-value>)',
          800: 'rgb(var(--c-gray-800) / <alpha-value>)',
          900: 'rgb(var(--c-gray-900) / <alpha-value>)'
        },
        'on-bambu': 'rgb(var(--c-on-bambu) / <alpha-value>)',
        accent: {
          amber: 'rgb(var(--c-amber) / <alpha-value>)',
          red: 'rgb(var(--c-coral) / <alpha-value>)',
          coral: 'rgb(var(--c-coral) / <alpha-value>)',
          blue: 'rgb(var(--c-blue) / <alpha-value>)'
        }
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif']
      },
      borderRadius: {
        xl: '14px',
        '2xl': '18px'
      }
    }
  },
  plugins: []
}
