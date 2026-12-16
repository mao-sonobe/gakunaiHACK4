import type { Config } from "tailwindcss";

// 色、余白、文字の大きさはここにまとめた値だけを使う（docs/11_dev_guide.md の3.4）
// デザインの方向は M5 で決めるので、いまは最小限の値だけ置く
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: "#1d4ed8", dark: "#1e3a8a", light: "#dbeafe" },
        danger: { DEFAULT: "#b91c1c", light: "#fee2e2" },
      },
      maxWidth: { page: "1120px" },
      lineHeight: { body: "1.7" },
    },
  },
  plugins: [],
} satisfies Config;
