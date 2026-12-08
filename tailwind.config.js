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
          DEFAULT: 'rgb(var(--brand) / <alpha-value>)',
          300: 'rgb(var(--brand-300) / <alpha-value>)',
          400: 'rgb(var(--brand-400) / <alpha-value>)',
          500: 'rgb(var(--brand-500) / <alpha-value>)',
        },
        onBrand: 'rgb(var(--on-brand) / <alpha-value>)',
        lime: '#B8FF00',
        bull: '#00C076',
        bullDim: '#009E61',
        bear: '#F6465D',
        bearDim: '#D43B4F',
        line: 'rgb(var(--line) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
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
      borderRadius: {
        '2.5xl': '1.25rem',
        card: '20px',
        hero: '28px',
      },
      transitionTimingFunction: {
        apple: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      boxShadow: {
        card: '0 1px 2px rgba(0,0,0,0.20), 0 0 0 1px rgb(var(--line) / 0.85)',
        glow: '0 0 18px rgba(184,255,0,0.18)',
        glass: '0 2px 10px rgba(0,0,0,0.18), 0 0 0 1px rgb(var(--line) / 0.85)',
        'glass-lg': '0 8px 28px rgba(0,0,0,0.32), 0 0 0 1px rgb(var(--line) / 0.90)',
        'glass-dark': '0 8px 32px rgba(0,0,0,0.55), 0 0 0 1px rgba(34,37,44,0.95)',
        'glow-cyan': '0 0 18px rgba(34,211,238,0.18)',
        'glow-brand': '0 0 20px rgba(255,255,255,0.14)',
      },
      keyframes: {
        flashUp: {
          '0%': { backgroundColor: 'rgba(0,192,118,0.22)' },
          '100%': { backgroundColor: 'transparent' },
        },
        flashDown: {
          '0%': { backgroundColor: 'rgba(246,70,93,0.22)' },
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
