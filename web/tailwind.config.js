/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0a0e14',
        panel: '#111722',
        edge: '#1e2735',
        aegis: '#38e8c6',
        danger: '#ff4d5e',
        warn: '#ffb020',
        good: '#39d98a',
      },
      fontFamily: {
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      keyframes: {
        slashflash: {
          '0%': { backgroundColor: 'rgba(255,77,94,0.0)' },
          '30%': { backgroundColor: 'rgba(255,77,94,0.28)' },
          '100%': { backgroundColor: 'rgba(255,77,94,0.0)' },
        },
        risein: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        pulseborder: {
          '0%,100%': { boxShadow: '0 0 0 0 rgba(255,77,94,0.5)' },
          '50%': { boxShadow: '0 0 0 6px rgba(255,77,94,0)' },
        },
        /* Command-center: new log line snaps in from the rail. */
        tickin: {
          '0%': { opacity: '0', transform: 'translateX(-10px)' },
          '60%': { opacity: '1' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        /* Sustained red-alert glow for slash / revoke rows. */
        alertpulse: {
          '0%,100%': { boxShadow: 'inset 0 0 0 1px rgba(255,77,94,0.55), 0 0 0 0 rgba(255,77,94,0.0)' },
          '50%': { boxShadow: 'inset 0 0 0 1px rgba(255,77,94,0.9), 0 0 22px 1px rgba(255,77,94,0.35)' },
        },
        /* Thin light bar sweeping down a critical row. */
        scansweep: {
          '0%': { transform: 'translateY(-120%)', opacity: '0' },
          '20%': { opacity: '1' },
          '100%': { transform: 'translateY(420%)', opacity: '0' },
        },
        /* Reputation delta tag dropping into view. */
        repdrop: {
          '0%': { opacity: '0', transform: 'translateY(-8px) scale(0.92)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        /* Live status indicator. */
        blink: {
          '0%,100%': { opacity: '1' },
          '50%': { opacity: '0.25' },
        },
      },
      animation: {
        slashflash: 'slashflash 1.1s ease-out',
        risein: 'risein 0.35s ease-out',
        pulseborder: 'pulseborder 1.2s ease-out 2',
        tickin: 'tickin 0.32s cubic-bezier(0.22,1,0.36,1)',
        alertpulse: 'alertpulse 1.6s ease-in-out infinite',
        scansweep: 'scansweep 1.8s ease-in-out infinite',
        repdrop: 'repdrop 0.4s ease-out',
        blink: 'blink 1.1s steps(2,start) infinite',
      },
    },
  },
  plugins: [],
};
