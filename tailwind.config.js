/** @type {import('tailwindcss').Config} */

// CSS değişkenine bağlı renk; `/30` gibi opaklık değiştiricileri color-mix ile desteklenir.
const v = (name) => ({ opacityValue }) =>
  opacityValue === undefined
    ? `var(${name})`
    : `color-mix(in srgb, var(${name}) calc(${opacityValue} * 100%), transparent)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', '"Liberation Mono"', 'monospace'],
      },
      colors: {
        canvas: v('--c-canvas'),
        card: v('--c-card'),
        sunken: v('--c-sunken'),
        line: { DEFAULT: v('--c-line'), strong: v('--c-line-strong') },
        ink: { DEFAULT: v('--c-ink'), 2: v('--c-ink-2'), 3: v('--c-ink-3') },
        accent: { DEFAULT: v('--c-accent'), soft: v('--c-accent-soft'), ink: v('--c-accent-ink') },
        'on-accent': v('--c-on-accent'),
        cobalt: { DEFAULT: v('--c-cobalt'), soft: v('--c-cobalt-soft'), ink: v('--c-cobalt-ink') },
        'on-cobalt': v('--c-on-cobalt'),
        warn: { DEFAULT: v('--c-warn'), soft: v('--c-warn-soft'), ink: v('--c-warn-ink') },
        'on-warn': v('--c-on-warn'),
        danger: { DEFAULT: v('--c-danger'), soft: v('--c-danger-soft'), ink: v('--c-danger-ink') },
        'on-danger': v('--c-on-danger'),
        ok: { DEFAULT: v('--c-ok'), soft: v('--c-ok-soft'), ink: v('--c-ok-ink') },
        violet: v('--c-violet'),
        // Enstrüman (osiloskop / analizör) çerçeveleri her iki temada koyu kalır
        inst: { DEFAULT: '#070D1A', 2: '#0C1527', line: '#1C2A44', ink: '#E2E8F0', mute: '#94A3B8' },
      },
    },
  },
  plugins: [],
};
