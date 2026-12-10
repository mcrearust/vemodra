/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./App.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        vemodra: {
          base: "#09080D",
          surface: "#14111F",
          "surface-border": "rgba(139, 92, 246, 0.2)",
          "surface-border-strong": "rgba(139, 92, 246, 0.25)",
          primary: "#7C3AED",
          "primary-light": "#8B5CF6",
          "primary-dark": "#5B21B6",
          highlight: "#C4B5FD",
          "text-primary": "#F8FAFC",
          "text-muted": "#94A3B8",
          glass: "rgba(20, 17, 31, 0.88)",
          "glass-card": "rgba(20, 17, 31, 0.72)",
        },
      },
      boxShadow: {
        glow: "0 0 24px rgba(124, 58, 237, 0.45)",
        "glow-lg": "0 0 36px rgba(124, 58, 237, 0.65)",
      },
    },
  },
  plugins: [],
};
