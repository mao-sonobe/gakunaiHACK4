import type { Config } from "tailwindcss";

// 色、余白、文字の大きさはここにまとめた値だけを使う（docs/11_dev_guide.md の3.4）
// 値は Figma の「C案：付箋」から取った（docs/05_screens.md の3章）
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // 文字、主なボタン
        ink: { DEFAULT: "#1c1b19", soft: "#3a3833" },
        // 付箋の黄色。付箋、まだ読めないレビューの案内に使う
        note: { DEFAULT: "#f9d967", light: "#fbe696", pale: "#fdf6d3" },
        // リンクと、その画面でいちばんしてほしい操作
        brand: { DEFAULT: "#3758bc", dark: "#2a4596", light: "#dee6f8" },
        // 目立たせたい数
        accent: "#b84012",
        danger: { DEFAULT: "#b0221c", light: "#fdeae6" },
        pastel: {
          blue: "#dee6f8",
          green: "#e9f1e5",
          peach: "#f8e8dd",
          purple: "#ece6f6",
          sand: "#f2ebd5",
          aqua: "#e0eeef",
        },
        gray: {
          50: "#f7f6f2",
          100: "#eeece6",
          200: "#e3e1d9",
          300: "#cfccc2",
          400: "#8f8b80",
          600: "#5c584f",
          700: "#45423b",
          900: "#1c1b19",
        },
      },
      borderRadius: { DEFAULT: "10px", lg: "16px" },
      fontFamily: {
        sans: [
          "Noto Sans JP",
          "Hiragino Sans",
          "Hiragino Kaku Gothic ProN",
          "Yu Gothic Medium",
          "Yu Gothic",
          "Meiryo",
          "sans-serif",
        ],
      },
      fontSize: {
        xl: ["1.25rem", { lineHeight: "1.5" }],
        "2xl": ["1.75rem", { lineHeight: "1.4" }],
        hero: ["2.75rem", { lineHeight: "1.3" }],
      },
      maxWidth: { page: "1160px" },
      lineHeight: { body: "1.7" },
    },
  },
  plugins: [],
} satisfies Config;
