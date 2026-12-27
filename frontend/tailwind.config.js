/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        navy: "var(--bg-main)",
        panel: "var(--bg-panel)",
        steel: "var(--text-muted)",
        accent: "var(--accent)",
      },
      minHeight: {
        touch: "44px",
      },
    },
  },
  plugins: [],
};
