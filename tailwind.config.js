/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    // Top-level (not `extend`) — replaces Tailwind's default family scale
    // entirely, per the typography spec: exactly two families exist in this
    // app, so `font-sans`/`font-serif`/`font-mono` no longer resolve to
    // anything and any stray usage is harmless rather than silently wrong.
    fontFamily: {
      primary: ['Archivo', 'system-ui', '-apple-system', 'sans-serif'],
      secondary: ['"Space Mono"', 'ui-monospace', 'monospace'],
    },
    extend: {
      fontWeight: {
        regular: '400',
        medium: '600',
        bold: '800',
        black: '900',
      },
      letterSpacing: {
        display: '-.045em',
        title: '-.035em',
        tight: '-.02em',
        btn: '.14em',
        label: '.2em',
        eyebrow: '.22em',
        chip: '.14em',
        pw: '.24em',
      },
      colors: {
        // TapMind brand orange, tuned so brand-600 lands exactly on the
        // #FF6A1F used by the login/2FA flow's design system — every other
        // component already reads brand-600 as "the" primary color, so this
        // single change carries the exact brand hex system-wide.
        brand: {
          50: '#fff4ec',
          100: '#ffe3cf',
          200: '#ffc59c',
          300: '#ffa06b',
          400: '#ff8442',
          500: '#ff7a30',
          600: '#ff6a1f',
          700: '#e85511',
          800: '#b8430f',
          900: '#8f3510',
          950: '#4d1b08'
        },
        // Neutral scale — darkened toward the login flow's near-black
        // (#000/#0b0b0b) surfaces for dark mode, while staying usable as
        // light-mode text/border grays.
        ink: {
          50: '#fafafa',
          100: '#f4f4f5',
          200: '#e4e4e7',
          300: '#d4d4d8',
          400: '#8a8a8a',
          450: '#5f5f5f',
          500: '#6a6a6a',
          600: '#52525b',
          700: '#3f3f46',
          800: '#141414',
          900: '#0b0b0b',
          950: '#000000'
        },
        // Tuned so rose-600 lands exactly on the #FF4B2B danger red used by
        // the login/2FA flow's error states, shake animations and the
        // lockout screen — every existing rose-* usage (error text, delete
        // buttons, destructive actions) inherits the exact hex for free.
        rose: {
          50: '#fff1ee',
          100: '#ffe0d9',
          200: '#ffc3b3',
          300: '#ff9d85',
          400: '#ff7a5c',
          500: '#ff6040',
          600: '#ff4b2b',
          700: '#e33115',
          800: '#b52710',
          900: '#8f2010',
          950: '#4d0f08'
        }
      },
      // Zero radius everywhere, per the auth flow's design system (§9 of the
      // theme spec): every corner in the system is square except the
      // decorative circles and spinners, which use `rounded-full` directly.
      // Zeroing the scale here — rather than hunting every rounded-* class —
      // makes any stray rounded-* usage harmless by construction.
      borderRadius: {
        none: '0px',
        sm: '0px',
        DEFAULT: '0px',
        md: '0px',
        lg: '0px',
        xl: '0px',
        '2xl': '0px',
        '3xl': '0px',
        full: '9999px',
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(9, 9, 11, 0.06), 0 1px 3px 0 rgba(9, 9, 11, 0.08)',
        pop: '0 10px 30px -8px rgba(9, 9, 11, 0.35)'
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        blobFloat: {
          '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
          '50%': { transform: 'translate(3%, -4%) scale(1.05)' },
        },
        // Ported straight from the login/2FA flow's own animations, so the
        // persistent app chrome (sidebar/topbar, present on every page)
        // carries the same living, branded motion instead of just static
        // colors — without sweeping it across dense table content itself.
        glowPulse: {
          '0%, 100%': { opacity: '.18' },
          '50%': { opacity: '.34' },
        },
        scanline: {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(100%)' },
        },
        blink: {
          '0%, 49%': { opacity: '1' },
          '50%, 100%': { opacity: '0' },
        },
        slideInRight: {
          '0%': { transform: 'translateX(100%)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
      },
      animation: {
        'fade-in': 'fadeIn .4s ease-out both',
        'fade-in-up': 'fadeInUp .5s ease-out both',
        'blob-float': 'blobFloat 12s ease-in-out infinite',
        'glow-pulse': 'glowPulse 9s ease-in-out infinite',
        scanline: 'scanline 11s linear infinite',
        blink: 'blink 1.2s step-end infinite',
        'slide-in-right': 'slideInRight .28s cubic-bezier(0.16,1,0.3,1) both',
      },
    },
  },
  plugins: [],
}
