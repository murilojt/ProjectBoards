import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        fundo: "#F6F6F3", borda: "#E4E4DF", texto: "#1C2024", suave: "#6B7280",
        lateral: "#14181F", marca: { DEFAULT: "#0F766E", escuro: "#0B5F58" },
        epic: "#C2410C", feature: "#7C3AED", story: "#2563EB", task: "#B7791F", bug: "#DC2626",
      },
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"] },
      borderRadius: { card: "10px" },
      boxShadow: { card: "0 1px 2px rgba(20,24,31,.06), 0 1px 3px rgba(20,24,31,.05)" },
    },
  },
  plugins: [],
} satisfies Config;
