/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { navy: '#0F172A', surface: '#F8FAFC', cobalt: '#1D4ED8', teal2: '#0D9488' },
    },
  },
  plugins: [],
};
