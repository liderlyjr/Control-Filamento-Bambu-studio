/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Tema crema Nuum Lab: fondos crema y acento vino.
        // "ink" son las superficies (de más oscura a más clara se invierte respecto al tema oscuro).
        ink: {
          900: '#f6ecda',
          850: '#f3e6cf',
          800: '#fbf6ec',
          750: '#f1e4cc',
          700: '#e8d7b8',
          600: '#d6bf98',
          500: '#c0a47b'
        },
        // Acento principal (se mantiene el nombre "bambu" para no tocar cada componente).
        bambu: {
          DEFAULT: '#4a1220',
          light: '#6b1d30',
          dark: '#350c17',
          glow: '#4a122033'
        },
        // Textos en tonos tierra: 100 = más oscuro (texto principal).
        gray: {
          100: '#1f1410',
          200: '#2b1d16',
          300: '#3d2b20',
          400: '#5c4636',
          500: '#7a614e',
          600: '#957b64',
          700: '#b39a80',
          800: '#d6bf98',
          900: '#efddbf'
        },
        accent: {
          amber: '#ff9f1c',
          red: '#ff5c5c',
          blue: '#3da9fc'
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
