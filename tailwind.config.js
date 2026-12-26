/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./App.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        vemodra: {
          base: "#0C0608",
          recessed: "#13090C",
          surface: "#1A0D11",
          "surface-elevated": "#261319",
          "surface-high": "#361B23",
          border: "rgba(244, 218, 224, 0.10)",
          "border-strong": "rgba(246, 224, 229, 0.22)",
          accent: "#F5E8EA",
          "accent-ink": "#0C0608",
          steel: "#DF929E",
          bevel: "#A67C84",
          "text-primary": "#F7F0F2",
          "text-secondary": "#D8C6CA",
          "text-muted": "#AA949A",
          destructive: "#FF7B7B",
          glass: "rgba(26, 13, 17, 0.94)",
          "glass-card": "rgba(26, 13, 17, 0.92)",
        },
      },
    },
  },
  plugins: [],
};
