import type { Config } from 'tailwindcss';
import typography from '@tailwindcss/typography';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx}',
    './components/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Status colors (consistent in both modes)
        'status': {
          'ok': 'rgb(16, 185, 129)',      // emerald-500
          'ok-light': 'rgb(6, 78, 59)',   // emerald-900
          'warn': 'rgb(245, 158, 11)',    // amber-500
          'warn-light': 'rgb(78, 65, 8)', // amber-900
          'fail': 'rgb(239, 68, 68)',     // red-500
          'fail-light': 'rgb(127, 29, 29)',// red-900
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace'],
      },
      backdropBlur: {
        xs: '2px',
      },
      animation: {
        'spin-slow': 'spin 3s linear infinite',
      },
    },
  },
  plugins: [
    typography,
  ],
  darkMode: 'class',
};

export default config;
