/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'media',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        'surface': '#fcf8fa',
        'on-surface': '#1b1b1d',
        'surface-container-lowest': '#ffffff',
        'surface-container-low': '#f6f3f5',
        'surface-container': '#f0edef',
        'surface-container-high': '#eae7e9',
        'outline-variant': '#c6c6cd',
        'outline': '#76777d',
        'on-surface-variant': '#45464d',
        'secondary': '#0051d5',
        'on-secondary': '#ffffff',
        'urgency-red': '#DC2626',
        'urgency-yellow': '#D97706',
        'urgency-green': '#16A34A',
      },
    },
  },
  plugins: [],
};
