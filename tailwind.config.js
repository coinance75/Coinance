/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: {
          base: 'rgb(var(--bg-base) / <alpha-value>)',
          card: 'rgb(var(--bg-card) / <alpha-value>)',
          hover: 'rgb(var(--bg-hover) / <alpha-value>)',
          elevate: 'rgb(var(--bg-elevate) / <alpha-value>)',
          input: 'rgb(var(--bg-input) / <alpha-value>)',
        },
        brand: {
          DEFAULT: '#FB5577',
          50: '#FFF0F3',
          100: '#FFE0E7',
          200: '#FFC2CF',
          300: '#FB5577',
          400: '#F23860',
          500: '#E11D48',
          600: '#BE123C',
          700: '#9F1239',
        },
        onBrand: '#FFFFFF',
        bull: '#0ECB81',
        bullDim: '#0BA86B',
        bear: '#F6465D',
        bearDim: '#D43B4F',
        line: 'rgb(var(--line) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
        // Glassmorphism Stage A: cyan accent
        cyan: {
          DEFAULT: '#22D3EE',
          300: '#67E8F9',
          400: '#22D3EE',
          500: '#06B6D4',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Jost', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        xxs: '11px',
      },
      boxShadow: {
        card: '0 1px 3px rgba(15,23,42,0.12), 0 0 0 1px rgb(var(--line) / 0.5)',
        glow: '0 0 22px rgba(251,85,119,0.28)',
        // Glassmorphism Stage A helpers
        glass: '0 4px 24px rgba(15,23,42,0.10), 0 1px 4px rgba(15,23,42,0.06), inset 0 1px 0 0 rgba(255,255,255,0.65)',
        'glass-lg': '0 8px 40px rgba(15,23,42,0.14), 0 2px 8px rgba(15,23,42,0.08), inset 0 1px 0 0 rgba(255,255,255,0.80)',
        'glass-dark': '0 8px 40px rgba(0,0,0,0.55), 0 2px 8px rgba(0,0,0,0.30), inset 0 1px 0 0 rgba(255,255,255,0.12)',
        'glow-cyan': '0 0 22px rgba(34,211,238,0.28)',
        'glow-brand': '0 0 22px rgba(251,85,119,0.28)',
      },
      keyframes: {
        flashUp: {
          '0%': { backgroundColor: 'rgba(14,203,129,0.25)' },
          '100%': { backgroundColor: 'transparent' },
        },
        flashDown: {
          '0%': { backgroundColor: 'rgba(246,70,93,0.25)' },
          '100%': { backgroundColor: 'transparent' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        flashUp: 'flashUp 0.6s ease-out',
        flashDown: 'flashDown 0.6s ease-out',
        shimmer: 'shimmer 1.5s infinite',
      },
    },
  },
  plugins: [],
};
