/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // ScreenBench matcha: 18px card radius, capsule controls (999px).
      borderRadius: { card: '1.125rem', control: '999px' },
      boxShadow: {
        card: 'var(--shadow-card)',
        'card-hover': 'var(--shadow-card-hover)',
      },
      spacing: { section: '2.5rem', card: '1.25rem' },
      colors: {
        // Matcha light theme (ScreenBench matcha tokens, 2026-12-10).
        ink: {
          DEFAULT: '#13231d', // Matcha ink on #f4f6f4
          secondary: '#43554c',
          muted: '#5c6f66', // Matcha muted, AA 4.93:1 on bg
          faint: '#a9b7af', // Placeholders / decorative marks (was undefined)
        },
        identity: {
          // Category identity chips keep their dark surfaces + light ink;
          // they read as solid chips on the light page. Unchanged.
          0: { ink: '#a7f3d0', surface: '#064e3b', line: '#047857' },
          1: { ink: '#bae6fd', surface: '#0c4a6e', line: '#0369a1' },
          2: { ink: '#ddd6fe', surface: '#4c1d95', line: '#6d28d9' },
          3: { ink: '#fde68a', surface: '#78350f', line: '#92400e' },
          4: { ink: '#fecdd3', surface: '#881337', line: '#9f1239' },
          5: { ink: '#cbd5e1', surface: '#1e293b', line: '#475569' },
        },
        line: {
          DEFAULT: 'var(--border, rgba(19, 35, 29, 0.10))',
          card: 'var(--border, rgba(19, 35, 29, 0.10))',
          'card-hover': 'var(--border-hover, rgba(27, 77, 62, 0.38))',
          subtle: '#e1e8e3', // Matcha line
          hover: 'var(--border-hover, rgba(27, 77, 62, 0.38))',
          control: '#687a72', // AA non-text contrast >= 3:1 against bg & raised
        },
        surface: {
          DEFAULT: '#edf1ed', // Matcha page background, deepened so white cards separate
          card: 'var(--surface-1, #ffffff)',
          'card-inner': 'var(--surface-2, #e9efe9)',
          raised: '#ffffff',
          overlay: '#ffffff',
        },
        // Referenced by DealDetailPage / ReportDealBox but never defined;
        // matcha input/bar surface is white.
        canvas: '#ffffff',
        brand: {
          DEFAULT: '#1b4d3e', // Matcha forest green; verified badges & affirmative actions
          soft: '#276349',
          dim: '#13231d',
        },
        gold: {
          DEFAULT: '#d97706', // Reserved for alerts & deadlines
          soft: '#f59e0b',
          dim: '#b45309',
        },
        // --- Matcha remaps of Tailwind scales ---
        // Keyed to how the codebase actually uses them: the low shades
        // (200/300/400) are TEXT on light surfaces, so they are dark
        // greens/browns, not light tints; 50/100/950 are light tints.
        // The neutral scale is inverted vs the old dark theme: stone-100 is
        // the primary ink, stone-400 the muted text.
        stone: {
          50: '#f4f6f4',
          100: '#13231d',
          200: '#24382f',
          300: '#43554c',
          400: '#5c6f66', // AA muted text 4.93:1 on #f4f6f4
          500: '#8a9a92',
          600: '#a9b7af',
          700: '#c3cec7',
          800: '#dde5df',
          900: '#e9efe9',
          950: '#f4f6f4',
        },
        emerald: {
          50: '#eef5f1',
          100: '#e5f0ea',
          200: '#2e6b52',
          300: '#3f7a5e',
          400: '#276349',
          500: '#1b4d3e',
          600: '#163e32',
          700: '#13231d',
          800: '#0f1d17',
          900: '#0b1512',
          950: '#e2f0e8', // Light selection tint, not a dark shade
        },
        amber: {
          50: '#fdf6ec',
          100: '#78350f',
          200: '#92400e',
          300: '#a16207',
          400: '#b45309',
          500: '#d97706',
          600: '#b45309',
          700: '#92400e',
          800: '#78350f',
          900: '#451a03',
          950: '#fdf3e3',
        },
        rose: {
          50: '#fff1f2',
          100: '#ffe4e6',
          200: '#fecdd3',
          300: '#be123c',
          400: '#9f1239',
          500: '#e11d48',
          600: '#be123c',
          700: '#9f1239',
          800: '#881337',
          900: '#4c0519',
          950: '#4c0519',
        },
        sky: {
          50: '#f0f9ff',
          100: '#e0f2fe',
          200: '#075985',
          300: '#0369a1',
          400: '#0284c7',
          500: '#0ea5e9',
          600: '#0284c7',
          700: '#0369a1',
          800: '#075985',
          900: '#0c4a6e',
          950: '#082f49',
        },
      },
      fontFamily: {
        sans: [
          'IBM Plex Sans Arabic',
          'Readex Pro',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI Arabic',
          'Segoe UI',
          'Arial',
          'sans-serif',
        ],
        heading: [
          'IBM Plex Sans Arabic',
          'Readex Pro',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI Arabic',
          'Segoe UI',
          'Arial',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
