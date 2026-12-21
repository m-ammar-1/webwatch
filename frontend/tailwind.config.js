/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Sybiosme Paper / Ink / Graphite / Void / International Orange tokens
        canvas: '#F5F5F5',
        cloud: '#F3F2F2',
        mist: '#E0E0E0',
        graphite: {
          DEFAULT: '#6A6A6A',
          deep: '#3F3F3F',
          light: '#828282',
        },
        void: {
          DEFAULT: '#141414',
          deep: '#0A0A0A',
          panel: '#1C1C1C',
        },
        ink: {
          DEFAULT: '#111111',
          hover: '#262626',
          secondary: '#4A4A4A',
          muted: '#686868',
        },
        accent: {
          DEFAULT: '#FE4701',
          deep: '#DB3E00',
          soft: '#FFF1EB',
          border: '#FFC7B0',
        },
        // Keep `sage` alias mapped cleanly to Sybiosme International Orange for cohesive app-wide styling
        sage: {
          DEFAULT: '#FE4701',
          deep: '#DB3E00',
          soft: '#FFF1EB',
          border: '#FFC7B0',
        },
        statusUp: {
          dot: '#22C55E',
          live: '#4ADE80',
          ink: '#15803D',
          soft: '#ECFDF5',
          border: '#BBF7D0',
        },
        statusWarn: {
          dot: '#D97706',
          ink: '#92400E',
          soft: '#FFFBEB',
          border: '#FDE68A',
        },
        statusDown: {
          dot: '#E91923',
          ink: '#B91C1C',
          soft: '#FEDFE0',
          border: '#FCA5A5',
        },
      },
      fontFamily: {
        heading: ['"DM Sans"', '"Inter"', '"Helvetica Neue"', 'Helvetica', 'Arial', 'sans-serif'],
        sans: ['"DM Sans"', '"Inter"', '"Helvetica Neue"', 'Helvetica', 'Arial', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: {
        panel: '2rem',
        well: '1.25rem',
      },
      boxShadow: {
        sheet: '0 1px 2px rgba(17, 17, 17, 0.04)',
        stage: '0 16px 48px rgba(0, 0, 0, 0.14)',
        float: '0 16px 48px rgba(0, 0, 0, 0.22)',
        glass: 'inset 0 0 0 1px rgba(255, 255, 255, 0.25)',
      },
    },
  },
  plugins: [],
};
