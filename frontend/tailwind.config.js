/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Source Sans 3"', "system-ui", "-apple-system", "sans-serif"],
        display: ['"Newsreader"', "Georgia", "Cambria", "serif"],
      },
      colors: {
        navy: "#0F1F38",
        ivory: "#F8F5EE",
        paper: "#FFFDF9",
        stone: "#DDD6C8",
        ink: "#1C2430",
        champagne: "#C9A961",
        forest: "#2F6B4F",
        amber: "#8A5A0B",
        burgundy: "#8B2E3F",
        border: "var(--border)",
        input: "var(--input)",
        ring: "var(--ring)",
        background: "var(--background)",
        foreground: "var(--foreground)",
        primary: {
          DEFAULT: "var(--primary)",
          foreground: "var(--primary-foreground)",
        },
        secondary: {
          DEFAULT: "var(--secondary)",
          foreground: "var(--secondary-foreground)",
        },
        destructive: {
          DEFAULT: "var(--destructive)",
          foreground: "var(--destructive-foreground)",
        },
        muted: {
          DEFAULT: "var(--muted)",
          foreground: "var(--muted-foreground)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          foreground: "var(--accent-foreground)",
        },
        card: {
          DEFAULT: "var(--card)",
          foreground: "var(--card-foreground)",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        soft: "0 1px 2px rgba(15, 31, 56, 0.05), 0 6px 20px -6px rgba(15, 31, 56, 0.08)",
        card: "0 1px 3px rgba(15, 31, 56, 0.04), 0 1px 2px rgba(15, 31, 56, 0.03)",
        paper: "0 2px 6px rgba(15, 31, 56, 0.05), 0 12px 28px -10px rgba(15, 31, 56, 0.10)",
        float: "0 12px 28px -8px rgba(15, 31, 56, 0.28), 0 4px 12px -4px rgba(15, 31, 56, 0.14)",
      },
    },
  },
  plugins: [],
};
