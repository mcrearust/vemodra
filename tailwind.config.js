/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./App.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        vemodra: {
          base: "#090C10",
          recessed: "#0E1217",
          surface: "#131820",
          "surface-elevated": "#1B222C",
          "surface-high": "#242E3A",
          border: "rgba(220, 228, 238, 0.09)",
          "border-strong": "rgba(231, 235, 237, 0.20)",
          accent: "#EEF2F6",
          "accent-ink": "#090C10",
          steel: "#8FA8C2",
          bevel: "#898F97",
          "text-primary": "#F2F5F8",
          "text-secondary": "#C4CDD6",
          "text-muted": "#8E9BA8",
          destructive: "#F87171",
          glass: "rgba(19, 24, 32, 0.94)",
          "glass-card": "rgba(19, 24, 32, 0.92)",
        },
      },
    },
  },
  plugins: [],
};
