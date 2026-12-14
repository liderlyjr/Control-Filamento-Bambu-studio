/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Tema crema Nuum Lab: fondos crema y acento vino.
        // "ink" son las superficies (de más oscura a más clara se invierte respecto al tema oscuro).
        ink: {
          900: '#efe8dc',
          850: '#f1ebe1',
          800: '#fcfbf7',
          750: '#f3eee5',
          700: '#ebe3d6',
          600: '#ddd2c1',
          500: '#c7b9a3'
        },
        // Acento principal (se mantiene el nombre "bambu" para no tocar cada componente).
        bambu: {
          DEFAULT: '#4e1a2a',
          light: '#6a2a3d',
          dark: '#3a121f',
          glow: '#4e1a2a33'
        },
        // Textos en tonos tierra: 100 = más oscuro (texto principal).
        gray: {
          100: '#211a17',
          200: '#2e2420',
          300: '#41352f',
          400: '#5e524b',
          500: '#7d706a',
          600: '#9a8d85',
          700: '#b8aca2',
          800: '#ddd2c1',
          900: '#f4efe6'
        },
        accent: {
          amber: '#c9822b',
          red: '#c84b58',
          coral: '#c84b58',
          blue: '#3d7fb8'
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
