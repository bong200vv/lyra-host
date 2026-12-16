import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: {
          ground: "var(--color-paper-ground)",
          elevated: "var(--color-paper-elevated)",
          subtle: "var(--color-paper-subtle)",
        },
        line: {
          hairline: "var(--color-border-hairline)",
          strong: "var(--color-border-strong)",
        },
        ink: {
          primary: "var(--color-ink-primary)",
          secondary: "var(--color-ink-secondary)",
          muted: "var(--color-ink-muted)",
        },
        vermilion: {
          DEFAULT: "var(--color-vermilion)",
          hover: "var(--color-vermilion-hover)",
          soft: "var(--color-vermilion-soft)",
        },
        aizome: {
          DEFAULT: "var(--color-aizome)",
          hover: "var(--color-aizome-hover)",
          soft: "var(--color-aizome-soft)",
        },
        stage: {
          ground: "var(--color-stage-ground)",
          surface: "var(--color-stage-surface)",
          border: "var(--color-stage-border)",
          ink: "var(--color-snow-ink)",
          muted: "var(--color-snow-muted)",
        },
        status: {
          success: "var(--color-status-success)",
          "success-soft": "var(--color-status-success-soft)",
          warning: "var(--color-status-warning)",
          "warning-soft": "var(--color-status-warning-soft)",
          danger: "var(--color-status-danger)",
          "danger-soft": "var(--color-status-danger-soft)",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        none: "0px",
        sm: "4px",
        md: "8px",
        lg: "12px",
        xl: "16px",
        full: "9999px",
      },
      boxShadow: {
        sheet: "0 1px 2px oklch(0.18 0.015 260 / 0.06)",
        lifted:
          "0 10px 28px -8px oklch(0.18 0.015 260 / 0.14), 0 2px 6px oklch(0.18 0.015 260 / 0.06)",
        stage: "0 18px 42px -12px oklch(0.08 0.01 260 / 0.48)",
      },
      transitionTimingFunction: {
        editorial: "cubic-bezier(0.16, 1, 0.3, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
