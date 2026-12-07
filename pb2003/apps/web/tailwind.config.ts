import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: { DEFAULT: "#07090E", 2: "#0B0E16", 3: "#111522" },
        cyan: { DEFAULT: "#00F5D4", glow: "rgba(0,245,212,0.35)" },
        violet: { DEFAULT: "#7B2CBF", bright: "#9D4EDD" },
        ink: { DEFAULT: "#E8ECF4", dim: "#9AA3B5", faint: "#5B6478" },
        danger: "#FF4D6D",
      },
      fontFamily: {
        display: ["var(--font-syne)", "var(--font-space-grotesk)", "system-ui", "sans-serif"],
        grotesk: ["var(--font-space-grotesk)", "system-ui", "sans-serif"],
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains)", "ui-monospace", "monospace"],
      },
      borderRadius: { "4xl": "2rem" },
      transitionTimingFunction: {
        "out-expo": "cubic-bezier(0.22, 1, 0.36, 1)",
        spring: "cubic-bezier(0.34, 1.56, 0.64, 1)",
      },
      maxWidth: { studio: "1320px" },
    },
  },
  plugins: [],
} satisfies Config;
